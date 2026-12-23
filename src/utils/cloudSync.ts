import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, formatFirestoreQuotaError, handleFirestoreError, isFirestoreQuotaError, OperationType } from '../firebase';
import type {
  DailyPhoto,
  Discipline,
  IRMaster,
  MobileTargetModule,
  Observation,
  ObservationPriority,
  ObservationReviewStage,
  ObservationStatus,
  OfficialLetterDocument,
  PhotoAnnotation,
  PhotoReportDocument,
  PinAnnotationShape,
  PlanningActivity,
  ProjectMetadata,
  SystemSettings,
  TeamWorkspaceRole,
} from '../types';
import {
  createClientOperationId,
  createUuid,
  migrateObservationState,
  type ApprovalState,
  type WorkState,
} from '../domain/domainState';
import {
  detectObservationConflict,
  observationToVersionedRecord,
  type ConflictResult,
  type VersionedObservationRecord,
} from './conflictResolver';
import { compressImage } from './imageCompressor';
import { buildThumbnailDataUrl, uploadObservationPhotoProgressive } from './mediaStorage';
import {
  idbGet,
  idbSet,
  loadBaseSnapshots,
  markSyncOperationsState,
  removeConfirmedSyncOperations,
  saveBaseSnapshots,
  upsertSyncOperation,
  V6_STORE_KEYS,
} from './storageEngine';

export interface DeletedRecordTombstone {
  id: string;
  kind: 'observation' | 'daily_photo';
  deletedAt: string;
}

export interface WorkspaceSyncPayload {
  updatedAt: string;
  project?: ProjectMetadata;
  disciplines?: Discipline[];
  systemSettings?: SystemSettings;
  planningActivities?: PlanningActivity[];
  irMasters?: IRMaster[];
  officialLetters?: OfficialLetterDocument[];
  progressReport?: PhotoReportDocument | null;
  deletedIds?: string[];
  deletedTombstones?: DeletedRecordTombstone[];
}

export interface PendingSyncQueue {
  observationIds: string[];
  dailyPhotoIds: string[];
  deletedObservationIds: string[];
  deletedDailyPhotoIds?: string[];
}

export interface SyncProgressInfo {
  phase: 'auth' | 'push_obs' | 'push_photos' | 'pull_obs' | 'pull_photos';
  done: number;
  total: number;
}

export interface SyncBatchReport {
  succeededIds: string[];
  conflictedIds: string[];
  deferredRetryIds: string[];
  failedPhotoIds: string[];
  errors: string[];
}

export interface MediaMetadataCacheEntry {
  mediaId: string;
  checksum: string;
  mimeType: string;
  downloadUrl?: string;
  storagePath?: string;
  thumbnailUrl?: string;
  uploadedAt: string;
}

export interface SyncResultSummary {
  mode: 'delta' | 'full';
  pushedObservations: number;
  pushedPhotos: number;
  pulledObservations: number;
  pulledPhotos: number;
  skippedDuplicates: number;
  autoMergedCount: number;
  conflicts: ConflictResult<VersionedObservationRecord>[];
  batchReport: SyncBatchReport;
  mergedObservations: Observation[];
  mergedDailyPhotos: DailyPhoto[];
  syncedAt: string;
}

interface CloudSyncLedger {
  obsVersions: Record<string, string>;
  dpVersions: Record<string, string>;
  mediaChunkByHash: Record<string, string>;
  ignoredDpIds?: Record<string, string>;
  lastDeltaSyncAt?: string;
}

interface SqlObservationPayload {
  id: string;
  serialNumber: string;
  disciplineId: string;
  subDiscipline?: string;
  targetModule: MobileTargetModule;
  title: string;
  description: string;
  locationZone: string;
  drawingReference?: string;
  pin: { x: number; y: number };
  status: ObservationStatus;
  priority: ObservationPriority;
  contractor?: string;
  assignedTo?: string;
  dueDate?: string;
  reviewStage?: ObservationReviewStage;
  inspectorName?: string;
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web';
  photosMeta: StoredPhotoMeta[];
  annotationShape: PinAnnotationShape | null;
  extraShapes: PinAnnotationShape[] | null;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
  clientOperationId: string;
  baseRevision: number;
  revision: number;
  workState?: WorkState;
  syncState: string;
  approvalState?: ApprovalState;
  customFields?: Record<string, string>;
}

interface SqlDailyPhotoPayload {
  id: string;
  date: string;
  time: string;
  zone: string;
  disciplineId: string;
  subDiscipline?: string;
  targetModule: MobileTargetModule;
  caption: string;
  source: DailyPhoto['source'];
  mediaId: string;
  linkedObservationId?: string;
  linkedSerialNumber?: string;
  keywords: string[];
  updatedAt: string;
}

interface SqlObservationRow {
  id: string;
  serialNumber?: string;
  disciplineId?: string;
  subDiscipline?: string | null;
  targetModule?: MobileTargetModule;
  title?: string;
  description?: string;
  locationZone?: string;
  drawingReference?: string | null;
  pinX?: number;
  pinY?: number;
  pinShape?: PinAnnotationShape | null;
  extraShapes?: PinAnnotationShape[] | null;
  status?: ObservationStatus;
  priority?: ObservationPriority;
  contractor?: string | null;
  assignedTo?: string | null;
  dueDate?: string | null;
  reviewStage?: ObservationReviewStage | null;
  inspectorName?: string | null;
  sourceDevice?: 'mobile_field' | 'desktop_pc' | 'web';
  photosMeta?: StoredPhotoMeta[];
  closedAt?: string | null;
  clientCreatedAt?: string;
  clientUpdatedAt?: string;
  revision?: number;
  workState?: WorkState;
  approvalState?: ApprovalState;
  clientOperationId?: string;
  customFields?: Record<string, string>;
  serverUpdatedAtMs?: number;
}

interface SqlDailyPhotoRow {
  id: string;
  date?: string;
  time?: string;
  zone?: string;
  disciplineId?: string;
  subDiscipline?: string | null;
  targetModule?: MobileTargetModule;
  caption?: string;
  source?: DailyPhoto['source'];
  mediaId?: string;
  linkedObservationId?: string | null;
  linkedSerialNumber?: string | null;
  keywords?: string[];
  clientUpdatedAt?: string;
}

type FirestoreRecordDoc = Record<string, unknown>;

function errorMessageOf(err: unknown, fallback = 'Unknown sync error'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string' && m) return m;
  }
  return fallback;
}

export function isFirestorePermissionOrAuthError(err: unknown): boolean {
  const code = String((err as { code?: unknown } | null)?.code || '').toLowerCase();
  const msg = errorMessageOf(err, '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    code.includes('unauthenticated') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('unauthenticated') ||
    msg.includes('email_not_verified')
  );
}

interface StoredPhotoMeta {
  id: string;
  mediaId: string;
  url?: string;
  caption?: string;
  stage?: 'before' | 'after' | 'reopen';
  uploadedAt?: string;
}

function sanitizeSafePhotoUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || /[\s"'<>\\]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface IncomingMediaItem {
  id: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  fingerprint?: string;
  caption?: string;
  dataUrl: string;
}

const MAX_CLOUD_DATAURL_CHARS = 480_000;
const UPLOADED_CHUNKS_IDB_KEY = 'gem_cloud_uploaded_chunks_v1';
const QUOTA_COOLDOWN_STORAGE_KEY = 'gem_firestore_quota_cooldown_until';
const SQL_FETCH_TIMEOUT_MS = 25_000;
const SQL_PROBE_TIMEOUT_MS = 5_000;
const SQL_TRANSIENT_COOLDOWN_MS = 30_000;

let sqlBackendAvailable: boolean | null = null;
let sqlTransientDisabledUntil = 0;
let sqlProbePromise: Promise<boolean> | null = null;
const anchoredUserUids = new Set<string>();

export function resetSqlBackendProbe(): void {
  sqlBackendAvailable = null;
  sqlTransientDisabledUntil = 0;
  sqlProbePromise = null;
}

export function isQuotaCooldownActive(): boolean {
  clearQuotaCooldown();
  return false;
}

export function markQuotaCooldown(_durationMs?: number): void {
  // No-op: Cloud SQL has no quota cooldown and manual sync remains explicit.
}

export function clearQuotaCooldown(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function fnv1aDigestHex(input: string): string {
  let hash = 2166136261;
  const len = input.length;
  const stride = len > 4096 ? Math.max(1, Math.floor(len / 2048)) : 1;
  for (let i = 0; i < len; i += stride) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministic collision-resistant fingerprint combining MIME type, byte/char length,
 * distributed slices (front, 25%, 50%, 75%, tail), and FNV-1a content digest.
 */
export function computeImageFingerprint(src?: string): string {
  const s = String(src || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) {
    const headerMatch = s.match(/^data:(image\/[a-z0-9.+-]+);/i);
    const mime = (headerMatch?.[1] || 'image/jpeg').toLowerCase();
    const commaIdx = s.indexOf(',');
    const payload = commaIdx >= 0 ? s.slice(commaIdx + 1) : s;
    const len = payload.length;
    const digest = fnv1aDigestHex(payload);
    if (len < 160) return `d:${mime}:${len}:${digest}:${payload}`;
    const q1 = payload.slice(0, 36);
    const q2 = payload.slice(Math.floor(len * 0.25), Math.floor(len * 0.25) + 28);
    const mid = payload.slice(Math.floor(len * 0.5), Math.floor(len * 0.5) + 32);
    const q3 = payload.slice(Math.floor(len * 0.75), Math.floor(len * 0.75) + 28);
    const tail = payload.slice(-36);
    return `d:${mime}:${len}:${digest}:${q1}:${q2}:${mid}:${q3}:${tail}`;
  }
  return `u:${s.length}:${fnv1aDigestHex(s)}:${s}`;
}

export function deduplicateDailyPhotos(photos: DailyPhoto[]): {
  unique: DailyPhoto[];
  removedCount: number;
} {
  const byId = new Map<string, DailyPhoto>();
  const seenKeys = new Map<string, string>();
  let removedCount = 0;

  for (const dp of photos || []) {
    if (!dp || !dp.id) continue;
    const cleanId = sanitizeFirestoreId(dp.id, 'dp');
    const urlToHash = dp.annotatedUrl || dp.url || '';
    const fp = computeImageFingerprint(urlToHash);
    const origFp = dp.url ? computeImageFingerprint(dp.url) : fp;
    const semanticLinkedKey = dp.linkedObservationId
      ? `obs:${dp.linkedObservationId}|${dp.targetModule || 'snaglist'}|${origFp || fp}`
      : '';
    const semanticExactKey = fp
      ? `fp:${dp.targetModule || 'snaglist'}|${dp.date || ''}|${fp}`
      : '';

    const dupOfLinked = semanticLinkedKey ? seenKeys.get(semanticLinkedKey) : undefined;
    const dupOfExact = semanticExactKey ? seenKeys.get(semanticExactKey) : undefined;
    const existingById = byId.get(cleanId);

    const existingId = existingById ? cleanId : dupOfLinked || dupOfExact;
    if (existingId && byId.has(existingId)) {
      const prev = byId.get(existingId)!;
      const prevScore =
        (prev.annotatedUrl ? 4 : 0) +
        (prev.id.startsWith('dp-obs-') || prev.id.startsWith('dp-sync-') ? 0 : 2) +
        (prev.syncStatus === 'synced' ? 1 : 0);
      const currScore =
        (dp.annotatedUrl ? 4 : 0) +
        (dp.id.startsWith('dp-obs-') || dp.id.startsWith('dp-sync-') ? 0 : 2) +
        (dp.syncStatus === 'synced' ? 1 : 0);
      const currTs = String(dp.updatedAt || `${dp.date} ${dp.time}`);
      const prevTs = String(prev.updatedAt || `${prev.date} ${prev.time}`);
      if (currScore > prevScore || (currScore === prevScore && currTs > prevTs)) {
        byId.set(existingId, {
          ...prev,
          ...dp,
          id: existingId === cleanId ? dp.id : prev.id,
        });
      }
      removedCount += 1;
      continue;
    }

    byId.set(cleanId, dp);
    if (semanticLinkedKey) seenKeys.set(semanticLinkedKey, cleanId);
    if (semanticExactKey) seenKeys.set(semanticExactKey, cleanId);
  }

  return {
    unique: Array.from(byId.values()).sort((a, b) =>
      `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
    ),
    removedCount,
  };
}

export function stripAnnotatedChunkSuffix(mid: string): string {
  return String(mid || '').replace(/-ann-[0-9a-f]{8}$/i, '');
}

export function getPhotoCloudMediaId(
  p: Pick<PhotoAnnotation, 'id' | 'originalUrl' | 'annotatedUrl' | 'markedUpUrl'>,
  cleanObsId: string,
  stage: 'before' | 'after' | 'reopen',
  idx: number
): string {
  const baseRaw = p.id || `${cleanObsId}-${stage}-${idx}`;
  const cleanBase = sanitizeFirestoreId(stripAnnotatedChunkSuffix(baseRaw), 'ph');
  const annSrc = p.annotatedUrl || p.markedUpUrl || '';
  if (annSrc && annSrc.startsWith('data:image/')) {
    const hash = fnv1aDigestHex(annSrc);
    const maxBaseLen = 110 - 5 - hash.length;
    return sanitizeFirestoreId(`${cleanBase.slice(0, Math.max(8, maxBaseLen))}-ann-${hash}`, 'ph');
  }
  return cleanBase;
}

export function getDailyPhotoCloudMediaId(dp: Pick<DailyPhoto, 'id' | 'url' | 'annotatedUrl'>): string {
  const cleanDpId = sanitizeFirestoreId(dp.id, 'dp');
  const baseRaw = `dp-chunk-${cleanDpId}`;
  const cleanBase = sanitizeFirestoreId(baseRaw, 'dpc');
  if (dp.annotatedUrl && dp.annotatedUrl.startsWith('data:image/')) {
    const hash = fnv1aDigestHex(dp.annotatedUrl);
    const maxBaseLen = 110 - 5 - hash.length;
    return sanitizeFirestoreId(`${cleanBase.slice(0, Math.max(8, maxBaseLen))}-ann-${hash}`, 'dpc');
  }
  return cleanBase;
}

export function hydrateRemotePhotosFromMediaIds(params: {
  beforeIds: string[];
  afterIds: string[];
  existingPhotos?: PhotoAnnotation[];
  localMediaById: Map<string, { dataUrl: string; caption?: string }>;
  fallbackTimestamp: string;
  metasById?: Map<string, StoredPhotoMeta>;
}): PhotoAnnotation[] {
  const { beforeIds, afterIds, existingPhotos = [], localMediaById, fallbackTimestamp, metasById } = params;
  const existingById = new Map<string, PhotoAnnotation>();
  for (const p of existingPhotos) {
    if (!p?.id) continue;
    const clean = sanitizeFirestoreId(p.id, 'media');
    const base = stripAnnotatedChunkSuffix(clean);
    existingById.set(clean, p);
    if (!existingById.has(base)) existingById.set(base, p);
  }

  const hydrated: PhotoAnnotation[] = [];
  const seenIds = new Set<string>();

  const pushForIds = (ids: string[], defaultStage: 'before' | 'after') => {
    for (const rawMid of ids) {
      const mid = sanitizeFirestoreId(rawMid, 'media');
      if (!mid) continue;
      const baseMid = stripAnnotatedChunkSuffix(mid);
      if (seenIds.has(baseMid)) continue;
      const isAnnotatedMid = mid !== baseMid;
      const prev = existingById.get(mid) || existingById.get(baseMid);
      const mediaEntry = localMediaById.get(mid) || localMediaById.get(baseMid);
      const pm = metasById?.get(mid) || metasById?.get(baseMid);
      const resolvedStage: 'before' | 'after' | 'reopen' =
        pm?.stage === 'reopen' || (prev?.stage === 'reopen' && defaultStage === 'after')
          ? 'reopen'
          : defaultStage;
      const safeExternalUrl = pm?.url ? sanitizeSafePhotoUrl(pm.url) : undefined;
      const incomingDataUrl = mediaEntry?.dataUrl || safeExternalUrl;

      if (prev) {
        if (isAnnotatedMid && mediaEntry?.dataUrl) {
          hydrated.push({
            ...prev,
            id: prev.id || baseMid,
            originalUrl: prev.originalUrl || mediaEntry.dataUrl,
            annotatedUrl: mediaEntry.dataUrl,
            markedUpUrl: undefined,
            caption: pm?.caption || prev.caption || mediaEntry.caption || '',
            stage: resolvedStage,
            uploadedAt: pm?.uploadedAt || prev.uploadedAt || fallbackTimestamp,
          });
        } else {
          const nextOrig = prev.originalUrl || incomingDataUrl;
          if (!nextOrig) continue;
          const keepPrevAnn =
            isAnnotatedMid && (prev.annotatedUrl || prev.markedUpUrl)
              ? { annotatedUrl: prev.annotatedUrl, markedUpUrl: prev.markedUpUrl }
              : { annotatedUrl: undefined, markedUpUrl: undefined };
          hydrated.push({
            ...prev,
            id: prev.id || baseMid,
            originalUrl: nextOrig,
            ...keepPrevAnn,
            caption: pm?.caption || prev.caption || mediaEntry?.caption || '',
            stage: resolvedStage,
            uploadedAt: pm?.uploadedAt || prev.uploadedAt || fallbackTimestamp,
          });
        }
        seenIds.add(baseMid);
        continue;
      }

      if (incomingDataUrl) {
        hydrated.push({
          id: baseMid,
          originalUrl: incomingDataUrl,
          ...(isAnnotatedMid ? { annotatedUrl: incomingDataUrl } : {}),
          caption: pm?.caption || mediaEntry?.caption || '',
          stage: resolvedStage,
          uploadedAt: pm?.uploadedAt || fallbackTimestamp,
        });
        seenIds.add(baseMid);
      }
    }
  };

  pushForIds(beforeIds, 'before');
  pushForIds(afterIds, 'after');
  return hydrated;
}

export function reconcileRemoteDeletionTombstones(params: {
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  localTombstones: DeletedRecordTombstone[];
  remoteTombstones: DeletedRecordTombstone[];
}): {
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  mergedTombstones: DeletedRecordTombstone[];
  removedObservationIds: string[];
  removedDailyPhotoIds: string[];
} {
  const byKey = new Map<string, DeletedRecordTombstone>();
  for (const t of [...(params.localTombstones || []), ...(params.remoteTombstones || [])]) {
    if (!t?.id || (t.kind !== 'observation' && t.kind !== 'daily_photo')) continue;
    const cleanId = sanitizeFirestoreId(t.id, t.kind === 'observation' ? 'obs' : 'dp');
    const key = `${t.kind}:${cleanId}`;
    const prev = byKey.get(key);
    if (!prev || String(t.deletedAt || '') > String(prev.deletedAt || '')) {
      byKey.set(key, { id: cleanId, kind: t.kind, deletedAt: String(t.deletedAt || '') });
    }
  }

  const removedObservationIds: string[] = [];
  const activeDeletedObsIds = new Set<string>();
  const keptObservations: Observation[] = [];

  for (const obs of params.observations) {
    const cleanId = sanitizeFirestoreId(obs.id, 'obs');
    const key = `observation:${cleanId}`;
    const tomb = byKey.get(key);
    if (tomb) {
      const localPendingNewer =
        obs.syncStatus === 'pending_sync' &&
        String(obs.updatedAt || obs.state?.localUpdatedAt || '') > tomb.deletedAt;
      if (localPendingNewer) {
        byKey.delete(key);
        keptObservations.push(obs);
      } else {
        removedObservationIds.push(obs.id);
        activeDeletedObsIds.add(cleanId);
      }
    } else {
      keptObservations.push(obs);
    }
  }

  // Also mark active tombstones for observations already removed locally so linked synthesized gallery photos clean up
  for (const t of byKey.values()) {
    if (t.kind === 'observation') activeDeletedObsIds.add(t.id);
  }

  const removedDailyPhotoIds: string[] = [];
  const keptDailyPhotos: DailyPhoto[] = [];

  for (const dp of params.dailyPhotos) {
    const cleanDpId = sanitizeFirestoreId(dp.id, 'dp');
    const linkedObsClean = dp.linkedObservationId
      ? sanitizeFirestoreId(dp.linkedObservationId, 'obs')
      : '';
    const matchesDeletedObs =
      (linkedObsClean && activeDeletedObsIds.has(linkedObsClean)) ||
      Array.from(activeDeletedObsIds).some((delClean) => cleanDpId.startsWith(`dp-obs-${delClean}-`));

    if (matchesDeletedObs && dp.syncStatus !== 'pending_sync') {
      removedDailyPhotoIds.push(dp.id);
      continue;
    }

    const key = `daily_photo:${cleanDpId}`;
    const tomb = byKey.get(key);
    if (tomb) {
      const localPendingNewer =
        dp.syncStatus === 'pending_sync' && String(dp.updatedAt || '') > tomb.deletedAt;
      if (localPendingNewer) {
        byKey.delete(key);
        keptDailyPhotos.push(dp);
      } else {
        removedDailyPhotoIds.push(dp.id);
      }
    } else {
      keptDailyPhotos.push(dp);
    }
  }

  const mergedTombstones = Array.from(byKey.values())
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)))
    .slice(0, 1500);

  return {
    observations: keptObservations,
    dailyPhotos: keptDailyPhotos,
    mergedTombstones,
    removedObservationIds,
    removedDailyPhotoIds,
  };
}

export function mergeInFlightObservationChanges(params: {
  mergedObservations: Observation[];
  liveObservations: Observation[];
  syncStartedAt: string;
  deletedIdsSinceStart: Set<string>;
  preSyncIds: Set<string>;
}): { observations: Observation[]; hasInFlightEdits: boolean } {
  const { mergedObservations, liveObservations, syncStartedAt, deletedIdsSinceStart, preSyncIds } = params;
  const byCleanId = new Map<string, Observation>();
  for (const obs of mergedObservations) {
    const cleanId = sanitizeFirestoreId(obs.id, 'obs');
    if (deletedIdsSinceStart.has(obs.id) || deletedIdsSinceStart.has(cleanId)) continue;
    byCleanId.set(cleanId, obs);
  }

  let hasInFlightEdits = deletedIdsSinceStart.size > 0;
  for (const live of liveObservations) {
    const cleanId = sanitizeFirestoreId(live.id, 'obs');
    if (deletedIdsSinceStart.has(live.id) || deletedIdsSinceStart.has(cleanId)) continue;
    const liveUp = String(live.updatedAt || live.state?.localUpdatedAt || '');
    const createdDuringSync = !preSyncIds.has(live.id) && !preSyncIds.has(cleanId) && !byCleanId.has(cleanId);
    const modifiedDuringSync = liveUp > syncStartedAt && live.syncStatus === 'pending_sync';
    if (createdDuringSync || modifiedDuringSync) {
      byCleanId.set(cleanId, live);
      hasInFlightEdits = true;
    }
  }

  return {
    observations: Array.from(byCleanId.values()).sort((a, b) =>
      String(b.state?.serverUpdatedAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.state?.serverUpdatedAt || a.updatedAt || a.createdAt || '')
      )
    ),
    hasInFlightEdits,
  };
}

export function mergeInFlightDailyPhotoChanges(params: {
  mergedDailyPhotos: DailyPhoto[];
  liveDailyPhotos: DailyPhoto[];
  syncStartedAt: string;
  deletedIdsSinceStart: Set<string>;
  preSyncIds: Set<string>;
}): { dailyPhotos: DailyPhoto[]; hasInFlightEdits: boolean } {
  const { mergedDailyPhotos, liveDailyPhotos, syncStartedAt, deletedIdsSinceStart, preSyncIds } = params;
  const byCleanId = new Map<string, DailyPhoto>();
  for (const dp of mergedDailyPhotos) {
    const cleanId = sanitizeFirestoreId(dp.id, 'dp');
    if (deletedIdsSinceStart.has(dp.id) || deletedIdsSinceStart.has(cleanId)) continue;
    byCleanId.set(cleanId, dp);
  }

  let hasInFlightEdits = deletedIdsSinceStart.size > 0;
  for (const live of liveDailyPhotos) {
    const cleanId = sanitizeFirestoreId(live.id, 'dp');
    if (deletedIdsSinceStart.has(live.id) || deletedIdsSinceStart.has(cleanId)) continue;
    const liveUp = String(live.updatedAt || '');
    const createdDuringSync = !preSyncIds.has(live.id) && !preSyncIds.has(cleanId) && !byCleanId.has(cleanId);
    const modifiedDuringSync = liveUp > syncStartedAt && live.syncStatus === 'pending_sync';
    if (createdDuringSync || modifiedDuringSync) {
      byCleanId.set(cleanId, live);
      hasInFlightEdits = true;
    }
  }

  return {
    dailyPhotos: deduplicateDailyPhotos(Array.from(byCleanId.values())).unique,
    hasInFlightEdits,
  };
}

export function getObsVersionStamp(obs: Observation): string {
  const customStamp = obs.customFields ? JSON.stringify(obs.customFields) : '';
  const photosStamp = (obs.photos || [])
    .map((p) => {
      const src = p.annotatedUrl || p.markedUpUrl || p.originalUrl || '';
      return `${p.id}:${p.stage || 'before'}:${p.caption || ''}:${fnv1aDigestHex(src)}:${src.length}`;
    })
    .join(',');
  const shapeStamp = obs.annotationShape ? JSON.stringify(obs.annotationShape) : '';
  return [
    obs.updatedAt || obs.createdAt || '',
    obs.status,
    obs.priority || '',
    obs.reviewStage || '',
    obs.title || '',
    obs.description || '',
    obs.locationZone || '',
    obs.contractor || '',
    obs.assignedTo || '',
    obs.dueDate || '',
    obs.closedAt || '',
    `${obs.pin?.x ?? 0},${obs.pin?.y ?? 0}`,
    shapeStamp,
    photosStamp,
    customStamp,
  ].join('|');
}

export function getDpVersionStamp(dp: DailyPhoto): string {
  return `${dp.updatedAt || `${dp.date} ${dp.time}`}|${dp.zone || ''}|${dp.disciplineId || ''}|${dp.targetModule || ''}|${dp.caption || ''}|${computeImageFingerprint(dp.annotatedUrl || dp.url)}`;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function utf8ByteLength(str: string): number {
  if (!str) return 0;
  return utf8Encoder ? utf8Encoder.encode(str).length : str.length * 2;
}

export function truncateUtf8Bytes(raw: string, maxBytes: number): string {
  const str = String(raw || '');
  if (!utf8Encoder || str.length * 4 <= maxBytes) {
    return str.slice(0, maxBytes);
  }
  let out = '';
  let bytes = 0;
  for (const ch of str) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'rec'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 110);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}-${createUuid().slice(0, 12)}`;
}

export function detectDeviceSource(): 'mobile_field' | 'desktop_pc' | 'web' {
  if (typeof window === 'undefined') return 'web';
  if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
    return 'desktop_pc';
  }
  const isTouchSmall = window.innerWidth < 820 || /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  return isTouchSmall ? 'mobile_field' : 'web';
}

export function clampCoordinatePct(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 50;
  return Math.max(0, Math.min(100, Number(num.toFixed(3))));
}

export async function prepareImageForCloud(
  srcUrl: string
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | null> {
  if (!srcUrl || typeof srcUrl !== 'string') return null;
  if (!srcUrl.startsWith('data:image/')) {
    return null;
  }

  let candidate = srcUrl;
  const steps: Array<[number, number]> = [
    [1100, 0.74],
    [900, 0.62],
    [720, 0.50],
    [560, 0.40],
  ];

  if (candidate.length > MAX_CLOUD_DATAURL_CHARS) {
    for (const [dim, quality] of steps) {
      try {
        const compressed = await compressImage(srcUrl, dim, dim, quality);
        if (compressed && compressed.length < candidate.length) {
          candidate = compressed;
        }
        if (candidate.length <= MAX_CLOUD_DATAURL_CHARS) break;
      } catch {
        break;
      }
    }
  }

  if (candidate.length > 640_000) {
    return null;
  }

  const mimeMatch = candidate.match(/^data:(image\/(?:jpeg|png|webp));base64,/i);
  const mimeRaw = (mimeMatch?.[1] || 'image/jpeg').toLowerCase();
  const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
    mimeRaw === 'image/png' ? 'image/png' : mimeRaw === 'image/webp' ? 'image/webp' : 'image/jpeg';

  return { dataUrl: candidate, mimeType };
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, idx: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const limit = Math.min(Math.max(1, concurrency), items.length);
  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

/**
 * Probe quickly whether the live Express + Cloud SQL backend exists on this host.
 * Desktop offline packages (`localhost:4173`) and static PWAs immediately return false
 * so sync goes straight to Firestore without multi-second HTTP retry delays.
 */
async function isSqlBackendReachable(): Promise<boolean> {
  if (sqlBackendAvailable === false) return false;
  if (sqlTransientDisabledUntil > Date.now()) return false;
  if (sqlBackendAvailable === true) return true;
  if (sqlProbePromise) return sqlProbePromise;

  sqlProbePromise = (async () => {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      sqlBackendAvailable = false;
      return false;
    }
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const probeFetch = (async () => {
        const resp = await fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!resp.ok) return false;
        const ctype = (resp.headers.get('content-type') || '').toLowerCase();
        if (!ctype.includes('application/json')) return false;
        const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
        if (
          !data ||
          typeof data !== 'object' ||
          data.mode === 'desktop-offline' ||
          data.ok === false ||
          data.sqlConfigured === false
        ) {
          return false;
        }
        return true;
      })();

      const timeoutPromise = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          ctrl.abort();
          resolve(false);
        }, SQL_PROBE_TIMEOUT_MS);
      });

      const reachable = await Promise.race([probeFetch, timeoutPromise]);
      sqlBackendAvailable = reachable;
      return reachable;
    } catch {
      sqlBackendAvailable = false;
      return false;
    } finally {
      if (timer) clearTimeout(timer);
      sqlProbePromise = null;
    }
  })();

  return sqlProbePromise;
}

