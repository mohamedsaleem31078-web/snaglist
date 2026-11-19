import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '25mb' }));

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

// In-memory queue for incoming WhatsApp Business Cloud API webhook messages
const whatsappWebhookInbox: Array<{
  id: string;
  senderName: string;
  senderPhone: string;
  receivedAt: string;
  rawText: string;
  sourceMethod: 'webhook';
}> = [];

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

// 1. Gemini AI Engineering Assistant Endpoint (Gemini 4 Hydrogen)
app.post('/api/gemini/assist', async (req, res) => {
  try {
    const action = req.body.action || req.body.task || 'chat';
    const text = req.body.text || req.body.prompt || '';
    const context = req.body.context || {};

    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Text prompt is required' });
      return;
    }

    if (!ai) {
      res.json({
        success: true,
        fallback: true,
        result: generateEngineeringFallback(action, text, context),
      });
      return;
    }

    const systemInstruction = `You are a Senior Project & Site Inspection Engineer for The Grand Egyptian Museum (GEM) mega-project, working under EHAF Consulting Engineers, Hill International, and BESIX-ORASCOM JV FIDIC contract standards. Provide formal, authoritative, and precise engineering outputs in Arabic and English.`;

    let prompt = '';

    switch (action) {
      case 'enhance':
      case 'polish':
        prompt = `Rephrase and professionalize this engineering text/caption into formal, concise project consultant language (same language as the draft unless specified). Return ONLY the polished text without intro/chatter:\n\nDraft: "${text}"`;
        break;

      case 'alternatives':
        prompt = `Provide exactly 3 numbered distinct phrasing alternatives (1., 2., 3.) for the following engineering report/letter passage, varying from Concise Executive to Formal FIDIC Contractual to Detailed Site Notice. Write in the same language as the input text:\n\nDraft: "${text}"\nContext: ${JSON.stringify(context)}`;
        break;

      case 'report_review':
        prompt = `Perform a comprehensive professional engineering & linguistic review of this Grand Egyptian Museum Work Progress Report draft. Identify any spelling/grammar issues, unclear phrasing, or missing technical precision, then provide clear bulleted corrections and a ready-to-use improved overview paragraph in formal Arabic:\n\nReport Data:\n${text}`;
        break;

      case 'letter_review':
        prompt = `Perform a thorough senior PMC/Consultant review of this official engineering letter (spelling, grammar, FIDIC contractual clarity, tone consistency, missing details). Provide concise actionable review points AND a polished improved version of the main body text in the same language as the letter:\n\nLetter:\n${text}\nContext: ${JSON.stringify(context)}`;
        break;

      case 'letter_draft':
        prompt = `Improve and rewrite the body of this formal consultant letter to sound authoritative, contractually sound (FIDIC/Consultant standard), and crisp. Return ONLY the improved letter body text without extra commentary, matching the language of the draft:\n\nDraft: "${text}"\nContext: ${JSON.stringify(context)}`;
        break;

      case 'whatsapp_classify':
        prompt = `Classify this Egyptian/Arabic or English construction site voice note or field message for the Grand Egyptian Museum project. Even if spoken in Egyptian Arabic (e.g. "المكان البياتزا بند الرخام بلاطة مكسورة تحتاج تغيير البند معماري"), extract clean structured fields. Respond ONLY with valid JSON containing keys: title (concise formal Arabic title under 65 chars describing the defect/item), summary (clear formal Arabic engineering note), disciplineCode (STRICTLY one of: ARCH, CIV, MECH, ELEC, LAND, STR — note: رخام/بلاط/تشطيب/معماري/ألومنيوم=ARCH, كهرباء/كابل/إنارة=ELEC, ميكانيكا/صرف/مواسير/تكييف=MECH, زراعة/نخل/لاندسكيب=LAND, أسفلت/ردم/مدني/خرسانة=CIV, حديد/هيكل/مظلات=STR), locationZone (normalize Arabic place names e.g. بياتزا/البياتزا/الساحة -> Piazza, البهو -> Atrium, تذاكر -> Ticketing D13, جراج/باركينج -> Parking), targetModule ("observation").\n\nMessage:\n"${text}"`;
        break;

      case 'ir_analyze':
        prompt = `Review this Inspection Request (IR) history & comments and provide a concise formal consultant recommendation and suggested code (A, B, C, or D):\n\n${text}`;
        break;

      case 'translate':
        prompt = `Translate the following engineering site note between Arabic and English accurately with correct technical construction terms (e.g. joints, grouting, settlement, cove light, up-light, waterstops, rebar, tolerance):\n\nText: "${text}"`;
        break;

      case 'root_cause':
        prompt = `Analyze this construction site snag/defect and suggest 2-3 most probable root causes (أسباب الخلل الجذرية) and immediate corrective actions (الإجراءات التصحيحية الموصى بها). Keep it concise in bullet points:\n\nSnag: "${text}"\nContext: ${JSON.stringify(context || {})}`;
        break;

      case 'chat':
      default:
        prompt = `Answer this engineering question or assist with site observation documentation for the Grand Egyptian Museum project. Provide answer in Arabic with key English terms:\n\nQuery: "${text}"`;
        break;
    }

    let usedAssistModel = 'gemini-4-hydrogen';
    let outputText = '';
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        9000
      );
      outputText = response.text || '';
    } catch (primaryAssistErr: any) {
      console.warn('gemini-4-hydrogen assist fallback to gemini-3.1-flash-lite:', primaryAssistErr?.message);
      usedAssistModel = 'gemini-3.1-flash-lite';
      const liteResponse = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        }),
        9000
      );
      outputText = liteResponse.text || '';
    }

    res.json({
      success: true,
      model: usedAssistModel,
      result: outputText,
    });
  } catch (error: any) {
    console.error('Gemini API Error:', error);
    res.json({
      success: true,
      fallback: true,
      result: generateEngineeringFallback(req.body?.action, req.body?.text, req.body?.context),
      warning: error?.message || 'Offline fallback mode active',
    });
  }
});

