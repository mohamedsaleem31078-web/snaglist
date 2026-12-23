import { useEffect, useRef } from 'react';

export interface ShortcutConfig {
  key: string;
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  handler: (e: KeyboardEvent) => void;
  description?: string;
  preventDefault?: boolean;
  allowInInput?: boolean;
}

export function useKeyboardShortcuts(shortcuts: ShortcutConfig[], deps: unknown[] = []): void {
  const ref = useRef<ShortcutConfig[]>(shortcuts);
  ref.current = shortcuts;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      for (const sc of ref.current) {
        if (isTyping && !sc.allowInInput) continue;
        const hasMod = e.ctrlKey || e.metaKey;
        const modMatch = !!sc.mod === hasMod;
        const shiftMatch = sc.shift === undefined ? true : sc.shift === e.shiftKey;
        const altMatch = !!sc.alt === e.altKey;
        const keyMatch = e.key.toLowerCase() === sc.key.toLowerCase();

        if (modMatch && shiftMatch && altMatch && keyMatch) {
          if (sc.preventDefault !== false) e.preventDefault();
          sc.handler(e);
          return;
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