function isSqlUnavailableError(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message || err || '').toLowerCase();
  return (
    msg.includes('sql_backend_unavailable') ||
    msg.includes('http 404') ||
    msg.includes('http 502') ||
    msg.includes('http 503') ||
    msg.includes('http 504') ||
    msg.includes('incomplete') ||
    msg.includes('غير مكتملة') ||
    msg.includes('aborted') ||
    msg.includes('timeout') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('database') ||
    msg.includes('postgres') ||
    msg.includes('cloud sql')
  );
}

async function sqlFetch<T>(
  url: string,
  options: RequestInit = {},
  user?: User | null,
  retries = 1
): Promise<T> {
  const activeUser = user || auth.currentUser;
  if (!activeUser) {
    throw new Error('Authentication required for cloud sync.');
  }

  if (sqlBackendAvailable === false || sqlTransientDisabledUntil > Date.now()) {
    throw new Error('SQL_BACKEND_UNAVAILABLE');
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), SQL_FETCH_TIMEOUT_MS);
    try {
      const idToken = await activeUser.getIdToken();
      const headers = new Headers(options.headers || {});
      headers.set('Authorization', `Bearer ${idToken}`);
      headers.set('X-Device-Source', detectDeviceSource());
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const resp = await fetch(url, {
        ...options,
        cache: 'no-store',
        headers,
        signal: ctrl.signal,
      });

      const rawText = await resp.text();
      let parsedBody: Record<string, unknown> | null = null;
      if (rawText && rawText.trim().length > 0) {
        try {
          parsedBody = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsedBody = null;
        }
      }

      if (resp.status === 404 || parsedBody?.error === 'SQL_BACKEND_UNAVAILABLE' || (!parsedBody && resp.ok)) {
        // SQL backend absent or unconfigured — mark unavailable immediately and route to Firestore
        sqlBackendAvailable = false;
        throw new Error('SQL_BACKEND_UNAVAILABLE');
      }

      if (resp.status === 503 || parsedBody?.sqlUnavailable) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          continue;
        }
        sqlTransientDisabledUntil = Date.now() + SQL_TRANSIENT_COOLDOWN_MS;
        throw new Error('SQL_BACKEND_UNAVAILABLE');
      }

      if (!resp.ok) {
        const msg = String(parsedBody?.error || parsedBody?.message || `HTTP ${resp.status}`);
        if ((resp.status === 502 || resp.status === 504 || resp.status === 429) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
          continue;
        }
        throw new Error(msg);
      }

      if (!parsedBody || typeof parsedBody !== 'object') {
        sqlBackendAvailable = false;
        throw new Error('SQL_BACKEND_UNAVAILABLE');
      }

      return parsedBody as T;
    } catch (err: unknown) {
      lastErr = err;
      if (err && typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
        throw new Error('SQL_BACKEND_TIMEOUT');
      }
      const msg = errorMessageOf(err, '').toLowerCase();
      if (msg.includes('sql_backend_unavailable')) {
        throw err;
      }
      const isNetworkTransient =
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('load failed');
      if (isNetworkTransient && attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function loadPendingSyncQueue(): Promise<PendingSyncQueue> {
  const existing = await idbGet<PendingSyncQueue>(V6_STORE_KEYS.PENDING_CLOUD_SYNC);
  return {
    observationIds: Array.isArray(existing?.observationIds) ? existing.observationIds : [],
    dailyPhotoIds: Array.isArray(existing?.dailyPhotoIds) ? existing.dailyPhotoIds : [],
    deletedObservationIds: Array.isArray(existing?.deletedObservationIds)
      ? existing.deletedObservationIds
      : [],
    deletedDailyPhotoIds: Array.isArray(existing?.deletedDailyPhotoIds)
      ? existing.deletedDailyPhotoIds
      : [],
  };
}

export async function savePendingSyncQueue(q: PendingSyncQueue): Promise<void> {
  await idbSet(V6_STORE_KEYS.PENDING_CLOUD_SYNC, {
    observationIds: Array.from(new Set(q.observationIds)),
    dailyPhotoIds: Array.from(new Set(q.dailyPhotoIds)),
    deletedObservationIds: Array.from(new Set(q.deletedObservationIds)),
    deletedDailyPhotoIds: Array.from(new Set(q.deletedDailyPhotoIds || [])),
  });
}

export async function enqueuePendingSync(item: {
  observationId?: string;
  observationIds?: string[];
  dailyPhotoId?: string;
  dailyPhotoIds?: string[];
  deletedObservationId?: string;
  deletedDailyPhotoId?: string;
}): Promise<PendingSyncQueue> {
  const q = await loadPendingSyncQueue();
  if (item.observationId && !q.observationIds.includes(item.observationId)) {
    q.observationIds.push(item.observationId);
  }
  if (Array.isArray(item.observationIds)) {
    for (const obsId of item.observationIds) {
      if (obsId && !q.observationIds.includes(obsId)) q.observationIds.push(obsId);
    }
  }
  if (item.dailyPhotoId && !q.dailyPhotoIds.includes(item.dailyPhotoId)) {
    q.dailyPhotoIds.push(item.dailyPhotoId);
  }
  if (Array.isArray(item.dailyPhotoIds)) {
    for (const dpId of item.dailyPhotoIds) {
      if (dpId && !q.dailyPhotoIds.includes(dpId)) q.dailyPhotoIds.push(dpId);
    }
  }
  if (item.deletedObservationId && !q.deletedObservationIds.includes(item.deletedObservationId)) {
    q.deletedObservationIds.push(item.deletedObservationId);
  }
  const delDpList = q.deletedDailyPhotoIds || [];
  if (item.deletedDailyPhotoId && !delDpList.includes(item.deletedDailyPhotoId)) {
    delDpList.push(item.deletedDailyPhotoId);
  }
  q.deletedDailyPhotoIds = delDpList;
  await savePendingSyncQueue(q);
  return q;
}

function isFirestoreTimestampLike(val: unknown): boolean {
  return Boolean(val && typeof val === 'object' && ('toDate' in val || 'seconds' in val));
}

function hasOnlyAllowedKeys(data: Record<string, unknown>, allowed: readonly string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(data).every((k) => allowedSet.has(k));
}

const USER_ACCOUNT_KEYS = ['ownerId', 'displayName', 'status', 'createdAt', 'updatedAt'] as const;
const USER_PRIVATE_KEYS = ['ownerId', 'email', 'lastDevice', 'createdAt', 'updatedAt'] as const;
const CLOUD_OBS_KEYS = [
  'id', 'ownerId', 'serialNumber', 'disciplineId', 'subDiscipline', 'targetModule', 'title',
  'description', 'locationZone', 'drawingReference', 'pinX', 'pinY',
  'status', 'priority', 'contractor', 'assignedTo', 'dueDate', 'reviewStage', 'inspectorName', 'sourceDevice',
  'photoMediaIds', 'afterPhotoMediaIds', 'clientCreatedAt', 'clientUpdatedAt', 'closedAt',
  'clientOperationId', 'revision', 'baseRevision', 'workState', 'syncState', 'approvalState',
  'gpsCoords', 'customFields', 'createdAt', 'updatedAt',
] as const;
const CLOUD_DP_KEYS = [
  'id', 'ownerId', 'date', 'time', 'zone', 'disciplineId', 'subDiscipline', 'targetModule',
  'caption', 'source', 'mediaChunkId', 'linkedObservationId', 'createdAt', 'updatedAt',
] as const;
const WORKSPACE_STATE_KEYS = [
  'ownerId', 'workspacePayload', 'version', 'sourceDevice', 'createdAt', 'updatedAt',
] as const;

// Match the EXACT create/repair branches in firestore.rules so we never call batch.set(createdAt: serverTimestamp())
// on an already-valid document (which triggers allow update failure: Missing or insufficient permissions).
export function needsUserAnchorRepair(data: Record<string, unknown> | undefined, uid: string): boolean {
  if (!data) return true;
  return (
    data.ownerId !== uid ||
    data.status !== 'active' ||
    !isFirestoreTimestampLike(data.createdAt) ||
    !hasOnlyAllowedKeys(data, USER_ACCOUNT_KEYS)
  );
}

export function needsPrivateInfoRepair(data: Record<string, unknown> | undefined, uid: string): boolean {
  if (!data) return true;
  return (
    data.ownerId !== uid ||
    !isFirestoreTimestampLike(data.createdAt) ||
    !hasOnlyAllowedKeys(data, USER_PRIVATE_KEYS)
  );
}

const CLOUD_OBS_OPTIONAL_STRINGS = [
  'subDiscipline', 'assignedTo', 'dueDate', 'reviewStage', 'closedAt', 'clientOperationId', 'targetModule', 'workState', 'syncState', 'approvalState',
] as const;

export function needsCloudObsRepair(
  data: FirestoreRecordDoc | undefined,
  obsId: string,
  uid: string
): boolean {
  if (!data) return true;
  if (
    data.ownerId !== uid ||
    data.id !== obsId ||
    !isFirestoreTimestampLike(data.createdAt) ||
    !isFirestoreTimestampLike(data.updatedAt) ||
    typeof data.clientCreatedAt !== 'string' ||
    data.clientCreatedAt.length > 40 ||
    typeof data.clientUpdatedAt !== 'string' ||
    data.clientUpdatedAt.length > 40 ||
    typeof data.revision !== 'number' ||
    !Number.isInteger(data.revision) ||
    data.revision < 1 ||
    data.revision > 1_000_000 ||
    !hasOnlyAllowedKeys(data, CLOUD_OBS_KEYS)
  ) {
    return true;
  }

  if (
    typeof data.serialNumber !== 'string' || data.serialNumber.length < 1 || data.serialNumber.length > 40 ||
    typeof data.disciplineId !== 'string' || data.disciplineId.length < 1 || data.disciplineId.length > 64 ||
    typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 300 ||
    typeof data.description !== 'string' || data.description.length > 4000 ||
    typeof data.locationZone !== 'string' || data.locationZone.length < 1 || data.locationZone.length > 200 ||
    typeof data.drawingReference !== 'string' || data.drawingReference.length > 200 ||
    typeof data.pinX !== 'number' || !Number.isFinite(data.pinX) || data.pinX < 0 || data.pinX > 100 ||
    typeof data.pinY !== 'number' || !Number.isFinite(data.pinY) || data.pinY < 0 || data.pinY > 100 ||
    typeof data.status !== 'string' ||
    typeof data.priority !== 'string' ||
    typeof data.contractor !== 'string' || data.contractor.length > 200 ||
    typeof data.inspectorName !== 'string' || data.inspectorName.length > 200 ||
    typeof data.sourceDevice !== 'string' ||
    !Array.isArray(data.photoMediaIds) || data.photoMediaIds.length > 8
  ) {
    return true;
  }

  if (
    !VALID_OBS_STATUSES.includes(data.status as ObservationStatus) ||
    !VALID_OBS_PRIORITIES.includes(data.priority as ObservationPriority) ||
    !['mobile_field', 'desktop_pc', 'web'].includes(String(data.sourceDevice)) ||
    (data.photoMediaIds.length > 0 &&
      (typeof data.photoMediaIds[0] !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.photoMediaIds[0])))
  ) {
    return true;
  }

  for (const optKey of CLOUD_OBS_OPTIONAL_STRINGS) {
    if (optKey in data && typeof data[optKey] !== 'string') {
      return true;
    }
  }
  if ('subDiscipline' in data && String(data.subDiscipline).length > 120) return true;
  if ('assignedTo' in data && String(data.assignedTo).length > 160) return true;
  if ('dueDate' in data && String(data.dueDate).length > 40) return true;
  if ('closedAt' in data && String(data.closedAt).length > 40) return true;
  if (
    'clientOperationId' in data &&
    (typeof data.clientOperationId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.clientOperationId))
  ) {
    return true;
  }
  if ('targetModule' in data && !['snaglist', 'photo_report', 'ir', 'gallery'].includes(String(data.targetModule))) {
    return true;
  }
  if ('reviewStage' in data && !VALID_REVIEW_STAGES.includes(data.reviewStage as any)) {
    return true;
  }
  if ('workState' in data && !VALID_WORK_STATES.includes(data.workState as any)) {
    return true;
  }
  if (
    'syncState' in data &&
    !['local_only', 'queued', 'syncing', 'synced', 'failed', 'conflict'].includes(String(data.syncState))
  ) {
    return true;
  }
  if ('approvalState' in data && !VALID_APPROVAL_STATES.includes(data.approvalState as any)) {
    return true;
  }
  if (
    'afterPhotoMediaIds' in data &&
    (!Array.isArray(data.afterPhotoMediaIds) ||
      data.afterPhotoMediaIds.length > 8 ||
      (data.afterPhotoMediaIds.length > 0 &&
        (typeof data.afterPhotoMediaIds[0] !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,128}$/.test(data.afterPhotoMediaIds[0]))))
  ) {
    return true;
  }
  if (
    'baseRevision' in data &&
    (typeof data.baseRevision !== 'number' || !Number.isInteger(data.baseRevision) || data.baseRevision < 0 || data.baseRevision > 1_000_000)
  ) {
    return true;
  }
  if ('gpsCoords' in data) {
    const g = data.gpsCoords as Record<string, unknown> | null | undefined;
    if (
      !g ||
      typeof g !== 'object' ||
      Array.isArray(g) ||
      !hasOnlyAllowedKeys(g, ['lat', 'lng', 'accuracy', 'capturedAt']) ||
      typeof g.lat !== 'number' ||
      !Number.isFinite(g.lat) ||
      g.lat < -90 ||
      g.lat > 90 ||
      typeof g.lng !== 'number' ||
      !Number.isFinite(g.lng) ||
      g.lng < -180 ||
      g.lng > 180 ||
      ('accuracy' in g && (typeof g.accuracy !== 'number' || !Number.isFinite(g.accuracy) || g.accuracy < 0 || g.accuracy > 100_000)) ||
      ('capturedAt' in g && (typeof g.capturedAt !== 'string' || g.capturedAt.length > 40))
    ) {
      return true;
    }
  }
  if ('customFields' in data && (!data.customFields || typeof data.customFields !== 'object' || Array.isArray(data.customFields) || Object.keys(data.customFields as Record<string, unknown>).length > 20)) {
    return true;
  }
  return false;
}

export function needsCloudDpRepair(
  data: FirestoreRecordDoc | undefined,
  dpId: string,
  uid: string
): boolean {
  if (!data) return true;
  if (
    data.ownerId !== uid ||
    data.id !== dpId ||
    !isFirestoreTimestampLike(data.createdAt) ||
    !isFirestoreTimestampLike(data.updatedAt) ||
    typeof data.date !== 'string' ||
    data.date.length > 20 ||
    typeof data.time !== 'string' ||
    data.time.length > 20 ||
    typeof data.zone !== 'string' ||
    data.zone.length > 200 ||
    typeof data.disciplineId !== 'string' ||
    data.disciplineId.length > 64 ||
    typeof data.caption !== 'string' ||
    data.caption.length > 500 ||
    typeof data.source !== 'string' ||
    typeof data.mediaChunkId !== 'string' ||
    typeof data.linkedObservationId !== 'string' ||
    !hasOnlyAllowedKeys(data, CLOUD_DP_KEYS)
  ) {
    return true;
  }
  if ('subDiscipline' in data && typeof data.subDiscipline !== 'string') return true;
  if ('targetModule' in data && !['snaglist', 'photo_report', 'ir', 'gallery'].includes(String(data.targetModule))) return true;
  return false;
}

export function needsWorkspaceStateRepair(data: FirestoreRecordDoc | undefined, uid: string): boolean {
  if (!data) return true;
  return (
    data.ownerId !== uid ||
    !isFirestoreTimestampLike(data.createdAt) ||
    !hasOnlyAllowedKeys(data, WORKSPACE_STATE_KEYS)
  );
}

/**
 * Ensures the parent `users/{uid}` and `users/{uid}/private/info` anchor docs exist
 * strictly matching firestore.rules (`isValidUserAccount` & `isValidUserPrivateInfo`),
 * while repairing any legacy schema documents missing `ownerId` / `createdAt` timestamp.
 */