// 1b. Gemini 3.5 Transcribe Audio Endpoint (for WhatsApp voice notes & mobile field dictation)
function normalizeAudioMimeType(rawMime: string): string {
  const base = String(rawMime || 'audio/wav').split(';')[0].trim().toLowerCase();
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/opus') return 'audio/ogg';
  if (base.startsWith('audio/')) return base;
  return 'audio/wav';
}

app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const { audioDataUrl, base64Audio, mimeType, promptText } = req.body || {};

    let rawBase64 = base64Audio || '';
    let resolvedMime = mimeType || 'audio/wav';

    if (audioDataUrl && typeof audioDataUrl === 'string' && audioDataUrl.includes(',')) {
      const header = audioDataUrl.split(',')[0];
      const m = header.match(/data:([^;,]+)/i);
      if (m && m[1]) resolvedMime = m[1];
      rawBase64 = audioDataUrl.split(',')[1] || '';
    }

    const cleanMime = normalizeAudioMimeType(resolvedMime);

    if (!rawBase64 || rawBase64.length < 24) {
      res.status(400).json({
        success: false,
        code: 'INVALID_AUDIO',
        message: 'Audio payload is empty or invalid for transcription.',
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
    const instructionText =
      promptText ||
      'Transcribe this construction site voice note accurately in its spoken language (Egyptian Arabic / Modern Standard Arabic / English construction terms like Piazza, marble, WIR, electrical). Return ONLY the exact spoken transcript text with no commentary.';

    let usedModel = 'gemini-3.5-transcribe';
    let transcript = '';

    const tryModel = async (model: string, config?: any, timeoutMs = 12000) => {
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
    };

    try {
      transcript = await tryModel('gemini-3.5-transcribe', undefined, 12000);
    } catch (err1: any) {
      console.warn('gemini-3.5-transcribe failed, retrying with gemini-3.1-flash-lite:', err1?.message);
      try {
        usedModel = 'gemini-3.1-flash-lite';
        transcript = await tryModel(
          'gemini-3.1-flash-lite',
          { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
          12000
        );
      } catch (err2: any) {
        console.warn('gemini-3.1-flash-lite failed, retrying with gemini-4-hydrogen:', err2?.message);
        usedModel = 'gemini-4-hydrogen';
        transcript = await tryModel(
          'gemini-4-hydrogen',
          { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          14000
        );
      }
    }

    res.json({
      success: true,
      model: usedModel,
      mimeType: cleanMime,
      transcript,
    });
  } catch (error: any) {
    console.error('Gemini Transcribe Error:', error);
    res.status(500).json({
      success: false,
      code: 'TRANSCRIBE_ERROR',
      message: error?.message || 'Failed to transcribe audio file.',
    });
  }
});

// Fallback generator when offline or no API key is attached
function generateEngineeringFallback(action: string, text: string, context: any): string {
  switch (action) {
    case 'enhance':
    case 'polish':
      return `${text?.trim() ? `${text.trim()} — ` : ''}لوحظ عدم مطابقة التنفيذ للمواصفات القياسية والرسومات التنفيذية المعتمدة، ويلزم تلافي الملاحظة فوراً وإعادة الفحص طبقاً لاشتراطات استشاري المشروع.`;
    case 'alternatives':
      return `1. يُلاحظ استمرار تنفيذ الأعمال بوتيرة منخفضة مع وجود ملاحظات فنية تستوجب المعالجة الفورية وفقاً للرسومات التنفيذية المعتمدة.\n2. بالمعاينة الميدانية تبين عدم اكتمال التشطيبات النهائية وتدني معدلات الإنجاز، مما يستلزم تكثيف العمالة وتلافي الملاحظات.\n3. نُهيب بالمقاول سرعة معالجة الملاحظات الفنية المرصودة وتقديم طلبات الفحص اللازمة (WIR) لضمان الالتزام بالبرنامج الزمني.`;
    case 'report_review':
      return `✅ نتائج المراجعة اللغوية والهندسية للتقرير:\n• تصحيح الأخطاء الإملائية الشائعة: (البداء ← البدء)، (الشارئح ← الشرائح)، (يتك ← يتم)، (الكبالت ← الكابلات)، (الصداء ← الصدأ).\n• التوصية الهندسية: التأكد من إرفاق أرقام طلبات الفحص (WIR) ومناسيب الضبط (Levels) في كل بند.\n\n📝 الصياغة المقترحة للملخص العام:\nتتواصل أعمال المعالجة والتشطيبات بمنطقة الساحة الخارجية بالمتحف المصري الكبير وفق متابعة يومية دقيقة؛ ومع إحراز تقدم في تركيب الهياكل المعدنية وأعمدة الإنارة وأعمال الزراعة، لا تزال بعض البنود تتطلب تكثيف العمالة وتسريع وتيرة التنفيذ واستكمال الاختبارات والفحوصات الهندسية المعتمدة.`;
    case 'letter_review':
      return `✅ مراجعة الخطاب الرسمي:\n1. وضوح المرجعية التعاقدية: يُنصح بربط التأخير بالجدول الزمني المعتمد وبند العقد ذي الصلة.\n2. التصحيح اللغوي والأسلوب: الصياغة واضحة ومباشرة ومناسبة للمراسلات الرسمية مع الالتزام بتحديد مهلة زمنية دقيقة للاستجابة.\n\n📝 الفقرة المحسّنة المقترحة:\nWith reference to the above-mentioned subject and the approved Baseline/Recovery Time Schedule, the Engineer expresses serious concern regarding the continued slippage in site progress. Despite repeated site instructions, production rates remain below planned targets, and the Contractor is hereby instructed to mobilize adequate resources immediately and submit a detailed recovery action plan within (48) hours.`;
    case 'letter_draft':
      return `With reference to the above-mentioned subject and the approved project time schedule, the Engineer notes with serious concern the continued lag in progress of the site works. Accordingly, the Contractor is hereby instructed to mobilize additional qualified manpower and equipment immediately, rectify all pending quality remarks, and submit Inspection Requests (WIR) for all completed works without further delay.`;
    case 'whatsapp_classify': {
      const lower = (text || '').toLowerCase();
      const disc =
        lower.includes('معمار') || lower.includes('رخام') || lower.includes('بلاط') || lower.includes('دهان') || lower.includes('arch')
          ? 'ARCH'
          : lower.includes('كابل') || lower.includes('كهرب') || lower.includes('إنارة') || lower.includes('light') || lower.includes('elec')
          ? 'ELEC'
          : lower.includes('مواسير') || lower.includes('صرف') || lower.includes('ري') || lower.includes('ميكانيك') || lower.includes('hvac')
          ? 'MECH'
          : lower.includes('نخل') || lower.includes('زراع') || lower.includes('tree') || lower.includes('land')
          ? 'LAND'
          : lower.includes('هيكل') || lower.includes('حديد') || lower.includes('مظل') || lower.includes('str')
          ? 'STR'
          : lower.includes('اسفلت') || lower.includes('أسفلت') || lower.includes('ردم') || lower.includes('صب') || lower.includes('مدن') || lower.includes('civ')
          ? 'CIV'
          : 'ARCH';
      const loc =
        lower.includes('بياتزا') || lower.includes('بلازا') || lower.includes('ساحة') || lower.includes('piazza')
          ? 'Piazza'
          : lower.includes('بهو') || lower.includes('atrium')
          ? 'Atrium'
          : lower.includes('تذاكر') || lower.includes('ticketing')
          ? 'Ticketing D13'
          : lower.includes('محيط') || lower.includes('perimeter')
          ? 'Perimeter'
          : 'Piazza';
      return JSON.stringify({
        title: (text || 'ملاحظة ميدانية جديدة').slice(0, 65),
        summary: text || 'ملاحظة ميدانية مسجلة من الموقع.',
        disciplineCode: disc,
        locationZone: loc,
        targetModule: 'observation',
      });
    }
    case 'ir_analyze':
      return `التوصية الاستشارية: مراجعة مطابقة التنفيذ للوحات التنفيذية المعتمدة (IR)، وفي حال وجود ملاحظات حصرية يُعتمد بكود (B) مع اشتراط التلافي خلال 48 ساعة.`;
    case 'translate':
      return `الترجمة الهندسية المقترحة:\nInspection Note: ${text}\n(ملاحظة فحص الموقع الهندسي المعتمدة)`;
    case 'root_cause':
      return `• الأسباب المحتملة (Root Causes):\n1. سوء المصنعية أو عدم الالتزام بوزنات الليزر ومناسيب الشيرب.\n2. عدم كفاية فترة المعالجة والدمك لطبقات التأسيس.\n• الإجراء التصحيحي الموصى به:\nإزالة الجزء المعيب وإعادة التثبيت باستخدام مونة غير قابلة للانكماش (Non-shrink grout) وتقديم طلب فحص (WIR) جديد.`;
    default:
      return `تم استلام الاستفسار: "${text}". يُرجى مراجعة المواصفات التعاقدية للمشروع ولوحة الاعتماد GEMIII-PL-CS-LP-BD-DWG-ES-920635.`;
  }
}

// 2. Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
  });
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

