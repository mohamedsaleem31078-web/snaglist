import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  Camera,
  Check,
  ChevronDown,
  Download,
  Edit3,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  LayoutTemplate,
  Plus,
  Printer,
  Sparkles,
  Star,
  TableProperties,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DailyPhoto,
  Discipline,
  PhotoReportCard,
  PhotoReportDocument,
  PhotoReportTemplateId,
  ProjectMetadata,
} from '../types';
import { compressImage } from '../utils/imageCompressor';
import { exportProgressReportToDocx } from '../utils/wordExportV6';
import { exportProgressReportXlsx } from '../utils/excelExportV6';
import {
  exportElementAsImage,
  exportElementAsPdf,
  printIsolatedElement,
} from '../utils/universalExporter';
import {
  CustomFormTemplate,
  exportCustomFormToDocx,
  importCustomFormFile,
  loadCustomFormTemplates,
  sanitizeFormHtml,
  saveCustomFormTemplates,
} from '../utils/customFormImporter';
import {
  applyGlobalTemplateToReport,
  buildCustomFormBodyFromCards,
  exportPhotoReportToWordHtmlDoc,
  getGlobalPhotoReportTemplate,
  GLOBAL_PHOTO_REPORT_TEMPLATES,
  loadPrimaryPhotoReportPreference,
  PrimaryPhotoReportPref,
  savePrimaryPhotoReportPreference,
} from '../utils/photoReportTemplates';
import { ImageMarkupModal } from './ImageMarkupModal';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { authorizedFetch } from '../lib/apiClient';
import { broadcastCloseOtherDropdowns, useClickOutside } from '../hooks/useClickOutside';

interface PhotoReportStudioProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  dailyPhotos: DailyPhoto[];
  language: 'ar' | 'en';
}

const DEFAULT_REPORT: PhotoReportDocument = {
  id: 'rep-gem-001',
  templateId: 'gem_pmc_classic',
  showBrandedLogos: true,
  titleAr: 'تقرير الملاحظات المصور الميداني - المتحف المصري الكبير',
  titleEn: 'Field Photographic Inspection Report - Grand Egyptian Museum',
  reportNumber: 'GEM-PIR-2026-084',
  date: '2026-11-10',
  zone: 'Piazza / Main Atrium (الساحة الرئيسية والبهو العظيم)',
  drawingRef: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
  inspectorName: 'Eng. Consultant Quality Team (فريق جودة الاستشاري)',
  contractorName: 'BESIX - ORASCOM JV',
  layoutType: '4-grid',
  headerNote:
    'ملاحظات جودة التشطيبات والأعمال المعمارية والكهروميكانيكية التي تتطلب استكمال وتصحيح فوري وفقاً للمواصفات القياسية لمشروع المتحف المصري الكبير.',
  cards: [
    {
      id: 'card-1',
      photoUrl: '/assets/aistudio/report_photos/photo_1.jpg',
      title: 'فروق مناسيب بلاطات الرخام والأرضيات الخارجية',
      description: 'تم رصد عدم استواء في مناسيب تركيب رخام التيراس الخارجي بفرق يتجاوز 3 مم مما يسبب تجمع مياه وتشويه المسار.',
      location: 'Grand Piazza - Grid P14-P18',
      contractor: 'BESIX - ORASCOM JV',
      status: 'open',
      actionRequired: 'إعادة فك وإعادة ضبط مناسيب البلاطات وملء العراميس بمادة غير قابلة للانكماش ومعتمدة هندسياً.',
    },
    {
      id: 'card-2',
      photoUrl: '/assets/aistudio/report_photos/photo_9.jpg',
      title: 'مسارات كابلات الإنارة الديكورية غير المحمية',
      description: 'كابلات التغذية لإنارة الجدران المثلثية مكشوفة عند الفواصل الإنشائية بدون خراطيم حماية مرنة مرخصة.',
      location: 'Atrium Glass Wall Base - Level 0',
      contractor: 'BESIX - ORASCOM JV',
      status: 'in_progress',
      actionRequired: 'تركيب مجاري كابلات مرنة معتمدة ومطابقة لكود مكافحة الحريق والإنهاء خلال 48 ساعة.',
    },
    {
      id: 'card-3',
      photoUrl: '/assets/aistudio/report_photos/photo_14.jpg',
      title: 'تلف دهانات وتجريح في الكتل المعدنية المقاومة للحريق',
      description: 'خدوش في الدهان المقاوم للحريق (Intumescent Coating) في الأعمدة الفولاذية بعد أعمال التركيبات الثانوية.',
      location: 'Zone D - Structural Columns S-12',
      contractor: 'BESIX - ORASCOM JV',
      status: 'open',
      actionRequired: 'صنفرة وإعادة دهان طبقة الحماية وتطبيق فحص السماكة الجافة (DFT Test) بحضور استشاري الطرف الثالث.',
    },
    {
      id: 'card-4',
      photoUrl: '/assets/aistudio/report_photos/photo_19.jpg',
      title: 'فواصل التمدد المطاطية بحاجة إلى استكمال السيلانت',
      description: 'فراغات في سيلانت السيليكون المقاوم للعوامل الجوية بين واجهات الزجاج وحوائط الحجر الجيري المنحوت.',
      location: 'South Facade - Joint J-09',
      contractor: 'BESIX - ORASCOM JV',
      status: 'verified',
      actionRequired: 'تنظيف الفاصل بالهواء المضغوط ووضع الباكر رود وصب السيلانت المعتمد مع إنهاء ناعم.',
    },
  ],
};

const PHOTO_REPORT_DOC_STORE_KEY = 'gem_active_photo_report_doc_v1';

