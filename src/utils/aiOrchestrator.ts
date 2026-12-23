import type {
  AppTabId,
  ObservationStatus,
  PhotoReportTemplateId,
} from '../types';
import { parseStructuredSiteDictation } from '../lib/dictationParser';

export type AiProviderId =
  | 'auto'
  | 'gemini'
  | 'gemini_hydrogen'
  | 'gemini_fidic'
  | 'gemini_vision'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'openai'
  | 'deepseek'
  | 'mistral'
  | 'offline';

export interface AiProviderInfo {
  id: AiProviderId;
  nameAr: string;
  nameEn: string;
  tier: 'auto' | 'free' | 'local' | 'external' | 'offline';
  configured: boolean;
  defaultModel: string;
  notesAr: string;
  notesEn: string;
}

export interface ExternalWebAiTool {
  id: string;
  nameAr: string;
  nameEn: string;
  url: string;
  freeTierAr: string;
  freeTierEn: string;
}

export type AiAppAction =
  | {
      type: 'navigate';
      tab: AppTabId | 'contractor_portal';
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'filter_observations';
      disciplineCode?: string;
      status?: string;
      searchQuery?: string;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'create_observation';
      title: string;
      description: string;
      disciplineCode: string;
      subDiscipline?: string;
      locationZone: string;
      priority?: 'critical' | 'high' | 'medium' | 'low';
      targetModule?: 'snaglist' | 'photo_report';
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'update_observation_status';
      serialNumber: string;
      status: ObservationStatus;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'manage_table_columns';
      operation: 'add' | 'remove' | 'toggle' | 'rename';
      columnId?: string;
      columnLabelAr?: string;
      columnLabelEn?: string;
      columnType?: 'date' | 'text' | 'number';
      visible?: boolean;
      defaultValue?: string;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'manage_project_lists';
      listType: 'zone' | 'contractor' | 'sub_discipline' | 'section_label';
      operation: 'add' | 'remove' | 'rename';
      value: string;
      targetKey?: string;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'draft_official_letter';
      template: 'contractor' | 'employer';
      subject: string;
      recipientName?: string;
      recipientCompany?: string;
      openingText?: string;
      observedIssues?: string[];
      urgentActions?: string[];
      closingText?: string;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'generate_photo_report_from_snags';
      disciplineCode?: string;
      status?: string;
      zone?: string;
      maxItems?: number;
      templateId?: PhotoReportTemplateId;
      titleAr?: string;
      titleEn?: string;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'update_theme';
      theme?: 'light' | 'slate_navy' | 'dark';
      accentColor?: 'amber' | 'emerald' | 'indigo' | 'crimson';
      fontFamily?: 'ibm' | 'cairo' | 'tajawal' | 'almarai';
      fontSizeScale?: 'sm' | 'md' | 'lg';
      customAiCss?: string;
      resetCss?: boolean;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'toggle_color_coded_rows';
      enabled: boolean;
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'photo_report_action';
      templateId?: PhotoReportTemplateId;
      polishSummary?: string;
      addCard?: boolean;
      exportFormat?: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'print';
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'export_trigger';
      format: 'print' | 'excel' | 'print_modal' | 'json';
      labelAr: string;
      labelEn: string;
    }
  | {
      type: 'trigger_sync';
      mode?: 'delta' | 'full';
      labelAr: string;
      labelEn: string;
    };

export interface AiCommandResponse {
  success: boolean;
  providerUsed: AiProviderId;
  modelUsed: string;
  failoverOccurred: boolean;
  failoverReason?: string;
  reply: string;
  actions: AiAppAction[];
}

export const AI_PROVIDER_CATALOG: Omit<AiProviderInfo, 'configured'>[] = [
  {
    id: 'auto',
    nameAr: 'التبديل التلقائي الذكي (مجاني أولاً + مانع التوقف)',
    nameEn: 'Smart Auto-Failover (Free First)',
    tier: 'auto',
    defaultModel: 'gemini-3.1-flash-lite → free cascade',
    notesAr: 'يجرب المحركات المجانية أولاً وينتقل تلقائياً للبديل عند انتهاء الرصيد دون توقف',
    notesEn: 'Automatically fails over across configured engines on quota/429 errors',
  },
  {
    id: 'gemini',
    nameAr: 'Gemini 3.1 Flash Lite (سريع ومجاني — مفعّل الآن)',
    nameEn: 'Gemini 3.1 Flash Lite (Fast Built-in Free)',
    tier: 'free',
    defaultModel: 'gemini-3.1-flash-lite',
    notesAr: 'مثالي لتنفيذ الأوامر السريعة، إعادة برمجة الأعمدة، وصياغة الملاحظات اليومية',
    notesEn: 'Ultra-fast built-in Gemini free-tier model',
  },
  {
    id: 'gemini_hydrogen',
    nameAr: 'Gemini 4 Hydrogen (تحليل هندسي أعمق — مفعّل الآن)',
    nameEn: 'Gemini 4 Hydrogen (Deep Reasoning)',
    tier: 'free',
    defaultModel: 'gemini-4-hydrogen',
    notesAr: 'ممتاز لتحليل مخاطر المقاولين، أسباب التأخير، وإعادة هيكلة التقارير التنفيذية',
    notesEn: 'Balanced deep reasoning engine',
  },
  {
    id: 'gemini_fidic',
    nameAr: 'خبير العقود وخطابات FIDIC (مفعّل الآن)',
    nameEn: 'FIDIC Consultant & Letters Specialist (Active)',
    tier: 'free',
    defaultModel: 'gemini-4-hydrogen (FIDIC Mode)',
    notesAr: 'متخصص في صياغة الإنذارات الرسمية للمقاول والردود الاستشارية للمالك حسب عقود فيديك',
    notesEn: 'Specialized in formal FIDIC notices and client correspondence',
  },
  {
    id: 'gemini_vision',
    nameAr: 'فاحص صور العيوب بالموقع Vision AI (مفعّل الآن)',
    nameEn: 'Site Defect Vision AI Inspector (Active)',
    tier: 'free',
    defaultModel: 'gemini-3.1-flash-lite (Multimodal)',
    notesAr: 'يحلل صور الموقع والرخام والخرسانة والكهرباء ويستخرج الوصف الهندسي والبند والتوصية تلقائياً',
    notesEn: 'Analyzes site photos to detect defects, trade, severity, and corrective action',
  },
  {
    id: 'ollama',
    nameAr: 'Ollama محلي 100% على جهازك (مجاني بلا حدود وبدون نت)',
    nameEn: 'Ollama Local AI (100% Free & Offline)',
    tier: 'local',
    defaultModel: 'qwen2.5:7b',
    notesAr: 'يتصل تلقائياً عند تشغيل برنامج Ollama على جهاز الكمبيوتر المنزلي على المنفذ 11434',
    notesEn: 'Auto-detected when running Ollama locally on your PC at port 11434',
  },
  {
    id: 'offline',
    nameAr: 'المحرك الهندسي الداخلي (يعمل دائماً بدون نت أو توكنز)',
    nameEn: 'Built-in Offline Engineering Engine (Always Ready)',
    tier: 'offline',
    defaultModel: 'gem-deterministic-v2',
    notesAr: 'يعمل 100% بدون إنترنت أو توكنز لتعديل الجدول والألوان وتنفيذ أوامر الموقع المباشرة',
    notesEn: 'Zero-token offline deterministic engine for app control & Arabic formatting',
  },
  {
    id: 'groq',
    nameAr: 'Groq Llama 3.3 70B (سحابي سريع — يتطلب مفتاح خادم)',
    nameEn: 'Groq Llama 3.3 70B (Server Key)',
    tier: 'free',
    defaultModel: 'llama-3.3-70b-versatile',
    notesAr: 'يُفعّل بإضافة GROQ_API_KEY في متغيرات الخادم (باقة مجانية سريعة من Groq)',
    notesEn: 'Activated when GROQ_API_KEY is configured in server environment',
  },
  {
    id: 'openrouter',
    nameAr: 'OpenRouter :free Models (سحابي — يتطلب مفتاح خادم)',
    nameEn: 'OpenRouter Free Models (:free)',
    tier: 'free',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    notesAr: 'يُفعّل بإضافة OPENROUTER_API_KEY في متغيرات الخادم للوصول لنماذج :free',
    notesEn: 'Activated when OPENROUTER_API_KEY is configured in server environment',
  },
  {
    id: 'deepseek',
    nameAr: 'DeepSeek API (سحابي — يتطلب مفتاح خادم)',
    nameEn: 'DeepSeek API',
    tier: 'external',
    defaultModel: 'deepseek-chat',
    notesAr: 'يُفعّل بإضافة DEEPSEEK_API_KEY في متغيرات الخادم',
    notesEn: 'Activated via server DEEPSEEK_API_KEY',
  },
  {
    id: 'openai',
    nameAr: 'OpenAI ChatGPT API (سحابي — يتطلب مفتاح خادم)',
    nameEn: 'OpenAI GPT API',
    tier: 'external',
    defaultModel: 'gpt-4o-mini',
    notesAr: 'يُفعّل بإضافة OPENAI_API_KEY في متغيرات الخادم',
    notesEn: 'Activated via server OPENAI_API_KEY',
  },
  {
    id: 'mistral',
    nameAr: 'Mistral AI API (سحابي — يتطلب مفتاح خادم)',
    nameEn: 'Mistral AI',
    tier: 'external',
    defaultModel: 'mistral-small-latest',
    notesAr: 'يُفعّل بإضافة MISTRAL_API_KEY في متغيرات الخادم',
    notesEn: 'Activated via server MISTRAL_API_KEY',
  },
];

