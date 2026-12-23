import React from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';

interface IrKpiSummaryRowProps {
  stats: {
    total: number;
    totalRevisionsLogged: number;
    pending: number;
    approved: number;
    rejectedOrRevise: number;
    byCode: { A: number; B: number; C: number; D: number };
  };
  isAr: boolean;
  onOpenPendingQueue: () => void;
}

export const IrKpiSummaryRow: React.FC<IrKpiSummaryRowProps> = ({
  stats,
  isAr,
  onOpenPendingQueue,
}) => {
  return (
    <div className="px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
      <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">
          {isAr ? 'إجمالي طلبات الفحص' : 'Total Master IRs'}
        </span>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold text-[var(--foreground)] font-code tabular-nums">{stats.total}</span>
          <span className="text-[11px] text-[var(--muted-foreground)] font-code tabular-nums">
            {isAr ? `${stats.totalRevisionsLogged} مراجعة` : `${stats.totalRevisionsLogged} rev`}
          </span>
        </div>
      </div>

      <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)] flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 gem-accent-text" />
          <span>{isAr ? 'قيد الفحص' : 'Pending Review'}</span>
        </span>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold gem-accent-text font-code tabular-nums">{stats.pending}</span>
          <button
            type="button"
            onClick={onOpenPendingQueue}
            className="text-xs font-semibold gem-accent-text hover:underline"
          >
            {isAr ? 'فتح القائمة' : 'Open Queue'}
          </button>
        </div>
      </div>

      <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{isAr ? 'معتمد (A + B)' : 'Approved (A + B)'}</span>
        </span>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-code tabular-nums">
            {stats.approved}
          </span>
          <span className="text-[11px] text-[var(--muted-foreground)] font-code tabular-nums">
            A: {stats.byCode.A} · B: {stats.byCode.B}
          </span>
        </div>
      </div>

      <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)] flex items-center gap-1.5">
          <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          <span>{isAr ? 'إعادة / مرفوض (C + D)' : 'Revise / Rejected'}</span>
        </span>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-code tabular-nums">
            {stats.rejectedOrRevise}
          </span>
          <span className="text-[11px] text-[var(--muted-foreground)] font-code tabular-nums">
            C: {stats.byCode.C} · D: {stats.byCode.D}
          </span>
        </div>
      </div>
    </div>
  );
};
