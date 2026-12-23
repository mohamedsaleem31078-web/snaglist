import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  eyebrow,
  actions,
}) => {
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:flex-row md:items-end md:justify-between md:px-8 md:py-5 no-print">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1 text-xs font-semibold tracking-wide text-[var(--gem-accent)]">
            {eyebrow}
          </div>
        )}
        <h1 className="text-xl font-bold tracking-tight text-[var(--foreground)] md:text-2xl">
          {title}
        </h1>
        {subtitle && (
          <div className="mt-1 text-xs sm:text-sm text-[var(--muted-foreground)]">
            {subtitle}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
};

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: string;
  icon?: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = React.memo(({
  label,
  value,
  hint,
  tone,
  icon,
  active = false,
  onClick,
}) => {
  const baseClass = `card-surface relative overflow-hidden p-4 text-start w-full transition-all ${
    onClick ? 'cursor-pointer hover:border-[var(--gem-accent)]/50 active:scale-[0.99]' : ''
  } ${active ? 'ring-2 ring-[var(--gem-accent)]/35 border-[var(--gem-accent)]' : ''}`;

  const content = (
    <>
      <div
        className="absolute inset-y-0 start-0 w-1"
        style={{ background: tone ?? 'var(--gem-accent)' }}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-[var(--muted-foreground)]">
          {label}
        </div>
        {icon && (
          <div className="text-[var(--muted-foreground)] [&_svg]:size-4 shrink-0">
            {icon}
          </div>
        )}
      </div>
      <div className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-[var(--foreground)]">
        {value}
      </div>
      {hint && (
        <div className="mt-1 text-xs text-[var(--muted-foreground)] truncate">
          {hint}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
});
