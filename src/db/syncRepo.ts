import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import {
  dailyPhotos,
  mediaAssets,
  observations,
  teamMembers,
  teamObservations,
  teamWorkspaces,
  whatsappInbox,
  workspaceStates,
  type StoredPhotoMeta,
} from './schema.ts';

export interface IncomingMediaItem {
  id: string;
  mimeType?: string;
  fingerprint?: string;
  caption?: string;
  dataUrl: string;
}

export interface IncomingObservationPayload {
  id: string;
  serialNumber: string;
  disciplineId: string;
  subDiscipline?: string;
  targetModule?: string;
  title: string;
  description?: string;
  locationZone?: string;
  drawingReference?: string;
  pin?: { x: number; y: number };
  status?: string;
  priority?: string;
  contractor?: string;
  inspectorName?: string;
  sourceDevice?: string;
  photosMeta?: StoredPhotoMeta[];
  annotationShape?: Record<string, unknown> | null;
  extraShapes?: Array<Record<string, unknown>> | null;
  closedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  clientOperationId?: string;
  baseRevision?: number;
  revision?: number;
  workState?: string;
  syncState?: string;
  approvalState?: string;
  assignedTo?: string;
  dueDate?: string;
  reviewStage?: string;
  customFields?: Record<string, string>;
}

interface SyncLedgerMeta {
  revisions: Record<string, number>;
  opIds: Record<string, string>;
  workStates: Record<string, string>;
  approvalStates: Record<string, string>;
  assignedTos?: Record<string, string>;
  dueDates?: Record<string, string>;
  reviewStages?: Record<string, string>;
  customFieldsByObs?: Record<string, Record<string, string>>;
}

export interface IncomingDailyPhotoPayload {
  id: string;
  date: string;
  time?: string;
  zone?: string;
  disciplineId?: string;
  subDiscipline?: string;
  targetModule?: string;
  caption?: string;
  source?: string;
  mediaId: string;
  linkedObservationId?: string;
  linkedSerialNumber?: string;
  keywords?: string[];
  updatedAt?: string;
}

function clampPct(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 50;
  return Math.max(0, Math.min(100, Number(num.toFixed(3))));
}

