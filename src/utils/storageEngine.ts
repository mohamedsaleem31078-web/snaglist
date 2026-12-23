import { normalizeSyncOperationState, type SyncOperation } from '../domain/domainState';
import type { VersionedObservationRecord } from './conflictResolver';
import { STORAGE_KEYS } from './helpers';

const DB_NAME = 'gem_v6_enterprise_db';
const DB_VERSION = 2;
const STORE_RECORDS = 'records';
const STORE_META_INDEX = 'meta_index';
const LEGACY_SNAPSHOT_KEY = 'gem_legacy_backup_v2';
const DAILY_SNAPSHOT_PREFIX = 'gem_daily_snapshot_';
const MAX_DAILY_SNAPSHOTS = 7;

export const V6_STORE_KEYS = {
  ...STORAGE_KEYS,
  IR_MASTERS: 'gem_ir_masters_v6',
  IR_TEMPLATES: 'gem_ir_templates_v6',
  WHATSAPP_QUEUE: 'gem_whatsapp_queue_v6',
  RECYCLE_BIN: 'gem_recycle_bin_v6',
  AUDIT_LOGS: 'gem_audit_logs_v6',
  MIGRATION_META: 'gem_v6_migration_meta',
  PENDING_CLOUD_SYNC: 'gem_pending_cloud_sync_v1',
  CLOUD_SYNCED_MAP: 'gem_cloud_synced_map_v1',
  SYNC_OPERATIONS_QUEUE: 'gem_sync_operations_queue_v1',
  BASE_REVISIONS: 'gem_base_revisions_v1',
  SAVED_SEARCH_VIEWS: 'gem_saved_search_views_v1',
  MEDIA_METADATA_CACHE: 'gem_media_metadata_cache_v1',
  COMPACT_FALLBACK: 'gem_observations_compact_v1',
  NOTIFICATIONS: 'gem_notifications_v1',
  PROJECT_DOCUMENTS: 'gem_project_documents_v1',
} as const;

