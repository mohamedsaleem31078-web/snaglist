import React from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  backAction?: React.ReactNode;
  onBack?: () => void;
  language?: 'ar' | 'en';
  children?: React.ReactNode;
}

/**
 * Slim Swiss edge-to-edge sub-header (replaces legacy heavy page titles).
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  actions,
  backAction,
  onBack,
  language = 'ar',
  children,
}) => {
  const isAr = language !== 'en';
  const resolvedBackAction =
    backAction ??
    (onBack ? (
      <button
        type="button"
        onClick={onBack}
        className="h-7 px-2 rounded-md bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 transition-colors shrink-0 flex items-center"
        title={isAr ? 'رجوع' : 'Back'}
      >
        {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
      </button>
    ) : null);

  return (
    <div className="bg-white dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5 overflow-visible no-print">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          {resolvedBackAction}
          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {eyebrow && (
              <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 truncate">
                {eyebrow}
              </span>
            )}
            <h2 className="text-sm sm:text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {title}
            </h2>
            {subtitle && (
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                · {subtitle}
              </span>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 no-print">
            {actions}
          </div>
        )}
      </div>
      {children && (
        <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80 no-print">
          {children}
        </div>
      )}
    </div>
  );
};
