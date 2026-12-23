import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Undo2, X, Loader2, LayoutDashboard, CheckSquare, Map as MapIcon, ClipboardCheck, Smartphone } from 'lucide-react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { Header } from './components/Header';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { ErrorBoundary } from './components/ErrorBoundary';

const DashboardView = lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const MobileFieldView = lazy(() => import('./components/MobileFieldView').then(m => ({ default: m.MobileFieldView })));
const InteractivePlanView = lazy(() => import('./components/InteractivePlanView').then(m => ({ default: m.InteractivePlanView })));
const ObservationsTableView = lazy(() => import('./components/ObservationsTableView').then(m => ({ default: m.ObservationsTableView })));
const IRManagementView = lazy(() => import('./components/IRManagementView').then(m => ({ default: m.IRManagementView })));
const ReportsView = lazy(() => import('./components/ReportsView').then(m => ({ default: m.ReportsView })));
const PhotoReportStudio = lazy(() => import('./components/PhotoReportStudio').then(m => ({ default: m.PhotoReportStudio })));
const PlanningView = lazy(() => import('./components/PlanningView').then(m => ({ default: m.PlanningView })));
const OfficialLettersView = lazy(() => import('./components/OfficialLettersView').then(m => ({ default: m.OfficialLettersView })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const DailyPhotoGallery = lazy(() => import('./components/DailyPhotoGallery').then(m => ({ default: m.DailyPhotoGallery })));
const ObservationModal = lazy(() => import('./components/ObservationModal').then(m => ({ default: m.ObservationModal })));
const ObservationDetailModal = lazy(() => import('./components/ObservationDetailModal').then(m => ({ default: m.ObservationDetailModal })));
const PrintAndExportModal = lazy(() => import('./components/PrintAndExportModal').then(m => ({ default: m.PrintAndExportModal })));
const PrintableDocument = lazy(() => import('./components/PrintableDocument').then(m => ({ default: m.PrintableDocument })));
const DownloadAppModal = lazy(() => import('./components/DownloadAppModal').then(m => ({ default: m.DownloadAppModal })));
const AiAssistantDrawer = lazy(() => import('./components/AiAssistantDrawer').then(m => ({ default: m.AiAssistantDrawer })));
const ToolbarCustomizerModal = lazy(() => import('./components/ToolbarCustomizerModal').then(m => ({ default: m.ToolbarCustomizerModal })));
const RecycleBinModal = lazy(() => import('./components/RecycleBinModal').then(m => ({ default: m.RecycleBinModal })));
const AuditTrailModal = lazy(() => import('./components/AuditTrailModal').then(m => ({ default: m.AuditTrailModal })));
const GlobalSearchModal = lazy(() => import('./components/GlobalSearchModal').then(m => ({ default: m.GlobalSearchModal })));
const ConflictResolverModal = lazy(() => import('./components/ConflictResolverModal').then(m => ({ default: m.ConflictResolverModal })));
const ContractorPortalView = lazy(() => import('./components/ContractorPortalView').then(m => ({ default: m.ContractorPortalView })));
import { ConfirmDialog } from './components/ConfirmDialog';
import { useToast } from './components/ui/Toast';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { ShortcutsHelpModal } from './components/ui/ShortcutsHelpModal';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useAutoSaveAndBackup } from './hooks/useAutoSaveAndBackup';
import { authorizedFetch } from './lib/apiClient';
import { sanitizeAiCss, slugifyCustomColumnId, type AiAppAction, type AiProviderId } from './utils/aiOrchestrator';
import { applyGlobalTemplateToReport } from './utils/photoReportTemplates';

import {
  AppTabId,
  AuditAction,
  AuditLogEntry,
  AuditModule,
  CustomTableColumn,
  DailyPhoto,
  Discipline,
  IRMaster,
  IRTemplate,
  Observation,
  ObservationComment,
  ObservationReviewStage,
  ObservationStatus,
  PhotoReportCard,
  PinAnnotationShape,
  PlanningActivity,
  PrintSettings,
  ProjectMetadata,
  RecycleBinEntityType,
  RecycleBinEntry,
  SystemSettings,
} from './types';
import {
  DEFAULT_SUB_DISCIPLINES,
  INITIAL_DISCIPLINES,
  INITIAL_OBSERVATIONS,
  INITIAL_PROJECT,
  INITIAL_SYSTEM_SETTINGS,
} from './data/initialData';
import {
  DEFAULT_IR_RESULT_MEANINGS,
  DEFAULT_IR_TEMPLATE,
  INITIAL_IR_MASTERS,
} from './data/irInitialData';
import { CONTRACTOR_SCHEDULE_ACTIVITIES } from './data/contractorScheduleData';
import {
  exportPlanWithPins,
  exportToJSON,
  generateNextSerial,
  STORAGE_KEYS,
} from './utils/helpers';
import { parseAndMergeOfflineSyncPackage } from './utils/offlineSyncPackage';
import {
  idbGet,
  idbSet,
  loadBaseSnapshots,
  loadSyncOperations,
  MigrationStatus,
  runSafeMigrationIfNeeded,
  saveBaseSnapshots,
  saveObservationImmediate,
  upsertSyncOperation,
  validateAndSanitizeObservations,
  V6_STORE_KEYS,
} from './utils/storageEngine';
import { createAutoSnapshot, listAutoSnapshots } from './utils/backupManager';
import {
  applyCollectionDiff,
  buildDiffHistoryEntry,
  MAX_DIFF_HISTORY,
  type DiffHistoryEntry,
} from './utils/diffHistory';
import { computeObservationSla, isObservationOverdue } from './utils/slaTracker';
import {
  dispatchNotification,
  loadNotificationsAsync,
  loadNotificationsSync,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotifications,
  type AppNotification,
} from './services/notificationService';
import {
  approvalStateFromWorkState,
  assertTransition,
  createClientOperationId,
  createUuid,
  migrateObservationState,
  validateObservationForPublish,
} from './domain/domainState';
import type { ConflictResolutionChoice } from './components/ConflictResolverModal';
import { observationToVersionedRecord, type ConflictResult, type VersionedObservationRecord } from './utils/conflictResolver';
import {
  auth,
  formatFirebaseAuthError,
  signInWithGooglePopup,
  signOutUser,
  type ParsedAuthError,
} from './firebase';
import {
  computeImageFingerprint,
  deduplicateDailyPhotos,
  enqueuePendingSync,
  isFirestorePermissionOrAuthError,
  joinTeamWorkspace,
  loadPendingSyncQueue,
  mergeInFlightDailyPhotoChanges,
  mergeInFlightObservationChanges,
  pullWorkspaceStateFromCloud,
  pushWorkspaceStateToCloud,
  reconcileRemoteDeletionTombstones,
  resetSqlBackendProbe,
  sanitizeFirestoreId,
  syncAllWithCloud,
  syncTeamObservations,
  type DeletedRecordTombstone,
  type SyncProgressInfo,
  type SyncResultSummary,
  type WorkspaceSyncPayload,
} from './utils/cloudSync';

const INITIAL_DAILY_PHOTOS: DailyPhoto[] = [
  {
    id: 'ph-demo-1',
    url: '/assets/aistudio/report_photos/photo_1.jpg',
    date: '2026-11-10',
    time: '09:30',
    zone: 'Piazza',
    disciplineId: 'arch',
    caption: 'معاينة مناسيب تركيب رخام التيراس الخارجي والعراميس بساحة البلازا',
    material: 'Triesta Marble',
    workCategory: 'Hardscape & Paving',
    source: 'site_camera',
    keywords: ['marble', 'piazza', 'levels'],
  },
  {
    id: 'ph-demo-2',
    url: '/assets/aistudio/report_photos/photo_9.jpg',
    date: '2026-11-09',
    time: '14:15',
    zone: 'Ticketing Piazza D13',
    disciplineId: 'elec',
    caption: 'فحص مسارات كابلات الإنارة الديكورية أسفل الواجهة الزجاجية',
    workCategory: 'Decorative Lighting',
    source: 'site_camera',
    keywords: ['lighting', 'electrical', 'atrium'],
  },
  {
    id: 'ph-demo-3',
    url: '/assets/aistudio/report_photos/photo_14.jpg',
    date: '2026-11-08',
    time: '11:20',
    zone: 'Fountain WF-P19A',
    disciplineId: 'mech',
    caption: 'مراجعة فوهات وشبكة ضخ النافورة التفاعلية WF-P19A',
    workCategory: 'MEP Fountains',
    source: 'consultant',
    keywords: ['fountain', 'mechanical', 'wf-p19a'],
  },
  {
    id: 'ph-demo-4',
    url: '/assets/aistudio/report_photos/photo_19.jpg',
    date: '2026-11-07',
    time: '10:05',
    zone: 'Palm Trees Sector T16',
    disciplineId: 'land',
    caption: 'تدعيم أشجار النخيل وتنسيق أحواض الزراعة بقطاع T16',
    workCategory: 'Softscape & Palm Trees',
    source: 'site_camera',
    keywords: ['landscape', 'palm', 'irrigation'],
  },
];

function syncObservationPhotosToGallery(
  obs: Observation,
  existingGallery: DailyPhoto[],
  lang: 'ar' | 'en' = 'ar'
): { nextGallery: DailyPhoto[]; addedIds: string[] } {
  const photos = Array.isArray(obs.photos) ? obs.photos : [];
  if (photos.length === 0) return { nextGallery: existingGallery, addedIds: [] };

  const updated = [...existingGallery];
  const addedIds: string[] = [];

  for (let i = 0; i < photos.length; i++) {
    const ph = photos[i];
    const url = ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl;
    if (!url) continue;

    const synthId = `dp-obs-${obs.id}-${ph.id || i}`;
    const fp = computeImageFingerprint(url);
    const stageKeyword =
      ph.stage === 'after'
        ? lang === 'ar'
          ? 'بعد التلافي'
          : 'After'
        : ph.stage === 'reopen'
        ? lang === 'ar'
          ? 'إعادة فتح'
          : 'Re-open'
        : lang === 'ar'
        ? 'قبل التلافي'
        : 'Before';

    const existingIdx = updated.findIndex(
      (dp) =>
        dp.id === synthId ||
        (dp.linkedObservationId === obs.id &&
          (dp.id.endsWith(`-${ph.id}`) ||
            (fp && computeImageFingerprint(dp.annotatedUrl || dp.url) === fp)))
    );

    const upStr = String(ph.uploadedAt || obs.updatedAt || '');
    const timeMatch = upStr.match(/(\d{2}:\d{2})/);
    const dateVal = String(obs.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const timeVal = timeMatch ? timeMatch[1] : new Date().toTimeString().slice(0, 5);

    if (existingIdx >= 0) {
      updated[existingIdx] = {
        ...updated[existingIdx],
        url: ph.originalUrl || url,
        annotatedUrl: ph.annotatedUrl || ph.markedUpUrl || updated[existingIdx].annotatedUrl,
        zone: obs.locationZone || updated[existingIdx].zone,
        disciplineId: obs.disciplineId || updated[existingIdx].disciplineId,
        subDiscipline: obs.subDiscipline || updated[existingIdx].subDiscipline,
        linkedObservationId: obs.id,
        linkedSerialNumber: obs.serialNumber,
        caption: ph.caption || updated[existingIdx].caption || `${obs.serialNumber} — ${obs.title}`,
        keywords: Array.from(
          new Set([
            ...(updated[existingIdx].keywords || []).filter(
              (k) => k !== 'قبل التلافي' && k !== 'بعد التلافي' && k !== 'إعادة فتح' && k !== 'Before' && k !== 'After' && k !== 'Re-open'
            ),
            stageKeyword,
            obs.serialNumber,
          ])
        ),
        updatedAt: new Date().toISOString(),
      };
    } else {
      const entry: DailyPhoto = {
        id: synthId,
        url: ph.originalUrl || url,
        annotatedUrl: ph.annotatedUrl || ph.markedUpUrl,
        date: dateVal,
        time: timeVal,
        zone: obs.locationZone || 'Piazza',
        disciplineId: obs.disciplineId,
        subDiscipline: obs.subDiscipline,
        targetModule: 'snaglist',
        caption: ph.caption || `${obs.serialNumber} — ${obs.title}`,
        source: obs.sourceDevice === 'mobile_field' ? 'site_camera' : 'consultant',
        linkedObservationId: obs.id,
        linkedSerialNumber: obs.serialNumber,
        keywords: [stageKeyword, obs.serialNumber],
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending_sync',
      };
      updated.unshift(entry);
      addedIds.push(entry.id);
    }
  }

  return { nextGallery: updated, addedIds };
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [project, setProject] = useState<ProjectMetadata>(() => {
    const parsed = readLocalJson<Partial<ProjectMetadata> | null>(STORAGE_KEYS.PROJECT, null);
    return parsed
      ? {
          ...INITIAL_PROJECT,
          ...parsed,
          logoUrl: parsed.logoUrl || INITIAL_PROJECT.logoUrl,
        }
      : INITIAL_PROJECT;
  });

  const [disciplines, setDisciplines] = useState<Discipline[]>(() =>
    readLocalJson<Discipline[]>(STORAGE_KEYS.DISCIPLINES, INITIAL_DISCIPLINES)
  );

  const [observations, setObservations] = useState<Observation[]>(() => {
    const raw = readLocalJson<Observation[] | null>(STORAGE_KEYS.OBSERVATIONS, null);
    if (!raw) return INITIAL_OBSERVATIONS;
    const sanitized = validateAndSanitizeObservations<Observation>(raw);
    return sanitized.length > 0 ? sanitized : INITIAL_OBSERVATIONS;
  });

  const [dailyPhotos, setDailyPhotos] = useState<DailyPhoto[]>(() =>
    readLocalJson<DailyPhoto[]>(STORAGE_KEYS.DAILY_PHOTOS, INITIAL_DAILY_PHOTOS)
  );

  const [recycleBin, setRecycleBin] = useState<RecycleBinEntry[]>(() =>
    readLocalJson<RecycleBinEntry[]>(V6_STORE_KEYS.RECYCLE_BIN, [])
  );

  const [deletedTombstones, setDeletedTombstones] = useState<DeletedRecordTombstone[]>(() =>
    readLocalJson<DeletedRecordTombstone[]>('gem_deleted_tombstones_v1', [])
  );

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    readLocalJson<AuditLogEntry[]>(V6_STORE_KEYS.AUDIT_LOGS, [])
  );

  const [irMasters, setIrMasters] = useState<IRMaster[]>(() =>
    readLocalJson<IRMaster[]>(V6_STORE_KEYS.IR_MASTERS, INITIAL_IR_MASTERS)
  );

  const [irTemplates, setIrTemplates] = useState<IRTemplate[]>(() =>
    readLocalJson<IRTemplate[]>(V6_STORE_KEYS.IR_TEMPLATES, [DEFAULT_IR_TEMPLATE])
  );

  const [planningActivities, setPlanningActivities] = useState<PlanningActivity[]>(() =>
    readLocalJson<PlanningActivity[]>(STORAGE_KEYS.PLANNING, CONTRACTOR_SCHEDULE_ACTIVITIES)
  );

const mergeHydratedLocations = (saved?: string[]): string[] => {
  const base = Array.isArray(saved) && saved.length > 0 ? saved : INITIAL_SYSTEM_SETTINGS.customLocations;
  return Array.from(new Set([...base, 'Piazza', 'Recreation Garden', 'Sculpture Garden', ...INITIAL_SYSTEM_SETTINGS.customLocations]));
};

  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const parsed = readLocalJson<Partial<SystemSettings> | null>(STORAGE_KEYS.SETTINGS, null);
    if (!parsed) return INITIAL_SYSTEM_SETTINGS;
    let accent = parsed.accentColor;
    try {
      if (!localStorage.getItem('gem_lovable_palette_v1')) {
        if (!accent || accent === 'indigo') accent = 'amber';
        localStorage.setItem('gem_lovable_palette_v1', '1');
      }
    } catch {}
    return {
      ...INITIAL_SYSTEM_SETTINGS,
      ...parsed,
      ...(accent ? { accentColor: accent } : {}),
      customLocations: mergeHydratedLocations(parsed.customLocations),
      toolbar: { ...INITIAL_SYSTEM_SETTINGS.toolbar, ...(parsed.toolbar || {}) },
      pinStyle: { ...INITIAL_SYSTEM_SETTINGS.pinStyle, ...(parsed.pinStyle || {}) },
      columnVisibility: { ...INITIAL_SYSTEM_SETTINGS.columnVisibility, ...(parsed.columnVisibility || {}) },
      customSubDisciplines: {
        ...(INITIAL_SYSTEM_SETTINGS.customSubDisciplines || {}),
        ...(parsed.customSubDisciplines || {}),
      },
      customLabels: {
        ...(INITIAL_SYSTEM_SETTINGS.customLabels || {}),
        ...(parsed.customLabels || {}),
      },
      cadDefaults: {
        ...(INITIAL_SYSTEM_SETTINGS.cadDefaults!),
        ...(parsed.cadDefaults || {}),
      },
      printDefaults: {
        ...(INITIAL_SYSTEM_SETTINGS.printDefaults || {}),
        ...(parsed.printDefaults || {}),
      },
      mobileConfig: {
        ...(INITIAL_SYSTEM_SETTINGS.mobileConfig || {
          defaultModule: 'snaglist',
          autoClassifyVoice: true,
          requireMapPinForSnag: true,
          defaultZoom: 1,
          showDrawToolsOnMobile: true,
          batchManualSyncOnly: false,
          autoSyncOnOnline: true,
        }),
        ...(parsed.mobileConfig || {}),
        autoSyncOnOnline: parsed.mobileConfig?.autoSyncOnOnline ?? true,
        batchManualSyncOnly: parsed.mobileConfig?.autoSyncOnOnline === false,
      },
    };
  });

  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus | null>(null);
  const [idbHydrated, setIdbHydrated] = useState<boolean>(false);
  const idbHydratedRef = useRef(false);

  // Hydrate V6 IndexedDB store cleanly on mount without overwriting existing data
  useEffect(() => {
    let mounted = true;
    (async () => {
      const status = await runSafeMigrationIfNeeded();
      if (!mounted) return;
      setMigrationStatus(status);

      const [
        idbProj,
        idbDisc,
        idbObs,
        idbPhotos,
        idbTrash,
        idbTombstones,
        idbAudit,
        idbSettings,
        idbIrs,
        idbIrTpls,
        idbPlanning,
      ] = await Promise.all([
        idbGet<ProjectMetadata>(STORAGE_KEYS.PROJECT),
        idbGet<Discipline[]>(STORAGE_KEYS.DISCIPLINES),
        idbGet<Observation[]>(STORAGE_KEYS.OBSERVATIONS),
        idbGet<DailyPhoto[]>(STORAGE_KEYS.DAILY_PHOTOS),
        idbGet<RecycleBinEntry[]>(V6_STORE_KEYS.RECYCLE_BIN),
        idbGet<DeletedRecordTombstone[]>('gem_deleted_tombstones_v1'),
        idbGet<AuditLogEntry[]>(V6_STORE_KEYS.AUDIT_LOGS),
        idbGet<SystemSettings>(STORAGE_KEYS.SETTINGS),
        idbGet<IRMaster[]>(V6_STORE_KEYS.IR_MASTERS),
        idbGet<IRTemplate[]>(V6_STORE_KEYS.IR_TEMPLATES),
        idbGet<PlanningActivity[]>(STORAGE_KEYS.PLANNING),
      ]);

      if (!mounted) return;
      if (idbProj) {
        setProject((p) => ({
          ...p,
          ...idbProj,
          logoUrl: idbProj.logoUrl || p.logoUrl || INITIAL_PROJECT.logoUrl,
        }));
      }
      if (Array.isArray(idbDisc) && idbDisc.length > 0) setDisciplines(idbDisc);
      if (Array.isArray(idbObs) && idbObs.length > 0) {
        const isLegacySeedOnly =
          idbObs.length <= 21 &&
          idbObs.every((o) => /^obs-0[012]\d$/.test(o.id)) &&
          idbObs.filter((o) => (o.photos?.length || 0) >= 2).length < 10;
        if (isLegacySeedOnly) {
          setObservations(INITIAL_OBSERVATIONS);
          setDisciplines(INITIAL_DISCIPLINES);
          void idbSet(STORAGE_KEYS.OBSERVATIONS, INITIAL_OBSERVATIONS);
          void idbSet(STORAGE_KEYS.DISCIPLINES, INITIAL_DISCIPLINES);
        } else {
          const sanitized = validateAndSanitizeObservations<Observation>(idbObs);
          if (sanitized.length > 0) {
            setObservations(sanitized);
            historyCommittedObsRef.current = sanitized;
          }
        }
      }
      if (Array.isArray(idbPhotos)) {
        setDailyPhotos(idbPhotos);
        historyCommittedPhotosRef.current = idbPhotos;
      }
      if (Array.isArray(idbTrash)) setRecycleBin(idbTrash);
      if (Array.isArray(idbTombstones)) {
        deletedTombstonesRef.current = idbTombstones;
        setDeletedTombstones(idbTombstones);
      }
      if (Array.isArray(idbAudit)) setAuditLogs(idbAudit);
      if (Array.isArray(idbIrs) && idbIrs.length > 0) setIrMasters(idbIrs);
      if (Array.isArray(idbIrTpls) && idbIrTpls.length > 0) setIrTemplates(idbIrTpls);
      if (Array.isArray(idbPlanning) && idbPlanning.length > 0) setPlanningActivities(idbPlanning);
      if (idbSettings) {
        let migratedAccent = idbSettings.accentColor;
        try {
          if (!localStorage.getItem('gem_lovable_palette_v2')) {
            if (!migratedAccent || migratedAccent === 'indigo') migratedAccent = 'amber';
            localStorage.setItem('gem_lovable_palette_v2', '1');
          }
        } catch {}
        setSystemSettings((prev) => ({
          ...prev,
          ...idbSettings,
          ...(migratedAccent ? { accentColor: migratedAccent } : {}),
          customLocations: mergeHydratedLocations(idbSettings.customLocations),
          toolbar: { ...prev.toolbar, ...(idbSettings.toolbar || {}) },
          pinStyle: { ...prev.pinStyle, ...(idbSettings.pinStyle || {}) },
          columnVisibility: { ...prev.columnVisibility, ...(idbSettings.columnVisibility || {}) },
          customSubDisciplines: { ...(prev.customSubDisciplines || {}), ...(idbSettings.customSubDisciplines || {}) },
          customLabels: { ...(prev.customLabels || {}), ...(idbSettings.customLabels || {}) },
          cadDefaults: { ...(prev.cadDefaults || INITIAL_SYSTEM_SETTINGS.cadDefaults!), ...(idbSettings.cadDefaults || {}) },
          printDefaults: { ...(prev.printDefaults || {}), ...(idbSettings.printDefaults || {}) },
          mobileConfig: {
            ...(prev.mobileConfig || {}),
            ...(idbSettings.mobileConfig || {}),
            autoSyncOnOnline: idbSettings.mobileConfig?.autoSyncOnOnline ?? true,
            batchManualSyncOnly: idbSettings.mobileConfig?.autoSyncOnOnline === false,
          } as SystemSettings['mobileConfig'],
        }));
      }
      idbHydratedRef.current = true;
      setIdbHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const [cloudUser, setCloudUser] = useState<User | null>(null);

  // Audit Trail Logger
  const appendAuditLog = useCallback(
    (
      module: AuditModule,
      action: AuditAction,
      targetLabel: string,
      details?: string,
      targetId?: string,
      meta?: { revision?: number; scope?: string; clientOperationId?: string }
    ) => {
      const entry: AuditLogEntry = {
        id: `aud-${createUuid()}`,
        timestamp: new Date().toISOString(),
        module,
        action,
        targetId,
        targetLabel,
        details,
        user: systemSettings.userName || cloudUser?.email || 'Lead Consultant Engineer',
        ...(meta?.revision !== undefined ? { revision: meta.revision } : {}),
        ...(meta?.scope ? { scope: meta.scope } : {}),
        ...(meta?.clientOperationId ? { clientOperationId: meta.clientOperationId } : {}),
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 500));
    },
    [cloudUser?.email, systemSettings.userName]
  );

  // Lightweight Diff-Based Undo / Redo History Stack
  const historyCommittedObsRef = useRef<Observation[]>(observations);
  const historyCommittedPhotosRef = useRef<DailyPhoto[]>(dailyPhotos);
  const [diffHistory, setDiffHistory] = useState<DiffHistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [lastDeletedNotice, setLastDeletedNotice] = useState<{ title: string; entryId: string } | null>(null);

  const pushSnapshotToHistory = useCallback(
    (partial: { observations?: Observation[]; dailyPhotos?: DailyPhoto[]; actionLabel?: string }) => {
      const prevObs = historyCommittedObsRef.current;
      const prevPhotos = historyCommittedPhotosRef.current;
      const nextObs = partial.observations ?? prevObs;
      const nextPhotos = partial.dailyPhotos ?? prevPhotos;

      const entry = buildDiffHistoryEntry(
        partial.actionLabel || 'Edit',
        prevObs,
        nextObs,
        prevPhotos,
        nextPhotos
      );
      if (
        entry.obsUndo.upserts.length === 0 &&
        entry.obsUndo.removedIds.length === 0 &&
        entry.photosUndo.upserts.length === 0 &&
        entry.photosUndo.removedIds.length === 0
      ) {
        return;
      }

      historyCommittedObsRef.current = nextObs;
      historyCommittedPhotosRef.current = nextPhotos;

      setDiffHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const next = [...sliced, entry].slice(-MAX_DIFF_HISTORY);
        setHistoryIndex(next.length - 1);
        return next;
      });
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex < 0) return;
    const entry = diffHistory[historyIndex];
    if (!entry) return;
    const nextObs = applyCollectionDiff(observationsRef.current, entry.obsUndo);
    const nextPhotos = applyCollectionDiff(dailyPhotosRef.current, entry.photosUndo);
    observationsRef.current = nextObs;
    dailyPhotosRef.current = nextPhotos;
    historyCommittedObsRef.current = nextObs;
    historyCommittedPhotosRef.current = nextPhotos;
    setObservations(nextObs);
    setDailyPhotos(nextPhotos);
    setHistoryIndex((prev) => prev - 1);
  }, [diffHistory, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= diffHistory.length - 1) return;
    const nextIdx = historyIndex + 1;
    const entry = diffHistory[nextIdx];
    if (!entry) return;
    const nextObs = applyCollectionDiff(observationsRef.current, entry.obsRedo);
    const nextPhotos = applyCollectionDiff(dailyPhotosRef.current, entry.photosRedo);
    observationsRef.current = nextObs;
    dailyPhotosRef.current = nextPhotos;
    historyCommittedObsRef.current = nextObs;
    historyCommittedPhotosRef.current = nextPhotos;
    setObservations(nextObs);
    setDailyPhotos(nextPhotos);
    setHistoryIndex(nextIdx);
  }, [diffHistory, historyIndex]);

  // Active Navigation, Portal Modes & Notifications
  const [isContractorPortal, setIsContractorPortal] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('mode') === 'contractor';
    } catch {
      return false;
    }
  });
  const [isClientMode, setIsClientMode] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('mode') === 'client';
    } catch {
      return false;
    }
  });
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadNotificationsSync());
  const slaStartupScannedRef = useRef(false);
  const startupAutoSnapDoneRef = useRef(false);
  const teamInviteHandledRef = useRef(false);
  const [focusedPlanObsId, setFocusedPlanObsId] = useState<string | null>(null);

  const [isStandaloneMobile, setIsStandaloneMobile] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get('mode');
      if (modeParam === 'mobile') return true;
      if (modeParam === 'desktop') return false;
      if (window.location.pathname.toLowerCase().endsWith('/mobile')) return true;
      return window.innerWidth < 768;
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<AppTabId>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'mobile') return 'mobile_field';
    } catch {
      // ignore
    }
    return 'dashboard';
  });

  // Apply dynamic Theme, Accent, Font Family & Font Scale to root HTML element
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-light', 'theme-slate_navy', 'theme-dark');
    if (systemSettings.theme === 'dark') {
      root.classList.add('dark', 'theme-dark');
    } else if (systemSettings.theme === 'slate_navy') {
      root.classList.add('theme-slate_navy');
    } else {
      root.classList.add('theme-light');
    }

    root.setAttribute('data-accent', systemSettings.accentColor || 'amber');

    const fontMap: Record<string, string> = {
      ibm: "'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, sans-serif",
      cairo: "'Cairo', 'IBM Plex Sans Arabic', system-ui, sans-serif",
      tajawal: "'Tajawal', 'IBM Plex Sans Arabic', system-ui, sans-serif",
      almarai: "'Almarai', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    };
    root.style.setProperty('--gem-font-family', fontMap[systemSettings.fontFamily || 'ibm'] || fontMap.ibm);

    const scaleMap: Record<string, string> = { sm: '0.92', md: '1', lg: '1.1' };
    root.style.setProperty('--gem-font-scale', scaleMap[systemSettings.fontSizeScale || 'md'] || '1');

    root.lang = systemSettings.language || 'ar';
    root.dir = (systemSettings.language || 'ar') === 'ar' ? 'rtl' : 'ltr';
  }, [systemSettings.theme, systemSettings.accentColor, systemSettings.fontFamily, systemSettings.fontSizeScale, systemSettings.language]);

  // Safe Browser / Android Back navigation inside the app instead of closing PWA
  useEffect(() => {
    const handlePopState = (ev: PopStateEvent) => {
      if (isStandaloneMobile) {
        window.history.pushState({ appView: 'mobile' }, '');
        return;
      }
      if (ev.state?.tab) {
        setActiveTab(ev.state.tab as AppTabId);
      } else {
        setActiveTab((prev) => (prev !== 'dashboard' ? 'dashboard' : prev));
      }
    };
    window.history.replaceState({ tab: activeTab, mobile: isStandaloneMobile }, '');
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isStandaloneMobile]);

  const navigateTabSafe = useCallback((nextTab: AppTabId) => {
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        try {
          window.history.pushState({ tab: nextTab }, '');
        } catch {
          // ignore
        }
      }
      return nextTab;
    });
  }, []);

  // Firebase Auth + Cloud Sync State
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncProgress, setSyncProgress] = useState<SyncProgressInfo | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [pendingMutationTick, setPendingMutationTick] = useState<number>(0);
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncResultSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authDomainError, setAuthDomainError] = useState<ParsedAuthError | null>(null);
  const [copiedAuthHost, setCopiedAuthHost] = useState<boolean>(false);
  const [syncConflicts, setSyncConflicts] = useState<ConflictResult<VersionedObservationRecord>[]>([]);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);

  const autoSyncEnabled = systemSettings.mobileConfig?.autoSyncOnOnline !== false;
  const observationsRef = useRef(observations);
  observationsRef.current = observations;
  const dailyPhotosRef = useRef(dailyPhotos);
  dailyPhotosRef.current = dailyPhotos;
  const deletedTombstonesRef = useRef(deletedTombstones);
  deletedTombstonesRef.current = deletedTombstones;
  const projectRef = useRef(project);
  projectRef.current = project;
  const disciplinesRef = useRef(disciplines);
  disciplinesRef.current = disciplines;
  const systemSettingsRef = useRef(systemSettings);
  systemSettingsRef.current = systemSettings;
  const planningActivitiesRef = useRef(planningActivities);
  planningActivitiesRef.current = planningActivities;
  const irMastersRef = useRef(irMasters);
  irMastersRef.current = irMasters;
  const isSyncingRef = useRef(isSyncing);
  isSyncingRef.current = isSyncing;
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const pendingSyncCountRef = useRef(pendingSyncCount);
  pendingSyncCountRef.current = pendingSyncCount;
  const cloudUserRef = useRef<User | null>(cloudUser);
  cloudUserRef.current = cloudUser;
  const autoSyncEnabledRef = useRef(autoSyncEnabled);
  autoSyncEnabledRef.current = autoSyncEnabled;
  const lastSyncCompletedAtRef = useRef<number>(0);
  const lastWorkspaceDigestRef = useRef<string>('');
  const syncStartedAtRef = useRef<string>('');
  const syncDeletedIdsSinceStartRef = useRef<Set<string>>(new Set());
  const preSyncObsIdsRef = useRef<Set<string>>(new Set());
  const preSyncDpIdsRef = useRef<Set<string>>(new Set());
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncConsecutiveFailuresRef = useRef<number>(0);
  const autoSyncNextAllowedAtRef = useRef<number>(0);
  const autoSyncBlockedReasonRef = useRef<string | null>(null);
  const autoSyncBootDoneForUidRef = useRef<string | null>(null);
  const resyncAfterCurrentRef = useRef<boolean>(false);
  const scheduleAutoSyncRef = useRef<
    ((mode: 'delta' | 'full', delayMs: number, options?: { ignoreBackoff?: boolean }) => void) | null
  >(null);
  const [tableDisciplineFilter, setTableDisciplineFilter] = useState<string>('all');
  const [tableStatusFilter, setTableStatusFilter] = useState<string>('all');
  const [appNotice, setAppNotice] = useState<string | null>(null);
  const activePageRef = useRef<HTMLElement | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);

  const [isObservationModalOpen, setIsObservationModalOpen] = useState(false);
  const [editingObservation, setEditingObservation] = useState<Observation | null>(null);
  const [initialPinCoords, setInitialPinCoords] = useState<{ x: number; y: number } | null>(null);
  const [initialShape, setInitialShape] = useState<PinAnnotationShape | null>(null);

  const [selectedDetailObservation, setSelectedDetailObservation] = useState<Observation | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPrintingMasterDoc, setIsPrintingMasterDoc] = useState(false);
  const [singlePrintObservation, setSinglePrintObservation] = useState<Observation | null>(null);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [aiContextHint, setAiContextHint] = useState<string | null>(null);
  const [aiPrefillPrompt, setAiPrefillPrompt] = useState<string | null>(null);
  const [isToolbarCustomizerOpen, setIsToolbarCustomizerOpen] = useState(false);
  const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);
  const [isAuditTrailOpen, setIsAuditTrailOpen] = useState(false);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const toast = useToast();
  const deepLinkHandledRef = useRef(false);

  // Per-section contextual AI Assistant listener
  useEffect(() => {
    const onOpenAiAssist = (ev: Event) => {
      const detail = (ev as CustomEvent<{ section?: string; prompt?: string }>).detail;
      setAiContextHint(detail?.section || null);
      if (detail?.prompt) setAiPrefillPrompt(detail.prompt);
      setIsAiDrawerOpen(true);
    };
    window.addEventListener('gem:open-ai-assist', onOpenAiAssist);
    return () => window.removeEventListener('gem:open-ai-assist', onOpenAiAssist);
  }, []);

  // Global Keyboard Shortcuts: Ctrl+K Search, Ctrl+N New, Ctrl+Z Undo, Ctrl+Shift+Z/Ctrl+Y Redo, Ctrl+Shift+D Theme, Shift+? Help, Esc Close
  useKeyboardShortcuts(
    [
      {
        key: 'k',
        mod: true,
        allowInInput: true,
        handler: () => setIsGlobalSearchOpen((prev) => !prev),
      },
      {
        key: 'n',
        mod: true,
        shift: false,
        handler: () => {
          if (!isStandaloneMobile) {
            setEditingObservation(null);
            setInitialPinCoords({ x: 50, y: 50 });
            setInitialShape(null);
            setIsObservationModalOpen(true);
          }
        },
      },
      {
        key: 'z',
        mod: true,
        shift: false,
        handler: () => handleUndo(),
      },
      {
        key: 'z',
        mod: true,
        shift: true,
        handler: () => handleRedo(),
      },
      {
        key: 'y',
        mod: true,
        shift: false,
        handler: () => handleRedo(),
      },
      {
        key: 'd',
        mod: true,
        shift: true,
        handler: () => {
          setSystemSettings((prev) => {
            const nextTheme = prev.theme === 'dark' ? 'light' : 'dark';
            toast.info(
              prev.language === 'ar'
                ? nextTheme === 'dark'
                  ? 'تم تفعيل الوضع الداكن'
                  : 'تم تفعيل الوضع الفاتح'
                : nextTheme === 'dark'
                ? 'Dark theme enabled'
                : 'Light theme enabled'
            );
            return { ...prev, theme: nextTheme };
          });
        },
      },
      {
        key: '?',
        shift: true,
        handler: () => setIsShortcutsHelpOpen((prev) => !prev),
      },
      {
        key: 'Escape',
        allowInInput: true,
        preventDefault: false,
        handler: () => {
          if (isShortcutsHelpOpen) setIsShortcutsHelpOpen(false);
          else if (isGlobalSearchOpen) setIsGlobalSearchOpen(false);
        },
      },
    ],
    [handleUndo, handleRedo, isStandaloneMobile, isShortcutsHelpOpen, isGlobalSearchOpen]
  );

  // Handle ?obsId= or ?report= deep links cleanly once on mount/hydration
  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetObsId = params.get('obsId');
    const targetReport = params.get('report');

    if (targetObsId) {
      const match = observations.find((o) => o.id === targetObsId || o.serialNumber === targetObsId);
      if (match) {
        deepLinkHandledRef.current = true;
        setSelectedDetailObservation(match);
      }
    } else if (targetReport) {
      deepLinkHandledRef.current = true;
      toast.info(
        systemSettings.language === 'ar'
          ? 'تم فتح رابط ملخص التقرير المشارَك'
          : 'Opened shared report summary link'
      );
    } else {
      deepLinkHandledRef.current = true;
    }
  }, [observations, systemSettings.language, toast]);

  // Print Settings State
  const [printSettings, setPrintSettings] = useState<PrintSettings>(() => ({
    reportType: 'punch_list',
    paperSize: systemSettings.printDefaults?.paperSize || 'a4',
    orientation: systemSettings.printDefaults?.orientation || 'landscape',
    language: systemSettings.language || 'ar',
    includePhotos: systemSettings.printDefaults?.includePhotos ?? true,
    photoMode: systemSettings.printDefaults?.photoMode || 'first',
    includeComments: true,
    includeSignatures: systemSettings.printDefaults?.includeSignatures ?? false,
    includeDrawingRef: true,
    includeQrCode: true,
    includeLogos: true,
    includeMetadata: true,
    includeSummaryStats: true,
    includePageNumbers: systemSettings.printDefaults?.includePageNumbers ?? true,
    showRowNumbers: systemSettings.printDefaults?.showRowNumbers ?? true,
    fitToPage: systemSettings.printDefaults?.fitToPage ?? true,
    fitScalePercent: systemSettings.printDefaults?.fitScalePercent ?? 100,
    fontSizePt: systemSettings.printDefaults?.fontSizePt ?? 10,
    marginsMm: systemSettings.printDefaults?.marginsMm || { top: 8, right: 8, bottom: 8, left: 8 },
    showBorders: systemSettings.printDefaults?.showBorders ?? true,
    colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? false,
    selectedDisciplineId: 'all',
    selectedStatus: 'all',
    columnVisibility: systemSettings.columnVisibility,
  }));

  // Flush state cleanly to both IndexedDB (primary) and lightweight localStorage mirrors
  const flushStateToStorage = useCallback(() => {
    void Promise.all([
      idbSet(STORAGE_KEYS.PROJECT, project),
      idbSet(STORAGE_KEYS.DISCIPLINES, disciplines),
      idbSet(STORAGE_KEYS.OBSERVATIONS, observations),
      idbSet(STORAGE_KEYS.DAILY_PHOTOS, dailyPhotos),
      idbSet(V6_STORE_KEYS.RECYCLE_BIN, recycleBin),
      idbSet('gem_deleted_tombstones_v1', deletedTombstonesRef.current),
      idbSet(V6_STORE_KEYS.AUDIT_LOGS, auditLogs),
      idbSet(STORAGE_KEYS.SETTINGS, systemSettings),
      idbSet(V6_STORE_KEYS.IR_MASTERS, irMasters),
      idbSet(V6_STORE_KEYS.IR_TEMPLATES, irTemplates),
      idbSet(STORAGE_KEYS.PLANNING, planningActivities),
    ]);

    try {
      localStorage.setItem(STORAGE_KEYS.PROJECT, JSON.stringify(project));
      localStorage.setItem(STORAGE_KEYS.DISCIPLINES, JSON.stringify(disciplines));
      localStorage.setItem('gem_deleted_tombstones_v1', JSON.stringify(deletedTombstonesRef.current.slice(-1500)));
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(systemSettings));
      localStorage.setItem(V6_STORE_KEYS.IR_MASTERS, JSON.stringify(irMasters.slice(0, 200)));
      localStorage.setItem(V6_STORE_KEYS.IR_TEMPLATES, JSON.stringify(irTemplates));
      localStorage.setItem(STORAGE_KEYS.PLANNING, JSON.stringify(planningActivities.slice(0, 600)));
      const obsMirror = observations.map((o) => ({
        ...o,
        photos: (o.photos || []).slice(0, 6).map((ph) => ({
          ...ph,
          originalUrl: ph.originalUrl?.length > 180_000 && !ph.originalUrl.startsWith('/assets/') ? '' : ph.originalUrl,
          annotatedUrl: ph.annotatedUrl && ph.annotatedUrl.length > 180_000 && !ph.annotatedUrl.startsWith('/assets/') ? '' : ph.annotatedUrl,
          markedUpUrl: ph.markedUpUrl && ph.markedUpUrl.length > 180_000 && !ph.markedUpUrl.startsWith('/assets/') ? '' : ph.markedUpUrl,
        })),
      }));
      localStorage.setItem(STORAGE_KEYS.OBSERVATIONS, JSON.stringify(obsMirror.slice(0, 250)));
    } catch {
      // IndexedDB holds full high-res image/record stores seamlessly even if localStorage quota fills
    }
  }, [project, disciplines, observations, dailyPhotos, recycleBin, auditLogs, systemSettings, irMasters, irTemplates, planningActivities]);

  const { lastSavedTime, hasUnsavedChanges } = useAutoSaveAndBackup({
    idbHydrated,
    observations,
    dailyPhotos,
    flushAll: flushStateToStorage,
  });

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushStateToStorage();
    };
    window.addEventListener('pagehide', flushStateToStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushStateToStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushStateToStorage]);

  useEffect(() => {
    let mounted = true;
    void loadNotificationsAsync().then((list) => {
      if (mounted) setNotifications(list);
    });
    const unsub = subscribeNotifications((list) => {
      if (mounted) setNotifications(list);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!idbHydrated || slaStartupScannedRef.current) return;
    slaStartupScannedRef.current = true;
    const overdueObs = observations.filter(
      (o) => o.targetModule !== 'photo_report' && computeObservationSla(o).status === 'overdue'
    );
    if (overdueObs.length > 0) {
      void dispatchNotification({
        category: 'sla_overdue',
        titleAr: `تنبيه SLA: ${overdueObs.length} ملاحظة متأخرة`,
        titleEn: `SLA Alert: ${overdueObs.length} overdue observation(s)`,
        bodyAr: `يوجد ${overdueObs.length} ملاحظة تجاوزت الموعد المحدد للإغلاق (منها ${overdueObs[0].serialNumber}).`,
        bodyEn: `${overdueObs.length} observation(s) exceeded their SLA target (e.g. ${overdueObs[0].serialNumber}).`,
        targetId: overdueObs[0].id,
        targetTab: 'table',
        language: systemSettings.language,
        pushDesktop: false,
      });
    }
  }, [idbHydrated, observations, systemSettings.language]);

  // Daily startup Auto-Snapshot (max 7 rolling snapshots in IndexedDB)
  useEffect(() => {
    if (!idbHydrated || startupAutoSnapDoneRef.current) return;
    startupAutoSnapDoneRef.current = true;
    const today = new Date().toISOString().slice(0, 10);
    void listAutoSnapshots().then((existing) => {
      const hasTodayStartup = existing.some(
        (s) => s.reason === 'daily_startup' && s.createdAt.slice(0, 10) === today
      );
      if (!hasTodayStartup) {
        void createAutoSnapshot(
          {
            project,
            disciplines,
            observations,
            planningActivities,
            dailyPhotos,
            irMasters,
            irTemplates,
            recycleBin,
            auditLogs,
            systemSettings,
          },
          'daily_startup',
          undefined,
          `Daily Startup (${today})`
        );
      }
    });
  }, [idbHydrated]);

  useEffect(() => {
    if (teamInviteHandledRef.current || !cloudUser || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const wsId = params.get('ws');
    const code = params.get('code') || '';
    if (!wsId) {
      teamInviteHandledRef.current = true;
      return;
    }
    teamInviteHandledRef.current = true;
    void joinTeamWorkspace(cloudUser, wsId, code)
      .then((res) => {
        setSystemSettings((prev) => ({
          ...prev,
          teamWorkspace: {
            mode: 'team',
            workspaceId: res.workspaceId,
            workspaceName: res.name,
            role: res.role,
            joinCode: code || prev.teamWorkspace?.joinCode,
          },
        }));
        toast.success(
          systemSettings.language === 'ar'
            ? `تم الانضمام لغرفة الفريق: ${res.name}`
            : `Joined Team Workspace: ${res.name}`
        );
      })
      .catch(() => {
        toast.error(
          systemSettings.language === 'ar'
            ? 'تعذر الانضمام لغرفة الفريق — تحقق من كود الدعوة'
            : 'Could not join team workspace — verify invite code'
        );
      });
  }, [cloudUser, systemSettings.language, toast]);

  const recordTombstone = useCallback((id: string, kind: 'observation' | 'daily_photo') => {
    const cleanId = sanitizeFirestoreId(id, kind === 'observation' ? 'obs' : 'dp');
    const nowIso = new Date().toISOString();
    const filtered = deletedTombstonesRef.current.filter(
      (t) => !(t.kind === kind && sanitizeFirestoreId(t.id, kind === 'observation' ? 'obs' : 'dp') === cleanId)
    );
    const next = [{ id: cleanId, kind, deletedAt: nowIso }, ...filtered].slice(0, 1500);
    deletedTombstonesRef.current = next;
    setDeletedTombstones(next);
    void idbSet('gem_deleted_tombstones_v1', next);
    try {
      localStorage.setItem('gem_deleted_tombstones_v1', JSON.stringify(next));
    } catch {}
    if (isSyncingRef.current) {
      syncDeletedIdsSinceStartRef.current.add(id);
      syncDeletedIdsSinceStartRef.current.add(cleanId);
    }
  }, []);

  const removeTombstone = useCallback((id: string, kind: 'observation' | 'daily_photo') => {
    const cleanId = sanitizeFirestoreId(id, kind === 'observation' ? 'obs' : 'dp');
    const next = deletedTombstonesRef.current.filter(
      (t) => !(t.kind === kind && sanitizeFirestoreId(t.id, kind === 'observation' ? 'obs' : 'dp') === cleanId)
    );
    if (next.length !== deletedTombstonesRef.current.length) {
      deletedTombstonesRef.current = next;
      setDeletedTombstones(next);
      void idbSet('gem_deleted_tombstones_v1', next);
      try {
        localStorage.setItem('gem_deleted_tombstones_v1', JSON.stringify(next));
      } catch {}
    }
  }, []);

  const refreshPendingSyncCount = useCallback(async () => {
    const [q, ops] = await Promise.all([loadPendingSyncQueue(), loadSyncOperations()]);
    const legacyCount =
      q.observationIds.length +
      q.dailyPhotoIds.length +
      q.deletedObservationIds.length +
      (q.deletedDailyPhotoIds?.length || 0);
    const unconfirmedOps = ops.filter((o) => o.state !== 'confirmed').length;
    const nextCount = Math.max(legacyCount, unconfirmedOps);
    pendingSyncCountRef.current = nextCount;
    setPendingSyncCount(nextCount);
    if (nextCount > 0) {
      setPendingMutationTick((t) => t + 1);
    }
  }, []);

  const clearAutoSyncTimer = useCallback(() => {
    if (autoSyncTimerRef.current) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  const computeWorkspaceDigest = useCallback((tombstones: DeletedRecordTombstone[]): string => {
    const s = systemSettingsRef.current;
    return JSON.stringify({
      p: {
        nameAr: projectRef.current.projectNameAr,
        nameEn: projectRef.current.projectNameEn,
        drw: projectRef.current.drawingNumber,
        cont: projectRef.current.contractor,
        cons: projectRef.current.consultant,
      },
      d: disciplinesRef.current.map((d) => `${d.id}:${d.code}:${d.nameAr}`),
      s: {
        loc: s.customLocations,
        con: s.customContractors,
        sub: s.customSubDisciplines,
        col: s.customColumns,
        vis: s.columnVisibility,
        ovr: s.columnLabelOverrides,
        lbl: s.customLabels,
      },
      pl: planningActivitiesRef.current.length,
      ir: irMastersRef.current.length,
      tb: tombstones.map((t) => `${t.kind}:${t.id}:${t.deletedAt}`),
    });
  }, []);

  const handleTriggerCloudSync = useCallback(
    async (
      modeOrPushAll: boolean | 'delta' | 'full' = 'full',
      targetUser?: User | null,
      isAuto = false
    ) => {
      const mode: 'delta' | 'full' =
        modeOrPushAll === 'delta' || modeOrPushAll === false ? 'delta' : 'full';
      const liveAuth = auth.currentUser;
      const candidateUser = targetUser || cloudUserRef.current || liveAuth;
      const userToUse =
        candidateUser && liveAuth && candidateUser.uid === liveAuth.uid
          ? liveAuth
          : candidateUser;
      if (!userToUse || !navigator.onLine) return;
      if (isSyncingRef.current) {
        if (isAuto) {
          resyncAfterCurrentRef.current = true;
        }
        return;
      }

      if (!isAuto) {
        clearAutoSyncTimer();
        autoSyncBlockedReasonRef.current = null;
        autoSyncConsecutiveFailuresRef.current = 0;
        autoSyncNextAllowedAtRef.current = 0;
        resyncAfterCurrentRef.current = false;
      }

      setIsSyncing(true);
      isSyncingRef.current = true;
      setSyncProgress({ phase: 'auth', done: 0, total: 1 });
      if (!isAuto) {
        setSyncError(null);
        setAuthDomainError(null);
      }

      const syncStartedAt = new Date().toISOString();
      syncStartedAtRef.current = syncStartedAt;
      syncDeletedIdsSinceStartRef.current = new Set();
      preSyncObsIdsRef.current = new Set(
        observationsRef.current.map((o) => sanitizeFirestoreId(o.id, 'obs'))
      );
      preSyncDpIdsRef.current = new Set(
        dailyPhotosRef.current.map((p) => sanitizeFirestoreId(p.id, 'dp'))
      );

      try {
        // Pull lightweight remote workspace metadata & deletion tombstones first on full sync or pending updates
        let remoteTombstones: DeletedRecordTombstone[] = [];
        let remoteWsUpdatedAt = '';
        if (!isAuto || mode === 'full' || pendingSyncCountRef.current > 0 || deletedTombstonesRef.current.length > 0) {
          try {
            const pulledWs = await Promise.race([
              pullWorkspaceStateFromCloud(userToUse),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ]);
            if (pulledWs?.payload) {
              const ws = pulledWs.payload;
              remoteWsUpdatedAt = String(ws.updatedAt || '');
              const legacyObsTombs: DeletedRecordTombstone[] = Array.isArray(ws.deletedIds)
                ? ws.deletedIds.map((id) => ({
                    id: sanitizeFirestoreId(id, 'obs'),
                    kind: 'observation' as const,
                    deletedAt: remoteWsUpdatedAt || syncStartedAt,
                  }))
                : [];
              remoteTombstones = [
                ...(Array.isArray(ws.deletedTombstones) ? ws.deletedTombstones : []),
                ...legacyObsTombs,
              ];

              const lastPulledWsAt = (() => {
                try {
                  return localStorage.getItem('gem_ws_remote_updated_at_v1') || '';
                } catch {
                  return '';
                }
              })();
              const currentLocalDigest = computeWorkspaceDigest(deletedTombstonesRef.current);
              const localWorkspaceClean =
                !lastWorkspaceDigestRef.current || lastWorkspaceDigestRef.current === currentLocalDigest;
              const remoteIsNewer = Boolean(remoteWsUpdatedAt && remoteWsUpdatedAt > lastPulledWsAt);

              if (remoteIsNewer && localWorkspaceClean) {
                if (ws.project) {
                  setProject((p) => ({
                    ...p,
                    ...ws.project,
                    logoUrl: ws.project?.logoUrl || p.logoUrl || INITIAL_PROJECT.logoUrl,
                  }));
                }
                if (Array.isArray(ws.disciplines) && ws.disciplines.length > 0) {
                  setDisciplines(ws.disciplines);
                }
                if (ws.systemSettings) {
                  const remoteSettings = ws.systemSettings;
                  setSystemSettings((prev) => ({
                    ...prev,
                    customLocations: mergeHydratedLocations([
                      ...(prev.customLocations || []),
                      ...(remoteSettings.customLocations || []),
                    ]),
                    customContractors: Array.from(
                      new Set([...(prev.customContractors || []), ...(remoteSettings.customContractors || [])])
                    ),
                    customSubDisciplines: {
                      ...(prev.customSubDisciplines || {}),
                      ...(remoteSettings.customSubDisciplines || {}),
                    },
                    customColumns:
                      Array.isArray(remoteSettings.customColumns) && remoteSettings.customColumns.length > 0
                        ? remoteSettings.customColumns
                        : prev.customColumns,
                    columnVisibility: {
                      ...prev.columnVisibility,
                      ...(remoteSettings.columnVisibility || {}),
                    },
                    columnLabelOverrides: {
                      ...(prev.columnLabelOverrides || {}),
                      ...(remoteSettings.columnLabelOverrides || {}),
                    },
                    customLabels: {
                      ...(prev.customLabels || {}),
                      ...(remoteSettings.customLabels || {}),
                    },
                    irResultMeanings:
                      Array.isArray(remoteSettings.irResultMeanings) && remoteSettings.irResultMeanings.length > 0
                        ? remoteSettings.irResultMeanings
                        : prev.irResultMeanings,
                  }));
                }
                if (Array.isArray(ws.planningActivities) && ws.planningActivities.length > 0) {
                  setPlanningActivities(ws.planningActivities);
                }
                if (Array.isArray(ws.irMasters) && ws.irMasters.length > 0) {
                  setIrMasters(ws.irMasters);
                }
                try {
                  localStorage.setItem('gem_ws_remote_updated_at_v1', remoteWsUpdatedAt);
                } catch {}
              } else if (ws.systemSettings?.customLocations?.length || ws.systemSettings?.customColumns?.length) {
                // Always safely merge additive location/column metadata even if local edits exist
                setSystemSettings((prev) => {
                  const mergedCols = [...(prev.customColumns || [])];
                  for (const rc of ws.systemSettings?.customColumns || []) {
                    if (!mergedCols.some((c) => c.id === rc.id)) mergedCols.push(rc);
                  }
                  return {
                    ...prev,
                    customLocations: mergeHydratedLocations([
                      ...(prev.customLocations || []),
                      ...(ws.systemSettings?.customLocations || []),
                    ]),
                    customColumns: mergedCols,
                  };
                });
              }
            }
          } catch {
            // Workspace sync failure never blocks record sync
          }
        }

        // Reconcile any deletions from remote tombstones BEFORE running record sync
        const preReconcile = reconcileRemoteDeletionTombstones({
          observations: observationsRef.current,
          dailyPhotos: dailyPhotosRef.current,
          localTombstones: deletedTombstonesRef.current,
          remoteTombstones,
        });
        if (
          preReconcile.removedObservationIds.length > 0 ||
          preReconcile.removedDailyPhotoIds.length > 0 ||
          preReconcile.mergedTombstones.length !== deletedTombstonesRef.current.length
        ) {
          observationsRef.current = preReconcile.observations;
          dailyPhotosRef.current = preReconcile.dailyPhotos;
          deletedTombstonesRef.current = preReconcile.mergedTombstones;
          setObservations(preReconcile.observations);
          setDailyPhotos(preReconcile.dailyPhotos);
          setDeletedTombstones(preReconcile.mergedTombstones);
          void idbSet('gem_deleted_tombstones_v1', preReconcile.mergedTombstones);
        }

        const res = await syncAllWithCloud(
          userToUse,
          observationsRef.current,
          dailyPhotosRef.current,
          { mode, isManualSync: !isAuto },
          (info) => {
            setSyncProgress(info);
          }
        );
        let finalMergedObservations = res.mergedObservations;
        const activeTeamWs = systemSettingsRef.current.teamWorkspace;
        if (!isAuto && activeTeamWs?.mode === 'team' && activeTeamWs.workspaceId) {
          try {
            const teamRes = await syncTeamObservations(
              userToUse,
              activeTeamWs.workspaceId,
              res.mergedObservations,
              activeTeamWs.role || 'site_engineer'
            );
            finalMergedObservations = teamRes.mergedObservations;
          } catch (teamErr) {
            console.warn('Team workspace sync skipped/partial:', teamErr);
          }
        }

        // Apply post-sync tombstones & preserve any concurrent in-flight edits/deletes created while sync ran
        const postReconcile = reconcileRemoteDeletionTombstones({
          observations: finalMergedObservations,
          dailyPhotos: res.mergedDailyPhotos,
          localTombstones: deletedTombstonesRef.current,
          remoteTombstones,
        });
        const inFlightObsRes = mergeInFlightObservationChanges({
          mergedObservations: postReconcile.observations,
          liveObservations: observationsRef.current,
          syncStartedAt: syncStartedAtRef.current,
          deletedIdsSinceStart: syncDeletedIdsSinceStartRef.current,
          preSyncIds: preSyncObsIdsRef.current,
        });
        const inFlightDpRes = mergeInFlightDailyPhotoChanges({
          mergedDailyPhotos: postReconcile.dailyPhotos,
          liveDailyPhotos: dailyPhotosRef.current,
          syncStartedAt: syncStartedAtRef.current,
          deletedIdsSinceStart: syncDeletedIdsSinceStartRef.current,
          preSyncIds: preSyncDpIdsRef.current,
        });
        if (inFlightObsRes.hasInFlightEdits || inFlightDpRes.hasInFlightEdits) {
          resyncAfterCurrentRef.current = true;
        }

        deletedTombstonesRef.current = postReconcile.mergedTombstones;
        setDeletedTombstones(postReconcile.mergedTombstones);
        observationsRef.current = inFlightObsRes.observations;
        dailyPhotosRef.current = inFlightDpRes.dailyPhotos;
        setObservations(inFlightObsRes.observations);
        setDailyPhotos(inFlightDpRes.dailyPhotos);
        await Promise.all([
          idbSet(STORAGE_KEYS.OBSERVATIONS, inFlightObsRes.observations),
          idbSet(STORAGE_KEYS.DAILY_PHOTOS, inFlightDpRes.dailyPhotos),
          idbSet('gem_deleted_tombstones_v1', postReconcile.mergedTombstones),
        ]);

        // Push updated workspace metadata / deletion tombstones when changed or when remote lacks local tombstones
        const nextDigest = computeWorkspaceDigest(postReconcile.mergedTombstones);
        const remoteTombSet = new Set(remoteTombstones.map((t) => `${t.kind}:${t.id}`));
        const hasUnpushedTombs = postReconcile.mergedTombstones.some(
          (t) => !remoteTombSet.has(`${t.kind}:${t.id}`)
        );
        if (
          hasUnpushedTombs ||
          (lastWorkspaceDigestRef.current !== '' && lastWorkspaceDigestRef.current !== nextDigest) ||
          (!isAuto && mode === 'full' && !remoteWsUpdatedAt)
        ) {
          void pushWorkspaceStateToCloud(userToUse, {
            updatedAt: new Date().toISOString(),
            project: projectRef.current,
            disciplines: disciplinesRef.current,
            systemSettings: systemSettingsRef.current,
            planningActivities: planningActivitiesRef.current,
            irMasters: irMastersRef.current,
            deletedTombstones: postReconcile.mergedTombstones,
          }).then(() => {
            lastWorkspaceDigestRef.current = nextDigest;
          }).catch(() => {});
        } else {
          lastWorkspaceDigestRef.current = nextDigest;
        }

        lastSyncCompletedAtRef.current = Date.now();
        autoSyncConsecutiveFailuresRef.current = 0;
        autoSyncNextAllowedAtRef.current = 0;
        autoSyncBlockedReasonRef.current = null;
        setSyncError(null);
        setAuthDomainError(null);
        setLastSyncSummary(res);
        await refreshPendingSyncCount();

        if (res.conflicts && res.conflicts.length > 0) {
          setSyncConflicts(res.conflicts);
          setIsConflictModalOpen(true);
        }

        if (
          isAuto &&
          res.pulledObservations === 0 &&
          res.pulledPhotos === 0 &&
          res.pushedObservations === 0 &&
          res.pushedPhotos === 0 &&
          res.autoMergedCount === 0 &&
          (!res.conflicts || res.conflicts.length === 0)
        ) {
          return;
        }

        const dupSuffixAr =
          res.skippedDuplicates && res.skippedDuplicates > 0
            ? ` (تم منع تكرار ${res.skippedDuplicates} صورة تلقائياً)`
            : '';
        const dupSuffixEn =
          res.skippedDuplicates && res.skippedDuplicates > 0
            ? ` (${res.skippedDuplicates} duplicates prevented)`
            : '';
        const mergeSuffixAr =
          res.autoMergedCount > 0 ? ` · دمج ذكي لـ ${res.autoMergedCount} سجل` : '';
        const mergeSuffixEn =
          res.autoMergedCount > 0 ? ` · ${res.autoMergedCount} auto-merged` : '';

        const hasPartialFailure =
          (res.batchReport?.deferredRetryIds?.length || 0) > 0 ||
          (res.batchReport?.failedPhotoIds?.length || 0) > 0 ||
          (res.batchReport?.errors?.length || 0) > 0;

        if (res.conflicts && res.conflicts.length > 0) {
          const msg =
            systemSettings.language === 'ar'
              ? `⚠ تم اكتشاف ${res.conflicts.length} تعارض تعديل يتطلب مراجعتك اليدوية`
              : `⚠ ${res.conflicts.length} sync conflict(s) require manual resolution`;
          setAppNotice(msg);
          toast.warning(msg);
        } else if (hasPartialFailure) {
          const deferredCount = res.batchReport.deferredRetryIds.length;
          const failedMediaCount = res.batchReport.failedPhotoIds.length;
          const msg =
            systemSettings.language === 'ar'
              ? `⚠ مزامنة جزئية: تعذر رفع ${failedMediaCount} صورة وتم إبقاء ${deferredCount} سجل لإعادة المحاولة بأمان`
              : `⚠ Partial sync: ${failedMediaCount} photo(s) failed — ${deferredCount} record(s) retained locally for retry`;
          setAppNotice(msg);
          toast.warning(msg);
        } else if (res.pulledObservations > 0 || res.pulledPhotos > 0) {
          const msg = isAuto
            ? systemSettings.language === 'ar'
              ? `✓ مزامنة تلقائية: تم استلام ${res.pulledObservations} ملاحظة و${res.pulledPhotos} صورة جديدة${dupSuffixAr}`
              : `✓ Auto-synced: received ${res.pulledObservations} observation(s) & ${res.pulledPhotos} photo(s)${dupSuffixEn}`
            : systemSettings.language === 'ar'
            ? `✓ تمت المزامنة: تم تنزيل ${res.pulledObservations} ملاحظة و${res.pulledPhotos} صورة وتحديث المخطط وسجل الملاحظات ومعرض الصور والتقارير${dupSuffixAr}${mergeSuffixAr}`
            : `✓ Synced: downloaded ${res.pulledObservations} observations & ${res.pulledPhotos} photos across Plan, List, Gallery & Reports${dupSuffixEn}${mergeSuffixEn}`;
          setAppNotice(msg);
          toast.success(msg);
        } else if (res.pushedObservations > 0 || res.pushedPhotos > 0) {
          const msg = isAuto
            ? systemSettings.language === 'ar'
              ? `✓ تم الرفع تلقائياً فور الاتصال: ${res.pushedObservations} ملاحظة و${res.pushedPhotos} صورة إلى السحابة${dupSuffixAr}`
              : `✓ Auto-uploaded on connect: ${res.pushedObservations} observation(s) & ${res.pushedPhotos} photo(s)${dupSuffixEn}`
            : systemSettings.language === 'ar'
            ? `✓ تمت المزامنة: تم رفع ${res.pushedObservations} ملاحظة و${res.pushedPhotos} صورة بنجاح إلى السحابة${dupSuffixAr}${mergeSuffixAr}`
            : `✓ Synced: uploaded ${res.pushedObservations} observations & ${res.pushedPhotos} photos to cloud${dupSuffixEn}${mergeSuffixEn}`;
          setAppNotice(msg);
          toast.success(msg);
        } else {
          const msg =
            systemSettings.language === 'ar'
              ? `✓ تمت المزامنة (${mode === 'delta' ? 'سريعة للجديد فقط' : 'شاملة'}) — كافة الملاحظات والصور محدثة بدون تكرار${dupSuffixAr}${mergeSuffixAr}`
              : `✓ ${mode === 'delta' ? 'Delta' : 'Full'} sync complete — all notes and photos up to date${dupSuffixEn}${mergeSuffixEn}`;
          setAppNotice(msg);
          toast.success(msg);
        }
        setTimeout(() => setAppNotice(null), 5500);
      } catch (err: any) {
        let msg = err?.message || 'Cloud sync failed';
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) {
            const pathLabel = parsed?.path ? ` (${parsed.operationType}: ${parsed.path})` : '';
            const lowerErr = String(parsed.error).toLowerCase();
            if (lowerErr.includes('permission') || lowerErr.includes('insufficient')) {
              const needsReauth =
                !parsed?.authInfo?.userId || parsed?.authInfo?.emailVerified === false;
              if (needsReauth) {
                msg =
                  systemSettings.language === 'ar'
                    ? `تعذرت الصلاحية أثناء المزامنة السحابية${pathLabel} — يرجى تسجيل الخروج وإعادة تسجيل الدخول بحساب جوجل.`
                    : `Cloud sync permission denied${pathLabel} — please sign out and sign in with Google again.`;
              } else {
                msg =
                  systemSettings.language === 'ar'
                    ? `رفضت قواعد الحماية السحابية العملية${pathLabel} — تم تحديث القواعد؛ أعد المحاولة الآن أو تحقق من بيانات السجل.`
                    : `Firestore security rules rejected operation${pathLabel} — please retry sync or verify record fields.`;
              }
            } else {
              msg = `${parsed.error}${pathLabel}`;
            }
          }
        } catch {
          if (String(msg).toLowerCase().includes('missing or insufficient permissions')) {
            msg =
              systemSettings.language === 'ar'
                ? 'تعذرت الصلاحية أثناء المزامنة السحابية — يرجى التحقق من الاتصال وإعادة المحاولة.'
                : 'Cloud sync permission denied — please verify connection and retry.';
          }
        }

        const lowerMsg = String(msg).toLowerCase();
        const isHardAuthOrQuota =
          isFirestorePermissionOrAuthError(err) ||
          lowerMsg.includes('quota') ||
          lowerMsg.includes('resource-exhausted') ||
          lowerMsg.includes('email_not_verified');

        if (!isAuto) {
          setSyncError(msg);
          toast.error(msg);
        } else if (isHardAuthOrQuota) {
          const isFirstNotice = autoSyncBlockedReasonRef.current !== msg;
          autoSyncBlockedReasonRef.current = msg;
          setSyncError(msg);
          if (isFirstNotice) {
            toast.warning(msg);
          }
        } else {
          autoSyncConsecutiveFailuresRef.current += 1;
          const failures = autoSyncConsecutiveFailuresRef.current;
          const backoffMs = Math.min(120_000, 5_000 * Math.pow(2, failures - 1));
          autoSyncNextAllowedAtRef.current = Date.now() + backoffMs;
          if (failures >= 3) {
            autoSyncBlockedReasonRef.current = msg;
            setSyncError(msg);
          }
        }
      } finally {
        setIsSyncing(false);
        isSyncingRef.current = false;
        setSyncProgress(null);
        const shouldFollowUp =
          (resyncAfterCurrentRef.current || pendingSyncCountRef.current > 0) &&
          autoSyncEnabledRef.current &&
          !autoSyncBlockedReasonRef.current &&
          navigator.onLine &&
          Boolean(auth.currentUser || cloudUserRef.current);
        resyncAfterCurrentRef.current = false;
        if (shouldFollowUp) {
          scheduleAutoSyncRef.current?.('delta', 1800);
        }
      }
    },
    [clearAutoSyncTimer, refreshPendingSyncCount, systemSettings.language, systemSettings.teamWorkspace, toast]
  );

  const scheduleAutoSync = useCallback(
    (mode: 'delta' | 'full', delayMs: number, options?: { ignoreBackoff?: boolean }) => {
      if (!autoSyncEnabledRef.current || !navigator.onLine || !idbHydratedRef.current) return;
      if (!(auth.currentUser || cloudUserRef.current)) return;
      if (autoSyncBlockedReasonRef.current && !options?.ignoreBackoff) return;

      let effectiveDelay = delayMs;
      if (!options?.ignoreBackoff && autoSyncNextAllowedAtRef.current > Date.now()) {
        effectiveDelay = Math.max(delayMs, autoSyncNextAllowedAtRef.current - Date.now());
      }
      clearAutoSyncTimer();
      autoSyncTimerRef.current = setTimeout(() => {
        autoSyncTimerRef.current = null;
        if (!autoSyncEnabledRef.current || !navigator.onLine) return;
        const activeUser = auth.currentUser || cloudUserRef.current;
        if (!activeUser) return;
        if (isSyncingRef.current) {
          resyncAfterCurrentRef.current = true;
          return;
        }
        void handleTriggerCloudSync(mode, activeUser, true);
      }, effectiveDelay);
    },
    [clearAutoSyncTimer, handleTriggerCloudSync]
  );
  scheduleAutoSyncRef.current = scheduleAutoSync;

  const handleToggleAutoSync = useCallback(
    (enabled: boolean) => {
      autoSyncEnabledRef.current = enabled;
      setSystemSettings((prev) => ({
        ...prev,
        mobileConfig: {
          ...(prev.mobileConfig || INITIAL_SYSTEM_SETTINGS.mobileConfig!),
          autoSyncOnOnline: enabled,
          batchManualSyncOnly: !enabled,
        },
      }));
      if (enabled) {
        autoSyncBlockedReasonRef.current = null;
        autoSyncConsecutiveFailuresRef.current = 0;
        autoSyncNextAllowedAtRef.current = 0;
        toast.success(
          systemSettings.language === 'ar'
            ? 'تم تفعيل المزامنة التلقائية فور توفر الإنترنت'
            : 'Automatic sync on internet connection enabled'
        );
        if (navigator.onLine && (auth.currentUser || cloudUserRef.current)) {
          scheduleAutoSync(pendingSyncCountRef.current > 0 ? 'delta' : 'full', 400, {
            ignoreBackoff: true,
          });
        }
      } else {
        clearAutoSyncTimer();
        resyncAfterCurrentRef.current = false;
        toast.info(
          systemSettings.language === 'ar'
            ? 'تم إيقاف المزامنة التلقائية مؤقتاً — يمكنك المزامنة يدوياً متى أردت'
            : 'Automatic sync paused — manual sync only'
        );
      }
    },
    [clearAutoSyncTimer, scheduleAutoSync, systemSettings.language, toast]
  );

  const handleSignInGoogle = useCallback(async () => {
    setSyncError(null);
    setAuthDomainError(null);
    autoSyncBlockedReasonRef.current = null;
    autoSyncConsecutiveFailuresRef.current = 0;
    autoSyncNextAllowedAtRef.current = 0;
    try {
      const u = await signInWithGooglePopup();
      setCloudUser(u);
      autoSyncBootDoneForUidRef.current = u.uid;
      await handleTriggerCloudSync('full', u);
    } catch (err: any) {
      const parsed = formatFirebaseAuthError(err);
      if (parsed.isCancelledPopup) {
        setAuthDomainError(null);
        setSyncError(null);
        return;
      }
      setAuthDomainError(parsed);
      setSyncError(systemSettings.language === 'ar' ? parsed.messageAr : parsed.messageEn);
    }
  }, [handleTriggerCloudSync, systemSettings.language]);

  const handleOneClickSync = useCallback(async (mode: 'delta' | 'full' = 'full') => {
    if (!navigator.onLine) {
      setSyncError(
        systemSettings.language === 'ar'
          ? 'لا يوجد اتصال بالإنترنت حالياً — تم حفظ الملاحظات محلياً وسيتم رفعها تلقائياً بمجرد عودة الإنترنت.'
          : 'No internet connection right now — notes are saved locally and will auto-sync when reconnected.'
      );
      return;
    }
    const activeUser = auth.currentUser || cloudUserRef.current;
    if (activeUser) {
      await handleTriggerCloudSync(mode, activeUser);
    } else {
      await handleSignInGoogle();
    }
  }, [handleSignInGoogle, handleTriggerCloudSync, systemSettings.language]);

  const executeSignOutGoogle = useCallback(async () => {
    clearAutoSyncTimer();
    resyncAfterCurrentRef.current = false;
    autoSyncBootDoneForUidRef.current = null;
    autoSyncBlockedReasonRef.current = null;
    autoSyncConsecutiveFailuresRef.current = 0;
    autoSyncNextAllowedAtRef.current = 0;
    await signOutUser();
    setCloudUser(null);
    setLastSyncSummary(null);
    setSyncError(null);
    setAuthDomainError(null);
    setIsSignOutConfirmOpen(false);
  }, [clearAutoSyncTimer]);

  const handleSignOutGoogle = useCallback(async () => {
    if (pendingSyncCount > 0) {
      setIsSignOutConfirmOpen(true);
      return;
    }
    await executeSignOutGoogle();
  }, [executeSignOutGoogle, pendingSyncCount]);

  const handleSyncWorkspaceNow = useCallback(
    async (direction: 'push' | 'pull') => {
      if (!navigator.onLine) {
        setSyncError(
          systemSettings.language === 'ar'
            ? 'لا يوجد اتصال بالإنترنت حالياً للمزامنة بين أجهزة العمل والمنزل.'
            : 'Offline — internet connection required for Work <-> Home workspace sync.'
        );
        return;
      }

      let activeUser = cloudUserRef.current || auth.currentUser;
      if (!activeUser) {
        try {
          activeUser = await signInWithGooglePopup();
          setCloudUser(activeUser);
          cloudUserRef.current = activeUser;
        } catch (err: any) {
          const parsed = formatFirebaseAuthError(err);
          if (parsed.isCancelledPopup) {
            setAuthDomainError(null);
            setSyncError(null);
            return;
          }
          setAuthDomainError(parsed);
          setSyncError(systemSettings.language === 'ar' ? parsed.messageAr : parsed.messageEn);
          return;
        }
      }

      setIsSyncing(true);
      isSyncingRef.current = true;
      setSyncError(null);
      try {
        if (direction === 'push') {
          const payload: WorkspaceSyncPayload = {
            updatedAt: new Date().toISOString(),
            project: projectRef.current,
            disciplines: disciplinesRef.current,
            systemSettings: systemSettingsRef.current,
            planningActivities: planningActivitiesRef.current,
            irMasters: irMastersRef.current,
            deletedTombstones: deletedTombstonesRef.current,
          };
          await pushWorkspaceStateToCloud(activeUser, payload);
          lastWorkspaceDigestRef.current = computeWorkspaceDigest(deletedTombstonesRef.current);
          isSyncingRef.current = false;
          setIsSyncing(false);
          await handleTriggerCloudSync('full', activeUser);
          setAppNotice(
            systemSettings.language === 'ar'
              ? '✓ تم رفع بيئة العمل الكاملة والملاحظات والصور إلى السحابة — جاهزة للتنزيل على أي جهاز آخر'
              : '✓ Uploaded complete workspace & observations to cloud for your other PC'
          );
          setTimeout(() => setAppNotice(null), 5500);
        } else {
          const pulled = await pullWorkspaceStateFromCloud(activeUser);
          if (pulled?.payload) {
            const ws = pulled.payload;
            if (ws.project) {
              setProject((p) => ({
                ...p,
                ...ws.project,
                logoUrl: ws.project?.logoUrl || p.logoUrl || INITIAL_PROJECT.logoUrl,
              }));
            }
            if (Array.isArray(ws.disciplines) && ws.disciplines.length > 0) setDisciplines(ws.disciplines);
            if (ws.systemSettings) {
              setSystemSettings((prev) => ({
                ...prev,
                ...ws.systemSettings,
                customLocations: mergeHydratedLocations([
                  ...(prev.customLocations || []),
                  ...(ws.systemSettings?.customLocations || []),
                ]),
              }));
            }
            if (Array.isArray(ws.planningActivities) && ws.planningActivities.length > 0) {
              setPlanningActivities(ws.planningActivities);
            }
            if (Array.isArray(ws.irMasters) && ws.irMasters.length > 0) {
              setIrMasters(ws.irMasters);
            }
          }
          isSyncingRef.current = false;
          setIsSyncing(false);
          await handleTriggerCloudSync('full', activeUser);
          setAppNotice(
            systemSettings.language === 'ar'
              ? '✓ تم استيراد وتحديث بيئة العمل الكاملة من السحابة لهذا الجهاز بنجاح'
              : '✓ Pulled and updated complete workspace from cloud onto this PC'
          );
          setTimeout(() => setAppNotice(null), 5500);
        }
      } catch (err: any) {
        let rawMsg = err?.message || 'Workspace sync failed';
        try {
          const parsed = JSON.parse(rawMsg);
          if (parsed?.error) {
            const pathLabel = parsed?.path ? ` (${parsed.operationType}: ${parsed.path})` : '';
            const lowerErr = String(parsed.error).toLowerCase();
            if (lowerErr.includes('permission') || lowerErr.includes('insufficient')) {
              const needsReauth =
                !parsed?.authInfo?.userId || parsed?.authInfo?.emailVerified === false;
              rawMsg = needsReauth
                ? systemSettings.language === 'ar'
                  ? `تعذرت الصلاحية أثناء مزامنة بيئة العمل${pathLabel} — يرجى تسجيل الخروج وإعادة تسجيل الدخول بحساب جوجل.`
                  : `Workspace sync permission denied${pathLabel} — please sign out and sign in with Google again.`
                : systemSettings.language === 'ar'
                  ? `رفضت قواعد الحماية السحابية مزامنة بيئة العمل${pathLabel} — أعد المحاولة الآن أو تحقق من الاتصال.`
                  : `Firestore security rules rejected workspace sync${pathLabel} — please retry now.`;
            } else {
              rawMsg = `${parsed.error}${pathLabel}`;
            }
          }
        } catch {
          if (String(rawMsg).toLowerCase().includes('missing or insufficient permissions')) {
            rawMsg =
              systemSettings.language === 'ar'
                ? 'تعذرت الصلاحية أثناء مزامنة بيئة العمل — يرجى التحقق من الاتصال وإعادة المحاولة.'
                : 'Workspace sync permission denied — please verify connection and retry.';
          }
        }
        setSyncError(rawMsg);
      } finally {
        setIsSyncing(false);
        isSyncingRef.current = false;
      }
    },
    [computeWorkspaceDigest, handleTriggerCloudSync, systemSettings.language]
  );

  // Network online/offline listeners + Firebase ID Token observer (auto-sync on reconnect)
  useEffect(() => {
    void refreshPendingSyncCount();
    const goOnline = () => {
      setIsOnline(true);
      isOnlineRef.current = true;
      resetSqlBackendProbe();
      autoSyncConsecutiveFailuresRef.current = 0;
      autoSyncNextAllowedAtRef.current = 0;
      if (autoSyncBlockedReasonRef.current && !autoSyncBlockedReasonRef.current.includes('الصلاحية') && !autoSyncBlockedReasonRef.current.toLowerCase().includes('permission')) {
        autoSyncBlockedReasonRef.current = null;
      }
      setSyncError((prev) =>
        prev && (prev.includes('الإنترنت') || prev.includes('No internet') || prev.includes('Offline'))
          ? null
          : prev
      );
      if (autoSyncEnabledRef.current && idbHydratedRef.current && (auth.currentUser || cloudUserRef.current)) {
        const shouldFullSync =
          lastSyncCompletedAtRef.current === 0 ||
          Date.now() - lastSyncCompletedAtRef.current > 60_000 ||
          pendingSyncCountRef.current === 0;
        scheduleAutoSync(shouldFullSync ? 'full' : 'delta', 700, { ignoreBackoff: true });
      }
    };
    const goOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      clearAutoSyncTimer();
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    const unsubAuth = onIdTokenChanged(auth, (user) => {
      const prevUid = cloudUserRef.current?.uid || null;
      const nextUid = user?.uid || null;
      setCloudUser(user);
      cloudUserRef.current = user;
      if (!user) {
        autoSyncBootDoneForUidRef.current = null;
      } else if (prevUid !== nextUid) {
        autoSyncBootDoneForUidRef.current = null;
        autoSyncBlockedReasonRef.current = null;
        autoSyncConsecutiveFailuresRef.current = 0;
        autoSyncNextAllowedAtRef.current = 0;
        resetSqlBackendProbe();
      }
    });

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      unsubAuth();
      clearAutoSyncTimer();
    };
  }, [clearAutoSyncTimer, refreshPendingSyncCount, scheduleAutoSync]);

  // Event-driven Auto-Sync 1: Initial hydration / sign-in sync when online
  useEffect(() => {
    if (!idbHydrated || !cloudUser || !isOnline || !autoSyncEnabled) return;
    if (autoSyncBootDoneForUidRef.current === cloudUser.uid) return;
    autoSyncBootDoneForUidRef.current = cloudUser.uid;
    scheduleAutoSync('full', 900);
  }, [autoSyncEnabled, cloudUser, idbHydrated, isOnline, scheduleAutoSync]);

  // Event-driven Auto-Sync 2: Debounced delta sync whenever local pending queue receives new edits/deletes
  useEffect(() => {
    if (!idbHydrated || !cloudUser || !isOnline || !autoSyncEnabled) return;
    if (pendingSyncCount <= 0) return;
    if (isSyncingRef.current) {
      resyncAfterCurrentRef.current = true;
      return;
    }
    scheduleAutoSync('delta', 1800);
  }, [autoSyncEnabled, cloudUser, idbHydrated, isOnline, pendingMutationTick, pendingSyncCount, scheduleAutoSync]);

  // Event-driven Auto-Sync 3: Throttled delta check when returning focus/visibility to app (>= 45s cooldown, zero polling)
  useEffect(() => {
    const onResume = () => {
      if (document.visibilityState === 'hidden') return;
      if (!autoSyncEnabledRef.current || !idbHydratedRef.current || !navigator.onLine) return;
      if (!(auth.currentUser || cloudUserRef.current)) return;
      if (isSyncingRef.current || autoSyncBlockedReasonRef.current) return;
      if (Date.now() - lastSyncCompletedAtRef.current < 45_000) return;
      scheduleAutoSync('delta', 600);
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [scheduleAutoSync]);

  const handleResolveSyncConflict = useCallback(
    async (
      conflict: ConflictResult<VersionedObservationRecord>,
      choice: ConflictResolutionChoice
    ) => {
      const nowIso = new Date().toISOString();
      const targetId = conflict.local.id;
      const baseSnapshots = await loadBaseSnapshots();
      let nextObs = [...observationsRef.current];

      if (choice === 'keep_cloud' && conflict.remote) {
        const cloudWinner = migrateObservationState({
          ...conflict.remote.observation,
          revision: conflict.remote.revision,
          baseRevision: conflict.remote.revision,
          syncStatus: 'synced',
          state: {
            ...(conflict.remote.observation.state || migrateObservationState(conflict.remote.observation).state!),
            syncState: 'synced',
            revision: conflict.remote.revision,
            baseRevision: conflict.remote.revision,
          },
        });
        nextObs = nextObs.map((o) => (o.id === targetId ? cloudWinner : o));
        baseSnapshots[targetId] = observationToVersionedRecord(cloudWinner);
        appendAuditLog('observations', 'conflict_resolve', cloudWinner.serialNumber, 'Resolved conflict: kept Cloud copy', targetId);
      } else if (choice === 'keep_local' && conflict.remote) {
        const opId = createClientOperationId('gem-keep-local');
        const nextBase = conflict.remote.revision;
        const localWinner = migrateObservationState({
          ...conflict.local.observation,
          baseRevision: nextBase,
          revision: nextBase,
          clientOperationId: opId,
          updatedAt: nowIso,
          syncStatus: 'pending_sync',
          state: {
            ...(conflict.local.observation.state || migrateObservationState(conflict.local.observation).state!),
            syncState: 'queued',
            baseRevision: nextBase,
            revision: nextBase,
            clientOperationId: opId,
            localUpdatedAt: nowIso,
          },
        });
        nextObs = nextObs.map((o) => (o.id === targetId ? localWinner : o));
        baseSnapshots[targetId] = observationToVersionedRecord({
          ...conflict.remote.observation,
          revision: nextBase,
        });
        await enqueuePendingSync({ observationId: targetId });
        await upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: targetId,
          operation: 'update',
          baseRevision: nextBase,
          payload: localWinner as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        });
        appendAuditLog('observations', 'conflict_resolve', localWinner.serialNumber, 'Resolved conflict: kept Local copy (queued)', targetId);
      } else if (choice === 'fork_new') {
        const disc = disciplines.find((d) => d.id === conflict.local.observation.disciplineId);
        const newSerial = generateNextSerial(disc?.code || 'GEM', nextObs);
        const newId = `obs-${createUuid()}`;
        const opId = createClientOperationId('gem-fork');
        const forkedObs = migrateObservationState({
          ...conflict.local.observation,
          id: newId,
          serialNumber: newSerial,
          revision: 0,
          baseRevision: 0,
          clientOperationId: opId,
          createdAt: nowIso.slice(0, 10),
          updatedAt: nowIso,
          syncStatus: 'pending_sync',
          state: {
            ...(conflict.local.observation.state || migrateObservationState(conflict.local.observation).state!),
            workState: 'draft',
            syncState: 'queued',
            revision: 0,
            baseRevision: 0,
            clientOperationId: opId,
            localUpdatedAt: nowIso,
          },
        });

        if (conflict.remote) {
          const restoredCloud = migrateObservationState({
            ...conflict.remote.observation,
            syncStatus: 'synced',
          });
          nextObs = nextObs.map((o) => (o.id === targetId ? restoredCloud : o));
          baseSnapshots[targetId] = observationToVersionedRecord(restoredCloud);
        } else {
          nextObs = nextObs.filter((o) => o.id !== targetId);
          delete baseSnapshots[targetId];
        }
        nextObs = [forkedObs, ...nextObs];
        await enqueuePendingSync({ observationId: newId });
        await upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: newId,
          operation: 'create',
          baseRevision: 0,
          payload: forkedObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        });
        appendAuditLog('observations', 'conflict_resolve', newSerial, `Forked local conflict copy as new revision from ${conflict.local.observation.serialNumber}`, newId);
      } else if (choice === 'discard_local') {
        nextObs = nextObs.filter((o) => o.id !== targetId);
        delete baseSnapshots[targetId];
        appendAuditLog('observations', 'conflict_resolve', conflict.local.observation.serialNumber, 'Discarded local copy deleted on cloud', targetId);
      }

      observationsRef.current = nextObs;
      setObservations(nextObs);
      await saveBaseSnapshots(baseSnapshots);
      await idbSet(STORAGE_KEYS.OBSERVATIONS, nextObs);
      await refreshPendingSyncCount();

      setSyncConflicts((prev) => {
        const remaining = prev.filter((c) => c.local.id !== targetId);
        if (remaining.length === 0) setIsConflictModalOpen(false);
        return remaining;
      });
    },
    [appendAuditLog, disciplines, refreshPendingSyncCount]
  );

  // Unified Recycle Bin Helper
  const pushToRecycleBin = useCallback(
    (entityType: RecycleBinEntityType, entityId: string, title: string, summary: string, payload: any) => {
      const entry: RecycleBinEntry = {
        id: `rb-${createUuid()}`,
        entityType,
        entityId,
        title,
        summary,
        deletedAt: new Date().toISOString(),
        deletedBy: systemSettings.userName || 'Lead Consultant Engineer',
        payload,
      };
      setRecycleBin((prev) => [entry, ...prev]);
      setLastDeletedNotice({ title, entryId: entry.id });
      setTimeout(() => {
        setLastDeletedNotice((prev) => (prev?.entryId === entry.id ? null : prev));
      }, 9000);
    },
    [systemSettings.userName]
  );

  const handleRestoreRecycleBinEntry = (entryId: string) => {
    const target = recycleBin.find((r) => r.id === entryId);
    if (!target) return;
    const nowIso = new Date().toISOString();

    if (target.entityType === 'observation') {
      const opId = createClientOperationId('gem-restore');
      const migrated = migrateObservationState(target.payload as Observation);
      const restoredObs: Observation = {
        ...migrated,
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
        clientOperationId: opId,
        state: {
          ...migrated.state!,
          syncState: 'queued',
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };
      removeTombstone(restoredObs.id, 'observation');
      const updated = [restoredObs, ...observationsRef.current.filter((o) => o.id !== restoredObs.id)];
      observationsRef.current = updated;
      setObservations(updated);
      pushSnapshotToHistory({ observations: updated });
      void saveObservationImmediate(restoredObs, updated);
      void Promise.all([
        enqueuePendingSync({ observationId: restoredObs.id }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: restoredObs.id,
          operation: 'update',
          baseRevision: restoredObs.baseRevision ?? restoredObs.revision ?? 0,
          payload: restoredObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]).then(() => void refreshPendingSyncCount());
    } else if (target.entityType === 'daily_photo') {
      const restoredPhoto: DailyPhoto = {
        ...(target.payload as DailyPhoto),
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
      };
      removeTombstone(restoredPhoto.id, 'daily_photo');
      const updated = [restoredPhoto, ...dailyPhotosRef.current.filter((p) => p.id !== restoredPhoto.id)];
      dailyPhotosRef.current = updated;
      setDailyPhotos(updated);
      pushSnapshotToHistory({ dailyPhotos: updated });
      void idbSet(STORAGE_KEYS.DAILY_PHOTOS, updated);
      void enqueuePendingSync({ dailyPhotoId: restoredPhoto.id }).then(() => void refreshPendingSyncCount());
    } else if (target.entityType === 'ir_master') {
      setIrMasters((prev) => [target.payload as IRMaster, ...prev]);
    } else if (target.entityType === 'planning_activity') {
      setPlanningActivities((prev) => [target.payload as PlanningActivity, ...prev]);
    }

    setRecycleBin((prev) => prev.filter((r) => r.id !== entryId));
    appendAuditLog('recycle_bin', 'restore', target.title, `Restored ${target.entityType}`, target.entityId);
    setLastDeletedNotice(null);
  };

  // Observations Handlers (auto-sync observation photos to Photo Gallery under Discipline)
  const handleSaveObservation = (obs: Observation, actionKind: 'save' | 'submit' | 'publish' = 'save') => {
    const role = systemSettings.teamWorkspace?.role || 'consultant';
    if (isClientMode || role === 'viewer') {
      toast.warning(systemSettings.language === 'ar' ? 'وضع العرض فقط لا يسمح بالتعديل' : 'Read-only mode cannot edit records');
      return;
    }
    const nowIso = new Date().toISOString();
    const migrated = migrateObservationState(obs);
    const existingPrev = observationsRef.current.find((o) => o.id === migrated.id);
    const opId = createClientOperationId(`gem-${actionKind}`);
    const preservedBaseRev =
      existingPrev?.baseRevision ?? existingPrev?.revision ?? migrated.baseRevision ?? migrated.revision ?? 0;
    const stampedObs: Observation = {
      ...migrated,
      baseRevision: preservedBaseRev,
      updatedAt: nowIso,
      syncStatus: 'pending_sync',
      clientOperationId: opId,
      state: {
        ...migrated.state!,
        baseRevision: preservedBaseRev,
        syncState: 'queued',
        clientOperationId: opId,
        localUpdatedAt: nowIso,
      },
    };
    removeTombstone(stampedObs.id, 'observation');
    const exists = Boolean(existingPrev);
    const updatedObs = exists
      ? observationsRef.current.map((o) => (o.id === stampedObs.id ? stampedObs : o))
      : [stampedObs, ...observationsRef.current];

    const { nextGallery, addedIds } = syncObservationPhotosToGallery(
      stampedObs,
      dailyPhotosRef.current,
      systemSettings.language
    );

    observationsRef.current = updatedObs;
    dailyPhotosRef.current = nextGallery;
    setObservations(updatedObs);
    setDailyPhotos(nextGallery);
    pushSnapshotToHistory({ observations: updatedObs, dailyPhotos: nextGallery, actionLabel: stampedObs.serialNumber });
    void saveObservationImmediate(stampedObs, updatedObs);
    if (addedIds.length > 0) {
      void idbSet(STORAGE_KEYS.DAILY_PHOTOS, nextGallery);
    }

    if (actionKind === 'publish') {
      void dispatchNotification({
        category: 'publish',
        titleAr: `نشر ملاحظة: ${stampedObs.serialNumber}`,
        titleEn: `Published snag: ${stampedObs.serialNumber}`,
        bodyAr: `${stampedObs.title} (${stampedObs.locationZone})`,
        bodyEn: `${stampedObs.title} (${stampedObs.locationZone})`,
        targetId: stampedObs.id,
        targetTab: 'table',
        language: systemSettings.language,
      });
    }

    const auditAct: AuditAction =
      actionKind === 'publish'
        ? 'publish'
        : actionKind === 'submit'
          ? 'submit'
          : exists
            ? 'update'
            : 'create';
    appendAuditLog('observations', auditAct, stampedObs.serialNumber, stampedObs.title, stampedObs.id, {
      revision: stampedObs.revision,
      scope: actionKind,
      clientOperationId: opId,
    });
    setEditingObservation(null);
    setInitialPinCoords(null);
    setInitialShape(null);

    void Promise.all([
      enqueuePendingSync({
        observationId: stampedObs.id,
        ...(addedIds.length > 0 ? { dailyPhotoIds: addedIds } : {}),
      }),
      upsertSyncOperation({
        id: opId,
        clientOperationId: opId,
        entityType: 'observation',
        entityId: stampedObs.id,
        operation: actionKind === 'publish' ? 'publish' : actionKind === 'submit' ? 'submit' : exists ? 'update' : 'create',
        baseRevision: preservedBaseRev,
        payload: stampedObs as unknown as Record<string, unknown>,
        createdAt: nowIso,
        attempts: 0,
        state: 'pending',
      }),
    ]).then(() => {
      void refreshPendingSyncCount();
    });
  };

  const handleSaveFieldCapture = async (obs: Observation, galleryPhotos: DailyPhoto[]) => {
    const nowIso = new Date().toISOString();
    const migrated = migrateObservationState(obs);
    const opId = createClientOperationId('gem-mobile');
    const stampedObs: Observation = {
      ...migrated,
      updatedAt: nowIso,
      syncStatus: 'pending_sync',
      clientOperationId: opId,
      state: {
        ...migrated.state!,
        syncState: 'queued',
        clientOperationId: opId,
        localUpdatedAt: nowIso,
      },
    };
    const isSnagRecord = stampedObs.targetModule === 'snaglist' || !stampedObs.targetModule;
    if (isSnagRecord) removeTombstone(stampedObs.id, 'observation');
    const normalizedGalleryPhotos = galleryPhotos.map((p) => {
      removeTombstone(p.id, 'daily_photo');
      return {
        ...p,
        updatedAt: p.updatedAt || nowIso,
        syncStatus: 'pending_sync' as const,
        targetModule: p.targetModule || stampedObs.targetModule || 'snaglist',
        linkedSerialNumber:
          p.linkedSerialNumber || (isSnagRecord ? stampedObs.serialNumber : undefined),
      };
    });
    const nextObs = isSnagRecord ? [stampedObs, ...observationsRef.current] : observationsRef.current;
    const nextPhotos =
      normalizedGalleryPhotos.length > 0
        ? [...normalizedGalleryPhotos, ...dailyPhotosRef.current]
        : dailyPhotosRef.current;

    observationsRef.current = nextObs;
    dailyPhotosRef.current = nextPhotos;
    if (isSnagRecord) setObservations(nextObs);
    if (normalizedGalleryPhotos.length > 0) setDailyPhotos(nextPhotos);

    await Promise.all([
      isSnagRecord ? saveObservationImmediate(stampedObs, nextObs) : Promise.resolve(),
      normalizedGalleryPhotos.length > 0 ? idbSet(STORAGE_KEYS.DAILY_PHOTOS, nextPhotos) : Promise.resolve(),
      enqueuePendingSync({
        ...(isSnagRecord ? { observationId: stampedObs.id } : {}),
        ...(normalizedGalleryPhotos.length > 0
          ? { dailyPhotoIds: normalizedGalleryPhotos.map((p) => p.id) }
          : {}),
      }),
      isSnagRecord
        ? upsertSyncOperation({
            id: opId,
            clientOperationId: opId,
            entityType: 'observation',
            entityId: stampedObs.id,
            operation: 'create',
            baseRevision: 0,
            payload: stampedObs as unknown as Record<string, unknown>,
            createdAt: nowIso,
            attempts: 0,
            state: 'pending',
          })
        : Promise.resolve(),
    ]);
    try {
      localStorage.setItem(
        STORAGE_KEYS.OBSERVATIONS,
        JSON.stringify(
          nextObs.slice(0, 250).map((o) => ({
            ...o,
            photos: (o.photos || []).slice(0, 3).map((ph) => ({
              ...ph,
              originalUrl: ph.originalUrl?.length > 180_000 ? '' : ph.originalUrl,
              annotatedUrl: ph.annotatedUrl && ph.annotatedUrl.length > 180_000 ? '' : ph.annotatedUrl,
              markedUpUrl: ph.markedUpUrl && ph.markedUpUrl.length > 180_000 ? '' : ph.markedUpUrl,
            })),
          }))
        )
      );
    } catch {}
    pushSnapshotToHistory({
      ...(isSnagRecord ? { observations: nextObs } : {}),
      dailyPhotos: nextPhotos,
    });
    appendAuditLog(
      isSnagRecord ? 'observations' : 'photo_report',
      'create',
      stampedObs.serialNumber,
      `Mobile Field (${stampedObs.targetModule || 'snaglist'}): ${stampedObs.title} (+${normalizedGalleryPhotos.length} gallery photos)`,
      stampedObs.id,
      { revision: stampedObs.revision, scope: 'mobile_capture', clientOperationId: opId }
    );
    await refreshPendingSyncCount();
  };

  const handleVerifyOrReopenObservation = useCallback(
    async (updatedObs: Observation, closureGalleryPhoto?: DailyPhoto) => {
      const nowIso = new Date().toISOString();
      const opId = createClientOperationId('gem-recheck');
      const migrated = migrateObservationState(updatedObs);
      const stampedObs: Observation = {
        ...migrated,
        syncStatus: 'pending_sync',
        clientOperationId: opId,
        state: {
          ...migrated.state!,
          syncState: 'queued',
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };
      const nextObs = observationsRef.current.map((o) =>
        o.id === stampedObs.id ? stampedObs : o
      );
      const nextPhotos = closureGalleryPhoto
        ? [closureGalleryPhoto, ...dailyPhotosRef.current]
        : dailyPhotosRef.current;

      observationsRef.current = nextObs;
      dailyPhotosRef.current = nextPhotos;
      setObservations(nextObs);
      if (closureGalleryPhoto) {
        setDailyPhotos(nextPhotos);
      }

      await Promise.all([
        saveObservationImmediate(stampedObs, nextObs),
        closureGalleryPhoto ? idbSet(STORAGE_KEYS.DAILY_PHOTOS, nextPhotos) : Promise.resolve(),
      ]);

      pushSnapshotToHistory({
        observations: nextObs,
        ...(closureGalleryPhoto ? { dailyPhotos: nextPhotos } : {}),
      });

      appendAuditLog(
        'observations',
        'status_change',
        stampedObs.serialNumber,
        `Mobile Field Re-Inspection -> ${stampedObs.status}${closureGalleryPhoto ? ' (+after photo)' : ''}`,
        stampedObs.id,
        { revision: stampedObs.revision, scope: 'reinspection', clientOperationId: opId }
      );

      await Promise.all([
        enqueuePendingSync({
          observationId: stampedObs.id,
          ...(closureGalleryPhoto ? { dailyPhotoId: closureGalleryPhoto.id } : {}),
        }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: stampedObs.id,
          operation: 'update',
          baseRevision: stampedObs.baseRevision ?? stampedObs.revision ?? 0,
          payload: stampedObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]);
      await refreshPendingSyncCount();

      setAppNotice(
        systemSettings.language === 'ar'
          ? `✓ تم تحديث توثيق ${stampedObs.serialNumber} محلياً (اضغط مزامنة عند جاهزيتك)`
          : `✓ Updated ${stampedObs.serialNumber} locally (tap Sync when ready)`
      );
      setTimeout(() => setAppNotice(null), 4000);
    },
    [
      appendAuditLog,
      pushSnapshotToHistory,
      refreshPendingSyncCount,
      systemSettings.language,
    ]
  );

  const handleAiBridgeCreateObservation = useCallback(
    (obs: Observation) => {
      const nowIso = new Date().toISOString();
      const opId = createClientOperationId('gem-ai');
      const migrated = migrateObservationState(obs);
      const stampedObs: Observation = {
        ...migrated,
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
        clientOperationId: opId,
        state: {
          ...migrated.state!,
          syncState: 'queued',
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };
      const nextObs = [stampedObs, ...observationsRef.current];
      observationsRef.current = nextObs;
      setObservations(nextObs);
      pushSnapshotToHistory({ observations: nextObs });
      appendAuditLog('observations', 'create', stampedObs.serialNumber, `AI Bridge: ${stampedObs.title}`, stampedObs.id, {
        revision: stampedObs.revision,
        scope: 'ai_bridge',
        clientOperationId: opId,
      });
      void Promise.all([
        enqueuePendingSync({ observationId: stampedObs.id }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: stampedObs.id,
          operation: 'create',
          baseRevision: 0,
          payload: stampedObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]).then(() => {
        void refreshPendingSyncCount();
      });
      setAppNotice(
        systemSettings.language === 'ar'
          ? `✓ أنشأ المساعد الهندسي الملاحظة (${stampedObs.serialNumber})`
          : `✓ AI Assistant created observation (${stampedObs.serialNumber})`
      );
      setTimeout(() => setAppNotice(null), 4000);
    },
    [appendAuditLog, pushSnapshotToHistory, refreshPendingSyncCount, systemSettings.language]
  );

  const handleAiBridgeUpdateStatus = useCallback(
    (serialNumber: string, newStatus: ObservationStatus): boolean => {
      const targetSerial = serialNumber.trim().toLowerCase();
      const match = observationsRef.current.find(
        (o) => o.serialNumber.trim().toLowerCase() === targetSerial || o.id.toLowerCase() === targetSerial
      );
      if (!match) return false;
      const nowIso = new Date().toISOString();
      const opId = createClientOperationId('gem-ai-st');
      let updatedRecord: Observation | null = null;
      const nextObs = observationsRef.current.map((o) => {
        if (o.id !== match.id) return o;
        const migrated = migrateObservationState(o);
        const baseRev = o.baseRevision ?? o.revision ?? migrated.baseRevision ?? 0;
        updatedRecord = {
          ...migrated,
          status: newStatus,
          closedAt: newStatus === 'closed' ? o.closedAt || nowIso.slice(0, 10) : undefined,
          baseRevision: baseRev,
          updatedAt: nowIso,
          syncStatus: 'pending_sync' as const,
          clientOperationId: opId,
          state: {
            ...migrated.state!,
            baseRevision: baseRev,
            syncState: 'queued',
            clientOperationId: opId,
            localUpdatedAt: nowIso,
          },
        };
        return updatedRecord;
      });
      if (!updatedRecord) return false;
      observationsRef.current = nextObs;
      setObservations(nextObs);
      pushSnapshotToHistory({ observations: nextObs });
      void saveObservationImmediate(updatedRecord, nextObs);
      appendAuditLog('observations', 'status_change', match.serialNumber, `AI Bridge Status -> ${newStatus}`, match.id, {
        clientOperationId: opId,
      });
      void Promise.all([
        enqueuePendingSync({ observationId: match.id }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: match.id,
          operation: 'update',
          baseRevision: match.baseRevision ?? match.revision ?? 0,
          payload: updatedRecord as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]).then(() => {
        void refreshPendingSyncCount();
      });
      setAppNotice(
        systemSettings.language === 'ar'
          ? `✓ تم تحديث حالة ${match.serialNumber} عبر المساعد الهندسي`
          : `✓ Updated status for ${match.serialNumber} via AI Bridge`
      );
      setTimeout(() => setAppNotice(null), 4000);
      return true;
    },
    [appendAuditLog, pushSnapshotToHistory, refreshPendingSyncCount, systemSettings.language]
  );

  const handleDeleteObservation = (obsId: string) => {
    const role = systemSettings.teamWorkspace?.role || 'consultant';
    if (isClientMode || role === 'viewer' || role === 'site_engineer') {
      toast.warning(systemSettings.language === 'ar' ? 'لا توجد صلاحية لحذف الملاحظة' : 'Permission denied for deletion');
      return;
    }
    const target = observationsRef.current.find((o) => o.id === obsId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const opId = createClientOperationId('gem-del');
    const updated = observationsRef.current.filter((o) => o.id !== obsId);
    observationsRef.current = updated;
    setObservations(updated);
    recordTombstone(obsId, 'observation');
    void idbSet(STORAGE_KEYS.OBSERVATIONS, updated);
    pushSnapshotToHistory({ observations: updated });
    pushToRecycleBin('observation', target.id, target.serialNumber, target.title, target);
    appendAuditLog('observations', 'delete', target.serialNumber, 'Moved to Recycle Bin (audit trail preserved)', target.id, {
      revision: target.revision,
      scope: 'soft_delete',
      clientOperationId: opId,
    });
    if (selectedDetailObservation?.id === obsId) {
      setSelectedDetailObservation(null);
    }
    void Promise.all([
      enqueuePendingSync({ deletedObservationId: obsId }),
      upsertSyncOperation({
        id: opId,
        clientOperationId: opId,
        entityType: 'observation',
        entityId: obsId,
        operation: 'delete',
        baseRevision: target.revision ?? 0,
        payload: { id: obsId },
        createdAt: nowIso,
        attempts: 0,
        state: 'pending',
      }),
    ]).then(() => {
      void refreshPendingSyncCount();
    });
  };

  const handleTransitionObservationWorkState = useCallback(
    async (obs: Observation, action: 'submit' | 'publish' | 'approve' | 'delete') => {
      if (action === 'delete') {
        handleDeleteObservation(obs.id);
        return;
      }

      const role = systemSettings.teamWorkspace?.role || 'consultant';
      const actor = systemSettings.userName || cloudUser?.email || '';
      const isArLang = systemSettings.language === 'ar';

      if (action === 'publish' && (role === 'viewer' || (systemSettings.teamWorkspace?.mode === 'team' && role === 'site_engineer'))) {
        setAppNotice(
          isArLang
            ? 'فشلت الصلاحية: لا يملك دورك صلاحية النشر (Publish) — تبقى المسودة محفوظة محلياً.'
            : 'Permission denied: your role cannot publish — draft remains safely queued locally.'
        );
        setTimeout(() => setAppNotice(null), 5000);
        return;
      }

      if (action === 'approve') {
        if (!actor.trim()) {
          setAppNotice(isArLang ? 'الاعتماد يتطلب تعريف هوية المهندس أولاً' : 'Approval requires user identity');
          setTimeout(() => setAppNotice(null), 4000);
          return;
        }
        if (role !== 'owner' && role !== 'consultant') {
          setAppNotice(
            isArLang
              ? 'الاعتماد الرسمي مسموح للاستشاري أو المالك فقط.'
              : 'Official approval requires Consultant or Owner permission.'
          );
          setTimeout(() => setAppNotice(null), 5000);
          return;
        }
      }

      const validation = validateObservationForPublish(obs);
      if (!validation.valid) {
        setAppNotice(
          isArLang
            ? `لا يمكن تنفيذ ${action}: يرجى استكمال (${validation.missingFields.join(', ')})`
            : `Cannot ${action}: missing required fields (${validation.missingFields.join(', ')})`
        );
        setTimeout(() => setAppNotice(null), 5000);
        return;
      }

      const migrated = migrateObservationState(obs);
      const fromWorkState = migrated.state!.workState;
      const toWorkState =
        action === 'submit' ? 'submitted' : action === 'publish' ? 'published' : 'verified';
      try {
        if (action === 'approve' && fromWorkState === 'draft') {
          assertTransition('completed', 'verified');
        } else if (action === 'publish' && fromWorkState === 'draft') {
          assertTransition('submitted', 'published');
        } else {
          assertTransition(fromWorkState, toWorkState);
        }
      } catch (err: any) {
        setAppNotice(err?.message || 'Invalid state transition');
        setTimeout(() => setAppNotice(null), 4000);
        return;
      }

      const nowIso = new Date().toISOString();
      const opId = createClientOperationId(`gem-${action}`);
      const nextRev = (migrated.revision ?? 0) + 1;
      const updatedObs: Observation = {
        ...migrated,
        status:
          action === 'approve'
            ? 'verified'
            : action === 'publish' && migrated.status === 'open'
              ? 'distributed'
              : migrated.status,
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
        revision: nextRev,
        baseRevision: migrated.revision ?? 0,
        clientOperationId: opId,
        state: {
          ...migrated.state!,
          workState: toWorkState,
          syncState: 'queued',
          approvalState: approvalStateFromWorkState(toWorkState, migrated.state!.approvalState),
          revision: nextRev,
          baseRevision: migrated.revision ?? 0,
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };

      const updatedList = observationsRef.current.map((o) => (o.id === obs.id ? updatedObs : o));
      observationsRef.current = updatedList;
      setObservations(updatedList);
      setSelectedDetailObservation(updatedObs);
      pushSnapshotToHistory({ observations: updatedList });

      appendAuditLog(
        'observations',
        action,
        updatedObs.serialNumber,
        `${action.toUpperCase()} by ${actor || 'Consultant'} (Rev ${nextRev})`,
        updatedObs.id,
        {
          revision: nextRev,
          scope: action === 'approve' ? 'official_signoff' : `workflow_${action}`,
          clientOperationId: opId,
        }
      );

      if (action === 'publish') {
        void dispatchNotification({
          category: 'publish',
          titleAr: `نشر ملاحظة رسمياً: ${updatedObs.serialNumber}`,
          titleEn: `Officially published: ${updatedObs.serialNumber}`,
          bodyAr: `${updatedObs.title} — ${updatedObs.locationZone}`,
          bodyEn: `${updatedObs.title} — ${updatedObs.locationZone}`,
          targetId: updatedObs.id,
          targetTab: 'table',
          language: systemSettings.language,
        });
      }

      await Promise.all([
        enqueuePendingSync({ observationId: updatedObs.id }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: updatedObs.id,
          operation: action,
          baseRevision: migrated.revision ?? 0,
          payload: updatedObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]);
      await refreshPendingSyncCount();
    },
    [
      appendAuditLog,
      cloudUser?.email,
      handleDeleteObservation,
      pushSnapshotToHistory,
      refreshPendingSyncCount,
      systemSettings.language,
      systemSettings.teamWorkspace?.mode,
      systemSettings.teamWorkspace?.role,
      systemSettings.userName,
    ]
  );

  const handleQuickStatusChange = (obsId: string, newStatus: ObservationStatus) => {
    const role = systemSettings.teamWorkspace?.role || 'consultant';
    if (isClientMode || role === 'viewer') return;
    const nowIso = new Date().toISOString();
    const opId = createClientOperationId('gem-status');
    let targetRecord: Observation | null = null;
    const updated = observationsRef.current.map((o) => {
      if (o.id !== obsId) return o;
      const migrated = migrateObservationState(o);
      const baseRev = o.baseRevision ?? o.revision ?? migrated.baseRevision ?? 0;
      targetRecord = {
        ...migrated,
        status: newStatus,
        baseRevision: baseRev,
        updatedAt: nowIso,
        syncStatus: 'pending_sync' as const,
        clientOperationId: opId,
        closedAt: newStatus === 'closed' ? o.closedAt || nowIso.slice(0, 10) : undefined,
        state: {
          ...migrated.state!,
          baseRevision: baseRev,
          syncState: 'queued',
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };
      return targetRecord;
    });
    if (!targetRecord) return;
    const target = targetRecord as Observation;
    observationsRef.current = updated;
    setObservations(updated);
    pushSnapshotToHistory({ observations: updated });
    void saveObservationImmediate(target, updated);
    void dispatchNotification({
      category: 'status_change',
      titleAr: `تحديث حالة ${target.serialNumber}`,
      titleEn: `Status updated: ${target.serialNumber}`,
      bodyAr: `${target.title} ← ${newStatus}`,
      bodyEn: `${target.title} -> ${newStatus}`,
      targetId: target.id,
      targetTab: 'table',
      language: systemSettings.language,
      pushDesktop: false,
    });
    appendAuditLog('observations', 'status_change', target.serialNumber, `Status -> ${newStatus}`, obsId, {
      clientOperationId: opId,
    });
    void Promise.all([
      enqueuePendingSync({ observationId: obsId }),
      upsertSyncOperation({
        id: opId,
        clientOperationId: opId,
        entityType: 'observation',
        entityId: obsId,
        operation: 'update',
        baseRevision: target.baseRevision ?? target.revision ?? 0,
        payload: target as unknown as Record<string, unknown>,
        createdAt: nowIso,
        attempts: 0,
        state: 'pending',
      }),
    ]).then(() => void refreshPendingSyncCount());
  };

  const handleUpdateObservationReviewStage = useCallback(
    async (obs: Observation, nextStage: ObservationReviewStage) => {
      const role = systemSettings.teamWorkspace?.role || 'consultant';
      if (isClientMode || role === 'viewer') return;
      if ((nextStage === 'consultant_verified' || nextStage === 'closed') && role === 'site_engineer') {
        const isArLang = systemSettings.language === 'ar';
        setAppNotice(
          isArLang
            ? 'اعتماد التحقق والإغلاق النهائي مسموح للاستشاري أو مدير المشروع فقط.'
            : 'Consultant verification and final closure require Consultant or Owner role.'
        );
        setTimeout(() => setAppNotice(null), 4000);
        return;
      }

      const nowIso = new Date().toISOString();
      const opId = createClientOperationId('gem-stage');
      const nextStatus: ObservationStatus =
        nextStage === 'closed'
          ? 'closed'
          : nextStage === 'consultant_verified'
            ? 'verified'
            : nextStage === 'contractor_fixed'
              ? 'in_progress'
              : 'reopened';

      const migrated = migrateObservationState(obs);
      const baseRev = obs.baseRevision ?? obs.revision ?? migrated.baseRevision ?? 0;
      const updatedObs: Observation = {
        ...migrated,
        reviewStage: nextStage,
        status: nextStatus,
        closedAt: nextStage === 'closed' ? obs.closedAt || nowIso.slice(0, 10) : undefined,
        baseRevision: baseRev,
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
        clientOperationId: opId,
        state: {
          ...migrated.state!,
          baseRevision: baseRev,
          syncState: 'queued',
          clientOperationId: opId,
          localUpdatedAt: nowIso,
        },
      };

      const nextList = observationsRef.current.map((o) => (o.id === obs.id ? updatedObs : o));
      observationsRef.current = nextList;
      setObservations(nextList);
      setSelectedDetailObservation((curr) => (curr?.id === obs.id ? updatedObs : curr));
      pushSnapshotToHistory({ observations: nextList });
      await saveObservationImmediate(updatedObs, nextList);
      appendAuditLog(
        'observations',
        'update',
        updatedObs.serialNumber,
        `Review stage -> ${nextStage} (status: ${nextStatus})`,
        obs.id,
        { clientOperationId: opId }
      );
      await Promise.all([
        enqueuePendingSync({ observationId: obs.id }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: obs.id,
          operation: 'update',
          baseRevision: baseRev,
          payload: updatedObs as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]);
      await refreshPendingSyncCount();
    },
    [
      appendAuditLog,
      isClientMode,
      pushSnapshotToHistory,
      refreshPendingSyncCount,
      systemSettings.language,
      systemSettings.teamWorkspace?.role,
    ]
  );

  const handleAddObservationComment = useCallback(
    (obsId: string, text: string) => {
      const role = systemSettings.teamWorkspace?.role || 'consultant';
      if (isClientMode || role === 'viewer') return;
      const clean = text.trim();
      if (!clean) return;
      const nowIso = new Date().toISOString();
      const authorName =
        systemSettings.userName ||
        cloudUser?.email ||
        (systemSettings.language === 'ar' ? 'مهندس استشاري' : 'Consultant Engineer');
      const newComment: ObservationComment = {
        id: `cmt-${createUuid()}`,
        authorName,
        text: clean,
        createdAt: Date.now(),
      };
      const opId = createClientOperationId('gem-comment');
      let updatedRecord: Observation | null = null;

      const updatedList = observationsRef.current.map((o) => {
        if (o.id !== obsId) return o;
        const migrated = migrateObservationState(o);
        updatedRecord = {
          ...migrated,
          comments: [...(o.comments || []), newComment],
          updatedAt: nowIso,
          syncStatus: 'pending_sync',
          clientOperationId: opId,
          state: {
            ...migrated.state!,
            syncState: 'queued',
            clientOperationId: opId,
            localUpdatedAt: nowIso,
          },
        };
        return updatedRecord;
      });

      if (!updatedRecord) return;
      const stamped = updatedRecord as Observation;
      observationsRef.current = updatedList;
      setObservations(updatedList);
      setSelectedDetailObservation((prev) => (prev?.id === obsId ? stamped : prev));
      pushSnapshotToHistory({ observations: updatedList });
      void saveObservationImmediate(stamped, updatedList);
      void dispatchNotification({
        category: 'comment',
        titleAr: `تعليق جديد على ${stamped.serialNumber}`,
        titleEn: `New comment on ${stamped.serialNumber}`,
        bodyAr: `${authorName}: ${clean.slice(0, 120)}`,
        bodyEn: `${authorName}: ${clean.slice(0, 120)}`,
        targetId: stamped.id,
        targetTab: 'table',
        language: systemSettings.language,
      });
      appendAuditLog('observations', 'update', stamped.serialNumber, `Added comment by ${authorName}`, obsId, {
        clientOperationId: opId,
        scope: 'comment',
      });
      void Promise.all([
        enqueuePendingSync({ observationId: obsId }),
        upsertSyncOperation({
          id: opId,
          clientOperationId: opId,
          entityType: 'observation',
          entityId: obsId,
          operation: 'update',
          baseRevision: stamped.baseRevision ?? stamped.revision ?? 0,
          payload: stamped as unknown as Record<string, unknown>,
          createdAt: nowIso,
          attempts: 0,
          state: 'pending',
        }),
      ]).then(() => void refreshPendingSyncCount());

      toast.success(
        systemSettings.language === 'ar'
          ? 'تمت إضافة التعليق الهندسي وحفظه للمزامنة'
          : 'Comment added and queued for sync'
      );
    },
    [appendAuditLog, cloudUser?.email, isClientMode, pushSnapshotToHistory, refreshPendingSyncCount, systemSettings.language, systemSettings.teamWorkspace?.role, systemSettings.userName, toast]
  );

  const handleAddObservationAtCoords = (coords: { x: number; y: number }, shape?: PinAnnotationShape) => {
    setEditingObservation(null);
    setInitialPinCoords(coords);
    setInitialShape(shape || null);
    setIsObservationModalOpen(true);
  };

  const handleOpenNewObservation = () => {
    setEditingObservation(null);
    setInitialPinCoords({ x: 50, y: 50 });
    setInitialShape(null);
    setIsObservationModalOpen(true);
  };

  const handleEditObservation = (obs: Observation) => {
    setEditingObservation(obs);
    setInitialPinCoords(obs.pin);
    setInitialShape(obs.annotationShape || null);
    setIsObservationModalOpen(true);
  };

  const handleDuplicateObservation = (obs: Observation) => {
    const disc = disciplines.find((d) => d.id === obs.disciplineId);
    const nextSerial = generateNextSerial(disc?.code || 'GEM', observationsRef.current);
    const nowIso = new Date().toISOString();
    const opId = createClientOperationId('gem-dup');
    const cloned = migrateObservationState({
      ...obs,
      id: `obs-${createUuid()}`,
      serialNumber: nextSerial,
      createdAt: nowIso.slice(0, 10),
      updatedAt: nowIso,
      closedAt: undefined,
      status: 'open',
      revision: 0,
      baseRevision: 0,
      clientOperationId: opId,
      syncStatus: 'pending_sync',
      state: undefined,
    });
    const updated = [cloned, ...observationsRef.current];
    observationsRef.current = updated;
    setObservations(updated);
    void saveObservationImmediate(cloned, updated);
    pushSnapshotToHistory({ observations: updated });
    appendAuditLog('observations', 'create', nextSerial, `Duplicated from ${obs.serialNumber}`, cloned.id, {
      revision: 0,
      scope: 'duplicate',
      clientOperationId: opId,
    });
    void Promise.all([
      enqueuePendingSync({ observationId: cloned.id }),
      upsertSyncOperation({
        id: opId,
        clientOperationId: opId,
        entityType: 'observation',
        entityId: cloned.id,
        operation: 'create',
        baseRevision: 0,
        payload: cloned as unknown as Record<string, unknown>,
        createdAt: nowIso,
        attempts: 0,
        state: 'pending',
      }),
    ]).then(() => void refreshPendingSyncCount());
    setAppNotice(
      systemSettings.language === 'ar'
        ? `✓ تم تكرار الملاحظة برقم تسلسلي جديد (${nextSerial})`
        : `✓ Duplicated observation as ${nextSerial}`
    );
    setTimeout(() => setAppNotice(null), 4000);
  };

  // Daily Gallery Handlers
  const handleCreateSnagFromDailyPhoto = (photo: DailyPhoto) => {
    const targetDiscId = photo.disciplineId || disciplines[0].id;
    const targetDisc = disciplines.find((d) => d.id === targetDiscId) || disciplines[0];
    setInitialShape(null);
    setEditingObservation({
      id: `obs-${createUuid()}`,
      serialNumber: generateNextSerial(targetDisc.code, observations),
      disciplineId: targetDisc.id,
      title:
        photo.caption ||
        (systemSettings.language === 'ar' ? 'ملاحظة موقع جديدة من المعرض اليومي' : 'New site observation from daily gallery'),
      description:
        systemSettings.language === 'ar'
          ? `تم توثيق الملاحظة بتاريخ ${photo.date} في تمام ${photo.time}`
          : `Observation documented on ${photo.date} at ${photo.time}`,
      locationZone: photo.zone || 'Piazza',
      drawingReference: project.drawingNumber,
      pin: { x: 50, y: 50 },
      status: 'open',
      photos: [
        {
          id: `ph-${createUuid()}`,
          originalUrl: photo.annotatedUrl || photo.url,
          caption: photo.caption,
          uploadedAt: `${photo.date} ${photo.time}`,
        },
      ],
      createdAt: photo.date,
    });
    setIsObservationModalOpen(true);
  };

  const handleDeleteDailyPhoto = (photoId: string) => {
    const target = dailyPhotosRef.current.find((p) => p.id === photoId);
    if (!target) return;
    const updated = dailyPhotosRef.current.filter((p) => p.id !== photoId);
    dailyPhotosRef.current = updated;
    setDailyPhotos(updated);
    recordTombstone(photoId, 'daily_photo');
    void idbSet(STORAGE_KEYS.DAILY_PHOTOS, updated);
    pushSnapshotToHistory({ dailyPhotos: updated });
    pushToRecycleBin('daily_photo', target.id, target.caption || 'صورة معرض', target.zone, target);
    appendAuditLog('gallery', 'delete', target.caption || target.zone, 'Moved photo to Recycle Bin', target.id);
    void enqueuePendingSync({ deletedDailyPhotoId: photoId }).then(() => void refreshPendingSyncCount());
  };

  // Language Switcher
  const handleToggleLanguage = () => {
    setSystemSettings((prev) => {
      const nextLang = prev.language === 'ar' ? 'en' : 'ar';
      setPrintSettings((p) => ({ ...p, language: nextLang }));
      return { ...prev, language: nextLang };
    });
  };

  // Full Project Batch AI Translation (AR <-> EN)
  const handleBatchTranslateProject = useCallback(
    async (targetLang: 'ar' | 'en') => {
      const items = [
        ...observationsRef.current.map((o) => ({
          id: o.id,
          kind: 'obs' as const,
          title: o.title,
          description: o.description,
          subDiscipline: o.subDiscipline,
        })),
        ...dailyPhotosRef.current.map((p) => ({
          id: p.id,
          kind: 'photo' as const,
          caption: p.caption || '',
        })),
      ];

      const resp = await authorizedFetch('/api/gemini/translate-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLang, items }),
      });
      if (!resp.ok) {
        throw new Error('Translation service unavailable');
      }
      const data = await resp.json();
      const translatedMap = new Map<string, any>(
        (Array.isArray(data?.translated) ? data.translated : []).map((t: any) => [`${t.kind}:${t.id}`, t])
      );

      const nowIso = new Date().toISOString();
      const translatedObsIds: string[] = [];
      const translatedPhotoIds: string[] = [];
      const nextObs = observationsRef.current.map((o) => {
        const t = translatedMap.get(`obs:${o.id}`);
        if (!t) return o;
        const opId = createClientOperationId('gem-tr');
        const migrated = migrateObservationState(o);
        const baseRev = o.baseRevision ?? o.revision ?? migrated.baseRevision ?? 0;
        translatedObsIds.push(o.id);
        return {
          ...migrated,
          title: t.title || o.title,
          description: t.description ?? o.description,
          subDiscipline: t.subDiscipline ?? o.subDiscipline,
          baseRevision: baseRev,
          updatedAt: nowIso,
          syncStatus: 'pending_sync' as const,
          clientOperationId: opId,
          state: {
            ...migrated.state!,
            baseRevision: baseRev,
            syncState: 'queued' as const,
            clientOperationId: opId,
            localUpdatedAt: nowIso,
          },
        };
      });

      const nextPhotos = dailyPhotosRef.current.map((p) => {
        const t = translatedMap.get(`photo:${p.id}`);
        if (!t) return p;
        translatedPhotoIds.push(p.id);
        return {
          ...p,
          caption: t.caption ?? p.caption,
          updatedAt: nowIso,
          syncStatus: 'pending_sync' as const,
        };
      });

      observationsRef.current = nextObs;
      dailyPhotosRef.current = nextPhotos;
      setObservations(nextObs);
      setDailyPhotos(nextPhotos);
      setSystemSettings((prev) => ({ ...prev, language: targetLang }));
      setPrintSettings((prev) => ({ ...prev, language: targetLang }));
      await Promise.all([
        idbSet(STORAGE_KEYS.OBSERVATIONS, nextObs),
        idbSet(STORAGE_KEYS.DAILY_PHOTOS, nextPhotos),
        translatedObsIds.length > 0 || translatedPhotoIds.length > 0
          ? enqueuePendingSync({
              observationIds: translatedObsIds,
              dailyPhotoIds: translatedPhotoIds,
            })
          : Promise.resolve(),
      ]);
      await refreshPendingSyncCount();
      pushSnapshotToHistory({ observations: nextObs, dailyPhotos: nextPhotos });
      appendAuditLog(
        'settings',
        'update',
        targetLang === 'en' ? 'Translate Project -> EN' : 'ترجمة المشروع -> AR',
        `Translated ${nextObs.length} snags & ${nextPhotos.length} photos`
      );
      setAppNotice(
        targetLang === 'ar'
          ? '✓ تمت ترجمة كافة الملاحظات والصور إلى العربية الهندسية بنجاح'
          : '✓ Translated all project observations and photos into Consultant English'
      );
      setTimeout(() => setAppNotice(null), 5000);
    },
    [appendAuditLog, pushSnapshotToHistory, refreshPendingSyncCount]
  );

  // Print & Export Handlers (Active View Only Print)
  const handlePrintActiveView = useCallback(() => {
    if (activeTab === 'table') {
      setSinglePrintObservation(null);
      setPrintSettings((prev) => ({
        ...prev,
        reportType: 'punch_list',
        orientation: 'landscape',
        language: systemSettings.language,
        includeSignatures: false,
        colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? prev.colorCodedRows ?? false,
        columnVisibility: systemSettings.columnVisibility,
      }));
      setIsPrintModalOpen(true);
      return;
    }
    if (activeTab === 'plan') {
      setSinglePrintObservation(null);
      setPrintSettings((prev) => ({
        ...prev,
        reportType: 'plan_sheet',
        orientation: 'landscape',
        language: systemSettings.language,
        includeSignatures: false,
      }));
      setIsPrintModalOpen(true);
      return;
    }
    if (activePageRef.current) {
      const targetEl = activePageRef.current;
      void import('./utils/universalExporter').then(({ printIsolatedElement }) => {
        void printIsolatedElement(targetEl, {
          title: systemSettings.language === 'ar' ? project.projectNameAr : project.projectNameEn,
          orientation: activeTab === 'gallery' ? 'landscape' : 'portrait',
          paperSize: systemSettings.printDefaults?.paperSize === 'a3' ? 'a3' : 'a4',
        });
      });
    } else {
      window.print();
    }
  }, [activeTab, project.projectNameAr, project.projectNameEn, systemSettings.columnVisibility, systemSettings.language, systemSettings.printDefaults?.colorCodedRows, systemSettings.printDefaults?.paperSize]);

  const handleExecutePrint = () => {
    if (printSettings.reportType !== 'single_notice') {
      setSinglePrintObservation(null);
    }
    setIsPrintingMasterDoc(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        setIsPrintingMasterDoc(false);
      }, 1200);
    }, 150);
  };

  const handlePrintSingleNotice = (obs: Observation) => {
    setSelectedDetailObservation(null);
    setSinglePrintObservation(obs);
    setPrintSettings((prev) => ({ ...prev, reportType: 'single_notice' }));
    setIsPrintModalOpen(true);
  };

  const handleExportExcelV6 = async () => {
    const { exportObservationsXlsx } = await import('./utils/excelExportV6');
    await exportObservationsXlsx(observations, disciplines, project, systemSettings.language, {
      colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? printSettings.colorCodedRows,
      photoMode: printSettings.photoMode || systemSettings.printDefaults?.photoMode || 'first',
      groupBy: printSettings.groupBy,
      onlyOverdue: printSettings.onlyOverdue || printSettings.selectedStatus === 'overdue',
      customColumns: systemSettings.customColumns,
      columnLabelOverrides: systemSettings.columnLabelOverrides,
    });
    appendAuditLog('observations', 'export', 'GEM-Punch-List.xlsx', `Exported ${observations.length} observations to Excel`);
  };

  // Whole-App AI Action Executor
  const handleExecuteAiActions = useCallback(
    (actions: AiAppAction[]) => {
      if (!Array.isArray(actions) || actions.length === 0) return;

      for (const action of actions) {
        switch (action.type) {
          case 'navigate': {
            if (action.tab === 'contractor_portal') {
              setIsContractorPortal(true);
            } else {
              setIsContractorPortal(false);
              navigateTabSafe(action.tab as AppTabId);
            }
            break;
          }

          case 'filter_observations': {
            if (action.disciplineCode) {
              const discMatch = disciplines.find(
                (d) =>
                  d.code.toUpperCase() === action.disciplineCode!.toUpperCase() ||
                  d.id.toUpperCase() === action.disciplineCode!.toUpperCase()
              );
              if (discMatch) setTableDisciplineFilter(discMatch.id);
            } else {
              setTableDisciplineFilter('all');
            }
            setTableStatusFilter(action.status || 'all');
            setIsContractorPortal(false);
            navigateTabSafe('table');
            break;
          }

          case 'create_observation': {
            const targetDisc =
              disciplines.find((d) => d.code.toUpperCase() === action.disciplineCode.toUpperCase()) ||
              disciplines[0];
            const serialNumber = generateNextSerial(targetDisc?.code || 'ARC', observationsRef.current);
            const nowIso = new Date().toISOString();
            handleAiBridgeCreateObservation({
              id: `obs-${createUuid()}`,
              serialNumber,
              disciplineId: targetDisc?.id || 'arch',
              subDiscipline: action.subDiscipline,
              targetModule: action.targetModule || 'snaglist',
              title: action.title,
              description: action.description,
              locationZone: action.locationZone || 'Piazza',
              drawingReference: project.drawingNumber,
              priority: action.priority || 'high',
              pin: { x: 50, y: 50 },
              status: 'open',
              photos: [],
              createdAt: nowIso.slice(0, 10),
              updatedAt: nowIso,
              sourceDevice: 'desktop_pc',
            });
            break;
          }

          case 'update_observation_status': {
            handleAiBridgeUpdateStatus(action.serialNumber, action.status);
            break;
          }

          case 'update_theme': {
            setSystemSettings((prev) => ({
              ...prev,
              ...(action.theme ? { theme: action.theme } : {}),
              ...(action.accentColor ? { accentColor: action.accentColor } : {}),
              ...(action.fontFamily ? { fontFamily: action.fontFamily } : {}),
              ...(action.fontSizeScale ? { fontSizeScale: action.fontSizeScale } : {}),
              customAiCss: action.resetCss
                ? ''
                : action.customAiCss !== undefined
                  ? sanitizeAiCss(action.customAiCss)
                  : prev.customAiCss,
            }));
            break;
          }

          case 'toggle_color_coded_rows': {
            setSystemSettings((prev) => ({
              ...prev,
              printDefaults: {
                ...prev.printDefaults,
                colorCodedRows: action.enabled,
              },
            }));
            setPrintSettings((prev) => ({ ...prev, colorCodedRows: action.enabled }));
            break;
          }

          case 'photo_report_action': {
            const detailPayload = {
              ...(action.templateId ? { templateId: action.templateId } : {}),
              ...(action.polishSummary ? { polishSummary: true } : {}),
              ...(action.addCard ? { addCard: {} } : {}),
              ...(action.exportFormat ? { exportFormat: action.exportFormat } : {}),
            };
            // Pre-apply template to stored photo report if switching from another tab
            if (action.templateId && activeTab !== 'photo_reports') {
              try {
                const raw = localStorage.getItem('gem_active_photo_report_doc_v1');
                if (raw) {
                  const parsed = JSON.parse(raw);
                  const updatedDoc = applyGlobalTemplateToReport(parsed, action.templateId);
                  localStorage.setItem('gem_active_photo_report_doc_v1', JSON.stringify(updatedDoc));
                }
              } catch {
                // ignore storage pre-seed error
              }
            }
            const wasAlreadyOnPhotoReports = activeTab === 'photo_reports';
            if (!wasAlreadyOnPhotoReports) {
              navigateTabSafe('photo_reports');
            }
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('gem:photo-report-command', { detail: detailPayload })
              );
            }, wasAlreadyOnPhotoReports ? 20 : 380);
            break;
          }

          case 'manage_table_columns': {
            setSystemSettings((prev) => {
              const currentCols: CustomTableColumn[] = Array.isArray(prev.customColumns)
                ? [...prev.customColumns]
                : [];
              const overrides: Record<string, string> = { ...(prev.columnLabelOverrides || {}) };
              let nextVisibility = { ...prev.columnVisibility };
              const builtinKeys = new Set(Object.keys(prev.columnVisibility));

              if (action.operation === 'add') {
                const labelAr = (action.columnLabelAr || action.columnLabelEn || 'حقل إضافي').trim();
                const labelEn = (action.columnLabelEn || labelAr).trim();
                const id = action.columnId || slugifyCustomColumnId(labelAr);
                const existingIdx = currentCols.findIndex(
                  (c) => c.id === id || c.labelAr === labelAr || c.labelEn === labelEn
                );
                if (existingIdx >= 0) {
                  currentCols[existingIdx] = {
                    ...currentCols[existingIdx],
                    visible: true,
                    ...(action.columnType ? { type: action.columnType } : {}),
                  };
                } else {
                  currentCols.push({
                    id,
                    labelAr,
                    labelEn,
                    type: action.columnType || 'text',
                    visible: action.visible !== false,
                    ...(action.defaultValue !== undefined ? { defaultValue: action.defaultValue } : {}),
                  });
                }
              } else if (action.operation === 'remove') {
                const targetId = action.columnId || '';
                const targetLabel = (action.columnLabelAr || action.columnLabelEn || '').trim();
                const filtered = currentCols.filter(
                  (c) => c.id !== targetId && c.labelAr !== targetLabel && c.labelEn !== targetLabel
                );
                return { ...prev, customColumns: filtered };
              } else if (action.operation === 'toggle') {
                const key = action.columnId || '';
                if (builtinKeys.has(key)) {
                  nextVisibility = {
                    ...nextVisibility,
                    [key]: action.visible !== undefined ? action.visible : !(nextVisibility as any)[key],
                  };
                } else {
                  const idx = currentCols.findIndex(
                    (c) => c.id === key || c.labelAr === action.columnLabelAr
                  );
                  if (idx >= 0) {
                    currentCols[idx] = {
                      ...currentCols[idx],
                      visible: action.visible !== undefined ? action.visible : !currentCols[idx].visible,
                    };
                  }
                }
              } else if (action.operation === 'rename') {
                const key = action.columnId || '';
                const newLabel = (action.columnLabelAr || action.columnLabelEn || '').trim();
                if (newLabel) {
                  if (builtinKeys.has(key)) {
                    overrides[key] = newLabel;
                  } else {
                    const idx = currentCols.findIndex((c) => c.id === key);
                    if (idx >= 0) {
                      currentCols[idx] = {
                        ...currentCols[idx],
                        labelAr: newLabel,
                        labelEn: action.columnLabelEn || newLabel,
                      };
                    }
                  }
                }
              }

              return {
                ...prev,
                customColumns: currentCols,
                columnVisibility: nextVisibility,
                columnLabelOverrides: overrides,
              };
            });
            setAppNotice(`✓ ${systemSettings.language === 'ar' ? action.labelAr : action.labelEn}`);
            setTimeout(() => setAppNotice(null), 4000);
            break;
          }

          case 'manage_project_lists': {
            const cleanVal = action.value.trim();
            if (!cleanVal) break;
            setSystemSettings((prev) => {
              if (action.listType === 'zone') {
                const zones = prev.customLocations || [];
                const nextZones =
                  action.operation === 'remove'
                    ? zones.filter((z) => z !== cleanVal)
                    : zones.includes(cleanVal)
                      ? zones
                      : [cleanVal, ...zones];
                return { ...prev, customLocations: nextZones };
              }
              if (action.listType === 'contractor') {
                const contractors = prev.customContractors || [];
                const nextContractors =
                  action.operation === 'remove'
                    ? contractors.filter((c) => c !== cleanVal)
                    : contractors.includes(cleanVal)
                      ? contractors
                      : [cleanVal, ...contractors];
                return { ...prev, customContractors: nextContractors };
              }
              if (action.listType === 'sub_discipline') {
                const discKey = action.targetKey || 'arch';
                const currentMap = { ...(prev.customSubDisciplines || DEFAULT_SUB_DISCIPLINES) };
                const list = currentMap[discKey] || [];
                currentMap[discKey] =
                  action.operation === 'remove'
                    ? list.filter((s) => s !== cleanVal)
                    : list.includes(cleanVal)
                      ? list
                      : [...list, cleanVal];
                return { ...prev, customSubDisciplines: currentMap };
              }
              if (action.listType === 'section_label') {
                const key = action.targetKey || 'punchListTitle';
                return {
                  ...prev,
                  customLabels: {
                    ...(prev.customLabels || {}),
                    [key]: cleanVal,
                  },
                };
              }
              return prev;
            });
            setAppNotice(`✓ ${systemSettings.language === 'ar' ? action.labelAr : action.labelEn}`);
            setTimeout(() => setAppNotice(null), 4000);
            break;
          }

          case 'draft_official_letter': {
            try {
              localStorage.setItem('gem_ai_letter_prefill_v1', JSON.stringify(action));
            } catch {
              // ignore storage quota errors
            }
            const alreadyLetters = activeTab === 'letters';
            setIsContractorPortal(false);
            if (!alreadyLetters) navigateTabSafe('letters');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('gem:letter-draft-command', { detail: action }));
            }, alreadyLetters ? 20 : 380);
            break;
          }

          case 'generate_photo_report_from_snags': {
            const matchedSnags = observationsRef.current
              .filter((o) => {
                if (o.targetModule === 'photo_report') return false;
                if (action.disciplineCode) {
                  const disc = disciplines.find((d) => d.id === o.disciplineId);
                  if (
                    disc?.code.toUpperCase() !== action.disciplineCode.toUpperCase() &&
                    o.disciplineId.toUpperCase() !== action.disciplineCode.toUpperCase()
                  ) {
                    return false;
                  }
                }
                if (action.status) {
                  if (action.status === 'overdue') {
                    if (!isObservationOverdue(o)) return false;
                  } else if (o.status !== action.status) {
                    return false;
                  }
                }
                if (action.zone && !o.locationZone.toLowerCase().includes(action.zone.toLowerCase())) {
                  return false;
                }
                return true;
              })
              .slice(0, action.maxItems || 8);

            const cardsOverride: PhotoReportCard[] = matchedSnags.map((o, idx) => ({
              id: `ai-card-${o.id}-${idx}`,
              photoUrl:
                o.photos[0]?.markedUpUrl ||
                o.photos[0]?.annotatedUrl ||
                o.photos[0]?.originalUrl ||
                dailyPhotosRef.current[idx % Math.max(1, dailyPhotosRef.current.length)]?.url ||
                '/assets/aistudio/report_photos/photo_1.jpg',
              title: `${o.serialNumber}: ${o.title}`,
              description: o.description || o.title,
              location: o.locationZone || 'Piazza',
              contractor: o.contractor || 'BESIX - ORASCOM JV',
              status: o.status,
              priority: o.priority || 'high',
              actionRequired: o.contractorResponse || o.inspectorNotes || (systemSettings.language === 'ar' ? 'مطلوب المعالجة وتقديم طلب فحص' : 'Rectify & submit IR'),
            }));

            try {
              const rawDoc = localStorage.getItem('gem_active_photo_report_doc_v1');
              const parsedDoc = rawDoc ? JSON.parse(rawDoc) : { id: `pr-ai-${Date.now()}`, reportNumber: 'GEM-AI-PR', layoutType: '4-grid', showBrandedLogos: true };
              const updatedDoc = {
                ...(action.templateId ? applyGlobalTemplateToReport(parsedDoc, action.templateId) : parsedDoc),
                ...(action.titleAr ? { titleAr: action.titleAr } : {}),
                ...(action.titleEn ? { titleEn: action.titleEn } : {}),
                ...(action.zone ? { zone: action.zone } : {}),
                ...(cardsOverride.length > 0 ? { cards: cardsOverride } : {}),
              };
              localStorage.setItem('gem_active_photo_report_doc_v1', JSON.stringify(updatedDoc));
            } catch {
              // ignore storage limits
            }

            const alreadyPhotoReports = activeTab === 'photo_reports';
            setIsContractorPortal(false);
            if (!alreadyPhotoReports) navigateTabSafe('photo_reports');
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('gem:photo-report-command', {
                  detail: {
                    ...(action.templateId ? { templateId: action.templateId } : {}),
                    ...(action.titleAr ? { titleAr: action.titleAr } : {}),
                    ...(action.titleEn ? { titleEn: action.titleEn } : {}),
                    ...(action.zone ? { zone: action.zone } : {}),
                    ...(cardsOverride.length > 0 ? { cardsOverride } : {}),
                  },
                })
              );
            }, alreadyPhotoReports ? 20 : 380);
            break;
          }

          case 'export_trigger': {
            if (action.format === 'excel') {
              void handleExportExcelV6();
            } else if (action.format === 'json') {
              handleExportJSON();
            } else if (action.format === 'print') {
              handlePrintActiveView();
            } else {
              setSinglePrintObservation(null);
              setIsPrintModalOpen(true);
            }
            break;
          }

          case 'trigger_sync': {
            void handleOneClickSync(action.mode === 'full' ? 'full' : 'delta');
            break;
          }
        }
      }
    },
    [
      activeTab,
      disciplines,
      handleAiBridgeCreateObservation,
      handleAiBridgeUpdateStatus,
      handleOneClickSync,
      handlePrintActiveView,
      navigateTabSafe,
      project.drawingNumber,
      systemSettings.language,
    ]
  );

  const runPreBulkSafetySnapshot = useCallback(
    async (label: string) => {
      try {
        await createAutoSnapshot(
          {
            project,
            disciplines,
            observations: observationsRef.current,
            planningActivities,
            dailyPhotos: dailyPhotosRef.current,
            irMasters,
            irTemplates,
            recycleBin,
            auditLogs,
            systemSettings,
          },
          'pre_import',
          undefined,
          label
        );
      } catch {
        // Non-fatal safety snapshot warning
      }
    },
    [auditLogs, disciplines, irMasters, irTemplates, planningActivities, project, recycleBin, systemSettings]
  );

  const handleLoadSample50Observations = useCallback(() => {
    void runPreBulkSafetySnapshot('Pre-Sample-50 Load');
    setObservations(INITIAL_OBSERVATIONS);
    setDisciplines(INITIAL_DISCIPLINES);
    void idbSet(STORAGE_KEYS.OBSERVATIONS, INITIAL_OBSERVATIONS);
    void idbSet(STORAGE_KEYS.DISCIPLINES, INITIAL_DISCIPLINES);
    pushSnapshotToHistory({ observations: INITIAL_OBSERVATIONS });
    appendAuditLog('backup', 'import', 'GEM-50-Sample-Observations', 'Loaded 50 multi-photo test observations');
    setAppNotice(
      systemSettings.language === 'ar'
        ? '✓ تم تحميل 50 ملاحظة شاملة متعددة الصور بنجاح لاختبار كافة وظائف النظام'
        : '✓ Loaded 50 multi-photo test observations successfully'
    );
    setTimeout(() => setAppNotice(null), 4000);
  }, [appendAuditLog, pushSnapshotToHistory, runPreBulkSafetySnapshot, systemSettings.language]);

  const handleMergeOfflineSync = async (file: File) => {
    await runPreBulkSafetySnapshot(`Pre-Merge (${file.name})`);
    const res = await parseAndMergeOfflineSyncPackage(file, {
      observations: observationsRef.current,
      dailyPhotos: dailyPhotosRef.current,
      customLocations: systemSettings.customLocations,
    });
    observationsRef.current = res.mergedObservations;
    dailyPhotosRef.current = res.mergedDailyPhotos;
    setObservations(res.mergedObservations);
    setDailyPhotos(res.mergedDailyPhotos);
    const pendingMergedObsIds = res.mergedObservations
      .filter((o) => o.syncStatus === 'pending_sync')
      .map((o) => o.id);
    const pendingMergedDpIds = res.mergedDailyPhotos
      .filter((p) => p.syncStatus === 'pending_sync')
      .map((p) => p.id);
    await Promise.all([
      idbSet(V6_STORE_KEYS.OBSERVATIONS, res.mergedObservations),
      idbSet(V6_STORE_KEYS.DAILY_PHOTOS, res.mergedDailyPhotos),
      pendingMergedObsIds.length > 0 || pendingMergedDpIds.length > 0
        ? enqueuePendingSync({
            observationIds: pendingMergedObsIds,
            dailyPhotoIds: pendingMergedDpIds,
          })
        : Promise.resolve(),
    ]);
    await refreshPendingSyncCount();
    if (res.mergedLocations) {
      setSystemSettings((prev) => ({ ...prev, customLocations: res.mergedLocations! }));
    }
    appendAuditLog(
      'backup',
      'import',
      file.name,
      `Merged .gemsync (+${res.addedObservations} obs, ${res.updatedObservations} updated, +${res.addedPhotos} photos)`
    );
    return {
      addedObservations: res.addedObservations,
      updatedObservations: res.updatedObservations,
      addedPhotos: res.addedPhotos,
    };
  };

  const handleExportJSON = () => {
    exportToJSON({
      project,
      disciplines,
      observations,
      dailyPhotos,
      recycleBin,
      auditLogs,
      systemSettings,
    });
    appendAuditLog('backup', 'export', 'GEM-Database.json', 'Exported portable JSON snapshot');
  };

  const getPlanSketchMarkups = useCallback(() => {
    try {
      const key = `gem_plan_sketch_markups_${(project.drawingNumber || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return [];
  }, [project.drawingNumber]);

  const handleExportPlanImage = async () => {
    try {
      await exportPlanWithPins(
        project.blueprintUrl,
        observations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber,
        getPlanSketchMarkups(),
        systemSettings.cadDefaults?.blueprintWidthMeters
      );
      appendAuditLog('plan', 'export', project.drawingNumber, 'Exported high-res annotated blueprint PNG');
    } catch {
      setAppNotice(systemSettings.language === 'ar' ? 'تعذر تصدير صورة المخطط' : 'Failed to export plan image');
      setTimeout(() => setAppNotice(null), 4000);
    }
  };

  const handleDeduplicateGallery = useCallback(() => {
    const { unique, removedCount } = deduplicateDailyPhotos(dailyPhotosRef.current);
    if (removedCount > 0) {
      dailyPhotosRef.current = unique;
      setDailyPhotos(unique);
      void idbSet(STORAGE_KEYS.DAILY_PHOTOS, unique);
      pushSnapshotToHistory({ dailyPhotos: unique });
      appendAuditLog('gallery', 'delete', `${removedCount} duplicates`, 'Removed duplicate photos via fingerprint');
      setAppNotice(
        systemSettings.language === 'ar'
          ? `✓ تم فحص البصمة الرقمية وإزالة ${removedCount} صورة مكررة من المعرض`
          : `✓ Removed ${removedCount} duplicate photos from gallery`
      );
    } else {
      setAppNotice(
        systemSettings.language === 'ar'
          ? '✓ معرض الصور نظيف تماماً — لا توجد صور مكررة'
          : '✓ Gallery has zero duplicate photos'
      );
    }
    setTimeout(() => setAppNotice(null), 4000);
    return removedCount;
  }, [appendAuditLog, pushSnapshotToHistory, systemSettings.language]);

  const isAr = systemSettings.language === 'ar';
  const snagObservations = React.useMemo(
    () => observations.filter((o) => o.targetModule !== 'photo_report'),
    [observations]
  );

  const openSnagCount = React.useMemo(
    () => snagObservations.filter((o) => o.status !== 'closed').length,
    [snagObservations]
  );

  return (
    <div
      className={`min-h-screen flex flex-col font-sans selection:bg-blue-600 selection:text-white transition-colors ${
        systemSettings.theme === 'dark'
          ? 'bg-[#090d16] text-slate-100'
          : systemSettings.theme === 'slate_navy'
          ? 'bg-[#f1f5f9] text-[#0f172a]'
          : 'bg-[#f4f6f9] text-[#0f172a]'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {systemSettings.customAiCss && sanitizeAiCss(systemSettings.customAiCss) && (
        <style id="gem-ai-live-css">{sanitizeAiCss(systemSettings.customAiCss)}</style>
      )}
      <OfflineIndicator
        language={systemSettings.language}
        isSyncing={isSyncing}
        syncProgress={syncProgress}
      />
      {/* Contractor Portal, Standalone Mobile App View OR Enterprise Desktop Workspace Shell */}
      {isContractorPortal ? (
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center text-slate-500 gap-2 text-xs font-medium">
              <Loader2 className="w-5 h-5 animate-spin text-[#D66926]" />
              <span>{isAr ? 'جاري فتح بوابة المقاول...' : 'Loading Contractor Portal...'}</span>
            </div>
          }
        >
          <ContractorPortalView
            observations={snagObservations}
            disciplines={disciplines}
            contractors={systemSettings.customContractors}
            language={systemSettings.language}
            onUpdateObservation={(updatedObs) => {
              const nowIso = new Date().toISOString();
              const opId = createClientOperationId('gem-contractor');
              const migrated = migrateObservationState(updatedObs);
              const existingPrev = observationsRef.current.find((o) => o.id === migrated.id);
              const baseRev = existingPrev?.baseRevision ?? existingPrev?.revision ?? migrated.baseRevision ?? 0;
              const stampedObs: Observation = {
                ...migrated,
                baseRevision: baseRev,
                updatedAt: nowIso,
                syncStatus: 'pending_sync',
                clientOperationId: opId,
                state: {
                  ...migrated.state!,
                  baseRevision: baseRev,
                  syncState: 'queued',
                  clientOperationId: opId,
                  localUpdatedAt: nowIso,
                },
              };
              const nextObs = observationsRef.current.map((o) =>
                o.id === stampedObs.id ? stampedObs : o
              );
              observationsRef.current = nextObs;
              setObservations(nextObs);
              void saveObservationImmediate(stampedObs, nextObs);
              void Promise.all([
                enqueuePendingSync({ observationId: stampedObs.id }),
                upsertSyncOperation({
                  id: opId,
                  clientOperationId: opId,
                  entityType: 'observation',
                  entityId: stampedObs.id,
                  operation: 'update',
                  baseRevision: baseRev,
                  payload: stampedObs as unknown as Record<string, unknown>,
                  createdAt: nowIso,
                  attempts: 0,
                  state: 'pending',
                }),
              ]).then(() => void refreshPendingSyncCount());
              appendAuditLog(
                'observations',
                'update',
                stampedObs.serialNumber,
                'Contractor submitted rectification update',
                stampedObs.id,
                { clientOperationId: opId }
              );
              void dispatchNotification({
                category: 'status_change',
                titleAr: `رد مقاول على ${updatedObs.serialNumber}`,
                titleEn: `Contractor response: ${updatedObs.serialNumber}`,
                bodyAr: updatedObs.contractorResponse || updatedObs.title,
                bodyEn: updatedObs.contractorResponse || updatedObs.title,
                targetId: updatedObs.id,
                targetTab: 'table',
                language: systemSettings.language,
              });
              toast.success(
                isAr ? 'تم إرسال رد المقاول وصور التلافي بنجاح' : 'Contractor update submitted'
              );
            }}
            onExit={() => setIsContractorPortal(false)}
          />
        </Suspense>
      ) : isStandaloneMobile ? (
        <div className={isPrintingMasterDoc ? 'no-print' : ''}>
          <ErrorBoundary language={systemSettings.language}>
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center bg-[#090d16] text-blue-400 gap-2 text-xs font-medium">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{isAr ? 'جاري تشغيل تطبيق الموقع...' : 'Loading Mobile App...'}</span>
                </div>
              }
            >
              <MobileFieldView
                project={project}
                disciplines={disciplines}
                observations={observations}
                dailyPhotos={dailyPhotos}
                systemSettings={systemSettings}
                cloudUser={cloudUser}
                isSyncing={isSyncing}
                syncProgress={syncProgress}
                isOnline={isOnline}
                pendingSyncCount={pendingSyncCount}
                syncConflictsCount={syncConflicts.length}
                lastSyncSummary={lastSyncSummary}
                syncError={syncError}
                authDomainError={authDomainError}
                standaloneMode={true}
                onOpenConflictResolver={() => setIsConflictModalOpen(true)}
                onSwitchToDesktop={() => {
                  setIsStandaloneMobile(false);
                  setActiveTab('dashboard');
                }}
                onToggleLanguage={handleToggleLanguage}
                onSignInGoogle={() => handleOneClickSync('full')}
                onSignOutGoogle={handleSignOutGoogle}
                onTriggerSync={(pushAll) => handleTriggerCloudSync(pushAll === false ? 'delta' : 'full', cloudUser || undefined)}
                onSaveFieldCapture={handleSaveFieldCapture}
                onVerifyOrReopenObservation={handleVerifyOrReopenObservation}
                onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
                onOpenPlanView={() => {
                  setIsStandaloneMobile(false);
                  setActiveTab('plan');
                }}
                onMergeOfflineSync={handleMergeOfflineSync}
                onUpdateSystemSettings={setSystemSettings}
                onToggleAutoSync={handleToggleAutoSync}
                onAiBridgeCreateObservation={handleAiBridgeCreateObservation}
                onAiBridgeUpdateStatus={handleAiBridgeUpdateStatus}
                language={systemSettings.language}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : (
      <div className="flex flex-1 min-h-screen w-full">
        <WorkspaceSidebar
          project={project}
          activeTab={activeTab}
          setActiveTab={navigateTabSafe}
          language={systemSettings.language}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileDrawerOpen={mobileSidebarOpen}
          onCloseMobileDrawer={() => setMobileSidebarOpen(false)}
          counts={{
            openSnags: openSnagCount,
            pendingSync: pendingSyncCount,
            photos: dailyPhotos.length,
            pendingIrs: irMasters.filter((m) => m.latestResultCode === 'Pending' || m.latestResultCode === 'C').length,
          }}
          customLabels={systemSettings.customLabels}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <Header
            project={project}
            activeTab={activeTab}
            setActiveTab={navigateTabSafe}
            onOpenNewObservation={handleOpenNewObservation}
            onPrintActiveView={handlePrintActiveView}
            onOpenPrintModal={() => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                includeSignatures: false,
                colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? prev.colorCodedRows ?? false,
              }));
              setIsPrintModalOpen(true);
            }}
            onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
            onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
            onOpenToolbarCustomizer={() => setIsToolbarCustomizerOpen(true)}
            onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
            onOpenRecycleBin={() => setIsRecycleBinOpen(true)}
            onOpenAuditTrail={() => setIsAuditTrailOpen(true)}
            onOpenShortcutsHelp={() => setIsShortcutsHelpOpen(true)}
            recycleBinCount={recycleBin.length}
            cloudUserEmail={cloudUser?.email || null}
            userName={systemSettings.userName}
            isOnline={isOnline}
            autoSyncEnabled={autoSyncEnabled}
            onToggleAutoSync={handleToggleAutoSync}
            pendingSyncCount={pendingSyncCount}
            isSyncing={isSyncing}
            syncProgress={syncProgress}
            lastSavedTime={lastSavedTime}
            hasUnsavedChanges={hasUnsavedChanges}
            notifications={notifications}
            unreadNotificationCount={notifications.filter((n) => !n.read).length}
            onMarkNotificationRead={(id) => {
              void markNotificationRead(id).then(setNotifications);
            }}
            onMarkAllNotificationsRead={() => {
              setNotifications(markAllNotificationsRead());
            }}
            onOpenNotificationTarget={(notif) => {
              void markNotificationRead(notif.id).then(setNotifications);
              if (notif.targetTab) navigateTabSafe(notif.targetTab);
              if (notif.targetId) {
                const match = observationsRef.current.find((o) => o.id === notif.targetId);
                if (match) setSelectedDetailObservation(match);
              }
            }}
            isClientMode={isClientMode}
            onToggleClientMode={() => {
              setIsClientMode((prev) => {
                const next = !prev;
                toast.info(
                  isAr
                    ? next
                      ? 'تم تفعيل وضع عرض العميل (للقراءة فقط)'
                      : 'تم الخروج من وضع عرض العميل'
                    : next
                    ? 'Client Read-Only view enabled'
                    : 'Exited Client Read-Only view'
                );
                return next;
              });
            }}
            onOpenContractorPortal={() => setIsContractorPortal(true)}
            onTriggerCloudSync={(mode) => void handleOneClickSync(mode || 'full')}
            onSignInGoogle={() => void handleOneClickSync('full')}
            onSignOutGoogle={handleSignOutGoogle}
            toolbarConfig={systemSettings?.toolbar || INITIAL_SYSTEM_SETTINGS.toolbar}
            language={systemSettings.language}
            onToggleLanguage={handleToggleLanguage}
            theme={systemSettings.theme}
            onToggleTheme={() =>
              setSystemSettings((prev) => ({
                ...prev,
                theme: prev.theme === 'dark' ? 'light' : 'dark',
              }))
            }
            sidebarCollapsed={sidebarCollapsed}
            canUndo={historyIndex >= 0}
            canRedo={historyIndex < diffHistory.length - 1}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onToggleMobileDrawer={() => setMobileSidebarOpen((o) => !o)}
            onToggleSidebarCollapse={() => setSidebarCollapsed((c) => !c)}
          />

          {/* Desktop Sync Error / Unauthorized Domain Recovery Bar */}
          {syncError && activeTab !== 'mobile_field' && (
            <div className="border-b px-4 sm:px-6 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 no-print bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <div className="min-w-0 space-y-0.5">
                  <div className="break-words">{syncError}</div>
                  {authDomainError?.isUnauthorizedDomain && authDomainError.hostname !== '127.0.0.1' && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300">
                      {isAr
                        ? `للحل الفوري: (1) انسخ «${authDomainError.hostname}» ← (2) افتح إعدادات Firebase ← Add domain ← الصقه واحفظ، ثم أعد المزامنة.`
                        : `Quick fix: (1) Copy "${authDomainError.hostname}" → (2) Open Firebase settings → Add domain → Save, then retry Sync.`}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {authDomainError?.isUnauthorizedDomain && authDomainError.hostname === '127.0.0.1' && (
                  <a
                    href={window.location.href.replace('://127.0.0.1', '://localhost')}
                    className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs no-underline"
                  >
                    {isAr ? 'فتح على localhost الآن' : 'Switch to localhost'}
                  </a>
                )}
                {authDomainError?.isUnauthorizedDomain && authDomainError.hostname !== '127.0.0.1' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(authDomainError.hostname);
                        setCopiedAuthHost(true);
                        setTimeout(() => setCopiedAuthHost(false), 2500);
                      }}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-rose-100 text-slate-900 border border-rose-300 font-medium text-xs cursor-pointer"
                    >
                      {copiedAuthHost
                        ? isAr
                          ? `تم النسخ (${authDomainError.hostname})`
                          : `Copied (${authDomainError.hostname})`
                        : isAr
                        ? `1. نسخ (${authDomainError.hostname})`
                        : `1. Copy (${authDomainError.hostname})`}
                    </button>
                    <a
                      href={authDomainError.authorizedDomainsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs no-underline"
                    >
                      {isAr ? '2. فتح إعدادات Firebase' : '2. Open Firebase Domains'}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleOneClickSync('full')}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs cursor-pointer"
                    >
                      {isAr ? 'إعادة المزامنة' : 'Retry Sync'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSyncError(null);
                    setAuthDomainError(null);
                  }}
                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <main
            id="gem-active-workspace-page"
            ref={activePageRef}
            className={`flex-1 flex flex-col min-w-0 w-full pb-16 lg:pb-0 ${isPrintingMasterDoc ? 'no-print' : ''}`}
          >
            <Suspense
              fallback={
                <div className="min-h-[50vh] flex items-center justify-center text-slate-500 gap-2 text-xs font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>{isAr ? 'جاري تحميل الوحدة...' : 'Loading module...'}</span>
                </div>
              }
            >
        {activeTab === 'mobile_field' && (
          <ErrorBoundary language={systemSettings.language}>
            <MobileFieldView
              project={project}
              disciplines={disciplines}
              observations={observations}
              dailyPhotos={dailyPhotos}
              systemSettings={systemSettings}
              cloudUser={cloudUser}
              isSyncing={isSyncing}
              syncProgress={syncProgress}
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              syncConflictsCount={syncConflicts.length}
              lastSyncSummary={lastSyncSummary}
              syncError={syncError}
              authDomainError={authDomainError}
              standaloneMode={false}
              onOpenConflictResolver={() => setIsConflictModalOpen(true)}
              onEnterStandaloneMobile={() => setIsStandaloneMobile(true)}
              onToggleLanguage={handleToggleLanguage}
              onSignInGoogle={() => handleOneClickSync('full')}
              onSignOutGoogle={handleSignOutGoogle}
              onTriggerSync={(pushAll) => handleTriggerCloudSync(pushAll === false ? 'delta' : 'full', cloudUser || undefined)}
              onSaveFieldCapture={handleSaveFieldCapture}
              onVerifyOrReopenObservation={handleVerifyOrReopenObservation}
              onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
              onOpenPlanView={() => setActiveTab('plan')}
              onMergeOfflineSync={handleMergeOfflineSync}
              onUpdateSystemSettings={setSystemSettings}
              onToggleAutoSync={handleToggleAutoSync}
              onAiBridgeCreateObservation={handleAiBridgeCreateObservation}
              onAiBridgeUpdateStatus={handleAiBridgeUpdateStatus}
              language={systemSettings.language}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            project={project}
            observations={snagObservations}
            disciplines={disciplines}
            irMasters={irMasters}
            planningActivities={planningActivities}
            onNavigateToTab={navigateTabSafe}
            onNavigateToPlan={() => navigateTabSafe('plan')}
            onNavigateToTable={(status, disc) => {
              setTableStatusFilter(status || 'all');
              setTableDisciplineFilter(disc || 'all');
              navigateTabSafe('table');
            }}
            onOpenNewObservation={handleOpenNewObservation}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onEditObservation={handleEditObservation}
            onQuickStatusChange={handleQuickStatusChange}
            onPrintSingle={handlePrintSingleNotice}
            onOpenPrintModal={(filter) => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'summary_report',
                orientation: 'portrait',
                selectedDisciplineId: filter?.disciplineId || 'all',
                selectedStatus: (filter?.status as PrintSettings['selectedStatus']) || 'all',
                onlyOverdue: filter?.status === 'overdue',
                includeSignatures: false,
                colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? false,
                columnVisibility: systemSettings.columnVisibility,
              }));
              setIsPrintModalOpen(true);
            }}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'plan' && (
          <InteractivePlanView
            project={project}
            observations={snagObservations}
            disciplines={disciplines}
            onAddObservationAtCoords={handleAddObservationAtCoords}
            onOpenNewObservation={handleOpenNewObservation}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onEditObservation={handleEditObservation}
            onUpdateObservation={handleSaveObservation}
            onDeleteObservation={handleDeleteObservation}
            onQuickStatusChange={handleQuickStatusChange}
            onOpenPrintModal={() => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'plan_sheet',
                orientation: 'landscape',
                includeSignatures: false,
              }));
              setIsPrintModalOpen(true);
            }}
            onBack={() => navigateTabSafe('dashboard')}
            initialPinStyle={systemSettings.pinStyle}
            onPinStyleChange={(partial) =>
              setSystemSettings((prev) => ({ ...prev, pinStyle: { ...prev.pinStyle, ...partial } }))
            }
            blueprintWidthMeters={systemSettings.cadDefaults?.blueprintWidthMeters}
            onCalibrateScale={(widthMeters) =>
              setSystemSettings((prev) => ({
                ...prev,
                cadDefaults: {
                  defaultShapeColor: prev.cadDefaults?.defaultShapeColor ?? '#dc2626',
                  defaultFillColor: prev.cadDefaults?.defaultFillColor ?? '#f59e0b',
                  defaultFillOpacity: prev.cadDefaults?.defaultFillOpacity ?? 0.22,
                  defaultStrokeWidth: prev.cadDefaults?.defaultStrokeWidth ?? 2.5,
                  showGridOverlay: prev.cadDefaults?.showGridOverlay ?? false,
                  showRulerLabels: prev.cadDefaults?.showRulerLabels ?? true,
                  blueprintWidthMeters: widthMeters,
                },
              }))
            }
            onUpdateBlueprintUrl={(dataUrl, drawingTitle, drawingNumber) => {
              setProject((prev) => ({
                ...prev,
                blueprintUrl: dataUrl,
                ...(drawingTitle ? { projectNameEn: drawingTitle } : {}),
                ...(drawingNumber ? { drawingNumber } : {}),
              }));
              appendAuditLog('plan', 'update', drawingNumber || project.drawingNumber, 'Loaded updated blueprint sheet');
            }}
            focusedObservationId={focusedPlanObsId}
            onClearFocusedObservation={() => setFocusedPlanObsId(null)}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'table' && (
          <ObservationsTableView
            project={project}
            observations={snagObservations}
            disciplines={disciplines}
            selectedDisciplineFilter={tableDisciplineFilter}
            selectedStatusFilter={tableStatusFilter}
            columnVisibility={systemSettings.columnVisibility}
            onColumnVisibilityChange={(cols) =>
              setSystemSettings((prev) => ({ ...prev, columnVisibility: cols }))
            }
            colorCodedRows={systemSettings.printDefaults?.colorCodedRows ?? false}
            onToggleColorCodedRows={(enabled) =>
              setSystemSettings((prev) => ({
                ...prev,
                printDefaults: { ...(prev.printDefaults || {}), colorCodedRows: enabled },
              }))
            }
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onEditObservation={handleEditObservation}
            onUpdateObservation={handleSaveObservation}
            onDuplicateObservation={handleDuplicateObservation}
            onDeleteObservation={handleDeleteObservation}
            onQuickStatusChange={handleQuickStatusChange}
            onLocateOnPlan={(obs) => {
              setFocusedPlanObsId(obs.id);
              navigateTabSafe('plan');
            }}
            availableContractors={systemSettings.customContractors}
            onOpenNewObservation={handleOpenNewObservation}
            onOpenPrintModal={(filter) => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'punch_list',
                orientation: 'landscape',
                selectedDisciplineId: filter?.disciplineId || 'all',
                selectedStatus: (filter?.status as PrintSettings['selectedStatus']) || 'all',
                onlyOverdue: filter?.status === 'overdue',
                includeSignatures: false,
                colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? false,
                columnVisibility: systemSettings.columnVisibility,
              }));
              setIsPrintModalOpen(true);
            }}
            onExportCSV={handleExportExcelV6}
            onExportJSON={handleExportJSON}
            onImportJSON={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = async (ev) => {
                try {
                  const data = JSON.parse(ev.target?.result as string);
                  await runPreBulkSafetySnapshot(`Pre-JSON Import (${file.name})`);
                  if (data.observations) {
                    setObservations(data.observations);
                    pushSnapshotToHistory({ observations: data.observations });
                  }
                  if (data.project) setProject(data.project);
                  appendAuditLog('backup', 'import', file.name, 'Imported JSON observations');
                } catch {
                  setAppNotice(isAr ? 'الملف غير صالح' : 'Invalid file format');
                  setTimeout(() => setAppNotice(null), 4000);
                }
              };
              reader.readAsText(file);
              e.target.value = '';
            }}
            onImportObservations={(imported) => {
              if (!imported || imported.length === 0) return;
              void runPreBulkSafetySnapshot(`Pre-Excel/CSV Import (${imported.length})`);
              const nowIso = new Date().toISOString();
              const stampedImported = imported.map((item) => {
                const opId = createClientOperationId('gem-import');
                const mig = migrateObservationState(item);
                return {
                  ...mig,
                  updatedAt: item.updatedAt || nowIso,
                  syncStatus: 'pending_sync' as const,
                  clientOperationId: opId,
                  state: {
                    ...mig.state!,
                    syncState: 'queued' as const,
                    clientOperationId: opId,
                    localUpdatedAt: nowIso,
                  },
                };
              });
              const nextObs = [...stampedImported, ...observationsRef.current];
              observationsRef.current = nextObs;
              setObservations(nextObs);
              pushSnapshotToHistory({ observations: nextObs, actionLabel: `Import ${imported.length}` });
              void idbSet(STORAGE_KEYS.OBSERVATIONS, nextObs);
              void enqueuePendingSync({
                observationIds: stampedImported.map((o) => o.id),
              }).then(() => void refreshPendingSyncCount());
              appendAuditLog(
                'observations',
                'import',
                `${imported.length} observations`,
                'Imported via Excel/CSV Wizard'
              );
            }}
            onOpenContractorPortal={() => setIsContractorPortal(true)}
            userRole={systemSettings.teamWorkspace?.role || 'consultant'}
            isClientMode={isClientMode}
            onOpenDisciplineManager={() => setActiveTab('settings')}
            customColumns={systemSettings.customColumns || []}
            onUpdateCustomColumns={(cols) =>
              setSystemSettings((prev) => ({ ...prev, customColumns: cols }))
            }
            columnLabelOverrides={systemSettings.columnLabelOverrides}
            onUpdateColumnLabelOverrides={(overrides) =>
              setSystemSettings((prev) => ({ ...prev, columnLabelOverrides: overrides }))
            }
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'gallery' && (
          <DailyPhotoGallery
            photos={dailyPhotos}
            observations={observations}
            onAddPhotos={(newItems) => {
              const nowIso = new Date().toISOString();
              const stamped = newItems.map((item) => {
                removeTombstone(item.id, 'daily_photo');
                return {
                  ...item,
                  updatedAt: item.updatedAt || nowIso,
                  syncStatus: 'pending_sync' as const,
                };
              });
              const updated = [...stamped, ...dailyPhotosRef.current];
              dailyPhotosRef.current = updated;
              setDailyPhotos(updated);
              void idbSet(STORAGE_KEYS.DAILY_PHOTOS, updated);
              pushSnapshotToHistory({ dailyPhotos: updated });
              appendAuditLog('gallery', 'create', `${newItems.length} photos`, 'Added to daily photo gallery');
              void enqueuePendingSync({
                dailyPhotoIds: stamped.map((p) => p.id),
              }).then(() => void refreshPendingSyncCount());
            }}
            onUpdatePhoto={(up) => {
              const nowIso = new Date().toISOString();
              const stamped: DailyPhoto = {
                ...up,
                updatedAt: nowIso,
                syncStatus: 'pending_sync',
              };
              const updated = dailyPhotosRef.current.map((p) => (p.id === stamped.id ? stamped : p));
              dailyPhotosRef.current = updated;
              setDailyPhotos(updated);
              void idbSet(STORAGE_KEYS.DAILY_PHOTOS, updated);
              pushSnapshotToHistory({ dailyPhotos: updated });
              void enqueuePendingSync({ dailyPhotoId: stamped.id }).then(() =>
                void refreshPendingSyncCount()
              );
            }}
            onDeletePhoto={handleDeleteDailyPhoto}
            onDeduplicatePhotos={handleDeduplicateGallery}
            disciplines={disciplines}
            project={project}
            language={systemSettings.language}
            onCreateSnagFromPhoto={handleCreateSnagFromDailyPhoto}
            onOpenLinkedObservation={(obs) => setSelectedDetailObservation(obs)}
            onBack={() => setActiveTab('dashboard')}
          />
        )}

        {activeTab === 'ir' && (
          <IRManagementView
            project={project}
            disciplines={disciplines}
            irMasters={irMasters}
            templates={irTemplates}
            resultMeanings={systemSettings.irResultMeanings || DEFAULT_IR_RESULT_MEANINGS}
            observations={observations}
            dailyPhotos={dailyPhotos}
            engineerName={systemSettings.userName || cloudUser?.email || 'Consultant Engineer (EHAF)'}
            onAddIR={(ir) => {
              setIrMasters((prev) => [ir, ...prev]);
              appendAuditLog('ir', 'create', ir.irReference, `Added IR: ${ir.workTitle}`, ir.id);
            }}
            onUpdateIR={(updatedIr, details) => {
              setIrMasters((prev) => prev.map((m) => (m.id === updatedIr.id ? updatedIr : m)));
              appendAuditLog('ir', 'update', updatedIr.irReference, details || `Updated IR: ${updatedIr.workTitle}`, updatedIr.id);
            }}
            onDeleteIR={(irId) => {
              const target = irMasters.find((m) => m.id === irId);
              if (!target) return;
              setIrMasters((prev) => prev.filter((m) => m.id !== irId));
              pushToRecycleBin('ir_master', target.id, target.irReference, target.workTitle, target);
              appendAuditLog('ir', 'delete', target.irReference, `Moved IR to Recycle Bin`, target.id);
            }}
            onUpdateTemplates={setIrTemplates}
            onNavigateToSettings={() => navigateTabSafe('settings')}
            onOpenObservation={(obs) => setSelectedDetailObservation(obs)}
            onBack={() => navigateTabSafe('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            project={project}
            observations={snagObservations}
            disciplines={disciplines}
            columnVisibility={systemSettings.columnVisibility}
            onColumnVisibilityChange={(cols) =>
              setSystemSettings((prev) => ({ ...prev, columnVisibility: cols }))
            }
            onTriggerPrint={(filter) => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'punch_list',
                orientation: 'landscape',
                selectedDisciplineId: filter?.disciplineId || 'all',
                selectedStatus: (filter?.status as PrintSettings['selectedStatus']) || 'all',
                dateFrom: filter?.dateFrom,
                dateTo: filter?.dateTo,
                onlyOverdue: filter?.status === 'overdue',
                colorCodedRows: systemSettings.printDefaults?.colorCodedRows ?? false,
                columnVisibility: systemSettings.columnVisibility,
              }));
              setIsPrintModalOpen(true);
            }}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onBack={() => navigateTabSafe('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'photo_reports' && (
          <PhotoReportStudio
            project={project}
            disciplines={disciplines}
            dailyPhotos={dailyPhotos}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'planning' && (
          <PlanningView
            project={project}
            activities={planningActivities}
            disciplines={disciplines}
            onAddActivity={(act) => {
              setPlanningActivities((prev) => [act, ...prev]);
              appendAuditLog('planning', 'create', act.code, `Added activity: ${act.nameAr}`, act.id);
            }}
            onUpdateActivity={(act) => {
              setPlanningActivities((prev) => prev.map((a) => (a.id === act.id ? act : a)));
              appendAuditLog('planning', 'update', act.code, `Updated activity: ${act.nameAr}`, act.id);
            }}
            onDeleteActivity={(actId) => {
              const target = planningActivities.find((a) => a.id === actId);
              if (!target) return;
              setPlanningActivities((prev) => prev.filter((a) => a.id !== actId));
              pushToRecycleBin('planning_activity', target.id, target.code, target.nameAr, target);
              appendAuditLog('planning', 'delete', target.code, `Moved activity to Recycle Bin`, target.id);
            }}
            onBulkImportActivities={(imported) => {
              void runPreBulkSafetySnapshot(`Pre-Planning Import (${imported.length})`);
              setPlanningActivities(imported);
              appendAuditLog('planning', 'import', `${imported.length} activities`, 'Imported schedule activities');
            }}
            onBack={() => navigateTabSafe('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'letters' && (
          <OfficialLettersView
            project={project}
            disciplines={disciplines}
            dailyPhotos={dailyPhotos}
            onBack={() => navigateTabSafe('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            project={project}
            onUpdateProject={setProject}
            disciplines={disciplines}
            onAddDiscipline={(d) => setDisciplines((prev) => [...prev, d])}
            onDeleteDiscipline={(id) => setDisciplines((prev) => prev.filter((d) => d.id !== id))}
            observations={observations}
            dailyPhotos={dailyPhotos}
            planningActivities={planningActivities}
            irMasters={irMasters}
            recycleBin={recycleBin}
            auditLogs={auditLogs}
            migrationStatus={migrationStatus}
            onRestoreAllData={(data, opts) => {
              if (!opts?.skipSafetySnapshot) {
                void runPreBulkSafetySnapshot('Pre-Restore Backup');
              }
              if (data.project) setProject(data.project);
              if (data.disciplines) setDisciplines(data.disciplines);
              if (data.observations) setObservations(data.observations);
              if (data.dailyPhotos) setDailyPhotos(data.dailyPhotos);
              if (data.recycleBin) setRecycleBin(data.recycleBin);
              if (data.planningActivities) setPlanningActivities(data.planningActivities);
              if (data.irMasters) setIrMasters(data.irMasters);
              if (data.systemSettings) {
                setSystemSettings({
                  ...data.systemSettings,
                  customLocations: mergeHydratedLocations(data.systemSettings.customLocations),
                });
              }
            }}
            systemSettings={systemSettings}
            onUpdateSystemSettings={setSystemSettings}
            onBatchTranslateProject={handleBatchTranslateProject}
            onLogAudit={(action, label, details) => appendAuditLog('settings', action, label, details)}
            onBack={() => setActiveTab('dashboard')}
            onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
            cloudUser={cloudUser}
            cloudUserEmail={cloudUser?.email || null}
            pendingSyncCount={pendingSyncCount}
            isSyncing={isSyncing}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
            onTriggerSync={(pushAll) => handleTriggerCloudSync(pushAll === false ? 'delta' : 'full', cloudUser || undefined)}
            onSyncWorkspaceNow={handleSyncWorkspaceNow}
            onMergeOfflineSync={handleMergeOfflineSync}
            onTeamMergedObservations={(merged) => {
              setObservations(merged);
              void idbSet(V6_STORE_KEYS.OBSERVATIONS, merged);
            }}
            onLoadSample50={handleLoadSample50Observations}
          />
        )}
        </Suspense>
          </main>

          {/* Lovable-Style 5-Tab Bottom Dock with Elevated Center Field Capture Button */}
          <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--surface)] lg:hidden no-print pb-safe">
            {[
              { id: 'dashboard' as AppTabId, ar: 'لوحة التحكم', en: 'Home', icon: <LayoutDashboard className="size-5" /> },
              { id: 'table' as AppTabId, ar: 'الملاحظات', en: 'Snags', icon: <CheckSquare className="size-5" /> },
              { id: 'mobile_field' as AppTabId, ar: 'الميدان', en: 'Field', icon: <Smartphone className="size-5" />, center: true },
              { id: 'plan' as AppTabId, ar: 'المخططات', en: 'Plans', icon: <MapIcon className="size-5" /> },
              { id: 'ir' as AppTabId, ar: 'الفحص', en: 'IRs', icon: <ClipboardCheck className="size-5" /> },
            ].map((nav) => {
              const isActive = activeTab === nav.id;
              if (nav.center) {
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => navigateTabSafe(nav.id)}
                    className="flex flex-col items-center gap-0.5 py-1.5 text-[10px] font-semibold text-[var(--gem-accent)]"
                  >
                    <span
                      className={`-mt-5 grid size-11 place-items-center rounded-full gem-accent-bg text-white shadow-lg ring-4 ring-[var(--surface)] ${
                        isActive ? 'ring-[var(--gem-accent-soft)]' : ''
                      }`}
                    >
                      {nav.icon}
                    </span>
                    <span className="truncate max-w-[68px]">{isAr ? nav.ar : nav.en}</span>
                  </button>
                );
              }
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => navigateTabSafe(nav.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                    isActive
                      ? 'text-[var(--gem-accent)] font-semibold'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {nav.icon}
                  <span className="truncate max-w-[68px]">{isAr ? nav.ar : nav.en}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
      )}

      {/* Inline Notice Toast */}
      {appNotice && (
        <div
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 text-white px-4 py-2 rounded-lg shadow-lg border flex items-center gap-3 text-xs font-medium no-print max-w-[92vw] ${
            appNotice.startsWith('✓') || appNotice.startsWith('✅')
              ? 'bg-slate-900 border-emerald-500/40'
              : 'bg-rose-900 border-rose-500/40'
          }`}
        >
          <span>{appNotice}</span>
          <button onClick={() => setAppNotice(null)} className="text-white/75 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3. Undo Deletion Toast */}
      {lastDeletedNotice && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-lg shadow-xl flex items-center gap-3 border border-slate-700 no-print">
          <span className="text-xs">
            {isAr ? `تم نقل "${lastDeletedNotice.title}" إلى سلة المحذوفات` : `Moved "${lastDeletedNotice.title}" to Recycle Bin`}
          </span>
          <button
            onClick={() => handleRestoreRecycleBinEntry(lastDeletedNotice.entryId)}
            className="px-2.5 py-1 gem-accent-bg text-white font-medium text-xs rounded-md flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'استعادة فورية' : 'Restore'}</span>
          </button>
          <button onClick={() => setLastDeletedNotice(null)} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5. Lazy Modals */}
      <Suspense fallback={null}>
        {isObservationModalOpen && (
          <ObservationModal
            isOpen={isObservationModalOpen}
            onClose={() => {
              setIsObservationModalOpen(false);
              setEditingObservation(null);
              setInitialPinCoords(null);
              setInitialShape(null);
            }}
            onSave={handleSaveObservation}
            disciplines={disciplines}
            allObservations={observations}
            editObservation={editingObservation}
            initialPinCoords={initialPinCoords}
            initialShape={initialShape}
            blueprintUrl={project.blueprintUrl}
            customSubDisciplines={systemSettings.customSubDisciplines}
            customLocations={systemSettings.customLocations}
            customContractors={systemSettings.customContractors}
            customColumns={systemSettings.customColumns || []}
            language={systemSettings.language}
          />
        )}

        {selectedDetailObservation && (
          <ObservationDetailModal
            isOpen={Boolean(selectedDetailObservation)}
            onClose={() => setSelectedDetailObservation(null)}
            observation={selectedDetailObservation}
            disciplines={disciplines}
            project={project}
            onEdit={handleEditObservation}
            onPrintSingle={handlePrintSingleNotice}
            onTransitionWorkState={handleTransitionObservationWorkState}
            onUpdateReviewStage={handleUpdateObservationReviewStage}
            onAddComment={handleAddObservationComment}
            userRole={systemSettings.teamWorkspace?.role || 'consultant'}
            currentUserName={systemSettings.userName || cloudUser?.email || undefined}
            language={systemSettings.language}
          />
        )}

        {isPrintModalOpen && (
          <PrintAndExportModal
            isOpen={isPrintModalOpen}
            onClose={() => setIsPrintModalOpen(false)}
            project={project}
            observations={observations}
            disciplines={disciplines}
            printSettings={printSettings}
            onUpdatePrintSettings={(settings) => {
              setPrintSettings((prev) => ({ ...prev, ...settings }));
              if (settings.columnVisibility) {
                setSystemSettings((prev) => ({ ...prev, columnVisibility: settings.columnVisibility! }));
              }
            }}
            onExecutePrint={handleExecutePrint}
            onExportCSV={handleExportExcelV6}
            onExportJSON={handleExportJSON}
            onExportPlanImage={handleExportPlanImage}
            singleObservation={singlePrintObservation}
            onClearSingleObservation={() => setSinglePrintObservation(null)}
            currentUserName={systemSettings.userName || cloudUser?.email || 'Lead Consultant Engineer'}
          />
        )}

        {isDownloadModalOpen && (
          <DownloadAppModal
            isOpen={isDownloadModalOpen}
            onClose={() => setIsDownloadModalOpen(false)}
            onExportPortablePackage={handleExportJSON}
            project={project}
            language={systemSettings.language}
          />
        )}

        {isAiDrawerOpen && (
          <AiAssistantDrawer
            isOpen={isAiDrawerOpen}
            onClose={() => {
              setIsAiDrawerOpen(false);
              setAiContextHint(null);
              setAiPrefillPrompt(null);
            }}
            language={systemSettings.language}
            activeTab={activeTab}
            contextSectionHint={aiContextHint}
            prefillPrompt={aiPrefillPrompt}
            theme={systemSettings.theme}
            accentColor={systemSettings.accentColor}
            preferredProvider={(systemSettings.preferredAiProvider as AiProviderId) || 'auto'}
            autoFailover={systemSettings.aiAutoFailover !== false}
            onChangeProviderPrefs={(provider, autoFailover) => {
              setSystemSettings((prev) => ({
                ...prev,
                preferredAiProvider: provider,
                aiAutoFailover: autoFailover,
              }));
            }}
            onExecuteAiActions={handleExecuteAiActions}
            observations={snagObservations}
            disciplines={disciplines}
            project={project}
            customColumns={systemSettings.customColumns || []}
            onCreateObservationFromAi={(draft) => {
              const targetDisc =
                disciplines.find((d) => d.code.toUpperCase() === draft.disciplineCode.toUpperCase()) ||
                disciplines[0];
              const serialNumber = generateNextSerial(targetDisc?.code || 'ARC', observationsRef.current);
              const nowIso = new Date().toISOString();
              handleAiBridgeCreateObservation({
                id: `obs-${createUuid()}`,
                serialNumber,
                disciplineId: targetDisc?.id || 'arch',
                subDiscipline: draft.subDiscipline,
                targetModule: draft.targetModule || 'snaglist',
                title: draft.title,
                description: draft.description,
                locationZone: draft.locationZone || 'Piazza',
                drawingReference: project.drawingNumber,
                pin: { x: 50, y: 50 },
                status: 'open',
                photos: draft.photoUrl
                  ? [
                      {
                        id: `ph-ai-${Date.now()}`,
                        originalUrl: draft.photoUrl,
                        stage: 'before',
                        uploadedAt: nowIso,
                      },
                    ]
                  : [],
                createdAt: nowIso.slice(0, 10),
                updatedAt: nowIso,
                sourceDevice: 'desktop_pc',
              });
            }}
            onSortAndCategorizeAll={async () => {
              const lines = snagObservations
                .slice(0, 35)
                .map((o) => `${o.serialNumber} [${o.locationZone} | ${o.status}]: ${o.title} — ${o.description}`)
                .join('\n');
              const resp = await authorizedFetch('/api/gemini/assist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'sort_and_organize',
                  provider: systemSettings.preferredAiProvider || 'auto',
                  autoFailover: systemSettings.aiAutoFailover !== false,
                  text: lines || project.projectNameAr,
                  context: { total: snagObservations.length, project: project.projectNameEn },
                }),
              });
              const data = await resp.json();
              if (!data?.result) return null;
              try {
                const parsed = JSON.parse(String(data.result).replace(/```json|```/gi, '').trim());
                const out: string[] = [];
                if (parsed.overview) out.push(parsed.overview);
                if (Array.isArray(parsed.groups)) {
                  for (const g of parsed.groups) {
                    out.push(`\n▪ ${g.title}:`);
                    if (Array.isArray(g.bullets)) {
                      for (const b of g.bullets) out.push(`  • ${b}`);
                    }
                  }
                }
                return out.join('\n') || String(data.result);
              } catch {
                return String(data.result);
              }
            }}
          />
        )}

        {isToolbarCustomizerOpen && (
          <ToolbarCustomizerModal
            isOpen={isToolbarCustomizerOpen}
            onClose={() => setIsToolbarCustomizerOpen(false)}
            config={systemSettings?.toolbar || INITIAL_SYSTEM_SETTINGS.toolbar}
            onUpdateConfig={(newConfig) => setSystemSettings((prev) => ({ ...prev, toolbar: newConfig }))}
            language={systemSettings.language}
          />
        )}

        {isRecycleBinOpen && (
          <RecycleBinModal
            isOpen={isRecycleBinOpen}
            onClose={() => setIsRecycleBinOpen(false)}
            entries={recycleBin}
            onRestore={handleRestoreRecycleBinEntry}
            onPermanentDelete={(entryId) => {
              setRecycleBin((prev) => prev.filter((r) => r.id !== entryId));
              appendAuditLog('recycle_bin', 'delete', entryId, 'Permanently deleted item');
            }}
            onEmptyTrash={() => {
              setRecycleBin([]);
              appendAuditLog('recycle_bin', 'delete', 'Recycle Bin', 'Emptied all deleted records');
            }}
            language={systemSettings.language}
          />
        )}

        {isAuditTrailOpen && (
          <AuditTrailModal
            isOpen={isAuditTrailOpen}
            onClose={() => setIsAuditTrailOpen(false)}
            logs={auditLogs}
            language={systemSettings.language}
          />
        )}

        {isGlobalSearchOpen && (
          <GlobalSearchModal
            isOpen={isGlobalSearchOpen}
            onClose={() => setIsGlobalSearchOpen(false)}
            observations={observations}
            disciplines={disciplines}
            dailyPhotos={dailyPhotos}
            recycleBin={recycleBin}
            irMasters={irMasters}
            planningActivities={planningActivities}
            onNavigateTab={navigateTabSafe}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onOpenRecycleBin={() => setIsRecycleBinOpen(true)}
            language={systemSettings.language}
          />
        )}

        {isConflictModalOpen && syncConflicts.length > 0 && (
          <ConflictResolverModal
            isOpen={isConflictModalOpen}
            conflicts={syncConflicts}
            disciplines={disciplines}
            isAr={isAr}
            onResolve={handleResolveSyncConflict}
            onClose={() => setIsConflictModalOpen(false)}
          />
        )}

        <ConfirmDialog
          isOpen={isSignOutConfirmOpen}
          isAr={isAr}
          tone="warning"
          title={isAr ? 'تأكيد تسجيل الخروج مع وجود عمليات معلقة' : 'Sign Out With Pending Sync Operations'}
          message={
            isAr
              ? `يوجد ${pendingSyncCount} عملية غير مرفوعة على السحابة. ستظل مسوداتك وطابور المزامنة محفوظة محلياً على هذا الجهاز ولن يتم حذفها.`
              : `There are ${pendingSyncCount} pending local operation(s) not yet synced. Your local drafts and sync queue will stay preserved on this device.`
          }
          confirmLabel={isAr ? 'تسجيل الخروج والاحتفاظ بالطابور محلياً' : 'Sign Out & Keep Local Queue'}
          onConfirm={() => void executeSignOutGoogle()}
          onCancel={() => setIsSignOutConfirmOpen(false)}
        />

        {/* 6. Official Printable Master Sheet */}
        {isPrintingMasterDoc && (
          <PrintableDocument
            project={project}
            observations={observations}
            disciplines={disciplines}
            printSettings={printSettings}
            singleObservation={singlePrintObservation}
          />
        )}
      </Suspense>

      <ShortcutsHelpModal
        open={isShortcutsHelpOpen}
        onClose={() => setIsShortcutsHelpOpen(false)}
        language={systemSettings.language}
      />
    </div>
  );
}