export interface MigrationStatus {
  migrated: boolean;
  migratedAt?: string;
  hasLegacySnapshot: boolean;
  legacySnapshotDate?: string;
  engine: 'indexeddb' | 'localstorage_fallback';
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_RECORDS)) {
          db.createObjectStore(STORE_RECORDS);
        }
        if ((event.oldVersion < 2 || !db.objectStoreNames.contains(STORE_META_INDEX)) && !db.objectStoreNames.contains(STORE_META_INDEX)) {
          db.createObjectStore(STORE_META_INDEX);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T = unknown>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_RECORDS, 'readonly');
      const store = tx.objectStore(STORE_RECORDS);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDatabase();
  if (!db) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_RECORDS, 'readwrite');
      const store = tx.objectStore(STORE_RECORDS);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openDatabase();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_RECORDS, 'readwrite');
      const req = tx.objectStore(STORE_RECORDS).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGetAllKeys(): Promise<string[]> {
  const db = await openDatabase();
  if (!db) {
    return Object.keys(localStorage);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_RECORDS, 'readonly');
      const store = tx.objectStore(STORE_RECORDS);
      const req = store.getAllKeys();
      req.onsuccess = () => resolve((req.result as string[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// ============================================================================
// SyncOperation Queue & Base Snapshot Persistence (Offline-First Guarantees)
// ============================================================================

export async function loadSyncOperations(): Promise<SyncOperation[]> {
  const list = await idbGet<SyncOperation[]>(V6_STORE_KEYS.SYNC_OPERATIONS_QUEUE);
  if (!Array.isArray(list)) return [];
  return list.map((op) => ({
    ...op,
    state: normalizeSyncOperationState(op?.state),
  }));
}

export async function saveSyncOperations(ops: SyncOperation[]): Promise<boolean> {
  return idbSet(V6_STORE_KEYS.SYNC_OPERATIONS_QUEUE, ops);
}

export async function upsertSyncOperation(op: SyncOperation): Promise<SyncOperation[]> {
  const normalizedOp: SyncOperation = {
    ...op,
    state: normalizeSyncOperationState(op.state),
  };
  const existing = await loadSyncOperations();
  const idx = existing.findIndex(
    (item) =>
      item.clientOperationId === normalizedOp.clientOperationId ||
      (item.entityType === normalizedOp.entityType &&
        item.entityId === normalizedOp.entityId &&
        item.operation === normalizedOp.operation &&
        item.state !== 'conflict' &&
        item.state !== 'confirmed')
  );
  const next = [...existing];
  if (idx >= 0) {
    next[idx] = normalizedOp;
  } else {
    next.push(normalizedOp);
  }
  await saveSyncOperations(next);
  return next;
}

export async function markSyncOperationsState(
  clientOperationIds: string[],
  state: SyncOperation['state'],
  lastError?: string
): Promise<SyncOperation[]> {
  const normalizedState = normalizeSyncOperationState(state);
  const idSet = new Set(clientOperationIds);
  const existing = await loadSyncOperations();
  const next = existing.map((op) =>
    idSet.has(op.clientOperationId)
      ? {
          ...op,
          state: normalizedState,
          attempts: normalizedState === 'inflight' ? op.attempts + 1 : op.attempts,
          lastError,
        }
      : op
  );
  await saveSyncOperations(next);
  return next;
}

export async function removeConfirmedSyncOperations(clientOperationIds: string[]): Promise<SyncOperation[]> {
  const idSet = new Set(clientOperationIds);
  const existing = await loadSyncOperations();
  const next = existing.filter((op) => !idSet.has(op.clientOperationId));
  await saveSyncOperations(next);
  return next;
}

export async function loadBaseSnapshots(): Promise<Record<string, VersionedObservationRecord>> {
  const map = await idbGet<Record<string, VersionedObservationRecord>>(V6_STORE_KEYS.BASE_REVISIONS);
  return map && typeof map === 'object' ? map : {};
}

export async function saveBaseSnapshots(map: Record<string, VersionedObservationRecord>): Promise<boolean> {
  return idbSet(V6_STORE_KEYS.BASE_REVISIONS, map);
}

/**
 * Safe First-Run Migration from V5 localStorage -> V6 IndexedDB
 */
export async function runSafeMigrationIfNeeded(): Promise<MigrationStatus> {
  const db = await openDatabase();
  const engine: 'indexeddb' | 'localstorage_fallback' = db ? 'indexeddb' : 'localstorage_fallback';

  const existingMeta = await idbGet<{ migratedAt: string }>(V6_STORE_KEYS.MIGRATION_META);
  const existingSnapshot = await idbGet<{ createdAt: string; data: Record<string, any> }>(LEGACY_SNAPSHOT_KEY);

  if (!existingMeta) {
    const legacySnapshotData: Record<string, any> = {};
    for (const [label, lsKey] of Object.entries(STORAGE_KEYS)) {
      try {
        const raw = localStorage.getItem(lsKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          legacySnapshotData[lsKey] = parsed;
          const currentVal = await idbGet(lsKey);
          if (currentVal === null) {
            await idbSet(lsKey, parsed);
          }
        }
      } catch {
        void label;
      }
    }

    const nowIso = new Date().toISOString();
    await idbSet(LEGACY_SNAPSHOT_KEY, {
      createdAt: nowIso,
      data: legacySnapshotData,
    });
    await idbSet(V6_STORE_KEYS.MIGRATION_META, {
      migratedAt: nowIso,
      version: '6.0.0',
    });

    return {
      migrated: true,
      migratedAt: nowIso,
      hasLegacySnapshot: true,
      legacySnapshotDate: nowIso,
      engine,
    };
  }

  return {
    migrated: true,
    migratedAt: existingMeta.migratedAt,
    hasLegacySnapshot: Boolean(existingSnapshot),
    legacySnapshotDate: existingSnapshot?.createdAt,
    engine,
  };
}

/**
 * Estimates total IndexedDB + localStorage footprint cleanly in KB
 */
export async function calculateStorageFootprintKB(): Promise<{ totalKB: number; breakdown: Record<string, number> }> {
  const breakdown: Record<string, number> = {};
  let totalBytes = 0;

  for (const lsKey of Object.values(V6_STORE_KEYS)) {
    const idbVal = await idbGet(lsKey);
    const val = idbVal ?? (() => {
      try {
        const raw = localStorage.getItem(lsKey);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    })();

    if (val !== null) {
      try {
        const sizeBytes = JSON.stringify(val).length * 2;
        breakdown[lsKey] = Math.round(sizeBytes / 1024);
        totalBytes += sizeBytes;
      } catch {
        breakdown[lsKey] = 0;
      }
    }
  }

  return {
    totalKB: Math.round(totalBytes / 1024),
    breakdown,
  };
}

/**
 * Clears ONLY disposable local caches (media upload ledger, synced thumbnails, cache keys)
 * while NEVER deleting cloud records or unconfirmed local SyncOperations.
 */
export async function clearLocalCacheOnly(): Promise<{ freedKB: number; preservedPendingOps: number }> {
  const before = await calculateStorageFootprintKB();
  const pendingOps = (await loadSyncOperations()).filter((op) => op.state !== 'confirmed');

  const disposableKeys = [
    'gem_cloud_uploaded_chunks_v1',
    V6_STORE_KEYS.MEDIA_METADATA_CACHE,
    V6_STORE_KEYS.CLOUD_SYNCED_MAP,
  ];
  await Promise.all(disposableKeys.map((key) => idbDelete(key)));

  const after = await calculateStorageFootprintKB();
  return {
    freedKB: Math.max(0, before.totalKB - after.totalKB),
    preservedPendingOps: pendingOps.length,
  };
}

/**
 * Restores the pre-V6 legacy localStorage snapshot into active state (Rollback mechanism)
 */
export async function getPreV6RollbackSnapshot(): Promise<Record<string, any> | null> {
  const snap = await idbGet<{ createdAt: string; data: Record<string, any> }>(LEGACY_SNAPSHOT_KEY);
  return snap?.data || null;
}

export async function clearAndResetAllStorage(): Promise<void> {
  for (const key of Object.values(V6_STORE_KEYS)) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
  const db = await openDatabase();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

// ============================================================================
// [S1-05] Startup Observation Validation & Sanitization
// ============================================================================
const ALLOWED_OBS_STATUSES = new Set([
  'open',
  'in_progress',
  'verified',
  'reopened',
  'closed',
  'disputed',
  'distributed',
]);

export function validateAndSanitizeObservations<T extends Record<string, any>>(rawList: unknown): T[] {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set<string>();
  const sanitized: T[] = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, any>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const rawPin = rec.pin && typeof rec.pin === 'object' ? rec.pin : {};
    const px = Number(rawPin.x);
    const py = Number(rawPin.y);
    const safePin = {
      x: Number.isFinite(px) ? Math.max(0, Math.min(100, px)) : 50,
      y: Number.isFinite(py) ? Math.max(0, Math.min(100, py)) : 50,
    };

    const rawPhotos = Array.isArray(rec.photos) ? rec.photos : [];
    const safePhotos = rawPhotos.filter(
      (p: any) =>
        p &&
        typeof p === 'object' &&
        typeof p.id === 'string' &&
        (typeof p.originalUrl === 'string' || typeof p.downloadUrl === 'string' || typeof p.thumbnailUrl === 'string')
    );

    const safeStatus =
      typeof rec.status === 'string' && ALLOWED_OBS_STATUSES.has(rec.status) ? rec.status : 'open';

    sanitized.push({
      ...rec,
      id,
      serialNumber:
        typeof rec.serialNumber === 'string' && rec.serialNumber.trim() ? rec.serialNumber.trim() : `GEM-${sanitized.length + 1}`,
      disciplineId: typeof rec.disciplineId === 'string' && rec.disciplineId.trim() ? rec.disciplineId.trim() : 'arch',
      title: typeof rec.title === 'string' ? rec.title : '',
      description: typeof rec.description === 'string' ? rec.description : '',
      locationZone: typeof rec.locationZone === 'string' && rec.locationZone.trim() ? rec.locationZone.trim() : 'Piazza',
      status: safeStatus,
      pin: safePin,
      photos: safePhotos,
      createdAt: typeof rec.createdAt === 'string' && rec.createdAt ? rec.createdAt : new Date().toISOString().slice(0, 10),
    } as unknown as T);
  }

  return sanitized;
}

// ============================================================================
// [S1-02] Immediate Single-Record Persistence (No Debounce Loss on Crash)
// ============================================================================
export async function saveObservationImmediate<T extends { id: string }>(
  obs: T,
  allObservationsSnapshot?: T[]
): Promise<boolean> {
  try {
    await idbSet(`gem_immediate_obs_${obs.id}`, { obs, savedAt: new Date().toISOString() });
    if (allObservationsSnapshot) {
      await idbSet(V6_STORE_KEYS.OBSERVATIONS, allObservationsSnapshot);
    } else {
      const existing = await idbGet<T[]>(V6_STORE_KEYS.OBSERVATIONS);
      if (Array.isArray(existing)) {
        const idx = existing.findIndex((item) => item && item.id === obs.id);
        const next = idx >= 0 ? existing.map((item, i) => (i === idx ? obs : item)) : [obs, ...existing];
        await idbSet(V6_STORE_KEYS.OBSERVATIONS, next);
      }
    }
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// [S3-02] Rolling 7-Day Daily Automatic Snapshots
// ============================================================================
export interface DailyBackupSnapshotMeta {
  key: string;
  date: string;
  savedAt: string;
  observationCount: number;
  photoCount: number;
}

export interface DailyBackupSnapshotPayload {
  date: string;
  savedAt: string;
  observations: any[];
  dailyPhotos: any[];
}

export async function saveDailyBackupSnapshot(
  observations: any[],
  dailyPhotos: any[],
  force = false
): Promise<DailyBackupSnapshotMeta | null> {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${DAILY_SNAPSHOT_PREFIX}${today}`;

  if (!force) {
    const existing = await idbGet<DailyBackupSnapshotPayload>(key);
    if (existing && existing.observations?.length === observations.length && existing.dailyPhotos?.length === dailyPhotos.length) {
      return {
        key,
        date: existing.date,
        savedAt: existing.savedAt,
        observationCount: existing.observations.length,
        photoCount: existing.dailyPhotos.length,
      };
    }
  }

  const payload: DailyBackupSnapshotPayload = {
    date: today,
    savedAt: new Date().toISOString(),
    observations,
    dailyPhotos,
  };
  await idbSet(key, payload);

  // Prune snapshots older than 7 days
  try {
    const allKeys = await idbGetAllKeys();
    const snapKeys = allKeys.filter((k) => typeof k === 'string' && k.startsWith(DAILY_SNAPSHOT_PREFIX)).sort();
    if (snapKeys.length > MAX_DAILY_SNAPSHOTS) {
      const toRemove = snapKeys.slice(0, snapKeys.length - MAX_DAILY_SNAPSHOTS);
      await Promise.all(toRemove.map((k) => idbDelete(k)));
    }
  } catch {
    // non-fatal pruning miss
  }

  return {
    key,
    date: payload.date,
    savedAt: payload.savedAt,
    observationCount: observations.length,
    photoCount: dailyPhotos.length,
  };
}

export async function listDailyBackupSnapshots(): Promise<DailyBackupSnapshotMeta[]> {
  try {
    const allKeys = await idbGetAllKeys();
    const snapKeys = allKeys
      .filter((k) => typeof k === 'string' && k.startsWith(DAILY_SNAPSHOT_PREFIX))
      .sort()
      .reverse();

    const metas: DailyBackupSnapshotMeta[] = [];
    for (const key of snapKeys) {
      const data = await idbGet<DailyBackupSnapshotPayload>(key);
      if (data && Array.isArray(data.observations)) {
        metas.push({
          key,
          date: data.date || key.replace(DAILY_SNAPSHOT_PREFIX, ''),
          savedAt: data.savedAt || '',
          observationCount: data.observations.length,
          photoCount: Array.isArray(data.dailyPhotos) ? data.dailyPhotos.length : 0,
        });
      }
    }
    return metas;
  } catch {
    return [];
  }
}

export async function restoreDailyBackupSnapshot(
  key: string
): Promise<{ observations: any[]; dailyPhotos: any[] } | null> {
  const data = await idbGet<DailyBackupSnapshotPayload>(key);
  if (!data || !Array.isArray(data.observations)) return null;
  return {
    observations: validateAndSanitizeObservations(data.observations),
    dailyPhotos: Array.isArray(data.dailyPhotos) ? data.dailyPhotos : [],
  };
}
