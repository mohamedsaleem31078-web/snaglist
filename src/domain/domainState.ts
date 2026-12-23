import type { Observation, ObservationStatus } from '../types';

export type WorkState =
  | 'draft'
  | 'in_progress'
  | 'submitted'
  | 'published'
  | 'returned'
  | 'completed'
  | 'verified'
  | 'reopened'
  | 'disputed';

export type SyncState =
  | 'local_only'
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict';

export type ApprovalState = 'not_required' | 'pending' | 'approved' | 'rejected';
export type NotificationState = 'not_sent' | 'queued' | 'sent' | 'failed';

export interface GEMRecordState {
  workState: WorkState;
  syncState: SyncState;
  approvalState: ApprovalState;
  notificationState: NotificationState;
  revision: number;
  baseRevision: number;
  clientOperationId: string;
  localUpdatedAt: string;
  serverUpdatedAt?: string;
  lastSyncError?: string;
}

export type SyncOperationState =
  | 'pending'
  | 'inflight'
  | 'confirmed'
  | 'failed'
  | 'conflict';

export function normalizeSyncOperationState(raw: unknown): SyncOperationState {
  if (
    raw === 'pending' ||
    raw === 'inflight' ||
    raw === 'confirmed' ||
    raw === 'failed' ||
    raw === 'conflict'
  ) {
    return raw;
  }
  if (raw === 'queued') return 'pending';
  if (raw === 'syncing') return 'inflight';
  if (raw === 'synced') return 'confirmed';
  return 'pending';
}

