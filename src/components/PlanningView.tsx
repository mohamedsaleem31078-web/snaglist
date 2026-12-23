import React, { useState, useMemo, useRef } from 'react';
import { 
  Plus, Search, Edit, Trash2, ChevronDown,
  Upload, Download, Printer, BarChart2, Table as TableIcon, X, FileText, FileSpreadsheet
} from 'lucide-react';
import { Discipline, PlanningActivity, ProjectMetadata } from '../types';
import { exportHtmlToWordDoc } from '../utils/helpers';
import { exportPlanningGanttXlsx } from '../utils/excelExportV6';
import { printIsolatedElement } from '../utils/universalExporter';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';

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
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [confirmDeleteActId, setConfirmDeleteActId] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(exportMenuRef, showExportMenu, () => setShowExportMenu(false), 'planning-export');

  const discMap = useMemo(() => new Map(disciplines.map(d => [d.id, d])), [disciplines]);

  const filtered = useMemo(() => {
    return activities.filter(a => {
      // Quick status tab
      if (quickStatusTab === 'started' && (a.actualProgress === 0 || a.actualProgress >= 100)) return false;
      if (quickStatusTab === 'not_started' && a.actualProgress > 0) return false;
      if (quickStatusTab === 'delayed' && a.status !== 'delayed') return false;
      if (quickStatusTab === 'completed' && a.actualProgress < 100 && a.status !== 'completed') return false;

      if (disciplineFilter !== 'all' && a.disciplineId !== disciplineFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!a.nameAr.toLowerCase().includes(q) && !a.nameEn.toLowerCase().includes(q) && !a.code.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [activities, quickStatusTab, disciplineFilter, searchQuery]);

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
      const el = document.getElementById('planning-active-export-surface');
      if (el) {
        void printIsolatedElement(el, {
          orientation,
          paperSize,
          title: isPrintAr ? 'البرنامج الزمني ومخطط جانت' : 'Master Construction Schedule',
        });
      } else {
        window.print();
      }
    }, 150);
  };

  const isPrintAr = printLang === 'ar';

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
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
              <h1 className="text-base font-bold text-slate-900">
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

      {/* 2. Architectural Edge-to-Edge Command Sub-Toolbar */}
      <WorkspaceSubBar
        onBack={onBack}
        language={language}
        tabs={[
          { id: 'gantt', label: isAr ? 'مخطط جانت' : 'Gantt Chart', icon: <BarChart2 className="w-3.5 h-3.5" /> },
          { id: 'table', label: isAr ? 'جدول الأنشطة' : 'Activity Table', count: filtered.length, icon: <TableIcon className="w-3.5 h-3.5" /> },
        ]}
        activeTabId={viewMode}
        onSelectTab={(id) => setViewMode(id as 'gantt' | 'table')}
        endControls={
          <>
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setShowExportMenu((prev) => { if (!prev) broadcastCloseOtherDropdowns('planning-export'); return !prev; })}
                className="h-7 px-2.5 rounded-md bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{isAr ? 'استيراد وتصدير' : 'Import & Export'}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showExportMenu ? 'rotate-180' : ''}`} />
              </button>
              {showExportMenu && (
                <div className="absolute end-0 top-full mt-1.5 w-56 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1 z-40 text-xs space-y-0.5">
                  <button
                    type="button"
                    onClick={() => { handleExportCSV(); setShowExportMenu(false); }}
                    className="w-full px-2.5 py-2 rounded-md text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isAr ? 'تصدير إكسل Gantt (.xlsx)' : 'Excel Gantt (.xlsx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleExportPlanningWord(); setShowExportMenu(false); }}
                    className="w-full px-2.5 py-2 rounded-md text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'تصدير Word (.doc)' : 'Word Document (.doc)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handlePrintSchedule(); setShowExportMenu(false); }}
                    className="w-full px-2.5 py-2 rounded-md text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{isAr ? 'معاينة وطباعة PDF' : 'Print / Save PDF'}</span>
                  </button>
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <label className="w-full px-2.5 py-2 rounded-md text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'استيراد من Excel/CSV' : 'Import Excel/CSV'}</span>
                    <input type="file" accept=".csv,.xlsx" onChange={e => { handleImportCSV(e); setShowExportMenu(false); }} className="hidden" />
                  </label>
                </div>
              )}
            </div>

            <button
              onClick={handleOpenAdd}
              className="btn-press h-7 px-3 rounded-md gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'نشاط جديد' : 'Add Activity'}</span>
            </button>
          </>
        }
        secondaryRow={
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'all' as const, label: isAr ? 'الكل' : 'All', count: totalActs },
                { id: 'started' as const, label: isAr ? 'جاري التنفيذ' : 'In Progress', count: startedActs },
                { id: 'not_started' as const, label: isAr ? 'لم يبدأ' : 'Not Started', count: notStartedActs },
                { id: 'delayed' as const, label: isAr ? 'متأخر' : 'Delayed', count: delayedActs },
                { id: 'completed' as const, label: isAr ? 'مكتمل' : 'Completed', count: completedActs },
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => setQuickStatusTab(t.id)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                    quickStatusTab === t.id
                      ? 'bg-[var(--foreground)] text-[var(--background)] font-semibold'
                      : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className={`font-code text-[11px] tabular-nums ${quickStatusTab === t.id ? 'opacity-80' : 'text-[var(--muted-foreground)]'}`}>
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={isAr ? 'بحث بالكود أو النشاط...' : 'Search code or activity...'}
                  className="w-full h-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md ps-8 pe-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <select
                value={disciplineFilter}
                onChange={e => setDisciplineFilter(e.target.value)}
                className="h-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="all">{isAr ? 'كافة التخصصات' : 'All Disciplines'}</option>
                {disciplines.map(d => (
                  <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                ))}
              </select>
            </div>
          </div>
        }
      />

      {scheduleNotice && (
        <div
          className={`px-4 sm:px-6 py-2 text-xs font-medium flex items-center justify-between border-b no-print ${
            scheduleNotice.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{scheduleNotice.text}</span>
          <button type="button" onClick={() => setScheduleNotice(null)} className="font-semibold px-1.5 hover:opacity-75">✕</button>
        </div>
      )}

      {/* Unified 4-Card Schedule KPI Row */}
      <div className="px-4 sm:px-6 py-4 bg-[var(--background)] border-b border-[var(--border)] grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="card-surface px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{isAr ? 'إجمالي الأنشطة' : 'Total Activities'}</div>
            <div className="text-xl font-bold text-[var(--foreground)] font-code tabular-nums mt-0.5">{totalActs}</div>
          </div>
          <span className="text-[11px] text-[var(--muted-foreground)] font-code tabular-nums">{startedActs} {isAr ? 'نشط' : 'active'}</span>
        </div>
        <div className="card-surface px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{isAr ? 'متوسط الإنجاز الفعلي' : 'Average Progress'}</div>
            <div className="text-xl font-bold gem-accent-text font-code tabular-nums mt-0.5">{avgProgress}%</div>
          </div>
        </div>
        <div className="card-surface px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{isAr ? 'الأنشطة المكتملة' : 'Completed'}</div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-code tabular-nums mt-0.5">{completedActs}</div>
          </div>
        </div>
        <div className="card-surface px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{isAr ? 'أنشطة متأخرة' : 'Delayed'}</div>
            <div className="text-xl font-bold text-rose-600 dark:text-rose-400 font-code tabular-nums mt-0.5">{delayedActs}</div>
          </div>
        </div>
      </div>

      {/* 5. GANTT VIEW MODE */}
      {viewMode === 'gantt' && (
        <div id="planning-active-export-surface" className="flex-1 bg-[var(--card)] flex flex-col min-h-0">
          <div className="px-4 sm:px-6 py-2 border-b border-[var(--border)] flex items-center justify-between bg-[var(--muted)]/50">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                {isAr ? 'المخطط الزمني التفاعلي للأعمال' : 'Interactive Schedule Timeline'}
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 font-code tabular-nums">
                ({filtered.length})
              </span>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600 dark:text-slate-400 font-medium">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block"></span>
                <span>{isAr ? 'إنجاز فعلي' : 'Actual'}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block"></span>
                <span>{isAr ? 'المتبقي' : 'Remaining'}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block"></span>
                <span>{isAr ? 'متأخر' : 'Delayed'}</span>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <div className="min-w-[1220px]">
              {/* Gantt Header: Wide Primavera P6 Left Grid + Timeline Months & Weekly Subdivisions */}
              <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-[#0B0F17] text-slate-100 text-[11px] font-semibold">
                <div className="w-[620px] border-e border-slate-700/80 shrink-0 grid grid-cols-12 items-center text-[10px]">
                  <span className="col-span-2 px-2 py-2.5 border-e border-slate-700/60 font-code">{isAr ? 'الكود' : 'WBS / ID'}</span>
                  <span className="col-span-4 px-2 py-2.5 border-e border-slate-700/60">{isAr ? 'اسم النشاط' : 'Activity Name'}</span>
                  <span className="col-span-1 px-1 py-2.5 border-e border-slate-700/60 text-center">{isAr ? 'المدة' : 'Dur'}</span>
                  <span className="col-span-2 px-1.5 py-2.5 border-e border-slate-700/60 text-center">{isAr ? 'البدء / الانتهاء' : 'Start / Finish'}</span>
                  <span className="col-span-1 px-1 py-2.5 border-e border-slate-700/60 text-center text-blue-300">{isAr ? 'انحراف' : 'Var'}</span>
                  <span className="col-span-2 px-2 py-2.5 text-center">{isAr ? 'الإنجاز الفعلي' : 'Actual %'}</span>
                </div>
                <div className="flex-1 flex flex-col">
                  <div className="flex">
                    {months.map((m, idx) => (
                      <div
                        key={idx}
                        style={{ width: `${m.widthPct}%` }}
                        className="pt-1.5 pb-1 text-center border-e border-slate-700/60 text-[10px] font-code truncate"
                      >
                        {m.label}
                      </div>
                    ))}
                  </div>
                  {/* Weekly W1-W4 subdivision row */}
                  <div className="flex border-t border-slate-800 bg-slate-950/60 text-[9px] font-code text-slate-400">
                    {months.map((m, idx) => (
                      <div key={idx} style={{ width: `${m.widthPct}%` }} className="flex border-e border-slate-700/60">
                        <span className="flex-1 text-center py-0.5 border-e border-slate-800">W1</span>
                        <span className="flex-1 text-center py-0.5 border-e border-slate-800">W2</span>
                        <span className="flex-1 text-center py-0.5 border-e border-slate-800">W3</span>
                        <span className="flex-1 text-center py-0.5">W4</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Gantt Activity Rows */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80 relative">
                {filtered.map((act) => {
                  const disc = discMap.get(act.disciplineId);
                  const actStart = new Date(act.plannedStartDate).getTime();
                  const actEnd = new Date(act.plannedEndDate).getTime();

                  const leftPct = Math.max(0, Math.min(100, ((actStart - minDate) / (maxDate - minDate)) * 100));
                  const rightPct = Math.max(0, Math.min(100, ((actEnd - minDate) / (maxDate - minDate)) * 100));
                  const widthPct = Math.max(2, rightPct - leftPct);

                  const isDelayed = act.status === 'delayed';
                  const isCompleted = act.actualProgress >= 100 || act.status === 'completed';
                  const isSummary = act.type === 'Summary';
                  const origDur =
                    act.durationDays ||
                    (!isNaN(actStart) && !isNaN(actEnd) ? Math.max(1, Math.round((actEnd - actStart) / 86400000)) : 7);
                  const expectedPct = (() => {
                    const nowMs = Date.now();
                    if (isNaN(actStart) || isNaN(actEnd) || actEnd <= actStart) return act.actualProgress;
                    if (nowMs <= actStart) return 0;
                    if (nowMs >= actEnd) return 100;
                    return Math.round(((nowMs - actStart) / (actEnd - actStart)) * 100);
                  })();
                  const variance = act.actualProgress - expectedPct;

                  return (
                    <div
                      key={act.id}
                      className={`flex hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors items-center min-h-[54px] ${
                        isSummary ? 'bg-slate-50/90 dark:bg-slate-800/50 font-semibold' : ''
                      }`}
                    >
                      {/* Wide Left Primavera P6 Table Grid */}
                      <div className="w-[620px] border-e border-slate-200 dark:border-slate-800 shrink-0 grid grid-cols-12 items-center text-[11px]">
                        <div className="col-span-2 px-2 py-2 border-e border-slate-200/70 dark:border-slate-800/70 flex items-center">
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-code font-semibold text-white truncate max-w-full"
                            style={{ backgroundColor: disc?.color || '#2563EB' }}
                          >
                            {act.code}
                          </span>
                        </div>
                        <div className="col-span-4 px-2 py-2 border-e border-slate-200/70 dark:border-slate-800/70 min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 leading-tight line-clamp-2" title={isAr ? act.nameAr : act.nameEn}>
                            {isAr ? act.nameAr : act.nameEn}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{act.zone}</div>
                        </div>
                        <div className="col-span-1 px-1 py-2 border-e border-slate-200/70 dark:border-slate-800/70 text-center font-code text-[10px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {origDur}d
                        </div>
                        <div className="col-span-2 px-1.5 py-2 border-e border-slate-200/70 dark:border-slate-800/70 text-center font-code text-[9px] text-slate-500 dark:text-slate-400 leading-tight tabular-nums">
                          <div>{act.plannedStartDate}</div>
                          <div className="opacity-75">{act.plannedEndDate}</div>
                        </div>
                        <div className="col-span-1 px-1 py-2 border-e border-slate-200/70 dark:border-slate-800/70 text-center">
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-code font-semibold tabular-nums ${
                              variance < -5
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : variance >= 0
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {variance > 0 ? `+${variance}%` : `${variance}%`}
                          </span>
                        </div>
                        <div className="col-span-2 px-1.5 py-2 flex items-center justify-center gap-1 no-print">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={act.actualProgress}
                            onChange={(e) => handleQuickProgressUpdate(act, Number(e.target.value))}
                            className="w-11 accent-blue-600 cursor-pointer"
                            title={`${isAr ? 'نسبة الإنجاز:' : 'Progress:'} ${act.actualProgress}%`}
                          />
                          <span className="font-code font-semibold text-[10px] w-7 text-center text-slate-800 dark:text-slate-200 tabular-nums">
                            {act.actualProgress}%
                          </span>
                          <button
                            onClick={() => handleEdit(act)}
                            className="p-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Edit className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Right Timeline Bar Track (Split Baseline & Actual Bars) */}
                      <div className="flex-1 relative h-12 flex items-center px-2">
                        {/* Background Grid Lines */}
                        <div className="absolute inset-0 flex pointer-events-none opacity-25 dark:opacity-15">
                          {months.map((m, idx) => (
                            <div key={idx} style={{ width: `${m.widthPct}%` }} className="border-e border-slate-400 h-full flex">
                              <div className="flex-1 border-e border-slate-200 dark:border-slate-700" />
                              <div className="flex-1 border-e border-slate-200 dark:border-slate-700" />
                              <div className="flex-1 border-e border-slate-200 dark:border-slate-700" />
                              <div className="flex-1" />
                            </div>
                          ))}
                        </div>

                        {/* Vertical Today Line */}
                        {todayPct !== null && (
                          <div
                            style={{ left: `${todayPct}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-rose-600/80 z-20 pointer-events-none"
                            title={isAr ? 'الخط المرجعي لتاريخ اليوم' : 'Today Reference Line'}
                          />
                        )}

                        {/* Primavera P6 Split Bar Stack: Top Actual Progress Bar + Bottom Thin Baseline Bar */}
                        <div
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className="absolute flex flex-col gap-0.5 cursor-pointer group"
                          onClick={() => handleEdit(act)}
                          title={`${act.code} - ${isAr ? act.nameAr : act.nameEn} (${act.actualProgress}%)`}
                        >
                          <div
                            className={`relative h-5 rounded-sm border overflow-hidden flex items-center ${
                              isDelayed
                                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            <div
                              style={{ width: `${act.actualProgress}%` }}
                              className={`h-full transition-all duration-300 ${
                                isDelayed ? 'bg-rose-500' : isCompleted ? 'bg-emerald-600' : 'bg-blue-600'
                              }`}
                            />
                            <div className="absolute inset-0 flex items-center justify-between px-1.5 text-[9px] font-semibold select-none pointer-events-none">
                              <span className="truncate text-slate-900 bg-white/85 px-1 rounded-xs font-code">{act.code}</span>
                              <span className="font-code text-[8px] bg-slate-900/80 text-white px-1 rounded tabular-nums">
                                {act.actualProgress}%
                              </span>
                            </div>
                          </div>
                          {/* Planned Baseline Reference Strip */}
                          <div className="h-1 w-full rounded-full bg-slate-400/70 dark:bg-slate-600" />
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
        <div id="planning-active-export-surface" className="flex-1 bg-white dark:bg-[#0F1623] overflow-hidden flex flex-col">
          <div className="overflow-x-auto flex-1">
            <table className={`w-full ${isAr ? 'text-right' : 'text-left'} text-xs border-collapse`}>
              <thead className="bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 text-[11px] font-semibold select-none sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-4">{isAr ? 'الكود' : 'Code'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'النوع' : 'Type'}</th>
                  <th className="py-2.5 px-3 min-w-[260px]">{isAr ? 'النشاط والبند' : 'Activity'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'الوحدة' : 'Unit'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'الكمية' : 'Qty'}</th>
                  <th className="py-2.5 px-2 text-center">{isAr ? 'المدة' : 'Duration'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'تاريخ البدء' : 'Start Date'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'تاريخ الانتهاء' : 'End Date'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'الإنجاز الفعلي' : 'Actual %'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 px-4 text-center no-print">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {filtered.map(act => {
                  const isSummary = act.type === 'Summary';
                  const statusDotColor =
                    act.status === 'completed' || act.actualProgress >= 100
                      ? '#10B981'
                      : act.status === 'delayed'
                      ? '#F43F5E'
                      : act.actualProgress > 0
                      ? '#2563EB'
                      : '#94A3B8';

                  return (
                    <tr
                      key={act.id}
                      className={`transition-colors ${
                        isSummary
                          ? 'bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-white'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-code font-semibold whitespace-nowrap text-blue-600 dark:text-blue-400">
                        {act.code}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                          isSummary
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}>
                          {isSummary ? (isAr ? 'ملخص' : 'Summary') : (isAr ? 'نشاط' : 'Task')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-white leading-snug">
                          {isAr ? act.nameAr : act.nameEn}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-code text-[11px] text-slate-500 dark:text-slate-400">
                        {act.unit || (isAr ? 'مقطوعية' : 'LS')}
                      </td>
                      <td className="py-2.5 px-2 text-center font-code text-[11px] font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                        {act.quantity ? Number(act.quantity).toLocaleString() : '1'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-code text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                        {act.durationDays || '7'}
                      </td>
                      <td className="py-2.5 px-3 font-code text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {act.plannedStartDate}
                      </td>
                      <td className="py-2.5 px-3 font-code text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {act.plannedEndDate}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2 justify-center">
                          <span className="font-code font-semibold text-slate-900 dark:text-white w-9 text-left tabular-nums">
                            {act.actualProgress}%
                          </span>
                          <div className="w-16 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${act.actualProgress >= 100 ? 'bg-emerald-500' : act.status === 'delayed' ? 'bg-rose-500' : 'bg-blue-600'}`}
                              style={{ width: `${act.actualProgress}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: statusDotColor }} />
                          <span>
                            {act.status === 'completed' || act.actualProgress >= 100
                              ? (isAr ? 'مكتمل' : 'Completed')
                              : act.status === 'delayed'
                              ? (isAr ? 'متأخر' : 'Delayed')
                              : act.actualProgress > 0
                              ? (isAr ? 'جاري' : 'In Progress')
                              : (isAr ? 'لم يبدأ' : 'Not Started')}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-center no-print">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleEdit(act)}
                            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteActId === act.id ? (
                            <span className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1 py-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteActivity(act.id);
                                  setConfirmDeleteActId(null);
                                }}
                                className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold"
                              >
                                {isAr ? 'حذف' : 'Del'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteActId(null)}
                                className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                              >
                                ✕
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteActId(act.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title={isAr ? 'حذف' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <div className="bg-white dark:bg-[#0F1623] rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-5 shadow-2xl text-xs space-y-4 text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                {editingActivity ? (isAr ? 'تعديل نشاط التخطيط' : 'Edit Planning Activity') : (isAr ? 'إضافة نشاط تخطيطي جديد' : 'Add Planning Activity')}
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'كود النشاط' : 'Code'}</label>
                  <input
                    type="text"
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'البند والتخصص' : 'Discipline'}</label>
                  <select
                    value={disciplineId}
                    onChange={e => setDisciplineId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {disciplines.map(d => (
                      <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'اسم النشاط بالعربية' : 'Activity Name (Arabic)'}</label>
                <input
                  type="text"
                  value={nameAr}
                  onChange={e => setNameAr(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'اسم النشاط بالإنجليزية' : 'Activity Name (English)'}</label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={e => setNameEn(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'الموقع / Zone' : 'Location Zone'}</label>
                  <input
                    type="text"
                    value={zone}
                    onChange={e => setZone(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'المقاول المنفذ' : 'Contractor'}</label>
                  <input
                    type="text"
                    value={contractor}
                    onChange={e => setContractor(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'تاريخ البدء المخطط' : 'Planned Start'}</label>
                  <input
                    type="date"
                    value={plannedStartDate}
                    onChange={e => setPlannedStartDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'تاريخ الانتهاء المخطط' : 'Planned End'}</label>
                  <input
                    type="date"
                    value={plannedEndDate}
                    onChange={e => setPlannedEndDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'نسبة الإنجاز الفعلي (%)' : 'Actual Progress (%)'}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={actualProgress}
                    onChange={e => setActualProgress(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">{isAr ? 'حالة النشاط' : 'Status'}</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value as any)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    <option value="on_track">{isAr ? 'مطابق للجدول' : 'On Track'}</option>
                    <option value="delayed">{isAr ? 'متأخر' : 'Delayed'}</option>
                    <option value="completed">{isAr ? 'مكتمل' : 'Completed'}</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-medium"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  {editingActivity ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : (isAr ? 'إضافة النشاط' : 'Add Activity')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. Integrated Print Preview Studio Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100 max-h-[95vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Printer className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isPrintAr ? 'معاينة وخيارات طباعة البرنامج الزمني' : 'Schedule Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isPrintAr ? 'معاينة مطابقة للورقة الرسمية المطبوعة' : 'Exact official printout preview'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              {/* Paper Preview */}
              <div className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                <div className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded p-6 w-full select-none ${orientation === 'landscape' ? 'max-w-[980px]' : 'max-w-[760px]'}`} dir={isPrintAr ? 'rtl' : 'ltr'}>
                  {showPrintHeader && (
                    <div className="border-2 border-slate-900 p-3 mb-4 rounded-md">
                      <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                        <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-10 w-auto object-contain" />
                        <div className="text-center px-3">
                          <span className="text-xs font-bold text-slate-900 block">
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
                          <tr className="bg-slate-900 text-white font-bold">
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
                      <div className="flex bg-slate-900 text-white text-[9px] font-bold">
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
                                  <div style={{ width: `${act.actualProgress}%` }} className={`h-full ${act.status === 'delayed' ? 'bg-rose-500' : 'bg-blue-600'}`} />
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
              <div className="w-full lg:w-72 bg-white dark:bg-[#0F1623] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrintAr ? 'بدء الطباعة الآن' : 'Print Now'}</span>
                </button>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'نمط العرض المطبوع' : 'Layout Mode'}</label>
                  <select
                    value={printMode}
                    onChange={e => {
                      const val = e.target.value as 'table' | 'gantt';
                      setPrintMode(val);
                      setViewMode(val);
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium"
                  >
                    <option value="table">{isPrintAr ? 'جدول الأنشطة التفصيلي' : 'Detailed Activity Table'}</option>
                    <option value="gantt">{isPrintAr ? 'مخطط جانت الزمني' : 'Gantt Chart Timeline'}</option>
                  </select>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'لغة المستند' : 'Print Language'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPrintLang('ar')} className={`py-1.5 rounded-md border font-semibold ${isPrintAr ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>عربي</button>
                    <button type="button" onClick={() => setPrintLang('en')} className={`py-1.5 rounded-md border font-semibold ${!isPrintAr ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>English</button>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'الورقة والاتجاه' : 'Paper & Orientation'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'a3')} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium">
                      <option value="a4">A4</option>
                      <option value="a3">A3</option>
                    </select>
                    <select value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium">
                      <option value="landscape">{isPrintAr ? 'أفقي' : 'Landscape'}</option>
                      <option value="portrait">{isPrintAr ? 'رأسي' : 'Portrait'}</option>
                    </select>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'خيارات العرض' : 'Sections'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintHeader} onChange={e => setShowPrintHeader(e.target.checked)} className="accent-blue-600" />
                    <span>{isPrintAr ? 'الترويسة والشعارات' : 'Header & Logos'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintStats} onChange={e => setShowPrintStats(e.target.checked)} className="accent-blue-600" />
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