export const EXTERNAL_WEB_AI_TOOLS: ExternalWebAiTool[] = [
  {
    id: 'chatgpt',
    nameAr: 'ChatGPT (الويب المجاني)',
    nameEn: 'ChatGPT Web (Free)',
    url: 'https://chatgpt.com/',
    freeTierAr: 'حساب مجاني مباشر بالمتصفح',
    freeTierEn: 'Free web access',
  },
  {
    id: 'deepseek_web',
    nameAr: 'DeepSeek Chat (مجاني بالكامل)',
    nameEn: 'DeepSeek Web (100% Free)',
    url: 'https://chat.deepseek.com/',
    freeTierAr: 'قوي جداً في العربية والتقارير ومجاني',
    freeTierEn: 'Strong free reasoning',
  },
  {
    id: 'claude',
    nameAr: 'Claude AI (ممتاز في الصياغة)',
    nameEn: 'Claude Web',
    url: 'https://claude.ai/new',
    freeTierAr: 'ممتاز في المراسلات التعاقدية',
    freeTierEn: 'Strong formal drafting',
  },
  {
    id: 'gemini_web',
    nameAr: 'Google Gemini Web',
    nameEn: 'Gemini Web',
    url: 'https://gemini.google.com/',
    freeTierAr: 'مجاني بحساب جوجل',
    freeTierEn: 'Free with Google account',
  },
  {
    id: 'copilot',
    nameAr: 'Microsoft Copilot',
    nameEn: 'Microsoft Copilot',
    url: 'https://copilot.microsoft.com/',
    freeTierAr: 'مجاني مع بحث ويب مدمج',
    freeTierEn: 'Free with web grounding',
  },
];

const VALID_TABS = new Set<string>([
  'dashboard',
  'plan',
  'table',
  'ir',
  'reports',
  'photo_reports',
  'gallery',
  'planning',
  'letters',
  'settings',
  'mobile_field',
  'contractor_portal',
]);

const VALID_PHOTO_TEMPLATES = new Set<PhotoReportTemplateId>([
  'gem_pmc_classic',
  'procore_table_log',
  'planradar_two_col',
  'fieldwire_single_detail',
  'dalux_compact_6grid',
  'autodesk_executive_brief',
]);

const VALID_OBS_STATUS = new Set<ObservationStatus>([
  'open',
  'in_progress',
  'verified',
  'reopened',
  'closed',
  'disputed',
  'distributed',
]);

const BUILTIN_COLUMN_MATCHERS: Array<{ key: string; regex: RegExp; ar: string; en: string }> = [
  { key: 'serial', regex: /(سيريال|كود|رقم|id\b)/i, ar: 'ID (السيريال)', en: 'Serial ID' },
  { key: 'discipline', regex: /(التخصص|البند الرئيسي|\bdiscipline\b)/i, ar: 'البند', en: 'Discipline' },
  { key: 'subDiscipline', regex: /(نوع البند|التخصص الفرعي|sub.?discipline)/i, ar: 'نوع البند', en: 'Sub-Discipline' },
  { key: 'location', regex: /(الموقع|المنطقة|location|zone)/i, ar: 'الموقع', en: 'Location' },
  { key: 'assignedTo', regex: /(المكلف|المسؤول|المقاول|assignee|contractor)/i, ar: 'المكلف', en: 'Assignee' },
  { key: 'description', regex: /(الوصف|التفاصيل|description)/i, ar: 'الوصف', en: 'Description' },
  { key: 'photos', regex: /(الصور|صورة|photos)/i, ar: 'الصور', en: 'Photos' },
  { key: 'priority', regex: /(الأولوية|الاولوية|priority)/i, ar: 'الأولوية', en: 'Priority' },
  { key: 'status', regex: /(الحالة|status)/i, ar: 'الحالة', en: 'Status' },
  { key: 'dueDate', regex: /(الموعد المستهدف|الاستحقاق|due.?date|sla)/i, ar: 'الموعد المستهدف', en: 'Due Date' },
  { key: 'createdAt', regex: /(تاريخ الرصد|تاريخ الإنشاء|created)/i, ar: 'تاريخ الرصد', en: 'Created Date' },
  { key: 'closedAt', regex: /(تاريخ الإغلاق|تاريخ الاغلاق|closed)/i, ar: 'تاريخ الإغلاق', en: 'Closed Date' },
];

export function slugifyCustomColumnId(label: string): string {
  const ascii = label
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_');
  if (ascii.length >= 2) return `custom_${ascii.slice(0, 28)}`;
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return `custom_col_${hash.toString(36)}`;
}

/**
 * Strictly sanitizes CSS generated by an AI agent before injecting into `<style>`.
 * Blocks script injection, external `@import`/`url(...)` exfiltration, and legacy IE expressions.
 */
