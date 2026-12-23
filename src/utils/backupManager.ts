import JSZip from 'jszip';
import {
  AuditLogEntry,
  DailyPhoto,
  Discipline,
  IRMaster,
  IRTemplate,
  Observation,
  OfficialLetterDocument,
  PhotoReportDocument,
  PlanningActivity,
  ProjectMetadata,
  RecycleBinEntry,
  SystemSettings,
  WhatsAppPendingItem,
} from '../types';
import { STORAGE_KEYS } from './helpers';
import { idbDelete, idbGet, idbGetAllKeys, idbSet, V6_STORE_KEYS } from './storageEngine';

export interface CompleteBackupPayload {
  version: string;
  exportedAt: string;
  project: ProjectMetadata;
  disciplines: Discipline[];
  observations: Observation[];
  planningActivities: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  progressReport?: PhotoReportDocument | null;
  officialLetters?: OfficialLetterDocument[];
  irMasters: IRMaster[];
  irTemplates: IRTemplate[];
  whatsappQueue: WhatsAppPendingItem[];
  recycleBin: RecycleBinEntry[];
  auditLogs: AuditLogEntry[];
  systemSettings: SystemSettings;
}

export type AutoSnapshotReason = 'daily_startup' | 'pre_import' | 'pre_restore_safety' | 'manual';

export interface AutoSnapshotCounts {
  observations: number;
  dailyPhotos: number;
  irMasters: number;
  planningActivities: number;
}

export interface AutoSnapshotMeta {
  id: string;
  reason: AutoSnapshotReason;
  createdAt: string;
  label: string;
  counts: AutoSnapshotCounts;
}

export interface AutoSnapshotPayload extends AutoSnapshotMeta {
  data: Partial<CompleteBackupPayload>;
}

export interface SnapshotKvAdapter {
  get: <T = unknown>(key: string) => Promise<T | null>;
  set: (key: string, value: unknown) => Promise<boolean>;
  del: (key: string) => Promise<boolean>;
  keys: () => Promise<string[]>;
}

export const AUTO_SNAPSHOT_PREFIX = 'gem_auto_snapshot_';
export const MAX_AUTO_SNAPSHOTS = 7;

const defaultSnapshotKv: SnapshotKvAdapter = {
  get: <T = unknown>(key: string) => idbGet<T>(key),
  set: (key: string, value: unknown) => idbSet(key, value),
  del: (key: string) => idbDelete(key),
  keys: () => idbGetAllKeys(),
};

export interface AutoSnapshotWorkspaceInput {
  project?: ProjectMetadata;
  disciplines?: Discipline[];
  observations: Observation[];
  planningActivities?: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  irMasters?: IRMaster[];
  irTemplates?: IRTemplate[];
  whatsappQueue?: WhatsAppPendingItem[];
  recycleBin?: RecycleBinEntry[];
  auditLogs?: AuditLogEntry[];
  systemSettings?: SystemSettings;
}

