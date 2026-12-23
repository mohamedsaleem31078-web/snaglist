import { useCallback, useEffect, useRef, useState } from 'react';
import type { DailyPhoto, Observation } from '../types';
import {
  V6_STORE_KEYS,
  idbSet,
  saveDailyBackupSnapshot,
} from '../utils/storageEngine';

export interface AutoSaveHookParams {
  idbHydrated: boolean;
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  flushAll: () => void;
  intervalMs?: number;
  debounceMs?: number;
}

/**
 * [S1-01] 30s auto-save safety loop to IndexedDB
 * [S1-02] 200ms debounced flush replacing synchronous localStorage locking
 * [S3-01] lastSavedTime & hasUnsavedChanges indicators
 * [S3-02] Rolling 7-day daily automatic snapshot saver
 * [S3-03] beforeunload flush & unsaved guard
 */
export function useAutoSaveAndBackup({
  idbHydrated,
  observations,
  dailyPhotos,
  flushAll,
  intervalMs = 30_000,
  debounceMs = 200,
}: AutoSaveHookParams) {
  const [lastSavedTime, setLastSavedTime] = useState<string>('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  const obsRef = useRef(observations);
  const photosRef = useRef(dailyPhotos);
  const flushRef = useRef(flushAll);
  const hydratedRef = useRef(idbHydrated);
  const isFirstRenderRef = useRef(true);

  obsRef.current = observations;
  photosRef.current = dailyPhotos;
  flushRef.current = flushAll;
  hydratedRef.current = idbHydrated;

  const markSavedNow = useCallback(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    setLastSavedTime(`${hh}:${mm}:${ss}`);
    setHasUnsavedChanges(false);
  }, []);

  // [S1-02] 200ms debounced flush whenever state changes
  useEffect(() => {
    if (!idbHydrated) return;
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      markSavedNow();
      return;
    }

    setHasUnsavedChanges(true);
    const timer = setTimeout(() => {
      flushRef.current();
      markSavedNow();
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [idbHydrated, observations, dailyPhotos, debounceMs, markSavedNow]);

  // [S1-01] 30-second background safety persistence loop + daily snapshot check
  useEffect(() => {
    if (!idbHydrated) return;

    // Initial daily snapshot check shortly after hydration
    const initSnapTimer = setTimeout(() => {
      if (hydratedRef.current && obsRef.current.length > 0) {
        void saveDailyBackupSnapshot(obsRef.current, photosRef.current, false);
      }
    }, 3500);

    const interval = setInterval(() => {
      if (!hydratedRef.current) return;
      void idbSet(V6_STORE_KEYS.OBSERVATIONS, obsRef.current);
      void idbSet(V6_STORE_KEYS.DAILY_PHOTOS, photosRef.current);
      void saveDailyBackupSnapshot(obsRef.current, photosRef.current, false);
      markSavedNow();
    }, intervalMs);

    return () => {
      clearTimeout(initSnapTimer);
      clearInterval(interval);
    };
  }, [idbHydrated, intervalMs, markSavedNow]);

  // [S3-03] Guard against closing tab during pending unsaved flush
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hydratedRef.current) {
        try {
          flushRef.current();
        } catch {
          // ignore
        }
      }
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  return {
    lastSavedTime,
    hasUnsavedChanges,
    markSavedNow,
  };
}
