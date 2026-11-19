import React, { useState } from 'react';
import { X, Printer, FileSpreadsheet, FileText, Copy } from 'lucide-react';
import { Discipline, Observation, PhotoGridCount, PrintSettings, ProjectMetadata } from '../types';
import { getStatusLabel, exportObservationsToWordDoc } from '../utils/helpers';
import { getPhotoGridCssClass } from '../utils/printEngine';

interface PrintAndExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  printSettings: PrintSettings;
  onUpdatePrintSettings: (settings: Partial<PrintSettings>) => void;
  onExecutePrint: () => void;
  onExportCSV: () => void;
  onExportJSON: () => void;
  onExportPlanImage: () => void;
  singleObservation?: Observation | null;
  onClearSingleObservation?: () => void;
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
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const isAr = printSettings.language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));

  const isSingle = Boolean(singleObservation) || printSettings.reportType === 'single_notice';
  const isSummary = !singleObservation && printSettings.reportType === 'summary_report';
  const isPlanSheet = !singleObservation && printSettings.reportType === 'plan_sheet';

  const photoMode = printSettings.photoMode || 'all';
  const photoGrid = printSettings.photoGridCount || 2;
  const fontPt = printSettings.fontSizePt || 10;
  const fitScale = printSettings.fitScalePercent || 100;

  const activeObservations = singleObservation
    ? [singleObservation]
    : observations.filter((o) => {
        if (printSettings.selectedDisciplineId !== 'all' && o.disciplineId !== printSettings.selectedDisciplineId) return false;
        if (printSettings.selectedStatus !== 'all' && o.status !== printSettings.selectedStatus) return false;
        if (printSettings.dateFrom && o.createdAt < printSettings.dateFrom) return false;
        if (printSettings.dateTo && o.createdAt > printSettings.dateTo) return false;
        return true;
      });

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 max-h-[95vh] flex flex-col font-sans">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <span>{isAr ? 'محرك الطباعة العالمي والمعاينة الرسمية' : 'Global Print Engine & Official Preview'}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-mono">
                  {printSettings.paperSize.toUpperCase()} · {printSettings.orientation === 'portrait' ? (isAr ? 'رأسي' : 'Portrait') : (isAr ? 'أفقي' : 'Landscape')} · {fitScale}%
                </span>
              </h2>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'تحكم كامل بالهوامش والخطوط وشبكة الصور والمقاس — معاينة خالية من أي أزرار برمجية'
                  : 'Full control over margins, typography, photo grids, and scaling — clean official preview'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600 hover:text-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
          {/* Paper Preview */}
          <div className="flex-1 bg-slate-200/70 p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
            <div
              className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded p-6 w-full transition-all duration-150 select-none ${
                printSettings.orientation === 'landscape' ? 'max-w-[1000px] min-h-[680px]' : 'max-w-[820px] min-h-[960px]'
              }`}
              style={{ fontSize: `${fontPt}pt`, transform: fitScale !== 100 ? `scale(${fitScale / 100})` : undefined, transformOrigin: 'top center' }}
              dir={isAr ? 'rtl' : 'ltr'}
            >
              {printSettings.includeLogos && (
                <div className="border-2 border-slate-900 p-3 mb-4 rounded-md">
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                    <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-10 w-auto object-contain" />
                    <div className="text-center px-3">
                      <span className="text-xs font-black text-slate-900 block">{getPaperTitle()}</span>
                      <span className="text-[9px] text-slate-600 font-mono">
                        {isAr ? 'رقم اللوحة:' : 'Drawing:'} {project.drawingNumber}
                      </span>
                    </div>
                    <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="" className="h-8 w-auto object-contain" />
                  </div>

                  {printSettings.includeMetadata && (
                    <div className="grid grid-cols-4 gap-2 text-[9px] bg-slate-100 p-1.5 rounded font-sans text-slate-700">
                      <div><strong>{isAr ? 'المشروع:' : 'Project:'}</strong> {isAr ? project.projectNameAr : project.projectNameEn}</div>
                      <div><strong>{isAr ? 'اللوحة:' : 'Drawing:'}</strong> {project.drawingNumber}</div>
                      <div><strong>{isAr ? 'التاريخ:' : 'Date:'}</strong> {new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}</div>
                      <div><strong>{isAr ? 'إجمالي البنود:' : 'Total Items:'}</strong> {activeObservations.length}</div>
                    </div>
                  )}
                </div>
              )}

              {printSettings.includeSummaryStats && !isSingle && (
                <div className="grid grid-cols-4 gap-2 p-2 bg-slate-50 border border-slate-300 rounded mb-3 text-center text-[10px]">
                  <div>
                    <div className="font-black text-slate-900">{activeObservations.length}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'إجمالي الملاحظات' : 'Total Observations'}</div>
                  </div>
                  <div>
                    <div className="font-black text-red-600">{openCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'مفتوحة' : 'Open'}</div>
                  </div>
                  <div>
                    <div className="font-black text-amber-600">{inProgressCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'قيد المعالجة' : 'In Progress'}</div>
                  </div>
                  <div>
                    <div className="font-black text-emerald-700">{closedCount}</div>
                    <div className="text-slate-500 font-medium">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</div>
                  </div>
                </div>
              )}

              {isSingle ? (
                activeObservations.slice(0, 1).map((obs) => {
                  const disc = discMap.get(obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);
                  const photosToShow = photoMode === 'first' ? (obs.photos || []).slice(0, 1) : obs.photos || [];
                  return (
                    <div key={obs.id} className="border border-slate-800 p-4 rounded-md space-y-4 mb-4">
                      <div className="flex items-center justify-between border-b border-slate-300 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-mono font-bold px-2.5 py-0.5 bg-[#0f2237] text-white rounded">{obs.serialNumber}</span>
                          <span className="font-bold text-xs text-slate-900">{obs.title}</span>
                        </div>
                        <div className="font-bold text-[11px] text-slate-800">{isAr ? statusInfo.textAr : statusInfo.textEn}</div>
                      </div>
                      <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-[10px] border border-slate-300`}>
                        <tbody>
                          <tr className="border-b border-slate-300">
                            <td className="p-2 bg-slate-100 font-bold w-32 border-e border-slate-300">{isAr ? 'البند والتخصص:' : 'Discipline:'}</td>
                            <td className="p-2 font-bold border-e border-slate-300">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                            <td className="p-2 bg-slate-100 font-bold w-32 border-e border-slate-300">{isAr ? 'الموقع والمنطقة:' : 'Location Zone:'}</td>
                            <td className="p-2">{obs.locationZone}</td>
                          </tr>
                          <tr>
                            <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'وصف الملاحظة:' : 'Observation Description:'}</td>
                            <td className="p-2 leading-relaxed" colSpan={3}>{obs.description}</td>
                          </tr>
                        </tbody>
                      </table>
                      {printSettings.includePhotos && photosToShow.length > 0 && (
                        <div className={`grid ${getPhotoGridCssClass(photoGrid)} gap-2.5`}>
                          {photosToShow.map((ph, idx) => (
                            <div key={ph.id || idx} className="border border-slate-300 rounded p-2 text-center bg-white">
                              <img src={ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl} alt="" className="max-h-40 w-full object-contain mx-auto rounded" />
                              {ph.caption && <p className="text-[9px] text-slate-700 mt-1 font-semibold">{ph.caption}</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : isSummary ? (
                <div className="border border-slate-800 rounded overflow-hidden mb-4">
                  <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
                    <thead>
                      <tr className="bg-[#0f2237] text-white font-bold">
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
                          <td className="p-1.5 font-bold text-slate-900">{isAr ? row.discipline.nameAr : row.discipline.nameEn}</td>
                          <td className="p-1.5 text-center font-mono font-bold">{row.discipline.code}</td>
                          <td className="p-1.5 text-center font-mono font-bold">{row.total}</td>
                          <td className="p-1.5 text-center font-mono text-red-700 font-bold">{row.open}</td>
                          <td className="p-1.5 text-center font-mono text-amber-700 font-bold">{row.inProgress}</td>
                          <td className="p-1.5 text-center font-mono text-emerald-700 font-bold">{row.closed}</td>
                          <td className="p-1.5 text-center font-mono font-bold">{row.rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : isPlanSheet ? (
                <div className="space-y-3 mb-4">
                  <div className="relative border-2 border-slate-800 rounded overflow-hidden bg-white">
                    <img src={project.blueprintUrl} alt={project.drawingNumber} className="w-full h-auto block" />
                    {activeObservations.map((obs) => {
                      const disc = discMap.get(obs.disciplineId);
                      return (
                        <div key={obs.id} style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%`, transform: 'translate(-50%, -50%)' }} className="absolute flex flex-col items-center">
                          <div className="w-3 h-3 rounded-full border border-white shadow" style={{ backgroundColor: disc?.color || '#b47728' }} />
                          <span className="mt-0.5 px-1 bg-slate-900 text-white text-[7px] font-mono font-bold rounded leading-tight whitespace-nowrap">
                            {obs.serialNumber}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="border border-slate-800 rounded overflow-hidden mb-4">
                  <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
                    <thead>
                      <tr className="bg-[#0f2237] text-white font-bold border-b border-slate-900">
                        <th className="p-1.5 text-center w-8">#</th>
                        <th className="p-1.5 whitespace-nowrap">{isAr ? 'الرقم' : 'Serial ID'}</th>
                        <th className="p-1.5 whitespace-nowrap">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                        <th className="p-1.5 whitespace-nowrap">{isAr ? 'الموقع' : 'Zone'}</th>
                        <th className="p-1.5">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
                        {printSettings.includePhotos && <th className="p-1.5 text-center w-52">{isAr ? 'الصور' : 'Photos'}</th>}
                        <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>
                        <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'تاريخ الرصد' : 'Created'}</th>
                        <th className="p-1.5 text-center whitespace-nowrap">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeObservations.map((obs, idx) => {
                        const disc = discMap.get(obs.disciplineId);
                        const statusInfo = getStatusLabel(obs.status);
                        const photosToShow = photoMode === 'first' ? (obs.photos || []).slice(0, 1) : obs.photos || [];
                        return (
                          <tr key={obs.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                            <td className="p-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                            <td className="p-1.5 font-mono font-bold text-slate-900 whitespace-nowrap">{obs.serialNumber}</td>
                            <td className="p-1.5 font-bold whitespace-nowrap">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                            <td className="p-1.5 whitespace-nowrap">{obs.locationZone}</td>
                            <td className="p-1.5">
                              <span className="font-bold text-slate-900">{obs.title}</span>
                              {obs.description && <span className="text-slate-500 block text-[9px]">{obs.description}</span>}
                            </td>
                            {printSettings.includePhotos && (
                              <td className="p-1.5 text-center">
                                {photosToShow.length > 0 ? (
                                  <div className={`grid ${photoMode === 'first' ? 'grid-cols-1' : getPhotoGridCssClass(photoGrid)} gap-1`}>
                                    {photosToShow.map((ph, pIdx) => (
                                      <img
                                        key={ph.id || pIdx}
                                        src={ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl}
                                        alt=""
                                        className="w-full h-14 object-contain rounded border border-slate-300 bg-white"
                                      />
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-300 text-[9px]">-</span>
                                )}
                              </td>
                            )}
                            <td className="p-1.5 text-center font-bold whitespace-nowrap">{isAr ? statusInfo.textAr : statusInfo.textEn}</td>
                            <td className="p-1.5 text-center font-mono text-[9px] whitespace-nowrap text-slate-600">{obs.createdAt || '-'}</td>
                            <td className="p-1.5 text-center font-mono text-[9px] whitespace-nowrap text-emerald-700 font-bold">{obs.closedAt || '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Controls Sidebar */}
          <div className="w-full lg:w-80 bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-200 p-4 overflow-y-auto space-y-3 text-xs text-slate-700">
            <button
              onClick={() => {
                onClose();
                onExecutePrint();
              }}
              className="w-full py-3 rounded-xl bg-[#b47728] hover:bg-[#996521] text-white font-black text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
            >
              <Printer className="w-5 h-5" />
              <span>{isAr ? 'بدء الطباعة الآن' : 'Print Document Now'}</span>
            </button>

            <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
              <label className="font-bold text-slate-900 block">{isAr ? 'نوع التقرير:' : 'Report Type:'}</label>
              <select
                value={isSingle ? 'single_notice' : printSettings.reportType}
                onChange={(e) => {
                  const val = e.target.value as PrintSettings['reportType'];
                  if (val !== 'single_notice' && onClearSingleObservation) onClearSingleObservation();
                  onUpdatePrintSettings({ reportType: val });
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="punch_list">{isAr ? 'سجل حصر الملاحظات الشامل' : 'Full Punch List Register'}</option>
                <option value="single_notice">{isAr ? 'إخطار ملاحظة تفصيلي بالصور' : 'Detailed Observation Notice'}</option>
                <option value="summary_report">{isAr ? 'ملخص إحصائي للتخصصات' : 'Executive Discipline Summary'}</option>
                <option value="plan_sheet">{isAr ? 'لوحة المخطط الهندسي بالدبابيس' : 'Site Plan Sheet with Pins'}</option>
              </select>
            </div>

            {/* Paper Size & Scale */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
              <label className="font-bold text-slate-900 block">{isAr ? 'مقاس الورقة والمقياس:' : 'Paper & Fit Scale:'}</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={printSettings.paperSize}
                  onChange={(e) => onUpdatePrintSettings({ paperSize: e.target.value as PrintSettings['paperSize'] })}
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold"
                >
                  <option value="a4">A4</option>
                  <option value="a3">A3</option>
                </select>
                <select
                  value={printSettings.orientation}
                  onChange={(e) => onUpdatePrintSettings({ orientation: e.target.value as PrintSettings['orientation'] })}
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold"
                >
                  <option value="portrait">{isAr ? 'رأسي' : 'Portrait'}</option>
                  <option value="landscape">{isAr ? 'أفقي' : 'Landscape'}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-[10px] text-slate-500 block">{isAr ? 'حجم الخط (pt)' : 'Font Size'}</span>
                  <select
                    value={fontPt}
                    onChange={(e) => onUpdatePrintSettings({ fontSizePt: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                  >
                    {[8, 9, 10, 11, 12].map((pt) => (
                      <option key={pt} value={pt}>{pt} pt</option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{isAr ? 'ملاءمة الصفحة' : 'Fit Scale'}</span>
                  <select
                    value={fitScale}
                    onChange={(e) => onUpdatePrintSettings({ fitScalePercent: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                  >
                    {[75, 85, 90, 95, 100].map((sc) => (
                      <option key={sc} value={sc}>{sc}%</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Snag Photo Print Controls (Part 5.1) */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900">
                <input
                  type="checkbox"
                  checked={printSettings.includePhotos}
                  onChange={(e) => onUpdatePrintSettings({ includePhotos: e.target.checked })}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'إعدادات طباعة الصور:' : 'Photo Print Options:'}</span>
              </label>
              {printSettings.includePhotos && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdatePrintSettings({ photoMode: 'first' })}
                      className={`py-1 rounded border text-[11px] font-bold ${
                        photoMode === 'first' ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {isAr ? 'أول صورة فقط' : 'First Only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrintSettings({ photoMode: 'all' })}
                      className={`py-1 rounded border text-[11px] font-bold ${
                        photoMode === 'all' ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {isAr ? 'كافة الصور' : 'All Photos'}
                    </button>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block mb-1">{isAr ? 'عدد الصور بالصفحة:' : 'Images per row/page:'}</span>
                    <div className="grid grid-cols-6 gap-1">
                      {([1, 2, 4, 6, 8, 10] as PhotoGridCount[]).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onUpdatePrintSettings({ photoGridCount: cnt })}
                          className={`py-1 rounded border text-[11px] font-mono font-bold ${
                            photoGrid === cnt ? 'bg-amber-600 text-white border-amber-700' : 'bg-slate-50 text-slate-700 border-slate-300'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Visibility Toggles */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
              <label className="font-bold text-slate-900 block">{isAr ? 'أقسام الورقة:' : 'Sections:'}</label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={printSettings.includeLogos} onChange={(e) => onUpdatePrintSettings({ includeLogos: e.target.checked })} className="accent-amber-600" />
                <span>{isAr ? 'الترويسة والشعارات الرسمية' : 'Header & Official Logos'}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={printSettings.includeMetadata} onChange={(e) => onUpdatePrintSettings({ includeMetadata: e.target.checked })} className="accent-amber-600" />
                <span>{isAr ? 'بيانات المشروع واللوحة' : 'Project & Drawing Info'}</span>
              </label>
              {!isSingle && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={printSettings.includeSummaryStats} onChange={(e) => onUpdatePrintSettings({ includeSummaryStats: e.target.checked })} className="accent-amber-600" />
                  <span>{isAr ? 'ملخص الإحصائيات' : 'Summary Statistics'}</span>
                </label>
              )}
            </div>

            {/* Export Actions */}
            <div className="pt-1 space-y-1.5">
              <button
                onClick={onExportCSV}
                className="w-full py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>{isAr ? 'تصدير إكسيل منسق' : 'Export Styled Excel'}</span>
              </button>
              <button
                onClick={() => exportObservationsToWordDoc(activeObservations, disciplines, project, printSettings.language)}
                className="w-full py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <FileText className="w-4 h-4 text-blue-600" />
                <span>{isAr ? 'تصدير Word' : 'Export Word'}</span>
              </button>
              <button
                onClick={handleCopySummary}
                className="w-full py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4 text-amber-600" />
                <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ الملخص' : 'Copy Summary')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
