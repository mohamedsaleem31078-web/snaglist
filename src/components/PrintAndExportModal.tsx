import React, { useRef, useState } from 'react';
import { X, Printer, FileSpreadsheet, FileText, Copy, Image as ImageIcon, ShieldCheck, CheckCircle2, Clock, Loader2, AlertCircle, Download } from 'lucide-react';
import { Discipline, Observation, PhotoGridCount, PrintSettings, ProjectMetadata } from '../types';
import { getStatusLabel, exportObservationsToWordDoc, selectObservationPhotosForPrint } from '../utils/helpers';
import { exportPrintSheetImage, getPhotoGridCssClass } from '../utils/printEngine';
import { exportElementAsImage, exportElementAsPdf } from '../utils/universalExporter';
import { exportObservationsToDocx } from '../utils/wordExportV6';
import { migrateObservationState } from '../domain/domainState';
import { filterObservations, partitionObservations, type ObservationGroupBy } from '../utils/observationFilters';
import { isObservationOverdue } from '../utils/slaTracker';

export type ExportJobStatus = 'idle' | 'Queued' | 'Running' | 'Ready' | 'Failed';
export type ExportTargetFormat = 'PDF' | 'CSV' | 'XLSX' | 'Word';

interface PrintAndExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  printSettings: PrintSettings;
  onUpdatePrintSettings: (settings: Partial<PrintSettings>) => void;
  onExecutePrint: () => void;
  onExportCSV: () => Promise<void> | void;
  onExportJSON: () => void;
  onExportPlanImage: () => void;
  singleObservation?: Observation | null;
  onClearSingleObservation?: () => void;
  currentUserName?: string;
}