export function sanitizeAiCss(rawCss: string): string {
  if (!rawCss || typeof rawCss !== 'string') return '';
  let cleaned = rawCss
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/<\/?script[^>]*>/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/@charset\b[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/-moz-binding\s*:[^;}]+;?/gi, '')
    .replace(/behavior\s*:[^;}]+;?/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none');

  cleaned = cleaned.replace(/<[^>]+>/g, '');
  return cleaned.trim().slice(0, 4000);
}

export function buildExternalAiPromptBundle(
  userRequest: string,
  context: {
    projectName?: string;
    drawingNumber?: string;
    activeSection?: string;
    totalObservations?: number;
    openObservations?: number;
    sampleLines?: string;
  },
  language: 'ar' | 'en'
): string {
  const isAr = language !== 'en';
  if (isAr) {
    return [
      `أنت مهندس استشاري أول بمشروع ${context.projectName || 'المتحف المصري الكبير (GEM)'} (رقم المخطط: ${context.drawingNumber || 'GEMIII'}).`,
      `القسم الحالي في النظام: ${context.activeSection || 'workspace'} | إجمالي الملاحظات: ${context.totalObservations ?? 0} | المفتوحة: ${context.openObservations ?? 0}.`,
      context.sampleLines ? `عينة من الملاحظات الحالية:\n${context.sampleLines}` : '',
      `\nالمطلوب منك تنفيذه بدقة وبلغة استشارية احترافية:\n${userRequest || 'مراجعة وصياغة الملاحظات والتقارير بأسلوب استشاري احترافي.'}`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    `You are a Senior Consultant Site Engineer on ${context.projectName || 'The Grand Egyptian Museum (GEM)'} (Drawing: ${context.drawingNumber || 'GEMIII'}).`,
    `Active workspace module: ${context.activeSection || 'workspace'} | Total snags: ${context.totalObservations ?? 0} | Open: ${context.openObservations ?? 0}.`,
    context.sampleLines ? `Current snag sample:\n${context.sampleLines}` : '',
    `\nRequest:\n${userRequest || 'Review and draft formal consultant engineering output.'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function normalizeAiActions(rawActions: unknown): AiAppAction[] {
  if (!Array.isArray(rawActions)) return [];
  const normalized: AiAppAction[] = [];

  for (const item of rawActions.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, any>;
    const type = String(raw.type || '').trim();

    if (type === 'navigate' && VALID_TABS.has(String(raw.tab))) {
      normalized.push({
        type: 'navigate',
        tab: raw.tab,
        labelAr: String(raw.labelAr || `الانتقال إلى ${raw.tab}`),
        labelEn: String(raw.labelEn || `Open ${raw.tab}`),
      });
    } else if (type === 'filter_observations') {
      normalized.push({
        type: 'filter_observations',
        ...(raw.disciplineCode ? { disciplineCode: String(raw.disciplineCode).toUpperCase().slice(0, 12) } : {}),
        ...(raw.status ? { status: String(raw.status).slice(0, 24) } : {}),
        ...(raw.searchQuery ? { searchQuery: String(raw.searchQuery).slice(0, 120) } : {}),
        labelAr: String(raw.labelAr || 'تصفية سجل الملاحظات'),
        labelEn: String(raw.labelEn || 'Filter observations table'),
      });
    } else if (type === 'create_observation' && (raw.title || raw.description)) {
      normalized.push({
        type: 'create_observation',
        title: String(raw.title || raw.description).slice(0, 68),
        description: String(raw.description || raw.title).slice(0, 600),
        disciplineCode: String(raw.disciplineCode || 'ARCH').toUpperCase().slice(0, 8),
        ...(raw.subDiscipline ? { subDiscipline: String(raw.subDiscipline).slice(0, 80) } : {}),
        locationZone: String(raw.locationZone || 'Piazza').slice(0, 80),
        priority: ['critical', 'high', 'medium', 'low'].includes(raw.priority) ? raw.priority : 'high',
        targetModule: raw.targetModule === 'photo_report' ? 'photo_report' : 'snaglist',
        labelAr: String(raw.labelAr || 'إنشاء ملاحظة جديدة'),
        labelEn: String(raw.labelEn || 'Create new snag observation'),
      });
    } else if (
      type === 'update_observation_status' &&
      raw.serialNumber &&
      VALID_OBS_STATUS.has(raw.status)
    ) {
      normalized.push({
        type: 'update_observation_status',
        serialNumber: String(raw.serialNumber).toUpperCase().slice(0, 32),
        status: raw.status,
        labelAr: String(raw.labelAr || `تحديث حالة ${raw.serialNumber}`),
        labelEn: String(raw.labelEn || `Update ${raw.serialNumber}`),
      });
    } else if (type === 'manage_table_columns') {
      const op = ['add', 'remove', 'toggle', 'rename'].includes(raw.operation) ? raw.operation : 'add';
      const colLabelAr = raw.columnLabelAr ? String(raw.columnLabelAr).trim().slice(0, 64) : undefined;
      const colLabelEn = raw.columnLabelEn ? String(raw.columnLabelEn).trim().slice(0, 64) : colLabelAr;
      const colId = raw.columnId
        ? String(raw.columnId).trim().slice(0, 48)
        : colLabelAr
          ? slugifyCustomColumnId(colLabelAr)
          : undefined;
      if (colId || colLabelAr) {
        normalized.push({
          type: 'manage_table_columns',
          operation: op,
          ...(colId ? { columnId: colId } : {}),
          ...(colLabelAr ? { columnLabelAr: colLabelAr } : {}),
          ...(colLabelEn ? { columnLabelEn: colLabelEn } : {}),
          columnType: ['date', 'number', 'text'].includes(raw.columnType) ? raw.columnType : 'text',
          ...(raw.visible !== undefined ? { visible: Boolean(raw.visible) } : {}),
          ...(raw.defaultValue ? { defaultValue: String(raw.defaultValue).slice(0, 80) } : {}),
          labelAr: String(raw.labelAr || `تعديل أعمدة الجدول (${colLabelAr || colId})`),
          labelEn: String(raw.labelEn || `Update table columns (${colLabelEn || colId})`),
        });
      }
    } else if (type === 'manage_project_lists' && raw.value) {
      const listType = ['zone', 'contractor', 'sub_discipline', 'section_label'].includes(raw.listType)
        ? raw.listType
        : 'zone';
      const operation = ['add', 'remove', 'rename'].includes(raw.operation) ? raw.operation : 'add';
      normalized.push({
        type: 'manage_project_lists',
        listType,
        operation,
        value: String(raw.value).trim().slice(0, 120),
        ...(raw.targetKey ? { targetKey: String(raw.targetKey).trim().slice(0, 64) } : {}),
        labelAr: String(raw.labelAr || `تحديث قوائم المشروع (${raw.value})`),
        labelEn: String(raw.labelEn || `Update project lists (${raw.value})`),
      });
    } else if (type === 'draft_official_letter' && (raw.subject || raw.openingText)) {
      normalized.push({
        type: 'draft_official_letter',
        template: raw.template === 'employer' ? 'employer' : 'contractor',
        subject: String(raw.subject || 'Site Progress & Rectification Notice').slice(0, 220),
        ...(raw.recipientName ? { recipientName: String(raw.recipientName).slice(0, 120) } : {}),
        ...(raw.recipientCompany ? { recipientCompany: String(raw.recipientCompany).slice(0, 160) } : {}),
        ...(raw.openingText ? { openingText: String(raw.openingText).slice(0, 1500) } : {}),
        ...(Array.isArray(raw.observedIssues)
          ? { observedIssues: raw.observedIssues.map((x: unknown) => String(x).slice(0, 320)).slice(0, 8) }
          : {}),
        ...(Array.isArray(raw.urgentActions)
          ? { urgentActions: raw.urgentActions.map((x: unknown) => String(x).slice(0, 320)).slice(0, 8) }
          : {}),
        ...(raw.closingText ? { closingText: String(raw.closingText).slice(0, 400) } : {}),
        labelAr: String(raw.labelAr || 'صياغة وفتح الخطاب الرسمي'),
        labelEn: String(raw.labelEn || 'Draft & Open Official Letter'),
      });
    } else if (type === 'generate_photo_report_from_snags') {
      const templateId = VALID_PHOTO_TEMPLATES.has(raw.templateId) ? raw.templateId : undefined;
      normalized.push({
        type: 'generate_photo_report_from_snags',
        ...(raw.disciplineCode ? { disciplineCode: String(raw.disciplineCode).toUpperCase().slice(0, 12) } : {}),
        ...(raw.status ? { status: String(raw.status).slice(0, 24) } : {}),
        ...(raw.zone ? { zone: String(raw.zone).slice(0, 80) } : {}),
        maxItems: Math.min(24, Math.max(1, Number(raw.maxItems) || 8)),
        ...(templateId ? { templateId } : {}),
        ...(raw.titleAr ? { titleAr: String(raw.titleAr).slice(0, 140) } : {}),
        ...(raw.titleEn ? { titleEn: String(raw.titleEn).slice(0, 140) } : {}),
        labelAr: String(raw.labelAr || 'توليد تقرير مصور مباشرة من سجل الملاحظات'),
        labelEn: String(raw.labelEn || 'Generate Photo Report from Snags'),
      });
    } else if (type === 'update_theme') {
      const theme = ['light', 'slate_navy', 'dark'].includes(raw.theme) ? raw.theme : undefined;
      const accentColor = ['amber', 'emerald', 'indigo', 'crimson'].includes(raw.accentColor)
        ? raw.accentColor
        : undefined;
      const fontFamily = ['ibm', 'cairo', 'tajawal', 'almarai'].includes(raw.fontFamily)
        ? raw.fontFamily
        : undefined;
      const fontSizeScale = ['sm', 'md', 'lg'].includes(raw.fontSizeScale) ? raw.fontSizeScale : undefined;
      const customAiCss = typeof raw.customAiCss === 'string' ? sanitizeAiCss(raw.customAiCss) : undefined;
      normalized.push({
        type: 'update_theme',
        ...(theme ? { theme } : {}),
        ...(accentColor ? { accentColor } : {}),
        ...(fontFamily ? { fontFamily } : {}),
        ...(fontSizeScale ? { fontSizeScale } : {}),
        ...(customAiCss ? { customAiCss } : {}),
        ...(raw.resetCss ? { resetCss: true } : {}),
        labelAr: String(raw.labelAr || 'تعديل مظهر وشكل النظام'),
        labelEn: String(raw.labelEn || 'Customize UI appearance'),
      });
    } else if (type === 'toggle_color_coded_rows') {
      normalized.push({
        type: 'toggle_color_coded_rows',
        enabled: Boolean(raw.enabled),
        labelAr: String(raw.labelAr || (raw.enabled ? 'تفعيل تلوين الصفوف' : 'إلغاء تلوين الصفوف')),
        labelEn: String(raw.labelEn || 'Toggle color-coded rows'),
      });
    } else if (type === 'photo_report_action') {
      const templateId = VALID_PHOTO_TEMPLATES.has(raw.templateId) ? raw.templateId : undefined;
      const exportFormat = ['pdf', 'docx', 'doc', 'xlsx', 'print'].includes(raw.exportFormat)
        ? raw.exportFormat
        : undefined;
      normalized.push({
        type: 'photo_report_action',
        ...(templateId ? { templateId } : {}),
        ...(raw.polishSummary ? { polishSummary: String(raw.polishSummary).slice(0, 1200) } : {}),
        ...(raw.addCard ? { addCard: true } : {}),
        ...(exportFormat ? { exportFormat } : {}),
        labelAr: String(raw.labelAr || 'تنفيذ إجراء بالتقرير المصور'),
        labelEn: String(raw.labelEn || 'Update Photo Report'),
      });
    } else if (
      type === 'export_trigger' &&
      ['print', 'excel', 'print_modal', 'json'].includes(raw.format)
    ) {
      normalized.push({
        type: 'export_trigger',
        format: raw.format,
        labelAr: String(raw.labelAr || `تصدير (${raw.format})`),
        labelEn: String(raw.labelEn || `Export (${raw.format})`),
      });
    } else if (type === 'trigger_sync') {
      normalized.push({
        type: 'trigger_sync',
        mode: raw.mode === 'full' ? 'full' : 'delta',
        labelAr: String(raw.labelAr || 'مزامنة سحابية'),
        labelEn: String(raw.labelEn || 'Sync Cloud Data'),
      });
    }
  }

  return normalized;
}

function cleanColumnLabelCandidate(text: string): string {
  return text
    .replace(/(?:لو سمحت|من فضلك|وشكراً|وشكرا|بس|فقط|بالكامل|داخل الجدول|في الجدول|فى الجدول|بجدول الملاحظات|في سجل الملاحظات|فى سجل الملاحظات|بقسم الاسناج ليست|في الاسناج ليست|فى الاسناج ليست)/gi, '')
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 56);
}

function inferColumnType(label: string): 'date' | 'text' | 'number' {
  if (/(تاريخ|موعد|ميعاد|بداية|انتهاء|استلام|توقيت|date|start|finish)/i.test(label)) {
    return 'date';
  }
  if (/(كمية|رقم|تكلفة|سعر|نسبة|عدد|مبلغ|وزن|طول|qty|amount|cost|price|number)/i.test(label)) {
    return 'number';
  }
  return 'text';
}

/**
 * Fast, 100% free offline & colloquial Egyptian-Arabic engineering command resolver.
 * Supports whole-app control AND live schema reprogramming (custom Snag List columns, renaming headers,
 * project zones/contractors, official FIDIC letter drafting, and Snag->Photo Report generation).
 */
export function resolveDeterministicLocalActions(
  commandText: string,
  context?: {
    disciplines?: Array<{ id: string; code: string; nameAr?: string; nameEn?: string }>;
    subDisciplinesMap?: Record<string, string[]>;
    zones?: string[];
  }
): { replyAr: string; replyEn: string; actions: AiAppAction[] } {
  const raw = String(commandText || '').trim();
  const lower = raw.toLowerCase();
  const actions: AiAppAction[] = [];
  const messagesAr: string[] = [];
  const messagesEn: string[] = [];

  // 0. Live Table Reprogramming / Dynamic Custom Columns (Colloquial Egyptian Arabic + English)
  const wantsAddColumn =
    /(?:عمود\s+(?:زيادة|اضافي|إضافي|جديد)|(?:أضف|اضف|زود|ضيف|اعمل|انشئ|أنشئ)\s+(?:لي\s+)?(?:عمود|خانة|حقل)|(?:تعيد|عيد|اعمل)\s+برمجة.*?(?:عمود|خانة|حقل|تاريخ)|add\s+(?:a\s+)?column|new\s+column)/i.test(
      raw
    );
  const wantsRemoveColumn = /(?:احذف|امسح|الغي|شيل|remove|delete)\s+(?:عمود|خانة)\s+([^\n،,.!?]+)/i.exec(raw);
  const wantsToggleColumn = /(?:اخفي|إخفاء|أظهر|اظهر|اعرض|hide|show)\s+عمود\s+([^\n،,.!?]+)/i.exec(raw);
  const wantsRenameColumn = /(?:غير\s+(?:اسم|عنوان)\s+عمود|سمي\s+عمود|rename\s+column)\s+([^\n،,.]+?)\s+(?:إلى|الى|لـ|to)\s+([^\n،,.!?]+)/i.exec(
    raw
  );

  if (wantsAddColumn) {
    let extractedLabel = '';
    const m1 = raw.match(/(?:يكون\s+في[هة]|في[هة]|باسم|اسمه|بعنوان|عنوانه)\s+([^\n،,.!?]+?)(?:\s+(?:بس|فقط|في\s+الجدول|بالجدول|لو\s+سمحت|$)|$)/i);
    const m2 = raw.match(/(?:أضف|اضف|زود|ضيف|اعمل|انشئ|أنشئ)\s+(?:لي\s+)?(?:عمود|خانة|حقل)\s+(?:جديد[ة]?|زيادة|إضافي[ة]?)?\s*(?:باسم|اسمه|لـ?)?\s*([^\n،,.!?]+)/i);
    const m3 = raw.match(/عمود\s+(?:جديد|زيادة|إضافي)\s*(?:باسم|اسمه|في[هة])?\s*([^\n،,.!?]+)/i);
    const mEn = raw.match(/(?:add\s+(?:a\s+)?column|new\s+column)\s+(?:named|called|for)?\s*["']?([^"'\n,.!?]+)["']?/i);

    extractedLabel = cleanColumnLabelCandidate(m1?.[1] || m2?.[1] || m3?.[1] || mEn?.[1] || '');
    if (!extractedLabel || extractedLabel.length < 2) {
      extractedLabel = /(تاريخ|بداية)/i.test(raw) ? 'تاريخ بداية البند' : 'حقل إضافي';
    }

    const colType = inferColumnType(extractedLabel);
    const colId = slugifyCustomColumnId(extractedLabel);
    actions.push({
      type: 'manage_table_columns',
      operation: 'add',
      columnId: colId,
      columnLabelAr: extractedLabel,
      columnLabelEn: extractedLabel,
      columnType: colType,
      visible: true,
      labelAr: `إضافة عمود "${extractedLabel}" (${colType === 'date' ? 'تاريخ' : colType === 'number' ? 'رقم' : 'نص'}) بسجل الملاحظات`,
      labelEn: `Add "${extractedLabel}" column to Snag Register`,
    });

    if (/(الاسناج|السناج|الجدول|سجل الملاحظات|snag|table)/i.test(raw)) {
      actions.push({
        type: 'navigate',
        tab: 'table',
        labelAr: 'فتح سجل الملاحظات لعرض العمود الجديد',
        labelEn: 'Open Snag Register with new column',
      });
    }

    messagesAr.push(
      `تمت إعادة برمجة جدول سجل الملاحظات وإضافة عمود "${extractedLabel}" (${
        colType === 'date' ? 'حقل تاريخ تفاعلي' : colType === 'number' ? 'حقل رقمي' : 'حقل نصي'
      }) مع تفعيل التعديل الفوري والحفظ في نافذة الملاحظة والتصدير إلى Excel.`
    );
    messagesEn.push(`Added live "${extractedLabel}" (${colType}) column to Snag Register & Observation Modal.`);
  } else if (wantsRemoveColumn) {
    const target = cleanColumnLabelCandidate(wantsRemoveColumn[1] || '');
    if (target) {
      actions.push({
        type: 'manage_table_columns',
        operation: 'remove',
        columnId: slugifyCustomColumnId(target),
        columnLabelAr: target,
        labelAr: `إزالة العمود المخصص "${target}"`,
        labelEn: `Remove column "${target}"`,
      });
      messagesAr.push(`تمت إزالة العمود "${target}" من جدول سجل الملاحظات.`);
      messagesEn.push(`Removed column "${target}".`);
    }
  } else if (wantsToggleColumn) {
    const isHide = /(اخفي|إخفاء|hide)/i.test(raw);
    const target = cleanColumnLabelCandidate(wantsToggleColumn[1] || '');
    const builtin = BUILTIN_COLUMN_MATCHERS.find((b) => b.regex.test(target));
    const colId = builtin ? builtin.key : slugifyCustomColumnId(target);
    actions.push({
      type: 'manage_table_columns',
      operation: 'toggle',
      columnId: colId,
      columnLabelAr: builtin ? builtin.ar : target,
      visible: !isHide,
      labelAr: `${isHide ? 'إخفاء' : 'إظهار'} عمود ${builtin ? builtin.ar : target}`,
      labelEn: `${isHide ? 'Hide' : 'Show'} column ${builtin ? builtin.en : target}`,
    });
    messagesAr.push(`تم ${isHide ? 'إخفاء' : 'إظهار'} عمود "${builtin ? builtin.ar : target}" بالجدول.`);
    messagesEn.push(`${isHide ? 'Hidden' : 'Shown'} column ${builtin ? builtin.en : target}.`);
  } else if (wantsRenameColumn) {
    const oldLabel = cleanColumnLabelCandidate(wantsRenameColumn[1] || '');
    const newLabel = cleanColumnLabelCandidate(wantsRenameColumn[2] || '');
    const builtin = BUILTIN_COLUMN_MATCHERS.find((b) => b.regex.test(oldLabel));
    const colId = builtin ? builtin.key : slugifyCustomColumnId(oldLabel);
    if (newLabel) {
      actions.push({
        type: 'manage_table_columns',
        operation: 'rename',
        columnId: colId,
        columnLabelAr: newLabel,
        columnLabelEn: newLabel,
        labelAr: `تغيير اسم عمود "${oldLabel}" إلى "${newLabel}"`,
        labelEn: `Rename column "${oldLabel}" to "${newLabel}"`,
      });
      messagesAr.push(`تم تغيير عنوان العمود إلى "${newLabel}" فوراً.`);
      messagesEn.push(`Renamed column header to "${newLabel}".`);
    }
  }

  // 0b. Project Lists Management (Zones, Contractors, Section Titles)
  const addZoneMatch = raw.match(/(?:أضف|اضف|زود|ضيف)\s+(?:منطقة|موقع|zone)\s+([^\n،,.!?]+)/i);
  const addContractorMatch = raw.match(/(?:أضف|اضف|زود|ضيف)\s+(?:مقاول|شركة|contractor)\s+([^\n،,.!?]+)/i);
  const renameSectionMatch = raw.match(/(?:غير اسم قسم|سمي قسم|سمّي قسم)\s+(?:سجل الملاحظات|الاسناج)\s+(?:إلى|الى|لـ)\s+([^\n،,.!?]+)/i);

  if (addZoneMatch) {
    const val = cleanColumnLabelCandidate(addZoneMatch[1]);
    if (val) {
      actions.push({
        type: 'manage_project_lists',
        listType: 'zone',
        operation: 'add',
        value: val,
        labelAr: `إضافة منطقة "${val}" لقوائم المشروع`,
        labelEn: `Add project zone "${val}"`,
      });
      messagesAr.push(`تمت إضافة المنطقة الجديدة "${val}" إلى قائمة مواقع المشروع.`);
      messagesEn.push(`Added zone "${val}".`);
    }
  } else if (addContractorMatch) {
    const val = cleanColumnLabelCandidate(addContractorMatch[1]);
    if (val) {
      actions.push({
        type: 'manage_project_lists',
        listType: 'contractor',
        operation: 'add',
        value: val,
        labelAr: `إضافة المقاول "${val}" لقوائم المشروع`,
        labelEn: `Add contractor "${val}"`,
      });
      messagesAr.push(`تمت إضافة المقاول "${val}" إلى قائمة مقاولي المشروع.`);
      messagesEn.push(`Added contractor "${val}".`);
    }
  } else if (renameSectionMatch) {
    const val = cleanColumnLabelCandidate(renameSectionMatch[1]);
    if (val) {
      actions.push({
        type: 'manage_project_lists',
        listType: 'section_label',
        operation: 'rename',
        targetKey: 'punchListTitle',
        value: val,
        labelAr: `تغيير عنوان سجل الملاحظات إلى "${val}"`,
        labelEn: `Rename Snaglist title to "${val}"`,
      });
      messagesAr.push(`تم تعديل عنوان قسم سجل الملاحظات إلى "${val}".`);
      messagesEn.push(`Updated Snaglist section title to "${val}".`);
    }
  }

  // 0c. Generate Photo Report directly from Snags
  if (
    /(?:اعمل|أنشئ|انشئ|جهز|حوّل|حول|ولد|ولّد)\s+(?:لي\s+)?(?:تقرير مصور|التقرير المصور).*?(?:من|لـ|عن)?\s*(?:الملاحظات|السناج|الاسناج|المفتوحة|المتأخرة|معماري|مدني|كهرباء|ميكانيك|بيازا|piazza)/i.test(
      raw
    )
  ) {
    const discCode = /(معمار|رخام|arch)/i.test(raw)
      ? 'ARCH'
      : /(مدني|خرسان|civ)/i.test(raw)
        ? 'CIV'
        : /(كهرب|إنارة|elec)/i.test(raw)
          ? 'ELEC'
          : /(ميكانيك|سباك|تكييف|mech)/i.test(raw)
            ? 'MECH'
            : undefined;
    const statusFilter = /(متأخر|overdue)/i.test(raw)
      ? 'overdue'
      : /(مفتوح|open)/i.test(raw)
        ? 'open'
        : undefined;
    actions.push({
      type: 'generate_photo_report_from_snags',
      ...(discCode ? { disciplineCode: discCode } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      maxItems: 8,
      labelAr: 'توليد تقرير مصور تلقائياً من ملاحظات الموقع',
      labelEn: 'Generate Photo Report from active snags',
    });
    messagesAr.push('تم تجميع الملاحظات المطابقة وتوليد التقرير المصور بها تلقائياً.');
    messagesEn.push('Generated Photo Report directly from matching site snags.');
  }

  // 0d. Draft Official FIDIC Letter directly into Official Letters module
  if (
    /(?:اكتب|اعمل|جهز|صغ|صيغ|حرر)\s+(?:لي\s+)?(?:خطاب|جواب|إنذار|انذار)\s+(?:رسمي\s+)?(?:للمقاول|للمالك|بشأن|عن|للمتأخرات|تأخير)/i.test(
      raw
    )
  ) {
    const toEmployer = /(للمالك|للهيئة|employer|gema)/i.test(raw);
    actions.push({
      type: 'draft_official_letter',
      template: toEmployer ? 'employer' : 'contractor',
      subject: toEmployer
        ? 'Consultant Executive Progress & Status Update'
        : 'Formal Notice: Urgent Rectification of Overdue Site Snags & Recovery Schedule',
      openingText:
        'Further to our continuous site inspections and the pending Snag Register, the Engineer notes with concern the delay in rectifying critical open quality observations against the approved milestone schedule.',
      observedIssues: [
        'Several high-priority quality snags have exceeded the contractual SLA deadline without closure requests.',
        'Insufficient trade supervision and manpower allocated to rectification activities.',
      ],
      urgentActions: [
        'Deploy dedicated snag rectification crews within 48 hours.',
        'Submit Inspection Requests (IR) with Before/After photographic evidence for every closed snag.',
      ],
      labelAr: 'صياغة الخطاب الرسمي وفتحه بمحرر الخطابات',
      labelEn: 'Draft & open Official Letter',
    });
    messagesAr.push('تمت صياغة الخطاب الرسمي حسب ضوابط FIDIC وإرساله لمحرر الخطابات الرسمية.');
    messagesEn.push('Drafted Official FIDIC Letter and opened editor.');
  }

  // 1. UI / Theme / CSS Re-styling Commands
  const wantsResetCss = /(اعادة ضبط الشكل|إعادة ضبط المظهر|رجع الشكل|استرجع التصميم|reset style|reset css|default design)/i.test(raw);
  const wantsDark = /(وضع داكن|الوضع الداكن|ليلي|ثيم داكن|خليه اسود|خليه أسود|dark mode|dark theme)/i.test(raw);
  const wantsLight = /(وضع فاتح|الوضع الفاتح|نهاري|ثيم فاتح|خليه ابيض|خليه أبيض|light mode|light theme)/i.test(raw);
  const wantsNavy = /(كحلي|أزرق داكن|slate|navy)/i.test(raw);

  const wantsEmerald = /(لون أخضر|اللون الاخضر|أخضر|اخضر|emerald|green accent)/i.test(raw);
  const wantsIndigo = /(لون أزرق|أزرق|بنفسجي|indigo|blue accent)/i.test(raw);
  const wantsCrimson = /(لون أحمر|أحمر|قرمزي|crimson|red accent)/i.test(raw);
  const wantsAmber = /(لون ذهبي|برتقالي|أمبر|amber|gold accent)/i.test(raw);

  const wantsRoundButtons = /(زراير دائرية|أزرار دائرية|حواف دائرية|rounded|pill buttons)/i.test(raw);
  const wantsSharpButtons = /(زراير مربعة|حواف حادة|كلاسيك هندسي|sharp corners|square buttons)/i.test(raw);
  const wantsCompactRows = /(كبر الخط|خط كبير|large font)/i.test(raw)
    ? 'lg'
    : /(صغر الخط|خط صغير|small font)/i.test(raw)
      ? 'sm'
      : undefined;

  const fontMatch = /(cairo|كايرو)/i.test(raw)
    ? 'cairo'
    : /(tajawal|تجوال)/i.test(raw)
      ? 'tajawal'
      : /(almarai|المراعي)/i.test(raw)
        ? 'almarai'
        : /(ibm)/i.test(raw)
          ? 'ibm'
          : undefined;

  if (
    wantsResetCss ||
    wantsDark ||
    wantsLight ||
    wantsNavy ||
    wantsEmerald ||
    wantsIndigo ||
    wantsCrimson ||
    wantsAmber ||
    wantsRoundButtons ||
    wantsSharpButtons ||
    wantsCompactRows ||
    fontMatch
  ) {
    let customAiCss: string | undefined;
    if (wantsRoundButtons) {
      customAiCss = 'button, .btn-press { border-radius: 9999px !important; } .card-surface { border-radius: 16px !important; }';
    } else if (wantsSharpButtons) {
      customAiCss = 'button, .btn-press, .card-surface { border-radius: 4px !important; }';
    }

    const theme = wantsDark ? 'dark' : wantsLight ? 'light' : wantsNavy ? 'slate_navy' : undefined;
    const accentColor = wantsEmerald
      ? 'emerald'
      : wantsIndigo
        ? 'indigo'
        : wantsCrimson
          ? 'crimson'
          : wantsAmber
            ? 'amber'
            : undefined;

    actions.push({
      type: 'update_theme',
      ...(theme ? { theme } : {}),
      ...(accentColor ? { accentColor } : {}),
      ...(fontMatch ? { fontFamily: fontMatch } : {}),
      ...(wantsCompactRows ? { fontSizeScale: wantsCompactRows } : {}),
      ...(customAiCss ? { customAiCss } : {}),
      ...(wantsResetCss ? { resetCss: true, theme: 'light', accentColor: 'amber', fontSizeScale: 'md' } : {}),
      labelAr: wantsResetCss ? 'إعادة ضبط مظهر التطبيق للوضع القياسي' : 'تحديث مظهر وألوان النظام مباشرة',
      labelEn: wantsResetCss ? 'Reset app theme & styling' : 'Apply live UI styling updates',
    });
    messagesAr.push(wantsResetCss ? 'تمت إعادة ضبط شكل وألوان النظام للوضع القياسي.' : 'تم تطبيق تعديلات الشكل والألوان والخطوط فوراً على الواجهة.');
    messagesEn.push(wantsResetCss ? 'Restored default UI appearance.' : 'Applied live UI appearance updates.');
  }

  // 2. Toggle table row color-coding
  if (/(تلوين الصفوف|لون الصفوف|color coded|highlight rows)/i.test(raw)) {
    const disable = /(الغي|إلغاء|بدون|اوقف|disable|off|hide)/i.test(raw);
    actions.push({
      type: 'toggle_color_coded_rows',
      enabled: !disable,
      labelAr: !disable ? 'تفعيل تلوين صفوف الجدول حسب الحالة' : 'إيقاف تلوين الصفوف',
      labelEn: !disable ? 'Enable color-coded snag rows' : 'Disable color-coded rows',
    });
    messagesAr.push(!disable ? 'تم تفعيل تلوين صفوف الملاحظات حسب الحالة.' : 'تم إيقاف تلوين الصفوف.');
    messagesEn.push(!disable ? 'Enabled color-coded rows.' : 'Disabled color-coded rows.');
  }

  // 3. Photo Report Template Switch & Export Commands
  const mentionsPhotoReport =
    actions.every((a) => a.type !== 'generate_photo_report_from_snags') &&
    /(التقرير المصور|تقرير مصور|نموذج التقرير|فورم|قالب|photo report|template|procore|planradar|fieldwire|dalux|autodesk)/i.test(
      raw
    );
  if (mentionsPhotoReport) {
    let templateId: PhotoReportTemplateId | undefined;
    if (/procore/i.test(lower)) templateId = 'procore_table_log';
    else if (/planradar/i.test(lower)) templateId = 'planradar_two_col';
    else if (/fieldwire/i.test(lower)) templateId = 'fieldwire_single_detail';
    else if (/dalux|6|ستة|مكثف/i.test(lower)) templateId = 'dalux_compact_6grid';
    else if (/autodesk|تنفيذي|exec/i.test(lower)) templateId = 'autodesk_executive_brief';
    else if (/(كلاسيك|gem|hill|افتراضي|اصلي|أصلي)/i.test(lower)) templateId = 'gem_pmc_classic';

    const exportFormat = /(pdf|بي دي اف)/i.test(lower)
      ? 'pdf'
      : /(docx|word|وورد)/i.test(lower)
        ? 'docx'
        : /(excel|xlsx|اكسل|إكسل)/i.test(lower)
          ? 'xlsx'
          : /(طباعة|print)/i.test(lower)
            ? 'print'
            : undefined;

    actions.push({
      type: 'photo_report_action',
      ...(templateId ? { templateId } : {}),
      ...(exportFormat ? { exportFormat } : {}),
      labelAr: templateId ? `تحويل قالب التقرير المصور (${templateId})` : 'فتح وضبط التقرير المصور',
      labelEn: templateId ? `Switch Photo Report to ${templateId}` : 'Open Photo Report action',
    });
    messagesAr.push(
      templateId
        ? `تم فتح قسم التقرير المصور وتحويل القالب فوراً مع الحفاظ على كافة الصور والشعارات.`
        : `تم فتح التقرير المصور وتنفيذ الإجراء المطلوب.`
    );
    messagesEn.push(templateId ? `Switched Photo Report template to ${templateId}.` : 'Triggered Photo Report action.');
  }

  // 4. Serial status update (e.g. "أغلق ARC-001")
  const serialMatch = raw.match(/\b([A-Za-z]{2,5}-\d{1,5})\b/);
  if (serialMatch && /(اغلاق|إغلاق|أغلق|مغلق|تحقق|تم الفحص|معالجة|إعادة فتح|اعادة فتح|close|verify|reopen|in progress)/i.test(raw)) {
    const serial = serialMatch[1].toUpperCase();
    const status: ObservationStatus = /(اغلاق|إغلاق|أغلق|مغلق|close)/i.test(raw)
      ? 'closed'
      : /(تحقق|تم الفحص|verify)/i.test(raw)
        ? 'verified'
        : /(إعادة فتح|اعادة فتح|reopen)/i.test(raw)
          ? 'reopened'
          : 'in_progress';
    actions.push({
      type: 'update_observation_status',
      serialNumber: serial,
      status,
      labelAr: `تحديث حالة ${serial} إلى ${status}`,
      labelEn: `Update ${serial} → ${status}`,
    });
    messagesAr.push(`تم تحديث حالة الملاحظة ${serial} إلى (${status}).`);
    messagesEn.push(`Updated ${serial} status to ${status}.`);
  }

  // 5. Filter observations
  if (
    actions.length === 0 &&
    /(اعرض|اظهر|فلتر|تصفية|فلاتر|ابحث عن|هات|show|filter|find)/i.test(raw) &&
    /(ملاحظ|سناج|snag|متأخر|مفتوح|مغلق|معمار|مدني|كهرب|ميكانيك|زراع|overdue|open|closed)/i.test(raw)
  ) {
    const status = /(متأخر|overdue)/i.test(raw)
      ? 'overdue'
      : /(مفتوح|open)/i.test(raw)
        ? 'open'
        : /(مغلق|closed)/i.test(raw)
          ? 'closed'
          : /(جاري|معالجة|in_progress)/i.test(raw)
            ? 'in_progress'
            : undefined;
    const disciplineCode = /(معمار|رخام|arch)/i.test(raw)
      ? 'ARCH'
      : /(مدني|خرسان|civ)/i.test(raw)
        ? 'CIV'
        : /(كهرب|إنارة|elec)/i.test(raw)
          ? 'ELEC'
          : /(ميكانيك|سباك|تكييف|mech)/i.test(raw)
            ? 'MECH'
            : /(زراع|لاندسكيب|land)/i.test(raw)
              ? 'LAND'
              : /(إنشائ|انشائ|struct)/i.test(raw)
                ? 'STR'
                : undefined;
    actions.push({
      type: 'filter_observations',
      ...(status ? { status } : {}),
      ...(disciplineCode ? { disciplineCode } : {}),
      labelAr: 'تصفية وعرض سجل الملاحظات',
      labelEn: 'Open filtered Snag Register',
    });
    messagesAr.push('تم فتح سجل الملاحظات وتطبيق التصفية المطلوبة مباشرة.');
    messagesEn.push('Opened Snag Register with requested filters.');
  }

  // 6. Create observation directly
  if (
    /(أنشئ ملاحظة|انشئ ملاحظة|أضف ملاحظة|اضف ملاحظة|سجل ملاحظة|رصد ملاحظة|ملاحظة جديدة|create snag|add snag|new observation)/i.test(
      raw
    )
  ) {
    const parsed = parseStructuredSiteDictation(raw, {
      disciplines: context?.disciplines,
      subDisciplinesMap: context?.subDisciplinesMap,
      zones: context?.zones,
    });
    actions.push({
      type: 'create_observation',
      title: parsed.title,
      description: parsed.formalDescription,
      disciplineCode: parsed.disciplineCode,
      subDiscipline: parsed.subDiscipline,
      locationZone: parsed.locationZone,
      priority: 'high',
      targetModule: 'snaglist',
      labelAr: `إنشاء ملاحظة (${parsed.disciplineCode}) في ${parsed.locationZone}`,
      labelEn: `Create ${parsed.disciplineCode} snag in ${parsed.locationZone}`,
    });
    messagesAr.push(`تم رصد الملاحظة (${parsed.disciplineCode}) في ${parsed.locationZone}: "${parsed.title}".`);
    messagesEn.push(`Created ${parsed.disciplineCode} observation in ${parsed.locationZone}.`);
  }

  // 7. Navigation across sections
  const navTargets: Array<{ regex: RegExp; tab: AppTabId | 'contractor_portal'; ar: string; en: string }> = [
    { regex: /(لوحة التحكم|الرئيسية|الداشبورد|dashboard)/i, tab: 'dashboard', ar: 'لوحة التحكم', en: 'Dashboard' },
    { regex: /(المخطط|المخططات|الخريطة|الكاد|blueprint|plan|cad)/i, tab: 'plan', ar: 'المخططات الهندسية', en: 'Blueprints' },
    { regex: /(سجل الملاحظات|الاسناج|السناج|الجدول|snaglist|table)/i, tab: 'table', ar: 'سجل الملاحظات', en: 'Snag Register' },
    { regex: /(طلبات الفحص|فحص الاعمال|فحص الأعمال|\bir\b|wir)/i, tab: 'ir', ar: 'طلبات الفحص IR', en: 'Inspection Requests' },
    { regex: /(التقارير التنفيذية|تقارير الموقف|التقارير|progress report|reports)/i, tab: 'reports', ar: 'تقارير الموقف', en: 'Progress Reports' },
    { regex: /(معرض الصور|الصور اليومية|gallery)/i, tab: 'gallery', ar: 'معرض الصور', en: 'Photo Gallery' },
    { regex: /(الجدول الزمني|التخطيط|البريمافيرا|planning|schedule)/i, tab: 'planning', ar: 'التخطيط والجدول الزمني', en: 'Planning' },
    { regex: /(الخطابات|المراسلات|letters)/i, tab: 'letters', ar: 'الخطابات الرسمية', en: 'Official Letters' },
    { regex: /(الإعدادات|الاعدادات|النسخ الاحتياطي|settings)/i, tab: 'settings', ar: 'الإعدادات', en: 'Settings' },
    { regex: /(وضع الموبايل|تطبيق الموبايل|mobile mode|field app)/i, tab: 'mobile_field', ar: 'واجهة الموبايل', en: 'Mobile Field View' },
    { regex: /(بوابة المقاول|contractor portal)/i, tab: 'contractor_portal', ar: 'بوابة المقاول', en: 'Contractor Portal' },
  ];

  if (
    actions.length === 0 &&
    /(افتح|انتقل|اذهب|وريني|شغل|اختر|عرض قسم|open|go to|switch to|show)/i.test(raw)
  ) {
    for (const target of navTargets) {
      if (target.regex.test(raw)) {
        actions.push({
          type: 'navigate',
          tab: target.tab,
          labelAr: `فتح قسم ${target.ar}`,
          labelEn: `Open ${target.en}`,
        });
        messagesAr.push(`تم الانتقال مباشرة إلى قسم ${target.ar}.`);
        messagesEn.push(`Navigated to ${target.en}.`);
        break;
      }
    }
  }

  // 8. Export & Sync Triggers
  if (actions.length === 0 && /(تصدير إكسل|تصدير اكسل|export excel|xlsx)/i.test(raw)) {
    actions.push({ type: 'export_trigger', format: 'excel', labelAr: 'تصدير سجل الملاحظات إلى Excel', labelEn: 'Export Excel' });
    messagesAr.push('تم بدء تصدير ملف Excel المنسق لسجل الملاحظات.');
    messagesEn.push('Triggered Excel export.');
  } else if (actions.length === 0 && /(طباعة|اطبع|print)/i.test(raw)) {
    actions.push({ type: 'export_trigger', format: 'print_modal', labelAr: 'فتح نافذة الطباعة والتصدير', labelEn: 'Open Print & Export' });
    messagesAr.push('تم فتح نافذة الطباعة والتصدير المنسقة.');
    messagesEn.push('Opened Print & Export modal.');
  } else if (actions.length === 0 && /(زامن|مزامنة|ارفع السحابة|sync now|cloud sync)/i.test(raw)) {
    actions.push({ type: 'trigger_sync', mode: 'delta', labelAr: 'مزامنة المشروع السحابية', labelEn: 'Sync Cloud Data' });
    messagesAr.push('تم تشغيل أمر المزامنة اليدوية.');
    messagesEn.push('Triggered manual cloud sync.');
  }

  if (actions.length === 0) {
    return {
      replyAr:
        'اكتب لي بأسلوبك العادي أي أمر تريده بالبرنامج (مثل: "ضيف عمود تاريخ بداية البند في الاسناج ليست"، "اعمل تقرير مصور للملاحظات المفتوحة"، "اكتب خطاب رسمي للمقاول عن التأخيرات"، "حوّل التقرير المصور لـ Procore"، أو "غير شكل الأزرار والألوان").',
      replyEn:
        'Tell me freely what you want to change or build (e.g., "Add an Item Start Date column to the Snaglist", "Generate a Photo Report from open snags", "Draft an official contractor delay letter", or "Customize colors & UI").',
      actions: [],
    };
  }

  return {
    replyAr: messagesAr.join('\n'),
    replyEn: messagesEn.join('\n'),
    actions,
  };
}
