import express from 'express';
import crypto from 'crypto';
import http from 'http';
import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { sql } from 'drizzle-orm';
import {
  createUserRateLimiter,
  requireAuth,
  verifyFirebaseOrBridgeAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  ackWhatsappWebhookItems,
  enqueueWhatsappWebhookItems,
  listUnconsumedWhatsappWebhookItems,
  type PersistentWhatsAppAttachment,
} from './src/db/whatsappInboxStore.ts';
import { db, isSqlConfigured, isTransientSqlConnectionError, withSqlRetry } from './src/db/index.ts';
import {
  formatColloquialToFormalArabic,
  matchDisciplineFromText,
  matchSubDisciplineFromText,
  matchZoneFromText,
  parseStructuredSiteDictation,
} from './src/lib/dictationParser.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  createTeamWorkspaceRepo,
  getMemberRole,
  getUserSyncStatus,
  joinTeamWorkspaceRepo,
  listTeamMembersRepo,
  loadWorkspaceState,
  removeTeamMemberRepo,
  saveWorkspaceState,
  syncTeamObservationsRepo,
  syncUserRecords,
  updateTeamMemberRoleRepo,
} from './src/db/syncRepo.ts';
import {
  computeNextRunTimestamp,
  deleteSchedule,
  getScheduleById,
  listSchedules,
  markScheduleExecuted,
  patchSchedule,
  type ScheduledReportServerRule,
  upsertSchedule,
} from './src/db/reportSchedulesStore.ts';
import {
  AI_PROVIDER_CATALOG,
  normalizeAiActions,
  resolveDeterministicLocalActions,
  type AiProviderId,
} from './src/utils/aiOrchestrator.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

interface RawBodyRequest extends express.Request {
  rawBody?: Buffer;
}

const LARGE_PAYLOAD_PATHS = new Set([
  '/api/sql/sync',
  '/api/sql/workspace',
  '/api/whatsapp/webhook',
  '/api/gemini/transcribe',
  '/api/gemini/translate-batch',
  '/api/ai/analyze-photo',
]);

const standardJsonParser = express.json({ limit: '2mb' });
const largeJsonParser = express.json({
  limit: '45mb',
  verify: (req, _res, buf) => {
    const reqPath = String((req as express.Request).path || (req as express.Request).url || '').split('?')[0];
    if (reqPath === '/api/whatsapp/webhook') {
      (req as RawBodyRequest).rawBody = Buffer.from(buf);
    }
  },
});

app.use((req, res, next) => {
  if (LARGE_PAYLOAD_PATHS.has(req.path)) {
    largeJsonParser(req, res, next);
  } else {
    standardJsonParser(req, res, next);
  }
});

const aiRateLimiter = createUserRateLimiter({ windowMs: 60_000, max: 30 });

// Initialize GoogleGenAI server-side with required User-Agent
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Request timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

function isProviderConfigured(id: AiProviderId): boolean {
  switch (id) {
    case 'auto':
    case 'offline':
      return true;
    case 'gemini':
    case 'gemini_hydrogen':
    case 'gemini_fidic':
    case 'gemini_vision':
      return Boolean(String(process.env.GEMINI_API_KEY || '').trim());
    case 'groq':
      return Boolean(String(process.env.GROQ_API_KEY || '').trim());
    case 'openrouter':
      return Boolean(String(process.env.OPENROUTER_API_KEY || '').trim());
    case 'ollama':
      return Boolean(String(process.env.OLLAMA_BASE_URL || '').trim());
    case 'openai':
      return Boolean(String(process.env.OPENAI_API_KEY || '').trim());
    case 'deepseek':
      return Boolean(String(process.env.DEEPSEEK_API_KEY || '').trim());
    case 'mistral':
      return Boolean(String(process.env.MISTRAL_API_KEY || '').trim());
    default:
      return false;
  }
}

async function probeLocalOllama(): Promise<boolean> {
  if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB) {
    return Boolean(String(process.env.OLLAMA_BASE_URL || '').trim());
  }
  const base = String(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const resp = await withTimeout(fetch(`${base}/api/tags`), 350);
    return resp.ok;
  } catch {
    return false;
  }
}

function getProviderModel(id: AiProviderId): string {
  switch (id) {
    case 'gemini':
    case 'gemini_vision':
      return 'gemini-3.1-flash-lite';
    case 'gemini_hydrogen':
    case 'gemini_fidic':
      return 'gemini-4-hydrogen';
    case 'groq':
      return process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    case 'openrouter':
      return process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
    case 'ollama':
      return process.env.OLLAMA_MODEL || 'qwen2.5:7b';
    case 'openai':
      return process.env.OPENAI_MODEL || 'gpt-4o-mini';
    case 'deepseek':
      return process.env.DEEPSEEK_MODEL || 'deepseek-chat';
    case 'mistral':
      return process.env.MISTRAL_MODEL || 'mistral-small-latest';
    case 'offline':
    default:
      return 'gem-deterministic-v2';
  }
}

async function callSingleRemoteProvider(params: {
  provider: Exclude<AiProviderId, 'auto' | 'offline'>;
  systemInstruction: string;
  prompt: string;
  wantsJson?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { provider, systemInstruction, prompt, wantsJson, timeoutMs = 14000 } = params;
  const model = getProviderModel(provider);

  if (
    provider === 'gemini' ||
    provider === 'gemini_hydrogen' ||
    provider === 'gemini_fidic' ||
    provider === 'gemini_vision'
  ) {
    if (!ai) {
      throw new Error('GEMINI_API_KEY not configured on server');
    }
    const level =
      provider === 'gemini' || provider === 'gemini_vision'
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW;
    const specializedInstruction =
      provider === 'gemini_fidic'
        ? `${systemInstruction}\nSPECIALIST MODE (FIDIC CONTRACTS): Apply strict FIDIC Red/Yellow Book contractual notices, Employer/Engineer/Contractor obligations, EOT/Recovery schedule clauses, and formal Hill-EHAF PMC tone.`
        : provider === 'gemini_vision'
          ? `${systemInstruction}\nSPECIALIST MODE (SITE DEFECT ANALYSIS): Focus on visual inspection criteria, workmanship tolerances, safety risks, and root-cause remediation.`
          : systemInstruction;
    const resp = await withTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: specializedInstruction,
          thinkingConfig: { thinkingLevel: level },
          ...(wantsJson ? { responseMimeType: 'application/json' } : {}),
        },
      }),
      timeoutMs
    );
    const out = (resp.text || '').trim();
    if (!out) throw new Error(`${model} returned empty output`);
    return { text: out, modelUsed: model };
  }

  let endpoint = '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider === 'groq') {
    endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    headers.Authorization = `Bearer ${process.env.GROQ_API_KEY}`;
  } else if (provider === 'openrouter') {
    endpoint = 'https://openrouter.ai/api/v1/chat/completions';
    headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`;
    headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
    headers['X-Title'] = 'GEM Site Manager';
  } else if (provider === 'ollama') {
    const base = String(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    endpoint = `${base}/v1/chat/completions`;
  } else if (provider === 'openai') {
    endpoint = 'https://api.openai.com/v1/chat/completions';
    headers.Authorization = `Bearer ${process.env.OPENAI_API_KEY}`;
  } else if (provider === 'deepseek') {
    endpoint = 'https://api.deepseek.com/chat/completions';
    headers.Authorization = `Bearer ${process.env.DEEPSEEK_API_KEY}`;
  } else if (provider === 'mistral') {
    endpoint = 'https://api.mistral.ai/v1/chat/completions';
    headers.Authorization = `Bearer ${process.env.MISTRAL_API_KEY}`;
  }

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ],
    ...(wantsJson ? { response_format: { type: 'json_object' } } : {}),
  };

  const resp = await withTimeout(
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
    timeoutMs
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(`${provider} HTTP ${resp.status}: ${errText.slice(0, 160)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const out = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!out) throw new Error(`${provider} returned empty content`);
  return { text: out, modelUsed: model };
}

async function invokeAiWithFailover(params: {
  requestedProvider?: AiProviderId;
  autoFailover?: boolean;
  systemInstruction: string;
  prompt: string;
  wantsJson?: boolean;
  timeoutMs?: number;
}): Promise<{
  text: string | null;
  providerUsed: AiProviderId;
  modelUsed: string;
  failoverOccurred: boolean;
  failoverReason?: string;
}> {
  const requested: AiProviderId = params.requestedProvider || 'auto';
  const allowFailover = params.autoFailover !== false || requested === 'auto';

  if (requested === 'offline') {
    return {
      text: null,
      providerUsed: 'offline',
      modelUsed: 'gem-deterministic-v2',
      failoverOccurred: false,
    };
  }

  const cascadeOrder: Array<Exclude<AiProviderId, 'auto' | 'offline'>> = [
    'gemini',
    'gemini_hydrogen',
    'groq',
    'openrouter',
    'ollama',
    'deepseek',
    'openai',
    'mistral',
  ];

  const candidates: Array<Exclude<AiProviderId, 'auto' | 'offline'>> = [];
  if (requested !== 'auto') {
    if (isProviderConfigured(requested)) {
      candidates.push(requested);
    }
    if (allowFailover) {
      for (const item of cascadeOrder) {
        if (item !== requested && isProviderConfigured(item)) candidates.push(item);
      }
    }
  } else {
    for (const item of cascadeOrder) {
      if (isProviderConfigured(item)) candidates.push(item);
    }
  }

  let firstFailureReason: string | undefined;
  for (let i = 0; i < candidates.length; i++) {
    const providerId = candidates[i];
    try {
      const res = await callSingleRemoteProvider({
        provider: providerId,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        wantsJson: params.wantsJson,
        timeoutMs: params.timeoutMs,
      });
      const switched = requested === 'auto' ? i > 0 : providerId !== requested || i > 0;
      return {
        text: res.text,
        providerUsed: providerId,
        modelUsed: res.modelUsed,
        failoverOccurred: Boolean(switched && firstFailureReason),
        ...(firstFailureReason ? { failoverReason: firstFailureReason } : {}),
      };
    } catch (err: any) {
      const reason = String(err?.message || 'upstream error').slice(0, 140);
      if (!firstFailureReason) firstFailureReason = `${providerId}: ${reason}`;
      console.warn(`AI provider ${providerId} failed:`, reason);
      if (!allowFailover) break;
    }
  }

  return {
    text: null,
    providerUsed: 'offline',
    modelUsed: 'gem-deterministic-v2',
    failoverOccurred: true,
    failoverReason: firstFailureReason || 'No active external AI key — offline engine active',
  };
}

// 0. Available AI Providers Status Endpoint (safe availability metadata only; never exposes secrets)
app.get('/api/ai/providers', async (_req, res) => {
  const ollamaLive = await probeLocalOllama();
  const providers = AI_PROVIDER_CATALOG.map((item) => ({
    ...item,
    defaultModel: item.id === 'auto' ? item.defaultModel : getProviderModel(item.id),
    configured: item.id === 'ollama' ? ollamaLive : isProviderConfigured(item.id),
  }));
  res.json({ ok: true, providers });
});