export async function ensureUserAnchor(
  user: User,
  deviceLabel?: string,
  forceRefresh = false
): Promise<void> {
  const activeUser = auth.currentUser?.uid === user.uid ? auth.currentUser : user;
  if (activeUser.emailVerified === false) {
    throw new Error('EMAIL_NOT_VERIFIED: يرجى تأكيد البريد الإلكتروني لحساب جوجل لإتمام المزامنة السحابية.');
  }

  const uid = sanitizeFirestoreId(activeUser.uid, 'user');
  if (!forceRefresh && anchoredUserUids.has(uid)) return;

  await activeUser.getIdToken(forceRefresh);

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const safeDisplayName = truncateUtf8Bytes(
    activeUser.displayName || activeUser.email?.split('@')[0] || 'GEM Engineer',
    120
  );

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!userSnap.exists() || needsUserAnchorRepair(userSnap.data(), uid)) {
    const existingUserData = userSnap.exists() ? userSnap.data() : undefined;
    const preservedUserCreatedAt =
      existingUserData && isFirestoreTimestampLike(existingUserData.createdAt)
        ? existingUserData.createdAt
        : serverTimestamp();
    try {
      await setDoc(userRef, {
        ownerId: uid,
        displayName: safeDisplayName,
        status: 'active',
        createdAt: preservedUserCreatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      handleFirestoreError(err, userSnap.exists() ? OperationType.UPDATE : OperationType.CREATE, userPath);
    }
  } else if (userSnap.data()?.displayName !== safeDisplayName) {
    try {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }

  const privPath = `users/${uid}/private/info`;
  const privRef = doc(db, 'users', uid, 'private', 'info');
  const safeEmail = truncateUtf8Bytes(activeUser.email || '', 256);
  const safeDevice = truncateUtf8Bytes(deviceLabel || detectDeviceSource(), 120);

  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.GET, privPath);
  }

  if (!privSnap.exists() || needsPrivateInfoRepair(privSnap.data(), uid)) {
    const existingPrivData = privSnap.exists() ? privSnap.data() : undefined;
    const preservedPrivCreatedAt =
      existingPrivData && isFirestoreTimestampLike(existingPrivData.createdAt)
        ? existingPrivData.createdAt
        : serverTimestamp();
    try {
      await setDoc(privRef, {
        ownerId: uid,
        email: safeEmail,
        lastDevice: safeDevice,
        createdAt: preservedPrivCreatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      handleFirestoreError(err, privSnap.exists() ? OperationType.UPDATE : OperationType.CREATE, privPath);
    }
  } else {
    const prev = privSnap.data();
    if (prev?.email !== safeEmail || prev?.lastDevice !== safeDevice) {
      try {
        await updateDoc(privRef, {
          email: safeEmail,
          lastDevice: safeDevice,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        handleFirestoreError(err, OperationType.UPDATE, privPath);
      }
    }
  }

  anchoredUserUids.add(uid);
}

export async function pushObservationToCloud(
  _uid: string,
  obs: Observation,
  _sourceDevice: 'mobile_field' | 'desktop_pc' | 'web' = detectDeviceSource()
): Promise<void> {
  if (!auth.currentUser) return;
  await syncAllWithCloud(auth.currentUser, [obs], [], { mode: 'delta' });
}

export async function pushDailyPhotoToCloud(
  _uid: string,
  photo: DailyPhoto
): Promise<boolean> {
  if (!auth.currentUser) return false;
  await syncAllWithCloud(auth.currentUser, [], [photo], { mode: 'delta' });
  return true;
}

// ---------------------------------------------------------------------------
// Firestore Validation-Strict Document Shaping Helpers (matches firestore.rules)
// ---------------------------------------------------------------------------

const VALID_OBS_STATUSES: ObservationStatus[] = [
  'open',
  'in_progress',
  'verified',
  'reopened',
  'closed',
  'disputed',
  'distributed',
];
const VALID_OBS_PRIORITIES: ObservationPriority[] = ['critical', 'high', 'medium', 'low'];
const VALID_WORK_STATES: WorkState[] = [
  'draft',
  'in_progress',
  'submitted',
  'published',
  'returned',
  'completed',
  'verified',
  'reopened',
  'disputed',
];
const VALID_APPROVAL_STATES: ApprovalState[] = ['not_required', 'pending', 'approved', 'rejected'];
const VALID_DP_SOURCES = ['site_camera', 'whatsapp', 'consultant', 'contractor', 'archive'] as const;

const VALID_REVIEW_STAGES: ObservationReviewStage[] = [
  'open',
  'contractor_fixed',
  'consultant_verified',
  'closed',
];

function sanitizeGpsCoords(raw: Observation['gpsCoords']): Observation['gpsCoords'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return undefined;
  }
  const clean: NonNullable<Observation['gpsCoords']> = {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
  if (raw.accuracy !== undefined) {
    const acc = Number(raw.accuracy);
    if (Number.isFinite(acc) && acc >= 0 && acc <= 100_000) {
      clean.accuracy = Number(acc.toFixed(2));
    }
  }
  if (raw.capturedAt && typeof raw.capturedAt === 'string') {
    clean.capturedAt = raw.capturedAt.slice(0, 40);
  }
  return clean;
}

function sanitizeCustomFields(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 20);
  for (const [k, v] of entries) {
    const cleanKey = truncateUtf8Bytes(String(k || '').trim(), 80);
    if (!cleanKey) continue;
    out[cleanKey] = truncateUtf8Bytes(v == null ? '' : String(v), 500);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function buildFirestoreObsFields(params: {
  uid: string;
  cleanObsId: string;
  obs: Observation;
  photoMediaIds: string[];
  afterPhotoMediaIds: string[];
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web';
  nextRevision: number;
  baseRevision: number;
  clientOperationId: string;
  isCreate: boolean;
  existingRemote?: FirestoreRecordDoc;
}): Record<string, unknown> {
  const {
    uid,
    cleanObsId,
    obs,
    photoMediaIds,
    afterPhotoMediaIds,
    sourceDevice,
    nextRevision,
    baseRevision,
    clientOperationId,
    isCreate,
    existingRemote,
  } = params;

  const migrated = migrateObservationState(obs);
  const status: ObservationStatus = VALID_OBS_STATUSES.includes(obs.status) ? obs.status : 'open';
  const priority: ObservationPriority =
    obs.priority && VALID_OBS_PRIORITIES.includes(obs.priority) ? obs.priority : 'medium';
  const dev: 'mobile_field' | 'desktop_pc' | 'web' =
    obs.sourceDevice === 'mobile_field' || obs.sourceDevice === 'desktop_pc' || obs.sourceDevice === 'web'
      ? obs.sourceDevice
      : sourceDevice;
  const workState = migrated.state?.workState;
  const approvalState = migrated.state?.approvalState;

  const safeBeforeIds = Array.from(
    new Set(photoMediaIds.slice(0, 8).map((id) => sanitizeFirestoreId(id, 'ph')).filter(Boolean))
  );
  const safeAfterIds = Array.from(
    new Set(afterPhotoMediaIds.slice(0, 8).map((id) => sanitizeFirestoreId(id, 'ph')).filter(Boolean))
  );

  const mutableFields: Record<string, unknown> = {
    serialNumber: truncateUtf8Bytes(String(obs.serialNumber || 'GEM-001').trim() || 'GEM-001', 40),
    disciplineId: truncateUtf8Bytes(String(obs.disciplineId || 'arch').trim() || 'arch', 64),
    targetModule:
      obs.targetModule && ['snaglist', 'photo_report', 'ir', 'gallery'].includes(obs.targetModule)
        ? obs.targetModule
        : 'snaglist',
    title: truncateUtf8Bytes(String(obs.title || 'ملاحظة موقع').trim() || 'ملاحظة موقع', 300),
    description: truncateUtf8Bytes(String(obs.description || ''), 3900),
    locationZone: truncateUtf8Bytes(String(obs.locationZone || 'Piazza').trim() || 'Piazza', 200),
    drawingReference: truncateUtf8Bytes(String(obs.drawingReference || ''), 200),
    pinX: clampCoordinatePct(obs.pin?.x ?? 50),
    pinY: clampCoordinatePct(obs.pin?.y ?? 50),
    status,
    priority,
    contractor: truncateUtf8Bytes(String(obs.contractor || ''), 200),
    inspectorName: truncateUtf8Bytes(String(obs.inspectorName || ''), 200),
    sourceDevice: dev,
    photoMediaIds: safeBeforeIds,
    afterPhotoMediaIds: safeAfterIds,
    clientUpdatedAt: String(obs.updatedAt || new Date().toISOString()).slice(0, 40),
    clientOperationId: sanitizeFirestoreId(clientOperationId, 'op'),
    revision: Math.max(1, Math.min(1_000_000, Math.round(nextRevision))),
    baseRevision: Math.max(0, Math.min(1_000_000, Math.round(baseRevision))),
    syncState: 'synced',
    updatedAt: serverTimestamp(),
  };

  if (obs.subDiscipline && String(obs.subDiscipline).trim()) {
    mutableFields.subDiscipline = truncateUtf8Bytes(String(obs.subDiscipline).trim(), 120);
  } else if (!isCreate && existingRemote && 'subDiscipline' in existingRemote) {
    mutableFields.subDiscipline = deleteField();
  }
  if (obs.assignedTo && String(obs.assignedTo).trim()) {
    mutableFields.assignedTo = truncateUtf8Bytes(String(obs.assignedTo).trim(), 160);
  } else if (!isCreate && existingRemote && 'assignedTo' in existingRemote) {
    mutableFields.assignedTo = deleteField();
  }
  if (obs.dueDate && String(obs.dueDate).trim()) {
    mutableFields.dueDate = String(obs.dueDate).trim().slice(0, 40);
  } else if (!isCreate && existingRemote && 'dueDate' in existingRemote) {
    mutableFields.dueDate = deleteField();
  }
  if (obs.reviewStage && VALID_REVIEW_STAGES.includes(obs.reviewStage)) {
    mutableFields.reviewStage = obs.reviewStage;
  } else if (!isCreate && existingRemote && 'reviewStage' in existingRemote) {
    mutableFields.reviewStage = deleteField();
  }
  if (obs.closedAt && String(obs.closedAt).trim()) {
    mutableFields.closedAt = String(obs.closedAt).slice(0, 40);
  } else if (!isCreate && existingRemote && 'closedAt' in existingRemote) {
    mutableFields.closedAt = deleteField();
  }
  if (workState && VALID_WORK_STATES.includes(workState)) {
    mutableFields.workState = workState;
  }
  if (approvalState && VALID_APPROVAL_STATES.includes(approvalState)) {
    mutableFields.approvalState = approvalState;
  }
  const cleanGps = sanitizeGpsCoords(obs.gpsCoords);
  if (cleanGps) {
    mutableFields.gpsCoords = cleanGps;
  }
  const cleanCustom = sanitizeCustomFields(obs.customFields);
  if (cleanCustom) {
    mutableFields.customFields = cleanCustom;
  } else if (!isCreate && existingRemote && 'customFields' in existingRemote) {
    mutableFields.customFields = deleteField();
  }

  if (isCreate) {
    const preservedCreatedAt =
      existingRemote && isFirestoreTimestampLike(existingRemote.createdAt)
        ? existingRemote.createdAt
        : serverTimestamp();
    const preservedClientCreatedAt =
      existingRemote && typeof existingRemote.clientCreatedAt === 'string' && existingRemote.clientCreatedAt.length <= 40
        ? existingRemote.clientCreatedAt
        : String(obs.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 40);
    return {
      id: cleanObsId,
      ownerId: uid,
      clientCreatedAt: preservedClientCreatedAt,
      createdAt: preservedCreatedAt,
      ...mutableFields,
    };
  }

  return mutableFields;
}

function buildFirestoreDailyPhotoFields(params: {
  uid: string;
  cleanDpId: string;
  dp: DailyPhoto;
  mediaChunkId: string;
  isCreate: boolean;
  existingRemote?: FirestoreRecordDoc;
}): Record<string, unknown> {
  const { uid, cleanDpId, dp, mediaChunkId, isCreate, existingRemote } = params;
  const safeSub = dp.subDiscipline && String(dp.subDiscipline).trim()
    ? truncateUtf8Bytes(String(dp.subDiscipline).trim(), 120)
    : undefined;
  const safeModule =
    dp.targetModule && ['snaglist', 'photo_report', 'ir', 'gallery'].includes(dp.targetModule)
      ? dp.targetModule
      : 'snaglist';
  const safeLinkedObs = dp.linkedObservationId ? sanitizeFirestoreId(dp.linkedObservationId, 'obs') : '';
  const safeCaption = truncateUtf8Bytes(String(dp.caption || ''), 500);
  const safeZone = truncateUtf8Bytes(String(dp.zone || 'Piazza').trim() || 'Piazza', 200);
  const safeDisc = truncateUtf8Bytes(String(dp.disciplineId || 'arch').trim() || 'arch', 64);

  if (!isCreate) {
    const updateFields: Record<string, unknown> = {
      zone: safeZone,
      disciplineId: safeDisc,
      targetModule: safeModule,
      caption: safeCaption,
      linkedObservationId: safeLinkedObs,
      updatedAt: serverTimestamp(),
    };
    if (safeSub) {
      updateFields.subDiscipline = safeSub;
    } else if (existingRemote && 'subDiscipline' in existingRemote) {
      updateFields.subDiscipline = deleteField();
    }
    return updateFields;
  }

  const preservedCreatedAt =
    existingRemote && isFirestoreTimestampLike(existingRemote.createdAt)
      ? existingRemote.createdAt
      : serverTimestamp();
  const safeSource = VALID_DP_SOURCES.includes(dp.source as any) ? dp.source : 'site_camera';
  const createFields: Record<string, unknown> = {
    id: cleanDpId,
    ownerId: uid,
    date: String(dp.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
    time: String(dp.time || '09:00').slice(0, 20),
    zone: safeZone,
    disciplineId: safeDisc,
    targetModule: safeModule,
    caption: safeCaption,
    source: safeSource,
    mediaChunkId: sanitizeFirestoreId(mediaChunkId, 'dpc'),
    linkedObservationId: safeLinkedObs,
    createdAt: preservedCreatedAt,
    updatedAt: serverTimestamp(),
  };
  if (safeSub) createFields.subDiscipline = safeSub;
  return createFields;
}

async function commitBatchedWrites(
  operations: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  chunkSize = 40
): Promise<void> {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + chunkSize);
    for (const apply of slice) apply(batch);
    await batch.commit();
  }
}

/**
 * Full bidirectional sync directly against Cloud Firestore (used automatically on
 * Desktop Offline EXE/ZIP, static PWAs, or whenever `/api/sql/sync` is unavailable).
 */
async function syncAllViaFirestore(params: {
  user: User;
  uid: string;
  mode: 'delta' | 'full';
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web';
  migratedObservations: Observation[];
  preDedupedPhotos: DailyPhoto[];
  obsToPush: Observation[];
  photosToPush: DailyPhoto[];
  pending: PendingSyncQueue;
  allMediaToUpload: IncomingMediaItem[];
  uploadedCache: Set<string>;
  mediaMetadataCache: Record<string, MediaMetadataCacheEntry>;
  pendingFpForMediaId: Map<string, { fp: string; mimeType: string; thumbnailUrl?: string; storagePath?: string; downloadUrl?: string }>;
  mediaIdsByCleanObsId: Map<string, string[]>;
  localMediaById: Map<string, { dataUrl: string; caption?: string }>;
  ledger: CloudSyncLedger;
  baseSnapshots: Record<string, VersionedObservationRecord>;
  pushedOpIds: string[];
  pushedObsOpByCleanId: Map<string, string>;
  pushedObsByCleanId: Map<string, Observation>;
  succeededObsIds: Set<string>;
  succeededDpIds: Set<string>;
  succeededDelIds: Set<string>;
  succeededDelDpIds: Set<string>;
  confirmedOpIds: Set<string>;
  deferredRetryObsIds: Set<string>;
  failedPhotoIds: Set<string>;
  deferredOpIds: Set<string>;
  batchErrors: string[];
  skippedDuplicatesStart: number;
  onProgress?: (info: SyncProgressInfo) => void;
}): Promise<SyncResultSummary> {
  const {
    user,
    uid,
    mode,
    sourceDevice,
    migratedObservations,
    preDedupedPhotos,
    obsToPush,
    photosToPush,
    pending,
    allMediaToUpload,
    uploadedCache,
    mediaMetadataCache,
    pendingFpForMediaId,
    mediaIdsByCleanObsId,
    localMediaById,
    ledger,
    baseSnapshots,
    pushedObsOpByCleanId,
    succeededObsIds,
    succeededDpIds,
    succeededDelIds,
    succeededDelDpIds,
    confirmedOpIds,
    deferredRetryObsIds,
    failedPhotoIds,
    deferredOpIds,
    batchErrors,
    onProgress,
  } = params;

  let skippedDuplicates = params.skippedDuplicatesStart;
  let autoMergedCount = 0;
  const conflicts: ConflictResult<VersionedObservationRecord>[] = [];
  const commitTimeIso = new Date().toISOString();

  const recordConfirmedMedia = (cid: string) => {
    const cacheKey = `${uid}:${cid}`;
    uploadedCache.add(cacheKey);
    const metaInfo = pendingFpForMediaId.get(cid);
    if (metaInfo?.fp) {
      ledger.mediaChunkByHash[metaInfo.fp] = cid;
    }
    mediaMetadataCache[cacheKey] = {
      mediaId: cid,
      checksum: metaInfo?.fp || cid,
      mimeType: metaInfo?.mimeType || 'image/jpeg',
      thumbnailUrl: metaInfo?.thumbnailUrl,
      storagePath: metaInfo?.storagePath,
      downloadUrl: metaInfo?.downloadUrl,
      uploadedAt: commitTimeIso,
    };
  };

  try {
    const activeUser = auth.currentUser?.uid === user.uid ? auth.currentUser : user;
    const readInitialRemote = async (forceRefresh: boolean) => {
      if (forceRefresh) {
        anchoredUserUids.delete(uid);
      }
      await ensureUserAnchor(activeUser, sourceDevice, forceRefresh);
      return Promise.all([
        getDocs(query(collection(db, 'users', uid, 'observations'), where('ownerId', '==', uid))).catch((err) => {
          if (isFirestoreQuotaError(err)) throw err;
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/observations`);
        }),
        getDocs(query(collection(db, 'users', uid, 'dailyPhotos'), where('ownerId', '==', uid))).catch((err) => {
          if (isFirestoreQuotaError(err)) throw err;
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/dailyPhotos`);
        }),
      ]);
    };

    let remoteObsSnap;
    let remoteDpSnap;
    try {
      [remoteObsSnap, remoteDpSnap] = await readInitialRemote(false);
    } catch (initErr) {
      if (isFirestoreQuotaError(initErr) || !isFirestorePermissionOrAuthError(initErr)) {
        throw initErr;
      }
      // Recover automatically from stale cached auth tokens after waking offline
      [remoteObsSnap, remoteDpSnap] = await readInitialRemote(true);
    }
    onProgress?.({ phase: 'pull_obs', done: 1, total: 2 });

    const remoteObsDocs = new Map<string, FirestoreRecordDoc>();
    remoteObsSnap.forEach((d) => {
      remoteObsDocs.set(sanitizeFirestoreId(d.id, 'obs'), d.data() as FirestoreRecordDoc);
    });

    const remoteDpDocs = new Map<string, FirestoreRecordDoc>();
    remoteDpSnap.forEach((d) => {
      remoteDpDocs.set(sanitizeFirestoreId(d.id, 'dp'), d.data() as FirestoreRecordDoc);
    });

    // 1. Determine which mediaChunks need uploading (skip already existing docs since update is forbidden)
    const pendingChunkBatches: Array<{
      cid: string;
      apply: (batch: ReturnType<typeof writeBatch>) => void;
    }> = [];
    await runWithConcurrency(allMediaToUpload, 5, async (item) => {
      const cid = sanitizeFirestoreId(item.id, 'media');
      const cacheKey = `${uid}:${cid}`;
      if (uploadedCache.has(cacheKey)) {
        recordConfirmedMedia(cid);
        return;
      }
      if (!item.dataUrl || item.dataUrl.length < 10 || item.dataUrl.length > 650_000) {
        failedPhotoIds.add(cid);
        return;
      }

      try {
        const chunkRef = doc(db, 'users', uid, 'mediaChunks', cid);
        const snap = await getDoc(chunkRef);
        if (snap.exists()) {
          recordConfirmedMedia(cid);
          return;
        }

        const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
          item.mimeType === 'image/png' || item.mimeType === 'image/webp' ? item.mimeType : 'image/jpeg';

        pendingChunkBatches.push({
          cid,
          apply: (batch) => {
            batch.set(chunkRef, {
              id: cid,
              ownerId: uid,
              mimeType,
              caption: truncateUtf8Bytes(item.caption || '', 500),
              dataUrl: item.dataUrl,
              createdAt: serverTimestamp(),
            });
          },
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        failedPhotoIds.add(cid);
        batchErrors.push(`Media ${cid}: ${errorMessageOf(err, 'Chunk probe failed')}`);
      }
    });

    for (let i = 0; i < pendingChunkBatches.length; i += 8) {
      const slice = pendingChunkBatches.slice(i, i + 8);
      try {
        await commitBatchedWrites(
          slice.map((s) => s.apply),
          8
        );
        slice.forEach((s) => recordConfirmedMedia(s.cid));
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        slice.forEach((s) => failedPhotoIds.add(s.cid));
        batchErrors.push(`Media chunk batch failed: ${errorMessageOf(err, 'Write error')}`);
      }
    }

    // Mark any observation with a failed photo as deferred retry so neither obs nor local dataUrl is lost
    if (failedPhotoIds.size > 0) {
      for (const obs of obsToPush) {
        const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
        const usedIds = mediaIdsByCleanObsId.get(cleanObsId) || [];
        if (usedIds.some((mid) => failedPhotoIds.has(mid))) {
          deferredRetryObsIds.add(obs.id);
          const opId = pushedObsOpByCleanId.get(cleanObsId);
          if (opId) deferredOpIds.add(opId);
        }
      }
    }

    // 2. Collect missing remote mediaIds so conflict resolution & observation hydration have full photos
    const remoteMediaNeeded = new Set<string>();
    remoteObsDocs.forEach((r) => {
      const beforeIds = Array.isArray(r.photoMediaIds) ? (r.photoMediaIds as string[]) : [];
      const afterIds = Array.isArray(r.afterPhotoMediaIds) ? (r.afterPhotoMediaIds as string[]) : [];
      [...beforeIds, ...afterIds].forEach((mid) => {
        const cleanMid = sanitizeFirestoreId(mid, 'media');
        if (cleanMid && !localMediaById.has(cleanMid)) {
          remoteMediaNeeded.add(cleanMid);
        }
      });
    });
    remoteDpDocs.forEach((r) => {
      const mid = sanitizeFirestoreId(String(r.mediaChunkId || ''), 'dpc');
      if (mid && !localMediaById.has(mid)) {
        remoteMediaNeeded.add(mid);
      }
    });

    const missingMediaList = Array.from(remoteMediaNeeded);
    if (missingMediaList.length > 0) {
      onProgress?.({ phase: 'pull_photos', done: 0, total: missingMediaList.length });
      let loadedMedia = 0;
      await runWithConcurrency(missingMediaList, 6, async (mid) => {
        try {
          const snap = await getDoc(doc(db, 'users', uid, 'mediaChunks', mid));
          if (snap.exists()) {
            const data = snap.data();
            if (typeof data?.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
              localMediaById.set(mid, {
                dataUrl: data.dataUrl,
                caption: typeof data.caption === 'string' ? data.caption : undefined,
              });
              uploadedCache.add(`${uid}:${mid}`);
            }
          }
        } catch {
          // ignore single missing media chunk
        } finally {
          loadedMedia += 1;
          onProgress?.({ phase: 'pull_photos', done: loadedMedia, total: missingMediaList.length });
        }
      });
    }

    // Helper to reconstruct remote Firestore observation doc into local Observation shape
    const hydrateRemoteObs = (cleanId: string, r: FirestoreRecordDoc, existingLocal?: Observation): Observation => {
      const beforeIds = Array.isArray(r.photoMediaIds) ? (r.photoMediaIds as string[]) : [];
      const afterIds = Array.isArray(r.afterPhotoMediaIds) ? (r.afterPhotoMediaIds as string[]) : [];
      const remoteRev = typeof r.revision === 'number' ? r.revision : 1;
      const remoteUp = String(r.clientUpdatedAt || new Date().toISOString());
      const hydratedPhotos = hydrateRemotePhotosFromMediaIds({
        beforeIds,
        afterIds,
        existingPhotos: existingLocal?.photos,
        localMediaById,
        fallbackTimestamp: remoteUp.slice(0, 16),
      });

      const base = migrateObservationState({
        ...(existingLocal || {}),
        id: existingLocal?.id || cleanId,
        serialNumber: String(r.serialNumber || 'GEM-001'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : existingLocal?.subDiscipline,
        targetModule: (r.targetModule as MobileTargetModule) || existingLocal?.targetModule || 'snaglist',
        title: String(r.title || 'ملاحظة ميدانية'),
        description: String(r.description || ''),
        locationZone: String(r.locationZone || 'Piazza'),
        drawingReference: r.drawingReference ? String(r.drawingReference) : existingLocal?.drawingReference,
        pin: {
          x: typeof r.pinX === 'number' ? r.pinX : 50,
          y: typeof r.pinY === 'number' ? r.pinY : 50,
        },
        status: ((r.status as string) || 'open') as ObservationStatus,
        priority: ((r.priority as string) || 'medium') as ObservationPriority,
        contractor: r.contractor ? String(r.contractor) : existingLocal?.contractor,
        inspectorName: r.inspectorName ? String(r.inspectorName) : existingLocal?.inspectorName,
        assignedTo: r.assignedTo ? String(r.assignedTo) : existingLocal?.assignedTo,
        dueDate: r.dueDate ? String(r.dueDate) : existingLocal?.dueDate,
        reviewStage:
          r.reviewStage && VALID_REVIEW_STAGES.includes(r.reviewStage as ObservationReviewStage)
            ? (r.reviewStage as ObservationReviewStage)
            : existingLocal?.reviewStage,
        gpsCoords: sanitizeGpsCoords(r.gpsCoords as Observation['gpsCoords']) || existingLocal?.gpsCoords,
        customFields: sanitizeCustomFields(r.customFields) || existingLocal?.customFields,
        photos: hydratedPhotos,
        closedAt: r.closedAt ? String(r.closedAt) : existingLocal?.closedAt,
        createdAt: String(r.clientCreatedAt || existingLocal?.createdAt || new Date().toISOString().slice(0, 10)),
        updatedAt: remoteUp,
        sourceDevice: (r.sourceDevice as Observation['sourceDevice']) || 'mobile_field',
        syncStatus: 'synced',
        revision: remoteRev,
        baseRevision: remoteRev,
        clientOperationId: typeof r.clientOperationId === 'string' ? r.clientOperationId : existingLocal?.clientOperationId,
      });

      return {
        ...base,
        state: {
          ...base.state!,
          workState: (r.workState as WorkState) || base.state!.workState,
          approvalState: (r.approvalState as ApprovalState) || base.state!.approvalState,
          syncState: 'synced',
          revision: remoteRev,
          baseRevision: remoteRev,
          serverUpdatedAt: remoteUp,
        },
      };
    };

    // 3. Push observations with 3-way conflict check, strict revision increments, and tracked per-record metadata
    interface ObsWriteItem {
      cleanId: string;
      rawId: string;
      opId?: string;
      obs?: Observation;
      photoMediaIds?: string[];
      afterPhotoMediaIds?: string[];
      isDelete?: boolean;
      apply: (batch: ReturnType<typeof writeBatch>) => void;
    }
    const obsWriteItems: ObsWriteItem[] = [];
    const localObsMap = new Map<string, Observation>();
    for (const o of migratedObservations) {
      localObsMap.set(sanitizeFirestoreId(o.id, 'obs'), o);
    }

    const pushedResolvedByCleanId = new Map<string, Observation>();
    const conflictObsIdSet = new Set<string>();
    const nowIso = new Date().toISOString();
    let pushedObservations = 0;

    for (const delId of pending.deletedObservationIds) {
      const cleanDel = sanitizeFirestoreId(delId, 'obs');
      if (remoteObsDocs.has(cleanDel)) {
        obsWriteItems.push({
          cleanId: cleanDel,
          rawId: delId,
          isDelete: true,
          apply: (batch) => batch.delete(doc(db, 'users', uid, 'observations', cleanDel)),
        });
        remoteObsDocs.delete(cleanDel);
      }
      succeededDelIds.add(delId);
      delete ledger.obsVersions[cleanDel];
      delete baseSnapshots[cleanDel];
    }

    for (const obs of obsToPush) {
      const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
      const opId = pushedObsOpByCleanId.get(cleanObsId) || createClientOperationId('obs');
      if (deferredRetryObsIds.has(obs.id)) {
        deferredOpIds.add(opId);
        const migrated = migrateObservationState(obs);
        localObsMap.set(cleanObsId, {
          ...migrated,
          syncStatus: 'pending_sync',
          state: {
            ...migrated.state!,
            syncState: 'failed',
            lastSyncError: 'queued_retry: pending photo upload',
          },
        });
        continue;
      }
      const existingRemoteRaw = remoteObsDocs.get(cleanObsId);
      const allPhotos = Array.isArray(obs.photos) ? obs.photos : [];
      const photoMediaIds = allPhotos
        .filter((p) => p.stage !== 'after' && p.stage !== 'reopen')
        .slice(0, 8)
        .map((p, i) => getPhotoCloudMediaId(p, cleanObsId, 'before', i));
      const afterPhotoMediaIds = allPhotos
        .filter((p) => p.stage === 'after' || p.stage === 'reopen')
        .slice(0, 8)
        .map((p, i) => getPhotoCloudMediaId(p, cleanObsId, p.stage === 'reopen' ? 'reopen' : 'after', i));

      if (!existingRemoteRaw) {
        const nextRev = Math.max(1, Number(obs.revision || 1));
        const payload = buildFirestoreObsFields({
          uid,
          cleanObsId,
          obs,
          photoMediaIds,
          afterPhotoMediaIds,
          sourceDevice,
          nextRevision: nextRev,
          baseRevision: 0,
          clientOperationId: opId,
          isCreate: true,
        });
        obsWriteItems.push({
          cleanId: cleanObsId,
          rawId: obs.id,
          opId,
          obs,
          photoMediaIds,
          afterPhotoMediaIds,
          apply: (batch) => batch.set(doc(db, 'users', uid, 'observations', cleanObsId), payload),
        });
        const syncedObs = migrateObservationState({
          ...obs,
          syncStatus: 'synced',
          revision: nextRev,
          baseRevision: nextRev,
          state: {
            ...migrateObservationState(obs).state!,
            syncState: 'synced',
            revision: nextRev,
            baseRevision: nextRev,
            serverUpdatedAt: nowIso,
          },
        });
        pushedResolvedByCleanId.set(cleanObsId, syncedObs);
        pushedObservations += 1;
        succeededObsIds.add(obs.id);
        confirmedOpIds.add(opId);
        continue;
      }

      const existingHasRev = typeof existingRemoteRaw.revision === 'number' && Number.isInteger(existingRemoteRaw.revision);
      const remoteRev: number = existingHasRev ? Number(existingRemoteRaw.revision) : 1;
      const localBaseRev =
        typeof obs.baseRevision === 'number'
          ? obs.baseRevision
          : obs.state?.baseRevision ?? baseSnapshots[cleanObsId]?.revision ?? 0;

      // Conflict guard when remote has advanced ahead of client's baseRevision
      if (localBaseRev > 0 && localBaseRev < remoteRev && existingRemoteRaw.clientOperationId !== opId) {
        const remoteObs = hydrateRemoteObs(cleanObsId, existingRemoteRaw, obs);
        const res = detectObservationConflict(obs, remoteObs, baseSnapshots[cleanObsId]?.observation || null);
        if (res.kind === 'clean' && res.merged) {
          const mergedObs = migrateObservationState({
            ...res.merged.observation,
            revision: remoteRev + 1,
            baseRevision: remoteRev,
          });
          const mergedPhotos = Array.isArray(mergedObs.photos) ? mergedObs.photos : [];
          const mergedBefore = mergedPhotos
            .filter((p) => p.stage !== 'after' && p.stage !== 'reopen')
            .slice(0, 8)
            .map((p, i) => getPhotoCloudMediaId(p, cleanObsId, 'before', i));
          const mergedAfter = mergedPhotos
            .filter((p) => p.stage === 'after' || p.stage === 'reopen')
            .slice(0, 8)
            .map((p, i) => getPhotoCloudMediaId(p, cleanObsId, p.stage === 'reopen' ? 'reopen' : 'after', i));
          const repairMerged = needsCloudObsRepair(existingRemoteRaw, cleanObsId, uid);
          const payload = buildFirestoreObsFields({
            uid,
            cleanObsId,
            obs: mergedObs,
            photoMediaIds: mergedBefore,
            afterPhotoMediaIds: mergedAfter,
            sourceDevice,
            nextRevision: Math.min(1_000_000, remoteRev + 1),
            baseRevision: existingHasRev && remoteRev >= 1 ? remoteRev : 0,
            clientOperationId: opId,
            isCreate: repairMerged,
            existingRemote: existingRemoteRaw,
          });
          obsWriteItems.push({
            cleanId: cleanObsId,
            rawId: obs.id,
            opId,
            obs: mergedObs,
            photoMediaIds: mergedBefore,
            afterPhotoMediaIds: mergedAfter,
            apply: (batch) => {
              const ref = doc(db, 'users', uid, 'observations', cleanObsId);
              if (repairMerged) batch.set(ref, payload);
              else batch.update(ref, payload);
            },
          });
          const syncedMerged: Observation = {
            ...mergedObs,
            syncStatus: 'synced',
            revision: remoteRev + 1,
            baseRevision: remoteRev + 1,
            state: {
              ...mergedObs.state!,
              syncState: 'synced',
              revision: remoteRev + 1,
              baseRevision: remoteRev + 1,
              serverUpdatedAt: nowIso,
            },
          };
          pushedResolvedByCleanId.set(cleanObsId, syncedMerged);
          autoMergedCount += 1;
          pushedObservations += 1;
          succeededObsIds.add(obs.id);
          confirmedOpIds.add(opId);
        } else {
          conflictObsIdSet.add(cleanObsId);
          conflicts.push(res);
          localObsMap.set(cleanObsId, {
            ...obs,
            syncStatus: 'pending_sync',
            baseRevision: remoteRev,
            state: {
              ...migrateObservationState(obs).state!,
              syncState: 'conflict',
              baseRevision: remoteRev,
            },
          });
          await markSyncOperationsState([opId], 'conflict', 'Concurrent edit conflict in Firestore');
        }
        continue;
      }

      if (existingRemoteRaw.clientOperationId === opId && existingRemoteRaw.clientUpdatedAt === obs.updatedAt) {
        // Idempotent match — already stored
        const syncedObs = migrateObservationState({
          ...obs,
          syncStatus: 'synced',
          revision: remoteRev,
          baseRevision: remoteRev,
          state: {
            ...migrateObservationState(obs).state!,
            syncState: 'synced',
            revision: remoteRev,
            baseRevision: remoteRev,
            serverUpdatedAt: nowIso,
          },
        });
        pushedResolvedByCleanId.set(cleanObsId, syncedObs);
        succeededObsIds.add(obs.id);
        confirmedOpIds.add(opId);
        continue;
      }

      const repairObs = needsCloudObsRepair(existingRemoteRaw, cleanObsId, uid);
      const validRemoteRev = existingHasRev && remoteRev >= 1 && remoteRev < 1_000_000;
      const nextRev = validRemoteRev
        ? remoteRev + 1
        : Math.max(1, Math.min(1_000_000, Number(obs.revision || 1)));
      const baseRevForRule = validRemoteRev ? remoteRev : 0;
      const payload = buildFirestoreObsFields({
        uid,
        cleanObsId,
        obs,
        photoMediaIds,
        afterPhotoMediaIds,
        sourceDevice,
        nextRevision: nextRev,
        baseRevision: baseRevForRule,
        clientOperationId: opId,
        isCreate: repairObs,
        existingRemote: existingRemoteRaw,
      });
      obsWriteItems.push({
        cleanId: cleanObsId,
        rawId: obs.id,
        opId,
        obs,
        photoMediaIds,
        afterPhotoMediaIds,
        apply: (batch) => {
          const ref = doc(db, 'users', uid, 'observations', cleanObsId);
          if (repairObs) batch.set(ref, payload);
          else batch.update(ref, payload);
        },
      });
      const syncedObs = migrateObservationState({
        ...obs,
        syncStatus: 'synced',
        revision: nextRev,
        baseRevision: nextRev,
        state: {
          ...migrateObservationState(obs).state!,
          syncState: 'synced',
          revision: nextRev,
          baseRevision: nextRev,
          serverUpdatedAt: nowIso,
        },
      });
      pushedResolvedByCleanId.set(cleanObsId, syncedObs);
      pushedObservations += 1;
      succeededObsIds.add(obs.id);
      confirmedOpIds.add(opId);
    }

    // 4. Push & Delete dailyPhotos
    let pushedPhotos = 0;
    const obsMediaMap = new Map<string, string>();
    for (const obs of obsToPush) {
      const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
      (obs.photos || []).forEach((p, i) => {
        const src = p.annotatedUrl || p.markedUpUrl || p.originalUrl;
        const fp = computeImageFingerprint(src);
        if (fp) {
          const stage = p.stage === 'reopen' ? 'reopen' : p.stage === 'after' ? 'after' : 'before';
          obsMediaMap.set(fp, getPhotoCloudMediaId(p, cleanObsId, stage, i));
        }
      });
    }

    const dpWriteOps: Array<{ id: string; cleanId: string; isDelete?: boolean; apply: (batch: ReturnType<typeof writeBatch>) => void }> = [];
    for (const delDpId of pending.deletedDailyPhotoIds || []) {
      const cleanDelDp = sanitizeFirestoreId(delDpId, 'dp');
      if (remoteDpDocs.has(cleanDelDp)) {
        dpWriteOps.push({
          id: delDpId,
          cleanId: cleanDelDp,
          isDelete: true,
          apply: (batch) => batch.delete(doc(db, 'users', uid, 'dailyPhotos', cleanDelDp)),
        });
        remoteDpDocs.delete(cleanDelDp);
      }
      succeededDelDpIds.add(delDpId);
      delete ledger.dpVersions[cleanDelDp];
    }

    for (const dp of photosToPush) {
      const cleanDpId = sanitizeFirestoreId(dp.id, 'dp');
      const src = dp.annotatedUrl || dp.url || '';
      const fp = computeImageFingerprint(src);
      const mediaChunkId =
        (fp && obsMediaMap.get(fp)) ||
        (fp && ledger.mediaChunkByHash[fp]) ||
        getDailyPhotoCloudMediaId(dp);
      if (failedPhotoIds.has(mediaChunkId)) {
        deferredRetryObsIds.add(dp.id);
        continue;
      }
      const existingDpRaw = remoteDpDocs.get(cleanDpId);
      const mediaChunkChanged =
        Boolean(existingDpRaw) &&
        String(existingDpRaw?.mediaChunkId || '') !== sanitizeFirestoreId(mediaChunkId, 'dpc');
      if (mediaChunkChanged) {
        // firestore.rules allow update forbids altering mediaChunkId; recreate cleanly
        await deleteDoc(doc(db, 'users', uid, 'dailyPhotos', cleanDpId)).catch(() => {});
      }
      const isCreateOrRepair = !existingDpRaw || mediaChunkChanged || needsCloudDpRepair(existingDpRaw, cleanDpId, uid);
      const payload = buildFirestoreDailyPhotoFields({
        uid,
        cleanDpId,
        dp,
        mediaChunkId,
        isCreate: isCreateOrRepair,
        existingRemote: mediaChunkChanged ? undefined : existingDpRaw,
      });
      dpWriteOps.push({
        id: dp.id,
        cleanId: cleanDpId,
        apply: (batch) => {
          const dpRef = doc(db, 'users', uid, 'dailyPhotos', cleanDpId);
          if (isCreateOrRepair) batch.set(dpRef, payload);
          else batch.update(dpRef, payload);
        },
      });
      pushedPhotos += 1;
      succeededDpIds.add(dp.id);
      ledger.dpVersions[cleanDpId] = getDpVersionStamp(dp);
    }

    const commitTrackedOps = async (
      ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
      collectionPath: string
    ) => {
      if (ops.length === 0) return;
      try {
        await commitBatchedWrites(ops, 80);
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        // Refresh token + parent user anchor once in case users/{uid} was not yet ready, then retry per-chunk
        anchoredUserUids.delete(uid);
        await ensureUserAnchor(activeUser, sourceDevice, true);
        try {
          await commitBatchedWrites(ops, 40);
        } catch (retryErr) {
          if (isFirestoreQuotaError(retryErr)) throw retryErr;
          handleFirestoreError(retryErr, OperationType.WRITE, collectionPath);
        }
      }
    };

    if (obsWriteItems.length > 0) {
      let obsBatchSuccessCount = 0;
      let lastObsErr: unknown = null;
      let lastFailPath: string | null = null;
      let lastFailOp: OperationType = OperationType.WRITE;
      for (let i = 0; i < obsWriteItems.length; i += 20) {
        const chunk = obsWriteItems.slice(i, i + 20);
        try {
          await commitBatchedWrites(chunk.map((item) => item.apply), 20);
          obsBatchSuccessCount += chunk.length;
        } catch (chunkErr) {
          if (isFirestoreQuotaError(chunkErr)) throw chunkErr;
          // Refresh auth token & users/{uid} parent anchor once, then reconcile/retry each record individually
          anchoredUserUids.delete(uid);
          await ensureUserAnchor(activeUser, sourceDevice, true);
          for (const item of chunk) {
            try {
              await commitBatchedWrites([item.apply], 1);
              obsBatchSuccessCount += 1;
            } catch (singleErr) {
              if (isFirestoreQuotaError(singleErr)) throw singleErr;
              // Reconcile against live server doc (handles legacy ownerId-less docs or concurrent revision increments)
              let reconciled = false;
              if (!item.isDelete && item.obs && item.opId) {
                try {
                  const obsRef = doc(db, 'users', uid, 'observations', item.cleanId);
                  const liveSnap = await getDoc(obsRef);
                  const liveRaw = liveSnap.exists() ? (liveSnap.data() as FirestoreRecordDoc) : undefined;
                  const liveHasRev =
                    liveRaw && typeof liveRaw.revision === 'number' && Number.isInteger(liveRaw.revision);
                  const liveRev = liveHasRev ? Number(liveRaw!.revision) : 0;
                  const validLiveRev = liveHasRev && liveRev >= 1 && liveRev < 1_000_000;
                  const needRepair = !liveRaw || needsCloudObsRepair(liveRaw, item.cleanId, uid);
                  const nextRev = validLiveRev
                    ? liveRev + 1
                    : Math.max(1, Math.min(1_000_000, Number(item.obs.revision || 1)));
                  const baseRev = validLiveRev ? liveRev : 0;
                  const reconciledPayload = buildFirestoreObsFields({
                    uid,
                    cleanObsId: item.cleanId,
                    obs: item.obs,
                    photoMediaIds: item.photoMediaIds || [],
                    afterPhotoMediaIds: item.afterPhotoMediaIds || [],
                    sourceDevice,
                    nextRevision: nextRev,
                    baseRevision: baseRev,
                    clientOperationId: item.opId,
                    isCreate: needRepair,
                    existingRemote: liveRaw,
                  });
                  if (needRepair) {
                    await setDoc(obsRef, reconciledPayload);
                  } else {
                    await updateDoc(obsRef, reconciledPayload);
                  }
                  const updatedLocal = migrateObservationState({
                    ...item.obs,
                    syncStatus: 'synced',
                    revision: nextRev,
                    baseRevision: nextRev,
                    state: {
                      ...migrateObservationState(item.obs).state!,
                      syncState: 'synced',
                      revision: nextRev,
                      baseRevision: nextRev,
                      serverUpdatedAt: nowIso,
                    },
                  });
                  pushedResolvedByCleanId.set(item.cleanId, updatedLocal);
                  reconciled = true;
                  obsBatchSuccessCount += 1;
                } catch (reconcileErr) {
                  lastObsErr = reconcileErr;
                  lastFailPath = `users/${uid}/observations/${item.cleanId}`;
                  lastFailOp = OperationType.WRITE;
                }
              } else {
                lastObsErr = singleErr;
                lastFailPath = `users/${uid}/observations/${item.cleanId}`;
                lastFailOp = item.isDelete ? OperationType.DELETE : OperationType.WRITE;
              }
              if (!reconciled) {
                if (item.isDelete) {
                  succeededDelIds.delete(item.rawId);
                } else {
                  succeededObsIds.delete(item.rawId);
                  if (item.opId) {
                    confirmedOpIds.delete(item.opId);
                    deferredOpIds.add(item.opId);
                  }
                  deferredRetryObsIds.add(item.rawId);
                  pushedResolvedByCleanId.delete(item.cleanId);
                  pushedObservations = Math.max(0, pushedObservations - 1);
                  const baseLocal = localObsMap.get(item.cleanId) || item.obs;
                  if (baseLocal) {
                    const mig = migrateObservationState(baseLocal);
                    localObsMap.set(item.cleanId, {
                      ...mig,
                      syncStatus: 'pending_sync',
                      state: {
                        ...mig.state!,
                        syncState: 'failed',
                        lastSyncError: errorMessageOf(lastObsErr || singleErr, 'write failed'),
                      },
                    });
                  }
                }
                batchErrors.push(
                  `Observation ${item.cleanId}: ${errorMessageOf(lastObsErr || singleErr, 'write failed')}`
                );
              }
            }
          }
        }
      }
      if (obsBatchSuccessCount === 0 && lastObsErr) {
        handleFirestoreError(lastObsErr, lastFailOp, lastFailPath || `users/${uid}/observations`);
      }
    }

    if (dpWriteOps.length > 0) {
      try {
        await commitTrackedOps(
          dpWriteOps.map((d) => d.apply),
          `users/${uid}/dailyPhotos`
        );
      } catch (dpErr) {
        if (isFirestoreQuotaError(dpErr)) throw dpErr;
        // Fallback per photo so isolated dailyPhoto permission issue never blocks all observation syncing
        for (const item of dpWriteOps) {
          try {
            await commitBatchedWrites([item.apply], 1);
          } catch (singleErr) {
            if (item.isDelete) {
              succeededDelDpIds.delete(item.id);
            } else {
              succeededDpIds.delete(item.id);
              deferredRetryObsIds.add(item.id);
              delete ledger.dpVersions[item.cleanId];
            }
            batchErrors.push(`dailyPhoto ${item.cleanId}: ${errorMessageOf(singleErr, 'write failed')}`);
          }
        }
      }
    }

    // Apply pushed records & merge remote observations ONLY after write batch succeeds
    pushedResolvedByCleanId.forEach((syncedObs, cleanId) => {
      localObsMap.set(cleanId, syncedObs);
      baseSnapshots[cleanId] = observationToVersionedRecord(syncedObs);
      ledger.obsVersions[cleanId] = getObsVersionStamp(syncedObs);
    });

    let pulledObservations = 0;
    const remoteEntries = Array.from(remoteObsDocs.entries());
    onProgress?.({ phase: 'pull_obs', done: 0, total: Math.max(1, remoteEntries.length) });
    remoteEntries.forEach(([cleanId, r], idx) => {
      if (conflictObsIdSet.has(cleanId) || pushedResolvedByCleanId.has(cleanId)) {
        onProgress?.({ phase: 'pull_obs', done: idx + 1, total: Math.max(1, remoteEntries.length) });
        return;
      }
      const existingLocal = localObsMap.get(cleanId);
      const remoteObs = hydrateRemoteObs(cleanId, r, existingLocal);
      const remoteRev = remoteObs.revision ?? 1;
      const remoteUp = String(remoteObs.updatedAt || '');
      const localUp = String(existingLocal?.updatedAt || existingLocal?.createdAt || '');
      const hasLocalPending =
        Boolean(existingLocal) &&
        (existingLocal!.syncStatus === 'pending_sync' ||
          existingLocal!.state?.syncState === 'queued' ||
          existingLocal!.state?.syncState === 'failed');

      if (!existingLocal || (!hasLocalPending && (remoteRev > (existingLocal.revision ?? 0) || (remoteUp && remoteUp > localUp)))) {
        localObsMap.set(cleanId, remoteObs);
        baseSnapshots[cleanId] = observationToVersionedRecord(remoteObs);
        ledger.obsVersions[cleanId] = getObsVersionStamp(remoteObs);
        pulledObservations += 1;
      }
      onProgress?.({ phase: 'pull_obs', done: idx + 1, total: Math.max(1, remoteEntries.length) });
    });

    // 5. Merge remote dailyPhotos cleanly
    const deletedObsCleanSet = new Set(
      (pending.deletedObservationIds || []).map((id) => sanitizeFirestoreId(id, 'obs'))
    );
    const deletedDpCleanSet = new Set(
      (pending.deletedDailyPhotoIds || []).map((id) => sanitizeFirestoreId(id, 'dp'))
    );
    const localDpMap = new Map<string, DailyPhoto>();
    for (const p of preDedupedPhotos) {
      const cleanId = sanitizeFirestoreId(p.id, 'dp');
      const linkedClean = p.linkedObservationId ? sanitizeFirestoreId(p.linkedObservationId, 'obs') : '';
      const isDeletedViaObs =
        (linkedClean && deletedObsCleanSet.has(linkedClean)) ||
        Array.from(deletedObsCleanSet).some((delClean) => cleanId.startsWith(`dp-obs-${delClean}-`));
      if (deletedDpCleanSet.has(cleanId) || isDeletedViaObs) {
        continue;
      }
      localDpMap.set(cleanId, p);
    }

    const seenPulledChunks = new Set<string>();
    localDpMap.forEach((p) => {
      const fp = computeImageFingerprint(p.annotatedUrl || p.url);
      if (fp) seenPulledChunks.add(`${p.linkedObservationId || ''}|${fp}`);
    });

    let pulledPhotos = 0;
    const remoteDpEntries = Array.from(remoteDpDocs.entries());
    onProgress?.({ phase: 'pull_photos', done: 0, total: Math.max(1, remoteDpEntries.length) });

    remoteDpEntries.forEach(([cleanPhotoId, r], idx) => {
      if (deletedDpCleanSet.has(cleanPhotoId)) {
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
        return;
      }
      const linkedClean = r.linkedObservationId ? sanitizeFirestoreId(String(r.linkedObservationId), 'obs') : '';
      if (linkedClean && deletedObsCleanSet.has(linkedClean)) {
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
        return;
      }

      const mediaId = sanitizeFirestoreId(String(r.mediaChunkId || ''), 'dpc');
      const isAnnotatedChunk = mediaId !== stripAnnotatedChunkSuffix(mediaId);
      const mediaEntry = localMediaById.get(mediaId);
      const existingLocal = localDpMap.get(cleanPhotoId);

      if (existingLocal) {
        if (succeededDpIds.has(existingLocal.id)) {
          localDpMap.set(cleanPhotoId, { ...existingLocal, syncStatus: 'synced' });
        } else if (existingLocal.syncStatus !== 'pending_sync') {
          const nextZone = String(r.zone || existingLocal.zone || 'Piazza');
          const nextDisc = String(r.disciplineId || existingLocal.disciplineId || 'arch');
          const nextSub = r.subDiscipline ? String(r.subDiscipline) : existingLocal.subDiscipline;
          const nextModule = (r.targetModule as MobileTargetModule) || existingLocal.targetModule || 'snaglist';
          const nextCaption = r.caption !== undefined ? String(r.caption || '') : existingLocal.caption;
          const nextAnnUrl =
            isAnnotatedChunk && mediaEntry?.dataUrl ? mediaEntry.dataUrl : existingLocal.annotatedUrl;
          const metadataChanged =
            nextZone !== existingLocal.zone ||
            nextDisc !== existingLocal.disciplineId ||
            nextSub !== existingLocal.subDiscipline ||
            nextModule !== existingLocal.targetModule ||
            nextCaption !== existingLocal.caption ||
            nextAnnUrl !== existingLocal.annotatedUrl;
          if (metadataChanged) {
            const updatedLocal: DailyPhoto = {
              ...existingLocal,
              zone: nextZone,
              disciplineId: nextDisc,
              subDiscipline: nextSub,
              targetModule: nextModule,
              caption: nextCaption,
              annotatedUrl: nextAnnUrl,
              syncStatus: 'synced',
            };
            localDpMap.set(cleanPhotoId, updatedLocal);
            ledger.dpVersions[cleanPhotoId] = getDpVersionStamp(updatedLocal);
            pulledPhotos += 1;
          }
        }
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
        return;
      }

      if (!mediaEntry?.dataUrl) {
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
        return;
      }

      const fp = computeImageFingerprint(mediaEntry.dataUrl);
      const linkedKey = `${String(r.linkedObservationId || '')}|${fp}`;
      if (fp && seenPulledChunks.has(linkedKey)) {
        skippedDuplicates += 1;
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
        return;
      }
      if (fp) seenPulledChunks.add(linkedKey);

      const hydratedPhoto: DailyPhoto = {
        id: cleanPhotoId,
        url: mediaEntry.dataUrl,
        ...(isAnnotatedChunk ? { annotatedUrl: mediaEntry.dataUrl } : {}),
        date: String(r.date || new Date().toISOString().slice(0, 10)),
        time: String(r.time || '09:00'),
        zone: String(r.zone || 'Piazza'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : undefined,
        targetModule: (r.targetModule as MobileTargetModule) || 'snaglist',
        caption: String(r.caption || mediaEntry.caption || ''),
        source: (r.source as DailyPhoto['source']) || 'site_camera',
        linkedObservationId: r.linkedObservationId ? String(r.linkedObservationId) : undefined,
        keywords: ['cloud-sync', 'firestore', `target:${String(r.targetModule || 'snaglist')}`],
        updatedAt: nowIso,
        syncStatus: 'synced',
      };
      localDpMap.set(cleanPhotoId, hydratedPhoto);
      ledger.dpVersions[cleanPhotoId] = getDpVersionStamp(hydratedPhoto);
      pulledPhotos += 1;
      onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpEntries.length) });
    });

    const mergedObservations = Array.from(localObsMap.values()).sort((a, b) =>
      String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
    );

    const synthResult = synthesizeGalleryEntriesFromObservations(mergedObservations, localDpMap, mode);
    skippedDuplicates += synthResult.skippedDuplicates;

    const { unique: mergedDailyPhotos, removedCount: postDupRemoved } = deduplicateDailyPhotos(
      Array.from(localDpMap.values())
    );
    skippedDuplicates += postDupRemoved;

    ledger.lastDeltaSyncAt = nowIso;
    for (const o of mergedObservations) {
      if (o.syncStatus === 'synced') {
        ledger.obsVersions[sanitizeFirestoreId(o.id, 'obs')] = getObsVersionStamp(o);
      }
    }

    return {
      mode,
      pushedObservations,
      pushedPhotos,
      pulledObservations,
      pulledPhotos,
      skippedDuplicates,
      autoMergedCount,
      conflicts,
      batchReport: {
        succeededIds: Array.from(succeededObsIds),
        conflictedIds: Array.from(conflictObsIdSet),
        deferredRetryIds: Array.from(deferredRetryObsIds),
        failedPhotoIds: Array.from(failedPhotoIds),
        errors: batchErrors.slice(0, 20),
      },
      mergedObservations,
      mergedDailyPhotos,
      syncedAt: nowIso,
    };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      const qErr = formatFirestoreQuotaError();
      throw new Error(qErr.messageAr);
    }
    throw err;
  }
}

function synthesizeGalleryEntriesFromObservations(
  mergedObservations: Observation[],
  localDpMap: Map<string, DailyPhoto>,
  _mode: 'delta' | 'full'
): { skippedDuplicates: number } {
  let skippedDuplicates = 0;
  const existingGalleryVals = Array.from(localDpMap.values());
  const galleryByObsAndSub = new Set<string>();
  const galleryByFpAndObs = new Set<string>();

  for (const dp of existingGalleryVals) {
    if (dp.linkedObservationId) {
      const fp = computeImageFingerprint(dp.annotatedUrl || dp.url);
      const origFp = computeImageFingerprint(dp.url);
      if (fp) galleryByFpAndObs.add(`${dp.linkedObservationId}|${fp}`);
      if (origFp) galleryByFpAndObs.add(`${dp.linkedObservationId}|${origFp}`);
      if (dp.id.startsWith('dp-obs-')) {
        galleryByObsAndSub.add(dp.id);
      }
    }
  }

  for (const obs of mergedObservations) {
    if (!Array.isArray(obs.photos) || obs.photos.length === 0) continue;
    if (obs.sourceDevice !== 'mobile_field' && obs.syncStatus !== 'synced') continue;

    obs.photos.forEach((ph, idx) => {
      const url = ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl;
      if (!url) return;
      const synthId = sanitizeFirestoreId(`dp-obs-${obs.id}-${ph.id || idx}`, 'dp');
      const fp = computeImageFingerprint(url);
      const origFp = computeImageFingerprint(ph.originalUrl);

      const alreadyInGallery =
        localDpMap.has(synthId) ||
        galleryByObsAndSub.has(synthId) ||
        (fp && galleryByFpAndObs.has(`${obs.id}|${fp}`)) ||
        (origFp && galleryByFpAndObs.has(`${obs.id}|${origFp}`)) ||
        existingGalleryVals.some(
          (dp) =>
            dp.id === synthId ||
            (dp.linkedObservationId === obs.id &&
              (dp.id.endsWith(`-${ph.id}`) || dp.url === url || dp.annotatedUrl === url))
        );

      if (alreadyInGallery) {
        skippedDuplicates += 1;
        return;
      }

      const upStr = String(ph.uploadedAt || obs.updatedAt || '');
      const timeMatch = upStr.match(/(\d{2}:\d{2})/);
      const obsTarget = obs.targetModule || 'snaglist';
      const newEntry: DailyPhoto = {
        id: synthId,
        url: ph.originalUrl || url,
        annotatedUrl: ph.annotatedUrl || ph.markedUpUrl,
        date: String(obs.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 10),
        time: timeMatch ? timeMatch[1] : '09:00',
        zone: obs.locationZone || 'Piazza',
        disciplineId: obs.disciplineId,
        subDiscipline: obs.subDiscipline,
        targetModule: obsTarget,
        caption: ph.caption || `${obs.serialNumber} — ${obs.title}`,
        source: 'site_camera',
        linkedObservationId: obs.id,
        linkedSerialNumber: obs.serialNumber,
        keywords: ['mobile-field', 'cloud-sync', obs.serialNumber, `target:${obsTarget}`],
        updatedAt: obs.updatedAt || new Date().toISOString(),
        syncStatus: 'synced',
      };
      localDpMap.set(synthId, newEntry);
      existingGalleryVals.push(newEntry);
      if (fp) galleryByFpAndObs.add(`${obs.id}|${fp}`);
      if (origFp) galleryByFpAndObs.add(`${obs.id}|${origFp}`);
    });
  }

  return { skippedDuplicates };
}

/**
 * Bounded pull from Firestore on sync so observations and daily photos created on Desktop Offline ZIP
 * (`localhost:4173`, which syncs directly to Firestore) also flow seamlessly into Cloud SQL on both delta & full sync.
 */
async function pullFirestoreOnlyObsIntoSqlMap(params: {
  user: User;
  uid: string;
  localObsMap: Map<string, Observation>;
  localDpMap: Map<string, DailyPhoto>;
  remoteDeletedSet: Set<string>;
  remoteDeletedDpSet: Set<string>;
  localMediaById: Map<string, { dataUrl: string; caption?: string }>;
  knownMediaIds: Set<string>;
  uploadedCache: Set<string>;
  baseSnapshots: Record<string, VersionedObservationRecord>;
}): Promise<{ pulledFromFirestore: number; pulledDpFromFirestore: number }> {
  const {
    user,
    uid,
    localObsMap,
    localDpMap,
    remoteDeletedSet,
    remoteDeletedDpSet,
    localMediaById,
    knownMediaIds,
    uploadedCache,
    baseSnapshots,
  } = params;
  let pulledFromFirestore = 0;
  let pulledDpFromFirestore = 0;
  try {
    const [fsSnap, fsDpSnap] = await Promise.all([
      Promise.race([
        getDocs(query(collection(db, 'users', uid, 'observations'), where('ownerId', '==', uid))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500)),
      ]),
      Promise.race([
        getDocs(query(collection(db, 'users', uid, 'dailyPhotos'), where('ownerId', '==', uid))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500)),
      ]),
    ]);
    if (!fsSnap && !fsDpSnap) return { pulledFromFirestore: 0, pulledDpFromFirestore: 0 };

    const missingDocs: Array<{ cleanId: string; data: FirestoreRecordDoc }> = [];
    const missingDpDocs: Array<{ cleanId: string; data: FirestoreRecordDoc }> = [];
    const neededMedia = new Set<string>();

    if (fsSnap) {
      fsSnap.forEach((d) => {
        const cleanId = sanitizeFirestoreId(d.id, 'obs');
        if (remoteDeletedSet.has(cleanId)) return;
        const r = d.data() as FirestoreRecordDoc;
        const existing = localObsMap.get(cleanId);
        const fsRev = Number(r.revision || 1);
        const localRev = Number(existing?.revision || 0);
        const fsUp = String(r.clientUpdatedAt || '');
        const localUp = String(existing?.updatedAt || existing?.createdAt || '');
        if (!existing || (!pendingStatusIsLocal(existing) && (fsRev > localRev || (fsUp && fsUp > localUp)))) {
          missingDocs.push({ cleanId, data: r });
          const beforeIds = Array.isArray(r.photoMediaIds) ? (r.photoMediaIds as string[]) : [];
          const afterIds = Array.isArray(r.afterPhotoMediaIds) ? (r.afterPhotoMediaIds as string[]) : [];
          [...beforeIds, ...afterIds].forEach((mid) => {
            const cleanMid = sanitizeFirestoreId(mid, 'media');
            if (cleanMid && !localMediaById.has(cleanMid)) neededMedia.add(cleanMid);
          });
        }
      });
    }

    if (fsDpSnap) {
      fsDpSnap.forEach((d) => {
        const cleanId = sanitizeFirestoreId(d.id, 'dp');
        if (remoteDeletedDpSet.has(cleanId)) return;
        const r = d.data() as FirestoreRecordDoc;
        const linkedClean = r.linkedObservationId ? sanitizeFirestoreId(String(r.linkedObservationId), 'obs') : '';
        if (linkedClean && remoteDeletedSet.has(linkedClean)) return;
        const existing = localDpMap.get(cleanId);
        if (existing && existing.syncStatus === 'pending_sync') return;
        const mid = sanitizeFirestoreId(String(r.mediaChunkId || ''), 'dpc');
        const isAnn = mid !== stripAnnotatedChunkSuffix(mid);
        const needsNew = !existing;
        const needsUpdate =
          Boolean(existing) &&
          (String(r.caption || '') !== String(existing?.caption || '') ||
            String(r.zone || 'Piazza') !== String(existing?.zone || 'Piazza') ||
            String(r.disciplineId || 'arch') !== String(existing?.disciplineId || 'arch') ||
            String(r.targetModule || 'snaglist') !== String(existing?.targetModule || 'snaglist') ||
            (isAnn && !localMediaById.has(mid)));
        if (needsNew || needsUpdate) {
          missingDpDocs.push({ cleanId, data: r });
          if (mid && !localMediaById.has(mid)) neededMedia.add(mid);
        }
      });
    }

    if (missingDocs.length === 0 && missingDpDocs.length === 0) {
      return { pulledFromFirestore: 0, pulledDpFromFirestore: 0 };
    }

    const mediaForSql: IncomingMediaItem[] = [];
    await runWithConcurrency(Array.from(neededMedia), 6, async (mid) => {
      try {
        const snap = await Promise.race([
          getDoc(doc(db, 'users', uid, 'mediaChunks', mid)),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
        if (snap && snap.exists()) {
          const data = snap.data();
          if (typeof data?.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
            localMediaById.set(mid, {
              dataUrl: data.dataUrl,
              caption: typeof data.caption === 'string' ? data.caption : undefined,
            });
            uploadedCache.add(`${uid}:${mid}`);
            mediaForSql.push({
              id: mid,
              mimeType: data.mimeType === 'image/png' || data.mimeType === 'image/webp' ? data.mimeType : 'image/jpeg',
              fingerprint: computeImageFingerprint(data.dataUrl),
              caption: typeof data.caption === 'string' ? truncateUtf8Bytes(data.caption, 480) : undefined,
              dataUrl: data.dataUrl,
            });
          }
        }
      } catch {
        // Non-fatal chunk miss
      }
    });

    const obsForSql: SqlObservationPayload[] = [];
    for (const { cleanId, data: r } of missingDocs) {
      const existing = localObsMap.get(cleanId);
      const beforeIds: string[] = Array.isArray(r.photoMediaIds) ? r.photoMediaIds : [];
      const afterIds: string[] = Array.isArray(r.afterPhotoMediaIds) ? r.afterPhotoMediaIds : [];
      const metasById = new Map<string, StoredPhotoMeta>();
      const photosMeta: StoredPhotoMeta[] = [];
      const registerMeta = (mids: string[], stage: 'before' | 'after') => {
        for (const rawMid of mids) {
          const mid = sanitizeFirestoreId(rawMid, 'media');
          const m = localMediaById.get(mid);
          const pm: StoredPhotoMeta = { id: mid, mediaId: mid, caption: m?.caption || '', stage };
          photosMeta.push(pm);
          metasById.set(mid, pm);
        }
      };
      registerMeta(beforeIds, 'before');
      registerMeta(afterIds, 'after');

      const hydratedPhotos = hydrateRemotePhotosFromMediaIds({
        beforeIds,
        afterIds,
        existingPhotos: existing?.photos,
        localMediaById,
        fallbackTimestamp: String(r.clientUpdatedAt || new Date().toISOString().slice(0, 16)),
        metasById,
      });

      const fsRev = Math.max(1, Number(r.revision || 1));
      const rebuiltBase = migrateObservationState({
        ...(existing || {}),
        id: existing?.id || cleanId,
        serialNumber: String(r.serialNumber || 'GEM-001'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : existing?.subDiscipline,
        targetModule: (r.targetModule as MobileTargetModule) || existing?.targetModule || 'snaglist',
        title: String(r.title || 'ملاحظة ميدانية'),
        description: String(r.description || ''),
        locationZone: String(r.locationZone || 'Piazza'),
        drawingReference: r.drawingReference ? String(r.drawingReference) : existing?.drawingReference,
        pin: {
          x: typeof r.pinX === 'number' ? r.pinX : 50,
          y: typeof r.pinY === 'number' ? r.pinY : 50,
        },
        status: (r.status || 'open') as ObservationStatus,
        priority: (r.priority || 'medium') as ObservationPriority,
        contractor: r.contractor ? String(r.contractor) : existing?.contractor,
        assignedTo: r.assignedTo ? String(r.assignedTo) : existing?.assignedTo,
        dueDate: r.dueDate ? String(r.dueDate) : existing?.dueDate,
        reviewStage:
          r.reviewStage && VALID_REVIEW_STAGES.includes(r.reviewStage as ObservationReviewStage)
            ? (r.reviewStage as ObservationReviewStage)
            : existing?.reviewStage,
        gpsCoords: sanitizeGpsCoords(r.gpsCoords as Observation['gpsCoords']) || existing?.gpsCoords,
        customFields: sanitizeCustomFields(r.customFields) || existing?.customFields,
        inspectorName: r.inspectorName ? String(r.inspectorName) : existing?.inspectorName,
        photos: hydratedPhotos,
        closedAt: r.closedAt ? String(r.closedAt) : existing?.closedAt,
        createdAt: String(r.clientCreatedAt || existing?.createdAt || new Date().toISOString().slice(0, 10)),
        updatedAt: String(r.clientUpdatedAt || new Date().toISOString()),
        sourceDevice: (r.sourceDevice as Observation['sourceDevice']) || 'desktop_pc',
        syncStatus: 'synced',
        revision: fsRev,
        baseRevision: fsRev,
        clientOperationId: r.clientOperationId ? String(r.clientOperationId) : createClientOperationId('fs-bridge'),
      });
      const rebuilt: Observation = {
        ...rebuiltBase,
        state: {
          ...rebuiltBase.state!,
          workState: (r.workState as WorkState) || rebuiltBase.state!.workState,
          approvalState: (r.approvalState as ApprovalState) || rebuiltBase.state!.approvalState,
          syncState: 'synced',
          revision: fsRev,
          baseRevision: fsRev,
        },
      };
      localObsMap.set(cleanId, rebuilt);
      baseSnapshots[cleanId] = observationToVersionedRecord(rebuilt);
      pulledFromFirestore += 1;

      obsForSql.push({
        id: cleanId,
        serialNumber: rebuilt.serialNumber,
        disciplineId: rebuilt.disciplineId,
        subDiscipline: rebuilt.subDiscipline,
        targetModule: rebuilt.targetModule || 'snaglist',
        title: rebuilt.title,
        description: rebuilt.description,
        locationZone: rebuilt.locationZone,
        drawingReference: rebuilt.drawingReference,
        pin: rebuilt.pin,
        status: rebuilt.status,
        priority: rebuilt.priority || 'medium',
        contractor: rebuilt.contractor,
        assignedTo: rebuilt.assignedTo,
        dueDate: rebuilt.dueDate,
        reviewStage: rebuilt.reviewStage,
        inspectorName: rebuilt.inspectorName,
        sourceDevice: rebuilt.sourceDevice || 'desktop_pc',
        photosMeta,
        annotationShape: rebuilt.annotationShape || null,
        extraShapes: rebuilt.extraShapes || null,
        closedAt: rebuilt.closedAt,
        createdAt: rebuilt.createdAt,
        updatedAt: rebuilt.updatedAt || new Date().toISOString(),
        clientOperationId: rebuilt.clientOperationId || createClientOperationId('fs-bridge'),
        baseRevision: existing ? Number(existing.revision || 0) : 0,
        revision: Math.max(fsRev, Number(existing?.revision || 0) + 1),
        workState: rebuilt.state?.workState,
        syncState: 'synced',
        approvalState: rebuilt.state?.approvalState,
        customFields: rebuilt.customFields,
      });
    }

    const dpForSql: SqlDailyPhotoPayload[] = [];
    for (const { cleanId, data: r } of missingDpDocs) {
      const existing = localDpMap.get(cleanId);
      const mediaId = sanitizeFirestoreId(String(r.mediaChunkId || ''), 'dpc');
      const isAnnotatedChunk = mediaId !== stripAnnotatedChunkSuffix(mediaId);
      const mediaEntry = localMediaById.get(mediaId);
      const fallbackUrl = existing?.url || mediaEntry?.dataUrl || '';
      if (!fallbackUrl) continue;

      const updatedDp: DailyPhoto = {
        id: existing?.id || cleanId,
        url: fallbackUrl,
        ...(isAnnotatedChunk && mediaEntry?.dataUrl
          ? { annotatedUrl: mediaEntry.dataUrl }
          : existing?.annotatedUrl
            ? { annotatedUrl: existing.annotatedUrl }
            : {}),
        date: String(r.date || existing?.date || new Date().toISOString().slice(0, 10)),
        time: String(r.time || existing?.time || '09:00'),
        zone: String(r.zone || existing?.zone || 'Piazza'),
        disciplineId: String(r.disciplineId || existing?.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : existing?.subDiscipline,
        targetModule: (r.targetModule as MobileTargetModule) || existing?.targetModule || 'snaglist',
        caption: String(r.caption ?? existing?.caption ?? mediaEntry?.caption ?? ''),
        source: (r.source as DailyPhoto['source']) || existing?.source || 'site_camera',
        linkedObservationId: r.linkedObservationId
          ? String(r.linkedObservationId)
          : existing?.linkedObservationId,
        linkedSerialNumber: existing?.linkedSerialNumber,
        keywords: existing?.keywords || ['cloud-sync', 'firestore', `target:${String(r.targetModule || 'snaglist')}`],
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
      };
      localDpMap.set(cleanId, updatedDp);
      pulledDpFromFirestore += 1;

      dpForSql.push({
        id: cleanId,
        date: updatedDp.date,
        time: updatedDp.time,
        zone: updatedDp.zone,
        disciplineId: updatedDp.disciplineId || 'arch',
        subDiscipline: updatedDp.subDiscipline,
        targetModule: updatedDp.targetModule || 'snaglist',
        caption: updatedDp.caption || '',
        source: updatedDp.source,
        mediaId,
        linkedObservationId: updatedDp.linkedObservationId,
        linkedSerialNumber: updatedDp.linkedSerialNumber,
        keywords: updatedDp.keywords || [],
        updatedAt: updatedDp.updatedAt || new Date().toISOString(),
      });
    }

    if (obsForSql.length > 0 || dpForSql.length > 0 || mediaForSql.length > 0) {
      for (let mIdx = 0; mIdx < mediaForSql.length; mIdx += 12) {
        const mediaChunk = mediaForSql.slice(mIdx, mIdx + 12);
        await sqlFetch(
          '/api/sql/sync',
          {
            method: 'POST',
            body: JSON.stringify({
              deletedObservationIds: [],
              deletedDailyPhotoIds: [],
              mediaAssets: mediaChunk,
              observations: [],
              dailyPhotos: [],
              knownMediaIds: Array.from(knownMediaIds),
            }),
          },
          user
        );
      }
      for (let oIdx = 0; oIdx < Math.max(obsForSql.length, 1); oIdx += 80) {
        const obsChunk = obsForSql.slice(oIdx, oIdx + 80);
        const dpChunk = oIdx === 0 ? dpForSql.slice(0, 120) : [];
        if (obsChunk.length === 0 && dpChunk.length === 0) break;
        await sqlFetch(
          '/api/sql/sync',
          {
            method: 'POST',
            body: JSON.stringify({
              deletedObservationIds: [],
              deletedDailyPhotoIds: [],
              mediaAssets: [],
              observations: obsChunk,
              dailyPhotos: dpChunk,
              knownMediaIds: Array.from(knownMediaIds),
            }),
          },
          user
        );
      }
    }
  } catch {
    // Non-fatal Firestore bridge miss
  }
  return { pulledFromFirestore, pulledDpFromFirestore };
}

function pendingStatusIsLocal(obs?: Observation | null): boolean {
  if (!obs) return false;
  return (
    obs.syncStatus === 'pending_sync' ||
    obs.state?.syncState === 'queued' ||
    obs.state?.syncState === 'failed' ||
    obs.state?.syncState === 'conflict'
  );
}

/**
 * Non-blocking best-effort mirror from Cloud SQL delta to Firestore so Desktop ZIP (`localhost:4173`)
 * stays synchronized with Preview / Mobile PWA records cleanly.
 */
async function mirrorSqlDeltaToFirestore(params: {
  user: User;
  uid: string;
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web';
  obsToMirror: Observation[];
  dpToMirror: DailyPhoto[];
  mediaToUpload: IncomingMediaItem[];
  deletedObsIds: string[];
  deletedDpIds?: string[];
  uploadedCache: Set<string>;
}): Promise<void> {
  const { user, uid, sourceDevice, obsToMirror, dpToMirror, mediaToUpload, deletedObsIds, deletedDpIds = [], uploadedCache } = params;
  if (
    obsToMirror.length === 0 &&
    dpToMirror.length === 0 &&
    mediaToUpload.length === 0 &&
    deletedObsIds.length === 0 &&
    deletedDpIds.length === 0
  ) {
    return;
  }
  try {
    await ensureUserAnchor(user, sourceDevice);
    const mediaOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    await runWithConcurrency(mediaToUpload, 4, async (m) => {
      const cid = sanitizeFirestoreId(m.id, 'media');
      if (!m.dataUrl || m.dataUrl.length < 10 || m.dataUrl.length > 650_000) return;
      const chunkRef = doc(db, 'users', uid, 'mediaChunks', cid);
      const snap = await getDoc(chunkRef);
      if (snap.exists()) {
        uploadedCache.add(`${uid}:${cid}`);
        return;
      }
      mediaOps.push((batch) => {
        batch.set(chunkRef, {
          id: cid,
          ownerId: uid,
          mimeType: m.mimeType === 'image/png' || m.mimeType === 'image/webp' ? m.mimeType : 'image/jpeg',
          caption: truncateUtf8Bytes(m.caption || '', 500),
          dataUrl: m.dataUrl,
          createdAt: serverTimestamp(),
        });
      });
    });
    if (mediaOps.length > 0) {
      await commitBatchedWrites(mediaOps, 8);
    }

    const obsSnap = await getDocs(
      query(collection(db, 'users', uid, 'observations'), where('ownerId', '==', uid))
    );
    const existingObs = new Map<string, FirestoreRecordDoc>();
    obsSnap.forEach((d) => existingObs.set(sanitizeFirestoreId(d.id, 'obs'), d.data() as FirestoreRecordDoc));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const delId of deletedObsIds) {
      const cleanDel = sanitizeFirestoreId(delId, 'obs');
      if (existingObs.has(cleanDel)) {
        ops.push((batch) => batch.delete(doc(db, 'users', uid, 'observations', cleanDel)));
      }
    }

    for (const obs of obsToMirror) {
      const cleanId = sanitizeFirestoreId(obs.id, 'obs');
      const existing = existingObs.get(cleanId);
      const allPhotos = Array.isArray(obs.photos) ? obs.photos : [];
      const photoMediaIds = allPhotos
        .filter((p) => p.stage !== 'after' && p.stage !== 'reopen')
        .slice(0, 8)
        .map((p, i) => getPhotoCloudMediaId(p, cleanId, 'before', i));
      const afterPhotoMediaIds = allPhotos
        .filter((p) => p.stage === 'after' || p.stage === 'reopen')
        .slice(0, 8)
        .map((p, i) => getPhotoCloudMediaId(p, cleanId, p.stage === 'reopen' ? 'reopen' : 'after', i));
      const repairObs = needsCloudObsRepair(existing, cleanId, uid);
      const existingHasRev = existing && typeof existing.revision === 'number' && Number.isInteger(existing.revision);
      const existingRev = existingHasRev ? Number(existing!.revision) : 0;
      const validExistingRev = existingHasRev && existingRev >= 1 && existingRev < 1_000_000;
      const nextRev = validExistingRev
        ? existingRev + 1
        : Math.max(1, Math.min(1_000_000, Number(obs.revision || 1)));

      const payload = buildFirestoreObsFields({
        uid,
        cleanObsId: cleanId,
        obs,
        photoMediaIds,
        afterPhotoMediaIds,
        sourceDevice,
        nextRevision: nextRev,
        baseRevision: validExistingRev ? existingRev : 0,
        clientOperationId: obs.clientOperationId || createClientOperationId('mirror'),
        isCreate: repairObs,
        existingRemote: existing,
      });

      if (repairObs) {
        ops.push((batch) => batch.set(doc(db, 'users', uid, 'observations', cleanId), payload));
      } else {
        ops.push((batch) => batch.update(doc(db, 'users', uid, 'observations', cleanId), payload));
      }
    }

    if (dpToMirror.length > 0 || deletedDpIds.length > 0) {
      const dpSnap = await getDocs(
        query(collection(db, 'users', uid, 'dailyPhotos'), where('ownerId', '==', uid))
      );
      const existingDps = new Map<string, FirestoreRecordDoc>();
      dpSnap.forEach((d) => existingDps.set(sanitizeFirestoreId(d.id, 'dp'), d.data() as FirestoreRecordDoc));
      for (const delDpId of deletedDpIds) {
        const cleanDelDp = sanitizeFirestoreId(delDpId, 'dp');
        if (existingDps.has(cleanDelDp)) {
          ops.push((batch) => batch.delete(doc(db, 'users', uid, 'dailyPhotos', cleanDelDp)));
        }
      }
      for (const dp of dpToMirror) {
        const cleanDpId = sanitizeFirestoreId(dp.id, 'dp');
        const chunkId = getDailyPhotoCloudMediaId(dp);
        const existingDpRaw = existingDps.get(cleanDpId);
        const mediaChunkChanged =
          Boolean(existingDpRaw) &&
          String(existingDpRaw?.mediaChunkId || '') !== sanitizeFirestoreId(chunkId, 'dpc');
        if (mediaChunkChanged) {
          await deleteDoc(doc(db, 'users', uid, 'dailyPhotos', cleanDpId)).catch(() => {});
        }
        const isCreateOrRepair = !existingDpRaw || mediaChunkChanged || needsCloudDpRepair(existingDpRaw, cleanDpId, uid);
        const payload = buildFirestoreDailyPhotoFields({
          uid,
          cleanDpId,
          dp,
          mediaChunkId: chunkId,
          isCreate: isCreateOrRepair,
          existingRemote: mediaChunkChanged ? undefined : existingDpRaw,
        });
        if (isCreateOrRepair) {
          ops.push((batch) => batch.set(doc(db, 'users', uid, 'dailyPhotos', cleanDpId), payload));
        } else {
          ops.push((batch) => batch.update(doc(db, 'users', uid, 'dailyPhotos', cleanDpId), payload));
        }
      }
    }

    if (ops.length > 0) {
      try {
        await commitBatchedWrites(ops, 40);
      } catch {
        // Fallback per-item so one stale revision never blocks other mirrored docs
        anchoredUserUids.delete(uid);
        await ensureUserAnchor(user, sourceDevice, true).catch(() => {});
        for (const op of ops) {
          await commitBatchedWrites([op], 1).catch(() => {});
        }
      }
    }
  } catch (mirrorErr) {
    console.warn('Firestore cross-bridge mirror skipped:', mirrorErr);
  }
}

export async function syncAllWithCloud(
  user: User,
  localObservations: Observation[],
  localDailyPhotos: DailyPhoto[],
  pushAllUserItemsOrOpts:
    | boolean
    | { mode?: 'delta' | 'full'; pushAllUserItems?: boolean; isManualSync?: boolean } = false,
  onProgress?: (info: SyncProgressInfo) => void
): Promise<SyncResultSummary> {
  clearQuotaCooldown();

  const isManualSync =
    typeof pushAllUserItemsOrOpts === 'object' ? Boolean(pushAllUserItemsOrOpts.isManualSync) : false;
  if (isManualSync) {
    resetSqlBackendProbe();
    anchoredUserUids.clear();
  }

  const mode: 'delta' | 'full' =
    typeof pushAllUserItemsOrOpts === 'object'
      ? pushAllUserItemsOrOpts.mode || (pushAllUserItemsOrOpts.pushAllUserItems ? 'full' : 'delta')
      : pushAllUserItemsOrOpts
      ? 'full'
      : 'delta';
  const pushAllUserItems = mode === 'full';
  const activeUser = auth.currentUser?.uid === user.uid ? auth.currentUser : user;
  const uid = sanitizeFirestoreId(activeUser.uid, 'user');
  const sourceDevice = detectDeviceSource();

  onProgress?.({ phase: 'auth', done: 0, total: 1 });
  await activeUser.getIdToken(isManualSync);
  onProgress?.({ phase: 'auth', done: 1, total: 1 });

  const [pending, cachedChunkArr, ledgerRaw, baseSnapshots, mediaMetadataCacheRaw, sqlReachable] =
    await Promise.all([
      loadPendingSyncQueue(),
      idbGet<string[]>(UPLOADED_CHUNKS_IDB_KEY),
      idbGet<CloudSyncLedger>(V6_STORE_KEYS.CLOUD_SYNCED_MAP),
      loadBaseSnapshots(),
      idbGet<Record<string, MediaMetadataCacheEntry>>(V6_STORE_KEYS.MEDIA_METADATA_CACHE),
      isSqlBackendReachable(),
    ]);

  const ledger: CloudSyncLedger = {
    obsVersions: ledgerRaw?.obsVersions ? { ...ledgerRaw.obsVersions } : {},
    dpVersions: ledgerRaw?.dpVersions ? { ...ledgerRaw.dpVersions } : {},
    mediaChunkByHash: ledgerRaw?.mediaChunkByHash ? { ...ledgerRaw.mediaChunkByHash } : {},
    ignoredDpIds: ledgerRaw?.ignoredDpIds ? { ...ledgerRaw.ignoredDpIds } : {},
    lastDeltaSyncAt: ledgerRaw?.lastDeltaSyncAt,
  };
  const mediaMetadataCache: Record<string, MediaMetadataCacheEntry> =
    mediaMetadataCacheRaw && typeof mediaMetadataCacheRaw === 'object'
      ? { ...mediaMetadataCacheRaw }
      : {};
  const workingBaseSnapshots: Record<string, VersionedObservationRecord> = { ...baseSnapshots };

  const migratedObservations = localObservations.map((o) => migrateObservationState(o));
  const uploadedCache = new Set<string>(Array.isArray(cachedChunkArr) ? cachedChunkArr : []);
  const { unique: preDedupedPhotos, removedCount: localDupRemoved } = deduplicateDailyPhotos(localDailyPhotos);
  let skippedDuplicates = localDupRemoved;
  let autoMergedCount = 0;
  const conflicts: ConflictResult<VersionedObservationRecord>[] = [];

  const succeededObsIds = new Set<string>();
  const succeededDpIds = new Set<string>();
  const succeededDelIds = new Set<string>();
  const succeededDelDpIds = new Set<string>();
  const confirmedOpIds = new Set<string>();
  const pushedOpIds: string[] = [];
  const pushedObsOpByCleanId = new Map<string, string>();
  const pushedObsByCleanId = new Map<string, Observation>();
  const deferredRetryObsIds = new Set<string>();
  const failedPhotoIds = new Set<string>();
  const deferredOpIds = new Set<string>();
  const batchErrors: string[] = [];
  const mediaIdsByCleanObsId = new Map<string, string[]>();
  const obsCleanToRawId = new Map<string, string>();
  const dpCleanToRawId = new Map<string, string>();
  const dpMediaIdByCleanDpId = new Map<string, string>();
  const pendingFpForMediaId = new Map<
    string,
    { fp: string; mimeType: string; thumbnailUrl?: string; storagePath?: string; downloadUrl?: string }
  >();

  // Local media lookup so remote backends never resend photos this device already holds
  const localMediaById = new Map<string, { dataUrl: string; caption?: string }>();
  const knownMediaIds = new Set<string>();
  for (const obs of migratedObservations) {
    const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
    (obs.photos || []).forEach((p, idx) => {
      const stage = p.stage === 'reopen' ? 'reopen' : p.stage === 'after' ? 'after' : 'before';
      const cleanMid = sanitizeFirestoreId(p.id, 'media');
      const cloudMid = getPhotoCloudMediaId(p, cleanObsId, stage, idx);
      const src = p.annotatedUrl || p.markedUpUrl || p.originalUrl;
      if (src && src.startsWith('data:image/')) {
        if (cleanMid) {
          localMediaById.set(cleanMid, { dataUrl: src, caption: p.caption });
          knownMediaIds.add(cleanMid);
        }
        if (cloudMid) {
          localMediaById.set(cloudMid, { dataUrl: src, caption: p.caption });
          knownMediaIds.add(cloudMid);
        }
      }
    });
  }
  for (const dp of preDedupedPhotos) {
    const cleanDpId = sanitizeFirestoreId(dp.id, 'dp');
    const chunkId = sanitizeFirestoreId(`dp-chunk-${cleanDpId}`, 'dpc');
    const cloudDpChunkId = getDailyPhotoCloudMediaId(dp);
    const src = dp.annotatedUrl || dp.url;
    if (src && src.startsWith('data:image/')) {
      localMediaById.set(chunkId, { dataUrl: src, caption: dp.caption });
      localMediaById.set(cloudDpChunkId, { dataUrl: src, caption: dp.caption });
      knownMediaIds.add(chunkId);
      knownMediaIds.add(cloudDpChunkId);
      knownMediaIds.add(cleanDpId);
    }
  }

  try {
    // 1. Identify observations to push (prioritizing explicit pending + mobile_field items first)
    const pendingObsIdSet = new Set(pending.observationIds);
    const obsToPush = migratedObservations
      .filter((o) => {
        const cleanId = sanitizeFirestoreId(o.id, 'obs');
        const stamp = getObsVersionStamp(o);
        const knownVersion = ledger.obsVersions[cleanId];
        const changedSinceLedger = knownVersion !== stamp;
        const syncState = o.state?.syncState;
        if (syncState === 'conflict') return false;
        if (
          pendingObsIdSet.has(o.id) ||
          o.syncStatus === 'pending_sync' ||
          syncState === 'queued' ||
          syncState === 'failed' ||
          syncState === 'local_only'
        ) {
          return true;
        }
        if (pushAllUserItems && (o.syncStatus !== 'synced' || changedSinceLedger)) return true;
        if ((knownVersion && changedSinceLedger) || (changedSinceLedger && o.sourceDevice === 'mobile_field')) return true;
        return false;
      })
      .sort((a, b) => {
        const aExplicit = pendingObsIdSet.has(a.id) || a.syncStatus === 'pending_sync' ? 0 : 1;
        const bExplicit = pendingObsIdSet.has(b.id) || b.syncStatus === 'pending_sync' ? 0 : 1;
        if (aExplicit !== bExplicit) return aExplicit - bExplicit;
        const aMobile = a.sourceDevice === 'mobile_field' ? 0 : 1;
        const bMobile = b.sourceDevice === 'mobile_field' ? 0 : 1;
        if (aMobile !== bMobile) return aMobile - bMobile;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });

    const mediaToUploadMap = new Map<string, IncomingMediaItem>();
    const uploadedObsPhotoChunkMap = new Map<string, string>();
    const obsPayloads: SqlObservationPayload[] = [];

    onProgress?.({ phase: 'push_obs', done: 0, total: obsToPush.length });
    let preparedObsCount = 0;

    await runWithConcurrency(obsToPush, 4, async (obs) => {
      const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
      obsCleanToRawId.set(cleanObsId, obs.id);
      const allPhotos = Array.isArray(obs.photos) ? obs.photos : [];
      const beforePhotos = allPhotos.filter((p) => p.stage !== 'after' && p.stage !== 'reopen').slice(0, 12);
      const afterPhotos = allPhotos.filter((p) => p.stage === 'after').slice(0, 12);
      const reopenPhotos = allPhotos.filter((p) => p.stage === 'reopen').slice(0, 12);
      const photosMeta: StoredPhotoMeta[] = [];
      const obsMediaList: string[] = [];

      const preparePhotoMeta = async (p: PhotoAnnotation, idx: number, stage: 'before' | 'after' | 'reopen') => {
        const src = p.annotatedUrl || p.markedUpUrl || p.originalUrl;
        if (!src) return;
        const cid = getPhotoCloudMediaId(p, cleanObsId, stage, idx);
        obsMediaList.push(cid);

        if (!src.startsWith('data:image/')) {
          const safeUrl = sanitizeSafePhotoUrl(src);
          if (!safeUrl) return;
          photosMeta.push({
            id: cid,
            mediaId: cid,
            url: safeUrl,
            caption: p.caption ? truncateUtf8Bytes(p.caption, 380) : undefined,
            stage,
            uploadedAt: p.uploadedAt,
          });
          return;
        }

        const cacheKey = `${uid}:${cid}`;
        const fp = computeImageFingerprint(src);
        knownMediaIds.add(cid);
        if (fp) uploadedObsPhotoChunkMap.set(fp, cid);

        // Generate fast lightweight thumbnail locally if missing; only probe Firebase Storage for oversized images
        if (!p.thumbnailUrl) {
          const thumb = await buildThumbnailDataUrl(src);
          if (thumb) p.thumbnailUrl = thumb;
        }

        if (src.length > MAX_CLOUD_DATAURL_CHARS && !p.storagePath && !uploadedCache.has(`${cacheKey}:storage`)) {
          try {
            const progRes = await uploadObservationPhotoProgressive({
              projectId: obs.drawingReference || 'gem-default',
              observationId: cleanObsId,
              photo: p,
              caption: p.caption || obs.title || '',
            });
            if (progRes.uploaded && progRes.metadata) {
              p.storagePath = progRes.metadata.storagePath;
              p.downloadUrl = progRes.metadata.downloadUrl;
              p.thumbnailUrl = progRes.metadata.thumbnailDataUrl;
              p.checksum = progRes.metadata.checksum;
              p.sizeBytes = progRes.metadata.sizeBytes;
              p.width = progRes.metadata.width;
              p.height = progRes.metadata.height;
              uploadedCache.add(`${cacheKey}:storage`);
              mediaMetadataCache[cacheKey] = {
                mediaId: cid,
                checksum: progRes.metadata.checksum || fp || cid,
                mimeType: 'image/jpeg',
                thumbnailUrl: progRes.metadata.thumbnailDataUrl,
                storagePath: progRes.metadata.storagePath,
                downloadUrl: progRes.metadata.downloadUrl,
                uploadedAt: new Date().toISOString(),
              };
            } else if (progRes.updatedPhoto.thumbnailUrl) {
              p.thumbnailUrl = progRes.updatedPhoto.thumbnailUrl;
            }
          } catch {
            // Retain local DataURL cleanly
          }
        }

        if (!uploadedCache.has(cacheKey) && !mediaToUploadMap.has(cid)) {
          const prepared = await prepareImageForCloud(src);
          if (!prepared) {
            failedPhotoIds.add(cid);
            deferredRetryObsIds.add(obs.id);
            batchErrors.push(`Observation ${obs.serialNumber || obs.id}: failed preparing photo ${cid}`);
            return;
          }
          mediaToUploadMap.set(cid, {
            id: cid,
            mimeType: prepared.mimeType,
            fingerprint: fp,
            caption: truncateUtf8Bytes(p.caption || obs.title || '', 480),
            dataUrl: prepared.dataUrl,
          });
          pendingFpForMediaId.set(cid, {
            fp,
            mimeType: prepared.mimeType,
            thumbnailUrl: p.thumbnailUrl,
            storagePath: p.storagePath,
            downloadUrl: p.downloadUrl,
          });
        }
        photosMeta.push({
          id: cid,
          mediaId: cid,
          caption: p.caption ? truncateUtf8Bytes(p.caption, 380) : undefined,
          stage,
          uploadedAt: p.uploadedAt,
        });
      };

      for (let i = 0; i < beforePhotos.length; i++) {
        await preparePhotoMeta(beforePhotos[i], i, 'before');
      }
      for (let i = 0; i < afterPhotos.length; i++) {
        await preparePhotoMeta(afterPhotos[i], i, 'after');
      }
      for (let i = 0; i < reopenPhotos.length; i++) {
        await preparePhotoMeta(reopenPhotos[i], i, 'reopen');
      }
      mediaIdsByCleanObsId.set(cleanObsId, obsMediaList);

      const baseSnapshotRev = workingBaseSnapshots[cleanObsId]?.revision;
      const snapshotOpId =
        workingBaseSnapshots[cleanObsId]?.observation?.clientOperationId ||
        workingBaseSnapshots[cleanObsId]?.observation?.state?.clientOperationId;
      const baseRevision =
        typeof obs.baseRevision === 'number'
          ? obs.baseRevision
          : obs.state?.baseRevision ?? baseSnapshotRev ?? 0;
      const revision = Math.max(baseRevision + 1, typeof obs.revision === 'number' ? obs.revision : 1);
      const candidateOpId = obs.clientOperationId || obs.state?.clientOperationId;
      const clientOperationId =
        candidateOpId && candidateOpId !== snapshotOpId ? candidateOpId : createClientOperationId('obs');
      pushedOpIds.push(clientOperationId);
      pushedObsOpByCleanId.set(cleanObsId, clientOperationId);
      pushedObsByCleanId.set(cleanObsId, obs);

      if (deferredRetryObsIds.has(obs.id)) {
        deferredOpIds.add(clientOperationId);
      }

      await upsertSyncOperation({
        id: clientOperationId,
        clientOperationId,
        entityType: 'observation',
        entityId: obs.id,
        operation: baseRevision === 0 ? 'create' : 'update',
        baseRevision,
        payload: { serialNumber: obs.serialNumber, title: obs.title },
        createdAt: obs.updatedAt || new Date().toISOString(),
        attempts: 1,
        state: 'inflight',
      });

      if (!deferredRetryObsIds.has(obs.id)) {
        obsPayloads.push({
          id: cleanObsId,
          serialNumber: obs.serialNumber || 'GEM-001',
          disciplineId: obs.disciplineId || 'arch',
          subDiscipline: obs.subDiscipline,
          targetModule: obs.targetModule || 'snaglist',
          title: obs.title || 'ملاحظة موقع',
          description: obs.description || '',
          locationZone: obs.locationZone || 'Piazza',
          drawingReference: obs.drawingReference,
          pin: obs.pin || { x: 50, y: 50 },
          status: obs.status || 'open',
          priority: obs.priority || 'medium',
          contractor: obs.contractor,
          assignedTo: obs.assignedTo,
          dueDate: obs.dueDate,
          reviewStage: obs.reviewStage,
          inspectorName: obs.inspectorName,
          sourceDevice: obs.sourceDevice || sourceDevice,
          photosMeta,
          annotationShape: obs.annotationShape || null,
          extraShapes: obs.extraShapes || null,
          closedAt: obs.closedAt,
          createdAt: obs.createdAt || new Date().toISOString().slice(0, 10),
          updatedAt: obs.updatedAt || new Date().toISOString(),
          clientOperationId,
          baseRevision,
          revision,
          workState: obs.state?.workState,
          syncState: 'inflight',
          approvalState: obs.state?.approvalState,
          customFields: obs.customFields,
        });
      }

      preparedObsCount += 1;
      onProgress?.({ phase: 'push_obs', done: preparedObsCount, total: obsToPush.length });
    });

    // 2. Identify daily photos to push
    const seenUploadFp = new Set<string>(Object.keys(ledger.mediaChunkByHash));
    const photosToPush = preDedupedPhotos.filter((p) => {
      const src = p.annotatedUrl || p.url || '';
      if (!src.startsWith('data:image/')) return false;
      const cleanId = sanitizeFirestoreId(p.id, 'dp');
      const stamp = getDpVersionStamp(p);
      const isExplicitPending = pending.dailyPhotoIds.includes(p.id) || p.syncStatus === 'pending_sync';
      if (isExplicitPending) return true;
      if (!pushAllUserItems) return p.syncStatus !== 'synced';
      if (ledger.dpVersions[cleanId] === stamp && p.syncStatus === 'synced') return false;
      const fp = computeImageFingerprint(src);
      if (fp && seenUploadFp.has(`${p.linkedObservationId || ''}|${fp}`) && ledger.dpVersions[cleanId]) {
        skippedDuplicates += 1;
        return false;
      }
      return p.syncStatus !== 'synced' || ledger.dpVersions[cleanId] !== stamp;
    });

    const dpPayloads: SqlDailyPhotoPayload[] = [];
    onProgress?.({ phase: 'push_photos', done: 0, total: photosToPush.length });
    let preparedDpCount = 0;

    await runWithConcurrency(photosToPush, 4, async (dp) => {
      const src = dp.annotatedUrl || dp.url || '';
      const cleanId = sanitizeFirestoreId(dp.id, 'dp');
      dpCleanToRawId.set(cleanId, dp.id);
      const fp = computeImageFingerprint(src);
      const reuseMediaId =
        (fp ? uploadedObsPhotoChunkMap.get(fp) : undefined) ||
        (fp ? ledger.mediaChunkByHash[fp] : undefined);
      const mediaId = reuseMediaId || getDailyPhotoCloudMediaId(dp);
      const cacheKey = `${uid}:${mediaId}`;
      knownMediaIds.add(mediaId);
      dpMediaIdByCleanDpId.set(cleanId, mediaId);

      if (!uploadedCache.has(cacheKey) && !mediaToUploadMap.has(mediaId)) {
        const prepared = await prepareImageForCloud(src);
        if (!prepared) {
          failedPhotoIds.add(mediaId);
          deferredRetryObsIds.add(dp.id);
          batchErrors.push(`Daily photo ${dp.id}: failed preparing image ${mediaId}`);
          preparedDpCount += 1;
          onProgress?.({ phase: 'push_photos', done: preparedDpCount, total: photosToPush.length });
          return;
        }
        mediaToUploadMap.set(mediaId, {
          id: mediaId,
          mimeType: prepared.mimeType,
          fingerprint: fp,
          caption: truncateUtf8Bytes(dp.caption || '', 480),
          dataUrl: prepared.dataUrl,
        });
        pendingFpForMediaId.set(mediaId, {
          fp,
          mimeType: prepared.mimeType,
        });
      }

      if (!failedPhotoIds.has(mediaId)) {
        dpPayloads.push({
          id: cleanId,
          date: dp.date || new Date().toISOString().slice(0, 10),
          time: dp.time || '09:00',
          zone: dp.zone || 'Piazza',
          disciplineId: dp.disciplineId || 'arch',
          subDiscipline: dp.subDiscipline,
          targetModule: dp.targetModule || 'snaglist',
          caption: dp.caption || '',
          source: dp.source || 'site_camera',
          mediaId,
          linkedObservationId: dp.linkedObservationId,
          linkedSerialNumber: dp.linkedSerialNumber,
          keywords: dp.keywords || [],
          updatedAt: dp.updatedAt || new Date().toISOString(),
        });
      }

      preparedDpCount += 1;
      onProgress?.({ phase: 'push_photos', done: preparedDpCount, total: photosToPush.length });
    });

    const allMediaToUpload = Array.from(mediaToUploadMap.values());

    // Direct Firestore Path when running on Desktop Offline EXE/ZIP or Static PWA
    if (!sqlReachable) {
      return await syncAllViaFirestore({
        user,
        uid,
        mode,
        sourceDevice,
        migratedObservations,
        preDedupedPhotos,
        obsToPush,
        photosToPush,
        pending,
        allMediaToUpload,
        uploadedCache,
        mediaMetadataCache,
        pendingFpForMediaId,
        mediaIdsByCleanObsId,
        localMediaById,
        ledger,
        baseSnapshots: workingBaseSnapshots,
        pushedOpIds,
        pushedObsOpByCleanId,
        pushedObsByCleanId,
        succeededObsIds,
        succeededDpIds,
        succeededDelIds,
        succeededDelDpIds,
        confirmedOpIds,
        deferredRetryObsIds,
        failedPhotoIds,
        deferredOpIds,
        batchErrors,
        skippedDuplicatesStart: skippedDuplicates,
        onProgress,
      });
    }

    // Primary Express + Cloud SQL Path (with transparent Firestore fallback if backend fails/times out)
    const confirmSqlMediaBatch = (batch: IncomingMediaItem[]) => {
      const committedAt = new Date().toISOString();
      for (const m of batch) {
        const cacheKey = `${uid}:${m.id}`;
        uploadedCache.add(cacheKey);
        const metaInfo = pendingFpForMediaId.get(m.id);
        const fpVal = metaInfo?.fp || m.fingerprint;
        if (fpVal) {
          ledger.mediaChunkByHash[fpVal] = m.id;
        }
        mediaMetadataCache[cacheKey] = {
          mediaId: m.id,
          checksum: fpVal || m.id,
          mimeType: metaInfo?.mimeType || m.mimeType || 'image/jpeg',
          thumbnailUrl: metaInfo?.thumbnailUrl,
          storagePath: metaInfo?.storagePath,
          downloadUrl: metaInfo?.downloadUrl,
          uploadedAt: committedAt,
        };
      }
    };

    let syncRes: {
      ok: boolean;
      pushedObservations: number;
      pushedPhotos: number;
      remoteObservations: SqlObservationRow[];
      remoteDailyPhotos: SqlDailyPhotoRow[];
      deletedObservationIds?: string[];
      conflictObsIds?: string[];
      remoteDeletedObsIds?: string[];
      appliedOperationIds?: string[];
      serverRevisions?: Record<string, number>;
      missingMedia: Array<{ id: string; dataUrl: string; caption: string | null; mimeType: string }>;
      syncedAt: string;
    };

    try {
      let finalMediaBatch: IncomingMediaItem[] = allMediaToUpload;
      if (allMediaToUpload.length > 6) {
        const preBatchesCount = allMediaToUpload.length - 5;
        for (let i = 0; i < preBatchesCount; i += 6) {
          const batch = allMediaToUpload.slice(i, Math.min(i + 6, preBatchesCount));
          try {
            await sqlFetch(
              '/api/sql/sync',
              {
                method: 'POST',
                body: JSON.stringify({
                  deletedObservationIds: [],
                  mediaAssets: batch,
                  observations: [],
                  dailyPhotos: [],
                  knownMediaIds: Array.from(knownMediaIds),
                }),
              },
              user,
              0
            );
            confirmSqlMediaBatch(batch);
          } catch (batchErr: unknown) {
            if (isSqlUnavailableError(batchErr)) {
              throw batchErr;
            }
            const errMsg = errorMessageOf(batchErr, 'Media batch upload failed');
            batchErrors.push(errMsg);
            for (const m of batch) {
              failedPhotoIds.add(m.id);
            }
          }
        }
        finalMediaBatch = allMediaToUpload.slice(preBatchesCount);
      }

      if (failedPhotoIds.size > 0) {
        for (const [cleanObsId, mids] of mediaIdsByCleanObsId.entries()) {
          if (mids.some((mid) => failedPhotoIds.has(mid))) {
            const rawId = obsCleanToRawId.get(cleanObsId);
            if (rawId) deferredRetryObsIds.add(rawId);
            const opId = pushedObsOpByCleanId.get(cleanObsId);
            if (opId) deferredOpIds.add(opId);
          }
        }
        for (const [cleanDpId, mid] of dpMediaIdByCleanDpId.entries()) {
          if (failedPhotoIds.has(mid)) {
            const rawDpId = dpCleanToRawId.get(cleanDpId);
            if (rawDpId) deferredRetryObsIds.add(rawDpId);
          }
        }
      }

      const filteredObsPayloads = obsPayloads.filter((o) => {
        const rawId = obsCleanToRawId.get(o.id);
        return !rawId || !deferredRetryObsIds.has(rawId);
      });
      const filteredDpPayloads = dpPayloads.filter((dp) => {
        const rawId = dpCleanToRawId.get(dp.id);
        return (!rawId || !deferredRetryObsIds.has(rawId)) && !failedPhotoIds.has(dp.mediaId);
      });

      onProgress?.({ phase: 'pull_obs', done: 0, total: 1 });
      syncRes = await sqlFetch(
        '/api/sql/sync',
        {
          method: 'POST',
          body: JSON.stringify({
            deletedObservationIds: pending.deletedObservationIds,
            mediaAssets: finalMediaBatch,
            observations: filteredObsPayloads,
            dailyPhotos: filteredDpPayloads,
            knownMediaIds: Array.from(knownMediaIds),
          }),
        },
        user,
        0
      );
      confirmSqlMediaBatch(finalMediaBatch);
    } catch (sqlErr) {
      if (isSqlUnavailableError(sqlErr)) {
        return await syncAllViaFirestore({
          user,
          uid,
          mode,
          sourceDevice,
          migratedObservations,
          preDedupedPhotos,
          obsToPush,
          photosToPush,
          pending,
          allMediaToUpload,
          uploadedCache,
          mediaMetadataCache,
          pendingFpForMediaId,
          mediaIdsByCleanObsId,
          localMediaById,
          ledger,
          baseSnapshots: workingBaseSnapshots,
          pushedOpIds,
          pushedObsOpByCleanId,
          pushedObsByCleanId,
          succeededObsIds,
          succeededDpIds,
          succeededDelIds,
          succeededDelDpIds,
          confirmedOpIds,
          deferredRetryObsIds,
          failedPhotoIds,
          deferredOpIds,
          batchErrors,
          skippedDuplicatesStart: skippedDuplicates,
          onProgress,
        });
      }
      throw sqlErr;
    }

    const conflictObsIdSet = new Set(
      (syncRes.conflictObsIds || []).map((id) => sanitizeFirestoreId(id, 'obs'))
    );
    const remoteDeletedConflictSet = new Set(
      (syncRes.remoteDeletedObsIds || []).map((id) => sanitizeFirestoreId(id, 'obs'))
    );
    const appliedOpIdSet = new Set(syncRes.appliedOperationIds || []);

    pending.deletedObservationIds.forEach((id) => {
      succeededDelIds.add(id);
      const cleanDel = sanitizeFirestoreId(id, 'obs');
      delete ledger.obsVersions[cleanDel];
      delete workingBaseSnapshots[cleanDel];
    });
    obsToPush.forEach((o) => {
      const cleanId = sanitizeFirestoreId(o.id, 'obs');
      if (
        conflictObsIdSet.has(cleanId) ||
        remoteDeletedConflictSet.has(cleanId) ||
        deferredRetryObsIds.has(o.id)
      ) {
        return;
      }
      const opId = pushedObsOpByCleanId.get(cleanId);
      if (opId && !deferredOpIds.has(opId)) confirmedOpIds.add(opId);
      succeededObsIds.add(o.id);
      ledger.obsVersions[cleanId] = getObsVersionStamp(o);
    });
    appliedOpIdSet.forEach((opId) => {
      if (!deferredOpIds.has(opId)) confirmedOpIds.add(opId);
    });
    photosToPush.forEach((dp) => {
      if (deferredRetryObsIds.has(dp.id)) return;
      succeededDpIds.add(dp.id);
      ledger.dpVersions[sanitizeFirestoreId(dp.id, 'dp')] = getDpVersionStamp(dp);
    });

    for (const m of syncRes.missingMedia || []) {
      localMediaById.set(m.id, { dataUrl: m.dataUrl, caption: m.caption || undefined });
      uploadedCache.add(`${uid}:${m.id}`);
    }

    // 5. Merge remote observations with 3-way conflict detection & photo hydration
    const localObsMap = new Map<string, Observation>();
    const remoteDeletedSet = new Set((syncRes.deletedObservationIds || []).map((id) => sanitizeFirestoreId(id, 'obs')));
    const nowIso = syncRes.syncedAt || new Date().toISOString();

    for (const o of migratedObservations) {
      const cleanId = sanitizeFirestoreId(o.id, 'obs');
      if (remoteDeletedSet.has(cleanId) && o.syncStatus === 'synced') {
        delete workingBaseSnapshots[cleanId];
        continue;
      }
      if (remoteDeletedConflictSet.has(cleanId) || (remoteDeletedSet.has(cleanId) && o.syncStatus === 'pending_sync')) {
        const res = detectObservationConflict(o, null, workingBaseSnapshots[cleanId]?.observation || null);
        conflicts.push(res);
        const conflictObs: Observation = {
          ...o,
          syncStatus: 'pending_sync',
          state: {
            ...o.state!,
            syncState: 'conflict',
          },
        };
        localObsMap.set(cleanId, conflictObs);
        const opId = pushedObsOpByCleanId.get(cleanId);
        if (opId) await markSyncOperationsState([opId], 'conflict', 'Deleted remotely while edited locally');
        continue;
      }
      if (deferredRetryObsIds.has(o.id)) {
        const deferredObs: Observation = {
          ...o,
          syncStatus: 'pending_sync',
          state: {
            ...o.state!,
            syncState: 'failed',
            lastSyncError: 'Media chunk upload failed — retained locally for retry',
          },
        };
        localObsMap.set(cleanId, deferredObs);
        continue;
      }
      localObsMap.set(cleanId, o);
    }

    let pulledObservations = 0;
    const remoteObsRows: SqlObservationRow[] = Array.isArray(syncRes.remoteObservations)
      ? syncRes.remoteObservations
      : [];
    onProgress?.({ phase: 'pull_obs', done: 0, total: Math.max(1, remoteObsRows.length) });

    for (let idx = 0; idx < remoteObsRows.length; idx++) {
      const r = remoteObsRows[idx];
      const cleanId = sanitizeFirestoreId(r.id, 'obs');
      const existingLocal = localObsMap.get(cleanId);
      const remoteRev = Number(r.revision || syncRes.serverRevisions?.[cleanId] || 1);
      const remoteUp = String(r.clientUpdatedAt || '');
      const localUp = String(existingLocal?.updatedAt || existingLocal?.createdAt || '');
      const serverUpIso =
        typeof r.serverUpdatedAtMs === 'number' && Number.isFinite(r.serverUpdatedAtMs)
          ? new Date(r.serverUpdatedAtMs).toISOString()
          : remoteUp || nowIso;

      const metas: StoredPhotoMeta[] = Array.isArray(r.photosMeta) ? r.photosMeta : [];
      const metasById = new Map<string, StoredPhotoMeta>();
      const beforeIds: string[] = [];
      const afterIds: string[] = [];
      for (const pm of metas) {
        const mid = sanitizeFirestoreId(pm.mediaId || pm.id, 'media');
        if (!mid) continue;
        metasById.set(mid, pm);
        if (pm.stage === 'after' || pm.stage === 'reopen') afterIds.push(mid);
        else beforeIds.push(mid);
      }
      const hydratedPhotos = hydrateRemotePhotosFromMediaIds({
        beforeIds,
        afterIds,
        existingPhotos: existingLocal?.photos,
        localMediaById,
        fallbackTimestamp: String(r.clientUpdatedAt || new Date().toISOString().slice(0, 16)),
        metasById,
      });

      const remoteObsBase = migrateObservationState({
        ...(existingLocal || {}),
        id: existingLocal?.id || cleanId,
        serialNumber: String(r.serialNumber || 'GEM-001'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : existingLocal?.subDiscipline,
        targetModule: r.targetModule || existingLocal?.targetModule || 'snaglist',
        title: String(r.title || 'ملاحظة ميدانية'),
        description: String(r.description || ''),
        locationZone: String(r.locationZone || 'Piazza'),
        drawingReference: r.drawingReference ? String(r.drawingReference) : existingLocal?.drawingReference,
        pin: {
          x: typeof r.pinX === 'number' ? r.pinX : 50,
          y: typeof r.pinY === 'number' ? r.pinY : 50,
        },
        annotationShape: (r.pinShape as PinAnnotationShape | null) || existingLocal?.annotationShape,
        extraShapes: Array.isArray(r.extraShapes)
          ? (r.extraShapes as PinAnnotationShape[])
          : existingLocal?.extraShapes,
        status: (r.status || 'open') as ObservationStatus,
        priority: (r.priority || 'medium') as ObservationPriority,
        contractor: r.contractor ? String(r.contractor) : existingLocal?.contractor,
        assignedTo: r.assignedTo ? String(r.assignedTo) : existingLocal?.assignedTo,
        dueDate: r.dueDate ? String(r.dueDate) : existingLocal?.dueDate,
        reviewStage: r.reviewStage || existingLocal?.reviewStage,
        customFields: sanitizeCustomFields(r.customFields) || existingLocal?.customFields,
        inspectorName: r.inspectorName ? String(r.inspectorName) : existingLocal?.inspectorName,
        photos: hydratedPhotos,
        closedAt: r.closedAt ? String(r.closedAt) : existingLocal?.closedAt,
        createdAt: String(r.clientCreatedAt || existingLocal?.createdAt || new Date().toISOString().slice(0, 10)),
        updatedAt: String(r.clientUpdatedAt || new Date().toISOString()),
        sourceDevice: r.sourceDevice || 'mobile_field',
        syncStatus: 'synced',
        revision: remoteRev,
        baseRevision: remoteRev,
        clientOperationId: r.clientOperationId || existingLocal?.clientOperationId,
      });

      const remoteObs: Observation = {
        ...remoteObsBase,
        state: {
          ...remoteObsBase.state!,
          workState: (r.workState as WorkState) || remoteObsBase.state!.workState,
          approvalState: (r.approvalState as ApprovalState) || remoteObsBase.state!.approvalState,
          syncState: 'synced',
          revision: remoteRev,
          baseRevision: remoteRev,
          serverUpdatedAt: serverUpIso,
        },
      };

      const wasPushed =
        pushedObsByCleanId.has(cleanId) && !(existingLocal && deferredRetryObsIds.has(existingLocal.id));
      const isServerConflict = conflictObsIdSet.has(cleanId);
      const hasLocalPendingChanges =
        Boolean(existingLocal) &&
        (existingLocal!.syncStatus === 'pending_sync' ||
          existingLocal!.state?.syncState === 'queued' ||
          existingLocal!.state?.syncState === 'failed' ||
          deferredRetryObsIds.has(existingLocal!.id));

      if (isServerConflict && existingLocal) {
        const baseObs = workingBaseSnapshots[cleanId]?.observation || null;
        const result = detectObservationConflict(existingLocal, remoteObs, baseObs);
        if (result.kind === 'clean' && result.merged) {
          const mergedObs: Observation = {
            ...result.merged.observation,
            syncStatus: 'pending_sync',
            revision: remoteRev + 1,
            baseRevision: remoteRev,
            state: {
              ...migrateObservationState(result.merged.observation).state!,
              syncState: 'queued',
              revision: remoteRev + 1,
              baseRevision: remoteRev,
            },
          };
          localObsMap.set(cleanId, mergedObs);
          workingBaseSnapshots[cleanId] = observationToVersionedRecord(remoteObs);
          autoMergedCount += 1;
        } else if (result.kind === 'conflict') {
          conflicts.push(result);
          localObsMap.set(cleanId, {
            ...existingLocal,
            syncStatus: 'pending_sync',
            baseRevision: remoteRev,
            state: {
              ...migrateObservationState(existingLocal).state!,
              syncState: 'conflict',
              baseRevision: remoteRev,
            },
          });
          const opId = pushedObsOpByCleanId.get(cleanId);
          if (opId) await markSyncOperationsState([opId], 'conflict', 'Concurrent field edit conflict');
        }
      } else if (wasPushed && existingLocal && !isServerConflict) {
        const syncedLocal: Observation = {
          ...existingLocal,
          syncStatus: 'synced',
          revision: remoteRev,
          baseRevision: remoteRev,
          state: {
            ...migrateObservationState(existingLocal).state!,
            syncState: 'synced',
            revision: remoteRev,
            baseRevision: remoteRev,
            serverUpdatedAt: serverUpIso,
          },
        };
        localObsMap.set(cleanId, syncedLocal);
        workingBaseSnapshots[cleanId] = observationToVersionedRecord(syncedLocal);
      } else if (
        !existingLocal ||
        (!hasLocalPendingChanges && (remoteRev > (existingLocal.revision ?? 0) || (remoteUp && remoteUp > localUp)))
      ) {
        localObsMap.set(cleanId, remoteObs);
        workingBaseSnapshots[cleanId] = observationToVersionedRecord(remoteObs);
        pulledObservations += 1;
      }

      onProgress?.({ phase: 'pull_obs', done: idx + 1, total: Math.max(1, remoteObsRows.length) });
    }

    // 6. Merge remote daily photos cleanly with duplicate protection
    const deletedDpCleanSet = new Set(
      (pending.deletedDailyPhotoIds || []).map((id) => sanitizeFirestoreId(id, 'dp'))
    );
    const allDeletedObsCleanSet = new Set<string>([
      ...remoteDeletedSet,
      ...(pending.deletedObservationIds || []).map((id) => sanitizeFirestoreId(id, 'obs')),
    ]);
    const localDpMap = new Map<string, DailyPhoto>();
    for (const p of preDedupedPhotos) {
      const cleanId = sanitizeFirestoreId(p.id, 'dp');
      const linkedClean = p.linkedObservationId ? sanitizeFirestoreId(p.linkedObservationId, 'obs') : '';
      const isDeletedViaObs =
        (linkedClean && allDeletedObsCleanSet.has(linkedClean)) ||
        Array.from(allDeletedObsCleanSet).some((delClean) => cleanId.startsWith(`dp-obs-${delClean}-`));
      if (deletedDpCleanSet.has(cleanId) || isDeletedViaObs) {
        continue;
      }
      localDpMap.set(cleanId, p);
    }

    const seenPulledChunks = new Set<string>();
    localDpMap.forEach((p) => {
      const fp = computeImageFingerprint(p.annotatedUrl || p.url);
      if (fp) seenPulledChunks.add(`${p.linkedObservationId || ''}|${fp}`);
    });

    let pulledPhotos = 0;
    const remoteDpRows: SqlDailyPhotoRow[] = Array.isArray(syncRes.remoteDailyPhotos)
      ? syncRes.remoteDailyPhotos
      : [];
    onProgress?.({ phase: 'pull_photos', done: 0, total: Math.max(1, remoteDpRows.length) });

    remoteDpRows.forEach((r, idx) => {
      const cleanPhotoId = sanitizeFirestoreId(r.id, 'dp');
      if (deletedDpCleanSet.has(cleanPhotoId)) {
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpRows.length) });
        return;
      }
      const mediaId = sanitizeFirestoreId(r.mediaId || '', 'dpc');
      const isAnnotatedChunk = mediaId !== stripAnnotatedChunkSuffix(mediaId);
      const mediaEntry = localMediaById.get(mediaId);
      const existingLocal = localDpMap.get(cleanPhotoId);

      if (existingLocal) {
        if (photosToPush.some((p) => p.id === existingLocal.id) && !deferredRetryObsIds.has(existingLocal.id)) {
          localDpMap.set(cleanPhotoId, { ...existingLocal, syncStatus: 'synced' });
        } else if (existingLocal.syncStatus !== 'pending_sync') {
          const nextZone = String(r.zone || existingLocal.zone || 'Piazza');
          const nextDisc = String(r.disciplineId || existingLocal.disciplineId || 'arch');
          const nextSub = r.subDiscipline ? String(r.subDiscipline) : existingLocal.subDiscipline;
          const nextModule = r.targetModule || existingLocal.targetModule || 'snaglist';
          const nextCaption = r.caption !== undefined ? String(r.caption || '') : existingLocal.caption;
          const nextAnnUrl =
            isAnnotatedChunk && mediaEntry?.dataUrl ? mediaEntry.dataUrl : existingLocal.annotatedUrl;
          const metadataChanged =
            nextZone !== existingLocal.zone ||
            nextDisc !== existingLocal.disciplineId ||
            nextSub !== existingLocal.subDiscipline ||
            nextModule !== existingLocal.targetModule ||
            nextCaption !== existingLocal.caption ||
            nextAnnUrl !== existingLocal.annotatedUrl;
          if (metadataChanged) {
            const updatedLocal: DailyPhoto = {
              ...existingLocal,
              zone: nextZone,
              disciplineId: nextDisc,
              subDiscipline: nextSub,
              targetModule: nextModule,
              caption: nextCaption,
              annotatedUrl: nextAnnUrl,
              syncStatus: 'synced',
            };
            localDpMap.set(cleanPhotoId, updatedLocal);
            ledger.dpVersions[cleanPhotoId] = getDpVersionStamp(updatedLocal);
            pulledPhotos += 1;
          }
        }
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpRows.length) });
        return;
      }

      if (!mediaEntry?.dataUrl) {
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpRows.length) });
        return;
      }

      const fp = computeImageFingerprint(mediaEntry.dataUrl);
      const linkedKey = `${r.linkedObservationId || ''}|${fp}`;
      if (fp && seenPulledChunks.has(linkedKey)) {
        skippedDuplicates += 1;
        onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpRows.length) });
        return;
      }
      if (fp) seenPulledChunks.add(linkedKey);

      const hydratedPhoto: DailyPhoto = {
        id: cleanPhotoId,
        url: mediaEntry.dataUrl,
        ...(isAnnotatedChunk ? { annotatedUrl: mediaEntry.dataUrl } : {}),
        date: String(r.date || new Date().toISOString().slice(0, 10)),
        time: String(r.time || '09:00'),
        zone: String(r.zone || 'Piazza'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : undefined,
        targetModule: r.targetModule || 'snaglist',
        caption: String(r.caption || mediaEntry.caption || ''),
        source: r.source || 'site_camera',
        linkedObservationId: r.linkedObservationId ? String(r.linkedObservationId) : undefined,
        linkedSerialNumber: r.linkedSerialNumber ? String(r.linkedSerialNumber) : undefined,
        keywords:
          Array.isArray(r.keywords) && r.keywords.length > 0
            ? r.keywords
            : ['cloud-sync', 'mobile', `target:${r.targetModule || 'snaglist'}`],
        updatedAt: r.clientUpdatedAt || new Date().toISOString(),
        syncStatus: 'synced',
      };
      localDpMap.set(cleanPhotoId, hydratedPhoto);
      ledger.dpVersions[cleanPhotoId] = getDpVersionStamp(hydratedPhoto);
      pulledPhotos += 1;
      onProgress?.({ phase: 'pull_photos', done: idx + 1, total: Math.max(1, remoteDpRows.length) });
    });

    const fsBridgeRes = await pullFirestoreOnlyObsIntoSqlMap({
      user,
      uid,
      localObsMap,
      localDpMap,
      remoteDeletedSet: allDeletedObsCleanSet,
      remoteDeletedDpSet: deletedDpCleanSet,
      localMediaById,
      knownMediaIds,
      uploadedCache,
      baseSnapshots: workingBaseSnapshots,
    });
    pulledObservations += fsBridgeRes.pulledFromFirestore;
    pulledPhotos += fsBridgeRes.pulledDpFromFirestore;

    const mergedObservations = Array.from(localObsMap.values()).sort((a, b) =>
      String(b.state?.serverUpdatedAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.state?.serverUpdatedAt || a.updatedAt || a.createdAt || '')
      )
    );

    const synthResult = synthesizeGalleryEntriesFromObservations(mergedObservations, localDpMap, mode);
    skippedDuplicates += synthResult.skippedDuplicates;

    const { unique: mergedDailyPhotos, removedCount: postDupRemoved } = deduplicateDailyPhotos(
      Array.from(localDpMap.values())
    );
    skippedDuplicates += postDupRemoved;

    const syncedAt = syncRes.syncedAt || new Date().toISOString();
    ledger.lastDeltaSyncAt = syncedAt;
    for (const o of mergedObservations) {
      if (o.syncStatus === 'synced') {
        ledger.obsVersions[sanitizeFirestoreId(o.id, 'obs')] = getObsVersionStamp(o);
      }
    }

    // Bounded mirror to Firestore so Desktop Offline ZIP sees Preview/Mobile updates right away
    const obsToMirror =
      mode === 'full'
        ? mergedObservations.filter((o) => o.syncStatus === 'synced').slice(0, 250)
        : obsToPush
            .filter(
              (o) => !conflictObsIdSet.has(sanitizeFirestoreId(o.id, 'obs')) && !deferredRetryObsIds.has(o.id)
            )
            .map((o) => localObsMap.get(sanitizeFirestoreId(o.id, 'obs')) || o);
    const dpToMirror = photosToPush.filter((dp) => !deferredRetryObsIds.has(dp.id));
    const mediaToMirror = allMediaToUpload.filter((m) => !failedPhotoIds.has(m.id));
    if (
      obsToMirror.length > 0 ||
      dpToMirror.length > 0 ||
      mediaToMirror.length > 0 ||
      pending.deletedObservationIds.length > 0 ||
      (pending.deletedDailyPhotoIds && pending.deletedDailyPhotoIds.length > 0)
    ) {
      await Promise.race([
        mirrorSqlDeltaToFirestore({
          user,
          uid,
          sourceDevice,
          obsToMirror,
          dpToMirror,
          mediaToUpload: mediaToMirror,
          deletedObsIds: pending.deletedObservationIds,
          deletedDpIds: pending.deletedDailyPhotoIds || [],
          uploadedCache,
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 8000)),
      ]);
    }

    return {
      mode,
      pushedObservations: syncRes.pushedObservations,
      pushedPhotos: syncRes.pushedPhotos,
      pulledObservations,
      pulledPhotos,
      skippedDuplicates,
      autoMergedCount,
      conflicts,
      batchReport: {
        succeededIds: Array.from(succeededObsIds),
        conflictedIds: Array.from(conflictObsIdSet),
        deferredRetryIds: Array.from(deferredRetryObsIds),
        failedPhotoIds: Array.from(failedPhotoIds),
        errors: batchErrors,
      },
      mergedObservations,
      mergedDailyPhotos,
      syncedAt,
    };
  } catch (err: unknown) {
    if (pushedOpIds.length > 0) {
      await markSyncOperationsState(pushedOpIds, 'failed', errorMessageOf(err, 'Sync failed'));
    }
    throw err;
  } finally {
    const currentQueue = await loadPendingSyncQueue();
    const removableOpIds = Array.from(confirmedOpIds).filter((id) => !deferredOpIds.has(id));
    await Promise.all([
      savePendingSyncQueue({
        observationIds: currentQueue.observationIds.filter(
          (id) => !succeededObsIds.has(id) || deferredRetryObsIds.has(id)
        ),
        dailyPhotoIds: currentQueue.dailyPhotoIds.filter(
          (id) => !succeededDpIds.has(id) || deferredRetryObsIds.has(id)
        ),
        deletedObservationIds: currentQueue.deletedObservationIds.filter((id) => !succeededDelIds.has(id)),
        deletedDailyPhotoIds: (currentQueue.deletedDailyPhotoIds || []).filter((id) => !succeededDelDpIds.has(id)),
      }),
      removableOpIds.length > 0 ? removeConfirmedSyncOperations(removableOpIds) : Promise.resolve(),
      deferredOpIds.size > 0
        ? markSyncOperationsState(
            Array.from(deferredOpIds),
            'failed',
            'Media chunk upload failed — queued for retry'
          )
        : Promise.resolve(),
      saveBaseSnapshots(workingBaseSnapshots),
      idbSet(UPLOADED_CHUNKS_IDB_KEY, Array.from(uploadedCache).slice(-2500)),
      idbSet(V6_STORE_KEYS.MEDIA_METADATA_CACHE, mediaMetadataCache),
      idbSet(V6_STORE_KEYS.CLOUD_SYNCED_MAP, ledger),
    ]);
  }
}

