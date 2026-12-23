import React from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';

export interface SubBarTabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface WorkspaceSubBarProps {
  tabs?: SubBarTabItem[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  title?: string;
  meta?: string;
  onBack?: () => void;
  language?: 'ar' | 'en';
  hideAiButton?: boolean;
  startExtra?: React.ReactNode;
  endControls?: React.ReactNode;
  secondaryRow?: React.ReactNode;
}

/**
 * Unified edge-to-edge module command sub-bar (Linear / Autodesk Construction Cloud pattern).
 * Renders flush beneath the global Header without double-title repetition or outer card margins.
 */
export const WorkspaceSubBar: React.FC<WorkspaceSubBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  title,
  meta,
  onBack,
  language = 'ar',
  hideAiButton = false,
  startExtra,
  endControls,
  secondaryRow,
}) => {
  const isAr = language !== 'en';

  const triggerSectionAi = () => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('gem:open-ai-assist', {
        detail: { section: title || activeTabId || 'workspace' },
      })
    );
  };

  return (
    <div className="bg-[var(--surface)] border-b border-[var(--border)] no-print">
      <div className="px-4 sm:px-6 min-h-[52px] py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Start Cluster: Optional Back + Compact View Switcher Tabs + Metadata */}
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-8 px-2.5 rounded-md border border-[var(--input)] bg-[var(--card)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] text-[var(--foreground)] flex items-center gap-1 text-xs font-medium transition-colors btn-press shrink-0 cursor-pointer"
              title={isAr ? 'رجوع' : 'Back'}
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            </button>
          )}

          {title && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-[var(--foreground)] truncate">
                {title}
              </span>
              {meta && (
                <>
                  <span className="text-[var(--border)]">·</span>
                  <span className="text-xs text-[var(--muted-foreground)] font-code truncate">
                    {meta}
                  </span>
                </>
              )}
            </div>
          )}

          {tabs && tabs.length > 0 && onSelectTab && (
            <div className="inline-flex items-center bg-[var(--muted-bg)] p-1 rounded-md border border-[var(--border)] overflow-x-auto max-w-full">
              {tabs.map((tab) => {
                const active = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className={`h-7 px-3 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs border border-[var(--border)] font-semibold'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`font-code text-[11px] tabular-nums ${
                          active ? 'text-[var(--gem-accent)] font-semibold' : 'text-[var(--muted-foreground)]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {startExtra}
        </div>

        {/* End Cluster: Unified Controls, Export Actions & Contextual Section AI */}
        {(endControls || !hideAiButton) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {endControls}
            {!hideAiButton && (
              <button
                type="button"
                onClick={triggerSectionAi}
                className="h-8 px-2.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors btn-press cursor-pointer"
                title={isAr ? 'فتح المساعد الذكي لهذا القسم' : 'Open AI Assistant for this section'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAr ? 'ذكاء اصطناعي' : 'AI'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {secondaryRow && (
        <div className="px-4 sm:px-6 py-2 border-t border-[var(--border)] bg-[var(--canvas)]/60 flex flex-wrap items-center justify-between gap-2.5">
          {secondaryRow}
        </div>
      )}
    </div>
  );
};