// 1. Multi-Provider AI Engineering Assistant Endpoint
app.post('/api/gemini/assist', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const action = req.body.action || req.body.task || 'chat';
    const text = req.body.text || req.body.prompt || '';
    const context = req.body.context || {};
    const requestedProvider = (req.body.provider || 'auto') as AiProviderId;
    const autoFailover = req.body.autoFailover !== false;

    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Text prompt is required' });
      return;
    }

    if (requestedProvider === 'offline') {
      res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        providerUsed: 'offline',
        modelUsed: 'gem-deterministic-v2',
        failoverOccurred: false,
        result: generateEngineeringFallback(action, text, context),
      });
      return;
    }

    const systemInstruction = `You are a Senior Project & Site Inspection Engineer for The Grand Egyptian Museum (GEM) mega-project, working under EHAF Consulting Engineers, Hill International, and BESIX-ORASCOM JV FIDIC contract standards. Provide formal, authoritative, and precise engineering outputs in Arabic and English.`;

    let prompt = '';

    switch (action) {
      case 'enhance':
      case 'polish':
      case 'format_formal':
        prompt = `Rephrase and professionalize this engineering text/caption (including colloquial Egyptian Arabic if present) into formal, concise Consultant Engineering Arabic (matching the input language if English). Remove any spoken form-label prefixes like "البند ..." or "شرح الملاحظة". Return ONLY the polished text without intro/chatter:\n\nDraft: "${text}"`;
        break;

      case 'alternatives':
        prompt = `Provide exactly 3 numbered distinct phrasing alternatives (1., 2., 3.) for the following engineering report/letter passage, varying from Concise Executive to Formal FIDIC Contractual to Detailed Site Notice. Write in the same language as the input text:\n\nDraft: "${text}"\nContext: ${JSON.stringify(context)}`;
        break;

      case 'report_review':
        prompt = `Perform a comprehensive professional engineering & linguistic review of this Grand Egyptian Museum Work Progress Report draft. Identify any spelling/grammar issues, unclear phrasing, or missing technical precision, then provide clear bulleted corrections and a ready-to-use improved overview paragraph in formal Arabic:\n\nReport Data:\n${text}`;
        break;

      case 'progress_summary':
        prompt = `You are a Senior Project Control & Resident Engineer at the Grand Egyptian Museum (GEM). Based on the categorized daily site photos and field engineering bullets below, synthesize a concise, authoritative Arabic Executive Execution Summary ("ملخص التنفيذ الميداني") suitable for the top of the official Daily/Weekly Work Progress Report. Highlight key achievements across disciplines (Architectural, Civil, Mechanical, Electrical, Landscape), active zones (e.g., Piazza, Recreation Garden, Sculpture Garden), and any immediate action items. Return ONLY the clean formal Arabic summary paragraphs (no intro chatter or markdown asterisks):\n\nField Data:\n${text}`;
        break;

      case 'letter_review':
        prompt = `Perform a thorough senior PMC/Consultant review of this official engineering letter (spelling, grammar, FIDIC contractual clarity, tone consistency, missing details). Provide concise actionable review points AND a polished improved version of the main body text in the same language as the letter:\n\nLetter:\n${text}\nContext: ${JSON.stringify(context)}`;
        break;

      case 'letter_draft':
        prompt = `Improve and rewrite the body of this formal consultant letter to sound authoritative, contractually sound (FIDIC/Consultant standard), and crisp. Return ONLY the improved letter body text without extra commentary, matching the language of the draft:\n\nDraft: "${text}"\nContext: ${JSON.stringify(context)}`;
        break;

      case 'whatsapp_classify':
      case 'voice_structure': {
        const preParsed = parseStructuredSiteDictation(text, {
          disciplines: Array.isArray(context?.disciplines) ? context.disciplines : undefined,
          subDisciplinesMap: context?.subDisciplinesMap,
          zones: Array.isArray(context?.zones) ? context.zones : undefined,
        });
        const discListHint = Array.isArray(context?.disciplines) && context.disciplines.length > 0
          ? context.disciplines.map((d: any) => `${d.id}(${d.code}): ${d.nameAr || d.nameEn || d.code}`).join(', ')
          : 'arch(ARC): معماري وتشطيبات, civ(CIV): مدني وطرق, mech(MEC): ميكانيكا وشبكات, elec(ELE): كهرباء وإنارة, land(LAN): زراعة ولاندسكيب, struct(STR): إنشائي وهياكل معدنية';
        const zoneListHint = Array.isArray(context?.zones) && context.zones.length > 0
          ? context.zones.slice(0, 20).join(', ')
          : 'Piazza, Recreation Garden, Sculpture Garden, Ticketing Piazza D13, Main Esplanade, Fountain WF-P19A, Atrium, Parking';
        const subMapHint = context?.subDisciplinesMap
          ? JSON.stringify(context.subDisciplinesMap)
          : '{"arch":["رخام وتريستا","ستانلس ستيل","ألومنيوم وزجاج","تكسيات حجرية","دهانات","فواصل تمدد"]}';
        prompt = `You are a Senior Consultant Site Engineer at The Grand Egyptian Museum (GEM).
Parse this field engineer dictation/message, extract every field automatically, STRIP out spoken field labels ("البند ...", "البند الفرعي ...", "المنطقة ...", "شرح الملاحظة ...") from the description and title, and rewrite the core defect into formal, crisp Consultant Engineering Arabic.

Available disciplines: ${discListHint}
Available subDisciplines by disciplineId: ${subMapHint}
Available location zones: ${zoneListHint}
Pre-extracted hint: ${JSON.stringify(preParsed)}

Rules:
- Map phonetic/colloquial zone names accurately (e.g. "بيتازة" / "بياتزا" / "بيازا" / "الساحة" -> "Piazza").
- Pick the closest matching subDiscipline from the discipline's list (e.g. "رخام" -> "رخام وتريستا").
- "title": concise formal Arabic defect headline under 60 chars (NO label words like "البند" or "المنطقة").
- "formalDescription" & "summary": complete formal Consultant Engineering Arabic sentence ready for the official Snaglist (NO label words like "شرح الملاحظة").
Respond ONLY with a valid JSON object (no markdown fences) with keys: title, summary, formalDescription, disciplineId, disciplineCode, subDiscipline, locationZone, targetModule ("snaglist").

Message:
"${text}"`;
        break;
      }

      case 'ir_analyze':
        prompt = `Review this Inspection Request (IR) history & comments and provide a concise formal consultant recommendation and suggested code (A, B, C, or D):\n\n${text}`;
        break;

      case 'translate': {
        const hasArabic = /[\u0600-\u06FF]/.test(text);
        const dirHint = context?.targetLang === 'en' || (context?.targetLang !== 'ar' && hasArabic)
          ? 'Arabic to Formal Consultant English'
          : 'English to Formal Consultant Arabic';
        prompt = context?.inlineOnly
          ? `Translate this construction inspection observation from ${dirHint} using precise architectural/civil/MEP technical terminology (e.g., expansion joints, grouting, terrazzo/marble, curing, alignment, level, snag, WIR). Return ONLY the final translated engineering text without labels, quotes, or commentary:\n\n"${text}"`
          : `Translate the following engineering site note accurately (${dirHint}) with correct technical construction terms (e.g. joints, grouting, settlement, cove light, up-light, waterstops, rebar, tolerance):\n\nText: "${text}"`;
        break;
      }

      case 'root_cause':
        prompt = `Analyze this construction site snag/defect and suggest 2-3 most probable root causes (أسباب الخلل الجذرية) and immediate corrective actions (الإجراءات التصحيحية الموصى بها). Keep it concise in bullet points:\n\nSnag: "${text}"\nContext: ${JSON.stringify(context || {})}`;
        break;

      case 'sort_and_organize':
        prompt = `You are a Senior Project Control Engineer at the Grand Egyptian Museum. Organize, deduplicate, group by discipline/zone, and polish the engineering lines/bullets below into crisp, formal Arabic (and keep English technical codes). Return a JSON object with keys: "overview" (string, concise executive summary), "groups" (array of { "title": string, "bullets": string[] }):\n\nItems:\n${text}\nContext: ${JSON.stringify(context)}`;
        break;

      case 'full_report_polish':
        prompt = `Review and polish ALL sections and bullet points of this Grand Egyptian Museum Work Progress Report into unified, formal Consultant Engineering Arabic (concise, grammatically flawless, ready for Client/Employer submission). Keep the exact JSON array structure [{ "id": string, "title": string, "bullets": string[], "photoCaptions": string[] }] and return ONLY valid JSON:\n\nReport:\n${text}`;
        break;

      case 'ir_parse':
        prompt = `Extract structured Inspection Request (IR) metadata from this raw Word document text/tables for the Grand Egyptian Museum project. Return ONLY valid JSON with keys: irNo, revisionNo, dateStr, projectNo, fromParty, toParty, ccParty, disciplineCell (one of Arch, Elec, L.C, Plum., HVAC, Mech, Fire Fighting), subject, description, locationZone, actionCode (one of A, B, C, D, or empty), comments (array of strings):\n\nDocument Text:\n${text}`;
        break;

      case 'chat':
      case 'general':
      case 'formalize_snag':
      default:
        prompt = `Answer or execute this engineering request for the Grand Egyptian Museum (EHAF / Hill International consultant standards). Respond directly, concisely, and practically in the user's language (default Arabic with technical English terms):\n\nRequest: "${text}"\nContext: ${JSON.stringify(context || {})}`;
        break;
    }

    const wantsJson = action === 'whatsapp_classify' || action === 'voice_structure';
    const invoked = await invokeAiWithFailover({
      requestedProvider,
      autoFailover,
      systemInstruction,
      prompt,
      wantsJson,
      timeoutMs: 14000,
    });

    if (!invoked.text) {
      res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        providerUsed: 'offline',
        modelUsed: 'gem-deterministic-v2',
        failoverOccurred: invoked.failoverOccurred,
        failoverReason: invoked.failoverReason,
        result: generateEngineeringFallback(action, text, context),
      });
      return;
    }

    let outputText = invoked.text;

    if (wantsJson) {
      try {
        const cleaned = outputText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        const det = parseStructuredSiteDictation(text, {
          disciplines: Array.isArray(context?.disciplines) ? context.disciplines : undefined,
          subDisciplinesMap: context?.subDisciplinesMap,
          zones: Array.isArray(context?.zones) ? context.zones : undefined,
        });
        const discHit = parsed.disciplineId || parsed.disciplineCode
          ? matchDisciplineFromText(`${parsed.disciplineCode || ''} ${parsed.disciplineId || ''} ${text}`, context?.disciplines)
          : { disciplineId: det.disciplineId, disciplineCode: det.disciplineCode };
        const matchedZone = matchZoneFromText(parsed.locationZone || det.locationZone, context?.zones);
        const matchedSub = matchSubDisciplineFromText(
          parsed.subDiscipline || text,
          discHit.disciplineId,
          context?.subDisciplinesMap,
          parsed.subDiscipline || det.subDiscipline
        );
        const formal = String(parsed.formalDescription || parsed.summary || det.formalDescription).trim();
        const cleanTitle = String(parsed.title || formal).replace(/[.!?؟]+$/, '').slice(0, 65).trim();
        outputText = JSON.stringify({
          title: cleanTitle,
          summary: formal,
          formalDescription: formal,
          disciplineId: discHit.disciplineId,
          disciplineCode: discHit.disciplineCode,
          subDiscipline: matchedSub,
          locationZone: matchedZone,
          targetModule: 'snaglist',
        });
      } catch {
        if (!outputText.includes('{')) {
          outputText = generateEngineeringFallback(action, text, context);
        }
      }
    }

    res.json({
      success: true,
      model: invoked.modelUsed,
      providerUsed: invoked.providerUsed,
      modelUsed: invoked.modelUsed,
      failoverOccurred: invoked.failoverOccurred,
      ...(invoked.failoverReason ? { failoverReason: invoked.failoverReason } : {}),
      result: outputText,
    });
  } catch (error: unknown) {
    console.error('AI Assist Error:', error);
    res.json({
      success: true,
      fallback: true,
      mode: 'deterministic_fallback',
      providerUsed: 'offline',
      modelUsed: 'gem-deterministic-v2',
      failoverOccurred: true,
      result: generateEngineeringFallback(req.body?.action, req.body?.text, req.body?.context),
    });
  }
});

