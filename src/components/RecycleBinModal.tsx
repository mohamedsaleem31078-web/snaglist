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
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'سلة المحذوفات الموحدة واستعادة السجلات' : 'Unified Recycle Bin & Record Recovery'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'يتم حفظ أي سجل محذوف هنا لاستعادته بنقرة واحدة قبل الحذف النهائي'
                  : 'Deleted observations, schedule items, photos, IRs, and messages can be restored anytime'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-white dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'ابحث في المحذوفات بالعنوان أو الرقم...' : 'Search deleted records...'}
              className="w-full ps-9 pe-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:border-blue-500"
          >
            <option value="all">{isAr ? `الكل (${entries.length})` : `All Types (${entries.length})`}</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {isAr ? v.ar : v.en}
              </option>
            ))}
          </select>

          {entries.length > 0 && (
            confirmEmpty ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmEmpty(false);
                    onEmptyTrash();
                  }}
                  className="px-3 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center gap-1"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تأكيد الإفراغ النهائي' : 'Confirm Empty All'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="px-2.5 py-2 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEmpty(true)}
                className="px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 font-semibold flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{isAr ? 'إفراغ السلة نهائياً' : 'Empty Trash'}</span>
              </button>
            )
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5 bg-[#F8FAFC] dark:bg-[#090D16]">
          {filtered.length === 0 ? (
            <div className="text-center py-14 text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto mb-2 text-emerald-500/70" />
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                {isAr ? 'سلة المحذوفات فارغة حالياً' : 'Recycle Bin is empty'}
              </p>
            </div>
          ) : (
            filtered.map((entry) => {
              const badge = ENTITY_LABELS[entry.entityType];
              return (
                <div
                  key={entry.id}
                  className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-blue-400 dark:hover:border-blue-500 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {isAr ? badge.ar : badge.en}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{entry.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">{entry.summary}</p>
                    <div className="text-[11px] text-slate-400 font-code tabular-nums">
                      {isAr ? 'تاريخ الحذف:' : 'Deleted:'} {new Date(entry.deletedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')} · {entry.deletedBy}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onRestore(entry.id)}
                      className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'استعادة' : 'Restore'}</span>
                    </button>
                    {confirmPurgeId === entry.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmPurgeId(null);
                            onPermanentDelete(entry.id);
                          }}
                          className="px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                        >
                          {isAr ? 'تأكيد' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPurgeId(null)}
                          className="px-2 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium"
                        >
                          {isAr ? 'تراجع' : 'No'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmPurgeId(entry.id)}
                        className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                      >
                        {isAr ? 'حذف نهائي' : 'Purge'}
                      </button>
                    )}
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
