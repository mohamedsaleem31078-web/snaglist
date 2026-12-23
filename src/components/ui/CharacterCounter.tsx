import React from 'react';

interface CharacterCounterProps {
  value: string;
  max: number;
}

export const CharacterCounter: React.FC<CharacterCounterProps> = ({ value, max }) => {
  const ratio = max > 0 ? value.length / max : 0;
  const colorClass =
    ratio > 0.9
      ? 'text-rose-600 dark:text-rose-400'
      : ratio > 0.75
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-slate-400 dark:text-slate-500';

  return (
    <span className={`text-[11px] font-code tabular-nums font-medium ${colorClass}`}>
      {value.length}/{max}
    </span>
  );
};