// Manual sync only: continuous Firestore listeners and background polling intervals
// are intentionally disabled so sync executes strictly when initiated by the user.
export function subscribeRemoteObservationsCount(
  _uid: string,
  _onSyncSignal: (signalVersion: number) => void,
  _onError?: (error: unknown) => void
): () => void {
  return () => {};
}

/**
 * Strip heavy base64 dataUrls/media before serializing workspace snapshot
 * (photos already sync cleanly via mediaChunks / media_assets).
 */
export function buildCompactWorkspacePayload(raw: WorkspaceSyncPayload): string {
  const stripDataUrl = (val?: string) =>
    val && val.startsWith('data:') && val.length > 2500 ? '' : val;

  const compact: WorkspaceSyncPayload = {
    updatedAt: raw.updatedAt || new Date().toISOString(),
    project: raw.project
      ? {
          ...raw.project,
          blueprintUrl: stripDataUrl(raw.project.blueprintUrl) || '/assets/aistudio/______e3f46fda.jfif',
          logoUrl: stripDataUrl(raw.project.logoUrl) || '/assets/aistudio/gem_official_logo.jpg',
        }
      : undefined,
    disciplines: raw.disciplines,
    systemSettings: raw.systemSettings,
    planningActivities: Array.isArray(raw.planningActivities)
      ? raw.planningActivities.slice(0, 600)
      : undefined,
    irMasters: Array.isArray(raw.irMasters)
      ? raw.irMasters.slice(0, 250).map((ir) => ({
          ...ir,
          revisions: (ir.revisions || []).map((rev) => ({
            ...rev,
            attachments: (rev.attachments || []).map((att) => ({
              ...att,
              dataUrl: stripDataUrl(att.dataUrl) || '',
            })),
            photoAppendixPages: [],
            issuedSnapshot: rev.issuedSnapshot
              ? { ...rev.issuedSnapshot, frozenHtml: rev.issuedSnapshot.frozenHtml.slice(0, 2000) }
              : undefined,
          })),
          photoAppendixPages: [],
        }))
      : undefined,
    officialLetters: Array.isArray(raw.officialLetters)
      ? raw.officialLetters.slice(0, 120).map((l) => ({
          ...l,
          selectedPhotos: (l.selectedPhotos || []).map((sp) => ({
            ...sp,
            url: stripDataUrl(sp.url) || '',
          })),
        }))
      : undefined,
    progressReport: raw.progressReport
      ? {
          ...raw.progressReport,
          cards: Array.isArray(raw.progressReport.cards)
            ? raw.progressReport.cards.slice(0, 60).map((card) => ({
                ...card,
                photoUrl: stripDataUrl(card.photoUrl) || '',
              }))
            : [],
        }
      : undefined,
    deletedIds: Array.isArray(raw.deletedIds) ? raw.deletedIds.slice(-1000) : [],
    deletedTombstones: Array.isArray(raw.deletedTombstones) ? raw.deletedTombstones.slice(-1500) : [],
  };

  let serialized = JSON.stringify(compact);
  const maxBytes = 860_000;
  if (utf8ByteLength(serialized) > maxBytes) {
    compact.planningActivities = compact.planningActivities?.slice(0, 250);
    compact.irMasters = compact.irMasters?.slice(0, 100);
    serialized = JSON.stringify(compact);
  }
  if (utf8ByteLength(serialized) > maxBytes) {
    compact.officialLetters = compact.officialLetters?.slice(0, 40);
    compact.planningActivities = compact.planningActivities?.slice(0, 100);
    compact.irMasters = compact.irMasters?.slice(0, 40);
    serialized = JSON.stringify(compact);
  }
  if (utf8ByteLength(serialized) > maxBytes) {
    if (compact.progressReport?.cards) {
      compact.progressReport = { ...compact.progressReport, cards: compact.progressReport.cards.slice(0, 20) };
    }
    compact.deletedTombstones = compact.deletedTombstones?.slice(0, 500);
    compact.deletedIds = compact.deletedIds?.slice(-400);
    serialized = JSON.stringify(compact);
  }
  if (utf8ByteLength(serialized) > maxBytes) {
    compact.planningActivities = [];
    compact.irMasters = [];
    compact.officialLetters = [];
    compact.deletedTombstones = compact.deletedTombstones?.slice(0, 200);
    serialized = JSON.stringify(compact);
  }
  return serialized;
}

