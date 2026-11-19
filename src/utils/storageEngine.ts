import { STORAGE_KEYS } from './helpers';

const DB_NAME = 'gem_v6_enterprise_db';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const LEGACY_SNAPSHOT_KEY = 'gem_legacy_backup_v2';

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
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_RECORDS)) {
          db.createObjectStore(STORE_RECORDS);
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

/**
 * Safe First-Run Migration from V5 localStorage -> V6 IndexedDB
 * Never deletes existing localStorage records; freezes a snapshot inside IndexedDB
 * for immediate rollback if ever needed.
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
          // Seed IndexedDB if not already written
          const currentVal = await idbGet(lsKey);
          if (currentVal === null) {
            await idbSet(lsKey, parsed);
          }
        }
      } catch {
        // Ignore malformed legacy entry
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
