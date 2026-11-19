import React from 'react';
import { Discipline, Observation, PrintSettings, ProjectMetadata } from '../types';
import { getStatusLabel } from '../utils/helpers';
import { buildDynamicPrintCss, getPhotoGridCssClass } from '../utils/printEngine';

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

  const isSingle = Boolean(singleObservation) || printSettings.reportType === 'single_notice';
  const isSummary = !singleObservation && printSettings.reportType === 'summary_report';
  const isPlanSheet = !singleObservation && printSettings.reportType === 'plan_sheet';

  const photoMode = printSettings.photoMode || 'all';
  const photoGrid = printSettings.photoGridCount || 2;
  const showBorders = printSettings.showBorders !== false;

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

      {/* 1. Official Header with Logos */}
      {printSettings.includeLogos && (
        <div className={`${showBorders ? 'border-2 border-slate-900' : 'border-b border-slate-300'} p-3 mb-4 rounded-md`}>
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-2" dir="ltr">
            <div className="flex items-center">
              <img
                src="/assets/aistudio/gem_official_logo.jpg"
                alt={isAr ? 'المتحف المصري الكبير' : 'Grand Egyptian Museum'}
                className="h-11 w-auto object-contain"
              />
            </div>

            <div className="text-center px-4 py-1 border border-slate-300 rounded bg-slate-50">
              <span className="text-sm font-black text-slate-900 block">{getDocumentTitle()}</span>
              <span className="text-[10px] text-slate-600 font-mono">
                {isAr ? 'رقم اللوحة المعتمدة:' : 'Drawing No.:'} {project.drawingNumber}
              </span>
            </div>

            <div className="flex items-center">
              <img
                src="/assets/aistudio/hill_ehaf_official_logo.jpg"
                alt={isAr ? 'هيل إنترناشونال - إيهاب' : 'Hill International - EHAF'}
                className="h-9 w-auto object-contain"
              />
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
          const photosToRender = photoMode === 'first' ? (obs.photos || []).slice(0, 1) : obs.photos || [];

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
                    <td className="p-2 bg-slate-100 font-bold w-36 border-e border-slate-300">{isAr ? 'البند والتخصص:' : 'Discipline:'}</td>
                    <td className="p-2 font-bold border-e border-slate-300">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                    <td className="p-2 bg-slate-100 font-bold w-36 border-e border-slate-300">{isAr ? 'الموقع والمنطقة:' : 'Location Zone:'}</td>
                    <td className="p-2">{obs.locationZone}</td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'تاريخ الرصد:' : 'Date Recorded:'}</td>
                    <td className="p-2 font-mono border-e border-slate-300">{obs.createdAt}</td>
                    <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'إحداثيات المخطط:' : 'Plan Coordinates:'}</td>
                    <td className="p-2 font-mono" dir="ltr">
                      X: {obs.pin.x.toFixed(1)}% | Y: {obs.pin.y.toFixed(1)}%
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2 bg-slate-100 font-bold border-e border-slate-300">{isAr ? 'وصف الملاحظة:' : 'Observation Description:'}</td>
                    <td className="p-2 leading-relaxed" colSpan={3}>{obs.description}</td>
                  </tr>
                </tbody>
              </table>

              {printSettings.includePhotos && photosToRender.length > 0 && (
                <div>
                  <h4 className="font-bold text-xs mb-2 text-slate-800">
                    {isAr ? 'الصور الميدانية المرفقة والتوضيحات:' : 'Attached Field Photographs:'}
                  </h4>
                  <div className={`grid ${getPhotoGridCssClass(photoGrid)} gap-3`}>
                    {photosToRender.map((ph, idx) => (
                      <div key={ph.id || idx} className="border border-slate-300 rounded p-2 text-center bg-white gem-avoid-break">
                        <img
                          src={ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl}
                          alt=""
                          className="max-h-52 w-full object-contain mx-auto rounded"
                        />
                        {ph.caption && <p className="text-[10px] text-slate-700 mt-1.5 font-semibold">{ph.caption}</p>}
                      </div>
                    ))}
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
            <img src={project.blueprintUrl} alt={project.drawingNumber} className="w-full h-auto block" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              {activeObservations.map((obs) => {
                const sh = obs.annotationShape;
                if (!sh || sh.kind === 'pin' || sh.points.length < 1) return null;
                const color = sh.strokeColor || discMap.get(obs.disciplineId)?.color || '#b47728';
                if (sh.kind === 'rect' || sh.kind === 'highlight_area' || sh.kind === 'water_area') {
                  if (sh.points.length < 2) return null;
                  const fillC = sh.kind === 'water_area' ? '#0284c7' : sh.fillColor || color;
                  return (
                    <rect
                      key={`sh-${obs.id}`}
                      x={Math.min(sh.points[0].x, sh.points[1].x)}
                      y={Math.min(sh.points[0].y, sh.points[1].y)}
                      width={Math.abs(sh.points[1].x - sh.points[0].x)}
                      height={Math.abs(sh.points[1].y - sh.points[0].y)}
                      fill={fillC}
                      fillOpacity={sh.fillOpacity ?? 0.24}
                      stroke={sh.kind === 'water_area' ? '#0369a1' : color}
                      strokeWidth={sh.strokeWidth || 2}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                if (sh.kind === 'circle' && sh.points.length >= 2) {
                  const r = Math.hypot(sh.points[1].x - sh.points[0].x, sh.points[1].y - sh.points[0].y);
                  return (
                    <circle
                      key={`sh-${obs.id}`}
                      cx={sh.points[0].x}
                      cy={sh.points[0].y}
                      r={r}
                      fill={color}
                      fillOpacity={sh.fillOpacity ?? 0.22}
                      stroke={color}
                      strokeWidth={sh.strokeWidth || 2}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                if (sh.kind === 'line' && sh.points.length >= 2) {
                  return (
                    <line
                      key={`sh-${obs.id}`}
                      x1={sh.points[0].x}
                      y1={sh.points[0].y}
                      x2={sh.points[1].x}
                      y2={sh.points[1].y}
                      stroke={color}
                      strokeWidth={sh.strokeWidth || 3}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                if (sh.kind === 'polygon' && sh.points.length >= 3) {
                  return (
                    <polygon
                      key={`sh-${obs.id}`}
                      points={sh.points.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill={color}
                      fillOpacity={sh.fillOpacity ?? 0.22}
                      stroke={color}
                      strokeWidth={sh.strokeWidth || 2}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                return null;
              })}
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
                <th className="p-2 whitespace-nowrap">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                <th className="p-2 whitespace-nowrap">{isAr ? 'الموقع' : 'Zone'}</th>
                <th className="p-2">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
                {printSettings.includePhotos && <th className="p-2 text-center w-64">{isAr ? 'الصور المرفقة' : 'Photos'}</th>}
                <th className="p-2 text-center whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-2 text-center whitespace-nowrap">{isAr ? 'تاريخ الرصد' : 'Created'}</th>
                <th className="p-2 text-center whitespace-nowrap">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeObservations.map((obs, idx) => {
                const disc = discMap.get(obs.disciplineId);
                const statusInfo = getStatusLabel(obs.status);
                const photosToShow = photoMode === 'first' ? (obs.photos || []).slice(0, 1) : obs.photos || [];

                return (
                  <tr key={obs.id} className={`${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} gem-avoid-break`}>
                    <td className="p-2 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-2 font-mono font-bold text-slate-900 whitespace-nowrap">{obs.serialNumber}</td>
                    <td className="p-2 font-bold whitespace-nowrap">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                    <td className="p-2 whitespace-nowrap">{obs.locationZone}</td>
                    <td className="p-2">
                      <div className="font-bold text-slate-900">{obs.title}</div>
                      {obs.description && <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">{obs.description}</div>}
                    </td>
                    {printSettings.includePhotos && (
                      <td className="p-2 text-center">
                        {photosToShow.length > 0 ? (
                          <div className={`grid ${photoMode === 'first' ? 'grid-cols-1' : getPhotoGridCssClass(photoGrid)} gap-1.5`}>
                            {photosToShow.map((p, pIdx) => (
                              <img
                                key={p.id || pIdx}
                                src={p.markedUpUrl || p.annotatedUrl || p.originalUrl}
                                alt=""
                                className="w-full max-h-24 object-contain rounded border border-slate-300 bg-white"
                              />
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-300 text-[10px]">-</span>
                        )}
                      </td>
                    )}
                    <td className="p-2 text-center font-bold whitespace-nowrap">{isAr ? statusInfo.textAr : statusInfo.textEn}</td>
                    <td className="p-2 text-center font-mono text-[10px] whitespace-nowrap text-slate-700">{obs.createdAt || '-'}</td>
                    <td className="p-2 text-center font-mono text-[10px] whitespace-nowrap text-emerald-700 font-bold">
                      {obs.closedAt || '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
