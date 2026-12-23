import React from 'react';
import { Discipline, Observation, PinAnnotationShape, PrintSettings, ProjectMetadata } from '../types';
import { getStatusLabel, buildRevisionCloudPath, computeCalibratedAreaLabel, selectObservationPhotosForPrint } from '../utils/helpers';
import { buildDynamicPrintCss, getPhotoGridCssClass } from '../utils/printEngine';
import { filterObservations, partitionObservations, type ObservationGroupBy } from '../utils/observationFilters';
import { isObservationOverdue } from '../utils/slaTracker';

interface PrintableDocumentProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  printSettings: PrintSettings;
  singleObservation?: Observation | null;
}

export const PrintableDocument: React.FC<PrintableDocumentProps> = ({
  project,
  observations,
  disciplines,
  printSettings,
  singleObservation,
}) => {
  const isAr = printSettings.language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));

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
        includeDrafts: printSettings.includeDrafts !== false,
        includeUnpublished: printSettings.includeUnpublished !== false,
      });

  const activePartitions = partitionObservations(activeObservations, groupBy, disciplines, printSettings.language).filter(
    (g) => g.items.length > 0
  );

  const closedCount = activeObservations.filter((o) => o.status === 'closed').length;
  const inProgressCount = activeObservations.filter((o) => o.status === 'in_progress').length;
  const openCount = activeObservations.filter((o) => o.status === 'open').length;

  const isSingle = Boolean(singleObservation) || printSettings.reportType === 'single_notice';
  const isSummary = !singleObservation && printSettings.reportType === 'summary_report';
  const isPlanSheet = !singleObservation && printSettings.reportType === 'plan_sheet';

  const photoMode = printSettings.photoMode || 'first';
  const photoGrid = printSettings.photoGridCount || 2;
  const showBorders = printSettings.showBorders !== false;

  const colVis = printSettings.columnVisibility;
  const showDiscCol = colVis?.discipline !== false;
  const showSubDiscCol = colVis?.subDiscipline !== false;
  const showPhotosCol = printSettings.includePhotos && colVis?.photos !== false;
  const showCreatedCol = colVis?.createdAt !== false;
  const showClosedCol = colVis?.closedAt !== false;

  const getDocumentTitle = () => {
    if (isSingle) return isAr ? 'إخطار ملاحظة موقع رسمي' : 'SITE OBSERVATION NOTICE';
    if (isSummary) return isAr ? 'التقرير الإحصائي الملخص لملاحظات الموقع' : 'EXECUTIVE SITE OBSERVATIONS SUMMARY';
    if (isPlanSheet) return isAr ? 'المخطط الهندسي المعتمد لمواقع الملاحظات' : 'SITE PLAN OBSERVATION LOCATION SHEET';
    return isAr ? 'سجل حصر الملاحظات والاستلامات الميدانية' : 'OFFICIAL SITE OBSERVATION PUNCH LIST';
  };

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

  return (
    <div
      className="print-only gem-print-sheet p-4 bg-white text-slate-900 font-sans text-xs"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <style>{buildDynamicPrintCss(printSettings)}</style>

      {/* 1. Official Header with Project Logo */}
      {printSettings.includeLogos && (
        <div className={`${showBorders ? 'border-2 border-slate-900' : 'border-b border-slate-300'} p-3 mb-4 rounded-md`}>
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-2" dir="ltr">
            <div className="flex items-center">
              <img
                src={project.logoUrl || '/assets/aistudio/gem_official_logo.jpg'}
                alt={isAr ? 'المتحف المصري الكبير' : 'Grand Egyptian Museum'}
                className="h-11 w-auto object-contain"
              />
            </div>

            <div className="text-center px-4 py-1 border border-slate-300 rounded bg-slate-50 flex-1 mx-4">
              <span className="text-sm font-black text-slate-900 block">{getDocumentTitle()}</span>
              <span className="text-[10px] text-slate-600 font-mono">
                {isAr ? 'رقم اللوحة المعتمدة:' : 'Drawing No.:'} {project.drawingNumber}
              </span>
            </div>

            <div className="text-end text-[10px] font-semibold text-slate-700 min-w-[110px]">
              <div>{isAr ? project.projectNameAr : project.projectNameEn}</div>
              <div className="font-mono text-slate-500">{new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}</div>
            </div>
          </div>

          {printSettings.includeMetadata && (
            <div className="grid grid-cols-4 gap-2 text-[10px] bg-slate-100 p-2 rounded font-sans">
              <div>
                <strong>{isAr ? 'المشروع:' : 'Project:'}</strong> {isAr ? project.projectNameAr : project.projectNameEn}
              </div>
              <div>
                <strong>{isAr ? 'اللوحة:' : 'Drawing No:'}</strong> {project.drawingNumber}
              </div>
              <div>
                <strong>{isAr ? 'تاريخ الإصدار:' : 'Issue Date:'}</strong> {new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}
              </div>
              <div>
                <strong>{isAr ? 'إجمالي البنود:' : 'Total Items:'}</strong> {activeObservations.length}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Summary Statistics Box */}
      {printSettings.includeSummaryStats && !isSingle && (
        <div className="grid grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-300 rounded-md mb-4 text-center">
          <div className="border-e border-slate-200">
            <div className="text-base font-black text-slate-900">{activeObservations.length}</div>
            <div className="text-[10px] text-slate-600 font-bold">{isAr ? 'إجمالي الملاحظات' : 'Total Observations'}</div>
          </div>
          <div className="border-e border-slate-200">
            <div className="text-base font-black text-red-600">{openCount}</div>
            <div className="text-[10px] text-slate-600 font-bold">{isAr ? 'مفتوحة جديدة' : 'Open'}</div>
          </div>
          <div className="border-e border-slate-200">
            <div className="text-base font-black text-amber-600">{inProgressCount}</div>
            <div className="text-[10px] text-slate-600 font-bold">{isAr ? 'قيد المعالجة' : 'In Progress'}</div>
          </div>
          <div>
            <div className="text-base font-black text-emerald-700">{closedCount}</div>
            <div className="text-[10px] text-slate-600 font-bold">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</div>
          </div>
        </div>
      )}

      {/* 3. Document Content by Report Type */}
      {isSingle ? (
        activeObservations.map((obs) => {
          const disc = discMap.get(obs.disciplineId);
          const statusInfo = getStatusLabel(obs.status);
          const allPhotos = obs.photos || [];
          const photosToRender = selectObservationPhotosForPrint(allPhotos, photoMode);

          return (
            <div key={obs.id} className="border border-slate-800 p-4 rounded-md space-y-4 gem-page-break">
              <div className="flex items-center justify-between border-b border-slate-300 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-base font-mono font-bold px-3 py-1 bg-[#0f2237] text-white rounded">
                    {obs.serialNumber}
                  </span>
                  <span className="font-bold text-sm text-slate-900">{obs.title}</span>
                </div>
                <div className="font-bold text-xs text-slate-800">{isAr ? statusInfo.textAr : statusInfo.textEn}</div>
              </div>

              <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-[11px] border border-slate-300`}>
                <tbody>
                  <tr className="border-b border-slate-300">
                    {showDiscCol && (
                      <>
                        <td className="p-2 bg-slate-100 font-bold w-32 border-e border-slate-300">{isAr ? 'التخصص:' : 'Discipline:'}</td>
                        <td className="p-2 font-bold border-e border-slate-300">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                      </>
                    )}
                    {showSubDiscCol && (
                      <>
                        <td className="p-2 bg-slate-100 font-bold w-32 border-e border-slate-300">{isAr ? 'نوع البند:' : 'Sub-Discipline:'}</td>
                        <td className="p-2 font-semibold border-e border-slate-300">{obs.subDiscipline || '-'}</td>
                      </>
                    )}
                    <td className="p-2 bg-slate-100 font-bold w-32 border-e border-slate-300">{isAr ? 'الموقع:' : 'Zone:'}</td>
                    <td className="p-2">{obs.locationZone}</td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    {showCreatedCol && (
                      <>
                        <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'تاريخ الرصد:' : 'Created:'}</td>
                        <td className="p-2 font-mono border-e border-slate-300">{obs.createdAt || '-'}</td>
                      </>
                    )}
                    {showClosedCol && (
                      <>
                        <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'تاريخ الإغلاق:' : 'Closed:'}</td>
                        <td className="p-2 font-mono border-e border-slate-300 text-emerald-700 font-bold">{obs.closedAt || '-'}</td>
                      </>
                    )}
                    <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'إحداثيات المخطط:' : 'Plan Coordinates:'}</td>
                    <td className="p-2 font-mono" dir="ltr">
                      X: {obs.pin.x.toFixed(1)}% | Y: {obs.pin.y.toFixed(1)}%
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'وصف الملاحظة:' : 'Observation Description:'}</td>
                    <td className="p-2 leading-relaxed" colSpan={5}>{obs.description}</td>
                  </tr>
                </tbody>
              </table>

              {showPhotosCol && photosToRender.length > 0 && (
                <div>
                  <h4 className="font-bold text-xs mb-2 text-slate-800">
                    {isAr ? 'الصور الميدانية المرفقة والتوضيحات:' : 'Attached Field Photographs:'}
                  </h4>
                  <div className={`grid ${getPhotoGridCssClass(photoGrid)} gap-3`}>
                    {photosToRender.map((ph, idx) => {
                      const isAfter = ph.stage === 'after';
                      const isReopen = ph.stage === 'reopen';
                      return (
                        <div
                          key={ph.id || idx}
                          className={`text-center gem-avoid-break ${
                            printSettings.framelessPhotos !== false
                              ? 'bg-transparent border-0 p-0'
                              : `border rounded p-2 bg-white ${
                                  isAfter ? 'border-emerald-400' : isReopen ? 'border-orange-400' : 'border-slate-300'
                                }`
                          }`}
                        >
                          <div className="mb-1 flex justify-start">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold text-white ${
                                isAfter ? 'bg-emerald-600' : isReopen ? 'bg-orange-600' : 'bg-amber-600'
                              }`}
                            >
                              {isAfter
                                ? isAr ? 'بعد التلافي / After' : 'After Closure'
                                : isReopen
                                ? isAr ? 'إعادة فتح / Re-open' : 'Re-open'
                                : isAr ? 'قبل التلافي / Before' : 'Before'}
                            </span>
                          </div>
                          {(() => {
                            const phSrc = (ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
                            return phSrc ? (
                              <img
                                src={phSrc}
                                alt=""
                                className={`max-h-52 w-full object-contain mx-auto ${printSettings.framelessPhotos !== false ? '' : 'rounded'}`}
                              />
                            ) : null;
                          })()}
                          {ph.caption && <p className="text-[10px] text-slate-700 mt-1.5 font-medium">{ph.caption}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })
      ) : isSummary ? (
        <div className="space-y-4">
          <div className="border border-slate-800 rounded-md overflow-hidden">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[11px]`}>
              <thead>
                <tr className="bg-[#0f2237] text-white font-bold">
                  <th className="p-2 text-center w-8">#</th>
                  <th className="p-2">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                  <th className="p-2 text-center">{isAr ? 'الكود' : 'Code'}</th>
                  <th className="p-2 text-center">{isAr ? 'الإجمالي' : 'Total'}</th>
                  <th className="p-2 text-center">{isAr ? 'مفتوحة' : 'Open'}</th>
                  <th className="p-2 text-center">{isAr ? 'قيد المعالجة' : 'In Progress'}</th>
                  <th className="p-2 text-center">{isAr ? 'مغلقة' : 'Closed'}</th>
                  <th className="p-2 text-center">{isAr ? 'نسبة الإغلاق' : 'Closure Rate'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {disciplineSummary.map((row, idx) => (
                  <tr key={row.discipline.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    <td className="p-2 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-2 font-bold text-slate-900">{isAr ? row.discipline.nameAr : row.discipline.nameEn}</td>
                    <td className="p-2 text-center font-mono font-bold">{row.discipline.code}</td>
                    <td className="p-2 text-center font-mono font-bold">{row.total}</td>
                    <td className="p-2 text-center font-mono text-red-700 font-bold">{row.open}</td>
                    <td className="p-2 text-center font-mono text-amber-700 font-bold">{row.inProgress}</td>
                    <td className="p-2 text-center font-mono text-emerald-700 font-bold">{row.closed}</td>
                    <td className="p-2 text-center font-mono font-bold">{row.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : isPlanSheet ? (
        <div className="space-y-4">
          <div className="relative border-2 border-slate-800 rounded overflow-hidden bg-white">
            <img src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'} alt={project.drawingNumber} className="w-full h-auto block" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <pattern id="cadPrintHatchDiag" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="2" stroke="#f59e0b" strokeWidth="0.45" />
                </pattern>
                <pattern id="cadPrintHatchCross" width="2.2" height="2.2" patternUnits="userSpaceOnUse">
                  <path d="M 0 0 L 2.2 2.2 M 2.2 0 L 0 2.2" stroke="#0284c7" strokeWidth="0.35" />
                </pattern>
                <pattern id="cadPrintHatchDots" width="1.8" height="1.8" patternUnits="userSpaceOnUse">
                  <circle cx="0.9" cy="0.9" r="0.32" fill="#dc2626" />
                </pattern>
              </defs>
              {(() => {
                let sketchList: PinAnnotationShape[] = [];
                try {
                  const key = `gem_plan_sketch_markups_${(project.drawingNumber || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                  const raw = localStorage.getItem(key);
                  if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) sketchList = parsed;
                  }
                } catch {
                  sketchList = [];
                }

                const renderPrintShape = (sh: PinAnnotationShape, key: string, fallbackColor: string, fallbackLabel: string) => {
                  if (!sh || sh.kind === 'pin' || !sh.points?.length) return null;
                  const color =
                    sh.strokeColor ||
                    (sh.kind === 'water_area' ? '#0284c7' : sh.kind === 'highlight_area' ? '#eab308' : fallbackColor);
                  const fillC = sh.fillColor || color;
                  const effectiveFill =
                    sh.kind === 'water_area'
                      ? 'url(#cadPrintHatchCross)'
                      : sh.hatch === 'diagonal'
                      ? 'url(#cadPrintHatchDiag)'
                      : sh.hatch === 'cross'
                      ? 'url(#cadPrintHatchCross)'
                      : sh.hatch === 'dots'
                      ? 'url(#cadPrintHatchDots)'
                      : fillC;
                  const dash =
                    sh.lineStyle === 'dashed'
                      ? '3 1.6'
                      : sh.lineStyle === 'dotted'
                      ? '0.9 1.3'
                      : sh.lineStyle === 'dash_dot'
                      ? '4.2 1.4 1.1 1.4'
                      : undefined;
                  const fillOp = sh.fillOpacity ?? 0.24;

                  if ((sh.kind === 'rect' || sh.kind === 'highlight_area' || sh.kind === 'water_area') && sh.points.length >= 2) {
                    return (
                      <rect
                        key={key}
                        x={Math.min(sh.points[0].x, sh.points[1].x)}
                        y={Math.min(sh.points[0].y, sh.points[1].y)}
                        width={Math.abs(sh.points[1].x - sh.points[0].x)}
                        height={Math.abs(sh.points[1].y - sh.points[0].y)}
                        fill={effectiveFill}
                        fillOpacity={Math.max(fillOp, sh.kind === 'water_area' || (sh.hatch && sh.hatch !== 'none') ? 0.45 : fillOp)}
                        stroke={sh.kind === 'water_area' ? '#0369a1' : color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'cloud' && sh.points.length >= 2) {
                    const rx = Math.min(sh.points[0].x, sh.points[1].x);
                    const ry = Math.min(sh.points[0].y, sh.points[1].y);
                    const rw = Math.abs(sh.points[1].x - sh.points[0].x);
                    const rh = Math.abs(sh.points[1].y - sh.points[0].y);
                    return (
                      <path
                        key={key}
                        d={buildRevisionCloudPath(rx, ry, rw, rh)}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'circle' && sh.points.length >= 2) {
                    const r = Math.hypot(sh.points[1].x - sh.points[0].x, sh.points[1].y - sh.points[0].y);
                    return (
                      <circle
                        key={key}
                        cx={sh.points[0].x}
                        cy={sh.points[0].y}
                        r={r}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'line' && sh.points.length >= 2) {
                    return (
                      <line
                        key={key}
                        x1={sh.points[0].x}
                        y1={sh.points[0].y}
                        x2={sh.points[1].x}
                        y2={sh.points[1].y}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2.5}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if ((sh.kind === 'polygon' || sh.kind === 'area_measure') && sh.points.length >= 3) {
                    const cx = sh.points.reduce((s, p) => s + p.x, 0) / sh.points.length;
                    const cy = sh.points.reduce((s, p) => s + p.y, 0) / sh.points.length;
                    const areaLabel =
                      sh.kind === 'area_measure'
                        ? sh.textContent || computeCalibratedAreaLabel(sh.points, undefined, 1.414, isAr)
                        : null;
                    return (
                      <g key={key}>
                        <polygon
                          points={sh.points.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill={effectiveFill}
                          fillOpacity={fillOp}
                          stroke={color}
                          strokeWidth={sh.strokeWidth || 2}
                          strokeDasharray={dash}
                          vectorEffect="non-scaling-stroke"
                        />
                        {areaLabel && (
                          <g>
                            <rect x={cx - 4.2} y={cy - 1.5} width="8.4" height="3" rx="0.5" fill="#0f2237" stroke="#fbbf24" strokeWidth="0.3" />
                            <text x={cx} y={cy + 0.45} textAnchor="middle" fill="#fbbf24" fontSize="1.35" fontWeight="bold" fontFamily="monospace">
                              {areaLabel}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  }
                  if (sh.kind === 'triangle' && sh.points.length >= 2) {
                    const [p0, p1] = sh.points;
                    const minX = Math.min(p0.x, p1.x);
                    const maxX = Math.max(p0.x, p1.x);
                    const minY = Math.min(p0.y, p1.y);
                    const maxY = Math.max(p0.y, p1.y);
                    const midX = (minX + maxX) / 2;
                    return (
                      <polygon
                        key={key}
                        points={`${midX},${minY} ${maxX},${maxY} ${minX},${maxY}`}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if ((sh.kind === 'arrow' || sh.kind === 'double_arrow') && sh.points.length >= 2) {
                    const [a, b] = sh.points;
                    const angle = Math.atan2(b.y - a.y, b.x - a.x);
                    const hLen = 1.5;
                    const ax1 = b.x - hLen * Math.cos(angle - Math.PI / 6);
                    const ay1 = b.y - hLen * Math.sin(angle - Math.PI / 6);
                    const ax2 = b.x - hLen * Math.cos(angle + Math.PI / 6);
                    const ay2 = b.y - hLen * Math.sin(angle + Math.PI / 6);
                    const rev = angle + Math.PI;
                    const bx1 = a.x - hLen * Math.cos(rev - Math.PI / 6);
                    const by1 = a.y - hLen * Math.sin(rev - Math.PI / 6);
                    const bx2 = a.x - hLen * Math.cos(rev + Math.PI / 6);
                    const by2 = a.y - hLen * Math.sin(rev + Math.PI / 6);
                    return (
                      <g key={key}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={sh.strokeWidth || 2.5} strokeDasharray={dash} vectorEffect="non-scaling-stroke" />
                        <polygon points={`${b.x},${b.y} ${ax1},${ay1} ${ax2},${ay2}`} fill={color} />
                        {sh.kind === 'double_arrow' && (
                          <polygon points={`${a.x},${a.y} ${bx1},${by1} ${bx2},${by2}`} fill={color} />
                        )}
                      </g>
                    );
                  }
                  if (sh.kind === 'callout' && sh.points.length >= 2) {
                    const [p0, p1] = sh.points;
                    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
                    const hLen = 1.5;
                    const ax1 = p1.x - hLen * Math.cos(angle - Math.PI / 6);
                    const ay1 = p1.y - hLen * Math.sin(angle - Math.PI / 6);
                    const ax2 = p1.x - hLen * Math.cos(angle + Math.PI / 6);
                    const ay2 = p1.y - hLen * Math.sin(angle + Math.PI / 6);
                    const label = sh.textContent || sh.text || fallbackLabel || 'Note';
                    const boxW = Math.max(6.5, Math.min(24, label.length * 0.95 + 2.4));
                    return (
                      <g key={key}>
                        <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={color} strokeWidth={sh.strokeWidth || 2.5} vectorEffect="non-scaling-stroke" />
                        <polygon points={`${p1.x},${p1.y} ${ax1},${ay1} ${ax2},${ay2}`} fill={color} />
                        <rect x={p0.x - boxW / 2} y={p0.y - 1.4} width={boxW} height={2.8} rx={0.5} fill="#0f172a" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                        <text x={p0.x} y={p0.y + 0.45} textAnchor="middle" fill="#ffffff" fontSize="1.35" fontWeight="bold">
                          {label}
                        </text>
                      </g>
                    );
                  }
                  if (sh.kind === 'ruler' && sh.points.length >= 2) {
                    const [a, b] = sh.points;
                    const midX = (a.x + b.x) / 2;
                    const midY = (a.y + b.y) / 2;
                    const label = sh.textContent || `${Math.hypot(b.x - a.x, b.y - a.y).toFixed(1)}%`;
                    return (
                      <g key={key}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={sh.strokeWidth || 2.5} strokeDasharray="1.5 1" vectorEffect="non-scaling-stroke" />
                        <rect x={midX - 3.2} y={midY - 1.35} width="6.4" height="2.7" rx="0.5" fill="#0f2237" stroke="#fbbf24" strokeWidth="0.3" />
                        <text x={midX} y={midY + 0.45} textAnchor="middle" fill="#fbbf24" fontSize="1.3" fontWeight="bold" fontFamily="monospace">
                          {label}
                        </text>
                      </g>
                    );
                  }
                  if (sh.kind === 'freehand' && sh.points.length >= 2) {
                    return (
                      <polyline
                        key={key}
                        points={sh.points.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'textbox' && sh.points.length >= 2) {
                    const rx = Math.min(sh.points[0].x, sh.points[1].x);
                    const ry = Math.min(sh.points[0].y, sh.points[1].y);
                    const rw = Math.max(3, Math.abs(sh.points[1].x - sh.points[0].x));
                    const rh = Math.max(2, Math.abs(sh.points[1].y - sh.points[0].y));
                    return (
                      <g key={key}>
                        <rect x={rx} y={ry} width={rw} height={rh} rx={0.5} fill={fillC} fillOpacity={Math.max(0.85, fillOp)} stroke={color} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <text x={rx + rw / 2} y={ry + rh / 2 + 0.5} textAnchor="middle" fill="#0f172a" fontSize={sh.fontSize || 1.9} fontWeight="bold">
                          {sh.textContent || fallbackLabel}
                        </text>
                      </g>
                    );
                  }
                  if (sh.kind === 'text' && sh.points.length >= 1) {
                    return (
                      <text key={key} x={sh.points[0].x} y={sh.points[0].y} fill={color} fontSize={sh.fontSize || 2.2} fontWeight="bold">
                        {sh.textContent || sh.text || fallbackLabel}
                      </text>
                    );
                  }
                  if (sh.kind === 'ellipse' && sh.points.length >= 2) {
                    const cx = (sh.points[0].x + sh.points[1].x) / 2;
                    const cy = (sh.points[0].y + sh.points[1].y) / 2;
                    const rx = Math.max(0.8, Math.abs(sh.points[1].x - sh.points[0].x) / 2);
                    const ry = Math.max(0.8, Math.abs(sh.points[1].y - sh.points[0].y) / 2);
                    return (
                      <ellipse
                        key={key}
                        cx={cx}
                        cy={cy}
                        rx={rx}
                        ry={ry}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'diamond' && sh.points.length >= 2) {
                    const cx = (sh.points[0].x + sh.points[1].x) / 2;
                    const cy = (sh.points[0].y + sh.points[1].y) / 2;
                    const x0 = Math.min(sh.points[0].x, sh.points[1].x);
                    const x1 = Math.max(sh.points[0].x, sh.points[1].x);
                    const y0 = Math.min(sh.points[0].y, sh.points[1].y);
                    const y1 = Math.max(sh.points[0].y, sh.points[1].y);
                    return (
                      <polygon
                        key={key}
                        points={`${cx},${y0} ${x1},${cy} ${cx},${y1} ${x0},${cy}`}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray={dash}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'star' && sh.points.length >= 2) {
                    const cx = (sh.points[0].x + sh.points[1].x) / 2;
                    const cy = (sh.points[0].y + sh.points[1].y) / 2;
                    const outerR = Math.max(1.2, Math.hypot(sh.points[1].x - sh.points[0].x, sh.points[1].y - sh.points[0].y) / 2);
                    const innerR = outerR * 0.44;
                    const ptsStr = Array.from({ length: 10 }, (_, k) => {
                      const r = k % 2 === 0 ? outerR : innerR;
                      const a = -Math.PI / 2 + (k * Math.PI) / 5;
                      return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
                    }).join(' ');
                    return (
                      <polygon
                        key={key}
                        points={ptsStr}
                        fill={effectiveFill}
                        fillOpacity={fillOp}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'polyline' && sh.points.length >= 2) {
                    return (
                      <polyline
                        key={key}
                        points={sh.points.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2.5}
                        strokeDasharray={dash}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'centerline' && sh.points.length >= 2) {
                    return (
                      <line
                        key={key}
                        x1={sh.points[0].x}
                        y1={sh.points[0].y}
                        x2={sh.points[1].x}
                        y2={sh.points[1].y}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2}
                        strokeDasharray="4.2 1.4 1.1 1.4"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'dimension' && sh.points.length >= 2) {
                    const [a, b] = sh.points;
                    const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
                    const tk = 0.8;
                    const midX = (a.x + b.x) / 2;
                    const midY = (a.y + b.y) / 2;
                    const lbl = sh.textContent || `${Math.hypot(b.x - a.x, b.y - a.y).toFixed(1)}%`;
                    return (
                      <g key={key}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <line x1={a.x - tk * Math.cos(ang)} y1={a.y - tk * Math.sin(ang)} x2={a.x + tk * Math.cos(ang)} y2={a.y + tk * Math.sin(ang)} stroke={color} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <line x1={b.x - tk * Math.cos(ang)} y1={b.y - tk * Math.sin(ang)} x2={b.x + tk * Math.cos(ang)} y2={b.y + tk * Math.sin(ang)} stroke={color} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <rect x={midX - 3.2} y={midY - 1.2} width="6.4" height="2.4" rx="0.4" fill="#0f172a" />
                        <text x={midX} y={midY + 0.45} textAnchor="middle" fill="#ffffff" fontSize="1.25" fontWeight="bold" fontFamily="monospace">
                          {lbl}
                        </text>
                      </g>
                    );
                  }
                  if (sh.kind === 'hazard_zone' && sh.points.length >= 2) {
                    return (
                      <rect
                        key={key}
                        x={Math.min(sh.points[0].x, sh.points[1].x)}
                        y={Math.min(sh.points[0].y, sh.points[1].y)}
                        width={Math.max(1.2, Math.abs(sh.points[1].x - sh.points[0].x))}
                        height={Math.max(1.2, Math.abs(sh.points[1].y - sh.points[0].y))}
                        fill="url(#cadPrintHatchDiag)"
                        fillOpacity={0.55}
                        stroke={color}
                        strokeWidth={sh.strokeWidth || 2.5}
                        strokeDasharray="2.8 1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  }
                  if (sh.kind === 'check_mark' && sh.points.length >= 1) {
                    const cx = sh.points.length >= 2 ? (sh.points[0].x + sh.points[1].x) / 2 : sh.points[0].x;
                    const cy = sh.points.length >= 2 ? (sh.points[0].y + sh.points[1].y) / 2 : sh.points[0].y;
                    const r = sh.points.length >= 2 ? Math.max(1.2, Math.min(4.5, Math.hypot(sh.points[1].x - sh.points[0].x, sh.points[1].y - sh.points[0].y) / 2)) : 1.8;
                    return (
                      <g key={key}>
                        <circle cx={cx} cy={cy} r={r} fill="#10b981" fillOpacity={0.2} stroke="#059669" strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <polyline points={`${cx - r * 0.45},${cy + r * 0.05} ${cx - r * 0.1},${cy + r * 0.38} ${cx + r * 0.48},${cy - r * 0.32}`} fill="none" stroke="#059669" strokeWidth={sh.strokeWidth || 2.5} vectorEffect="non-scaling-stroke" />
                      </g>
                    );
                  }
                  if (sh.kind === 'cross_mark' && sh.points.length >= 1) {
                    const cx = sh.points.length >= 2 ? (sh.points[0].x + sh.points[1].x) / 2 : sh.points[0].x;
                    const cy = sh.points.length >= 2 ? (sh.points[0].y + sh.points[1].y) / 2 : sh.points[0].y;
                    const r = sh.points.length >= 2 ? Math.max(1.2, Math.min(4.5, Math.hypot(sh.points[1].x - sh.points[0].x, sh.points[1].y - sh.points[0].y) / 2)) : 1.8;
                    return (
                      <g key={key}>
                        <circle cx={cx} cy={cy} r={r} fill="#dc2626" fillOpacity={0.18} stroke="#dc2626" strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <line x1={cx - r * 0.4} y1={cy - r * 0.4} x2={cx + r * 0.4} y2={cy + r * 0.4} stroke="#dc2626" strokeWidth={sh.strokeWidth || 2.5} vectorEffect="non-scaling-stroke" />
                        <line x1={cx + r * 0.4} y1={cy - r * 0.4} x2={cx - r * 0.4} y2={cy + r * 0.4} stroke="#dc2626" strokeWidth={sh.strokeWidth || 2.5} vectorEffect="non-scaling-stroke" />
                      </g>
                    );
                  }
                  if (sh.kind === 'stamp_badge' && sh.points.length >= 1) {
                    const rx = sh.points.length >= 2 ? Math.min(sh.points[0].x, sh.points[1].x) : sh.points[0].x - 3.5;
                    const ry = sh.points.length >= 2 ? Math.min(sh.points[0].y, sh.points[1].y) : sh.points[0].y - 1.4;
                    const rw = sh.points.length >= 2 ? Math.max(5.5, Math.abs(sh.points[1].x - sh.points[0].x)) : 7;
                    const rh = sh.points.length >= 2 ? Math.max(2.4, Math.abs(sh.points[1].y - sh.points[0].y)) : 2.8;
                    return (
                      <g key={key}>
                        <rect x={rx} y={ry} width={rw} height={rh} rx={0.4} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
                        <text x={rx + rw / 2} y={ry + rh / 2 + 0.45} textAnchor="middle" fill={color} fontSize="1.3" fontWeight="bold" fontFamily="monospace">
                          {sh.textContent || 'APPROVED'}
                        </text>
                      </g>
                    );
                  }
                  return null;
                };

                return (
                  <>
                    {sketchList.map((sk, idx) => renderPrintShape(sk, `psk-${sk.id || idx}`, '#b47728', sk.textContent || ''))}
                    {activeObservations.map((obs) => {
                      const fallbackColor = discMap.get(obs.disciplineId)?.color || '#b47728';
                      const fallbackLabel = obs.pinCustomText || obs.serialNumber;
                      return (
                        <React.Fragment key={`ps-${obs.id}`}>
                          {obs.annotationShape && renderPrintShape(obs.annotationShape, `sh-${obs.id}`, fallbackColor, fallbackLabel)}
                          {obs.extraShapes?.map((ex, idx) => renderPrintShape(ex, `ex-${obs.id}-${idx}`, fallbackColor, fallbackLabel))}
                        </React.Fragment>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
            {activeObservations.map((obs) => {
              const disc = discMap.get(obs.disciplineId);
              const color = disc?.color || '#b47728';
              return (
                <div
                  key={obs.id}
                  style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%`, transform: 'translate(-50%, -50%)' }}
                  className="absolute flex flex-col items-center"
                >
                  <div className="w-3 h-3 rounded-full border-2 border-white shadow" style={{ backgroundColor: color }} />
                  <span className="mt-0.5 px-1 bg-slate-900 text-white text-[8px] font-mono font-bold rounded leading-tight whitespace-nowrap">
                    {obs.pinCustomText ? `${obs.serialNumber} · ${obs.pinCustomText}` : obs.serialNumber}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="border border-slate-800 rounded-md overflow-hidden">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
              <thead>
                <tr className="bg-[#0f2237] text-white font-bold">
                  <th className="p-1.5 text-center w-8">#</th>
                  <th className="p-1.5">{isAr ? 'الرقم' : 'ID'}</th>
                  <th className="p-1.5">{isAr ? 'التخصص' : 'Discipline'}</th>
                  <th className="p-1.5">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
                  <th className="p-1.5">{isAr ? 'الموقع' : 'Zone'}</th>
                  <th className="p-1.5 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeObservations.map((obs, idx) => {
                  const disc = discMap.get(obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);
                  return (
                    <tr key={obs.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="p-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="p-1.5 font-mono font-bold">{obs.serialNumber}</td>
                      <td className="p-1.5 font-semibold">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                      <td className="p-1.5 font-bold">{obs.title}</td>
                      <td className="p-1.5">{obs.locationZone}</td>
                      <td className="p-1.5 text-center font-bold">{isAr ? statusInfo.textAr : statusInfo.textEn}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Full Punch List Table */
        <div className={`${showBorders ? 'border border-slate-800' : 'border border-slate-300'} rounded-md overflow-hidden`}>
          <table className={`w-full ${isAr ? 'text-right' : 'text-left'} border-collapse text-[11px]`}>
            <thead>
              <tr className="bg-[#0f2237] text-white font-bold border-b border-slate-900">
                <th className="p-2 text-center w-8">#</th>
                <th className="p-2 whitespace-nowrap">{isAr ? 'الرقم' : 'Serial ID'}</th>
                {showDiscCol && <th className="p-2 whitespace-nowrap">{isAr ? 'التخصص' : 'Discipline'}</th>}
                {showSubDiscCol && <th className="p-2 whitespace-nowrap">{isAr ? 'نوع البند' : 'Sub-Discipline'}</th>}
                <th className="p-2 whitespace-nowrap">{isAr ? 'الموقع' : 'Zone'}</th>
                <th className="p-2">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
                {showPhotosCol && <th className="p-2 text-center w-64">{isAr ? 'الصور المرفقة' : 'Photos'}</th>}
                <th className="p-2 text-center whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>
                {showCreatedCol && <th className="p-2 text-center whitespace-nowrap">{isAr ? 'تاريخ الرصد' : 'Created'}</th>}
                {showClosedCol && <th className="p-2 text-center whitespace-nowrap">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(() => {
                const colSpan =
                  5 +
                  (showDiscCol ? 1 : 0) +
                  (showSubDiscCol ? 1 : 0) +
                  (showPhotosCol ? 1 : 0) +
                  (showCreatedCol ? 1 : 0) +
                  (showClosedCol ? 1 : 0);
                let rowCounter = 0;
                return activePartitions.map((group) => (
                  <React.Fragment key={group.key}>
                    {groupBy !== 'none' && (
                      <tr className="bg-slate-200 text-slate-900 font-bold">
                        <td colSpan={colSpan} className="px-2 py-1.5 text-[11px]">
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
                      const allPhotos = obs.photos || [];
                      const firstAfter = allPhotos.find(p => p.stage === 'after');
                      const firstReopen = allPhotos.find(p => p.stage === 'reopen');
                      const photosToShow = selectObservationPhotosForPrint(allPhotos, photoMode);

                      return (
                        <tr
                          key={obs.id}
                          className={`${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} gem-avoid-break`}
                          style={printSettings.colorCodedRows && disc?.color ? { backgroundColor: `${disc.color}14` } : undefined}
                        >
                          <td className="p-2 text-center font-mono text-slate-500">{rowCounter}</td>
                          <td className="p-2 font-mono font-bold text-slate-900 whitespace-nowrap">{obs.serialNumber}</td>
                          {showDiscCol && <td className="p-2 font-bold whitespace-nowrap">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>}
                          {showSubDiscCol && <td className="p-2 font-semibold whitespace-nowrap text-slate-700">{obs.subDiscipline || '-'}</td>}
                          <td className="p-2 whitespace-nowrap">{obs.locationZone}</td>
                          <td className="p-2">
                            <div className="font-bold text-slate-900">{obs.title}</div>
                            {obs.description && <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">{obs.description}</div>}
                            {(obs.assignedTo || obs.contractor) && (
                              <div className="text-[9.5px] text-slate-700 mt-0.5 font-medium">
                                {isAr ? 'المسؤول:' : 'Assignee:'} {obs.assignedTo || obs.contractor}
                              </div>
                            )}
                          </td>
                          {showPhotosCol && (
                            <td className="p-2 text-center">
                              {photosToShow.length > 0 ? (
                                <div className="flex flex-col items-center gap-1.5">
                                  {photosToShow.map((p, pIdx) => {
                                    const isAfter = p.stage === 'after';
                                    const isReopen = p.stage === 'reopen';
                                    const hasStageSplit = Boolean(firstAfter || firstReopen);
                                    return (
                                      <div key={p.id || pIdx} className="space-y-0.5">
                                        {hasStageSplit && (
                                          <div
                                            className={`text-[8px] font-bold px-1 rounded text-white ${
                                              isAfter ? 'bg-emerald-600' : isReopen ? 'bg-orange-600' : 'bg-amber-600'
                                            }`}
                                          >
                                            {isAfter
                                              ? isAr ? 'بعد التلافي' : 'After'
                                              : isReopen
                                              ? isAr ? 'إعادة فتح' : 'Re-open'
                                              : isAr ? 'قبل التلافي' : 'Before'}
                                          </div>
                                        )}
                                        {(() => {
                                          const phSrc = (p.markedUpUrl || p.annotatedUrl || p.originalUrl || '').trim();
                                          return phSrc ? (
                                            <img
                                              src={phSrc}
                                              alt=""
                                              className={`w-full max-h-24 object-contain ${
                                                printSettings.framelessPhotos !== false ? '' : 'rounded border border-slate-300 bg-white'
                                              }`}
                                            />
                                          ) : null;
                                        })()}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span className="text-slate-300 text-[10px]">-</span>
                              )}
                            </td>
                          )}
                          <td className="p-2 text-center font-bold whitespace-nowrap">
                            <div>{isAr ? statusInfo.textAr : statusInfo.textEn}</div>
                            {overdue && (
                              <div className="text-[9px] font-bold text-red-700">
                                {isAr ? 'متأخرة' : 'Overdue'}
                              </div>
                            )}
                          </td>
                          {showCreatedCol && <td className="p-2 text-center font-mono text-[10px] whitespace-nowrap text-slate-700">{obs.createdAt || '-'}</td>}
                          {showClosedCol && (
                            <td className="p-2 text-center font-mono text-[10px] whitespace-nowrap text-emerald-700 font-bold">
                              {obs.closedAt || '-'}
                            </td>
                          )}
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
  );
};
