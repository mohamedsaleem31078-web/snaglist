import { useCallback, useEffect, useRef } from 'react';
import { idbDelete, idbGet, idbSet } from '../utils/storageEngine';

const DRAFT_PREFIX = 'gem:draft:';

function writeDraftSyncMirror<T>(draftKey: string, value: T) {
  try {
    if (typeof localStorage === 'undefined') return;
    const serialized = JSON.stringify(value);
    if (serialized.length <= 250_000) {
      localStorage.setItem(draftKey, serialized);
    }
  } catch {
    // Quota limits safely ignored because IndexedDB carries full payloads
  }
}

export function usePersistentDraft<T extends object>(
  key: string,
  value: T,
  enabled: boolean,
  onRestore: (draft: Partial<T>) => void,
  debounceMs = 3000
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredKeyRef = useRef<string | null>(null);
  const clearedRef = useRef<boolean>(false);
  const dirtyRef = useRef<boolean>(false);
  const latestKeyRef = useRef(key);
  const latestValueRef = useRef(value);
  const latestEnabledRef = useRef(enabled);

  latestKeyRef.current = key;
  latestValueRef.current = value;
  latestEnabledRef.current = enabled;

  useEffect(() => {
    if (!enabled) {
      restoredKeyRef.current = null;
      return;
    }
    if (restoredKeyRef.current === key) return;
    restoredKeyRef.current = key;
    clearedRef.current = false;
    dirtyRef.current = false;

    let cancelled = false;
    (async () => {
      try {
        const draftKey = DRAFT_PREFIX + key;
        const idbDraft = await idbGet<Partial<T>>(draftKey);
        if (!cancelled && idbDraft && typeof idbDraft === 'object') {
          onRestore(idbDraft);
          return;
        }
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(draftKey) : null;
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            onRestore(parsed as Partial<T>);
            void idbSet(draftKey, parsed);
          }
        }
      } catch {
        // Ignore malformed draft payload
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!latestEnabledRef.current || clearedRef.current) return;
    const draftKey = DRAFT_PREFIX + latestKeyRef.current;
    writeDraftSyncMirror(draftKey, latestValueRef.current);
    void idbSet(draftKey, latestValueRef.current);
    dirtyRef.current = false;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    clearedRef.current = false;
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const draftKey = DRAFT_PREFIX + key;
      writeDraftSyncMirror(draftKey, value);
      void idbSet(draftKey, value);
      dirtyRef.current = false;
    }, debounceMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [key, value, enabled, debounceMs]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageHide = () => {
      if (dirtyRef.current) flush();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      if (dirtyRef.current && !clearedRef.current && latestEnabledRef.current) {
        flush();
      }
    };
  }, [flush]);

  const clear = useCallback(() => {
    clearedRef.current = true;
    dirtyRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const draftKey = DRAFT_PREFIX + latestKeyRef.current;
    void idbDelete(draftKey);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(draftKey);
      }
    } catch {
      // ignore
    }
  }, []);

  return { clear, flush };
}
