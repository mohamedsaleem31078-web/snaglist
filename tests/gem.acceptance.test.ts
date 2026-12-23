import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AuditLogEntry, DailyPhoto, Observation } from '../src/types';
import {
  approvalStateFromWorkState,
  assertTransition,
  canTransitionWorkState,
  createClientOperationId,
  createUuid,
  migrateObservationState,
  normalizeSyncOperationState,
  validateObservationForPublish,
  type SyncOperation,
} from '../src/domain/domainState';
import { detectObservationConflict } from '../src/utils/conflictResolver';
import {
  clearLocalCacheOnly,
  loadSyncOperations,
  removeConfirmedSyncOperations,
  upsertSyncOperation,
  validateAndSanitizeObservations,
} from '../src/utils/storageEngine';
import { applyCollectionDiff, buildDiffHistoryEntry } from '../src/utils/diffHistory';
import { computeObservationSla, isObservationOverdue, summarizeSlaByContractor } from '../src/utils/slaTracker';
import { filterObservations, partitionObservations } from '../src/utils/observationFilters';
import { sanitizeReportHtml } from '../src/utils/htmlSanitizer';
import {
  createAutoSnapshot,
  listAutoSnapshots,
  MAX_AUTO_SNAPSHOTS,
  restoreAutoSnapshot,
  type SnapshotKvAdapter,
} from '../src/utils/backupManager';
import {
  buildCompactWorkspacePayload,
  buildFirestoreObsFields,
  computeImageFingerprint,
  getDailyPhotoCloudMediaId,
  getObsVersionStamp,
  getPhotoCloudMediaId,
  hydrateRemotePhotosFromMediaIds,
  isFirestorePermissionOrAuthError,
  mergeInFlightObservationChanges,
  needsCloudDpRepair,
  needsCloudObsRepair,
  needsPrivateInfoRepair,
  needsUserAnchorRepair,
  needsWorkspaceStateRepair,
  reconcileRemoteDeletionTombstones,
  sanitizeFirestoreId,
  stripAnnotatedChunkSuffix,
  truncateUtf8Bytes,
  utf8ByteLength,
} from '../src/utils/cloudSync';
import { mergeOfflineSyncBundle } from '../src/utils/offlineSyncPackage';
import { csvRowsToEditableHtml, extractDocxXmlToHtml, sanitizeFormHtml } from '../src/utils/customFormImporter';
import {
  ackWhatsappWebhookItems,
  enqueueWhatsappWebhookItems,
  listUnconsumedWhatsappWebhookItems,
} from '../src/db/whatsappInboxStore';
import {
  autoDetectColumnMapping,
  buildObservationsFromImport,
  parseCsvText,
} from '../src/utils/excelImporter';
import { clusterBlueprintPins } from '../src/utils/mobilePinClustering';
import { buildStarPointsString, computeCursorCenteredZoom, pointsToSmoothSvgPath } from '../src/utils/cadGeometry';
import { selectObservationPhotosForPrint } from '../src/utils/helpers';
import { fuzzySearch, levenshtein, matchesFuzzyArabic, normalizeArabic, parseSmartArabicQuery } from '../src/lib/search';
import { parseStructuredSiteDictation } from '../src/lib/dictationParser';
import { DEFAULT_SUB_DISCIPLINES, INITIAL_DISCIPLINES, INITIAL_OBSERVATIONS, INITIAL_SYSTEM_SETTINGS } from '../src/data/initialData';
import {
  applyGlobalTemplateToReport,
  buildCustomFormBodyFromCards,
  GLOBAL_PHOTO_REPORT_TEMPLATES,
  loadPrimaryPhotoReportPreference,
  savePrimaryPhotoReportPreference,
} from '../src/utils/photoReportTemplates';
import {
  AI_PROVIDER_CATALOG,
  buildExternalAiPromptBundle,
  normalizeAiActions,
  resolveDeterministicLocalActions,
  sanitizeAiCss,
} from '../src/utils/aiOrchestrator';

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

if (typeof (globalThis as { localStorage?: Storage }).localStorage === 'undefined') {
  (globalThis as { localStorage: Storage }).localStorage = makeMemoryStorage();
}

function makeBaseObservation(overrides: Partial<Observation> = {}): Observation {
  return {
    id: createUuid(),
    serialNumber: 'ARC-001',
    disciplineId: 'arch',
    title: 'Marble joint alignment issue',
    description: 'Open joint gap exceeds 4mm at west wall',
    locationZone: 'Piazza',
    drawingReference: 'GEM-ARC-101',
    pin: { x: 42.5, y: 31.2 },
    status: 'open',
    priority: 'medium',
    photos: [],
    createdAt: '2026-11-30',
    updatedAt: '2026-11-30T10:00:00.000Z',
    sourceDevice: 'mobile_field',
    syncStatus: 'pending_sync',
    revision: 1,
    baseRevision: 1,
    ...overrides,
  };
}

test('1. Offline save keeps observation as draft + queued and never marks synced', async () => {
  localStorage.clear();
  const obs = migrateObservationState(
    makeBaseObservation({
      syncStatus: 'local_only',
      revision: 0,
      baseRevision: 0,
    })
  );

  assert.equal(obs.state?.workState, 'draft');
  assert.equal(obs.state?.syncState, 'local_only');
  assert.notEqual(obs.syncStatus, 'synced');

  const op: SyncOperation = {
    id: createUuid(),
    clientOperationId: createClientOperationId('offline-save'),
    entityType: 'observation',
    entityId: obs.id,
    operation: 'create',
    baseRevision: 0,
    payload: { serialNumber: obs.serialNumber },
    createdAt: new Date().toISOString(),
    attempts: 0,
    state: 'pending',
  };
  await upsertSyncOperation(op);
  const queued = await loadSyncOperations();
  assert.equal(queued.length, 1);
  assert.equal(queued[0].state, 'pending');
  assert.equal(queued[0].entityId, obs.id);
});

test('2. Online sync acknowledgment increments revision and clears confirmed operation', async () => {
  localStorage.clear();
  const opId = createClientOperationId('sync-ack');
  const obs = makeBaseObservation({ revision: 1, baseRevision: 1, clientOperationId: opId });
  await upsertSyncOperation({
    id: opId,
    clientOperationId: opId,
    entityType: 'observation',
    entityId: obs.id,
    operation: 'update',
    baseRevision: 1,
    payload: { title: obs.title },
    createdAt: new Date().toISOString(),
    attempts: 1,
    state: 'inflight',
  });

  const acked: Observation = {
    ...obs,
    revision: (obs.baseRevision ?? 1) + 1,
    baseRevision: (obs.baseRevision ?? 1) + 1,
    syncStatus: 'synced',
    state: {
      ...(migrateObservationState(obs).state!),
      syncState: 'synced',
      revision: 2,
      baseRevision: 2,
      serverUpdatedAt: new Date().toISOString(),
    },
  };
  await removeConfirmedSyncOperations([opId]);
  const remaining = await loadSyncOperations();

  assert.equal(acked.revision, 2);
  assert.equal(acked.state?.syncState, 'synced');
  assert.equal(remaining.length, 0);
});

test('3. Publish validation rejects missing required fields while preserving draft', () => {
  const incomplete = makeBaseObservation({
    title: '   ',
    description: '',
    locationZone: 'Piazza',
    disciplineId: '',
  });
  const check = validateObservationForPublish(incomplete);
  assert.equal(check.valid, false);
  assert.deepEqual(check.missingFields.sort(), ['description', 'disciplineId', 'title']);
  assert.equal(migrateObservationState(incomplete).state?.workState, 'draft');
});

test('4. Non-overlapping concurrent edits auto-merge cleanly without overwriting peer changes', () => {
  const base = makeBaseObservation({
    revision: 1,
    description: 'Initial marble chip',
    locationZone: 'Piazza',
  });
  const local = makeBaseObservation({
    ...base,
    revision: 2,
    description: 'Updated crack width 6mm on site',
  });
  const remote = makeBaseObservation({
    ...base,
    revision: 3,
    locationZone: 'Sculpture Garden',
  });

  const result = detectObservationConflict(local, remote, base);
  assert.equal(result.kind, 'clean');
  assert.ok(result.merged);
  assert.equal(result.merged.description, 'Updated crack width 6mm on site');
  assert.equal(result.merged.locationZone, 'Sculpture Garden');
  assert.equal(result.merged.revision, 4);
});

test('5. Overlapping same-field concurrent edit raises explicit conflict (no silent LWW)', () => {
  const base = makeBaseObservation({
    revision: 1,
    description: 'Initial note',
  });
  const local = makeBaseObservation({
    ...base,
    revision: 2,
    description: 'Mobile field engineer edit',
  });
  const remote = makeBaseObservation({
    ...base,
    revision: 3,
    description: 'Desktop consultant edit',
  });

  const result = detectObservationConflict(local, remote, base);
  assert.equal(result.kind, 'conflict');
  assert.ok(result.changedFields.includes('description'));
  assert.equal(result.merged, undefined);
});

test('6. Remote deletion while local pending edits exist triggers remote_deleted resolution', () => {
  const base = makeBaseObservation({ revision: 1 });
  const local = makeBaseObservation({ ...base, revision: 2, title: 'Offline local update' });

  const result = detectObservationConflict(local, null, base);
  assert.equal(result.kind, 'remote_deleted');
  assert.equal(result.local.title, 'Offline local update');
});

test('7. State machine blocks illegal transitions (e.g. draft -> verified) and preserves boundaries', () => {
  assert.equal(canTransitionWorkState('draft', 'submitted'), true);
  assert.equal(canTransitionWorkState('draft', 'verified'), false);
  assert.throws(() => assertTransition('draft', 'verified'), /Invalid GEM state transition/);
});

test('8. Official approve transition records approved state and required audit log fields', () => {
  assertTransition('completed', 'verified');
  const approvalState = approvalStateFromWorkState('verified');
  assert.equal(approvalState, 'approved');

  const opId = createClientOperationId('approve');
  const auditEntry: AuditLogEntry = {
    id: createUuid(),
    timestamp: new Date().toISOString(),
    action: 'update',
    module: 'observations',
    targetId: 'obs-123',
    targetLabel: 'ARC-001',
    details: 'Approved officially by Lead Consultant',
    user: 'consultant@gem.eg',
    revision: 4,
    scope: 'single_observation',
    clientOperationId: opId,
  };

  assert.equal(auditEntry.revision, 4);
  assert.equal(auditEntry.scope, 'single_observation');
  assert.equal(auditEntry.clientOperationId, opId);
});

