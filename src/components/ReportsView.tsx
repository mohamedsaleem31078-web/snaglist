import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  Columns3,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
  Printer,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
  CheckCircle2,
  FileCheck,
} from 'lucide-react';
import { ColumnVisibility, Discipline, Observation, ProjectMetadata } from '../types';
import {
  exportObservationsToWordDoc,
  exportToRichExcel,
  getStatusLabel,
  selectObservationPhotosForPrint,
} from '../utils/helpers';
import { exportObservationsXlsx } from '../utils/excelExportV6';
import { exportObservationsToDocx } from '../utils/wordExportV6';
import {
  exportElementAsImage,
  exportElementAsPdf,
  printIsolatedElement,
} from '../utils/universalExporter';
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
import { isObservationOverdue } from '../utils/slaTracker';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { ShareReportButton } from './reports/ShareReportButton';
import { ScheduleReportModal } from './reports/ScheduleReportModal';
import { ReportTemplatePicker, type ReportTemplateId } from './reports/ReportTemplatePicker';
import { TrendChart, type TrendPoint } from './charts/TrendChart';

interface ReportsViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  columnVisibility?: ColumnVisibility;
  onColumnVisibilityChange?: (cols: ColumnVisibility) => void;
  onTriggerPrint: (filter?: { disciplineId?: string; status?: string; dateFrom?: string; dateTo?: string }) => void;
  onSelectObservation: (obs: Observation) => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
}

type ReportViewTabId = 'punch_list' | 'son_cards' | 'executive' | 'zones' | 'open_followup' | 'custom_forms';

