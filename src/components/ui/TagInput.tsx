import React, { useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  max?: number;
  placeholder?: string;
  label?: string;
  language?: 'ar' | 'en';
}

export const TagInput: React.FC<TagInputProps> = ({
  value,
  onChange,
  suggestions = [],
  max = 8,
  placeholder,
  label,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [input, setInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredSuggestions = suggestions
    .filter((s) => !value.includes(s) && s.toLowerCase().includes(input.toLowerCase()))
    .slice(0, 6);

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '').replace(/\s+/g, '-');
    if (!clean || value.includes(clean) || value.length >= max) return;
    onChange([...value, clean]);
    setInput('');
    setShowSuggestions(false);
  };

  const removeTag = (tag: string) => onChange(value.filter((item) => item !== tag));

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(input);
    } else if (e.key === 'Backspace' && !input && value.length > 0) {
      removeTag(value[value.length - 1]);
    }
  };

  return (
    <div>
      {label && (
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {label}
          </label>
          <span className="text-[11px] font-code tabular-nums text-slate-400">
            {value.length}/{max}
          </span>
        </div>
      )}
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex flex-wrap items-center gap-1.5 min-h-[42px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] cursor-text focus-within:border-blue-600"
      >
        <AnimatePresence mode="popLayout">
          {value.map((tag) => (
            <motion.button
              key={tag}
              type="button"
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
              aria-label={isAr ? `حذف الوسم ${tag}` : `Remove tag ${tag}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-200 dark:hover:border-rose-800 transition-colors"
            >
              <span>#{tag}</span>
              <X className="w-3 h-3" />
            </motion.button>
          ))}
        </AnimatePresence>

        <div className="relative flex-1 min-w-[130px]">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setShowSuggestions(true);
            }}
            onKeyDown={handleKeyDown}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            disabled={value.length >= max}
            placeholder={
              value.length >= max
                ? isAr
                  ? `الحد الأقصى (${max})`
                  : `Max tags (${max})`
                : placeholder || (isAr ? 'أضف وسماً واضغط Enter...' : 'Add tag and press Enter...')
            }
            className="w-full bg-transparent border-none outline-none text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 py-0.5"
          />

          {showSuggestions && filteredSuggestions.length > 0 && (
            <div className="absolute top-full start-0 mt-1.5 min-w-[190px] max-h-44 overflow-y-auto bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-40 p-1">
              {filteredSuggestions.map((item) => (
                <button
                  key={item}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addTag(item)}
                  className="w-full text-start px-2.5 py-1.5 rounded-md text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  #{item}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