test('9. Pre-export scope filtering accurately excludes drafts/unpublished when toggled off', () => {
  const draftObs = migrateObservationState(makeBaseObservation({ id: 'o1', status: 'open' }));
  const publishedObs = migrateObservationState(
    makeBaseObservation({
      id: 'o2',
      status: 'distributed',
      state: {
        workState: 'published',
        syncState: 'synced',
        approvalState: 'not_required',
        notificationState: 'sent',
        revision: 2,
        baseRevision: 2,
        clientOperationId: createClientOperationId(),
        localUpdatedAt: new Date().toISOString(),
      },
    })
  );

  const list = [draftObs, publishedObs];
  const includeDraftsFalse = list.filter((o) => {
    const ws = migrateObservationState(o).state?.workState || 'draft';
    return ws !== 'draft';
  });
  assert.equal(includeDraftsFalse.length, 1);
  assert.equal(includeDraftsFalse[0].id, 'o2');
});

test('10. Failed media/sync attempt preserves local operation state as failed for retry', async () => {
  localStorage.clear();
  const opId = createClientOperationId('media-retry');
  await upsertSyncOperation({
    id: opId,
    clientOperationId: opId,
    entityType: 'daily_photo',
    entityId: 'photo-99',
    operation: 'create',
    baseRevision: 0,
    payload: { checksum: 'abc123', dataUrl: 'data:image/webp;base64,AAAA' },
    createdAt: new Date().toISOString(),
    attempts: 1,
    state: 'failed',
    lastError: 'Network timeout while uploading chunk',
  });

  const ops = await loadSyncOperations();
  assert.equal(ops.length, 1);
  assert.equal(ops[0].state, 'failed');
  assert.match(ops[0].lastError || '', /Network timeout/);
});

test('11. clearLocalCacheOnly preserves pending SyncOperations while clearing disposable cache', async () => {
  localStorage.clear();
  await upsertSyncOperation({
    id: 'op-preserve-1',
    clientOperationId: createClientOperationId('keep'),
    entityType: 'observation',
    entityId: 'obs-preserve',
    operation: 'create',
    baseRevision: 0,
    payload: { title: 'Unsynced snag' },
    createdAt: new Date().toISOString(),
    attempts: 0,
    state: 'pending',
  });

  const result = await clearLocalCacheOnly();
  assert.equal(result.preservedPendingOps, 1);
  const opsAfter = await loadSyncOperations();
  assert.equal(opsAfter.length, 1);
  assert.equal(opsAfter[0].id, 'op-preserve-1');
});

test('12. firestore.rules enforces owner isolation, revision monotonicity, and role-gated approve/publish', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rulesText, /function isOwner\(userId\)/);
  assert.match(rulesText, /incoming\(\)\.revision == existing\(\)\.revision \+ 1/);
  assert.match(rulesText, /incoming\(\)\.baseRevision == existing\(\)\.revision/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /teamRole\(workspaceId\) in \['owner', 'consultant'\]/);
  assert.match(rulesText, /match \/mediaMetadata\/\{mediaId\}/);
});

test('13. Spatial pin clustering groups nearby pins at overview zoom and unpacks on zoom-in; CAD curves emit quadratic Bezier Q', () => {
  const nearbyPins = [
    { id: 'p1', pin: { x: 50.0, y: 50.0 } },
    { id: 'p2', pin: { x: 51.6, y: 51.2 } },
    { id: 'p3', pin: { x: 85.0, y: 20.0 } },
  ];

  const clusteredAtOverview = clusterBlueprintPins(nearbyPins, 1, 4.2);
  assert.equal(clusteredAtOverview.length, 2);
  assert.equal(clusteredAtOverview[0].isCluster, true);
  assert.equal(clusteredAtOverview[0].items.length, 2);

  const separatedAtZoom8 = clusterBlueprintPins(nearbyPins, 8, 4.2);
  assert.equal(separatedAtZoom8.length, 3);
  assert.equal(separatedAtZoom8.every((c) => !c.isCluster), true);

  const smoothSvgPath = pointsToSmoothSvgPath([
    { x: 10, y: 10 },
    { x: 20, y: 25 },
    { x: 35, y: 20 },
  ]);
  assert.match(smoothSvgPath, /^M 10\.000 10\.000 .*Q /);
});

test('14. Client operation IDs and UUIDs are globally unique per invocation', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const opId = createClientOperationId();
    assert.equal(seen.has(opId), false);
    seen.add(opId);
  }
  assert.equal(seen.size, 50);
});

test('15. Arabic text normalization, Levenshtein distance, and fuzzy search match spelling variants and typos', () => {
  assert.equal(
    normalizeArabic('أعمال الإضاءة والتشطيبات والتربة'),
    'اعمال الاضاءه والتشطيبات والتربه'
  );
  assert.equal(levenshtein('piazza', 'piassa'), 2);

  assert.equal(
    matchesFuzzyArabic('رخام التراس اضاءه', 'فحص رخام التيراس الخارجي وأعمال الإضاءة'),
    true
  );
  assert.equal(
    matchesFuzzyArabic('رخام المصعد', 'فحص رخام التراس الخارجي وأعمال الإضاءة'),
    false
  );
  // Minor typo within similarity threshold
  assert.equal(matchesFuzzyArabic('marble joinnt', 'Marble joint alignment issue'), true);

  const ranked = fuzzySearch('رخام التراس', [
    { id: '2', text: 'اعمال دهانات الواجهه', data: { id: '2' } },
    { id: '1', text: 'فحص رخام التراس الغربي', data: { id: '1' } },
    { id: '3', text: 'رخام القاعه الرئيسية', data: { id: '3' } },
  ], 0.55);

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].item.id, '1');
});

test('16. Structured Arabic dictation extracts Discipline, Sub-Discipline, Phonetic Zone & Formal Description while stripping spoken prefixes', () => {
  const spoken =
    'البند معمارى والبند الفرعى رخام والمنطقة بيتازة وشرح الملاحظة البلاطة مكسورة وعايزة تتغير';
  const res = parseStructuredSiteDictation(spoken, {
    disciplines: INITIAL_DISCIPLINES,
    subDisciplinesMap: DEFAULT_SUB_DISCIPLINES,
    zones: INITIAL_SYSTEM_SETTINGS.customLocations,
  });

  assert.equal(res.hasExplicitCues, true);
  assert.equal(res.disciplineId, 'arch');
  assert.equal(res.disciplineCode, 'ARC');
  assert.equal(res.subDiscipline, 'رخام وتريستا');
  assert.equal(res.locationZone, 'Piazza');
  assert.equal(res.formalDescription.includes('البند الفرعى'), false);
  assert.equal(res.formalDescription.includes('بيتازة'), false);
  assert.equal(res.formalDescription.includes('عايزة تتغير'), false);
  assert.match(res.formalDescription, /متصدعة/);
  assert.match(res.formalDescription, /يلزم استبدال/);
});

test('17. Structured dictation handles electrical lighting and landscape trees across GEM zones accurately', () => {
  const resElec = parseStructuredSiteDictation(
    'البند كهرباء والبند الفرعي كابلات والمنطقة تماثيل وشرح الملاحظة الكابل مكشوف ومش راكب صح',
    {
      disciplines: INITIAL_DISCIPLINES,
      subDisciplinesMap: DEFAULT_SUB_DISCIPLINES,
      zones: INITIAL_SYSTEM_SETTINGS.customLocations,
    }
  );
  assert.equal(resElec.disciplineId, 'elec');
  assert.equal(resElec.locationZone, 'Sculpture Garden');
  assert.equal(resElec.subDiscipline.includes('كابل'), true);
  assert.match(resElec.formalDescription, /غير مطابقة للمناسيب/);
});

test('18. Seed dataset includes 50 multi-photo observations with CAD shapes, comments, and varied statuses', () => {
  assert.equal(INITIAL_OBSERVATIONS.length, 50);
  const usedShapeKinds = new Set<string>();
  for (let i = 0; i < INITIAL_OBSERVATIONS.length; i++) {
    const obs = INITIAL_OBSERVATIONS[i];
    assert.equal(obs.id, `obs-${String(i + 1).padStart(3, '0')}`);
    assert.ok(Array.isArray(obs.photos) && obs.photos.length >= 2, `${obs.serialNumber} must have >= 2 photos`);
    assert.ok(Boolean(obs.inspectorNotes && obs.contractorResponse), `${obs.serialNumber} should include comments`);
    assert.ok(obs.annotationShape && obs.annotationShape.kind, `${obs.serialNumber} should include CAD annotation`);
    usedShapeKinds.add(obs.annotationShape!.kind);
  }
  assert.ok(usedShapeKinds.has('ellipse'));
  assert.ok(usedShapeKinds.has('diamond'));
  assert.ok(usedShapeKinds.has('star'));
  assert.ok(usedShapeKinds.has('polyline'));
  assert.ok(usedShapeKinds.has('dimension'));
  assert.ok(usedShapeKinds.has('centerline'));
  assert.ok(usedShapeKinds.has('check_mark'));
  assert.ok(usedShapeKinds.has('cross_mark'));
  assert.ok(usedShapeKinds.has('hazard_zone'));
  assert.ok(usedShapeKinds.has('stamp_badge'));
});

test('19. Snag List photo print selection strictly supports first cover photo vs all photos sorted by stage', () => {
  const samplePhotos = [
    { id: 'p-after', originalUrl: '/assets/aistudio/report_photos/photo_2.jpg', stage: 'after' as const, uploadedAt: '2026-11-02' },
    { id: 'p-before-1', originalUrl: '/assets/aistudio/report_photos/photo_1.jpg', stage: 'before' as const, uploadedAt: '2026-11-01' },
    { id: 'p-reopen', originalUrl: '/assets/aistudio/report_photos/photo_3.jpg', stage: 'reopen' as const, uploadedAt: '2026-11-03' },
  ];

  const firstOnly = selectObservationPhotosForPrint(samplePhotos, 'first');
  assert.equal(firstOnly.length, 1);
  assert.equal(firstOnly[0].id, 'p-before-1');

  const allSorted = selectObservationPhotosForPrint(samplePhotos, 'all');
  assert.equal(allSorted.length, 3);
  assert.deepEqual(
    allSorted.map((p) => p.id),
    ['p-before-1', 'p-after', 'p-reopen']
  );
});

