import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  X,
  CheckSquare,
  Camera,
  Trash2,
  ArrowUpLeft,
  ArrowUpRight,
  MapPin,
  Bookmark,
  Plus,
  FileText,
  ClipboardCheck,
  Calendar,
  MessageSquare,
  BarChart3,
  Users,
  User,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  AppTabId,
  DailyPhoto,
  Discipline,
  IRMaster,
  Observation,
  ObservationStatus,
  OfficialLetterDocument,
  PlanningActivity,
  RecycleBinEntry,
  WhatsAppPendingItem,
} from '../types';
import { createUuid } from '../domain/domainState';
import { idbGet, idbSet, V6_STORE_KEYS } from '../utils/storageEngine';
import { fuzzySearch, matchesFuzzyArabic, parseSmartArabicQuery } from '../lib/search';
import { isObservationOverdue } from '../utils/slaTracker';
import { authorizedFetch } from '../lib/apiClient';

export interface SavedSearchView {
  id: string;
  name: string;
  scope: 'personal' | 'shared';
  query: string;
  category: string;
  statusFilter: ObservationStatus | 'all';
  disciplineFilter: string;
  createdAt: string;
}

interface SearchResultItem {
  id: string;
  category: 'observation' | 'plan' | 'gallery' | 'ir' | 'schedule' | 'whatsapp' | 'letters' | 'reports' | 'trash';
  title: string;
  subtitle: string;
  meta: string;
  tabTarget: AppTabId | 'recycle_bin';
  observationObj?: Observation;
}

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  observations: Observation[];
  disciplines: Discipline[];
  dailyPhotos: DailyPhoto[];
  recycleBin: RecycleBinEntry[];
  irMasters?: IRMaster[];
  planningActivities?: PlanningActivity[];
  officialLetters?: OfficialLetterDocument[];
  whatsappQueue?: WhatsAppPendingItem[];
  onNavigateTab: (tab: AppTabId) => void;
  onSelectObservation: (obs: Observation) => void;
  onOpenRecycleBin: () => void;
  language: 'ar' | 'en';
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  observations,
  disciplines,
  dailyPhotos,
  recycleBin,
  irMasters = [],
  planningActivities = [],
  officialLetters = [],
  whatsappQueue = [],
  onNavigateTab,
  onSelectObservation,
  onOpenRecycleBin,
  language,
}) => {
  const isAr = language === 'ar';
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ObservationStatus | 'all'>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [savedViews, setSavedViews] = useState<SavedSearchView[]>([]);
  const [newViewName, setNewViewName] = useState('');
  const [newViewScope, setNewViewScope] = useState<'personal' | 'shared'>('personal');
  const [aiZoneFilter, setAiZoneFilter] = useState<string>('all');
  const [aiOlderThanDays, setAiOlderThanDays] = useState<number | null>(null);
  const [aiOnlyOverdue, setAiOnlyOverdue] = useState<boolean>(false);
  const [aiParsing, setAiParsing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
      void idbGet<SavedSearchView[]>(V6_STORE_KEYS.SAVED_SEARCH_VIEWS).then((loaded) => {
        if (Array.isArray(loaded)) setSavedViews(loaded);
      });
    }
  }, [isOpen]);

  const handleSaveCurrentView = async () => {
    const trimmed = newViewName.trim() || `${activeCategory} · ${query.trim() || statusFilter}`;
    const view: SavedSearchView = {
      id: `view-${createUuid().slice(0, 8)}`,
      name: trimmed,
      scope: newViewScope,
      query,
      category: activeCategory,
      statusFilter,
      disciplineFilter,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const next = [view, ...savedViews].slice(0, 24);
    setSavedViews(next);
    setNewViewName('');
    await idbSet(V6_STORE_KEYS.SAVED_SEARCH_VIEWS, next);
  };

  const handleDeleteView = async (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    await idbSet(V6_STORE_KEYS.SAVED_SEARCH_VIEWS, next);
  };

  const applySavedView = (v: SavedSearchView) => {
    setQuery(v.query);
    setActiveCategory(v.category);
    setStatusFilter(v.statusFilter);
    setDisciplineFilter(v.disciplineFilter);
  };

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);

  const applyParsedSemanticFilters = (parsed: Record<string, any>) => {
    const nextDiscipline = parsed.disciplineId || parsed.disciplineFilter;
    if (parsed.statusFilter) setStatusFilter(parsed.statusFilter);
    if (nextDiscipline) setDisciplineFilter(nextDiscipline);
    if (parsed.zone) setAiZoneFilter(parsed.zone);
    if (typeof parsed.olderThanDays === 'number' && parsed.olderThanDays > 0) {
      setAiOlderThanDays(parsed.olderThanDays);
    } else {
      setAiOlderThanDays(null);
    }
    setAiOnlyOverdue(Boolean(parsed.onlyOverdue));
    const hasExtractedFilters = Boolean(
      parsed.statusFilter ||
        nextDiscipline ||
        parsed.zone ||
        (typeof parsed.olderThanDays === 'number' && parsed.olderThanDays > 0) ||
        parsed.onlyOverdue
    );
    if (Array.isArray(parsed.keywords) && parsed.keywords.length > 0) {
      setQuery(parsed.keywords.join(' '));
    } else if (typeof parsed.keywords === 'string' && parsed.keywords.trim()) {
      setQuery(parsed.keywords.trim());
    } else if (hasExtractedFilters) {
      setQuery('');
    }
    setActiveCategory('observation');
  };

  const handleSmartAiParse = async () => {
    const trimmed = query.trim();
    if (!trimmed || aiParsing) return;
    setAiParsing(true);
    const zones = Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean)));
    const discPayload = disciplines.map((d) => ({
      id: d.id,
      code: d.code,
      nameAr: d.nameAr,
      nameEn: d.nameEn,
    }));
    const applyOffline = () => {
      const localParsed = parseSmartArabicQuery(trimmed, discPayload, zones);
      applyParsedSemanticFilters(localParsed);
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        applyOffline();
        return;
      }
      const resp = await authorizedFetch('/api/gemini/search-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          disciplines: discPayload,
          zones,
        }),
      });
      if (!resp.ok) {
        applyOffline();
        return;
      }
      const raw = await resp.json();
      const parsed = raw?.parsed || raw;
      if (!parsed || typeof parsed !== 'object') {
        applyOffline();
        return;
      }
      applyParsedSemanticFilters(parsed);
    } catch {
      applyOffline();
    } finally {
      setAiParsing(false);
    }
  };

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim();
    const list: SearchResultItem[] = [];
    const nowMs = Date.now();

    observations.forEach((obs) => {
      if (statusFilter !== 'all' && obs.status !== statusFilter) return;
      if (disciplineFilter !== 'all' && obs.disciplineId !== disciplineFilter) return;
      if (aiZoneFilter !== 'all' && !(obs.locationZone || '').toLowerCase().includes(aiZoneFilter.toLowerCase())) {
        return;
      }
      if (aiOnlyOverdue && !isObservationOverdue(obs, nowMs)) {
        return;
      }
      if (aiOlderThanDays && aiOlderThanDays > 0) {
        const createdMs = Date.parse(obs.createdAt || '');
        if (!Number.isFinite(createdMs) || (nowMs - createdMs) / 86_400_000 < aiOlderThanDays) return;
      }
      const disc = discMap.get(obs.disciplineId);
      const matched =
        !q ||
        matchesFuzzyArabic(
          q,
          obs.serialNumber,
          obs.title,
          obs.description,
          obs.locationZone,
          obs.subDiscipline,
          obs.contractor,
          (obs.tags || []).join(' '),
          disc?.nameAr,
          disc?.nameEn
        );
      if (matched) {
        list.push({
          id: `obs-${obs.id}`,
          category: 'observation',
          title: `${obs.serialNumber} — ${obs.title}`,
          subtitle: obs.description || obs.locationZone,
          meta: `${obs.locationZone} · ${obs.createdAt}`,
          tabTarget: 'table',
          observationObj: obs,
        });
        if (q || activeCategory === 'plan') {
          list.push({
            id: `pin-${obs.id}`,
            category: 'plan',
            title: `${obs.serialNumber} (${isAr ? 'دبوس على المخطط' : 'Blueprint Pin'}) — ${obs.locationZone}`,
            subtitle: obs.title,
            meta: `${obs.pin.x.toFixed(1)}%, ${obs.pin.y.toFixed(1)}%`,
            tabTarget: 'plan',
          });
        }
      }
    });

    dailyPhotos.forEach((ph) => {
      if (disciplineFilter !== 'all' && ph.disciplineId !== disciplineFilter) return;
      const disc = ph.disciplineId ? discMap.get(ph.disciplineId) : undefined;
      if (
        !q ||
        matchesFuzzyArabic(
          q,
          ph.caption,
          ph.zone,
          ph.material,
          ph.workCategory,
          ph.linkedSerialNumber,
          disc?.nameAr,
          disc?.nameEn,
          (ph.keywords || []).join(' ')
        )
      ) {
        list.push({
          id: `ph-${ph.id}`,
          category: 'gallery',
          title: ph.caption || (isAr ? 'صورة ميدانية' : 'Site Photo'),
          subtitle: `${ph.zone}${ph.linkedSerialNumber ? ` · ${ph.linkedSerialNumber}` : ''}`,
          meta: `${ph.date} ${ph.time}`,
          tabTarget: 'gallery',
        });
      }
    });

    irMasters.forEach((ir) => {
      if (!q || matchesFuzzyArabic(q, ir.irReference, ir.locationZone, ir.workTitle, ir.drawingRef)) {
        list.push({
          id: `ir-${ir.id}`,
          category: 'ir',
          title: `${ir.irReference} — ${ir.workTitle}`,
          subtitle: `${ir.locationZone} · ${ir.drawingRef}`,
          meta: ir.latestStatus || ir.latestResultCode || 'Pending',
          tabTarget: 'table',
        });
      }
    });

    planningActivities.forEach((act) => {
      if (!q || matchesFuzzyArabic(q, act.code, act.nameAr, act.nameEn, act.zone)) {
        list.push({
          id: `act-${act.id}`,
          category: 'schedule',
          title: `${act.code || ''} ${isAr ? act.nameAr : act.nameEn}`.trim(),
          subtitle: `${act.zone} · ${act.actualProgress}%`,
          meta: `${act.plannedStartDate} → ${act.plannedEndDate}`,
          tabTarget: 'dashboard',
        });
      }
    });

    officialLetters.forEach((lt) => {
      if (!q || matchesFuzzyArabic(q, lt.refNumber, lt.subject, lt.toContractor)) {
        list.push({
          id: `lt-${lt.id}`,
          category: 'letters',
          title: `${lt.refNumber} — ${lt.subject}`,
          subtitle: lt.toContractor,
          meta: lt.date,
          tabTarget: 'table',
        });
      }
    });

    whatsappQueue.forEach((wa) => {
      if (!q || matchesFuzzyArabic(q, wa.rawText, wa.senderName, wa.aiSuggestedLocation)) {
        list.push({
          id: `wa-${wa.id}`,
          category: 'whatsapp',
          title: `${wa.senderName} (${wa.aiSuggestedTitle || 'WhatsApp'})`,
          subtitle: wa.rawText,
          meta: wa.receivedAt.slice(0, 10),
          tabTarget: 'mobile_field',
        });
      }
    });

    if (observations.length > 0 && (!q || matchesFuzzyArabic(q, 'report summary pdf excel تقرير تقارير') || activeCategory === 'reports')) {
      list.push({
        id: 'rep-summary',
        category: 'reports',
        title: isAr ? 'التقارير التنفيذية وسجل الحصر' : 'Executive Summary & Punch List Reports',
        subtitle: isAr ? `${observations.length} ملاحظة جاهزة للمعاينة والتصدير` : `${observations.length} observations ready for print/export`,
        meta: 'PDF · XLSX · CSV · Word',
        tabTarget: 'dashboard',
      });
    }

    recycleBin.forEach((rb) => {
      if ((q || activeCategory === 'trash') && matchesFuzzyArabic(q, rb.title, rb.summary, rb.entityType)) {
        list.push({
          id: `rb-${rb.id}`,
          category: 'trash',
          title: `[${isAr ? 'محذوف' : 'Deleted'}] ${rb.title}`,
          subtitle: rb.summary,
          meta: rb.deletedAt.slice(0, 10),
          tabTarget: 'recycle_bin',
        });
      }
    });

    const filtered = list.filter((item) => activeCategory === 'all' || item.category === activeCategory);
    if (!q) {
      return filtered.slice(0, activeCategory !== 'all' ? 80 : 24);
    }

    const ranked = fuzzySearch(
      q,
      filtered.map((item) => ({
        id: item.id,
        text: `${item.title} ${item.subtitle} ${item.meta}`,
        data: item,
      })),
      0.45
    );
    const ordered = ranked.length > 0 ? ranked.map((r) => r.item) : filtered;
    return ordered.slice(0, 80);
  }, [
    query,
    activeCategory,
    statusFilter,
    disciplineFilter,
    observations,
    dailyPhotos,
    irMasters,
    planningActivities,
    officialLetters,
    whatsappQueue,
    recycleBin,
    discMap,
    isAr,
    aiZoneFilter,
    aiOlderThanDays,
    aiOnlyOverdue,
  ]);

  if (!isOpen) return null;

  const getIcon = (cat: SearchResultItem['category']) => {
    switch (cat) {
      case 'observation':
        return <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'plan':
        return <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'gallery':
        return <Camera className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
      case 'ir':
        return <ClipboardCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'schedule':
        return <Calendar className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />;
      case 'letters':
        return <FileText className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
      case 'whatsapp':
        return <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'reports':
        return <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'trash':
        return <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    }
  };

  const scopeTabs = [
    { id: 'all', ar: 'الكل', en: 'All' },
    { id: 'observation', ar: 'الملاحظات', en: 'Observations' },
    { id: 'plan', ar: 'المخطط', en: 'Plan Pins' },
    { id: 'gallery', ar: 'الصور', en: 'Photos' },
    { id: 'ir', ar: 'IR', en: 'IR' },
    { id: 'schedule', ar: 'الجدول', en: 'Schedule' },
    { id: 'whatsapp', ar: 'WhatsApp', en: 'WhatsApp' },
    { id: 'letters', ar: 'الخطابات', en: 'Letters' },
    { id: 'reports', ar: 'التقارير', en: 'Reports' },
    { id: 'trash', ar: 'المحذوفات', en: 'Trash' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-10 bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'البحث الشامل' : 'Global Search'}
    >
      <div
        className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50 dark:bg-[#0B0F17]">
          <Search className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث في الملاحظات، IR، الجدول، الصور، WhatsApp، الخطابات، والتقارير... (Ctrl+K)'
                : 'Search Observations, IR, Schedule, Photos, WhatsApp, Letters, Reports... (Ctrl+K)'
            }
            className="flex-1 bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSmartAiParse()}
            disabled={!query.trim() || aiParsing}
            title={isAr ? 'تحليل الاستعلام بالذكاء الاصطناعي' : 'AI Semantic Query'}
            className="min-h-8 px-2.5 rounded-md bg-[#D66926]/12 hover:bg-[#D66926]/20 text-[#D66926] border border-[#D66926]/30 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
          >
            {aiParsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{isAr ? 'AI ذكي' : 'AI Smart'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق البحث' : 'Close search'}
            className="min-h-9 min-w-9 p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Tabs + Visual Filters */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 space-y-2 bg-white dark:bg-[#0F1623]">
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs pb-0.5">
            {scopeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`min-h-8 px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition-colors ${
                  activeCategory === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {isAr ? tab.ar : tab.en}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ObservationStatus | 'all')}
              aria-label={isAr ? 'فلتر الحالة' : 'Status Filter'}
              className="min-h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-medium"
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
              <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
              <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
              <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
              <option value="reopened">{isAr ? 'أُعيد فتحها' : 'Reopened'}</option>
              <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
            </select>

            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              aria-label={isAr ? 'فلتر التخصص' : 'Discipline Filter'}
              className="min-h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-medium"
            >
              <option value="all">{isAr ? 'كل التخصصات' : 'All Disciplines'}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {isAr ? d.nameAr : d.nameEn}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAiOnlyOverdue((v) => !v)}
              className={`min-h-8 px-2.5 rounded-md border font-semibold transition-colors ${
                aiOnlyOverdue
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isAr ? 'المتأخرة فقط (SLA)' : 'Overdue Only'}
            </button>

            {(aiZoneFilter !== 'all' || aiOlderThanDays || aiOnlyOverdue) && (
              <button
                type="button"
                onClick={() => {
                  setAiZoneFilter('all');
                  setAiOlderThanDays(null);
                  setAiOnlyOverdue(false);
                }}
                className="min-h-8 px-2 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-semibold flex items-center gap-1"
              >
                <span>
                  {aiZoneFilter !== 'all' ? `${aiZoneFilter} ` : ''}
                  {aiOlderThanDays ? `>${aiOlderThanDays}d ` : ''}
                  {aiOnlyOverdue ? (isAr ? 'متأخرة' : 'Overdue') : ''}
                </span>
                <X className="w-3 h-3" />
              </button>
            )}

            {/* Save Current View Controls */}
            <div className="flex items-center gap-1 ms-auto">
              <input
                type="text"
                value={newViewName}
                onChange={(e) => setNewViewName(e.target.value)}
                placeholder={isAr ? 'اسم العرض المحفوظ...' : 'Saved view name...'}
                className="min-h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-32 sm:w-40"
              />
              <button
                type="button"
                onClick={() => setNewViewScope((s) => (s === 'personal' ? 'shared' : 'personal'))}
                className="min-h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                title={isAr ? 'تبديل شخصي / مشترك' : 'Toggle Personal / Shared'}
              >
                {newViewScope === 'shared' ? <Users className="w-3 h-3 text-indigo-500" /> : <User className="w-3 h-3 text-blue-500" />}
                <span>{newViewScope === 'shared' ? (isAr ? 'مشترك' : 'Shared') : (isAr ? 'شخصي' : 'Personal')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCurrentView()}
                aria-label={isAr ? 'حفظ العرض' : 'Save View'}
                className="min-h-8 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ' : 'Save View'}</span>
              </button>
            </div>
          </div>

          {savedViews.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5 text-[11px]">
              <Bookmark className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              {savedViews.map((v) => (
                <div
                  key={v.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200 shrink-0"
                >
                  <button type="button" onClick={() => applySavedView(v)} className="font-semibold hover:underline flex items-center gap-1">
                    {v.scope === 'shared' ? <Users className="w-2.5 h-2.5" /> : <User className="w-2.5 h-2.5" />}
                    <span>{v.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteView(v.id)}
                    aria-label={isAr ? 'حذف العرض' : 'Delete view'}
                    className="text-amber-600 hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-[#F8FAFC] dark:bg-[#090D16]">
          {results.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              {isAr ? 'لا توجد نتائج مطابقة لعبارة البحث والفلاتر' : 'No matching items found'}
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onClose();
                  if (item.observationObj) {
                    onSelectObservation(item.observationObj);
                  } else if (item.tabTarget === 'recycle_bin') {
                    onOpenRecycleBin();
                  } else {
                    onNavigateTab(item.tabTarget);
                  }
                }}
                className={`w-full p-3 rounded-lg bg-white dark:bg-[#0F1623] hover:bg-blue-50/50 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 flex items-center justify-between gap-3 transition-colors ${
                  isAr ? 'text-right' : 'text-left'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-md bg-slate-100 dark:bg-slate-900 shrink-0 mt-0.5">{getIcon(item.category)}</div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</div>
                    <div className="text-[11px] font-code text-slate-400 mt-0.5 tabular-nums">{item.meta}</div>
                  </div>
                </div>
                {isAr ? (
                  <ArrowUpLeft className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