export interface SyncOperation {
  id: string;
  clientOperationId: string;
  entityType: 'observation' | 'daily_photo' | 'official_letter' | 'report';
  entityId: string;
  operation: 'create' | 'update' | 'delete' | 'publish' | 'submit' | 'approve';
  baseRevision: number;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  state: SyncOperationState;
  lastError?: string;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createClientOperationId(prefix = 'gem-op'): string {
  return `${prefix}-${createUuid()}`;
}

export function canTransitionWorkState(from: WorkState, to: WorkState): boolean {
  const transitions: Record<WorkState, WorkState[]> = {
    draft: ['in_progress', 'submitted'],
    in_progress: ['draft', 'submitted', 'completed'],
    submitted: ['published', 'returned'],
    published: ['completed', 'reopened', 'disputed'],
    returned: ['in_progress', 'submitted'],
    completed: ['verified', 'reopened', 'disputed'],
    verified: ['reopened', 'disputed'],
    reopened: ['in_progress', 'submitted'],
    disputed: ['in_progress', 'returned'],
  };
  return from === to || transitions[from].includes(to);
}

export function assertTransition(from: WorkState, to: WorkState): void {
  if (!canTransitionWorkState(from, to)) {
    throw new Error(`Invalid GEM state transition: ${from} -> ${to}`);
  }
}

export function workStateFromLegacyStatus(status?: ObservationStatus | string): WorkState {
  switch (status) {
    case 'in_progress':
      return 'in_progress';
    case 'distributed':
      return 'published';
    case 'verified':
      return 'verified';
    case 'closed':
      return 'completed';
    case 'reopened':
      return 'reopened';
    case 'disputed':
      return 'disputed';
    case 'open':
    default:
      return 'draft';
  }
}

export function legacyStatusFromWorkState(workState: WorkState): ObservationStatus {
  switch (workState) {
    case 'in_progress':
    case 'returned':
      return 'in_progress';
    case 'published':
    case 'submitted':
      return 'distributed';
    case 'completed':
      return 'closed';
    case 'verified':
      return 'verified';
    case 'reopened':
      return 'reopened';
    case 'disputed':
      return 'disputed';
    case 'draft':
    default:
      return 'open';
  }
}

export function syncStateFromLegacySyncStatus(
  syncStatus?: 'local_only' | 'pending_sync' | 'synced'
): SyncState {
  if (syncStatus === 'synced') return 'synced';
  if (syncStatus === 'pending_sync') return 'queued';
  return 'local_only';
}

export function legacySyncStatusFromSyncState(
  syncState: SyncState
): 'local_only' | 'pending_sync' | 'synced' {
  if (syncState === 'synced') return 'synced';
  if (syncState === 'queued' || syncState === 'syncing') return 'pending_sync';
  return 'local_only';
}

export function approvalStateFromWorkState(
  workState: WorkState,
  existing?: ApprovalState
): ApprovalState {
  if (workState === 'verified') return 'approved';
  if (workState === 'submitted') return 'pending';
  if (workState === 'returned' || workState === 'disputed') return 'rejected';
  return existing || 'not_required';
}

export function migrateObservationState(obs: Observation): Observation {
  const existingState = obs.state;
  const nowIso = obs.updatedAt || new Date().toISOString();
  const workState = existingState?.workState || workStateFromLegacyStatus(obs.status);
  const syncState = existingState?.syncState || syncStateFromLegacySyncStatus(obs.syncStatus);
  const revision =
    typeof existingState?.revision === 'number'
      ? existingState.revision
      : typeof obs.revision === 'number'
      ? obs.revision
      : syncState === 'synced'
      ? 1
      : 0;
  const baseRevision =
    typeof existingState?.baseRevision === 'number'
      ? existingState.baseRevision
      : typeof obs.baseRevision === 'number'
      ? obs.baseRevision
      : revision;
  const clientOperationId =
    existingState?.clientOperationId || obs.clientOperationId || createClientOperationId('gem-mig');

  const nextState: GEMRecordState = {
    workState,
    syncState,
    approvalState: existingState?.approvalState || approvalStateFromWorkState(workState),
    notificationState: existingState?.notificationState || 'not_sent',
    revision,
    baseRevision,
    clientOperationId,
    localUpdatedAt: existingState?.localUpdatedAt || nowIso,
    serverUpdatedAt: existingState?.serverUpdatedAt || (syncState === 'synced' ? nowIso : undefined),
    lastSyncError: existingState?.lastSyncError,
  };

  return {
    ...obs,
    revision,
    baseRevision,
    clientOperationId,
    syncStatus: obs.syncStatus || legacySyncStatusFromSyncState(syncState),
    state: nextState,
  };
}

export function validateObservationForPublish(
  obs: Pick<Observation, 'title' | 'locationZone' | 'disciplineId' | 'description'>
): { valid: boolean; missingFields: string[] } {
  const missingFields: string[] = [];
  if (!obs.title || !obs.title.trim()) missingFields.push('title');
  if (!obs.locationZone || !obs.locationZone.trim()) missingFields.push('locationZone');
  if (!obs.disciplineId || !obs.disciplineId.trim()) missingFields.push('disciplineId');
  if (!obs.description || !obs.description.trim()) missingFields.push('description');
  return { valid: missingFields.length === 0, missingFields };
}

export function getWorkStateMeta(workState: WorkState, isAr: boolean): {
  label: string;
  toneClass: string;
} {
  const map: Record<WorkState, { ar: string; en: string; toneClass: string }> = {
    draft: { ar: 'مسودة', en: 'Draft', toneClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700' },
    in_progress: { ar: 'قيد التنفيذ', en: 'In Progress', toneClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-400/50' },
    submitted: { ar: 'مرسل للمراجعة', en: 'Submitted', toneClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/50' },
    published: { ar: 'منشور للفريق', en: 'Published', toneClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/50' },
    returned: { ar: 'مُعاد للتعديل', en: 'Returned', toneClass: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-400/50' },
    completed: { ar: 'مكتمل / مغلق', en: 'Completed', toneClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/50' },
    verified: { ar: 'معتمد رسمياً', en: 'Approved', toneClass: 'bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-400/50' },
    reopened: { ar: 'أُعيد فتحه', en: 'Reopened', toneClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-400/50' },
    disputed: { ar: 'متنازع عليه', en: 'Disputed', toneClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-400/50' },
  };
  const item = map[workState] || map.draft;
  return { label: isAr ? item.ar : item.en, toneClass: item.toneClass };
}

export function getSyncStateMeta(syncState: SyncState, isAr: boolean): {
  label: string;
  toneClass: string;
} {
  const map: Record<SyncState, { ar: string; en: string; toneClass: string }> = {
    local_only: { ar: 'محفوظ محلياً', en: 'Saved locally', toneClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/40' },
    queued: { ar: 'في الطابور (Queued)', en: 'Queued', toneClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/50' },
    syncing: { ar: 'جاري المزامنة...', en: 'Syncing...', toneClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-400/50' },
    synced: { ar: 'تمت المزامنة (Synced)', en: 'Synced', toneClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/50' },
    failed: { ar: 'فشلت المزامنة — أعد المحاولة', en: 'Sync failed — Retry', toneClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-400/50' },
    conflict: { ar: 'تعارض نسخ — يتطلب مراجعة', en: 'Conflict — Review required', toneClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-400/50' },
  };
  const item = map[syncState] || map.local_only;
  return { label: isAr ? item.ar : item.en, toneClass: item.toneClass };
}