// 1-alt. Whole-App AI Control & Customization Agent Endpoint
app.post('/api/ai/command', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const command = String(req.body?.command || req.body?.text || '').trim();
    const provider = (req.body?.provider || 'auto') as AiProviderId;
    const autoFailover = req.body?.autoFailover !== false;
    const language = req.body?.language === 'en' ? 'en' : 'ar';
    const context = req.body?.context || {};

    if (!command) {
      res.status(400).json({ success: false, error: 'Command prompt is required' });
      return;
    }

    const detResult = resolveDeterministicLocalActions(command, {
      disciplines: Array.isArray(context?.disciplines) ? context.disciplines : undefined,
      subDisciplinesMap: context?.subDisciplinesMap,
      zones: Array.isArray(context?.zones) ? context.zones : undefined,
    });

    if (provider === 'offline') {
      res.json({
        success: true,
        providerUsed: 'offline',
        modelUsed: 'gem-deterministic-v2',
        failoverOccurred: false,
        reply: language === 'en' ? detResult.replyEn : detResult.replyAr,
        actions: detResult.actions,
      });
      return;
    }

    const systemInstruction = `You are the Master AI Engineering & Live Reprogramming Agent inside GEM Site Manager (Grand Egyptian Museum Construction Management App).
You understand colloquial Egyptian Arabic ("الطريقة البلدي") as well as formal Arabic/English engineering terms, and you CAN dynamically reprogram the app's Snag List columns, project lists, Photo Reports, Official FIDIC Letters, filters, and live CSS/theme!

CRITICAL RULES:
- When the user asks to add/remove/hide/show/rename a column in the Snag List (e.g. "عايز تعيد برمجة قسم الاسناج ليست بحيث يكون فيه عمود زيادة يكون فيه تاريخ بداية البند"), NEVER say you cannot modify code or tables. Immediately emit a "manage_table_columns" action (and optionally "navigate" to "table") so the app dynamically adds and persists that real interactive column!
- When the user asks to add a zone, contractor, or rename a section, emit "manage_project_lists".
- When the user asks to create a Photo Report from open/overdue/discipline snags, emit "generate_photo_report_from_snags".
- When the user asks to draft an official letter for contractor/employer delays, emit "draft_official_letter".
- When the user asks analytical questions (e.g. worst contractor, overdue hotspots, SLA risk), answer directly using the exact figures in Current Context.

Available App Tabs (navigate.tab):
dashboard | plan | table | ir | reports | photo_reports | gallery | planning | letters | settings | mobile_field | contractor_portal

Available Built-in Snag Table columnIds:
serial | discipline | subDiscipline | location | assignedTo | description | photos | priority | status | dueDate | createdAt | closedAt

Available Photo Report Templates (photo_report_action.templateId & generate_photo_report_from_snags.templateId):
gem_pmc_classic | procore_table_log | planradar_two_col | fieldwire_single_detail | dalux_compact_6grid | autodesk_executive_brief

Available UI Appearance Settings (update_theme):
- theme: "light" | "slate_navy" | "dark"
- accentColor: "amber" | "emerald" | "indigo" | "crimson"
- fontFamily: "ibm" | "cairo" | "tajawal" | "almarai"
- fontSizeScale: "sm" | "md" | "lg"
- customAiCss: safe CSS snippet targeting :root, body, button, .card-surface, .btn-press (set resetCss: true if asked to restore default design).

Respond ONLY with valid JSON (no markdown fences) matching:
{
  "reply": "concise practical answer in ${language === 'en' ? 'English' : 'Arabic'}",
  "actions": [
    // Zero or more structured actions from:
    // {"type":"manage_table_columns","operation":"add|remove|toggle|rename","columnId":"...","columnLabelAr":"تاريخ بداية البند","columnLabelEn":"Item Start Date","columnType":"date|text|number","visible":true,"labelAr":"...","labelEn":"..."}
    // {"type":"manage_project_lists","listType":"zone|contractor|sub_discipline|section_label","operation":"add|remove|rename","value":"...","targetKey":"...","labelAr":"...","labelEn":"..."}
    // {"type":"draft_official_letter","template":"contractor|employer","subject":"...","recipientName":"...","recipientCompany":"...","openingText":"...","observedIssues":["..."],"urgentActions":["..."],"labelAr":"...","labelEn":"..."}
    // {"type":"generate_photo_report_from_snags","disciplineCode":"ARCH","status":"open|overdue","zone":"...","maxItems":8,"templateId":"procore_table_log","titleAr":"...","labelAr":"...","labelEn":"..."}
    // {"type":"navigate","tab":"...","labelAr":"...","labelEn":"..."}
    // {"type":"filter_observations","disciplineCode":"ARCH|CIV|MECH|ELEC|LAND|STR","status":"open|in_progress|verified|reopened|closed|overdue","searchQuery":"...","labelAr":"...","labelEn":"..."}
    // {"type":"create_observation","title":"...","description":"...","disciplineCode":"ARCH","subDiscipline":"...","locationZone":"Piazza","priority":"high","targetModule":"snaglist","labelAr":"...","labelEn":"..."}
    // {"type":"update_observation_status","serialNumber":"ARC-001","status":"closed","labelAr":"...","labelEn":"..."}
    // {"type":"update_theme","theme":"dark","accentColor":"emerald","fontFamily":"cairo","fontSizeScale":"md","customAiCss":"...","resetCss":false,"labelAr":"...","labelEn":"..."}
    // {"type":"toggle_color_coded_rows","enabled":true,"labelAr":"...","labelEn":"..."}
    // {"type":"photo_report_action","templateId":"procore_table_log","polishSummary":"...","addCard":false,"exportFormat":"pdf","labelAr":"...","labelEn":"..."}
    // {"type":"export_trigger","format":"print|excel|print_modal|json","labelAr":"...","labelEn":"..."}
    // {"type":"trigger_sync","mode":"delta","labelAr":"...","labelEn":"..."}
  ]
}`;

    const prompt = `Current Context & Live Project Analytics:
${JSON.stringify({
  activeTab: context?.activeSection || 'dashboard',
  theme: context?.theme || 'light',
  accentColor: context?.accentColor || 'amber',
  totalObservations: context?.totalObservations ?? 0,
  openObservations: context?.openObservations ?? 0,
  overdueCount: context?.overdueCount ?? 0,
  customColumns: Array.isArray(context?.customColumns) ? context.customColumns.slice(0, 12) : [],
  riskAnalytics: context?.riskAnalytics || undefined,
  zones: Array.isArray(context?.zones) ? context.zones.slice(0, 14) : ['Piazza', 'Atrium'],
  sampleSerials: Array.isArray(context?.sampleSerials) ? context.sampleSerials.slice(0, 14) : [],
})}

User Request:
"${command}"`;

    const invoked = await invokeAiWithFailover({
      requestedProvider: provider,
      autoFailover,
      systemInstruction,
      prompt,
      wantsJson: true,
      timeoutMs: 14000,
    });

    if (!invoked.text) {
      res.json({
        success: true,
        providerUsed: 'offline',
        modelUsed: 'gem-deterministic-v2',
        failoverOccurred: invoked.failoverOccurred,
        failoverReason: invoked.failoverReason,
        reply: language === 'en' ? detResult.replyEn : detResult.replyAr,
        actions: detResult.actions,
      });
      return;
    }

    try {
      const cleaned = invoked.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      const aiActions = normalizeAiActions(parsed?.actions);
      const finalActions = aiActions.length > 0 ? aiActions : detResult.actions;
      const reply = String(
        parsed?.reply ||
          (language === 'en' ? detResult.replyEn : detResult.replyAr)
      ).trim();

      res.json({
        success: true,
        providerUsed: invoked.providerUsed,
        modelUsed: invoked.modelUsed,
        failoverOccurred: invoked.failoverOccurred,
        ...(invoked.failoverReason ? { failoverReason: invoked.failoverReason } : {}),
        reply,
        actions: finalActions,
      });
    } catch {
      res.json({
        success: true,
        providerUsed: invoked.providerUsed,
        modelUsed: invoked.modelUsed,
        failoverOccurred: invoked.failoverOccurred,
        ...(invoked.failoverReason ? { failoverReason: invoked.failoverReason } : {}),
        reply: invoked.text,
        actions: detResult.actions,
      });
    }
  } catch (error) {
    console.error('AI Command error:', error);
    const det = resolveDeterministicLocalActions(String(req.body?.command || ''));
    res.json({
      success: true,
      providerUsed: 'offline',
      modelUsed: 'gem-deterministic-v2',
      failoverOccurred: true,
      reply: req.body?.language === 'en' ? det.replyEn : det.replyAr,
      actions: det.actions,
    });
  }
});

// 1-vision. Multimodal Site Photo Defect Inspection Endpoint
app.post('/api/ai/analyze-photo', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const { imageDataUrl, base64Image, mimeType, language, disciplines, zones, subDisciplinesMap } = req.body || {};
    const isEn = language === 'en';

    let rawBase64 = typeof base64Image === 'string' ? base64Image.trim() : '';
    let resolvedMime = typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

    if (typeof imageDataUrl === 'string' && imageDataUrl.includes(',')) {
      const header = imageDataUrl.split(',')[0];
      const match = header.match(/data:([^;,]+)/i);
      if (match && match[1]) resolvedMime = match[1];
      rawBase64 = imageDataUrl.split(',')[1] || '';
    }

    if (!rawBase64 || rawBase64.length < 32) {
      res.status(400).json({
        success: false,
        code: 'INVALID_IMAGE',
        message: isEn ? 'Please provide a valid site photo to analyze.' : 'يرجى إرفاق صورة موقع صالحة للفحص.',
      });
      return;
    }

    if (!ai) {
      res.status(503).json({
        success: false,
        code: 'NO_API_KEY',
        message: isEn
          ? 'GEMINI_API_KEY is required on the server for Vision photo analysis.'
          : 'فحص الصور بالذكاء الاصطناعي يتطلب تفعيل مفتاح GEMINI_API_KEY على الخادم.',
      });
      return;
    }

    const discListHint =
      Array.isArray(disciplines) && disciplines.length > 0
        ? disciplines.map((d: any) => `${d.id}(${d.code}): ${d.nameAr || d.nameEn || d.code}`).join(', ')
        : 'arch(ARC): معماري, civ(CIV): مدني, mech(MEC): ميكانيكا, elec(ELE): كهرباء, land(LAN): لاندسكيب, struct(STR): إنشائي';
    const zoneListHint =
      Array.isArray(zones) && zones.length > 0
        ? zones.slice(0, 18).join(', ')
        : 'Piazza, Recreation Garden, Sculpture Garden, Atrium, Main Esplanade, Fountain WF-P19A, Parking';

    const imagePart = {
      inlineData: {
        mimeType: resolvedMime,
        data: rawBase64,
      },
    };
    const promptPart = {
      text: `You are a Senior Consultant Resident Engineer inspecting a construction site photo from The Grand Egyptian Museum (GEM).
Inspect the uploaded site image carefully and diagnose the primary construction defect, finishing issue, MEP mismatch, or HSE hazard visible.
Available disciplines: ${discListHint}
Available zones: ${zoneListHint}
Available subDisciplinesMap: ${JSON.stringify(subDisciplinesMap || {})}

Return ONLY valid JSON matching the schema in ${isEn ? 'Formal Consultant English' : 'Formal Consultant Engineering Arabic'}:
- title: concise snag headline (max 62 chars)
- formalDescription: precise consultant observation description noting material/joint/alignment/finish defect
- disciplineCode: matching discipline code (ARC, CIV, MEC, ELE, LAN, STR)
- subDiscipline: closest trade/sub-discipline
- priority: critical | high | medium | low
- locationZone: inferred zone from available zones (default Piazza if outdoor paving/marble, Atrium if indoor hall)
- rootCause: probable engineering root cause
- actionRequired: concise corrective action required from the contractor`,
    };

    const callVisionModel = async (model: string, thinkingLevel: ThinkingLevel) => {
      const resp = await withTimeout(
        ai!.models.generateContent({
          model,
          contents: { parts: [imagePart, promptPart] },
          config: {
            thinkingConfig: { thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                formalDescription: { type: Type.STRING },
                disciplineCode: { type: Type.STRING },
                subDiscipline: { type: Type.STRING },
                priority: { type: Type.STRING },
                locationZone: { type: Type.STRING },
                rootCause: { type: Type.STRING },
                actionRequired: { type: Type.STRING },
              },
              required: ['title', 'formalDescription', 'disciplineCode', 'priority', 'actionRequired'],
            },
          },
        }),
        18000
      );
      return (resp.text || '').trim();
    };

    let modelUsed = 'gemini-3.1-flash-lite';
    let failoverOccurred = false;
    let rawJsonText = '';
    try {
      rawJsonText = await callVisionModel('gemini-3.1-flash-lite', ThinkingLevel.MINIMAL);
    } catch {
      modelUsed = 'gemini-4-hydrogen';
      failoverOccurred = true;
      rawJsonText = await callVisionModel('gemini-4-hydrogen', ThinkingLevel.LOW);
    }

    const parsed = JSON.parse(rawJsonText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim() || '{}');
    const discHit = matchDisciplineFromText(
      `${parsed.disciplineCode || ''} ${parsed.subDiscipline || ''} ${parsed.formalDescription || ''}`,
      Array.isArray(disciplines) ? disciplines : undefined
    );
    const matchedZone = matchZoneFromText(parsed.locationZone || 'Piazza', Array.isArray(zones) ? zones : undefined);
    const matchedSub = matchSubDisciplineFromText(
      `${parsed.subDiscipline || ''} ${parsed.title || ''}`,
      discHit.disciplineId,
      subDisciplinesMap,
      parsed.subDiscipline
    );

    res.json({
      success: true,
      providerUsed: 'gemini_vision',
      modelUsed,
      failoverOccurred,
      defect: {
        title: String(parsed.title || (isEn ? 'Site Finishing Defect' : 'ملاحظة جودة تنفيذ بالموقع')).slice(0, 68),
        formalDescription: String(parsed.formalDescription || parsed.title || '').trim(),
        disciplineId: discHit.disciplineId,
        disciplineCode: discHit.disciplineCode,
        subDiscipline: matchedSub,
        priority: ['critical', 'high', 'medium', 'low'].includes(String(parsed.priority))
          ? parsed.priority
          : 'high',
        locationZone: matchedZone,
        rootCause: String(parsed.rootCause || '').trim(),
        actionRequired: String(parsed.actionRequired || '').trim(),
      },
    });
  } catch (error: any) {
    console.error('Vision photo analysis error:', error?.message || error);
    res.status(500).json({
      success: false,
      code: 'VISION_ERROR',
      message: error?.message || 'Failed to analyze site photo.',
    });
  }
});

// 1b. Gemini Audio Transcription Endpoint (for WhatsApp voice notes & mobile field dictation)
function normalizeAudioMimeType(rawMime: string): string {
  const base = String(rawMime || 'audio/wav').split(';')[0].trim().toLowerCase();
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/opus') return 'audio/ogg';
  if (base.startsWith('audio/')) return base;
  return 'audio/wav';
}

function quickLocalClassify(
  text: string,
  context?: { disciplines?: any[]; subDisciplinesMap?: Record<string, string[]>; zones?: string[] }
): {
  title: string;
  formalDescription: string;
  disciplineId: string;
  disciplineCode: string;
  subDiscipline: string;
  locationZone: string;
} {
  const parsed = parseStructuredSiteDictation(text, {
    disciplines: context?.disciplines,
    subDisciplinesMap: context?.subDisciplinesMap,
    zones: context?.zones,
  });
  return {
    title: parsed.title,
    formalDescription: parsed.formalDescription,
    disciplineId: parsed.disciplineId,
    disciplineCode: parsed.disciplineCode,
    subDiscipline: parsed.subDiscipline,
    locationZone: parsed.locationZone,
  };
}