export const PhotoReportStudio: React.FC<PhotoReportStudioProps> = ({
  dailyPhotos,
  language,
}) => {
  const isAr = language === 'ar';
  const [report, setReport] = useState<PhotoReportDocument>(() => {
    try {
      const raw = localStorage.getItem(PHOTO_REPORT_DOC_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PhotoReportDocument>;
        if (parsed && Array.isArray(parsed.cards) && parsed.cards.length > 0) {
          return { ...DEFAULT_REPORT, ...parsed };
        }
      }
    } catch {
      // ignore local read error
    }
    return DEFAULT_REPORT;
  });
  const [cardWidthMap, setCardWidthMap] = useState<Record<string, number>>({});
  const [selectedCardForGallery, setSelectedCardForGallery] = useState<string | null>(null);
  const [markupCardId, setMarkupCardId] = useState<string | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImportingForm, setIsImportingForm] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState(false);
  const [customForms, setCustomForms] = useState<CustomFormTemplate[]>([]);
  const [primaryPref, setPrimaryPref] = useState<PrimaryPhotoReportPref | null>(null);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);

  const exportMenuRef = useRef<HTMLDivElement>(null);
  const formImportInputRef = useRef<HTMLInputElement>(null);
  const customEditableRef = useRef<HTMLDivElement>(null);
  useClickOutside(exportMenuRef, showExportMenu, () => setShowExportMenu(false), 'photo-report-export');

  const notify = useCallback((msg: string) => {
    setStudioNotice(msg);
    setTimeout(() => setStudioNotice(null), 4200);
  }, []);

  // Persist live document lightly to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(PHOTO_REPORT_DOC_STORE_KEY, JSON.stringify(report));
    } catch {
      // ignore quota limits
    }
  }, [report]);

  // Hydrate imported custom forms & Primary Default Template preference from IndexedDB
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [forms, pref] = await Promise.all([
        loadCustomFormTemplates('report'),
        loadPrimaryPhotoReportPreference(),
      ]);
      if (!mounted) return;
      setCustomForms(forms);
      setPrimaryPref(pref);

      if (pref) {
        if (pref.kind === 'custom') {
          const matchedForm = forms.find((f) => f.id === pref.id);
          if (matchedForm) {
            setReport((prev) => ({
              ...prev,
              customFormId: matchedForm.id,
              customFormName: matchedForm.name,
              customFormHtml: matchedForm.htmlContent,
              customFormBgUrl: matchedForm.backgroundImageUrl,
            }));
          }
        } else if (pref.kind === 'global') {
          setReport((prev) =>
            applyGlobalTemplateToReport(prev, pref.id as PhotoReportTemplateId)
          );
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Sync contentEditable DOM when switching custom form
  useEffect(() => {
    if (customEditableRef.current && report.customFormHtml !== undefined) {
      const safe = sanitizeFormHtml(report.customFormHtml);
      if (customEditableRef.current.innerHTML !== safe) {
        customEditableRef.current.innerHTML = safe;
      }
    }
  }, [report.customFormId, report.customFormHtml]);

  const activeTemplate = getGlobalPhotoReportTemplate(report.templateId);

  const handleSelectGlobalTemplate = useCallback(
    (templateId: PhotoReportTemplateId) => {
      setReport((prev) => applyGlobalTemplateToReport(prev, templateId));
      const tpl = getGlobalPhotoReportTemplate(templateId);
      setIsTemplatesModalOpen(false);
      notify(
        isAr
          ? `تم تحويل التقرير تلقائياً إلى: ${tpl.nameAr}`
          : `Converted live report to: ${tpl.nameEn}`
      );
    },
    [isAr, notify]
  );

  const handleApplyCustomForm = useCallback(
    (form: CustomFormTemplate) => {
      setReport((prev) => ({
        ...prev,
        customFormId: form.id,
        customFormName: form.name,
        customFormHtml: form.htmlContent,
        customFormBgUrl: form.backgroundImageUrl,
      }));
      setIsTemplatesModalOpen(false);
      notify(
        isAr
          ? `تم تفعيل النموذج المستورد "${form.name}" مع الاحتفاظ بالصور والبنود`
          : `Applied imported form "${form.name}"`
      );
    },
    [isAr, notify]
  );

  const handleSetAsPrimary = async (kind: 'global' | 'custom', id: string, label: string) => {
    const saved = await savePrimaryPhotoReportPreference({
      kind,
      id,
      updatedAt: new Date().toISOString(),
    });
    setPrimaryPref(saved);
    notify(
      isAr
        ? `تم تثبيت "${label}" كالقالب الأساسي الافتراضي للتقارير المصورة`
        : `Set "${label}" as Primary Default Photo Report Form`
    );
  };

  const handleImportFormFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImportingForm(true);
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as Partial<PhotoReportDocument>;
        if (parsed && Array.isArray(parsed.cards)) {
          setReport((prev) => ({
            ...prev,
            ...parsed,
            cards: parsed.cards!.length > 0 ? parsed.cards! : prev.cards,
          }));
          notify(
            isAr
              ? `تم استيراد تقرير "${file.name}" وتحويله بنجاح`
              : `Imported photo report "${file.name}"`
          );
          return;
        }
      }

      const imported = await importCustomFormFile(file, 'report');
      const nextForms = [imported, ...customForms];
      setCustomForms(nextForms);
      await saveCustomFormTemplates('report', nextForms);
      handleApplyCustomForm(imported);
    } catch (err: any) {
      notify(
        err?.message ||
          (isAr ? 'تعذر استيراد الملف — الصيغ المدعومة: DOCX, XLSX, CSV, HTML, JSON أو صورة' : 'Could not import report file')
      );
    } finally {
      setIsImportingForm(false);
    }
  };

  const handleDeleteCustomForm = async (formId: string) => {
    const next = customForms.filter((f) => f.id !== formId);
    setCustomForms(next);
    await saveCustomFormTemplates('report', next);
    if (report.customFormId === formId) {
      setReport((prev) => ({
        ...prev,
        customFormId: undefined,
        customFormName: undefined,
        customFormHtml: undefined,
        customFormBgUrl: undefined,
      }));
    }
    if (primaryPref?.kind === 'custom' && primaryPref.id === formId) {
      await savePrimaryPhotoReportPreference({
        kind: 'global',
        id: 'gem_pmc_classic',
        updatedAt: new Date().toISOString(),
      });
      setPrimaryPref({ kind: 'global', id: 'gem_pmc_classic', updatedAt: new Date().toISOString() });
    }
  };

  const handleInsertCardsIntoCustomForm = () => {
    const tableHtml = buildCustomFormBodyFromCards(report.cards, isAr);
    const merged = sanitizeFormHtml(`${report.customFormHtml || ''}\n${tableHtml}`);
    setReport((prev) => ({ ...prev, customFormHtml: merged }));
    if (report.customFormId) {
      const updatedForms = customForms.map((f) =>
        f.id === report.customFormId
          ? { ...f, htmlContent: merged, updatedAt: new Date().toISOString() }
          : f
      );
      setCustomForms(updatedForms);
      void saveCustomFormTemplates('report', updatedForms);
    }
    notify(isAr ? 'تم إدراج بنود التقرير داخل جدول النموذج المستورد' : 'Inserted report items into custom form table');
  };

  const handleUpdateCard = (id: string, updates: Partial<PhotoReportCard>) => {
    setReport((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    }));
  };

  const handleAddCard = useCallback(
    (prefill?: Partial<PhotoReportCard>) => {
      const newCard: PhotoReportCard = {
        id: `card-${Date.now()}`,
        photoUrl: prefill?.photoUrl || dailyPhotos[0]?.url || '/assets/aistudio/report_photos/photo_1.jpg',
        title: prefill?.title || (isAr ? 'ملاحظة فحص جديدة' : 'New Inspection Observation'),
        description:
          prefill?.description ||
          (isAr
            ? 'يرجى كتابة تفاصيل الملاحظة وتوصيف الخلل الفني بدقة...'
            : 'Enter defect description and engineering notes...'),
        location: prefill?.location || 'Zone Piazza',
        contractor: prefill?.contractor || report.contractorName,
        status: prefill?.status || 'open',
        actionRequired:
          prefill?.actionRequired ||
          (isAr
            ? 'الإجراء التصحيحي المطلوب من المقاول...'
            : 'Required corrective action by contractor...'),
      };
      setReport((prev) => ({ ...prev, cards: [...prev.cards, newCard] }));
    },
    [dailyPhotos, isAr, report.contractorName]
  );

  const handleRemoveCard = (id: string) => {
    setReport((prev) => ({
      ...prev,
      cards: prev.cards.filter((c) => c.id !== id),
    }));
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    setReport((prev) => {
      const copy = [...prev.cards];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return { ...prev, cards: copy };
    });
  };

  const handleMoveDown = (index: number) => {
    if (index === report.cards.length - 1) return;
    setReport((prev) => {
      const copy = [...prev.cards];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return { ...prev, cards: copy };
    });
  };

  const handleUploadCardImage = async (cardId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 1600, 1600, 0.82);
      handleUpdateCard(cardId, { photoUrl: compressed });
    } catch (err) {
      console.error(err);
    }
    e.target.value = '';
  };

  const handlePickFromGallery = (cardId: string, photoUrl: string) => {
    handleUpdateCard(cardId, { photoUrl });
    setSelectedCardForGallery(null);
  };

  const handleAiPolishReport = useCallback(async () => {
    setIsAiLoading(true);
    try {
      const prompt = `أنت مهندس جودة واستشاري في مشروع المتحف المصري الكبير (The Grand Egyptian Museum).
قم بصياغة مقدمة هندسية تنفيذية رسمية بأسلوب EHAF & Hill International لتقرير فحص موقع رقم ${report.reportNumber} للمنطقة ${report.zone}.
التقرير يحتوي على ${report.cards.length} ملاحظات تخص المقاول ${report.contractorName}.
اكتب فقرة ملخص رسمي باللغتين العربية والإنجليزية مع إبراز ضرورة الالتزام بالمواصفات الفنية المعتمدة وتسليم الأعمال بدون تأخير.`;

      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'engineering_summary',
          text: prompt,
          context: `Project: GEM, Zone: ${report.zone}, Items: ${report.cards.length}`,
        }),
      });
      const data = await res.json();
      if (data?.result) {
        setReport((prev) => ({
          ...prev,
          headerNote: data.result,
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsAiLoading(false);
    }
  }, [report.cards.length, report.contractorName, report.reportNumber, report.zone]);

  const handleExport = useCallback(
    async (kind: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'png' | 'jpeg' | 'print') => {
      setShowExportMenu(false);
      setIsExporting(true);
      try {
        const sheetEl = document.getElementById('photo-report-studio-sheet');
        const baseName = `${report.reportNumber || 'GEM-Photo-Report'}-${report.date}`;
        if (kind === 'print') {
          if (sheetEl) await printIsolatedElement(sheetEl, { title: report.titleAr, paperSize: 'a4', orientation: 'portrait' });
          else window.print();
          return;
        }
        if (kind === 'pdf') {
          if (sheetEl) await exportElementAsPdf(sheetEl, { filename: `${baseName}.pdf`, paperSize: 'a4', orientation: 'portrait' });
          return;
        }
        if (kind === 'png' || kind === 'jpeg') {
          if (sheetEl) await exportElementAsImage(sheetEl, kind, baseName);
          return;
        }
        if (kind === 'doc') {
          exportPhotoReportToWordHtmlDoc(report, isAr);
          return;
        }
        if (kind === 'docx') {
          if (report.customFormId && report.customFormHtml) {
            await exportCustomFormToDocx({
              title: isAr ? report.titleAr : report.titleEn,
              htmlContent: `${report.customFormHtml}\n${buildCustomFormBodyFromCards(report.cards, isAr)}`,
              backgroundImageUrl: report.customFormBgUrl,
              direction: isAr ? 'rtl' : 'ltr',
              filename: baseName,
            });
            return;
          }
          await exportProgressReportToDocx({
            reportTitle: isAr ? report.titleAr : report.titleEn,
            reportSubtitle: `${report.reportNumber} · ${report.zone} (${activeTemplate.nameEn})`,
            reportDate: report.date,
            coverPhotoUrl: report.cards[0]?.photoUrl || '/assets/aistudio/report_photos/photo_1.jpg',
            overviewText: report.headerNote,
            includeCover: false,
            includeOverview: true,
            sections: [
              {
                id: 'sec-1',
                title: isAr ? 'ملاحظات المعاينة المصورة' : 'Photographic Inspection Items',
                bullets: report.cards.map(
                  (c, i) => `${i + 1}. ${c.title} (${c.location}) — ${c.description} | الإجراء: ${c.actionRequired}`
                ),
                photoSubheading: isAr ? 'الصور الميدانية الموثقة' : 'Documented Site Photographs',
                photoCols: activeTemplate.photoCols,
                photos: report.cards.map((c, i) => ({
                  id: c.id,
                  url: c.photoUrl,
                  caption: `#${i + 1} ${c.title} — ${c.location}`,
                })),
              },
            ],
          });
          return;
        }
        if (kind === 'xlsx') {
          await exportProgressReportXlsx({
            reportTitle: isAr ? report.titleAr : report.titleEn,
            reportSubtitle: `${report.reportNumber} · ${report.zone}`,
            reportDate: report.date,
            language,
            sections: report.cards.map((c, idx) => ({
              sectionNumber: String(idx + 1),
              title: c.title,
              bullets: [c.location, c.contractor, c.description, c.actionRequired, c.status].filter(Boolean),
              photos: [{ url: c.photoUrl, caption: `${c.title} (${c.location})` }],
            })),
          });
        }
      } finally {
        setIsExporting(false);
      }
    },
    [activeTemplate.nameEn, activeTemplate.photoCols, isAr, language, report]
  );

  // Allow Whole-App AI Control Agent to drive PhotoReportStudio cleanly
  useEffect(() => {
    const onAiCommand = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        templateId?: PhotoReportTemplateId;
        polishSummary?: boolean;
        addCard?: Partial<PhotoReportCard>;
        cardsOverride?: PhotoReportCard[];
        titleAr?: string;
        titleEn?: string;
        zone?: string;
        exportFormat?: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'print';
      }>).detail;
      if (!detail) return;
      if (Array.isArray(detail.cardsOverride) && detail.cardsOverride.length > 0) {
        setReport((prev) => {
          const base = detail.templateId ? applyGlobalTemplateToReport(prev, detail.templateId) : prev;
          return {
            ...base,
            ...(detail.titleAr ? { titleAr: detail.titleAr } : {}),
            ...(detail.titleEn ? { titleEn: detail.titleEn } : {}),
            ...(detail.zone ? { zone: detail.zone } : {}),
            cards: detail.cardsOverride!,
          };
        });
        setIsTemplatesModalOpen(false);
        notify(
          isAr
            ? `تم توليد التقرير المصور تلقائياً (${detail.cardsOverride.length} بنود من سجل الملاحظات)`
            : `Generated Photo Report (${detail.cardsOverride.length} cards from Snaglist)`
        );
      } else if (detail.templateId) {
        handleSelectGlobalTemplate(detail.templateId);
      }
      if (detail.addCard) {
        handleAddCard(detail.addCard);
      }
      if (detail.polishSummary) {
        void handleAiPolishReport();
      }
      if (detail.exportFormat) {
        void handleExport(detail.exportFormat);
      }
    };
    window.addEventListener('gem:photo-report-command', onAiCommand);
    return () => window.removeEventListener('gem:photo-report-command', onAiCommand);
  }, [handleAddCard, handleAiPolishReport, handleExport, handleSelectGlobalTemplate, isAr, notify]);

  const cardForMarkup = report.cards.find((c) => c.id === markupCardId);

  const openCnt = report.cards.filter((c) => c.status === 'open').length;
  const progCnt = report.cards.filter((c) => c.status === 'in_progress').length;
  const doneCnt = report.cards.filter((c) => c.status === 'verified' || c.status === 'closed').length;

  const isPrimaryGlobal = (id: PhotoReportTemplateId) =>
    primaryPref?.kind === 'global' && primaryPref.id === id;
  const isPrimaryCustom = (id: string) =>
    primaryPref?.kind === 'custom' && primaryPref.id === id;

  const renderCardActions = (card: PhotoReportCard, idx: number) => {
    const cardWidth = cardWidthMap[card.id] || 100;
    return (
      <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity no-print">
        {activeTemplate.renderMode !== 'table' &&
          [60, 80, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => setCardWidthMap((prev) => ({ ...prev, [card.id]: pct }))}
              className={`px-1.5 py-0.5 rounded text-[10px] font-code font-semibold cursor-pointer ${
                cardWidth === pct ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {pct}%
            </button>
          ))}
        <button
          type="button"
          onClick={() => handleMoveUp(idx)}
          disabled={idx === 0}
          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 text-slate-600 cursor-pointer"
          title={isAr ? 'تبديل للأمام' : 'Move up'}
        >
          <ArrowUp className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => handleMoveDown(idx)}
          disabled={idx === report.cards.length - 1}
          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 text-slate-600 cursor-pointer"
          title={isAr ? 'تبديل للخلف' : 'Move down'}
        >
          <ArrowDown className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => setMarkupCardId(card.id)}
          className="p-1 rounded hover:bg-blue-50 text-blue-700 cursor-pointer"
          title={isAr ? 'تعليم وتوضيح بالقلم/السهم' : 'Annotate photo'}
        >
          <Edit3 className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => handleRemoveCard(card.id)}
          className="p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
          title={isAr ? 'حذف البند' : 'Delete item'}
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0" dir={isAr ? 'rtl' : 'ltr'}>
      <input
        ref={formImportInputRef}
        type="file"
        accept=".docx,.xlsx,.xls,.csv,.html,.htm,.txt,.json,image/*"
        className="hidden"
        onChange={handleImportFormFile}
      />

      <WorkspaceSubBar
        title={isAr ? 'استوديو التقارير المصورة العالمي' : 'Global Photo Report Studio'}
        meta={`${report.reportNumber} · ${report.cards.length} ${isAr ? 'بنود' : 'items'} · ${
          report.customFormId ? report.customFormName : isAr ? activeTemplate.nameAr : activeTemplate.nameEn
        }`}
        language={language}
        startExtra={
          <div className="flex flex-wrap items-center gap-1.5 no-print">
            <button
              type="button"
              onClick={() => setIsTemplatesModalOpen(true)}
              className="h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted-bg)] text-[var(--foreground)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[#D66926]" />
              <span>{isAr ? 'مكتبة النماذج العالمية' : 'Global Templates'}</span>
              <span className="font-code text-[10px] text-[var(--muted-foreground)]">
                ({GLOBAL_PHOTO_REPORT_TEMPLATES.length + customForms.length})
              </span>
            </button>

            <button
              type="button"
              disabled={isImportingForm}
              onClick={() => formImportInputRef.current?.click()}
              className="h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted-bg)] text-[var(--foreground)] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <FileUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {isImportingForm
                  ? isAr ? 'جاري الاستيراد...' : 'Importing...'
                  : isAr ? 'استيراد فورم / تقرير جاهز' : 'Import Ready Form'}
              </span>
            </button>
          </div>
        }
        endControls={
          <div className="flex flex-wrap items-center gap-1.5 no-print">
            <div className="hidden xl:flex items-center gap-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(70, z - 10))}
                className="p-0.5 hover:text-[#D66926] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-code tabular-nums text-[11px] font-semibold w-9 text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(120, z + 10))}
                className="p-0.5 hover:text-[#D66926] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAiPolishReport}
              disabled={isAiLoading}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 text-[#D66926] ${isAiLoading ? 'animate-spin' : ''}`} />
              <span>
                {isAiLoading
                  ? isAr ? 'جاري الصياغة...' : 'Polishing...'
                  : isAr ? 'صياغة تنفيذية' : 'AI Executive Summary'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleAddCard()}
              className="btn-press h-8 px-3 rounded-md gem-accent-bg text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة بند وصورة' : 'Add Photo Item'}</span>
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  setShowExportMenu((p) => {
                    if (!p) broadcastCloseOtherDropdowns('photo-report-export');
                    return !p;
                  })
                }
                className="btn-press h-8 px-3 rounded-md border border-[var(--border)] bg-[var(--sidebar)] hover:opacity-90 text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? (isAr ? 'جاري التصدير…' : 'Exporting…') : isAr ? 'تصدير وطباعة' : 'Export & Print'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>
              {showExportMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-1.5 z-50 text-xs space-y-0.5 text-slate-800 dark:text-slate-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleExport('pdf')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-400 cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4" />
                    <span>{isAr ? 'PDF جاهز للطباعة (.pdf)' : 'Print-Ready PDF (.pdf)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport('docx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word احترافي بالصور (.docx)' : 'Word with Photos (.docx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport('doc')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-indigo-700 dark:text-indigo-400 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word منسّق طبق الأصل (.doc)' : 'Exact Layout Word (.doc)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport('xlsx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{isAr ? 'Excel بالصور المدمجة (.xlsx)' : 'Excel with Photos (.xlsx)'}</span>
                  </button>
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <div className="grid grid-cols-2 gap-1 px-1">
                    <button
                      type="button"
                      onClick={() => void handleExport('png')}
                      className="px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 font-medium cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('jpeg')}
                      className="px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 font-medium cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      <span>JPG</span>
                    </button>
                  </div>
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={() => void handleExport('print')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#D66926]" />
                    <span>{isAr ? 'طباعة التقرير الآن' : 'Print Report Now'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        }
        secondaryRow={
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] no-print">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--muted-foreground)] me-1">
                {isAr ? 'تحويل فوري بين النماذج العالمية:' : 'Quick Global Format Switch:'}
              </span>
              {GLOBAL_PHOTO_REPORT_TEMPLATES.map((tpl) => {
                const isActive = !report.customFormId && activeTemplate.id === tpl.id;
                const isDef = isPrimaryGlobal(tpl.id);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectGlobalTemplate(tpl.id)}
                    className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0F2237] text-white border-[#0F2237] dark:bg-[#D66926] dark:border-[#D66926]'
                        : 'bg-[var(--card)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--muted-bg)]'
                    }`}
                  >
                    {isDef && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                    <span>{isAr ? tpl.nameAr.split(' ')[1] || tpl.nameAr : tpl.nameEn.split(' ')[0]}</span>
                  </button>
                );
              })}

              {customForms.slice(0, 3).map((cf) => {
                const isActive = report.customFormId === cf.id;
                return (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => handleApplyCustomForm(cf)}
                    className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-[var(--card)] border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                    }`}
                  >
                    {isPrimaryCustom(cf.id) && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                    <span className="max-w-[130px] truncate">{cf.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {!report.customFormId ? (
                <button
                  type="button"
                  onClick={() =>
                    void handleSetAsPrimary(
                      'global',
                      activeTemplate.id,
                      isAr ? activeTemplate.nameAr : activeTemplate.nameEn
                    )
                  }
                  disabled={isPrimaryGlobal(activeTemplate.id)}
                  className="h-7 px-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted-bg)] text-[11px] font-medium flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                >
                  <BookmarkCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    {isPrimaryGlobal(activeTemplate.id)
                      ? isAr ? '✓ القالب الأساسي الحالي' : '✓ Primary Form'
                      : isAr ? 'تعيين كقالب أساسي' : 'Set as Primary'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleInsertCardsIntoCustomForm}
                    className="h-7 px-2.5 rounded-md border border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <TableProperties className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إدراج البنود في الفورم' : 'Insert Items Table'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSetAsPrimary('custom', report.customFormId!, report.customFormName || 'Custom Form')
                    }
                    className="h-7 px-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5" />
                    <span>
                      {isPrimaryCustom(report.customFormId!)
                        ? isAr ? '✓ الفورم الأساسي' : '✓ Primary'
                        : isAr ? 'تعيين كأساسي' : 'Set Primary'}
                    </span>
                  </button>
                </div>
              )}

              <label className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={report.showBrandedLogos !== false}
                  onChange={(e) => setReport((prev) => ({ ...prev, showBrandedLogos: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                <span>{isAr ? 'شعار GEM + Hill/EHAF' : 'Official Logos'}</span>
              </label>
            </div>
          </div>
        }
      />

      {studioNotice && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center justify-between no-print">
          <span>{studioNotice}</span>
          <button type="button" onClick={() => setStudioNotice(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Drafting Studio Backdrop with Centered White Printable Sheet */}
      <div className="flex-1 overflow-y-auto bg-[var(--background)] p-4 sm:p-6 print:bg-white print:p-0">
        <div
          id="photo-report-studio-sheet"
          style={{
            transform: zoomPercent !== 100 ? `scale(${zoomPercent / 100})` : undefined,
            transformOrigin: 'top center',
          }}
          className="bg-white border border-[var(--border)] rounded-xl shadow-[var(--shadow-card)] p-6 sm:p-8 max-w-[1200px] mx-auto text-slate-900 print:border-none print:shadow-none print:p-0 print:transform-none"
        >
          {/* Approved GEM Header Banner with Hill and EHAF */}
          <div
            className="pb-4 mb-5"
            style={{ borderBottom: `2.5px solid ${activeTemplate.accentHex}` }}
          >
            {report.showBrandedLogos !== false && (
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center shrink-0">
                  <img
                    src="/assets/aistudio/gem_official_logo.jpg"
                    alt="Grand Egyptian Museum"
                    className="h-12 sm:h-14 w-auto object-contain"
                  />
                </div>

                <div className="text-center flex-1 max-w-xl">
                  <input
                    type="text"
                    value={report.titleAr}
                    onChange={(e) => setReport((prev) => ({ ...prev, titleAr: e.target.value }))}
                    className="font-bold text-sm sm:text-lg text-slate-900 text-center w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={report.titleEn}
                    onChange={(e) => setReport((prev) => ({ ...prev, titleEn: e.target.value }))}
                    className="font-semibold text-xs sm:text-sm text-slate-600 text-center uppercase tracking-wide w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none"
                  />
                  <div className="text-[10px] font-code text-slate-500 mt-0.5">
                    {report.customFormId ? `FORM: ${report.customFormName}` : activeTemplate.standardSource}
                  </div>
                </div>

                <div className="flex items-center shrink-0">
                  <img
                    src="/assets/aistudio/hill_ehaf_official_logo.jpg"
                    alt="Hill International - EHAF Consulting Engineers"
                    className="h-8 sm:h-10 w-auto object-contain"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 font-medium block text-[10px]">{isAr ? 'رقم التقرير' : 'Report No.'}:</span>
                <input
                  type="text"
                  value={report.reportNumber}
                  onChange={(e) => setReport((prev) => ({ ...prev, reportNumber: e.target.value }))}
                  className="font-semibold font-code text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none"
                />
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px]">{isAr ? 'تاريخ المعاينة' : 'Inspection Date'}:</span>
                <input
                  type="date"
                  value={report.date}
                  onChange={(e) => setReport((prev) => ({ ...prev, date: e.target.value }))}
                  className="font-semibold font-code text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none"
                />
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px]">{isAr ? 'المنطقة / الموقع' : 'Location Zone'}:</span>
                <input
                  type="text"
                  value={report.zone}
                  onChange={(e) => setReport((prev) => ({ ...prev, zone: e.target.value }))}
                  className="font-semibold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none"
                />
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px]">{isAr ? 'المقاول المنفذ' : 'Contractor'}:</span>
                <input
                  type="text"
                  value={report.contractorName}
                  onChange={(e) => setReport((prev) => ({ ...prev, contractorName: e.target.value }))}
                  className="font-semibold text-slate-900 w-full bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-100">
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                {isAr ? 'موجز استشاري الجودة التنفيذي (EHAF / Hill International):' : 'Executive Inspection Summary:'}
              </label>
              <textarea
                rows={2}
                value={report.headerNote}
                onChange={(e) => setReport((prev) => ({ ...prev, headerNote: e.target.value }))}
                className="w-full text-xs font-medium text-slate-800 bg-transparent border-0 p-0 focus:bg-blue-50/20 focus:outline-none resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* Custom Imported Form Section (Editable inline + Background Letterhead if Image) */}
          {report.customFormId && (
            <div className="mb-6 border border-slate-200 rounded-lg overflow-hidden bg-white break-inside-avoid">
              {report.customFormBgUrl && (
                <div className="border-b border-slate-200 bg-slate-50 p-2 text-center">
                  <img
                    src={report.customFormBgUrl}
                    alt={report.customFormName || 'Imported Form'}
                    className="max-h-72 mx-auto object-contain"
                  />
                </div>
              )}
              <div
                ref={customEditableRef}
                contentEditable
                suppressContentEditableWarning
                onBlur={(e) => {
                  const cleaned = sanitizeFormHtml(e.currentTarget.innerHTML);
                  setReport((prev) => ({ ...prev, customFormHtml: cleaned }));
                }}
                className="p-4 text-xs text-slate-900 leading-relaxed focus:outline-none focus:bg-amber-50/20 min-h-[120px] [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5"
              />
            </div>
          )}

          {/* Autodesk Build Executive Brief KPI Strip */}
          {!report.customFormId && activeTemplate.renderMode === 'executive_brief' && (
            <div className="grid grid-cols-4 gap-3 mb-6 p-3 rounded-lg border border-slate-200 bg-slate-50 text-center break-inside-avoid">
              <div>
                <div className="text-[10px] font-semibold text-slate-500">{isAr ? 'إجمالي البنود' : 'Total Items'}</div>
                <div className="text-xl font-bold font-code tabular-nums text-slate-900">{report.cards.length}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-rose-600">{isAr ? 'مفتوحة' : 'Open'}</div>
                <div className="text-xl font-bold font-code tabular-nums text-rose-600">{openCnt}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-amber-600">{isAr ? 'قيد المعالجة' : 'In Progress'}</div>
                <div className="text-xl font-bold font-code tabular-nums text-amber-600">{progCnt}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-emerald-600">{isAr ? 'معتمدة / مغلقة' : 'Verified / Closed'}</div>
                <div className="text-xl font-bold font-code tabular-nums text-emerald-600">{doneCnt}</div>
              </div>
            </div>
          )}

          {/* PROCORE TABLE LOG RENDER MODE */}
          {activeTemplate.renderMode === 'table' ? (
            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr style={{ backgroundColor: activeTemplate.headerBgHex }} className="text-white">
                    <th className="p-2.5 border border-slate-300 w-10 text-center font-code">#</th>
                    <th className="p-2.5 border border-slate-300 w-52 text-center">
                      {isAr ? 'الصورة الميدانية' : 'Site Photo'}
                    </th>
                    <th className="p-2.5 border border-slate-300 text-start">
                      {isAr ? 'البند والموقع والوصف الهندسي' : 'Title, Location & Description'}
                    </th>
                    <th className="p-2.5 border border-slate-300 w-64 text-start">
                      {isAr ? 'الإجراء التصحيحي والحالة' : 'Corrective Action & Status'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.cards.map((card, idx) => (
                    <tr key={card.id} className="group border-b border-slate-200 align-top break-inside-avoid">
                      <td className="p-2 border border-slate-200 text-center font-code font-bold text-slate-700">
                        <div>#{idx + 1}</div>
                        <div className="mt-2 flex flex-col items-center gap-1 no-print">
                          <button
                            type="button"
                            onClick={() => handleMoveUp(idx)}
                            disabled={idx === 0}
                            className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveDown(idx)}
                            disabled={idx === report.cards.length - 1}
                            className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCard(card.id)}
                            className="p-0.5 rounded hover:bg-rose-50 text-rose-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="p-2 border border-slate-200 relative text-center">
                        {card.photoUrl?.trim() ? (
                          <img
                            src={card.photoUrl}
                            alt={card.title}
                            className="w-48 h-32 object-cover rounded border border-slate-200 mx-auto"
                          />
                        ) : (
                          <div className="w-48 h-32 bg-slate-100 rounded mx-auto flex items-center justify-center text-slate-400">
                            -
                          </div>
                        )}
                        <div className="mt-1.5 flex items-center justify-center gap-1 no-print">
                          <button
                            type="button"
                            onClick={() => setMarkupCardId(card.id)}
                            className="px-1.5 py-0.5 rounded border border-slate-200 text-[10px] text-blue-700 hover:bg-blue-50"
                          >
                            {isAr ? 'تعليم' : 'Markup'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCardForGallery(card.id)}
                            className="px-1.5 py-0.5 rounded border border-slate-200 text-[10px] text-slate-700 hover:bg-slate-100"
                          >
                            {isAr ? 'المعرض' : 'Gallery'}
                          </button>
                          <label className="cursor-pointer px-1.5 py-0.5 rounded border border-slate-200 text-[10px] text-slate-700 hover:bg-slate-100">
                            <span>{isAr ? 'تبديل' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleUploadCardImage(card.id, e)}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </td>
                      <td className="p-2.5 border border-slate-200 space-y-1">
                        <input
                          type="text"
                          value={card.title}
                          onChange={(e) => handleUpdateCard(card.id, { title: e.target.value })}
                          className="w-full font-bold text-xs text-slate-900 bg-transparent border-0 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={card.location}
                          onChange={(e) => handleUpdateCard(card.id, { location: e.target.value })}
                          className="w-full text-[11px] font-medium text-slate-500 bg-transparent border-0 focus:outline-none"
                        />
                        <textarea
                          rows={3}
                          value={card.description}
                          onChange={(e) => handleUpdateCard(card.id, { description: e.target.value })}
                          className="w-full text-[11px] text-slate-700 bg-transparent border-0 p-0 focus:outline-none resize-none leading-relaxed"
                        />
                      </td>
                      <td className="p-2.5 border border-slate-200 space-y-2">
                        <select
                          value={card.status}
                          onChange={(e) =>
                            handleUpdateCard(card.id, {
                              status: e.target.value as PhotoReportCard['status'],
                            })
                          }
                          className="w-full text-[11px] font-bold bg-slate-100 border border-slate-300 rounded px-2 py-1 text-slate-800 focus:outline-none cursor-pointer"
                        >
                          <option value="open">مفتوحة / OPEN</option>
                          <option value="in_progress">قيد التنفيذ / IN PROGRESS</option>
                          <option value="verified">تم التحقق / VERIFIED</option>
                          <option value="closed">مغلقة / CLOSED</option>
                        </select>
                        <textarea
                          rows={3}
                          value={card.actionRequired}
                          onChange={(e) => handleUpdateCard(card.id, { actionRequired: e.target.value })}
                          className="w-full text-[11px] font-medium text-blue-900 bg-transparent border-0 p-0 focus:outline-none resize-none leading-relaxed"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            /* GRID / CARDS / SINGLE-DETAIL / MATRIX MODES */
            <div
              className={`grid gap-6 ${
                activeTemplate.photoCols === 1
                  ? 'grid-cols-1'
                  : activeTemplate.photoCols === 3
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  : 'grid-cols-1 md:grid-cols-2'
              }`}
            >
              {report.cards.map((card, idx) => {
                const cardWidth = cardWidthMap[card.id] || 100;
                const isPlanRadarCard = activeTemplate.renderMode === 'cards';
                const isSingleSheet = activeTemplate.renderMode === 'single_sheet';

                return (
                  <div
                    key={card.id}
                    className={`flex flex-col justify-between relative group break-inside-avoid ${
                      isPlanRadarCard
                        ? 'border border-slate-300 rounded-lg overflow-hidden bg-slate-50/40'
                        : isSingleSheet
                        ? 'border border-slate-300 rounded-lg p-4 bg-white'
                        : 'border-0 bg-transparent pb-3 border-b border-slate-200/70'
                    }`}
                  >
                    {/* PlanRadar Structured Card Top Band */}
                    {isPlanRadarCard && (
                      <div
                        className="px-3 py-1.5 text-white flex items-center justify-between text-[11px] font-semibold"
                        style={{ backgroundColor: activeTemplate.headerBgHex }}
                      >
                        <span className="font-code tabular-nums">
                          #{idx + 1} · {card.location}
                        </span>
                        <span className="uppercase">{card.status.replace('_', ' ')}</span>
                      </div>
                    )}

                    <div className={`flex items-center justify-between text-xs pb-1.5 no-print ${isPlanRadarCard ? 'px-3 pt-2' : ''}`}>
                      <span className="font-semibold text-slate-700 font-code tabular-nums">
                        #{idx + 1}
                      </span>
                      {renderCardActions(card, idx)}
                    </div>

                    <div className={`relative bg-transparent flex items-center justify-center overflow-visible ${isSingleSheet ? 'min-h-[280px]' : 'min-h-[180px]'} ${isPlanRadarCard ? 'px-3' : ''}`}>
                      {card.photoUrl?.trim() ? (
                        <img
                          src={card.photoUrl}
                          alt={card.title}
                          style={{ width: `${cardWidth}%` }}
                          className={`${isSingleSheet ? 'max-h-[440px]' : 'max-h-[300px]'} object-contain mx-auto rounded`}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}

                      <div className="absolute top-2 end-2 opacity-0 group-hover:opacity-100 flex items-center gap-1.5 transition-opacity no-print">
                        <button
                          type="button"
                          onClick={() => setSelectedCardForGallery(card.id)}
                          className="px-2 py-1 rounded bg-white/95 hover:bg-blue-50 text-blue-700 border border-slate-300 font-medium text-[11px] flex items-center gap-1 shadow-sm cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>{isAr ? 'المعرض' : 'Gallery'}</span>
                        </button>
                        <label className="cursor-pointer px-2 py-1 rounded bg-white/95 hover:bg-slate-50 text-slate-900 border border-slate-300 font-medium text-[11px] flex items-center gap-1 shadow-sm">
                          <Upload className="w-3 h-3" />
                          <span>{isAr ? 'تبديل' : 'Replace'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleUploadCardImage(card.id, e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div className={`pt-2 space-y-1 flex-1 flex flex-col justify-between text-xs ${isPlanRadarCard ? 'px-3 pb-3' : ''}`}>
                      <div>
                        <input
                          type="text"
                          value={card.title}
                          onChange={(e) => handleUpdateCard(card.id, { title: e.target.value })}
                          placeholder={isAr ? 'عنوان الملاحظة...' : 'Issue title...'}
                          className="w-full font-semibold text-sm text-slate-900 bg-transparent border-0 focus:bg-blue-50/20 focus:outline-none py-0.5"
                        />

                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <input
                            type="text"
                            value={card.location}
                            onChange={(e) => handleUpdateCard(card.id, { location: e.target.value })}
                            placeholder={isAr ? 'الموقع الدقيق / المحور' : 'Grid / Location'}
                            className="text-xs text-slate-600 bg-transparent border-0 flex-1 focus:bg-blue-50/20 focus:outline-none py-0.5"
                          />
                          <select
                            value={card.status}
                            onChange={(e) =>
                              handleUpdateCard(card.id, {
                                status: e.target.value as PhotoReportCard['status'],
                              })
                            }
                            className="text-[11px] font-semibold bg-transparent border-0 text-slate-700 focus:outline-none cursor-pointer"
                          >
                            <option value="open">مفتوحة / OPEN</option>
                            <option value="in_progress">قيد التنفيذ / IN PROGRESS</option>
                            <option value="verified">تم التحقق / VERIFIED</option>
                            <option value="closed">مغلقة / CLOSED</option>
                          </select>
                        </div>

                        <textarea
                          rows={isSingleSheet ? 3 : 2}
                          value={card.description}
                          onChange={(e) => handleUpdateCard(card.id, { description: e.target.value })}
                          className="w-full text-xs text-slate-700 bg-transparent border-0 p-0 focus:bg-blue-50/20 focus:outline-none resize-none leading-relaxed mt-1"
                        />

                        <textarea
                          rows={2}
                          value={card.actionRequired}
                          onChange={(e) => handleUpdateCard(card.id, { actionRequired: e.target.value })}
                          className={`w-full text-xs font-medium text-blue-900 bg-transparent border-0 p-0 focus:bg-blue-50/20 focus:outline-none resize-none leading-relaxed ${
                            isPlanRadarCard ? 'mt-1.5 pt-1.5 border-t border-slate-200' : ''
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Consultant & Contractor Sign-Off Footer */}
          <div className="mt-8 pt-6 border-t-2 border-slate-900 grid grid-cols-3 gap-6 text-center text-xs break-inside-avoid">
            <div className="border border-slate-300 rounded-lg p-3">
              <span className="font-semibold text-slate-800 block text-[11px] mb-6">
                مهندس استشاري الإشراف (EHAF)
              </span>
              <div className="border-b border-dashed border-slate-400 pb-1">التوقيع والاعتماد</div>
            </div>
            <div className="border border-slate-300 rounded-lg p-3">
              <span className="font-semibold text-slate-800 block text-[11px] mb-6">
                مدير مشروع هيل إنترناشونال (Hill International)
              </span>
              <div className="border-b border-dashed border-slate-400 pb-1">التوقيع والاعتماد</div>
            </div>
            <div className="border border-slate-300 rounded-lg p-3">
              <span className="font-semibold text-slate-800 block text-[11px] mb-6">
                مدير جودة المقاول المنفذ (BESIX - ORASCOM JV)
              </span>
              <div className="border-b border-dashed border-slate-400 pb-1">استلام وتعهد بالمعالجة</div>
            </div>
          </div>
        </div>
      </div>

      {/* GLOBAL PHOTO REPORT TEMPLATES & IMPORTED FORMS LIBRARY MODAL */}
      {isTemplatesModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full p-5 max-h-[88vh] flex flex-col text-slate-900 dark:text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <LayoutTemplate className="w-4 h-4 text-[#D66926]" />
                  <span>
                    {isAr
                      ? 'مكتبة نماذج التقارير المصورة العالمية + القوالب المستوردة'
                      : 'Global Photo Report Templates & Imported Forms Library'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isAr
                    ? 'اختر أي نموذج لتحويل تقريرك الحالي إليه فوراً مع الاحتفاظ بجميع الصور والشعارات، أو ثبته كالقالب الأساسي.'
                    : 'Select any benchmark template to convert your live report instantly while preserving all photos and branding.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsTemplatesModalOpen(false)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 py-4 space-y-5">
              {/* Imported Custom Forms Section */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    {isAr ? `النماذج المستوردة الخاصة بك (${customForms.length})` : `Your Imported Forms (${customForms.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => formImportInputRef.current?.click()}
                    className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>{isAr ? 'استيراد فورم (Word / Excel / HTML / صورة)' : 'Import Form'}</span>
                  </button>
                </div>

                {customForms.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
                    {isAr
                      ? 'لم تستورد أي فورم خاص بعد — اضغط "استيراد فورم" لتحميل نموذج Word أو Excel أو ترويسة شركة وتثبيته كقالب أساسي.'
                      : 'No custom forms imported yet. Import a Word, Excel, HTML, or image letterhead template to set it as your primary report form.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {customForms.map((cf) => {
                      const active = report.customFormId === cf.id;
                      const primary = isPrimaryCustom(cf.id);
                      return (
                        <div
                          key={cf.id}
                          className={`p-3 rounded-lg border flex flex-col justify-between gap-2 ${
                            active
                              ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/25'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-xs truncate">{cf.name}</div>
                              <div className="text-[10px] font-code text-slate-500 uppercase">
                                {cf.kind} · {cf.updatedAt.slice(0, 10)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCustomForm(cf.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                              title={isAr ? 'حذف النموذج' : 'Delete Form'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => handleApplyCustomForm(cf)}
                              className="flex-1 h-7 rounded-md bg-slate-900 dark:bg-emerald-600 text-white text-[11px] font-medium cursor-pointer"
                            >
                              {active ? (isAr ? 'مُفعّل حالياً' : 'Active') : isAr ? 'تطبيق الآن' : 'Use Form'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSetAsPrimary('custom', cf.id, cf.name)}
                              className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                                primary
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${primary ? 'fill-amber-400 text-amber-500' : ''}`} />
                              <span>{primary ? (isAr ? 'أساسي' : 'Primary') : isAr ? 'تثبيت' : 'Set Primary'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 6 Global Benchmark Templates */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-2.5">
                  {isAr
                    ? 'النماذج العالمية الجاهزة (بشعار GEM + Hill / EHAF المدمج):'
                    : 'Global Industry-Standard Photo Report Templates (GEM Branded):'}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {GLOBAL_PHOTO_REPORT_TEMPLATES.map((tpl) => {
                    const active = !report.customFormId && activeTemplate.id === tpl.id;
                    const primary = isPrimaryGlobal(tpl.id);
                    return (
                      <div
                        key={tpl.id}
                        className={`p-3.5 rounded-lg border flex flex-col justify-between gap-2.5 transition-colors ${
                          active
                            ? 'border-[#D66926] bg-[#D66926]/5'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-xs text-slate-900 dark:text-slate-100">
                                {isAr ? tpl.nameAr : tpl.nameEn}
                              </div>
                              <div className="text-[10px] font-code text-slate-500 dark:text-slate-400 mt-0.5">
                                {tpl.standardSource}
                              </div>
                            </div>
                            <span
                              className="w-3 h-3 rounded-full shrink-0 mt-1"
                              style={{ backgroundColor: tpl.accentHex }}
                            />
                          </div>

                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                            {isAr ? tpl.descriptionAr : tpl.descriptionEn}
                          </p>

                          <div className="mt-2 text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                            {(isAr ? tpl.featuresAr : tpl.featuresEn).join(' · ')}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleSelectGlobalTemplate(tpl.id)}
                            className={`flex-1 h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                              active
                                ? 'bg-[#D66926] text-white'
                                : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5" />}
                            <span>{active ? (isAr ? 'مستخدم الآن' : 'Active Template') : isAr ? 'تحويل لهذا النموذج' : 'Convert to Format'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleSetAsPrimary('global', tpl.id, isAr ? tpl.nameAr : tpl.nameEn)
                            }
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                              primary
                                ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Star className={`w-3 h-3 ${primary ? 'fill-amber-400 text-amber-500' : ''}`} />
                            <span>{primary ? (isAr ? 'أساسي' : 'Primary') : isAr ? 'كأساسي' : 'Set Primary'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedCardForGallery && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg max-w-2xl w-full p-5 max-h-[85vh] flex flex-col text-slate-900 dark:text-slate-100 shadow-2xl">
            <h3 className="font-semibold text-sm mb-3 flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#D66926]" />
              <span>{isAr ? 'اختر صورة من معرض الموقع اليومي' : 'Select Photo from Daily Gallery'}</span>
            </h3>

            {dailyPhotos.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 my-8 text-center">
                {isAr
                  ? 'لا توجد صور في المعرض بعد. يمكنك رفع صورة مباشرة أو إضافة صور من تبويب المعرض.'
                  : 'No photos in gallery yet.'}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-3 overflow-y-auto flex-1 p-1">
                {dailyPhotos.map((p) => {
                  const pSrc = (p.annotatedUrl || p.url || '').trim();
                  return (
                    <div
                      key={p.id}
                      onClick={() => handlePickFromGallery(selectedCardForGallery, p.annotatedUrl || p.url)}
                      className="cursor-pointer border border-slate-200 dark:border-slate-700 hover:border-[#D66926] rounded-lg overflow-hidden group relative bg-slate-50 dark:bg-slate-900"
                    >
                      {pSrc ? (
                        <img src={pSrc} alt="" className="h-28 w-full object-cover" />
                      ) : (
                        <div className="h-28 w-full bg-slate-100 dark:bg-slate-800" />
                      )}
                      <div className="p-1.5 bg-slate-900/90 text-white text-[10px] font-code truncate">
                        {p.date} · {p.caption || 'Site Photo'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedCardForGallery(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cardForMarkup && (
        <ImageMarkupModal
          isOpen={Boolean(cardForMarkup)}
          onClose={() => setMarkupCardId(null)}
          imageUrl={cardForMarkup.photoUrl}
          photoId={cardForMarkup.id}
          initialCaption={cardForMarkup.title}
          onSave={(annotatedUrl) => {
            handleUpdateCard(cardForMarkup.id, { photoUrl: annotatedUrl });
            setMarkupCardId(null);
          }}
        />
      )}
    </div>
  );
};
