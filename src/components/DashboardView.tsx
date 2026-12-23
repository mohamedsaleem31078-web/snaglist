import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Edit3,
  Eye,
  Filter,
  Layers,
  Map as MapIcon,
  MapPin,
  PieChart,
  Printer,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  AppTabId,
  Discipline,
  IRMaster,
  Observation,
  ObservationStatus,
  PlanningActivity,
  ProjectMetadata,
} from '../types';
import { exportObservationsToWordDoc, getStatusLabel } from '../utils/helpers';
import { exportDashboardKpiXlsx } from '../utils/excelExportV6';
import { isObservationOverdue, summarizeSlaByContractor } from '../utils/slaTracker';
import type { ObservationFilterStatus } from '../utils/observationFilters';
import { PageExportToolbar } from './PageExportToolbar';
import { PageHeader, StatCard } from './ui/PageHeader';

interface DashboardViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  irMasters?: IRMaster[];
  planningActivities?: PlanningActivity[];
  onNavigateToTab: (tab: AppTabId) => void;
  onNavigateToPlan: () => void;
  onNavigateToTable: (statusFilter?: ObservationFilterStatus, disciplineFilter?: string) => void;
  onOpenNewObservation?: () => void;
  onSelectObservation: (obs: Observation) => void;
  onEditObservation?: (obs: Observation) => void;
  onQuickStatusChange?: (id: string, status: ObservationStatus) => void;
  onPrintSingle?: (obs: Observation) => void;
  onOpenPrintModal: (filter?: { disciplineId?: string; status?: string }) => void;
  language?: 'ar' | 'en';
}

type SortMode = 'newest' | 'serial';
type TrendWindow = '7d' | '30d' | 'all';