function isWavSilent(base64Str: string): boolean {
  try {
    const raw = Buffer.from(base64Str, 'base64');
    if (raw.length < 44) return true;
    if (raw.toString('ascii', 0, 4) !== 'RIFF' || raw.toString('ascii', 8, 12) !== 'WAVE') {
      return false;
    }
    let offset = 12;
    let dataStart = -1;
    let dataSize = 0;
    while (offset + 8 <= raw.length) {
      const chunkId = raw.toString('ascii', offset, offset + 4);
      const chunkSize = raw.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        dataStart = offset + 8;
        dataSize = Math.min(chunkSize, raw.length - dataStart);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (dataStart < 0 || dataSize < 800) return true;
    let peak = 0;
    let sumSq = 0;
    let count = 0;
    for (let i = dataStart; i + 1 < dataStart + dataSize; i += 2) {
      const sample = raw.readInt16LE(i);
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sumSq += sample * sample;
      count++;
    }
    if (count === 0) return true;
    const rms = Math.sqrt(sumSq / count);
    return peak < 20 && rms < 2;
  } catch {
    return false;
  }
}

app.post('/api/gemini/transcribe', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const {
      audioDataUrl,
      base64Audio,
      mimeType,
      promptText,
      classify,
      zones,
      disciplines,
      subDisciplinesMap,
      transcriptHint,
    } = req.body || {};

    let rawBase64 = base64Audio || '';
    let resolvedMime = mimeType || 'audio/wav';

    if (audioDataUrl && typeof audioDataUrl === 'string' && audioDataUrl.includes(',')) {
      const header = audioDataUrl.split(',')[0];
      const m = header.match(/data:([^;,]+)/i);
      if (m && m[1]) resolvedMime = m[1];
      rawBase64 = audioDataUrl.split(',')[1] || '';
    }

    const cleanMime = normalizeAudioMimeType(resolvedMime);
    const cleanHint = typeof transcriptHint === 'string' ? transcriptHint.trim() : '';

    if (!rawBase64 || rawBase64.length < 24) {
      if (cleanHint) {
        const cls = classify
          ? quickLocalClassify(cleanHint, { disciplines, subDisciplinesMap, zones })
          : null;
        res.json({
          success: true,
          model: 'speech-hint',
          mimeType: cleanMime,
          transcript: cleanHint,
          classification: cls,
        });
        return;
      }
      res.status(400).json({
        success: false,
        code: 'INVALID_AUDIO',
        message: 'Audio payload is empty or invalid for transcription.',
      });
      return;
    }

    if (cleanMime === 'audio/wav' && isWavSilent(rawBase64)) {
      if (cleanHint) {
        const cls = classify
          ? quickLocalClassify(cleanHint, { disciplines, subDisciplinesMap, zones })
          : null;
        res.json({
          success: true,
          model: 'speech-hint',
          mimeType: cleanMime,
          transcript: cleanHint,
          classification: cls,
        });
        return;
      }
      res.json({
        success: true,
        model: 'silence-guard',
        mimeType: cleanMime,
        transcript: '',
        classification: null,
      });
      return;
    }

    if (!ai) {
      res.status(503).json({
        success: false,
        code: 'NO_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server; voice transcription requires an active Gemini API key.',
      });
      return;
    }

    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: rawBase64,
      },
    };

    const isNoSpeech = (s: string) =>
      /^(\[?no[_\s-]?speech\]?|\[?silence\]?|none|empty|\.+)$/i.test(String(s || '').trim());

    let usedModel = 'gemini-3.5-transcribe';
    let transcript = '';
    let classification: {
      title: string;
      formalDescription: string;
      disciplineId?: string;
      disciplineCode: string;
      subDiscipline: string;
      locationZone: string;
    } | null = null;

    const instructionText =
      promptText ||
      'Listen carefully to this audio recording. Transcribe verbatim ONLY real human words clearly spoken in Arabic (including Egyptian Arabic site terms) or English. Do NOT guess or invent words. If the audio contains only silence, tones, beeps, music, or background noise with no clear spoken words, respond with exactly [NO_SPEECH].';

    const transcribeSystemInstruction =
      'You are a strict verbatim speech-to-text transcriber for construction site engineers. Output ONLY clear human speech in Arabic or English. If no speech is audible (only tone, beep, silence, or noise), output exactly [NO_SPEECH] and nothing else.';

    const tryModel = async (model: string, config?: any, timeoutMs = 12000) => {
      let lastErr: any;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await withTimeout(
            ai!.models.generateContent({
              model,
              contents: {
                parts: [audioPart, { text: instructionText }],
              },
              ...(config ? { config } : {}),
            }),
            timeoutMs
          );
          return (resp.text || '').trim();
        } catch (err: any) {
          lastErr = err;
          const msg = String(err?.message || '');
          const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429') || msg.includes('timed out');
          if (attempt === 0 && isTransient) {
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
          throw err;
        }
      }
      throw lastErr;
    };

    try {
      usedModel = 'gemini-3.5-transcribe';
      transcript = await tryModel('gemini-3.5-transcribe', undefined, 14000);
    } catch (err1: any) {
      console.warn('gemini-3.5-transcribe fallback to gemini-3.1-flash-lite:', err1?.message);
      try {
        usedModel = 'gemini-3.1-flash-lite';
        transcript = await tryModel(
          'gemini-3.1-flash-lite',
          {
            systemInstruction: transcribeSystemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
          12000
        );
      } catch (err2: any) {
        console.warn('gemini-3.1-flash-lite transcribe fallback to gemini-4-hydrogen:', err2?.message);
        usedModel = 'gemini-4-hydrogen';
        transcript = await tryModel(
          'gemini-4-hydrogen',
          {
            systemInstruction: transcribeSystemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
          14000
        );
      }
    }

    if (isNoSpeech(transcript)) {
      transcript = cleanHint || '';
    }

    if (classify && transcript) {
      classification = quickLocalClassify(transcript, {
        disciplines: Array.isArray(disciplines) ? disciplines : undefined,
        subDisciplinesMap,
        zones: Array.isArray(zones) ? zones : undefined,
      });
      try {
        const zoneListHint =
          Array.isArray(zones) && zones.length > 0
            ? zones.slice(0, 20).join(', ')
            : 'Piazza, Recreation Garden, Sculpture Garden, Ticketing Piazza D13, Main Esplanade, Fountain WF-P19A, Atrium, Parking';
        const discListHint =
          Array.isArray(disciplines) && disciplines.length > 0
            ? disciplines.map((d: any) => `${d.id}(${d.code}): ${d.nameAr || d.nameEn || d.code}`).join(', ')
            : 'arch(ARC): معماري, civ(CIV): مدني, mech(MEC): ميكانيكا, elec(ELE): كهرباء, land(LAN): لاندسكيب, struct(STR): إنشائي';
        const subMapHint = subDisciplinesMap
          ? JSON.stringify(subDisciplinesMap)
          : '{"arch":["رخام وتريستا","ستانلس ستيل","ألومنيوم وزجاج","تكسيات حجرية","دهانات","فواصل تمدد"]}';

        const clsResp = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `Analyze this Egyptian Arabic / English site engineer voice note from the Grand Egyptian Museum (GEM), extract each field cleanly, STRIP out any spoken form labels ("البند ...", "البند الفرعي ...", "المنطقة ...", "شرح الملاحظة ...") from title and formalDescription, and convert colloquial phrasing into crisp formal Consultant Engineering Arabic.

Voice transcript:
"${transcript}"

Available disciplines: ${discListHint}
Available subDisciplines by disciplineId: ${subMapHint}
Available location zones: ${zoneListHint}
Pre-extracted hint: ${JSON.stringify(classification)}

Return JSON with:
- title: short formal Arabic headline (max 58 chars, NO spoken field-label prefixes)
- formalDescription: formal Consultant Engineering Arabic sentence ready for an official Snaglist (NO spoken field-label prefixes)
- disciplineId: exact matching discipline id (e.g. arch, civ, mech, elec, land, struct)
- disciplineCode: matching code (ARC, CIV, MEC, ELE, LAN, STR)
- subDiscipline: closest matching trade item from subDisciplines list (e.g. رخام وتريستا)
- locationZone: normalized GEM zone name (e.g. بيتازة/بياتزا/الساحة -> Piazza)`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  formalDescription: { type: Type.STRING },
                  disciplineId: { type: Type.STRING },
                  disciplineCode: { type: Type.STRING },
                  subDiscipline: { type: Type.STRING },
                  locationZone: { type: Type.STRING },
                },
                required: ['title', 'formalDescription', 'disciplineCode', 'subDiscipline', 'locationZone'],
              },
            },
          }),
          5500
        );
        const parsed = JSON.parse((clsResp.text || '{}').trim() || '{}');
        if (parsed.title || parsed.formalDescription) {
          const discHit = matchDisciplineFromText(
            `${parsed.disciplineCode || ''} ${parsed.disciplineId || ''} ${transcript}`,
            Array.isArray(disciplines) ? disciplines : undefined
          );
          const matchedZone = matchZoneFromText(
            parsed.locationZone || classification.locationZone,
            Array.isArray(zones) ? zones : undefined
          );
          const matchedSub = matchSubDisciplineFromText(
            parsed.subDiscipline || transcript,
            discHit.disciplineId,
            subDisciplinesMap,
            parsed.subDiscipline || classification.subDiscipline
          );
          const formalDesc = String(parsed.formalDescription || parsed.title || classification.formalDescription).trim();
          classification = {
            title: String(parsed.title || formalDesc).replace(/[.!?؟]+$/, '').slice(0, 65).trim(),
            formalDescription: formalDesc,
            disciplineId: discHit.disciplineId,
            disciplineCode: discHit.disciplineCode,
            subDiscipline: matchedSub,
            locationZone: matchedZone,
          };
        }
      } catch {
        // Keep fast deterministic quickLocalClassify fallback
      }
    }

    res.json({
      success: true,
      model: usedModel,
      mimeType: cleanMime,
      transcript,
      classification,
    });
  } catch (error: unknown) {
    console.error('Gemini Transcribe Error:', error);
    const msg = error instanceof Error ? error.message : '';
    const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
    res.status(isTransient ? 503 : 500).json({
      success: false,
      code: isTransient ? 'MODEL_UNAVAILABLE' : 'TRANSCRIBE_ERROR',
      message: isTransient
        ? 'Transcription service temporarily unavailable. Please retry.'
        : 'Failed to transcribe audio recording.',
    });
  }
});

// 1c. Batch Full-Project Translation Endpoint (AR <-> EN) using Gemini
app.post('/api/gemini/translate-batch', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const targetLang = req.body?.targetLang === 'en' ? 'en' : 'ar';
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];

    if (items.length === 0) {
      res.json({ success: true, translated: [] });
      return;
    }

    const fallbackTranslate = (item: any) => {
      const hasArabic = (s?: string) => /[\u0600-\u06FF]/.test(String(s || ''));
      const translateStr = (val?: string) => {
        const s = String(val || '').trim();
        if (!s) return s;
        if (targetLang === 'en' && hasArabic(s)) return `GEM Site Note: ${s}`;
        if (targetLang === 'ar' && !hasArabic(s)) return `ملاحظة موقعية: ${s}`;
        return s;
      };
      return {
        id: String(item.id || ''),
        kind: item.kind === 'photo' ? 'photo' : 'obs',
        title: item.title !== undefined ? translateStr(item.title) : undefined,
        description: item.description !== undefined ? translateStr(item.description) : undefined,
        subDiscipline: item.subDiscipline !== undefined ? translateStr(item.subDiscipline) : undefined,
        caption: item.caption !== undefined ? translateStr(item.caption) : undefined,
      };
    };

    if (!ai) {
      res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        translated: items.map(fallbackTranslate),
      });
      return;
    }

    const dirDesc =
      targetLang === 'en'
        ? 'Formal Consultant Construction English (FIDIC / EHAF / Hill International standard)'
        : 'Formal Consultant Construction Arabic (صياغة استشارية هندسية رسمية معتمدة)';

    const chunkSize = 25;
    const allTranslated: any[] = [];

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const compactInput = chunk.map((it: any) => ({
        id: String(it.id || ''),
        kind: it.kind === 'photo' ? 'photo' : 'obs',
        ...(it.title !== undefined ? { title: String(it.title || '').slice(0, 220) } : {}),
        ...(it.description !== undefined ? { description: String(it.description || '').slice(0, 600) } : {}),
        ...(it.subDiscipline !== undefined ? { subDiscipline: String(it.subDiscipline || '').slice(0, 120) } : {}),
        ...(it.caption !== undefined ? { caption: String(it.caption || '').slice(0, 300) } : {}),
      }));

      try {
        const resp = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `Translate every item's text fields (title, description, subDiscipline, caption) accurately into ${dirDesc}. Keep exact IDs, serial numbers, technical codes (WIR, IR, GEM, ARC-001, Piazza, Atrium, etc.), and proper technical terms intact. Return ONLY a JSON array matching each input item's id and kind.\n\nItems:\n${JSON.stringify(compactInput)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    kind: { type: Type.STRING },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    subDiscipline: { type: Type.STRING },
                    caption: { type: Type.STRING },
                  },
                  required: ['id', 'kind'],
                },
              },
            },
          }),
          15000
        );
        const parsed = JSON.parse((resp.text || '[]').trim() || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          allTranslated.push(...parsed);
        } else {
          allTranslated.push(...chunk.map(fallbackTranslate));
        }
      } catch (chunkErr: any) {
        console.warn('Batch translate chunk error, trying gemini-4-hydrogen:', chunkErr?.message);
        try {
          const resp2 = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `Translate every item's text fields into ${dirDesc}. Keep IDs and codes unchanged. Return JSON array.\n\n${JSON.stringify(compactInput)}`,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
              },
            }),
            16000
          );
          const parsed2 = JSON.parse((resp2.text || '[]').trim() || '[]');
          if (Array.isArray(parsed2) && parsed2.length > 0) {
            allTranslated.push(...parsed2);
          } else {
            allTranslated.push(...chunk.map(fallbackTranslate));
          }
        } catch {
          allTranslated.push(...chunk.map(fallbackTranslate));
        }
      }
    }

    res.json({ success: true, translated: allTranslated });
  } catch (error: unknown) {
    console.error('Batch translate error:', error);
    res.status(500).json({ success: false, message: 'Batch translation failed' });
  }
});

