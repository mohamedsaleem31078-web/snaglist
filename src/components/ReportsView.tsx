import React, { useState } from 'react';
import {
  FileText, Printer, FileSpreadsheet, ArrowRight, ArrowLeft
} from 'lucide-react';
import { Discipline, Observation, ProjectMetadata } from '../types';
import { getStatusLabel, exportToRichExcel, exportObservationsToWordDoc } from '../utils/helpers';

interface ReportsViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  onTriggerPrint: () => void;
  onSelectObservation: (obs: Observation) => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  project,
  observations,
  disciplines,
  onTriggerPrint,
  onSelectObservation,
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [reportType, setReportType] = useState<'punch_list' | 'son_cards' | 'executive' | 'zones' | 'open_followup'>('punch_list');
  const [filterDiscipline, setFilterDiscipline] = useState('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterZone, setFilterZone] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const discMap = new Map(disciplines.map(d => [d.id, d]));
  const zones = Array.from(new Set(observations.map(o => o.locationZone).filter(Boolean)));

  const filtered = observations.filter(obs => {
    if (filterDiscipline !== 'all' && obs.disciplineId !== filterDiscipline) return false;
    if (filterStatus !== 'all' && obs.status !== filterStatus) return false;
    if (filterZone !== 'all' && obs.locationZone !== filterZone) return false;
    if (dateFrom && obs.createdAt < dateFrom) return false;
    if (dateTo && obs.createdAt > dateTo) return false;
    return true;
  });

  const closedCount = filtered.filter(o => o.status === 'closed').length;
  const resolutionRate = filtered.length > 0 ? Math.round((closedCount / filtered.length) * 100) : 0;

  const pendingObservations = filtered.filter(o => o.status !== 'closed');

  const disciplineKPIs = disciplines.map(d => {
    const items = filtered.filter(o => o.disciplineId === d.id);
    const closed = items.filter(o => o.status === 'closed').length;
    const open = items.filter(o => o.status === 'open').length;
    const inProgress = items.filter(o => o.status === 'in_progress').length;
    const verified = items.filter(o => o.status === 'verified').length;
    return {
      discipline: d,
      total: items.length,
      open,
      inProgress,
      verified,
      closed,
      rate: items.length > 0 ? Math.round((closed / items.length) * 100) : 0,
    };
  });

  const zoneKPIs = zones.map(z => {
    const items = filtered.filter(o => o.locationZone === z);
    const closed = items.filter(o => o.status === 'closed').length;
    return {
      zone: z,
      total: items.length,
      open: items.filter(o => o.status === 'open').length,
      inProgress: items.filter(o => o.status === 'in_progress').length,
      closed,
      rate: items.length > 0 ? Math.round((closed / items.length) * 100) : 0,
    };
  }).sort((a, b) => b.total - a.total);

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
    }
  };

  return (
    <div className="space-y-4 text-slate-800" dir={isAr ? 'rtl' : 'ltr'}>

      {/* 1. Top Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors"
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-600" />
              <span>{isAr ? 'مركز تقارير المشروع والطباعة الرسمية' : 'Project Reports & Official Printing'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr
                ? 'إصدار ومراجعة تقارير متابعة الأعمال المعتمدة بشعارات المتحف المصري الكبير وإيهاب وهيل إنترناشونال'
                : 'Generate and preview executive engineering reports with official project headers'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              exportToRichExcel(
                filtered,
                disciplines,
                project,
                `GEM-Report-${reportType}.xls`,
                language
              )
            }
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>{isAr ? 'تصدير إكسيل منسق' : 'Export Excel'}</span>
          </button>

          <button
            onClick={() => exportObservationsToWordDoc(filtered, disciplines, project, language)}
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <FileText className="w-4 h-4 text-blue-600" />
            <span>{isAr ? 'تصدير Word' : 'Export Word'}</span>
          </button>

          <button
            onClick={onTriggerPrint}
            className="px-4 py-2 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? 'معاينة وطباعة التقرير' : 'Print Preview & Export'}</span>
          </button>
        </div>
      </div>

      {/* 2. Report Type Tabs & Filter Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm space-y-3 no-print">

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-100">
          {[
            { id: 'punch_list', label: isAr ? '1. سجل الحصر الشامل' : '1. Full Punch List' },
            { id: 'son_cards', label: isAr ? '2. إخطارات المعاينة بالصور' : '2. Photo Observation Notices' },
            { id: 'executive', label: isAr ? '3. ملخص التخصصات والأعمال' : '3. Discipline KPIs' },
            { id: 'zones', label: isAr ? '4. توزيع المناطق والمواقع' : '4. Location Zones' },
            { id: 'open_followup', label: isAr ? '5. الملاحظات القائمة للمتابعة' : '5. Pending Follow-Up' },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setReportType(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                reportType === t.id
                  ? 'bg-[#0f2237] text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div>
            <label className="block text-slate-500 text-[10px] mb-1 font-semibold">{isAr ? 'التخصص:' : 'Discipline:'}</label>
            <select
              value={filterDiscipline}
              onChange={e => setFilterDiscipline(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-medium"
            >
              <option value="all">{isAr ? `كافة التخصصات (${disciplines.length})` : `All Disciplines (${disciplines.length})`}</option>
              {disciplines.map(d => (
                <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-500 text-[10px] mb-1 font-semibold">{isAr ? 'الحالة:' : 'Status:'}</label>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-medium"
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
          </div>

          <div>
            <label className="block text-slate-500 text-[10px] mb-1 font-semibold">{isAr ? 'الموقع:' : 'Zone:'}</label>
            <select
              value={filterZone}
              onChange={e => setFilterZone(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-medium"
            >
              <option value="all">{isAr ? `كافة المواقع (${zones.length})` : `All Zones (${zones.length})`}</option>
              {zones.map(z => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-500 text-[10px] mb-1 font-semibold">{isAr ? 'الفترة الزمنية:' : 'Date Range:'}</label>
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="w-1/2 bg-slate-50 border border-slate-300 rounded px-1.5 py-1 font-mono text-[10px]"
              />
              <span className="text-slate-400">←</span>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="w-1/2 bg-slate-50 border border-slate-300 rounded px-1.5 py-1 font-mono text-[10px]"
              />
            </div>
          </div>
        </div>

      </div>

      {/* 3. Official Report Document Sheet */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-md p-6 space-y-6">

        {/* Official Header: Physical Left GEM, Physical Right Hill-EHAF */}
        <div className="border-b-2 border-slate-900 pb-4">
          <div className="flex items-center justify-between gap-4" dir="ltr">
            <img
              src="/assets/aistudio/gem_official_logo.jpg"
              alt={isAr ? 'المتحف المصري الكبير' : 'Grand Egyptian Museum'}
              className="h-12 sm:h-14 w-auto object-contain"
            />

            <div className="text-center">
              <span className="text-base font-black text-slate-900 block">
                {isAr ? 'إدارة تنفيذ مشروع المتحف المصري الكبير' : 'GEM Construction Management'}
              </span>
              <span className="text-xs font-bold text-amber-700 block mt-0.5">
                {getReportSubtitle()}
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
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
            <div><strong>{isAr ? 'تاريخ التقرير:' : 'Report Date:'}</strong> {new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}</div>
            <div><strong>{isAr ? 'إجمالي البنود:' : 'Total Items:'}</strong> {filtered.length}</div>
            <div><strong>{isAr ? 'مغلقة ومعتمدة:' : 'Closed:'}</strong> {closedCount} ({resolutionRate}%)</div>
            <div><strong>{isAr ? 'الاستشاري المشرف:' : 'Consultant:'}</strong> {isAr ? 'المكتب الاستشاري إيهاب' : 'EHAF Consulting Engineers'}</div>
          </div>
        </div>

        {/* Report Type 1: Punch List Register */}
        {reportType === 'punch_list' && (
          <div className="overflow-x-auto">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
              <thead className="bg-[#0f2237] text-white text-[11px] font-bold">
                <tr>
                  <th className="p-2 border border-slate-300">{isAr ? 'الرقم التسلسلي' : 'Serial ID'}</th>
                  <th className="p-2 border border-slate-300">{isAr ? 'البند والتخصص' : 'Discipline'}</th>
                  <th className="p-2 border border-slate-300">{isAr ? 'الموقع' : 'Zone'}</th>
                  <th className="p-2 border border-slate-300">{isAr ? 'نوع البند والوصف الفني' : 'Work Item & Description'}</th>
                  <th className="p-2 border border-slate-300 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الرصد' : 'Date'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map(obs => {
                  const disc = discMap.get(obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);

                  return (
                    <tr
                      key={obs.id}
                      onClick={() => onSelectObservation(obs)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="p-2 font-mono font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                        {obs.serialNumber}
                      </td>
                      <td className="p-2 border border-slate-200 whitespace-nowrap font-semibold">
                        {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}
                      </td>
                      <td className="p-2 border border-slate-200 text-slate-600 whitespace-nowrap">
                        {obs.locationZone}
                      </td>
                      <td className="p-2 border border-slate-200">
                        <div className="font-bold text-slate-900">{obs.title}</div>
                        {obs.description && <div className="text-[11px] text-slate-600 mt-0.5">{obs.description}</div>}
                      </td>
                      <td className="p-2 border border-slate-200 whitespace-nowrap text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.pillBg} ${statusInfo.pillText}`}>
                          {isAr ? statusInfo.textAr : statusInfo.textEn}
                        </span>
                      </td>
                      <td className="p-2 border border-slate-200 font-mono text-[11px] text-slate-500 whitespace-nowrap text-center">
                        {obs.createdAt}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Report Type 2: Photo Observation Notices */}
        {reportType === 'son_cards' && (
          <div className="space-y-6">
            {filtered.map(obs => {
              const disc = discMap.get(obs.disciplineId);
              const statusInfo = getStatusLabel(obs.status);

              return (
                <div key={obs.id} className="border-2 border-slate-300 rounded-xl p-4 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm bg-[#0f2237] text-white px-2.5 py-1 rounded">
                        {obs.serialNumber}
                      </span>
                      <span className="font-bold text-sm text-slate-900">
                        {obs.title}
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${statusInfo.pillBg} ${statusInfo.pillText}`}>
                      {isAr ? statusInfo.textAr : statusInfo.textEn}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white p-2.5 rounded border border-slate-200">
                    <div><strong>{isAr ? 'البند والتخصص:' : 'Discipline:'}</strong> {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</div>
                    <div><strong>{isAr ? 'الموقع:' : 'Zone:'}</strong> {obs.locationZone}</div>
                    <div><strong>{isAr ? 'تاريخ الرصد:' : 'Date:'}</strong> {obs.createdAt}</div>
                  </div>

                  <p className="text-xs text-slate-700 bg-white p-3 rounded border border-slate-200 leading-relaxed">
                    <strong>{isAr ? 'الوصف الفني:' : 'Description:'}</strong> {obs.description}
                  </p>

                  {obs.photos && obs.photos.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {obs.photos.map((p, idx) => (
                        <div key={p.id || idx} className="border border-slate-200 rounded bg-white p-2 text-center">
                          <img
                            src={p.markedUpUrl || p.annotatedUrl || p.originalUrl}
                            alt=""
                            className="max-h-56 mx-auto object-contain rounded mb-1"
                          />
                          {p.caption && (
                            <span className="text-[11px] font-semibold text-slate-700 block">
                              {isAr ? `صورة #${idx + 1}: ` : `Photo #${idx + 1}: `}{p.caption}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Report Type 3: Discipline KPIs Summary */}
        {reportType === 'executive' && (
          <div className="overflow-x-auto">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
              <thead className="bg-[#0f2237] text-white text-[11px] font-bold">
                <tr>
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
                {disciplineKPIs.map(row => (
                  <tr key={row.discipline.id} className="hover:bg-slate-50">
                    <td className="p-2.5 border border-slate-200 font-bold text-slate-900">
                      {isAr ? row.discipline.nameAr : row.discipline.nameEn}
                    </td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold">
                      {row.discipline.code}
                    </td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold">{row.total}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-red-600 font-bold">{row.open}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-amber-600 font-bold">{row.inProgress}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-blue-600 font-bold">{row.verified}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-emerald-700 font-bold">{row.closed}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold">{row.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Report Type 4: Zones Breakdown */}
        {reportType === 'zones' && (
          <div className="overflow-x-auto">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
              <thead className="bg-[#0f2237] text-white text-[11px] font-bold">
                <tr>
                  <th className="p-2.5 border border-slate-300">{isAr ? 'المنطقة / الموقع' : 'Location Zone'}</th>
                  <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الإجمالي' : 'Total'}</th>
                  <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مفتوحة' : 'Open'}</th>
                  <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'قيد المعالجة' : 'In Progress'}</th>
                  <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'مغلقة' : 'Closed'}</th>
                  <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'نسبة الإغلاق' : 'Closure Rate'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {zoneKPIs.map(row => (
                  <tr key={row.zone} className="hover:bg-slate-50">
                    <td className="p-2.5 border border-slate-200 font-bold text-slate-900">{row.zone}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold">{row.total}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-red-600 font-bold">{row.open}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-amber-600 font-bold">{row.inProgress}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono text-emerald-700 font-bold">{row.closed}</td>
                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold">{row.rate}%</td>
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
              <div className="p-8 text-center text-slate-500 font-bold text-xs">
                {isAr ? 'تم إغلاق كافة الملاحظات المحددة بالكامل' : 'All filtered observations have been closed'}
              </div>
            ) : (
              <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border border-slate-300`}>
                <thead className="bg-[#0f2237] text-white text-[11px] font-bold">
                  <tr>
                    <th className="p-2 border border-slate-300">{isAr ? 'الرقم التسلسلي' : 'Serial ID'}</th>
                    <th className="p-2 border border-slate-300">{isAr ? 'التخصص' : 'Discipline'}</th>
                    <th className="p-2 border border-slate-300">{isAr ? 'الموقع' : 'Zone'}</th>
                    <th className="p-2 border border-slate-300">{isAr ? 'الملاحظة والوصف' : 'Observation'}</th>
                    <th className="p-2 border border-slate-300 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="p-2 border border-slate-300 text-center">{isAr ? 'تاريخ الرصد' : 'Created'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pendingObservations.map(obs => {
                    const disc = discMap.get(obs.disciplineId);
                    const statusInfo = getStatusLabel(obs.status);
                    return (
                      <tr
                        key={obs.id}
                        onClick={() => onSelectObservation(obs)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="p-2 border border-slate-200 font-mono font-bold">{obs.serialNumber}</td>
                        <td className="p-2 border border-slate-200 font-semibold">{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</td>
                        <td className="p-2 border border-slate-200">{obs.locationZone}</td>
                        <td className="p-2 border border-slate-200">
                          <div className="font-bold text-slate-900">{obs.title}</div>
                          {obs.description && <div className="text-[11px] text-slate-600">{obs.description}</div>}
                        </td>
                        <td className="p-2 border border-slate-200 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.pillBg} ${statusInfo.pillText}`}>
                            {isAr ? statusInfo.textAr : statusInfo.textEn}
                          </span>
                        </td>
                        <td className="p-2 border border-slate-200 font-mono text-center">{obs.createdAt}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

      </div>

    </div>
  );
};