export async function pushWorkspaceStateToCloud(
  user: User,
  payload: WorkspaceSyncPayload,
  version = 1
): Promise<boolean> {
  const compactStr = buildCompactWorkspacePayload(payload);
  const compactJson = JSON.parse(compactStr);
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const sourceDevice = detectDeviceSource();
  const safeVersion = Math.max(1, Math.round(version));

  const pushToFirestore = async () => {
    await ensureUserAnchor(user, sourceDevice);
    const wsPath = `users/${uid}/workspace/state`;
    const wsRef = doc(db, 'users', uid, 'workspace', 'state');
    let snap;
    try {
      snap = await getDoc(wsRef);
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      handleFirestoreError(err, OperationType.GET, wsPath);
    }
    const existingWsData = snap.exists() ? (snap.data() as FirestoreRecordDoc) : undefined;
    if (!snap.exists() || needsWorkspaceStateRepair(existingWsData, uid)) {
      const preservedCreatedAt =
        existingWsData && isFirestoreTimestampLike(existingWsData.createdAt)
          ? existingWsData.createdAt
          : serverTimestamp();
      try {
        await setDoc(wsRef, {
          ownerId: uid,
          workspacePayload: compactStr,
          version: safeVersion,
          sourceDevice,
          createdAt: preservedCreatedAt,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        handleFirestoreError(err, snap.exists() ? OperationType.UPDATE : OperationType.CREATE, wsPath);
      }
    } else {
      try {
        await updateDoc(wsRef, {
          workspacePayload: compactStr,
          version: safeVersion,
          sourceDevice,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
        handleFirestoreError(err, OperationType.UPDATE, wsPath);
      }
    }
  };

  if (await isSqlBackendReachable()) {
    try {
      await sqlFetch(
        '/api/sql/workspace',
        {
          method: 'PUT',
          body: JSON.stringify({
            payload: compactJson,
            version: safeVersion,
          }),
        },
        user
      );
      void pushToFirestore().catch(() => {});
      return true;
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  await pushToFirestore();
  return true;
}

export async function pullWorkspaceStateFromCloud(
  user: User
): Promise<{ payload: WorkspaceSyncPayload; version: number; sourceDevice: string } | null> {
  if (await isSqlBackendReachable()) {
    try {
      const res = await sqlFetch<{
        ok: boolean;
        state: {
          payload: WorkspaceSyncPayload;
          version: number;
          sourceDevice: string;
        } | null;
      }>('/api/sql/workspace', { method: 'GET' }, user);

      if (res?.state?.payload) {
        return {
          payload: res.state.payload,
          version: Number(res.state.version || 1),
          sourceDevice: String(res.state.sourceDevice || 'web'),
        };
      }
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const uid = sanitizeFirestoreId(user.uid, 'user');
  const wsPath = `users/${uid}/workspace/state`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'users', uid, 'workspace', 'state'));
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.GET, wsPath);
  }
  if (!snap.exists()) return null;
  const data = snap.data();
  if (!data?.workspacePayload) return null;
  try {
    const parsed = JSON.parse(String(data.workspacePayload)) as WorkspaceSyncPayload;
    return {
      payload: parsed,
      version: Number(data.version || 1),
      sourceDevice: String(data.sourceDevice || 'web'),
    };
  } catch {
    return null;
  }
}

export interface TeamMemberRecord {
  uid: string;
  role: TeamWorkspaceRole;
  displayName: string;
  updatedAt?: string;
}

export async function createTeamWorkspace(
  user: User,
  workspaceName: string,
  customJoinCode?: string
): Promise<{ workspaceId: string; name: string; joinCode: string; role: TeamWorkspaceRole }> {
  if (await isSqlBackendReachable()) {
    try {
      const res = await sqlFetch<{
        ok: boolean;
        workspaceId: string;
        name: string;
        joinCode: string;
        role: TeamWorkspaceRole;
      }>(
        '/api/sql/team/create',
        {
          method: 'POST',
          body: JSON.stringify({ workspaceName, customJoinCode }),
        },
        user
      );
      return {
        workspaceId: res.workspaceId,
        name: res.name,
        joinCode: res.joinCode,
        role: res.role,
      };
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const uid = sanitizeFirestoreId(user.uid, 'user');
  const workspaceId = sanitizeFirestoreId(`ws-${Date.now().toString(36)}-${createUuid().slice(0, 6)}`, 'ws');
  const safeName = truncateUtf8Bytes(workspaceName.trim() || 'GEM Team Project', 160);
  const rawCode = truncateUtf8Bytes(
    (customJoinCode || Math.random().toString(36).slice(2, 8).toUpperCase()).replace(/[^a-zA-Z0-9_-]/g, ''),
    24
  );
  const finalCode = rawCode.length >= 4 ? rawCode : `GEM${Date.now().toString().slice(-4)}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'teamWorkspaces', workspaceId), {
      id: workspaceId,
      ownerId: uid,
      name: safeName,
      joinCode: finalCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamWorkspaces', workspaceId, 'members', uid), {
      uid,
      role: 'owner',
      displayName: truncateUtf8Bytes(user.displayName || user.email || 'Owner', 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.CREATE, `teamWorkspaces/${workspaceId}`);
  }

  return {
    workspaceId,
    name: safeName,
    joinCode: finalCode,
    role: 'owner',
  };
}

export async function joinTeamWorkspace(
  user: User,
  workspaceId: string,
  joinCode: string
): Promise<{ workspaceId: string; name: string; role: TeamWorkspaceRole }> {
  if (await isSqlBackendReachable()) {
    try {
      const res = await sqlFetch<{
        ok: boolean;
        workspaceId: string;
        name: string;
        role: TeamWorkspaceRole;
      }>(
        '/api/sql/team/join',
        {
          method: 'POST',
          body: JSON.stringify({ workspaceId, joinCode }),
        },
        user
      );
      return {
        workspaceId: res.workspaceId,
        name: res.name,
        role: res.role,
      };
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const cleanWsId = sanitizeFirestoreId(workspaceId, 'ws');
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const memberPath = `teamWorkspaces/${cleanWsId}/members/${uid}`;
  const memberRef = doc(db, 'teamWorkspaces', cleanWsId, 'members', uid);

  try {
    const existingMemberSnap = await getDoc(memberRef).catch(() => null);
    if (existingMemberSnap?.exists()) {
      const wsSnap = await getDoc(doc(db, 'teamWorkspaces', cleanWsId)).catch(() => null);
      return {
        workspaceId: cleanWsId,
        name: String(wsSnap?.data()?.name || cleanWsId),
        role: (existingMemberSnap.data()?.role || 'site_engineer') as TeamWorkspaceRole,
      };
    }

    await setDoc(memberRef, {
      uid,
      role: 'site_engineer',
      displayName: truncateUtf8Bytes(user.displayName || user.email || 'Engineer', 120),
      joinCode: truncateUtf8Bytes(joinCode.trim(), 24),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const wsSnap = await getDoc(doc(db, 'teamWorkspaces', cleanWsId));
    return {
      workspaceId: cleanWsId,
      name: String(wsSnap.data()?.name || cleanWsId),
      role: 'site_engineer',
    };
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, memberPath);
  }
}

export async function listTeamMembers(workspaceId: string): Promise<TeamMemberRecord[]> {
  const cleanWsId = sanitizeFirestoreId(workspaceId, 'ws');
  if (await isSqlBackendReachable()) {
    try {
      const res = await sqlFetch<{
        ok: boolean;
        members: TeamMemberRecord[];
      }>(`/api/sql/team/${encodeURIComponent(cleanWsId)}/members`, { method: 'GET' });
      return Array.isArray(res.members) ? res.members : [];
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const membersPath = `teamWorkspaces/${cleanWsId}/members`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'teamWorkspaces', cleanWsId, 'members'),
        where('role', 'in', ['owner', 'consultant', 'site_engineer', 'viewer'])
      )
    );
    const list: TeamMemberRecord[] = [];
    snap.forEach((d) => {
      const data = d.data();
      list.push({
        uid: String(data.uid || d.id),
        role: (data.role || 'site_engineer') as TeamWorkspaceRole,
        displayName: String(data.displayName || 'Member'),
      });
    });
    return list;
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, membersPath);
  }
}

export async function updateTeamMemberRole(
  workspaceId: string,
  memberUid: string,
  role: TeamWorkspaceRole,
  displayName: string
): Promise<void> {
  const cleanWsId = sanitizeFirestoreId(workspaceId, 'ws');
  const cleanMember = sanitizeFirestoreId(memberUid, 'user');
  if (await isSqlBackendReachable()) {
    try {
      await sqlFetch(`/api/sql/team/${encodeURIComponent(cleanWsId)}/members/${encodeURIComponent(cleanMember)}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, displayName }),
      });
      return;
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const memberPath = `teamWorkspaces/${cleanWsId}/members/${cleanMember}`;
  try {
    await updateDoc(doc(db, 'teamWorkspaces', cleanWsId, 'members', cleanMember), {
      role,
      displayName: truncateUtf8Bytes(displayName || 'Member', 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.UPDATE, memberPath);
  }
}

export async function removeTeamMember(workspaceId: string, memberUid: string): Promise<void> {
  const cleanWsId = sanitizeFirestoreId(workspaceId, 'ws');
  const cleanMember = sanitizeFirestoreId(memberUid, 'user');
  if (await isSqlBackendReachable()) {
    try {
      await sqlFetch(
        `/api/sql/team/${encodeURIComponent(cleanWsId)}/members/${encodeURIComponent(cleanMember)}`,
        { method: 'DELETE' }
      );
      return;
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  }

  const memberPath = `teamWorkspaces/${cleanWsId}/members/${cleanMember}`;
  try {
    await deleteDoc(doc(db, 'teamWorkspaces', cleanWsId, 'members', cleanMember));
  } catch (err) {
    if (isFirestoreQuotaError(err)) throw err;
    handleFirestoreError(err, OperationType.DELETE, memberPath);
  }
}

export async function syncTeamObservations(
  user: User,
  workspaceId: string,
  localObservations: Observation[],
  role: TeamWorkspaceRole
): Promise<{ pushed: number; pulled: number; mergedObservations: Observation[] }> {
  const cleanWsId = sanitizeFirestoreId(workspaceId, 'ws');
  const canWriteTeam = role === 'owner' || role === 'consultant' || role === 'site_engineer';
  const isElevatedRole = role === 'owner' || role === 'consultant';

  const snagLocals = canWriteTeam
    ? localObservations
        .filter((o) => o.targetModule !== 'photo_report')
        .slice(0, 180)
        .map((obs) => {
          const migrated = migrateObservationState(obs);
          return {
            id: sanitizeFirestoreId(obs.id, 'obs'),
            serialNumber: obs.serialNumber || 'GEM-001',
            disciplineId: obs.disciplineId || 'arch',
            subDiscipline: obs.subDiscipline,
            title: obs.title || 'ملاحظة موقع',
            description: obs.description || '',
            locationZone: obs.locationZone || 'Piazza',
            pin: obs.pin || { x: 50, y: 50 },
            status: VALID_OBS_STATUSES.includes(obs.status) ? obs.status : ('open' as ObservationStatus),
            priority:
              obs.priority && VALID_OBS_PRIORITIES.includes(obs.priority)
                ? obs.priority
                : ('medium' as ObservationPriority),
            contractor: obs.contractor,
            assignedTo: obs.assignedTo,
            dueDate: obs.dueDate,
            reviewStage: obs.reviewStage,
            inspectorName: obs.inspectorName || user.displayName || '',
            closedAt: obs.closedAt,
            createdAt: obs.createdAt,
            updatedAt: obs.updatedAt || new Date().toISOString(),
            clientOperationId: sanitizeFirestoreId(
              obs.clientOperationId || createClientOperationId('team'),
              'op'
            ),
            workState: migrated.state?.workState,
            approvalState: migrated.state?.approvalState,
          };
        })
    : [];

  let remoteObservations: SqlObservationRow[] = [];
  let pushed = 0;

  if (await isSqlBackendReachable()) {
    try {
      const res = await sqlFetch<{
        ok: boolean;
        pushed: number;
        remoteObservations: SqlObservationRow[];
      }>(
        `/api/sql/team/${encodeURIComponent(cleanWsId)}/sync`,
        {
          method: 'POST',
          body: JSON.stringify({ observations: snagLocals }),
        },
        user
      );
      pushed = Number(res.pushed || 0);
      remoteObservations = Array.isArray(res.remoteObservations) ? res.remoteObservations : [];
    } catch (err) {
      if (!isSqlUnavailableError(err)) throw err;
    }
  } else {
    const uid = sanitizeFirestoreId(user.uid, 'user');
    const teamObsPath = `teamWorkspaces/${cleanWsId}/observations`;
    let existingSnap;
    try {
      existingSnap = await getDocs(
        query(collection(db, 'teamWorkspaces', cleanWsId, 'observations'), where('workspaceId', '==', cleanWsId))
      );
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      handleFirestoreError(err, OperationType.LIST, teamObsPath);
    }

    const existingMap = new Map<string, FirestoreRecordDoc>();
    existingSnap.forEach((d) => {
      const data = d.data() as FirestoreRecordDoc;
      existingMap.set(sanitizeFirestoreId(d.id, 'obs'), data);
      remoteObservations.push(data as unknown as SqlObservationRow);
    });

    if (canWriteTeam) {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const obs of snagLocals.slice(0, 60)) {
        const existing = existingMap.get(obs.id);
        const safeReviewStage = isElevatedRole
          ? obs.reviewStage
          : obs.reviewStage === 'contractor_fixed'
          ? 'contractor_fixed'
          : 'open';
        const safeWorkState = isElevatedRole
          ? obs.workState
          : obs.workState === 'submitted' || obs.workState === 'in_progress'
          ? obs.workState
          : 'draft';
        const safeApproval = isElevatedRole
          ? obs.approvalState
          : obs.approvalState === 'pending'
          ? 'pending'
          : 'not_required';

        if (!existing) {
          ops.push((batch) =>
            batch.set(doc(db, 'teamWorkspaces', cleanWsId, 'observations', obs.id), {
              id: obs.id,
              workspaceId: cleanWsId,
              authorUid: uid,
              serialNumber: truncateUtf8Bytes(obs.serialNumber, 40),
              disciplineId: truncateUtf8Bytes(obs.disciplineId, 64),
              ...(obs.subDiscipline ? { subDiscipline: truncateUtf8Bytes(obs.subDiscipline, 120) } : {}),
              title: truncateUtf8Bytes(obs.title, 300),
              description: truncateUtf8Bytes(obs.description, 3900),
              locationZone: truncateUtf8Bytes(obs.locationZone, 200),
              pinX: clampCoordinatePct(obs.pin.x),
              pinY: clampCoordinatePct(obs.pin.y),
              status: obs.status,
              priority: obs.priority,
              ...(obs.contractor ? { contractor: truncateUtf8Bytes(obs.contractor, 200) } : {}),
              ...(obs.assignedTo ? { assignedTo: truncateUtf8Bytes(obs.assignedTo, 160) } : {}),
              ...(obs.dueDate ? { dueDate: String(obs.dueDate).slice(0, 40) } : {}),
              ...(safeReviewStage ? { reviewStage: safeReviewStage } : {}),
              ...(obs.inspectorName ? { inspectorName: truncateUtf8Bytes(obs.inspectorName, 200) } : {}),
              ...(obs.closedAt ? { closedAt: String(obs.closedAt).slice(0, 40) } : {}),
              clientOperationId: obs.clientOperationId,
              revision: 1,
              baseRevision: 0,
              ...(safeWorkState && VALID_WORK_STATES.includes(safeWorkState) ? { workState: safeWorkState } : {}),
              ...(safeApproval && VALID_APPROVAL_STATES.includes(safeApproval) ? { approvalState: safeApproval } : {}),
              clientUpdatedAt: String(obs.updatedAt).slice(0, 40),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          pushed += 1;
          continue;
        }

        const remoteUp = String(existing.clientUpdatedAt || '');
        const localUp = String(obs.updatedAt || '');
        if (!localUp || (remoteUp && localUp <= remoteUp)) continue;

        const existingHasRev = typeof existing.revision === 'number' && Number.isInteger(existing.revision);
        const existingRev = existingHasRev ? Number(existing.revision) : 1;
        const nextRev = existingRev + 1;
        const obsRef = doc(db, 'teamWorkspaces', cleanWsId, 'observations', obs.id);

        if (isElevatedRole) {
          const updatePayload: Record<string, unknown> = {
            serialNumber: truncateUtf8Bytes(obs.serialNumber, 40),
            disciplineId: truncateUtf8Bytes(obs.disciplineId, 64),
            title: truncateUtf8Bytes(obs.title, 300),
            description: truncateUtf8Bytes(obs.description, 3900),
            locationZone: truncateUtf8Bytes(obs.locationZone, 200),
            pinX: clampCoordinatePct(obs.pin.x),
            pinY: clampCoordinatePct(obs.pin.y),
            status: obs.status,
            priority: obs.priority,
            clientUpdatedAt: localUp.slice(0, 40),
            updatedAt: serverTimestamp(),
            clientOperationId: obs.clientOperationId,
            ...(existingHasRev ? { revision: nextRev, baseRevision: existingRev } : {}),
          };
          if (obs.subDiscipline) updatePayload.subDiscipline = truncateUtf8Bytes(obs.subDiscipline, 120);
          if (obs.contractor) updatePayload.contractor = truncateUtf8Bytes(obs.contractor, 200);
          if (obs.assignedTo) updatePayload.assignedTo = truncateUtf8Bytes(obs.assignedTo, 160);
          if (obs.dueDate) updatePayload.dueDate = String(obs.dueDate).slice(0, 40);
          if (obs.reviewStage) updatePayload.reviewStage = obs.reviewStage;
          if (obs.inspectorName) updatePayload.inspectorName = truncateUtf8Bytes(obs.inspectorName, 200);
          if (obs.closedAt) updatePayload.closedAt = String(obs.closedAt).slice(0, 40);
          if (obs.workState && VALID_WORK_STATES.includes(obs.workState)) updatePayload.workState = obs.workState;
          if (obs.approvalState && VALID_APPROVAL_STATES.includes(obs.approvalState)) {
            updatePayload.approvalState = obs.approvalState;
          }
          ops.push((batch) => batch.update(obsRef, updatePayload));
          pushed += 1;
        } else {
          // site_engineer restricted field allowlist enforced by firestore.rules
          const remoteStatus = String(existing.status || 'open');
          if (remoteStatus === 'closed' || remoteStatus === 'verified') {
            continue;
          }
          const siteStatus = obs.status === 'in_progress' ? 'in_progress' : 'open';
          const sitePayload: Record<string, unknown> = {
            title: truncateUtf8Bytes(obs.title, 300),
            description: truncateUtf8Bytes(obs.description, 3900),
            locationZone: truncateUtf8Bytes(obs.locationZone, 200),
            pinX: clampCoordinatePct(obs.pin.x),
            pinY: clampCoordinatePct(obs.pin.y),
            status: siteStatus,
            priority: obs.priority,
            clientUpdatedAt: localUp.slice(0, 40),
            updatedAt: serverTimestamp(),
            clientOperationId: obs.clientOperationId,
            ...(existingHasRev ? { revision: nextRev, baseRevision: existingRev } : {}),
          };
          if (obs.subDiscipline) sitePayload.subDiscipline = truncateUtf8Bytes(obs.subDiscipline, 120);
          if (obs.assignedTo) sitePayload.assignedTo = truncateUtf8Bytes(obs.assignedTo, 160);
          if (safeReviewStage) sitePayload.reviewStage = safeReviewStage;
          if (safeWorkState && VALID_WORK_STATES.includes(safeWorkState)) sitePayload.workState = safeWorkState;
          ops.push((batch) => batch.update(obsRef, sitePayload));
          pushed += 1;
        }
      }

      if (ops.length > 0) {
        try {
          await commitBatchedWrites(ops, 80);
        } catch (err) {
          if (isFirestoreQuotaError(err)) throw err;
          handleFirestoreError(err, OperationType.WRITE, teamObsPath);
        }
      }
    }
  }

  let pulled = 0;
  const localMap = new Map(localObservations.map((o) => [sanitizeFirestoreId(o.id, 'obs'), o]));
  for (const r of remoteObservations) {
    const cleanId = sanitizeFirestoreId(r.id, 'obs');
    const existingLocal = localMap.get(cleanId);
    const remoteUp = String(r.clientUpdatedAt || '');
    const localUp = String(existingLocal?.updatedAt || existingLocal?.createdAt || '');
    const remoteRev = typeof r.revision === 'number' ? Number(r.revision) : existingLocal?.revision;
    if (!existingLocal || (remoteUp && remoteUp > localUp)) {
      const hydrated = migrateObservationState({
        ...(existingLocal || {}),
        id: existingLocal?.id || cleanId,
        serialNumber: String(r.serialNumber || 'GEM-001'),
        disciplineId: String(r.disciplineId || 'arch'),
        subDiscipline: r.subDiscipline ? String(r.subDiscipline) : existingLocal?.subDiscipline,
        targetModule: existingLocal?.targetModule || 'snaglist',
        title: String(r.title || 'ملاحظة فريق'),
        description: String(r.description || ''),
        locationZone: String(r.locationZone || 'Piazza'),
        pin: {
          x: typeof r.pinX === 'number' ? r.pinX : 50,
          y: typeof r.pinY === 'number' ? r.pinY : 50,
        },
        status: (r.status || 'open') as ObservationStatus,
        priority: (r.priority || 'medium') as ObservationPriority,
        contractor: r.contractor ? String(r.contractor) : existingLocal?.contractor,
        assignedTo: r.assignedTo ? String(r.assignedTo) : existingLocal?.assignedTo,
        dueDate: r.dueDate ? String(r.dueDate) : existingLocal?.dueDate,
        reviewStage: (r.reviewStage as Observation['reviewStage']) || existingLocal?.reviewStage,
        inspectorName: r.inspectorName ? String(r.inspectorName) : existingLocal?.inspectorName,
        photos: existingLocal?.photos || [],
        closedAt: r.closedAt ? String(r.closedAt) : existingLocal?.closedAt,
        createdAt: existingLocal?.createdAt || new Date().toISOString().slice(0, 10),
        updatedAt: remoteUp || new Date().toISOString(),
        syncStatus: 'synced',
        ...(typeof remoteRev === 'number' ? { revision: remoteRev, baseRevision: remoteRev } : {}),
        clientOperationId: r.clientOperationId ? String(r.clientOperationId) : existingLocal?.clientOperationId,
      });
      localMap.set(cleanId, {
        ...hydrated,
        state: {
          ...hydrated.state!,
          ...(r.workState ? { workState: r.workState as WorkState } : {}),
          ...(r.approvalState ? { approvalState: r.approvalState as ApprovalState } : {}),
          syncState: 'synced',
          ...(typeof remoteRev === 'number' ? { revision: remoteRev, baseRevision: remoteRev } : {}),
        },
      });
      pulled += 1;
    }
  }

  const mergedObservations = Array.from(localMap.values()).sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );
  return { pushed, pulled, mergedObservations };
}