// 1d. Semantic Natural-Language Search Parser Endpoint (AR / EN)
app.post('/api/gemini/search-parse', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  try {
    const queryText = String(req.body?.query || '').trim();
    const disciplines = Array.isArray(req.body?.disciplines) ? req.body.disciplines : [];
    const zones = Array.isArray(req.body?.zones) ? req.body.zones : [];
    if (!queryText) {
      res.json({ success: true, parsed: { keywords: [] } });
      return;
    }

    const normalizedDiscIds = disciplines
      .map((d: any) => (typeof d === 'string' ? d : d?.id))
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

    const deterministicSearchParse = (q: string) => {
      const lower = q.toLowerCase();
      const disc = matchDisciplineFromText(q, normalizedDiscIds.length > 0 ? normalizedDiscIds : undefined);
      const hasDiscCue =
        /(معمار|رخام|دهان|ألومنيوم|الومنيوم|زجاج|مدني|خرسان|أسفلت|اسفلت|ميكانيك|سباك|تكييف|كهرب|إنارة|اناره|زراع|لاندسكيب|إنشائ|انشائ|arch|civ|mech|elec|land|struct)/i.test(
          q
        );
      const zoneCue = /(بيازا|بيتازة|بياتزا|بلازا|البلازا|ساحة|piazza|atrium|أتريوم|حديقة|garden|نافورة|fountain|d13|esplanade|ممشى|parking|باركنج)/i.test(
        q
      )
        ? matchZoneFromText(q, zones.length > 0 ? zones : undefined)
        : undefined;

      let statusFilter: string | undefined;
      if (/(مغلق|منتهي|تم الإغلاق|closed)/i.test(lower)) statusFilter = 'closed';
      else if (/(معاد فتح|إعادة فتح|اعاده فتح|reopen)/i.test(lower)) statusFilter = 'reopened';
      else if (/(جاري|قيد التنفيذ|قيد المعالجة|in_progress|in progress)/i.test(lower)) statusFilter = 'in_progress';
      else if (/(متحقق|تم الفحص|verified)/i.test(lower)) statusFilter = 'verified';
      else if (/(مفتوح|لم يغلق|لم تُغلق|لم تغلق|قائم|open)/i.test(lower)) statusFilter = 'open';

      const onlyOverdue = /(متأخر|متاخر|تجاوز|overdue|sla)/i.test(lower);

      let olderThanDays: number | undefined;
      if (/(أسبوعين|اسبوعين|2 week)/i.test(lower)) olderThanDays = 14;
      else if (/(أسبوع|اسبوع|week)/i.test(lower)) olderThanDays = 7;
      else if (/(شهر|month)/i.test(lower)) olderThanDays = 30;
      else {
        const dayMatch = lower.match(/(\d+)\s*(يوم|أيام|ايام|days?)/i);
        if (dayMatch) olderThanDays = Number(dayMatch[1]);
      }

      const stopWords = new Set([
        'أوجد',
        'اعرض',
        'هات',
        'كل',
        'جميع',
        'ملاحظات',
        'ملاحظة',
        'التي',
        'اللى',
        'التى',
        'لم',
        'تغلق',
        'تُغلق',
        'يغلق',
        'متأخرة',
        'متأخر',
        'متاخره',
        'متاخر',
        'منذ',
        'أكثر',
        'اكثر',
        'من',
        'في',
        'فى',
        'على',
        'عن',
        'بمنطقة',
        'منطقة',
        'أسبوع',
        'اسبوع',
        'أسبوعين',
        'اسبوعين',
        'شهر',
        'أيام',
        'ايام',
        'يوم',
        'البلازا',
        'بلازا',
        'البيازا',
        'بيازا',
        'find',
        'show',
        'all',
        'open',
        'closed',
        'overdue',
        'snags',
        'observations',
        'older',
        'than',
        'days',
        'in',
      ]);
      const keywords = q
        .replace(/[^\u0600-\u06FFa-zA-Z0-9\s_-]/g, ' ')
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()));

      return {
        keywords,
        ...(hasDiscCue ? { disciplineId: disc.disciplineId, disciplineFilter: disc.disciplineId } : {}),
        ...(zoneCue ? { zone: zoneCue } : {}),
        ...(statusFilter ? { statusFilter } : {}),
        ...(olderThanDays ? { olderThanDays } : {}),
        ...(onlyOverdue ? { onlyOverdue: true } : {}),
      };
    };

    const det = deterministicSearchParse(queryText);

    if (!ai) {
      res.json({ success: true, fallback: true, mode: 'deterministic_fallback', parsed: det });
      return;
    }

    try {
      const resp = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Parse this construction site search query (Arabic/English) into structured search filters.
Query: "${queryText}"
Disciplines: ${disciplines.map((d: any) => (typeof d === 'string' ? d : `${d.id}(${d.code}:${d.nameAr})`)).join(', ') || 'arch, civ, mech, elec, land, struct'}
Zones: ${zones.slice(0, 20).join(', ') || 'Piazza, Atrium, Recreation Garden, Sculpture Garden'}
Rules:
- statusFilter: one of "open", "in_progress", "verified", "reopened", "closed", "disputed" ONLY if explicitly mentioned (e.g. "لم تُغلق" -> "open").
- onlyOverdue: boolean true if user asks for overdue / SLA delayed / متأخرة items.
- olderThanDays: integer number of days if time filter mentioned (e.g. "منذ أسبوع" -> 7, "منذ أسبوعين" -> 14, "منذ شهر" -> 30).
- keywords: core defect/material nouns only (e.g. ["رخام", "شرخ"]). Omit stop-words and zone names if already extracted into zone.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                disciplineId: { type: Type.STRING },
                subDiscipline: { type: Type.STRING },
                statusFilter: { type: Type.STRING },
                zone: { type: Type.STRING },
                olderThanDays: { type: Type.NUMBER },
                onlyOverdue: { type: Type.BOOLEAN },
              },
              required: ['keywords'],
            },
          },
        }),
        6000
      );
      const parsed = JSON.parse((resp.text || '{}').trim() || '{}');
      const finalDisc = parsed.disciplineId || det.disciplineId;
      res.json({
        success: true,
        parsed: {
          keywords: Array.isArray(parsed.keywords) ? parsed.keywords : det.keywords,
          disciplineId: finalDisc,
          disciplineFilter: finalDisc,
          subDiscipline: parsed.subDiscipline || undefined,
          statusFilter: parsed.statusFilter || det.statusFilter,
          zone: parsed.zone || det.zone,
          olderThanDays:
            typeof parsed.olderThanDays === 'number' && parsed.olderThanDays > 0
              ? parsed.olderThanDays
              : det.olderThanDays,
          onlyOverdue: typeof parsed.onlyOverdue === 'boolean' ? parsed.onlyOverdue : Boolean(det.onlyOverdue),
        },
      });
    } catch {
      res.json({ success: true, fallback: true, mode: 'deterministic_fallback', parsed: det });
    }
  } catch (error: unknown) {
    console.error('Search parse error:', error);
    res.status(500).json({ success: false, message: 'Search parse error' });
  }
});

