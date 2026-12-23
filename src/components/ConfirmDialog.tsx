import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Trash2, X } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary' | 'approve';
  isAr?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  details,
  confirmLabel,
  cancelLabel,
  tone = 'warning',
  isAr = true,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const icon =
    tone === 'danger' ? (
      <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
    ) : tone === 'approve' ? (
      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
    ) : tone === 'primary' ? (
      <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
    ) : (
      <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
    );

  const btnClass =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : tone === 'approve'
        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
        : tone === 'primary'
          ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
          : 'bg-amber-600 hover:bg-amber-700 text-white';

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gem-confirm-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0">{icon}</div>
            <h3 id="gem-confirm-title" className="text-sm font-bold truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={isAr ? 'إغلاق نافذة التأكيد' : 'Close confirmation dialog'}
            className="min-h-10 min-w-10 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs leading-relaxed">
          <p className="text-slate-700 dark:text-slate-200 font-medium">{message}</p>
          {details && details.length > 0 && (
            <ul className="space-y-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-3 text-slate-600 dark:text-slate-300">
              {details.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {cancelLabel || (isAr ? 'إلغاء' : 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-11 px-4 rounded-lg text-xs font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 ${btnClass}`}
          >
            {confirmLabel || (isAr ? 'تأكيد التنفيذ' : 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
