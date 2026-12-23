import React from 'react';

interface SkeletonProps {
  className?: string;
  count?: number;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-4 w-full', count = 1 }) => (
  <>
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        aria-hidden="true"
        className={`rounded-md bg-slate-200/80 dark:bg-slate-800/80 animate-pulse ${count > 1 ? 'mb-2' : ''} ${className}`}
      />
    ))}
  </>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 4,
}) => (
  <div className="space-y-2.5 p-4">
    {Array.from({ length: rows }).map((_, r) => (
      <div
        key={r}
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols }).map((__, c) => (
          <Skeleton key={c} className="h-8 w-full" />
        ))}
      </div>
    ))}
  </div>
);