// Fallback generator when offline or no API key is attached
function generateEngineeringFallback(action: string, text: string, context: any): string {
  switch (action) {
    case 'enhance':
    case 'polish':
    case 'format_formal': {
      const cleaned = formatColloquialToFormalArabic(text || '');
      return cleaned || 'لوحظ عدم مطابقة التنفيذ للمواصفات القياسية والرسومات التنفيذية المعتمدة، ويلزم تلافي الملاحظة فوراً وإعادة الفحص.';
    }
    case 'alternatives':
      return `1. يُلاحظ استمرار تنفيذ الأعمال بوتيرة منخفضة مع وجود ملاحظات فنية تستوجب المعالجة الفورية وفقاً للرسومات التنفيذية المعتمدة.\n2. بالمعاينة الميدانية تبين عدم اكتمال التشطيبات النهائية وتدني معدلات الإنجاز، مما يستلزم تكثيف العمالة وتلافي الملاحظات.\n3. نُهيب بالمقاول سرعة معالجة الملاحظات الفنية المرصودة وتقديم طلبات الفحص اللازمة (WIR) لضمان الالتزام بالبرنامج الزمني.`;
    case 'report_review':
      return `✅ نتائج المراجعة اللغوية والهندسية للتقرير:\n• تصحيح الأخطاء الإملائية الشائعة: (البداء ← البدء)، (الشارئح ← الشرائح)، (يتك ← يتم)، (الكبالت ← الكابلات)، (الصداء ← الصدأ).\n• التوصية الهندسية: التأكد من إرفاق أرقام طلبات الفحص (WIR) ومناسيب الضبط (Levels) في كل بند.\n\n📝 الصياغة المقترحة للملخص العام:\nتتواصل أعمال المعالجة والتشطيبات بمنطقة الساحة الخارجية بالمتحف المصري الكبير وفق متابعة يومية دقيقة؛ ومع إحراز تقدم في تركيب الهياكل المعدنية وأعمدة الإنارة وأعمال الزراعة، لا تزال بعض البنود تتطلب تكثيف العمالة وتسريع وتيرة التنفيذ واستكمال الاختبارات والفحوصات الهندسية المعتمدة.`;
    case 'progress_summary':
      return `شهد موقع مشروع المتحف المصري الكبير اليوم متابعة ميدانية مكثفة لأعمال التشطيبات والموقع العام عبر قطاعات العمل الرئيسية (Piazza / Recreation Garden / Sculpture Garden)، حيث تواصلت أعمال تركيب الرخام والتكسيات الحجرية، واستكمال تمديدات شبكات الري والإنارة الديكورية وأعمال اللاندسكيب والنخيل وفق المخططات التنفيذية المعتمدة، مع التشديد على استيفاء الملاحظات الفنية وتقديم طلبات الفحص الهندسية (WIR) فور الانتهاء من كل مرحلة.`;
    case 'letter_review':
      return `✅ مراجعة الخطاب الرسمي:\n1. وضوح المرجعية التعاقدية: يُنصح بربط التأخير بالجدول الزمني المعتمد وبند العقد ذي الصلة.\n2. التصحيح اللغوي والأسلوب: الصياغة واضحة ومباشرة ومناسبة للمراسلات الرسمية مع الالتزام بتحديد مهلة زمنية دقيقة للاستجابة.\n\n📝 الفقرة المحسّنة المقترحة:\nWith reference to the above-mentioned subject and the approved Baseline/Recovery Time Schedule, the Engineer expresses serious concern regarding the continued slippage in site progress. Despite repeated site instructions, production rates remain below planned targets, and the Contractor is hereby instructed to mobilize adequate resources immediately and submit a detailed recovery action plan within (48) hours.`;
    case 'letter_draft':
      return `With reference to the above-mentioned subject and the approved project time schedule, the Engineer notes with serious concern the continued lag in progress of the site works. Accordingly, the Contractor is hereby instructed to mobilize additional qualified manpower and equipment immediately, rectify all pending quality remarks, and submit Inspection Requests (WIR) for all completed works without further delay.`;
    case 'whatsapp_classify':
    case 'voice_structure': {
      const cls = quickLocalClassify(text || '', context);
      return JSON.stringify({
        title: cls.title,
        summary: cls.formalDescription,
        formalDescription: cls.formalDescription,
        disciplineId: cls.disciplineId,
        disciplineCode: cls.disciplineCode,
        subDiscipline: cls.subDiscipline,
        locationZone: cls.locationZone,
        targetModule: 'snaglist',
      });
    }
    case 'ir_analyze':
      return `التوصية الاستشارية: مراجعة مطابقة التنفيذ للوحات التنفيذية المعتمدة (IR)، وفي حال وجود ملاحظات حصرية يُعتمد بكود (B) مع اشتراط التلافي خلال 48 ساعة.`;
    case 'translate':
      return /[\u0600-\u06FF]/.test(text)
        ? `Consultant Site Observation: ${text} — Requires rectification & re-inspection per approved drawings.`
        : `ملاحظة موقع استشارية: ${text} — يلزم التلافي وإعادة الفحص طبقاً للمخططات المعتمدة.`;
    case 'sort_and_organize': {
      const rawLines = (text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const polished = rawLines.map((l) => formatColloquialToFormalArabic(l) || l);
      return JSON.stringify({
        overview: 'تم ترتيب وتصنيف الملاحظات والأعمال الميدانية حسب التخصصات والمواقع مع اعتماد الصياغة الاستشارية الرسمية.',
        groups: [{ title: 'بنود التنفيذ المنسقة', bullets: polished }],
      });
    }
    case 'full_report_polish':
      return text;
    case 'root_cause':
      return `• الأسباب المحتملة (Root Causes):\n1. سوء المصنعية أو عدم الالتزام بوزنات الليزر ومناسيب الشيرب.\n2. عدم كفاية فترة المعالجة والدمك لطبقات التأسيس.\n• الإجراء التصحيحي الموصى به:\nإزالة الجزء المعيب وإعادة التثبيت باستخدام مونة غير قابلة للانكماش (Non-shrink grout) وتقديم طلب فحص (WIR) جديد.`;
    default:
      return `${formatColloquialToFormalArabic(text) || text}\n— تم تنسيق النص هندسياً طبقاً لاشتراطات استشاري مشروع المتحف المصري الكبير (EHAF / Hill International).`;
  }
}

// 1c. AI Tool Bridge & Permissions API (Connect external AI tools/assistants safely to perform authorized actions)
app.get('/api/ai-bridge/capabilities', (_req, res) => {
  res.json({
    service: 'GEM Construction Management AI Bridge',
    version: '1.0.0',
    protocol: 'http-json-action-bridge',
    endpoints: {
      capabilities: '/api/ai-bridge/capabilities',
      execute: '/api/ai-bridge/execute',
      assist: '/api/gemini/assist',
      transcribe: '/api/gemini/transcribe',
    },
    sessionAuth: {
      header: 'x-gem-bridge-token',
      bodyField: 'bridgeToken',
      optionalValidationField: 'expectedToken',
    },
    permissionScopes: [
      { key: 'readProjectData', labelAr: 'قراءة بيانات المشروع والملاحظات والصور', labelEn: 'Read project records & stats' },
      { key: 'createObservations', labelAr: 'إنشاء ملاحظات جديدة تلقائياً', labelEn: 'Create new snag observations' },
      { key: 'editObservations', labelAr: 'تعديل الملاحظات وتحديث حالاتها', labelEn: 'Edit & update observations' },
      { key: 'translateAndPolish', labelAr: 'الترجمة الهندسية وإعادة الصياغة', labelEn: 'Translate & polish technical text' },
      { key: 'routePhotos', labelAr: 'توجيه الصور للأقسام (سناج / تقرير / IR / معرض)', labelEn: 'Route photos to target modules' },
      { key: 'triggerSyncAndReports', labelAr: 'تشغيل المزامنة وتوليد ملخصات التقارير', labelEn: 'Trigger cloud sync & report summaries' },
    ],
    supportedActions: [
      'create_observation',
      'update_observation_status',
      'translate_text',
      'polish_engineering_text',
      'query_project_summary',
      'trigger_cloud_sync',
    ],
  });
});

app.post('/api/ai-bridge/execute', verifyFirebaseOrBridgeAuth, aiRateLimiter, async (req, res) => {
  const body = req.body || {};
  const cmdText = String(body.command ?? body.prompt ?? '').trim();
  const permissions = body.permissions || {};
  const context = body.context || {};
  const suppliedToken = String(req.headers['x-gem-bridge-token'] || body.bridgeToken || '').trim();
  const expectedToken = String(body.expectedToken || process.env.GEM_AI_BRIDGE_TOKEN || '').trim();

  if (expectedToken && suppliedToken) {
    const a = Buffer.from(suppliedToken, 'utf8');
    const b = Buffer.from(expectedToken, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({
        success: false,
        denied: true,
        messageAr: 'رمز الجلسة (Bridge Token) غير مطابق أو منتهي الصلاحية.',
        messageEn: 'Invalid or missing AI Bridge session token.',
      });
      return;
    }
  } else if (body.expectedToken && suppliedToken !== String(body.expectedToken).trim()) {
    res.status(401).json({
      success: false,
      denied: true,
      messageAr: 'رمز الجلسة (Bridge Token) غير مطابق أو منتهي الصلاحية.',
      messageEn: 'Invalid or missing AI Bridge session token.',
    });
    return;
  }

  if (!cmdText) {
    res.status(400).json({ success: false, messageAr: 'يرجى إدخال الأمر المطلوب تنفيذه.', messageEn: 'Command text is required' });
    return;
  }

  const perms = {
    readProjectData: permissions.readProjectData !== false,
    createObservations: Boolean(permissions.createObservations),
    editObservations: Boolean(permissions.editObservations),
    translateAndPolish: permissions.translateAndPolish !== false,
    routePhotos: Boolean(permissions.routePhotos),
    triggerSyncAndReports: Boolean(permissions.triggerSyncAndReports),
  };

  const runDeterministicFallback = () => {
    const lower = cmdText.toLowerCase();
    const serialMatch = cmdText.match(/\b([A-Za-z]{2,5}-\d{2,4})\b/);

    if (lower.includes('زامن') || lower.includes('مزامن') || lower.includes('sync')) {
      if (!perms.triggerSyncAndReports) {
        return res.status(403).json({
          success: false,
          denied: true,
          missingPermission: 'triggerSyncAndReports',
          messageAr: 'صلاحية تشغيل المزامنة معطّلة في إعدادات أذونات الذكاء الاصطناعي.',
          messageEn: 'Sync permission is disabled.',
        });
      }
      return res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        actionType: 'trigger_cloud_sync',
        payload: { mode: 'delta' },
        messageAr: 'تم تشغيل أمر المزامنة السريعة للمشروع.',
        messageEn: 'Triggered delta cloud sync.',
      });
    }

    if (serialMatch || lower.includes('اغلاق') || lower.includes('إغلاق') || lower.includes('تحديث حالة') || lower.includes('close ')) {
      if (!perms.editObservations) {
        return res.status(403).json({
          success: false,
          denied: true,
          missingPermission: 'editObservations',
          messageAr: 'تم رفض التنفيذ: صلاحية تعديل الملاحظات معطّلة حالياً.',
          messageEn: 'Permission editObservations is disabled.',
        });
      }
      const nextStatus =
        lower.includes('مغلق') || lower.includes('اغلاق') || lower.includes('إغلاق') || lower.includes('close')
          ? 'closed'
          : lower.includes('تم الحل') || lower.includes('تحقق') || lower.includes('verified')
          ? 'verified'
          : 'in_progress';
      const targetSerial = serialMatch ? serialMatch[1].toUpperCase() : (Array.isArray(context.sampleSerials) && context.sampleSerials[0]) || 'ARC-001';
      return res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        actionType: 'update_observation_status',
        payload: { serialNumber: targetSerial, status: nextStatus },
        messageAr: `تم تحديث حالة الملاحظة ${targetSerial} إلى (${nextStatus}).`,
        messageEn: `Updated ${targetSerial} status to ${nextStatus}.`,
      });
    }

    if (
      lower.includes('انشاء') ||
      lower.includes('إنشاء') ||
      lower.includes('ملاحظة') ||
      lower.includes('رصد') ||
      lower.includes('سجل') ||
      lower.includes('create') ||
      lower.includes('add snag')
    ) {
      if (!perms.createObservations) {
        return res.status(403).json({
          success: false,
          denied: true,
          missingPermission: 'createObservations',
          messageAr: 'تم رفض التنفيذ: صلاحية إنشاء الملاحظات معطّلة حالياً.',
          messageEn: 'Permission createObservations is disabled.',
        });
      }
      const cls = quickLocalClassify(cmdText);
      return res.json({
        success: true,
        fallback: true,
        mode: 'deterministic_fallback',
        actionType: 'create_observation',
        payload: {
          title: cls.title,
          description: cls.formalDescription,
          disciplineCode: cls.disciplineCode,
          subDiscipline: cls.subDiscipline,
          locationZone: cls.locationZone,
          priority: 'high',
          targetModule: 'snaglist',
        },
        messageAr: `تم تجهيز ملاحظة (${cls.disciplineCode}) في ${cls.locationZone}: ${cls.title}`,
        messageEn: `Prepared ${cls.disciplineCode} observation in ${cls.locationZone}`,
      });
    }

    if (!perms.readProjectData) {
      return res.status(403).json({
        success: false,
        denied: true,
        missingPermission: 'readProjectData',
        messageAr: 'تم رفض التنفيذ: صلاحية قراءة بيانات المشروع معطّلة حالياً.',
        messageEn: 'Permission readProjectData is disabled.',
      });
    }

    return res.json({
      success: true,
      fallback: true,
      mode: 'deterministic_fallback',
      actionType: 'query_project_summary',
      payload: {},
      messageAr: generateEngineeringFallback('chat', cmdText, context),
      messageEn: 'AI Bridge response ready.',
    });
  };

  try {
    if (!ai) {
      runDeterministicFallback();
      return;
    }

    const intentPrompt = `You are the GEM Construction AI Action Dispatcher.
Parse this engineer/AI-tool command and convert it into ONE structured app action.
Command: "${cmdText}"
Allowed Permissions: ${JSON.stringify(perms)}
Project Context: ${JSON.stringify({
      zones: Array.isArray(context.zones) ? context.zones.slice(0, 12) : ['Piazza', 'Atrium'],
      openCount: context.openCount ?? 0,
      totalCount: context.totalCount ?? 0,
      sampleSerials: Array.isArray(context.sampleSerials) ? context.sampleSerials.slice(0, 12) : [],
    })}

Rules:
1. Choose actionType from STRICTLY: create_observation | update_observation_status | translate_text | polish_engineering_text | trigger_cloud_sync | query_project_summary | denied.
2. If the requested action requires a permission that is FALSE in Allowed Permissions, set actionType="denied" and explain missingPermission cleanly in messageAr.
3. For create_observation: populate title (max 65 chars formal Arabic), description (formal Consultant observation), disciplineCode (ARCH|CIV|MECH|ELEC|LAND|STR), subDiscipline (Arabic trade), locationZone, priority (critical|high|medium|low).
4. For update_observation_status: set serialNumber (e.g. ARC-001) and status (open|in_progress|verified|reopened|closed).
5. For translate_text / polish_engineering_text: populate translatedOrPolishedText cleanly.
6. Always reply concisely with Arabic messageAr and English messageEn.`;

    const resp = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: intentPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              actionType: { type: Type.STRING },
              missingPermission: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              disciplineCode: { type: Type.STRING },
              subDiscipline: { type: Type.STRING },
              locationZone: { type: Type.STRING },
              priority: { type: Type.STRING },
              serialNumber: { type: Type.STRING },
              status: { type: Type.STRING },
              translatedOrPolishedText: { type: Type.STRING },
              messageAr: { type: Type.STRING },
              messageEn: { type: Type.STRING },
            },
            required: ['actionType', 'messageAr', 'messageEn'],
          },
        },
      }),
      10000
    );

    const parsed = JSON.parse((resp.text || '{}').trim() || '{}');
    const actionType = String(parsed.actionType || 'query_project_summary');

    if (actionType === 'create_observation' && !perms.createObservations) {
      res.status(403).json({
        success: false,
        denied: true,
        missingPermission: 'createObservations',
        messageAr: 'تم رفض التنفيذ: صلاحية إنشاء الملاحظات معطّلة حالياً.',
        messageEn: 'Permission createObservations is disabled.',
      });
      return;
    }
    if (actionType === 'update_observation_status' && !perms.editObservations) {
      res.status(403).json({
        success: false,
        denied: true,
        missingPermission: 'editObservations',
        messageAr: 'تم رفض التنفيذ: صلاحية تعديل الملاحظات معطّلة حالياً.',
        messageEn: 'Permission editObservations is disabled.',
      });
      return;
    }
    if (actionType === 'trigger_cloud_sync' && !perms.triggerSyncAndReports) {
      res.status(403).json({
        success: false,
        denied: true,
        missingPermission: 'triggerSyncAndReports',
        messageAr: 'تم رفض التنفيذ: صلاحية المزامنة والتقارير معطّلة حالياً.',
        messageEn: 'Permission triggerSyncAndReports is disabled.',
      });
      return;
    }
    if (actionType === 'denied') {
      res.status(403).json({
        success: false,
        denied: true,
        missingPermission: parsed.missingPermission || 'unknown',
        messageAr: parsed.messageAr || 'لا توجد صلاحية كافية لتنفيذ هذا الأمر.',
        messageEn: parsed.messageEn || 'Insufficient permissions.',
      });
      return;
    }

    res.json({
      success: true,
      actionType,
      payload: parsed,
      messageAr: parsed.messageAr || 'تم تنفيذ أمر الذكاء الاصطناعي بنجاح.',
      messageEn: parsed.messageEn || 'AI command executed.',
    });
  } catch (error: any) {
    console.warn('AI Bridge Gemini transient error, switching to local engineering dispatcher:', error?.message || error);
    runDeterministicFallback();
  }
});

// 2. Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    sqlConfigured: isSqlConfigured(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
  });
});

// 2a. Authenticated Cloud SQL (PostgreSQL) Sync, Workspace & Team Endpoints
app.get('/api/sql/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const status = await withSqlRetry(() => getUserSyncStatus(req.user!.uid));
    res.json({ ok: true, ...status });
  } catch (error) {
    if (isTransientSqlConnectionError(error)) {
      res.status(503).json({ ok: false, sqlUnavailable: true, error: 'SQL database waking up.' });
      return;
    }
    console.error('SQL status route error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ ok: false, error: 'Failed to retrieve sync status.' });
  }
});

app.post('/api/sql/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const result = await withSqlRetry(() =>
      syncUserRecords(req.user!.uid, {
        deletedObservationIds: Array.isArray(body.deletedObservationIds) ? body.deletedObservationIds : [],
        deletedDailyPhotoIds: Array.isArray(body.deletedDailyPhotoIds) ? body.deletedDailyPhotoIds : [],
        mediaAssets: Array.isArray(body.mediaAssets) ? body.mediaAssets : [],
        observations: Array.isArray(body.observations) ? body.observations : [],
        dailyPhotos: Array.isArray(body.dailyPhotos) ? body.dailyPhotos : [],
        knownMediaIds: Array.isArray(body.knownMediaIds) ? body.knownMediaIds : [],
      })
    );
    res.json({ ok: true, ...result });
  } catch (error) {
    if (isTransientSqlConnectionError(error)) {
      res.status(503).json({ ok: false, sqlUnavailable: true, error: 'SQL database temporarily unavailable.' });
      return;
    }
    console.error('SQL sync route error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ ok: false, error: 'Database synchronization error.' });
  }
});

app.get('/api/sql/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const state = await withSqlRetry(() => loadWorkspaceState(req.user!.uid));
    res.json({ ok: true, state });
  } catch (error) {
    if (isTransientSqlConnectionError(error)) {
      res.status(503).json({ ok: false, sqlUnavailable: true, error: 'SQL database waking up.' });
      return;
    }
    console.error('SQL workspace load error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ ok: false, error: 'Failed to load workspace state.' });
  }
});

