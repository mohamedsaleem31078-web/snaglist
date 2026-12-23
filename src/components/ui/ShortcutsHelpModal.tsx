import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsHelpModalProps {
  open: boolean;
  onClose: () => void;
  language?: 'ar' | 'en';
}

const SHORTCUTS = [
  { keys: ['Ctrl / ⌘', 'K'], ar: 'فتح البحث الشامل السريع', en: 'Open Global Search' },
  { keys: ['Ctrl / ⌘', 'N'], ar: 'إنشاء ملاحظة موقع جديدة', en: 'New Site Observation' },
  { keys: ['Ctrl / ⌘', 'Z'], ar: 'تراجع عن آخر تعديل', en: 'Undo Last Change' },
  { keys: ['Ctrl / ⌘', 'Shift', 'Z'], ar: 'إعادة التعديل المتراجع عنه', en: 'Redo Change' },
  { keys: ['Ctrl / ⌘', 'Shift', 'D'], ar: 'تبديل الوضع الداكن / الفاتح', en: 'Toggle Dark / Light Theme' },
  { keys: ['Shift', '?'], ar: 'عرض نافذة اختصارات لوحة المفاتيح', en: 'Show Keyboard Shortcuts' },
  { keys: ['Esc'], ar: 'إغلاق النافذة النشطة', en: 'Close Active Modal' },
];

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({
  open,
  onClose,
  language = 'ar',
}) => {
  const isAr = language === 'ar';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gem-shortcuts-title"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 id="gem-shortcuts-title" className="text-sm font-semibold">
              {isAr ? 'اختصارات لوحة المفاتيح' : 'Keyboard Shortcuts'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {SHORTCUTS.map((sc, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200/80 dark:border-slate-800 text-xs"
            >
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {isAr ? sc.ar : sc.en}
              </span>
              <span className="flex items-center gap-1 shrink-0" dir="ltr">
                {sc.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-0.5 rounded bg-white dark:bg-[#0F1623] border border-slate-300 dark:border-slate-700 border-b-2 font-code text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
