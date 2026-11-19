import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Undo2, X } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { MobileFieldView } from './components/MobileFieldView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InteractivePlanView } from './components/InteractivePlanView';
import { ObservationsTableView } from './components/ObservationsTableView';
import { PlanningView } from './components/PlanningView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { OfficialProgressReportView } from './components/OfficialProgressReportView';
import { DailyPhotoGallery } from './components/DailyPhotoGallery';
import { OfficialLettersView } from './components/OfficialLettersView';
import { IRManagementView } from './components/IRManagementView';
import { WhatsAppIntakeView } from './components/WhatsAppIntakeView';
import { ObservationModal } from './components/ObservationModal';
import { ObservationDetailModal } from './components/ObservationDetailModal';
import { PrintAndExportModal } from './components/PrintAndExportModal';
import { PrintableDocument } from './components/PrintableDocument';
import { DownloadAppModal } from './components/DownloadAppModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { ToolbarCustomizerModal } from './components/ToolbarCustomizerModal';
import { RecycleBinModal } from './components/RecycleBinModal';
import { AuditTrailModal } from './components/AuditTrailModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';

import {
  AppTabId,
  AuditAction,
  AuditLogEntry,
  AuditModule,
  DailyPhoto,
  Discipline,
  IRMaster,
  IRTemplate,
  Observation,
  ObservationStatus,
  PinAnnotationShape,
  PlanningActivity,
  PrintSettings,
  ProjectMetadata,
  RecycleBinEntityType,
  RecycleBinEntry,
  SystemSettings,
  WhatsAppPendingItem,
} from './types';
import {
  INITIAL_DISCIPLINES,
  INITIAL_OBSERVATIONS,
  INITIAL_PLANNING_ACTIVITIES,
  INITIAL_PROJECT,
  INITIAL_SYSTEM_SETTINGS,
} from './data/initialData';
import {
  DEFAULT_IR_RESULT_MEANINGS,
  DEFAULT_IR_TEMPLATE,
  INITIAL_IR_MASTERS,
} from './data/irInitialData';
import {
  exportPlanWithPins,
  exportToJSON,
  generateNextSerial,
  STORAGE_KEYS,
} from './utils/helpers';
import { compressImage } from './utils/imageCompressor';
import { exportObservationsXlsx } from './utils/excelExportV6';
import {
  idbGet,
  idbSet,
  MigrationStatus,
  runSafeMigrationIfNeeded,
  V6_STORE_KEYS,
} from './utils/storageEngine';
import { auth, signInWithGooglePopup, signOutUser } from './firebase';
import {
  enqueuePendingSync,
  loadPendingSyncQueue,
  subscribeRemoteObservationsCount,
  syncAllWithCloud,
  type SyncResultSummary,
} from './utils/cloudSync';

const INITIAL_DAILY_PHOTOS: DailyPhoto[] = [
  {
    id: 'ph-demo-1',
    url: '/assets/aistudio/______e3f46fda.jfif',
    date: '2026-11-10',
    time: '09:30',
    zone: 'Piazza - Main Plaza',
    caption: 'معاينة مناسيب تركيب رخام التيراس الخارجي والعراميس',
    material: 'Triesta Marble',
    workCategory: 'Hardscape & Paving',
    source: 'site_camera',
    keywords: ['marble', 'piazza', 'levels'],
    linkedIrReference: 'IR-025',
  },
  {
    id: 'ph-demo-2',
    url: '/assets/aistudio/report_photos/photo_9.jpg',
    date: '2026-11-09',
    time: '14:15',
    zone: 'Atrium Glass Wall',
    caption: 'فحص مسارات كابلات الإنارة الديكورية أسفل الجدار الزجاجي',
    workCategory: 'Decorative Lighting',
    source: 'site_camera',
    keywords: ['lighting', 'electrical', 'atrium'],
    linkedIrReference: 'IR-026',
  },
];

interface HistorySnapshot {
  observations: Observation[];
  planningActivities: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  irMasters: IRMaster[];
  whatsappQueue: WhatsAppPendingItem[];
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
  // 1. Synchronous Initial Hydration + Safe Async IndexedDB Upgrade Hydration
  const [project, setProject] = useState<ProjectMetadata>(() => {
    const parsed = readLocalJson<Partial<ProjectMetadata> | null>(STORAGE_KEYS.PROJECT, null);
    return parsed
      ? {
          ...INITIAL_PROJECT,
          ...parsed,
          logoUrl: '/assets/aistudio/gem_official_logo.jpg',
        }
      : INITIAL_PROJECT;
  });

  const [disciplines, setDisciplines] = useState<Discipline[]>(() =>
    readLocalJson<Discipline[]>(STORAGE_KEYS.DISCIPLINES, INITIAL_DISCIPLINES)
  );

  const [observations, setObservations] = useState<Observation[]>(() =>
    readLocalJson<Observation[]>(STORAGE_KEYS.OBSERVATIONS, INITIAL_OBSERVATIONS)
  );

  const [planningActivities, setPlanningActivities] = useState<PlanningActivity[]>(() => {
    const parsed = readLocalJson<PlanningActivity[] | null>(STORAGE_KEYS.PLANNING, null);
    return Array.isArray(parsed) && parsed.length >= 20 ? parsed : INITIAL_PLANNING_ACTIVITIES;
  });

  const [dailyPhotos, setDailyPhotos] = useState<DailyPhoto[]>(() =>
    readLocalJson<DailyPhoto[]>(STORAGE_KEYS.DAILY_PHOTOS, INITIAL_DAILY_PHOTOS)
  );

  const [irMasters, setIrMasters] = useState<IRMaster[]>(() =>
    readLocalJson<IRMaster[]>(V6_STORE_KEYS.IR_MASTERS, INITIAL_IR_MASTERS)
  );

  const [irTemplates, setIrTemplates] = useState<IRTemplate[]>(() =>
    readLocalJson<IRTemplate[]>(V6_STORE_KEYS.IR_TEMPLATES, [DEFAULT_IR_TEMPLATE])
  );

  const [whatsappQueue, setWhatsappQueue] = useState<WhatsAppPendingItem[]>(() =>
    readLocalJson<WhatsAppPendingItem[]>(V6_STORE_KEYS.WHATSAPP_QUEUE, [])
  );