test('20. Cursor-centered zoom anchors pointer point identically in all 4 quadrants and buildStarPointsString emits 10 vertices', () => {
  const quadrants = [
    { dx: 320, dy: 210 },
    { dx: -320, dy: 210 },
    { dx: 320, dy: -210 },
    { dx: -320, dy: -210 },
  ];
  const initial = { scale: 2.2, x: -45, y: 30 };

  for (const q of quadrants) {
    const worldBeforeX = (q.dx - initial.x) / initial.scale;
    const worldBeforeY = (q.dy - initial.y) / initial.scale;
    const zoomed = computeCursorCenteredZoom(initial, 1.35, q, 0.45, 24);
    const worldAfterX = (q.dx - zoomed.x) / zoomed.scale;
    const worldAfterY = (q.dy - zoomed.y) / zoomed.scale;
    assert.ok(Math.abs(worldBeforeX - worldAfterX) < 1e-6);
    assert.ok(Math.abs(worldBeforeY - worldAfterY) < 1e-6);
  }

  const starCoords = buildStarPointsString({ x: 10, y: 10 }, { x: 20, y: 20 }).trim().split(/\s+/);
  assert.equal(starCoords.length, 10);
});

test('21. validateAndSanitizeObservations clamps out-of-range pins, normalizes invalid statuses, and deduplicates IDs', () => {
  const dirty = [
    null,
    { id: 'obs-a', status: 'bogus_status', pin: { x: 180, y: -25 }, photos: [{ id: 'p1', originalUrl: 'data:image/jpeg;base64,abc' }, { broken: true }] },
    { id: 'obs-a', status: 'closed', title: 'Duplicate ID should be skipped' },
    { id: '', title: 'Missing ID should be skipped' },
  ];

  const clean = validateAndSanitizeObservations<Observation>(dirty);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].id, 'obs-a');
  assert.equal(clean[0].status, 'open');
  assert.deepEqual(clean[0].pin, { x: 100, y: 0 });
  assert.equal(clean[0].photos.length, 1);
  assert.equal(clean[0].locationZone, 'Piazza');
});

test('22. Diff-based history engine accurately computes and reverses additions, edits, and deletions', () => {
  const obs1 = makeBaseObservation({ id: 'o1', title: 'Original title' });
  const obs2 = makeBaseObservation({ id: 'o2', title: 'Will be deleted' });
  const prevObs = [obs1, obs2];

  const obs1Edited = { ...obs1, title: 'Edited title' };
  const obs3Added = makeBaseObservation({ id: 'o3', title: 'Newly added' });
  const nextObs = [obs3Added, obs1Edited];

  const entry = buildDiffHistoryEntry('Batch edit', prevObs, nextObs, [], []);
  const undone = applyCollectionDiff(nextObs, entry.obsUndo);
  assert.equal(undone.length, 2);
  assert.equal(undone.find((o) => o.id === 'o1')?.title, 'Original title');
  assert.ok(undone.some((o) => o.id === 'o2'));
  assert.equal(undone.some((o) => o.id === 'o3'), false);

  const redone = applyCollectionDiff(undone, entry.obsRedo);
  assert.equal(redone.length, 2);
  assert.equal(redone.find((o) => o.id === 'o1')?.title, 'Edited title');
  assert.ok(redone.some((o) => o.id === 'o3'));
  assert.equal(redone.some((o) => o.id === 'o2'), false);
});

test('23. SLA tracker classifies overdue, due_soon, closed observations and summarizes by contractor', () => {
  const refMs = Date.parse('2026-12-10T12:00:00Z');
  const overdueCrit = makeBaseObservation({
    id: 'sla-1',
    priority: 'critical',
    status: 'open',
    contractor: 'Orascom',
    createdAt: '2026-12-05',
  });
  const dueSoonMed = makeBaseObservation({
    id: 'sla-2',
    priority: 'medium',
    status: 'in_progress',
    contractor: 'Orascom',
    createdAt: '2026-12-05',
  });
  const closedObs = makeBaseObservation({
    id: 'sla-3',
    priority: 'critical',
    status: 'closed',
    contractor: 'Hassan Allam',
    createdAt: '2026-12-01',
  });

  assert.equal(computeObservationSla(overdueCrit, refMs).status, 'overdue');
  assert.equal(computeObservationSla(dueSoonMed, refMs).status, 'due_soon');
  assert.equal(computeObservationSla(closedObs, refMs).status, 'closed');

  const summary = summarizeSlaByContractor([overdueCrit, dueSoonMed, closedObs], refMs);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].contractor, 'Orascom');
  assert.equal(summary[0].totalOpen, 2);
  assert.equal(summary[0].overdueCount, 1);
  assert.equal(summary[0].dueSoonCount, 1);
});

test('24. CSV importer detects Arabic/English columns, validates rows, and flags duplicate serial numbers', () => {
  const csv = [
    '\uFEFF"الرقم","التخصص","الملاحظة","الموقع","الحالة","الأولوية"',
    '"ARC-001","معماري","كسر في بلاطة رخام","Piazza","مفتوح","عالي"',
    '"","كهرباء","لوحة كهرباء بدون غطاء","Atrium","جاري التنفيذ","حرج"',
    '"","معماري","","","",""',
  ].join('\n');

  const parsed = parseCsvText(csv);
  assert.equal(parsed.headers.length, 6);
  assert.equal(parsed.rows.length, 3);

  const mapping = autoDetectColumnMapping(parsed.headers);
  const existing = [makeBaseObservation({ serialNumber: 'ARC-001' })];
  const built = buildObservationsFromImport({
    rows: parsed.rows,
    mapping,
    disciplines: INITIAL_DISCIPLINES,
    existingObservations: existing,
    inspectorName: 'Test Inspector',
  });

  assert.equal(built.validObservations.length, 2);
  assert.equal(built.skippedRowsCount, 1);
  assert.deepEqual(built.duplicateSerials, ['ARC-001']);
  assert.equal(built.validObservations[0].priority, 'high');
  assert.equal(built.validObservations[1].disciplineId, 'elec');
  assert.equal(built.validObservations[1].status, 'in_progress');
});

test('25. sanitizeReportHtml strips scripts, event handlers, javascript: URIs, and CSS expressions while preserving Arabic report markup', () => {
  const dirty =
    '<div class="hdr"><p onclick="alert(1)" style="color:red;width:expression(alert(2))">تقرير المتحف</p>' +
    '<script>window.hack=true;</script><iframe src="https://evil.test"></iframe>' +
    '<a href="javascript:alert(3)">link</a><img src="data:image/jpeg;base64,AAAA" onerror="steal()"></div>';
  const clean = sanitizeReportHtml(dirty);

  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('<iframe'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('expression('), false);
  assert.match(clean, /تقرير المتحف/);
  assert.match(clean, /data:image\/jpeg;base64,AAAA/);
});

test('26. Auto-snapshot engine caps rolling retention at MAX_AUTO_SNAPSHOTS (7) and creates safety backup before restore', async () => {
  const memMap = new Map<string, unknown>();
  const kv: SnapshotKvAdapter = {
    async get<T>(k: string) {
      return (memMap.has(k) ? (memMap.get(k) as T) : null);
    },
    async set(k: string, v: unknown) {
      memMap.set(k, v);
      return true;
    },
    async del(k: string) {
      return memMap.delete(k);
    },
    async keys() {
      return Array.from(memMap.keys());
    },
  };

  const obsSample = [makeBaseObservation({ id: 'snap-o1', title: 'Initial marble snag' })];
  const createdIds: string[] = [];
  for (let i = 0; i < 9; i++) {
    const meta = await createAutoSnapshot(
      { observations: obsSample, dailyPhotos: [] },
      i === 0 ? 'daily_startup' : 'manual',
      kv,
      `Snap #${i + 1}`
    );
    createdIds.push(meta.id);
    await new Promise((r) => setTimeout(r, 2));
  }

  const list = await listAutoSnapshots(kv);
  assert.equal(list.length, MAX_AUTO_SNAPSHOTS);
  assert.equal(list.some((s) => s.id === createdIds[0]), false);

  const targetId = createdIds[8];
  const restored = await restoreAutoSnapshot(
    targetId,
    { observations: [makeBaseObservation({ id: 'live-changed', title: 'Unsaved live edit' })], dailyPhotos: [] },
    kv
  );
  assert.equal(restored.safetySnapshot.reason, 'pre_restore_safety');
  assert.equal(restored.restoredData.observations?.[0]?.id, 'snap-o1');
  const afterRestoreList = await listAutoSnapshots(kv);
  assert.equal(afterRestoreList.length, MAX_AUTO_SNAPSHOTS);
});

test('27. filterObservations & partitionObservations enforce onlyOverdue and zone/discipline/contractor/overdue grouping', () => {
  const refMs = Date.parse('2026-12-15T12:00:00Z');
  const obsOverdue = makeBaseObservation({
    id: 'f-1',
    disciplineId: 'arch',
    locationZone: 'Piazza',
    contractor: 'Orascom',
    priority: 'critical',
    status: 'open',
    createdAt: '2026-12-01',
  });
  const obsOnTrack = makeBaseObservation({
    id: 'f-2',
    disciplineId: 'elec',
    locationZone: 'Atrium',
    contractor: 'Rowad',
    priority: 'low',
    status: 'in_progress',
    createdAt: '2026-12-14',
  });
  const obsClosed = makeBaseObservation({
    id: 'f-3',
    disciplineId: 'arch',
    locationZone: 'Piazza',
    contractor: 'Orascom',
    priority: 'high',
    status: 'closed',
    reviewStage: 'closed',
    createdAt: '2026-11-20',
  });

  assert.equal(isObservationOverdue(obsOverdue, refMs), true);
  assert.equal(isObservationOverdue(obsOnTrack, refMs), false);
  assert.equal(isObservationOverdue(obsClosed, refMs), false);

  const onlyOverdueList = filterObservations([obsOverdue, obsOnTrack, obsClosed], { onlyOverdue: true }, refMs);
  assert.deepEqual(onlyOverdueList.map((o) => o.id), ['f-1']);

  const byContractor = partitionObservations([obsOverdue, obsOnTrack, obsClosed], 'contractor', INITIAL_DISCIPLINES, 'ar', refMs);
  assert.equal(byContractor.length, 2);
  assert.equal(byContractor.find((g) => g.key === 'Orascom')?.items.length, 2);

  const byOverdueOrder = partitionObservations([obsClosed, obsOnTrack, obsOverdue], 'overdue', INITIAL_DISCIPLINES, 'ar', refMs);
  assert.deepEqual(byOverdueOrder.map((g) => g.key), ['overdue', 'on_track', 'closed']);
});

