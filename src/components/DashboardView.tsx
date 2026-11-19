import React, { useState, useMemo } from 'react';
import {
  Plus, Printer, MapPin, Camera, Layers, Calendar,
  TrendingUp, CheckCircle2, AlertTriangle, Clock,
  Filter, ArrowUpRight, FileCheck, MessageSquare, FileText, ScrollText, ExternalLink, ClipboardList, Smartphone
} from 'lucide-react';
import {
  AppTabId, Discipline, IRMaster, Observation,
  ObservationStatus, PlanningActivity, ProjectMetadata, WhatsAppPendingItem
} from '../types';
import { getStatusLabel } from '../utils/helpers';

interface DashboardViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  planningActivities?: PlanningActivity[];
  irMasters?: IRMaster[];
  whatsappQueue?: WhatsAppPendingItem[];
  onNavigateToTab: (tab: AppTabId) => void;
  onNavigateToPlan: () => void;
  onNavigateToTable: (statusFilter?: ObservationStatus | 'all', disciplineFilter?: string) => void;
  onNavigateToPlanning?: () => void;
  onOpenNewObservation: () => void;
  onSelectObservation: (obs: Observation) => void;
  onOpenPrintModal: () => void;
  language?: 'ar' | 'en';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  observations,
  disciplines,
  planningActivities = [],
  irMasters = [],
  whatsappQueue = [],
  onNavigateToTab,
  onNavigateToPlan,
  onNavigateToTable,
  onNavigateToPlanning,
  onOpenNewObservation,
  onSelectObservation,
  onOpenPrintModal,
  language = 'ar',
}) => {
  const isAr = language === 'ar';

  const [selectedStatusFilter, setSelectedStatusFilter] = useState<ObservationStatus | 'all'>('all');
  const [selectedZoneFilter, setSelectedZoneFilter] = useState<string>('all');
  const [hoveredSegment, setHoveredSegment] = useState<ObservationStatus | null>(null);

  const uniqueZones = useMemo(
    () => Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean))),
    [observations]
  );

  const zoneScopedObs = useMemo(() => {
    if (selectedZoneFilter === 'all') return observations;
    return observations.filter((o) => o.locationZone === selectedZoneFilter);
  }, [observations, selectedZoneFilter]);

  const activeFilteredObs = useMemo(() => {
    if (selectedStatusFilter === 'all') return zoneScopedObs;
    return zoneScopedObs.filter((o) => o.status === selectedStatusFilter);
  }, [zoneScopedObs, selectedStatusFilter]);

  // Real Observation KPIs (Zero fabrication)
  const totalCount = zoneScopedObs.length;
  const openCount = zoneScopedObs.filter((o) => o.status === 'open').length;
  const inProgressCount = zoneScopedObs.filter((o) => o.status === 'in_progress').length;
  const verifiedCount = zoneScopedObs.filter((o) => o.status === 'verified').length;
  const reopenedCount = zoneScopedObs.filter((o) => o.status === 'reopened').length;
  const closedCount = zoneScopedObs.filter((o) => o.status === 'closed').length;
  const disputedCount = zoneScopedObs.filter((o) => o.status === 'disputed').length;

  const closureRate = totalCount > 0 ? Math.round((closedCount / totalCount) * 100) : 0;
  const withPhotosCount = activeFilteredObs.filter((o) => o.photos?.length > 0).length;

  // Real IR Master KPIs (Unique Master IR count — revisions never inflate stats!)
  const irStats = useMemo(() => {
    const total = irMasters.length;
    const pending = irMasters.filter((m) => m.latestStatus === 'pending').length;
    const approved = irMasters.filter(
      (m) => m.latestStatus === 'approved' || m.latestStatus === 'approved_with_comments'
    ).length;
    const rejectedOrRevise = irMasters.filter(
      (m) => m.latestStatus === 'rejected' || m.latestStatus === 'revise_resubmit'
    ).length;
    const awaitingResponse = pending + irMasters.filter((m) => m.latestStatus === 'revise_resubmit').length;
    return { total, pending, approved, rejectedOrRevise, awaitingResponse };
  }, [irMasters]);

  // Real WhatsApp Pending Queue KPIs
  const waPendingCount = useMemo(
    () => whatsappQueue.filter((item) => item.status === 'pending').length,
    [whatsappQueue]
  );

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);

  const donutSegments = useMemo(() => {
    const raw = [
      { key: 'closed' as ObservationStatus, labelAr: 'مغلقة ومعتمدة', labelEn: 'Closed', count: closedCount, color: '#059669' },
      { key: 'verified' as ObservationStatus, labelAr: 'تم الفحص', labelEn: 'Verified', count: verifiedCount, color: '#2563eb' },
      { key: 'in_progress' as ObservationStatus, labelAr: 'قيد التنفيذ', labelEn: 'In Progress', count: inProgressCount, color: '#d97706' },
      { key: 'reopened' as ObservationStatus, labelAr: 'أعيد فتحها', labelEn: 'Reopened', count: reopenedCount, color: '#9333ea' },
      { key: 'open' as ObservationStatus, labelAr: 'مفتوحة / متنازع عليها', labelEn: 'Open / Disputed', count: openCount + disputedCount, color: '#dc2626' },
    ];
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let accum = 0;

    return raw.map((seg) => {
      const pct = totalCount > 0 ? seg.count / totalCount : 0;
      const dashLength = pct * circumference;
      const offset = -accum * circumference;
      accum += pct;
      return {
        ...seg,
        pctNum: Math.round(pct * 100),
        dashArray: `${dashLength} ${circumference}`,
        dashOffset: offset,
      };
    });
  }, [closedCount, verifiedCount, inProgressCount, reopenedCount, openCount, disputedCount, totalCount]);

  const discStackedData = useMemo(() => {
    return disciplines
      .map((d) => {
        const items = activeFilteredObs.filter((o) => o.disciplineId === d.id);
        const total = items.length;
        const cClosed = items.filter((o) => o.status === 'closed').length;
        const cVerified = items.filter((o) => o.status === 'verified').length;
        const cInProg = items.filter((o) => o.status === 'in_progress').length;
        const cOpen = total - cClosed - cVerified - cInProg;
        const pct = activeFilteredObs.length > 0 ? Math.round((total / activeFilteredObs.length) * 100) : 0;
        return { ...d, total, cClosed, cVerified, cInProg, cOpen, pct };
      })
      .sort((a, b) => b.total - a.total);
  }, [disciplines, activeFilteredObs]);

  const topZones = useMemo(() => {
    const zoneCounts: Record<string, { total: number; open: number; closed: number }> = {};
    activeFilteredObs.forEach((o) => {
      const zone = o.locationZone || (isAr ? 'الساحة العامة' : 'General Plaza');
      if (!zoneCounts[zone]) zoneCounts[zone] = { total: 0, open: 0, closed: 0 };
      zoneCounts[zone].total += 1;
      if (o.status === 'closed') zoneCounts[zone].closed += 1;
      else zoneCounts[zone].open += 1;
    });

    return Object.entries(zoneCounts)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6);
  }, [activeFilteredObs, isAr]);

  const planningKPIs = useMemo(() => {
    const total = planningActivities.length;
    if (total === 0) return null;
    const avg = Math.round(planningActivities.reduce((s, a) => s + a.actualProgress, 0) / total);
    const completed = planningActivities.filter((a) => a.status === 'completed' || a.actualProgress >= 100).length;
    const delayed = planningActivities.filter((a) => a.status === 'delayed').length;
    const inProg = planningActivities.filter((a) => a.actualProgress > 0 && a.actualProgress < 100 && a.status !== 'delayed').length;
    const notStarted = planningActivities.filter((a) => a.actualProgress === 0).length;
    return { total, avg, completed, delayed, inProg, notStarted };
  }, [planningActivities]);

  const activeHoverItem = hoveredSegment ? donutSegments.find((s) => s.key === hoveredSegment) : null;

  return (
    <div className="space-y-4 text-slate-800 font-sans" dir={isAr ? 'rtl' : 'ltr'}>
      {/* 1. Header Row */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
            {isAr ? 'لوحة التحكم التنفيذية والمؤشرات التفاعلية' : 'Interactive Executive Quality & IR Dashboard'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAr
              ? 'مؤشرات حية مرتبطة بقاعدة البيانات للملاحظات وطلبات الفحص والبرنامج الزمني وبوابة الواتساب'
              : 'Live data-bound KPIs for observations, inspection requests, master schedule, and WhatsApp intake'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-amber-600" />
            <select
              value={selectedZoneFilter}
              onChange={(e) => setSelectedZoneFilter(e.target.value)}
              className="bg-transparent font-bold text-slate-800 focus:outline-none"
            >
              <option value="all">{isAr ? 'كافة المواقع والمناطق' : 'All Site Zones'}</option>
              {uniqueZones.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </div>

          <button
            onClick={() => onNavigateToTab('mobile_field')}
            className="px-3 py-1.5 rounded-lg bg-[#0f2237] hover:bg-slate-800 text-amber-300 font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{isAr ? 'وضع الموبايل الميداني' : 'Mobile Field Mode'}</span>
          </button>

          <button
            onClick={onOpenNewObservation}
            className="px-3 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'ملاحظة جديدة' : 'New Observation'}</span>
          </button>

          <button
            onClick={onOpenPrintModal}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>{isAr ? 'طباعة الملخص' : 'Print Summary'}</span>
          </button>
        </div>
      </div>

      {/* 2. Observations Complete Status Strip (Open, Verified, Reopened, Closed, Disputed, Total) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { key: 'all' as const, count: totalCount, ar: 'إجمالي الملاحظات', en: 'Total Snags', border: 'border-t-[#0f2237]', text: 'text-slate-900' },
          { key: 'open' as const, count: openCount, ar: 'مفتوحة', en: 'Open', border: 'border-t-red-600', text: 'text-red-600' },
          { key: 'verified' as const, count: verifiedCount, ar: 'تم التحقق', en: 'Verified', border: 'border-t-blue-600', text: 'text-blue-600' },
          { key: 'reopened' as const, count: reopenedCount, ar: 'أُعيد فتحها', en: 'Reopened', border: 'border-t-purple-600', text: 'text-purple-700' },
          { key: 'closed' as const, count: closedCount, ar: 'مغلقة', en: 'Closed', border: 'border-t-emerald-600', text: 'text-emerald-700' },
          { key: 'disputed' as const, count: disputedCount, ar: 'متنازع عليها', en: 'Disputed', border: 'border-t-rose-700', text: 'text-rose-800' },
        ].map((card) => {
          const isActive = selectedStatusFilter === card.key;
          return (
            <div
              key={card.key}
              onClick={() => setSelectedStatusFilter((prev) => (prev === card.key && card.key !== 'all' ? 'all' : card.key))}
              className={`bg-white rounded-xl p-3.5 shadow-xs border-t-4 ${card.border} transition-all cursor-pointer relative group ${
                isActive ? 'border border-amber-500 ring-2 ring-amber-400/40 bg-amber-50/20' : 'border border-slate-200 hover:shadow-md'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateToTable(card.key);
                }}
                className="absolute top-2.5 end-2.5 p-1 rounded-md opacity-50 group-hover:opacity-100 hover:bg-slate-100 text-slate-500"
                title={isAr ? 'فتح في سجل الملاحظات' : 'Open in Table'}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
              <div className={`text-2xl font-black tabular-nums ${card.text}`}>{card.count}</div>
              <div className="text-xs font-bold text-slate-800 mt-1">{isAr ? card.ar : card.en}</div>
            </div>
          );
        })}
      </div>

      {/* 3. Inspection Requests (IR) KPI Strip & WhatsApp Pending Queue + Quick Access */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="font-bold text-sm text-slate-900">
                {isAr ? 'موقف طلبات الفحص (Inspection Requests - Master Count)' : 'Inspection Requests Status (IR Masters)'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateToTab('ir')}
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              {isAr ? 'إدارة طلبات الفحص ←' : 'Open IR System →'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
            {[
              { label: isAr ? 'إجمالي IRs' : 'Total IRs', val: irStats.total, cls: 'text-slate-900 bg-slate-50 border-slate-200' },
              { label: isAr ? 'قيد المراجعة' : 'Pending', val: irStats.pending, cls: 'text-amber-800 bg-amber-50 border-amber-200' },
              { label: isAr ? 'معتمد (A/B)' : 'Approved', val: irStats.approved, cls: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
              { label: isAr ? 'مرفوض / يُعاد (C/D)' : 'Rejected / Revise', val: irStats.rejectedOrRevise, cls: 'text-rose-800 bg-rose-50 border-rose-200' },
              { label: isAr ? 'بانتظار رد الاستشاري' : 'Awaiting Response', val: irStats.awaitingResponse, cls: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
            ].map((box, i) => (
              <button
                key={i}
                onClick={() => onNavigateToTab('ir')}
                className={`p-3 rounded-xl border text-center hover:shadow-xs transition-all ${box.cls}`}
              >
                <div className="text-2xl font-black tabular-nums">{box.val}</div>
                <div className="text-[11px] font-bold mt-0.5">{box.label}</div>
              </button>
            ))}
          </div>

          {/* Recent IR Submissions List */}
          {irMasters.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">
                {isAr ? 'أحدث طلبات الفحص المسجلة:' : 'Recent IR Submissions:'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {irMasters.slice(0, 3).map((ir) => (
                  <button
                    key={ir.id}
                    onClick={() => onNavigateToTab('ir')}
                    className={`p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50/40 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold text-slate-900">
                      <span>{ir.irReference} (Rev {ir.currentRevisionNumber})</span>
                      <span className="text-indigo-700">{ir.latestResultCode}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">{ir.workTitle} · {ir.locationZone}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* WhatsApp Intake + Quick Module Shortcuts */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900">
                {isAr ? 'بوابة الواتساب والوصول السريع' : 'WhatsApp Queue & Quick Access'}
              </h3>
            </div>
            <a
              href="https://web.whatsapp.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>WhatsApp Web</span>
            </a>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToTab('whatsapp')}
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 flex items-center justify-between transition-colors"
          >
            <div className={isAr ? 'text-right' : 'text-left'}>
              <div className="text-xs font-bold text-emerald-900">
                {isAr ? 'بوابة الاستقبال والفرز (WhatsApp)' : 'WhatsApp Records Awaiting Review'}
              </div>
              <div className="text-[11px] text-emerald-700">
                {isAr ? 'اضغط لفتح البوابة ومزامنة الصور والتسجيلات الصوتية' : 'Open intake gateway to sync & classify photos/audio'}
              </div>
            </div>
            <span className="text-2xl font-black font-mono tabular-nums text-emerald-800">{waPendingCount}</span>
          </button>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigateToTab('photo_studio')}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{isAr ? 'التقرير المصور' : 'Photo Report'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab('letters')}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <ScrollText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>{isAr ? 'الخطابات الرسمية' : 'Letters'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab('gallery')}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <Camera className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>{isAr ? 'المعرض اليومي' : 'Daily Gallery'}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateToPlan}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{isAr ? 'المخطط العام' : 'Blueprint'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTable(selectedStatusFilter)}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <ClipboardList className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <span>{isAr ? 'سجل الملاحظات' : 'Punch List'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab('ir')}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-2"
            >
              <FileCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>{isAr ? 'طلبات الفحص IR' : 'IR & CIR Forms'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Interactive Visual Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900">
                {isAr ? 'مؤشر الإغلاق وتوزيع الحالات التفاعلي' : 'Interactive Status Distribution'}
              </h3>
            </div>
            {selectedStatusFilter !== 'all' && (
              <button onClick={() => setSelectedStatusFilter('all')} className="text-[11px] font-bold text-amber-700 hover:underline">
                {isAr ? 'إعادة ضبط' : 'Reset'}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-around gap-4 py-2">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle cx="70" cy="70" r="56" fill="none" stroke="#f1f5f9" strokeWidth="18" />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.key}
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredSegment === seg.key || selectedStatusFilter === seg.key ? 22 : 18}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredSegment(seg.key)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    onClick={() => setSelectedStatusFilter((prev) => (prev === seg.key ? 'all' : seg.key))}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-black text-slate-900 font-mono tabular-nums">
                  {activeHoverItem ? `${activeHoverItem.pctNum}%` : `${closureRate}%`}
                </span>
                <span className="text-[10px] font-bold text-slate-500 max-w-[80px] truncate">
                  {activeHoverItem ? (isAr ? activeHoverItem.labelAr : activeHoverItem.labelEn) : isAr ? 'نسبة الإغلاق' : 'Closure Rate'}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-1.5 text-xs">
              {donutSegments.map((seg) => {
                const active = selectedStatusFilter === seg.key;
                return (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredSegment(seg.key)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    onClick={() => setSelectedStatusFilter((prev) => (prev === seg.key ? 'all' : seg.key))}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer transition-all ${
                      active ? 'bg-slate-100 border-slate-400 font-bold' : 'bg-slate-50/70 border-slate-100 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                      <span className="text-slate-800">{isAr ? seg.labelAr : seg.labelEn}</span>
                    </div>
                    <div className="font-mono font-bold tabular-nums text-slate-700">
                      {seg.count} <span className="text-[10px] text-slate-400">({seg.pctNum}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-center text-[11px]">
            <div className="bg-slate-50 rounded-lg p-2 border border-slate-100">
              <span className="text-slate-500 block">{isAr ? 'ملاحظات موثقة بالصور' : 'With Photos'}</span>
              <span className="font-mono font-black tabular-nums text-slate-900">{withPhotosCount}</span>
            </div>
            <div className="bg-slate-50 rounded-lg p-2 border border-slate-100">
              <span className="text-slate-500 block">{isAr ? 'اللوحة التنفيذية' : 'Drawing'}</span>
              <span className="font-mono font-black text-amber-700 truncate block">{project.drawingNumber}</span>
            </div>
          </div>
        </div>

        {/* Discipline Stacked Breakdown */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-600" />
              <h3 className="font-bold text-sm text-slate-900">
                {isAr ? 'تحليل التخصصات (مغلقة مقابل مفتوحة وقيد التنفيذ)' : 'Discipline Stacked Breakdown'}
              </h3>
            </div>
            <button onClick={() => onNavigateToTable(selectedStatusFilter)} className="text-xs text-amber-700 hover:text-amber-800 font-bold">
              {isAr ? 'عرض السجل الكامل ←' : 'View Register →'}
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {discStackedData.map((d) => {
              const closedPct = d.total > 0 ? (d.cClosed / d.total) * 100 : 0;
              const verifiedPct = d.total > 0 ? (d.cVerified / d.total) * 100 : 0;
              const inProgPct = d.total > 0 ? (d.cInProg / d.total) * 100 : 0;
              const openPct = d.total > 0 ? (d.cOpen / d.total) * 100 : 0;

              return (
                <div
                  key={d.id}
                  onClick={() => onNavigateToTable(selectedStatusFilter, d.id)}
                  className="group cursor-pointer hover:bg-slate-50 p-2 rounded-lg border border-transparent hover:border-slate-200 transition-all"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                      <span className="font-bold text-slate-900">{isAr ? d.nameAr : d.nameEn}</span>
                      <span className="font-mono text-[10px] text-slate-400">({d.code})</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                      <span className="text-emerald-700 font-bold">{d.cClosed} {isAr ? 'مغلق' : 'cl'}</span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-800 font-black">{d.total} {isAr ? 'ملاحظة' : 'items'} ({d.pct}%)</span>
                    </div>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden flex">
                    {closedPct > 0 && <div style={{ width: `${closedPct}%` }} className="bg-emerald-600 h-full" />}
                    {verifiedPct > 0 && <div style={{ width: `${verifiedPct}%` }} className="bg-blue-600 h-full" />}
                    {inProgPct > 0 && <div style={{ width: `${inProgPct}%` }} className="bg-amber-500 h-full" />}
                    {openPct > 0 && <div style={{ width: `${openPct}%` }} className="bg-red-500 h-full" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5. Master Schedule Live KPIs + Site Zones Density */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {planningKPIs && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  {isAr ? 'موقف البرنامج الزمني العام للمشروع' : 'Master Schedule Progress Snapshot'}
                </h3>
              </div>
              {onNavigateToPlanning && (
                <button onClick={onNavigateToPlanning} className="text-xs text-indigo-700 hover:text-indigo-800 font-bold">
                  {isAr ? 'فتح البرنامج الزمني ←' : 'Open Schedule →'}
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">{isAr ? 'متوسط الإنجاز الفعلي العام:' : 'Overall Schedule Progress:'}</span>
                <span className="font-mono font-black text-indigo-700 text-sm tabular-nums">{planningKPIs.avg}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
                <div className="bg-indigo-600 h-full rounded-full transition-all duration-500" style={{ width: `${planningKPIs.avg}%` }} />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-xs pt-1">
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
                <div className="font-mono font-black text-emerald-800 text-sm tabular-nums">{planningKPIs.completed}</div>
                <div className="text-[10px] font-bold text-emerald-700">{isAr ? 'مكتمل' : 'Completed'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                <Clock className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                <div className="font-mono font-black text-blue-800 text-sm tabular-nums">{planningKPIs.inProg}</div>
                <div className="text-[10px] font-bold text-blue-700">{isAr ? 'جاري التنفيذ' : 'Active'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600 mx-auto mb-1" />
                <div className="font-mono font-black text-red-800 text-sm tabular-nums">{planningKPIs.delayed}</div>
                <div className="text-[10px] font-bold text-red-700">{isAr ? 'متأخر' : 'Delayed'}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <Calendar className="w-4 h-4 text-slate-500 mx-auto mb-1" />
                <div className="font-mono font-black text-slate-800 text-sm tabular-nums">{planningKPIs.notStarted}</div>
                <div className="text-[10px] font-bold text-slate-600">{isAr ? 'لم يبدأ' : 'Pending'}</div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600" />
              <h3 className="font-bold text-sm text-slate-900">
                {isAr ? 'كثافة الملاحظات حسب المواقع والقطاعات' : 'Defect Density by Location Zone'}
              </h3>
            </div>
            <button onClick={onNavigateToPlan} className="text-xs text-blue-700 hover:text-blue-800 font-bold">
              {isAr ? 'عرض على المخطط ←' : 'Open Blueprint →'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {topZones.map(([zone, stats]) => {
              const isSelectedZone = selectedZoneFilter === zone;
              return (
                <div
                  key={zone}
                  onClick={() => setSelectedZoneFilter((prev) => (prev === zone ? 'all' : zone))}
                  className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                    isSelectedZone ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{zone}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      {stats.closed} {isAr ? 'مغلق' : 'closed'} · {stats.open} {isAr ? 'قائم' : 'open'}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-mono font-black text-slate-800 shrink-0 tabular-nums">
                    {stats.total}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 6. Recent Field Observations Log */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-sm text-slate-900">
              {isAr ? 'أحدث الملاحظات الميدانية المرصودة' : 'Recent Field Observations'}
            </h3>
          </div>
          <button onClick={() => onNavigateToTable(selectedStatusFilter)} className="text-xs text-amber-700 hover:text-amber-800 font-bold">
            {isAr ? 'عرض سجل الملاحظات الكامل ←' : 'View Full Punch List →'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {activeFilteredObs.slice(0, 4).map((obs) => {
            const disc = discMap.get(obs.disciplineId);
            const statusInfo = getStatusLabel(obs.status);

            return (
              <div
                key={obs.id}
                onClick={() => onSelectObservation(obs)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between space-y-2 group"
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-mono font-bold text-slate-900 text-xs">{obs.serialNumber}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white" style={{ backgroundColor: disc?.color || '#0f2237' }}>
                      {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 group-hover:text-amber-700 transition-colors line-clamp-1">{obs.title}</h4>
                  <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{obs.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 text-[10px]">
                  <span className="text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    <span>{obs.locationZone}</span>
                  </span>
                  <span className={`px-1.5 py-0.5 rounded font-bold ${statusInfo.pillBg} ${statusInfo.pillText}`}>
                    {isAr ? statusInfo.textAr : statusInfo.textEn}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