export const PrintAndExportModal: React.FC<PrintAndExportModalProps> = ({
  isOpen,
  onClose,
  project,
  observations,
  disciplines,
  printSettings,
  onUpdatePrintSettings,
  onExecutePrint,
  onExportCSV,
  singleObservation,
  onClearSingleObservation,
  currentUserName = 'Lead Consultant Engineer',
}) => {
  const [copied, setCopied] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportTargetFormat>('PDF');
  const [exportJobStatus, setExportJobStatus] = useState<ExportJobStatus>('idle');
  const [exportJobError, setExportJobError] = useState<string | null>(null);
  const paperPreviewRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const isAr = printSettings.language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));

  const isSingle = Boolean(singleObservation) || printSettings.reportType === 'single_notice';
  const isSummary = !singleObservation && printSettings.reportType === 'summary_report';
  const isPlanSheet = !singleObservation && printSettings.reportType === 'plan_sheet';

  const photoMode = printSettings.photoMode || 'first';
  const photoGrid = printSettings.photoGridCount || 2;
  const fontPt = printSettings.fontSizePt || 10;
  const fitScale = printSettings.fitScalePercent || 100;
  const fitToPage = printSettings.fitToPage !== false;
  const showBorders = printSettings.showBorders !== false;
  const showRowNumbers = printSettings.showRowNumbers !== false;
  const margins = printSettings.marginsMm || { top: 10, right: 10, bottom: 10, left: 10 };
  const includeDrafts = printSettings.includeDrafts !== false;
  const includeUnpublished = printSettings.includeUnpublished !== false;

  const colVis = printSettings.columnVisibility;
  const showDiscCol = colVis?.discipline !== false;
  const showSubDiscCol = colVis?.subDiscipline !== false;
  const showPhotosCol = printSettings.includePhotos && colVis?.photos !== false;
  const showCreatedCol = colVis?.createdAt !== false;
  const showClosedCol = colVis?.closedAt !== false;

  const groupBy: ObservationGroupBy = printSettings.groupBy || 'none';
  const onlyOverdue = Boolean(printSettings.onlyOverdue || printSettings.selectedStatus === 'overdue');

  const activeObservations = singleObservation
    ? [singleObservation]
    : filterObservations(observations, {
        disciplineId: printSettings.selectedDisciplineId,
        status: printSettings.selectedStatus,
        onlyOverdue,
        dateFrom: printSettings.dateFrom,
        dateTo: printSettings.dateTo,
        includeDrafts,
        includeUnpublished,
      });

  const activePartitions = partitionObservations(activeObservations, groupBy, disciplines, printSettings.language).filter(
    (g) => g.items.length > 0
  );
  const punchColSpan = 5 + (showDiscCol ? 1 : 0) + (showSubDiscCol ? 1 : 0) + (showPhotosCol ? 1 : 0) + (showCreatedCol ? 1 : 0) + (showClosedCol ? 1 : 0);

  const maxRevision = activeObservations.reduce(
    (max, o) => Math.max(max, o.revision ?? o.state?.revision ?? 1),
    1
  );

  const runTrackedExport = async (fmt: ExportTargetFormat, task: () => Promise<void> | void) => {
    setExportFormat(fmt);
    setExportJobError(null);
    setExportJobStatus('Queued');
    await new Promise((r) => setTimeout(r, 60));
    setExportJobStatus('Running');
    try {
      await task();
      setExportJobStatus('Ready');
    } catch (err: any) {
      setExportJobError(err?.message || 'Export failed');
      setExportJobStatus('Failed');
    }
  };

  const handleDownloadPlainCsv = () => {
    const headers = ['Serial', 'Discipline', 'Zone', 'Title', 'Description', 'Status', 'WorkState', 'Revision', 'CreatedAt'];
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = activeObservations.map((o) => {
      const m = migrateObservationState(o);
      return [
        o.serialNumber,
        discMap.get(o.disciplineId)?.[isAr ? 'nameAr' : 'nameEn'] || o.disciplineId,
        o.locationZone,
        o.title,
        o.description || '',
        o.status,
        m.state?.workState || 'draft',
        m.revision ?? 1,
        o.createdAt,
      ].map(escapeCell).join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GEM-Observations-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const closedCount = activeObservations.filter((o) => o.status === 'closed').length;
  const inProgressCount = activeObservations.filter((o) => o.status === 'in_progress').length;
  const openCount = activeObservations.filter((o) => o.status === 'open').length;

  const disciplineSummary = disciplines
    .map((d) => {
      const items = activeObservations.filter((o) => o.disciplineId === d.id);
      const closed = items.filter((o) => o.status === 'closed').length;
      return {
        discipline: d,
        total: items.length,
        open: items.filter((o) => o.status === 'open').length,
        inProgress: items.filter((o) => o.status === 'in_progress').length,
        closed,
        rate: items.length > 0 ? Math.round((closed / items.length) * 100) : 0,
      };
    })
    .filter((row) => row.total > 0);

  const getPaperTitle = () => {
    if (isSingle) return isAr ? 'إخطار ملاحظة موقع رسمي' : 'SITE OBSERVATION NOTICE';
    if (isSummary) return isAr ? 'التقرير الإحصائي الملخص لملاحظات الموقع' : 'EXECUTIVE SITE OBSERVATIONS SUMMARY';
    if (isPlanSheet) return isAr ? 'المخطط الهندسي المعتمد لمواقع الملاحظات' : 'SITE PLAN OBSERVATION LOCATION SHEET';
    return isAr ? 'سجل حصر الملاحظات والاستلامات الميدانية' : 'OFFICIAL SITE OBSERVATION PUNCH LIST';
  };

  const handleCopySummary = () => {
    const text = isAr
      ? `مشروع: ${project.projectNameAr} (${project.drawingNumber})\nإجمالي الملاحظات: ${activeObservations.length}\nمفتوحة وقيد المعالجة: ${activeObservations.filter((o) => o.status !== 'closed').length}\nمغلقة ومعتمدة: ${closedCount}\nتاريخ التقرير: ${new Date().toLocaleDateString('ar-EG')}`
      : `Project: ${project.projectNameEn} (${project.drawingNumber})\nTotal Observations: ${activeObservations.length}\nOpen / In Progress: ${activeObservations.filter((o) => o.status !== 'closed').length}\nClosed: ${closedCount}\nDate: ${new Date().toLocaleDateString('en-US')}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-6xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[95vh] flex flex-col font-sans">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                <span>{isAr ? 'محرك الطباعة العالمي والمعاينة الرسمية' : 'Global Print Engine & Official Preview'}</span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-code tabular-nums">
                  {printSettings.paperSize.toUpperCase()} · {printSettings.orientation === 'portrait' ? (isAr ? 'رأسي' : 'Portrait') : (isAr ? 'أفقي' : 'Landscape')} · {fitScale}%
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'تحكم كامل بالهوامش والخطوط وشبكة الصور والمقاس — معاينة خالية من أي أزرار برمجية'
                  : 'Full control over margins, typography, photo grids, and scaling — clean official preview'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
          {/* Paper Preview */}
          <div className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
            <div
              ref={paperPreviewRef}
              className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded-sm p-6 w-full transition-all duration-150 select-none ${
                printSettings.orientation === 'landscape' ? 'max-w-[1000px] min-h-[680px]' : 'max-w-[820px] min-h-[960px]'
              }`}
              style={{ fontSize: `${fontPt}pt`, transform: fitScale !== 100 ? `scale(${fitScale / 100})` : undefined, transformOrigin: 'top center' }}
              dir={isAr ? 'rtl' : 'ltr'}
            >
              {printSettings.includeLogos && (
                <div className="border-2 border-slate-900 p-3 mb-4 rounded-sm">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                    <img
                      src={project.logoUrl || '/assets/aistudio/gem_official_logo.jpg'}
                      alt={isAr ? 'المتحف المصري الكبير' : 'Grand Egyptian Museum'}
                      className="h-10 w-auto object-contain"
                    />
                    <div className="text-center px-3 flex-1">
                      <span className="text-xs font-semibold text-slate-900 block">{getPaperTitle()}</span>
                      <span className="text-[9px] text-slate-600 font-code tabular-nums">
                        {isAr ? 'رقم اللوحة:' : 'Drawing:'} {project.drawingNumber}
                      </span>
                    </div>
                    <div className="text-end text-[9px] font-semibold text-slate-600 min-w-[90px]">
                      <div>{isAr ? project.projectNameAr : project.projectNameEn}</div>
                    </div>
                  </div>

                  {printSettings.includeMetadata && (
                    <div className="grid grid-cols-4 gap-2 text-[9px] bg-slate-100 p-1.5 rounded-sm font-sans text-slate-700">
                      <div><strong>{isAr ? 'المشروع:' : 'Project:'}</strong> {isAr ? project.projectNameAr : project.projectNameEn}</div>
                      <div><strong>{isAr ? 'اللوحة:' : 'Drawing:'}</strong> {project.drawingNumber}</div>
                      <div><strong>{isAr ? 'التاريخ:' : 'Date:'}</strong> {new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}</div>
                      <div><strong>{isAr ? 'إجمالي البنود:' : 'Total Items:'}</strong> {activeObservations.length}</div>
                    </div>
                  )}
                </div>
              )}

              {printSettings.includeSummaryStats && !isSingle && (
                <div className="grid grid-cols-4 gap-2 p-2 bg-slate-50 border border-slate-300 rounded-sm mb-3 text-center text-[10px]">
                  <div>
                    <div className="font-semibold font-code tabular-nums text-slate-900">{activeObservations.length}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'إجمالي الملاحظات' : 'Total Observations'}</div>
                  </div>
                  <div>
                    <div className="font-semibold font-code tabular-nums text-rose-600">{openCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'مفتوحة' : 'Open'}</div>
                  </div>
                  <div>
                    <div className="font-semibold font-code tabular-nums text-blue-600">{inProgressCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'قيد المعالجة' : 'In Progress'}</div>
                  </div>
                  <div>
                    <div className="font-semibold font-code tabular-nums text-emerald-700">{closedCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</div>
                  </div>
                </div>
              )}

              {isSingle ? (
                activeObservations.slice(0, 1).map((obs) => {
                  const disc = discMap.get(obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);
                  const photosToShow = selectObservationPhotosForPrint(obs.photos, photoMode);
                  return (
                    <div key={obs.id} className="border border-slate-800 p-4 rounded-sm space-y-4 mb-4">
                      <div className="flex items-center justify-between border-b border-slate-300 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-code tabular-nums font-semibold px-2.5 py-0.5 bg-slate-900 text-white rounded-sm">{obs.serialNumber}</span>
                          <span className="font-semibold text-xs text-slate-900">{obs.title}</span>
                        </div>
                        <div className="font-semibold text-[11px] text-slate-800">{isAr ? statusInfo.textAr : statusInfo.textEn}</div>
                      </div>
                      <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-[10px] border border-slate-300`}>
                        <tbody>
                          <tr className="border-b border-slate-300">
                            {showDiscCol && (
                              <>
                                <td className="p-2 bg-slate-100 font-semibold w-28 border-e border-slate-300">{isAr ? 'التخصص:' : 'Discipline:'}</td>
                                <td className="p-2 font-semibold border-e border-slate-300">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                              </>
                            )}
                            {showSubDiscCol && (
                              <>
                                <td className="p-2 bg-slate-100 font-semibold w-28 border-e border-slate-300">{isAr ? 'نوع البند:' : 'Sub-Discipline:'}</td>
                                <td className="p-2 font-medium border-e border-slate-300">{obs.subDiscipline || '-'}</td>
                              </>
                            )}
                            <td className="p-2 bg-slate-100 font-semibold w-28 border-e border-slate-300">{isAr ? 'الموقع:' : 'Zone:'}</td>
                            <td className="p-2">{obs.locationZone}</td>
                          </tr>
                          {(showCreatedCol || showClosedCol) && (
                            <tr className="border-b border-slate-300">
                              {showCreatedCol && (
                                <>
                                  <td className="p-2 bg-slate-100 font-semibold border-e border-slate-300">{isAr ? 'تاريخ الرصد:' : 'Created:'}</td>
                                  <td className="p-2 font-code tabular-nums border-e border-slate-300">{obs.createdAt || '-'}</td>
                                </>
                              )}
                              {showClosedCol && (
                                <>
                                  <td className="p-2 bg-slate-100 font-semibold border-e border-slate-300">{isAr ? 'تاريخ الإغلاق:' : 'Closed:'}</td>
                                  <td className="p-2 font-code tabular-nums text-emerald-700 font-semibold" colSpan={3}>{obs.closedAt || '-'}</td>
                                </>
                              )}
                            </tr>
                          )}
                          <tr>
                            <td className="p-2 bg-slate-100 font-semibold border-e border-slate-300">{isAr ? 'وصف الملاحظة:' : 'Observation Description:'}</td>
                            <td className="p-2 leading-relaxed" colSpan={5}>{obs.description}</td>
                          </tr>
                        </tbody>
                      </table>
                      {showPhotosCol && photosToShow.length > 0 && (
                        <div className={`grid ${getPhotoGridCssClass(photoGrid)} gap-2.5`}>
                          {photosToShow.map((ph, idx) => {
                            const isAfter = ph.stage === 'after';
                            const isReopen = ph.stage === 'reopen';
                            return (
                              <div
                                key={ph.id || idx}
                                className={`text-center ${
                                  printSettings.framelessPhotos !== false
                                    ? 'bg-transparent border-0 p-0'
                                    : 'border border-slate-300 rounded-sm p-2 bg-white'
                                }`}
                              >
                                <div className="mb-1 flex justify-start">
                                  <span className={`px-1.5 py-0.5 rounded-xs text-[8px] font-bold text-white ${isAfter ? 'bg-emerald-600' : isReopen ? 'bg-orange-600' : 'bg-amber-600'}`}>
                                    {isAfter ? (isAr ? 'بعد' : 'After') : isReopen ? (isAr ? 'إعادة فتح' : 'Re-open') : (isAr ? 'قبل' : 'Before')}
                                  </span>
                                </div>
                                {(() => {
                                  const phSrc = (ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
                                  return phSrc ? (
                                    <img
                                      src={phSrc}
                                      alt=""
                                      className={`max-h-40 w-full object-contain mx-auto ${printSettings.framelessPhotos !== false ? '' : 'rounded-sm'}`}
                                    />
                                  ) : null;
                                })()}
                                {ph.caption && <p className="text-[9px] text-slate-700 mt-1 font-medium">{ph.caption}</p>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : isSummary ? (
                <div className="border border-slate-800 rounded-sm overflow-hidden mb-4">
                  <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
                    <thead>
                      <tr className="bg-slate-900 text-white font-semibold">
                        {showRowNumbers && <th className="p-1.5 text-center w-8">#</th>}
                        <th className="p-1.5">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'الكود' : 'Code'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'الإجمالي' : 'Total'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'مفتوحة' : 'Open'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'قيد المعالجة' : 'In Progress'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'مغلقة' : 'Closed'}</th>
                        <th className="p-1.5 text-center">{isAr ? 'نسبة الإغلاق' : 'Closure Rate'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {disciplineSummary.map((row, idx) => (
                        <tr key={row.discipline.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                          {showRowNumbers && <td className="p-1.5 text-center font-code tabular-nums text-slate-500">{idx + 1}</td>}
                          <td className="p-1.5 font-semibold text-slate-900">{isAr ? row.discipline.nameAr : row.discipline.nameEn}</td>
                          <td className="p-1.5 text-center font-code font-semibold">{row.discipline.code}</td>
                          <td className="p-1.5 text-center font-code tabular-nums font-semibold">{row.total}</td>
                          <td className="p-1.5 text-center font-code tabular-nums text-rose-700 font-semibold">{row.open}</td>
                          <td className="p-1.5 text-center font-code tabular-nums text-blue-700 font-semibold">{row.inProgress}</td>
                          <td className="p-1.5 text-center font-code tabular-nums text-emerald-700 font-semibold">{row.closed}</td>
                          <td className="p-1.5 text-center font-code tabular-nums font-semibold">{row.rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : isPlanSheet ? (
                <div className="space-y-3 mb-4">
                  <div className="relative border-2 border-slate-800 rounded-sm overflow-hidden bg-white">
                    <img src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'} alt={project.drawingNumber} className="w-full h-auto block" />
                    {activeObservations.map((obs) => {
                      const disc = discMap.get(obs.disciplineId);
                      return (
                        <div key={obs.id} style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%`, transform: 'translate(-50%, -50%)' }} className="absolute flex flex-col items-center">
                          <div className="w-3 h-3 rounded-full border border-white shadow" style={{ backgroundColor: disc?.color || '#2563EB' }} />
                          <span className="mt-0.5 px-1 bg-slate-900 text-white text-[7px] font-code font-semibold rounded-xs leading-tight whitespace-nowrap">
                            {obs.serialNumber}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="border border-slate-800 rounded-sm overflow-hidden mb-4">
                  <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
                    <thead>
                      <tr className="bg-slate-900 text-white font-semibold border-b border-slate-900">
                        <th className="p-1.5 text-center w-8">#</th>
                        <th className="p-1.5 whitespace-nowrap">{isAr ? 'الرقم' : 'Serial ID'}</th>
                        {showDiscCol && <th className="p-1.5 whitespace-nowrap">{isAr ? 'التخصص' : 'Discipline'}</th>}
                        {showSubDiscCol && <th className="p-1.5 whitespace-nowrap">{isAr ? 'نوع البند' : 'Sub-Discipline'}</th>}
                        <th className="p-1.5 whitespace-nowrap">{isAr ? 'الموقع' : 'Zone'}</th>
                        <th className="p-1.5">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
                        {showPhotosCol && <th className="p-1.5 text-center w-52">{isAr ? 'الصور' : 'Photos'}</th>}
                        <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>
                        {showCreatedCol && <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'تاريخ الرصد' : 'Created'}</th>}
                        {showClosedCol && <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(() => {
                        let rowCounter = 0;
                        return activePartitions.map((group) => (
                          <React.Fragment key={group.key}>
                            {groupBy !== 'none' && (
                              <tr className="bg-slate-200/80 text-slate-900 font-bold">
                                <td colSpan={punchColSpan} className="px-2 py-1.5 text-[10px]">
                                  {group.label} ({group.items.length})
                                </td>
                              </tr>
                            )}
                            {group.items.map((obs) => {
                              rowCounter += 1;
                              const idx = rowCounter - 1;
                              const disc = discMap.get(obs.disciplineId);
                              const statusInfo = getStatusLabel(obs.status);
                              const overdue = isObservationOverdue(obs);
                              const allPh = obs.photos || [];
                              const firstAfter = allPh.find(p => p.stage === 'after');
                              const firstReopen = allPh.find(p => p.stage === 'reopen');
                              const photosToShow = selectObservationPhotosForPrint(allPh, photoMode);
                              return (
                                <tr
                                  key={obs.id}
                                  className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                                  style={printSettings.colorCodedRows && disc?.color ? { backgroundColor: `${disc.color}14` } : undefined}
                                >
                                  <td className="p-1.5 text-center font-code tabular-nums text-slate-500">{rowCounter}</td>
                                  <td className="p-1.5 font-code tabular-nums font-semibold text-slate-900 whitespace-nowrap">{obs.serialNumber}</td>
                                  {showDiscCol && <td className="p-1.5 font-semibold whitespace-nowrap">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>}
                                  {showSubDiscCol && <td className="p-1.5 font-medium whitespace-nowrap text-slate-700">{obs.subDiscipline || '-'}</td>}
                                  <td className="p-1.5 whitespace-nowrap">{obs.locationZone}</td>
                                  <td className="p-1.5">
                                    <span className="font-semibold text-slate-900">{obs.title}</span>
                                    {obs.description && <span className="text-slate-500 block text-[9px]">{obs.description}</span>}
                                    {(obs.assignedTo || obs.contractor) && (
                                      <span className="text-slate-600 block text-[8.5px] mt-0.5">
                                        {isAr ? 'المسؤول:' : 'Assignee:'} {obs.assignedTo || obs.contractor}
                                      </span>
                                    )}
                                  </td>
                                  {showPhotosCol && (
                                    <td className="p-1.5 text-center">
                                      {photosToShow.length > 0 ? (
                                        <div className="flex flex-col items-center gap-1">
                                          {photosToShow.map((ph, pIdx) => {
                                            const isAfter = ph.stage === 'after';
                                            const isReopen = ph.stage === 'reopen';
                                            const hasSplit = Boolean(firstAfter || firstReopen);
                                            return (
                                              <div key={ph.id || pIdx} className="space-y-0.5">
                                                {hasSplit && (
                                                  <div className={`text-[7px] font-bold px-1 rounded-xs text-white ${isAfter ? 'bg-emerald-600' : isReopen ? 'bg-orange-600' : 'bg-amber-600'}`}>
                                                    {isAfter ? (isAr ? 'بعد' : 'After') : isReopen ? (isAr ? 'إعادة فتح' : 'Re-open') : (isAr ? 'قبل' : 'Before')}
                                                  </div>
                                                )}
                                                {(() => {
                                                  const phSrc = (ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
                                                  return phSrc ? (
                                                    <img
                                                      src={phSrc}
                                                      alt=""
                                                      className={`w-full h-14 object-contain ${
                                                        printSettings.framelessPhotos !== false ? '' : 'rounded-xs border border-slate-300 bg-white'
                                                      }`}
                                                    />
                                                  ) : null;
                                                })()}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <span className="text-slate-300 text-[9px]">-</span>
                                      )}
                                    </td>
                                  )}
                                  <td className="p-1.5 text-center font-semibold whitespace-nowrap">
                                    <div>{isAr ? statusInfo.textAr : statusInfo.textEn}</div>
                                    {overdue && (
                                      <div className="text-[8px] font-bold text-rose-600">
                                        {isAr ? 'متأخرة' : 'Overdue'}
                                      </div>
                                    )}
                                  </td>
                                  {showCreatedCol && <td className="p-1.5 text-center font-code tabular-nums text-[9px] whitespace-nowrap text-slate-600">{obs.createdAt || '-'}</td>}
                                  {showClosedCol && <td className="p-1.5 text-center font-code tabular-nums text-[9px] whitespace-nowrap text-emerald-700 font-semibold">{obs.closedAt || '-'}</td>}
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Controls Sidebar */}
          <div className="w-full lg:w-80 bg-slate-50 dark:bg-[#0B0F17] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 overflow-y-auto space-y-3 text-xs text-slate-700 dark:text-slate-300">
            <button
              onClick={() => {
                onClose();
                onExecutePrint();
              }}
              className="w-full py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? 'بدء الطباعة الآن' : 'Print Document Now'}</span>
            </button>

            <div className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isAr ? 'نوع التقرير:' : 'Report Type:'}</label>
              <select
                value={isSingle ? 'single_notice' : printSettings.reportType}
                onChange={(e) => {
                  const val = e.target.value as PrintSettings['reportType'];
                  if (val !== 'single_notice' && onClearSingleObservation) onClearSingleObservation();
                  onUpdatePrintSettings({ reportType: val });
                }}
                className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="punch_list">{isAr ? 'سجل حصر الملاحظات الشامل' : 'Full Punch List Register'}</option>
                <option value="single_notice">{isAr ? 'إخطار ملاحظة تفصيلي بالصور' : 'Detailed Observation Notice'}</option>
                <option value="summary_report">{isAr ? 'ملخص إحصائي للتخصصات' : 'Executive Discipline Summary'}</option>
                <option value="plan_sheet">{isAr ? 'لوحة المخطط الهندسي بالدبابيس' : 'Site Plan Sheet with Pins'}</option>
              </select>

              {!isSingle && (
                <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      {isAr ? 'تجميع التقرير:' : 'Group Report By:'}
                    </label>
                    <select
                      value={groupBy}
                      onChange={(e) => onUpdatePrintSettings({ groupBy: e.target.value as ObservationGroupBy })}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      <option value="none">{isAr ? 'بدون تجميع' : 'No Grouping'}</option>
                      <option value="zone">{isAr ? 'حسب القطاع / الموقع' : 'By Zone / Location'}</option>
                      <option value="discipline">{isAr ? 'حسب التخصص' : 'By Discipline'}</option>
                      <option value="contractor">{isAr ? 'حسب المقاول / المسؤول' : 'By Contractor / Assignee'}</option>
                      <option value="overdue">{isAr ? 'حسب التأخير (SLA)' : 'By Overdue Status'}</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    <input
                      type="checkbox"
                      checked={onlyOverdue}
                      onChange={(e) =>
                        onUpdatePrintSettings({
                          onlyOverdue: e.target.checked,
                          selectedStatus: !e.target.checked && printSettings.selectedStatus === 'overdue' ? 'all' : printSettings.selectedStatus,
                        })
                      }
                      className="accent-rose-600"
                    />
                    <span>{isAr ? 'تصفية المتأخرة فقط (Overdue)' : 'Only Overdue Observations'}</span>
                  </label>
                </div>
              )}
            </div>

            {/* Paper Size, Margins & Scale */}
            <div className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
              <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isAr ? 'الورقة، الهوامش والملاءمة:' : 'Paper, Margins & Scale:'}</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={printSettings.paperSize}
                  onChange={(e) => onUpdatePrintSettings({ paperSize: e.target.value as PrintSettings['paperSize'] })}
                  className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="a4">A4</option>
                  <option value="a3">A3</option>
                  <option value="letter">Letter</option>
                </select>
                <select
                  value={printSettings.orientation}
                  onChange={(e) => onUpdatePrintSettings({ orientation: e.target.value as PrintSettings['orientation'] })}
                  className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="portrait">{isAr ? 'رأسي' : 'Portrait'}</option>
                  <option value="landscape">{isAr ? 'أفقي' : 'Landscape'}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{isAr ? 'حجم الخط (pt)' : 'Font Size'}</span>
                  <select
                    value={fontPt}
                    onChange={(e) => onUpdatePrintSettings({ fontSizePt: Number(e.target.value) })}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {[8, 9, 10, 11, 12].map((pt) => (
                      <option key={pt} value={pt}>{pt} pt</option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-code tabular-nums">{isAr ? `الزوم والملاءمة (${fitScale}%)` : `Zoom Scale (${fitScale}%)`}</span>
                  <input
                    type="range"
                    min={50}
                    max={120}
                    step={5}
                    value={fitScale}
                    onChange={(e) => onUpdatePrintSettings({ fitScalePercent: Number(e.target.value) })}
                    className="w-full accent-blue-600 mt-1"
                  />
                </div>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">{isAr ? 'الهوامش بالمليمتر (أعلى / يمين / أسفل / يسار):' : 'Margins (mm) T/R/B/L:'}</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                    <input
                      key={side}
                      type="number"
                      min={0}
                      max={35}
                      value={margins[side]}
                      onChange={(e) =>
                        onUpdatePrintSettings({
                          marginsMm: { ...margins, [side]: Math.max(0, Math.min(35, Number(e.target.value) || 0)) },
                        })
                      }
                      className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 text-center font-code tabular-nums text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      title={side}
                    />
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fitToPage}
                    onChange={(e) => onUpdatePrintSettings({ fitToPage: e.target.checked })}
                    className="accent-blue-600"
                  />
                  <span>{isAr ? 'ملاءمة للعرض' : 'Fit to Width'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBorders}
                    onChange={(e) => onUpdatePrintSettings({ showBorders: e.target.checked })}
                    className="accent-blue-600"
                  />
                  <span>{isAr ? 'حدود الجداول' : 'Table Borders'}</span>
                </label>
              </div>
            </div>

            {/* Snag Photo Print Controls (Part 5.1) */}
            <div className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-900 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={printSettings.includePhotos}
                  onChange={(e) => onUpdatePrintSettings({ includePhotos: e.target.checked })}
                  className="accent-blue-600"
                />
                <span>{isAr ? 'إعدادات طباعة الصور:' : 'Photo Print Options:'}</span>
              </label>
              {printSettings.includePhotos && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdatePrintSettings({ photoMode: 'first' })}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold ${
                        photoMode === 'first' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isAr ? 'أول صورة فقط' : 'First Photo Only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrintSettings({ photoMode: 'all' })}
                      className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold ${
                        photoMode === 'all' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isAr ? 'طباعة كل الصور' : 'Print All Photos'}
                    </button>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">{isAr ? 'عدد الصور بالصفحة:' : 'Images per row/page:'}</span>
                    <div className="grid grid-cols-6 gap-1">
                      {([1, 2, 4, 6, 8, 10] as PhotoGridCount[]).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onUpdatePrintSettings({ photoGridCount: cnt })}
                          className={`py-1 rounded-md border text-[11px] font-code tabular-nums font-semibold ${
                            photoGrid === cnt ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] pt-1">
                    <input
                      type="checkbox"
                      checked={printSettings.framelessPhotos !== false}
                      onChange={(e) => onUpdatePrintSettings({ framelessPhotos: e.target.checked })}
                      className="accent-blue-600"
                    />
                    <span>{isAr ? 'صور بدون إطار ومربعات' : 'Frameless Photos (No Box)'}</span>
                  </label>
                </div>
              )}
            </div>

            {/* Visibility Toggles */}
            <div className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isAr ? 'أقسام الورقة:' : 'Sections:'}</label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={printSettings.includeLogos} onChange={(e) => onUpdatePrintSettings({ includeLogos: e.target.checked })} className="accent-blue-600" />
                <span>{isAr ? 'الترويسة والشعارات الرسمية' : 'Header & Official Logos'}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={printSettings.includeMetadata} onChange={(e) => onUpdatePrintSettings({ includeMetadata: e.target.checked })} className="accent-blue-600" />
                <span>{isAr ? 'بيانات المشروع واللوحة' : 'Project & Drawing Info'}</span>
              </label>
              {!isSingle && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={printSettings.includeSummaryStats} onChange={(e) => onUpdatePrintSettings({ includeSummaryStats: e.target.checked })} className="accent-blue-600" />
                  <span>{isAr ? 'ملخص الإحصائيات' : 'Summary Statistics'}</span>
                </label>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(printSettings.colorCodedRows)}
                  onChange={(e) => onUpdatePrintSettings({ colorCodedRows: e.target.checked })}
                  className="accent-blue-600"
                />
                <span>{isAr ? 'تلوين الصفوف حسب التخصص' : 'Color-Code Rows by Discipline'}</span>
              </label>
            </div>

            {/* Column Visibility Checkboxes */}
            <div className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isAr ? 'إظهار / إخفاء الأعمدة:' : 'Column Visibility:'}</label>
              {(
                [
                  { key: 'photos', checked: showPhotosCol, label: isAr ? 'الصور' : 'Photos' },
                  { key: 'discipline', checked: showDiscCol, label: isAr ? 'التخصص' : 'Discipline' },
                  { key: 'subDiscipline', checked: showSubDiscCol, label: isAr ? 'نوع البند' : 'Sub-Discipline' },
                  { key: 'createdAt', checked: showCreatedCol, label: isAr ? 'تاريخ الرصد' : 'Created Date' },
                  { key: 'closedAt', checked: showClosedCol, label: isAr ? 'تاريخ الإغلاق' : 'Closed Date' },
                ] as const
              ).map((c) => (
                <label key={c.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={c.checked}
                    onChange={(e) => {
                      const val = e.target.checked;
                      const nextCols = { ...colVis, [c.key]: val };
                      onUpdatePrintSettings({
                        ...(c.key === 'photos' ? { includePhotos: val } : {}),
                        columnVisibility: nextCols,
                      });
                    }}
                    className="accent-blue-600"
                  />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>

            {/* Pre-Export Scope Summary Box (Mandatory Transparency Before Export) */}
            <div className="bg-slate-900 text-slate-100 p-3 rounded-lg border border-slate-700 space-y-2 text-[11px]" data-testid="export-scope-summary">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="font-bold flex items-center gap-1.5 text-blue-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'ملخص نطاق التقرير قبل التصدير' : 'Pre-Export Scope Summary'}</span>
                </span>
                <span className="font-code px-1.5 py-0.5 rounded bg-blue-600/30 text-blue-200 font-bold">
                  {exportFormat}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
                <div className="text-slate-400">{isAr ? 'المشروع:' : 'Project / Job:'}</div>
                <div className="font-semibold truncate">{isAr ? project.projectNameAr : project.projectNameEn}</div>
                <div className="text-slate-400">{isAr ? 'الوحدة:' : 'Module:'}</div>
                <div className="font-semibold">{isSingle ? 'Observation Notice' : isSummary ? 'Discipline Summary' : isPlanSheet ? 'Annotated Plan' : 'Snaglist Register'}</div>
                <div className="text-slate-400">{isAr ? 'النطاق الزمني:' : 'Date Range:'}</div>
                <div className="font-code tabular-nums">{printSettings.dateFrom || 'Start'} → {printSettings.dateTo || 'Today'}</div>
                <div className="text-slate-400">{isAr ? 'الفلاتر:' : 'Filters:'}</div>
                <div className="truncate">{printSettings.selectedDisciplineId === 'all' ? (isAr ? 'كل التخصصات' : 'All Disc') : printSettings.selectedDisciplineId} · {printSettings.selectedStatus}</div>
                <div className="text-slate-400">{isAr ? 'المستخدم / الإصدار:' : 'User / Rev:'}</div>
                <div className="truncate font-code">{currentUserName.split(' ')[0]} · ≤Rev {maxRevision}</div>
                <div className="text-slate-400">{isAr ? 'هل المسودات داخلة؟' : 'Drafts Included?'}</div>
                <div className={`font-bold ${includeDrafts ? 'text-amber-300' : 'text-emerald-300'}`}>{includeDrafts ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No')}</div>
                <div className="text-slate-400">{isAr ? 'غير المنشورة داخلة؟' : 'Unpublished Included?'}</div>
                <div className={`font-bold ${includeUnpublished ? 'text-amber-300' : 'text-emerald-300'}`}>{includeUnpublished ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No')}</div>
                <div className="text-slate-400">{isAr ? 'السجلات المتوقعة:' : 'Expected Count:'}</div>
                <div className="font-code font-bold text-emerald-400 tabular-nums">{activeObservations.length}</div>
                <div className="text-slate-400">{isAr ? 'نظام الصور:' : 'Photo Mode:'}</div>
                <div className="font-semibold text-sky-300">
                  {!showPhotosCol
                    ? (isAr ? 'بدون صور' : 'Disabled')
                    : photoMode === 'first'
                    ? (isAr ? 'أول صورة فقط' : 'First Photo Only')
                    : (isAr ? 'كل الصور المرفقة' : 'All Attached Photos')}
                </div>
              </div>
              <div className="pt-1.5 border-t border-slate-800 space-y-1">
                <label className="flex items-center gap-2 cursor-pointer text-[10px]">
                  <input
                    type="checkbox"
                    checked={includeDrafts}
                    onChange={(e) => onUpdatePrintSettings({ includeDrafts: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>{isAr ? 'تضمين المسودات (Drafts)' : 'Include Drafts'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[10px]">
                  <input
                    type="checkbox"
                    checked={includeUnpublished}
                    onChange={(e) => onUpdatePrintSettings({ includeUnpublished: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>{isAr ? 'تضمين السجلات غير المنشورة' : 'Include Unpublished Records'}</span>
                </label>
              </div>
              {exportJobStatus !== 'idle' && (
                <div
                  role="status"
                  className={`mt-1 px-2 py-1 rounded flex items-center justify-between text-[10px] font-bold ${
                    exportJobStatus === 'Ready'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : exportJobStatus === 'Failed'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-blue-500/20 text-blue-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {exportJobStatus === 'Queued' && <Clock className="w-3 h-3" />}
                    {exportJobStatus === 'Running' && <Loader2 className="w-3 h-3 animate-spin" />}
                    {exportJobStatus === 'Ready' && <CheckCircle2 className="w-3 h-3" />}
                    {exportJobStatus === 'Failed' && <AlertCircle className="w-3 h-3" />}
                    <span>{isAr ? `حالة التصدير (${exportFormat}):` : `Export Status (${exportFormat}):`}</span>
                  </span>
                  <span className="font-code">{exportJobStatus}</span>
                </div>
              )}
              {exportJobError && <p className="text-[10px] text-rose-400">{exportJobError}</p>}
            </div>

            {/* Export Actions */}
            <div className="pt-1 space-y-1.5">
              <button
                type="button"
                onClick={() =>
                  void runTrackedExport('PDF', async () => {
                    if (paperPreviewRef.current) {
                      await exportElementAsPdf(paperPreviewRef.current, {
                        filename: `GEM-Report-${new Date().toISOString().slice(0, 10)}.pdf`,
                        orientation: printSettings.orientation,
                        paperSize: printSettings.paperSize === 'a3' ? 'a3' : 'a4',
                        title: getPaperTitle(),
                      });
                    } else {
                      onExecutePrint();
                    }
                  })
                }
                aria-label={isAr ? 'حفظ ملف PDF مباشر' : 'Save PDF Directly'}
                className="min-h-10 w-full py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>{isAr ? 'حفظ PDF مباشر (.pdf)' : 'Download PDF (.pdf)'}</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void runTrackedExport('XLSX', onExportCSV)}
                  aria-label={isAr ? 'تصدير إكسيل منسق' : 'Export Styled Excel'}
                  className="min-h-10 py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>XLSX</span>
                </button>
                <button
                  type="button"
                  onClick={() => void runTrackedExport('CSV', handleDownloadPlainCsv)}
                  aria-label={isAr ? 'تصدير CSV' : 'Export CSV'}
                  className="min-h-10 py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>CSV</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void runTrackedExport('Word', () =>
                      exportObservationsToDocx(activeObservations, disciplines, project, printSettings.language, {
                        photoMode,
                        groupBy,
                        onlyOverdue,
                      })
                    )
                  }
                  aria-label={isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}
                  className="min-h-10 py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Word (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runTrackedExport('Word', () =>
                      exportObservationsToWordDoc(activeObservations, disciplines, project, printSettings.language, {
                        photoMode,
                        groupBy,
                        onlyOverdue,
                      })
                    )
                  }
                  aria-label={isAr ? 'تصدير Word (.doc)' : 'Export Word (.doc)'}
                  className="min-h-10 py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Word (.doc)</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (paperPreviewRef.current) {
                      void exportElementAsImage(
                        paperPreviewRef.current,
                        'png',
                        `GEM-Report-${new Date().toISOString().slice(0, 10)}`
                      );
                    } else {
                      exportPrintSheetImage(
                        getPaperTitle(),
                        `${isAr ? project.projectNameAr : project.projectNameEn} | ${project.drawingNumber}`,
                        [isAr ? 'م' : '#', isAr ? 'الرقم' : 'ID', isAr ? 'البند' : 'Discipline', isAr ? 'الموقع' : 'Zone', isAr ? 'الوصف' : 'Title', isAr ? 'الحالة' : 'Status'],
                        activeObservations.map((o, i) => [
                          String(i + 1),
                          o.serialNumber,
                          discMap.get(o.disciplineId)?.[isAr ? 'nameAr' : 'nameEn'] || o.disciplineId,
                          o.locationZone,
                          o.title,
                          isAr ? getStatusLabel(o.status).textAr : getStatusLabel(o.status).textEn,
                        ]),
                        'png',
                        `GEM-Report-${new Date().toISOString().slice(0, 10)}`
                      );
                    }
                  }}
                  className="py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (paperPreviewRef.current) {
                      void exportElementAsImage(
                        paperPreviewRef.current,
                        'jpeg',
                        `GEM-Report-${new Date().toISOString().slice(0, 10)}`
                      );
                    } else {
                      exportPrintSheetImage(
                        getPaperTitle(),
                        `${isAr ? project.projectNameAr : project.projectNameEn} | ${project.drawingNumber}`,
                        [isAr ? 'م' : '#', isAr ? 'الرقم' : 'ID', isAr ? 'البند' : 'Discipline', isAr ? 'الموقع' : 'Zone', isAr ? 'الوصف' : 'Title', isAr ? 'الحالة' : 'Status'],
                        activeObservations.map((o, i) => [
                          String(i + 1),
                          o.serialNumber,
                          discMap.get(o.disciplineId)?.[isAr ? 'nameAr' : 'nameEn'] || o.disciplineId,
                          o.locationZone,
                          o.title,
                          isAr ? getStatusLabel(o.status).textAr : getStatusLabel(o.status).textEn,
                        ]),
                        'jpeg',
                        `GEM-Report-${new Date().toISOString().slice(0, 10)}`
                      );
                    }
                  }}
                  className="py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>JPG</span>
                </button>
              </div>
              <button
                onClick={handleCopySummary}
                className="w-full py-2 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Copy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ الملخص' : 'Copy Summary')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