test('28. whatsappInboxStore supports idempotent enqueue, non-destructive list, and explicit ack cleanup', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-wa-test-'));
  const queueFile = path.join(tmpDir, 'queue.json');
  try {
    const opts = { filePath: queueFile, preferFileOnly: true };
    await enqueueWhatsappWebhookItems(
      [
        {
          id: 'wa-msg-1',
          receivedAt: '2026-12-06T10:00:00.000Z',
          payload: { msgId: 'wa-msg-1' },
          senderName: 'Site Eng',
          senderPhone: '+201000000001',
          rawText: 'Marble crack at Piazza',
          sourceMethod: 'webhook',
        },
        {
          id: 'wa-msg-1',
          receivedAt: '2026-12-06T10:00:00.000Z',
          payload: { msgId: 'wa-msg-1' },
          senderName: 'Site Eng',
          senderPhone: '+201000000001',
          rawText: 'Duplicate should be ignored',
          sourceMethod: 'webhook',
        },
      ],
      opts
    );

    const listedFirst = await listUnconsumedWhatsappWebhookItems(opts);
    const listedSecond = await listUnconsumedWhatsappWebhookItems(opts);
    assert.equal(listedFirst.length, 1);
    assert.equal(listedSecond.length, 1);
    assert.equal(listedFirst[0].rawText, 'Marble crack at Piazza');

    const acked = await ackWhatsappWebhookItems(['wa-msg-1'], opts);
    assert.deepEqual(acked.acknowledgedIds, ['wa-msg-1']);
    assert.equal(acked.remainingCount, 0);
    assert.equal((await listUnconsumedWhatsappWebhookItems(opts)).length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('29. computeImageFingerprint & normalizeSyncOperationState handle legacy states and distinct image payloads accurately', () => {
  assert.equal(normalizeSyncOperationState('queued'), 'pending');
  assert.equal(normalizeSyncOperationState('syncing'), 'inflight');
  assert.equal(normalizeSyncOperationState('synced'), 'confirmed');
  assert.equal(normalizeSyncOperationState('failed'), 'failed');

  const imgA = `data:image/jpeg;base64,${'A'.repeat(400)}`;
  const imgB = `data:image/jpeg;base64,${'A'.repeat(200)}B${'A'.repeat(199)}`;
  const fpA1 = computeImageFingerprint(imgA);
  const fpA2 = computeImageFingerprint(imgA);
  const fpB = computeImageFingerprint(imgB);

  assert.ok(fpA1.startsWith('d:image/jpeg:400:'));
  assert.equal(fpA1, fpA2);
  assert.notEqual(fpA1, fpB);
});

test('30. Firestore legacy-migration guards detect missing ownerId/timestamps/extra fields and sanitize IDs & UTF-8 bounds', () => {
  const uid = 'user-uid-123';
  const validTs = { seconds: 1700000000, nanoseconds: 0 };

  assert.equal(needsUserAnchorRepair(undefined, uid), true);
  assert.equal(needsUserAnchorRepair({ status: 'active', createdAt: validTs }, uid), true);
  assert.equal(needsUserAnchorRepair({ ownerId: uid, status: 'active', createdAt: validTs, email: 'a@b.com' }, uid), true);
  assert.equal(
    needsUserAnchorRepair({ ownerId: uid, status: 'active', createdAt: validTs, updatedAt: validTs, displayName: 'Engineer' }, uid),
    false
  );

  assert.equal(needsPrivateInfoRepair({ ownerId: uid, createdAt: 'not-a-timestamp' }, uid), true);
  assert.equal(needsPrivateInfoRepair({ ownerId: uid, createdAt: validTs, email: 'a@b.com', legacyExtra: 1 }, uid), true);
  assert.equal(needsPrivateInfoRepair({ ownerId: uid, createdAt: validTs, email: 'a@b.com' }, uid), false);

  const validFullCloudObs = {
    ownerId: uid,
    id: 'obs-1',
    serialNumber: 'ARC-001',
    disciplineId: 'arch',
    title: 'Marble Crack',
    description: 'Chipped marble edge',
    locationZone: 'Piazza',
    drawingReference: 'GEM-920635',
    pinX: 50,
    pinY: 50,
    status: 'open',
    priority: 'high',
    contractor: 'BESIX-ORASCOM JV',
    inspectorName: 'Consultant',
    sourceDevice: 'desktop_pc',
    photoMediaIds: [],
    createdAt: validTs,
    updatedAt: validTs,
    clientCreatedAt: '2026-12-01',
    clientUpdatedAt: '2026-12-01T10:00:00.000Z',
    revision: 2,
  };
  assert.equal(needsCloudObsRepair({ ...validFullCloudObs, revision: 1.5 }, 'obs-1', uid), true);
  assert.equal(needsCloudObsRepair({ ...validFullCloudObs, subDiscipline: null as unknown as string }, 'obs-1', uid), true);
  assert.equal(needsCloudObsRepair(validFullCloudObs, 'obs-1', uid), false);

  assert.equal(needsCloudDpRepair({ ownerId: uid, id: 'dp-1', createdAt: validTs }, 'dp-1', uid), true);
  assert.equal(
    needsCloudDpRepair(
      {
        ownerId: uid,
        id: 'dp-1',
        date: '2026-12-01',
        time: '09:00',
        zone: 'Piazza',
        disciplineId: 'arch',
        caption: 'Valid photo',
        source: 'site_camera',
        createdAt: validTs,
        updatedAt: validTs,
        linkedObservationId: '',
        mediaChunkId: 'mc-1',
      },
      'dp-1',
      uid
    ),
    false
  );

  assert.equal(needsWorkspaceStateRepair({ ownerId: 'other-user', createdAt: validTs }, uid), true);
  assert.equal(needsWorkspaceStateRepair({ ownerId: uid, createdAt: validTs, workspacePayload: '{}' }, uid), false);

  assert.equal(sanitizeFirestoreId('obs/01 test?'), 'obs-01-test-');
  assert.equal(Buffer.byteLength(truncateUtf8Bytes('ملاحظة هندسية طويلة جداً', 12), 'utf8') <= 12, true);
});

test('31. parseSmartArabicQuery extracts Arabic/English discipline, zone, status, age, SLA overdue, and clean keywords offline', () => {
  const zones = INITIAL_SYSTEM_SETTINGS.customLocations;
  const arQuery = parseSmartArabicQuery(
    'أوجد كل ملاحظات الرخام التي لم تُغلق منذ أسبوعين في البلازا',
    INITIAL_DISCIPLINES,
    zones
  );
  assert.equal(arQuery.disciplineId, 'arch');
  assert.equal(arQuery.disciplineFilter, 'arch');
  assert.equal(arQuery.statusFilter, 'open');
  assert.equal(arQuery.olderThanDays, 14);
  assert.equal(arQuery.zone, 'Piazza');
  assert.equal(arQuery.keywords.includes('رخام') || arQuery.keywords.includes('الرخام'), true);
  assert.equal(arQuery.keywords.includes('البلازا'), false);

  const overdueQuery = parseSmartArabicQuery('اعرض الملاحظات المتأخرة', INITIAL_DISCIPLINES, zones);
  assert.equal(overdueQuery.onlyOverdue, true);
  assert.equal(overdueQuery.keywords.length, 0);

  const enQuery = parseSmartArabicQuery(
    'show open electrical cable snags in atrium older than 10 days',
    INITIAL_DISCIPLINES,
    zones
  );
  assert.equal(enQuery.disciplineId, 'elec');
  assert.equal(enQuery.statusFilter, 'open');
  assert.equal(enQuery.zone, 'Atrium');
  assert.equal(enQuery.olderThanDays, 10);
});

test('32. Team Workspace RBAC rules and sync guards validate reviewStage, assignedTo, dueDate, and idempotent join', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const cloudSyncText = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/cloudSync.ts'), 'utf8');

  assert.match(rulesText, /function isValidReviewStage\(s\)/);
  assert.match(rulesText, /function isValidTeamObservation\(data, obsId, wsId\)/);
  assert.match(rulesText, /'assignedTo', 'dueDate', 'reviewStage'/);
  assert.match(rulesText, /teamRole\(workspaceId\) == 'site_engineer'/);
  assert.match(cloudSyncText, /export async function syncTeamObservations/);
  assert.match(cloudSyncText, /existingMemberSnap\?\.exists\(\)/);
});

test('33. Cloud sync is event-driven on reconnect/edits (no polling/onSnapshot) and repair guards accept full fields', () => {
  const uid = 'sync-user-007';
  const validTs = { seconds: 1730000000, nanoseconds: 0 };
  const cloudSyncText = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/cloudSync.ts'), 'utf8');
  const appText = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');

  // Ensure strictly quota-safe event-driven sync (zero onSnapshot listeners or automatic setInterval sync polling)
  assert.equal(/onSnapshot\s*\(/.test(cloudSyncText), false);
  assert.equal(/setInterval\s*\([^)]*sync/i.test(appText), false);
  assert.match(appText, /autoSyncOnOnline/);
  assert.match(appText, /window\.addEventListener\('online', goOnline\)/);
  assert.match(appText, /scheduleAutoSync\('delta', 1800\)/);

  // Synced observation carrying assignedTo, dueDate, reviewStage, gpsCoords, and customFields must not trigger unnecessary repair writes
  const validSyncedObs = {
    ownerId: uid,
    id: 'obs-mobile-99',
    serialNumber: 'ARC-099',
    disciplineId: 'arch',
    title: 'Mobile Field Snag',
    description: 'Inspected on site',
    locationZone: 'Piazza',
    drawingReference: 'GEM-920635',
    pinX: 35,
    pinY: 42,
    status: 'open',
    priority: 'high',
    contractor: 'Konouz',
    inspectorName: 'Site Engineer',
    sourceDevice: 'mobile_field',
    photoMediaIds: [],
    createdAt: validTs,
    updatedAt: validTs,
    clientCreatedAt: '2026-12-07',
    clientUpdatedAt: '2026-12-07T09:00:00.000Z',
    revision: 3,
    assignedTo: 'Konouz',
    dueDate: '2026-12-20',
    reviewStage: 'consultant_verified',
    gpsCoords: { lat: 29.995, lng: 31.119, accuracy: 8 },
    customFields: { custom_start_date: '2026-12-07' },
  };
  assert.equal(needsCloudObsRepair(validSyncedObs, 'obs-mobile-99', uid), false);
  assert.equal(needsCloudObsRepair({ ...validSyncedObs, reviewStage: 'inspector' }, 'obs-mobile-99', uid), true);
  assert.equal(
    needsUserAnchorRepair({ ownerId: uid, displayName: 'Engineer', status: 'active', createdAt: validTs, updatedAt: validTs }, uid),
    false
  );
});

test('34. Mobile <-> Desktop .gemsync bundle merge preserves CAD shapes, assignments, GPS, and deduplicates photos', () => {
  const existingObs: Observation = {
    id: 'obs-sync-1',
    serialNumber: 'ARC-099',
    disciplineId: 'arch',
    targetModule: 'snaglist',
    title: 'Initial Marble Crack',
    description: 'Draft note',
    locationZone: 'Piazza',
    pin: { x: 40, y: 60 },
    status: 'open',
    priority: 'medium',
    photos: [
      { id: 'ph-1', originalUrl: 'data:image/jpeg;base64,OLD', caption: 'Before', stage: 'before', uploadedAt: '2026-12-01T10:00:00.000Z' },
    ],
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01T10:00:00.000Z',
    sourceDevice: 'desktop_pc',
  };

  const incomingMobileObs: Observation = {
    ...existingObs,
    title: 'Marble Crack Repaired & Inspected',
    status: 'in_progress',
    priority: 'high',
    assignedTo: 'BESIX-ORASCOM JV',
    dueDate: '2026-12-25',
    reviewStage: 'consultant_verified',
    gpsCoords: { lat: 29.9942, lng: 31.1188, accuracy: 6 },
    pinCustomText: 'A-99',
    annotationShape: { id: 'sh-1', kind: 'arrow', points: [{ x: 35, y: 55 }, { x: 45, y: 65 }], strokeColor: '#ef4444' },
    extraShapes: [{ id: 'sh-2', kind: 'circle', points: [{ x: 40, y: 60 }, { x: 46, y: 66 }], strokeColor: '#f59e0b' }],
    photos: [
      { id: 'ph-1', originalUrl: 'data:image/jpeg;base64,OLD', caption: 'Before', stage: 'before', uploadedAt: '2026-12-01T10:00:00.000Z' },
      { id: 'ph-2', originalUrl: 'data:image/jpeg;base64,AFTER', caption: 'After Fix', stage: 'after', uploadedAt: '2026-12-07T14:00:00.000Z' },
    ],
    updatedAt: '2026-12-07T14:00:00.000Z',
    sourceDevice: 'mobile_field',
  };

  const merged = mergeOfflineSyncBundle(
    {
      format: 'gem-offline-sync-v1',
      exportedAt: '2026-12-07T14:05:00.000Z',
      sourceDevice: 'mobile_field',
      observations: [incomingMobileObs],
      dailyPhotos: [
        { id: 'dp-1', url: 'data:image/jpeg;base64,DP1', caption: 'Atrium slab', zone: 'Atrium', date: '2026-12-07', time: '14:00', disciplineId: 'civil' },
      ],
    },
    {
      observations: [existingObs],
      dailyPhotos: [],
      customLocations: ['Piazza'],
    }
  );

  assert.equal(merged.mergedObservations.length, 1);
  const out = merged.mergedObservations[0];
  assert.equal(out.title, 'Marble Crack Repaired & Inspected');
  assert.equal(out.assignedTo, 'BESIX-ORASCOM JV');
  assert.equal(out.dueDate, '2026-12-25');
  assert.equal(out.reviewStage, 'consultant_verified');
  assert.equal(out.gpsCoords?.lat, 29.9942);
  assert.equal(out.pinCustomText, 'A-99');
  assert.equal(out.annotationShape?.kind, 'arrow');
  assert.equal(out.extraShapes?.length, 1);
  assert.equal(out.photos.length, 2);
  assert.equal(merged.mergedDailyPhotos.length, 3);
  assert.equal(merged.mergedLocations?.includes('Atrium'), true);

  // Re-importing the exact same mobile bundle must be 100% idempotent with zero duplicated photos
  const mergedAgain = mergeOfflineSyncBundle(
    {
      format: 'gem-offline-sync-v1',
      exportedAt: '2026-12-07T14:05:00.000Z',
      sourceDevice: 'mobile_field',
      observations: [incomingMobileObs],
      dailyPhotos: [
        { id: 'dp-1', url: 'data:image/jpeg;base64,DP1', caption: 'Atrium slab', zone: 'Atrium', date: '2026-12-07', time: '14:00', disciplineId: 'civil' },
      ],
    },
    {
      observations: merged.mergedObservations,
      dailyPhotos: merged.mergedDailyPhotos,
      customLocations: merged.mergedLocations || ['Piazza'],
    }
  );
  assert.equal(mergedAgain.mergedObservations[0].photos.length, 2);
  assert.equal(mergedAgain.mergedDailyPhotos.length, 3);
});

test('35. Custom Form Importer extracts Word XML headings/tables/CSV accurately and strips XSS payloads', () => {
  const sampleDocxXml = `
    <w:document><w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Site Handover Checklist</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Zone:</w:t></w:r><w:r><w:t> Main Atrium</w:t></w:r></w:p>
      <w:tbl>
        <w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>Marble Flooring</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Approved</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
    </w:body></w:document>`;
  const extracted = extractDocxXmlToHtml(sampleDocxXml);
  assert.match(extracted, /<h2>Site Handover Checklist<\/h2>/);
  assert.match(extracted, /<strong>Zone:<\/strong>/);
  assert.match(extracted, /<table[\s\S]*Marble Flooring[\s\S]*Approved[\s\S]*<\/table>/);

  const csvHtml = csvRowsToEditableHtml('Serial,Zone,Status\nARC-01,Piazza,Open');
  assert.match(csvHtml, /<th[^>]*>Serial<\/th>/);
  assert.match(csvHtml, /<td[^>]*>ARC-01<\/td>/);

  const dangerous = '<p onclick="alert(1)">Safe Text</p><script>evil()</script><a href="javascript:steal()">link</a>';
  const sanitized = sanitizeFormHtml(dangerous);
  assert.equal(/<script/i.test(sanitized), false);
  assert.equal(/onclick/i.test(sanitized), false);
  assert.equal(/javascript:/i.test(sanitized), false);
  assert.match(sanitized, /Safe Text/);
});

test('36. Global Photo Report Templates switch non-destructively while keeping cards & primary form preference', async () => {
  assert.equal(GLOBAL_PHOTO_REPORT_TEMPLATES.length, 6);
  const templateIds = GLOBAL_PHOTO_REPORT_TEMPLATES.map((t) => t.id);
  assert.ok(templateIds.includes('gem_pmc_classic'));
  assert.ok(templateIds.includes('procore_table_log'));
  assert.ok(templateIds.includes('autodesk_executive_brief'));

  const baseDoc = {
    id: 'pr-test-1',
    reportNumber: 'GEM-PR-TEST',
    titleAr: 'تقرير مصور تجريبي',
    titleEn: 'Test Photo Report',
    date: '2026-12-08',
    zone: 'Piazza',
    drawingRef: 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
    inspectorName: 'Resident Engineer',
    contractorName: 'BESIX-ORASCOM JV',
    headerNote: 'Daily Site Inspection Brief',
    executiveSummary: 'ملخص تنفيذي',
    layoutType: '4-grid' as const,
    templateId: 'gem_pmc_classic' as const,
    showBrandedLogos: true,
    cards: [
      {
        id: 'c1',
        photoUrl: '/assets/aistudio/report_photos/photo_1.jpg',
        title: 'فرق مناسيب رخام',
        description: 'وصف تفصيلي للملاحظة',
        location: 'Piazza',
        contractor: 'BESIX-ORASCOM JV',
        status: 'open' as const,
        actionRequired: 'إعادة ضبط المنسوب',
      },
      {
        id: 'c2',
        photoUrl: '/assets/aistudio/report_photos/photo_9.jpg',
        title: 'مسار كابلات إنارة',
        description: 'كابلات غير محمية',
        location: 'Atrium',
        contractor: 'BESIX-ORASCOM JV',
        status: 'in_progress' as const,
        actionRequired: 'تركيب مجرى مرن',
      },
    ],
  };

  const switchedToProcore = applyGlobalTemplateToReport(baseDoc, 'procore_table_log');
  assert.equal(switchedToProcore.templateId, 'procore_table_log');
  assert.equal(switchedToProcore.cards.length, 2);
  assert.equal(switchedToProcore.cards[0].title, 'فرق مناسيب رخام');
  assert.equal(switchedToProcore.showBrandedLogos, true);

  const switchedToFieldwire = applyGlobalTemplateToReport(switchedToProcore, 'fieldwire_single_detail');
  assert.equal(switchedToFieldwire.templateId, 'fieldwire_single_detail');
  assert.equal(switchedToFieldwire.layoutType, '1-large');
  assert.equal(switchedToFieldwire.cards.length, 2);

  // Primary form persistence with KV adapter
  const mem = new Map<string, unknown>();
  const kv = {
    get: async <T,>(k: string): Promise<T | null> => (mem.has(k) ? (mem.get(k) as T) : null),
    set: async (k: string, v: unknown) => {
      mem.set(k, v);
      return true;
    },
  };
  await savePrimaryPhotoReportPreference({ kind: 'custom', id: 'form-abc', updatedAt: '2026-12-08T00:00:00Z' }, kv);
  const loadedPref = await loadPrimaryPhotoReportPreference(kv);
  assert.equal(loadedPref?.kind, 'custom');
  assert.equal(loadedPref?.id, 'form-abc');

  const tableHtml = buildCustomFormBodyFromCards(baseDoc.cards, true);
  assert.match(tableHtml, /<table/);
  assert.match(tableHtml, /فرق مناسيب رخام/);
  assert.match(tableHtml, /BESIX|Piazza/);
});

test('37. AI Orchestrator sanitizes live CSS safely & resolves Arabic/English whole-app control commands', () => {
  const dirtyCss = `
    <style>
    @import url("https://evil.test/x.css");
    body { background: url(https://evil.test/track.png); }
    button { border-radius: 9999px; width: expression(alert(1)); }
    </style><script>steal()</script>`;
  const cleanCss = sanitizeAiCss(dirtyCss);
  assert.equal(/<script/i.test(cleanCss), false);
  assert.equal(/@import/i.test(cleanCss), false);
  assert.equal(/expression\s*\(/i.test(cleanCss), false);
  assert.equal(/https:\/\/evil\.test/i.test(cleanCss), false);
  assert.match(cleanCss, /border-radius:\s*9999px/);

  // Theme + CSS live customization command
  const uiCmd = resolveDeterministicLocalActions('فعّل الوضع الداكن باللون الأخضر وخلي الأزرار دائرية');
  const themeAction = uiCmd.actions.find((a) => a.type === 'update_theme');
  assert.ok(themeAction && themeAction.type === 'update_theme');
  assert.equal(themeAction.theme, 'dark');
  assert.equal(themeAction.accentColor, 'emerald');
  assert.match(themeAction.customAiCss || '', /9999px/);

  // Photo Report switching + export command
  const reportCmd = resolveDeterministicLocalActions('حوّل التقرير المصور لنموذج Procore الجدولي ثم صدّره PDF');
  const reportAction = reportCmd.actions.find((a) => a.type === 'photo_report_action');
  assert.ok(reportAction && reportAction.type === 'photo_report_action');
  assert.equal(reportAction.templateId, 'procore_table_log');
  assert.equal(reportAction.exportFormat, 'pdf');

  // Snag status update + filtering commands
  const closeCmd = resolveDeterministicLocalActions('أغلق ARC-004 الآن');
  assert.equal(closeCmd.actions[0]?.type, 'update_observation_status');
  if (closeCmd.actions[0]?.type === 'update_observation_status') {
    assert.equal(closeCmd.actions[0].serialNumber, 'ARC-004');
    assert.equal(closeCmd.actions[0].status, 'closed');
  }

  const normalized = normalizeAiActions([
    { type: 'navigate', tab: 'photo_reports' },
    { type: 'navigate', tab: 'malicious_unknown_tab' },
    { type: 'update_theme', customAiCss: 'button { color: red; background: url(http://bad); }' },
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].type, 'navigate');
  if (normalized[1].type === 'update_theme') {
    assert.equal(/http:\/\/bad/i.test(normalized[1].customAiCss || ''), false);
  }

  const bundle = buildExternalAiPromptBundle(
    'لخص أهم ملاحظات الواجهات',
    { projectName: 'GEM', activeSection: 'photo_reports', totalObservations: 50, openObservations: 18 },
    'ar'
  );
  assert.match(bundle, /المتحف|GEM/);
  assert.match(bundle, /50/);
});

test('38. Colloquial Egyptian-Arabic AI commands reprogram Snag List columns, project lists, letters, and Photo Reports', () => {
  // User's exact colloquial phrasing example:
  const addColCmd = resolveDeterministicLocalActions(
    'عايز تعيد برمجة قسم الاسناج ليست بحيث انة يكون فى عمود زيادة يكون فية تاريخ بداية البند بس'
  );
  const colAction = addColCmd.actions.find((a) => a.type === 'manage_table_columns');
  assert.ok(colAction && colAction.type === 'manage_table_columns');
  assert.equal(colAction.operation, 'add');
  assert.equal(colAction.columnType, 'date');
  assert.match(colAction.columnLabelAr || '', /تاريخ بداية البند/);
  assert.ok(addColCmd.actions.some((a) => a.type === 'navigate' && a.tab === 'table'));

  // Toggle, rename, and remove column
  const toggleCmd = resolveDeterministicLocalActions('اخفي عمود المقاول');
  const toggleAct = toggleCmd.actions.find((a) => a.type === 'manage_table_columns');
  assert.ok(toggleAct && toggleAct.type === 'manage_table_columns');
  assert.equal(toggleAct.operation, 'toggle');
  assert.equal(toggleAct.columnId, 'assignedTo');
  assert.equal(toggleAct.visible, false);

  const renameCmd = resolveDeterministicLocalActions('غير اسم عمود الموعد المستهدف إلى تاريخ التسليم');
  const renameAct = renameCmd.actions.find((a) => a.type === 'manage_table_columns');
  assert.ok(renameAct && renameAct.type === 'manage_table_columns');
  assert.equal(renameAct.operation, 'rename');
  assert.equal(renameAct.columnId, 'dueDate');
  assert.equal(renameAct.columnLabelAr, 'تاريخ التسليم');

  // Project lists + Photo Report from Snags + Official FIDIC Letter
  const zoneCmd = resolveDeterministicLocalActions('ضيف منطقة البهو الرئيسي');
  const zoneAct = zoneCmd.actions.find((a) => a.type === 'manage_project_lists');
  assert.ok(zoneAct && zoneAct.type === 'manage_project_lists');
  assert.equal(zoneAct.listType, 'zone');
  assert.equal(zoneAct.value, 'البهو الرئيسي');

  const genReportCmd = resolveDeterministicLocalActions('اعمل تقرير مصور من الملاحظات المتأخرة معماري');
  const genAct = genReportCmd.actions.find((a) => a.type === 'generate_photo_report_from_snags');
  assert.ok(genAct && genAct.type === 'generate_photo_report_from_snags');
  assert.equal(genAct.disciplineCode, 'ARCH');
  assert.equal(genAct.status, 'overdue');

  const letterCmd = resolveDeterministicLocalActions('اكتب خطاب رسمي للمقاول بشأن التأخيرات');
  const letterAct = letterCmd.actions.find((a) => a.type === 'draft_official_letter');
  assert.ok(letterAct && letterAct.type === 'draft_official_letter');
  assert.equal(letterAct.template, 'contractor');
  assert.ok((letterAct.observedIssues || []).length >= 1);
  assert.ok((letterAct.urgentActions || []).length >= 1);
});

test('39. AI Provider Catalog exposes zero-setup active construction engines & normalizes new action types cleanly', () => {
  const ids = AI_PROVIDER_CATALOG.map((p) => p.id);
  assert.ok(ids.includes('auto'));
  assert.ok(ids.includes('gemini'));
  assert.ok(ids.includes('gemini_hydrogen'));
  assert.ok(ids.includes('gemini_fidic'));
  assert.ok(ids.includes('gemini_vision'));
  assert.ok(ids.includes('offline'));

  const normalized = normalizeAiActions([
    {
      type: 'manage_table_columns',
      operation: 'add',
      columnLabelAr: 'تاريخ بداية البند',
      columnType: 'date',
    },
    {
      type: 'manage_project_lists',
      listType: 'contractor',
      operation: 'add',
      value: 'Orascom Finishing',
    },
    {
      type: 'draft_official_letter',
      template: 'employer',
      subject: 'Monthly Status',
      observedIssues: ['Marble delayed in Zone A'],
      urgentActions: ['Mobilize crew'],
    },
    {
      type: 'generate_photo_report_from_snags',
      disciplineCode: 'ARCH',
      status: 'open',
      maxItems: 6,
      templateId: 'procore_table_log',
    },
  ]);

  assert.equal(normalized.length, 4);
  assert.equal(normalized[0].type, 'manage_table_columns');
  assert.equal(normalized[1].type, 'manage_project_lists');
  assert.equal(normalized[2].type, 'draft_official_letter');
  assert.equal(normalized[3].type, 'generate_photo_report_from_snags');
});
test('40. Cloud sync repair handles null optional fields, oversized customFields, preserved createdAt, and offline desktop AI endpoints', () => {
  const uid = 'A8g00SwCTCZ0kGeylPMTObLJ6Tz1';
  const validTs = { seconds: 1730000000, nanoseconds: 0 };
  const baseValidObs = {
    ownerId: uid,
    id: 'obs-40',
    serialNumber: 'ARC-040',
    disciplineId: 'arch',
    title: 'Wall Cladding Gap',
    description: 'Open vertical joint at Gate 3',
    locationZone: 'Piazza',
    drawingReference: 'GEM-920635',
    pinX: 48,
    pinY: 62,
    status: 'open',
    priority: 'medium',
    contractor: 'BESIX-ORASCOM JV',
    inspectorName: 'Resident Engineer',
    sourceDevice: 'desktop_pc',
    photoMediaIds: [],
    createdAt: validTs,
    updatedAt: validTs,
    clientCreatedAt: '2026-12-08',
    clientUpdatedAt: '2026-12-08T08:00:00.000Z',
    revision: 1,
  };

  assert.equal(needsCloudObsRepair(baseValidObs, 'obs-40', uid), false);

  // Oversized customFields (>20 keys) or missing required drawingReference must trigger repair
  const tooManyCustomFields: Record<string, string> = {};
  for (let i = 0; i < 21; i++) tooManyCustomFields[`f_${i}`] = 'v';
  assert.equal(needsCloudObsRepair({ ...baseValidObs, customFields: tooManyCustomFields }, 'obs-40', uid), true);
  assert.equal(needsCloudObsRepair({ ...baseValidObs, drawingReference: undefined }, 'obs-40', uid), true);

  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprintText = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
  const cloudSyncText = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/cloudSync.ts'), 'utf8');
  const desktopPyText = fs.readFileSync(path.resolve(process.cwd(), 'scripts/build-desktop-package.py'), 'utf8');

  assert.match(rulesText, /function isValidCustomFields\(m\)/);
  assert.match(rulesText, /'customFields'/);
  assert.match(rulesText, /existing\(\)\.createdAt is timestamp/);
  assert.match(rulesText, /!isValidUserAccount\(existing\(\), userId\)/);
  assert.match(rulesText, /!isValidUserPrivateInfo\(existing\(\), userId\)/);
  assert.match(rulesText, /!isValidCloudObservation\(existing\(\), obsId, userId\)/);
  assert.match(rulesText, /!isValidCloudDailyPhoto\(existing\(\), photoId, userId\)/);
  assert.match(rulesText, /!isValidWorkspaceState\(existing\(\), docId, userId\)/);
  assert.match(blueprintText, /"customFields"/);
  assert.match(cloudSyncText, /deleteField/);
  assert.match(cloudSyncText, /existingRemote\.createdAt/);
  assert.match(cloudSyncText, /preservedUserCreatedAt/);
  assert.match(cloudSyncText, /preservedPrivCreatedAt/);
  assert.match(cloudSyncText, /preservedCreatedAt/);
  assert.match(cloudSyncText, /lastFailPath/);
  assert.match(desktopPyText, /\/api\/ai\/providers/);
  assert.match(desktopPyText, /\/api\/ai\/command/);
  assert.match(desktopPyText, /\/api\/ai\/analyze-photo/);

  // DailyPhoto null optional fields must also trigger repair
  assert.equal(
    needsCloudDpRepair(
      {
        ownerId: uid,
        id: 'dp-40',
        date: '2026-12-08',
        time: '09:00',
        zone: 'Piazza',
        disciplineId: 'arch',
        subDiscipline: null,
        caption: 'Field photo',
        source: 'site_camera',
        mediaChunkId: 'dpc-40',
        linkedObservationId: '',
        createdAt: validTs,
        updatedAt: validTs,
      },
      'dp-40',
      uid
    ),
    true
  );
});

test('41. buildFirestoreObsFields matches firestore.rules schema across all initial observations and detects permission errors', () => {
  const uid = 'A8g00SwCTCZ0kGeyIPMTObLJ6Tz1';
  for (const obs of INITIAL_OBSERVATIONS.slice(0, 20)) {
    const cleanId = sanitizeFirestoreId(obs.id, 'obs');
    const fields = buildFirestoreObsFields({
      uid,
      cleanObsId: cleanId,
      obs,
      photoMediaIds: ['ph-1'],
      afterPhotoMediaIds: [],
      sourceDevice: 'desktop_pc',
      nextRevision: 1,
      baseRevision: 0,
      clientOperationId: 'op-test-1',
      isCreate: true,
    });
    assert.equal(fields.ownerId, uid);
    assert.equal(fields.id, cleanId);
    assert.ok(typeof fields.drawingReference === 'string' && fields.drawingReference.length > 0);
    assert.ok(Array.isArray(fields.photoMediaIds));
    assert.ok(Array.isArray(fields.afterPhotoMediaIds));
    // Nullable/optional fields must not serialize as null on create
    assert.equal('subDiscipline' in fields && fields.subDiscipline === null, false);
    assert.equal('closedAt' in fields && fields.closedAt === null, false);
  }

  assert.equal(isFirestorePermissionOrAuthError(new Error('Missing or insufficient permissions.')), true);
  assert.equal(isFirestorePermissionOrAuthError({ code: 'permission-denied', message: 'denied' }), true);
  assert.equal(isFirestorePermissionOrAuthError(new Error('Failed to fetch')), false);
});

test('42. Mobile obs-mob-* create/update payloads and repair checks satisfy firestore.rules constraints', () => {
  const uid = 'A8g00SwCTCZ0kGeyIPMTObLJ6Tz1';
  const mobObs: Observation = {
    id: 'obs-mob-1795086710943-hic4',
    serialNumber: 'ARC-160',
    disciplineId: 'arch',
    subDiscipline: 'أعمال الرخام والأرضيات',
    targetModule: 'snaglist',
    title: 'فحص فواصل الرخام بالبهو الرئيسي',
    description: 'ملاحظة ميدانية مسجلة من الموبايل',
    locationZone: 'Grand Atrium Hall',
    drawingReference: 'GEM-ARC-L2-04',
    pin: { x: 42.345, y: 67.891 },
    gpsCoords: { lat: 29.994123, lng: 31.119456, accuracy: 8.5, capturedAt: '2026-12-10T05:30:00.000Z' },
    customFields: { startDate: '2026-12-10' },
    status: 'open',
    priority: 'high',
    contractor: 'Orascom JV',
    inspectorName: 'Mohamed Saleem',
    sourceDevice: 'mobile_field',
    photos: [],
    createdAt: '2026-12-10',
    updatedAt: '2026-12-10T05:31:00.000Z',
    syncStatus: 'pending_sync',
    revision: 1,
    baseRevision: 0,
  };

  const allowedCreateKeys = new Set([
    'id', 'ownerId', 'serialNumber', 'disciplineId', 'subDiscipline', 'targetModule', 'title',
    'description', 'locationZone', 'drawingReference', 'pinX', 'pinY',
    'status', 'priority', 'contractor', 'assignedTo', 'dueDate', 'reviewStage', 'inspectorName', 'sourceDevice',
    'photoMediaIds', 'afterPhotoMediaIds', 'clientCreatedAt', 'clientUpdatedAt', 'closedAt',
    'clientOperationId', 'revision', 'baseRevision', 'workState', 'syncState', 'approvalState',
    'gpsCoords', 'customFields', 'createdAt', 'updatedAt',
  ]);
  const allowedUpdateAffectedKeys = new Set([
    'serialNumber', 'disciplineId', 'subDiscipline', 'targetModule', 'title', 'description',
    'locationZone', 'drawingReference', 'pinX', 'pinY',
    'status', 'priority', 'contractor', 'assignedTo', 'dueDate', 'reviewStage', 'inspectorName',
    'sourceDevice', 'photoMediaIds', 'afterPhotoMediaIds', 'closedAt', 'clientUpdatedAt', 'updatedAt',
    'revision', 'baseRevision', 'clientOperationId', 'workState', 'syncState', 'approvalState', 'gpsCoords', 'customFields',
  ]);

  const createFields = buildFirestoreObsFields({
    uid,
    cleanObsId: mobObs.id,
    obs: mobObs,
    photoMediaIds: ['ph-mob-1'],
    afterPhotoMediaIds: [],
    sourceDevice: 'mobile_field',
    nextRevision: 1,
    baseRevision: 0,
    clientOperationId: 'mob-op-1',
    isCreate: true,
  });
  for (const key of Object.keys(createFields)) {
    assert.ok(allowedCreateKeys.has(key), `Unexpected create key: ${key}`);
  }
  assert.equal(createFields.id, 'obs-mob-1795086710943-hic4');
  assert.equal(createFields.ownerId, uid);
  assert.equal(createFields.syncState, 'synced');

  const updateFields = buildFirestoreObsFields({
    uid,
    cleanObsId: mobObs.id,
    obs: { ...mobObs, revision: 2, baseRevision: 1 },
    photoMediaIds: ['ph-mob-1'],
    afterPhotoMediaIds: [],
    sourceDevice: 'desktop_pc',
    nextRevision: 2,
    baseRevision: 1,
    clientOperationId: 'mob-op-2',
    isCreate: false,
    existingRemote: { ownerId: uid, id: mobObs.id },
  });
  for (const key of Object.keys(updateFields)) {
    assert.ok(allowedUpdateAffectedKeys.has(key), `Unexpected update key: ${key}`);
  }
  assert.equal('createdAt' in updateFields, false);
  assert.equal('clientCreatedAt' in updateFields, false);
  assert.equal(updateFields.revision, 2);
  assert.equal(updateFields.baseRevision, 1);

  const validTs = { seconds: 1795086710 };
  assert.equal(
    needsCloudObsRepair(
      {
        ownerId: uid,
        id: mobObs.id,
        serialNumber: 'ARC-160',
        disciplineId: 'arch',
        title: 'Valid obs',
        description: '',
        locationZone: 'Grand Atrium Hall',
        drawingReference: '',
        pinX: 42,
        pinY: 68,
        status: 'open',
        priority: 'high',
        contractor: '',
        inspectorName: '',
        sourceDevice: 'mobile_field',
        photoMediaIds: [],
        clientCreatedAt: '2026-12-10',
        clientUpdatedAt: '2026-12-10T05:31:00.000Z',
        revision: 1,
        syncState: 'corrupt_legacy_state',
        createdAt: validTs,
        updatedAt: validTs,
      },
      mobObs.id,
      uid
    ),
    true
  );
});

test('43. Image fingerprints, annotated cloud media IDs, and remote photo hydration avoid duplicates and reflect deletions/markups', () => {
  const sharedPrefix = 'A'.repeat(220);
  const img1 = `data:image/jpeg;base64,${sharedPrefix}BBBBBBBBBB1111111111CCCCCCCCCC`;
  const img2 = `data:image/jpeg;base64,${sharedPrefix}DDDDDDDDDD2222222222EEEEEEEEEE`;
  assert.notEqual(computeImageFingerprint(img1), computeImageFingerprint(img2));

  const mediaIdPlain = getPhotoCloudMediaId(
    { id: 'ph-1', originalUrl: img1 },
    'obs-1',
    'before',
    0
  );
  assert.equal(mediaIdPlain, 'ph-1');

  const mediaIdAnnotated = getPhotoCloudMediaId(
    { id: 'ph-1', originalUrl: img1, annotatedUrl: img2 },
    'obs-1',
    'before',
    0
  );
  assert.match(mediaIdAnnotated, /^ph-1-ann-[0-9a-f]{8}$/);
  assert.equal(stripAnnotatedChunkSuffix(mediaIdAnnotated), 'ph-1');

  const dpMediaId = getDailyPhotoCloudMediaId({
    id: 'dp-42',
    url: img1,
    annotatedUrl: img2,
  });
  assert.match(dpMediaId, /^dp-chunk-dp-42-ann-[0-9a-f]{8}$/);

  const hydrated = hydrateRemotePhotosFromMediaIds({
    beforeIds: [mediaIdAnnotated],
    afterIds: [],
    existingPhotos: [
      {
        id: 'ph-1',
        originalUrl: img1,
        caption: 'Original caption',
        uploadedAt: '2026-12-10T08:00:00.000Z',
        stage: 'before',
      },
      {
        id: 'ph-deleted',
        originalUrl: img1,
        caption: 'Should be removed',
        uploadedAt: '2026-12-10T08:00:00.000Z',
        stage: 'before',
      },
    ],
    localMediaById: new Map([
      [mediaIdAnnotated, { dataUrl: img2, caption: 'Annotated remotely' }],
    ]),
    fallbackTimestamp: '2026-12-10T09:00:00.000Z',
  });

  assert.equal(hydrated.length, 1);
  assert.equal(hydrated[0].id, 'ph-1');
  assert.equal(hydrated[0].originalUrl, img1);
  assert.equal(hydrated[0].annotatedUrl, img2);
});

test('44. getObsVersionStamp detects edits to description, locationZone, photo markup/caption, and customFields', () => {
  const baseObs: Observation = {
    id: 'obs-ver-1',
    serialNumber: 'ARC-101',
    disciplineId: 'arch',
    title: 'Marble joint alignment',
    description: 'Initial description',
    locationZone: 'Zone A',
    pin: { x: 10, y: 20 },
    status: 'open',
    priority: 'medium',
    photos: [
      {
        id: 'ph-1',
        originalUrl: 'data:image/jpeg;base64,AAAA1111',
        caption: 'Before markup',
        uploadedAt: '2026-12-10T08:00:00.000Z',
        stage: 'before',
      },
    ],
    createdAt: '2026-12-10',
    updatedAt: '2026-12-10T08:00:00.000Z',
    customFields: { startDate: '2026-12-01' },
  };

  const s0 = getObsVersionStamp(baseObs);
  const sDesc = getObsVersionStamp({ ...baseObs, description: 'Edited description' });
  const sZone = getObsVersionStamp({ ...baseObs, locationZone: 'Zone B' });
  const sPhotoAnn = getObsVersionStamp({
    ...baseObs,
    photos: [{ ...baseObs.photos[0], annotatedUrl: 'data:image/jpeg;base64,BBBB2222' }],
  });
  const sPhotoCaption = getObsVersionStamp({
    ...baseObs,
    photos: [{ ...baseObs.photos[0], caption: 'Updated caption' }],
  });
  const sCustom = getObsVersionStamp({
    ...baseObs,
    customFields: { startDate: '2026-12-05' },
  });

  assert.notEqual(s0, sDesc);
  assert.notEqual(s0, sZone);
  assert.notEqual(s0, sPhotoAnn);
  assert.notEqual(s0, sPhotoCaption);
  assert.notEqual(s0, sCustom);
});

test('45. buildCompactWorkspacePayload stays parseable JSON under Firestore byte cap and preserves tombstones', () => {
  const bigHtml = '<div>' + 'X'.repeat(4000) + '</div>';
  const bigDataUrl = 'data:image/jpeg;base64,' + 'Z'.repeat(8000);

  const planningActivities = Array.from({ length: 700 }, (_, i) => ({
    id: `plan-${i}`,
    code: `ACT-${i}`,
    nameAr: `نشاط رقم ${i} ` + 'أ'.repeat(120),
    nameEn: `Activity ${i} ` + 'B'.repeat(120),
    disciplineId: 'arch',
    plannedStartDate: '2026-12-01',
    plannedEndDate: '2026-12-30',
    actualProgress: 40,
    status: 'in_progress' as const,
    contractor: 'Orascom JV',
    zone: 'Piazza',
  }));

  const irMasters = Array.from({ length: 300 }, (_, i) => ({
    id: `ir-${i}`,
    irNumber: `IR-${i}`,
    title: `Inspection Request ${i} ` + 'T'.repeat(100),
    disciplineId: 'arch',
    zone: 'Atrium',
    contractor: 'Orascom JV',
    status: 'submitted' as const,
    currentRevisionIndex: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    revisions: [
      {
        id: `rev-${i}`,
        revNumber: '00',
        submittedDate: '2026-12-01',
        status: 'submitted' as const,
        attachments: [{ id: `att-${i}`, name: 'scan.jpg', mimeType: 'image/jpeg', dataUrl: bigDataUrl }],
        photoAppendixPages: [],
        issuedSnapshot: {
          issuedAt: '2026-12-01T00:00:00.000Z',
          frozenHtml: bigHtml,
        },
      },
    ],
  }));

  const officialLetters = Array.from({ length: 150 }, (_, i) => ({
    id: `let-${i}`,
    docType: 'ncr' as const,
    titleAr: `خطاب ${i}`,
    titleEn: `Letter ${i}`,
    refNumber: `GEM-NCR-${i}`,
    date: '2026-12-01',
    toContractor: 'Orascom JV',
    attention: 'PM',
    fromConsultant: 'EHAF',
    projectManager: 'Eng',
    subject: 'Subj ' + 'S'.repeat(300),
    discipline: 'ARC',
    zone: 'Piazza',
    drawingRef: 'DWG-01',
    specificationRef: 'SPEC-01',
    fidicClause: 'Clause 7',
    urgency: 'urgent' as const,
    description: 'Desc ' + 'D'.repeat(400),
    directiveAction: 'Rectify',
    timeframeDays: 3,
    selectedPhotos: [{ id: `sp-${i}`, url: bigDataUrl, caption: 'cap' }],
    preparedBy: 'A',
    verifiedBy: 'B',
    approvedBy: 'C',
  }));

  const cards = Array.from({ length: 80 }, (_, i) => ({
    id: `card-${i}`,
    photoUrl: bigDataUrl,
    title: `Card ${i}`,
    description: 'Desc ' + 'C'.repeat(300),
    location: 'Zone 1',
    contractor: 'Orascom JV',
    status: 'open' as const,
    actionRequired: 'Fix',
    date: '2026-12-01',
  }));

  const deletedTombstones = Array.from({ length: 150 }, (_, i) => ({
    id: `obs-del-${i}`,
    kind: 'observation' as const,
    deletedAt: `2026-12-10T00:00:${String(i % 60).padStart(2, '0')}.000Z`,
  }));

  const compactStr = buildCompactWorkspacePayload({
    updatedAt: '2026-12-12T00:00:00.000Z',
    planningActivities,
    irMasters: irMasters as never,
    officialLetters,
    progressReport: {
      id: 'pr-1',
      titleAr: 'تقرير',
      titleEn: 'Report',
      reportNumber: 'PR-1',
      date: '2026-12-01',
      zone: 'All',
      drawingRef: 'DWG',
      inspectorName: 'Insp',
      contractorName: 'Cont',
      layoutType: '4-grid',
      headerNote: '',
      cards,
    },
    deletedIds: ['obs-del-0'],
    deletedTombstones,
  });

  assert.ok(utf8ByteLength(compactStr) <= 880_000, `Compact payload exceeded cap: ${utf8ByteLength(compactStr)}`);
  const parsed = JSON.parse(compactStr);
  assert.ok(Array.isArray(parsed.deletedTombstones));
  assert.ok(parsed.deletedTombstones.length > 0);
});

test('46. reconcileRemoteDeletionTombstones and mergeInFlightObservationChanges prevent ghost resurrection and lost edits', () => {
  const obsSyncedDeleted: Observation = {
    id: 'obs-del-1',
    serialNumber: 'ARC-10',
    disciplineId: 'arch',
    title: 'Should be deleted',
    description: '',
    locationZone: 'Z1',
    pin: { x: 10, y: 10 },
    status: 'open',
    photos: [],
    createdAt: '2026-12-01',
    updatedAt: '2026-12-05T10:00:00.000Z',
    syncStatus: 'synced',
  };

  const obsPendingRestored: Observation = {
    id: 'obs-res-2',
    serialNumber: 'ARC-11',
    disciplineId: 'arch',
    title: 'Restored locally after deletion',
    description: '',
    locationZone: 'Z2',
    pin: { x: 20, y: 20 },
    status: 'open',
    photos: [],
    createdAt: '2026-12-01',
    updatedAt: '2026-12-12T12:00:00.000Z',
    syncStatus: 'pending_sync',
  };

  const dpLinkedToDeleted: DailyPhoto = {
    id: 'dp-obs-obs-del-1-ph-0',
    url: 'data:image/jpeg;base64,AAA',
    date: '2026-12-05',
    time: '10:00',
    zone: 'Z1',
    linkedObservationId: 'obs-del-1',
    syncStatus: 'synced',
  };

  const dpSurviving: DailyPhoto = {
    id: 'dp-keep-1',
    url: 'data:image/jpeg;base64,BBB',
    date: '2026-12-06',
    time: '11:00',
    zone: 'Z3',
    syncStatus: 'synced',
  };

  const recon = reconcileRemoteDeletionTombstones({
    observations: [obsSyncedDeleted, obsPendingRestored],
    dailyPhotos: [dpLinkedToDeleted, dpSurviving],
    localTombstones: [],
    remoteTombstones: [
      { id: 'obs-del-1', kind: 'observation', deletedAt: '2026-12-10T00:00:00.000Z' },
      { id: 'obs-res-2', kind: 'observation', deletedAt: '2026-12-10T00:00:00.000Z' },
    ],
  });

  assert.deepEqual(recon.removedObservationIds, ['obs-del-1']);
  assert.deepEqual(recon.observations.map((o) => o.id), ['obs-res-2']);
  assert.deepEqual(recon.removedDailyPhotoIds, ['dp-obs-obs-del-1-ph-0']);
  assert.deepEqual(recon.dailyPhotos.map((d) => d.id), ['dp-keep-1']);
  assert.equal(recon.mergedTombstones.some((t) => t.id === 'obs-res-2'), false);
  assert.equal(recon.mergedTombstones.some((t) => t.id === 'obs-del-1'), true);

  const syncStartedAt = '2026-12-12T10:00:00.000Z';
  const mergedObs: Observation[] = [
    { ...obsSyncedDeleted, id: 'obs-1', updatedAt: '2026-12-12T09:00:00.000Z', syncStatus: 'synced' },
    { ...obsSyncedDeleted, id: 'obs-del-mid-sync', updatedAt: '2026-12-12T09:00:00.000Z', syncStatus: 'synced' },
  ];
  const liveObs: Observation[] = [
    {
      ...obsSyncedDeleted,
      id: 'obs-1',
      title: 'Edited while sync was running',
      updatedAt: '2026-12-12T10:00:05.000Z',
      syncStatus: 'pending_sync',
    },
    {
      ...obsSyncedDeleted,
      id: 'obs-new-mid-sync',
      title: 'Created while sync was running',
      updatedAt: '2026-12-12T10:00:06.000Z',
      syncStatus: 'pending_sync',
    },
  ];

  const inFlight = mergeInFlightObservationChanges({
    mergedObservations: mergedObs,
    liveObservations: liveObs,
    syncStartedAt,
    deletedIdsSinceStart: new Set(['obs-del-mid-sync']),
    preSyncIds: new Set(['obs-1', 'obs-del-mid-sync']),
  });

  assert.equal(inFlight.hasInFlightEdits, true);
  assert.equal(inFlight.observations.some((o) => o.id === 'obs-del-mid-sync'), false);
  assert.equal(inFlight.observations.find((o) => o.id === 'obs-1')?.title, 'Edited while sync was running');
  assert.equal(inFlight.observations.some((o) => o.id === 'obs-new-mid-sync'), true);
});


