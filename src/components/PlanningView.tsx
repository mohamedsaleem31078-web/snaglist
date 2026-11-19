import React, { useState, useMemo } from 'react';
import { 
  Calendar, Plus, Search, Filter, Edit, Trash2,
  Upload, Download, Printer, BarChart2, Table as TableIcon, ArrowRight, ArrowLeft, X, FileText
} from 'lucide-react';
import { Discipline, PlanningActivity, ProjectMetadata } from '../types';
import { exportHtmlToWordDoc } from '../utils/helpers';
import { exportPlanningGanttXlsx } from '../utils/excelExportV6';

interface PlanningViewProps {
  project: ProjectMetadata;
  activities: PlanningActivity[];
  disciplines: Discipline[];
  onAddActivity: (activity: PlanningActivity) => void;
  onUpdateActivity: (activity: PlanningActivity) => void;
  onDeleteActivity: (id: string) => void;
  onBulkImportActivities?: (imported: PlanningActivity[]) => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
}

export const PlanningView: React.FC<PlanningViewProps> = ({
  project,
  activities,
  disciplines,
  onAddActivity,
  onUpdateActivity,
  onDeleteActivity,
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [viewMode, setViewMode] = useState<'table' | 'gantt'>('gantt');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [disciplineFilter, setDisciplineFilter] = useState('all');

  // New activity form modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingActivity, setEditingActivity] = useState<PlanningActivity | null>(null);

  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id || 'arch');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [plannedEndDate, setPlannedEndDate] = useState('');
  const [actualProgress, setActualProgress] = useState(50);
  const [status, setStatus] = useState<PlanningActivity['status']>('on_track');
  const [contractor, setContractor] = useState(project.contractor);
  const [zone, setZone] = useState('Piazza');

  const [quickStatusTab, setQuickStatusTab] = useState<'all' | 'started' | 'not_started' | 'delayed' | 'completed'>('all');

  // Print Preview Studio State
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [printLang, setPrintLang] = useState<'ar' | 'en'>(language);
  const [printMode, setPrintMode] = useState<'gantt' | 'table'>('table');
  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [showPrintHeader, setShowPrintHeader] = useState(true);
  const [showPrintStats, setShowPrintStats] = useState(true);
  const [scheduleNotice, setScheduleNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const discMap = useMemo(() => new Map(disciplines.map(d => [d.id, d])), [disciplines]);

  const filtered = useMemo(() => {
    return activities.filter(a => {
      // Quick status tab
      if (quickStatusTab === 'started' && (a.actualProgress === 0 || a.actualProgress >= 100)) return false;
      if (quickStatusTab === 'not_started' && a.actualProgress > 0) return false;
      if (quickStatusTab === 'delayed' && a.status !== 'delayed') return false;
      if (quickStatusTab === 'completed' && a.actualProgress < 100 && a.status !== 'completed') return false;

      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (disciplineFilter !== 'all' && a.disciplineId !== disciplineFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!a.nameAr.toLowerCase().includes(q) && !a.nameEn.toLowerCase().includes(q) && !a.code.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [activities, quickStatusTab, statusFilter, disciplineFilter, searchQuery]);

  // Overall Planning Stats
  const totalActs = activities.length;
  const startedActs = activities.filter(a => a.actualProgress > 0 && a.actualProgress < 100).length;
  const notStartedActs = activities.filter(a => a.actualProgress === 0).length;
  const completedActs = activities.filter(a => a.status === 'completed' || a.actualProgress >= 100).length;
  const delayedActs = activities.filter(a => a.status === 'delayed').length;
  const avgProgress = totalActs > 0 ? Math.round(activities.reduce((acc, a) => acc + a.actualProgress, 0) / totalActs) : 0;

  // Timeline Date Range Calculation
  const { minDate, maxDate, totalDays, months } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;

    activities.forEach(a => {
      const s = new Date(a.plannedStartDate).getTime();
      const e = new Date(a.plannedEndDate).getTime();
      if (!isNaN(s) && s < min) min = s;
      if (!isNaN(e) && e > max) max = e;
    });

    if (min === Infinity || max === -Infinity) {
      min = new Date('2026-10-01').getTime();
      max = new Date('2027-04-30').getTime();
    } else {
      // Add padding of 15 days on each end
      min -= 15 * 86400000;
      max += 25 * 86400000;
    }

    const days = Math.max(1, Math.round((max - min) / 86400000));

    // Calculate month columns
    const mList: { label: string; widthPct: number }[] = [];
    let curr = new Date(min);
    curr.setDate(1);

    while (curr.getTime() <= max) {
      const monthStart = Math.max(min, curr.getTime());
      const nextMonth = new Date(curr.getFullYear(), curr.getMonth() + 1, 1);
      const monthEnd = Math.min(max, nextMonth.getTime() - 1);
      const mDays = Math.max(1, (monthEnd - monthStart) / 86400000);
      const widthPct = (mDays / days) * 100;

      const label = curr.toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { month: 'short', year: 'numeric' });
      mList.push({ label, widthPct });
      curr = nextMonth;
    }

    return { minDate: min, maxDate: max, totalDays: days, months: mList };
  }, [activities, isAr]);

  const handleOpenAdd = () => {
    setEditingActivity(null);
    setCode(`ACT-${disciplines[0]?.code || 'GEN'}-${activities.length + 1}`);
    setNameAr('');
    setNameEn('');
    setDisciplineId(disciplines[0]?.id || 'arch');
    setPlannedStartDate(new Date().toISOString().slice(0, 10));
    const fut = new Date();
    fut.setDate(fut.getDate() + 30);
    setPlannedEndDate(fut.toISOString().slice(0, 10));
    setActualProgress(0);
    setStatus('on_track');
    setZone('Piazza');
    setShowAddModal(true);
  };

  const handleEdit = (act: PlanningActivity) => {
    setEditingActivity(act);
    setCode(act.code);
    setNameAr(act.nameAr);
    setNameEn(act.nameEn);
    setDisciplineId(act.disciplineId);
    setPlannedStartDate(act.plannedStartDate);
    setPlannedEndDate(act.plannedEndDate);
    setActualProgress(act.actualProgress);
    setStatus(act.status);
    setZone(act.zone);
    setContractor(act.contractor);
    setShowAddModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim()) return;

    const activityData: PlanningActivity = {
      id: editingActivity ? editingActivity.id : `act-${Date.now()}`,
      code: code.trim(),
      nameAr: nameAr.trim(),
      nameEn: nameEn.trim() || nameAr.trim(),
      disciplineId,
      plannedStartDate,
      plannedEndDate,
      actualProgress,
      status: actualProgress >= 100 ? 'completed' : status,
      zone,
      contractor,
    };

    if (editingActivity) {
      onUpdateActivity(activityData);
    } else {
      onAddActivity(activityData);
    }

    setShowAddModal(false);
  };

  const handleQuickProgressUpdate = (act: PlanningActivity, newProg: number) => {
    const clamped = Math.max(0, Math.min(100, newProg));
    const newStatus: PlanningActivity['status'] = clamped >= 100 ? 'completed' : act.status;
    onUpdateActivity({
      ...act,
      actualProgress: clamped,
      status: newStatus,
    });
  };

  // Today line percentage position across the timeline
  const todayPct = useMemo(() => {
    const nowMs = Date.now();
    if (nowMs < minDate || nowMs > maxDate) return null;
    return Math.max(0, Math.min(100, ((nowMs - minDate) / (maxDate - minDate)) * 100));
  }, [minDate, maxDate]);

  // Rich Styled Excel (.xlsx) with Visual Weekly Gantt Bars & Formulas
  const handleExportCSV = async () => {
    await exportPlanningGanttXlsx(filtered.length > 0 ? filtered : activities, disciplines, project, language);
  };

  // CSV Import
  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result as string;
        const lines = text.split(/\r?\n/).filter(line => line.trim());
        if (lines.length < 2) return;

        const imported: PlanningActivity[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
          if (cols.length >= 8) {
            imported.push({
              id: `act-import-${Date.now()}-${i}`,
              code: cols[0] || `ACT-${i}`,
              nameAr: cols[1] || `نشاط ${i}`,
              nameEn: cols[2] || cols[1] || `Activity ${i}`,
              disciplineId: disciplines[0]?.id || 'arch',
              zone: cols[4] || 'Main Plaza',
              contractor: cols[5] || project.contractor,
              plannedStartDate: cols[6] || new Date().toISOString().slice(0, 10),
              plannedEndDate: cols[7] || new Date().toISOString().slice(0, 10),
              actualProgress: parseInt(cols[8], 10) || 0,
              status: (cols[9] as any) || 'on_track',
            });
          }
        }

        if (imported.length > 0) {
          imported.forEach(act => onAddActivity(act));
          setScheduleNotice({
            type: 'ok',
            text: isAr ? `تم استيراد ${imported.length} نشاط بنجاح!` : `Imported ${imported.length} activities successfully!`,
          });
        }
      } catch {
        setScheduleNotice({
          type: 'err',
          text: isAr ? 'خطأ في معالجة ملف الجدول الزمني' : 'Error parsing schedule file',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportPlanningWord = async () => {
    const rowsHtml = filtered
      .map(
        (act, idx) => `
      <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="padding:6px;border:1px solid #cbd5e1;font-family:Consolas,monospace;font-weight:bold;">${act.code}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;">${act.type === 'Summary' ? (isAr ? 'ملخص' : 'Summary') : (isAr ? 'نشاط' : 'Task')}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;">${isAr ? act.nameAr : act.nameEn}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;">${act.plannedStartDate}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;">${act.plannedEndDate}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;">${act.actualProgress}%</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;">${
          act.status === 'completed' || act.actualProgress >= 100
            ? (isAr ? 'مكتمل' : 'Completed')
            : act.status === 'delayed'
            ? (isAr ? 'متأخر' : 'Delayed')
            : act.actualProgress > 0
            ? (isAr ? 'جاري' : 'In Progress')
            : (isAr ? 'لم يبدأ' : 'Not Started')
        }</td>
      </tr>`
      )
      .join('');

    const html = `
      <table style="width:100%;border-collapse:collapse;font-size:10pt;">
        <thead>
          <tr style="background:#0f2237;color:#ffffff;">
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'الكود' : 'Code'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'النوع' : 'Type'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'النشاط' : 'Activity'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'تاريخ البدء' : 'Start'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'تاريخ الانتهاء' : 'End'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'الإنجاز %' : 'Progress %'}</th>
            <th style="padding:8px;border:1px solid #0f2237;">${isAr ? 'الحالة' : 'Status'}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;

    const docHtml = `
      <div style="text-align:center;border-bottom:2px solid #0f2237;padding-bottom:8px;margin-bottom:12px;">
        <h2 style="margin:0;color:#0f2237;font-size:15pt;">${isAr ? 'البرنامج الزمني التنفيذي لمشروع المتحف المصري الكبير' : 'GEM Master Construction Schedule'}</h2>
        <p style="margin:4px 0 0 0;color:#64748b;font-size:9.5pt;">${new Date().toISOString().slice(0, 10)} · ${isAr ? `عدد البنود: ${filtered.length}` : `Activities: ${filtered.length}`}</p>
      </div>
      ${html}
    `;

    exportHtmlToWordDoc(
      docHtml,
      `GEM_Master_Schedule_${new Date().toISOString().slice(0, 10)}.doc`,
      {
        dir: isAr ? 'rtl' : 'ltr',
        orientation: 'landscape',
      }
    );
  };

  // Open Print Preview Studio
  const handlePrintSchedule = () => {
    setPrintLang(language);
    setPrintMode(viewMode);
    setIsPrintPreviewOpen(true);
  };

  const executeNativePrint = () => {
    setIsPrintPreviewOpen(false);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const isPrintAr = printLang === 'ar';

  return (
    <div className="space-y-4 text-slate-800" dir={isAr ? 'rtl' : 'ltr'}>
      <style>{`@media print { @page { size: ${paperSize.toUpperCase()} ${orientation}; margin: 8mm; } }`}</style>

      {/* 1. Official Printable Header (Visible only on print) */}
      {showPrintHeader && (
        <div className="hidden print:block border-2 border-slate-900 p-4 mb-4 rounded-md" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-3" dir="ltr">
            <img
              src="/assets/aistudio/gem_official_logo.jpg"
              alt=""
              className="h-12 w-auto object-contain"
            />
            <div className="text-center px-3">
              <h1 className="text-base font-extrabold text-slate-900">
                {isPrintAr ? 'البرنامج الزمني التنفيذي لمشروع المتحف المصري الكبير' : 'Grand Egyptian Museum - Master Construction Schedule'}
              </h1>
              <p className="text-[10px] text-slate-600 mt-0.5 font-mono">
                {isPrintAr ? 'تاريخ التقرير:' : 'Report Date:'} {new Date().toISOString().slice(0, 10)} · {isPrintAr ? 'المخطط:' : 'Drawing:'} {project.drawingNumber}
              </p>
            </div>
            <img
              src="/assets/aistudio/hill_ehaf_official_logo.jpg"
              alt=""
              className="h-10 w-auto object-contain"
            />
          </div>

          {showPrintStats && (
            <div className="grid grid-cols-4 gap-2 text-[10px] bg-slate-50 p-2 rounded border border-slate-300">
              <div><span className="font-bold">{isPrintAr ? 'المشروع:' : 'Project:'}</span> {isPrintAr ? project.projectNameAr : project.projectNameEn}</div>
              <div><span className="font-bold">{isPrintAr ? 'إجمالي الأنشطة:' : 'Total Tasks:'}</span> {filtered.length}</div>
              <div><span className="font-bold">{isPrintAr ? 'استشاري الإشراف:' : 'Consultant:'}</span> {isPrintAr ? 'هيل إنترناشونال / إيهاب' : 'Hill International / EHAF'}</div>
              <div><span className="font-bold">{isPrintAr ? 'نسبة الإنجاز العام:' : 'Overall Progress:'}</span> {avgProgress}%</div>
            </div>
          )}
        </div>
      )}

      {/* 2. Top Header & KPI Summary Bar (Hidden on print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 no-print">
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
              <Calendar className="w-5 h-5 text-amber-600" />
              <span>{isAr ? 'البرنامج الزمني والتخطيط' : 'Master Schedule & Gantt'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr
                ? 'متابعة البرنامج الزمني للأعمال ومخطط جانت التفاعلي ونسب الإنجاز الفعلية'
                : 'Track construction activities, Gantt timeline, and actual progress percentages'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="bg-slate-100 p-1 rounded-lg border border-slate-200 flex items-center">
            <button
              onClick={() => setViewMode('gantt')}
              className={`px-3 py-1.5 rounded-md font-bold text-xs flex items-center gap-1.5 transition-all ${
                viewMode === 'gantt' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'مخطط جانت' : 'Gantt Timeline'}</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-md font-bold text-xs flex items-center gap-1.5 transition-all ${
                viewMode === 'table' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>{isAr ? 'جدول الأنشطة' : 'Activity Table'}</span>
            </button>
          </div>

          <button
            onClick={handlePrintSchedule}
            className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
            title={isAr ? 'معاينة وطباعة البرنامج الزمني' : 'Print Preview Schedule'}
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>{isAr ? 'طباعة' : 'Print'}</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>{isAr ? 'تصدير إكسيل' : 'Export'}</span>
          </button>

          <button
            onClick={handleExportPlanningWord}
            className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>{isAr ? 'تصدير Word' : 'Word'}</span>
          </button>

          <label className="cursor-pointer px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all">
            <Upload className="w-3.5 h-3.5 text-blue-600" />
            <span>{isAr ? 'استيراد إكسيل' : 'Import'}</span>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={handleImportCSV}
              className="hidden"
            />
          </label>

          <button
            onClick={handleOpenAdd}
            className="px-3.5 py-2 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'نشاط جديد' : 'Add Activity'}</span>
          </button>
        </div>
      </div>

      {scheduleNotice && (
        <div
          className={`rounded-xl px-4 py-2 text-xs font-bold flex items-center justify-between border no-print ${
            scheduleNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          <span>{scheduleNotice.text}</span>
          <button type="button" onClick={() => setScheduleNotice(null)} className="font-black px-1">✕</button>
        </div>
      )}

      {/* 3. KPI Highlights Cards (Hidden on print) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 no-print">
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs border-r-4 border-r-blue-600">
          <div className="text-xl font-extrabold text-slate-900">{totalActs}</div>
          <div className="text-xs font-bold text-slate-600">{isAr ? 'إجمالي الأنشطة' : 'Total Activities'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs border-r-4 border-r-emerald-500">
          <div className="text-xl font-extrabold text-emerald-700">{avgProgress}%</div>
          <div className="text-xs font-bold text-slate-600">{isAr ? 'متوسط الإنجاز الفعلي' : 'Average Progress'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs border-r-4 border-r-green-600">
          <div className="text-xl font-extrabold text-green-700">{completedActs}</div>
          <div className="text-xs font-bold text-slate-600">{isAr ? 'الأنشطة المكتملة' : 'Completed Activities'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs border-r-4 border-r-red-500">
          <div className="text-xl font-extrabold text-red-600">{delayedActs}</div>
          <div className="text-xs font-bold text-slate-600">{isAr ? 'أنشطة متأخرة' : 'Delayed Activities'}</div>
        </div>
      </div>

      {/* Quick Status Filter Tabs (Started, Not Started, Delayed, Completed) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-print">
        <button
          onClick={() => setQuickStatusTab('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
            quickStatusTab === 'all' 
              ? 'bg-[#0f2237] text-white shadow-xs' 
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {isAr ? `كافة البنود (${totalActs})` : `All Tasks (${totalActs})`}
        </button>

        <button
          onClick={() => setQuickStatusTab('started')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
            quickStatusTab === 'started' 
              ? 'bg-blue-600 text-white shadow-xs' 
              : 'bg-white border border-slate-200 text-blue-700 hover:bg-blue-50'
          }`}
        >
          {isAr ? `بدأ وجاري التنفيذ (${startedActs})` : `Started & In Progress (${startedActs})`}
        </button>

        <button
          onClick={() => setQuickStatusTab('not_started')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
            quickStatusTab === 'not_started' 
              ? 'bg-slate-700 text-white shadow-xs' 
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          {isAr ? `لم يبدأ بعد (${notStartedActs})` : `Not Started (${notStartedActs})`}
        </button>

        <button
          onClick={() => setQuickStatusTab('delayed')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
            quickStatusTab === 'delayed' 
              ? 'bg-red-600 text-white shadow-xs' 
              : 'bg-white border border-slate-200 text-red-600 hover:bg-red-50'
          }`}
        >
          {isAr ? `أنشطة متأخرة (${delayedActs})` : `Delayed (${delayedActs})`}
        </button>

        <button
          onClick={() => setQuickStatusTab('completed')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
            quickStatusTab === 'completed' 
              ? 'bg-emerald-600 text-white shadow-xs' 
              : 'bg-white border border-slate-200 text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          {isAr ? `مكتمل بالكامل (${completedActs})` : `Completed (${completedActs})`}
        </button>
      </div>

      {/* 4. Filter Toolbar (Hidden on print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث بكود النشاط أو الاسم...' : 'Search activity code or name...'}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg pr-9 pl-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-amber-600"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-500" />
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
          >
            <option value="all">{isAr ? 'كافة الحالات' : 'All Statuses'}</option>
            <option value="on_track">{isAr ? 'مطابق للجدول' : 'On Track'}</option>
            <option value="delayed">{isAr ? 'متأخر' : 'Delayed'}</option>
            <option value="completed">{isAr ? 'مكتمل' : 'Completed'}</option>
          </select>

          <select
            value={disciplineFilter}
            onChange={e => setDisciplineFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
          >
            <option value="all">{isAr ? 'كافة البنود' : 'All Disciplines'}</option>
            {disciplines.map(d => (
              <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 5. GANTT VIEW MODE */}
      {viewMode === 'gantt' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          
          <div className="p-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs text-slate-800">
                {isAr ? 'المخطط الزمني التفاعلي للأعمال' : 'Interactive Schedule Timeline'}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                ({filtered.length} {isAr ? 'نشاط' : 'activities'})
              </span>
            </div>
            <div className="flex items-center gap-4 text-[10px] text-slate-600 font-bold">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block"></span>
                <span>{isAr ? 'إنجاز فعلي' : 'Actual Progress'}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-300 inline-block"></span>
                <span>{isAr ? 'المتبقي المخطط' : 'Remaining'}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-red-400 inline-block"></span>
                <span>{isAr ? 'متأخر' : 'Delayed'}</span>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              
              {/* Gantt Header: Left Columns + Timeline Months & Weekly Subdivisions (Part 6) */}
              <div className="flex border-b border-slate-300 bg-[#0f2237] text-white text-[11px] font-bold">
                <div className="w-[340px] p-2.5 border-l border-slate-700 shrink-0 flex items-center justify-between">
                  <span>{isAr ? 'النشاط والبند والتفاصيل' : 'Activity Details'}</span>
                  <span className="text-[9px] text-amber-300 font-mono">{isAr ? 'انحراف / إنجاز' : 'Var / %'}</span>
                </div>
                <div className="flex-1 flex flex-col">
                  <div className="flex">
                    {months.map((m, idx) => (
                      <div
                        key={idx}
                        style={{ width: `${m.widthPct}%` }}
                        className="pt-1.5 pb-1 text-center border-l border-slate-700/80 text-[10px] font-mono truncate"
                      >
                        {m.label}
                      </div>
                    ))}
                  </div>
                  {/* Weekly W1-W4 subdivision row */}
                  <div className="flex border-t border-slate-700/70 bg-[#15314f] text-[8px] font-mono text-slate-300">
                    {months.map((m, idx) => (
                      <div key={idx} style={{ width: `${m.widthPct}%` }} className="flex border-l border-slate-700/80">
                        <span className="flex-1 text-center py-0.5 border-l border-slate-700/30">W1</span>
                        <span className="flex-1 text-center py-0.5 border-l border-slate-700/30">W2</span>
                        <span className="flex-1 text-center py-0.5 border-l border-slate-700/30">W3</span>
                        <span className="flex-1 text-center py-0.5">W4</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Gantt Activity Rows */}
              <div className="divide-y divide-slate-100 relative">
                {filtered.map(act => {
                  const disc = discMap.get(act.disciplineId);
                  const actStart = new Date(act.plannedStartDate).getTime();
                  const actEnd = new Date(act.plannedEndDate).getTime();

                  const leftPct = Math.max(0, Math.min(100, ((actStart - minDate) / (maxDate - minDate)) * 100));
                  const rightPct = Math.max(0, Math.min(100, ((actEnd - minDate) / (maxDate - minDate)) * 100));
                  const widthPct = Math.max(2, rightPct - leftPct);

                  const isDelayed = act.status === 'delayed';
                  const expectedPct = (() => {
                    const nowMs = Date.now();
                    if (isNaN(actStart) || isNaN(actEnd) || actEnd <= actStart) return act.actualProgress;
                    if (nowMs <= actStart) return 0;
                    if (nowMs >= actEnd) return 100;
                    return Math.round(((nowMs - actStart) / (actEnd - actStart)) * 100);
                  })();
                  const variance = act.actualProgress - expectedPct;

                  return (
                    <div key={act.id} className="flex hover:bg-slate-50 transition-colors items-center min-h-[54px]">
                      
                      {/* Left Info Column */}
                      <div className="w-[340px] p-2.5 border-l border-slate-200 shrink-0 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span 
                              className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold text-white shrink-0"
                              style={{ backgroundColor: disc?.color || '#3b82f6' }}
                            >
                              {act.code}
                            </span>
                            <span className="font-bold text-xs text-slate-900 truncate">
                              {isAr ? act.nameAr : act.nameEn}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5 font-mono">
                            <span className="truncate max-w-[90px]">{act.zone}</span>
                            <span>·</span>
                            <span>{act.plannedStartDate}</span>
                            <span className={`px-1 rounded text-[9px] font-bold ${variance < -5 ? 'bg-red-50 text-red-700' : variance >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                              {variance > 0 ? `+${variance}%` : `${variance}%`}
                            </span>
                          </div>
                        </div>

                        {/* Inline Slider & Quick +/- Controls (Hidden on print) */}
                        <div className="flex items-center gap-1 shrink-0 no-print">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={act.actualProgress}
                            onChange={e => handleQuickProgressUpdate(act, Number(e.target.value))}
                            className="w-12 accent-emerald-600 cursor-pointer"
                            title={`${isAr ? 'نسبة الإنجاز:' : 'Progress:'} ${act.actualProgress}%`}
                          />
                          <span className="font-mono font-bold text-[11px] w-8 text-center text-slate-800">
                            {act.actualProgress}%
                          </span>
                          <button
                            onClick={() => handleEdit(act)}
                            className="p-1 rounded text-slate-400 hover:text-amber-700"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Right Timeline Bar Track */}
                      <div className="flex-1 relative h-11 flex items-center px-2">
                        
                        {/* Background Grid Lines matching months + weeks */}
                        <div className="absolute inset-0 flex pointer-events-none opacity-25">
                          {months.map((m, idx) => (
                            <div key={idx} style={{ width: `${m.widthPct}%` }} className="border-l border-slate-400 h-full flex">
                              <div className="flex-1 border-l border-slate-200/70" />
                              <div className="flex-1 border-l border-slate-200/70" />
                              <div className="flex-1 border-l border-slate-200/70" />
                              <div className="flex-1" />
                            </div>
                          ))}
                        </div>

                        {/* Vertical Today Line (pure red indicator line with no label text) */}
                        {todayPct !== null && (
                          <div
                            style={{ left: `${todayPct}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-rose-600/85 z-20 pointer-events-none"
                            title={isAr ? 'الخط المرجعي لتاريخ اليوم' : 'Today Reference Line'}
                          />
                        )}

                        {/* Gantt Bar */}
                        <div
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                          }}
                          className={`absolute h-7 rounded-md border shadow-xs overflow-hidden flex items-center group cursor-pointer transition-all ${
                            isDelayed 
                              ? 'bg-red-50 border-red-300' 
                              : 'bg-slate-100 border-slate-300'
                          }`}
                          onClick={() => handleEdit(act)}
                          title={`${act.code} - ${isAr ? act.nameAr : act.nameEn} (${act.actualProgress}%)`}
                        >
                          <div
                            style={{ width: `${act.actualProgress}%` }}
                            className={`h-full transition-all duration-300 ${
                              isDelayed ? 'bg-red-500' : 'bg-emerald-600'
                            }`}
                          />
                          <div className="absolute inset-0 flex items-center justify-between px-2 text-[10px] font-bold select-none text-slate-900 pointer-events-none">
                            <span className="truncate drop-shadow-xs text-white">
                              {act.code}
                            </span>
                            <span className="font-mono text-[9px] bg-black/60 text-white px-1 rounded">
                              {act.actualProgress}%
                            </span>
                          </div>
                        </div>

                      </div>

                    </div>
                  );
                })}
              </div>

            </div>
          </div>

        </div>
      )}

      {/* 6. TABLE VIEW MODE */}
      {viewMode === 'table' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs`}>
              <thead className="bg-[#0f2237] text-white text-[11px] font-bold select-none">
                <tr>
                  <th className="py-2.5 px-3">{isAr ? 'الكود' : 'Code'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'النوع' : 'Type'}</th>
                  <th className="py-2.5 px-3 min-w-[260px]">{isAr ? 'النشاط والبند' : 'Activity'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'الوحدة' : 'Unit'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'الكمية' : 'Qty'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'المدة بالأيام' : 'Duration'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'تاريخ البدء' : 'Start Date'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'تاريخ الانتهاء' : 'End Date'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'الإنجاز الفعلي' : 'Actual %'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 px-3 text-center no-print">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(act => {
                  const isSummary = act.type === 'Summary';
                  return (
                    <tr 
                      key={act.id} 
                      className={`transition-colors ${
                        isSummary 
                          ? 'bg-slate-100/80 font-bold text-slate-900 border-t border-slate-300' 
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold whitespace-nowrap">
                        {act.code}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isSummary ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-slate-200 text-slate-700'
                        }`}>
                          {isSummary ? (isAr ? 'ملخص' : 'Summary') : (isAr ? 'نشاط' : 'Task')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {isAr ? act.nameAr : act.nameEn}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-600">
                        {act.unit || (isAr ? 'مقطوعية' : 'LS')}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-[11px] font-bold text-slate-800">
                        {act.quantity ? Number(act.quantity).toLocaleString() : '1'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700">
                        {act.durationDays || '7'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {act.plannedStartDate}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {act.plannedEndDate}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2 justify-center">
                          <span className="font-mono font-bold text-slate-900 w-9 text-left">
                            {act.actualProgress}%
                          </span>
                          <div className="w-16 bg-slate-200 rounded-full h-2 overflow-hidden">
                            <div 
                              className={`h-full rounded-full ${act.actualProgress >= 100 ? 'bg-green-600' : act.status === 'delayed' ? 'bg-red-500' : 'bg-emerald-500'}`}
                              style={{ width: `${act.actualProgress}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          act.status === 'completed' || act.actualProgress >= 100
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                            : act.status === 'delayed'
                            ? 'bg-red-100 text-red-800 border border-red-300'
                            : act.actualProgress > 0
                            ? 'bg-blue-100 text-blue-800 border border-blue-300'
                            : 'bg-slate-100 text-slate-600 border border-slate-300'
                        }`}>
                          {act.status === 'completed' || act.actualProgress >= 100
                            ? (isAr ? 'مكتمل' : 'Completed') 
                            : act.status === 'delayed' 
                            ? (isAr ? 'متأخر' : 'Delayed') 
                            : act.actualProgress > 0
                            ? (isAr ? 'جاري' : 'In Progress')
                            : (isAr ? 'لم يبدأ' : 'Not Started')}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center no-print">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleEdit(act)}
                            className="p-1 rounded text-slate-600 hover:text-amber-700 hover:bg-slate-100"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (window.confirm(isAr ? `هل تريد حذف النشاط ${act.code}؟` : `Delete activity ${act.code}?`)) {
                                onDeleteActivity(act.id);
                              }
                            }}
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-slate-100"
                            title={isAr ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. Add / Edit Activity Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-lg p-5 shadow-2xl text-xs space-y-4">
            <h3 className="font-bold text-sm text-slate-900 border-b pb-2">
              {editingActivity ? (isAr ? 'تعديل نشاط التخطيط' : 'Edit Planning Activity') : (isAr ? 'إضافة نشاط تخطيطي جديد' : 'Add Planning Activity')}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'كود النشاط:' : 'Code:'}</label>
                  <input
                    type="text"
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'البند والتخصص:' : 'Discipline:'}</label>
                  <select
                    value={disciplineId}
                    onChange={e => setDisciplineId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  >
                    {disciplines.map(d => (
                      <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'اسم النشاط بالعربية:' : 'Activity Name (Arabic):'}</label>
                <input
                  type="text"
                  value={nameAr}
                  onChange={e => setNameAr(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1">{isAr ? 'اسم النشاط بالإنجليزية:' : 'Activity Name (English):'}</label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={e => setNameEn(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'الموقع / Zone:' : 'Location Zone:'}</label>
                  <input
                    type="text"
                    value={zone}
                    onChange={e => setZone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'المقاول المنفذ:' : 'Contractor:'}</label>
                  <input
                    type="text"
                    value={contractor}
                    onChange={e => setContractor(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'تاريخ البدء المخطط:' : 'Planned Start:'}</label>
                  <input
                    type="date"
                    value={plannedStartDate}
                    onChange={e => setPlannedStartDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'تاريخ الانتهاء المخطط:' : 'Planned End:'}</label>
                  <input
                    type="date"
                    value={plannedEndDate}
                    onChange={e => setPlannedEndDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'نسبة الإنجاز الفعلي (%):' : 'Actual Progress (%):'}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={actualProgress}
                    onChange={e => setActualProgress(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'حالة النشاط:' : 'Status:'}</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5"
                  >
                    <option value="on_track">{isAr ? 'مطابق للجدول' : 'On Track'}</option>
                    <option value="delayed">{isAr ? 'متأخر' : 'Delayed'}</option>
                    <option value="completed">{isAr ? 'مكتمل' : 'Completed'}</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                >
                  {editingActivity ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : (isAr ? 'إضافة النشاط' : 'Add Activity')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. Integrated Print Preview Studio Modal (Zero buttons inside paper, Print Options Sidebar) */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 max-h-[95vh] flex flex-col font-sans">
            <div className="flex items-center justify-between px-6 py-3.5 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isPrintAr ? 'معاينة وخيارات طباعة البرنامج الزمني' : 'Schedule Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isPrintAr ? 'معاينة مطابقة للورقة الرسمية المطبوعة' : 'Exact official printout preview'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              {/* Paper Preview */}
              <div className="flex-1 bg-slate-200/70 p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                <div className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded p-6 w-full select-none ${orientation === 'landscape' ? 'max-w-[980px]' : 'max-w-[760px]'}`} dir={isPrintAr ? 'rtl' : 'ltr'}>
                  {showPrintHeader && (
                    <div className="border-2 border-slate-900 p-3 mb-4 rounded-md">
                      <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                        <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-10 w-auto object-contain" />
                        <div className="text-center px-3">
                          <span className="text-xs font-black text-slate-900 block">
                            {isPrintAr ? 'البرنامج الزمني التنفيذي لمشروع المتحف المصري الكبير' : 'Grand Egyptian Museum - Master Construction Schedule'}
                          </span>
                          <span className="text-[9px] text-slate-600 font-mono">
                            {isPrintAr ? 'المخطط:' : 'Drawing:'} {project.drawingNumber}
                          </span>
                        </div>
                        <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="" className="h-8 w-auto object-contain" />
                      </div>
                      {showPrintStats && (
                        <div className="grid grid-cols-4 gap-2 text-[9px] bg-slate-100 p-1.5 rounded">
                          <div><strong>{isPrintAr ? 'المشروع:' : 'Project:'}</strong> {isPrintAr ? project.projectNameAr : project.projectNameEn}</div>
                          <div><strong>{isPrintAr ? 'إجمالي الأنشطة:' : 'Tasks:'}</strong> {filtered.length}</div>
                          <div><strong>{isPrintAr ? 'المكتملة:' : 'Completed:'}</strong> {completedActs}</div>
                          <div><strong>{isPrintAr ? 'الإنجاز العام:' : 'Progress:'}</strong> {avgProgress}%</div>
                        </div>
                      )}
                    </div>
                  )}

                  {printMode === 'table' ? (
                    <div className="border border-slate-800 rounded overflow-hidden mb-4">
                      <table className={`w-full ${isPrintAr ? 'text-right' : 'text-left'} border-collapse text-[10px]`}>
                        <thead>
                          <tr className="bg-[#0f2237] text-white font-bold">
                            <th className="p-1.5">{isPrintAr ? 'الكود' : 'Code'}</th>
                            <th className="p-1.5">{isPrintAr ? 'النوع' : 'Type'}</th>
                            <th className="p-1.5">{isPrintAr ? 'النشاط' : 'Activity'}</th>
                            <th className="p-1.5 text-center">{isPrintAr ? 'البدء' : 'Start'}</th>
                            <th className="p-1.5 text-center">{isPrintAr ? 'الانتهاء' : 'End'}</th>
                            <th className="p-1.5 text-center">{isPrintAr ? 'الإنجاز' : 'Progress'}</th>
                            <th className="p-1.5 text-center">{isPrintAr ? 'الحالة' : 'Status'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filtered.map((act, idx) => (
                            <tr key={act.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                              <td className="p-1.5 font-mono font-bold">{act.code}</td>
                              <td className="p-1.5">{act.type === 'Summary' ? (isPrintAr ? 'ملخص' : 'Summary') : (isPrintAr ? 'نشاط' : 'Task')}</td>
                              <td className="p-1.5 font-semibold">{isPrintAr ? act.nameAr : act.nameEn}</td>
                              <td className="p-1.5 font-mono text-center">{act.plannedStartDate}</td>
                              <td className="p-1.5 font-mono text-center">{act.plannedEndDate}</td>
                              <td className="p-1.5 font-mono text-center font-bold">{act.actualProgress}%</td>
                              <td className="p-1.5 text-center font-bold">
                                {act.status === 'completed' || act.actualProgress >= 100
                                  ? (isPrintAr ? 'مكتمل' : 'Completed')
                                  : act.status === 'delayed'
                                  ? (isPrintAr ? 'متأخر' : 'Delayed')
                                  : act.actualProgress > 0
                                  ? (isPrintAr ? 'جاري' : 'In Progress')
                                  : (isPrintAr ? 'لم يبدأ' : 'Not Started')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="border border-slate-800 rounded overflow-hidden mb-4">
                      <div className="flex bg-[#0f2237] text-white text-[9px] font-bold">
                        <div className="w-56 p-1.5 border-e border-slate-700 shrink-0">{isPrintAr ? 'النشاط' : 'Activity'}</div>
                        <div className="flex-1 flex">
                          {months.map((m, idx) => (
                            <div key={idx} style={{ width: `${m.widthPct}%` }} className="p-1 text-center border-e border-slate-700 truncate">{m.label}</div>
                          ))}
                        </div>
                      </div>
                      <div className="divide-y divide-slate-200">
                        {filtered.map(act => {
                          const s = new Date(act.plannedStartDate).getTime();
                          const e = new Date(act.plannedEndDate).getTime();
                          const l = Math.max(0, Math.min(100, ((s - minDate) / (maxDate - minDate)) * 100));
                          const r = Math.max(0, Math.min(100, ((e - minDate) / (maxDate - minDate)) * 100));
                          const w = Math.max(2, r - l);
                          return (
                            <div key={act.id} className="flex items-center min-h-[28px] text-[9px]">
                              <div className="w-56 p-1.5 border-e border-slate-200 shrink-0 truncate font-semibold">
                                <span className="font-mono font-bold me-1">{act.code}</span>
                                {isPrintAr ? act.nameAr : act.nameEn}
                              </div>
                              <div className="flex-1 relative h-5 px-1 flex items-center">
                                <div style={{ left: `${l}%`, width: `${w}%` }} className="absolute h-3.5 bg-slate-200 rounded overflow-hidden">
                                  <div style={{ width: `${act.actualProgress}%` }} className={`h-full ${act.status === 'delayed' ? 'bg-red-500' : 'bg-emerald-600'}`} />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Options Sidebar */}
              <div className="w-full lg:w-72 bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-200 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-xl bg-[#b47728] hover:bg-[#996521] text-white font-black text-sm flex items-center justify-center gap-2 shadow"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrintAr ? 'بدء الطباعة الآن' : 'Print Now'}</span>
                </button>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'نمط العرض المطبوع:' : 'Layout Mode:'}</label>
                  <select
                    value={printMode}
                    onChange={e => {
                      const val = e.target.value as 'table' | 'gantt';
                      setPrintMode(val);
                      setViewMode(val);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold"
                  >
                    <option value="table">{isPrintAr ? 'جدول الأنشطة التفصيلي' : 'Detailed Activity Table'}</option>
                    <option value="gantt">{isPrintAr ? 'مخطط جانت الزمني' : 'Gantt Chart Timeline'}</option>
                  </select>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'لغة المستند:' : 'Print Language:'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPrintLang('ar')} className={`py-1.5 rounded-lg border font-bold ${isPrintAr ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'}`}>عربي</button>
                    <button type="button" onClick={() => setPrintLang('en')} className={`py-1.5 rounded-lg border font-bold ${!isPrintAr ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'}`}>English</button>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'الورقة والاتجاه:' : 'Paper & Orientation:'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'a3')} className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                      <option value="a4">A4</option>
                      <option value="a3">A3</option>
                    </select>
                    <select value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')} className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                      <option value="landscape">{isPrintAr ? 'أفقي' : 'Landscape'}</option>
                      <option value="portrait">{isPrintAr ? 'رأسي' : 'Portrait'}</option>
                    </select>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'إظهار أو إخفاء أقسام:' : 'Sections:'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintHeader} onChange={e => setShowPrintHeader(e.target.checked)} className="accent-amber-600" />
                    <span>{isPrintAr ? 'الترويسة والشعارات' : 'Header & Logos'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintStats} onChange={e => setShowPrintStats(e.target.checked)} className="accent-amber-600" />
                    <span>{isPrintAr ? 'شريط ملخص الأرقام' : 'Stats Bar'}</span>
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