app.put('/api/sql/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const payload = body.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ ok: false, error: 'Valid workspace payload object is required.' });
      return;
    }
    const rawDevice = typeof req.headers['x-device-source'] === 'string' ? req.headers['x-device-source'] : 'web';
    const version = Number.isFinite(Number(body.version)) ? Math.round(Number(body.version)) : 1;
    const saved = await withSqlRetry(() => saveWorkspaceState(req.user!.uid, payload, rawDevice, version));
    res.json({ ok: true, ...saved });
  } catch (error) {
    if (isTransientSqlConnectionError(error)) {
      res.status(503).json({ ok: false, sqlUnavailable: true, error: 'SQL database temporarily unavailable.' });
      return;
    }
    console.error('SQL workspace save error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ ok: false, error: 'Failed to save workspace state.' });
  }
});

app.post('/api/sql/team/create', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const workspaceName = String(body.workspaceName || '').trim();
    const customJoinCode = body.customJoinCode ? String(body.customJoinCode) : undefined;
    const displayName = String(req.user!.name || req.user!.email || 'Lead Consultant');
    const created = await createTeamWorkspaceRepo(req.user!.uid, displayName, workspaceName, customJoinCode);
    res.json({ ok: true, ...created });
  } catch (error) {
    console.error('SQL team create error:', error);
    res.status(500).json({ ok: false, error: 'Failed to create team workspace.' });
  }
});

app.post('/api/sql/team/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const workspaceId = String(body.workspaceId || '').trim();
    const joinCode = String(body.joinCode || '').trim();
    if (!workspaceId || !joinCode) {
      res.status(400).json({ ok: false, error: 'Workspace ID and join code are required.' });
      return;
    }
    const displayName = String(req.user!.name || req.user!.email || 'Site Engineer');
    const joined = await joinTeamWorkspaceRepo(req.user!.uid, displayName, workspaceId, joinCode);
    res.json({ ok: true, ...joined });
  } catch (error: any) {
    if (error?.message === 'TEAM_NOT_FOUND') {
      res.status(404).json({ ok: false, error: 'Team workspace not found.' });
      return;
    }
    if (error?.message === 'INVALID_JOIN_CODE') {
      res.status(403).json({ ok: false, error: 'Invalid join code for this team workspace.' });
      return;
    }
    console.error('SQL team join error:', error);
    res.status(500).json({ ok: false, error: 'Failed to join team workspace.' });
  }
});

app.get('/api/sql/team/:workspaceId/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceId = String(req.params.workspaceId || '');
    const callerRole = await getMemberRole(workspaceId, req.user!.uid);
    if (!callerRole) {
      res.status(403).json({ ok: false, error: 'Forbidden: Not a member of this workspace.' });
      return;
    }
    const members = await listTeamMembersRepo(workspaceId);
    res.json({ ok: true, members });
  } catch (error) {
    console.error('SQL list team members error:', error);
    res.status(500).json({ ok: false, error: 'Failed to list team members.' });
  }
});

app.patch('/api/sql/team/:workspaceId/members/:memberUid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceId = String(req.params.workspaceId || '');
    const memberUid = String(req.params.memberUid || '');
    const callerRole = await getMemberRole(workspaceId, req.user!.uid);
    if (callerRole !== 'owner') {
      res.status(403).json({ ok: false, error: 'Forbidden: Only workspace owner can update member roles.' });
      return;
    }
    const body = req.body || {};
    const role = String(body.role || 'site_engineer');
    const displayName = body.displayName ? String(body.displayName) : undefined;
    await updateTeamMemberRoleRepo(workspaceId, memberUid, role, displayName);
    res.json({ ok: true });
  } catch (error) {
    console.error('SQL update team member role error:', error);
    res.status(500).json({ ok: false, error: 'Failed to update member role.' });
  }
});

app.delete('/api/sql/team/:workspaceId/members/:memberUid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceId = String(req.params.workspaceId || '');
    const memberUid = String(req.params.memberUid || '');
    const callerRole = await getMemberRole(workspaceId, req.user!.uid);
    const isSelf = req.user!.uid === memberUid;
    if (callerRole !== 'owner' && !isSelf) {
      res.status(403).json({ ok: false, error: 'Forbidden: Only workspace owner or the member can remove access.' });
      return;
    }
    await removeTeamMemberRepo(workspaceId, memberUid);
    res.json({ ok: true });
  } catch (error) {
    console.error('SQL remove team member error:', error);
    res.status(500).json({ ok: false, error: 'Failed to remove team member.' });
  }
});

app.post('/api/sql/team/:workspaceId/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceId = String(req.params.workspaceId || '');
    const callerRole = await getMemberRole(workspaceId, req.user!.uid);
    if (!callerRole) {
      res.status(403).json({ ok: false, error: 'Forbidden: Not a member of this workspace.' });
      return;
    }
    const body = req.body || {};
    const incoming = Array.isArray(body.observations) ? body.observations : [];
    const result = await syncTeamObservationsRepo(req.user!.uid, workspaceId, callerRole, incoming);
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('SQL team sync error:', error);
    res.status(500).json({ ok: false, error: 'Failed to synchronize team observations.' });
  }
});

// 2b. Official WhatsApp Business Cloud API Webhook Endpoint & Inbox Sync
app.get('/api/whatsapp/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    res.status(200).send(String(challenge || ''));
    return;
  }
  res.status(403).send('Verification token mismatch or WHATSAPP_VERIFY_TOKEN not set.');
});

async function fetchWhatsAppMediaAsDataUrl(
  mediaId: string,
  fallbackMime: string
): Promise<string | undefined> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !mediaId) return undefined;
  try {
    const metaResp = await withTimeout(
      fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(mediaId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      6000
    );
    if (!metaResp.ok) return undefined;
    const meta = (await metaResp.json()) as { url?: string; mime_type?: string };
    if (!meta?.url) return undefined;
    const binResp = await withTimeout(
      fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } }),
      10000
    );
    if (!binResp.ok) return undefined;
    const arrBuf = await binResp.arrayBuffer();
    if (arrBuf.byteLength > 8 * 1024 * 1024) return undefined;
    const b64 = Buffer.from(arrBuf).toString('base64');
    const mime = meta.mime_type || fallbackMime;
    return `data:${mime};base64,${b64}`;
  } catch {
    return undefined;
  }
}