function getStatusDotColor(status: ObservationStatus): string {
  switch (status) {
    case 'closed':
      return '#059669';
    case 'verified':
      return '#2563eb';
    case 'in_progress':
      return '#0284c7';
    case 'reopened':
      return '#ea580c';
    case 'disputed':
      return '#64748b';
    case 'open':
    default:
      return '#dc2626';
  }
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  observations,
  disciplines,
  irMasters = [],
  planningActivities = [],
  onNavigateToTab,
  onNavigateToPlan,
  onNavigateToTable,
  onSelectObservation,
  onEditObservation,
  onQuickStatusChange,
  onPrintSingle,
  onOpenPrintModal,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const NavArrow = isAr ? ArrowLeft : ArrowRight;

  const [selectedStatusFilter, setSelectedStatusFilter] = useState<ObservationFilterStatus>('all');
  const [selectedZoneFilter, setSelectedZoneFilter] = useState<string>('all');
  const [selectedDiscFilter, setSelectedDiscFilter] = useState<string>('all');
  const [feedSort, setFeedSort] = useState<SortMode>('newest');
  const [trendWindow, setTrendWindow] = useState<TrendWindow>('30d');
  const [hoveredDonutId, setHoveredDonutId] = useState<ObservationStatus | null>(null);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [chartMounted, setChartMounted] = useState(false);
  const dashboardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setChartMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const uniqueZones = useMemo(
    () => Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean))),
    [observations]
  );

  const zoneScopedObs = useMemo(() => {
    return observations.filter((o) => {
      if (selectedZoneFilter !== 'all' && o.locationZone !== selectedZoneFilter) return false;
      if (selectedDiscFilter !== 'all' && o.disciplineId !== selectedDiscFilter) return false;
      return true;
    });
  }, [observations, selectedZoneFilter, selectedDiscFilter]);

  const activeFilteredObs = useMemo(() => {
    if (selectedStatusFilter === 'all') return zoneScopedObs;
    if (selectedStatusFilter === 'overdue') return zoneScopedObs.filter((o) => isObservationOverdue(o));
    return zoneScopedObs.filter((o) => o.status === selectedStatusFilter);
  }, [zoneScopedObs, selectedStatusFilter]);

  const totalCount = zoneScopedObs.length;
  const openCount = zoneScopedObs.filter((o) => o.status === 'open').length;
  const reopenedCount = zoneScopedObs.filter((o) => o.status === 'reopened').length;
  const disputedCount = zoneScopedObs.filter((o) => o.status === 'disputed').length;
  const inProgressCount = zoneScopedObs.filter((o) => o.status === 'in_progress').length;
  const verifiedCount = zoneScopedObs.filter((o) => o.status === 'verified').length;
  const closedCount = zoneScopedObs.filter((o) => o.status === 'closed').length;
  const overdueCount = zoneScopedObs.filter((o) => isObservationOverdue(o)).length;

  const openAndReopenedTotal = openCount + reopenedCount + disputedCount;
  const processingTotal = inProgressCount + verifiedCount;
  const closureRate = totalCount > 0 ? Math.round((closedCount / totalCount) * 100) : 0;
  const resolvedPlusVerifiedRate =
    totalCount > 0 ? Math.round(((closedCount + verifiedCount) / totalCount) * 100) : 0;
  const openRate = totalCount > 0 ? Math.round((openAndReopenedTotal / totalCount) * 100) : 0;
  const processingRate = totalCount > 0 ? Math.round((processingTotal / totalCount) * 100) : 0;

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);

  const disciplineMatrix = useMemo(() => {
    return disciplines
      .map((d) => {
        const items = activeFilteredObs.filter((o) => o.disciplineId === d.id);
        const total = items.length;
        const closed = items.filter((o) => o.status === 'closed').length;
        const verified = items.filter((o) => o.status === 'verified').length;
        const progress = items.filter((o) => o.status === 'in_progress').length;
        const active = total - closed - verified - progress;
        const rate = total > 0 ? Math.round(((closed + verified) / total) * 100) : 0;
        return { ...d, total, closed, verified, progress, active, rate };
      })
      .sort((a, b) => b.total - a.total);
  }, [disciplines, activeFilteredObs]);

  const zoneHotspots = useMemo(() => {
    const map: Record<string, { total: number; open: number; closed: number }> = {};
    activeFilteredObs.forEach((o) => {
      const z = o.locationZone || (isAr ? 'عام' : 'General');
      if (!map[z]) map[z] = { total: 0, open: 0, closed: 0 };
      map[z].total += 1;
      if (o.status === 'closed' || o.status === 'verified') map[z].closed += 1;
      else map[z].open += 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 7);
  }, [activeFilteredObs, isAr]);

  const statusFunnel = useMemo(
    () => [
      { id: 'open' as ObservationStatus, labelAr: 'مفتوحة', labelEn: 'Open', count: openCount, color: '#dc2626' },
      { id: 'reopened' as ObservationStatus, labelAr: 'أعيد فتحها', labelEn: 'Reopened', count: reopenedCount, color: '#ea580c' },
      { id: 'in_progress' as ObservationStatus, labelAr: 'قيد المعالجة', labelEn: 'In Progress', count: inProgressCount, color: '#0284c7' },
      { id: 'verified' as ObservationStatus, labelAr: 'تم التحقق', labelEn: 'Verified', count: verifiedCount, color: '#2563eb' },
      { id: 'closed' as ObservationStatus, labelAr: 'مغلقة نهائياً', labelEn: 'Closed', count: closedCount, color: '#059669' },
      { id: 'disputed' as ObservationStatus, labelAr: 'متنازع عليها', labelEn: 'Disputed', count: disputedCount, color: '#64748b' },
    ],
    [openCount, reopenedCount, inProgressCount, verifiedCount, closedCount, disputedCount]
  );

  // Interactive SVG Donut geometry (radius = 42, circumference ≈ 263.89)
  const donutRadius = 42;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    if (totalCount === 0) return [];
    let offsetAcc = 0;
    return statusFunnel
      .filter((st) => st.count > 0)
      .map((st) => {
        const fraction = st.count / totalCount;
        const dashLen = fraction * donutCircumference;
        const segment = {
          ...st,
          pct: Math.round(fraction * 100),
          dashArray: `${chartMounted ? dashLen : 0} ${donutCircumference}`,
          dashOffset: -offsetAcc,
        };
        offsetAcc += dashLen;
        return segment;
      });
  }, [statusFunnel, totalCount, donutCircumference, chartMounted]);

  // Interactive Snag Velocity & Closure Trend (grouped chronologically)
  const trendSeries = useMemo(() => {
    const dateBuckets = new Map<string, { date: string; created: number; closed: number }>();
    const todayStr = new Date().toISOString().slice(0, 10);
    const cutoffMs =
      trendWindow === '7d'
        ? Date.now() - 7 * 86400000
        : trendWindow === '30d'
        ? Date.now() - 30 * 86400000
        : 0;

    for (const obs of activeFilteredObs) {
      const cDate = (obs.createdAt || todayStr).slice(0, 10);
      const cMs = Date.parse(cDate);
      if (cutoffMs === 0 || Number.isNaN(cMs) || cMs >= cutoffMs) {
        if (!dateBuckets.has(cDate)) dateBuckets.set(cDate, { date: cDate, created: 0, closed: 0 });
        dateBuckets.get(cDate)!.created += 1;
      }

      if (obs.closedAt || obs.status === 'closed') {
        const clDate = (obs.closedAt || obs.updatedAt || obs.createdAt || todayStr).slice(0, 10);
        const clMs = Date.parse(clDate);
        if (cutoffMs === 0 || Number.isNaN(clMs) || clMs >= cutoffMs) {
          if (!dateBuckets.has(clDate)) dateBuckets.set(clDate, { date: clDate, created: 0, closed: 0 });
          dateBuckets.get(clDate)!.closed += 1;
        }
      }
    }

    let sorted = Array.from(dateBuckets.values()).sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length > 14) {
      sorted = sorted.slice(sorted.length - 14);
    }
    if (sorted.length === 1) {
      sorted = [{ date: sorted[0].date, created: sorted[0].created, closed: sorted[0].closed }];
    }
    const maxVal = Math.max(1, ...sorted.map((d) => Math.max(d.created, d.closed)));
    return { points: sorted, maxVal };
  }, [activeFilteredObs, trendWindow]);

  const recentFeed = useMemo(() => {
    const list = [...activeFilteredObs];
    list.sort((a, b) => {
      if (feedSort === 'serial') {
        return a.serialNumber.localeCompare(b.serialNumber);
      }
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });
    return list;
  }, [activeFilteredObs, feedSort]);

  const scheduleSummary = useMemo(() => {
    const tasks = planningActivities.filter((a) => a.type !== 'Summary');
    if (tasks.length === 0) return { avg: 0, delayed: 0, total: 0 };
    const avg = Math.round(tasks.reduce((acc, a) => acc + Number(a.actualProgress || 0), 0) / tasks.length);
    const delayed = tasks.filter((a) => a.status === 'delayed').length;
    return { avg, delayed, total: tasks.length };
  }, [planningActivities]);

  const pendingIrs = useMemo(
    () => irMasters.filter((m) => m.latestResultCode === 'Pending' || m.latestResultCode === 'C'),
    [irMasters]
  );

  const hasActiveFilter =
    selectedStatusFilter !== 'all' || selectedZoneFilter !== 'all' || selectedDiscFilter !== 'all';

  const activeDonutFocus =
    hoveredDonutId ? statusFunnel.find((s) => s.id === hoveredDonutId) : null;

  return (
    <div
      ref={dashboardRef}
      className="flex-1 flex flex-col min-h-0 bg-[var(--background)] text-[var(--foreground)]"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. Lovable PageHeader */}
      <PageHeader
        eyebrow={isAr ? project.projectNameAr : project.projectNameEn}
        title={isAr ? 'لوحة التحكم' : 'Dashboard'}
        subtitle={`${project.drawingNumber} · ${totalCount} ${isAr ? 'ملاحظة' : 'snags'} · ${resolvedPlusVerifiedRate}% ${isAr ? 'إغلاق وتحقق' : 'resolved'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[var(--card)] border border-[var(--border)] rounded-md px-2.5 h-8 text-xs">
              <Filter className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
              <select
                value={selectedZoneFilter}
                onChange={(e) => setSelectedZoneFilter(e.target.value)}
                className="bg-transparent font-medium text-[var(--foreground)] focus:outline-none text-xs"
              >
                <option value="all" className="bg-[var(--card)]">{isAr ? 'كل القطاعات' : 'All Zones'}</option>
                {uniqueZones.map((z) => (
                  <option key={z} value={z} className="bg-[var(--card)]">{z}</option>
                ))}
              </select>
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSelectedStatusFilter('all');
                  setSelectedZoneFilter('all');
                  setSelectedDiscFilter('all');
                }}
                className="h-8 px-2.5 rounded-md border border-[var(--gem-accent)]/30 bg-[var(--gem-accent-soft)] text-[var(--gem-accent)] text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 btn-press"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isAr ? 'إلغاء التصفية' : 'Reset'}</span>
              </button>
            )}

            <PageExportToolbar
              compact
              targetRef={dashboardRef}
              fileBaseName={`GEM_Dashboard_${selectedZoneFilter === 'all' ? 'All' : selectedZoneFilter}`}
              pageTitle={isAr ? 'لوحة التحكم — مشروع المتحف المصري الكبير' : 'Executive Dashboard'}
              language={language}
              onExportExcel={() => exportDashboardKpiXlsx(activeFilteredObs, disciplines, project, language)}
              onExportWord={() => exportObservationsToWordDoc(activeFilteredObs, disciplines, project, language)}
              onPrintCustom={() => onOpenPrintModal({ status: selectedStatusFilter === 'all' ? 'all' : selectedStatusFilter })}
            />

            <button
              type="button"
              onClick={onNavigateToPlan}
              className="px-3 h-8 rounded-md bg-[var(--card)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] border border-[var(--input)] text-xs font-medium text-[var(--foreground)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors btn-press cursor-pointer"
            >
              <MapIcon className="w-3.5 h-3.5 text-[var(--gem-accent)]" />
              <span>{isAr ? 'المخططات' : 'Drawings'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('gem:open-ai-assist', { detail: { section: 'dashboard' } }));
                }
              }}
              className="px-2.5 h-8 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors btn-press cursor-pointer"
              title={isAr ? 'فتح المساعد الذكي للوحة التحكم' : 'Open AI Assistant'}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAr ? 'ذكاء اصطناعي' : 'AI'}</span>
            </button>
          </div>
        }
      />

      <div className="p-4 md:p-8 space-y-6 flex-1 overflow-y-auto">
        {/* 2. 5-Column KPI Stat Cards with Vertical Accent Stripe & Overdue KPI */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <StatCard
            label={isAr ? 'إجمالي الملاحظات' : 'Total Snags'}
            value={totalCount}
            hint={`${openAndReopenedTotal + inProgressCount} ${isAr ? 'نشطة' : 'active'} · ${disciplines.length} ${isAr ? 'تخصصات' : 'disciplines'}`}
            tone="var(--gem-accent)"
            icon={<ClipboardList />}
            onClick={() => onNavigateToTable('all')}
          />
          <StatCard
            label={isAr ? 'ملاحظات نشطة وبحاجة إجراء' : 'Open & Re-opened'}
            value={openAndReopenedTotal}
            hint={reopenedCount > 0 ? (isAr ? `${reopenedCount} إعادة فتح · ${openRate}%` : `${reopenedCount} reopened · ${openRate}%`) : (isAr ? `نسبة المفتوحة ${openRate}%` : `${openRate}% open rate`)}
            tone="var(--st-open)"
            icon={<Activity />}
            active={selectedStatusFilter === 'open'}
            onClick={() => setSelectedStatusFilter((p) => (p === 'open' ? 'all' : 'open'))}
          />
          <StatCard
            label={isAr ? 'قيد المعالجة والتحقق' : 'In Progress & Verified'}
            value={processingTotal}
            hint={`${verifiedCount} ${isAr ? 'تم التحقق' : 'verified'} · ${processingRate}%`}
            tone="var(--st-progress)"
            icon={<Clock3 />}
            active={selectedStatusFilter === 'in_progress'}
            onClick={() => setSelectedStatusFilter((p) => (p === 'in_progress' ? 'all' : 'in_progress'))}
          />
          <StatCard
            label={isAr ? 'متأخرة عن الموعد' : 'Overdue (SLA)'}
            value={overdueCount}
            hint={
              overdueCount > 0
                ? isAr ? 'انقر لتصفية الملاحظات المتأخرة' : 'Click to filter overdue items'
                : isAr ? 'لا توجد ملاحظات متأخرة' : 'All within SLA target'
            }
            tone="#e11d48"
            icon={<ShieldAlert />}
            active={selectedStatusFilter === 'overdue'}
            onClick={() => setSelectedStatusFilter((p) => (p === 'overdue' ? 'all' : 'overdue'))}
          />
          <StatCard
            label={isAr ? 'نسبة الإغلاق المعتمد' : 'Closure Rate'}
            value={`${closureRate}%`}
            hint={`${closedCount} ${isAr ? `من ${totalCount} مغلقة نهائياً` : `/ ${totalCount} closed`}`}
            tone="var(--st-closed)"
            icon={<CheckCircle2 />}
            active={selectedStatusFilter === 'closed'}
            onClick={() => setSelectedStatusFilter((p) => (p === 'closed' ? 'all' : 'closed'))}
          />
        </section>

        {/* 3. Interactive Data Visualization Row (Velocity Timeline + Interactive Status Donut) */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          {/* Snag Velocity & Closure Trend Chart (7 cols) */}
          <div className="xl:col-span-7 card-surface p-5 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 gem-accent-text" />
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    {isAr ? 'حركة الرصد والإغلاق الزمنية' : 'Snag Velocity & Closure Timeline'}
                  </h2>
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  {isAr ? 'مقارنة تفاعلية بين الملاحظات المرصودة والمغلقة — مرر المؤشر لعرض التفاصيل' : 'Interactive comparison of snags logged vs. closed — hover bars for details'}
                </p>
              </div>

              <div className="inline-flex items-center rounded-md bg-[var(--muted-bg)] p-0.5 border border-[var(--border)] text-[11px]">
                {(
                  [
                    { id: '7d' as TrendWindow, ar: '7 أيام', en: '7D' },
                    { id: '30d' as TrendWindow, ar: '30 يوم', en: '30D' },
                    { id: 'all' as TrendWindow, ar: 'الكل', en: 'All' },
                  ] as const
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setTrendWindow(w.id)}
                    className={`px-2.5 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      trendWindow === w.id
                        ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {isAr ? w.ar : w.en}
                  </button>
                ))}
              </div>
            </div>

            {trendSeries.points.length === 0 ? (
              <div className="flex-1 min-h-[190px] flex items-center justify-center text-xs text-[var(--muted-foreground)]">
                {isAr ? 'لا توجد بيانات زمنية ضمن هذا النطاق' : 'No timeline activity in this range'}
              </div>
            ) : (
              <div className="relative flex-1 flex flex-col justify-end pt-6">
                {/* Hover Tooltip Readout */}
                {hoveredTrendIdx !== null && trendSeries.points[hoveredTrendIdx] && (
                  <div className="absolute top-0 end-0 bg-[var(--sidebar)] text-white px-3 py-1.5 rounded-md text-[11px] flex items-center gap-3 shadow-lg z-10 pointer-events-none tabular-nums">
                    <span className="font-code font-semibold text-slate-300">
                      {trendSeries.points[hoveredTrendIdx].date}
                    </span>
                    <span className="text-[var(--sidebar-primary)] font-semibold">
                      {isAr ? 'مرصود:' : 'Logged:'} {trendSeries.points[hoveredTrendIdx].created}
                    </span>
                    <span className="text-emerald-400 font-semibold">
                      {isAr ? 'مغلق:' : 'Closed:'} {trendSeries.points[hoveredTrendIdx].closed}
                    </span>
                  </div>
                )}

                <div className="h-44 flex items-end gap-1.5 sm:gap-2.5 border-b border-[var(--border)] pb-2 px-1">
                  {trendSeries.points.map((pt, idx) => {
                    const createdPct = Math.max(4, Math.round((pt.created / trendSeries.maxVal) * 100));
                    const closedPct = Math.max(pt.closed > 0 ? 4 : 0, Math.round((pt.closed / trendSeries.maxVal) * 100));
                    const isHovered = hoveredTrendIdx === idx;
                    return (
                      <div
                        key={pt.date}
                        onMouseEnter={() => setHoveredTrendIdx(idx)}
                        onMouseLeave={() => setHoveredTrendIdx(null)}
                        className={`flex-1 h-full flex flex-col justify-end items-center gap-1 rounded px-0.5 transition-colors cursor-pointer ${
                          isHovered ? 'bg-[var(--muted-bg)]' : ''
                        }`}
                      >
                        <div className="w-full flex-1 flex items-end justify-center gap-1">
                          <div
                            className="w-2.5 sm:w-3.5 rounded-t bg-[var(--gem-accent)]/85 hover:bg-[var(--gem-accent)] transition-all duration-500"
                            style={{ height: chartMounted ? `${createdPct}%` : '0%' }}
                            title={`${pt.date}: ${pt.created}`}
                          />
                          <div
                            className="w-2.5 sm:w-3.5 rounded-t bg-[var(--st-closed)]/85 hover:bg-[var(--st-closed)] transition-all duration-500"
                            style={{ height: chartMounted ? `${closedPct}%` : '0%' }}
                            title={`${pt.date}: ${pt.closed}`}
                          />
                        </div>
                        <span className="font-code text-[9px] text-[var(--muted-foreground)] tabular-nums truncate max-w-full">
                          {pt.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-2.5 text-[11px] text-[var(--muted-foreground)]">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[var(--gem-accent)]" />
                      <span>{isAr ? 'ملاحظات مرصودة' : 'Logged Snags'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[var(--st-closed)]" />
                      <span>{isAr ? 'ملاحظات مغلقة' : 'Closed Snags'}</span>
                    </span>
                  </div>
                  <span className="font-code tabular-nums">
                    {isAr ? `الذروة اليومية: ${trendSeries.maxVal}` : `Daily Peak: ${trendSeries.maxVal}`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Status Donut Chart + Clickable Legend (5 cols) */}
          <div className="xl:col-span-5 card-surface p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 gem-accent-text" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isAr ? 'توزيع الحالات التفاعلي' : 'Interactive Status Breakdown'}
                </h2>
              </div>
              <span className="text-xs font-code text-slate-500 dark:text-slate-400 tabular-nums">
                {totalCount} {isAr ? 'بند' : 'items'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 my-auto py-2">
              {/* Interactive Multi-Segment SVG Donut */}
              <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 110 110" className="w-40 h-40 -rotate-90">
                  <circle
                    cx="55"
                    cy="55"
                    r={donutRadius}
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-100 dark:text-slate-800"
                    strokeWidth="12"
                  />
                  {donutSegments.map((seg) => {
                    const isFocused = hoveredDonutId === seg.id || selectedStatusFilter === seg.id;
                    return (
                      <circle
                        key={seg.id}
                        cx="55"
                        cy="55"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isFocused ? 15 : 12}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        className="cursor-pointer transition-all duration-300"
                        style={{
                          opacity:
                            hoveredDonutId && hoveredDonutId !== seg.id
                              ? 0.45
                              : 1,
                        }}
                        onMouseEnter={() => setHoveredDonutId(seg.id)}
                        onMouseLeave={() => setHoveredDonutId(null)}
                        onClick={() =>
                          setSelectedStatusFilter((p) => (p === seg.id ? 'all' : seg.id))
                        }
                      />
                    );
                  })}
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                  <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {activeDonutFocus
                      ? `${totalCount > 0 ? Math.round((activeDonutFocus.count / totalCount) * 100) : 0}%`
                      : `${closureRate}%`}
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {activeDonutFocus
                      ? (isAr ? activeDonutFocus.labelAr : activeDonutFocus.labelEn)
                      : (isAr ? 'معدل الإغلاق' : 'Closure Rate')}
                  </span>
                </div>
              </div>

              {/* Clickable Legend */}
              <div className="flex-1 w-full space-y-1">
                {statusFunnel.map((st) => {
                  const pct = totalCount > 0 ? Math.round((st.count / totalCount) * 100) : 0;
                  const isActive = selectedStatusFilter === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onMouseEnter={() => setHoveredDonutId(st.id)}
                      onMouseLeave={() => setHoveredDonutId(null)}
                      onClick={() => setSelectedStatusFilter((p) => (p === st.id ? 'all' : st.id))}
                      className={`w-full text-start rounded-lg px-2.5 py-1.5 transition-colors flex items-center justify-between text-xs ${
                        isActive
                          ? 'bg-slate-100 dark:bg-slate-800 font-semibold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 truncate">
                        <span className="size-2.5 rounded-xs shrink-0" style={{ backgroundColor: st.color }} />
                        <span className="truncate">{isAr ? st.labelAr : st.labelEn}</span>
                      </span>
                      <span className="font-code tabular-nums text-slate-900 dark:text-white font-semibold shrink-0">
                        {st.count} <span className="text-slate-400 font-normal text-[11px]">({pct}%)</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Discipline Matrix + Site Zone Hotspots */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <div className="xl:col-span-7 card-surface flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 gem-accent-text" />
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {isAr ? 'مؤشرات الأداء حسب التخصص الهندسي' : 'Discipline Performance Matrix'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToTable(selectedStatusFilter, selectedDiscFilter)}
                className="text-xs font-semibold gem-accent-text hover:underline inline-flex items-center gap-1 no-print"
              >
                <span>{isAr ? 'فتح السجل الكامل' : 'Open Register'}</span>
                <NavArrow className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 flex-1">
              {disciplineMatrix.map((d) => {
                const donePct = d.total > 0 ? ((d.closed + d.verified) / d.total) * 100 : 0;
                const progPct = d.total > 0 ? (d.progress / d.total) * 100 : 0;
                const openPct = d.total > 0 ? (d.active / d.total) * 100 : 0;
                const isDiscSelected = selectedDiscFilter === d.id;
                return (
                  <div
                    key={d.id}
                    className={`px-4 py-3 transition-colors ${
                      isDiscSelected ? 'bg-blue-50/60 dark:bg-blue-950/25' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <button
                        type="button"
                        onClick={() => setSelectedDiscFilter((prev) => (prev === d.id ? 'all' : d.id))}
                        className="flex items-center gap-2.5 min-w-0 text-start"
                        title={isAr ? 'تصفية اللوحة بهذا التخصص' : 'Filter dashboard by discipline'}
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                        <span className="font-code text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                          {d.code}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {isAr ? d.nameAr : d.nameEn}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigateToTable(selectedStatusFilter, d.id)}
                        className="flex items-center gap-3 text-xs tabular-nums shrink-0 hover:underline"
                      >
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {d.active} {isAr ? 'مفتوح' : 'open'}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {d.closed + d.verified} {isAr ? 'منجز' : 'done'}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-code font-bold text-slate-900 dark:text-white w-10 text-end">
                          {d.rate}%
                        </span>
                      </button>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                      {donePct > 0 && (
                        <div
                          className="h-full bg-emerald-600 transition-all duration-700"
                          style={{ width: chartMounted ? `${donePct}%` : '0%' }}
                        />
                      )}
                      {progPct > 0 && (
                        <div
                          className="h-full bg-sky-500 transition-all duration-700"
                          style={{ width: chartMounted ? `${progPct}%` : '0%' }}
                        />
                      )}
                      {openPct > 0 && (
                        <div
                          className="h-full bg-rose-500 transition-all duration-700"
                          style={{ width: chartMounted ? `${openPct}%` : '0%' }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}

              {disciplineMatrix.length === 0 && (
                <div className="py-12 text-center text-xs text-slate-400">
                  {isAr ? 'لا توجد تخصصات مسجلة' : 'No disciplines configured'}
                </div>
              )}
            </div>
          </div>

          {/* Zone Hotspots (5 cols) */}
          <div className="xl:col-span-5 card-surface p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 gem-accent-text" />
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {isAr ? 'القطاعات والمناطق الأكثر تسجيلاً' : 'Site Zone Hotspots'}
                </h2>
              </div>
              <span className="text-xs font-code text-slate-500 dark:text-slate-400 tabular-nums">
                {uniqueZones.length}
              </span>
            </div>

            <div className="space-y-2.5 flex-1">
              {zoneHotspots.map(([zone, stats]) => {
                const pctClosed = stats.total > 0 ? Math.round((stats.closed / stats.total) * 100) : 0;
                const isZoneSelected = selectedZoneFilter === zone;
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => setSelectedZoneFilter((prev) => (prev === zone ? 'all' : zone))}
                    className={`w-full p-2.5 rounded-lg border text-start text-xs transition-colors space-y-1.5 ${
                      isZoneSelected
                        ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/25'
                        : 'border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate font-semibold text-slate-900 dark:text-white">{zone}</span>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums font-code">
                        <span className="text-rose-600 dark:text-rose-400">{stats.open} {isAr ? 'مفتوح' : 'open'}</span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-900 dark:text-white font-semibold">{stats.total}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 w-9 text-end">{pctClosed}%</span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all duration-700"
                        style={{ width: chartMounted ? `${pctClosed}%` : '0%' }}
                      />
                    </div>
                  </button>
                );
              })}

              {zoneHotspots.length === 0 && (
                <div className="py-12 text-center text-xs text-slate-400">
                  {isAr ? 'لا توجد مناطق مسجلة بعد' : 'No zones recorded yet'}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 5. Lovable Bottom Row: Recent Site Snags Feed (2 cols) + Schedule & IR Summary (1 col) */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 card-surface overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 gem-accent-text" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {isAr ? 'ملاحظات تحتاج متابعة' : 'Recent Site Snags'}
              </h2>
              <span className="text-[var(--border)]">·</span>
              <span className="font-code text-xs text-[var(--muted-foreground)] tabular-nums">
                {recentFeed.length}
              </span>
            </div>

            <div className="flex items-center gap-2 no-print">
              <label className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 h-8 text-xs">
                <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={feedSort}
                  onChange={(e) => setFeedSort(e.target.value as SortMode)}
                  className="bg-transparent text-xs font-medium focus:outline-none"
                >
                  <option value="newest" className="bg-white dark:bg-slate-900">{isAr ? 'الأحدث' : 'Newest'}</option>
                  <option value="serial" className="bg-white dark:bg-slate-900">{isAr ? 'الرقم التسلسلي' : 'Serial ID'}</option>
                </select>
              </label>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[420px] overflow-y-auto">
            {recentFeed.slice(0, 30).map((obs) => {
              const disc = discMap.get(obs.disciplineId);
              const statusInfo = getStatusLabel(obs.status);
              const dotColor = getStatusDotColor(obs.status);
              const thumb = obs.photos?.[0]?.markedUpUrl || obs.photos?.[0]?.annotatedUrl || obs.photos?.[0]?.originalUrl;

              return (
                <div
                  key={obs.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectObservation(obs)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-start"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={obs.serialNumber}
                        className="w-12 h-10 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-10 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                        <Camera className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-code font-semibold text-[var(--gem-accent)] tabular-nums">
                          {obs.serialNumber}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: disc?.color || '#2563eb' }} />
                          <span>{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</span>
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400 truncate">{obs.locationZone}</span>
                      </div>

                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {obs.title || obs.description}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 no-print">
                    {onQuickStatusChange ? (
                      <div className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                        <span className="size-1.5 rounded-xs shrink-0" style={{ backgroundColor: dotColor }} />
                        <select
                          value={obs.status}
                          onChange={(e) => onQuickStatusChange(obs.id, e.target.value as ObservationStatus)}
                          className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
                        >
                          <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                          <option value="in_progress">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
                          <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
                          <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                          <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
                          <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                        </select>
                      </div>
                    ) : (
                      <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <span className="size-1.5 rounded-xs" style={{ backgroundColor: dotColor }} />
                        <span>{isAr ? statusInfo.textAr : statusInfo.textEn}</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectObservation(obs)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      title={isAr ? 'عرض' : 'Inspect'}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {onEditObservation && (
                      <button
                        type="button"
                        onClick={() => onEditObservation(obs)}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        title={isAr ? 'تعديل' : 'Edit'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onPrintSingle && (
                      <button
                        type="button"
                        onClick={() => onPrintSingle(obs)}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        title={isAr ? 'طباعة' : 'Print'}
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {recentFeed.length === 0 && (
              <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
                {isAr ? 'لا توجد ملاحظات نشطة مطابقة حالياً' : 'No matching observations found'}
              </div>
            )}
          </div>
        </div>

        {/* Lovable Right Column: Schedule Progress + Inspection Requests (IR) Summary */}
        <div className="space-y-4">
          <section className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {isAr ? 'تقدم الجدول الزمني' : 'Schedule Progress'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateToTab('planning')}
                className="text-xs font-medium text-[var(--gem-accent)] hover:underline cursor-pointer no-print"
              >
                {isAr ? 'التفاصيل' : 'Details'}
              </button>
            </div>
            <div className="mt-3 flex items-end gap-2">
              <span className="text-4xl font-bold tabular-nums text-[var(--foreground)]">
                {scheduleSummary.avg}%
              </span>
              <span className="mb-1 text-xs text-[var(--muted-foreground)]">
                {isAr ? 'متوسط الإنجاز الفعلي' : 'Actual completion'}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--muted-bg)]">
              <div
                className="h-full rounded-full bg-[var(--gem-accent)] transition-all duration-700"
                style={{ width: `${scheduleSummary.avg}%` }}
              />
            </div>
            <div className="mt-2 text-xs text-[var(--muted-foreground)]">
              {scheduleSummary.delayed} {isAr ? `نشاط متأخر من ${scheduleSummary.total}` : `delayed of ${scheduleSummary.total} tasks`}
            </div>
          </section>

          <section className="card-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <ClipboardCheck className="size-4 text-[var(--gem-accent)]" />
                <span>{isAr ? 'طلبات الفحص (IR)' : 'Inspection Requests'}</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateToTab('ir')}
                className="text-xs font-medium text-[var(--gem-accent)] hover:underline cursor-pointer no-print"
              >
                {isAr ? 'السجل' : 'Register'}
              </button>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {irMasters.slice(0, 4).map((ir) => (
                <button
                  key={ir.id}
                  type="button"
                  onClick={() => onNavigateToTab('ir')}
                  className="w-full flex items-center gap-3 px-5 py-2.5 text-start hover:bg-[var(--muted-bg)]/60 transition-colors cursor-pointer"
                >
                  <span className="font-code text-xs font-semibold text-[var(--foreground)] shrink-0">
                    {ir.irReference}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-[var(--muted-foreground)]">
                    {ir.workTitle}
                  </span>
                  <span
                    className="status-chip font-code"
                    style={
                      {
                        '--chip':
                          ir.latestResultCode === 'A'
                            ? 'var(--st-closed)'
                            : ir.latestResultCode === 'B'
                            ? 'var(--st-verified)'
                            : ir.latestResultCode === 'C' || ir.latestResultCode === 'D'
                            ? 'var(--st-open)'
                            : 'var(--st-progress)',
                      } as React.CSSProperties
                    }
                  >
                    {ir.latestResultCode}
                  </span>
                </button>
              ))}
              {irMasters.length === 0 && (
                <div className="px-5 py-6 text-center text-xs text-[var(--muted-foreground)]">
                  {isAr ? 'لا توجد طلبات فحص مسجلة' : 'No inspection requests yet'}
                </div>
              )}
            </div>
            {pendingIrs.length > 0 && (
              <div className="border-t border-[var(--border)] px-5 py-2.5 text-xs text-[var(--muted-foreground)]">
                {pendingIrs.length} {isAr ? 'طلب بانتظار إجراء' : 'pending action'}
              </div>
            )}
          </section>

          {(() => {
            const slaRows = summarizeSlaByContractor(observations).slice(0, 5);
            return (
              <section className="card-surface overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                    <ShieldAlert className="size-4 text-[var(--gem-accent)]" />
                    <span>{isAr ? 'متابعة SLA المقاولين' : 'Contractor SLA'}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigateToTable(overdueCount > 0 ? 'overdue' : 'open')}
                    className="text-xs font-medium text-[var(--gem-accent)] hover:underline cursor-pointer no-print"
                  >
                    {overdueCount > 0
                      ? (isAr ? `المتأخرة (${overdueCount})` : `Overdue (${overdueCount})`)
                      : (isAr ? 'التفاصيل' : 'View')}
                  </button>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {slaRows.map((row) => (
                    <button
                      key={row.contractor}
                      type="button"
                      onClick={() => onNavigateToTable(row.overdueCount > 0 ? 'overdue' : 'open')}
                      className="w-full flex items-center justify-between gap-2 px-5 py-2.5 text-start hover:bg-[var(--muted-bg)]/60 transition-colors cursor-pointer"
                    >
                      <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                        {row.contractor}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 font-code text-[11px] tabular-nums">
                        <span className="text-[var(--muted-foreground)]">{row.totalOpen}</span>
                        {row.overdueCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold">
                            {isAr ? `${row.overdueCount} متأخر` : `${row.overdueCount} late`}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                  {slaRows.length === 0 && (
                    <div className="px-5 py-5 text-center text-xs text-[var(--muted-foreground)]">
                      {isAr ? 'كافة الملاحظات ضمن المهلة المحددة' : 'All items within SLA'}
                    </div>
                  )}
                </div>
              </section>
            );
          })()}
        </div>
        </section>
      </div>
    </div>
  );
};