  const [recycleBin, setRecycleBin] = useState<RecycleBinEntry[]>(() =>
    readLocalJson<RecycleBinEntry[]>(V6_STORE_KEYS.RECYCLE_BIN, [])
  );

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    readLocalJson<AuditLogEntry[]>(V6_STORE_KEYS.AUDIT_LOGS, [])
  );

  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const parsed = readLocalJson<Partial<SystemSettings> | null>(STORAGE_KEYS.SETTINGS, null);
    if (!parsed) return INITIAL_SYSTEM_SETTINGS;
    return {
      ...INITIAL_SYSTEM_SETTINGS,
      ...parsed,
      toolbar: { ...INITIAL_SYSTEM_SETTINGS.toolbar, ...(parsed.toolbar || {}) },
      pinStyle: { ...INITIAL_SYSTEM_SETTINGS.pinStyle, ...(parsed.pinStyle || {}) },
      columnVisibility: { ...INITIAL_SYSTEM_SETTINGS.columnVisibility, ...(parsed.columnVisibility || {}) },
      irResultMeanings:
        parsed.irResultMeanings && parsed.irResultMeanings.length === 4
          ? parsed.irResultMeanings
          : DEFAULT_IR_RESULT_MEANINGS,
    };
  });

  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus | null>(null);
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
        idbPlan,
        idbPhotos,
        idbIrs,
        idbTpls,
        idbWa,
        idbTrash,
        idbAudit,
        idbSettings,
      ] = await Promise.all([
        idbGet<ProjectMetadata>(STORAGE_KEYS.PROJECT),
        idbGet<Discipline[]>(STORAGE_KEYS.DISCIPLINES),
        idbGet<Observation[]>(STORAGE_KEYS.OBSERVATIONS),
        idbGet<PlanningActivity[]>(STORAGE_KEYS.PLANNING),
        idbGet<DailyPhoto[]>(STORAGE_KEYS.DAILY_PHOTOS),
        idbGet<IRMaster[]>(V6_STORE_KEYS.IR_MASTERS),
        idbGet<IRTemplate[]>(V6_STORE_KEYS.IR_TEMPLATES),
        idbGet<WhatsAppPendingItem[]>(V6_STORE_KEYS.WHATSAPP_QUEUE),
        idbGet<RecycleBinEntry[]>(V6_STORE_KEYS.RECYCLE_BIN),
        idbGet<AuditLogEntry[]>(V6_STORE_KEYS.AUDIT_LOGS),
        idbGet<SystemSettings>(STORAGE_KEYS.SETTINGS),
      ]);

      if (!mounted) return;
      if (idbProj) setProject((p) => ({ ...p, ...idbProj, logoUrl: '/assets/aistudio/gem_official_logo.jpg' }));
      if (Array.isArray(idbDisc) && idbDisc.length > 0) setDisciplines(idbDisc);
      if (Array.isArray(idbObs) && idbObs.length > 0) setObservations(idbObs);
      if (Array.isArray(idbPlan) && idbPlan.length > 0) setPlanningActivities(idbPlan);
      if (Array.isArray(idbPhotos)) setDailyPhotos(idbPhotos);
      if (Array.isArray(idbIrs) && idbIrs.length > 0) setIrMasters(idbIrs);
      if (Array.isArray(idbTpls) && idbTpls.length > 0) setIrTemplates(idbTpls);
      if (Array.isArray(idbWa)) setWhatsappQueue(idbWa);
      if (Array.isArray(idbTrash)) setRecycleBin(idbTrash);
      if (Array.isArray(idbAudit)) setAuditLogs(idbAudit);
      if (idbSettings) {
        setSystemSettings((prev) => ({
          ...prev,
          ...idbSettings,
          toolbar: { ...prev.toolbar, ...(idbSettings.toolbar || {}) },
          pinStyle: { ...prev.pinStyle, ...(idbSettings.pinStyle || {}) },
          columnVisibility: { ...prev.columnVisibility, ...(idbSettings.columnVisibility || {}) },
        }));
      }
      idbHydratedRef.current = true;
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Audit Trail Logger
  const appendAuditLog = useCallback(
    (module: AuditModule, action: AuditAction, targetLabel: string, details?: string, targetId?: string) => {
      const entry: AuditLogEntry = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        module,
        action,
        targetId,
        targetLabel,
        details,
        user: systemSettings.userName || 'Lead Consultant Engineer',
      };
      setAuditLogs((prev) => [entry, ...prev].slice(0, 500));
    },
    [systemSettings.userName]
  );

  // Universal Undo / Redo Snapshot Stack (Tracks core collections cleanly)
  const [historyStack, setHistoryStack] = useState<HistorySnapshot[]>(() => [
    {
      observations,
      planningActivities,
      dailyPhotos,
      irMasters,
      whatsappQueue,
    },
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [lastDeletedNotice, setLastDeletedNotice] = useState<{ title: string; entryId: string } | null>(null);

  const pushSnapshotToHistory = useCallback(
    (partial: Partial<HistorySnapshot>) => {
      const nextSnap: HistorySnapshot = {
        observations: partial.observations ?? observations,
        planningActivities: partial.planningActivities ?? planningActivities,
        dailyPhotos: partial.dailyPhotos ?? dailyPhotos,
        irMasters: partial.irMasters ?? irMasters,
        whatsappQueue: partial.whatsappQueue ?? whatsappQueue,
      };
      setHistoryStack((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, nextSnap].slice(-40);
      });
      setHistoryIndex((prev) => Math.min(prev + 1, 39));
    },
    [observations, planningActivities, dailyPhotos, irMasters, whatsappQueue, historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const idx = historyIndex - 1;
      const snap = historyStack[idx];
      if (snap) {
        setHistoryIndex(idx);
        setObservations(snap.observations);
        setPlanningActivities(snap.planningActivities);
        setDailyPhotos(snap.dailyPhotos);
        setIrMasters(snap.irMasters);
        setWhatsappQueue(snap.whatsappQueue);
      }
    }
  }, [historyIndex, historyStack]);

  const handleRedo = useCallback(() => {
    if (historyIndex < historyStack.length - 1) {
      const idx = historyIndex + 1;
      const snap = historyStack[idx];
      if (snap) {
        setHistoryIndex(idx);
        setObservations(snap.observations);
        setPlanningActivities(snap.planningActivities);
        setDailyPhotos(snap.dailyPhotos);
        setIrMasters(snap.irMasters);
        setWhatsappQueue(snap.whatsappQueue);
      }
    }
  }, [historyIndex, historyStack]);

  // Active Navigation & Standalone Mobile Mode State
  const [isStandaloneMobile, setIsStandaloneMobile] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get('mode');
      if (modeParam === 'mobile') return true;
      if (modeParam === 'desktop') return false;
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

  // Firebase Auth + Cloud Sync State
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncResultSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const observationsRef = useRef(observations);
  observationsRef.current = observations;
  const dailyPhotosRef = useRef(dailyPhotos);
  dailyPhotosRef.current = dailyPhotos;
  const isSyncingRef = useRef(isSyncing);
  isSyncingRef.current = isSyncing;
  const [tableDisciplineFilter, setTableDisciplineFilter] = useState<string>('all');
  const [tableStatusFilter, setTableStatusFilter] = useState<string>('all');
  const [appNotice, setAppNotice] = useState<string | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<string>('Just now');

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
  const [isToolbarCustomizerOpen, setIsToolbarCustomizerOpen] = useState(false);
  const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);
  const [isAuditTrailOpen, setIsAuditTrailOpen] = useState(false);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

  // Global Keyboard Shortcuts: Ctrl+Z Undo, Ctrl+Y Redo, Ctrl+K Global Search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  // Print Settings State
  const [printSettings, setPrintSettings] = useState<PrintSettings>({
    reportType: 'punch_list',
    paperSize: 'a4',
    orientation: 'landscape',
    language: systemSettings.language || 'ar',
    includePhotos: true,
    includeComments: true,
    includeSignatures: false,
    includeDrawingRef: true,
    includeQrCode: true,
    includeLogos: true,
    includeMetadata: true,
    includeSummaryStats: true,
    includePageNumbers: true,
    selectedDisciplineId: 'all',
    selectedStatus: 'all',
    columnVisibility: systemSettings.columnVisibility,
  });

  // Flush state cleanly to both IndexedDB (primary) and lightweight localStorage mirrors
  const flushStateToStorage = useCallback(() => {
    void Promise.all([
      idbSet(STORAGE_KEYS.PROJECT, project),
      idbSet(STORAGE_KEYS.DISCIPLINES, disciplines),
      idbSet(STORAGE_KEYS.OBSERVATIONS, observations),
      idbSet(STORAGE_KEYS.PLANNING, planningActivities),
      idbSet(STORAGE_KEYS.DAILY_PHOTOS, dailyPhotos),
      idbSet(V6_STORE_KEYS.IR_MASTERS, irMasters),
      idbSet(V6_STORE_KEYS.IR_TEMPLATES, irTemplates),
      idbSet(V6_STORE_KEYS.WHATSAPP_QUEUE, whatsappQueue),
      idbSet(V6_STORE_KEYS.RECYCLE_BIN, recycleBin),
      idbSet(V6_STORE_KEYS.AUDIT_LOGS, auditLogs),
      idbSet(STORAGE_KEYS.SETTINGS, systemSettings),
    ]);

    try {
      localStorage.setItem(STORAGE_KEYS.PROJECT, JSON.stringify(project));
      localStorage.setItem(STORAGE_KEYS.DISCIPLINES, JSON.stringify(disciplines));
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(systemSettings));
      localStorage.setItem(STORAGE_KEYS.PLANNING, JSON.stringify(planningActivities));
    } catch {
      // IndexedDB holds large image/record stores seamlessly even if localStorage quota fills
    }
  }, [
    project,
    disciplines,
    observations,
    planningActivities,
    dailyPhotos,
    irMasters,
    irTemplates,
    whatsappQueue,
    recycleBin,
    auditLogs,
    systemSettings,
  ]);

  useEffect(() => {
    flushStateToStorage();
    setLastSavedTime(new Date().toLocaleTimeString(systemSettings.language === 'ar' ? 'ar-EG' : 'en-US'));
  }, [flushStateToStorage, systemSettings.language]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushStateToStorage();
    };
    window.addEventListener('beforeunload', flushStateToStorage);
    window.addEventListener('pagehide', flushStateToStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushStateToStorage);
      window.removeEventListener('pagehide', flushStateToStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushStateToStorage]);

  // Background auto-watch for PC/Desktop Downloads folder so WhatsApp Web downloads land in Gallery from any tab
  useEffect(() => {
    let active = true;
    let busy = false;
    let firstPass = true;
    const SYNC_KEY = 'gem_wa_synced_files_v2';

    const scanDownloads = async () => {
      if (!active || busy) return;
      busy = true;
      try {
        const res = await fetch('/api/whatsapp/local-downloads', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.available || !Array.isArray(data.files)) return;

        let syncedList: string[] = [];
        try {
          syncedList = JSON.parse(localStorage.getItem(SYNC_KEY) || '[]');
        } catch {
          syncedList = [];
        }
        const synced = new Set<string>(Array.isArray(syncedList) ? syncedList : []);
        const cutoffMs = Date.now() - 120 * 1000;
        const freshImages: Array<{ name: string; size: number; mimeType: string }> = [];

        for (const f of data.files) {
          if (f.kind !== 'image') continue;
          const sig = `local|${f.name}|${f.size}`;
          if (synced.has(sig)) continue;
          if (firstPass && f.mtimeMs < cutoffMs) {
            synced.add(sig);
            continue;
          }
          freshImages.push(f);
        }
        firstPass = false;

        if (freshImages.length === 0) {
          try {
            localStorage.setItem(SYNC_KEY, JSON.stringify(Array.from(synced).slice(-800)));
          } catch {}
          return;
        }

        const addedPhotos: DailyPhoto[] = [];
        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        const time = now.toTimeString().slice(0, 5);

        for (let i = 0; i < Math.min(freshImages.length, 10); i++) {
          const meta = freshImages[i];
          try {
            const fRes = await fetch(
              `/api/whatsapp/local-download-file?name=${encodeURIComponent(meta.name)}`,
              { cache: 'no-store' }
            );
            if (!fRes.ok) continue;
            const fJson = await fRes.json();
            if (!fJson?.dataUrl) continue;
            const compressed = await compressImage(fJson.dataUrl, 1280, 1280, 0.84);
            const cleanCaption = meta.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
            addedPhotos.push({
              id: `ph-wa-bg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
              url: compressed || fJson.dataUrl,
              date: today,
              time,
              zone: 'Piazza',
              disciplineId: 'arch',
              caption: cleanCaption || 'صورة واردة من WhatsApp Web',
              source: 'whatsapp',
              keywords: ['whatsapp', 'auto-sync'],
            });
            synced.add(`local|${meta.name}|${meta.size}`);
          } catch {
            // skip individual unreadable download
          }
        }

        try {
          localStorage.setItem(SYNC_KEY, JSON.stringify(Array.from(synced).slice(-800)));
        } catch {}

        if (active && addedPhotos.length > 0) {
          setDailyPhotos((prev) => [...addedPhotos, ...prev]);
          setAppNotice(
            systemSettings.language === 'ar'
              ? `✅ تم استقبال ${addedPhotos.length} صورة من تنزيلات WhatsApp Web وحفظها تلقائياً في معرض الصور`
              : `✅ Auto-imported ${addedPhotos.length} WhatsApp Web photos directly into Daily Gallery`
          );
          setTimeout(() => setAppNotice(null), 5000);
        }
      } catch {
        // Silent when running in hosted cloud mode
      } finally {
        busy = false;
      }
    };

    void scanDownloads();
    const timer = setInterval(scanDownloads, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [systemSettings.language]);

  const refreshPendingSyncCount = useCallback(async () => {
    const q = await loadPendingSyncQueue();
    setPendingSyncCount(
      q.observationIds.length + q.dailyPhotoIds.length + q.deletedObservationIds.length
    );
  }, []);

  const handleTriggerCloudSync = useCallback(
    async (pushAllUserItems = false, targetUser?: User | null) => {
      const userToUse = targetUser || cloudUser;
      if (!userToUse || !navigator.onLine || isSyncingRef.current) return;
      setIsSyncing(true);
      isSyncingRef.current = true;
      setSyncError(null);
      try {
        const res = await syncAllWithCloud(
          userToUse,
          observationsRef.current,
          dailyPhotosRef.current,
          pushAllUserItems
        );
        setObservations(res.mergedObservations);
        setDailyPhotos(res.mergedDailyPhotos);
        setLastSyncSummary(res);
        await refreshPendingSyncCount();
        if (res.pulledObservations > 0 || res.pulledPhotos > 0) {
          setAppNotice(
            systemSettings.language === 'ar'
              ? `تمت المزامنة: تم استلام ${res.pulledObservations} ملاحظة و${res.pulledPhotos} صورة من الموبايل/السحابة`
              : `Cloud Sync: received ${res.pulledObservations} observations & ${res.pulledPhotos} photos`
          );
          setTimeout(() => setAppNotice(null), 5000);
        }
      } catch (err: any) {
        let msg = err?.message || 'Cloud sync failed';
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) msg = parsed.error;
        } catch {
          // keep msg
        }
        setSyncError(msg);
      } finally {
        setIsSyncing(false);
        isSyncingRef.current = false;
      }
    },
    [cloudUser, refreshPendingSyncCount, systemSettings.language]
  );

  const handleSignInGoogle = useCallback(async () => {
    setSyncError(null);
    try {
      const u = await signInWithGooglePopup();
      setCloudUser(u);
      await handleTriggerCloudSync(false, u);
    } catch (err: any) {
      setSyncError(err?.message || 'Google sign-in failed');
    }
  }, [handleTriggerCloudSync]);

  const handleSignOutGoogle = useCallback(async () => {
    await signOutUser();
    setCloudUser(null);
    setLastSyncSummary(null);
  }, []);

  // Network online/offline listeners + Firebase Auth observer + live Mobile->PC count watcher
  useEffect(() => {
    void refreshPendingSyncCount();
    const goOnline = () => {
      setIsOnline(true);
      if (auth.currentUser) {
        void handleTriggerCloudSync(false, auth.currentUser);
      }
    };
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      if (user && navigator.onLine) {
        void handleTriggerCloudSync(false, user);
      }
    });

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      unsubAuth();
    };
  }, [handleTriggerCloudSync, refreshPendingSyncCount]);

  useEffect(() => {
    if (!cloudUser || !isOnline) return;
    let initialSnapshotSeen = false;
    let lastCount = -1;
    let unsub: (() => void) | null = null;
    try {
      unsub = subscribeRemoteObservationsCount(cloudUser.uid, (count) => {
        if (!initialSnapshotSeen) {
          initialSnapshotSeen = true;
          lastCount = count;
          return;
        }
        if (count !== lastCount) {
          lastCount = count;
          void handleTriggerCloudSync(false, cloudUser);
        }
      });
    } catch {
      // safe no-op if offline
    }
    return () => {
      if (unsub) unsub();
    };
  }, [cloudUser, isOnline, handleTriggerCloudSync]);

  // Unified Recycle Bin Helper
  const pushToRecycleBin = useCallback(
    (entityType: RecycleBinEntityType, entityId: string, title: string, summary: string, payload: any) => {
      const entry: RecycleBinEntry = {
        id: `rb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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

    if (target.entityType === 'observation') {
      const updated = [target.payload as Observation, ...observations];
      setObservations(updated);
      pushSnapshotToHistory({ observations: updated });
    } else if (target.entityType === 'planning_activity') {
      const updated = [target.payload as PlanningActivity, ...planningActivities];
      setPlanningActivities(updated);
      pushSnapshotToHistory({ planningActivities: updated });
    } else if (target.entityType === 'daily_photo') {
      const updated = [target.payload as DailyPhoto, ...dailyPhotos];
      setDailyPhotos(updated);
      pushSnapshotToHistory({ dailyPhotos: updated });
    } else if (target.entityType === 'ir_master') {
      const updated = [target.payload as IRMaster, ...irMasters];
      setIrMasters(updated);
      pushSnapshotToHistory({ irMasters: updated });
    } else if (target.entityType === 'whatsapp_item') {
      const restoredItem: WhatsAppPendingItem = { ...(target.payload as WhatsAppPendingItem), status: 'pending' };
      const updated = [restoredItem, ...whatsappQueue];
      setWhatsappQueue(updated);
      pushSnapshotToHistory({ whatsappQueue: updated });
    }

    setRecycleBin((prev) => prev.filter((r) => r.id !== entryId));
    appendAuditLog('recycle_bin', 'restore', target.title, `Restored ${target.entityType}`, target.entityId);
    setLastDeletedNotice(null);
  };

  // Observations Handlers
  const handleSaveObservation = (obs: Observation) => {
    const nowIso = new Date().toISOString();
    const stampedObs: Observation = {
      ...obs,
      updatedAt: nowIso,
      syncStatus: 'pending_sync',
    };
    const exists = observations.some((o) => o.id === obs.id);
    const updated = exists
      ? observations.map((o) => (o.id === obs.id ? stampedObs : o))
      : [stampedObs, ...observations];
    setObservations(updated);
    pushSnapshotToHistory({ observations: updated });
    appendAuditLog('observations', exists ? 'update' : 'create', obs.serialNumber, obs.title, obs.id);
    setEditingObservation(null);
    setInitialPinCoords(null);
    setInitialShape(null);

    void enqueuePendingSync({ observationId: obs.id }).then(() => {
      void refreshPendingSyncCount();
      if (cloudUser && isOnline) {
        void handleTriggerCloudSync(false, cloudUser);
      }
    });
  };

  const handleSaveFieldCapture = async (obs: Observation, galleryPhotos: DailyPhoto[]) => {
    const nextObs = [obs, ...observationsRef.current];
    const nextPhotos = galleryPhotos.length > 0 ? [...galleryPhotos, ...dailyPhotosRef.current] : dailyPhotosRef.current;
    observationsRef.current = nextObs;
    dailyPhotosRef.current = nextPhotos;
    setObservations(nextObs);
    if (galleryPhotos.length > 0) setDailyPhotos(nextPhotos);
    pushSnapshotToHistory({ observations: nextObs, dailyPhotos: nextPhotos });
    appendAuditLog(
      'observations',
      'create',
      obs.serialNumber,
      `Mobile Field: ${obs.title} (+${galleryPhotos.length} gallery photos)`,
      obs.id
    );
    await refreshPendingSyncCount();
    if (cloudUser && isOnline) {
      await handleTriggerCloudSync(false, cloudUser);
    }
  };

  const handleDeleteObservation = (obsId: string) => {
    const target = observations.find((o) => o.id === obsId);
    if (!target) return;
    const updated = observations.filter((o) => o.id !== obsId);
    setObservations(updated);
    pushSnapshotToHistory({ observations: updated });
    pushToRecycleBin('observation', target.id, target.serialNumber, target.title, target);
    appendAuditLog('observations', 'delete', target.serialNumber, 'Moved to Recycle Bin', target.id);
    if (selectedDetailObservation?.id === obsId) {
      setSelectedDetailObservation(null);
    }
    void enqueuePendingSync({ deletedObservationId: obsId }).then(() => {
      void refreshPendingSyncCount();
      if (cloudUser && isOnline) {
        void handleTriggerCloudSync(false, cloudUser);
      }
    });
  };

  const handleQuickStatusChange = (obsId: string, newStatus: ObservationStatus) => {
    const updated = observations.map((o) =>
      o.id === obsId
        ? {
            ...o,
            status: newStatus,
            closedAt: newStatus === 'closed' ? o.closedAt || new Date().toISOString().slice(0, 10) : undefined,
          }
        : o
    );
    setObservations(updated);
    pushSnapshotToHistory({ observations: updated });
    const target = updated.find((o) => o.id === obsId);
    if (target) {
      appendAuditLog('observations', 'status_change', target.serialNumber, `Status -> ${newStatus}`, obsId);
    }
  };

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

  // Daily Gallery Handlers
  const handleCreateSnagFromDailyPhoto = (photo: DailyPhoto) => {
    const targetDiscId = photo.disciplineId || disciplines[0].id;
    const targetDisc = disciplines.find((d) => d.id === targetDiscId) || disciplines[0];
    setInitialShape(null);
    setEditingObservation({
      id: `obs-${Date.now()}`,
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
          id: `ph-${Date.now()}`,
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
    const target = dailyPhotos.find((p) => p.id === photoId);
    if (!target) return;
    const updated = dailyPhotos.filter((p) => p.id !== photoId);
    setDailyPhotos(updated);
    pushSnapshotToHistory({ dailyPhotos: updated });
    pushToRecycleBin('daily_photo', target.id, target.caption || 'صورة معرض', target.zone, target);
    appendAuditLog('gallery', 'delete', target.caption || target.zone, 'Moved photo to Recycle Bin', target.id);
  };

  // Planning Handlers
  const handleDeletePlanningActivity = (actId: string) => {
    const target = planningActivities.find((a) => a.id === actId);
    if (!target) return;
    const updated = planningActivities.filter((a) => a.id !== actId);
    setPlanningActivities(updated);
    pushSnapshotToHistory({ planningActivities: updated });
    pushToRecycleBin('planning_activity', target.id, target.code, target.nameAr, target);
    appendAuditLog('planning', 'delete', target.code, target.nameAr, target.id);
  };

  // IR Handlers
  const handleAddIR = (ir: IRMaster) => {
    const updated = [ir, ...irMasters];
    setIrMasters(updated);
    pushSnapshotToHistory({ irMasters: updated });
    appendAuditLog('ir', 'create', ir.irReference, `${ir.workTitle} (Rev. 0)`, ir.id);
  };

  const handleUpdateIR = (ir: IRMaster, details?: string) => {
    const updated = irMasters.map((m) => (m.id === ir.id ? ir : m));
    setIrMasters(updated);
    pushSnapshotToHistory({ irMasters: updated });
    appendAuditLog('ir', details?.includes('Issued') ? 'issue_snapshot' : 'update', ir.irReference, details, ir.id);
  };

  const handleDeleteIR = (irId: string) => {
    const target = irMasters.find((m) => m.id === irId);
    if (!target) return;
    const updated = irMasters.filter((m) => m.id !== irId);
    setIrMasters(updated);
    pushSnapshotToHistory({ irMasters: updated });
    pushToRecycleBin('ir_master', target.id, target.irReference, target.workTitle, target);
    appendAuditLog('ir', 'delete', target.irReference, 'Moved IR to Recycle Bin', target.id);
  };

  // WhatsApp Approval Routing Handlers
  const handleApproveWhatsAppToObservation = (item: WhatsAppPendingItem) => {
    const disc = disciplines.find((d) => d.id === item.aiSuggestedDisciplineId) || disciplines[0];
    const newObsId = `obs-wa-${Date.now()}`;
    const newSerial = generateNextSerial(disc.code, observations);
    const photos = item.attachments
      .filter((a) => a.kind === 'image')
      .map((a, idx) => ({
        id: `ph-wa-${Date.now()}-${idx}`,
        originalUrl: a.dataUrl,
        caption: item.aiSuggestedTitle || item.senderName,
        uploadedAt: item.receivedAt,
      }));

    const obs: Observation = {
      id: newObsId,
      serialNumber: newSerial,
      disciplineId: disc.id,
      title: item.aiSuggestedTitle || item.rawText.slice(0, 56) || 'ملاحظة ميدانية (واتساب)',
      description: `${item.aiSuggestedSummary || item.rawText}${item.transcript ? `\n[تفريغ صوتي]: ${item.transcript}` : ''}`,
      locationZone: item.aiSuggestedLocation || 'Piazza',
      drawingReference: project.drawingNumber,
      pin: { x: 50, y: 50 },
      status: 'open',
      photos,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    const nextObs = [obs, ...observations];
    const nextWa = whatsappQueue.map((w) =>
      w.id === item.id
        ? { ...w, status: 'approved_obs' as const, convertedRecordId: newObsId, convertedAt: new Date().toISOString() }
        : w
    );
    setObservations(nextObs);
    setWhatsappQueue(nextWa);
    pushSnapshotToHistory({ observations: nextObs, whatsappQueue: nextWa });
    appendAuditLog('whatsapp', 'approve', `${item.senderName} -> ${newSerial}`, 'Converted WhatsApp item to Observation', newObsId);
    setSelectedDetailObservation(obs);
  };

  const handleApproveWhatsAppToGallery = (item: WhatsAppPendingItem) => {
    const imgs = item.attachments.filter((a) => a.kind === 'image');
    if (imgs.length === 0) return;

    const today = new Date().toISOString().slice(0, 10);
    const time = new Date().toTimeString().slice(0, 5);
    const newPhotos: DailyPhoto[] = imgs.map((img, i) => ({
      id: `ph-wa-gal-${Date.now()}-${i}`,
      url: img.dataUrl,
      date: today,
      time,
      zone: item.aiSuggestedLocation || 'Piazza',
      disciplineId: item.aiSuggestedDisciplineId,
      caption: item.aiSuggestedTitle || item.rawText.slice(0, 60),
      source: 'whatsapp',
      keywords: ['whatsapp', item.senderName],
    }));

    const nextPhotos = [...newPhotos, ...dailyPhotos];
    const nextWa = whatsappQueue.map((w) =>
      w.id === item.id
        ? { ...w, status: 'approved_gallery' as const, convertedAt: new Date().toISOString() }
        : w
    );
    setDailyPhotos(nextPhotos);
    setWhatsappQueue(nextWa);
    pushSnapshotToHistory({ dailyPhotos: nextPhotos, whatsappQueue: nextWa });
    appendAuditLog('whatsapp', 'approve', item.senderName, `Added ${newPhotos.length} photos to Gallery`);
  };

  const handleApproveWhatsAppToIR = (item: WhatsAppPendingItem, irId: string) => {
    const targetIr = irMasters.find((m) => m.id === irId);
    if (!targetIr) return;

    const nowIso = new Date().toISOString();
    const noteAppend = `[WhatsApp - ${item.senderName}]: ${item.aiSuggestedSummary || item.rawText}${
      item.transcript ? ` (${item.transcript})` : ''
    }`;
    const revAttachments = item.attachments.map((a) => ({
      id: `ir-att-${a.id}`,
      name: a.name,
      mimeType: a.mimeType,
      dataUrl: a.dataUrl,
      uploadedAt: nowIso,
    }));

    const updatedRevs = targetIr.revisions.map((r, idx) =>
      idx === targetIr.revisions.length - 1
        ? {
            ...r,
            notes: r.notes ? `${r.notes}\n${noteAppend}` : noteAppend,
            attachments: [...r.attachments, ...revAttachments],
            updatedAt: nowIso,
          }
        : r
    );

    const nextIrs = irMasters.map((m) => (m.id === irId ? { ...m, revisions: updatedRevs, updatedAt: nowIso } : m));
    const nextWa = whatsappQueue.map((w) =>
      w.id === item.id
        ? { ...w, status: 'approved_ir' as const, convertedRecordId: irId, convertedAt: nowIso }
        : w
    );
    setIrMasters(nextIrs);
    setWhatsappQueue(nextWa);
    pushSnapshotToHistory({ irMasters: nextIrs, whatsappQueue: nextWa });
    appendAuditLog('whatsapp', 'approve', `${item.senderName} -> ${targetIr.irReference}`, 'Linked WhatsApp field item to IR');
  };

  const handleRejectWhatsAppItem = (itemId: string) => {
    const target = whatsappQueue.find((w) => w.id === itemId);
    if (!target) return;
    const nextWa = whatsappQueue.filter((w) => w.id !== itemId);
    setWhatsappQueue(nextWa);
    pushSnapshotToHistory({ whatsappQueue: nextWa });
    pushToRecycleBin('whatsapp_item', target.id, target.senderName, target.rawText.slice(0, 60), target);
    appendAuditLog('whatsapp', 'delete', target.senderName, 'Rejected WhatsApp item to Recycle Bin', target.id);
  };

  // Language Switcher
  const handleToggleLanguage = () => {
    setSystemSettings((prev) => {
      const nextLang = prev.language === 'ar' ? 'en' : 'ar';
      setPrintSettings((p) => ({ ...p, language: nextLang }));
      return { ...prev, language: nextLang };
    });
  };

  // Print & Export Handlers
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
    await exportObservationsXlsx(observations, disciplines, project, systemSettings.language);
    appendAuditLog('observations', 'export', 'GEM-Punch-List.xlsx', `Exported ${observations.length} observations to Excel`);
  };

  const handleExportJSON = () => {
    exportToJSON({
      project,
      disciplines,
      observations,
      planningActivities,
      dailyPhotos,
      irMasters,
      irTemplates,
      whatsappQueue,
      recycleBin,
      auditLogs,
      systemSettings,
    });
    appendAuditLog('backup', 'export', 'GEM-Database.json', 'Exported portable JSON snapshot');
  };

  const handleExportPlanImage = async () => {
    try {
      await exportPlanWithPins(
        project.blueprintUrl,
        observations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber
      );
      appendAuditLog('plan', 'export', project.drawingNumber, 'Exported high-res annotated blueprint PNG');
    } catch {
      setAppNotice(systemSettings.language === 'ar' ? 'تعذر تصدير صورة المخطط' : 'Failed to export plan image');
      setTimeout(() => setAppNotice(null), 4000);
    }
  };

  const irMeanings = systemSettings.irResultMeanings || DEFAULT_IR_RESULT_MEANINGS;
  const pendingWhatsappCount = whatsappQueue.filter((w) => w.status === 'pending').length;
  const pendingIrCount = irMasters.filter((m) => m.latestStatus === 'pending' || m.latestStatus === 'revise_resubmit').length;
  const isAr = systemSettings.language === 'ar';

  return (
    <div
      className="min-h-screen bg-[#f4f6f9] text-slate-800 flex flex-col font-sans selection:bg-amber-500 selection:text-white"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. Desktop Header (hidden completely in Standalone Mobile App mode) */}
      {!isStandaloneMobile && (
        <Header
          project={project}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onOpenNewObservation={handleOpenNewObservation}
          onOpenPrintModal={() => {
            setSinglePrintObservation(null);
            setPrintSettings((prev) => ({ ...prev, includeSignatures: false }));
            setIsPrintModalOpen(true);
          }}
          onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
          onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
          onOpenToolbarCustomizer={() => setIsToolbarCustomizerOpen(true)}
          onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
          onOpenRecycleBin={() => setIsRecycleBinOpen(true)}
          onOpenAuditTrail={() => setIsAuditTrailOpen(true)}
          recycleBinCount={recycleBin.length}
          whatsappPendingCount={pendingWhatsappCount}
          irPendingCount={pendingIrCount}
          cloudUserEmail={cloudUser?.email || null}
          pendingSyncCount={pendingSyncCount}
          isSyncing={isSyncing}
          onTriggerCloudSync={() => void handleTriggerCloudSync(false)}
          onSignInGoogle={() => void handleSignInGoogle()}
          toolbarConfig={systemSettings?.toolbar || INITIAL_SYSTEM_SETTINGS.toolbar}
          language={systemSettings.language}
          onToggleLanguage={handleToggleLanguage}
          canUndo={historyIndex > 0}
          canRedo={historyIndex < historyStack.length - 1}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />
      )}

      {/* 2. Standalone Mobile App View OR Desktop Main Views */}
      {isStandaloneMobile ? (
        <div className={isPrintingMasterDoc ? 'no-print' : ''}>
          <ErrorBoundary language={systemSettings.language}>
            <MobileFieldView
              project={project}
              disciplines={disciplines}
              observations={observations}
              dailyPhotos={dailyPhotos}
              systemSettings={systemSettings}
              cloudUser={cloudUser}
              isSyncing={isSyncing}
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              lastSyncSummary={lastSyncSummary}
              syncError={syncError}
              standaloneMode={true}
              onSwitchToDesktop={() => {
                setIsStandaloneMobile(false);
                setActiveTab('dashboard');
              }}
              onToggleLanguage={handleToggleLanguage}
              onSignInGoogle={handleSignInGoogle}
              onSignOutGoogle={handleSignOutGoogle}
              onTriggerSync={(pushAll) => handleTriggerCloudSync(Boolean(pushAll))}
              onSaveFieldCapture={handleSaveFieldCapture}
              onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
              onOpenPlanView={() => {
                setIsStandaloneMobile(false);
                setActiveTab('plan');
              }}
              language={systemSettings.language}
            />
          </ErrorBoundary>
        </div>
      ) : (
      <main className={`flex-1 p-3 sm:p-5 lg:p-6 max-w-[1750px] w-full mx-auto ${isPrintingMasterDoc ? 'no-print' : ''}`}>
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
              isOnline={isOnline}
              pendingSyncCount={pendingSyncCount}
              lastSyncSummary={lastSyncSummary}
              syncError={syncError}
              standaloneMode={false}
              onEnterStandaloneMobile={() => setIsStandaloneMobile(true)}
              onToggleLanguage={handleToggleLanguage}
              onSignInGoogle={handleSignInGoogle}
              onSignOutGoogle={handleSignOutGoogle}
              onTriggerSync={(pushAll) => handleTriggerCloudSync(Boolean(pushAll))}
              onSaveFieldCapture={handleSaveFieldCapture}
              onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
              onOpenPlanView={() => setActiveTab('plan')}
              language={systemSettings.language}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            project={project}
            observations={observations}
            disciplines={disciplines}
            planningActivities={planningActivities}
            irMasters={irMasters}
            whatsappQueue={whatsappQueue}
            onNavigateToTab={setActiveTab}
            onNavigateToPlan={() => setActiveTab('plan')}
            onNavigateToTable={(status, disc) => {
              setTableStatusFilter(status || 'all');
              setTableDisciplineFilter(disc || 'all');
              setActiveTab('table');
            }}
            onNavigateToPlanning={() => setActiveTab('planning')}
            onOpenNewObservation={handleOpenNewObservation}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onOpenPrintModal={() => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'summary_report',
                orientation: 'portrait',
                includeSignatures: false,
              }));
              setIsPrintModalOpen(true);
            }}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'plan' && (
          <InteractivePlanView
            project={project}
            observations={observations}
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
            onBack={() => setActiveTab('dashboard')}
            initialPinStyle={systemSettings.pinStyle}
            onPinStyleChange={(partial) =>
              setSystemSettings((prev) => ({ ...prev, pinStyle: { ...prev.pinStyle, ...partial } }))
            }
            language={systemSettings.language}
          />
        )}

        {activeTab === 'table' && (
          <ObservationsTableView
            project={project}
            observations={observations}
            disciplines={disciplines}
            selectedDisciplineFilter={tableDisciplineFilter}
            selectedStatusFilter={tableStatusFilter}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onEditObservation={handleEditObservation}
            onDeleteObservation={handleDeleteObservation}
            onQuickStatusChange={handleQuickStatusChange}
            onOpenNewObservation={handleOpenNewObservation}
            onOpenPrintModal={(filter) => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'punch_list',
                orientation: 'landscape',
                selectedDisciplineId: filter?.disciplineId || 'all',
                selectedStatus: (filter?.status as ObservationStatus | 'all') || 'all',
                includeSignatures: false,
              }));
              setIsPrintModalOpen(true);
            }}
            onExportCSV={handleExportExcelV6}
            onExportJSON={handleExportJSON}
            onImportJSON={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = (ev) => {
                try {
                  const data = JSON.parse(ev.target?.result as string);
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
            onOpenDisciplineManager={() => setActiveTab('settings')}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'ir' && (
          <IRManagementView
            project={project}
            disciplines={disciplines}
            irMasters={irMasters}
            templates={irTemplates}
            resultMeanings={irMeanings}
            observations={observations}
            dailyPhotos={dailyPhotos}
            engineerName={systemSettings.userName || 'Consultant Engineer (EHAF)'}
            onAddIR={handleAddIR}
            onUpdateIR={handleUpdateIR}
            onDeleteIR={handleDeleteIR}
            onUpdateTemplates={setIrTemplates}
            onNavigateToSettings={() => setActiveTab('settings')}
            onOpenObservation={(obs) => setSelectedDetailObservation(obs)}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'planning' && (
          <PlanningView
            project={project}
            activities={planningActivities}
            disciplines={disciplines}
            onAddActivity={(act) => {
              const updated = [act, ...planningActivities];
              setPlanningActivities(updated);
              pushSnapshotToHistory({ planningActivities: updated });
              appendAuditLog('planning', 'create', act.code, act.nameAr, act.id);
            }}
            onUpdateActivity={(act) => {
              const updated = planningActivities.map((a) => (a.id === act.id ? act : a));
              setPlanningActivities(updated);
              pushSnapshotToHistory({ planningActivities: updated });
              appendAuditLog('planning', 'update', act.code, `Progress ${act.actualProgress}%`, act.id);
            }}
            onDeleteActivity={handleDeletePlanningActivity}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'photo_studio' && (
          <OfficialProgressReportView
            project={project}
            disciplines={disciplines}
            dailyPhotos={dailyPhotos}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'gallery' && (
          <DailyPhotoGallery
            photos={dailyPhotos}
            onAddPhotos={(newItems) => {
              const updated = [...newItems, ...dailyPhotos];
              setDailyPhotos(updated);
              pushSnapshotToHistory({ dailyPhotos: updated });
              appendAuditLog('gallery', 'create', `${newItems.length} photos`, 'Added to daily photo gallery');
            }}
            onUpdatePhoto={(up) => {
              const updated = dailyPhotos.map((p) => (p.id === up.id ? up : p));
              setDailyPhotos(updated);
              pushSnapshotToHistory({ dailyPhotos: updated });
            }}
            onDeletePhoto={handleDeleteDailyPhoto}
            disciplines={disciplines}
            project={project}
            language={systemSettings.language}
            onCreateSnagFromPhoto={handleCreateSnagFromDailyPhoto}
            onAddToPhotoReport={() => setActiveTab('photo_studio')}
            onBack={() => setActiveTab('dashboard')}
          />
        )}

        {activeTab === 'letters' && (
          <OfficialLettersView
            project={project}
            disciplines={disciplines}
            dailyPhotos={dailyPhotos}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'whatsapp' && (
          <WhatsAppIntakeView
            queue={whatsappQueue}
            disciplines={disciplines}
            irMasters={irMasters}
            dailyPhotosCount={dailyPhotos.length}
            recentGalleryPhotos={dailyPhotos.filter((p) => p.source === 'whatsapp').slice(0, 8)}
            onAddItems={(items) => {
              const updated = [...items, ...whatsappQueue];
              setWhatsappQueue(updated);
              pushSnapshotToHistory({ whatsappQueue: updated });
              appendAuditLog('whatsapp', 'import', `${items.length} WhatsApp items`, 'Queued for review');
            }}
            onAutoSavePhotosToGallery={(newPhotos, processedItems) => {
              const nextPhotos = [...newPhotos, ...dailyPhotos];
              const nextQueue = processedItems && processedItems.length > 0
                ? [...processedItems, ...whatsappQueue]
                : whatsappQueue;
              setDailyPhotos(nextPhotos);
              if (processedItems && processedItems.length > 0) {
                setWhatsappQueue(nextQueue);
              }
              pushSnapshotToHistory({ dailyPhotos: nextPhotos, whatsappQueue: nextQueue });
              appendAuditLog(
                'whatsapp',
                'import',
                `${newPhotos.length} photos`,
                'Auto-imported WhatsApp Web photos directly into Daily Gallery'
              );
            }}
            onCreateSnagFromGalleryPhoto={handleCreateSnagFromDailyPhoto}
            onOpenGallery={() => setActiveTab('gallery')}
            onUpdateItem={(up) => {
              const updated = whatsappQueue.map((w) => (w.id === up.id ? up : w));
              setWhatsappQueue(updated);
            }}
            onRejectItem={handleRejectWhatsAppItem}
            onApproveToObservation={handleApproveWhatsAppToObservation}
            onApproveToGallery={handleApproveWhatsAppToGallery}
            onApproveToIR={handleApproveWhatsAppToIR}
            onBack={() => setActiveTab('dashboard')}
            language={systemSettings.language}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            project={project}
            observations={observations}
            disciplines={disciplines}
            onTriggerPrint={() => {
              setSinglePrintObservation(null);
              setPrintSettings((prev) => ({
                ...prev,
                reportType: 'summary_report',
                includeSignatures: false,
              }));
              setIsPrintModalOpen(true);
            }}
            onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
            onBack={() => setActiveTab('dashboard')}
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
            planningActivities={planningActivities}
            dailyPhotos={dailyPhotos}
            irMasters={irMasters}
            irTemplates={irTemplates}
            whatsappQueue={whatsappQueue}
            recycleBin={recycleBin}
            auditLogs={auditLogs}
            migrationStatus={migrationStatus}
            onRestoreAllData={(data) => {
              if (data.project) setProject(data.project);
              if (data.disciplines) setDisciplines(data.disciplines);
              if (data.observations) setObservations(data.observations);
              if (data.planningActivities) setPlanningActivities(data.planningActivities);
              if (data.dailyPhotos) setDailyPhotos(data.dailyPhotos);
              if (data.irMasters) setIrMasters(data.irMasters);
              if (data.irTemplates) setIrTemplates(data.irTemplates);
              if (data.whatsappQueue) setWhatsappQueue(data.whatsappQueue);
              if (data.recycleBin) setRecycleBin(data.recycleBin);
              if (data.systemSettings) setSystemSettings(data.systemSettings);
            }}
            systemSettings={systemSettings}
            onUpdateSystemSettings={setSystemSettings}
            onLogAudit={(action, label, details) => appendAuditLog('settings', action, label, details)}
            onBack={() => setActiveTab('dashboard')}
            onOpenDownloadModal={() => setIsDownloadModalOpen(true)}
            cloudUserEmail={cloudUser?.email || null}
            pendingSyncCount={pendingSyncCount}
            isSyncing={isSyncing}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
            onTriggerSync={(pushAll) => handleTriggerCloudSync(Boolean(pushAll))}
          />
        )}
      </main>
      )}

      {/* Inline Notice Toast */}
      {appNotice && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-rose-700 text-white px-4 py-2 rounded-xl shadow-xl flex items-center gap-3 text-xs font-bold no-print">
          <span>{appNotice}</span>
          <button onClick={() => setAppNotice(null)} className="text-white/80 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. Undo Deletion Toast */}
      {lastDeletedNotice && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-3 border border-slate-700 no-print">
          <span className="text-xs">
            {isAr ? `تم نقل "${lastDeletedNotice.title}" إلى سلة المحذوفات` : `Moved "${lastDeletedNotice.title}" to Recycle Bin`}
          </span>
          <button
            onClick={() => handleRestoreRecycleBinEntry(lastDeletedNotice.entryId)}
            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'استعادة فورية' : 'Restore'}</span>
          </button>
          <button onClick={() => setLastDeletedNotice(null)} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4. Auto-Save Status Pill (Desktop only so it never overlaps mobile bottom nav) */}
      {!isStandaloneMobile && (
        <div className="fixed bottom-3 right-4 z-30 bg-white/90 backdrop-blur-xs border border-slate-300 rounded-lg px-3 py-1 text-[11px] font-bold text-slate-700 shadow-md flex items-center gap-1.5 no-print">
          <span className="text-emerald-600 font-extrabold text-sm">✓</span>
          <span>{isAr ? 'تم الحفظ' : 'Saved'}</span>
          <span className="text-slate-400 font-mono text-[9px] hidden sm:inline">({lastSavedTime})</span>
        </div>
      )}

      {/* 5. Modals */}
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
        language={systemSettings.language}
      />

      <ObservationDetailModal
        isOpen={Boolean(selectedDetailObservation)}
        onClose={() => setSelectedDetailObservation(null)}
        observation={selectedDetailObservation}
        disciplines={disciplines}
        project={project}
        onEdit={handleEditObservation}
        onPrintSingle={handlePrintSingleNotice}
        language={systemSettings.language}
      />

      <PrintAndExportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        project={project}
        observations={observations}
        disciplines={disciplines}
        printSettings={printSettings}
        onUpdatePrintSettings={(settings) => setPrintSettings((prev) => ({ ...prev, ...settings }))}
        onExecutePrint={handleExecutePrint}
        onExportCSV={handleExportExcelV6}
        onExportJSON={handleExportJSON}
        onExportPlanImage={handleExportPlanImage}
        singleObservation={singlePrintObservation}
        onClearSingleObservation={() => setSinglePrintObservation(null)}
      />

      <DownloadAppModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
        onExportPortablePackage={handleExportJSON}
        project={project}
        language={systemSettings.language}
      />

      <AiAssistantDrawer
        isOpen={isAiDrawerOpen}
        onClose={() => setIsAiDrawerOpen(false)}
        language={systemSettings.language}
      />

      <ToolbarCustomizerModal
        isOpen={isToolbarCustomizerOpen}
        onClose={() => setIsToolbarCustomizerOpen(false)}
        config={systemSettings?.toolbar || INITIAL_SYSTEM_SETTINGS.toolbar}
        onUpdateConfig={(newConfig) => setSystemSettings((prev) => ({ ...prev, toolbar: newConfig }))}
        language={systemSettings.language}
      />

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

      <AuditTrailModal
        isOpen={isAuditTrailOpen}
        onClose={() => setIsAuditTrailOpen(false)}
        logs={auditLogs}
        language={systemSettings.language}
      />

      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        observations={observations}
        disciplines={disciplines}
        planningActivities={planningActivities}
        dailyPhotos={dailyPhotos}
        irMasters={irMasters}
        whatsappQueue={whatsappQueue}
        recycleBin={recycleBin}
        onNavigateTab={setActiveTab}
        onSelectObservation={(obs) => setSelectedDetailObservation(obs)}
        onOpenRecycleBin={() => setIsRecycleBinOpen(true)}
        language={systemSettings.language}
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
    </div>
  );
}
