import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';

export interface ValidationIssueItem {
  field?: string;
  message: string;
}

interface ValidationAlertModalProps {
  isOpen: boolean;
  mode: 'incomplete' | 'duplicate';
  title: string;
  subtitle?: string;
  issues: ValidationIssueItem[];
  onClose: () => void;
  onProceedAnyway?: () => void;
  proceedLabel?: string;
  closeLabel?: string;
}

export const ValidationAlertModal: React.FC<ValidationAlertModalProps> = ({
  isOpen,
  mode,
  title,
  subtitle,
  issues,
  onClose,
  onProceedAnyway,
  proceedLabel = 'متابعة وحفظ على مسؤوليتي',
  closeLabel = 'مراجعة وتصحيح البيانات',
}) => {
  if (!isOpen) return null;

  const isDuplicate = mode === 'duplicate';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div
          className={`flex items-start justify-between gap-3 px-5 py-3.5 border-b ${
            isDuplicate
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                isDuplicate
                  ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300'
                  : 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300'
              }`}
            >
              {isDuplicate ? <AlertTriangle className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-semibold leading-snug">{title}</h3>
              {subtitle && <p className="text-xs opacity-80 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 transition-colors"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {issues.map((issue, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200"
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded text-[11px] font-code tabular-nums font-semibold flex items-center justify-center shrink-0 ${
                    isDuplicate
                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                      : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="flex-1 leading-relaxed">
                  {issue.field && (
                    <span className="font-semibold text-slate-900 dark:text-slate-100 ml-1">{issue.field}:</span>
                  )}
                  <span>{issue.message}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
            >
              {closeLabel}
            </button>
            {onProceedAnyway && (
              <button
                type="button"
                onClick={onProceedAnyway}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                {proceedLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
