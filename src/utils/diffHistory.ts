import type { DailyPhoto, Observation } from '../types';

export const MAX_DIFF_HISTORY = 10;

export interface CollectionDiff<T extends { id: string }> {
  /** Records needed to apply this step in target direction */
  upserts: T[];
  /** Record IDs removed in target direction */
  removedIds: string[];
}

export interface DiffHistoryEntry {
  actionLabel: string;
  timestamp: number;
  obsUndo: CollectionDiff<Observation>;
  obsRedo: CollectionDiff<Observation>;
  photosUndo: CollectionDiff<DailyPhoto>;
  photosRedo: CollectionDiff<DailyPhoto>;
}

function fingerprintRecord(item: any): string {
  try {
    return JSON.stringify(item);
  } catch {
    return String(item?.updatedAt || item?.id || '');
  }
}

export function computeCollectionDiff<T extends { id: string }>(
  prevList: T[],
  nextList: T[]
): { undo: CollectionDiff<T>; redo: CollectionDiff<T> } {
  const prevMap = new Map<string, T>();
  const nextMap = new Map<string, T>();

  for (const item of prevList) prevMap.set(item.id, item);
  for (const item of nextList) nextMap.set(item.id, item);

  const undoUpserts: T[] = [];
  const undoRemovedIds: string[] = [];
  const redoUpserts: T[] = [];
  const redoRemovedIds: string[] = [];

  // Items added or modified in nextList -> undo removes or reverts; redo upserts
  for (const [id, nextItem] of nextMap.entries()) {
    const prevItem = prevMap.get(id);
    if (!prevItem) {
      undoRemovedIds.push(id);
      redoUpserts.push(nextItem);
    } else if (fingerprintRecord(prevItem) !== fingerprintRecord(nextItem)) {
      undoUpserts.push(prevItem);
      redoUpserts.push(nextItem);
    }
  }

  // Items deleted from prevList -> undo re-adds; redo removes
  for (const [id, prevItem] of prevMap.entries()) {
    if (!nextMap.has(id)) {
      undoUpserts.push(prevItem);
      redoRemovedIds.push(id);
    }
  }

  return {
    undo: { upserts: undoUpserts, removedIds: undoRemovedIds },
    redo: { upserts: redoUpserts, removedIds: redoRemovedIds },
  };
}

export function buildDiffHistoryEntry(
  actionLabel: string,
  prevObs: Observation[],
  nextObs: Observation[],
  prevPhotos: DailyPhoto[],
  nextPhotos: DailyPhoto[]
): DiffHistoryEntry {
  const obsDiff = computeCollectionDiff(prevObs, nextObs);
  const photoDiff = computeCollectionDiff(prevPhotos, nextPhotos);

  return {
    actionLabel,
    timestamp: Date.now(),
    obsUndo: obsDiff.undo,
    obsRedo: obsDiff.redo,
    photosUndo: photoDiff.undo,
    photosRedo: photoDiff.redo,
  };
}

export function applyCollectionDiff<T extends { id: string }>(
  currentList: T[],
  diff: CollectionDiff<T>
): T[] {
  if (diff.upserts.length === 0 && diff.removedIds.length === 0) {
    return currentList;
  }

  const removeSet = new Set(diff.removedIds);
  const upsertMap = new Map(diff.upserts.map((item) => [item.id, item]));
  const result: T[] = [];
  const seen = new Set<string>();

  for (const item of currentList) {
    if (removeSet.has(item.id)) continue;
    const replacement = upsertMap.get(item.id);
    result.push(replacement ?? item);
    seen.add(item.id);
  }

  // Prepend newly restored/added items that were not currently in the array
  const newlyRestored: T[] = [];
  for (const item of diff.upserts) {
    if (!seen.has(item.id)) {
      newlyRestored.push(item);
    }
  }

  return newlyRestored.length > 0 ? [...newlyRestored, ...result] : result;
}
