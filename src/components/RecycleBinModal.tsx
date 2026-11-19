import React, { useState, useMemo } from 'react';
import { Trash2, RotateCcw, X, Search, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { RecycleBinEntry, RecycleBinEntityType } from '../types';

interface RecycleBinModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: RecycleBinEntry[];
  onRestore: (entryId: string) => void;
  onPermanentDelete: (entryId: string) => void;
  onEmptyTrash: () => void;
  language: 'ar' | 'en';
}

const ENTITY_LABELS: Record<RecycleBinEntityType, { ar: string; en: string; color: string }> = {
  observation: { ar: 'ملاحظة موقع', en: 'Observation', color: 'text-amber-800 bg-amber-50 border-amber-200' },
  planning_activity: { ar: 'نشاط زمني', en: 'Schedule Activity', color: 'text-blue-800 bg-blue-50 border-blue-200' },
  daily_photo: { ar: 'صورة معرض', en: 'Gallery Photo', color: 'text-teal-800 bg-teal-50 border-teal-200' },
  ir_master: { ar: 'طلب فحص IR', en: 'Inspection Request', color: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  whatsapp_item: { ar: 'رسالة واتساب', en: 'WhatsApp Item', color: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  report_card: { ar: 'بطاقة تقرير', en: 'Report Card', color: 'text-purple-800 bg-purple-50 border-purple-200' },
  letter: { ar: 'خطاب رسمي', en: 'Official Letter', color: 'text-slate-800 bg-slate-100 border-slate-300' },
};

export const RecycleBinModal: React.FC<RecycleBinModalProps> = ({
  isOpen,
  onClose,
  entries,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
  language,
}) => {
  const isAr = language === 'ar';
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<RecycleBinEntityType | 'all'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterType !== 'all' && item.entityType !== filterType) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.entityId.toLowerCase().includes(q)
      );
    });
  }, [entries, search, filterType]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-slate-800">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                {isAr ? 'سلة المحذوفات الموحدة واستعادة السجلات' : 'Unified Recycle Bin & Record Recovery'}
              </h2>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'يتم حفظ أي سجل محذوف هنا لاستعادته بنقرة واحدة قبل الحذف النهائي'
                  : 'Deleted observations, schedule items, photos, IRs, and messages can be restored anytime'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'ابحث في المحذوفات بالعنوان أو الرقم...' : 'Search deleted records...'}
              className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-300 bg-slate-50 focus:outline-none focus:border-amber-600"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-semibold"
          >
            <option value="all">{isAr ? `الكل (${entries.length})` : `All Types (${entries.length})`}</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {isAr ? v.ar : v.en}
              </option>
            ))}
          </select>

          {entries.length > 0 && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    isAr
                      ? 'هل أنت متأكد من إفراغ سلة المحذوفات نهائياً؟ لا يمكن التراجع عن هذه الخطوة.'
                      : 'Permanently empty all items in Recycle Bin?'
                  )
                ) {
                  onEmptyTrash();
                }
              }}
              className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{isAr ? 'إفراغ السلة نهائياً' : 'Empty Trash'}</span>
            </button>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5 bg-slate-50">
          {filtered.length === 0 ? (
            <div className="text-center py-14 text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto mb-2 text-emerald-500/70" />
              <p className="text-sm font-bold text-slate-600">
                {isAr ? 'سلة المحذوفات فارغة حالياً' : 'Recycle Bin is empty'}
              </p>
            </div>
          ) : (
            filtered.map((entry) => {
              const badge = ENTITY_LABELS[entry.entityType];
              return (
                <div
                  key={entry.id}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-300 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${badge.color}`}>
                        {isAr ? badge.ar : badge.en}
                      </span>
                      <span className="font-bold text-sm text-slate-900">{entry.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">{entry.summary}</p>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {isAr ? 'تاريخ الحذف:' : 'Deleted:'} {new Date(entry.deletedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')} · {entry.deletedBy}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onRestore(entry.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'استعادة' : 'Restore'}</span>
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(isAr ? 'حذف هذا السجل نهائياً؟' : 'Delete permanently?')) {
                          onPermanentDelete(entry.id);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200 text-xs font-semibold"
                    >
                      {isAr ? 'حذف نهائي' : 'Purge'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
