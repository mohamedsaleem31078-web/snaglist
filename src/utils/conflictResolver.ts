import type { Observation } from '../types';

export interface VersionedRecord {
  id: string;
  revision: number;
  updatedAt: string;
  [key: string]: unknown;
}

export interface ConflictResult<T extends VersionedRecord> {
  kind: 'clean' | 'conflict' | 'remote_deleted';
  merged?: T;
  local: T;
  remote?: T;
  changedFields: string[];
}

const SYSTEM_FIELDS = new Set([
  'revision',
  'baseRevision',
  'updatedAt',
  'serverUpdatedAt',
  'syncState',
  'syncStatus',
  'clientOperationId',
  'localUpdatedAt',
  'lastSyncError',
  'state',
]);

export function getChangedFields<T extends VersionedRecord>(local: T, remote: T): string[] {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  return [...keys].filter(
    (key) =>
      !SYSTEM_FIELDS.has(key) &&
      JSON.stringify(local[key]) !== JSON.stringify(remote[key])
  );
}

export function detectConflict<T extends VersionedRecord>(
  local: T,
  remote: T | null,
  base: T | null
): ConflictResult<T> {
  if (!remote) {
    return { kind: 'remote_deleted', local, changedFields: [] };
  }

  if (
    !base ||
    remote.revision === local.revision ||
    remote.revision === local.revision - 1
  ) {
    return {
      kind: 'clean',
      merged: {
        ...remote,
        ...local,
        revision: remote.revision + 1,
      },
      local,
      remote,
      changedFields: [],
    };
  }

  const localChanges = getChangedFields(local, base);
  const remoteChanges = getChangedFields(remote, base);
  const overlapping = localChanges.filter((field) => remoteChanges.includes(field));

  if (overlapping.length > 0) {
    return {
      kind: 'conflict',
      local,
      remote,
      changedFields: overlapping,
    };
  }

  const merged = { ...remote } as T;
  for (const field of localChanges) {
    (merged as Record<string, unknown>)[field] = local[field];
  }
  merged.revision = Math.max(local.revision, remote.revision) + 1;
  merged.updatedAt = new Date().toISOString();

  return {
    kind: 'clean',
    merged,
    local,
    remote,
    changedFields: [...new Set([...localChanges, ...remoteChanges])],
  };
}

export interface VersionedObservationRecord extends VersionedRecord {
  serialNumber: string;
  disciplineId: string;
  subDiscipline?: string;
  title: string;
  description: string;
  locationZone: string;
  drawingReference?: string;
  pin: { x: number; y: number };
  status: Observation['status'];
  priority?: Observation['priority'];
  contractor?: string;
  inspectorName?: string;
  workState?: string;
  approvalState?: string;
  photoIds: string[];
  observation: Observation;
}

export function observationToVersionedRecord(obs: Observation): VersionedObservationRecord {
  const rev = obs.state?.revision ?? obs.revision ?? 0;
  return {
    id: obs.id,
    revision: rev,
    updatedAt: obs.updatedAt || obs.state?.localUpdatedAt || obs.createdAt,
    serialNumber: obs.serialNumber,
    disciplineId: obs.disciplineId,
    subDiscipline: obs.subDiscipline || '',
    title: obs.title,
    description: obs.description,
    locationZone: obs.locationZone,
    drawingReference: obs.drawingReference || '',
    pin: { x: Number(obs.pin?.x ?? 50), y: Number(obs.pin?.y ?? 50) },
    status: obs.status,
    priority: obs.priority || 'medium',
    contractor: obs.contractor || '',
    inspectorName: obs.inspectorName || '',
    workState: obs.state?.workState || obs.status,
    approvalState: obs.state?.approvalState || 'not_required',
    photoIds: (obs.photos || []).map((p) => p.id),
    observation: obs,
  };
}

export function detectObservationConflict(
  localObs: Observation,
  remoteObs: Observation | null,
  baseObs: Observation | null
): ConflictResult<VersionedObservationRecord> {
  const localRec = observationToVersionedRecord(localObs);
  const remoteRec = remoteObs ? observationToVersionedRecord(remoteObs) : null;
  const baseRec = baseObs ? observationToVersionedRecord(baseObs) : null;
  // Strip nested `observation` object from diff comparisons by computing without it
  const sanitize = (rec: VersionedObservationRecord | null) => {
    if (!rec) return null;
    const { observation: _ignored, ...rest } = rec;
    return rest as VersionedRecord;
  };

  const result = detectConflict(
    sanitize(localRec)!,
    sanitize(remoteRec),
    sanitize(baseRec)
  );

  if (result.kind === 'clean' && result.merged && remoteObs) {
    const mergedObs: Observation = {
      ...remoteObs,
      ...localObs,
      serialNumber: String(result.merged.serialNumber ?? localObs.serialNumber),
      disciplineId: String(result.merged.disciplineId ?? localObs.disciplineId),
      subDiscipline: String(result.merged.subDiscipline || '') || undefined,
      title: String(result.merged.title ?? localObs.title),
      description: String(result.merged.description ?? localObs.description),
      locationZone: String(result.merged.locationZone ?? localObs.locationZone),
      drawingReference: String(result.merged.drawingReference || '') || undefined,
      pin: (result.merged.pin as { x: number; y: number }) || localObs.pin,
      status: (result.merged.status as Observation['status']) || localObs.status,
      priority: (result.merged.priority as Observation['priority']) || localObs.priority,
      contractor: String(result.merged.contractor || '') || undefined,
      inspectorName: String(result.merged.inspectorName || '') || undefined,
      revision: result.merged.revision,
      baseRevision: remoteRec?.revision ?? 0,
      updatedAt: result.merged.updatedAt,
      photos:
        localObs.photos.length >= remoteObs.photos.length
          ? localObs.photos
          : remoteObs.photos,
    };
    return {
      kind: 'clean',
      merged: observationToVersionedRecord(mergedObs),
      local: localRec,
      remote: remoteRec || undefined,
      changedFields: result.changedFields,
    };
  }

  return {
    kind: result.kind,
    local: localRec,
    remote: remoteRec || undefined,
    changedFields: result.changedFields,
  };
}
