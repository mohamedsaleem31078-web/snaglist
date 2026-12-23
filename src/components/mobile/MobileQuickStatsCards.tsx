import React from 'react';

interface MobileQuickStatsCardsProps {
  isAr: boolean;
  stats: {
    openGroupCount: number;
    inProgressCount: number;
    pendingObsCount: number;
    closedCount: number;
  };
  pendingSyncCount: number;
  onOpenOpenNotes: () => void;
  onOpenInProgressNotes: () => void;
  onOpenSyncTab: () => void;
  onOpenClosedNotes: () => void;
}

export const MobileQuickStatsCards: React.FC<MobileQuickStatsCardsProps> = ({
  isAr,
  stats,
  pendingSyncCount,
  onOpenOpenNotes,
  onOpenInProgressNotes,
  onOpenSyncTab,
  onOpenClosedNotes,
}) => {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <button
        type="button"
        onClick={onOpenOpenNotes}
        className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 text-start transition-colors shadow-xs"
      >
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {isAr ? 'مفتوحة' : 'Open Snags'}
        </div>
        <div className="text-2xl font-code font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
          {stats.openGroupCount}
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenInProgressNotes}
        className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 text-start transition-colors shadow-xs"
      >
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {isAr ? 'قيد المعالجة' : 'In Progress'}
        </div>
        <div className="text-2xl font-code font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-1">
          {stats.inProgressCount}
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenSyncTab}
        className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 text-start transition-colors shadow-xs"
      >
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {isAr ? 'بانتظار المزامنة' : 'Pending Sync'}
        </div>
        <div className="text-2xl font-code font-bold tabular-nums text-[#F05A28] mt-1">
          {Math.max(pendingSyncCount, stats.pendingObsCount)}
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenClosedNotes}
        className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 text-start transition-colors shadow-xs"
      >
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {isAr ? 'مغلق' : 'Closed'}
        </div>
        <div className="text-2xl font-code font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
          {stats.closedCount}
        </div>
      </button>
    </div>
  );
};