function downloadWordDocFromHtml(title: string, htmlBody: string, filename: string, dir: 'rtl' | 'ltr') {
  const safeBody = sanitizeFormHtml(htmlBody);
  const fullHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title><style>body{font-family:Calibri,Cairo,Arial,sans-serif;direction:${dir};font-size:11pt;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #cbd5e1;padding:6px;}</style></head><body dir="${dir}">${safeBody}</body></html>`;
  const blob = new Blob(['\ufeff', fullHtml], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  project,
  observations,
  disciplines,
  columnVisibility,
  onColumnVisibilityChange,
  onTriggerPrint,
  onSelectObservation,
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [reportType, setReportType] = useState<ReportViewTabId>('punch_list');
  const [filterDiscipline, setFilterDiscipline] = useState('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterZone, setFilterZone] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [isScheduleModalOpen, setIsScheduleOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const columnsMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(exportMenuRef, showExportMenu, () => setShowExportMenu(false), 'reports-export');
  useClickOutside(columnsMenuRef, showColumnsMenu, () => setShowColumnsMenu(false), 'reports-cols');

  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [fontPt, setFontPt] = useState<number>(10);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [includeCoverBlock, setIncludeCoverBlock] = useState<boolean>(false);
  const [framelessPhotos, setFramelessPhotos] = useState<boolean>(true);

  // Custom Imported Forms State (persisted in IndexedDB)
  const [customForms, setCustomForms] = useState<CustomFormTemplate[]>([]);
  const [activeCustomFormId, setActiveCustomFormId] = useState<string | null>(null);
  const [customBgOpacity, setCustomBgOpacity] = useState<number>(28);
  const customEditorRef = useRef<HTMLDivElement>(null);
  const formUploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void loadCustomFormTemplates('report').then((list) => {
      if (!active) return;
      setCustomForms(list);
      if (list.length > 0) setActiveCustomFormId((prev) => prev || list[0].id);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeCustomForm = useMemo(
    () => customForms.find((f) => f.id === activeCustomFormId) || null,
    [customForms, activeCustomFormId]
  );

  // Sync sanitized HTML into contentEditable ONLY when switching active template or clicking structured insert
  const syncEditorDom = (html: string) => {
    if (customEditorRef.current) {
      customEditorRef.current.innerHTML = sanitizeFormHtml(html);
    }
  };

  useEffect(() => {
    if (reportType === 'custom_forms' && activeCustomForm) {
      syncEditorDom(activeCustomForm.htmlContent);
    }
  }, [reportType, activeCustomFormId]);

  const showToastNotice = (msg: string) => {
    setReportNotice(msg);
    setTimeout(() => setReportNotice(null), 3500);
  };

  const persistCustomForms = (next: CustomFormTemplate[]) => {
    setCustomForms(next);
    void saveCustomFormTemplates('report', next);
  };

  const handleImportCustomForm = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const tpl = await importCustomFormFile(file, 'report');
      const next = [tpl, ...customForms];
      persistCustomForms(next);
      setActiveCustomFormId(tpl.id);
      setReportType('custom_forms');
      setTimeout(() => syncEditorDom(tpl.htmlContent), 30);
      showToastNotice(isAr ? `تم استيراد النموذج "${tpl.name}" بنجاح` : `Imported "${tpl.name}"`);
    } catch (err: any) {
      showToastNotice(err?.message || (isAr ? 'تعذر استيراد الملف' : 'Failed to import form'));
    }
  };

  const handleCreateBlankCustomForm = () => {
    const nowIso = new Date().toISOString();
    const blank: CustomFormTemplate = {
      id: `cform-${Date.now()}`,
      name: isAr ? `نموذج عمل جديد ${customForms.length + 1}` : `Custom Form ${customForms.length + 1}`,
      kind: 'html',
      target: 'report',
      htmlContent: sanitizeFormHtml(
        `<h3>${isAr ? 'نموذج متابعة أعمال الموقع — المتحف المصري الكبير' : 'GEM Site Inspection & Follow-up Form'}</h3>` +
          `<p><strong>${isAr ? 'المشروع:' : 'Project:'}</strong> ${escapeHtml(isAr ? project.projectNameAr : project.projectNameEn)} | <strong>${isAr ? 'التاريخ:' : 'Date:'}</strong> ${new Date().toLocaleDateString('en-GB')}</p>` +
          `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">#</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'البند / البيان' : 'Item'}</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'الموقع' : 'Zone'}</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'الملاحظات والتوصية' : 'Remarks'}</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px;">1</td><td style="border:1px solid #cbd5e1;padding:6px;">-</td><td style="border:1px solid #cbd5e1;padding:6px;">Piazza</td><td style="border:1px solid #cbd5e1;padding:6px;">-</td></tr></tbody></table>`
      ),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const next = [blank, ...customForms];
    persistCustomForms(next);
    setActiveCustomFormId(blank.id);
    setReportType('custom_forms');
    setTimeout(() => syncEditorDom(blank.htmlContent), 30);
  };

  const updateActiveCustomFormHtml = (html: string) => {
    if (!activeCustomForm) return;
    const clean = sanitizeFormHtml(html);
    const nowIso = new Date().toISOString();
    const next = customForms.map((f) =>
      f.id === activeCustomForm.id ? { ...f, htmlContent: clean, updatedAt: nowIso } : f
    );
    persistCustomForms(next);
  };

  const [localCols, setLocalCols] = useState({
    photos: columnVisibility?.photos ?? true,
    discipline: columnVisibility?.discipline ?? true,
    subDiscipline: columnVisibility?.subDiscipline ?? true,
    createdAt: columnVisibility?.createdAt ?? true,
    closedAt: columnVisibility?.closedAt ?? true,
  });

  const showPhotos = columnVisibility ? columnVisibility.photos !== false : localCols.photos;
  const showDiscipline = columnVisibility ? columnVisibility.discipline !== false : localCols.discipline;
  const showSubDiscipline = columnVisibility ? columnVisibility.subDiscipline !== false : localCols.subDiscipline;
  const showCreatedAt = columnVisibility ? columnVisibility.createdAt !== false : localCols.createdAt;
  const showClosedAt = columnVisibility ? columnVisibility.closedAt !== false : localCols.closedAt;

  const toggleCol = (key: 'photos' | 'discipline' | 'subDiscipline' | 'createdAt' | 'closedAt') => {
    const nextVal = !(
      key === 'photos'
        ? showPhotos
        : key === 'discipline'
        ? showDiscipline
        : key === 'subDiscipline'
        ? showSubDiscipline
        : key === 'createdAt'
        ? showCreatedAt
        : showClosedAt
    );
    setLocalCols((prev) => ({ ...prev, [key]: nextVal }));
    if (columnVisibility && onColumnVisibilityChange) {
      onColumnVisibilityChange({ ...columnVisibility, [key]: nextVal });
    }
  };

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);
  const zones = useMemo(
    () => Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean))),
    [observations]
  );

  const filtered = useMemo(
    () =>
      observations.filter((obs) => {
        if (filterDiscipline !== 'all' && obs.disciplineId !== filterDiscipline) return false;
        if (filterStatus !== 'all' && obs.status !== filterStatus) return false;
        if (filterZone !== 'all' && obs.locationZone !== filterZone) return false;
        if (dateFrom && obs.createdAt < dateFrom) return false;
        if (dateTo && obs.createdAt > dateTo) return false;
        return true;
      }),
    [observations, filterDiscipline, filterStatus, filterZone, dateFrom, dateTo]
  );

  const closedCount = useMemo(() => filtered.filter((o) => o.status === 'closed').length, [filtered]);
  const openCount = useMemo(
    () => filtered.filter((o) => o.status === 'open' || o.status === 'reopened' || o.status === 'disputed').length,
    [filtered]
  );
  const overdueCount = useMemo(() => filtered.filter((o) => isObservationOverdue(o)).length, [filtered]);
  const resolutionRate = filtered.length > 0 ? Math.round((closedCount / filtered.length) * 100) : 0;
  const pendingObservations = useMemo(() => filtered.filter((o) => o.status !== 'closed'), [filtered]);

  const disciplineKPIs = useMemo(
    () =>
      disciplines.map((d) => {
        const items = filtered.filter((o) => o.disciplineId === d.id);
        const closed = items.filter((o) => o.status === 'closed').length;
        const open = items.filter((o) => o.status === 'open').length;
        const inProgress = items.filter((o) => o.status === 'in_progress').length;
        const verified = items.filter((o) => o.status === 'verified').length;
        return {
          discipline: d,
          total: items.length,
          open,
          inProgress,
          verified,
          closed,
          rate: items.length > 0 ? Math.round((closed / items.length) * 100) : 0,
        };
      }),
    [disciplines, filtered]
  );

  const zoneKPIs = useMemo(
    () =>
      zones
        .map((z) => {
          const items = filtered.filter((o) => o.locationZone === z);
          const closed = items.filter((o) => o.status === 'closed').length;
          return {
            zone: z,
            total: items.length,
            open: items.filter((o) => o.status === 'open').length,
            inProgress: items.filter((o) => o.status === 'in_progress').length,
            closed,
            rate: items.length > 0 ? Math.round((closed / items.length) * 100) : 0,
          };
        })
        .sort((a, b) => b.total - a.total),
    [zones, filtered]
  );

  const trendData = useMemo<TrendPoint[]>(() => {
    const byDate = new Map<string, { open: number; closed: number }>();
    for (const obs of filtered) {
      const day = String(obs.createdAt || '').slice(0, 10) || 'N/A';
      const bucket = byDate.get(day) || { open: 0, closed: 0 };
      if (obs.status === 'closed' || obs.status === 'verified') bucket.closed += 1;
      else bucket.open += 1;
      byDate.set(day, bucket);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([label, counts]) => ({ label, open: counts.open, closed: counts.closed }));
  }, [filtered]);

  const selectedTemplateId: ReportTemplateId =
    reportType === 'open_followup'
      ? 'minimal'
      : reportType === 'son_cards' || reportType === 'executive'
      ? reportType
      : 'punch_list';

  const handleTemplatePick = (tpl: ReportTemplateId) => {
    if (tpl === 'minimal') setReportType('open_followup');
    else setReportType(tpl);
  };

  const getReportSubtitle = () => {
    switch (reportType) {
      case 'punch_list':
        return isAr ? 'سجل حصر الملاحظات الشامل' : 'COMPREHENSIVE PUNCH LIST REGISTER';
      case 'son_cards':
        return isAr ? 'إخطارات المعاينة الميدانية بالصور' : 'SITE OBSERVATION NOTICES WITH PHOTOS';
      case 'executive':
        return isAr ? 'التقرير الإحصائي للتخصصات والأعمال' : 'DISCIPLINES PERFORMANCE REPORT';
      case 'zones':
        return isAr ? 'توزيع الملاحظات حسب المناطق والمواقع' : 'OBSERVATIONS BY LOCATION ZONES';
      case 'open_followup':
        return isAr ? 'سجل الملاحظات القائمة وقيد المتابعة' : 'PENDING & IN-PROGRESS FOLLOW-UP LOG';
      case 'custom_forms':
        return activeCustomForm?.name || (isAr ? 'نموذج هندسي مخصص' : 'CUSTOM ENGINEERING FORM');
    }
  };

  const handleAppendObservationsToCustomForm = () => {
    if (!activeCustomForm) return;
    const sample = filtered.slice(0, 40);
    const rowsHtml = sample
      .map((obs, idx) => {
        const disc = discMap.get(obs.disciplineId);
        const st = getStatusLabel(obs.status);
        return `<tr><td style="border:1px solid #cbd5e1;padding:5px;text-align:center;">${idx + 1}</td><td style="border:1px solid #cbd5e1;padding:5px;font-family:monospace;">${escapeHtml(obs.serialNumber)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(obs.locationZone)}</td><td style="border:1px solid #cbd5e1;padding:5px;"><strong>${escapeHtml(obs.title)}</strong>${obs.description ? `<br/><span style="font-size:11px;color:#475569;">${escapeHtml(obs.description)}</span>` : ''}</td><td style="border:1px solid #cbd5e1;padding:5px;text-align:center;">${escapeHtml(isAr ? st.textAr : st.textEn)}</td></tr>`;
      })
      .join('');
    const block =
      `<h4>${isAr ? `الملاحظات الميدانية المدمجة (${sample.length})` : `Appended Field Observations (${sample.length})`}</h4>` +
      `<table style="width:100%;border-collapse:collapse;margin:8px 0;font-size:11.5px;"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">#</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">ID</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'التخصص' : 'Discipline'}</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'الموقع' : 'Zone'}</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'الوصف' : 'Description'}</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">${isAr ? 'الحالة' : 'Status'}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    const currentHtml = customEditorRef.current?.innerHTML ?? activeCustomForm.htmlContent;
    const nextHtml = `${currentHtml}\n${block}`;
    updateActiveCustomFormHtml(nextHtml);
    syncEditorDom(nextHtml);
    showToastNotice(isAr ? `تم إدراج ${sample.length} ملاحظة داخل النموذج` : `Appended ${sample.length} observations`);
  };

  const runSheetExport = async (
    kind: 'pdf' | 'docx' | 'doc' | 'xlsx' | 'xls' | 'png' | 'jpeg' | 'print'
  ) => {
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      const sheetEl = document.getElementById('reports-official-document-sheet');
      const baseName = `GEM-Report-${reportType}-${new Date().toISOString().slice(0, 10)}`;

      if (kind === 'print') {
        if (sheetEl) await printIsolatedElement(sheetEl, { title: getReportSubtitle(), paperSize, orientation });
        return;
      }
      if (kind === 'pdf') {
        if (sheetEl) await exportElementAsPdf(sheetEl, { filename: `${baseName}.pdf`, paperSize, orientation });
        return;
      }
      if (kind === 'png' || kind === 'jpeg') {
        if (sheetEl) await exportElementAsImage(sheetEl, kind, baseName);
        return;
      }

      if (reportType === 'custom_forms' && activeCustomForm) {
        const htmlNow = customEditorRef.current?.innerHTML ?? activeCustomForm.htmlContent;
        if (kind === 'docx') {
          await exportCustomFormToDocx({
            title: activeCustomForm.name,
            htmlContent: htmlNow,
            backgroundImageUrl: activeCustomForm.backgroundImageUrl,
            orientation,
            direction: isAr ? 'rtl' : 'ltr',
            filename: `${activeCustomForm.name}.docx`,
          });
        } else if (kind === 'doc') {
          downloadWordDocFromHtml(activeCustomForm.name, htmlNow, `${activeCustomForm.name}.doc`, isAr ? 'rtl' : 'ltr');
        } else if (kind === 'xlsx' || kind === 'xls') {
          await exportCustomFormToXlsx({
            title: activeCustomForm.name,
            htmlContent: htmlNow,
            language,
            filename: `${activeCustomForm.name}.xlsx`,
          });
        }
        return;
      }

      if (kind === 'xlsx') {
        await exportObservationsXlsx(filtered, disciplines, project, language);
      } else if (kind === 'xls') {
        exportToRichExcel(filtered, disciplines, project, `${baseName}.xls`, language);
      } else if (kind === 'docx') {
        await exportObservationsToDocx(filtered, disciplines, project, language);
      } else if (kind === 'doc') {
        exportObservationsToWordDoc(filtered, disciplines, project, language);
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-800 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <input
        ref={formUploadInputRef}
        type="file"
        accept=".docx,.xlsx,.xls,.csv,.html,.htm,.txt,.png,.jpg,.jpeg,.webp"
        onChange={handleImportCustomForm}
        className="hidden"
      />

      <WorkspaceSubBar
        onBack={onBack}
        language={language}
        tabs={[
          { id: 'punch_list', label: isAr ? '1. سجل الحصر' : '1. Punch List', count: filtered.length },
          { id: 'son_cards', label: isAr ? '2. إخطارات الصور' : '2. Photo Notices' },
          { id: 'executive', label: isAr ? '3. ملخص التخصصات' : '3. Disciplines' },
          { id: 'zones', label: isAr ? '4. توزيع المناطق' : '4. Zones' },
          { id: 'open_followup', label: isAr ? '5. القائمة للمتابعة' : '5. Pending', count: pendingObservations.length },
          { id: 'custom_forms', label: isAr ? '6. فورمز مخصصة' : '6. Custom Forms', count: customForms.length },
        ]}
        activeTabId={reportType}
        onSelectTab={(id) => setReportType(id as ReportViewTabId)}
        endControls={
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Live Zoom Control */}
            <div className="hidden xl:flex items-center gap-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(65, z - 10))}
                className="p-0.5 hover:text-[#D66926] cursor-pointer"
                title={isAr ? 'تصغير المعاينة' : 'Zoom out'}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-code tabular-nums text-[11px] font-semibold w-9 text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(125, z + 10))}
                className="p-0.5 hover:text-[#D66926] cursor-pointer"
                title={isAr ? 'تكبير المعاينة' : 'Zoom in'}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  setShowExportMenu((p) => {
                    if (!p) broadcastCloseOtherDropdowns('reports-export');
                    return !p;
                  })
                }
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-[#D66926]" />
                <span>{isExporting ? (isAr ? 'جاري التصدير…' : 'Exporting…') : isAr ? 'تصدير المستند' : 'Export'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
              {showExportMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-1.5 z-50 text-xs space-y-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void runSheetExport('pdf')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-400 cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4" />
                    <span>{isAr ? 'تصدير PDF جاهز للطباعة (.pdf)' : 'Print-Ready PDF (.pdf)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSheetExport('docx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word احترافي قابل للتعديل (.docx)' : 'Editable Word (.docx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSheetExport('doc')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-600 dark:text-blue-300 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'Word سريع (.doc)' : 'Quick Word (.doc)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSheetExport('xlsx')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{isAr ? 'Excel احترافي بالصور (.xlsx)' : 'Styled Excel (.xlsx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void runSheetExport('xls')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-300 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>{isAr ? 'إكسيل منسق (.xls)' : 'Rich Excel (.xls)'}</span>
                  </button>
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <div className="grid grid-cols-2 gap-1 px-1">
                    <button
                      type="button"
                      onClick={() => void runSheetExport('png')}
                      className="px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void runSheetExport('jpeg')}
                      className="px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      <span>JPG</span>
                    </button>
                  </div>
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={() => void runSheetExport('print')}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#D66926]" />
                    <span>{isAr ? 'طباعة الورقة الحالية' : 'Print Current Sheet'}</span>
                  </button>
                </div>
              )}
            </div>

            <ShareReportButton
              reportType={reportType}
              projectName={isAr ? project.projectNameAr : project.projectNameEn}
              observations={filtered}
              language={language}
            />

            <button
              type="button"
              onClick={() => setIsScheduleOpen(true)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={isAr ? 'جدولة إرسال التقرير تلقائياً' : 'Schedule Automated Report'}
            >
              <CalendarClock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden md:inline">{isAr ? 'جدولة' : 'Schedule'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onTriggerPrint({
                  disciplineId: filterDiscipline,
                  status: filterStatus,
                  dateFrom: dateFrom || undefined,
                  dateTo: dateTo || undefined,
                })
              }
              className="h-8 px-3 rounded-lg gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors btn-press cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isAr ? `الطباعة الشاملة (${filtered.length})` : `Master Print (${filtered.length})`}</span>
            </button>
          </div>
        }
        secondaryRow={
          <div className="w-full flex flex-wrap items-center gap-2 text-xs">
            <select
              value={filterDiscipline}
              onChange={(e) => setFilterDiscipline(e.target.value)}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D66926]"
            >
              <option value="all">{isAr ? `كافة التخصصات (${disciplines.length})` : `All Disciplines (${disciplines.length})`}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D66926]"
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
              <option value="in_progress">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
              <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
              <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
              <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
              <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
              <option value="distributed">{isAr ? 'تم التوزيع' : 'Distributed'}</option>
            </select>

            <select
              value={filterZone}
              onChange={(e) => setFilterZone(e.target.value)}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D66926]"
            >
              <option value="all">{isAr ? `كافة المواقع (${zones.length})` : `All Zones (${zones.length})`}</option>
              {zones.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>

            <div className="h-7 flex items-center gap-1 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-transparent font-code text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-transparent font-code text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
              />
            </div>

            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as 'a4' | 'a3')}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2 font-medium text-slate-700 dark:text-slate-200"
              title={isAr ? 'مقاس الورق' : 'Paper Size'}
            >
              <option value="a4">A4</option>
              <option value="a3">A3</option>
            </select>

            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2 font-medium text-slate-700 dark:text-slate-200"
              title={isAr ? 'اتجاه الصفحة' : 'Orientation'}
            >
              <option value="portrait">{isAr ? 'رأسي' : 'Portrait'}</option>
              <option value="landscape">{isAr ? 'أفقي' : 'Landscape'}</option>
            </select>

            <select
              value={fontPt}
              onChange={(e) => setFontPt(Number(e.target.value))}
              className="h-7 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2 font-code text-[11px] text-slate-700 dark:text-slate-200"
              title={isAr ? 'حجم الخط' : 'Font Size'}
            >
              {[9, 10, 11, 12].map((pt) => (
                <option key={pt} value={pt}>{pt}pt</option>
              ))}
            </select>

            <label className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1623] flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includeCoverBlock}
                onChange={(e) => setIncludeCoverBlock(e.target.checked)}
                className="accent-[#D66926]"
              />
              <span>{isAr ? 'غلاف تنفيذي' : 'Cover Header'}</span>
            </label>

            <label className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1623] flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={framelessPhotos}
                onChange={(e) => setFramelessPhotos(e.target.checked)}
                className="accent-[#D66926]"
              />
              <span>{isAr ? 'صور بدون إطار' : 'Frameless Photos'}</span>
            </label>

            <div className="relative ms-auto" ref={columnsMenuRef}>
              <button
                type="button"
                onClick={() =>
                  setShowColumnsMenu((p) => {
                    if (!p) broadcastCloseOtherDropdowns('reports-cols');
                    return !p;
                  })
                }
                className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1623] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Columns3 className="w-3.5 h-3.5 text-[#D66926]" />
                <span>{isAr ? 'الأعمدة' : 'Columns'}</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              {showColumnsMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-48 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-2 z-50 space-y-1 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  {(
                    [
                      { key: 'photos', active: showPhotos, label: isAr ? 'الصور' : 'Photos' },
                      { key: 'discipline', active: showDiscipline, label: isAr ? 'التخصص' : 'Discipline' },
                      { key: 'subDiscipline', active: showSubDiscipline, label: isAr ? 'نوع البند' : 'Sub-Discipline' },
                      { key: 'createdAt', active: showCreatedAt, label: isAr ? 'تاريخ الرصد' : 'Created Date' },
                      { key: 'closedAt', active: showClosedAt, label: isAr ? 'تاريخ الإغلاق' : 'Closed Date' },
                    ] as const
                  ).map((col) => (
                    <label
                      key={col.key}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer font-medium text-slate-700 dark:text-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={col.active}
                        onChange={() => toggleCol(col.key)}
                        className="accent-[#D66926]"
                      />
                      <span>{col.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        }
      />

      {reportNotice && (
        <div className="mx-6 mt-3 px-3.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{reportNotice}</span>
        </div>
      )}

      {/* Drafting Backdrop + Centered White Official Report Sheet */}
      <div className="flex-1 overflow-y-auto bg-[#f4f6f9] dark:bg-[#090D16] p-4 sm:p-6 space-y-4 print:bg-white print:p-0">
        {reportType !== 'custom_forms' ? (
          <div className="max-w-[1440px] mx-auto no-print">
            <ReportTemplatePicker
              selected={selectedTemplateId}
              onChange={handleTemplatePick}
              language={language}
            />
          </div>
        ) : (
          <div className="max-w-[1180px] mx-auto bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => formUploadInputRef.current?.click()}
                  className="h-8 px-3 rounded-lg gem-accent-bg text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer btn-press"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استيراد فورم (Word / Excel / HTML / صورة)' : 'Import Form (.docx / .xlsx / .html / Image)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateBlankCustomForm}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-[#D66926]" />
                  <span>{isAr ? 'نموذج جديد' : 'Blank Form'}</span>
                </button>
                {activeCustomForm && (
                  <button
                    type="button"
                    onClick={handleAppendObservationsToCustomForm}
                    className="h-8 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? `إدراج الملاحظات (${Math.min(40, filtered.length)}) داخل الفورم` : `Insert Snags (${Math.min(40, filtered.length)})`}</span>
                  </button>
                )}
              </div>

              {activeCustomForm?.backgroundImageUrl && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>{isAr ? 'وضوح خلفية النموذج:' : 'Form Background Opacity:'}</span>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={customBgOpacity}
                    onChange={(e) => setCustomBgOpacity(Number(e.target.value))}
                    className="w-24 accent-[#D66926]"
                  />
                  <span className="font-code tabular-nums">{customBgOpacity}%</span>
                </label>
              )}
            </div>

            {customForms.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                {customForms.map((tpl) => {
                  const isActive = tpl.id === activeCustomFormId;
                  return (
                    <div
                      key={tpl.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                        isActive
                          ? 'border-[#D66926] bg-amber-50/70 dark:bg-amber-950/30 text-slate-900 dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveCustomFormId(tpl.id)}
                        className="cursor-pointer truncate max-w-[180px]"
                      >
                        {tpl.name}
                      </button>
                      <span className="text-[10px] font-code uppercase opacity-70">{tpl.kind}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const remaining = customForms.filter((x) => x.id !== tpl.id);
                          persistCustomForms(remaining);
                          if (activeCustomFormId === tpl.id) {
                            setActiveCustomFormId(remaining[0]?.id || null);
                          }
                        }}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                        title={isAr ? 'حذف النموذج' : 'Delete template'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <style>{`@media print { @page { size: ${paperSize.toUpperCase()} ${orientation}; margin: 10mm; } }`}</style>

        <div
          id="reports-official-document-sheet"
          style={{
            fontSize: `${fontPt}pt`,
            transform: zoomPercent !== 100 ? `scale(${zoomPercent / 100})` : undefined,
            transformOrigin: 'top center',
          }}
          className={`bg-white text-slate-900 border border-slate-200 rounded-xl shadow-[var(--shadow-card)] ${
            orientation === 'landscape' ? 'max-w-[1440px]' : 'max-w-[1180px]'
          } mx-auto p-6 space-y-6 print:border-none print:shadow-none print:p-0 print:transform-none`}
        >
          {/* Optional Executive Cover Header */}
          {includeCoverBlock && (
            <div className="border-2 border-slate-900 rounded-lg p-6 text-center space-y-2 bg-slate-50/60 break-inside-avoid">
              <div className="text-xs font-code uppercase tracking-widest text-[#D66926] font-bold">
                GRAND EGYPTIAN MUSEUM — QUALITY & SITE MANAGEMENT
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                {isAr ? project.projectNameAr : project.projectNameEn}
              </h1>
              <p className="text-sm font-semibold text-blue-800">{getReportSubtitle()}</p>
              <div className="grid grid-cols-4 gap-3 pt-4 max-w-2xl mx-auto text-xs">
                <div className="p-2 rounded border border-slate-200 bg-white">
                  <div className="text-[10px] text-slate-500">{isAr ? 'الإجمالي' : 'Total'}</div>
                  <div className="text-base font-bold font-code tabular-nums">{filtered.length}</div>
                </div>
                <div className="p-2 rounded border border-slate-200 bg-white">
                  <div className="text-[10px] text-slate-500">{isAr ? 'مفتوحة' : 'Open'}</div>
                  <div className="text-base font-bold font-code tabular-nums text-rose-600">{openCount}</div>
                </div>
                <div className="p-2 rounded border border-slate-200 bg-white">
                  <div className="text-[10px] text-slate-500">{isAr ? 'متأخرة SLA' : 'Overdue'}</div>
                  <div className="text-base font-bold font-code tabular-nums text-amber-600">{overdueCount}</div>
                </div>
                <div className="p-2 rounded border border-slate-200 bg-white">
                  <div className="text-[10px] text-slate-500">{isAr ? 'نسبة الإغلاق' : 'Closure %'}</div>
                  <div className="text-base font-bold font-code tabular-nums text-emerald-700">{resolutionRate}%</div>
                </div>
              </div>
            </div>
          )}

          {/* Official Header: Physical Left GEM, Physical Right Hill-EHAF */}
          <div className="border-b-2 border-slate-900 pb-4">
            <div className="flex items-center justify-between gap-4" dir="ltr">
              <img
                src="/assets/aistudio/gem_official_logo.jpg"
                alt={isAr ? 'المتحف المصري الكبير' : 'Grand Egyptian Museum'}
                className="h-12 sm:h-14 w-auto object-contain"
              />

              <div className="text-center">
                <span className="text-base font-semibold text-slate-900 block">
                  {isAr ? 'إدارة تنفيذ مشروع المتحف المصري الكبير' : 'GEM Construction Management'}
                </span>
                <span className="text-xs font-semibold text-blue-700 block mt-0.5">
                  {getReportSubtitle()}
                </span>
                <span className="text-[10px] text-slate-500 font-code">
                  {isAr ? 'رقم اللوحة:' : 'Drawing No.:'} {project.drawingNumber}
                </span>
              </div>

              <img
                src="/assets/aistudio/hill_ehaf_official_logo.jpg"
                alt={isAr ? 'هيل إنترناشونال - إيهاب' : 'Hill International - EHAF'}
                className="h-10 sm:h-12 w-auto object-contain"
              />
            </div>

            <div className="mt-4 pt-2 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600 bg-slate-50 p-2 rounded">
              <div><strong>{isAr ? 'تاريخ التقرير:' : 'Report Date:'}</strong> <span className="font-code">{new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}</span></div>
              <div><strong>{isAr ? 'إجمالي البنود:' : 'Total Items:'}</strong> <span className="font-code tabular-nums">{filtered.length}</span></div>
              <div><strong>{isAr ? 'مغلقة ومعتمدة:' : 'Closed:'}</strong> <span className="font-code tabular-nums">{closedCount} ({resolutionRate}%)</span></div>
              <div><strong>{isAr ? 'الاستشاري المشرف:' : 'Consultant:'}</strong> {isAr ? 'المكتب الاستشاري إيهاب' : 'EHAF Consulting Engineers'}</div>
            </div>
          </div>

          {/* Report Type 1: Punch List Register */}
          {reportType === 'punch_list' && (
            <div className="overflow-x-auto">
              <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
                <thead className="bg-slate-900 text-white text-[11px] font-semibold">
                  <tr>
                    <th className="p-2 border border-slate-300 text-center w-10">{isAr ? 'م' : '#'}</th>
                    <th className="p-2 border border-slate-300">{isAr ? 'الرقم التسلسلي' : 'Serial ID'}</th>
                    {showDiscipline && <th className="p-2 border border-slate-300">{isAr ? 'التخصص' : 'Discipline'}</th>}
                    {showSubDiscipline && <th className="p-2 border border-slate-300">{isAr ? 'نوع البند' : 'Sub-Discipline'}</th>}
                    <th className="p-2 border border-slate-300">{isAr ? 'الموقع' : 'Zone'}</th>
                    <th className="p-2 border border-slate-300">{isAr ? 'الوصف الفني للملاحظة' : 'Observation Description'}</th>
                    {showPhotos && <th className="p-2 border border-slate-300 text-center">{isAr ? 'الصور' : 'Photos'}</th>}
                    <th className="p-2 border border-slate-300 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                    {showCreatedAt && <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الرصد' : 'Created'}</th>}
                    {showClosedAt && <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((obs, idx) => {
                    const disc = discMap.get(obs.disciplineId);
                    const statusInfo = getStatusLabel(obs.status);
                    const photosList = selectObservationPhotosForPrint(obs.photos, 'first');
                    const thumbSrc = (photosList[0]?.markedUpUrl || photosList[0]?.annotatedUrl || photosList[0]?.originalUrl || '').trim();

                    return (
                      <tr
                        key={obs.id}
                        onClick={() => onSelectObservation(obs)}
                        className="hover:bg-slate-50 cursor-pointer break-inside-avoid"
                      >
                        <td className="p-2 font-code font-semibold text-slate-600 border border-slate-200 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="p-2 font-code font-semibold text-slate-900 border border-slate-200 whitespace-nowrap">
                          {obs.serialNumber}
                        </td>
                        {showDiscipline && (
                          <td className="p-2 border border-slate-200 whitespace-nowrap font-medium">
                            {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}
                          </td>
                        )}
                        {showSubDiscipline && (
                          <td className="p-2 border border-slate-200 whitespace-nowrap text-slate-700 font-medium">
                            {obs.subDiscipline || '-'}
                          </td>
                        )}
                        <td className="p-2 border border-slate-200 text-slate-600 whitespace-nowrap">
                          {obs.locationZone}
                        </td>
                        <td className="p-2 border border-slate-200">
                          <div className="font-semibold text-slate-900">{obs.title}</div>
                          {obs.description && <div className="text-[11px] text-slate-600 mt-0.5">{obs.description}</div>}
                        </td>
                        {showPhotos && (
                          <td className="p-2 border border-slate-200 text-center">
                            {thumbSrc ? (
                              <img
                                src={thumbSrc}
                                alt=""
                                className={`w-16 h-12 object-contain mx-auto ${
                                  framelessPhotos ? '' : 'rounded border border-slate-200 bg-white'
                                }`}
                              />
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        )}
                        <td className="p-2 border border-slate-200 whitespace-nowrap text-center">
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${statusInfo.color}`}>
                            <span className={`w-2 h-2 rounded-full ${statusInfo.pillBg}`} />
                            {isAr ? statusInfo.textAr : statusInfo.textEn}
                          </span>
                        </td>
                        {showCreatedAt && (
                          <td className="p-2 border border-slate-200 font-code text-[11px] text-slate-500 whitespace-nowrap text-center">
                            {obs.createdAt || '-'}
                          </td>
                        )}
                        {showClosedAt && (
                          <td className="p-2 border border-slate-200 font-code text-[11px] text-emerald-700 font-semibold whitespace-nowrap text-center">
                            {obs.closedAt || '-'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Report Type 2: Photo Observation Notices */}
          {reportType === 'son_cards' && (
            <div className="space-y-5">
              {filtered.map((obs, cardIdx) => {
                const disc = discMap.get(obs.disciplineId);
                const statusInfo = getStatusLabel(obs.status);

                return (
                  <div key={obs.id} className="border border-slate-300 rounded-lg p-4 bg-slate-50/50 space-y-3 break-inside-avoid">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-code font-semibold text-xs bg-slate-900 text-white px-2 py-0.5 rounded">
                          #{cardIdx + 1}
                        </span>
                        <span className="font-code font-semibold text-xs bg-[#D66926] text-white px-2.5 py-0.5 rounded">
                          {obs.serialNumber}
                        </span>
                        <span className="font-semibold text-sm text-slate-900">
                          {obs.title}
                        </span>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusInfo.color}`}>
                        <span className={`w-2 h-2 rounded-full ${statusInfo.pillBg}`} />
                        {isAr ? statusInfo.textAr : statusInfo.textEn}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs bg-white p-2.5 rounded border border-slate-200">
                      {showDiscipline && (
                        <div><strong>{isAr ? 'التخصص:' : 'Discipline:'}</strong> {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</div>
                      )}
                      {showSubDiscipline && (
                        <div><strong>{isAr ? 'نوع البند:' : 'Sub-Discipline:'}</strong> {obs.subDiscipline || '-'}</div>
                      )}
                      <div><strong>{isAr ? 'الموقع:' : 'Zone:'}</strong> {obs.locationZone}</div>
                      {showCreatedAt && (
                        <div><strong>{isAr ? 'تاريخ الرصد:' : 'Created:'}</strong> {obs.createdAt || '-'}</div>
                      )}
                      {showClosedAt && (
                        <div><strong>{isAr ? 'تاريخ الإغلاق:' : 'Closed:'}</strong> {obs.closedAt || '-'}</div>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 bg-white p-3 rounded border border-slate-200 leading-relaxed">
                      <strong>{isAr ? 'الوصف الفني:' : 'Description:'}</strong> {obs.description}
                    </p>

                    {showPhotos && obs.photos && obs.photos.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {obs.photos.map((p, idx) => {
                          const pSrc = (p.markedUpUrl || p.annotatedUrl || p.originalUrl || '').trim();
                          return (
                            <div
                              key={p.id || idx}
                              className={`text-center ${
                                framelessPhotos ? 'bg-transparent border-0 p-0' : 'border border-slate-200 rounded bg-white p-2'
                              }`}
                            >
                              {pSrc ? (
                                <img
                                  src={pSrc}
                                  alt=""
                                  className={`max-h-56 mx-auto object-contain mb-1 ${framelessPhotos ? '' : 'rounded'}`}
                                />
                              ) : null}
                              {p.caption && (
                                <span className="text-[11px] font-medium text-slate-700 block">
                                  {isAr ? `صورة #${idx + 1}: ` : `Photo #${idx + 1}: `}{p.caption}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Report Type 3: Discipline KPIs Summary + Chronological Trend */}
          {reportType === 'executive' && (
            <div className="space-y-5">
              <div className="no-print">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  {isAr ? 'مؤشر تطور الملاحظات المفتوحة والمغلقة زمنياً' : 'Open vs Closed Observations Trend'}
                </div>
                <TrendChart data={trendData} language={language} />
              </div>

              <div className="overflow-x-auto">
                <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
                  <thead className="bg-slate-900 text-white text-[11px] font-semibold">
                    <tr>
                      <th className="p-2.5 border border-slate-300 text-center w-10">{isAr ? 'م' : '#'}</th>
                      <th className="p-2.5 border border-slate-300">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الكود' : 'Code'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الإجمالي' : 'Total'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مفتوحة' : 'Open'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'قيد المعالجة' : 'In Progress'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'تم التحقق' : 'Verified'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مغلقة' : 'Closed'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'نسبة الإغلاق' : 'Closure Rate'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {disciplineKPIs.map((row, idx) => (
                      <tr key={row.discipline.id} className="hover:bg-slate-50">
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="p-2.5 border border-slate-200 font-semibold text-slate-900">
                          {isAr ? row.discipline.nameAr : row.discipline.nameEn}
                        </td>
                        <td className="p-2.5 border border-slate-200 text-center font-code font-semibold">
                          {row.discipline.code}
                        </td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums font-semibold">{row.total}</td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-red-600 font-semibold">{row.open}</td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-amber-600 font-semibold">{row.inProgress}</td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-blue-600 font-semibold">{row.verified}</td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-emerald-700 font-semibold">{row.closed}</td>
                        <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums font-semibold">{row.rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Report Type 4: Zones Breakdown */}
          {reportType === 'zones' && (
            <div className="overflow-x-auto">
              <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
                <thead className="bg-slate-900 text-white text-[11px] font-semibold">
                  <tr>
                    <th className="p-2.5 border border-slate-300 text-center w-10">{isAr ? 'م' : '#'}</th>
                    <th className="p-2.5 border border-slate-300">{isAr ? 'المنطقة / الموقع' : 'Location Zone'}</th>
                    <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الإجمالي' : 'Total'}</th>
                    <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مفتوحة' : 'Open'}</th>
                    <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'قيد المعالجة' : 'In Progress'}</th>
                    <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مغلقة' : 'Closed'}</th>
                    <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'نسبة الإغلاق' : 'Closure Rate'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {zoneKPIs.map((row, idx) => (
                    <tr key={row.zone} className="hover:bg-slate-50">
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="p-2.5 border border-slate-200 font-semibold text-slate-900">{row.zone}</td>
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums font-semibold">{row.total}</td>
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-red-600 font-semibold">{row.open}</td>
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-amber-600 font-semibold">{row.inProgress}</td>
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums text-emerald-700 font-semibold">{row.closed}</td>
                      <td className="p-2.5 border border-slate-200 text-center font-code tabular-nums font-semibold">{row.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Report Type 5: Pending / Open Follow-up */}
          {reportType === 'open_followup' && (
            <div className="overflow-x-auto">
              {pendingObservations.length === 0 ? (
                <div className="p-8 text-center text-slate-500 font-semibold text-xs">
                  {isAr ? 'تم إغلاق كافة الملاحظات المحددة بالكامل' : 'All filtered observations have been closed'}
                </div>
              ) : (
                <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
                  <thead className="bg-slate-900 text-white text-[11px] font-semibold">
                    <tr>
                      <th className="p-2 border border-slate-300 text-center w-10">{isAr ? 'م' : '#'}</th>
                      <th className="p-2 border border-slate-300">{isAr ? 'الرقم التسلسلي' : 'Serial ID'}</th>
                      {showDiscipline && <th className="p-2 border border-slate-300">{isAr ? 'التخصص' : 'Discipline'}</th>}
                      {showSubDiscipline && <th className="p-2 border border-slate-300">{isAr ? 'نوع البند' : 'Sub-Discipline'}</th>}
                      <th className="p-2 border border-slate-300">{isAr ? 'الموقع' : 'Zone'}</th>
                      <th className="p-2 border border-slate-300">{isAr ? 'الملاحظة والوصف' : 'Observation'}</th>
                      <th className="p-2 border border-slate-300 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                      {showCreatedAt && <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الرصد' : 'Created'}</th>}
                      {showClosedAt && <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pendingObservations.map((obs, idx) => {
                      const disc = discMap.get(obs.disciplineId);
                      const statusInfo = getStatusLabel(obs.status);
                      return (
                        <tr
                          key={obs.id}
                          onClick={() => onSelectObservation(obs)}
                          className="hover:bg-slate-50 cursor-pointer break-inside-avoid"
                        >
                          <td className="p-2 border border-slate-200 text-center font-code tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="p-2 border border-slate-200 font-code font-semibold">{obs.serialNumber}</td>
                          {showDiscipline && (
                            <td className="p-2 border border-slate-200 font-medium">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                          )}
                          {showSubDiscipline && (
                            <td className="p-2 border border-slate-200 font-medium text-slate-700">{obs.subDiscipline || '-'}</td>
                          )}
                          <td className="p-2 border border-slate-200">{obs.locationZone}</td>
                          <td className="p-2 border border-slate-200">
                            <div className="font-semibold text-slate-900">{obs.title}</div>
                            {obs.description && <div className="text-[11px] text-slate-600">{obs.description}</div>}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${statusInfo.color}`}>
                              <span className={`w-2 h-2 rounded-full ${statusInfo.pillBg}`} />
                              {isAr ? statusInfo.textAr : statusInfo.textEn}
                            </span>
                          </td>
                          {showCreatedAt && <td className="p-2 border border-slate-200 font-code text-center">{obs.createdAt || '-'}</td>}
                          {showClosedAt && <td className="p-2 border border-slate-200 font-code text-center text-emerald-700 font-semibold">{obs.closedAt || '-'}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Report Type 6: Custom Imported Form Editor & Live Print Sheet */}
          {reportType === 'custom_forms' && (
            <div className="relative min-h-[540px]">
              {!activeCustomForm ? (
                <div className="py-16 text-center space-y-3 border border-dashed border-slate-300 rounded-xl bg-slate-50/70">
                  <p className="text-sm font-semibold text-slate-700">
                    {isAr
                      ? 'استورد أي فورم أو نموذج خاص بك (Word .docx / Excel .xlsx / HTML / صورة) واشتغل عليه مباشرة'
                      : 'Import any custom form (.docx / .xlsx / .html / image) and continue editing directly'}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => formUploadInputRef.current?.click()}
                      className="h-9 px-4 rounded-lg gem-accent-bg text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{isAr ? 'استيراد فورم الآن' : 'Import Form Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateBlankCustomForm}
                      className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4" />
                      <span>{isAr ? 'إنشاء نموذج فارغ' : 'New Blank Form'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative rounded-lg border border-slate-200 p-4 overflow-hidden">
                  {activeCustomForm.backgroundImageUrl && (
                    <img
                      src={activeCustomForm.backgroundImageUrl}
                      alt={activeCustomForm.name}
                      style={{ opacity: customBgOpacity / 100 }}
                      className="w-full max-h-[820px] object-contain mx-auto mb-3 pointer-events-none select-none"
                    />
                  )}
                  <div
                    ref={customEditorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => updateActiveCustomFormHtml(e.currentTarget.innerHTML)}
                    className="relative z-10 min-h-[380px] text-xs leading-relaxed text-slate-900 focus:outline-none [&_h2]:text-base [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mb-2 [&_p]:mb-1.5 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ScheduleReportModal
        open={isScheduleModalOpen}
        onClose={() => setIsScheduleOpen(false)}
        reportType={reportType}
        language={language}
        projectStats={{
          projectName: isAr ? project.projectNameAr : project.projectNameEn,
          totalCount: observations.length,
          openCount: observations.filter((o) => o.status !== 'closed').length,
          closedCount: observations.filter((o) => o.status === 'closed').length,
        }}
      />
    </div>
  );
};
