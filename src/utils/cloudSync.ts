import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DailyPhoto, Observation, ObservationPriority, ObservationStatus } from '../types';
import { compressImage } from './imageCompressor';
import { idbGet, idbSet, V6_STORE_KEYS } from './storageEngine';

export interface PendingSyncQueue {
  observationIds: string[];
  dailyPhotoIds: string[];
  deletedObservationIds: string[];
}

export interface SyncResultSummary {
  pushedObservations: number;
  pushedPhotos: number;
  pulledObservations: number;
  pulledPhotos: number;
  mergedObservations: Observation[];
  mergedDailyPhotos: DailyPhoto[];
  syncedAt: string;
}

const MAX_CLOUD_DATAURL_CHARS = 480_000;

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'rec'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 110);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

export function detectDeviceSource(): 'mobile_field' | 'desktop_pc' | 'web' {
  if (typeof window === 'undefined') return 'web';
  if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
    return 'desktop_pc';
  }
  const isTouchSmall = window.innerWidth < 820 || /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  return isTouchSmall ? 'mobile_field' : 'web';
}

export async function prepareImageForCloud(srcUrl: string): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | null> {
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

export async function loadPendingSyncQueue(): Promise<PendingSyncQueue> {
  const existing = await idbGet<PendingSyncQueue>(V6_STORE_KEYS.PENDING_CLOUD_SYNC);
  return {
    observationIds: Array.isArray(existing?.observationIds) ? existing.observationIds : [],
    dailyPhotoIds: Array.isArray(existing?.dailyPhotoIds) ? existing.dailyPhotoIds : [],
    deletedObservationIds: Array.isArray(existing?.deletedObservationIds) ? existing.deletedObservationIds : [],
  };
}

export async function savePendingSyncQueue(q: PendingSyncQueue): Promise<void> {
  await idbSet(V6_STORE_KEYS.PENDING_CLOUD_SYNC, {
    observationIds: Array.from(new Set(q.observationIds)),
    dailyPhotoIds: Array.from(new Set(q.dailyPhotoIds)),
    deletedObservationIds: Array.from(new Set(q.deletedObservationIds)),
  });
}

export async function enqueuePendingSync(item: {
  observationId?: string;
  dailyPhotoId?: string;
  dailyPhotoIds?: string[];
  deletedObservationId?: string;
}): Promise<PendingSyncQueue> {
  const q = await loadPendingSyncQueue();
  if (item.observationId && !q.observationIds.includes(item.observationId)) {
    q.observationIds.push(item.observationId);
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
  await savePendingSyncQueue(q);
  return q;
}

export async function ensureUserAnchor(user: User, deviceLabel?: string): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || user.email || 'GEM Engineer').slice(0, 120);
    if (!snap.exists()) {
      await setDoc(userRef, {
        ownerId: uid,
        displayName,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const privPath = `users/${uid}/private/info`;
  const privRef = doc(db, 'users', uid, 'private', 'info');
  try {
    const privSnap = await getDoc(privRef);
    const email = (user.email || '').slice(0, 256);
    const lastDevice = (deviceLabel || detectDeviceSource()).slice(0, 120);
    if (!privSnap.exists()) {
      await setDoc(privRef, {
        ownerId: uid,
        email,
        lastDevice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privRef, {
        email,
        lastDevice,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privPath);
  }
}

async function uploadMediaChunkIfNeeded(
  uid: string,
  chunkId: string,
  srcUrl: string,
  caption: string
): Promise<string | null> {
  const cleanId = sanitizeFirestoreId(chunkId, 'media');
  const prepared = await prepareImageForCloud(srcUrl);
  if (!prepared) return null;

  const chunkPath = `users/${uid}/mediaChunks/${cleanId}`;
  const chunkRef = doc(db, 'users', uid, 'mediaChunks', cleanId);
  try {
    const existingSnap = await getDoc(chunkRef);
    if (!existingSnap.exists()) {
      await setDoc(chunkRef, {
        id: cleanId,
        ownerId: uid,
        mimeType: prepared.mimeType,
        caption: String(caption || '').slice(0, 500),
        dataUrl: prepared.dataUrl,
        createdAt: serverTimestamp(),
      });
    }
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, chunkPath);
  }
}

export async function pushObservationToCloud(
  uid: string,
  obs: Observation,
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web' = detectDeviceSource()
): Promise<void> {
  const cleanObsId = sanitizeFirestoreId(obs.id, 'obs');
  const obsPath = `users/${uid}/observations/${cleanObsId}`;
  const obsRef = doc(db, 'users', uid, 'observations', cleanObsId);

  const uploadedMediaIds: string[] = [];
  const photos = Array.isArray(obs.photos) ? obs.photos.slice(0, 8) : [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const src = p.annotatedUrl || p.markedUpUrl || p.originalUrl;
    if (!src || !src.startsWith('data:image/')) continue;
    const cid = sanitizeFirestoreId(p.id || `${cleanObsId}-ph-${i}`, 'ph');
    const uploadedId = await uploadMediaChunkIfNeeded(uid, cid, src, p.caption || obs.title || '');
    if (uploadedId) uploadedMediaIds.push(uploadedId);
  }

  const validStatuses: ObservationStatus[] = [
    'open',
    'in_progress',
    'verified',
    'reopened',
    'closed',
    'disputed',
    'distributed',
  ];
  const validPriorities: ObservationPriority[] = ['critical', 'high', 'medium', 'low'];

  const safeStatus: ObservationStatus = validStatuses.includes(obs.status) ? obs.status : 'open';
  const safePriority: ObservationPriority =
    obs.priority && validPriorities.includes(obs.priority) ? obs.priority : 'medium';

  const clampPct = (n: number) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return 50;
    return Math.max(0, Math.min(100, Number(num.toFixed(2))));
  };

  const nowIso = new Date().toISOString().slice(0, 40);
  const mutablePayload = {
    serialNumber: String(obs.serialNumber || 'GEM-001').slice(0, 40),
    disciplineId: String(obs.disciplineId || 'arch').slice(0, 64),
    title: String(obs.title || 'ملاحظة موقع').slice(0, 300),
    description: String(obs.description || '').slice(0, 4000),
    locationZone: String(obs.locationZone || 'Piazza').slice(0, 200),
    drawingReference: String(obs.drawingReference || '').slice(0, 200),
    pinX: clampPct(obs.pin?.x ?? 50),
    pinY: clampPct(obs.pin?.y ?? 50),
    status: safeStatus,
    priority: safePriority,
    contractor: String(obs.contractor || '').slice(0, 200),
    inspectorName: String(obs.inspectorName || '').slice(0, 200),
    sourceDevice: obs.sourceDevice || sourceDevice,
    photoMediaIds: uploadedMediaIds.slice(0, 8),
    clientUpdatedAt: String(obs.updatedAt || nowIso).slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(obsRef);
    if (!existingSnap.exists()) {
      await setDoc(obsRef, {
        id: cleanObsId,
        ownerId: uid,
        ...mutablePayload,
        clientCreatedAt: String(obs.createdAt || nowIso.slice(0, 10)).slice(0, 40),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(obsRef, mutablePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, obsPath);
  }
}

export async function pushDailyPhotoToCloud(uid: string, photo: DailyPhoto): Promise<boolean> {
  const cleanPhotoId = sanitizeFirestoreId(photo.id, 'dp');
  const src = photo.annotatedUrl || photo.url;
  if (!src || !src.startsWith('data:image/')) {
    return false;
  }

  const chunkId = sanitizeFirestoreId(`dp-chunk-${cleanPhotoId}`, 'dpc');
  const uploadedChunkId = await uploadMediaChunkIfNeeded(uid, chunkId, src, photo.caption || '');
  if (!uploadedChunkId) return false;

  const validSources = ['site_camera', 'whatsapp', 'consultant', 'contractor', 'archive'] as const;
  const safeSource =
    photo.source && (validSources as readonly string[]).includes(photo.source)
      ? photo.source
      : 'site_camera';

  const photoPath = `users/${uid}/dailyPhotos/${cleanPhotoId}`;
  const photoRef = doc(db, 'users', uid, 'dailyPhotos', cleanPhotoId);

  try {
    const snap = await getDoc(photoRef);
    if (!snap.exists()) {
      await setDoc(photoRef, {
        id: cleanPhotoId,
        ownerId: uid,
        date: String(photo.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
        time: String(photo.time || '09:00').slice(0, 20),
        zone: String(photo.zone || 'Piazza').slice(0, 200),
        disciplineId: String(photo.disciplineId || 'arch').slice(0, 64),
        caption: String(photo.caption || '').slice(0, 500),
        source: safeSource,
        mediaChunkId: uploadedChunkId,
        linkedObservationId: String(photo.linkedObservationId || '').slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(photoRef, {
        zone: String(photo.zone || 'Piazza').slice(0, 200),
        disciplineId: String(photo.disciplineId || 'arch').slice(0, 64),
        caption: String(photo.caption || '').slice(0, 500),
        linkedObservationId: String(photo.linkedObservationId || '').slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, photoPath);
  }
}

export async function syncAllWithCloud(
  user: User,
  localObservations: Observation[],
  localDailyPhotos: DailyPhoto[],
  pushAllUserItems = false
): Promise<SyncResultSummary> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const sourceDevice = detectDeviceSource();

  await ensureUserAnchor(user, sourceDevice);

  const pending = await loadPendingSyncQueue();

  // 1. Process cloud deletions if queued locally
  for (const delId of pending.deletedObservationIds) {
    const cleanId = sanitizeFirestoreId(delId, 'obs');
    const delPath = `users/${uid}/observations/${cleanId}`;
    const delRef = doc(db, 'users', uid, 'observations', cleanId);
    try {
      const delSnap = await getDoc(delRef);
      if (delSnap.exists()) {
        await deleteDoc(delRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, delPath);
    }
  }

  // 2. Push pending or newly captured mobile/local observations
  const obsToPush = localObservations.filter(
    (o) =>
      pending.observationIds.includes(o.id) ||
      o.syncStatus === 'pending_sync' ||
      (pushAllUserItems && o.photos?.some((p) => p.originalUrl?.startsWith('data:image/'))) ||
      (pushAllUserItems && o.sourceDevice === 'mobile_field')
  );

  let pushedObservations = 0;
  for (const obs of obsToPush) {
    await pushObservationToCloud(uid, obs, sourceDevice);
    pushedObservations += 1;
  }

  // 3. Push pending or local data-URL daily photos
  const photosToPush = localDailyPhotos.filter(
    (p) =>
      (pending.dailyPhotoIds.includes(p.id) || p.syncStatus === 'pending_sync' || pushAllUserItems) &&
      (p.annotatedUrl || p.url || '').startsWith('data:image/')
  );

  let pushedPhotos = 0;
  for (const dp of photosToPush.slice(0, 30)) {
    const ok = await pushDailyPhotoToCloud(uid, dp);
    if (ok) pushedPhotos += 1;
  }

  // Clear pending queue now that local mutations reached Firestore
  await savePendingSyncQueue({ observationIds: [], dailyPhotoIds: [], deletedObservationIds: [] });

  // 4. Pull remote observations
  const obsListPath = `users/${uid}/observations`;
  let remoteObsDocs: any[] = [];
  try {
    const obsQuery = query(collection(db, 'users', uid, 'observations'), where('ownerId', '==', uid));
    const snap = await getDocs(obsQuery);
    remoteObsDocs = snap.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, obsListPath);
  }

  const localObsMap = new Map(localObservations.map((o) => [sanitizeFirestoreId(o.id, 'obs'), o]));
  let pulledObservations = 0;

  for (const r of remoteObsDocs) {
    const cleanId = sanitizeFirestoreId(r.id, 'obs');
    const existingLocal = localObsMap.get(cleanId);
    const remoteUpdatedStr = String(r.clientUpdatedAt || '');
    const localUpdatedStr = String(existingLocal?.updatedAt || existingLocal?.createdAt || '');

    const shouldPull = !existingLocal || (remoteUpdatedStr && remoteUpdatedStr > localUpdatedStr);
    if (!shouldPull) {
      if (existingLocal && obsToPush.some((p) => p.id === existingLocal.id)) {
        localObsMap.set(cleanId, { ...existingLocal, syncStatus: 'synced' });
      }
      continue;
    }

    const mediaIds: string[] = Array.isArray(r.photoMediaIds) ? r.photoMediaIds.slice(0, 8) : [];
    const hydratedPhotos: Observation['photos'] = existingLocal?.photos ? [...existingLocal.photos] : [];

    for (const mid of mediaIds) {
      const cleanMid = sanitizeFirestoreId(mid, 'media');
      if (hydratedPhotos.some((p) => sanitizeFirestoreId(p.id, 'media') === cleanMid)) continue;
      const chunkPath = `users/${uid}/mediaChunks/${cleanMid}`;
      try {
        const cSnap = await getDoc(doc(db, 'users', uid, 'mediaChunks', cleanMid));
        if (cSnap.exists()) {
          const cData = cSnap.data();
          hydratedPhotos.push({
            id: cleanMid,
            originalUrl: String(cData.dataUrl || ''),
            caption: String(cData.caption || ''),
            uploadedAt: String(r.clientUpdatedAt || new Date().toISOString().slice(0, 16)),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, chunkPath);
      }
    }

    const hydratedObs: Observation = {
      ...(existingLocal || {}),
      id: existingLocal?.id || cleanId,
      serialNumber: String(r.serialNumber || 'GEM-001'),
      disciplineId: String(r.disciplineId || 'arch'),
      title: String(r.title || 'ملاحظة ميدانية'),
      description: String(r.description || ''),
      locationZone: String(r.locationZone || 'Piazza'),
      drawingReference: r.drawingReference ? String(r.drawingReference) : existingLocal?.drawingReference,
      pin: {
        x: typeof r.pinX === 'number' ? r.pinX : 50,
        y: typeof r.pinY === 'number' ? r.pinY : 50,
      },
      status: r.status || 'open',
      priority: r.priority || 'medium',
      contractor: r.contractor ? String(r.contractor) : existingLocal?.contractor,
      inspectorName: r.inspectorName ? String(r.inspectorName) : existingLocal?.inspectorName,
      photos: hydratedPhotos,
      createdAt: String(r.clientCreatedAt || existingLocal?.createdAt || new Date().toISOString().slice(0, 10)),
      updatedAt: String(r.clientUpdatedAt || new Date().toISOString()),
      sourceDevice: r.sourceDevice || 'mobile_field',
      syncStatus: 'synced',
    };

    localObsMap.set(cleanId, hydratedObs);
    pulledObservations += 1;
  }

  // 5. Pull remote daily photos
  const dpListPath = `users/${uid}/dailyPhotos`;
  let remoteDpDocs: any[] = [];
  try {
    const dpQuery = query(collection(db, 'users', uid, 'dailyPhotos'), where('ownerId', '==', uid));
    const snap = await getDocs(dpQuery);
    remoteDpDocs = snap.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, dpListPath);
  }

  const localDpMap = new Map(localDailyPhotos.map((p) => [sanitizeFirestoreId(p.id, 'dp'), p]));
  let pulledPhotos = 0;

  for (const r of remoteDpDocs) {
    const cleanPhotoId = sanitizeFirestoreId(r.id, 'dp');
    const existingLocal = localDpMap.get(cleanPhotoId);
    if (existingLocal) {
      if (photosToPush.some((p) => p.id === existingLocal.id)) {
        localDpMap.set(cleanPhotoId, { ...existingLocal, syncStatus: 'synced' });
      }
      continue;
    }

    const chunkId = sanitizeFirestoreId(r.mediaChunkId || '', 'dpc');
    if (!chunkId) continue;
    const chunkPath = `users/${uid}/mediaChunks/${chunkId}`;
    try {
      const cSnap = await getDoc(doc(db, 'users', uid, 'mediaChunks', chunkId));
      if (!cSnap.exists()) continue;
      const cData = cSnap.data();
      const hydratedPhoto: DailyPhoto = {
        id: cleanPhotoId,
        url: String(cData.dataUrl || ''),
        date: String(r.date || new Date().toISOString().slice(0, 10)),
        time: String(r.time || '09:00'),
        zone: String(r.zone || 'Piazza'),
        disciplineId: String(r.disciplineId || 'arch'),
        caption: String(r.caption || cData.caption || ''),
        source: r.source || 'site_camera',
        linkedObservationId: r.linkedObservationId ? String(r.linkedObservationId) : undefined,
        keywords: ['cloud-sync', 'mobile'],
        syncStatus: 'synced',
      };
      localDpMap.set(cleanPhotoId, hydratedPhoto);
      pulledPhotos += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, chunkPath);
    }
  }

  const mergedObservations = Array.from(localObsMap.values()).sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );
  const mergedDailyPhotos = Array.from(localDpMap.values()).sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
  );

  return {
    pushedObservations,
    pushedPhotos,
    pulledObservations,
    pulledPhotos,
    mergedObservations,
    mergedDailyPhotos,
    syncedAt: new Date().toISOString(),
  };
}

export function subscribeRemoteObservationsCount(
  uid: string,
  onCountUpdate: (count: number) => void
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const obsPath = `users/${cleanUid}/observations`;
  const q = query(collection(db, 'users', cleanUid, 'observations'), where('ownerId', '==', cleanUid));
  return onSnapshot(
    q,
    (snapshot) => {
      onCountUpdate(snapshot.size);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, obsPath);
    }
  );
}