export async function createAutoSnapshot(
  state: AutoSnapshotWorkspaceInput,
  reason: AutoSnapshotReason,
  kv: SnapshotKvAdapter = defaultSnapshotKv,
  customLabel?: string
): Promise<AutoSnapshotMeta> {
  const now = new Date();
  const createdAt = now.toISOString();
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `${AUTO_SNAPSHOT_PREFIX}${now.getTime()}_${rand}`;
  const counts: AutoSnapshotCounts = {
    observations: Array.isArray(state.observations) ? state.observations.length : 0,
    dailyPhotos: Array.isArray(state.dailyPhotos) ? state.dailyPhotos.length : 0,
    irMasters: Array.isArray(state.irMasters) ? state.irMasters.length : 0,
    planningActivities: Array.isArray(state.planningActivities) ? state.planningActivities.length : 0,
  };

  const defaultLabels: Record<AutoSnapshotReason, string> = {
    daily_startup: `Daily Startup (${createdAt.slice(0, 10)})`,
    pre_import: 'Pre-Import Safety Snapshot',
    pre_restore_safety: 'Pre-Restore Safety Snapshot',
    manual: 'Manual Snapshot',
  };

  const payload: AutoSnapshotPayload = {
    id,
    reason,
    createdAt,
    label: customLabel || defaultLabels[reason],
    counts,
    data: {
      version: '6.0-autosnap',
      exportedAt: createdAt,
      ...(state.project ? { project: state.project } : {}),
      ...(state.disciplines ? { disciplines: state.disciplines } : {}),
      observations: state.observations || [],
      dailyPhotos: state.dailyPhotos || [],
      ...(state.planningActivities ? { planningActivities: state.planningActivities } : {}),
      ...(state.irMasters ? { irMasters: state.irMasters } : {}),
      ...(state.irTemplates ? { irTemplates: state.irTemplates } : {}),
      ...(state.whatsappQueue ? { whatsappQueue: state.whatsappQueue } : {}),
      ...(state.recycleBin ? { recycleBin: state.recycleBin } : {}),
      ...(state.auditLogs ? { auditLogs: state.auditLogs } : {}),
      ...(state.systemSettings ? { systemSettings: state.systemSettings } : {}),
    },
  };

  await kv.set(id, payload);

  // Enforce rolling retention cap of MAX_AUTO_SNAPSHOTS (7)
  try {
    const allKeys = await kv.keys();
    const snapKeys = allKeys
      .filter((k): k is string => typeof k === 'string' && k.startsWith(AUTO_SNAPSHOT_PREFIX));

    const metas: { id: string; createdAt: string }[] = [];
    for (const k of snapKeys) {
      const item = await kv.get<AutoSnapshotPayload>(k);
      metas.push({
        id: k,
        createdAt: item?.createdAt || '',
      });
    }
    metas.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    if (metas.length > MAX_AUTO_SNAPSHOTS) {
      const toPrune = metas.slice(0, metas.length - MAX_AUTO_SNAPSHOTS);
      await Promise.all(toPrune.map((m) => kv.del(m.id)));
    }
  } catch {
    // Non-fatal pruning miss
  }

  return {
    id: payload.id,
    reason: payload.reason,
    createdAt: payload.createdAt,
    label: payload.label,
    counts: payload.counts,
  };
}

