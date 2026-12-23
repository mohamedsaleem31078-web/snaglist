# GEM Construction Management Platform — Engineering Upgrade Changelog

## Overview
Full platform hardening and UX/architecture upgrade implementing domain state separation (`workState`, `syncState`, `approvalState`, `notificationState`), 3-way conflict resolution without silent Last-Write-Wins, hardened Firestore security rules, progressive media metadata storage, CAD Studio overhaul, and field-first offline mobile inspection workflows.

---

## Key Changes Implemented

### 1. Build Hygiene & Bundle Splitting
- **`package.json` & `vite.config.ts`**: Upgraded Vite/esbuild toolchain (`vite ^8.3.0`, `esbuild ^0.28.2`), added `eslint` rules script, and separated vendor chunks (`vendor-react`, `vendor-firebase`, `vendor-excel`, `vendor-pdf`, `vendor-docx`, `vendor-zip`, `vendor-icons`).
- **`src/utils/universalExporter.ts`**: Converted Excel/Word exporters to dynamic `import()` calls so heavy export libraries are loaded on demand (`index-*.js` entry bundle reduced to ~231 kB / ~60 kB gzip).

### 2. Domain State Machine, Conflict Resolution & Offline Durability
- **`src/domain/domainState.ts`**:
  - Explicit state dimensions: `workState`, `syncState`, `approvalState`, `notificationState`.
  - Validated transition matrix (`assertTransition`, `canTransitionWorkState`) preventing illegal shortcuts (e.g., `draft -> verified`).
  - Publish readiness validation (`validateObservationForPublish`) and unique `createUuid()` / `createClientOperationId()` generators.
- **`src/utils/conflictResolver.ts` & `src/components/ConflictResolverModal.tsx`**:
  - Implemented 3-way field-level merge (`detectConflict`, `detectObservationConflict`) comparing `local`, `remote`, and `base` snapshots.
  - Non-overlapping edits merge cleanly; overlapping edits or remote deletions raise explicit user resolution options (`Keep Local`, `Keep Cloud`, `Fork as New Revision`, `Discard Local`) instead of silent Last-Write-Wins.
- **`src/utils/storageEngine.ts`, `src/utils/mediaStorage.ts`, `src/utils/cloudSync.ts`, `src/db/syncRepo.ts`**:
  - Added durable `SyncOperation[]` outbox queue (`upsertSyncOperation`, `markSyncOperationsState`, `removeConfirmedSyncOperations`) and base revision snapshot store (`loadBaseSnapshots`, `saveBaseSnapshots`).
  - Added `calculateStorageFootprintKB()` and selective `clearLocalCacheOnly()` which clears disposable preview caches while preserving unsynced observations and pending `SyncOperation` queue entries.
  - Added progressive photo upload (`uploadObservationPhotoProgressive`) and media metadata tracking (`storagePath`, `downloadUrl`, `thumbnailUrl`, `checksum`, `sizeBytes`, `width`, `height`).

### 3. Security Rules & Data Model Hardening
- **`firestore.rules`, `firebase-blueprint.json`, `security_spec.md`**:
  - Enforced user/team isolation (`isOwner`, `isTeamMember`), immutable `id`/`ownerId`/`createdAt` keys, optimistic locking (`revision == existing().revision + 1` and `baseRevision == existing().revision`), and `clientOperationId` presence.
  - Role-gated official transitions (`verified` approval / `published` distribution) for `owner` and `consultant` roles only.
  - Added `/mediaMetadata/{mediaId}` rules validating owner, `storagePath`, and positive size limits.

### 4. Action Semantics, Scope Filtering & Search
- **`src/components/ActionButton.tsx` & `src/components/ConfirmDialog.tsx`**:
  - Unified action labels and semantics (`save`, `submit`, `publish`, `send`, `approve`, `delete`) with in-app `ConfirmDialog` replacements (zero `window.alert` / `window.confirm` / `window.open`).
- **`src/components/PrintAndExportModal.tsx`**, **`src/components/ObservationModal.tsx`**, **`src/components/ObservationDetailModal.tsx`**, **`src/components/GlobalSearchModal.tsx`**, **`src/App.tsx`**:
  - Pre-export scope filtering (`includeDrafts`, `includeUnpublished`) and official transition audit logging with `revision`, `scope`, and `clientOperationId`.

### 5. CAD Studio & Field Mobile Upgrades
- **`src/utils/cadGeometry.ts` & `src/components/InteractivePlanView.tsx`**:
  - Quadratic Bézier smooth freehand curves (`pointsToSmoothSvgPath`) and hit-testing helpers.
  - Regrouped floating CAD toolbar dock and contextual properties strip, keyboard shortcuts (`Escape`, `Enter`, `Delete`/`Backspace`, `Ctrl/Cmd+Z`), and multi-photo stacked inspection layout.
- **`src/utils/mobilePinClustering.ts`, `src/mobile/SnaglistMobileApp.tsx`, `src/components/MobileFieldView.tsx`**:
  - Persistent `local_only` / `pending_sync` pin layer visible across sessions until confirmed cloud sync.
  - Zoom-aware spatial pin clustering (`clusterBlueprintPins`) with tap-to-zoom focus and `stopPropagation` isolating pin taps from blueprint pan/pin placement.
  - Pulse halo (`animate-ping`) on active/selected pins, real-time 24-bar voice recording audio waveform, pinch-to-zoom blueprint gestures, offline search by serial/title/zone, visible active project/drawing & sync status header, offline auth/cloud guard, storage footprint + safe cache clearing, collapsible secondary metadata, and `min-h-11` touch targets.

---

## Verification Results
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npx eslint firestore.rules`: **PASS** (exit 0)
- `npx tsx --test tests/gem.acceptance.test.ts`: **PASS** (14/14 scenarios passed)
- `npm run build` (`vite build`): **PASS** (1,973 modules built cleanly in 2.87s; PWA service worker `dist/sw.js` generated with 58 precache entries)

### Running Verification Commands
```bash
npm run lint
npx eslint firestore.rules
npx tsx --test tests/gem.acceptance.test.ts
npm run build
```