app.post('/api/whatsapp/webhook', (req, res) => {
  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value || {};
        const contacts = value?.contacts || [];
        const messages = value?.messages || [];
        for (const msg of messages) {
          const senderPhone = String(msg.from || 'Unknown');
          const contact = contacts.find((c: any) => c.wa_id === senderPhone);
          const textBody = msg?.text?.body || msg?.caption || msg?.type || '';
          if (textBody) {
            whatsappWebhookInbox.push({
              id: `wa-hook-${msg.id || Date.now()}`,
              senderName: contact?.profile?.name || senderPhone,
              senderPhone,
              receivedAt: new Date().toISOString(),
              rawText: String(textBody),
              sourceMethod: 'webhook',
            });
          }
        }
      }
    }
    res.sendStatus(200);
  } catch (e) {
    console.error('WhatsApp webhook parse error:', e);
    res.sendStatus(200);
  }
});

app.get('/api/whatsapp/inbox', (req, res) => {
  const items = whatsappWebhookInbox.splice(0, whatsappWebhookInbox.length);
  res.json({
    success: true,
    count: items.length,
    items,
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

app.get('/api/whatsapp/local-downloads', (req, res) => {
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
      const fullPath = path.join(dlDir, ent.name);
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
    res.json({ available: true, folder: dlDir, files });
  } catch (err: any) {
    res.json({ available: false, reason: err?.message || 'read_error', files: [] });
  }
});

app.get('/api/whatsapp/local-download-file', (req, res) => {
  const dlDir = getLocalDownloadsDir();
  const fname = typeof req.query.name === 'string' ? path.basename(req.query.name) : '';
  if (!dlDir || !fname) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const fullPath = path.resolve(dlDir, fname);
  if (!fullPath.startsWith(dlDir) || !fs.existsSync(fullPath)) {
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
app.get('/api/download/desktop-package', (req, res) => {
  const zipPath = path.join(__dirname, 'public', 'assets', 'downloads', 'GEM_Construction_Management_Desktop.zip');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.download(zipPath, 'GEM_Construction_Management_Desktop.zip', (err) => {
    if (err) {
      console.error('Download error:', err);
      if (!res.headersSent) {
        res.status(404).send('Desktop package not found. Please try again.');
      }
    }
  });
});

// 3b. Full Project Source Code ZIP Download Endpoint
app.get('/api/download/source-code', (req, res) => {
  const zipPath = path.join(__dirname, 'public', 'assets', 'downloads', 'GEM_Construction_Management_SourceCode.zip');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.download(zipPath, 'GEM_Construction_Management_SourceCode.zip', (err) => {
    if (err) {
      console.error('Source code download error:', err);
      if (!res.headersSent) {
        res.status(404).send('Source code ZIP package not found. Please rebuild it and try again.');
      }
    }
  });
});

// 3. Vite development middleware or static production serve
async function startServer() {
  const httpServer = http.createServer(app);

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
}

startServer();