function verifyWhatsAppWebhookSignature(req: RawBodyRequest): boolean {
  const appSecret = String(process.env.WHATSAPP_APP_SECRET || '').trim();
  if (!appSecret) return true;
  const sigHeader = String(req.headers['x-hub-signature-256'] || '').trim();
  if (!sigHeader.startsWith('sha256=') || !req.rawBody) return false;
  const receivedHex = sigHeader.slice(7);
  const expectedHex = crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex');
  const receivedBuf = Buffer.from(receivedHex, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (receivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

app.post('/api/whatsapp/webhook', async (req: RawBodyRequest, res) => {
  if (!verifyWhatsAppWebhookSignature(req)) {
    res.status(403).json({ success: false, error: 'Invalid webhook signature' });
    return;
  }
  try {
    const newRecords: Array<{
      id: string;
      senderName: string;
      senderPhone: string;
      receivedAt: string;
      rawText: string;
      sourceMethod: 'webhook';
      payload: Record<string, unknown>;
      attachments?: PersistentWhatsAppAttachment[];
      aiSuggestion?: {
        title: string;
        formalDescription: string;
        disciplineId: string;
        disciplineCode: string;
        subDiscipline: string;
        locationZone: string;
      };
    }> = [];

    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value || {};
        const contacts = value?.contacts || [];
        const messages = value?.messages || [];
        for (const msg of messages) {
          const senderPhone = String(msg.from || 'Unknown');
          const contact = contacts.find((c: any) => c.wa_id === senderPhone);
          const msgType = String(msg.type || 'text');
          const textBody =
            msg?.text?.body ||
            msg?.image?.caption ||
            msg?.document?.caption ||
            msg?.video?.caption ||
            (msgType !== 'text' ? `[${msgType.toUpperCase()} WhatsApp Attachment]` : '');

          const attachments: PersistentWhatsAppAttachment[] = [];
          if (msg?.image?.id) {
            const mimeType = String(msg.image.mime_type || 'image/jpeg');
            const dataUrl = await fetchWhatsAppMediaAsDataUrl(String(msg.image.id), mimeType);
            attachments.push({
              kind: 'image',
              mimeType,
              mediaId: String(msg.image.id),
              ...(dataUrl ? { dataUrl } : {}),
            });
          }
          if (msg?.audio?.id) {
            const mimeType = String(msg.audio.mime_type || 'audio/ogg');
            const dataUrl = await fetchWhatsAppMediaAsDataUrl(String(msg.audio.id), mimeType);
            attachments.push({
              kind: 'audio',
              mimeType,
              mediaId: String(msg.audio.id),
              ...(dataUrl ? { dataUrl } : {}),
            });
          }
          if (msg?.document?.id) {
            const mimeType = String(msg.document.mime_type || 'application/octet-stream');
            const dataUrl = await fetchWhatsAppMediaAsDataUrl(String(msg.document.id), mimeType);
            attachments.push({
              kind: 'document',
              mimeType,
              fileName: String(msg.document.filename || 'document'),
              mediaId: String(msg.document.id),
              ...(dataUrl ? { dataUrl } : {}),
            });
          }

          if (textBody || attachments.length > 0) {
            const aiSuggestion = quickLocalClassify(String(textBody || 'ملاحظة موقع من واتساب'));
            newRecords.push({
              id: `wa-hook-${msg.id || Date.now()}`,
              senderName: contact?.profile?.name || senderPhone,
              senderPhone,
              receivedAt: new Date().toISOString(),
              rawText: String(textBody || 'رسالة ميدانية واردة عبر واتساب'),
              sourceMethod: 'webhook',
              payload: { messageId: msg.id || null, type: msgType },
              ...(attachments.length > 0 ? { attachments } : {}),
              aiSuggestion,
            });
          }
        }
      }
    }
    if (newRecords.length > 0) {
      await enqueueWhatsappWebhookItems(newRecords);
    }
    res.sendStatus(200);
  } catch (e) {
    console.error('WhatsApp webhook parse error:', e);
    res.sendStatus(200);
  }
});

app.post('/api/whatsapp/webhook/simulate', verifyFirebaseOrBridgeAuth, async (req, res) => {
  try {
    const sampleSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" fill="#1B202A"/><rect x="24" y="24" width="432" height="272" rx="12" fill="#2A3241" stroke="#D66926" stroke-width="3"/><text x="240" y="145" text-anchor="middle" fill="#F8F7F4" font-family="Arial, sans-serif" font-size="20" font-weight="bold">GEM WhatsApp Field Sample</text><text x="240" y="180" text-anchor="middle" fill="#D66926" font-family="Arial, sans-serif" font-size="15">Piazza • Marble Joint Inspection</text></svg>';
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(sampleSvg, 'utf8').toString('base64')}`;
    const sampleText =
      String(req.body?.text || '').trim() ||
      'البند معماري والبند الفرعي رخام والمنطقة البيازا شرح الملاحظة وجود فاصل تمدد غير معبأ بالسليكون أمام مدخل D13';
    const aiSuggestion = quickLocalClassify(sampleText);
    const queued = await enqueueWhatsappWebhookItems([
      {
        id: `wa-hook-sim-${Date.now()}`,
        senderName: String(req.body?.senderName || 'م. أحمد (مهندس موقع)'),
        senderPhone: '+201000000000',
        receivedAt: new Date().toISOString(),
        rawText: sampleText,
        sourceMethod: 'webhook',
        payload: { simulated: true },
        attachments: [{ kind: 'image', mimeType: 'image/svg+xml', dataUrl, fileName: 'piazza_sample.svg' }],
        aiSuggestion,
      },
    ]);
    res.json({ success: true, queued: queued[0] });
  } catch (err) {
    console.error('WhatsApp simulate error:', err);
    res.status(500).json({ success: false, error: 'Failed to queue simulated WhatsApp message' });
  }
});

app.get('/api/whatsapp/inbox', verifyFirebaseOrBridgeAuth, async (_req, res) => {
  try {
    const items = await listUnconsumedWhatsappWebhookItems();
    res.json({
      success: true,
      count: items.length,
      items,
    });
  } catch (err) {
    console.error('WhatsApp inbox read error:', err);
    res.status(500).json({ success: false, error: 'Failed to load WhatsApp inbox' });
  }
});

app.get('/api/whatsapp/status', verifyFirebaseOrBridgeAuth, (_req, res) => {
  res.json({
    success: true,
    webhookPath: '/api/whatsapp/webhook',
    verifyTokenConfigured: Boolean(String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim()),
    appSecretConfigured: Boolean(String(process.env.WHATSAPP_APP_SECRET || '').trim()),
    accessTokenConfigured: Boolean(String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim()),
    aiConfigured: Boolean(ai),
    graphApiVersion: 'v21.0',
  });
});

app.post('/api/whatsapp/inbox/ack', verifyFirebaseOrBridgeAuth, async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((id: unknown) => String(id)) : [];
    const result = await ackWhatsappWebhookItems(ids);
    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('WhatsApp inbox ack error:', err);
    res.status(500).json({ success: false, error: 'Failed to acknowledge WhatsApp inbox items' });
  }
});

// 2b-2. Scheduled Reports API & Background Cron Runner
async function extractOptionalUid(req: express.Request): Promise<string> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        return decoded.uid;
      } catch {
        // fallback cleanly to local scope when token cannot be verified in offline dev
      }
    }
  }
  return 'local';
}

async function deliverScheduledReport(
  rule: ScheduledReportServerRule,
  overrideStats?: ScheduledReportServerRule['projectStats']
): Promise<{ deliveryMode: 'resend' | 'logged_no_smtp'; message: string }> {
  const stats = overrideStats || rule.projectStats || {};
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'GEM Site Manager <onboarding@resend.dev>';
  const subject = `[GEM] ${rule.reportType} Scheduled Report (${rule.frequency})`;
  const htmlBody = `
    <div dir="rtl" style="font-family:Segoe UI,Arial,sans-serif;padding:20px;background:#F8F7F4;color:#1B202A;">
      <h2 style="color:#D66926;margin:0 0 12px;">تقرير المتابعة الدوري — ${stats.projectName || 'المتحف المصري الكبير GEM'}</h2>
      <p><strong>نوع التقرير:</strong> ${rule.reportType}</p>
      <p><strong>التكرار:</strong> ${rule.frequency}</p>
      <p><strong>إجمالي الملاحظات:</strong> ${stats.totalCount ?? 0} | <strong>المفتوحة:</strong> ${stats.openCount ?? 0} | <strong>المغلقة:</strong> ${stats.closedCount ?? 0}</p>
      <p style="font-size:12px;color:#64748B;">تم الإرسال في ${new Date().toISOString()}</p>
    </div>
  `;

  if (resendKey && rule.recipients.length > 0) {
    try {
      const emailResp = await withTimeout(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: rule.recipients,
            subject,
            html: htmlBody,
          }),
        }),
        8000
      );
      if (emailResp.ok) {
        const statusMsg = `Sent via Resend to ${rule.recipients.length} recipient(s)`;
        markScheduleExecuted(rule.id, statusMsg, true);
        return { deliveryMode: 'resend', message: statusMsg };
      }
    } catch (err) {
      console.warn('Resend scheduled report delivery error:', err);
    }
  }

  const fallbackMsg = `Executed & logged (${rule.recipients.length} recipient(s); set RESEND_API_KEY for SMTP/API dispatch)`;
  markScheduleExecuted(rule.id, fallbackMsg, true);
  return { deliveryMode: 'logged_no_smtp', message: fallbackMsg };
}

app.get('/api/reports/schedules', async (req, res) => {
  const uid = await extractOptionalUid(req);
  res.json({ ok: true, schedules: listSchedules(uid) });
});

app.post('/api/reports/schedules', async (req, res) => {
  const uid = await extractOptionalUid(req);
  const body = req.body || {};
  const frequency: 'daily' | 'weekly' | 'monthly' =
    body.frequency === 'daily' || body.frequency === 'monthly' ? body.frequency : 'weekly';
  const now = Date.now();
  const recipients = Array.isArray(body.recipients)
    ? body.recipients.map((e: unknown) => String(e).trim()).filter(Boolean).slice(0, 20)
    : [];
  const rule: ScheduledReportServerRule = {
    id: String(body.id || `sched-${now}`).slice(0, 48),
    ownerUid: uid,
    ownerEmail: body.ownerEmail ? String(body.ownerEmail).slice(0, 120) : undefined,
    reportType: String(body.reportType || 'snaglist').slice(0, 40),
    frequency,
    recipients,
    enabled: body.enabled !== false,
    nextRunAt: Number.isFinite(Number(body.nextRunAt))
      ? Number(body.nextRunAt)
      : computeNextRunTimestamp(frequency, now),
    projectStats: body.projectStats && typeof body.projectStats === 'object' ? body.projectStats : undefined,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
  upsertSchedule(rule);
  res.json({ ok: true, rule });
});

app.patch('/api/reports/schedules/:id', async (req, res) => {
  const uid = await extractOptionalUid(req);
  const updated = patchSchedule(String(req.params.id), uid, req.body || {});
  if (!updated) {
    res.status(404).json({ ok: false, error: 'Schedule not found' });
    return;
  }
  res.json({ ok: true, rule: updated });
});

app.delete('/api/reports/schedules/:id', async (req, res) => {
  const uid = await extractOptionalUid(req);
  const deleted = deleteSchedule(String(req.params.id), uid);
  res.json({ ok: deleted });
});

app.post('/api/reports/schedules/:id/run-now', async (req, res) => {
  const rule = getScheduleById(String(req.params.id));
  if (!rule) {
    res.status(404).json({ ok: false, message: 'Schedule rule not found on server.' });
    return;
  }
  const result = await deliverScheduledReport(rule, req.body?.projectStats);
  res.json({ ok: true, ...result });
});

// 2b-3. OpenAPI 3.0.3 API Specification Endpoint
app.get('/api/docs/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'GEM Site Manager API',
      version: '1.0.0',
      description: 'Construction Site Snagging, Sync, AI Assistant, WhatsApp Intake & Automated Reports API',
    },
    paths: {
      '/api/health': { get: { summary: 'Health & subsystem readiness probe' } },
      '/api/sql/status': { get: { summary: 'Cloud SQL sync counters' } },
      '/api/sql/sync': { post: { summary: 'Delta bidirectional sync with revision concurrency' } },
      '/api/sql/workspace': {
        get: { summary: 'Load workspace settings payload' },
        put: { summary: 'Save workspace settings payload' },
      },
      '/api/sql/team/create': { post: { summary: 'Create team workspace' } },
      '/api/sql/team/join': { post: { summary: 'Join team workspace with joinCode' } },
      '/api/sql/team/{workspaceId}/members': { get: { summary: 'List workspace members' } },
      '/api/sql/team/{workspaceId}/members/{memberUid}': {
        patch: { summary: 'Update member RBAC role' },
        delete: { summary: 'Remove workspace member' },
      },
      '/api/sql/team/{workspaceId}/sync': { post: { summary: 'Synchronize team observations' } },
      '/api/ai/providers': { get: { summary: 'List configured free & external AI engines' } },
      '/api/ai/command': { post: { summary: 'Whole-app AI command, live schema reprogramming & UI customization agent' } },
      '/api/ai/analyze-photo': { post: { summary: 'Multimodal site defect photo analysis & snag extraction' } },
      '/api/gemini/assist': { post: { summary: 'Multi-provider engineering assistant with auto-failover' } },
      '/api/gemini/transcribe': { post: { summary: 'Server-side audio transcription & auto-classification' } },
      '/api/gemini/translate-batch': { post: { summary: 'Batch bilingual AR/EN translation' } },
      '/api/gemini/search-parse': { post: { summary: 'Semantic natural-language filter parser' } },
      '/api/whatsapp/webhook': {
        get: { summary: 'WhatsApp Cloud API webhook verification' },
        post: { summary: 'Receive WhatsApp messages & media attachments' },
      },
      '/api/whatsapp/inbox': { get: { summary: 'List unconsumed persistent webhook items' } },
      '/api/whatsapp/inbox/ack': { post: { summary: 'Acknowledge and mark consumed webhook items' } },
      '/api/reports/schedules': {
        get: { summary: 'List scheduled automated report rules' },
        post: { summary: 'Create scheduled automated report rule' },
      },
      '/api/reports/schedules/{id}': {
        patch: { summary: 'Toggle or update scheduled rule' },
        delete: { summary: 'Delete scheduled rule' },
      },
      '/api/reports/schedules/{id}/run-now': { post: { summary: 'Execute scheduled report immediately' } },
    },
  });
});

// 2c. Local PC Downloads Folder Watcher (enabled when running locally on user PC, disabled on Cloud Run)
function getLocalDownloadsDir(): string | null {
  if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB) return null;
  const dlDir = path.join(os.homedir(), 'Downloads');
  try {
    if (fs.existsSync(dlDir) && fs.statSync(dlDir).isDirectory()) {
      return dlDir;
    }
  } catch {
    return null;
  }
  return null;
}

const LOCAL_MEDIA_MIME: Record<string, { kind: 'image' | 'audio'; mime: string }> = {
  '.jpg': { kind: 'image', mime: 'image/jpeg' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.png': { kind: 'image', mime: 'image/png' },
  '.webp': { kind: 'image', mime: 'image/webp' },
  '.jfif': { kind: 'image', mime: 'image/jpeg' },
  '.ogg': { kind: 'audio', mime: 'audio/ogg' },
  '.opus': { kind: 'audio', mime: 'audio/ogg' },
  '.m4a': { kind: 'audio', mime: 'audio/mp4' },
  '.mp3': { kind: 'audio', mime: 'audio/mpeg' },
  '.wav': { kind: 'audio', mime: 'audio/wav' },
};

app.get('/api/whatsapp/local-downloads', verifyFirebaseOrBridgeAuth, (_req, res) => {
  const dlDir = getLocalDownloadsDir();
  if (!dlDir) {
    res.json({ available: false, reason: 'cloud_hosted', files: [] });
    return;
  }
  try {
    const cutoffMs = Date.now() - 48 * 3600 * 1000;
    const entries = fs.readdirSync(dlDir, { withFileTypes: true });
    const files: Array<{
      name: string;
      size: number;
      mtimeMs: number;
      kind: 'image' | 'audio';
      mimeType: string;
    }> = [];
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      const info = LOCAL_MEDIA_MIME[ext];
      if (!info) continue;
      const fullPath = path.resolve(dlDir, ent.name);
      if (!fullPath.startsWith(path.resolve(dlDir) + path.sep)) continue;
      const st = fs.statSync(fullPath);
      if (st.size <= 0 || st.size > 18 * 1024 * 1024) continue;
      if (st.mtimeMs < cutoffMs) continue;
      files.push({
        name: ent.name,
        size: st.size,
        mtimeMs: Math.round(st.mtimeMs),
        kind: info.kind,
        mimeType: info.mime,
      });
    }
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    res.json({ available: true, folder: 'Downloads', files });
  } catch (err) {
    console.error('Local downloads scan error:', err);
    res.json({ available: false, reason: 'read_error', files: [] });
  }
});

app.get('/api/whatsapp/local-download-file', verifyFirebaseOrBridgeAuth, (req, res) => {
  const dlDir = getLocalDownloadsDir();
  const fname = typeof req.query.name === 'string' ? path.basename(req.query.name) : '';
  if (!dlDir || !fname) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const baseDir = path.resolve(dlDir);
  const fullPath = path.resolve(baseDir, fname);
  if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  const ext = path.extname(fname).toLowerCase();
  const info = LOCAL_MEDIA_MIME[ext];
  if (!info) {
    res.status(403).json({ error: 'Unsupported media type' });
    return;
  }
  const buf = fs.readFileSync(fullPath);
  res.json({
    name: fname,
    kind: info.kind,
    mimeType: info.mime,
    dataUrl: `data:${info.mime};base64,${buf.toString('base64')}`,
  });
});

// 3. Desktop Standalone ZIP Package Download Endpoint
const DOWNLOADS_BASE_DIR = path.resolve(__dirname, 'public', 'assets', 'downloads');
const DIST_DOWNLOADS_BASE_DIR = path.resolve(__dirname, 'dist', 'assets', 'downloads');

function resolveSafeDownloadFile(filename: string): string | null {
  const safeName = path.basename(filename);
  const publicResolved = path.resolve(DOWNLOADS_BASE_DIR, safeName);
  if (publicResolved.startsWith(DOWNLOADS_BASE_DIR + path.sep) && fs.existsSync(publicResolved)) {
    return publicResolved;
  }
  const distResolved = path.resolve(DIST_DOWNLOADS_BASE_DIR, safeName);
  if (distResolved.startsWith(DIST_DOWNLOADS_BASE_DIR + path.sep) && fs.existsSync(distResolved)) {
    return distResolved;
  }
  return null;
}

app.get('/api/download/desktop-package', (_req, res) => {
  const zipPath = resolveSafeDownloadFile('GEM_Construction_Management_Desktop.zip');
  if (!zipPath) {
    res.status(404).json({ error: 'Desktop package not found. Please rebuild and try again.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.download(zipPath, 'GEM_Construction_Management_Desktop.zip', (err) => {
    if (err) {
      console.error('Download error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Desktop package download failed.' });
      }
    }
  });
});

// 3b. Full Project Source Code ZIP Download Endpoint
app.get('/api/download/source-code', (_req, res) => {
  const zipPath = resolveSafeDownloadFile('GEM_Construction_Management_SourceCode.zip');
  if (!zipPath) {
    res.status(404).json({ error: 'Source code ZIP package not found. Please rebuild and try again.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.download(zipPath, 'GEM_Construction_Management_SourceCode.zip', (err) => {
    if (err) {
      console.error('Source code download error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Source code download failed.' });
      }
    }
  });
});

// 3. Manifest fallback & Vite development middleware or static production serve
app.get('/manifest.webmanifest', (req, res) => {
  const distManifest = path.join(__dirname, 'dist', 'manifest.webmanifest');
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  if (fs.existsSync(distManifest)) {
    res.sendFile(distManifest);
    return;
  }
  res.json({
    id: '/',
    name: 'GEM Site Manager — إدارة ملاحظات الموقع',
    short_name: 'GEM الموقع',
    description: 'تطبيق ميداني دائم لتسجيل ملاحظات الموقع بالصوت والصور والمخطط والمزامنة السحابية',
    lang: 'ar',
    dir: 'rtl',
    theme_color: '#202733',
    background_color: '#f7f6f3',
    display: 'standalone',
    start_url: '/?mode=mobile',
    scope: '/',
    icons: [
      { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (isSqlConfigured()) {
    void db.execute(sql`SELECT 1`).catch(() => {});
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`GEM Server running at http://localhost:${port}`);
  });

  // 60-second background scheduler for due Automated Reports
  setInterval(() => {
    try {
      const due = listSchedules().filter((r) => r.enabled && r.nextRunAt <= Date.now());
      due.forEach((rule) => {
        void deliverScheduledReport(rule).catch(() => {});
      });
    } catch {
      // ignore scheduler cycle errors
    }
  }, 60 * 1000);
}

startServer();
