import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search, X, CheckSquare, Calendar, Camera, FileCheck,
  MessageSquare, Trash2, ArrowUpLeft, ArrowUpRight
} from 'lucide-react';
import {
  AppTabId, DailyPhoto, Discipline, IRMaster, Observation,
  PlanningActivity, RecycleBinEntry, WhatsAppPendingItem
} from '../types';

interface SearchResultItem {
  id: string;
  category: 'observation' | 'planning' | 'gallery' | 'ir' | 'whatsapp' | 'trash';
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
  planningActivities: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  irMasters: IRMaster[];
  whatsappQueue: WhatsAppPendingItem[];
  recycleBin: RecycleBinEntry[];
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
  planningActivities,
  dailyPhotos,
  irMasters,
  whatsappQueue,
  recycleBin,
  onNavigateTab,
  onSelectObservation,
  onOpenRecycleBin,
  language,
}) => {
  const isAr = language === 'ar';
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchResultItem[] = [];

    observations.forEach((obs) => {
      const disc = discMap.get(obs.disciplineId);
      const blob = `${obs.serialNumber} ${obs.title} ${obs.description} ${obs.locationZone} ${disc?.nameAr || ''} ${disc?.nameEn || ''}`.toLowerCase();
      if (!q || blob.includes(q)) {
        list.push({
          id: `obs-${obs.id}`,
          category: 'observation',
          title: `${obs.serialNumber} — ${obs.title}`,
          subtitle: obs.description || obs.locationZone,
          meta: `${obs.locationZone} · ${obs.createdAt}`,
          tabTarget: 'table',
          observationObj: obs,
        });
      }
    });

    planningActivities.forEach((act) => {
      const blob = `${act.code} ${act.nameAr} ${act.nameEn} ${act.zone} ${act.contractor}`.toLowerCase();
      if (!q || blob.includes(q)) {
        list.push({
          id: `plan-${act.id}`,
          category: 'planning',
          title: `${act.code} — ${isAr ? act.nameAr : act.nameEn}`,
          subtitle: `${act.plannedStartDate} → ${act.plannedEndDate} (${act.actualProgress}%)`,
          meta: act.zone,
          tabTarget: 'planning',
        });
      }
    });

    irMasters.forEach((ir) => {
      const blob = `${ir.irReference} ${ir.workTitle} ${ir.locationZone} ${ir.description} ${ir.latestResultCode}`.toLowerCase();
      if (!q || blob.includes(q)) {
        list.push({
          id: `ir-${ir.id}`,
          category: 'ir',
          title: `${ir.irReference} (Rev ${ir.currentRevisionNumber}) — ${ir.workTitle}`,
          subtitle: `${ir.locationZone} · ${isAr ? 'النتيجة:' : 'Result:'} ${ir.latestResultCode}`,
          meta: ir.receivedDate,
          tabTarget: 'ir',
        });
      }
    });

    dailyPhotos.forEach((ph) => {
      const blob = `${ph.caption || ''} ${ph.zone} ${ph.material || ''} ${ph.workCategory || ''} ${(ph.keywords || []).join(' ')} ${ph.linkedIrReference || ''}`.toLowerCase();
      if (!q || blob.includes(q)) {
        list.push({
          id: `ph-${ph.id}`,
          category: 'gallery',
          title: ph.caption || (isAr ? 'صورة ميدانية' : 'Site Photo'),
          subtitle: `${ph.zone}${ph.material ? ` · ${ph.material}` : ''}`,
          meta: `${ph.date} ${ph.time}`,
          tabTarget: 'gallery',
        });
      }
    });

    whatsappQueue.forEach((wa) => {
      const blob = `${wa.senderName} ${wa.rawText} ${wa.transcript || ''} ${wa.aiSuggestedTitle || ''} ${wa.aiSuggestedLocation || ''}`.toLowerCase();
      if (!q || blob.includes(q)) {
        list.push({
          id: `wa-${wa.id}`,
          category: 'whatsapp',
          title: `${wa.senderName} — ${wa.aiSuggestedTitle || wa.rawText.slice(0, 48)}`,
          subtitle: wa.transcript || wa.rawText,
          meta: wa.receivedAt,
          tabTarget: 'whatsapp',
        });
      }
    });

    recycleBin.forEach((rb) => {
      const blob = `${rb.title} ${rb.summary} ${rb.entityType}`.toLowerCase();
      if (q && blob.includes(q)) {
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

    return list
      .filter((item) => activeCategory === 'all' || item.category === activeCategory)
      .slice(0, q ? 60 : 18);
  }, [
    query,
    activeCategory,
    observations,
    planningActivities,
    irMasters,
    dailyPhotos,
    whatsappQueue,
    recycleBin,
    discMap,
    isAr,
  ]);

  if (!isOpen) return null;

  const getIcon = (cat: SearchResultItem['category']) => {
    switch (cat) {
      case 'observation':
        return <CheckSquare className="w-4 h-4 text-amber-600" />;
      case 'planning':
        return <Calendar className="w-4 h-4 text-blue-600" />;
      case 'gallery':
        return <Camera className="w-4 h-4 text-teal-600" />;
      case 'ir':
        return <FileCheck className="w-4 h-4 text-indigo-600" />;
      case 'whatsapp':
        return <MessageSquare className="w-4 h-4 text-emerald-600" />;
      case 'trash':
        return <Trash2 className="w-4 h-4 text-rose-600" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-14 bg-slate-900/60 backdrop-blur-xs p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-300 rounded-2xl w-full max-w-3xl max-h-[80vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="p-4 border-b border-slate-200 flex items-center gap-3 bg-slate-50">
          <Search className="w-5 h-5 text-amber-600 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث فوراً في الملاحظات، طلبات الفحص IR، الجدول الزمني، الصور، الواتساب... (Ctrl+K)'
                : 'Search across Observations, IRs, Schedule, Gallery, WhatsApp... (Ctrl+K)'
            }
            className="flex-1 bg-transparent text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-200 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-4 py-2 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto text-xs bg-white">
          {[
            { id: 'all', ar: 'الكل', en: 'All' },
            { id: 'observation', ar: 'الملاحظات', en: 'Observations' },
            { id: 'ir', ar: 'طلبات الفحص IR', en: 'IR Requests' },
            { id: 'planning', ar: 'الجدول الزمني', en: 'Schedule' },
            { id: 'gallery', ar: 'الصور', en: 'Gallery' },
            { id: 'whatsapp', ar: 'الواتساب', en: 'WhatsApp' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveCategory(tab.id)}
              className={`px-3 py-1 rounded-lg font-bold whitespace-nowrap transition-colors ${
                activeCategory === tab.id
                  ? 'bg-[#0f2237] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {isAr ? tab.ar : tab.en}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-slate-50">
          {results.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              {isAr ? 'لا توجد نتائج مطابقة لعبارة البحث' : 'No matching items found'}
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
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
                className={`w-full p-3 rounded-xl bg-white hover:bg-amber-50/60 border border-slate-200 hover:border-amber-300 flex items-center justify-between gap-3 transition-colors ${
                  isAr ? 'text-right' : 'text-left'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-slate-100 shrink-0 mt-0.5">{getIcon(item.category)}</div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 truncate">{item.subtitle}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">{item.meta}</div>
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
