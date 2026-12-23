import React, { useMemo } from 'react';

export interface TrendPoint {
  label: string;
  open: number;
  closed: number;
}

interface TrendChartProps {
  data: TrendPoint[];
  height?: number;
  language?: 'ar' | 'en';
}

export const TrendChart: React.FC<TrendChartProps> = ({
  data,
  height = 170,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const safeData = data.length > 0 ? data : [{ label: '—', open: 0, closed: 0 }];
  const max = useMemo(
    () => Math.max(1, ...safeData.flatMap((d) => [d.open, d.closed])),
    [safeData]
  );
  const stepX = 100 / Math.max(1, safeData.length - 1);

  const buildLine = (key: 'open' | 'closed') =>
    safeData
      .map((d, idx) => `${idx === 0 ? 'M' : 'L'} ${(idx * stepX).toFixed(2)} ${(100 - (d[key] / max) * 88 - 4).toFixed(2)}`)
      .join(' ');

  const buildArea = (key: 'open' | 'closed') =>
    `${buildLine(key)} L ${((safeData.length - 1) * stepX).toFixed(2)} 100 L 0 100 Z`;

  return (
    <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
      <div className="flex items-center gap-4 mb-2.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 rounded bg-rose-600" />
          <span>{isAr ? 'مفتوحة / قائمة' : 'Open'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 rounded bg-emerald-600" />
          <span>{isAr ? 'مغلقة' : 'Closed'}</span>
        </span>
      </div>

      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="w-full overflow-visible"
        style={{ height }}
      >
        {[20, 45, 70, 95].map((y) => (
          <line
            key={y}
            x1={0}
            y1={y}
            x2={100}
            y2={y}
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeWidth={0.4}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path d={buildArea('open')} fill="#e11d48" fillOpacity={0.1} />
        <path
          d={buildLine('open')}
          fill="none"
          stroke="#e11d48"
          strokeWidth={1.8}
          vectorEffect="non-scaling-stroke"
        />
        <path d={buildArea('closed')} fill="#059669" fillOpacity={0.12} />
        <path
          d={buildLine('closed')}
          fill="none"
          stroke="#059669"
          strokeWidth={1.8}
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="flex items-center justify-between gap-2 text-[10px] font-code tabular-nums text-slate-400 mt-1.5">
        {safeData.map((point, idx) => (
          <span key={idx} className="truncate">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
};
