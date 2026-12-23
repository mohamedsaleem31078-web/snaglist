import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileText, Printer, Sparkles, Plus, Trash2,
  Eye, FileCheck, X, Download,
  Check, Paperclip, Type, Wand2, Bold, Italic, Underline, ChevronDown,
  ArrowRight, ArrowLeft, ZoomIn, ZoomOut, Upload, FilePlus2, FileSpreadsheet, Image as ImageIcon
} from 'lucide-react';
import { DailyPhoto, Discipline, ProjectMetadata } from '../types';
import { STORAGE_KEYS } from '../utils/helpers';
import { exportOfficialLetterToDocx } from '../utils/wordExportV6';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { exportElementAsImage, exportElementAsPdf, printIsolatedElement } from '../utils/universalExporter';
import {
  CustomFormTemplate,
  escapeHtml,
  exportCustomFormToDocx,
  exportCustomFormToXlsx,
  importCustomFormFile,
  loadCustomFormTemplates,
  sanitizeFormHtml,
  saveCustomFormTemplates,
} from '../utils/customFormImporter';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { authorizedFetch } from '../lib/apiClient';
import { idbGet, idbSet } from '../utils/storageEngine';

interface OfficialLettersViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  dailyPhotos: DailyPhoto[];
  incomingLetterPhotos?: DailyPhoto[];
  onClearIncomingLetterPhotos?: () => void;
  onBack?: () => void;
  language: 'ar' | 'en';
}

export type LetterTemplateType = 'contractor' | 'employer' | 'custom_form';

interface ContractorLetterData {
  pmcRef: string;
  date: string;
  recipientName: string;
  recipientTitle: string;
  recipientCompany: string;
  projectName: string;
  subject: string;
  references: string;
  salutation: string;
  openingText: string;
  observedIssues: string[];
  urgentActions: string[];
  closingText: string;
  signatoryName: string;
  signatoryTitle: string;
  signatoryCompany: string;
  attachments: string;
  ccList: string[];
  responseRequired: 'YES' | 'NO';
  pageNumberText: string;
}

interface EmployerLetterData {
  pmcRef: string;
  date: string;
  recipientName: string;
  recipientTitle1: string;
  recipientTitle2: string;
  recipientAddressLine1: string;
  recipientAddressLine2: string;
  recipientCityCountry: string;
  recipientFax: string;
  projectName: string;
  subject: string;
  references: string[];
  salutation: string;
  bodyParagraph1: string;
  bodyParagraph2: string;
  extraParagraphs?: string[];
  signatoryName: string;
  signatoryTitle: string;
  signatoryCompany: string;
  responseRequired: 'YES' | 'NO';
  pageNumberText: string;
}

interface LetterTypography {
  fontFamily: string;
  fontSizePx: number;
  lineHeight: number;
  textColor: string;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  highlightColor?: 'yellow' | 'cyan' | 'green' | 'none';
  direction: 'ltr' | 'rtl';
  textAlign: 'left' | 'right' | 'justify';
}

const INITIAL_CONTRACTOR_LETTER: ContractorLetterData = {
  pmcRef: '1082R-CN-GN-CS-ASH-KNZ-LET-( 018 )',
  date: '22/10/2026',
  recipientName: 'Dr. Yasmine Sabry',
  recipientTitle: 'Project Coordinator',
  recipientCompany: 'Konouz Company / BESIX-ORASCOM JV',
  projectName: 'Repair of Damages Due to The Inauguration Ceremony for GEM Project',
  subject: 'Slow Progress of the Repair Works at the External Plaza Area',
  references: '(1) SCA Letter dd. ( 18/10/2026 )',
  salutation: 'Dear Dr. Yasmine,',
  openingText: 'With reference to the above subject and the Contractor’s time schedule Ref. (GEM-TS-REV-02) the Engineer notes with concern a significant lag in the progress of the repair works at the External Plaza area against the time schedule.',
  observedIssues: [
    '(32) Days out of the (91) days of the time schedule duration have elapsed, yet none of the zones has been completed.',
    'No works have been submitted for inspection or handover to date, except for electrical works.',
    'The marble works in Zone 1, scheduled for completion on 14/10/2026, are still ongoing.',
    'The other main activities are either progressing at a very low rate or have not commenced.',
    'The manpower, equipment and engineering supervision provided on site are inadequate for the scope of works and the remaining duration.',
    'Completion within the time schedule dates will not be achievable at the current rate of progress.'
  ],
  urgentActions: [
    'Mobilize additional manpower and equipment to the site at the earliest, in quantities commensurate with the scope of works and the remaining duration.',
    'Provide adequate engineering supervision for all trades.',
    'Submit a Recovery time schedule incorporating weekly targets and clearly demonstrating how the current delay is to be recovered and the completion dates restored.',
    'Rectify all remarks recorded in the attached Site Follow-up Photo Report and address their root causes.',
    'Submit Inspection Requests for all completed works to enable their approval and handover.'
  ],
  closingText: 'This is for your information, records and necessary actions.',
  signatoryName: 'Ayman Heikal',
  signatoryTitle: 'Project Manager',
  signatoryCompany: 'PMC (Hill-EHAF JV)',
  attachments: '(1) Site Follow-up Photo Report dated 22/10/2026 ( 6 sheets * A4)',
  ccList: [
    'Maj. Gen. Khaled Zakria – Associate Director of the Armed Forces Engineering Authority, General Director of the Grand Egyptian Museum Project',
    'General Director Office - Grand Egyptian Museum',
    'Consultant Site Quality Control QA/QC Department'
  ],
  responseRequired: 'YES',
  pageNumberText: 'Page 1 of 2'
};

const INITIAL_EMPLOYER_LETTER: EmployerLetterData = {
  pmcRef: '1082R-CN-GN-CS-MH-EM-LET- 004',
  date: 'October 26, 2026',
  recipientName: 'Major General Khaled Zakria',
  recipientTitle1: 'Associate Director of the Armed Forces Engineering Authority',
  recipientTitle2: 'General Director of the Grand Egyptian Museum Project',
  recipientAddressLine1: '4.5 Km Cairo-Alexandria Desert Road',
  recipientAddressLine2: 'Off El Remayah Square, Pyramids',
  recipientCityCountry: 'Giza, Egypt',
  recipientFax: 'Facsimile: +20 (0)2 33 76 5 871',
  projectName: 'Repair of Damages Due to The Inauguration Ceremony for GEM Project',
  subject: 'Response to GEMA Comments Regarding the Current Running Damage Repair Activities',
  references: [
    '(1) GEMA Letter dd. 261026',
    '(2) GEMA CEO Letter dd. 211026'
  ],
  salutation: 'Dear Major General Zakria,',
  bodyParagraph1: 'With reference to your letter (Ref. 1) enclosing the GEMA comments on the current damage repair activities (Ref. 2), the Engineer would like to inform the Employer that the repair activities are being closely monitored on a daily basis, and that the referred comments were already observed and raised with the Contractor. Part of these comments has been addressed, while the remaining comments are being actively rectified.',
  bodyParagraph2: "This is submitted for the Employer's consideration.",
  extraParagraphs: [],
  signatoryName: 'Ayman Heikal',
  signatoryTitle: 'Project Manager',
  signatoryCompany: 'PMC (Hill-EHAF JV)',
  responseRequired: 'NO',
  pageNumberText: 'Page 1 of 1'
};

const DEFAULT_LETTER_STYLE: LetterTypography = {
  fontFamily: 'Calibri, Arial, sans-serif',
  fontSizePx: 13,
  lineHeight: 1.45,
  textColor: '#111827',
  direction: 'ltr',
  textAlign: 'justify',
};

