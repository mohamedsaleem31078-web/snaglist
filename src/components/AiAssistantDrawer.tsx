import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles, X, Send, Copy, Check, ArrowRightLeft,
  FileCheck, AlertTriangle, RefreshCw, Mic, Square,
  Layers, FileText, PlusCircle, Wand2, ExternalLink,
  Cpu, CheckCircle2, Palette, Zap, Camera
} from 'lucide-react';
import { CustomTableColumn, Discipline, Observation, ProjectMetadata } from '../types';
import { UniversalVoiceRecorder } from '../utils/audioRecorder';
import { compressImage } from '../utils/imageCompressor';
import { isObservationOverdue } from '../utils/slaTracker';
import { authorizedFetch } from '../lib/apiClient';
import {
  AI_PROVIDER_CATALOG,
  buildExternalAiPromptBundle,
  EXTERNAL_WEB_AI_TOOLS,
  resolveDeterministicLocalActions,
  type AiAppAction,
  type AiProviderId,
  type AiProviderInfo,
} from '../utils/aiOrchestrator';

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'ar' | 'en';
  activeTab?: string;
  contextSectionHint?: string | null;
  prefillPrompt?: string | null;
  theme?: 'light' | 'slate_navy' | 'dark';
  accentColor?: string;
  preferredProvider?: AiProviderId;
  autoFailover?: boolean;
  onChangeProviderPrefs?: (provider: AiProviderId, autoFailover: boolean) => void;
  observations?: Observation[];
  disciplines?: Discipline[];
  project?: ProjectMetadata;
  customColumns?: CustomTableColumn[];
  onApplyText?: (text: string) => void;
  onExecuteAiActions?: (actions: AiAppAction[]) => void;
  onCreateObservationFromAi?: (draft: {
    title: string;
    description: string;
    disciplineCode: string;
    subDiscipline?: string;
    locationZone: string;
    targetModule?: 'snaglist' | 'photo_report';
    photoUrl?: string;
  }) => void;
  onSortAndCategorizeAll?: () => Promise<string | null> | string | void;
}

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actionUsed?: string;
  createdFromMsg?: boolean;
  providerUsed?: string;
  modelUsed?: string;
  failoverOccurred?: boolean;
  executedActions?: AiAppAction[];
  imagePreview?: string;
  visionDraft?: {
    title: string;
    description: string;
    disciplineCode: string;
    subDiscipline?: string;
    locationZone: string;
    photoUrl?: string;
  };
}

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  isOpen,
  onClose,
  language,
  activeTab,
  contextSectionHint,
  prefillPrompt,
  theme = 'light',
  accentColor = 'amber',
  preferredProvider = 'auto',
  autoFailover = true,
  onChangeProviderPrefs,
  observations = [],
  disciplines = [],
  project,
  customColumns = [],
  onApplyText,
  onExecuteAiActions,
  onCreateObservationFromAi,
  onSortAndCategorizeAll,
}) => {
  const isAr = language === 'ar';
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>(preferredProvider || 'auto');
  const [failoverEnabled, setFailoverEnabled] = useState<boolean>(autoFailover !== false);
  const [providers, setProviders] = useState<AiProviderInfo[]>(() =>
    AI_PROVIDER_CATALOG.map((p) => ({
      ...p,
      configured: ['auto', 'offline', 'gemini', 'gemini_hydrogen', 'gemini_fidic', 'gemini_vision'].includes(p.id),
    }))
  );
  const [showExternalTools, setShowExternalTools] = useState(false);
  const [copiedExternalNotice, setCopiedExternalNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'm1',
      sender: 'assistant',
      text: isAr
        ? 'أهلاً بك في مركز التحكم الذكي (GEM Construction AI).\nاكتب لي بأسلوبك العادي (بالطريقة البلدي) أي تعديل أو مهمة تريدها فوراً داخل البرنامج بدون قيود، مثل:\n• "عيد برمجة الاسناج ليست وضيف عمود فيه تاريخ بداية البند"\n• "اعمل تقرير مصور من الملاحظات المفتوحة"\n• "اكتب خطاب رسمي للمقاول عن التأخيرات"\n• أو اضغط أيقونة الكاميرا لرفع صورة موقع وفحص العيوب تلقائياً.'
        : 'Welcome to GEM Construction AI. Write freely what you want changed or automated—add custom columns to the Snaglist, inspect uploaded site photos with Vision AI, generate Photo Reports from snags, draft FIDIC letters, or customize the UI live.',
      timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const voiceRecorderRef = useRef<UniversalVoiceRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const accumulatedTranscriptRef = useRef('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedProvider(preferredProvider || 'auto');
  }, [preferredProvider]);

  useEffect(() => {
    setFailoverEnabled(autoFailover !== false);
  }, [autoFailover]);

  useEffect(() => {
    if (prefillPrompt && isOpen) {
      setInput(prefillPrompt);
    }
  }, [prefillPrompt, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void authorizedFetch('/api/ai/providers')
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.providers)) {
          setProviders(data.providers);
        }
      })
      .catch(() => {
        // Keep safe offline catalog when backend is disconnected
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const effectiveSection = contextSectionHint || activeTab || 'workspace';

  const projectContextSummary = useMemo(() => {
    const overdueList = observations.filter((o) => isObservationOverdue(o));
    const contractorStats = new Map<string, { open: number; overdue: number; total: number }>();
    for (const o of observations) {
      const cName = o.contractor?.trim() || 'BESIX - ORASCOM JV';
      const entry = contractorStats.get(cName) || { open: 0, overdue: 0, total: 0 };
      entry.total += 1;
      if (o.status !== 'closed' && o.status !== 'verified') entry.open += 1;
      if (isObservationOverdue(o)) entry.overdue += 1;
      contractorStats.set(cName, entry);
    }
    const topContractors = Array.from(contractorStats.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open)
      .slice(0, 6);

    return {
      projectName: project ? (isAr ? project.projectNameAr : project.projectNameEn) : 'Grand Egyptian Museum',
      drawingNumber: project?.drawingNumber || 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
      activeSection: effectiveSection,
      theme,
      accentColor,
      totalObservations: observations.length,
      openObservations: observations.filter((o) => o.status !== 'closed').length,
      overdueCount: overdueList.length,
      customColumns: customColumns.map((c) => ({
        id: c.id,
        labelAr: c.labelAr,
        labelEn: c.labelEn,
        type: c.type,
        visible: c.visible,
      })),
      riskAnalytics: { topContractors },
      disciplines: disciplines.map((d) => `${d.code}:${isAr ? d.nameAr : d.nameEn}`).slice(0, 8),
      zones: Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean))).slice(0, 12),
      sampleSerials: observations.map((o) => o.serialNumber).slice(0, 12),
    };
  }, [project, isAr, effectiveSection, theme, accentColor, observations, customColumns, disciplines]);

  // Context-aware whole-app presets based on currently open section
  const contextualQuickCommands = useMemo(() => {
    const sec = effectiveSection.toLowerCase();
    if (sec.includes('photo_report') || sec.includes('مصورة')) {
      return isAr
        ? [
            { label: 'تحويل لقالب Procore الجدولي', cmd: 'حوّل التقرير المصور لنموذج Procore الجدولي' },
            { label: 'تحويل لقالب Autodesk التنفيذي', cmd: 'حوّل التقرير المصور لنموذج Autodesk التنفيذي' },
            { label: 'تصدير التقرير PDF', cmd: 'صدّر التقرير المصور PDF' },
          ]
        : [
            { label: 'Switch to Procore Table', cmd: 'Switch photo report to Procore template' },
            { label: 'Switch to Autodesk Brief', cmd: 'Switch photo report to Autodesk template' },
            { label: 'Export Photo Report PDF', cmd: 'Export photo report as PDF' },
          ];
    }
    if (sec.includes('table') || sec.includes('الملاحظات')) {
      return isAr
        ? [
            { label: 'عرض الملاحظات المتأخرة فقط', cmd: 'اعرض الملاحظات المتأخرة فقط في السجل' },
            { label: 'تفعيل تلوين الصفوف', cmd: 'فعّل تلوين الصفوف حسب الحالة' },
            { label: 'تصدير السجل إلى Excel', cmd: 'تصدير سجل الملاحظات إكسل' },
          ]
        : [
            { label: 'Filter Overdue Only', cmd: 'Filter overdue observations in snag table' },
            { label: 'Enable Color Rows', cmd: 'Enable color coded rows' },
            { label: 'Export Table Excel', cmd: 'Export observations to Excel' },
          ];
    }
    if (sec.includes('plan') || sec.includes('مخطط')) {
      return isAr
        ? [
            { label: 'رصد ملاحظة رخام بالبيازا', cmd: 'أضف ملاحظة جديدة معماري رخام في البيازا وجود كسر بحافة البلاطة' },
            { label: 'فتح سجل الملاحظات', cmd: 'افتح سجل الملاحظات' },
            { label: 'تغيير المظهر للوضع الداكن', cmd: 'فعّل الوضع الداكن باللون الذهبي' },
          ]
        : [
            { label: 'Add Marble Snag at Piazza', cmd: 'Add new marble observation at Piazza' },
            { label: 'Open Snag Register', cmd: 'Open snaglist table' },
            { label: 'Switch to Dark Mode', cmd: 'Enable dark mode' },
          ];
    }
    return isAr
      ? [
          { label: 'الوضع الداكن + أخضر زمردي', cmd: 'فعّل الوضع الداكن مع اللون الأخضر' },
          { label: 'أزرار دائرية حديثة', cmd: 'خلي الأزرار دائرية بحواف ناعمة' },
          { label: 'إعادة ضبط الشكل القياسي', cmd: 'إعادة ضبط الشكل القياسي للنظام' },
        ]
      : [
          { label: 'Dark Mode + Emerald', cmd: 'Enable dark mode with emerald accent' },
          { label: 'Rounded Modern UI', cmd: 'Make buttons rounded modern style' },
          { label: 'Reset Default Look', cmd: 'Reset default design' },
        ];
  }, [effectiveSection, isAr]);

  if (!isOpen) return null;

  const handleProviderChange = (nextProvider: AiProviderId) => {
    setSelectedProvider(nextProvider);
    onChangeProviderPrefs?.(nextProvider, failoverEnabled);
  };

  const handleFailoverToggle = (enabled: boolean) => {
    setFailoverEnabled(enabled);
    onChangeProviderPrefs?.(selectedProvider, enabled);
  };

  const handleSend = async (customPrompt?: string, action: string = 'command_or_general') => {
    const rawTyped = input.trim();
    const textToSend = (customPrompt || rawTyped).trim();
    if (!textToSend || isLoading) return;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!customPrompt) setInput('');
    setIsLoading(true);

    try {
      // Whole-app command routing for natural chat & quick command presets
      if (action === 'command_or_general' || action === 'general') {
        try {
          const response = await authorizedFetch('/api/ai/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              command: textToSend,
              provider: selectedProvider,
              autoFailover: failoverEnabled,
              language,
              context: {
                ...projectContextSummary,
                disciplines,
              },
            }),
          });
          const data = await response.json();
          if (!response.ok || data?.useLocalDeterministic) {
            throw new Error(data?.code || 'OFFLINE_HANDOFF');
          }
          let executedActions: AiAppAction[] = Array.isArray(data?.actions) ? data.actions : [];
          if (executedActions.length === 0) {
            const localDet = resolveDeterministicLocalActions(textToSend, {
              disciplines,
              zones: projectContextSummary.zones,
            });
            if (localDet.actions.length > 0) {
              executedActions = localDet.actions;
            }
          }
          if (executedActions.length > 0 && onExecuteAiActions) {
            onExecuteAiActions(executedActions);
          }

          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              sender: 'assistant',
              text: data?.reply || (isAr ? 'تم تنفيذ الطلب.' : 'Done.'),
              actionUsed: 'command',
              providerUsed: data?.providerUsed,
              modelUsed: data?.modelUsed,
              failoverOccurred: Boolean(data?.failoverOccurred),
              executedActions,
              timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          return;
        } catch {
          // Offline local command fallback
          const local = resolveDeterministicLocalActions(textToSend, {
            disciplines,
            zones: projectContextSummary.zones,
          });
          if (local.actions.length > 0 && onExecuteAiActions) {
            onExecuteAiActions(local.actions);
          }
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              sender: 'assistant',
              text: isAr ? local.replyAr : local.replyEn,
              actionUsed: 'command',
              providerUsed: 'offline',
              modelUsed: 'gem-deterministic-v2',
              failoverOccurred: selectedProvider !== 'offline',
              executedActions: local.actions,
              timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          return;
        }
      }

      // Structured engineering assist tools
      const response = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          task: action,
          provider: selectedProvider,
          autoFailover: failoverEnabled,
          text: textToSend,
          context: projectContextSummary,
        }),
      });

      const data = await response.json();
      let botText = data.result || (isAr ? 'تمت المعالجة بنجاح.' : 'Processed.');

      if (action === 'sort_and_organize' && typeof botText === 'string' && botText.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(botText);
          const lines: string[] = [];
          if (parsed.overview) lines.push(parsed.overview);
          if (Array.isArray(parsed.groups)) {
            for (const g of parsed.groups) {
              lines.push(`\n• ${g.title}:`);
              if (Array.isArray(g.bullets)) {
                for (const b of g.bullets) lines.push(`  - ${b}`);
              }
            }
          }
          if (lines.length > 0) botText = lines.join('\n');
        } catch {
          // keep text as-is
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: botText,
          actionUsed: action,
          providerUsed: data?.providerUsed,
          modelUsed: data?.modelUsed || data?.model,
          failoverOccurred: Boolean(data?.failoverOccurred),
          timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: isAr
            ? 'تعذر الوصول للخادم — تم التحويل للمحرك الهندسي الداخلي بدون توقف.'
            : 'Backend unreachable — offline engine handled the request cleanly.',
          providerUsed: 'offline',
          modelUsed: 'gem-deterministic-v2',
          failoverOccurred: true,
          timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSortAllProjectObservations = async () => {
    if (isLoading) return;
    if (onSortAndCategorizeAll) {
      setIsLoading(true);
      const userPromptMsg: Message = {
        id: `u-${Date.now()}`,
        sender: 'user',
        text: isAr
          ? `ترتيب وتصنيف وصياغة ملاحظات المشروع الحالية (${observations.length} ملاحظة)`
          : `Sort, categorize, and summarize all ${observations.length} project observations`,
        timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, userPromptMsg]);
      try {
        const resText = await onSortAndCategorizeAll();
        if (typeof resText === 'string' && resText.trim()) {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              sender: 'assistant',
              text: resText,
              actionUsed: 'sort_and_organize',
              timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const sampleLines = observations
      .slice(0, 25)
      .map((o) => `${o.serialNumber} [${o.locationZone}]: ${o.title} - ${o.description}`)
      .join('\n');
    await handleSend(
      sampleLines || (isAr ? 'ملخص الموقف التنفيذي لمشروع المتحف المصري الكبير' : 'GEM executive summary'),
      'sort_and_organize'
    );
  };

  const handleVisionPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isAnalyzingPhoto || isLoading) return;

    setIsAnalyzingPhoto(true);
    try {
      const compressedDataUrl = await compressImage(file, 1400, 1400, 0.84);
      const ts = new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          id: `u-img-${Date.now()}`,
          sender: 'user',
          text: isAr ? `فحص صورة موقع بالذكاء الاصطناعي (${file.name})` : `Vision AI site photo inspection (${file.name})`,
          imagePreview: compressedDataUrl,
          timestamp: ts,
        },
      ]);

      const resp = await authorizedFetch('/api/ai/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: compressedDataUrl,
          mimeType: file.type || 'image/jpeg',
          language,
          disciplines,
          zones: projectContextSummary.zones,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.defect) {
        throw new Error(data?.message || (isAr ? 'تعذر تحليل الصورة حالياً.' : 'Vision photo analysis failed.'));
      }

      const d = data.defect;
      const summaryText = isAr
        ? [
            `🔍 التشخيص الهندسي للصورة:`,
            `• العنوان المقترح: ${d.title}`,
            `• التخصص: ${d.disciplineCode}${d.subDiscipline ? ` (${d.subDiscipline})` : ''} · المنطقة: ${d.locationZone} · الأولوية: ${d.priority}`,
            `• الوصف الفني: ${d.formalDescription}`,
            d.rootCause ? `• السبب الجذري المحتمل: ${d.rootCause}` : '',
            d.actionRequired ? `• الإجراء المطلوب: ${d.actionRequired}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `🔍 Engineering Photo Diagnosis:`,
            `• Title: ${d.title}`,
            `• Discipline: ${d.disciplineCode}${d.subDiscipline ? ` (${d.subDiscipline})` : ''} · Zone: ${d.locationZone} · Priority: ${d.priority}`,
            `• Technical Description: ${d.formalDescription}`,
            d.rootCause ? `• Probable Root Cause: ${d.rootCause}` : '',
            d.actionRequired ? `• Required Action: ${d.actionRequired}` : '',
          ]
            .filter(Boolean)
            .join('\n');

      setMessages((prev) => [
        ...prev,
        {
          id: `a-img-${Date.now()}`,
          sender: 'assistant',
          text: summaryText,
          actionUsed: 'vision_inspect',
          providerUsed: data.providerUsed || 'gemini_vision',
          modelUsed: data.modelUsed || 'gemini-3.1-flash-lite',
          failoverOccurred: Boolean(data.failoverOccurred),
          visionDraft: {
            title: String(d.title || 'Site Observation'),
            description: d.actionRequired
              ? `${d.formalDescription}\n${isAr ? 'الإجراء المطلوب:' : 'Required Action:'} ${d.actionRequired}`
              : String(d.formalDescription || d.title),
            disciplineCode: String(d.disciplineCode || 'ARCH').toUpperCase(),
            subDiscipline: d.subDiscipline ? String(d.subDiscipline) : undefined,
            locationZone: String(d.locationZone || 'Piazza'),
            photoUrl: compressedDataUrl,
          },
          timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-img-err-${Date.now()}`,
          sender: 'assistant',
          text: err?.message || (isAr ? 'تعذر فحص الصورة بالذكاء الاصطناعي.' : 'Could not analyze uploaded photo.'),
          timestamp: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsAnalyzingPhoto(false);
    }
  };

  const handleCreateObsFromMessage = async (msg: Message) => {
    if (!onCreateObservationFromAi || creatingId) return;
    setCreatingId(msg.id);
    try {
      if (msg.visionDraft) {
        onCreateObservationFromAi({
          ...msg.visionDraft,
          targetModule: 'snaglist',
        });
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, createdFromMsg: true } : m)));
        return;
      }

      const resp = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'whatsapp_classify',
          provider: selectedProvider,
          autoFailover: failoverEnabled,
          text: msg.text,
          context: projectContextSummary,
        }),
      });
      const data = await resp.json();
      let parsed: Record<string, any> = {};
      if (typeof data?.result === 'string') {
        try {
          const cleaned = data.result.replace(/```json|```/gi, '').trim();
          parsed = JSON.parse(cleaned);
        } catch {
          parsed = {};
        }
      }
      onCreateObservationFromAi({
        title: String(parsed.title || msg.text.split('\n')[0] || (isAr ? 'ملاحظة موقع' : 'Site Observation')).slice(0, 65),
        description: String(parsed.formalDescription || parsed.summary || msg.text),
        disciplineCode: String(parsed.disciplineCode || 'ARCH').toUpperCase(),
        subDiscipline: parsed.subDiscipline ? String(parsed.subDiscipline) : undefined,
        locationZone: String(parsed.locationZone || 'Piazza'),
        targetModule: 'snaglist',
      });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, createdFromMsg: true } : m)));
    } catch {
      onCreateObservationFromAi({
        title: msg.text.split('\n')[0].slice(0, 65) || (isAr ? 'ملاحظة موقع' : 'Site Observation'),
        description: msg.text,
        disciplineCode: 'ARCH',
        locationZone: 'Piazza',
        targetModule: 'snaglist',
      });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, createdFromMsg: true } : m)));
    } finally {
      setCreatingId(null);
    }
  };

  const handleCopyContextForExternal = (toolName: string) => {
    const sampleLines = observations
      .slice(0, 6)
      .map((o) => `- ${o.serialNumber} [${o.locationZone}] (${o.status}): ${o.title}`)
      .join('\n');
    const bundle = buildExternalAiPromptBundle(
      input.trim(),
      {
        ...projectContextSummary,
        sampleLines,
      },
      language
    );
    void navigator.clipboard?.writeText(bundle);
    setCopiedExternalNotice(
      isAr
        ? `تم نسخ السياق والطلب لـ ${toolName} — الصقه هناك فور فتح النافذة.`
        : `Copied context & prompt for ${toolName} — paste in the new tab.`
    );
    setTimeout(() => setCopiedExternalNotice(null), 5000);
  };

  const toggleVoiceDictation = async () => {
    if (isRecordingVoice) {
      setIsRecordingVoice(false);
      setIsTranscribingVoice(true);
      try {
        try {
          recognitionRef.current?.stop();
        } catch {
          // ignore
        }
        let spoken = accumulatedTranscriptRef.current.trim();
        if (voiceRecorderRef.current) {
          const rec = await voiceRecorderRef.current.stop();
          voiceRecorderRef.current = null;
          if (!spoken && rec.blob && rec.blob.size > 120) {
            const base64Audio = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
              reader.readAsDataURL(rec.blob);
            });
            if (base64Audio) {
              const tRes = await authorizedFetch('/api/gemini/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  base64Audio,
                  mimeType: rec.mimeType,
                  classify: false,
                }),
              });
              const tData = await tRes.json();
              if (tData?.transcript) spoken = String(tData.transcript).trim();
            }
          }
        }
        if (spoken) {
          setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
        }
      } catch {
        // ignore gracefully
      } finally {
        setIsTranscribingVoice(false);
      }
      return;
    }

    accumulatedTranscriptRef.current = '';
    setIsRecordingVoice(true);
    try {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SR) {
        const sr = new SR();
        sr.lang = isAr ? 'ar-EG' : 'en-US';
        sr.continuous = true;
        sr.interimResults = true;
        let finalSegs = '';
        sr.onresult = (ev: any) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const piece = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) {
              finalSegs = `${finalSegs} ${piece}`.trim();
            } else {
              interim = `${interim} ${piece}`.trim();
            }
          }
          accumulatedTranscriptRef.current = `${finalSegs} ${interim}`.trim();
        };
        sr.onerror = () => {};
        sr.start();
        recognitionRef.current = sr;
      }
    } catch {
      // ignore
    }

    try {
      const recorder = new UniversalVoiceRecorder();
      voiceRecorderRef.current = recorder;
      await recorder.start();
    } catch {
      // ignore
    }
  };

  const handleCopy = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const activeProviderMeta = providers.find((p) => p.id === selectedProvider);

  return (
    <div
      className="fixed inset-y-0 start-0 z-50 w-full sm:w-[490px] bg-white dark:bg-[#0F1623] shadow-2xl border-e border-slate-200 dark:border-slate-800 flex flex-col font-sans"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. Header */}
      <div className="px-4 py-3 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {isAr ? 'مركز التحكم الذكي (GEM AI Agent)' : 'GEM Universal AI Agent'}
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
              {isAr ? `القسم الحالي: ${effectiveSection}` : `Active Section: ${effectiveSection}`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Multi-Provider Engine Selector + Auto-Failover + External Web AI Launcher */}
      <div className="px-3.5 py-2.5 bg-slate-50/70 dark:bg-[#0B0F17]/60 border-b border-slate-200 dark:border-slate-800 space-y-2 text-xs">
        <div className="flex items-center gap-2">
          <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
            {isAr ? 'محرك الذكاء:' : 'AI Engine:'}
          </label>
          <select
            value={selectedProvider}
            onChange={(e) => handleProviderChange(e.target.value as AiProviderId)}
            className="flex-1 min-w-0 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-[11px] font-medium focus:outline-none focus:border-blue-500"
          >
            <optgroup label={isAr ? 'محركات مفعّلة وجاهزة الآن داخل البرنامج (بدون إعدادات)' : 'Active In-App Engines (Ready Now)'}>
              {providers
                .filter((p) => p.configured)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.nameAr : p.nameEn}
                  </option>
                ))}
            </optgroup>
            {providers.some((p) => !p.configured) && (
              <optgroup label={isAr ? 'محركات إضافية (محلي على جهازك / مفاتيح سحابية)' : 'Additional Engines (Local PC / Cloud Keys)'}>
                {providers
                  .filter((p) => !p.configured)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {isAr ? p.nameAr : p.nameEn} ({isAr ? 'يحتاج تشغيل محلي أو مفتاح خادم' : 'local/server key'})
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={failoverEnabled}
              onChange={(e) => handleFailoverToggle(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              {isAr
                ? 'تبديل تلقائي عند انتهاء الرصيد (مجاني أولاً)'
                : 'Auto-failover on quota limit'}
            </span>
          </label>

          <button
            type="button"
            onClick={() => setShowExternalTools((v) => !v)}
            className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-medium inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3 h-3" />
            <span>{isAr ? 'مواقع خارجية (اختياري)' : 'External Sites (Optional)'}</span>
          </button>
        </div>

        {activeProviderMeta && (
          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            {isAr ? activeProviderMeta.notesAr : activeProviderMeta.notesEn}
            {' · '}
            <span className="font-code">{activeProviderMeta.defaultModel}</span>
          </div>
        )}

        {showExternalTools && (
          <div className="p-2.5 rounded-md bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {isAr
                ? 'انقر لنسخ سياق مشروعك والطلب مع فتح الأداة الخارجية مجاناً في تبويب جديد:'
                : 'Click any tool to copy live GEM project context + open in a new tab:'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXTERNAL_WEB_AI_TOOLS.map((tool) => (
                <a
                  key={tool.id}
                  href={tool.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleCopyContextForExternal(isAr ? tool.nameAr : tool.nameEn)}
                  className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 no-underline transition-colors"
                >
                  <ExternalLink className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? tool.nameAr : tool.nameEn}</span>
                </a>
              ))}
            </div>
            {copiedExternalNotice && (
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                ✓ {copiedExternalNotice}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Contextual Whole-App Commands + Engineering Tools */}
      <div className="p-3 bg-white dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 text-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{isAr ? 'أوامر التحكم والتنسيق الفوري للقسم:' : 'Live App & Section Commands:'}</span>
          </span>
          <Palette className="w-3.5 h-3.5 text-slate-400" />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {contextualQuickCommands.map((q) => (
            <button
              key={q.cmd}
              type="button"
              disabled={isLoading}
              onClick={() => void handleSend(q.cmd, 'command_or_general')}
              className="px-2.5 py-1.5 rounded-md bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800/60 text-[11px] font-semibold text-amber-900 dark:text-amber-200 transition-colors"
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              handleSend(
                input.trim() ||
                  (isAr
                    ? 'قم بصياغة ملاحظة فحص استلام رخام غير مطابق للمناسيب بلغة استشاري رسمية'
                    : 'Formalize marble level discrepancy observation in consultant style'),
                'enhance'
              )
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <FileCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{isAr ? 'صياغة وتنقيح ملاحظة' : 'Formalize Snag'}</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={handleSortAllProjectObservations}
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{isAr ? 'ترتيب وتصنيف الملاحظات' : 'Sort & Group All'}</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              handleSend(
                input.trim() || 'Chipped marble tiles at expansion joint require grouting and re-inspection.',
                'translate'
              )
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{isAr ? 'ترجمة هندسية AR/EN' : 'Translate AR/EN'}</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              handleSend(
                input.trim() ||
                  (isAr
                    ? 'صياغة خطاب رسمي للمقاول بشأن تأخر أعمال التشطيبات بمنطقة الساحة الخارجية وطلب برنامج استعجال'
                    : 'Draft formal consultant letter regarding external plaza progress delay'),
                'letter_draft'
              )
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">{isAr ? 'صياغة خطاب رسمي' : 'Draft Letter'}</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              handleSend(
                input.trim() ||
                  observations
                    .slice(0, 12)
                    .map((o) => `• ${o.locationZone}: ${o.title}`)
                    .join('\n') ||
                  'تقرير موقف الأعمال اليومي بالمتحف المصري الكبير',
                'progress_summary'
              )
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">{isAr ? 'ملخص تقرير تنفيذي' : 'Progress Summary'}</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              handleSend(
                input.trim() ||
                  (isAr
                    ? 'ظهور شروخ وتفاوت في فواصل التمدد بأعمال الرخام والأرضيات الخارجية'
                    : 'Hairline cracks and uneven expansion joint gaps in exterior paving'),
                'root_cause'
              )
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 transition-colors"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate">{isAr ? 'تحليل السبب الجذري' : 'Root Cause'}</span>
          </button>
        </div>
      </div>

      {/* 4. Message Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC] dark:bg-[#090D16] text-xs">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] p-3 rounded-lg leading-relaxed ${
                msg.sender === 'user'
                  ? 'bg-blue-600 text-white rounded-be-none'
                  : 'bg-white dark:bg-[#0F1623] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bs-none'
              }`}
            >
              {msg.imagePreview && (
                <img
                  src={msg.imagePreview}
                  alt="Site Defect"
                  className="mb-2 max-h-40 w-full rounded object-cover border border-white/20"
                />
              )}
              <p className="whitespace-pre-line text-xs font-normal">{msg.text}</p>

              {msg.executedActions && msg.executedActions.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
                  {msg.executedActions.map((act, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? act.labelAr : act.labelEn}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-1 px-1 text-[10px] text-slate-400 font-code tabular-nums">
              <span>{msg.timestamp}</span>
              {msg.providerUsed && (
                <>
                  <span>·</span>
                  <span>
                    {msg.providerUsed}
                    {msg.modelUsed ? ` (${msg.modelUsed})` : ''}
                    {msg.failoverOccurred ? (isAr ? ' · تبديل تلقائي' : ' · failover') : ''}
                  </span>
                </>
              )}
              {msg.sender === 'assistant' && msg.id !== 'm1' && (
                <div className="flex flex-wrap items-center gap-2 font-sans">
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.text, msg.id)}
                    className="hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-0.5"
                  >
                    {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === msg.id ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ' : 'Copy')}</span>
                  </button>

                  {onCreateObservationFromAi && (
                    <button
                      type="button"
                      disabled={creatingId === msg.id || msg.createdFromMsg}
                      onClick={() => handleCreateObsFromMessage(msg)}
                      className={`flex items-center gap-1 font-semibold ${
                        msg.createdFromMsg
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-blue-600 dark:text-blue-400 hover:underline'
                      }`}
                    >
                      <PlusCircle className="w-3 h-3" />
                      <span>
                        {msg.createdFromMsg
                          ? isAr ? '✓ أُنشئت كملاحظة' : '✓ Added to Snags'
                          : creatingId === msg.id
                          ? isAr ? 'جاري الإنشاء...' : 'Adding...'
                          : isAr ? 'إنشاء كملاحظة' : 'Add Snag'}
                      </span>
                    </button>
                  )}

                  {onApplyText && (
                    <button
                      type="button"
                      onClick={() => onApplyText(msg.text)}
                      className="hover:text-blue-500 text-blue-600 dark:text-blue-400 font-semibold"
                    >
                      {isAr ? 'تطبيق في الحقل' : 'Apply'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {(isLoading || isTranscribingVoice || isAnalyzingPhoto) && (
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 text-xs p-2.5 bg-white dark:bg-[#0F1623] rounded-md border border-slate-200 dark:border-slate-800 w-fit">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            <span>
              {isAnalyzingPhoto
                ? isAr ? 'جاري فحص الصورة هندسياً بالذكاء البصري...' : 'Inspecting site photo with Vision AI...'
                : isTranscribingVoice
                  ? isAr ? 'جاري تحويل الصوت لنص...' : 'Transcribing voice...'
                  : isAr ? 'جاري التنفيذ والصياغة...' : 'Executing command...'}
            </span>
          </div>
        )}
      </div>

      {/* 5. Input Box with Voice Dictation & Vision AI Inspection */}
      <div className="p-3 bg-white dark:bg-[#0F1623] border-t border-slate-200 dark:border-slate-800">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleVisionPhotoUpload}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(undefined, 'command_or_general');
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            disabled={isAnalyzingPhoto || isLoading}
            className="min-h-[40px] min-w-[40px] rounded-md flex items-center justify-center transition-colors shrink-0 border bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-slate-800 disabled:opacity-40"
            title={isAr ? 'فحص صورة موقع بالذكاء الاصطناعي (Vision AI)' : 'Inspect Site Photo with Vision AI'}
          >
            <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </button>

          <button
            type="button"
            onClick={toggleVoiceDictation}
            disabled={isTranscribingVoice}
            className={`min-h-[40px] min-w-[40px] rounded-md flex items-center justify-center transition-colors shrink-0 border ${
              isRecordingVoice
                ? 'bg-rose-600 border-rose-500 text-white'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title={isRecordingVoice ? (isAr ? 'إيقاف التسجيل' : 'Stop Dictation') : (isAr ? 'إملاء صوتي' : 'Voice Dictate')}
          >
            {isRecordingVoice ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isRecordingVoice
                ? isAr ? 'تحدث الآن... اضغط المربع للإيقاف' : 'Speak now... tap stop'
                : isAr
                  ? 'اكتب بأي أسلوب أو بالبلدي: ضيف عمود، اعمل تقرير مصور، اكتب خطاب، أو غير الشكل...'
                  : 'Command freely: add column, generate photo report, draft letter, or restyle UI...'
            }
            className="flex-1 min-h-[40px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
          />

          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="min-h-[40px] min-w-[40px] rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold flex items-center justify-center shadow-xs transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