export async function listAutoSnapshots(
  kv: SnapshotKvAdapter = defaultSnapshotKv
): Promise<AutoSnapshotMeta[]> {
  try {
    const allKeys = await kv.keys();
    const snapKeys = allKeys.filter(
      (k): k is string => typeof k === 'string' && k.startsWith(AUTO_SNAPSHOT_PREFIX)
    );
    const items: AutoSnapshotMeta[] = [];
    for (const key of snapKeys) {
      const snap = await kv.get<AutoSnapshotPayload>(key);
      if (snap && snap.data) {
        items.push({
          id: snap.id || key,
          reason: snap.reason || 'manual',
          createdAt: snap.createdAt || '',
          label: snap.label || key,
          counts: snap.counts || {
            observations: Array.isArray(snap.data.observations) ? snap.data.observations.length : 0,
            dailyPhotos: Array.isArray(snap.data.dailyPhotos) ? snap.data.dailyPhotos.length : 0,
            irMasters: Array.isArray(snap.data.irMasters) ? snap.data.irMasters.length : 0,
            planningActivities: Array.isArray(snap.data.planningActivities) ? snap.data.planningActivities.length : 0,
          },
        });
      }
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  } catch {
    return [];
  }
}

export async function restoreAutoSnapshot(
  snapshotId: string,
  currentState: AutoSnapshotWorkspaceInput,
  kv: SnapshotKvAdapter = defaultSnapshotKv
): Promise<{ safetySnapshot: AutoSnapshotMeta; restoredData: Partial<CompleteBackupPayload> }> {
  const target = await kv.get<AutoSnapshotPayload>(snapshotId);
  if (!target || !target.data) {
    throw new Error('لم يتم العثور على اللقطة الاحتياطية المطلوبة');
  }

  const safetySnapshot = await createAutoSnapshot(
    currentState,
    'pre_restore_safety',
    kv,
    `Pre-restore safety (${target.label || snapshotId})`
  );

  return {
    safetySnapshot,
    restoredData: target.data,
  };
}

async function readReportOrLettersFallback<T>(lsKey: string): Promise<T | null> {
  const fromIdb = await idbGet<T>(lsKey);
  if (fromIdb !== null) return fromIdb;
  try {
    const raw = localStorage.getItem(lsKey);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function exportCompleteZipBackup(
  state: Omit<CompleteBackupPayload, 'version' | 'exportedAt' | 'progressReport' | 'officialLetters'>
): Promise<{ filename: string; sizeKB: number }> {
  const progressReport = await readReportOrLettersFallback<PhotoReportDocument>(STORAGE_KEYS.PROGRESS_REPORT);
  const officialLetters = await readReportOrLettersFallback<OfficialLetterDocument[]>(STORAGE_KEYS.OFFICIAL_LETTERS);

  const payload: CompleteBackupPayload = {
    version: '6.0.0',
    exportedAt: new Date().toISOString(),
    ...state,
    progressReport,
    officialLetters: officialLetters || [],
  };

  const zip = new JSZip();

  const manifest = {
    application: 'GEM Construction Management System V6',
    version: payload.version,
    exportedAt: payload.exportedAt,
    projectName: state.project.projectNameAr,
    drawingNumber: state.project.drawingNumber,
    counts: {
      observations: state.observations.length,
      planningActivities: state.planningActivities.length,
      dailyPhotos: state.dailyPhotos.length,
      irMasters: state.irMasters.length,
      irRevisionsTotal: state.irMasters.reduce((acc, m) => acc + (m.revisions?.length || 0), 0),
      irTemplates: state.irTemplates.length,
      whatsappQueue: state.whatsappQueue.length,
      recycleBin: state.recycleBin.length,
      auditLogs: state.auditLogs.length,
    },
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('database.json', JSON.stringify(payload, null, 2));

  // Extract inline base64 media into organized folder inside zip for transparent human inspection
  const mediaFolder = zip.folder('media');
  if (mediaFolder) {
    let imgIdx = 0;
    const addDataUrlFile = (prefix: string, dataUrl?: string) => {
      if (!dataUrl || !dataUrl.startsWith('data:')) return;
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return;
      const mime = match[1];
      const base64 = match[2];
      const ext = mime.includes('png') ? 'png' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'jpg';
      imgIdx++;
      mediaFolder.file(`${prefix}_${imgIdx}.${ext}`, base64, { base64: true });
    };

    addDataUrlFile('blueprint', state.project.blueprintUrl);
    state.observations.forEach((o) => {
      o.photos?.forEach((p) => {
        addDataUrlFile(`obs_${o.serialNumber}`, p.markedUpUrl || p.annotatedUrl || p.originalUrl);
      });
    });
    state.dailyPhotos.forEach((d, idx) => {
      addDataUrlFile(`gallery_${idx + 1}`, d.annotatedUrl || d.url);
    });
    state.whatsappQueue.forEach((w, idx) => {
      w.attachments?.forEach((a) => {
        addDataUrlFile(`whatsapp_${idx + 1}_${a.kind}`, a.dataUrl);
      });
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const filename = `GEM-Full-Backup-${new Date().toISOString().slice(0, 10)}.gembackup.zip`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { filename, sizeKB: Math.round(blob.size / 1024) };
}

export async function parseBackupFile(file: File): Promise<Partial<CompleteBackupPayload>> {
  if (file.name.toLowerCase().endsWith('.zip') || file.name.toLowerCase().endsWith('.gembackup')) {
    const zip = await JSZip.loadAsync(file);
    const dbEntry = zip.file('database.json');
    if (!dbEntry) {
      throw new Error('ملف النسخة الاحتياطية المضغوط لا يحتوي على قاعدة البيانات database.json');
    }
    const text = await dbEntry.async('string');
    const parsed = JSON.parse(text);
    return parsed as Partial<CompleteBackupPayload>;
  }

  const text = await file.text();
  const parsed = JSON.parse(text);
  return parsed as Partial<CompleteBackupPayload>;
}

export { V6_STORE_KEYS };