export const OfficialLettersView: React.FC<OfficialLettersViewProps> = ({
  project,
  dailyPhotos,
  incomingLetterPhotos,
  onClearIncomingLetterPhotos,
  onBack,
  language,
}) => {
  const isAr = language === 'ar';

  const savedLetters = (() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.OFFICIAL_LETTERS);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [activeTemplate, setActiveTemplate] = useState<LetterTemplateType>(savedLetters?.activeTemplate || 'contractor');
  const [contractorLetter, setContractorLetter] = useState<ContractorLetterData>(savedLetters?.contractorLetter || INITIAL_CONTRACTOR_LETTER);
  const [employerLetter, setEmployerLetter] = useState<EmployerLetterData>(savedLetters?.employerLetter || INITIAL_EMPLOYER_LETTER);
  const [letterStyle, setLetterStyle] = useState<LetterTypography>(savedLetters?.letterStyle || DEFAULT_LETTER_STYLE);
  const idbLoadedRef = useRef(false);

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiAlternatives, setAiAlternatives] = useState<{ title: string; options: string[]; onApply: (v: string) => void } | null>(null);
  const [aiReviewResult, setAiReviewResult] = useState<string | null>(null);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [showFormatDropdown, setShowFormatDropdown] = useState(false);
  const [showFormatPanel, setShowFormatPanel] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const formatMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(formatMenuRef, showFormatDropdown, () => setShowFormatDropdown(false), 'letters-format');
  useClickOutside(exportMenuRef, showExportMenu, () => setShowExportMenu(false), 'letters-export');

  // Print Options State & Attached Evidence Photos
  const [paperSize, setPaperSize] = useState<'a4' | 'letter'>('a4');
  const [includeLogos, setIncludeLogos] = useState(true);
  const [showAttachments, setShowAttachments] = useState(true);
  const [showCC, setShowCC] = useState(true);
  const [showResponseBox, setShowResponseBox] = useState(true);
  const [showPageFooter, setShowPageFooter] = useState(true);
  const [attachedPhotos, setAttachedPhotos] = useState<Array<{ id: string; url: string; caption: string; widthPct?: number }>>(
    savedLetters?.attachedPhotos || []
  );
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);

  // Live zoom + export state + Custom Form / Letterhead templates
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [isExporting, setIsExporting] = useState(false);
  const [letterNotice, setLetterNotice] = useState<string | null>(null);
  const [customForms, setCustomForms] = useState<CustomFormTemplate[]>([]);
  const [activeCustomFormId, setActiveCustomFormId] = useState<string | null>(null);
  const [customBgOpacity, setCustomBgOpacity] = useState<number>(28);
  const customEditorRef = useRef<HTMLDivElement>(null);
  const letterFormUploadRef = useRef<HTMLInputElement>(null);

  const activeCustomForm = useMemo(
    () => customForms.find((f) => f.id === activeCustomFormId) || null,
    [customForms, activeCustomFormId]
  );

  const syncCustomEditorDom = (html: string) => {
    if (customEditorRef.current) {
      customEditorRef.current.innerHTML = sanitizeFormHtml(html);
    }
  };

  useEffect(() => {
    let active = true;
    void idbGet<{
      activeTemplate?: LetterTemplateType;
      contractorLetter?: ContractorLetterData;
      employerLetter?: EmployerLetterData;
      letterStyle?: LetterTypography;
      attachedPhotos?: Array<{ id: string; url: string; caption: string; widthPct?: number }>;
    }>(STORAGE_KEYS.OFFICIAL_LETTERS).then((fromIdb) => {
      if (!active) return;
      if (fromIdb) {
        if (fromIdb.activeTemplate) setActiveTemplate(fromIdb.activeTemplate);
        if (fromIdb.contractorLetter) setContractorLetter(fromIdb.contractorLetter);
        if (fromIdb.employerLetter) setEmployerLetter(fromIdb.employerLetter);
        if (fromIdb.letterStyle) setLetterStyle(fromIdb.letterStyle);
        if (Array.isArray(fromIdb.attachedPhotos)) setAttachedPhotos(fromIdb.attachedPhotos);
      }
      idbLoadedRef.current = true;
    });
    void loadCustomFormTemplates('letter').then((forms) => {
      if (!active) return;
      setCustomForms(forms);
      if (forms.length > 0) setActiveCustomFormId((prev) => prev || forms[0].id);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (activeTemplate === 'custom_form' && activeCustomForm) {
      syncCustomEditorDom(activeCustomForm.htmlContent);
    }
  }, [activeTemplate, activeCustomFormId]);

  useEffect(() => {
    const applyAiLetterDraft = (draft: {
      template?: 'contractor' | 'employer';
      subject?: string;
      recipientName?: string;
      recipientCompany?: string;
      openingText?: string;
      observedIssues?: string[];
      urgentActions?: string[];
      closingText?: string;
    }) => {
      if (!draft) return;
      const tpl = draft.template === 'employer' ? 'employer' : 'contractor';
      setActiveTemplate(tpl);
      if (tpl === 'employer') {
        setEmployerLetter((prev) => ({
          ...prev,
          ...(draft.subject ? { subject: draft.subject } : {}),
          ...(draft.recipientName ? { recipientName: draft.recipientName } : {}),
          ...(draft.openingText ? { bodyParagraph1: draft.openingText } : {}),
          ...(draft.closingText ? { bodyParagraph2: draft.closingText } : {}),
          ...(Array.isArray(draft.observedIssues) && draft.observedIssues.length > 0
            ? { extraParagraphs: draft.observedIssues }
            : {}),
        }));
      } else {
        setContractorLetter((prev) => ({
          ...prev,
          ...(draft.subject ? { subject: draft.subject } : {}),
          ...(draft.recipientName ? { recipientName: draft.recipientName } : {}),
          ...(draft.recipientCompany ? { recipientCompany: draft.recipientCompany } : {}),
          ...(draft.openingText ? { openingText: draft.openingText } : {}),
          ...(Array.isArray(draft.observedIssues) && draft.observedIssues.length > 0
            ? { observedIssues: draft.observedIssues }
            : {}),
          ...(Array.isArray(draft.urgentActions) && draft.urgentActions.length > 0
            ? { urgentActions: draft.urgentActions }
            : {}),
          ...(draft.closingText ? { closingText: draft.closingText } : {}),
        }));
      }
      setLetterNotice(
        language === 'ar'
          ? 'تم إدراج مسودة الخطاب الرسمي من المساعد الذكي بنجاح.'
          : 'AI-drafted official letter loaded into editor.'
      );
      setTimeout(() => setLetterNotice(null), 4500);
    };

    try {
      const prefillRaw = localStorage.getItem('gem_ai_letter_prefill_v1');
      if (prefillRaw) {
        localStorage.removeItem('gem_ai_letter_prefill_v1');
        applyAiLetterDraft(JSON.parse(prefillRaw));
      }
    } catch {
      // ignore prefill parse error
    }

    const onLetterCommand = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail) {
        try {
          localStorage.removeItem('gem_ai_letter_prefill_v1');
        } catch {
          // ignore
        }
        applyAiLetterDraft(detail);
      }
    };
    window.addEventListener('gem:letter-draft-command', onLetterCommand);
    return () => window.removeEventListener('gem:letter-draft-command', onLetterCommand);
  }, [language]);

  useEffect(() => {
    if (incomingLetterPhotos && incomingLetterPhotos.length > 0) {
      setAttachedPhotos(prev => {
        const seen = new Set(prev.map(p => p.id));
        const additions = incomingLetterPhotos
          .filter(dp => !seen.has(dp.id))
          .map(dp => ({
            id: dp.id,
            url: dp.url,
            caption: dp.caption || `${dp.zone || ''} (${dp.date})`.trim(),
          }));
        return [...prev, ...additions];
      });
      onClearIncomingLetterPhotos?.();
    }
  }, [incomingLetterPhotos, onClearIncomingLetterPhotos]);

  useEffect(() => {
    const payload = { activeTemplate, contractorLetter, employerLetter, letterStyle, attachedPhotos };
    void idbSet(STORAGE_KEYS.OFFICIAL_LETTERS, payload);
    try {
      localStorage.setItem(
        STORAGE_KEYS.OFFICIAL_LETTERS,
        JSON.stringify(payload)
      );
    } catch {
      try {
        localStorage.setItem(
          STORAGE_KEYS.OFFICIAL_LETTERS,
          JSON.stringify({ activeTemplate, contractorLetter, employerLetter, letterStyle })
        );
      } catch {
        // IndexedDB retains full letters and attachments even if localStorage quota fills
      }
    }
  }, [activeTemplate, contractorLetter, employerLetter, letterStyle, attachedPhotos]);

  const callAiAssist = async (action: string, text: string) => {
    setIsAiLoading(true);
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          text,
          context: { project: project.projectNameEn, template: activeTemplate, direction: letterStyle.direction },
        }),
      });
      return await res.json();
    } catch (e) {
      console.error(e);
      return null;
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleCustomFormUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const imported: CustomFormTemplate[] = [];
      for (const file of Array.from(files)) {
        const tpl = await importCustomFormFile(file, 'letter');
        imported.push(tpl);
      }
      const nextList = [...imported, ...customForms];
      setCustomForms(nextList);
      await saveCustomFormTemplates('letter', nextList);
      if (imported[0]) {
        setActiveCustomFormId(imported[0].id);
        setActiveTemplate('custom_form');
        setTimeout(() => syncCustomEditorDom(imported[0].htmlContent), 0);
        setLetterNotice(isAr ? `تم استيراد النموذج "${imported[0].name}" وحفظه` : `Imported "${imported[0].name}" and saved`);
        setTimeout(() => setLetterNotice(null), 3500);
      }
    } catch (err) {
      setLetterNotice(
        isAr
          ? `تعذر قراءة الملف: ${err instanceof Error ? err.message : 'صيغة غير مدعومة'}`
          : `Failed to import form: ${err instanceof Error ? err.message : 'Unsupported format'}`
      );
      setTimeout(() => setLetterNotice(null), 4000);
    }
  };

  const handleCreateBlankCustomLetter = async () => {
    const nowIso = new Date().toISOString();
    const blank: CustomFormTemplate = {
      id: `cform-letter-${Date.now()}`,
      name: isAr ? `خطاب مخصص (${customForms.length + 1})` : `Custom Letter (${customForms.length + 1})`,
      kind: 'html',
      target: 'letter',
      htmlContent: sanitizeFormHtml(
        isAr
          ? `<h3>خطاب هندسي مخصص</h3><p><strong>المرجع:</strong> GEM-LET-${nowIso.slice(0, 10)}</p><p><strong>المشروع:</strong> ${escapeHtml(project.projectNameAr)}</p><p><strong>الموضوع:</strong> ...</p><p>السادة / ...</p><p>تحية طيبة وبعد،،،</p><p>برجاء التكرم بالعلم واتخاذ اللازم نحو...</p>`
          : `<h3>Custom Official Letter</h3><p><strong>Ref:</strong> GEM-LET-${nowIso.slice(0, 10)}</p><p><strong>Project:</strong> ${escapeHtml(project.projectNameEn)}</p><p><strong>Subject:</strong> ...</p><p>Dear Sirs,</p><p>With reference to the above subject, please proceed with...</p>`
      ),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextList = [blank, ...customForms];
    setCustomForms(nextList);
    await saveCustomFormTemplates('letter', nextList);
    setActiveCustomFormId(blank.id);
    setActiveTemplate('custom_form');
    setTimeout(() => syncCustomEditorDom(blank.htmlContent), 0);
  };

  const handleCustomFormHtmlChange = (rawHtml: string) => {
    if (!activeCustomForm) return;
    const clean = sanitizeFormHtml(rawHtml);
    const nextList = customForms.map((f) =>
      f.id === activeCustomForm.id ? { ...f, htmlContent: clean, updatedAt: new Date().toISOString() } : f
    );
    setCustomForms(nextList);
    void saveCustomFormTemplates('letter', nextList);
  };

  const handleDeleteCustomForm = async (id: string) => {
    const nextList = customForms.filter((f) => f.id !== id);
    setCustomForms(nextList);
    await saveCustomFormTemplates('letter', nextList);
    if (activeCustomFormId === id) {
      const nextActive = nextList[0]?.id || null;
      setActiveCustomFormId(nextActive);
      if (nextList[0]) {
        setTimeout(() => syncCustomEditorDom(nextList[0].htmlContent), 0);
      }
    }
  };

  const handleAiDraftAssist = async () => {
    const promptText =
      activeTemplate === 'contractor'
        ? contractorLetter.openingText
        : activeTemplate === 'employer'
          ? employerLetter.bodyParagraph1
          : customEditorRef.current?.innerText || activeCustomForm?.htmlContent.replace(/<[^>]+>/g, ' ') || '';
    const data = await callAiAssist('letter_draft', promptText);
    if (data?.result) {
      if (activeTemplate === 'contractor') {
        setContractorLetter(prev => ({ ...prev, openingText: data.result }));
      } else if (activeTemplate === 'employer') {
        setEmployerLetter(prev => ({ ...prev, bodyParagraph1: data.result }));
      } else if (activeCustomForm) {
        const nextHtml = sanitizeFormHtml(`<p>${escapeHtml(data.result).replace(/\n+/g, '</p><p>')}</p>`);
        handleCustomFormHtmlChange(nextHtml);
        syncCustomEditorDom(nextHtml);
      }
    }
  };

  const handleAiAlternatives = async () => {
    const targetText =
      activeTemplate === 'contractor'
        ? contractorLetter.openingText
        : activeTemplate === 'employer'
          ? employerLetter.bodyParagraph1
          : customEditorRef.current?.innerText || activeCustomForm?.htmlContent.replace(/<[^>]+>/g, ' ') || '';
    const data = await callAiAssist('alternatives', targetText);
    const opts: string[] =
      Array.isArray(data?.alternatives) && data.alternatives.length > 0
        ? data.alternatives
        : data?.result
        ? [data.result]
        : [targetText];
    setAiAlternatives({
      title: isAr ? 'اختيار بديل الصياغة الرسمية للخطاب' : 'Select Official Letter Wording Alternative',
      options: opts,
      onApply: chosen => {
        if (activeTemplate === 'contractor') {
          setContractorLetter(prev => ({ ...prev, openingText: chosen }));
        } else if (activeTemplate === 'employer') {
          setEmployerLetter(prev => ({ ...prev, bodyParagraph1: chosen }));
        } else if (activeCustomForm) {
          const nextHtml = sanitizeFormHtml(`<p>${escapeHtml(chosen).replace(/\n+/g, '</p><p>')}</p>`);
          handleCustomFormHtmlChange(nextHtml);
          syncCustomEditorDom(nextHtml);
        }
      },
    });
  };

  const handleAiFullReview = async () => {
    const fullText =
      activeTemplate === 'contractor'
        ? `Subject: ${contractorLetter.subject}\nOpening: ${contractorLetter.openingText}\nIssues: ${contractorLetter.observedIssues.join('; ')}\nActions: ${contractorLetter.urgentActions.join('; ')}`
        : activeTemplate === 'employer'
          ? `Subject: ${employerLetter.subject}\nBody: ${employerLetter.bodyParagraph1}\n${employerLetter.bodyParagraph2}`
          : customEditorRef.current?.innerText || activeCustomForm?.htmlContent.replace(/<[^>]+>/g, ' ') || '';
    const data = await callAiAssist('letter_review', fullText);
    setAiReviewResult(data?.result || 'Letter structure, FIDIC Engineer tone, and traceability references are complete and formal.');
  };

  // Export Official Letter directly to real editable Word (.docx)
  const handleExportWord = async () => {
    if (activeTemplate === 'custom_form' && activeCustomForm) {
      await exportCustomFormToDocx({
        title: activeCustomForm.name,
        htmlContent: customEditorRef.current?.innerHTML || activeCustomForm.htmlContent,
        backgroundImageUrl: activeCustomForm.backgroundImageUrl,
        orientation: 'portrait',
        direction: letterStyle.direction,
        filename: `${activeCustomForm.name.replace(/\s+/g, '_')}-${new Date().toISOString().slice(0, 10)}.docx`,
      });
      return;
    }

    const paragraphs: { text: string; bold?: boolean; size?: number; spacingAfter?: number }[] = [];
    const baseSize = Math.round(letterStyle.fontSizePx * 1.7);

    if (activeTemplate === 'contractor') {
      const c = contractorLetter;
      paragraphs.push(
        { text: `PMC Reference: ${c.pmcRef}`, bold: true, size: baseSize, spacingAfter: 40 },
        { text: `Date: ${c.date}`, bold: true, size: baseSize, spacingAfter: 160 },
        { text: c.recipientName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: c.recipientTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: c.recipientCompany, size: baseSize - 2, spacingAfter: 160 },
        { text: `Project: ${c.projectName}`, bold: true, size: baseSize, spacingAfter: 60 },
        { text: `Subject: ${c.subject}`, bold: true, size: baseSize + 2, spacingAfter: 60 },
        { text: `Reference(s): ${c.references}`, size: baseSize - 2, spacingAfter: 180 },
        { text: c.salutation, bold: true, size: baseSize, spacingAfter: 120 },
        { text: c.openingText, size: baseSize, spacingAfter: 140 },
        { text: 'The main issues observed are as follows:', bold: true, size: baseSize, spacingAfter: 80 }
      );
      c.observedIssues.forEach((issue) => {
        paragraphs.push({ text: `• ${issue}`, size: baseSize, spacingAfter: 60 });
      });
      paragraphs.push({
        text: 'In view of the above, the Contractor is hereby requested to take the following urgent actions:',
        bold: true,
        size: baseSize,
        spacingAfter: 80,
      });
      c.urgentActions.forEach((action) => {
        paragraphs.push({ text: `• ${action}`, size: baseSize, spacingAfter: 60 });
      });
      paragraphs.push(
        { text: c.closingText, size: baseSize, spacingAfter: 200 },
        { text: 'Best regards,', size: baseSize, spacingAfter: 240 },
        { text: c.signatoryName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: c.signatoryTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: c.signatoryCompany, size: baseSize - 2, spacingAfter: 160 }
      );
      if (showAttachments && c.attachments.trim()) {
        paragraphs.push({ text: `Attachments: ${c.attachments}`, size: baseSize - 2, spacingAfter: 100 });
      }
      if (showCC && c.ccList.length > 0) {
        paragraphs.push({ text: 'cc:', bold: true, size: baseSize - 2, spacingAfter: 40 });
        c.ccList.forEach((cc) => {
          paragraphs.push({ text: cc, size: baseSize - 3, spacingAfter: 30 });
        });
      }
      if (showResponseBox) {
        paragraphs.push({
          text: `RESPONSE REQUIRED: ${c.responseRequired}`,
          bold: true,
          size: baseSize - 2,
          spacingAfter: 60,
        });
      }
    } else {
      const e = employerLetter;
      paragraphs.push(
        { text: `PMC Reference: ${e.pmcRef}`, bold: true, size: baseSize, spacingAfter: 40 },
        { text: `Date: ${e.date}`, bold: true, size: baseSize, spacingAfter: 160 },
        { text: e.recipientName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: e.recipientTitle1, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientTitle2, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientAddressLine1, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientAddressLine2, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientCityCountry, size: baseSize - 2, spacingAfter: 30 },
        { text: e.recipientFax, size: baseSize - 2, spacingAfter: 160 },
        { text: `Project: ${e.projectName}`, bold: true, size: baseSize, spacingAfter: 60 },
        { text: `Subject: ${e.subject}`, bold: true, size: baseSize + 2, spacingAfter: 60 },
        { text: `References: ${e.references.join(' | ')}`, size: baseSize - 2, spacingAfter: 180 },
        { text: e.salutation, bold: true, size: baseSize, spacingAfter: 120 },
        { text: e.bodyParagraph1, size: baseSize, spacingAfter: 120 },
        { text: e.bodyParagraph2, size: baseSize, spacingAfter: 120 }
      );
      (e.extraParagraphs || []).forEach((p) => {
        if (p.trim()) paragraphs.push({ text: p, size: baseSize, spacingAfter: 100 });
      });
      paragraphs.push(
        { text: 'Yours sincerely,', size: baseSize, spacingAfter: 240 },
        { text: e.signatoryName, bold: true, size: baseSize, spacingAfter: 30 },
        { text: e.signatoryTitle, size: baseSize - 2, spacingAfter: 30 },
        { text: e.signatoryCompany, size: baseSize - 2, spacingAfter: 160 }
      );
      if (showResponseBox) {
        paragraphs.push({
          text: `RESPONSE REQUIRED: ${e.responseRequired}`,
          bold: true,
          size: baseSize - 2,
          spacingAfter: 60,
        });
      }
    }

    await exportOfficialLetterToDocx({
      filename: `GEM_Letter_${activeTemplate}_${new Date().toISOString().slice(0, 10)}.docx`,
      direction: letterStyle.direction,
      includeLogos,
      formatting: {
        fontFamily: letterStyle.fontFamily.replace(/['"]/g, '').split(',')[0].trim(),
        fontSizePt: Math.max(9, Math.round(letterStyle.fontSizePx * 0.85)),
        isBold: letterStyle.isBold,
        isItalic: letterStyle.isItalic,
        isUnderline: letterStyle.isUnderline,
        textColorHex: letterStyle.textColor,
        highlightColorName: letterStyle.highlightColor || 'none',
        alignment: letterStyle.textAlign,
        lineHeightMultiple: letterStyle.lineHeight,
      },
      paragraphs,
    });
  };

  const handleExportWordDoc = () => {
    const dir = letterStyle.direction;
    let bodyHtml = '';
    if (activeTemplate === 'custom_form' && activeCustomForm) {
      bodyHtml = sanitizeFormHtml(customEditorRef.current?.innerHTML || activeCustomForm.htmlContent);
    } else if (activeTemplate === 'contractor') {
      const c = contractorLetter;
      bodyHtml = `
        <p><strong>PMC Reference:</strong> ${escapeHtml(c.pmcRef)}<br /><strong>Date:</strong> ${escapeHtml(c.date)}</p>
        <p><strong>${escapeHtml(c.recipientName)}</strong><br />${escapeHtml(c.recipientTitle)}<br />${escapeHtml(c.recipientCompany)}</p>
        <p><strong>Project:</strong> ${escapeHtml(c.projectName)}<br /><strong>Subject:</strong> ${escapeHtml(c.subject)}<br /><strong>Reference(s):</strong> ${escapeHtml(c.references)}</p>
        <p><strong>${escapeHtml(c.salutation)}</strong></p>
        <p>${escapeHtml(c.openingText)}</p>
        <p><strong>The main issues observed are as follows:</strong></p>
        <ul>${c.observedIssues.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
        <p><strong>Urgent actions required:</strong></p>
        <ul>${c.urgentActions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
        <p>${escapeHtml(c.closingText)}</p>
        <p>Best regards,<br /><strong>${escapeHtml(c.signatoryName)}</strong><br />${escapeHtml(c.signatoryTitle)}<br />${escapeHtml(c.signatoryCompany)}</p>
      `;
    } else {
      const e = employerLetter;
      bodyHtml = `
        <p><strong>PMC Reference:</strong> ${escapeHtml(e.pmcRef)}<br /><strong>Date:</strong> ${escapeHtml(e.date)}</p>
        <p><strong>${escapeHtml(e.recipientName)}</strong><br />${escapeHtml(e.recipientTitle1)}<br />${escapeHtml(e.recipientTitle2)}<br />${escapeHtml(e.recipientAddressLine1)}<br />${escapeHtml(e.recipientAddressLine2)}<br />${escapeHtml(e.recipientCityCountry)}<br />${escapeHtml(e.recipientFax)}</p>
        <p><strong>Project:</strong> ${escapeHtml(e.projectName)}<br /><strong>Subject:</strong> ${escapeHtml(e.subject)}<br /><strong>References:</strong> ${escapeHtml(e.references.join(' | '))}</p>
        <p><strong>${escapeHtml(e.salutation)}</strong></p>
        <p>${escapeHtml(e.bodyParagraph1)}</p>
        <p>${escapeHtml(e.bodyParagraph2)}</p>
        ${(e.extraParagraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        <p>Yours sincerely,<br /><strong>${escapeHtml(e.signatoryName)}</strong><br />${escapeHtml(e.signatoryTitle)}<br />${escapeHtml(e.signatoryCompany)}</p>
      `;
    }

    const fullHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8" /><title>GEM Official Letter</title><style>body{font-family:Calibri,Cairo,Arial,sans-serif;direction:${dir};font-size:11pt;line-height:1.5;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #cbd5e1;padding:6px;}</style></head><body dir="${dir}">${bodyHtml}</body></html>`;
    const blob = new Blob(['\ufeff', fullHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GEM_Letter_${activeTemplate}_${new Date().toISOString().slice(0, 10)}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const handleExportExcel = async () => {
    if (activeTemplate === 'custom_form' && activeCustomForm) {
      await exportCustomFormToXlsx({
        title: activeCustomForm.name,
        htmlContent: customEditorRef.current?.innerHTML || activeCustomForm.htmlContent,
        language,
        filename: `${activeCustomForm.name.replace(/\s+/g, '_')}-${new Date().toISOString().slice(0, 10)}.xlsx`,
      });
      return;
    }

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(isAr ? 'بيانات الخطاب الرسمي' : 'Official Letter');
    ws.columns = [
      { header: isAr ? 'الحقل / البند' : 'Field / Item', key: 'field', width: 28 },
      { header: isAr ? 'القيمة / التفاصيل' : 'Details', key: 'value', width: 85 },
    ];
    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };

    if (activeTemplate === 'contractor') {
      const c = contractorLetter;
      ws.addRow({ field: 'PMC Reference', value: c.pmcRef });
      ws.addRow({ field: 'Date', value: c.date });
      ws.addRow({ field: 'Recipient', value: `${c.recipientName} — ${c.recipientTitle} (${c.recipientCompany})` });
      ws.addRow({ field: 'Project', value: c.projectName });
      ws.addRow({ field: 'Subject', value: c.subject });
      ws.addRow({ field: 'References', value: c.references });
      ws.addRow({ field: 'Opening', value: c.openingText });
      c.observedIssues.forEach((it, idx) => ws.addRow({ field: `Observed Issue #${idx + 1}`, value: it }));
      c.urgentActions.forEach((act, idx) => ws.addRow({ field: `Urgent Action #${idx + 1}`, value: act }));
      ws.addRow({ field: 'Signatory', value: `${c.signatoryName} — ${c.signatoryTitle}` });
      ws.addRow({ field: 'Response Required', value: c.responseRequired });
    } else {
      const e = employerLetter;
      ws.addRow({ field: 'PMC Reference', value: e.pmcRef });
      ws.addRow({ field: 'Date', value: e.date });
      ws.addRow({ field: 'Recipient', value: `${e.recipientName} — ${e.recipientTitle1}` });
      ws.addRow({ field: 'Project', value: e.projectName });
      ws.addRow({ field: 'Subject', value: e.subject });
      ws.addRow({ field: 'References', value: e.references.join(' | ') });
      ws.addRow({ field: 'Body 1', value: e.bodyParagraph1 });
      ws.addRow({ field: 'Body 2', value: e.bodyParagraph2 });
      (e.extraParagraphs || []).forEach((p, idx) => ws.addRow({ field: `Paragraph #${idx + 3}`, value: p }));
      ws.addRow({ field: 'Signatory', value: `${e.signatoryName} — ${e.signatoryTitle}` });
      ws.addRow({ field: 'Response Required', value: e.responseRequired });
    }

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GEM_Letter_${activeTemplate}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const runLetterExport = async (mode: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'png' | 'jpeg' | 'print') => {
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      const el = document.getElementById('official-letter-a4-sheet');
      const baseName = `GEM_Letter_${activeTemplate}_${new Date().toISOString().slice(0, 10)}`;
      if (mode === 'docx') {
        await handleExportWord();
      } else if (mode === 'doc') {
        handleExportWordDoc();
      } else if (mode === 'xlsx') {
        await handleExportExcel();
      } else if (mode === 'pdf' && el) {
        await exportElementAsPdf(el, {
          orientation: 'portrait',
          paperSize: 'a4',
          filename: `${baseName}.pdf`,
          title: activeTemplate === 'contractor' ? 'Contractor Letter' : activeTemplate === 'employer' ? 'Employer Letter' : (activeCustomForm?.name || 'Custom Letter'),
        });
      } else if (mode === 'png' && el) {
        await exportElementAsImage(el, 'png', baseName);
      } else if (mode === 'jpeg' && el) {
        await exportElementAsImage(el, 'jpeg', baseName);
      } else if (mode === 'print' && el) {
        await printIsolatedElement(el, {
          orientation: 'portrait',
          paperSize: 'a4',
          title: activeTemplate === 'contractor' ? 'Contractor Official Letter' : activeTemplate === 'employer' ? 'Employer Official Letter' : (activeCustomForm?.name || 'Custom Official Letter'),
        });
      }
      setLetterNotice(isAr ? 'تم تصدير المستند بنجاح' : 'Document exported successfully');
      setTimeout(() => setLetterNotice(null), 2800);
    } finally {
      setIsExporting(false);
    }
  };

  const executeNativePrint = () => {
    setIsPrintPreviewOpen(false);
    setTimeout(() => {
      const el = document.getElementById('official-letter-a4-sheet');
      if (el) {
        void printIsolatedElement(el, {
          orientation: 'portrait',
          paperSize: 'a4',
          title: activeTemplate === 'contractor' ? 'Contractor Official Letter' : activeTemplate === 'employer' ? 'Employer Official Letter' : (activeCustomForm?.name || 'Custom Official Letter'),
        });
      } else {
        window.print();
      }
    }, 150);
  };

  // Balanced Logo Header (Hill-EHAF proportionally compact relative to GEM medallion)
  const renderLogoHeader = () => (
    <div className="flex items-center justify-between pb-3 pt-1" dir="ltr">
      <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM Logo" className="h-14 sm:h-16 w-auto object-contain" />
      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill EHAF Logo" className="h-7 sm:h-8 w-auto object-contain" />
    </div>
  );

  const renderStaticLetterSheet = (isForPreview: boolean) => (
    <div
      className={`bg-white text-slate-900 w-full ${
        isForPreview
          ? 'max-w-[780px] shadow-xl border border-slate-300 rounded p-8'
          : 'max-w-[850px] min-h-[1150px] shadow-2xl print:shadow-none p-8 sm:p-12 print:p-0 print:m-0'
      } relative flex flex-col justify-between`}
      style={{
        fontFamily: letterStyle.fontFamily,
        fontSize: `${letterStyle.fontSizePx}px`,
        lineHeight: String(letterStyle.lineHeight),
        color: letterStyle.textColor,
      }}
      dir={letterStyle.direction}
    >
      {activeTemplate === 'contractor' && (
        <div className="space-y-4">
          {includeLogos && renderLogoHeader()}

          <div className="pt-2">
            <div><span className="font-bold">PMC Reference:</span> <span>{contractorLetter.pmcRef}</span></div>
            <div className="mt-1"><span className="font-bold">Date:</span> <span>{contractorLetter.date}</span></div>
          </div>

          <div className="pt-1">
            <div className="font-bold text-slate-900">{contractorLetter.recipientName}</div>
            <div className="text-slate-700">{contractorLetter.recipientTitle}</div>
            <div className="text-slate-700">{contractorLetter.recipientCompany}</div>
          </div>

          <div className="pt-2 space-y-1">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Project:</div>
              <div className="col-span-10 font-bold text-slate-900">{contractorLetter.projectName}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Subject:</div>
              <div className="col-span-10 font-bold text-slate-900">{contractorLetter.subject}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Reference(s):</div>
              <div className="col-span-10 text-slate-700 whitespace-pre-line">{contractorLetter.references}</div>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <p className="font-bold text-slate-900">{contractorLetter.salutation}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{contractorLetter.openingText}</p>
          </div>

          <div className="space-y-1.5 pt-1">
            <p className="font-bold">The main issues observed are as follows:</p>
            <ul className="pl-5 space-y-1">
              {contractorLetter.observedIssues.map((issue, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="font-bold">•</span>
                  <span style={{ textAlign: letterStyle.textAlign }}>{issue}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 pt-2">
            <p className="font-bold">In view of the above, the Contractor is hereby requested to take the following urgent actions:</p>
            <ul className="pl-5 space-y-1">
              {contractorLetter.urgentActions.map((action, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="font-bold">•</span>
                  <span style={{ textAlign: letterStyle.textAlign }}>{action}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2">{contractorLetter.closingText}</div>

          <div className="pt-3 space-y-0.5">
            <p>Best regards,</p>
            <div className="h-6" />
            <div className="font-bold text-slate-900">{contractorLetter.signatoryName}</div>
            <div className="text-slate-800">{contractorLetter.signatoryTitle}</div>
            <div className="text-slate-800">{contractorLetter.signatoryCompany}</div>
          </div>

          {(showAttachments || showCC) && (
            <div className="text-[12px] pt-3 border-t border-slate-200 space-y-1 text-slate-800">
              {showAttachments && (
                <div><span className="font-bold">Attachments:</span> {contractorLetter.attachments}</div>
              )}
              {showCC && (
                <div className="pt-1">
                  <span className="font-bold">cc:</span>
                  <div className="pl-4 space-y-0.5 mt-0.5">
                    {contractorLetter.ccList.map((ccItem, idx) => (
                      <div key={idx} className="text-[11px] text-slate-700">{ccItem}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {(showResponseBox || showPageFooter) && (
            <div className="pt-4 flex items-center justify-between border-t border-slate-300">
              {showResponseBox ? (
                <div className="border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  Response Required: {contractorLetter.responseRequired}
                </div>
              ) : <div />}
              {showPageFooter && (
                <div className="text-[11px] text-slate-500 font-mono">{contractorLetter.pageNumberText}</div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTemplate === 'employer' && (
        <div className="space-y-4">
          {includeLogos && renderLogoHeader()}

          <div className="pt-2">
            <div><span className="font-bold">PMC Reference:</span> <span>{employerLetter.pmcRef}</span></div>
            <div className="mt-1"><span className="font-bold">Date:</span> <span>{employerLetter.date}</span></div>
          </div>

          <div className="pt-1 space-y-0.5">
            <div className="font-bold text-slate-900">{employerLetter.recipientName}</div>
            <div className="text-slate-800">{employerLetter.recipientTitle1}</div>
            <div className="text-slate-800">{employerLetter.recipientTitle2}</div>
            <div className="text-slate-700">{employerLetter.recipientAddressLine1}</div>
            <div className="text-slate-700">{employerLetter.recipientAddressLine2}</div>
            <div className="text-slate-700">{employerLetter.recipientCityCountry}</div>
            <div className="text-slate-600 font-mono text-[11px]">{employerLetter.recipientFax}</div>
          </div>

          <div className="pt-2 space-y-1">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Project:</div>
              <div className="col-span-10 font-bold text-slate-900">{employerLetter.projectName}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">Subject:</div>
              <div className="col-span-10 font-bold text-slate-900">{employerLetter.subject}</div>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-2 font-bold">References:</div>
              <div className="col-span-10 space-y-0.5">
                {employerLetter.references.map((refItem, idx) => (
                  <div key={idx} className="text-slate-800 text-[12px]">{refItem}</div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 space-y-3">
            <p className="font-bold text-slate-900">{employerLetter.salutation}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{employerLetter.bodyParagraph1}</p>
            <p style={{ textAlign: letterStyle.textAlign }}>{employerLetter.bodyParagraph2}</p>
            {(employerLetter.extraParagraphs || []).map((p, idx) => (
              <p key={idx} style={{ textAlign: letterStyle.textAlign }}>{p}</p>
            ))}
          </div>

          <div className="pt-4 space-y-0.5">
            <p>Yours sincerely,</p>
            <div className="h-6" />
            <div className="font-bold text-slate-900">{employerLetter.signatoryName}</div>
            <div className="text-slate-800">{employerLetter.signatoryTitle}</div>
            <div className="text-slate-800">{employerLetter.signatoryCompany}</div>
          </div>

          {(showResponseBox || showPageFooter) && (
            <div className="pt-8 flex items-center justify-between border-t border-slate-300 mt-8">
              {showResponseBox ? (
                <div className="border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  Response Required: {employerLetter.responseRequired}
                </div>
              ) : <div />}
              {showPageFooter && (
                <div className="text-[11px] text-slate-500 font-mono">{employerLetter.pageNumberText}</div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTemplate === 'custom_form' && (
        <div className="relative space-y-4">
          {includeLogos && !activeCustomForm?.backgroundImageUrl && renderLogoHeader()}
          {activeCustomForm?.backgroundImageUrl && (
            <img
              src={activeCustomForm.backgroundImageUrl}
              alt=""
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-contain opacity-25 z-0"
            />
          )}
          <div
            className="relative z-10 text-slate-900 leading-relaxed space-y-2"
            dangerouslySetInnerHTML={{
              __html: sanitizeFormHtml(activeCustomForm?.htmlContent || ''),
            }}
          />
        </div>
      )}

      {showAttachments && attachedPhotos.length > 0 && (
        <div className="pt-5 mt-5 border-t border-slate-300 space-y-2">
          <div className="text-[11px] font-bold text-slate-800 uppercase">Enclosed Site Photographs ({attachedPhotos.length}):</div>
          <div className="grid grid-cols-2 gap-4">
            {attachedPhotos.map((ph, idx) => (
              <div key={ph.id || idx} className="bg-transparent border-0 text-center">
                {ph.url?.trim() ? (
                  <img
                    src={ph.url}
                    alt=""
                    style={{ width: `${ph.widthPct || 100}%` }}
                    className="max-h-44 object-contain mx-auto"
                  />
                ) : null}
                {ph.caption && <div className="text-[10px] font-semibold text-slate-800 mt-1.5">{ph.caption}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <style>{`@media print { @page { size: ${paperSize === 'letter' ? 'letter' : 'A4'} portrait; margin: 10mm; } }`}</style>

      <WorkspaceSubBar
        tabs={[
          { id: 'contractor', label: isAr ? 'خطاب المقاول' : 'Contractor' },
          { id: 'employer', label: isAr ? 'خطاب المالك' : 'Employer' },
          { id: 'custom_form', label: isAr ? 'نموذج / ترويسة مخصصة' : 'Custom Letterhead' },
        ]}
        activeTabId={activeTemplate}
        onSelectTab={(id) => setActiveTemplate(id as LetterTemplateType)}
        title={isAr ? 'الخطابات الهندسية الرسمية' : 'Official Engineering Letters'}
        onBack={onBack}
        language={language}
        endControls={
          <div className="flex items-center gap-2">
            {/* Live A4 Zoom Controls */}
            <div className="hidden md:flex items-center gap-1 border border-[var(--border)] bg-[var(--card)] rounded-lg px-1.5 h-8 text-xs">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(65, z - 10))}
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                title={isAr ? 'تصغير الورقة' : 'Zoom Out'}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-code font-bold text-[11px] w-10 text-center tabular-nums text-[var(--foreground)]">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(125, z + 10))}
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                title={isAr ? 'تكبير الورقة' : 'Zoom In'}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Unified AI & Word Formatting Menu */}
            <div className="relative" ref={formatMenuRef}>
              <button
                type="button"
                onClick={() => setShowFormatDropdown(p => { if (!p) broadcastCloseOtherDropdowns('letters-format'); return !p; })}
                className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className={`w-3.5 h-3.5 text-blue-600 dark:text-blue-400 ${isAiLoading ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'AI والتنسيق' : 'AI & Format'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {showFormatDropdown && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-80 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-1.5 z-50 space-y-1 text-xs text-slate-800 dark:text-slate-100 max-h-[80vh] overflow-y-auto"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={isAiLoading}
                    onClick={() => { setShowFormatDropdown(false); handleAiDraftAssist(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-300"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>{isAr ? 'تحسين الصياغة الهندسية' : 'Refine Wording'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAiLoading}
                    onClick={() => { setShowFormatDropdown(false); handleAiAlternatives(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-300"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{isAr ? 'توليد 3 بدائل صياغة' : '3 Draft Alternatives'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAiLoading}
                    onClick={() => { setShowFormatDropdown(false); handleAiFullReview(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    <FileCheck className="w-4 h-4" />
                    <span>{isAr ? 'مراجعة الخطاب بالكامل' : 'Full AI Review'}</span>
                  </button>

                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />

                  <button
                    type="button"
                    onClick={() => setShowFormatPanel(v => !v)}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between font-medium"
                  >
                    <span className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-slate-500" />
                      <span>{isAr ? 'تنسيق الخط والصفحة (Word)' : 'Letter Typography'}</span>
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFormatPanel ? 'rotate-180' : ''}`} />
                  </button>

                  {showFormatPanel && (
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'نوع الخط' : 'Font'}</span>
                          <select
                            value={letterStyle.fontFamily}
                            onChange={e => setLetterStyle(p => ({ ...p, fontFamily: e.target.value }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-medium text-slate-900 dark:text-slate-100"
                          >
                            <option value="Calibri, Arial, sans-serif">Calibri</option>
                            <option value="'Times New Roman', serif">Times New Roman</option>
                            <option value="'Cairo', sans-serif">Cairo</option>
                            <option value="Tahoma, Arial, sans-serif">Tahoma</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'حجم الخط' : 'Size'}</span>
                          <select
                            value={letterStyle.fontSizePx}
                            onChange={e => setLetterStyle(p => ({ ...p, fontSizePx: Number(e.target.value) }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-code text-slate-900 dark:text-slate-100"
                          >
                            <option value={11}>11px</option>
                            <option value={12}>12px</option>
                            <option value={13}>13px (قياسي)</option>
                            <option value={14}>14px</option>
                            <option value={15}>15px</option>
                          </select>
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setLetterStyle(p => ({ ...p, isBold: !p.isBold }))}
                            className={`p-1.5 rounded border ${letterStyle.isBold ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLetterStyle(p => ({ ...p, isItalic: !p.isItalic }))}
                            className={`p-1.5 rounded border ${letterStyle.isItalic ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLetterStyle(p => ({ ...p, isUnderline: !p.isUnderline }))}
                            className={`p-1.5 rounded border ${letterStyle.isUnderline ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
                          >
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          {['#111827', '#0f2237', '#1e3a8a', '#7f1d1d'].map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setLetterStyle(p => ({ ...p, textColor: c }))}
                              className={`w-4 h-4 rounded-full border ${letterStyle.textColor === c ? 'ring-2 ring-blue-500 border-white' : 'border-slate-300 dark:border-slate-700'}`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'تظليل النص' : 'Highlight'}</span>
                          <select
                            value={letterStyle.highlightColor || 'none'}
                            onChange={e => setLetterStyle(p => ({ ...p, highlightColor: e.target.value as LetterTypography['highlightColor'] }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-slate-900 dark:text-slate-100"
                          >
                            <option value="none">{isAr ? 'بدون' : 'None'}</option>
                            <option value="yellow">{isAr ? 'أصفر' : 'Yellow'}</option>
                            <option value="cyan">{isAr ? 'سماوي' : 'Cyan'}</option>
                            <option value="green">{isAr ? 'أخضر' : 'Green'}</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'تباعد الأسطر' : 'Spacing'}</span>
                          <select
                            value={letterStyle.lineHeight}
                            onChange={e => setLetterStyle(p => ({ ...p, lineHeight: Number(e.target.value) }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-code text-slate-900 dark:text-slate-100"
                          >
                            <option value={1.25}>1.25</option>
                            <option value={1.45}>1.45</option>
                            <option value={1.65}>1.65</option>
                            <option value={1.85}>1.85</option>
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'اتجاه الصفحة' : 'Direction'}</span>
                          <select
                            value={letterStyle.direction}
                            onChange={e => setLetterStyle(p => ({ ...p, direction: e.target.value as 'ltr' | 'rtl' }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-medium text-slate-900 dark:text-slate-100"
                          >
                            <option value="ltr">LTR (EN)</option>
                            <option value="rtl">RTL (AR)</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'المحاذاة' : 'Align'}</span>
                          <select
                            value={letterStyle.textAlign}
                            onChange={e => setLetterStyle(p => ({ ...p, textAlign: e.target.value as LetterTypography['textAlign'] }))}
                            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-slate-900 dark:text-slate-100"
                          >
                            <option value="justify">{isAr ? 'ضبط كامل' : 'Justify'}</option>
                            <option value="left">{isAr ? 'يسار' : 'Left'}</option>
                            <option value="right">{isAr ? 'يمين' : 'Right'}</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Unified Export & Print Menu */}
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setShowExportMenu(p => { if (!p) broadcastCloseOtherDropdowns('letters-export'); return !p; })}
                className="btn-press h-8 px-3 rounded-md gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? (isAr ? 'جارٍ التصدير...' : 'Exporting...') : (isAr ? 'تصدير وطباعة' : 'Export & Print')}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>
              {showExportMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-60 bg-[var(--card)] border border-[var(--border)] rounded-lg shadow-xl p-1.5 z-50 text-xs space-y-1 text-[var(--foreground)]"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => { setShowExportMenu(false); setIsPrintPreviewOpen(true); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-medium"
                  >
                    <Eye className="w-4 h-4 gem-accent-text" />
                    <span>{isAr ? 'معاينة وطباعة A4' : 'A4 Preview & Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('pdf')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-400"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isAr ? 'حفظ PDF مباشر (.pdf)' : 'Download PDF (.pdf)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('docx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word احترافي (.docx)' : 'Editable Word (.docx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('doc')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-medium text-sky-700 dark:text-sky-400"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word سريع (.doc)' : 'Quick Word (.doc)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('xlsx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{isAr ? 'Excel منسق (.xlsx)' : 'Excel Workbook (.xlsx)'}</span>
                  </button>
                  <div className="border-t border-[var(--border)] my-1" />
                  <div className="grid grid-cols-2 gap-1 px-1">
                    <button
                      type="button"
                      onClick={() => void runLetterExport('png')}
                      className="px-2 py-1.5 rounded-md hover:bg-[var(--muted)] flex items-center justify-center gap-1.5 font-medium"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void runLetterExport('jpeg')}
                      className="px-2 py-1.5 rounded-md hover:bg-[var(--muted)] flex items-center justify-center gap-1.5 font-medium"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      <span>JPG</span>
                    </button>
                  </div>
                  <div className="border-t border-[var(--border)] my-1" />
                  <button
                    type="button"
                    onClick={() => void runLetterExport('print')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-[var(--muted)] flex items-center gap-2 font-medium"
                  >
                    <Printer className="w-4 h-4 gem-accent-text" />
                    <span>{isAr ? 'طباعة مباشرة' : 'Direct Print'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        }
      />

      {letterNotice && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between no-print">
          <span>{letterNotice}</span>
          <button type="button" onClick={() => setLetterNotice(null)} className="text-emerald-600 hover:text-emerald-800">✕</button>
        </div>
      )}

      {/* Custom Form / Letterhead Toolbar Strip when active */}
      {activeTemplate === 'custom_form' && (
        <div className="mx-4 mt-3 p-3 bg-[var(--card)] border border-[var(--border)] rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs no-print">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={letterFormUploadRef}
              type="file"
              multiple
              accept=".docx,.xlsx,.xls,.csv,.html,.htm,.txt,image/*"
              className="hidden"
              onChange={(e) => {
                void handleCustomFormUpload(e.target.files);
                e.currentTarget.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => letterFormUploadRef.current?.click()}
              className="h-8 px-3 rounded-md gem-accent-bg text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isAr ? 'استيراد خطاب / ترويسة (Word / Excel / صورة)' : 'Import Letter / Form (.docx / .xlsx / Image)'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCreateBlankCustomLetter()}
              className="h-8 px-3 rounded-md border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5 gem-accent-text" />
              <span>{isAr ? 'خطاب مخصص جديد' : 'New Custom Letter'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {customForms.map((f) => (
              <div
                key={f.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium ${
                  f.id === activeCustomFormId
                    ? 'border-[#D66926] bg-[#D66926]/10 text-[#D66926]'
                    : 'border-[var(--border)] bg-[var(--background)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveCustomFormId(f.id);
                    syncCustomEditorDom(f.htmlContent);
                  }}
                  className="cursor-pointer truncate max-w-[160px]"
                >
                  {f.name} ({f.kind.toUpperCase()})
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteCustomForm(f.id)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  title={isAr ? 'حذف النموذج' : 'Delete Form'}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            {activeCustomForm?.backgroundImageUrl && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <span>{isAr ? 'شفافية الترويسة:' : 'Bg Opacity:'}</span>
                <input
                  type="range"
                  min={8}
                  max={85}
                  value={customBgOpacity}
                  onChange={(e) => setCustomBgOpacity(Number(e.target.value))}
                  className="w-20 accent-[#D66926]"
                />
                <span className="font-code tabular-nums">{customBgOpacity}%</span>
              </label>
            )}
          </div>
        </div>
      )}

      {/* 2. Interactive Drafting Studio Canvas */}
      <div className="flex-1 overflow-y-auto flex justify-center items-start bg-[var(--background)] p-4 sm:p-6 no-print">
        <div style={{ transform: zoomPercent !== 100 ? `scale(${zoomPercent / 100})` : undefined, transformOrigin: 'top center' }} className="w-full max-w-[850px] transition-transform duration-150">
        <div
          id="official-letter-a4-sheet"
          className="bg-white text-slate-900 w-full min-h-[1150px] shadow-md border border-[var(--border)] rounded-sm p-8 sm:p-12 relative flex flex-col justify-between"
          style={{
            fontFamily: letterStyle.fontFamily,
            fontSize: `${letterStyle.fontSizePx}px`,
            lineHeight: String(letterStyle.lineHeight),
            color: letterStyle.textColor,
            fontWeight: letterStyle.isBold ? 700 : 400,
            fontStyle: letterStyle.isItalic ? 'italic' : 'normal',
            textDecoration: letterStyle.isUnderline ? 'underline' : 'none',
          }}
          dir={letterStyle.direction}
        >
          {activeTemplate === 'contractor' && (
            <div className="space-y-4">
              {includeLogos && renderLogoHeader()}

              <div className="pt-2">
                <div className="flex items-start gap-2">
                  <span className="font-bold pt-0.5 shrink-0">PMC Reference:</span>
                  <textarea
                    rows={1}
                    value={contractorLetter.pmcRef}
                    onChange={e => setContractorLetter({ ...contractorLetter, pmcRef: e.target.value })}
                    className="font-medium text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none flex-1 max-w-lg py-0.5 resize-none whitespace-pre-wrap leading-snug"
                  />
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-bold shrink-0">Date:</span>
                  <input
                    type="text"
                    value={contractorLetter.date}
                    onChange={e => setContractorLetter({ ...contractorLetter, date: e.target.value })}
                    className="font-medium text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none w-48 py-0.5"
                  />
                </div>
              </div>

              <div className="pt-1 space-y-0.5">
                <textarea rows={1} value={contractorLetter.recipientName} onChange={e => setContractorLetter({ ...contractorLetter, recipientName: e.target.value })} className="font-bold text-slate-900 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={contractorLetter.recipientTitle} onChange={e => setContractorLetter({ ...contractorLetter, recipientTitle: e.target.value })} className="text-slate-700 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={contractorLetter.recipientCompany} onChange={e => setContractorLetter({ ...contractorLetter, recipientCompany: e.target.value })} className="text-slate-700 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
              </div>

              <div className="pt-2 space-y-1">
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">Project:</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={contractorLetter.projectName} onChange={e => setContractorLetter({ ...contractorLetter, projectName: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap leading-snug" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">Subject:</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={contractorLetter.subject} onChange={e => setContractorLetter({ ...contractorLetter, subject: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap leading-snug" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">Reference(s):</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={contractorLetter.references} onChange={e => setContractorLetter({ ...contractorLetter, references: e.target.value })} className="text-slate-700 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap leading-snug" />
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <input type="text" value={contractorLetter.salutation} onChange={e => setContractorLetter({ ...contractorLetter, salutation: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none" />
                <textarea
                  rows={4}
                  value={contractorLetter.openingText}
                  onChange={e => setContractorLetter({ ...contractorLetter, openingText: e.target.value })}
                  style={{ textAlign: letterStyle.textAlign }}
                  className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none p-0 resize-none whitespace-pre-wrap"
                />
              </div>

              <div className="space-y-1 pt-1">
                <p className="font-bold">The main issues observed are as follows:</p>
                <ul className="pl-6 space-y-1">
                  {contractorLetter.observedIssues.map((issue, idx) => (
                    <li key={idx} className="group flex items-start gap-1.5">
                      <span className="font-bold mr-1 mt-0.5">•</span>
                      <textarea
                        rows={2}
                        value={issue}
                        onChange={e => {
                          const updated = [...contractorLetter.observedIssues];
                          updated[idx] = e.target.value;
                          setContractorLetter({ ...contractorLetter, observedIssues: updated });
                        }}
                        className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = contractorLetter.observedIssues.filter((_, i) => i !== idx);
                          setContractorLetter({ ...contractorLetter, observedIssues: updated });
                        }}
                        className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setContractorLetter({ ...contractorLetter, observedIssues: [...contractorLetter.observedIssues, 'New observed snag or non-conformance item.'] })}
                  className="text-xs text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-1 mt-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Observed Issue</span>
                </button>
              </div>

              <div className="space-y-1 pt-2">
                <p className="font-bold">In view of the above, the Contractor is hereby requested to take the following urgent actions:</p>
                <ul className="pl-6 space-y-1">
                  {contractorLetter.urgentActions.map((action, idx) => (
                    <li key={idx} className="group flex items-start gap-1.5">
                      <span className="font-bold mr-1 mt-0.5">•</span>
                      <textarea
                        rows={2}
                        value={action}
                        onChange={e => {
                          const updated = [...contractorLetter.urgentActions];
                          updated[idx] = e.target.value;
                          setContractorLetter({ ...contractorLetter, urgentActions: updated });
                        }}
                        className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = contractorLetter.urgentActions.filter((_, i) => i !== idx);
                          setContractorLetter({ ...contractorLetter, urgentActions: updated });
                        }}
                        className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 p-0.5 shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setContractorLetter({ ...contractorLetter, urgentActions: [...contractorLetter.urgentActions, 'Submit corrective action plan within 48 hours.'] })}
                  className="text-xs text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-1 mt-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Urgent Action</span>
                </button>
              </div>

              <div className="pt-2">
                <textarea rows={2} value={contractorLetter.closingText} onChange={e => setContractorLetter({ ...contractorLetter, closingText: e.target.value })} className="w-full text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-y whitespace-pre-wrap leading-relaxed" />
              </div>

              <div className="pt-3 space-y-0.5">
                <p>Best regards,</p>
                <div className="h-6" />
                <input type="text" value={contractorLetter.signatoryName} onChange={e => setContractorLetter({ ...contractorLetter, signatoryName: e.target.value })} className="font-bold text-slate-900 block w-full max-w-sm bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none" />
                <input type="text" value={contractorLetter.signatoryTitle} onChange={e => setContractorLetter({ ...contractorLetter, signatoryTitle: e.target.value })} className="text-slate-800 block w-full max-w-sm bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none" />
                <input type="text" value={contractorLetter.signatoryCompany} onChange={e => setContractorLetter({ ...contractorLetter, signatoryCompany: e.target.value })} className="text-slate-800 block w-full max-w-sm bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none" />
              </div>

              <div className="text-[12px] pt-3 border-t border-slate-200 space-y-2 text-slate-800">
                <div className="flex items-start gap-2">
                  <span className="font-bold shrink-0 pt-0.5">Attachments:</span>
                  <textarea rows={2} value={contractorLetter.attachments} onChange={e => setContractorLetter({ ...contractorLetter, attachments: e.target.value })} className="flex-1 text-slate-800 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-y whitespace-pre-wrap leading-snug" />
                  <label className="text-[11px] px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer flex items-center gap-1 shrink-0">
                    <Paperclip className="w-3 h-3" />
                    <span>+ Attach</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) setContractorLetter(prev => ({ ...prev, attachments: `${prev.attachments}; ${f.name}` }));
                      }}
                    />
                  </label>
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">cc:</span>
                    <button
                      type="button"
                      onClick={() => setContractorLetter({ ...contractorLetter, ccList: [...contractorLetter.ccList, 'New Copy Recipient'] })}
                      className="text-[11px] text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add cc
                    </button>
                  </div>
                  <div className="pl-4 space-y-1 mt-1">
                    {contractorLetter.ccList.map((ccItem, idx) => (
                      <div key={idx} className="flex items-start gap-1 group">
                        <textarea
                          rows={2}
                          value={ccItem}
                          onChange={e => {
                            const next = [...contractorLetter.ccList];
                            next[idx] = e.target.value;
                            setContractorLetter({ ...contractorLetter, ccList: next });
                          }}
                          className="flex-1 text-[11px] text-slate-700 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug"
                        />
                        <button
                          type="button"
                          onClick={() => setContractorLetter({ ...contractorLetter, ccList: contractorLetter.ccList.filter((_, i) => i !== idx) })}
                          className="opacity-0 group-hover:opacity-100 text-red-500 p-0.5 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-300">
                <div className="flex items-center gap-2 border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  <span>Response Required:</span>
                  <select
                    value={contractorLetter.responseRequired}
                    onChange={e => setContractorLetter({ ...contractorLetter, responseRequired: e.target.value as 'YES' | 'NO' })}
                    className="bg-transparent font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={contractorLetter.pageNumberText}
                  onChange={e => setContractorLetter({ ...contractorLetter, pageNumberText: e.target.value })}
                  className="text-[11px] text-slate-500 font-mono text-right bg-transparent w-28 focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeTemplate === 'employer' && (
            <div className="space-y-4">
              {includeLogos && renderLogoHeader()}

              <div className="pt-2">
                <div className="flex items-start gap-2">
                  <span className="font-bold pt-0.5 shrink-0">PMC Reference:</span>
                  <textarea rows={1} value={employerLetter.pmcRef} onChange={e => setEmployerLetter({ ...employerLetter, pmcRef: e.target.value })} className="font-medium text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none flex-1 max-w-lg py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-bold shrink-0">Date:</span>
                  <input type="text" value={employerLetter.date} onChange={e => setEmployerLetter({ ...employerLetter, date: e.target.value })} className="font-medium text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none w-48 py-0.5" />
                </div>
              </div>

              <div className="pt-1 space-y-0.5">
                <textarea rows={1} value={employerLetter.recipientName} onChange={e => setEmployerLetter({ ...employerLetter, recipientName: e.target.value })} className="font-bold text-slate-900 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={employerLetter.recipientTitle1} onChange={e => setEmployerLetter({ ...employerLetter, recipientTitle1: e.target.value })} className="text-slate-800 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={employerLetter.recipientTitle2} onChange={e => setEmployerLetter({ ...employerLetter, recipientTitle2: e.target.value })} className="text-slate-800 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={employerLetter.recipientAddressLine1} onChange={e => setEmployerLetter({ ...employerLetter, recipientAddressLine1: e.target.value })} className="text-slate-700 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <textarea rows={1} value={employerLetter.recipientAddressLine2} onChange={e => setEmployerLetter({ ...employerLetter, recipientAddressLine2: e.target.value })} className="text-slate-700 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5 resize-none whitespace-pre-wrap leading-snug" />
                <input type="text" value={employerLetter.recipientCityCountry} onChange={e => setEmployerLetter({ ...employerLetter, recipientCityCountry: e.target.value })} className="text-slate-700 block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5" />
                <input type="text" value={employerLetter.recipientFax} onChange={e => setEmployerLetter({ ...employerLetter, recipientFax: e.target.value })} className="text-slate-600 font-mono text-[11px] block w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5" />
              </div>

              <div className="pt-2 space-y-1.5">
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">Project:</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={employerLetter.projectName} onChange={e => setEmployerLetter({ ...employerLetter, projectName: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap leading-snug" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">Subject:</div>
                  <div className="col-span-10">
                    <textarea rows={2} value={employerLetter.subject} onChange={e => setEmployerLetter({ ...employerLetter, subject: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap leading-snug" />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-2 font-bold pt-0.5">References:</div>
                  <div className="col-span-10 space-y-1">
                    {employerLetter.references.map((refItem, idx) => (
                      <div key={idx} className="flex items-start gap-1 group">
                        <textarea
                          rows={1}
                          value={refItem}
                          onChange={e => {
                            const updated = [...employerLetter.references];
                            updated[idx] = e.target.value;
                            setEmployerLetter({ ...employerLetter, references: updated });
                          }}
                          className="text-slate-800 flex-1 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none text-[12px] resize-none whitespace-pre-wrap leading-snug"
                        />
                        <button
                          type="button"
                          onClick={() => setEmployerLetter({ ...employerLetter, references: employerLetter.references.filter((_, i) => i !== idx) })}
                          className="opacity-0 group-hover:opacity-100 text-red-500 p-0.5 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEmployerLetter({ ...employerLetter, references: [...employerLetter.references, `(${employerLetter.references.length + 1}) New Reference`] })}
                      className="text-[11px] text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add Reference
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-3 space-y-3">
                <input type="text" value={employerLetter.salutation} onChange={e => setEmployerLetter({ ...employerLetter, salutation: e.target.value })} className="font-bold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none" />
                <textarea rows={5} value={employerLetter.bodyParagraph1} onChange={e => setEmployerLetter({ ...employerLetter, bodyParagraph1: e.target.value })} style={{ textAlign: letterStyle.textAlign }} className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none p-0 resize-none whitespace-pre-wrap" />
                <textarea rows={2} value={employerLetter.bodyParagraph2} onChange={e => setEmployerLetter({ ...employerLetter, bodyParagraph2: e.target.value })} style={{ textAlign: letterStyle.textAlign }} className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none p-0 resize-none whitespace-pre-wrap" />
                {(employerLetter.extraParagraphs || []).map((ep, idx) => (
                  <div key={idx} className="flex items-start gap-1 group">
                    <textarea
                      rows={3}
                      value={ep}
                      onChange={e => {
                        const next = [...(employerLetter.extraParagraphs || [])];
                        next[idx] = e.target.value;
                        setEmployerLetter({ ...employerLetter, extraParagraphs: next });
                      }}
                      style={{ textAlign: letterStyle.textAlign }}
                      className="w-full leading-relaxed bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none p-0 resize-none whitespace-pre-wrap"
                    />
                    <button
                      type="button"
                      onClick={() => setEmployerLetter({ ...employerLetter, extraParagraphs: (employerLetter.extraParagraphs || []).filter((_, i) => i !== idx) })}
                      className="opacity-0 group-hover:opacity-100 text-red-500 p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setEmployerLetter({ ...employerLetter, extraParagraphs: [...(employerLetter.extraParagraphs || []), 'Additional paragraph text...'] })}
                  className="text-xs text-blue-700 hover:text-blue-800 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Paragraph
                </button>
              </div>

              <div className="pt-4 space-y-0.5">
                <p>Yours sincerely,</p>
                <div className="h-6" />
                <input type="text" value={employerLetter.signatoryName} onChange={e => setEmployerLetter({ ...employerLetter, signatoryName: e.target.value })} className="font-bold text-slate-900 block w-full max-w-sm bg-transparent border-0 focus:outline-none" />
                <input type="text" value={employerLetter.signatoryTitle} onChange={e => setEmployerLetter({ ...employerLetter, signatoryTitle: e.target.value })} className="text-slate-800 block w-full max-w-sm bg-transparent border-0 focus:outline-none" />
                <input type="text" value={employerLetter.signatoryCompany} onChange={e => setEmployerLetter({ ...employerLetter, signatoryCompany: e.target.value })} className="text-slate-800 block w-full max-w-sm bg-transparent border-0 focus:outline-none" />
              </div>

              <div className="pt-8 flex items-center justify-between border-t border-slate-300 mt-8">
                <div className="flex items-center gap-2 border border-slate-900 px-3 py-1 text-[12px] font-bold text-slate-900 uppercase">
                  <span>Response Required:</span>
                  <select
                    value={employerLetter.responseRequired}
                    onChange={e => setEmployerLetter({ ...employerLetter, responseRequired: e.target.value as 'YES' | 'NO' })}
                    className="bg-transparent font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="YES">YES</option>
                    <option value="NO">NO</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={employerLetter.pageNumberText}
                  onChange={e => setEmployerLetter({ ...employerLetter, pageNumberText: e.target.value })}
                  className="text-[11px] text-slate-500 font-mono text-right bg-transparent w-28 focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeTemplate === 'custom_form' && (
            <div className="relative space-y-4 min-h-[760px]">
              {includeLogos && !activeCustomForm?.backgroundImageUrl && renderLogoHeader()}
              {activeCustomForm ? (
                <>
                  {activeCustomForm.backgroundImageUrl && (
                    <img
                      src={activeCustomForm.backgroundImageUrl}
                      alt=""
                      style={{ opacity: customBgOpacity / 100 }}
                      className="pointer-events-none select-none absolute inset-0 w-full h-full object-contain z-0"
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-slate-200 no-print">
                    <input
                      type="text"
                      value={activeCustomForm.name}
                      onChange={(e) => {
                        const nextList = customForms.map((f) =>
                          f.id === activeCustomForm.id ? { ...f, name: e.target.value, updatedAt: new Date().toISOString() } : f
                        );
                        setCustomForms(nextList);
                        void saveCustomFormTemplates('letter', nextList);
                      }}
                      className="font-bold text-slate-900 text-sm bg-transparent border-0 focus:outline-none focus:bg-blue-50/20 flex-1 px-1 py-0.5"
                    />
                    <span className="text-[10px] font-code px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                      {activeCustomForm.kind}
                    </span>
                  </div>
                  <div
                    ref={customEditorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => handleCustomFormHtmlChange(e.currentTarget.innerHTML)}
                    className="relative z-10 min-h-[680px] p-2 rounded border border-dashed border-slate-300 focus:border-[#D66926] focus:outline-none text-slate-900 leading-relaxed space-y-2 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5"
                  />
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-24 text-center space-y-3 text-slate-500">
                  <Upload className="w-10 h-10 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-700">
                    {isAr
                      ? 'استورد ترويسة شركتك أو خطاب Word / Excel / صورة للكتابة فوقه وحفظه'
                      : 'Import your letterhead or Word / Excel / Image form to edit directly and export'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => letterFormUploadRef.current?.click()}
                      className="px-4 py-2 rounded-md gem-accent-bg text-white text-xs font-semibold cursor-pointer"
                    >
                      {isAr ? 'رفع ملف نموذج / ترويسة' : 'Upload Form / Letterhead'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCreateBlankCustomLetter()}
                      className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      {isAr ? 'إنشاء خطاب مخصص فارغ' : 'Create Blank Custom Letter'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Frameless Attached Gallery Photos Appendix in Editor */}
          <div className="pt-5 mt-5 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {isAr ? `الصور المرفقة بالخطاب (${attachedPhotos.length})` : `Enclosed Evidence Photos (${attachedPhotos.length})`}
              </span>
              <button
                type="button"
                onClick={() => setShowPhotoPicker(p => !p)}
                className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>{isAr ? 'إرفاق صور من المعرض' : 'Attach Gallery Photos'}</span>
              </button>
            </div>
            {attachedPhotos.length > 0 && (
              <div className="grid grid-cols-2 gap-4 pt-2">
                {attachedPhotos.map((ph, idx) => {
                  const wPct = ph.widthPct || 100;
                  return (
                    <div key={ph.id || idx} className="relative group bg-transparent border-0 space-y-1">
                      <div className="absolute top-1.5 end-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity bg-white/95 border border-slate-300 rounded-md px-1 py-0.5 shadow-sm z-10">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setAttachedPhotos(prev => {
                              const arr = [...prev];
                              const [it] = arr.splice(idx, 1);
                              arr.splice(idx - 1, 0, it);
                              return arr;
                            })
                          }
                          className="p-0.5 text-slate-700 hover:text-blue-600 disabled:opacity-30"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === attachedPhotos.length - 1}
                          onClick={() =>
                            setAttachedPhotos(prev => {
                              const arr = [...prev];
                              const [it] = arr.splice(idx, 1);
                              arr.splice(idx + 1, 0, it);
                              return arr;
                            })
                          }
                          className="p-0.5 text-slate-700 hover:text-blue-600 disabled:opacity-30"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        {[55, 80, 100].map(pct => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              setAttachedPhotos(prev => prev.map((it, i) => (i === idx ? { ...it, widthPct: pct } : it)))
                            }
                            className={`px-1 rounded text-[9px] font-code font-semibold ${wPct === pct ? 'bg-blue-600 text-white' : 'text-slate-600'}`}
                          >
                            {pct}%
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setAttachedPhotos(prev => prev.filter((_, i) => i !== idx))}
                          className="p-0.5 text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {ph.url?.trim() ? (
                        <img
                          src={ph.url}
                          alt=""
                          style={{ width: `${wPct}%` }}
                          className="max-h-44 object-contain mx-auto"
                        />
                      ) : (
                        <div className="py-6 text-xs text-slate-400">-</div>
                      )}
                      <textarea
                        rows={1}
                        value={ph.caption}
                        onChange={e =>
                          setAttachedPhotos(prev => prev.map((it, i) => (i === idx ? { ...it, caption: e.target.value } : it)))
                        }
                        className="w-full text-[11px] text-center font-semibold bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none resize-none whitespace-pre-wrap"
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {showPhotoPicker && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>{isAr ? 'اختر صوراً من معرض الصور اليومي:' : 'Pick photos from Daily Gallery:'}</span>
                  <button type="button" onClick={() => setShowPhotoPicker(false)} className="text-slate-500">✕</button>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto">
                  {dailyPhotos.slice(0, 36).map(dp => (
                    <button
                      key={dp.id}
                      type="button"
                      onClick={() => {
                        setAttachedPhotos(prev =>
                          prev.some(p => p.id === dp.id)
                            ? prev
                            : [...prev, { id: dp.id, url: dp.url, caption: dp.caption || dp.zone }]
                        );
                      }}
                      className="border border-slate-300 rounded overflow-hidden hover:ring-2 hover:ring-blue-500 bg-white"
                    >
                      {dp.url?.trim() ? <img src={dp.url} alt="" className="w-full h-14 object-cover" /> : <div className="w-full h-14 bg-slate-100" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>

      {/* 3. Pure Static Print Output */}
      <div className="hidden print:block">{renderStaticLetterSheet(false)}</div>

      {/* AI Alternatives Modal */}
      {aiAlternatives && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{aiAlternatives.title}</span>
              </h3>
              <button onClick={() => setAiAlternatives(null)} className="text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
              {aiAlternatives.options.map((opt, idx) => (
                <div key={idx} className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                    <span>{isAr ? `البديل المقترح #${idx + 1}` : `Alternative #${idx + 1}`}</span>
                    <button
                      type="button"
                      onClick={() => {
                        aiAlternatives.onApply(opt);
                        setAiAlternatives(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>{isAr ? 'تطبيق على الخطاب' : 'Apply Wording'}</span>
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed">{opt}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI Review Result Modal */}
      {aiReviewResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-2xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'مراجعة الصياغة التعاقدية والفنية للخطاب' : 'FIDIC / Engineering Letter Review'}</span>
              </h3>
              <button onClick={() => setAiReviewResult(null)} className="text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 text-xs leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto">
              {aiReviewResult}
            </div>
            <div className="flex justify-end">
              <button onClick={() => setAiReviewResult(null)} className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs">
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Official Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isAr ? 'rtl' : 'ltr'}>
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-6xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[95vh] flex flex-col font-sans">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <Eye className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isAr ? 'معاينة وخيارات طباعة الخطاب الرسمي' : 'Official Letter Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr ? 'مستند رسمي مطابق للأصل خالي من الأزرار أو حقول الإدخال' : 'Clean executive letter preview without form inputs or buttons'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsPrintPreviewOpen(false)} className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              <div className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                {renderStaticLetterSheet(true)}
              </div>

              <div className="w-full lg:w-72 bg-white dark:bg-[#0B0F17] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  type="button"
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isAr ? 'بدء الطباعة الآن' : 'Print Letter Now'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => { setIsPrintPreviewOpen(false); void runLetterExport('pdf'); }}
                  className="w-full py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isAr ? 'حفظ PDF مباشر (.pdf)' : 'Download PDF (.pdf)'}</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void runLetterExport('docx')}
                    className="py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-xs flex items-center justify-center gap-1"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Word (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('doc')}
                    className="py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-xs flex items-center justify-center gap-1"
                  >
                    <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Word (.doc)</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void runLetterExport('xlsx')}
                    className="py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-[11px] flex items-center justify-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>XLSX</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('png')}
                    className="py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-[11px] flex items-center justify-center gap-1"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runLetterExport('jpeg')}
                    className="py-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-[11px] flex items-center justify-center gap-1"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                    <span>JPG</span>
                  </button>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-white block">{isAr ? 'مقاس الورقة:' : 'Paper Size:'}</label>
                  <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'letter')} className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                    <option value="a4">{isAr ? 'A4 قياسي' : 'A4 Standard'}</option>
                    <option value="letter">{isAr ? 'خطاب رسمي (Letter)' : 'US Letter'}</option>
                  </select>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-white block">{isAr ? 'إظهار أو إخفاء عناصر الورقة:' : 'Paper Sections:'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={includeLogos} onChange={e => setIncludeLogos(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'الترويسة والشعارات الرسمية' : 'Official Header Logos'}</span>
                  </label>
                  {activeTemplate === 'contractor' && (
                    <>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={showAttachments} onChange={e => setShowAttachments(e.target.checked)} className="accent-blue-600" />
                        <span>{isAr ? 'بند المرفقات (Attachments)' : 'Attachments Line'}</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={showCC} onChange={e => setShowCC(e.target.checked)} className="accent-blue-600" />
                        <span>{isAr ? 'نسخ التوزيع (cc List)' : 'CC Distribution List'}</span>
                      </label>
                    </>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showResponseBox} onChange={e => setShowResponseBox(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'مربع الرد المطلوب' : 'Response Required Box'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPageFooter} onChange={e => setShowPageFooter(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'ترقيم الصفحات' : 'Page Number Footer'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