function sanitizeId(raw: string, fallback = 'id'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallback}-${Date.now()}`;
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

export async function getUserSyncStatus(uid: string) {
  try {
    const [obsRows, dpRows, wsRow] = await Promise.all([
      db
        .select({ id: observations.id, updatedAt: observations.updatedAt })
        .from(observations)
        .where(and(eq(observations.ownerUid, uid), isNull(observations.deletedAt))),
      db
        .select({ id: dailyPhotos.id, updatedAt: dailyPhotos.updatedAt })
        .from(dailyPhotos)
        .where(eq(dailyPhotos.ownerUid, uid)),
      db
        .select({ version: workspaceStates.version, updatedAt: workspaceStates.updatedAt })
        .from(workspaceStates)
        .where(eq(workspaceStates.ownerUid, uid)),
    ]);

    let latestMs = wsRow?.[0]?.updatedAt ? wsRow[0].updatedAt.getTime() : 0;
    for (const r of obsRows || []) {
      const ms = r?.updatedAt ? r.updatedAt.getTime() : 0;
      if (ms > latestMs) latestMs = ms;
    }
    for (const r of dpRows || []) {
      const ms = r?.updatedAt ? r.updatedAt.getTime() : 0;
      if (ms > latestMs) latestMs = ms;
    }

    return {
      obsCount: Array.isArray(obsRows) ? obsRows.length : 0,
      dpCount: Array.isArray(dpRows) ? dpRows.length : 0,
      workspaceVersion: wsRow?.[0]?.version || 0,
      latestUpdatedAtMs: latestMs,
    };
  } catch (error) {
    console.error('getUserSyncStatus failed:', error);
    throw new Error('Failed to check Cloud SQL sync status.', { cause: error });
  }
}

export async function syncUserRecords(
  uid: string,
  params: {
    deletedObservationIds: string[];
    deletedDailyPhotoIds?: string[];
    mediaAssets: IncomingMediaItem[];
    observations: IncomingObservationPayload[];
    dailyPhotos: IncomingDailyPhotoPayload[];
    knownMediaIds: string[];
  }
) {
  try {
    const now = new Date();
    const nowIso = now.toISOString();
    let pushedObservations = 0;
    let pushedPhotos = 0;

    // 1. Soft-delete observations and remove deleted daily photos requested by client (owned by uid)
    if (params.deletedObservationIds.length > 0) {
      const delIds = params.deletedObservationIds.map((id) => sanitizeId(id, 'obs')).slice(0, 500);
      await db
        .update(observations)
        .set({ deletedAt: nowIso, updatedAt: now })
        .where(and(eq(observations.ownerUid, uid), inArray(observations.id, delIds)));
    }
    if (Array.isArray(params.deletedDailyPhotoIds) && params.deletedDailyPhotoIds.length > 0) {
      const delDpIds = params.deletedDailyPhotoIds.map((id) => sanitizeId(id, 'dp')).slice(0, 500);
      await db
        .delete(dailyPhotos)
        .where(and(eq(dailyPhotos.ownerUid, uid), inArray(dailyPhotos.id, delDpIds)));
    }

    // 2. Batch-upsert uploaded media assets cleanly (skip existing IDs to avoid extra overhead)
    const incomingMedia = (params.mediaAssets || []).slice(0, 250);
    if (incomingMedia.length > 0) {
      const incomingIds = incomingMedia.map((m) => sanitizeId(m.id, 'media'));
      const existingMediaRows = await db
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(and(eq(mediaAssets.ownerUid, uid), inArray(mediaAssets.id, incomingIds)));
      const existingSet = new Set(existingMediaRows.map((r) => r.id));

      const mediaRowsToInsert = incomingMedia
        .map((m) => {
          const cleanId = sanitizeId(m.id, 'media');
          if (existingSet.has(cleanId) || !m.dataUrl || !m.dataUrl.startsWith('data:image/')) {
            return null;
          }
          const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
            m.mimeType === 'image/png' || m.mimeType === 'image/webp' ? m.mimeType : 'image/jpeg';
          return {
            id: cleanId,
            ownerUid: uid,
            mimeType,
            fingerprint: (m.fingerprint || '').slice(0, 200),
            caption: (m.caption || '').slice(0, 500),
            dataUrl: m.dataUrl,
            createdAt: now,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      for (let i = 0; i < mediaRowsToInsert.length; i += 20) {
        const chunk = mediaRowsToInsert.slice(i, i + 20);
        await db.insert(mediaAssets).values(chunk).onConflictDoNothing();
      }
    }

    // Load per-observation server revisions & processed clientOperationIds safely from workspaceStates payload
    const wsRows = await db
      .select({ payload: workspaceStates.payload, version: workspaceStates.version })
      .from(workspaceStates)
      .where(eq(workspaceStates.ownerUid, uid));
    const wsPayload = (wsRows?.[0]?.payload && typeof wsRows[0].payload === 'object'
      ? { ...wsRows[0].payload }
      : {}) as Record<string, unknown>;
    const rawSyncMeta = (wsPayload.__gemSyncMeta && typeof wsPayload.__gemSyncMeta === 'object'
      ? wsPayload.__gemSyncMeta
      : {}) as Partial<SyncLedgerMeta>;
    const syncMeta: SyncLedgerMeta = {
      revisions: { ...(rawSyncMeta.revisions || {}) },
      opIds: { ...(rawSyncMeta.opIds || {}) },
      workStates: { ...(rawSyncMeta.workStates || {}) },
      approvalStates: { ...(rawSyncMeta.approvalStates || {}) },
      assignedTos: { ...(rawSyncMeta.assignedTos || {}) },
      dueDates: { ...(rawSyncMeta.dueDates || {}) },
      reviewStages: { ...(rawSyncMeta.reviewStages || {}) },
      customFieldsByObs: { ...(rawSyncMeta.customFieldsByObs || {}) },
    };
    let syncMetaChanged = false;
    const conflictObsIds: string[] = [];
    const remoteDeletedObsIds: string[] = [];
    const appliedOperationIds: string[] = [];
    const serverRevisions: Record<string, number> = {};

    // 3. Validate & concurrently upsert observations with idempotency & revision-based optimistic concurrency (NO blind LWW)
    const incomingObs = (params.observations || []).slice(0, 1000);
    if (incomingObs.length > 0) {
      const obsIds = incomingObs.map((o) => sanitizeId(o.id, 'obs'));
      const existingObsRows = await db
        .select({
          id: observations.id,
          ownerUid: observations.ownerUid,
          clientUpdatedAt: observations.clientUpdatedAt,
          deletedAt: observations.deletedAt,
        })
        .from(observations)
        .where(and(eq(observations.ownerUid, uid), inArray(observations.id, obsIds)));
      const existingMap = new Map(existingObsRows.map((r) => [r.id, r]));

      const pendingObsWrites: Array<{
        cleanId: string;
        recordValues: {
          serialNumber: string;
          disciplineId: string;
          subDiscipline: string | null;
          targetModule: string;
          title: string;
          description: string;
          locationZone: string;
          drawingReference: string | null;
          pinX: number;
          pinY: number;
          status: string;
          priority: string;
          contractor: string | null;
          inspectorName: string | null;
          sourceDevice: string;
          photosMeta: StoredPhotoMeta[];
          pinShape: Record<string, unknown> | null;
          extraShapes: Array<Record<string, unknown>> | null;
          closedAt: string | null;
          clientCreatedAt: string;
          clientUpdatedAt: string;
          deletedAt: null;
          updatedAt: Date;
        };
      }> = [];

      for (const obs of incomingObs) {
        const cleanId = sanitizeId(obs.id, 'obs');
        const existing = existingMap.get(cleanId);
        const opId = obs.clientOperationId ? String(obs.clientOperationId).slice(0, 128) : '';

        // Idempotency: if this exact clientOperationId already succeeded, return clean ack without duplicating
        if (opId && syncMeta.opIds[cleanId] === opId) {
          appliedOperationIds.push(opId);
          serverRevisions[cleanId] = syncMeta.revisions[cleanId] || 1;
          continue;
        }

        const currentServerRev = syncMeta.revisions[cleanId] ?? (existing ? 1 : 0);

        // Remote deletion conflict guard: local had a previously synced revision (>0), but cloud deleted it
        if (existing && existing.deletedAt && typeof obs.baseRevision === 'number' && obs.baseRevision > 0) {
          remoteDeletedObsIds.push(cleanId);
          continue;
        }

        // Optimistic concurrency guard: reject silent overwrite when remote moved ahead of client's baseRevision
        if (
          existing &&
          !existing.deletedAt &&
          typeof obs.baseRevision === 'number' &&
          obs.baseRevision > 0 &&
          obs.baseRevision < currentServerRev
        ) {
          conflictObsIds.push(cleanId);
          serverRevisions[cleanId] = currentServerRev;
          continue;
        }

        const incomingUp = String(obs.updatedAt || obs.createdAt || nowIso).slice(0, 40);
        const safePhotosMeta: StoredPhotoMeta[] = Array.isArray(obs.photosMeta)
          ? obs.photosMeta.slice(0, 24).map((pm) => {
              const safeUrl = sanitizeSafePhotoUrl(pm.url);
              return {
                id: sanitizeId(pm.id, 'ph'),
                mediaId: sanitizeId(pm.mediaId, 'media'),
                ...(safeUrl ? { url: safeUrl } : {}),
                caption: pm.caption ? String(pm.caption).slice(0, 400) : undefined,
                stage: pm.stage === 'after' ? 'after' : pm.stage === 'reopen' ? 'reopen' : 'before',
                uploadedAt: pm.uploadedAt ? String(pm.uploadedAt).slice(0, 40) : undefined,
              };
            })
          : [];

        const recordValues = {
          serialNumber: String(obs.serialNumber || 'GEM-001').slice(0, 40),
          disciplineId: String(obs.disciplineId || 'arch').slice(0, 64),
          subDiscipline: obs.subDiscipline ? String(obs.subDiscipline).slice(0, 120) : null,
          targetModule: ['snaglist', 'photo_report', 'ir', 'gallery'].includes(String(obs.targetModule))
            ? String(obs.targetModule)
            : 'snaglist',
          title: String(obs.title || 'ملاحظة موقع').slice(0, 300),
          description: String(obs.description || '').slice(0, 5000),
          locationZone: String(obs.locationZone || 'Piazza').slice(0, 200),
          drawingReference: obs.drawingReference ? String(obs.drawingReference).slice(0, 200) : null,
          pinX: clampPct(obs.pin?.x ?? 50),
          pinY: clampPct(obs.pin?.y ?? 50),
          status: ['open', 'in_progress', 'verified', 'reopened', 'closed', 'disputed', 'distributed'].includes(
            String(obs.status)
          )
            ? String(obs.status)
            : 'open',
          priority: ['critical', 'high', 'medium', 'low'].includes(String(obs.priority))
            ? String(obs.priority)
            : 'medium',
          contractor: obs.contractor ? String(obs.contractor).slice(0, 200) : null,
          inspectorName: obs.inspectorName ? String(obs.inspectorName).slice(0, 200) : null,
          sourceDevice: ['mobile_field', 'desktop_pc', 'web'].includes(String(obs.sourceDevice))
            ? String(obs.sourceDevice)
            : 'web',
          photosMeta: safePhotosMeta,
          pinShape: obs.annotationShape || null,
          extraShapes: Array.isArray(obs.extraShapes) ? obs.extraShapes : null,
          closedAt: obs.closedAt ? String(obs.closedAt).slice(0, 40) : null,
          clientCreatedAt: String(obs.createdAt || nowIso.slice(0, 10)).slice(0, 40),
          clientUpdatedAt: incomingUp,
          deletedAt: null,
          updatedAt: now,
        };

        pendingObsWrites.push({ cleanId, recordValues });

        const nextRev = Math.max(currentServerRev + 1, typeof obs.revision === 'number' ? obs.revision : 1);
        syncMeta.revisions[cleanId] = nextRev;
        if (opId) {
          syncMeta.opIds[cleanId] = opId;
          appliedOperationIds.push(opId);
        }
        if (obs.workState) syncMeta.workStates[cleanId] = String(obs.workState).slice(0, 40);
        if (obs.approvalState) syncMeta.approvalStates[cleanId] = String(obs.approvalState).slice(0, 40);
        if (obs.assignedTo !== undefined && syncMeta.assignedTos) {
          const val = String(obs.assignedTo || '').trim().slice(0, 200);
          if (val) syncMeta.assignedTos[cleanId] = val;
          else delete syncMeta.assignedTos[cleanId];
        }
        if (obs.dueDate !== undefined && syncMeta.dueDates) {
          const val = String(obs.dueDate || '').trim().slice(0, 40);
          if (val) syncMeta.dueDates[cleanId] = val;
          else delete syncMeta.dueDates[cleanId];
        }
        if (obs.reviewStage !== undefined && syncMeta.reviewStages) {
          const val = String(obs.reviewStage || '').trim().slice(0, 40);
          if (val) syncMeta.reviewStages[cleanId] = val;
          else delete syncMeta.reviewStages[cleanId];
        }
        if (obs.customFields && typeof obs.customFields === 'object' && !Array.isArray(obs.customFields) && syncMeta.customFieldsByObs) {
          const cleanCustom: Record<string, string> = {};
          for (const [ck, cv] of Object.entries(obs.customFields).slice(0, 20)) {
            const keyStr = String(ck || '').trim().slice(0, 80);
            if (keyStr) cleanCustom[keyStr] = String(cv ?? '').slice(0, 500);
          }
          if (Object.keys(cleanCustom).length > 0) syncMeta.customFieldsByObs[cleanId] = cleanCustom;
          else delete syncMeta.customFieldsByObs[cleanId];
        } else if (obs.customFields === undefined && syncMeta.customFieldsByObs) {
          delete syncMeta.customFieldsByObs[cleanId];
        }
        serverRevisions[cleanId] = nextRev;
        syncMetaChanged = true;
        pushedObservations += 1;
      }

      for (let i = 0; i < pendingObsWrites.length; i += 15) {
        const chunk = pendingObsWrites.slice(i, i + 15);
        await Promise.all(
          chunk.map((item) =>
            db
              .insert(observations)
              .values({
                id: item.cleanId,
                ownerUid: uid,
                ...item.recordValues,
                createdAt: now,
              })
              .onConflictDoUpdate({
                target: observations.id,
                set: item.recordValues,
              })
          )
        );
      }
    }

    // 4. Concurrently upsert daily photos in safe chunks
    const incomingDp = (params.dailyPhotos || []).slice(0, 1000);
    if (incomingDp.length > 0) {
      for (let i = 0; i < incomingDp.length; i += 15) {
        const chunk = incomingDp.slice(i, i + 15);
        await Promise.all(
          chunk.map((dp) => {
            const cleanId = sanitizeId(dp.id, 'dp');
            const cleanMediaId = sanitizeId(dp.mediaId, 'media');
            const dpValues = {
              date: String(dp.date || nowIso.slice(0, 10)).slice(0, 20),
              time: String(dp.time || '09:00').slice(0, 20),
              zone: String(dp.zone || 'Piazza').slice(0, 200),
              disciplineId: String(dp.disciplineId || 'arch').slice(0, 64),
              subDiscipline: dp.subDiscipline ? String(dp.subDiscipline).slice(0, 120) : null,
              targetModule: ['snaglist', 'photo_report', 'ir', 'gallery'].includes(String(dp.targetModule))
                ? String(dp.targetModule)
                : 'snaglist',
              caption: String(dp.caption || '').slice(0, 500),
              source: ['site_camera', 'whatsapp', 'consultant', 'contractor', 'archive'].includes(String(dp.source))
                ? String(dp.source)
                : 'site_camera',
              mediaId: cleanMediaId,
              linkedObservationId: dp.linkedObservationId ? sanitizeId(dp.linkedObservationId, 'obs') : null,
              linkedSerialNumber: dp.linkedSerialNumber ? String(dp.linkedSerialNumber).slice(0, 40) : null,
              keywords: Array.isArray(dp.keywords) ? dp.keywords.slice(0, 12).map((k) => String(k).slice(0, 60)) : [],
              clientUpdatedAt: String(dp.updatedAt || nowIso).slice(0, 40),
              updatedAt: now,
            };
            pushedPhotos += 1;
            return db
              .insert(dailyPhotos)
              .values({
                id: cleanId,
                ownerUid: uid,
                ...dpValues,
                createdAt: now,
              })
              .onConflictDoUpdate({
                target: dailyPhotos.id,
                set: dpValues,
              });
          })
        );
      }
    }

    const justUploadedMediaIds = new Set<string>();
    if (incomingMedia.length > 0) {
      incomingMedia.forEach((m) => justUploadedMediaIds.add(sanitizeId(m.id, 'media')));
    }

    // 5. Fetch authoritative user records & ONLY missing media assets (not already cached in client IDB)
    const [remoteObservations, remoteDailyPhotos, softDeletedObs] = await Promise.all([
      db
        .select()
        .from(observations)
        .where(and(eq(observations.ownerUid, uid), isNull(observations.deletedAt)))
        .orderBy(desc(observations.updatedAt)),
      db
        .select()
        .from(dailyPhotos)
        .where(eq(dailyPhotos.ownerUid, uid))
        .orderBy(desc(dailyPhotos.updatedAt)),
      db
        .select({ id: observations.id })
        .from(observations)
        .where(and(eq(observations.ownerUid, uid), isNotNull(observations.deletedAt))),
    ]);

    const knownMediaSet = new Set([
      ...(params.knownMediaIds || []).map((id) => sanitizeId(id, 'media')),
      ...justUploadedMediaIds,
    ]);
    const neededMediaIds = new Set<string>();
    for (const o of remoteObservations) {
      for (const pm of o.photosMeta || []) {
        if (pm.mediaId && !knownMediaSet.has(pm.mediaId)) neededMediaIds.add(pm.mediaId);
      }
    }
    for (const dp of remoteDailyPhotos) {
      if (dp.mediaId && !knownMediaSet.has(dp.mediaId)) neededMediaIds.add(dp.mediaId);
    }

    let missingMedia: Array<{ id: string; dataUrl: string; caption: string | null; mimeType: string }> = [];
    if (neededMediaIds.size > 0) {
      const idsToFetch = Array.from(neededMediaIds).slice(0, 1000);
      for (let i = 0; i < idsToFetch.length; i += 250) {
        const chunkIds = idsToFetch.slice(i, i + 250);
        const rows = await db
          .select({
            id: mediaAssets.id,
            dataUrl: mediaAssets.dataUrl,
            caption: mediaAssets.caption,
            mimeType: mediaAssets.mimeType,
          })
          .from(mediaAssets)
          .where(and(eq(mediaAssets.ownerUid, uid), inArray(mediaAssets.id, chunkIds)));
        missingMedia.push(...rows);
      }
    }

    if (syncMetaChanged) {
      const updatedWsPayload = {
        ...wsPayload,
        __gemSyncMeta: syncMeta,
      };
      await db
        .insert(workspaceStates)
        .values({
          ownerUid: uid,
          payload: updatedWsPayload,
          version: wsRows?.[0]?.version ? wsRows[0].version + 1 : 1,
          sourceDevice: 'sync',
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: workspaceStates.ownerUid,
          set: {
            payload: updatedWsPayload,
            updatedAt: now,
          },
        });
    }

    const enrichedRemoteObservations = remoteObservations.map((r) => ({
      ...r,
      revision: syncMeta.revisions[r.id] ?? 1,
      workState: syncMeta.workStates[r.id],
      approvalState: syncMeta.approvalStates[r.id],
      clientOperationId: syncMeta.opIds[r.id],
      assignedTo: syncMeta.assignedTos?.[r.id],
      dueDate: syncMeta.dueDates?.[r.id],
      reviewStage: syncMeta.reviewStages?.[r.id],
      customFields: syncMeta.customFieldsByObs?.[r.id],
      serverUpdatedAtMs: r.updatedAt instanceof Date ? r.updatedAt.getTime() : 0,
    }));

    return {
      pushedObservations,
      pushedPhotos,
      remoteObservations: enrichedRemoteObservations,
      remoteDailyPhotos,
      deletedObservationIds: softDeletedObs.map((r) => r.id),
      conflictObsIds,
      remoteDeletedObsIds,
      appliedOperationIds,
      serverRevisions,
      missingMedia,
      syncedAt: nowIso,
    };
  } catch (error) {
    console.error('syncUserRecords failed:', error);
    throw new Error('Failed to synchronize project records with Cloud SQL.', { cause: error });
  }
}

export async function saveWorkspaceState(
  uid: string,
  payload: Record<string, unknown>,
  sourceDevice: string,
  version = 1
) {
  try {
    const now = new Date();
    const existing = await db
      .select({ version: workspaceStates.version, payload: workspaceStates.payload })
      .from(workspaceStates)
      .where(eq(workspaceStates.ownerUid, uid));
    const nextVersion = existing[0] ? Math.max(existing[0].version + 1, version) : Math.max(1, version);
    const existingPayload =
      existing[0]?.payload && typeof existing[0].payload === 'object' ? existing[0].payload : {};
    const preservedMeta = (existingPayload as Record<string, unknown>).__gemSyncMeta;
    const mergedPayload: Record<string, unknown> = {
      ...payload,
      ...(preservedMeta ? { __gemSyncMeta: preservedMeta } : {}),
    };

    await db
      .insert(workspaceStates)
      .values({
        ownerUid: uid,
        payload: mergedPayload,
        version: nextVersion,
        sourceDevice: sourceDevice.slice(0, 40),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: workspaceStates.ownerUid,
        set: {
          payload: mergedPayload,
          version: nextVersion,
          sourceDevice: sourceDevice.slice(0, 40),
          updatedAt: now,
        },
      });
    return { version: nextVersion, updatedAt: now.toISOString() };
  } catch (error) {
    console.error('saveWorkspaceState failed:', error);
    throw new Error('Failed to save workspace state.', { cause: error });
  }
}

export async function loadWorkspaceState(uid: string) {
  try {
    const rows = await db
      .select()
      .from(workspaceStates)
      .where(eq(workspaceStates.ownerUid, uid));
    const row = rows[0];
    if (!row) return null;
    if (row.payload && typeof row.payload === 'object' && '__gemSyncMeta' in row.payload) {
      const { __gemSyncMeta: _meta, ...cleanPayload } = row.payload as Record<string, unknown>;
      return { ...row, payload: cleanPayload };
    }
    return row;
  } catch (error) {
    console.error('loadWorkspaceState failed:', error);
    throw new Error('Failed to load workspace state.', { cause: error });
  }
}

// Team Collaboration Repository (PostgreSQL RBAC)
export async function createTeamWorkspaceRepo(
  uid: string,
  displayName: string,
  workspaceName: string,
  customJoinCode?: string
) {
  try {
    const now = new Date();
    const workspaceId = sanitizeId(`ws-${uid.slice(0, 8)}-${Date.now().toString(36)}`, 'ws');
    const rawCode = String(customJoinCode || `GEM-${Math.random().toString(36).slice(2, 6).toUpperCase()}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 24);
    const joinCode = rawCode.length >= 4 ? rawCode : `GEM-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const cleanName = (workspaceName || 'فريق العمل الميداني — المتحف المصري الكبير').trim().slice(0, 160);

    await db.insert(teamWorkspaces).values({
      id: workspaceId,
      ownerUid: uid,
      name: cleanName,
      joinCode,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(teamMembers).values({
      workspaceId,
      uid,
      role: 'owner',
      displayName: (displayName || 'Lead Consultant').slice(0, 120),
      createdAt: now,
      updatedAt: now,
    });

    return { workspaceId, name: cleanName, joinCode, role: 'owner' as const };
  } catch (error) {
    console.error('createTeamWorkspaceRepo failed:', error);
    throw new Error('Failed to create team workspace.', { cause: error });
  }
}

export async function joinTeamWorkspaceRepo(
  uid: string,
  displayName: string,
  workspaceId: string,
  joinCode: string
) {
  try {
    const cleanWsId = sanitizeId(workspaceId, 'ws');
    const cleanCode = String(joinCode || '').trim().slice(0, 24);
    const wsRows = await db
      .select()
      .from(teamWorkspaces)
      .where(eq(teamWorkspaces.id, cleanWsId));
    const ws = wsRows[0];
    if (!ws) {
      throw new Error('TEAM_NOT_FOUND');
    }

    const existingMem = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.workspaceId, cleanWsId), eq(teamMembers.uid, uid)));

    if (existingMem[0]) {
      return {
        workspaceId: cleanWsId,
        name: ws.name,
        role: existingMem[0].role,
      };
    }

    if (ws.joinCode !== cleanCode) {
      throw new Error('INVALID_JOIN_CODE');
    }

    const now = new Date();
    await db.insert(teamMembers).values({
      workspaceId: cleanWsId,
      uid,
      role: 'site_engineer',
      displayName: (displayName || 'Site Engineer').slice(0, 120),
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceId: cleanWsId,
      name: ws.name,
      role: 'site_engineer',
    };
  } catch (error: any) {
    if (error?.message === 'TEAM_NOT_FOUND' || error?.message === 'INVALID_JOIN_CODE') {
      throw error;
    }
    console.error('joinTeamWorkspaceRepo failed:', error);
    throw new Error('Failed to join team workspace.', { cause: error });
  }
}

export async function getMemberRole(workspaceId: string, uid: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ role: teamMembers.role })
      .from(teamMembers)
      .where(and(eq(teamMembers.workspaceId, sanitizeId(workspaceId, 'ws')), eq(teamMembers.uid, uid)));
    return rows[0]?.role || null;
  } catch (error) {
    console.error('getMemberRole failed:', error);
    throw new Error('Failed to verify workspace membership.', { cause: error });
  }
}

export async function listTeamMembersRepo(workspaceId: string) {
  try {
    const cleanWsId = sanitizeId(workspaceId, 'ws');
    return await db
      .select({
        uid: teamMembers.uid,
        role: teamMembers.role,
        displayName: teamMembers.displayName,
        updatedAt: teamMembers.updatedAt,
      })
      .from(teamMembers)
      .where(eq(teamMembers.workspaceId, cleanWsId));
  } catch (error) {
    console.error('listTeamMembersRepo failed:', error);
    throw new Error('Failed to list team members.', { cause: error });
  }
}

export async function updateTeamMemberRoleRepo(
  workspaceId: string,
  memberUid: string,
  role: string,
  displayName?: string
) {
  try {
    const cleanWsId = sanitizeId(workspaceId, 'ws');
    const safeRole = ['owner', 'consultant', 'site_engineer', 'viewer'].includes(role)
      ? role
      : 'site_engineer';
    await db
      .update(teamMembers)
      .set({
        role: safeRole,
        ...(displayName ? { displayName: displayName.slice(0, 120) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(teamMembers.workspaceId, cleanWsId), eq(teamMembers.uid, memberUid)));
  } catch (error) {
    console.error('updateTeamMemberRoleRepo failed:', error);
    throw new Error('Failed to update member role.', { cause: error });
  }
}

export async function removeTeamMemberRepo(
  workspaceId: string,
  memberUid: string
) {
  try {
    const cleanWsId = sanitizeId(workspaceId, 'ws');
    await db
      .delete(teamMembers)
      .where(and(eq(teamMembers.workspaceId, cleanWsId), eq(teamMembers.uid, memberUid)));
  } catch (error) {
    console.error('removeTeamMemberRepo failed:', error);
    throw new Error('Failed to remove team member.', { cause: error });
  }
}

export async function syncTeamObservationsRepo(
  uid: string,
  workspaceId: string,
  role: string,
  incoming: IncomingObservationPayload[]
) {
  try {
    const cleanWsId = sanitizeId(workspaceId, 'ws');
    const now = new Date();
    const nowIso = now.toISOString();
    const canWrite = role === 'owner' || role === 'consultant' || role === 'site_engineer';

    const existingRemote = await db
      .select()
      .from(teamObservations)
      .where(eq(teamObservations.workspaceId, cleanWsId));
    const remoteMap = new Map(existingRemote.map((r) => [r.id, r]));

    let pushed = 0;
    if (canWrite && Array.isArray(incoming)) {
      for (const obs of incoming.slice(0, 200)) {
        const cleanId = sanitizeId(obs.id, 'obs');
        const rem = remoteMap.get(cleanId);
        const localUp = String(obs.updatedAt || obs.createdAt || nowIso).slice(0, 40);
        if (rem && rem.clientUpdatedAt && localUp <= rem.clientUpdatedAt) continue;

        const safeStatus =
          role === 'site_engineer' && rem
            ? ['open', 'in_progress', 'verified'].includes(String(obs.status))
              ? String(obs.status)
              : 'in_progress'
            : ['open', 'in_progress', 'verified', 'reopened', 'closed', 'disputed', 'distributed'].includes(
                String(obs.status)
              )
            ? String(obs.status)
            : 'open';

        if (!rem) {
          await db.insert(teamObservations).values({
            id: cleanId,
            workspaceId: cleanWsId,
            authorUid: uid,
            serialNumber: String(obs.serialNumber || 'GEM-001').slice(0, 40),
            disciplineId: String(obs.disciplineId || 'arch').slice(0, 64),
            subDiscipline: obs.subDiscipline ? String(obs.subDiscipline).slice(0, 120) : null,
            title: String(obs.title || 'ملاحظة فريق').slice(0, 300),
            description: String(obs.description || '').slice(0, 4000),
            locationZone: String(obs.locationZone || 'Piazza').slice(0, 200),
            pinX: clampPct(obs.pin?.x ?? 50),
            pinY: clampPct(obs.pin?.y ?? 50),
            status: safeStatus,
            priority: ['critical', 'high', 'medium', 'low'].includes(String(obs.priority))
              ? String(obs.priority)
              : 'medium',
            contractor: obs.contractor ? String(obs.contractor).slice(0, 200) : null,
            inspectorName: obs.inspectorName ? String(obs.inspectorName).slice(0, 200) : null,
            closedAt: obs.closedAt ? String(obs.closedAt).slice(0, 40) : null,
            clientUpdatedAt: localUp,
            createdAt: now,
            updatedAt: now,
          });
          pushed += 1;
        } else {
          await db
            .update(teamObservations)
            .set({
              title: String(obs.title || rem.title).slice(0, 300),
              description: String(obs.description || '').slice(0, 4000),
              locationZone: String(obs.locationZone || rem.locationZone).slice(0, 200),
              subDiscipline: obs.subDiscipline ? String(obs.subDiscipline).slice(0, 120) : rem.subDiscipline,
              pinX: clampPct(obs.pin?.x ?? rem.pinX),
              pinY: clampPct(obs.pin?.y ?? rem.pinY),
              status: safeStatus,
              priority: ['critical', 'high', 'medium', 'low'].includes(String(obs.priority))
                ? String(obs.priority)
                : rem.priority,
              ...(role !== 'site_engineer'
                ? {
                    serialNumber: String(obs.serialNumber || rem.serialNumber).slice(0, 40),
                    disciplineId: String(obs.disciplineId || rem.disciplineId).slice(0, 64),
                    contractor: obs.contractor ? String(obs.contractor).slice(0, 200) : rem.contractor,
                    inspectorName: obs.inspectorName ? String(obs.inspectorName).slice(0, 200) : rem.inspectorName,
                    closedAt: obs.closedAt ? String(obs.closedAt).slice(0, 40) : rem.closedAt,
                  }
                : {}),
              clientUpdatedAt: localUp,
              updatedAt: now,
            })
            .where(and(eq(teamObservations.id, cleanId), eq(teamObservations.workspaceId, cleanWsId)));
          pushed += 1;
        }
      }
    }

    const latestRemote = await db
      .select()
      .from(teamObservations)
      .where(eq(teamObservations.workspaceId, cleanWsId))
      .orderBy(desc(teamObservations.updatedAt));

    return { pushed, remoteObservations: latestRemote };
  } catch (error) {
    console.error('syncTeamObservationsRepo failed:', error);
    throw new Error('Failed to synchronize team observations.', { cause: error });
  }
}

export interface SqlWhatsappInboxInput {
  id: string;
  receivedAt: string;
  consumedAt?: string | null;
  senderName: string;
  senderPhone: string;
  rawText: string;
  sourceMethod: string;
  attachments?: unknown;
  aiSuggestion?: unknown;
  payload?: Record<string, unknown> | null;
}

export async function enqueueSqlWhatsappItems(items: SqlWhatsappInboxInput[]): Promise<void> {
  if (!items.length) return;
  const now = new Date();
  for (const item of items) {
    await db
      .insert(whatsappInbox)
      .values({
        id: sanitizeId(item.id, 'wa-hook'),
        receivedAt: String(item.receivedAt || now.toISOString()).slice(0, 64),
        consumedAt: item.consumedAt ?? null,
        senderName: String(item.senderName || 'Site Contact').slice(0, 200),
        senderPhone: String(item.senderPhone || '').slice(0, 80),
        rawText: String(item.rawText || '').slice(0, 8000),
        sourceMethod: String(item.sourceMethod || 'webhook').slice(0, 40),
        attachments: Array.isArray(item.attachments) ? (item.attachments as Array<Record<string, unknown>>) : [],
        aiSuggestion: (item.aiSuggestion as Record<string, unknown> | null) ?? null,
        payload: item.payload ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: whatsappInbox.id });
  }
}

export async function listUnconsumedSqlWhatsappItems() {
  return db
    .select()
    .from(whatsappInbox)
    .where(isNull(whatsappInbox.consumedAt))
    .orderBy(desc(whatsappInbox.createdAt));
}

export async function ackSqlWhatsappItems(
  ids: string[],
  consumedIso = new Date().toISOString()
): Promise<{ acknowledgedIds: string[]; remainingCount: number }> {
  const cleanIds = ids.map((id) => sanitizeId(id, 'wa')).filter(Boolean);
  if (cleanIds.length > 0) {
    await db
      .update(whatsappInbox)
      .set({ consumedAt: consumedIso, updatedAt: new Date() })
      .where(and(inArray(whatsappInbox.id, cleanIds), isNull(whatsappInbox.consumedAt)));
  }

  // Purge consumed rows older than 7 days
  const cutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const staleRows = await db
    .select({ id: whatsappInbox.id, consumedAt: whatsappInbox.consumedAt })
    .from(whatsappInbox)
    .where(isNotNull(whatsappInbox.consumedAt));
  const toDelete = staleRows
    .filter((r) => r.consumedAt && r.consumedAt < cutoffIso)
    .map((r) => r.id);
  if (toDelete.length > 0) {
    await db.delete(whatsappInbox).where(inArray(whatsappInbox.id, toDelete));
  }

  const remaining = await db
    .select({ id: whatsappInbox.id })
    .from(whatsappInbox)
    .where(isNull(whatsappInbox.consumedAt));

  return {
    acknowledgedIds: cleanIds,
    remainingCount: remaining.length,
  };
}

