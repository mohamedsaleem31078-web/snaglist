import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authorizedFetch } from '../lib/apiClient';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Crosshair,
  Diamond,
  Download,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  Filter,
  Folder,
  Globe,
  Home,
  Image as ImageIcon,
  ImagePlus,
  Languages,
  Layers,
  ListChecks,
  Loader2,
  LocateFixed,
  Lock,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Menu,
  Mic,
  Minimize2,
  Minus,
  Monitor,
  MoreHorizontal,
  MoreVertical,
  Move,
  MoveHorizontal,
  Pencil,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  Stamp,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  Wand2,
  Wifi,
  WifiOff,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { User } from 'firebase/auth';
import type {
  AIToolPermissions,
  AnnotationShapeType,
  DailyPhoto,
  Discipline,
  MobileTargetModule,
  Observation,
  ObservationPriority,
  ObservationStatus,
  PhotoAnnotation,
  PinAnnotationShape,
  ProjectMetadata,
  SystemSettings,
} from '../types';
import { DEFAULT_SUB_DISCIPLINES } from '../data/initialData';
import { compressImage } from '../utils/imageCompressor';
import { buildThumbnailDataUrl } from '../utils/mediaStorage';
import { computeCalibratedDistanceLabel, generateNextSerial, getStatusLabel } from '../utils/helpers';
import { detectDeviceSource, enqueuePendingSync, type SyncProgressInfo, type SyncResultSummary } from '../utils/cloudSync';
import { blobToDataUrl, UniversalVoiceRecorder } from '../utils/audioRecorder';
import { buildStarPointsString, computeCursorCenteredZoom } from '../utils/cadGeometry';
import { ImageMarkupModal } from './ImageMarkupModal';
import { PWAInstallBanner } from './PWAInstallBanner';
import { ValidationAlertModal } from './ValidationAlertModal';
import type { ParsedAuthError } from '../firebase';
import { clusterBlueprintPins } from '../utils/mobilePinClustering';
import { calculateStorageFootprintKB, clearLocalCacheOnly } from '../utils/storageEngine';
import { createClientOperationId, createUuid, getSyncStateMeta, migrateObservationState } from '../domain/domainState';
import { matchesFuzzyArabic } from '../lib/search';
import {
  matchDisciplineFromText,
  matchSubDisciplineFromText,
  matchZoneFromText,
  parseStructuredSiteDictation,
} from '../lib/dictationParser';
import { haptic } from '../lib/haptics';
import { MobileQuickStatsCards } from './mobile/MobileQuickStatsCards';
import { MobileSyncTab } from './mobile/MobileSyncTab';

interface DraftCapturedPhoto {
  id: string;
  originalUrl: string;
  annotatedUrl?: string;
  thumbnailUrl?: string;
  caption: string;
}

interface LocalPendingMapPin {
  id: string;
  observationId?: string;
  serialNumber: string;
  disciplineId: string;
  color: string;
  pin: { x: number; y: number };
  shape?: PinAnnotationShape | null;
  locationZone: string;
  createdAt: string;
}

type MobileSubTab = 'home' | 'notes' | 'capture' | 'sync' | 'blueprint' | 'gallery';
type MobileGallerySort = 'newest' | 'oldest';
type NotesFilterMode = 'all' | 'today' | 'mobile' | 'pending';
type NotesStatusFilter = 'all' | 'open_group' | 'open' | 'in_progress' | 'verified' | 'reopened' | 'closed_group' | 'closed' | 'disputed';
type MobileDrawTool =
  | 'pin'
  | 'cloud'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'arrow'
  | 'double_arrow'
  | 'line'
  | 'polyline'
  | 'dimension'
  | 'centerline'
  | 'check_mark'
  | 'cross_mark'
  | 'hazard_zone'
  | 'stamp_badge'
  | 'textbox'
  | 'ruler';

interface MobileFieldViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  systemSettings: SystemSettings;
  cloudUser: User | null;
  isSyncing: boolean;
  syncProgress?: SyncProgressInfo | null;
  isOnline: boolean;
  pendingSyncCount: number;
  syncConflictsCount?: number;
  lastSyncSummary: SyncResultSummary | null;
  syncError: string | null;
  authDomainError?: ParsedAuthError | null;
  standaloneMode?: boolean;
  onSwitchToDesktop?: () => void;
  onEnterStandaloneMobile?: () => void;
  onToggleLanguage?: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onTriggerSync: (pushAll?: boolean) => Promise<void>;
  onOpenConflictResolver?: () => void;
  onSaveFieldCapture: (obs: Observation, galleryPhotos: DailyPhoto[]) => Promise<void>;
  onSelectObservation: (obs: Observation) => void;
  onOpenPlanView: () => void;
  onMergeOfflineSync?: (file: File) => Promise<{ addedObservations: number; updatedObservations: number; addedPhotos: number }>;
  onUpdateSystemSettings?: (updater: (prev: SystemSettings) => SystemSettings) => void;
  onToggleAutoSync?: (enabled: boolean) => void;
  onAiBridgeCreateObservation?: (obs: Observation) => void;
  onAiBridgeUpdateStatus?: (serialNumber: string, status: ObservationStatus) => boolean;
  onVerifyOrReopenObservation?: (updatedObs: Observation, closureGalleryPhoto?: DailyPhoto) => Promise<void> | void;
  language?: 'ar' | 'en';
}

const MAX_ZOOM = 24;

const DEFAULT_AI_PERMISSIONS: AIToolPermissions = {
  readProjectData: true,
  createObservations: true,
  editObservations: true,
  translateAndPolish: true,
  routePhotos: true,
  triggerSyncAndReports: true,
};

export const MobileFieldView: React.FC<MobileFieldViewProps> = ({
  project,
  disciplines,
  observations,
  dailyPhotos,
  systemSettings,
  cloudUser,
  isSyncing,
  syncProgress = null,
  isOnline,
  pendingSyncCount,
  syncConflictsCount = 0,
  lastSyncSummary,
  syncError,
  authDomainError = null,
  standaloneMode = false,
  onSwitchToDesktop,
  onEnterStandaloneMobile,
  onToggleLanguage,
  onSignInGoogle,
  onSignOutGoogle,
  onTriggerSync,
  onOpenConflictResolver,
  onSaveFieldCapture,
  onSelectObservation,
  onOpenPlanView,
  onMergeOfflineSync,
  onUpdateSystemSettings,
  onToggleAutoSync,
  onAiBridgeCreateObservation,
  onAiBridgeUpdateStatus,
  onVerifyOrReopenObservation,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [mobileTab, setMobileTab] = useState<MobileSubTab>('capture');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [isExplorerExpanded, setIsExplorerExpanded] = useState(false);
  const [mobileGalleryDisc, setMobileGalleryDisc] = useState<string>('all');
  const [mobileGallerySort, setMobileGallerySort] = useState<MobileGallerySort>('newest');
  const [mobileGallerySearch, setMobileGallerySearch] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<DailyPhoto | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [showNotesFilterBar, setShowNotesFilterBar] = useState(false);
  const [notesActionMenuObsId, setNotesActionMenuObsId] = useState<string | null>(null);
  const notesSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Target routing mode: Snaglist (Blueprint + Register) or Gallery Only
  const [targetModule, setTargetModule] = useState<MobileTargetModule>(
    systemSettings.mobileConfig?.defaultModule === 'gallery' ? 'gallery' : 'snaglist'
  );

  // Ordered capture fields
  const [disciplineId, setDisciplineId] = useState<string>(disciplines[0]?.id || 'arch');
  const [subDiscipline, setSubDiscipline] = useState<string>(
    (systemSettings.customSubDisciplines?.[disciplines[0]?.id || 'arch'] || DEFAULT_SUB_DISCIPLINES.arch)[0] || ''
  );
  const [locationZone, setLocationZone] = useState<string>(
    systemSettings.customLocations[0] || 'Piazza'
  );
  const [noteText, setNoteText] = useState('');
  const [previousNoteBackup, setPreviousNoteBackup] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [contractor, setContractor] = useState<string>(
    systemSettings.customContractors[0] || project.contractor || ''
  );
  const [priority, setPriority] = useState<ObservationPriority>('medium');
  const [showMoreMeta, setShowMoreMeta] = useState(false);
  const [quickCaptureMode, setQuickCaptureMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gem_mobile_quick_capture_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const [validationModal, setValidationModal] = useState<{
    isOpen: boolean;
    mode: 'incomplete' | 'duplicate';
    title: string;
    subtitle: string;
    issues: { field?: string; message: string }[];
    allowOverride?: boolean;
  }>({
    isOpen: false,
    mode: 'incomplete',
    title: '',
    subtitle: '',
    issues: [],
    allowOverride: false,
  });

  // Map Pin & Minimal HUD CAD Shape Drawing state (up to 24x)
  const [pinCoords, setPinCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [hasTappedMap, setHasTappedMap] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [showCenterCrosshair, setShowCenterCrosshair] = useState(true);
  const [showMapToolsDrawer, setShowMapToolsDrawer] = useState(false);
  const [mobileDrawTool, setMobileDrawTool] = useState<MobileDrawTool>('pin');
  const [mobileShapeColor, setMobileShapeColor] = useState<string>(
    systemSettings.cadDefaults?.defaultShapeColor || '#2563eb'
  );
  const [mobileShapeFillOpacity, setMobileShapeFillOpacity] = useState<number>(0.25);
  const [mobileStrokeWidth, setMobileStrokeWidth] = useState<number>(
    systemSettings.cadDefaults?.defaultStrokeWidth || 2.5
  );
  const [mobileLineStyle, setMobileLineStyle] = useState<'solid' | 'dashed' | 'dash_dot'>('solid');
  const [drawnShape, setDrawnShape] = useState<PinAnnotationShape | null>(null);
  const [shapeStartPt, setShapeStartPt] = useState<{ x: number; y: number } | null>(null);
  const [blueprintNaturalDims, setBlueprintNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [captureVpDims, setCaptureVpDims] = useState<{ w: number; h: number } | null>(null);
  const [fullscreenVpDims, setFullscreenVpDims] = useState<{ w: number; h: number } | null>(null);
  const [fullscreenZoom, setFullscreenZoom] = useState(1);
  const [fullscreenPan, setFullscreenPan] = useState({ x: 0, y: 0 });
  const [isDraggingPinVisual, setIsDraggingPinVisual] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState(false);
  const [pinLockHint, setPinLockHint] = useState<string | null>(null);
  const [explorerVpDims, setExplorerVpDims] = useState<{ w: number; h: number } | null>(null);

  // Explorer Map tab state
  const [explorerZoom, setExplorerZoom] = useState(1);
  const [explorerPan, setExplorerPan] = useState({ x: 0, y: 0 });
  const [selectedMapObs, setSelectedMapObs] = useState<Observation | null>(null);
  const [draftExplorerPin, setDraftExplorerPin] = useState<{ x: number; y: number } | null>(null);

  // Camera & Photo Markup state
  const [capturedPhotos, setCapturedPhotos] = useState<DraftCapturedPhoto[]>([]);
  const [markupPhotoId, setMarkupPhotoId] = useState<string | null>(null);

  // Voice + Engineering AI tools state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [aiNoteBusy, setAiNoteBusy] = useState<'polish' | 'translate' | 'classify' | null>(null);
  const [voiceFeedback, setVoiceFeedback] = useState<{ type: 'ok' | 'error' | 'info'; text: string } | null>(null);

  // AI Tool Bridge Console, Session Token & QR state
  const [aiCommandText, setAiCommandText] = useState('');
  const [aiCommandBusy, setAiCommandBusy] = useState(false);
  const [aiCommandResult, setAiCommandResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedBridgeEndpoint, setCopiedBridgeEndpoint] = useState(false);
  const [copiedBridgeBundle, setCopiedBridgeBundle] = useState(false);
  const [copiedCurlCmd, setCopiedCurlCmd] = useState(false);
  const [showBridgeToken, setShowBridgeToken] = useState(false);
  const [showAdvancedAiPairing, setShowAdvancedAiPairing] = useState(false);
  const [bridgeQrDataUrl, setBridgeQrDataUrl] = useState<string | null>(null);

  // Quick Field Verify / Re-open (Before / After Closure Loop) state
  const [verifyTargetObs, setVerifyTargetObs] = useState<Observation | null>(null);
  const [verifyNextStatus, setVerifyNextStatus] = useState<'verified' | 'closed' | 'reopened'>('closed');
  const [verifyComment, setVerifyComment] = useState('');
  const [verifyPhotoDraft, setVerifyPhotoDraft] = useState<DraftCapturedPhoto | null>(null);
  const [verifyMarkupOpen, setVerifyMarkupOpen] = useState(false);
  const [isSavingVerify, setIsSavingVerify] = useState(false);
  const [verifyAiBusy, setVerifyAiBusy] = useState(false);
  const verifyCameraInputRef = useRef<HTMLInputElement | null>(null);

  const voiceRecorderRef = useRef<UniversalVoiceRecorder | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef<string>('');
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const captureMapContainerRef = useRef<HTMLDivElement | null>(null);
  const fullscreenMapContainerRef = useRef<HTMLDivElement | null>(null);
  const explorerMapContainerRef = useRef<HTMLDivElement | null>(null);
  const captureImgRef = useRef<HTMLImageElement | null>(null);
  const fullscreenImgRef = useRef<HTMLImageElement | null>(null);
  const explorerImgRef = useRef<HTMLImageElement | null>(null);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const fullscreenDragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const isDraggingActivePinRef = useRef(false);
  const isDraggingFullscreenPinRef = useRef(false);
  const pinchRef = useRef<{ startDist: number; startZoom: number; startPanX: number; startPanY: number; active: boolean } | null>(null);
  const pinchCooldownUntilRef = useRef<number>(0);
  const activeTouchCountRef = useRef<number>(0);
  const pinLockHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gpsCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number; capturedAt?: string } | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          gpsCoordsRef.current = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: Math.round(pos.coords.accuracy),
            capturedAt: new Date().toISOString(),
          };
        },
        () => {
          // non-blocking optional GPS capture
        },
        { enableHighAccuracy: false, maximumAge: 120_000, timeout: 4000 }
      );
    } catch {
      // ignore
    }
  }, []);

  const [isSaving, setIsSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [showSuccessCheckModal, setShowSuccessCheckModal] = useState<{ serial: string; module: MobileTargetModule } | null>(null);
  const [linkCopiedToast, setLinkCopiedToast] = useState(false);
  const [copiedHostToast, setCopiedHostToast] = useState(false);
  const [offlineSyncMsg, setOfflineSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isMergingOffline, setIsMergingOffline] = useState(false);
  const [selectedCapturePinId, setSelectedCapturePinId] = useState<string | null>(null);
  const [localCacheKB, setLocalCacheKB] = useState<number | null>(null);
  const [cacheClearing, setCacheClearing] = useState(false);
  const [cacheActionNotice, setCacheActionNotice] = useState<string | null>(null);
  const [offlineAuthGuardMsg, setOfflineAuthGuardMsg] = useState<string | null>(null);
  const [blueprintCacheState, setBlueprintCacheState] = useState<'unknown' | 'cached' | 'not_cached' | 'caching'>('unknown');
  const [showAllSyncQueue, setShowAllSyncQueue] = useState(false);

  const captureViewRef = useRef({ scale: mapZoom, x: mapPan.x, y: mapPan.y });
  const explorerViewRef = useRef({ scale: explorerZoom, x: explorerPan.x, y: explorerPan.y });
  const fullscreenViewRef = useRef({ scale: fullscreenZoom, x: fullscreenPan.x, y: fullscreenPan.y });
  captureViewRef.current = { scale: mapZoom, x: mapPan.x, y: mapPan.y };
  explorerViewRef.current = { scale: explorerZoom, x: explorerPan.x, y: explorerPan.y };
  fullscreenViewRef.current = { scale: fullscreenZoom, x: fullscreenPan.x, y: fullscreenPan.y };

  const MOBILE_DRAFT_KEY = 'gem_mobile_draft_v1';
  const MOBILE_LOCAL_PINS_KEY = 'gem_mobile_local_pins_v1';

  // Local persistent state for map pins placed in mobile field view until a manual sync is performed
  const [localMapPins, setLocalMapPins] = useState<LocalPendingMapPin[]>(() => {
    try {
      const raw = localStorage.getItem(MOBILE_LOCAL_PINS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter(
            (p) =>
              p &&
              typeof p.id === 'string' &&
              p.pin &&
              typeof p.pin.x === 'number' &&
              typeof p.pin.y === 'number'
          )
        : [];
    } catch {
      return [];
    }
  });
  const lastClearedFullSyncRef = useRef<string | null>(lastSyncSummary?.syncedAt || null);

  useEffect(() => {
    try {
      if (localMapPins.length === 0) {
        localStorage.removeItem(MOBILE_LOCAL_PINS_KEY);
      } else {
        localStorage.setItem(MOBILE_LOCAL_PINS_KEY, JSON.stringify(localMapPins));
      }
    } catch {}
  }, [localMapPins]);

  // Clear local cached map pins only when a manual sync succeeds
  useEffect(() => {
    const syncedAt = lastSyncSummary?.syncedAt;
    if (!syncedAt || syncedAt === lastClearedFullSyncRef.current) return;
    if (pendingSyncCount === 0) {
      lastClearedFullSyncRef.current = syncedAt;
      setLocalMapPins([]);
      try {
        localStorage.removeItem(MOBILE_LOCAL_PINS_KEY);
      } catch {}
    } else {
      const syncedObsIds = new Set(
        observations.filter((o) => o.syncStatus === 'synced').map((o) => o.id)
      );
      if (syncedObsIds.size > 0) {
        setLocalMapPins((prev) =>
          prev.filter((lp) => !lp.observationId || !syncedObsIds.has(lp.observationId))
        );
      }
    }
  }, [lastSyncSummary?.syncedAt, pendingSyncCount, observations]);

  // Restore unsaved field draft automatically after refresh / offline interrupt
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MOBILE_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        if (typeof d.noteText === 'string' && d.noteText) setNoteText(d.noteText);
        if (typeof d.customTitle === 'string' && d.customTitle) setCustomTitle(d.customTitle);
        if (typeof d.disciplineId === 'string' && d.disciplineId) setDisciplineId(d.disciplineId);
        if (typeof d.subDiscipline === 'string') setSubDiscipline(d.subDiscipline);
        if (typeof d.locationZone === 'string' && d.locationZone) setLocationZone(d.locationZone);
        if (typeof d.contractor === 'string') setContractor(d.contractor);
        if (d.pinCoords && typeof d.pinCoords.x === 'number' && typeof d.pinCoords.y === 'number') {
          setPinCoords(d.pinCoords);
        }
        if (typeof d.hasTappedMap === 'boolean') setHasTappedMap(d.hasTappedMap);
        if (d.drawnShape) setDrawnShape(d.drawnShape);
      }
    } catch {}
  }, []);

  // Persist current in-progress observation text & pin position safely offline
  useEffect(() => {
    try {
      if (!noteText.trim() && !customTitle.trim() && !hasTappedMap && !drawnShape) {
        localStorage.removeItem(MOBILE_DRAFT_KEY);
        return;
      }
      localStorage.setItem(
        MOBILE_DRAFT_KEY,
        JSON.stringify({
          noteText,
          customTitle,
          disciplineId,
          subDiscipline,
          locationZone,
          contractor,
          pinCoords,
          hasTappedMap,
          drawnShape,
          savedAt: Date.now(),
        })
      );
    } catch {}
  }, [noteText, customTitle, disciplineId, subDiscipline, locationZone, contractor, pinCoords, hasTappedMap, drawnShape]);

  // Lock document scroll while Fullscreen Blueprint or Map Explorer Modal is active so mobile viewport never jumps or shrinks
  useEffect(() => {
    if (!isMapExpanded && !isExplorerExpanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMapExpanded, isExplorerExpanded]);

  const [notesFilter, setNotesFilter] = useState<NotesFilterMode>('all');
  const [notesStatusFilter, setNotesStatusFilter] = useState<NotesStatusFilter>('all');
  const [notesDisciplineFilter, setNotesDisciplineFilter] = useState<string>('all');
  const [notesSearch, setNotesSearch] = useState('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const topScrollRef = useRef<HTMLDivElement | null>(null);

  const aiBridgePerms: AIToolPermissions = {
    ...DEFAULT_AI_PERMISSIONS,
    ...(systemSettings.aiToolBridge?.permissions || {}),
  };
  const aiBridgeEnabled = systemSettings.aiToolBridge?.enabled !== false;

  const updateAiPermission = (key: keyof AIToolPermissions, value: boolean) => {
    if (!onUpdateSystemSettings) return;
    onUpdateSystemSettings((prev) => ({
      ...prev,
      aiToolBridge: {
        enabled: prev.aiToolBridge?.enabled !== false,
        connectorName: prev.aiToolBridge?.connectorName || 'GEM AI Agent Bridge',
        bridgeToken: prev.aiToolBridge?.bridgeToken || 'gem-ai-bridge-v1',
        permissions: {
          ...DEFAULT_AI_PERMISSIONS,
          ...(prev.aiToolBridge?.permissions || {}),
          [key]: value,
        },
        lastCommandAt: prev.aiToolBridge?.lastCommandAt,
      },
    }));
  };

  const toggleAiBridgeMaster = (enabled: boolean) => {
    if (!onUpdateSystemSettings) return;
    onUpdateSystemSettings((prev) => ({
      ...prev,
      aiToolBridge: {
        enabled,
        connectorName: prev.aiToolBridge?.connectorName || 'GEM AI Agent Bridge',
        bridgeToken: prev.aiToolBridge?.bridgeToken || 'gem-ai-bridge-v1',
        permissions: {
          ...DEFAULT_AI_PERMISSIONS,
          ...(prev.aiToolBridge?.permissions || {}),
        },
        lastCommandAt: prev.aiToolBridge?.lastCommandAt,
      },
    }));
  };

  const activeBridgeToken = systemSettings.aiToolBridge?.bridgeToken || 'gem-ai-bridge-v1';

  const rotateAiBridgeToken = () => {
    if (!onUpdateSystemSettings) return;
    const rand = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
    const nextToken = `gem_ai_${rand}`;
    onUpdateSystemSettings((prev) => ({
      ...prev,
      aiToolBridge: {
        enabled: prev.aiToolBridge?.enabled !== false,
        connectorName: prev.aiToolBridge?.connectorName || 'GEM AI Agent Bridge',
        bridgeToken: nextToken,
        permissions: {
          ...DEFAULT_AI_PERMISSIONS,
          ...(prev.aiToolBridge?.permissions || {}),
        },
        lastCommandAt: new Date().toISOString(),
      },
    }));
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handshake = JSON.stringify({
      service: 'GEM AI Agent Bridge',
      capabilities: `${window.location.origin}/api/ai-bridge/capabilities`,
      execute: `${window.location.origin}/api/ai-bridge/execute`,
      tokenHeader: 'x-gem-bridge-token',
      bridgeToken: activeBridgeToken,
      permissions: aiBridgePerms,
    });
    QRCode.toDataURL(handshake, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setBridgeQrDataUrl(url))
      .catch(() => setBridgeQrDataUrl(null));
  }, [
    activeBridgeToken,
    aiBridgePerms.readProjectData,
    aiBridgePerms.createObservations,
    aiBridgePerms.editObservations,
    aiBridgePerms.translateAndPolish,
    aiBridgePerms.routePhotos,
    aiBridgePerms.triggerSyncAndReports,
  ]);

  // Safe sub-tab switching + Android hardware Back trapping so Back stays inside PWA
  const switchMobileTab = (next: MobileSubTab) => {
    setMobileTab((prev) => {
      if (prev !== next) {
        try {
          window.history.pushState({ mobileSubTab: next }, '');
        } catch {}
      }
      return next;
    });
  };

  useEffect(() => {
    const onPop = () => {
      if (lightboxPhoto) {
        setLightboxPhoto(null);
        window.history.pushState({ mobileSubTab: mobileTab }, '');
        return;
      }
      if (markupPhotoId) {
        setMarkupPhotoId(null);
        window.history.pushState({ mobileSubTab: mobileTab }, '');
        return;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
        window.history.pushState({ mobileSubTab: mobileTab }, '');
        return;
      }
      if (isMapExpanded) {
        setIsMapExpanded(false);
        window.history.pushState({ mobileSubTab: mobileTab }, '');
        return;
      }
      if (isExplorerExpanded) {
        setIsExplorerExpanded(false);
        window.history.pushState({ mobileSubTab: mobileTab }, '');
        return;
      }
      if (mobileTab !== 'capture') {
        setMobileTab('capture');
        window.history.pushState({ mobileSubTab: 'capture' }, '');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [mobileTab, drawerOpen, isMapExpanded, isExplorerExpanded, markupPhotoId, lightboxPhoto]);

  const selectedDiscipline = useMemo(
    () => disciplines.find((d) => d.id === disciplineId) || disciplines[0],
    [disciplines, disciplineId]
  );

  const availableSubDisciplines = useMemo(() => {
    const map = systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES;
    const base = map[disciplineId] || DEFAULT_SUB_DISCIPLINES[disciplineId] || [];
    if (subDiscipline && !base.includes(subDiscipline)) {
      return [subDiscipline, ...base];
    }
    return base;
  }, [systemSettings.customSubDisciplines, disciplineId, subDiscipline]);

  const handleSelectDiscipline = (newId: string) => {
    setDisciplineId(newId);
    const list = systemSettings.customSubDisciplines?.[newId] || DEFAULT_SUB_DISCIPLINES[newId] || [];
    if (list.length > 0 && !list.includes(subDiscipline)) {
      setSubDiscipline(list[0]);
    }
  };

  const snagOnlyObservations = useMemo(
    () => observations.filter((o) => o.targetModule !== 'photo_report'),
    [observations]
  );

  // Merge explicitly stored local pins with any pending_sync observations (deduplicated until manual sync completes)
  const localPendingMapPins = useMemo<LocalPendingMapPin[]>(() => {
    const syncedObsIds = new Set(
      snagOnlyObservations.filter((o) => o.syncStatus === 'synced').map((o) => o.id)
    );
    const byObsKey = new Map<string, LocalPendingMapPin>();
    for (const lp of localMapPins) {
      if (lp.observationId && syncedObsIds.has(lp.observationId)) continue;
      byObsKey.set(lp.observationId || lp.id, lp);
    }
    for (const obs of snagOnlyObservations) {
      if ((obs.syncStatus === 'pending_sync' || obs.syncStatus === 'local_only') && !byObsKey.has(obs.id)) {
        const disc = disciplines.find((d) => d.id === obs.disciplineId);
        byObsKey.set(obs.id, {
          id: `obs-pin-${obs.id}`,
          observationId: obs.id,
          serialNumber: obs.serialNumber,
          disciplineId: obs.disciplineId,
          color: disc?.color || '#f59e0b',
          pin: obs.pin,
          shape: obs.annotationShape || null,
          locationZone: obs.locationZone,
          createdAt: obs.updatedAt || obs.createdAt,
        });
      }
    }
    return Array.from(byObsKey.values());
  }, [localMapPins, snagOnlyObservations, disciplines]);

  const localPendingObsIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const lp of localPendingMapPins) {
      if (lp.observationId) set.add(lp.observationId);
    }
    return set;
  }, [localPendingMapPins]);

  const syncedBackgroundObs = useMemo(
    () => snagOnlyObservations.filter((obs) => !localPendingObsIdSet.has(obs.id)).slice(0, 140),
    [snagOnlyObservations, localPendingObsIdSet]
  );

  const clusterCaptureSynced = useMemo(
    () => clusterBlueprintPins(syncedBackgroundObs, mapZoom, 4.4),
    [syncedBackgroundObs, mapZoom]
  );

  const clusterCaptureLocal = useMemo(
    () => clusterBlueprintPins(localPendingMapPins, mapZoom, 4.2),
    [localPendingMapPins, mapZoom]
  );

  const clusterFullscreenSynced = useMemo(
    () => clusterBlueprintPins(syncedBackgroundObs, fullscreenZoom, 4.4),
    [syncedBackgroundObs, fullscreenZoom]
  );

  const clusterFullscreenLocal = useMemo(
    () => clusterBlueprintPins(localPendingMapPins, fullscreenZoom, 4.2),
    [localPendingMapPins, fullscreenZoom]
  );

  const clusterExplorerAll = useMemo(
    () => clusterBlueprintPins(snagOnlyObservations, explorerZoom, 4.2),
    [snagOnlyObservations, explorerZoom]
  );

  useEffect(() => {
    let active = true;
    calculateStorageFootprintKB()
      .then((res) => {
        if (active) setLocalCacheKB(res.totalKB);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [observations.length, dailyPhotos.length, pendingSyncCount, mobileTab]);

  const activeBlueprintUrl = useMemo(
    () => project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif',
    [project.blueprintUrl]
  );

  useEffect(() => {
    let cancelled = false;
    const checkBlueprintCached = async () => {
      if (activeBlueprintUrl.startsWith('data:')) {
        if (!cancelled) setBlueprintCacheState('cached');
        return;
      }
      if (typeof window === 'undefined' || !('caches' in window)) {
        if (!cancelled) setBlueprintCacheState('not_cached');
        return;
      }
      try {
        const hit = await window.caches.match(activeBlueprintUrl);
        if (!cancelled) setBlueprintCacheState(hit ? 'cached' : 'not_cached');
      } catch {
        if (!cancelled) setBlueprintCacheState('not_cached');
      }
    };
    void checkBlueprintCached();
    return () => {
      cancelled = true;
    };
  }, [activeBlueprintUrl]);

  const handleCacheOfflineBlueprint = async () => {
    if (blueprintCacheState === 'caching') return;
    setBlueprintCacheState('caching');
    try {
      const assetsToCache = [
        activeBlueprintUrl,
        project.logoUrl?.trim() || '/assets/aistudio/gem_official_logo.jpg',
        '/assets/aistudio/hill_ehaf_official_logo.jpg',
      ].filter((u) => Boolean(u) && !u.startsWith('data:'));

      if (typeof window !== 'undefined' && 'caches' in window && assetsToCache.length > 0) {
        const cache = await window.caches.open('gem-offline-blueprints-v1');
        for (const assetUrl of assetsToCache) {
          try {
            const resp = await fetch(assetUrl, { cache: 'reload' });
            if (resp.ok) {
              await cache.put(assetUrl, resp.clone());
            }
          } catch {
            // Keep trying remaining assets
          }
        }
      }

      // Warm browser decode cache for instant offline rendering
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = activeBlueprintUrl;
      });

      setBlueprintCacheState('cached');
      setCacheActionNotice(
        isAr
          ? 'تم تجهيز لوحة المشروع والشعارات في الذاكرة المحلية للعمل بدون إنترنت.'
          : 'Project blueprint and logos cached locally for offline field work.'
      );
    } catch {
      setBlueprintCacheState('not_cached');
    }
  };

  const handleClearLocalCache = async () => {
    if (cacheClearing) return;
    setCacheClearing(true);
    try {
      const res = await clearLocalCacheOnly();
      const after = await calculateStorageFootprintKB();
      setLocalCacheKB(after.totalKB);
      setCacheActionNotice(
        isAr
          ? `تم مسح الكاش المؤقت فقط (${res.freedKB} ك.ب) مع الإبقاء على ${res.preservedPendingOps} عملية معلّقة وسجلات السحابة.`
          : `Cleared temporary cache only (${res.freedKB} KB); preserved ${res.preservedPendingOps} pending ops & cloud records.`
      );
    } finally {
      setCacheClearing(false);
    }
  };

  const handleSafeCloudAuthOrSync = () => {
    if (!isOnline) {
      setOfflineAuthGuardMsg(
        isAr
          ? 'لا يوجد اتصال بالإنترنت. تسجيل الدخول لأول مرة أو سحب بيانات غير مخزنة يتطلب اتصالاً؛ العمل المحلي والحفظ الأوفلاين مستمران بأمان.'
          : 'You are offline. First-time sign-in or fetching uncached cloud records requires internet; local capture continues working offline.'
      );
      return;
    }
    setOfflineAuthGuardMsg(null);
    if (cloudUser) {
      void onTriggerSync(true);
    } else {
      void onSignInGoogle();
    }
  };

  const focusClusterOnCanvas = (
    center: { x: number; y: number },
    curZoom: number,
    baseSize: { w: number; h: number } | null,
    setZoomFn: React.Dispatch<React.SetStateAction<number>>,
    setPanFn: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    const nextZoom = clampZoom(Math.max(curZoom * 1.85, 2.5));
    setZoomFn(nextZoom);
    if (baseSize) {
      const scaledW = baseSize.w * nextZoom;
      const scaledH = baseSize.h * nextZoom;
      setPanFn({
        x: -Math.round(((center.x - 50) / 100) * scaledW),
        y: -Math.round(((center.y - 50) / 100) * scaledH),
      });
    }
  };

  const nextSerial = useMemo(
    () => generateNextSerial(selectedDiscipline?.code || 'ARC', snagOnlyObservations),
    [selectedDiscipline?.code, snagOnlyObservations]
  );

  const stats = useMemo(() => {
    const todayObs = snagOnlyObservations.filter(
      (o) => o.createdAt === todayIso || (o.updatedAt && o.updatedAt.startsWith(todayIso))
    );
    const openGroupObs = snagOnlyObservations.filter(
      (o) => o.status === 'open' || o.status === 'reopened'
    );
    const inProgressObs = snagOnlyObservations.filter(
      (o) => o.status === 'in_progress'
    );
    const openObs = snagOnlyObservations.filter(
      (o) => o.status === 'open' || o.status === 'in_progress' || o.status === 'reopened'
    );
    const closedObs = snagOnlyObservations.filter(
      (o) => o.status === 'closed' || o.status === 'verified'
    );
    const mobileObs = snagOnlyObservations.filter((o) => o.sourceDevice === 'mobile_field');
    const pendingObs = snagOnlyObservations.filter((o) => o.syncStatus === 'pending_sync' || o.syncStatus === 'local_only');
    const todayReportPhotos = dailyPhotos.filter((p) => p.date === todayIso && p.targetModule === 'photo_report').length;
    const snagPhotosCount = dailyPhotos.filter(
      (p) => p.targetModule === 'snaglist' || Boolean(p.linkedObservationId)
    ).length;
    return {
      todayCount: todayObs.length + todayReportPhotos,
      openGroupCount: openGroupObs.length,
      inProgressCount: inProgressObs.length,
      openCount: openObs.length,
      closedCount: closedObs.length,
      totalCount: snagOnlyObservations.length,
      mobileCount: mobileObs.length,
      pendingObsCount: pendingObs.length,
      snagPhotosCount,
      photoReportCount: dailyPhotos.filter((p) => p.targetModule === 'photo_report').length,
    };
  }, [snagOnlyObservations, dailyPhotos, todayIso]);

  const recentObservations = useMemo(
    () =>
      [...snagOnlyObservations]
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
        .slice(0, 5),
    [snagOnlyObservations]
  );

  const filteredObservations = useMemo(() => {
    const q = notesSearch.trim();
    return snagOnlyObservations.filter((obs) => {
      if (notesFilter === 'today') {
        const isToday = obs.createdAt === todayIso || Boolean(obs.updatedAt && obs.updatedAt.startsWith(todayIso));
        if (!isToday) return false;
      } else if (notesFilter === 'mobile') {
        if (obs.sourceDevice !== 'mobile_field') return false;
      } else if (notesFilter === 'pending') {
        if (obs.syncStatus !== 'pending_sync' && obs.syncStatus !== 'local_only') return false;
      }

      if (notesStatusFilter === 'open_group') {
        if (obs.status !== 'open' && obs.status !== 'reopened') return false;
      } else if (notesStatusFilter === 'closed_group') {
        if (obs.status !== 'closed' && obs.status !== 'verified') return false;
      } else if (notesStatusFilter !== 'all' && obs.status !== notesStatusFilter) {
        return false;
      }
      if (notesDisciplineFilter !== 'all' && obs.disciplineId !== notesDisciplineFilter) return false;

      if (q) {
        return matchesFuzzyArabic(
          q,
          obs.serialNumber,
          obs.title,
          obs.description,
          obs.subDiscipline,
          obs.locationZone,
          (obs.tags || []).join(' ')
        );
      }
      return true;
    });
  }, [snagOnlyObservations, notesFilter, notesStatusFilter, notesDisciplineFilter, notesSearch, todayIso]);

  const obsSerialById = useMemo(
    () => new Map(observations.map((o) => [o.id, o.serialNumber])),
    [observations]
  );

  const resolveMobilePhotoSerial = (p: DailyPhoto): string | undefined => {
    if (p.linkedSerialNumber) return p.linkedSerialNumber;
    if (p.linkedObservationId && obsSerialById.has(p.linkedObservationId)) {
      return obsSerialById.get(p.linkedObservationId);
    }
    const kwMatch = (p.keywords || []).find((k) => /^[A-Z]{2,5}-\d{3,4}$/i.test(k.trim()));
    if (kwMatch) return kwMatch.trim().toUpperCase();
    const capMatch = (p.caption || '').match(/\b([A-Z]{2,5}-\d{3,4})\b/i);
    return capMatch ? capMatch[1].toUpperCase() : undefined;
  };

  const resolveMobilePhotoSection = (p: DailyPhoto): MobileTargetModule => {
    if (p.targetModule) return p.targetModule;
    if (p.keywords?.includes('target:photo_report')) return 'photo_report';
    if (p.keywords?.includes('target:ir') || p.linkedIrReference) return 'ir';
    if (p.linkedObservationId || p.keywords?.includes('target:snaglist')) return 'snaglist';
    return 'gallery';
  };

  const formatTime12h = (timeStr?: string): string => {
    if (!timeStr) return isAr ? '12:00 م' : '12:00 PM';
    const m = timeStr.match(/(\d{1,2}):(\d{2})/);
    if (!m) return timeStr;
    let h = parseInt(m[1], 10);
    const min = m[2];
    const ampm = h >= 12 ? (isAr ? 'م' : 'PM') : (isAr ? 'ص' : 'AM');
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
  };

  const mobileGalleryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: dailyPhotos.length };
    for (const d of disciplines) counts[d.id] = 0;
    for (const p of dailyPhotos) {
      if (p.disciplineId && counts[p.disciplineId] !== undefined) {
        counts[p.disciplineId] += 1;
      }
    }
    return counts;
  }, [dailyPhotos, disciplines]);

  const mobileGalleryPhotos = useMemo(() => {
    const q = mobileGallerySearch.trim();
    return [...dailyPhotos]
      .filter((p) => {
        if (mobileGalleryDisc !== 'all' && p.disciplineId !== mobileGalleryDisc) return false;
        if (!q) return true;
        const serial = resolveMobilePhotoSerial(p) || '';
        return matchesFuzzyArabic(q, serial, p.date, p.time, p.zone, p.caption, p.subDiscipline);
      })
      .sort((a, b) => {
        const ka = `${a.date || '0000-00-00'}T${a.time || '00:00'}`;
        const kb = `${b.date || '0000-00-00'}T${b.time || '00:00'}`;
        return mobileGallerySort === 'oldest' ? ka.localeCompare(kb) : kb.localeCompare(ka);
      });
  }, [dailyPhotos, mobileGalleryDisc, mobileGallerySort, mobileGallerySearch, obsSerialById]);

  const markupTargetPhoto = useMemo(
    () => capturedPhotos.find((p) => p.id === markupPhotoId) || null,
    [capturedPhotos, markupPhotoId]
  );

  // Track exact map viewport dimensions for 1:1 sharpness and exact coordinate accuracy
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observers: ResizeObserver[] = [];

    if (captureMapContainerRef.current) {
      const el = captureMapContainerRef.current;
      const update = () => {
        if (el.clientWidth > 0 && el.clientHeight > 0) {
          setCaptureVpDims({ w: el.clientWidth, h: el.clientHeight });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      observers.push(ro);
    }

    if (fullscreenMapContainerRef.current) {
      const el = fullscreenMapContainerRef.current;
      const update = () => {
        if (el.clientWidth > 0 && el.clientHeight > 0) {
          setFullscreenVpDims({ w: el.clientWidth, h: el.clientHeight });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      observers.push(ro);
    }

    if (explorerMapContainerRef.current) {
      const el = explorerMapContainerRef.current;
      const update = () => {
        if (el.clientWidth > 0 && el.clientHeight > 0) {
          setExplorerVpDims({ w: el.clientWidth, h: el.clientHeight });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      observers.push(ro);
    }

    return () => {
      observers.forEach((ro) => ro.disconnect());
    };
  }, [mobileTab, isMapExpanded, isExplorerExpanded, targetModule]);

  const computeFittedSize = (vpDims: { w: number; h: number } | null) => {
    if (!blueprintNaturalDims || !vpDims || blueprintNaturalDims.w <= 0 || blueprintNaturalDims.h <= 0) {
      return null;
    }
    const fit = Math.min((vpDims.w * 0.99) / blueprintNaturalDims.w, (vpDims.h * 0.98) / blueprintNaturalDims.h);
    return {
      w: Math.max(100, Math.floor(blueprintNaturalDims.w * fit)),
      h: Math.max(80, Math.floor(blueprintNaturalDims.h * fit)),
    };
  };

  const baseCaptureSize = useMemo(
    () => computeFittedSize(captureVpDims),
    [blueprintNaturalDims, captureVpDims]
  );
  const baseFullscreenSize = useMemo(
    () => computeFittedSize(fullscreenVpDims),
    [blueprintNaturalDims, fullscreenVpDims]
  );
  const baseExplorerSize = useMemo(
    () => computeFittedSize(explorerVpDims),
    [blueprintNaturalDims, explorerVpDims]
  );

  // Scale CSS layout width/height instead of CSS transform scale() so mobile GPUs rasterize blueprints razor-sharp up to 24x
  const zoomedCaptureStyle = useMemo(() => {
    if (!baseCaptureSize) return undefined;
    return {
      width: `${Math.round(baseCaptureSize.w * mapZoom)}px`,
      height: `${Math.round(baseCaptureSize.h * mapZoom)}px`,
      flexShrink: 0,
    };
  }, [baseCaptureSize, mapZoom]);

  const zoomedFullscreenStyle = useMemo(() => {
    if (!baseFullscreenSize) return undefined;
    return {
      width: `${Math.round(baseFullscreenSize.w * fullscreenZoom)}px`,
      height: `${Math.round(baseFullscreenSize.h * fullscreenZoom)}px`,
      flexShrink: 0,
    };
  }, [baseFullscreenSize, fullscreenZoom]);

  const zoomedExplorerStyle = useMemo(() => {
    if (!baseExplorerSize) return undefined;
    return {
      width: `${Math.round(baseExplorerSize.w * explorerZoom)}px`,
      height: `${Math.round(baseExplorerSize.h * explorerZoom)}px`,
      flexShrink: 0,
    };
  }, [baseExplorerSize, explorerZoom]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      try {
        speechRecognitionRef.current?.stop?.();
      } catch {}
      voiceRecorderRef.current?.cancel();
    };
  }, []);

  const applyClassificationResult = (
    cls: {
      title?: string;
      formalDescription?: string;
      summary?: string;
      disciplineId?: string;
      disciplineCode?: string;
      subDiscipline?: string;
      locationZone?: string;
    },
    sourceTextHint = ''
  ) => {
    const formal = String(cls.formalDescription || cls.summary || '').trim();
    if (formal) {
      setPreviousNoteBackup((prev) => (prev === null ? noteText : prev));
      setNoteText(formal);
    }
    if (cls.title) {
      setCustomTitle(String(cls.title).replace(/[.!?؟]+$/, '').slice(0, 120).trim());
    } else if (formal) {
      setCustomTitle(formal.replace(/[.!?؟]+$/, '').slice(0, 60).trim());
    }

    let nextDiscId = disciplineId;
    if (cls.disciplineId || cls.disciplineCode || sourceTextHint) {
      const matched = cls.disciplineId
        ? disciplines.find((d) => d.id === cls.disciplineId)
        : cls.disciplineCode
        ? disciplines.find((d) => {
            const codeUpper = String(cls.disciplineCode).toUpperCase();
            return (
              d.code.toUpperCase() === codeUpper ||
              d.code.toUpperCase().startsWith(codeUpper.slice(0, 3)) ||
              codeUpper.startsWith(d.code.toUpperCase().slice(0, 3))
            );
          })
        : undefined;
      if (matched) {
        nextDiscId = matched.id;
        setDisciplineId(matched.id);
      } else if (cls.disciplineCode || cls.disciplineId) {
        const hit = matchDisciplineFromText(`${cls.disciplineCode || ''} ${cls.disciplineId || ''} ${sourceTextHint}`, disciplines);
        nextDiscId = hit.disciplineId;
        setDisciplineId(hit.disciplineId);
      }
    }

    const subMap = systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES;
    if (cls.subDiscipline && String(cls.subDiscipline).trim()) {
      const resolvedSub = matchSubDisciplineFromText(
        `${cls.subDiscipline} ${sourceTextHint}`,
        nextDiscId,
        subMap,
        String(cls.subDiscipline).trim()
      );
      setSubDiscipline(resolvedSub || String(cls.subDiscipline).trim());
    } else if (nextDiscId !== disciplineId) {
      const defaults = subMap[nextDiscId] || DEFAULT_SUB_DISCIPLINES[nextDiscId] || [];
      if (defaults[0]) setSubDiscipline(defaults[0]);
    }

    if (cls.locationZone && String(cls.locationZone).trim()) {
      const availableZones = Array.from(
        new Set(['Piazza', 'Recreation Garden', 'Sculpture Garden', ...systemSettings.customLocations])
      );
      const resolvedZone = matchZoneFromText(String(cls.locationZone), availableZones);
      setLocationZone(resolvedZone);
    }

    const fullCue = `${cls.title || ''} ${cls.formalDescription || ''} ${sourceTextHint}`.toLowerCase();
    if (/(حرج|طوارئ|خطير|فوري|ايقاف|إيقاف|critical|urgent|hazard|safety)/.test(fullCue)) {
      setPriority('critical');
    } else if (/(عاجل|عالي|مرتفع|مهم|هام|high|asap)/.test(fullCue)) {
      setPriority('high');
    } else if (/(بسيط|منخفض|ثانوي|low|minor)/.test(fullCue)) {
      setPriority('low');
    }

    const contractorsList = systemSettings.customContractors || [];
    if (contractorsList.length > 0 && fullCue.length > 2) {
      const matchedContractor = contractorsList.find((c) => {
        const token = c.trim().toLowerCase().split(/\s+/)[0];
        return token.length >= 3 && fullCue.includes(token);
      });
      if (matchedContractor) {
        setContractor(matchedContractor);
      }
    }
  };

  const applyClassificationFromText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const subMap = systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES;
    const availableZones = Array.from(
      new Set(['Piazza', 'Recreation Garden', 'Sculpture Garden', ...systemSettings.customLocations])
    );

    // Deterministic immediate local parse so structured cues always populate even offline or on network hiccup
    const localParsed = parseStructuredSiteDictation(clean, {
      disciplines,
      subDisciplinesMap: subMap,
      zones: availableZones,
    });

    if (!isOnline) {
      applyClassificationResult(localParsed, clean);
      setVoiceFeedback({
        type: 'ok',
        text: isAr
          ? 'تم تصنيف البند والقطاع وإعادة الصياغة الهندسية محلياً (أوفلاين)'
          : 'Auto-filled fields & formatted locally (offline)',
      });
      return;
    }

    setAiNoteBusy('classify');
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'whatsapp_classify',
          text: clean,
          context: {
            disciplines: disciplines.map((d) => ({ id: d.id, code: d.code, nameAr: d.nameAr, nameEn: d.nameEn })),
            subDisciplinesMap: subMap,
            zones: availableZones,
          },
        }),
      });
      if (!res.ok) {
        applyClassificationResult(localParsed, clean);
        setVoiceFeedback({
          type: 'ok',
          text: isAr ? 'تم استخراج الحقول وصياغة الملاحظة هندسياً' : 'Fields structured locally',
        });
        return;
      }
      const data = await res.json().catch(() => null);
      const rawRes = String(data?.result || '').trim();
      const jsonMatch = rawRes.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        applyClassificationResult(localParsed, clean);
        setVoiceFeedback({
          type: 'ok',
          text: isAr ? 'تم استخراج الحقول وصياغة الملاحظة هندسياً' : 'Fields structured',
        });
        return;
      }
      const parsed = JSON.parse(jsonMatch[0]);
      applyClassificationResult(parsed, clean);
      setVoiceFeedback({
        type: 'ok',
        text: isAr
          ? 'تم تصنيف البند ونوعه والقطاع وصياغة الوصف هندسياً'
          : 'Auto-filled Discipline, Trade, Zone & formal wording',
      });
    } catch {
      applyClassificationResult(localParsed, clean);
      setVoiceFeedback({
        type: 'ok',
        text: isAr ? 'تم استخراج الحقول وصياغة الملاحظة محلياً' : 'Structured locally',
      });
    } finally {
      setAiNoteBusy(null);
    }
  };

  const handlePolishNote = async () => {
    const clean = noteText.trim();
    if (!clean) return;
    // If user typed structured dictation cues ("البند ... والبند الفرعي ... والمنطقة ... وشرح الملاحظة ..."), route through full auto-classification!
    if (/(?:البند|بند\s+فرع[يى]|البند\s+الفرع[يى]|المنطق[ةه]|شرح\s+الملاحظ[ةه])/.test(clean)) {
      await applyClassificationFromText(clean);
      return;
    }
    setAiNoteBusy('polish');
    setVoiceFeedback(null);
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'format_formal',
          text: clean,
          context: { discipline: selectedDiscipline?.nameAr, zone: locationZone },
        }),
      });
      const data = await res.json().catch(() => null);
      const polished = String(data?.result || '').trim();
      if (res.ok && polished) {
        setPreviousNoteBackup(clean);
        setNoteText(polished);
        if (!customTitle.trim()) setCustomTitle(polished.slice(0, 65));
        setVoiceFeedback({
          type: 'ok',
          text: isAr ? 'تم تحسين وإعادة صياغة الملاحظة بأسلوب استشاري احترافي' : 'Rephrased into formal consultant style',
        });
      }
    } catch {
      const localParsed = parseStructuredSiteDictation(clean, {
        disciplines,
        subDisciplinesMap: systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES,
        zones: zoneOptions,
      });
      setPreviousNoteBackup(clean);
      setNoteText(localParsed.formalDescription);
      setVoiceFeedback({
        type: 'ok',
        text: isAr ? 'تم تحسين الصياغة محلياً.' : 'Formatted locally.',
      });
    } finally {
      setAiNoteBusy(null);
    }
  };

  const handleTranslateNote = async () => {
    const clean = noteText.trim();
    if (!clean) return;
    setAiNoteBusy('translate');
    setVoiceFeedback(null);
    try {
      const hasArabic = /[\u0600-\u06FF]/.test(clean);
      const targetLang = hasArabic ? 'en' : 'ar';
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'translate',
          text: clean,
          context: { inlineOnly: true, targetLang },
        }),
      });
      const data = await res.json().catch(() => null);
      const translated = String(data?.result || '').trim();
      if (res.ok && translated) {
        setPreviousNoteBackup(clean);
        setNoteText(translated);
        setVoiceFeedback({
          type: 'ok',
          text:
            targetLang === 'en'
              ? isAr ? 'تمت الترجمة الهندسية إلى الإنجليزية (اضغط تراجع للعودة)' : 'Translated to Engineering English'
              : isAr ? 'تمت الترجمة الهندسية إلى العربية الفصحى (اضغط تراجع للعودة)' : 'Translated to Engineering Arabic',
        });
      }
    } catch {
      setVoiceFeedback({ type: 'error', text: isAr ? 'تعذر الاتصال بالترجمة الهندسية.' : 'Translation failed.' });
    } finally {
      setAiNoteBusy(null);
    }
  };

  const handleUndoNoteTransform = () => {
    if (previousNoteBackup !== null) {
      setNoteText(previousNoteBackup);
      setPreviousNoteBackup(null);
      setVoiceFeedback({ type: 'info', text: isAr ? 'تم الرجوع إلى الصياغة السابقة' : 'Reverted note text' });
    }
  };

  const startSpeechRecognitionFallback = (): boolean => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return false;
    try {
      const rec = new SpeechRec();
      rec.lang = isAr ? 'ar-EG' : 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event: any) => {
        let assembled = '';
        for (let i = 0; i < event.results.length; i++) {
          const seg = String(event.results[i][0]?.transcript || '').trim();
          if (seg) assembled += (assembled ? ' ' : '') + seg;
        }
        if (assembled) {
          liveTranscriptRef.current = assembled;
          setNoteText(assembled);
        }
      };
      rec.onerror = () => {};
      rec.start();
      speechRecognitionRef.current = rec;
      return true;
    } catch {
      return false;
    }
  };

  const startVoiceRecording = async () => {
    setVoiceFeedback(null);
    liveTranscriptRef.current = '';
    setRecordingSeconds(0);
    setMicLevel(0);

    // Offline mode: use native SpeechRecognition if available (no server needed), otherwise guide to keyboard dictation
    if (!isOnline) {
      if (startSpeechRecognitionFallback()) {
        setIsRecording(true);
        recordTimerRef.current = setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
        return;
      }
      setSheetExpanded(true);
      setVoiceFeedback({
        type: 'info',
        text: isAr
          ? 'أنت الآن في وضع أوفلاين — اكتب أو أمْلِ الملاحظة بالأسفل وسيتم توزيعها وحفظها محلياً.'
          : 'Offline mode — type your note below to save locally.',
      });
      setTimeout(() => noteTextareaRef.current?.focus(), 100);
      return;
    }

    // Online mode: open ONLY UniversalVoiceRecorder so Android/iOS browsers never drop audio due to dual mic contention
    try {
      const recorder = new UniversalVoiceRecorder();
      await recorder.start((lvl) => setMicLevel(lvl));
      voiceRecorderRef.current = recorder;
    } catch (err: any) {
      if (!startSpeechRecognitionFallback()) {
        const msg =
          err?.message === 'MIC_UNSUPPORTED'
            ? isAr ? 'المتصفح لا يدعم الميكروفون مباشرة، اكتب الملاحظة في المربع.' : 'Mic unsupported.'
            : isAr ? 'يرجى السماح بالوصول للميكروفون من إعدادات المتصفح.' : 'Allow mic permission.';
        setVoiceFeedback({ type: 'error', text: msg });
        return;
      }
    }

    setIsRecording(true);
    recordTimerRef.current = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
  };

  const stopVoiceRecording = async () => {
    setIsRecording(false);
    setMicLevel(0);
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    try {
      speechRecognitionRef.current?.stop?.();
    } catch {}
    speechRecognitionRef.current = null;

    const recorder = voiceRecorderRef.current;
    voiceRecorderRef.current = null;
    if (!recorder) {
      const liveText = liveTranscriptRef.current.trim();
      if (liveText) {
        await applyClassificationFromText(liveText);
      } else {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? 'لم يتم التقاط صوت واضح، حاول التحدث بالقرب من المايك.' : 'No audio captured.',
        });
      }
      return;
    }

    setIsTranscribing(true);
    try {
      const recResult = await recorder.stop();
      const speechText = liveTranscriptRef.current.trim();

      if (recResult.durationMs < 300 && !speechText) {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? 'التسجيل قصير جداً — اضغط وتحدث ثم أوقف التسجيل.' : 'Recording too short.',
        });
        return;
      }

      let serverTranscript = '';
      let serverClassification: {
        title?: string;
        formalDescription?: string;
        disciplineId?: string;
        disciplineCode?: string;
        subDiscipline?: string;
        locationZone?: string;
      } | null = null;
      let serverErrorMsg: string | null = null;

      if (!isOnline) {
        if (speechText) {
          await applyClassificationFromText(speechText);
          return;
        }
        serverErrorMsg = isAr
          ? 'وضع أوفلاين: تم الاحتفاظ بالنص لتعديله أو حفظه محلياً.'
          : 'Offline mode: saved locally.';
      } else if (recResult.blob.size > 160) {
        try {
          const dataUrl = await blobToDataUrl(recResult.blob);
          const tRes = await authorizedFetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioDataUrl: dataUrl,
              mimeType: recResult.mimeType || 'audio/wav',
              classify: true,
              disciplines: disciplines.map((d) => ({ id: d.id, code: d.code, nameAr: d.nameAr, nameEn: d.nameEn })),
              subDisciplinesMap: systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES,
              zones: zoneOptions,
              transcriptHint: speechText,
            }),
          });
          const tData = await tRes.json().catch(() => null);
          if (tRes.ok && tData?.transcript && String(tData.transcript).trim().length > 0) {
            serverTranscript = String(tData.transcript).trim();
            serverClassification = tData.classification || null;
          } else if (!tRes.ok) {
            serverErrorMsg = tData?.message || `HTTP ${tRes.status}`;
          }
        } catch (netErr: any) {
          serverErrorMsg = netErr?.message || (isAr ? 'تعذر الاتصال بالخادم.' : 'Network error.');
        }
      }

      if (serverTranscript) {
        if (serverClassification) {
          setPreviousNoteBackup(serverTranscript);
          setNoteText(serverClassification.formalDescription || serverTranscript);
          applyClassificationResult(serverClassification, serverTranscript);
          setVoiceFeedback({
            type: 'ok',
            text: isAr
              ? 'تم التفريغ وصياغة الملاحظة هندسياً + تعبئة التخصص ونوع البند والموقع تلقائياً'
              : 'Transcribed, polished & auto-filled',
          });
        } else {
          await applyClassificationFromText(serverTranscript);
        }
      } else if (speechText) {
        await applyClassificationFromText(speechText);
      } else if (serverErrorMsg) {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? `تعذر التفريغ الصوتي: ${serverErrorMsg}` : `Transcription failed: ${serverErrorMsg}`,
        });
      } else {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? 'لم يتم التعرف على كلام واضح، اقترب من المايك أو اكتب الملاحظة.' : 'No speech detected.',
        });
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const processed: DraftCapturedPhoto[] = [];
    for (const file of files.slice(0, 8)) {
      try {
        const compressed = await compressImage(file, 1150, 1150, 0.76);
        const thumbnailUrl = await buildThumbnailDataUrl(compressed, 240);
        processed.push({
          id: `ph-mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          originalUrl: compressed,
          thumbnailUrl,
          caption: customTitle.trim() || noteText.trim().slice(0, 60) || locationZone,
        });
      } catch {}
    }

    if (processed.length > 0) {
      haptic('light');
      setCapturedPhotos((prev) => [...prev, ...processed].slice(0, 8));
    }
    e.target.value = '';
  };

  const clampZoom = (z: number) => Math.max(1, Math.min(MAX_ZOOM, Number(z.toFixed(2))));

  const applyZoomCentered = (
    targetZoom: number,
    prevZoom: number,
    setZoom: React.Dispatch<React.SetStateAction<number>>,
    setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    const clamped = clampZoom(targetZoom);
    if (clamped <= 1.01) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const ratio = clamped / Math.max(1, prevZoom);
    setZoom(clamped);
    setPan((prev) => ({ x: prev.x * ratio, y: prev.y * ratio }));
  };

  const lockCenterReticlePin = () => {
    const vp = captureMapContainerRef.current;
    const imgEl = captureImgRef.current;
    if (!vp || !imgEl) return;
    const vpRect = vp.getBoundingClientRect();
    const imgRect = imgEl.getBoundingClientRect();
    if (imgRect.width <= 0 || imgRect.height <= 0) return;

    const cx = vpRect.left + vpRect.width / 2;
    const cy = vpRect.top + vpRect.height / 2;
    const pctX = Number(Math.max(0, Math.min(100, ((cx - imgRect.left) / imgRect.width) * 100)).toFixed(3));
    const pctY = Number(Math.max(0, Math.min(100, ((cy - imgRect.top) / imgRect.height) * 100)).toFixed(3));

    haptic('medium');
    setPinCoords({ x: pctX, y: pctY });
    setHasTappedMap(true);
    if (mobileDrawTool !== 'pin') {
      const box = 4 / Math.max(1, Math.sqrt(mapZoom));
      const isLinear =
        mobileDrawTool === 'arrow' ||
        mobileDrawTool === 'double_arrow' ||
        mobileDrawTool === 'line' ||
        mobileDrawTool === 'ruler' ||
        mobileDrawTool === 'dimension' ||
        mobileDrawTool === 'centerline';
      setDrawnShape({
        kind: mobileDrawTool as AnnotationShapeType,
        points: isLinear
          ? [{ x: Math.max(0, pctX - box), y: Math.max(0, pctY - box) }, { x: pctX, y: pctY }]
          : [{ x: Math.max(0, pctX - box), y: Math.max(0, pctY - box) }, { x: Math.min(100, pctX + box), y: Math.min(100, pctY + box) }],
        strokeColor: mobileShapeColor || selectedDiscipline?.color || '#2563eb',
        fillColor: mobileShapeFillOpacity > 0 ? (mobileShapeColor || selectedDiscipline?.color || '#2563eb') : undefined,
        fillOpacity: mobileShapeFillOpacity,
        strokeWidth: mobileStrokeWidth,
        lineStyle: mobileDrawTool === 'centerline' ? 'dash_dot' : mobileDrawTool === 'hazard_zone' ? 'dashed' : mobileLineStyle,
        text:
          mobileDrawTool === 'textbox'
            ? customTitle.trim() || subDiscipline || locationZone
            : mobileDrawTool === 'stamp_badge'
            ? nextSerial || 'GEM'
            : undefined,
      });
    } else {
      setDrawnShape(null);
    }
  };

  const notifyPinLocked = () => {
    if (pinLockHintTimerRef.current) clearTimeout(pinLockHintTimerRef.current);
    setPinLockHint(
      isAr
        ? 'الدبوس مثبّت في مكانه 🔒 — اضغط «تحرير» إذا أردت تغيير موضعه'
        : 'Pin is locked 🔒 — Tap Unlock to reposition (zoom & pan remain active)'
    );
    pinLockHintTimerRef.current = setTimeout(() => setPinLockHint(null), 2600);
  };

  const openFullscreenPinEditor = (unlockPin = false) => {
    if (unlockPin) {
      setIsPinLocked(false);
    }
    setPinLockHint(null);
    setIsMapExpanded(true);
  };

  const centerFullscreenOnPin = (zoomOverride?: number) => {
    const z = zoomOverride ?? fullscreenZoom;
    if (!baseFullscreenSize || z <= 1.02) {
      setFullscreenPan({ x: 0, y: 0 });
      return;
    }
    const scaledW = baseFullscreenSize.w * z;
    const scaledH = baseFullscreenSize.h * z;
    const offsetX = ((pinCoords.x - 50) / 100) * scaledW;
    const offsetY = ((pinCoords.y - 50) / 100) * scaledH;
    setFullscreenPan({ x: -Math.round(offsetX), y: -Math.round(offsetY) });
  };

  const zoomFullscreenSmooth = (targetZoom: number) => {
    const clamped = clampZoom(targetZoom);
    if (clamped <= 1.01) {
      setFullscreenZoom(1);
      setFullscreenPan({ x: 0, y: 0 });
      return;
    }
    // When zooming in from fit view with an active pin, keep the pin centered cleanly
    if (fullscreenZoom <= 1.05 && Math.abs(fullscreenPan.x) < 4 && Math.abs(fullscreenPan.y) < 4) {
      setFullscreenZoom(clamped);
      centerFullscreenOnPin(clamped);
      return;
    }
    applyZoomCentered(clamped, fullscreenZoom, setFullscreenZoom, setFullscreenPan);
  };

  const handleMapTouchStart = (
    e: React.TouchEvent<HTMLDivElement>,
    currentZoom: number,
    currentPan: { x: number; y: number }
  ) => {
    activeTouchCountRef.current = e.touches.length;
    if (e.touches.length >= 2) {
      pinchCooldownUntilRef.current = Date.now() + 340;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = {
        startDist: Math.hypot(dx, dy) || 1,
        startZoom: currentZoom,
        startPanX: currentPan.x,
        startPanY: currentPan.y,
        active: true,
      };
      dragStartRef.current = null;
      fullscreenDragStartRef.current = null;
      isDraggingActivePinRef.current = false;
      isDraggingFullscreenPinRef.current = false;
      setIsDraggingPinVisual(false);
    }
  };

  const handleMapTouchMove = (
    e: React.TouchEvent<HTMLDivElement>,
    setZoom: React.Dispatch<React.SetStateAction<number>>,
    setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    activeTouchCountRef.current = e.touches.length;
    if (e.touches.length >= 2 && pinchRef.current?.active) {
      pinchCooldownUntilRef.current = Date.now() + 340;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZoom = clampZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      setZoom(nextZoom);
      if (nextZoom <= 1.02) {
        setPan({ x: 0, y: 0 });
      } else {
        const ratio = nextZoom / Math.max(1, pinchRef.current.startZoom);
        setPan({
          x: pinchRef.current.startPanX * ratio,
          y: pinchRef.current.startPanY * ratio,
        });
      }
    }
  };

  const handleMapTouchEnd = (e?: React.TouchEvent<HTMLDivElement>) => {
    const remaining = e ? e.touches.length : 0;
    activeTouchCountRef.current = remaining;
    if (pinchRef.current?.active || remaining < 2) {
      if (pinchRef.current?.active) {
        pinchCooldownUntilRef.current = Date.now() + 340;
      }
      pinchRef.current = null;
      dragStartRef.current = null;
      fullscreenDragStartRef.current = null;
    }
  };

  useEffect(() => {
    const bindCursorWheel = (
      el: HTMLDivElement | null,
      viewRef: React.MutableRefObject<{ scale: number; x: number; y: number }>,
      setZoom: React.Dispatch<React.SetStateAction<number>>,
      setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
    ) => {
      if (!el) return () => {};
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = el.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        const clampedDelta = Math.max(-180, Math.min(180, rawDelta));
        const factor = Math.pow(1.0022, -clampedDelta);
        const next = computeCursorCenteredZoom(viewRef.current, factor, { dx, dy }, 1, MAX_ZOOM);
        const clampedScale = next.scale <= 1.01 ? 1 : Number(next.scale.toFixed(2));
        const finalState =
          clampedScale === 1 ? { scale: 1, x: 0, y: 0 } : { scale: clampedScale, x: next.x, y: next.y };
        viewRef.current = finalState;
        setZoom(finalState.scale);
        setPan({ x: finalState.x, y: finalState.y });
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    };

    const cleanCapture = bindCursorWheel(captureMapContainerRef.current, captureViewRef, setMapZoom, setMapPan);
    const cleanExplorer = bindCursorWheel(explorerMapContainerRef.current, explorerViewRef, setExplorerZoom, setExplorerPan);
    const cleanFullscreen = bindCursorWheel(
      fullscreenMapContainerRef.current,
      fullscreenViewRef,
      setFullscreenZoom,
      setFullscreenPan
    );
    return () => {
      cleanCapture();
      cleanExplorer();
      cleanFullscreen();
    };
  }, [mobileTab, targetModule, isMapExpanded, isExplorerExpanded]);

  const getMapPctFromPointer = (clientX: number, clientY: number) => {
    const imgEl = captureImgRef.current;
    if (!imgEl) return null;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const pctX = ((clientX - rect.left) / rect.width) * 100;
    const pctY = ((clientY - rect.top) / rect.height) * 100;
    if (pctX < 0 || pctX > 100 || pctY < 0 || pctY > 100) return null;
    return { x: Number(pctX.toFixed(3)), y: Number(pctY.toFixed(3)) };
  };

  const nudgePin = (dx: number, dy: number) => {
    if (isPinLocked) {
      notifyPinLocked();
      return;
    }
    const scale = 1 / Math.max(1, Math.sqrt(fullscreenZoom));
    const stepX = Number((dx * scale).toFixed(3));
    const stepY = Number((dy * scale).toFixed(3));
    setPinCoords((prev) => ({
      x: Number(Math.max(0, Math.min(100, prev.x + stepX)).toFixed(3)),
      y: Number(Math.max(0, Math.min(100, prev.y + stepY)).toFixed(3)),
    }));
    setHasTappedMap(true);
  };

  const getFullscreenPctFromPointer = (clientX: number, clientY: number, clampBounds = false) => {
    const imgEl = fullscreenImgRef.current;
    if (!imgEl) return null;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    if (!clampBounds && (rawX < 0 || rawX > 100 || rawY < 0 || rawY > 100)) return null;
    const pctX = Math.max(0, Math.min(100, rawX));
    const pctY = Math.max(0, Math.min(100, rawY));
    return { x: Number(pctX.toFixed(3)), y: Number(pctY.toFixed(3)) };
  };

  const lockFullscreenCenterPin = () => {
    if (isPinLocked) {
      notifyPinLocked();
      return;
    }
    const vp = fullscreenMapContainerRef.current;
    const imgEl = fullscreenImgRef.current;
    if (!vp || !imgEl) return;
    const vpRect = vp.getBoundingClientRect();
    const imgRect = imgEl.getBoundingClientRect();
    if (imgRect.width <= 0 || imgRect.height <= 0) return;

    const cx = vpRect.left + vpRect.width / 2;
    const cy = vpRect.top + vpRect.height / 2;
    const pctX = Number(Math.max(0, Math.min(100, ((cx - imgRect.left) / imgRect.width) * 100)).toFixed(3));
    const pctY = Number(Math.max(0, Math.min(100, ((cy - imgRect.top) / imgRect.height) * 100)).toFixed(3));
    setPinCoords({ x: pctX, y: pctY });
    setHasTappedMap(true);
  };

  const handleFullscreenPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) return;
    if (!isPinLocked && mobileDrawTool !== 'pin' && e.button === 0) {
      const pt = getFullscreenPctFromPointer(e.clientX, e.clientY, false);
      if (pt) {
        setShapeStartPt(pt);
        setPinCoords(pt);
        setHasTappedMap(true);
        setDrawnShape({
          kind: mobileDrawTool as AnnotationShapeType,
          points: [pt, pt],
          strokeColor: mobileShapeColor || selectedDiscipline?.color || '#2563eb',
          fillColor: mobileShapeFillOpacity > 0 ? (mobileShapeColor || selectedDiscipline?.color || '#2563eb') : undefined,
          fillOpacity: mobileShapeFillOpacity,
          strokeWidth: mobileStrokeWidth,
          lineStyle: mobileDrawTool === 'centerline' ? 'dash_dot' : mobileDrawTool === 'hazard_zone' ? 'dashed' : mobileLineStyle,
        });
        return;
      }
    }
    fullscreenDragStartRef.current = { x: e.clientX, y: e.clientY, panX: fullscreenPan.x, panY: fullscreenPan.y, moved: false };
  };

  const handleFullscreenPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2) return;
    if (!isPinLocked && isDraggingFullscreenPinRef.current) {
      const pt = getFullscreenPctFromPointer(e.clientX, e.clientY, true);
      if (pt) {
        setPinCoords(pt);
        setHasTappedMap(true);
      }
      return;
    }
    if (!isPinLocked && shapeStartPt && mobileDrawTool !== 'pin') {
      const pt = getFullscreenPctFromPointer(e.clientX, e.clientY, true);
      if (pt) {
        setDrawnShape((prev) => {
          const nextPoints =
            mobileDrawTool === 'polyline' && prev?.points && prev.points.length >= 2
              ? [...prev.points, pt]
              : [shapeStartPt, pt];
          return {
            kind: mobileDrawTool as AnnotationShapeType,
            points: nextPoints,
            strokeColor: mobileShapeColor || selectedDiscipline?.color || '#2563eb',
            fillColor: mobileShapeFillOpacity > 0 ? (mobileShapeColor || selectedDiscipline?.color || '#2563eb') : undefined,
            fillOpacity: mobileShapeFillOpacity,
            strokeWidth: mobileStrokeWidth,
            lineStyle: mobileDrawTool === 'centerline' ? 'dash_dot' : mobileDrawTool === 'hazard_zone' ? 'dashed' : mobileLineStyle,
          };
        });
      }
      return;
    }
    if (!fullscreenDragStartRef.current) return;
    const dx = e.clientX - fullscreenDragStartRef.current.x;
    const dy = e.clientY - fullscreenDragStartRef.current.y;
    if (Math.hypot(dx, dy) > 5) {
      fullscreenDragStartRef.current.moved = true;
      setFullscreenPan({ x: fullscreenDragStartRef.current.panX + dx, y: fullscreenDragStartRef.current.panY + dy });
    }
  };

  const handleFullscreenPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) {
      fullscreenDragStartRef.current = null;
      isDraggingFullscreenPinRef.current = false;
      setIsDraggingPinVisual(false);
      setShapeStartPt(null);
      return;
    }
    if (!isPinLocked && isDraggingFullscreenPinRef.current) {
      isDraggingFullscreenPinRef.current = false;
      setIsDraggingPinVisual(false);
      const pt = getFullscreenPctFromPointer(e.clientX, e.clientY, true);
      if (pt) {
        setPinCoords(pt);
        setHasTappedMap(true);
      }
      return;
    }
    if (!isPinLocked && shapeStartPt && mobileDrawTool !== 'pin') {
      const endPt = getFullscreenPctFromPointer(e.clientX, e.clientY, true) || shapeStartPt;
      const dist = Math.hypot(endPt.x - shapeStartPt.x, endPt.y - shapeStartPt.y);
      const box = 4 / Math.max(1, Math.sqrt(fullscreenZoom));
      const finalPts =
        mobileDrawTool === 'polyline' && drawnShape?.points && drawnShape.points.length >= 2 && dist >= 0.8
          ? [...drawnShape.points, endPt]
          : dist < 0.8
          ? [
              { x: Math.max(0, shapeStartPt.x - box), y: Math.max(0, shapeStartPt.y - box) },
              { x: Math.min(100, shapeStartPt.x + box), y: Math.min(100, shapeStartPt.y + box) },
            ]
          : [shapeStartPt, endPt];
      setDrawnShape({
        kind: mobileDrawTool as AnnotationShapeType,
        points: finalPts,
        strokeColor: mobileShapeColor || selectedDiscipline?.color || '#2563eb',
        fillColor: mobileShapeFillOpacity > 0 ? (mobileShapeColor || selectedDiscipline?.color || '#2563eb') : undefined,
        fillOpacity: mobileShapeFillOpacity,
        strokeWidth: mobileStrokeWidth,
        lineStyle: mobileDrawTool === 'centerline' ? 'dash_dot' : mobileDrawTool === 'hazard_zone' ? 'dashed' : mobileLineStyle,
        text:
          mobileDrawTool === 'textbox'
            ? customTitle.trim() || subDiscipline || locationZone
            : mobileDrawTool === 'stamp_badge'
            ? nextSerial || 'GEM'
            : undefined,
      });
      setPinCoords({
        x: Number(((finalPts[0].x + finalPts[finalPts.length - 1].x) / 2).toFixed(3)),
        y: Number(((finalPts[0].y + finalPts[finalPts.length - 1].y) / 2).toFixed(3)),
      });
      setShapeStartPt(null);
      setHasTappedMap(true);
      return;
    }
    const start = fullscreenDragStartRef.current;
    fullscreenDragStartRef.current = null;
    if (!start || start.moved) return;
    if (isPinLocked) {
      notifyPinLocked();
      return;
    }
    const pt = getFullscreenPctFromPointer(e.clientX, e.clientY, false);
    if (pt) {
      setPinCoords(pt);
      setHasTappedMap(true);
      setDrawnShape(null);
    }
  };

  const handleCapturePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: mapPan.x, panY: mapPan.y, moved: false };
  };

  const handleCapturePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2) return;
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 6) {
      dragStartRef.current.moved = true;
      setMapPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
    }
  };

  const handleCapturePointerUp = () => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    isDraggingActivePinRef.current = false;
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) return;
    if (!start || start.moved) return;
    // Always open the Fullscreen Blueprint Editor cleanly when tapping the preview map to add/adjust a pin
    openFullscreenPinEditor(false);
  };

  const handleExplorerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: explorerPan.x, panY: explorerPan.y, moved: false };
  };

  const handleExplorerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 5) {
      dragStartRef.current.moved = true;
      setExplorerPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
    }
  };

  const handleExplorerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current || !start || start.moved) return;
    const imgEl = explorerImgRef.current;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const pctX = ((e.clientX - rect.left) / rect.width) * 100;
    const pctY = ((e.clientY - rect.top) / rect.height) * 100;
    if (pctX >= 0 && pctX <= 100 && pctY >= 0 && pctY <= 100) {
      setDraftExplorerPin({ x: Number(pctX.toFixed(3)), y: Number(pctY.toFixed(3)) });
      setSelectedMapObs(null);
    }
  };

  const executeSaveAndReset = async () => {
    const trimmedNote = noteText.trim();
    const derivedTitle =
      customTitle.trim() ||
      (trimmedNote
        ? trimmedNote.slice(0, 65)
        : `${selectedDiscipline?.nameAr || 'ملاحظة'}${subDiscipline ? ` (${subDiscipline})` : ''} - ${locationZone}`);

    const savedSerial = targetModule === 'snaglist' ? nextSerial : `${targetModule.toUpperCase()}-${new Date().getHours()}${new Date().getMinutes()}`;

    setIsSaving(true);
    try {
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5);
      const nowIso = now.toISOString();
      const obsId = createUuid();

      const obsPhotos: PhotoAnnotation[] = capturedPhotos.map((cp) => ({
        id: cp.id,
        originalUrl: cp.originalUrl,
        annotatedUrl: cp.annotatedUrl,
        markedUpUrl: cp.annotatedUrl,
        thumbnailUrl: cp.thumbnailUrl,
        caption: cp.caption || derivedTitle,
        uploadedAt: `${dateStr} ${timeStr}`,
      }));

      const clientOperationId = createClientOperationId('mob-field');
      const newObs: Observation = migrateObservationState({
        id: obsId,
        serialNumber: savedSerial,
        disciplineId,
        subDiscipline: subDiscipline.trim() || undefined,
        targetModule,
        title: derivedTitle,
        description: trimmedNote || derivedTitle,
        locationZone,
        drawingReference: project.drawingNumber,
        pin: pinCoords,
        ...(gpsCoordsRef.current ? { gpsCoords: gpsCoordsRef.current } : {}),
        annotationShape: drawnShape || undefined,
        contractor: contractor || undefined,
        status: 'open',
        priority,
        photos: obsPhotos,
        createdAt: dateStr,
        updatedAt: nowIso,
        inspectorName: systemSettings.userName || cloudUser?.displayName || 'Field Engineer',
        sourceDevice: detectDeviceSource(),
        syncStatus: 'pending_sync',
        revision: 1,
        baseRevision: 0,
        clientOperationId,
        state: {
          workState: 'draft',
          syncState: 'queued',
          approvalState: 'not_required',
          notificationState: 'not_sent',
          revision: 1,
          baseRevision: 0,
          clientOperationId,
          localUpdatedAt: nowIso,
        },
      });

      const galleryEntries: DailyPhoto[] = capturedPhotos.map((cp, idx) => ({
        id: `dp-mob-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        url: cp.originalUrl,
        annotatedUrl: cp.annotatedUrl,
        thumbnailUrl: cp.thumbnailUrl,
        date: dateStr,
        time: timeStr,
        zone: locationZone,
        disciplineId,
        subDiscipline: subDiscipline.trim() || undefined,
        targetModule,
        caption: trimmedNote || cp.caption || derivedTitle,
        source: 'site_camera',
        linkedObservationId: targetModule === 'snaglist' ? obsId : undefined,
        linkedSerialNumber: targetModule === 'snaglist' ? savedSerial : undefined,
        keywords: [
          'mobile-field',
          `target:${targetModule}`,
          subDiscipline || '',
          targetModule === 'snaglist' ? savedSerial : '',
        ].filter(Boolean),
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
      }));

      await enqueuePendingSync({
        ...(targetModule === 'snaglist' ? { observationId: obsId } : {}),
        dailyPhotoIds: galleryEntries.map((g) => g.id),
      });

      await onSaveFieldCapture(newObs, galleryEntries);

      // Persist placed pin in dedicated mobile local pin layer until manual sync completes
      if (targetModule === 'snaglist') {
        const placedPinRecord: LocalPendingMapPin = {
          id: `lp-${obsId}`,
          observationId: obsId,
          serialNumber: savedSerial,
          disciplineId,
          color: selectedDiscipline?.color || '#2563eb',
          pin: { x: pinCoords.x, y: pinCoords.y },
          shape: drawnShape || null,
          locationZone,
          createdAt: nowIso,
        };
        setLocalMapPins((prev) => [placedPinRecord, ...prev.filter((p) => p.observationId !== obsId)]);
      }

      // Clear local draft & instant reset to open the brand-new next observation cleanly
      try { localStorage.removeItem(MOBILE_DRAFT_KEY); } catch {}
      setNoteText('');
      setPreviousNoteBackup(null);
      setCustomTitle('');
      setPriority('medium');
      setCapturedPhotos([]);
      setActivePhotoIndex(0);
      setPinCoords({ x: 50, y: 50 });
      setHasTappedMap(false);
      setIsPinLocked(false);
      setPinLockHint(null);
      setDrawnShape(null);
      setVoiceFeedback(null);
      setDraftExplorerPin(null);
      setIsMapExpanded(false);

      haptic('success');
      setShowSuccessCheckModal({ serial: savedSerial, module: targetModule });
      setTimeout(() => setShowSuccessCheckModal(null), quickCaptureMode ? 1100 : 1600);
      const autoSyncLive =
        isOnline &&
        Boolean(cloudUser) &&
        systemSettings.mobileConfig?.autoSyncOnOnline !== false;
      setSavedToast(
        isAr
          ? `تم حفظ (${savedSerial}) بأمان · ${
              autoSyncLive
                ? 'تتم المزامنة التلقائية للسحابة الآن'
                : 'سيُرفع تلقائياً فور الاتصال بالإنترنت'
            }`
          : `Saved (${savedSerial}) — ${
              autoSyncLive
                ? 'Auto-syncing to cloud now'
                : 'Queued locally for automatic upload when online'
            }`
      );
      setTimeout(() => setSavedToast(null), 4000);
      if (quickCaptureMode && typeof document !== 'undefined') {
        setTimeout(() => noteTextareaRef.current?.focus(), 120);
      } else {
        topScrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAndOpenNext = async (bypassDuplicate = false) => {
    const trimmedNote = noteText.trim();

    if (!trimmedNote && capturedPhotos.length === 0) {
      haptic('error');
      setValidationModal({
        isOpen: true,
        mode: 'incomplete',
        title: isAr ? 'بيانات غير مكتملة' : 'Incomplete Data',
        subtitle: isAr
          ? 'يرجى تسجيل ملاحظة صوتية أو كتابة الوصف أو التقاط صورة واحدة على الأقل قبل الحفظ.'
          : 'Please record/type a note or capture at least one photo before saving.',
        issues: [
          { field: isAr ? 'الوصف' : 'Note', message: isAr ? 'سجّل بالصوت أو اكتب الوصف' : 'Speak or type note' },
          { field: isAr ? 'الصور' : 'Photos', message: isAr ? 'أو التقط صورة من الكاميرا' : 'Or attach a photo' },
        ],
        allowOverride: false,
      });
      return;
    }

    if (targetModule === 'gallery' && capturedPhotos.length === 0) {
      setValidationModal({
        isOpen: true,
        mode: 'incomplete',
        title: isAr ? 'الصورة مطلوبة لهذا القسم' : 'Photo Required',
        subtitle: isAr
          ? 'هذا الوضع مخصص لتوثيق الصور الميدانية للمعرض — يرجى التقاط صورة واحدة على الأقل.'
          : 'Please capture at least one photo for the gallery.',
        issues: [
          {
            field: isAr ? 'القسم المختار' : 'Module',
            message: isAr ? 'معرض الصور' : 'Photo Gallery',
          },
        ],
        allowOverride: false,
      });
      return;
    }

    if (!bypassDuplicate && targetModule === 'snaglist' && systemSettings.duplicateCheckEnabled !== false) {
      const normalized = (customTitle.trim() || trimmedNote).toLowerCase();
      const dupMatch = snagOnlyObservations.find((o) => {
        if (o.status === 'closed') return false;
        const sameZoneDisc = o.locationZone === locationZone && o.disciplineId === disciplineId;
        const closePin = hasTappedMap && Math.hypot(o.pin.x - pinCoords.x, o.pin.y - pinCoords.y) < 1.2;
        const sameText =
          normalized.length >= 6 &&
          (o.title.toLowerCase().includes(normalized.slice(0, 24)) ||
            o.description.toLowerCase().includes(normalized.slice(0, 24)));
        return (sameZoneDisc && sameText) || (sameZoneDisc && closePin);
      });
      if (dupMatch) {
        setValidationModal({
          isOpen: true,
          mode: 'duplicate',
          title: isAr ? 'تنبيه: احتمال وجود ملاحظة مكررة' : 'Possible Duplicate Snag',
          subtitle: isAr
            ? `توجد ملاحظة مفتوحة مطابقة في نفس القطاع (${locationZone}):`
            : `An open snag already exists at ${locationZone}:`,
          issues: [
            { field: dupMatch.serialNumber, message: dupMatch.title },
            { field: isAr ? 'الموقع' : 'Pin', message: `(${dupMatch.pin.x}%, ${dupMatch.pin.y}%)` },
          ],
          allowOverride: true,
        });
        return;
      }
    }

    await executeSaveAndReset();
  };

  const handleRunAiBridgeCommand = async () => {
    const cmd = aiCommandText.trim();
    if (!cmd) return;
    if (!aiBridgeEnabled) {
      setAiCommandResult({
        ok: false,
        text: isAr ? 'أداة ربط الذكاء الاصطناعي متوقفة حالياً — فعّلها أولاً من المفتاح أعلاه.' : 'AI Bridge is currently paused.',
      });
      return;
    }

    setAiCommandBusy(true);
    setAiCommandResult(null);
    try {
      const res = await authorizedFetch('/api/ai-bridge/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: cmd,
          permissions: aiBridgePerms,
          context: {
            zones: systemSettings.customLocations,
            openCount: stats.openCount,
            totalCount: stats.totalCount,
            sampleSerials: snagOnlyObservations.slice(0, 12).map((o) => o.serialNumber),
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.denied) {
        setAiCommandResult({
          ok: false,
          text: (isAr ? data?.messageAr : data?.messageEn) || (isAr ? 'تم منع التنفيذ حسب الصلاحيات المفعّلة.' : 'Denied by permissions.'),
        });
        return;
      }

      const payload = data?.payload || {};
      const actionType = data?.actionType;

      if (actionType === 'create_observation') {
        const codeUpper = String(payload.disciplineCode || 'ARC').toUpperCase();
        const disc =
          disciplines.find((d) => d.code.toUpperCase() === codeUpper || d.code.toUpperCase().startsWith(codeUpper.slice(0, 3))) ||
          disciplines[0];
        const serial = generateNextSerial(disc?.code || 'ARC', snagOnlyObservations);
        const now = new Date();
        const obs: Observation = {
          id: `obs-ai-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          serialNumber: serial,
          disciplineId: disc?.id || 'arch',
          subDiscipline: payload.subDiscipline || undefined,
          targetModule: 'snaglist',
          title: String(payload.title || cmd.slice(0, 60)),
          description: String(payload.description || cmd),
          locationZone: String(payload.locationZone || 'Piazza'),
          drawingReference: project.drawingNumber,
          pin: { x: 50, y: 50 },
          status: 'open',
          photos: [],
          createdAt: now.toISOString().slice(0, 10),
          updatedAt: now.toISOString(),
          inspectorName: 'AI Agent Bridge',
          sourceDevice: detectDeviceSource(),
          syncStatus: 'pending_sync',
        };
        if (onAiBridgeCreateObservation) {
          onAiBridgeCreateObservation(obs);
        } else {
          await onSaveFieldCapture(obs, []);
        }
        setAiCommandResult({
          ok: true,
          text: isAr ? `تم إنشاء ملاحظة ${serial} تلقائياً: ${obs.title}` : `Created ${serial}: ${obs.title}`,
        });
        setAiCommandText('');
      } else if (actionType === 'update_observation_status' && payload.serialNumber && onAiBridgeUpdateStatus) {
        const validStatus = (['open', 'in_progress', 'verified', 'reopened', 'closed'].includes(payload.status)
          ? payload.status
          : 'verified') as ObservationStatus;
        const ok = onAiBridgeUpdateStatus(String(payload.serialNumber).toUpperCase(), validStatus);
        setAiCommandResult({
          ok,
          text: ok
            ? isAr ? `تم تحديث حالة ${payload.serialNumber} إلى ${validStatus}` : `Updated ${payload.serialNumber}`
            : isAr ? `لم يتم العثور على الملاحظة ${payload.serialNumber}` : `Not found: ${payload.serialNumber}`,
        });
      } else if (actionType === 'trigger_cloud_sync') {
        await onTriggerSync(false);
        setAiCommandResult({
          ok: true,
          text: isAr ? 'تم تشغيل المزامنة الفورية بأمر الذكاء الاصطناعي' : 'Cloud Sync triggered by AI',
        });
      } else if ((actionType === 'translate_text' || actionType === 'polish_engineering_text') && payload.translatedOrPolishedText) {
        setNoteText(String(payload.translatedOrPolishedText));
        setAiCommandResult({
          ok: true,
          text: isAr ? `تم تطبيق النص في نموذج الرصد: ${String(payload.translatedOrPolishedText).slice(0, 90)}` : 'Applied to draft',
        });
      } else {
        setAiCommandResult({
          ok: true,
          text: (isAr ? data?.messageAr : data?.messageEn) || 'OK',
        });
      }
    } catch {
      setAiCommandResult({
        ok: false,
        text: isAr ? 'تعذر الاتصال بمحرك الذكاء الاصطناعي.' : 'AI Bridge connection failed.',
      });
    } finally {
      setAiCommandBusy(false);
    }
  };

  const handleCopyMobileUrl = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'mobile');
      await navigator.clipboard.writeText(url.toString());
      setLinkCopiedToast(true);
      setTimeout(() => setLinkCopiedToast(false), 3000);
    } catch {}
  };

  const handleCopyBridgeEndpoint = async () => {
    try {
      const url = `${window.location.origin}/api/ai-bridge/capabilities`;
      await navigator.clipboard.writeText(url);
      setCopiedBridgeEndpoint(true);
      setTimeout(() => setCopiedBridgeEndpoint(false), 3000);
    } catch {}
  };

  const handleCopyBridgeBundle = async () => {
    try {
      const bundle = {
        service: 'GEM Construction Management AI Bridge',
        capabilitiesUrl: `${window.location.origin}/api/ai-bridge/capabilities`,
        executeUrl: `${window.location.origin}/api/ai-bridge/execute`,
        authHeader: 'x-gem-bridge-token',
        bridgeToken: activeBridgeToken,
        activePermissions: aiBridgePerms,
      };
      await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
      setCopiedBridgeBundle(true);
      setTimeout(() => setCopiedBridgeBundle(false), 3000);
    } catch {}
  };

  const handleCopyBridgeCurl = async () => {
    try {
      const curlCmd = `curl -X POST "${window.location.origin}/api/ai-bridge/execute" -H "Content-Type: application/json" -H "x-gem-bridge-token: ${activeBridgeToken}" -d '{"command":"انشاء ملاحظة رطوبة في بلاط البازلت بالبلازا","permissions":${JSON.stringify(aiBridgePerms)}}'`;
      await navigator.clipboard.writeText(curlCmd);
      setCopiedCurlCmd(true);
      setTimeout(() => setCopiedCurlCmd(false), 3000);
    } catch {}
  };

  const openVerifyModal = (obs: Observation, initialTarget: 'verified' | 'closed' | 'reopened') => {
    setVerifyTargetObs(obs);
    setVerifyNextStatus(initialTarget);
    setVerifyPhotoDraft(null);
    setVerifyMarkupOpen(false);
    setVerifyComment(
      initialTarget === 'reopened'
        ? (isAr ? 'تم إعادة الفحص الميداني والملاحظة ما زالت قائمة — يلزم استكمال الإصلاح.' : 'Field re-inspection pending — re-opened for rectification.')
        : (isAr ? 'تم فحص الأعمال ميدانياً بعد التلافي ومطابقتها للمواصفات واللوحات المعتمدة.' : 'Rectification inspected and verified in compliance with approved drawings.')
    );
  };

  const handleVerifyPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImage(file, 1400, 0.85);
      setVerifyPhotoDraft({
        id: `ph-after-${Date.now()}`,
        originalUrl: compressed,
        caption: isAr ? `بعد التلافي — ${verifyTargetObs?.serialNumber || ''}` : `After Rectification — ${verifyTargetObs?.serialNumber || ''}`,
      });
    } catch {}
  };

  const handleVerifyAiPolish = async (action: 'polish' | 'translate') => {
    if (!verifyComment.trim()) return;
    setVerifyAiBusy(true);
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: action === 'translate' ? 'translate' : 'format_formal',
          text: verifyComment.trim(),
          language: action === 'translate' ? (/[\u0600-\u06FF]/.test(verifyComment) ? 'en' : 'ar') : isAr ? 'ar' : 'en',
          context: { inlineOnly: true },
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.result) setVerifyComment(String(data.result).trim());
    } finally {
      setVerifyAiBusy(false);
    }
  };

  const handleSaveVerifyReopen = async () => {
    if (!verifyTargetObs) return;
    setIsSavingVerify(true);
    try {
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5);
      const stampHeader =
        verifyNextStatus === 'reopened'
          ? `[إعادة فتح ${dateStr} ${timeStr}]`
          : verifyNextStatus === 'verified'
          ? `[تم التحقق بعد التلافي ${dateStr} ${timeStr}]`
          : `[إغلاق نهائي بعد التلافي ${dateStr} ${timeStr}]`;

      const existingPhotos = verifyTargetObs.photos || [];
      const newAfterPhoto = verifyPhotoDraft
        ? {
            id: verifyPhotoDraft.id,
            originalUrl: verifyPhotoDraft.annotatedUrl || verifyPhotoDraft.originalUrl,
            annotatedUrl: verifyPhotoDraft.annotatedUrl,
            caption: verifyComment.trim() || verifyPhotoDraft.caption,
            uploadedAt: `${dateStr} ${timeStr}`,
            stage: verifyNextStatus === 'reopened' ? ('reopen' as const) : ('after' as const),
          }
        : null;

      const updatedObs: Observation = {
        ...verifyTargetObs,
        status: verifyNextStatus,
        closedAt: verifyNextStatus === 'reopened' ? undefined : verifyTargetObs.closedAt || dateStr,
        description: verifyComment.trim()
          ? `${verifyTargetObs.description ? `${verifyTargetObs.description}\n` : ''}${stampHeader} ${verifyComment.trim()}`
          : verifyTargetObs.description,
        photos: newAfterPhoto ? [...existingPhotos, newAfterPhoto] : existingPhotos,
        updatedAt: now.toISOString(),
        syncStatus: 'pending_sync',
      };

      let closureGalleryPhoto: DailyPhoto | undefined;
      if (verifyPhotoDraft) {
        const finalUrl = verifyPhotoDraft.annotatedUrl || verifyPhotoDraft.originalUrl;
        closureGalleryPhoto = {
          id: `dp-after-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: finalUrl,
          annotatedUrl: verifyPhotoDraft.annotatedUrl,
          caption: `[${verifyNextStatus === 'reopened' ? 'إعادة فتح' : 'بعد التلافي'} • ${verifyTargetObs.serialNumber}] ${verifyComment.trim() || verifyTargetObs.title}`,
          date: dateStr,
          time: timeStr,
          zone: verifyTargetObs.locationZone,
          disciplineId: verifyTargetObs.disciplineId,
          source: 'site_camera',
          targetModule: 'snaglist',
          linkedObservationId: verifyTargetObs.id,
          linkedSerialNumber: verifyTargetObs.serialNumber,
          workCategory: verifyNextStatus === 'reopened' ? 'إعادة فتح الملاحظة' : 'بعد التلافي / إغلاق الملاحظة',
          updatedAt: now.toISOString(),
          syncStatus: 'pending_sync',
        };
      }

      if (onVerifyOrReopenObservation) {
        await onVerifyOrReopenObservation(updatedObs, closureGalleryPhoto);
      } else if (onAiBridgeUpdateStatus) {
        onAiBridgeUpdateStatus(verifyTargetObs.serialNumber, verifyNextStatus);
      }
      await enqueuePendingSync({
        observationId: updatedObs.id,
        ...(closureGalleryPhoto ? { dailyPhotoId: closureGalleryPhoto.id } : {}),
      });

      setSelectedMapObs((prev) => (prev?.id === updatedObs.id ? updatedObs : prev));
      setVerifyTargetObs(null);
      setVerifyPhotoDraft(null);
      setSavedToast(
        isAr
          ? `تم تحديث ${updatedObs.serialNumber} (${verifyNextStatus === 'closed' ? 'مغلقة بعد التلافي' : verifyNextStatus === 'verified' ? 'تم التحقق' : 'أعيد فتحها'})`
          : `Updated ${updatedObs.serialNumber}`
      );
      setTimeout(() => setSavedToast(null), 4000);
    } finally {
      setIsSavingVerify(false);
    }
  };

  const renderShapeSvgOverlay = (shape: PinAnnotationShape | null) => {
    if (!shape || shape.points.length < 2) return null;
    const p1 = shape.points[0];
    const p2 = shape.points[shape.points.length - 1];
    const color = shape.strokeColor || mobileShapeColor || selectedDiscipline?.color || '#2563eb';
    const fillHex = shape.fillColor || color;
    const fillOp = shape.fillOpacity ?? 0.22;
    const strokeW = Math.max(0.2, Math.min(3.5, (shape.strokeWidth || 2.5) * 0.2));
    const dashArray =
      shape.lineStyle === 'dash_dot' || shape.kind === 'centerline'
        ? '1.8 0.7 0.45 0.7'
        : shape.lineStyle === 'dashed' || shape.kind === 'cloud' || shape.kind === 'ruler' || shape.kind === 'hazard_zone'
        ? '1.2 0.7'
        : shape.lineStyle === 'dotted'
        ? '0.4 0.6'
        : undefined;
    const minX = Math.min(...shape.points.map((pt) => pt.x));
    const minY = Math.min(...shape.points.map((pt) => pt.y));
    const maxX = Math.max(...shape.points.map((pt) => pt.x));
    const maxY = Math.max(...shape.points.map((pt) => pt.y));
    const w = Math.max(0.5, maxX - minX);
    const h = Math.max(0.5, maxY - minY);
    const cx = minX + w / 2;
    const cy = minY + h / 2;

    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none z-10">
        {shape.kind === 'rect' && (
          <rect x={minX} y={minY} width={w} height={h} fill={fillHex} fillOpacity={fillOp} stroke={color} strokeWidth={strokeW} strokeDasharray={dashArray} />
        )}
        {(shape.kind === 'ellipse' || shape.kind === 'circle' || shape.kind === 'cloud') && (
          <ellipse
            cx={cx}
            cy={cy}
            rx={w / 2}
            ry={h / 2}
            fill={fillHex}
            fillOpacity={fillOp}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={shape.kind === 'cloud' ? '1.2 0.8' : dashArray}
          />
        )}
        {shape.kind === 'triangle' && (
          <polygon
            points={`${cx},${minY} ${minX + w},${minY + h} ${minX},${minY + h}`}
            fill={fillHex}
            fillOpacity={fillOp}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dashArray}
          />
        )}
        {shape.kind === 'diamond' && (
          <polygon
            points={`${cx},${minY} ${minX + w},${cy} ${cx},${minY + h} ${minX},${cy}`}
            fill={fillHex}
            fillOpacity={fillOp}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dashArray}
          />
        )}
        {shape.kind === 'star' && (
          <polygon
            points={buildStarPointsString({ x: minX, y: minY }, { x: minX + w, y: minY + h })}
            fill={fillHex}
            fillOpacity={fillOp}
            stroke={color}
            strokeWidth={strokeW}
          />
        )}
        {shape.kind === 'polyline' && (
          <polyline
            points={shape.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dashArray}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {shape.kind === 'hazard_zone' && (
          <g>
            <rect
              x={minX}
              y={minY}
              width={w}
              height={h}
              fill={fillHex}
              fillOpacity={Math.max(0.24, fillOp)}
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray="1.4 0.8"
            />
            <line x1={minX} y1={minY} x2={minX + w} y2={minY + h} stroke={color} strokeWidth={strokeW * 0.7} strokeDasharray="0.9 0.7" />
            <line x1={minX + w} y1={minY} x2={minX} y2={minY + h} stroke={color} strokeWidth={strokeW * 0.7} strokeDasharray="0.9 0.7" />
          </g>
        )}
        {shape.kind === 'check_mark' && (
          <g>
            <circle cx={cx} cy={cy} r={Math.max(w, h) / 2} fill="#10b981" fillOpacity={0.18} stroke="#059669" strokeWidth={strokeW} />
            <polyline
              points={`${cx - w * 0.24},${cy} ${cx - w * 0.04},${cy + h * 0.2} ${cx + w * 0.28},${cy - h * 0.22}`}
              fill="none"
              stroke="#059669"
              strokeWidth={strokeW * 1.15}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        {shape.kind === 'cross_mark' && (
          <g>
            <circle cx={cx} cy={cy} r={Math.max(w, h) / 2} fill="#ef4444" fillOpacity={0.18} stroke="#dc2626" strokeWidth={strokeW} />
            <line x1={cx - w * 0.22} y1={cy - h * 0.22} x2={cx + w * 0.22} y2={cy + h * 0.22} stroke="#dc2626" strokeWidth={strokeW * 1.15} strokeLinecap="round" />
            <line x1={cx + w * 0.22} y1={cy - h * 0.22} x2={cx - w * 0.22} y2={cy + h * 0.22} stroke="#dc2626" strokeWidth={strokeW * 1.15} strokeLinecap="round" />
          </g>
        )}
        {shape.kind === 'stamp_badge' && (
          <g>
            <rect
              x={minX}
              y={minY}
              width={Math.max(w, 7.5)}
              height={Math.max(h, 3.8)}
              rx={0.7}
              fill={fillHex}
              fillOpacity={0.22}
              stroke={color}
              strokeWidth={strokeW}
            />
            <text
              x={minX + Math.max(w, 7.5) / 2}
              y={minY + Math.max(h, 3.8) / 2 + 0.7}
              fontSize="2"
              fill={color}
              fontWeight="bold"
              textAnchor="middle"
            >
              {(shape.text || shape.textContent || nextSerial || 'APPROVED').slice(0, 14)}
            </text>
          </g>
        )}
        {(shape.kind === 'line' || shape.kind === 'ruler' || shape.kind === 'dimension' || shape.kind === 'centerline') && (
          <g>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={dashArray}
              strokeLinecap="round"
            />
            {shape.kind === 'dimension' && (
              <>
                <circle cx={p1.x} cy={p1.y} r={0.55} fill={color} />
                <circle cx={p2.x} cy={p2.y} r={0.55} fill={color} />
              </>
            )}
            {(shape.kind === 'ruler' || shape.kind === 'dimension') && (() => {
              const aspect =
                blueprintNaturalDims && blueprintNaturalDims.h > 0
                  ? blueprintNaturalDims.w / blueprintNaturalDims.h
                  : 1.414;
              const calLabel = computeCalibratedDistanceLabel(
                p1,
                p2,
                systemSettings.cadDefaults?.blueprintWidthMeters,
                aspect,
                isAr
              );
              return (
                <text x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2 - 1} fontSize="2.2" fill={color} fontWeight="bold" textAnchor="middle">
                  {calLabel}
                </text>
              );
            })()}
          </g>
        )}
        {(shape.kind === 'arrow' || shape.kind === 'double_arrow') && (
          <g>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={color} strokeWidth={strokeW} strokeDasharray={dashArray} strokeLinecap="round" />
            <circle cx={p2.x} cy={p2.y} r={0.75} fill={color} />
            {shape.kind === 'double_arrow' && <circle cx={p1.x} cy={p1.y} r={0.75} fill={color} />}
          </g>
        )}
        {shape.kind === 'textbox' && (
          <g>
            <rect x={minX} y={minY} width={Math.max(w, 8)} height={Math.max(h, 4)} rx={0.6} fill="rgba(15,23,42,0.9)" stroke={color} strokeWidth={strokeW} />
            <text x={minX + Math.max(w, 8) / 2} y={minY + Math.max(h, 4) / 2 + 0.8} fontSize="2.1" fill="#ffffff" fontWeight="bold" textAnchor="middle">
              {(shape.text || 'Note').slice(0, 18)}
            </text>
          </g>
        )}
      </svg>
    );
  };

  const quickOpenModule = (mod: MobileTargetModule) => {
    setTargetModule(mod);
    setDrawerOpen(false);
    switchMobileTab('capture');
    if (mod === 'snaglist') {
      openFullscreenPinEditor(!hasTappedMap);
    }
  };

  const zoneOptions = Array.from(
    new Set([locationZone, 'Piazza', 'Recreation Garden', 'Sculpture Garden', ...systemSettings.customLocations])
  );

  const showExpandedNoteStudio =
    sheetExpanded ||
    isRecording ||
    isTranscribing ||
    noteText.trim().length > 0 ||
    voiceFeedback !== null ||
    showMoreMeta;

  return (
    <div
      ref={topScrollRef}
      className={
        standaloneMode
          ? 'min-h-[100dvh] bg-[var(--background)] text-[var(--foreground)] flex flex-col pb-16'
          : 'space-y-3 pb-20 bg-[var(--background)] text-[var(--foreground)] rounded-2xl overflow-hidden'
      }
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. COMPACT CHARCOAL TOP APP BAR (#1E242D, 52px) MATCHING REFERENCE UI */}
      <header
        className={
          standaloneMode
            ? 'sticky top-0 z-30 h-[52px] bg-[#1E242D] text-white px-2.5 flex items-center justify-between gap-2 shadow-sm'
            : 'bg-[#1E242D] text-white px-2.5 h-[52px] flex items-center justify-between gap-2 shadow-sm'
        }
      >
        {/* Start Slot (Right in RTL, Left in LTR) */}
        <div className="flex items-center gap-0.5 shrink-0 min-w-[44px]">
          {mobileTab === 'notes' ? (
            <button
              type="button"
              onClick={() => setShowNotesFilterBar((v) => !v)}
              className={`w-11 h-11 rounded-lg flex items-center justify-center transition-colors ${
                showNotesFilterBar || notesFilter !== 'all' || notesDisciplineFilter !== 'all'
                  ? 'text-[#F05A28] bg-white/10'
                  : 'text-white/90 hover:bg-white/10'
              }`}
              aria-label={isAr ? 'تصفية الملاحظات' : 'Filter Snags'}
              title={isAr ? 'تصفية الملاحظات' : 'Filter Snags'}
            >
              <Filter className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (isMapExpanded) setIsMapExpanded(false);
                else if (isExplorerExpanded) setIsExplorerExpanded(false);
                else setDrawerOpen(true);
              }}
              className="w-11 h-11 rounded-lg hover:bg-white/10 text-white/90 flex items-center justify-center transition-colors"
              aria-label={isAr ? 'القائمة' : 'Menu'}
            >
              {isMapExpanded || isExplorerExpanded ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}
        </div>

        {/* Center Screen Title */}
        <div className="flex-1 min-w-0 flex items-center justify-center">
          <h1 className="text-[16px] font-bold tracking-tight text-white truncate">
            {mobileTab === 'capture'
              ? isAr ? 'ملاحظة جديدة' : 'New Observation'
              : mobileTab === 'sync'
              ? isAr ? 'المزامنة' : 'Sync'
              : mobileTab === 'notes'
              ? isAr ? 'الملاحظات' : 'Observations'
              : mobileTab === 'blueprint'
              ? isAr ? 'المخططات' : 'Blueprints'
              : mobileTab === 'gallery'
              ? isAr ? 'الصور' : 'Photos'
              : systemSettings.customLabels?.mobileAppName || (isAr ? 'تطبيق الموقع — GEM' : 'GEM Field App')}
          </h1>
        </div>

        {/* End Slot (Left in RTL, Right in LTR) */}
        <div className="flex items-center gap-0.5 shrink-0 min-w-[44px] justify-end">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('gem:open-ai-assist', { detail: { section: `mobile_${mobileTab}` } })
                );
              }
            }}
            className="w-10 h-10 rounded-lg hover:bg-white/10 text-sky-300 flex items-center justify-center transition-colors"
            aria-label={isAr ? 'المساعد الذكي' : 'AI Assistant'}
            title={isAr ? 'المساعد الذكي والتحكم' : 'GEM AI Assistant'}
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {mobileTab === 'notes' ? (
            <button
              type="button"
              onClick={() => notesSearchInputRef.current?.focus()}
              className="w-11 h-11 rounded-lg hover:bg-white/10 text-white/90 flex items-center justify-center transition-colors"
              aria-label={isAr ? 'بحث' : 'Search'}
            >
              <Search className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (isMapExpanded) setIsMapExpanded(false);
                else if (isExplorerExpanded) setIsExplorerExpanded(false);
                else if (mobileTab !== 'home') switchMobileTab('home');
                else if (!standaloneMode && onEnterStandaloneMobile) onEnterStandaloneMobile();
                else setDrawerOpen(true);
              }}
              className="w-11 h-11 rounded-lg hover:bg-white/10 text-white/90 flex items-center justify-center transition-colors"
              aria-label={mobileTab !== 'home' ? (isAr ? 'رجوع' : 'Back') : (isAr ? 'ملء الشاشة' : 'Fullscreen')}
            >
              {mobileTab !== 'home' ? (
                isAr ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />
              ) : !standaloneMode && onEnterStandaloneMobile ? (
                <Maximize2 className="w-4 h-4" />
              ) : (
                <Cloud className={`w-5 h-5 ${!isOnline ? 'text-amber-400' : cloudUser ? 'text-emerald-400' : 'text-white/80'}`} />
              )}
            </button>
          )}
        </div>
      </header>

      {/* SLIDE-OVER FIELD DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex no-print" dir={isAr ? 'rtl' : 'ltr'}>
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-80 max-w-[88vw] h-full bg-white dark:bg-[#0F1623] border-e border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl overflow-y-auto">
            <div className="px-4 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src="/pwa-192x192.png" alt="GEM" className="w-8 h-8 rounded-md bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {systemSettings.customLabels?.mobileAppName || (isAr ? 'تطبيق الموقع — GEM' : 'GEM Field App')}
                  </div>
                  <div className="text-[11px] text-blue-600 dark:text-blue-400 truncate">
                    {cloudUser?.email || (isAr ? project.projectNameAr : project.projectNameEn)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 flex-1">
              {/* Quick Summary KPIs */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNotesFilter('today');
                    setNotesStatusFilter('all');
                    setDrawerOpen(false);
                    switchMobileTab('notes');
                  }}
                  className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-start transition-colors"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'رصد اليوم' : 'Today'}</div>
                  <div className="text-xl font-code font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{stats.todayCount}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotesFilter('all');
                    setNotesStatusFilter('open_group');
                    setDrawerOpen(false);
                    switchMobileTab('notes');
                  }}
                  className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] text-start transition-colors"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'مفتوحة' : 'Open'}</div>
                  <div className="text-xl font-code font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">{stats.openCount}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    switchMobileTab('sync');
                  }}
                  className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] text-start transition-colors"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'بانتظار المزامنة' : 'Pending Sync'}</div>
                  <div className="text-xl font-code font-semibold tabular-nums text-[#F05A28] mt-0.5">
                    {Math.max(pendingSyncCount, stats.pendingObsCount)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileGalleryDisc('all');
                    setDrawerOpen(false);
                    switchMobileTab('gallery');
                  }}
                  className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] text-start transition-colors"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'صور الاسناج' : 'Snag Pics'}</div>
                  <div className="text-xl font-code font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">{stats.snagPhotosCount}</div>
                </button>
              </div>

              {/* Focused Capture Modes (Snaglist Blueprint + Photo Gallery) */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                  {isAr ? 'وضع الالتقاط والتوجيه المباشر' : 'Capture Mode'}
                </div>
                {(
                  [
                    { id: 'snaglist' as MobileTargetModule, ar: 'اسناج ليست (المخطط + السجل)', en: 'Snaglist (Blueprint Pin)', count: stats.totalCount, icon: <MapPin className="w-4 h-4" /> },
                    { id: 'gallery' as MobileTargetModule, ar: 'تصوير مباشر لمعرض الصور', en: 'Photo Gallery Only', count: dailyPhotos.length, icon: <Camera className="w-4 h-4" /> },
                  ]
                ).map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => quickOpenModule(sec.id)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                      targetModule === sec.id
                        ? 'bg-[#F05A28] text-white border-[#F05A28]'
                        : 'bg-[#F8FAFC] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#F05A28]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <span className={targetModule === sec.id ? 'text-white' : 'text-[#F05A28]'}>
                        {sec.icon}
                      </span>
                      <span className="truncate">{isAr ? sec.ar : sec.en}</span>
                    </span>
                    <span className="font-code tabular-nums text-[11px] opacity-85">{sec.count}</span>
                  </button>
                ))}
              </div>

              <PWAInstallBanner language={language} variant="banner" />

              {/* Recent Notes Quick Access */}
              {recentObservations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                    {isAr ? 'آخر الملاحظات' : 'Recent Snags'}
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0B0F17]">
                    {recentObservations.slice(0, 4).map((obs) => (
                      <button
                        key={obs.id}
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          onSelectObservation(obs);
                        }}
                        className="w-full min-h-[42px] px-3 py-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs transition-colors"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-code tabular-nums font-semibold text-blue-600 dark:text-blue-400 me-1.5">{obs.serialNumber}</span>
                          <span className="text-slate-800 dark:text-slate-100">{obs.title}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50 dark:bg-[#0B0F17]">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMobileUrl()}
                  className="min-h-[42px] px-2.5 rounded-md bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  {linkCopiedToast ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                  <span>{linkCopiedToast ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Link'}</span>
                </button>
                {onToggleLanguage && (
                  <button
                    type="button"
                    onClick={onToggleLanguage}
                    className="min-h-[42px] px-2.5 rounded-md bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5"
                  >
                    <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'EN / ع' : 'ع / EN'}</span>
                  </button>
                )}
              </div>
              {onSwitchToDesktop && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onSwitchToDesktop();
                  }}
                  className="w-full min-h-[44px] px-3 rounded-md bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Monitor className="w-4 h-4" />
                  <span>{isAr ? 'الانتقال إلى واجهة الكمبيوتر' : 'Switch to Desktop'}</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* MAIN CONTENT VIEWPORT */}
      <div className={standaloneMode ? 'flex-1 flex flex-col w-full mx-auto max-w-4xl' : 'space-y-3'}>
        {isSyncing && syncProgress && syncProgress.total > 1 && (
          <div className="mx-3 mt-2 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 rounded-lg px-3.5 py-2.5 text-xs font-semibold space-y-1.5">
            <div className="flex items-center justify-between">
              <span>
                {syncProgress.phase === 'push_obs'
                  ? isAr ? `جاري رفع الملاحظات (${syncProgress.done}/${syncProgress.total})...` : `Uploading notes (${syncProgress.done}/${syncProgress.total})...`
                  : syncProgress.phase === 'push_photos'
                  ? isAr ? `جاري رفع الصور (${syncProgress.done}/${syncProgress.total})...` : `Uploading photos (${syncProgress.done}/${syncProgress.total})...`
                  : isAr ? `جاري التحديث السحابي (${syncProgress.done}/${syncProgress.total})...` : `Syncing (${syncProgress.done}/${syncProgress.total})...`}
              </span>
              <span className="font-code text-blue-700 dark:text-blue-300 tabular-nums">
                {Math.round((syncProgress.done / Math.max(1, syncProgress.total)) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-blue-200 dark:bg-blue-900/60 rounded-sm overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.round((syncProgress.done / Math.max(1, syncProgress.total)) * 100))}%` }}
              />
            </div>
          </div>
        )}

        {syncError && (
          <div className="mx-3 mt-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold space-y-2 border bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CloudOff className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span className="break-words">{syncError}</span>
              </div>
              {authDomainError?.isUnauthorizedDomain && authDomainError.hostname !== '127.0.0.1' && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(authDomainError.hostname);
                        setCopiedHostToast(true);
                        setTimeout(() => setCopiedHostToast(false), 3000);
                      } catch {}
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs"
                  >
                    {copiedHostToast ? (isAr ? 'تم النسخ' : 'Copied') : `${isAr ? 'نسخ' : 'Copy'} (${authDomainError.hostname})`}
                  </button>
                  <a
                    href={authDomainError.authorizedDomainsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-800 text-white font-semibold text-xs no-underline"
                  >
                    {isAr ? 'فتح إعدادات Firebase' : 'Firebase Settings'}
                  </a>
                </div>
              )}
            </div>
          </div>
        )}

        {savedToast && (
          <div className="mx-3 mt-2 bg-emerald-600 text-white rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 shadow-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedToast}</span>
          </div>
        )}

        {/* Hidden Camera & Studio Inputs Available Globally */}
        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" multiple onChange={(e) => void handlePhotoFiles(e)} className="hidden" />
        <input ref={galleryInputRef} type="file" accept="image/*" multiple onChange={(e) => void handlePhotoFiles(e)} className="hidden" />

        {/* Offline / Manual-Sync Trust Bar & Offline Auth Guard */}
        {(!isOnline || offlineAuthGuardMsg) && (
          <div className="mx-3 mt-2 bg-slate-900 dark:bg-[#0F1623] text-slate-100 border border-slate-700 rounded-lg px-3.5 py-2 text-[11px] font-medium space-y-1">
            <div className="flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {isAr
                  ? 'وضع أوفلاين نشط — تحديد الدبوس، الكتابة، التصوير والحفظ تعمل محلياً بأمان · المزامنة وتسجيل الدخول الأول يتطلبان شبكة.'
                  : 'Offline active — pinning, typing, camera & local save work without internet. Sign-in & sync wait for network.'}
              </span>
            </div>
            {offlineAuthGuardMsg && (
              <div className="text-amber-300 font-semibold border-t border-slate-700/80 pt-1">
                {offlineAuthGuardMsg}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 0: HOME FIELD OVERVIEW (MATCHES REFERENCE DESIGN SYSTEM)      */}
        {/* ================================================================= */}
        {mobileTab === 'home' && (
          <div className="flex-1 flex flex-col gap-3.5 px-3.5 pt-3.5 pb-6">
            {/* Project Overview Card */}
            <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-400">
                    {isAr ? 'المشروع النشط' : 'Active Project'}
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                    {isAr ? project.projectNameAr : project.projectNameEn}
                  </h2>
                  <div className="text-xs font-code text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {project.drawingNumber} · {locationZone}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                    isOnline
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-[#F05A28]'}`} />
                  <span>{isOnline ? (isAr ? 'متصل' : 'Online') : (isAr ? 'أوفلاين' : 'Offline')}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => switchMobileTab('capture')}
                className="w-full min-h-[50px] px-4 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Camera className="w-5 h-5" />
                <span>{isAr ? 'تسجيل ملاحظة جديدة' : 'New Observation'}</span>
              </button>
            </div>

            {/* 2x2 Site KPI Cards */}
            <MobileQuickStatsCards
              isAr={isAr}
              stats={stats}
              pendingSyncCount={pendingSyncCount}
              onOpenOpenNotes={() => {
                setNotesFilter('all');
                setNotesStatusFilter('open_group');
                switchMobileTab('notes');
              }}
              onOpenInProgressNotes={() => {
                setNotesFilter('all');
                setNotesStatusFilter('in_progress');
                switchMobileTab('notes');
              }}
              onOpenSyncTab={() => switchMobileTab('sync')}
              onOpenClosedNotes={() => {
                setNotesFilter('all');
                setNotesStatusFilter('closed_group');
                switchMobileTab('notes');
              }}
            />

            {/* Quick Tools Row (Blueprints + Photos Gallery) */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => switchMobileTab('blueprint')}
                className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 flex items-center gap-2.5 text-start transition-colors shadow-xs"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#1E242D] dark:text-slate-200 flex items-center justify-center shrink-0">
                  <MapIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isAr ? 'المخططات' : 'Blueprints'}
                  </div>
                  <div className="text-[11px] font-code tabular-nums text-slate-500 dark:text-slate-400">
                    {stats.totalCount} {isAr ? 'دبوس' : 'pins'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => switchMobileTab('gallery')}
                className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 hover:border-[#F05A28] rounded-2xl p-3.5 flex items-center gap-2.5 text-start transition-colors shadow-xs"
              >
                <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/30 text-[#F05A28] flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isAr ? 'معرض الصور' : 'Photo Gallery'}
                  </div>
                  <div className="text-[11px] font-code tabular-nums text-slate-500 dark:text-slate-400">
                    {dailyPhotos.length} {isAr ? 'صورة' : 'photos'}
                  </div>
                </div>
              </button>
            </div>

            {/* Latest Observations */}
            {recentObservations.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {isAr ? 'أحدث الملاحظات' : 'Recent Observations'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => switchMobileTab('notes')}
                    className="text-xs font-bold text-[#F05A28] hover:underline"
                  >
                    {isAr ? `عرض الكل (${stats.totalCount})` : `View All (${stats.totalCount})`}
                  </button>
                </div>
                <div className="space-y-2">
                  {recentObservations.slice(0, 3).map((obs) => {
                    const thumb = (
                      obs.photos?.[0]?.thumbnailUrl ||
                      obs.photos?.[0]?.markedUpUrl ||
                      obs.photos?.[0]?.annotatedUrl ||
                      obs.photos?.[0]?.originalUrl ||
                      ''
                    ).trim();
                    const statusInfo = getStatusLabel(obs.status);
                    return (
                      <button
                        key={obs.id}
                        type="button"
                        onClick={() => onSelectObservation(obs)}
                        className="w-full bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 flex items-center gap-3 text-start hover:border-[#F05A28] transition-colors shadow-xs"
                      >
                        {thumb ? (
                          <img src={thumb} alt={obs.serialNumber} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-100 dark:border-slate-800" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                            <MapPin className="w-4 h-4" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-code font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                              {obs.serialNumber}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              {isAr ? statusInfo.textAr : statusInfo.textEn}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                            {obs.title}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {obs.locationZone}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: NEW OBSERVATION (1. MAP -> 2. MIC -> 3. NOTE/FIELDS -> 4. PHOTOS -> 5. SAVE) */}
        {/* ================================================================= */}
        {mobileTab === 'capture' && (
          <div className="flex-1 flex flex-col gap-3.5 px-3.5 pt-3 pb-6">
            {/* Compact Project Field + Mode Switch + Quick Loop */}
            <div className="space-y-1.5">
              <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-xs">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold text-slate-400">
                    {isAr ? 'المشروع النشط' : 'Active Project'}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isAr ? project.projectNameAr : project.projectNameEn}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {targetModule === 'snaglist' && (
                    <span className="text-[11px] font-code font-bold text-[#F05A28] tabular-nums bg-orange-50 dark:bg-orange-950/40 px-2 py-0.5 rounded-md border border-orange-200/70 dark:border-orange-900/50">
                      {nextSerial}
                    </span>
                  )}
                  <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                    {[
                      { id: 'snaglist' as MobileTargetModule, ar: 'ملاحظة', en: 'Snag' },
                      { id: 'gallery' as MobileTargetModule, ar: 'معرض', en: 'Gallery' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTargetModule(m.id)}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                          targetModule === m.id
                            ? 'bg-[#F05A28] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isAr ? m.ar : m.en}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-slate-100/90 dark:bg-[#101621] border border-slate-200/80 dark:border-slate-800 rounded-xl px-3 py-1.5 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0 truncate text-slate-600 dark:text-slate-300">
                  <Lock className="w-3.5 h-3.5 text-[#F05A28] shrink-0" />
                  <span className="truncate font-medium">
                    {quickCaptureMode
                      ? `${locationZone} · ${isAr ? selectedDiscipline?.nameAr || disciplineId : selectedDiscipline?.nameEn || disciplineId}`
                      : isAr ? 'التقاط قياسي' : 'Standard capture'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !quickCaptureMode;
                    setQuickCaptureMode(nextVal);
                    try { localStorage.setItem('gem_mobile_quick_capture_v1', nextVal ? '1' : '0'); } catch {}
                  }}
                  aria-pressed={quickCaptureMode}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[10px] shrink-0 transition-colors ${
                    quickCaptureMode
                      ? 'bg-[#F05A28] text-white shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {isAr ? (quickCaptureMode ? 'التقاط متتابع: مفعل' : 'تفعيل الالتقاط المتتابع') : (quickCaptureMode ? 'Quick Loop: ON' : 'Quick Loop: OFF')}
                </button>
              </div>
            </div>

            {/* 1. STEP 1: BLUEPRINT PIN PLACEMENT FIRST */}
            {targetModule === 'snaglist' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-[#F05A28] text-white font-code text-[11px] font-bold flex items-center justify-center">
                      1
                    </span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {isAr ? 'تحديد الموقع على المخطط' : '1. Pin Location on Plan'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-code tabular-nums">
                    {isPinLocked && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                        <Lock className="w-3 h-3" />
                        <span>{isAr ? 'مثبّت' : 'Locked'}</span>
                      </span>
                    )}
                    <span className={hasTappedMap || isPinLocked ? 'text-[#F05A28] font-bold' : 'text-slate-400'}>
                      {hasTappedMap || isPinLocked
                        ? `${pinCoords.x}%, ${pinCoords.y}%`
                        : isAr ? 'اضغط للتحديد' : 'Tap to place'}
                    </span>
                  </div>
                </div>

                <div
                  ref={captureMapContainerRef}
                  onPointerDown={handleCapturePointerDown}
                  onPointerMove={handleCapturePointerMove}
                  onPointerUp={handleCapturePointerUp}
                  onPointerCancel={() => { isDraggingActivePinRef.current = false; }}
                  onTouchStart={(e) => handleMapTouchStart(e, mapZoom, mapPan)}
                  onTouchMove={(e) => handleMapTouchMove(e, setMapZoom, setMapPan)}
                  onTouchEnd={(e) => handleMapTouchEnd(e)}
                  className="relative h-40 w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141A23] touch-none select-none cursor-pointer flex items-center justify-center shadow-xs"
                >
                  <div
                    className="relative flex items-center justify-center"
                    style={{ transform: `translate3d(${mapPan.x}px, ${mapPan.y}px, 0)` }}
                  >
                    <div className="relative block leading-none shrink-0" style={zoomedCaptureStyle}>
                      <img
                        ref={captureImgRef}
                        src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                        alt={project.drawingTitle}
                        decoding="sync"
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                            setBlueprintNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                          }
                        }}
                        draggable={false}
                        style={{ imageRendering: 'auto' }}
                        className={
                          zoomedCaptureStyle
                            ? 'w-full h-full block pointer-events-none select-none'
                            : 'max-w-full max-h-40 w-auto h-auto block pointer-events-none select-none'
                        }
                      />

                      {clusterCaptureSynced.map((cluster) => {
                        if (cluster.isCluster) {
                          return (
                            <span
                              key={cluster.id}
                              style={{ left: `${cluster.center.x}%`, top: `${cluster.center.y}%`, transform: 'translate(-50%, -50%)' }}
                              className="absolute z-[8] w-5 h-5 rounded-full bg-emerald-600 text-white border border-white font-code text-[9px] font-bold flex items-center justify-center pointer-events-none"
                            >
                              {cluster.items.length}
                            </span>
                          );
                        }
                        const obs = cluster.items[0];
                        const pinBg =
                          obs.status === 'closed'
                            ? '#16a34a'
                            : obs.status === 'in_progress' || obs.status === 'verified'
                            ? '#2563eb'
                            : '#f59e0b';
                        return (
                          <span
                            key={obs.id}
                            style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%`, transform: 'translate(-50%, -50%)', backgroundColor: pinBg }}
                            className="absolute z-[8] w-2.5 h-2.5 rounded-full border border-white pointer-events-none"
                          />
                        );
                      })}

                      {clusterCaptureLocal.map((cluster) => {
                        if (cluster.isCluster) {
                          return (
                            <span
                              key={cluster.id}
                              style={{ left: `${cluster.center.x}%`, top: `${cluster.center.y}%`, transform: 'translate(-50%, -50%)' }}
                              className="absolute z-[9] px-1 h-5 rounded-full bg-[#F05A28] text-white border border-orange-200 font-code text-[9px] font-bold flex items-center justify-center pointer-events-none"
                            >
                              {cluster.items.length}
                            </span>
                          );
                        }
                        const lp = cluster.items[0];
                        return (
                          <span
                            key={lp.id}
                            style={{ left: `${lp.pin.x}%`, top: `${lp.pin.y}%`, transform: 'translate(-50%, -50%)', backgroundColor: lp.color || '#F05A28' }}
                            className="absolute z-[9] w-3 h-3 rounded-full border-2 border-orange-200 pointer-events-none"
                          />
                        );
                      })}

                      {renderShapeSvgOverlay(drawnShape)}

                      <div
                        style={{
                          left: `${pinCoords.x}%`,
                          top: `${pinCoords.y}%`,
                          transform: 'translate(-50%, -100%)',
                        }}
                        className="absolute pointer-events-none flex flex-col items-center z-10"
                      >
                        <span className="absolute bottom-0 w-5 h-5 rounded-full bg-[#F05A28]/25 ring-2 ring-[#F05A28]/45" />
                        <MapPin
                          className="w-7 h-7 relative drop-shadow-md"
                          style={{ color: '#F05A28', fill: '#F05A28' }}
                        />
                        <span className="absolute top-1.5 w-2 h-2 rounded-full bg-white" />
                      </div>
                    </div>
                  </div>

                  {/* Corner Expand Trigger for 24x Fullscreen Pin Editor */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      openFullscreenPinEditor(true);
                    }}
                    aria-label={isAr ? 'تكبير المخطط وتحديد الدبوس' : 'Expand Blueprint'}
                    className="absolute top-2 end-2 z-20 px-2.5 h-8 rounded-lg bg-white/95 dark:bg-[#1E242D]/95 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white flex items-center gap-1.5 text-[11px] font-bold shadow-sm hover:border-[#F05A28]"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-[#F05A28]" />
                    <span>{isAr ? 'تكبير وتحديد' : 'Expand'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 2. STEP 2: SMART VOICE DICTATION & AUTO-POPULATE ALL FIELDS */}
            <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-md bg-[#1E242D] dark:bg-slate-700 text-white font-code text-[11px] font-bold flex items-center justify-center shrink-0">
                    {targetModule === 'snaglist' ? '2' : '1'}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {isAr ? 'الإملاء الصوتي الذكي (يملأ كافة الخانات تلقائياً)' : 'Smart Voice Mic (Auto-fills all fields)'}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {isAr
                        ? 'قل: البند معماري · رخام · منطقة البلازا · عاجل · شرح المشكلة...'
                        : 'Say discipline, trade, zone, priority & issue description...'}
                    </div>
                  </div>
                </div>

                {!isRecording ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSheetExpanded(true);
                      void startVoiceRecording();
                    }}
                    disabled={isTranscribing}
                    aria-label={isAr ? 'تسجيل صوتي' : 'Voice Input'}
                    className="h-11 px-4 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white flex items-center justify-center gap-2 font-bold text-xs shrink-0 shadow-xs transition-colors"
                  >
                    {isTranscribing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
                    <span>{isTranscribing ? (isAr ? 'تحليل...' : 'Parsing...') : (isAr ? 'تحدث الآن' : 'Record')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void stopVoiceRecording()}
                    aria-label={isAr ? 'إيقاف التسجيل' : 'Stop Recording'}
                    className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-1.5 shrink-0 shadow-xs font-bold text-xs"
                  >
                    <Square className="w-4 h-4 fill-white" />
                    <span className="font-code tabular-nums">{recordingSeconds}s</span>
                    <span>{isAr ? 'تعبئة' : 'Apply'}</span>
                  </button>
                )}
              </div>

              {/* Live Audio Waveform Visualizer */}
              {isRecording && (
                <div className="bg-[#0B0F17] border border-rose-500/40 rounded-xl px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2 font-semibold text-slate-200">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                      <span>{micLevel > 0.08 ? (isAr ? 'يتم التقاط الصوت الآن' : 'Capturing voice') : (isAr ? 'الميكروفون نشط — تحدث الآن' : 'Speak now')}</span>
                    </div>
                    <span className="font-code tabular-nums font-semibold text-rose-400">
                      {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 h-7 px-1" role="img" aria-label={isAr ? 'موجة الصوت المباشرة' : 'Live audio waveform'}>
                    {Array.from({ length: 24 }).map((_, idx) => {
                      const mirror = 1 - Math.abs(idx - 11.5) / 12;
                      const wave = Math.abs(Math.sin((recordingSeconds + 1) * 1.7 + idx * 0.65));
                      const activeAmp = Math.min(1, Math.max(0.16, micLevel * 1.35 * (0.45 + mirror * 0.55) + wave * 0.25));
                      const pct = Math.round(activeAmp * 100);
                      return (
                        <span
                          key={idx}
                          className="flex-1 rounded-full transition-all duration-75"
                          style={{ height: `${Math.max(18, pct)}%`, backgroundColor: micLevel > 0.14 ? '#f43f5e' : '#fb7185' }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {voiceFeedback && (
                <div
                  className={`text-xs font-medium rounded-lg px-3 py-1.5 border ${
                    voiceFeedback.type === 'error'
                      ? 'text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800'
                      : voiceFeedback.type === 'ok'
                      ? 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800'
                      : 'text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {voiceFeedback.text}
                </div>
              )}
            </div>

            {/* 3. STEP 3: NOTE TEXT, FORMAL POLISH & STRUCTURED FIELDS */}
            <div className="space-y-3">
              {/* Observation Title */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 px-0.5 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-md bg-slate-800 dark:bg-slate-700 text-white font-code text-[11px] font-bold flex items-center justify-center">
                    {targetModule === 'snaglist' ? '3' : '2'}
                  </span>
                  <span>{isAr ? 'عنوان الملاحظة وصياغتها الهندسية' : 'Observation Title & Description'}</span>
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={isAr ? 'عنوان مختصر للملاحظة (يُملأ تلقائياً أو يدوي)' : 'Short observation title (auto or manual)'}
                  className="w-full min-h-[44px] bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#F05A28] shadow-xs"
                />
              </div>

              {/* Description + Engineering Formatting Actions */}
              <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 space-y-2 shadow-xs">
                <textarea
                  ref={noteTextareaRef}
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب تفاصيل الملاحظة أو عدّل النص المفرغ ثم اضغط «ضبط الصياغة» أو «تصنيف وتعبئة»...'
                      : 'Write or refine note details, then tap Polish or Auto-Tag...'
                  }
                  className="w-full bg-transparent px-1.5 py-1 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none"
                />

                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handlePolishNote()}
                    disabled={!noteText.trim() || aiNoteBusy !== null || isRecording}
                    className="min-h-[34px] flex-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 disabled:opacity-45 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1"
                  >
                    {aiNoteBusy === 'polish' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3 text-[#F05A28]" />}
                    <span>{isAr ? 'ضبط الصياغة' : 'Polish'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTranslateNote()}
                    disabled={!noteText.trim() || aiNoteBusy !== null || isRecording}
                    className="min-h-[34px] flex-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 disabled:opacity-45 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1"
                  >
                    {aiNoteBusy === 'translate' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3 text-blue-500" />}
                    <span>{isAr ? 'ترجمة' : 'Translate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyClassificationFromText(noteText)}
                    disabled={noteText.trim().length < 4 || aiNoteBusy !== null || isRecording}
                    className="min-h-[34px] flex-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 disabled:opacity-45 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1"
                  >
                    {aiNoteBusy === 'classify' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-emerald-500" />}
                    <span>{isAr ? 'تصنيف وتعبئة' : 'Auto-Fill'}</span>
                  </button>
                  {previousNoteBackup !== null && (
                    <button
                      type="button"
                      onClick={handleUndoNoteTransform}
                      className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs flex items-center"
                      title={isAr ? 'تراجع' : 'Undo'}
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Discipline Segmented Buttons */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 px-0.5">
                  {isAr ? 'التخصص' : 'Discipline'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {disciplines.slice(0, 6).map((d) => {
                    const active = disciplineId === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleSelectDiscipline(d.id)}
                        className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-bold truncate transition-colors ${
                          active
                            ? 'bg-[#F05A28] text-white border-[#F05A28] shadow-xs'
                            : 'bg-white dark:bg-[#141A23] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-[#F05A28]/50'
                        }`}
                      >
                        {isAr ? d.nameAr : d.nameEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Location 3-Segment Row (Zone | Sub-Discipline | Contractor) */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 px-0.5">
                  {isAr ? 'القطاع / البند الفرعي / المقاول' : 'Zone / Trade / Contractor'}
                </div>
                <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-3 divide-x rtl:divide-x-reverse divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-xs">
                  <label className="min-h-[44px] px-2 flex items-center justify-between gap-1 cursor-pointer">
                    <select
                      value={locationZone}
                      onChange={(e) => setLocationZone(e.target.value)}
                      aria-label={isAr ? 'القطاع' : 'Zone'}
                      className="w-full bg-transparent text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none truncate text-center"
                    >
                      {zoneOptions.map((z) => (
                        <option key={z} value={z} className="bg-white dark:bg-[#141A23] text-slate-900 dark:text-slate-100">
                          {z}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="min-h-[44px] px-2 flex items-center justify-between gap-1 cursor-pointer">
                    <select
                      value={availableSubDisciplines.includes(subDiscipline) ? subDiscipline : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') setSubDiscipline('');
                        else setSubDiscipline(e.target.value);
                      }}
                      aria-label={isAr ? 'البند' : 'Item'}
                      className="w-full bg-transparent text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none truncate text-center"
                    >
                      {availableSubDisciplines.map((sub) => (
                        <option key={sub} value={sub} className="bg-white dark:bg-[#141A23] text-slate-900 dark:text-slate-100">
                          {sub}
                        </option>
                      ))}
                      <option value="__custom__" className="bg-white dark:bg-[#141A23] text-slate-900 dark:text-slate-100">
                        {isAr ? 'مخصص...' : 'Custom...'}
                      </option>
                    </select>
                  </label>

                  <label className="min-h-[44px] px-2 flex items-center justify-between gap-1 cursor-pointer">
                    <select
                      value={contractor}
                      onChange={(e) => setContractor(e.target.value)}
                      aria-label={isAr ? 'المقاول' : 'Contractor'}
                      className="w-full bg-transparent text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none truncate text-center"
                    >
                      <option value="" className="bg-white dark:bg-[#141A23] text-slate-900 dark:text-slate-100">
                        {isAr ? 'المقاول' : 'Contractor'}
                      </option>
                      {systemSettings.customContractors.map((c) => (
                        <option key={c} value={c} className="bg-white dark:bg-[#141A23] text-slate-900 dark:text-slate-100">
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {(!availableSubDisciplines.includes(subDiscipline) || subDiscipline === '') && (
                  <input
                    type="text"
                    value={subDiscipline}
                    onChange={(e) => setSubDiscipline(e.target.value)}
                    placeholder={isAr ? 'اكتب نوع البند يدوياً...' : 'Type sub-item...'}
                    className="w-full min-h-[42px] bg-white dark:bg-[#141A23] border border-[#F05A28] rounded-xl px-3.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                )}
              </div>

              {/* Priority Segmented Bar */}
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 px-0.5">
                  {isAr ? 'الأولوية' : 'Priority'}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([
                    { id: 'low', ar: 'منخفضة', en: 'Low' },
                    { id: 'medium', ar: 'متوسطة', en: 'Medium' },
                    { id: 'high', ar: 'عاجلة', en: 'High' },
                    { id: 'critical', ar: 'حرجة', en: 'Critical' },
                  ] as const).map((pr) => {
                    const active = priority === pr.id;
                    return (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => setPriority(pr.id)}
                        className={`min-h-[36px] rounded-xl border text-[11px] font-bold transition-colors ${
                          active
                            ? pr.id === 'critical'
                              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                              : pr.id === 'high'
                              ? 'bg-[#F05A28] text-white border-[#F05A28] shadow-xs'
                              : 'bg-[#1E242D] text-white border-[#1E242D] dark:bg-slate-200 dark:text-slate-900 shadow-xs'
                            : 'bg-white dark:bg-[#141A23] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {isAr ? pr.ar : pr.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 4. STEP 4: PHOTOS / CAMERA & MARKUP */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 px-0.5">
                <span className="w-5 h-5 rounded-md bg-slate-800 dark:bg-slate-700 text-white font-code text-[11px] font-bold flex items-center justify-center">
                  {targetModule === 'snaglist' ? '4' : '3'}
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? 'صور الملاحظة والتوثيق' : 'Site Photos & Markup'}
                </span>
              </div>

              {capturedPhotos.length > 0 ? (
                (() => {
                  const safeIdx = Math.min(activePhotoIndex, capturedPhotos.length - 1);
                  const activePhoto = capturedPhotos[safeIdx];
                  const activeSrc = (activePhoto?.annotatedUrl || activePhoto?.originalUrl || '').trim();
                  return (
                    <div className="relative h-48 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xs">
                      {activeSrc ? (
                        <img
                          src={activeSrc}
                          alt={`Observation ${safeIdx + 1}`}
                          onClick={() => activePhoto && setMarkupPhotoId(activePhoto.id)}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setCapturedPhotos((prev) => {
                            const next = prev.filter((item) => item.id !== activePhoto.id);
                            setActivePhotoIndex((cur) => Math.max(0, Math.min(cur, Math.max(0, next.length - 1))));
                            return next;
                          });
                        }}
                        aria-label={isAr ? 'حذف الصورة' : 'Remove photo'}
                        className="absolute top-2.5 end-2.5 w-8 h-8 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center shadow-md transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => activePhoto && setMarkupPhotoId(activePhoto.id)}
                        className="absolute bottom-2.5 start-2.5 px-2.5 py-1 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-xs"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isAr ? 'رسم وتعليم' : 'Markup'}</span>
                      </button>
                    </div>
                  );
                })()
              ) : (
                <div className="h-36 rounded-2xl bg-white dark:bg-[#141A23] border-2 border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center gap-2 p-4 shadow-xs">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="w-11 h-11 rounded-full bg-orange-50 dark:bg-orange-950/40 text-[#F05A28] flex items-center justify-center hover:scale-105 transition-transform"
                    aria-label={isAr ? 'التقاط صورة' : 'Take Photo'}
                  >
                    <Camera className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    {isAr ? 'التقط صورة للملاحظة بالكاميرا' : 'Tap to capture site photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="text-[11px] font-semibold text-[#F05A28] hover:underline flex items-center gap-1"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'أو اختر من الاستوديو' : 'Or pick from gallery'}</span>
                  </button>
                </div>
              )}

              {/* Thumbnail Strip + Add Photo Tile */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {capturedPhotos.map((cp, idx) => {
                  const cpSrc = (cp.annotatedUrl || cp.originalUrl || '').trim();
                  const isActive = idx === Math.min(activePhotoIndex, capturedPhotos.length - 1);
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => setActivePhotoIndex(idx)}
                      className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-slate-900 transition-all ${
                        isActive
                          ? 'ring-2 ring-[#F05A28] border-2 border-white dark:border-[#141A23]'
                          : 'border border-slate-200 dark:border-slate-700 opacity-85 hover:opacity-100'
                      }`}
                    >
                      {cpSrc ? <img src={cpSrc} alt={`Thumb ${idx + 1}`} className="w-full h-full object-cover" /> : null}
                      {cp.annotatedUrl && (
                        <span className="absolute bottom-1 end-1 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-20 h-16 rounded-xl bg-white dark:bg-[#141A23] border border-dashed border-slate-300 dark:border-slate-700 hover:border-[#F05A28] text-slate-600 dark:text-slate-300 flex flex-col items-center justify-center gap-1 shrink-0 transition-colors"
                >
                  <Camera className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                  <span className="text-[10px] font-semibold">{isAr ? 'إضافة صورة' : 'Add Photo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-16 h-16 rounded-xl bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-700 hover:border-[#F05A28] text-slate-600 dark:text-slate-300 flex flex-col items-center justify-center gap-1 shrink-0 transition-colors"
                  title={isAr ? 'اختيار من المعرض' : 'Pick from Gallery'}
                >
                  <ImagePlus className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                  <span className="text-[10px] font-semibold">{isAr ? 'استوديو' : 'Gallery'}</span>
                </button>
              </div>
            </div>

            {/* 5. STEP 5: PRIMARY SAVE BUTTON + STATUS FOOTER */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveAndOpenNext()}
                disabled={isSaving}
                className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
                <span>
                  {targetModule === 'snaglist'
                    ? quickCaptureMode
                      ? isAr
                        ? 'حفظ والانتقال للتالية فوراً'
                        : `Save & Next (${nextSerial})`
                      : isAr
                      ? 'حفظ على الجهاز'
                      : `Save Locally (${nextSerial})`
                    : isAr
                    ? 'حفظ في المعرض'
                    : 'Save to Gallery'}
                </span>
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-[#F05A28]'}`} />
                <span>
                  {isOnline
                    ? isAr ? 'متصل بالسحابة • محفوظ محلياً وجاهز للمزامنة اليدوية' : 'Online • Saved locally & ready for manual sync'
                    : isAr ? 'بدون اتصال • محفوظ محلياً' : 'Offline • Saved locally'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: OBSERVATIONS REGISTER (MATCHES REFERENCE SCREENSHOT)       */}
        {/* ================================================================= */}
        {mobileTab === 'notes' && (
          <div className="flex-1 flex flex-col gap-3 pt-3 pb-6">
            {/* Rounded Search Input */}
            <div className="px-3.5">
              <div className="relative bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3.5 pointer-events-none" />
                <input
                  ref={notesSearchInputRef}
                  type="text"
                  value={notesSearch}
                  onChange={(e) => setNotesSearch(e.target.value)}
                  placeholder={isAr ? 'البحث في الملاحظات...' : 'Search observations...'}
                  className="w-full min-h-[44px] bg-transparent ps-3.5 pe-10 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                {notesSearch && (
                  <button
                    type="button"
                    onClick={() => setNotesSearch('')}
                    aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                    className="absolute top-1/2 -translate-y-1/2 start-2.5 w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* 4 Underline Status Tabs */}
            <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 px-2 bg-white/70 dark:bg-[#141A23]/70">
              {(
                [
                  {
                    id: 'all' as NotesStatusFilter,
                    label: isAr ? `الكل (${stats.totalCount})` : `All (${stats.totalCount})`,
                  },
                  {
                    id: 'open_group' as NotesStatusFilter,
                    label: isAr ? `مفتوح (${stats.openGroupCount})` : `Open (${stats.openGroupCount})`,
                  },
                  {
                    id: 'in_progress' as NotesStatusFilter,
                    label: isAr ? `قيد المعالجة (${stats.inProgressCount})` : `Active (${stats.inProgressCount})`,
                  },
                  {
                    id: 'closed_group' as NotesStatusFilter,
                    label: isAr ? `مغلق (${stats.closedCount})` : `Closed (${stats.closedCount})`,
                  },
                ] as const
              ).map((tab) => {
                const active = notesStatusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setNotesFilter('all');
                      setNotesStatusFilter(tab.id);
                    }}
                    className={`min-h-[42px] px-1 text-[11px] sm:text-xs whitespace-nowrap tabular-nums transition-colors border-b-[2.5px] ${
                      active
                        ? 'border-[#F05A28] text-slate-900 dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 font-medium hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Optional Collapsible Discipline & Source Filter Drawer */}
            {showNotesFilterBar && (
              <div className="mx-3.5 bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-xs">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'all', label: isAr ? `الكل (${stats.totalCount})` : `All (${stats.totalCount})` },
                      { id: 'today', label: isAr ? `اليوم (${stats.todayCount})` : `Today (${stats.todayCount})` },
                      { id: 'mobile', label: isAr ? `الموبايل (${stats.mobileCount})` : `Mobile (${stats.mobileCount})` },
                      { id: 'pending', label: isAr ? `معلّق (${stats.pendingObsCount})` : `Pending (${stats.pendingObsCount})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setNotesFilter(item.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] shrink-0 border tabular-nums whitespace-nowrap transition-colors ${
                        notesFilter === item.id
                          ? 'bg-[#F05A28] text-white border-[#F05A28] font-bold'
                          : 'bg-[#F4F5F7] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={notesDisciplineFilter}
                    onChange={(e) => setNotesDisciplineFilter(e.target.value)}
                    className="flex-1 min-h-[40px] bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl px-3 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#F05A28]"
                  >
                    <option value="all">{isAr ? 'التخصص: الكل' : 'Discipline: All'}</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => switchMobileTab('blueprint')}
                    className="min-h-[40px] px-3 rounded-xl bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#F05A28] flex items-center gap-1.5 shrink-0"
                  >
                    <MapIcon className="w-4 h-4" />
                    <span>{isAr ? 'المخطط' : 'Plan'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Cards List */}
            <div className="px-3.5 space-y-3">
              {filteredObservations.length === 0 ? (
                <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2.5 shadow-xs">
                  <ListChecks className="w-10 h-10 text-slate-400 mx-auto" />
                  <div className="font-bold text-sm text-slate-800 dark:text-slate-100">
                    {isAr ? 'لا توجد ملاحظات مطابقة للبحث' : 'No matching observations'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotesSearch('');
                      setNotesFilter('all');
                      setNotesStatusFilter('all');
                      setNotesDisciplineFilter('all');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#F05A28] text-white text-xs font-bold"
                  >
                    {isAr ? 'عرض جميع الملاحظات' : 'Reset Filters'}
                  </button>
                </div>
              ) : (
                filteredObservations.map((obs) => {
                  const disc = disciplines.find((d) => d.id === obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);
                  const isClosedOrVerified = obs.status === 'closed' || obs.status === 'verified';
                  const validPhotos = (obs.photos || []).filter((ph) =>
                    Boolean((ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || ph.thumbnailUrl || '').trim())
                  );
                  const thumbSrc = validPhotos[0]
                    ? (validPhotos[0].thumbnailUrl || validPhotos[0].markedUpUrl || validPhotos[0].annotatedUrl || validPhotos[0].originalUrl || '').trim()
                    : '';
                  const missingLocation = !obs.pin || (obs.pin.x === 0 && obs.pin.y === 0);

                  const discBadgeClass =
                    obs.disciplineId === 'struct'
                      ? 'bg-orange-50 dark:bg-orange-950/40 text-[#F05A28]'
                      : obs.disciplineId === 'arch'
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';

                  const statusPillClass = missingLocation
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : obs.status === 'in_progress'
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : obs.status === 'closed' || obs.status === 'verified'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    : obs.status === 'reopened'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';

                  const dotColor =
                    obs.status === 'in_progress'
                      ? 'bg-blue-500'
                      : obs.status === 'closed' || obs.status === 'verified'
                      ? 'bg-slate-500'
                      : obs.status === 'reopened'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';

                  const rawTime = obs.updatedAt && obs.updatedAt.includes('T') ? obs.updatedAt.slice(11, 16) : '';
                  const timeLabel = rawTime ? formatTime12h(rawTime) : '';
                  const menuOpen = notesActionMenuObsId === obs.id;

                  return (
                    <article
                      key={obs.id}
                      className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
                    >
                      <div className="p-3 flex items-stretch gap-3">
                        {/* Side Thumbnail */}
                        <button
                          type="button"
                          onClick={() => onSelectObservation(obs)}
                          className="w-24 h-28 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 relative border border-slate-200 dark:border-slate-700"
                        >
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={obs.serialNumber}
                              className="w-full h-full object-cover block"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                              <Camera className="w-5 h-5" />
                              <span className="text-[10px] font-code">{obs.serialNumber}</span>
                            </div>
                          )}
                          {validPhotos.length > 1 && (
                            <span className="absolute bottom-1.5 end-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white font-code text-[9px] font-bold tabular-nums">
                              +{validPhotos.length - 1}
                            </span>
                          )}
                        </button>

                        {/* Main Info Column */}
                        <button
                          type="button"
                          onClick={() => onSelectObservation(obs)}
                          className="flex-1 min-w-0 flex flex-col justify-between text-start"
                        >
                          <div className="space-y-1">
                            {/* Serial + Discipline Badge */}
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-code text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                {obs.serialNumber}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${discBadgeClass}`}>
                                {disc ? (isAr ? disc.nameAr : disc.code) : obs.disciplineId}
                              </span>
                            </div>

                            {/* Status Pill */}
                            <div className="flex items-center gap-1.5">
                              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold ${statusPillClass}`}>
                                {missingLocation ? (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                ) : (
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                                )}
                                <span>
                                  {missingLocation
                                    ? isAr ? 'موقع غير محدد' : 'Location missing'
                                    : isAr ? statusInfo.textAr : statusInfo.textEn}
                                </span>
                              </span>
                            </div>

                            {/* Title */}
                            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate pt-0.5">
                              {obs.title}
                            </h3>

                            {/* Location Line */}
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                              <span className="truncate">
                                {obs.locationZone}
                                {obs.subDiscipline ? ` / ${obs.subDiscipline}` : ''}
                                {obs.contractor ? ` / ${obs.contractor}` : ''}
                              </span>
                            </div>

                            {/* Short Description */}
                            {obs.description && obs.description !== obs.title && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {obs.description}
                              </p>
                            )}
                          </div>
                        </button>
                      </div>

                      {/* Hairline Footer: Timestamp + Quick Actions Toggle */}
                      <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <div className="flex items-center gap-2 font-code tabular-nums">
                          <span>
                            {obs.createdAt.replace(/-/g, '/')}{timeLabel ? ` ${timeLabel}` : ''}
                          </span>
                          {(obs.syncStatus === 'pending_sync' || obs.syncStatus === 'local_only') && (
                            <span className="text-[10px] font-sans font-semibold text-[#F05A28]">
                              · {isAr ? 'محلي' : 'Local'}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setNotesActionMenuObsId(menuOpen ? null : obs.id)}
                          aria-label={isAr ? 'إجراءات الملاحظة' : 'Observation actions'}
                          className="w-8 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Inline Quick Actions Drawer when ••• is clicked */}
                      {menuOpen && (
                        <div className="px-3 pb-3 pt-1 flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/60">
                          <button
                            type="button"
                            onClick={() => {
                              setNotesActionMenuObsId(null);
                              onSelectObservation(obs);
                            }}
                            className="flex-1 min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            <span>{isAr ? 'التفاصيل' : 'Details'}</span>
                          </button>

                          {!isClosedOrVerified ? (
                            <button
                              type="button"
                              onClick={() => {
                                setNotesActionMenuObsId(null);
                                openVerifyModal(obs, 'closed');
                              }}
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تلافي وإغلاق' : 'Verify & Close'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setNotesActionMenuObsId(null);
                                openVerifyModal(obs, 'reopened');
                              }}
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isAr ? 'إعادة فتح' : 'Re-open'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: DEDICATED INTERACTIVE BLUEPRINT PLAN EXPLORER              */}
        {/* ================================================================= */}
        {mobileTab === 'blueprint' && (
          <div className="px-3.5 pt-3 pb-6 space-y-3">
            <div
              className={
                isExplorerExpanded
                  ? 'fixed inset-0 z-[100] h-[100dvh] w-screen bg-[#0B0F17] flex flex-col p-2.5 gap-2'
                  : 'bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3 shadow-xs'
              }
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className={`font-bold text-xs tabular-nums block truncate ${isExplorerExpanded ? 'text-slate-100' : 'text-slate-900 dark:text-slate-100'}`}>
                    {isAr ? `خريطة الموقع التفاعلية (${explorerZoom}x)` : `Interactive Plan (${explorerZoom}x)`}
                  </span>
                  <span className={`text-[10px] font-code tabular-nums ${isExplorerExpanded ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {isAr ? `${snagOnlyObservations.length} دبوس مسجل` : `${snagOnlyObservations.length} pins`}
                    {localPendingMapPins.length > 0 ? ` · ${localPendingMapPins.length} ${isAr ? 'معلّق' : 'local'}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!isExplorerExpanded && (
                    <button
                      type="button"
                      onClick={() => void handleCacheOfflineBlueprint()}
                      disabled={blueprintCacheState === 'caching'}
                      className={`min-h-[38px] px-2.5 rounded-xl border font-bold text-[11px] flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        blueprintCacheState === 'cached'
                          ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                          : 'bg-[#F4F5F7] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#F05A28]'
                      }`}
                    >
                      {blueprintCacheState === 'caching' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F05A28]" />
                      ) : blueprintCacheState === 'cached' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-[#F05A28]" />
                      )}
                      <span>
                        {blueprintCacheState === 'caching'
                          ? isAr ? 'جاري الحفظ...' : 'Caching...'
                          : blueprintCacheState === 'cached'
                          ? isAr ? 'جاهز أوفلاين' : 'Offline Ready'
                          : isAr ? 'حفظ المخطط أوفلاين' : 'Cache Plan'}
                      </span>
                    </button>
                  )}
                  {!isExplorerExpanded && (
                    <button
                      type="button"
                      onClick={() => switchMobileTab('gallery')}
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#F05A28]" />
                      <span>{isAr ? `الصور (${dailyPhotos.length})` : `Photos (${dailyPhotos.length})`}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsExplorerExpanded((v) => !v)}
                    className="min-h-[38px] px-3 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {isExplorerExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    <span>{isExplorerExpanded ? (isAr ? 'إغلاق' : 'Close') : (isAr ? 'ملء الشاشة' : 'Full Screen')}</span>
                  </button>
                </div>
              </div>

              <div
                ref={explorerMapContainerRef}
                onPointerDown={handleExplorerPointerDown}
                onPointerMove={handleExplorerPointerMove}
                onPointerUp={handleExplorerPointerUp}
                onTouchStart={(e) => handleMapTouchStart(e, explorerZoom, explorerPan)}
                onTouchMove={(e) => handleMapTouchMove(e, setExplorerZoom, setExplorerPan)}
                onTouchEnd={(e) => handleMapTouchEnd(e)}
                className={`relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#0B0F17] touch-none select-none cursor-crosshair flex items-center justify-center ${
                  isExplorerExpanded ? 'flex-1' : 'h-[60dvh] min-h-[340px]'
                }`}
              >
                <div
                  className="relative flex items-center justify-center"
                  style={{
                    transform: `translate3d(${explorerPan.x}px, ${explorerPan.y}px, 0)`,
                  }}
                >
                  <div className="relative block leading-none shrink-0" style={zoomedExplorerStyle}>
                    <img
                      ref={explorerImgRef}
                      src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                      alt={project.drawingTitle}
                      decoding="sync"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) setBlueprintNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                      }}
                      draggable={false}
                      style={{ imageRendering: 'auto' }}
                      className={zoomedExplorerStyle ? 'w-full h-full block pointer-events-none select-none' : 'max-w-full max-h-[60dvh] w-auto h-auto block pointer-events-none select-none'}
                    />
                    {clusterExplorerAll.map((cluster) => {
                      if (cluster.isCluster) {
                        return (
                          <button
                            key={cluster.id}
                            type="button"
                            onPointerDown={(ev) => ev.stopPropagation()}
                            onPointerUp={(ev) => {
                              ev.stopPropagation();
                              focusClusterOnCanvas(cluster.center, explorerZoom, baseExplorerSize, setExplorerZoom, setExplorerPan);
                            }}
                            onTouchStart={(ev) => ev.stopPropagation()}
                            onTouchEnd={(ev) => {
                              ev.stopPropagation();
                              focusClusterOnCanvas(cluster.center, explorerZoom, baseExplorerSize, setExplorerZoom, setExplorerPan);
                            }}
                            onClick={(ev) => ev.stopPropagation()}
                            style={{ left: `${cluster.center.x}%`, top: `${cluster.center.y}%`, transform: 'translate(-50%, -50%)' }}
                            aria-label={isAr ? `تجمع ${cluster.items.length} ملاحظات` : `Cluster of ${cluster.items.length} snags`}
                            className="absolute z-10 w-8 h-8 rounded-full bg-[#F05A28] text-white border-2 border-white shadow-lg font-code text-xs font-bold flex items-center justify-center"
                          >
                            {cluster.items.length}
                          </button>
                        );
                      }
                      const obs = cluster.items[0];
                      const disc = disciplines.find((d) => d.id === obs.disciplineId);
                      const isSel = selectedMapObs?.id === obs.id;
                      const isLocalPending = obs.syncStatus === 'pending_sync' || obs.syncStatus === 'local_only' || localPendingObsIdSet.has(obs.id);
                      return (
                        <button
                          key={obs.id}
                          type="button"
                          onPointerDown={(ev) => ev.stopPropagation()}
                          onPointerUp={(ev) => {
                            ev.stopPropagation();
                            setSelectedMapObs(obs);
                            setDraftExplorerPin(null);
                          }}
                          onTouchStart={(ev) => ev.stopPropagation()}
                          onTouchEnd={(ev) => {
                            ev.stopPropagation();
                            setSelectedMapObs(obs);
                            setDraftExplorerPin(null);
                          }}
                          onClick={(ev) => ev.stopPropagation()}
                          style={{
                            left: `${obs.pin.x}%`,
                            top: `${obs.pin.y}%`,
                            transform: 'translate(-50%, -100%)',
                            transformOrigin: 'bottom center',
                          }}
                          aria-label={`${obs.serialNumber} ${obs.title}`}
                          className="absolute flex flex-col items-center z-[9]"
                        >
                          {isSel && <span className="absolute bottom-0 w-6 h-6 rounded-full bg-[#F05A28]/30 ring-2 ring-[#F05A28]/60 pointer-events-none" />}
                          <span
                            className={`px-1 rounded text-[8px] font-code font-semibold text-white shadow relative ${
                              isSel
                                ? 'ring-2 ring-[#F05A28]'
                                : isLocalPending
                                ? 'ring-1 ring-amber-400'
                                : ''
                            }`}
                            style={{ backgroundColor: disc?.color || '#F05A28' }}
                          >
                            {obs.serialNumber}
                          </span>
                          <MapPin
                            className="w-5 h-5 drop-shadow relative"
                            style={{ color: isSel ? '#F05A28' : disc?.color || '#F05A28', fill: isLocalPending ? '#fef3c7' : '#ffffff' }}
                          />
                        </button>
                      );
                    })}
                    {draftExplorerPin && (
                      <div style={{ left: `${draftExplorerPin.x}%`, top: `${draftExplorerPin.y}%`, transform: 'translate(-50%, -100%)' }} className="absolute pointer-events-none flex items-center justify-center z-10">
                        <span className="absolute bottom-0 w-6 h-6 rounded-full bg-[#F05A28]/30 ring-2 ring-[#F05A28]/60" />
                        <MapPin className="relative w-7 h-7 text-[#F05A28] fill-orange-200" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Minimal Corner Floating Zoom Controls */}
                <div
                  className="absolute bottom-2.5 end-2.5 z-30 flex items-center gap-1 bg-white/95 dark:bg-[#141A23]/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl p-1 shadow-md"
                  onPointerDown={(ev) => ev.stopPropagation()}
                >
                  <button type="button" onClick={() => applyZoomCentered(explorerZoom * 1.5, explorerZoom, setExplorerZoom, setExplorerPan)} className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex items-center justify-center"><ZoomIn className="w-4 h-4" /></button>
                  <button type="button" onClick={() => { setExplorerZoom(1); setExplorerPan({ x: 0, y: 0 }); }} className="px-2 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-[#F05A28] font-code text-[11px] font-semibold flex items-center justify-center"><RotateCcw className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => applyZoomCentered(explorerZoom / 1.5, explorerZoom, setExplorerZoom, setExplorerPan)} className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex items-center justify-center"><ZoomOut className="w-4 h-4" /></button>
                </div>
              </div>

              {selectedMapObs && (
                <div className="bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate font-code">{selectedMapObs.serialNumber} — {selectedMapObs.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{selectedMapObs.locationZone}</div>
                    </div>
                    <button type="button" onClick={() => onSelectObservation(selectedMapObs)} className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-bold text-xs shrink-0 whitespace-nowrap">
                      {isAr ? 'التفاصيل' : 'Details'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => openVerifyModal(selectedMapObs, selectedMapObs.status === 'closed' || selectedMapObs.status === 'verified' ? 'reopened' : 'closed')}
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {selectedMapObs.status === 'closed' || selectedMapObs.status === 'verified'
                        ? (isAr ? 'إعادة فحص / إعادة فتح الملاحظة' : 'Re-inspect / Re-open')
                        : (isAr ? 'فحص وإغلاق بصورة بعد الإصلاح' : 'Verify & Close (After Photo)')}
                    </span>
                  </button>
                </div>
              )}

              {draftExplorerPin && (
                <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800/70 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-orange-950 dark:text-orange-200 font-code tabular-nums">X: {draftExplorerPin.x}%, Y: {draftExplorerPin.y}%</div>
                  <button
                    type="button"
                    onClick={() => {
                      setPinCoords(draftExplorerPin);
                      setHasTappedMap(true);
                      setIsPinLocked(false);
                      setDraftExplorerPin(null);
                      setIsExplorerExpanded(false);
                      setTargetModule('snaglist');
                      switchMobileTab('capture');
                      openFullscreenPinEditor(true);
                    }}
                    className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-bold text-xs whitespace-nowrap"
                  >
                    {isAr ? 'إضافة ملاحظة هنا (ملء الشاشة)' : 'Add Snag Here (Fullscreen)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: SNAGLIST PHOTOS & MOBILE GALLERY (DISCIPLINES + CHRONO)    */}
        {/* ================================================================= */}
        {mobileTab === 'gallery' && (
          <div className="space-y-3 px-3.5 pt-3 pb-6">
            {/* Discipline Folders & Chronological Sort */}
            <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => switchMobileTab('blueprint')}
                  className="text-xs font-bold text-[#F05A28] flex items-center gap-1"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>{isAr ? 'العودة للمخططات' : 'Back to Plans'}</span>
                </button>
                <span className="font-code text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  {mobileGalleryPhotos.length} {isAr ? 'صورة' : 'photos'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setMobileGalleryDisc('all')}
                  className={`min-h-[38px] px-3 rounded-xl text-xs shrink-0 border whitespace-nowrap tabular-nums transition-colors ${
                    mobileGalleryDisc === 'all'
                      ? 'bg-[#F05A28] text-white border-[#F05A28] font-bold'
                      : 'bg-[#F4F5F7] dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 font-medium'
                  }`}
                >
                  {isAr ? `الكل (${mobileGalleryCounts.all || 0})` : `All (${mobileGalleryCounts.all || 0})`}
                </button>
                {disciplines.map((d) => {
                  const active = mobileGalleryDisc === d.id;
                  const cnt = mobileGalleryCounts[d.id] || 0;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setMobileGalleryDisc(d.id)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs shrink-0 border flex items-center gap-1.5 whitespace-nowrap tabular-nums transition-colors ${
                        active
                          ? 'bg-[#F05A28] text-white border-[#F05A28] font-bold'
                          : 'bg-[#F4F5F7] dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 font-medium'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: active ? '#ffffff' : d.color }} />
                      <span>{isAr ? d.nameAr : d.code}</span>
                      <span className="font-code text-[11px] opacity-85">({cnt})</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="text"
                    value={mobileGallerySearch}
                    onChange={(e) => setMobileGallerySearch(e.target.value)}
                    placeholder={
                      isAr
                        ? 'ابحث برقم الملاحظة أو التاريخ أو القطاع...'
                        : 'Search by serial, date, zone, caption...'
                    }
                    className="w-full min-h-[42px] bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl ps-9 pe-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#F05A28]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileGallerySort((s) => (s === 'newest' ? 'oldest' : 'newest'))}
                  className="min-h-[42px] px-3 rounded-xl bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#F05A28]" />
                  <span>
                    {mobileGallerySort === 'newest'
                      ? isAr ? 'الأحدث' : 'Newest'
                      : isAr ? 'الأقدم' : 'Oldest'}
                  </span>
                </button>
              </div>
            </div>

            {mobileGalleryPhotos.length === 0 ? (
              <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2 shadow-xs">
                <ImageIcon className="w-10 h-10 text-slate-400 mx-auto" />
                <div className="font-bold text-sm text-slate-800 dark:text-slate-100">
                  {isAr ? 'لا توجد صور مطابقة في هذا التخصص' : 'No photos in this folder'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'أي صورة تُلتقط في «التقاط» وتُحفظ تظهر هنا تلقائياً برقم الملاحظة والتخصص.'
                    : 'Photos saved from Capture appear here automatically by Discipline and Serial.'}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {mobileGalleryPhotos.map((p) => {
                  const serial = resolveMobilePhotoSerial(p);
                  const imgSrc = (p.thumbnailUrl || p.annotatedUrl || p.url || '').trim();
                  const disc = p.disciplineId ? disciplines.find((d) => d.id === p.disciplineId) : undefined;
                  const isReopen = p.workCategory?.includes('إعادة فتح') || p.caption?.includes('[إعادة فتح');
                  const isAfter = !isReopen && (p.workCategory?.includes('بعد التلافي') || p.caption?.includes('[بعد التلافي'));
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightboxPhoto(p)}
                      className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-start hover:border-[#F05A28] transition-colors flex flex-col justify-between shadow-xs"
                    >
                      <div className="relative h-36 bg-slate-900 w-full overflow-hidden flex items-center justify-center">
                        {imgSrc ? <img src={imgSrc} alt={p.caption || 'Snag'} className="w-full h-full object-cover" /> : <span className="text-xs text-slate-400">-</span>}
                        {serial && (
                          <span className="absolute top-1.5 start-1.5 px-2 py-0.5 rounded-md bg-[#1E242D]/90 text-white font-code text-[10px] font-semibold tabular-nums shadow">
                            {serial}
                          </span>
                        )}
                        {(isAfter || isReopen) && (
                          <span
                            className={`absolute bottom-1.5 end-1.5 px-1.5 py-0.5 rounded-md text-white text-[9px] font-semibold ${
                              isReopen ? 'bg-amber-600' : 'bg-emerald-600'
                            }`}
                          >
                            {isReopen ? (isAr ? 'إعادة فتح' : 'Re-open') : isAr ? 'بعد' : 'After'}
                          </span>
                        )}
                        {p.annotatedUrl && (
                          <span className="absolute bottom-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-emerald-600/95 text-white flex items-center justify-center">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                        {disc && (
                          <span
                            className="absolute top-1.5 end-1.5 px-1.5 py-0.5 rounded-md text-white font-code text-[9px] font-semibold"
                            style={{ backgroundColor: disc.color }}
                          >
                            {disc.code}
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 space-y-1">
                        <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                          {p.caption || (isAr ? 'صورة معاينة ميدانية' : 'Field Inspection Photo')}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-code tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="truncate font-sans font-medium">{p.zone || 'Piazza'}</span>
                          <span className="shrink-0">{p.date}</span>
                        </div>
                        <div className="text-[10px] font-code text-[#F05A28] font-semibold tabular-nums">
                          {formatTime12h(p.time)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: CLOUD SYNC CENTER & SETTINGS (MODULARIZED)                 */}
        {/* ================================================================= */}
        {mobileTab === 'sync' && (
          <MobileSyncTab
            language={language}
            project={project}
            disciplines={disciplines}
            systemSettings={systemSettings}
            observations={observations}
            dailyPhotos={dailyPhotos}
            snagOnlyObservations={snagOnlyObservations}
            pendingSyncCount={pendingSyncCount}
            isSyncing={isSyncing}
            syncProgress={syncProgress}
            lastSyncSummary={lastSyncSummary}
            isOnline={isOnline}
            syncError={syncError}
            offlineAuthGuardMsg={offlineAuthGuardMsg}
            cloudUser={cloudUser}
            syncConflictsCount={syncConflictsCount}
            showAllSyncQueue={showAllSyncQueue}
            setShowAllSyncQueue={setShowAllSyncQueue}
            localCacheKB={localCacheKB}
            blueprintCacheState={blueprintCacheState}
            cacheClearing={cacheClearing}
            cacheActionNotice={cacheActionNotice}
            offlineSyncMsg={offlineSyncMsg}
            setOfflineSyncMsg={setOfflineSyncMsg}
            isMergingOffline={isMergingOffline}
            setIsMergingOffline={setIsMergingOffline}
            aiBridgeEnabled={aiBridgeEnabled}
            aiBridgePerms={aiBridgePerms}
            aiCommandText={aiCommandText}
            setAiCommandText={setAiCommandText}
            aiCommandBusy={aiCommandBusy}
            aiCommandResult={aiCommandResult}
            showAdvancedAiPairing={showAdvancedAiPairing}
            setShowAdvancedAiPairing={setShowAdvancedAiPairing}
            bridgeQrDataUrl={bridgeQrDataUrl}
            activeBridgeToken={activeBridgeToken}
            showBridgeToken={showBridgeToken}
            setShowBridgeToken={setShowBridgeToken}
            copiedBridgeBundle={copiedBridgeBundle}
            copiedCurlCmd={copiedCurlCmd}
            copiedBridgeEndpoint={copiedBridgeEndpoint}
            linkCopiedToast={linkCopiedToast}
            formatTime12h={formatTime12h}
            onTriggerSync={onTriggerSync}
            handleSafeCloudAuthOrSync={handleSafeCloudAuthOrSync}
            onOpenConflictResolver={onOpenConflictResolver}
            onSelectObservation={onSelectObservation}
            onSignOutGoogle={onSignOutGoogle}
            handleCacheOfflineBlueprint={handleCacheOfflineBlueprint}
            handleClearLocalCache={handleClearLocalCache}
            onMergeOfflineSync={onMergeOfflineSync}
            toggleAiBridgeMaster={toggleAiBridgeMaster}
            updateAiPermission={updateAiPermission}
            rotateAiBridgeToken={rotateAiBridgeToken}
            handleRunAiBridgeCommand={handleRunAiBridgeCommand}
            handleCopyBridgeBundle={handleCopyBridgeBundle}
            handleCopyBridgeCurl={handleCopyBridgeCurl}
            handleCopyBridgeEndpoint={handleCopyBridgeEndpoint}
            handleCopyMobileUrl={handleCopyMobileUrl}
            onToggleLanguage={onToggleLanguage}
            onToggleAutoSync={onToggleAutoSync}
            onSwitchToDesktop={onSwitchToDesktop}
            onOpenPlanView={onOpenPlanView}
          />
        )}
      </div>

      {/* 5-TAB BOTTOM NAVIGATION BAR MATCHING REFERENCE SCREENSHOT (#F05A28 ACTIVE) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 h-16 pb-safe bg-white/95 dark:bg-[#141A23]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 no-print">
        <button
          type="button"
          onClick={() => switchMobileTab('home')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            mobileTab === 'home' ? 'text-[#F05A28]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>{isAr ? 'الرئيسية' : 'Home'}</span>
        </button>

        <button
          type="button"
          onClick={() => switchMobileTab('notes')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            mobileTab === 'notes' ? 'text-[#F05A28]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ListChecks className="w-5 h-5" />
          <span>{isAr ? 'الملاحظات' : 'Snags'}</span>
        </button>

        <button
          type="button"
          onClick={() => switchMobileTab('capture')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            mobileTab === 'capture' ? 'text-[#F05A28]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Camera className="w-5 h-5" />
          <span>{isAr ? 'التقاط' : 'Capture'}</span>
        </button>

        <button
          type="button"
          onClick={() => switchMobileTab('sync')}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            mobileTab === 'sync' ? 'text-[#F05A28]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <RefreshCw className={`w-5 h-5 ${isSyncing ? 'animate-spin' : ''}`} />
            {pendingSyncCount > 0 && (
              <span className="absolute -top-1 -end-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F05A28] text-white text-[9px] font-code font-bold flex items-center justify-center tabular-nums">
                {pendingSyncCount}
              </span>
            )}
          </div>
          <span>{isAr ? 'المزامنة' : 'Sync'}</span>
        </button>

        <button
          type="button"
          onClick={() => switchMobileTab('blueprint')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            mobileTab === 'blueprint' || mobileTab === 'gallery' ? 'text-[#F05A28]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Folder className="w-5 h-5" />
          <span>{isAr ? 'المخططات' : 'Plans'}</span>
        </button>
      </nav>

      <ValidationAlertModal
        isOpen={validationModal.isOpen}
        mode={validationModal.mode}
        title={validationModal.title}
        subtitle={validationModal.subtitle}
        issues={validationModal.issues}
        proceedLabel={isAr ? 'تجاهل وحفظ على أي حال' : 'Save Anyway'}
        onProceedAnyway={
          validationModal.allowOverride
            ? () => {
                setValidationModal((v) => ({ ...v, isOpen: false }));
                void handleSaveAndOpenNext(true);
              }
            : undefined
        }
        onClose={() => setValidationModal((v) => ({ ...v, isOpen: false }))}
      />

      {markupTargetPhoto && (
        <ImageMarkupModal
          isOpen={Boolean(markupTargetPhoto)}
          onClose={() => setMarkupPhotoId(null)}
          imageUrl={markupTargetPhoto.annotatedUrl || markupTargetPhoto.originalUrl}
          photoId={markupTargetPhoto.id}
          initialCaption={markupTargetPhoto.caption}
          onSave={(annotatedDataUrl, updatedCaption) => {
            setCapturedPhotos((prev) =>
              prev.map((item) =>
                item.id === markupTargetPhoto.id
                  ? { ...item, annotatedUrl: annotatedDataUrl, caption: updatedCaption || item.caption }
                  : item
              )
            );
            setMarkupPhotoId(null);
          }}
        />
      )}

      {/* Quick Field Re-Inspection / Closure (Before vs After) Modal */}
      {verifyTargetObs && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-code font-semibold text-blue-600 dark:text-blue-400 tabular-nums">{verifyTargetObs.serialNumber}</div>
                <h3 className="font-semibold text-sm truncate">
                  {isAr ? 'إعادة الفحص الميداني السريع (قبل / بعد)' : 'Quick Field Re-Inspection (Before / After)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyTargetObs(null)}
                className="min-h-[38px] w-9 rounded-lg bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 flex-1">
              {/* Before reference preview */}
              <div className="bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 flex items-center gap-3">
                {(() => {
                  const verifyBeforeSrc = (
                    verifyTargetObs.photos?.[0]?.markedUpUrl ||
                    verifyTargetObs.photos?.[0]?.annotatedUrl ||
                    verifyTargetObs.photos?.[0]?.originalUrl ||
                    ''
                  ).trim();
                  return verifyBeforeSrc ? (
                    <img
                      src={verifyBeforeSrc}
                      alt="Before"
                      className="w-14 h-14 rounded-md object-cover border border-slate-300 dark:border-slate-600 shrink-0"
                    />
                  ) : null;
                })()}
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                    {isAr ? `المرجع الأصلي (قبل) · ${verifyTargetObs.locationZone}` : `Before Ref · ${verifyTargetObs.locationZone}`}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">{verifyTargetObs.title}</div>
                </div>
              </div>

              {/* Action status selector */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'verified' as const, ar: 'تم التحقق', en: 'Verified', cls: 'bg-teal-600 text-white border-teal-600' },
                    { id: 'closed' as const, ar: 'إغلاق نهائي', en: 'Closed', cls: 'bg-emerald-600 text-white border-emerald-600' },
                    { id: 'reopened' as const, ar: 'إعادة فتح', en: 'Re-open', cls: 'bg-blue-600 text-white border-blue-600' },
                  ]
                ).map((st) => {
                  const active = verifyNextStatus === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setVerifyNextStatus(st.id)}
                      className={`min-h-[44px] rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        active
                          ? st.cls
                          : 'bg-[#F8FAFC] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500/50'
                      }`}
                    >
                      {isAr ? st.ar : st.en}
                    </button>
                  );
                })}
              </div>

              {/* After Photo Capture + Markup */}
              <div className="space-y-2">
                <input
                  ref={verifyCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleVerifyPhotoSelect}
                  className="hidden"
                />
                {!verifyPhotoDraft ? (
                  <button
                    type="button"
                    onClick={() => verifyCameraInputRef.current?.click()}
                    className="w-full min-h-[54px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    <span>
                      {verifyNextStatus === 'reopened'
                        ? isAr ? 'التقاط صورة حالة إعادة الفتح' : 'Capture Re-open Photo'
                        : isAr ? 'التقاط صورة «بعد الإصلاح» وإضافتها للمعرض' : 'Capture After Closure Photo'}
                    </span>
                  </button>
                ) : (
                  <div className="border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 rounded-lg p-2 space-y-2">
                    <div className="relative h-44 rounded-md overflow-hidden bg-slate-900 flex items-center justify-center">
                      {(() => {
                        const verifyDraftSrc = (verifyPhotoDraft.annotatedUrl || verifyPhotoDraft.originalUrl || '').trim();
                        return verifyDraftSrc ? (
                          <img
                            src={verifyDraftSrc}
                            alt="After"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : null;
                      })()}
                      <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">
                        {verifyNextStatus === 'reopened' ? (isAr ? 'إعادة فتح' : 'Re-opened') : (isAr ? 'بعد التلافي' : 'After')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVerifyMarkupOpen(true)}
                        className="flex-1 min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isAr ? 'رسم وتحديد على الصورة' : 'Markup Photo'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerifyPhotoDraft(null)}
                        className="min-h-[40px] px-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold text-xs flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Closure Comment + Inline AI Polish / Translate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isAr ? 'تقرير الفحص والتلافي:' : 'Inspection Note:'}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={verifyAiBusy || !verifyComment.trim()}
                      onClick={() => void handleVerifyAiPolish('polish')}
                      className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-semibold flex items-center gap-1"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>{isAr ? 'صياغة' : 'Polish'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={verifyAiBusy || !verifyComment.trim()}
                      onClick={() => void handleVerifyAiPolish('translate')}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold flex items-center gap-1"
                    >
                      <Languages className="w-3 h-3" />
                      <span>{isAr ? 'ترجمة' : 'Translate'}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={verifyComment}
                  onChange={(e) => setVerifyComment(e.target.value)}
                  className="w-full rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 p-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17]">
              <button
                type="button"
                disabled={isSavingVerify}
                onClick={() => void handleSaveVerifyReopen()}
                className="w-full min-h-[50px] rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {isSavingVerify ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>
                  {isAr ? 'حفظ التحديث وتوجيه الصورة لـ «صور الاسناج ليست»' : 'Save Verification & Sync'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {verifyMarkupOpen && verifyPhotoDraft && (
        <ImageMarkupModal
          isOpen={verifyMarkupOpen}
          onClose={() => setVerifyMarkupOpen(false)}
          imageUrl={verifyPhotoDraft.annotatedUrl || verifyPhotoDraft.originalUrl}
          photoId={verifyPhotoDraft.id}
          initialCaption={verifyPhotoDraft.caption}
          onSave={(annotatedDataUrl, updatedCaption) => {
            setVerifyPhotoDraft((prev) =>
              prev ? { ...prev, annotatedUrl: annotatedDataUrl, caption: updatedCaption || prev.caption } : null
            );
            setVerifyMarkupOpen(false);
          }}
        />
      )}

      {/* Fullscreen Mobile Photo Inspection Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-[#090D16]/95 backdrop-blur-md flex flex-col p-3 gap-3"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              {resolveMobilePhotoSerial(lightboxPhoto) && (
                <span className="px-2.5 py-1 rounded-md bg-[#0F1623] border border-blue-500/50 text-blue-400 font-code text-xs font-semibold tabular-nums shrink-0">
                  {resolveMobilePhotoSerial(lightboxPhoto)}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{lightboxPhoto.zone || 'Piazza'}</div>
                <div className="text-[11px] font-code text-slate-400 tabular-nums">
                  {lightboxPhoto.date} · {formatTime12h(lightboxPhoto.time)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center bg-black/50 rounded-lg overflow-hidden border border-slate-800 p-2">
            {(() => {
              const lbSrc = (lightboxPhoto.annotatedUrl || lightboxPhoto.url || '').trim();
              return lbSrc ? (
                <img
                  src={lbSrc}
                  alt={lightboxPhoto.caption || 'Inspection'}
                  className="max-h-full max-w-full object-contain rounded-md"
                />
              ) : (
                <span className="text-xs text-slate-400">{isAr ? 'الصورة غير متوفرة' : 'Unavailable'}</span>
              );
            })()}
          </div>

          {lightboxPhoto.caption && (
            <div className="bg-[#0F1623] border border-slate-800 rounded-lg px-3.5 py-2.5 text-xs font-medium text-slate-100">
              {lightboxPhoto.caption}
            </div>
          )}

          {(() => {
            const linkedObs =
              (lightboxPhoto.linkedObservationId && observations.find((o) => o.id === lightboxPhoto.linkedObservationId)) ||
              (resolveMobilePhotoSerial(lightboxPhoto) &&
                observations.find((o) => o.serialNumber === resolveMobilePhotoSerial(lightboxPhoto)));
            if (!linkedObs) return null;
            return (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLightboxPhoto(null);
                    onSelectObservation(linkedObs);
                  }}
                  className="min-h-[48px] rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  <span className="font-code">{isAr ? `فتح الملاحظة ${linkedObs.serialNumber}` : `Open ${linkedObs.serialNumber}`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxPhoto(null);
                    openVerifyModal(
                      linkedObs,
                      linkedObs.status === 'closed' || linkedObs.status === 'verified' ? 'reopened' : 'closed'
                    );
                  }}
                  className="min-h-[48px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {linkedObs.status === 'closed' || linkedObs.status === 'verified'
                      ? isAr ? 'إعادة فتح' : 'Re-open'
                      : isAr ? 'توثيق بعد الإصلاح' : 'Close (After)'}
                  </span>
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* ===================================================================== */}
      {/* LOCKED FULLSCREEN BLUEPRINT PINNING OVERLAY (NEVER SHRINKS OR JUMPS)  */}
      {/* ===================================================================== */}
      {isMapExpanded && targetModule === 'snaglist' && (
        <div
          className="fixed inset-0 z-[120] h-[100dvh] w-[100dvw] bg-[#090D16] text-slate-100 flex flex-col select-none"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          {/* Sticky Top Fullscreen HUD Header */}
          <div className="shrink-0 min-h-[56px] px-3 py-1.5 bg-[#0F1623] border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsMapExpanded(false)}
                className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                  <span>{nextSerial} — {locationZone}</span>
                  {localPendingMapPins.length > 0 && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[10px] font-code tabular-nums shrink-0">
                      {isAr ? `${localPendingMapPins.length} دبابيس محلية` : `${localPendingMapPins.length} local pins`}
                    </span>
                  )}
                  {isPinLocked && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600/25 border border-emerald-500/60 text-emerald-300 text-[10px] font-semibold shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      <span>{isAr ? 'مثبّت' : 'Locked'}</span>
                    </span>
                  )}
                </div>
                <div className={`text-[10px] font-code tabular-nums truncate ${isPinLocked ? 'text-emerald-300' : 'text-blue-300'}`}>
                  {fullscreenZoom}x · {pinCoords.x}%, {pinCoords.y}% ·{' '}
                  {isPinLocked
                    ? isAr
                      ? 'الدبوس مثبّت (التكبير والتحريك بأمان)'
                      : 'Pin locked (Zoom & Pan safely)'
                    : isDraggingPinVisual
                    ? isAr
                      ? 'جاري تحريك الدبوس...'
                      : 'Moving Pin...'
                    : isAr
                    ? 'المس المخطط أو اسحب الدبوس ثم ثبّته'
                    : 'Tap map or drag pin, then lock'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {fullscreenZoom > 1.05 && (
                <button
                  type="button"
                  onClick={() => { setFullscreenZoom(1); setFullscreenPan({ x: 0, y: 0 }); }}
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-slate-800 border border-slate-700 text-blue-300 font-code text-xs font-semibold flex items-center justify-center"
                  title={isAr ? 'إعادة ضبط التكبير 1x' : 'Reset 1x'}
                >
                  1x
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsPinLocked((prev) => {
                    const next = !prev;
                    if (next) setHasTappedMap(true);
                    return next;
                  });
                }}
                className={`min-h-[44px] px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                  isPinLocked
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-800 text-amber-300 border-amber-500/50 hover:bg-slate-700'
                }`}
                title={isPinLocked ? (isAr ? 'فك تثبيت الدبوس' : 'Unlock Pin') : (isAr ? 'تثبيت الدبوس' : 'Lock Pin')}
              >
                {isPinLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                <span className="hidden sm:inline">{isPinLocked ? (isAr ? 'مثبّت' : 'Locked') : (isAr ? 'تثبيت' : 'Lock')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCenterCrosshair((v) => !v)}
                className={`w-11 h-11 rounded-lg border flex items-center justify-center ${
                  showCenterCrosshair ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
                title={isAr ? 'علامة المنتصف' : 'Center Reticle'}
              >
                <Crosshair className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Dedicated High-Resolution Pan & Zoom Canvas */}
          <div
            ref={fullscreenMapContainerRef}
            onPointerDown={handleFullscreenPointerDown}
            onPointerMove={handleFullscreenPointerMove}
            onPointerUp={handleFullscreenPointerUp}
            onPointerCancel={() => {
              isDraggingFullscreenPinRef.current = false;
              setIsDraggingPinVisual(false);
            }}
            onTouchStart={(e) => handleMapTouchStart(e, fullscreenZoom, fullscreenPan)}
            onTouchMove={(e) => handleMapTouchMove(e, setFullscreenZoom, setFullscreenPan)}
            onTouchEnd={(e) => handleMapTouchEnd(e)}
            className={`relative flex-1 min-h-0 w-full overflow-hidden touch-none select-none flex items-center justify-center bg-[#060910] ${
              isPinLocked ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
            }`}
          >
            {pinLockHint && (
              <div className="pointer-events-none absolute top-3 start-3 end-16 z-40 flex justify-center">
                <div className="px-3.5 py-2 rounded-lg bg-slate-900/95 border border-emerald-500/70 text-emerald-200 text-xs font-semibold shadow-xl flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{pinLockHint}</span>
                </div>
              </div>
            )}

            <div
              className="relative flex items-center justify-center"
              style={{ transform: `translate3d(${fullscreenPan.x}px, ${fullscreenPan.y}px, 0)` }}
            >
              <div className="relative block leading-none shrink-0" style={zoomedFullscreenStyle}>
                <img
                  ref={fullscreenImgRef}
                  src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                  alt={project.drawingTitle}
                  decoding="sync"
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setBlueprintNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                    }
                  }}
                  draggable={false}
                  style={{ imageRendering: 'auto' }}
                  className={
                    zoomedFullscreenStyle
                      ? 'w-full h-full block pointer-events-none select-none'
                      : 'max-w-[98vw] max-h-[75dvh] w-auto h-auto block pointer-events-none select-none'
                  }
                />

                {clusterFullscreenSynced.map((cluster) => {
                  if (cluster.isCluster) {
                    return (
                      <button
                        key={cluster.id}
                        type="button"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onPointerUp={(ev) => {
                          ev.stopPropagation();
                          focusClusterOnCanvas(cluster.center, fullscreenZoom, baseFullscreenSize, setFullscreenZoom, setFullscreenPan);
                        }}
                        onTouchStart={(ev) => ev.stopPropagation()}
                        onTouchEnd={(ev) => {
                          ev.stopPropagation();
                          focusClusterOnCanvas(cluster.center, fullscreenZoom, baseFullscreenSize, setFullscreenZoom, setFullscreenPan);
                        }}
                        onClick={(ev) => ev.stopPropagation()}
                        style={{ left: `${cluster.center.x}%`, top: `${cluster.center.y}%`, transform: 'translate(-50%, -50%)' }}
                        aria-label={isAr ? `تجمع ${cluster.items.length} ملاحظات` : `Cluster of ${cluster.items.length} snags`}
                        className="absolute z-[9] w-7 h-7 rounded-full bg-emerald-600 text-white border-2 border-white shadow-md font-code text-[11px] font-bold flex items-center justify-center"
                      >
                        {cluster.items.length}
                      </button>
                    );
                  }
                  const obs = cluster.items[0];
                  const pinBg =
                    obs.status === 'closed'
                      ? '#16a34a'
                      : obs.status === 'in_progress' || obs.status === 'verified'
                      ? '#2563eb'
                      : '#f59e0b';
                  const isSel = selectedCapturePinId === obs.id;
                  return (
                    <button
                      key={obs.id}
                      type="button"
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onPointerUp={(ev) => {
                        ev.stopPropagation();
                        setSelectedCapturePinId(obs.id);
                      }}
                      onTouchStart={(ev) => ev.stopPropagation()}
                      onTouchEnd={(ev) => {
                        ev.stopPropagation();
                        setSelectedCapturePinId(obs.id);
                      }}
                      onClick={(ev) => ev.stopPropagation()}
                      style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%`, transform: 'translate(-50%, -50%)' }}
                      aria-label={obs.serialNumber}
                      className="absolute z-[9] w-5 h-5 flex items-center justify-center"
                    >
                      {isSel && <span className="absolute inset-0 rounded-full bg-blue-500/35 ring-2 ring-blue-400" />}
                      <span
                        style={{ backgroundColor: pinBg }}
                        className="relative w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm"
                      />
                    </button>
                  );
                })}

                {/* Previously Placed Local Pins (clustered + persisted on fullscreen map layer until manual sync) */}
                {clusterFullscreenLocal.map((cluster) => {
                  if (cluster.isCluster) {
                    return (
                      <button
                        key={cluster.id}
                        type="button"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onPointerUp={(ev) => {
                          ev.stopPropagation();
                          focusClusterOnCanvas(cluster.center, fullscreenZoom, baseFullscreenSize, setFullscreenZoom, setFullscreenPan);
                        }}
                        onTouchStart={(ev) => ev.stopPropagation()}
                        onTouchEnd={(ev) => {
                          ev.stopPropagation();
                          focusClusterOnCanvas(cluster.center, fullscreenZoom, baseFullscreenSize, setFullscreenZoom, setFullscreenPan);
                        }}
                        onClick={(ev) => ev.stopPropagation()}
                        style={{ left: `${cluster.center.x}%`, top: `${cluster.center.y}%`, transform: 'translate(-50%, -50%)' }}
                        aria-label={isAr ? `تجمع ${cluster.items.length} دبابيس محلية` : `Cluster of ${cluster.items.length} local pins`}
                        className="absolute z-10 px-2 h-7 min-w-7 rounded-full bg-amber-600 text-white border-2 border-amber-200 shadow-lg font-code text-[11px] font-bold flex items-center gap-0.5 justify-center"
                      >
                        <Layers className="w-3 h-3" />
                        <span>{cluster.items.length}</span>
                      </button>
                    );
                  }
                  const lp = cluster.items[0];
                  const isSel = Boolean(lp.observationId && selectedCapturePinId === lp.observationId);
                  return (
                    <React.Fragment key={lp.id}>
                      {lp.shape ? renderShapeSvgOverlay(lp.shape) : null}
                      <button
                        type="button"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onPointerUp={(ev) => {
                          ev.stopPropagation();
                          if (lp.observationId) setSelectedCapturePinId(lp.observationId);
                        }}
                        onTouchStart={(ev) => ev.stopPropagation()}
                        onTouchEnd={(ev) => {
                          ev.stopPropagation();
                          if (lp.observationId) setSelectedCapturePinId(lp.observationId);
                        }}
                        onClick={(ev) => ev.stopPropagation()}
                        style={{
                          left: `${lp.pin.x}%`,
                          top: `${lp.pin.y}%`,
                          transform: 'translate(-50%, -100%)',
                          transformOrigin: 'bottom center',
                        }}
                        aria-label={lp.serialNumber}
                        className="absolute flex flex-col items-center z-10"
                      >
                        {isSel && <span className="absolute bottom-0 w-6 h-6 rounded-full bg-amber-400/35 ring-2 ring-amber-300 pointer-events-none" />}
                        <span className="px-1.5 py-0.5 rounded bg-amber-600/95 text-white text-[9px] font-code font-semibold shadow mb-0.5 whitespace-nowrap border border-amber-300">
                          {lp.serialNumber}
                        </span>
                        <svg width="20" height="30" viewBox="0 0 14 28" fill="none" className="drop-shadow-md relative">
                          <circle cx="7" cy="6" r="4.3" fill={lp.color || '#f59e0b'} stroke="#fef3c7" strokeWidth="1.2" />
                          <line x1="7" y1="10.3" x2="7" y2="27" stroke={lp.color || '#f59e0b'} strokeWidth="1.5" strokeLinecap="round" />
                          <circle cx="7" cy="27.2" r="1.4" fill="#fef3c7" stroke={lp.color || '#f59e0b'} strokeWidth="0.8" />
                        </svg>
                      </button>
                    </React.Fragment>
                  );
                })}

                {renderShapeSvgOverlay(drawnShape)}

                {/* Active Draggable Pin with Pulse Halo (Locked cleanly against accidental shifts when isPinLocked=true) */}
                <div
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) return;
                    if (isPinLocked) {
                      notifyPinLocked();
                      return;
                    }
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                    isDraggingFullscreenPinRef.current = true;
                    setIsDraggingPinVisual(true);
                  }}
                  onPointerUp={(ev) => {
                    ev.stopPropagation();
                    if (pinchRef.current?.active || activeTouchCountRef.current >= 2 || Date.now() < pinchCooldownUntilRef.current) {
                      isDraggingFullscreenPinRef.current = false;
                      setIsDraggingPinVisual(false);
                      return;
                    }
                    if (isPinLocked) return;
                    if (isDraggingFullscreenPinRef.current) {
                      isDraggingFullscreenPinRef.current = false;
                      setIsDraggingPinVisual(false);
                      const pt = getFullscreenPctFromPointer(ev.clientX, ev.clientY, true);
                      if (pt) {
                        setPinCoords(pt);
                        setHasTappedMap(true);
                      }
                    }
                  }}
                  onPointerCancel={() => {
                    isDraggingFullscreenPinRef.current = false;
                    setIsDraggingPinVisual(false);
                  }}
                  style={{
                    left: `${pinCoords.x}%`,
                    top: `${pinCoords.y}%`,
                    transform: 'translate(-50%, -100%)',
                    transformOrigin: 'bottom center',
                  }}
                  className={`absolute pointer-events-auto touch-none flex flex-col items-center justify-end z-20 min-w-[52px] min-h-[52px] pb-0.5 ${
                    isPinLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                  } ${isDraggingPinVisual && !isPinLocked ? 'scale-125' : ''} transition-transform`}
                >
                  <span className="absolute bottom-0 w-8 h-8 rounded-full bg-blue-500/30 ring-2 ring-blue-400/60 pointer-events-none" />
                  <div
                    className={`px-2 py-0.5 rounded bg-slate-900/95 text-white text-[10px] font-code font-semibold shadow mb-0.5 whitespace-nowrap border flex items-center gap-1 relative ${
                      isPinLocked ? 'border-emerald-400' : 'border-blue-400'
                    }`}
                  >
                    {isPinLocked && <Lock className="w-2.5 h-2.5 text-emerald-400" />}
                    <span>{nextSerial}</span>
                  </div>
                  <svg width="24" height="36" viewBox="0 0 14 28" fill="none" className="drop-shadow-lg relative">
                    <circle cx="7" cy="6" r="4.6" fill={selectedDiscipline?.color || '#2563eb'} stroke={isPinLocked ? '#10b981' : '#ffffff'} strokeWidth="1.2" />
                    <line x1="7" y1="10.6" x2="7" y2="27" stroke={selectedDiscipline?.color || '#2563eb'} strokeWidth="1.6" strokeLinecap="round" />
                    <circle cx="7" cy="27.2" r="1.5" fill={isPinLocked ? '#10b981' : '#ffffff'} stroke={selectedDiscipline?.color || '#2563eb'} strokeWidth="0.9" />
                  </svg>
                </div>
              </div>
            </div>

            {showCenterCrosshair && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                <div className="relative w-12 h-12 flex items-center justify-center">
                  <div className={`absolute inset-x-0 h-[1.5px] ${isPinLocked ? 'bg-emerald-500/40' : 'bg-blue-500/70'}`} />
                  <div className={`absolute inset-y-0 w-[1.5px] ${isPinLocked ? 'bg-emerald-500/40' : 'bg-blue-500/70'}`} />
                  <div className={`w-5 h-5 rounded-full border-2 ${isPinLocked ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-blue-400 bg-blue-500/10'}`} />
                </div>
              </div>
            )}

            {/* Right Floating Touch Zoom, Center-on-Pin, Lock & CAD Tool Rail (All >= 44px Hitboxes) */}
            <div className="absolute top-3 end-3 z-30 flex flex-col gap-1.5" onPointerDown={(ev) => ev.stopPropagation()}>
              <button
                type="button"
                onClick={() => zoomFullscreenSmooth(fullscreenZoom * 1.5)}
                className="w-11 h-11 rounded-lg bg-[#0F1623]/95 hover:bg-slate-800 border border-slate-700 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
                aria-label={isAr ? 'تكبير' : 'Zoom In'}
                title={isAr ? 'تكبير المخطط' : 'Zoom In'}
              >
                <Plus className="w-5 h-5" />
              </button>
              <div className="w-11 py-1 rounded-md bg-[#0F1623]/90 border border-slate-700/80 text-center font-code text-[10px] font-semibold text-blue-300 tabular-nums shadow">
                {fullscreenZoom}x
              </div>
              <button
                type="button"
                onClick={() => zoomFullscreenSmooth(fullscreenZoom / 1.5)}
                className="w-11 h-11 rounded-lg bg-[#0F1623]/95 hover:bg-slate-800 border border-slate-700 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
                aria-label={isAr ? 'تصغير' : 'Zoom Out'}
                title={isAr ? 'تصغير المخطط' : 'Zoom Out'}
              >
                <Minus className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => centerFullscreenOnPin()}
                className="w-11 h-11 rounded-lg bg-[#0F1623]/95 hover:bg-slate-800 border border-slate-700 text-sky-300 shadow-lg flex items-center justify-center active:scale-95 transition-transform"
                aria-label={isAr ? 'توسيط على الدبوس' : 'Center on Pin'}
                title={isAr ? 'توسيط الشاشة على الدبوس' : 'Center View on Pin'}
              >
                <LocateFixed className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPinLocked((prev) => {
                    const next = !prev;
                    if (next) setHasTappedMap(true);
                    return next;
                  });
                }}
                className={`w-11 h-11 rounded-lg border shadow-lg flex items-center justify-center active:scale-95 transition-all ${
                  isPinLocked
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-[#0F1623]/95 border-amber-500/70 text-amber-300'
                }`}
                aria-label={isPinLocked ? (isAr ? 'فك تثبيت الدبوس' : 'Unlock Pin') : (isAr ? 'تثبيت الدبوس' : 'Lock Pin')}
                title={isPinLocked ? (isAr ? 'فك تثبيت الدبوس' : 'Unlock Pin') : (isAr ? 'تثبيت الدبوس لمنع التحرك' : 'Lock Pin Position')}
              >
                {isPinLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
              </button>
              {showCenterCrosshair && (
                <button
                  type="button"
                  onClick={lockFullscreenCenterPin}
                  className={`w-11 h-11 rounded-lg text-white shadow-lg flex items-center justify-center transition-opacity ${
                    isPinLocked ? 'bg-slate-700 opacity-50 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500'
                  }`}
                  title={isAr ? 'وضع الدبوس بالمنتصف' : 'Drop Pin at Center'}
                >
                  <Crosshair className="w-5 h-5" />
                </button>
              )}
              {systemSettings.mobileConfig?.showDrawToolsOnMobile !== false && (
                <button
                  type="button"
                  onClick={() => setShowMapToolsDrawer((v) => !v)}
                  className={`w-11 h-11 rounded-lg border shadow-lg flex items-center justify-center ${
                    showMapToolsDrawer || mobileDrawTool !== 'pin'
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-[#0F1623]/95 border-slate-700 text-slate-200'
                  }`}
                  title={isAr ? 'أدوات الرسم' : 'CAD Markup Tools'}
                >
                  <Pencil className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* 4-Way Micro-Nudge D-Pad (Left / Right / Up / Down Pin Fine-Tuning — Respects Lock) */}
            <div
              dir="ltr"
              onPointerDown={(ev) => ev.stopPropagation()}
              className={`absolute bottom-3 start-3 z-30 bg-[#0F1623]/90 backdrop-blur-xs border rounded-xl p-1.5 grid grid-cols-3 gap-1 shadow-xl transition-opacity ${
                isPinLocked ? 'border-emerald-600/60 opacity-65' : 'border-slate-700'
              }`}
            >
              <div />
              <button
                type="button"
                onClick={() => nudgePin(0, -0.45)}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-blue-600 text-white flex items-center justify-center active:scale-95 transition-transform"
                aria-label="Move pin up"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <div />
              <button
                type="button"
                onClick={() => nudgePin(-0.45, 0)}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-blue-600 text-white flex items-center justify-center active:scale-95 transition-transform"
                aria-label="Move pin left"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPinLocked((prev) => {
                    const next = !prev;
                    if (next) setHasTappedMap(true);
                    return next;
                  });
                }}
                className={`w-10 h-10 rounded-lg border flex items-center justify-center ${
                  isPinLocked
                    ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-blue-400'
                }`}
                title={isPinLocked ? (isAr ? 'مثبّت — اضغط للتحرير' : 'Locked — Tap to unlock') : (isAr ? 'اضغط لتثبيت الدبوس' : 'Tap to lock pin')}
              >
                {isPinLocked ? <Lock className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => nudgePin(0.45, 0)}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-blue-600 text-white flex items-center justify-center active:scale-95 transition-transform"
                aria-label="Move pin right"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
              <div />
              <button
                type="button"
                onClick={() => nudgePin(0, 0.45)}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-blue-600 text-white flex items-center justify-center active:scale-95 transition-transform"
                aria-label="Move pin down"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <div />
            </div>

            {/* Expanded CAD Shape Tools & Stroke Width Popover inside Fullscreen Map */}
            {showMapToolsDrawer && systemSettings.mobileConfig?.showDrawToolsOnMobile !== false && (
              <div
                className="absolute top-3 start-3 end-16 z-30 bg-[#0F1623]/95 backdrop-blur-xs border border-slate-700 rounded-lg p-2.5 space-y-2 shadow-xl"
                onPointerDown={(ev) => ev.stopPropagation()}
              >
                <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'pin' as MobileDrawTool, label: isAr ? 'دبوس' : 'Pin', icon: <MapPin className="w-3.5 h-3.5" /> },
                      { id: 'cloud' as MobileDrawTool, label: isAr ? 'سحابة' : 'Cloud', icon: <Cloud className="w-3.5 h-3.5" /> },
                      { id: 'rect' as MobileDrawTool, label: isAr ? 'مستطيل' : 'Rect', icon: <Square className="w-3.5 h-3.5" /> },
                      { id: 'ellipse' as MobileDrawTool, label: isAr ? 'بيضاوي' : 'Ellipse', icon: <Circle className="w-3.5 h-3.5" /> },
                      { id: 'triangle' as MobileDrawTool, label: isAr ? 'مثلث' : 'Tri', icon: <Triangle className="w-3.5 h-3.5" /> },
                      { id: 'diamond' as MobileDrawTool, label: isAr ? 'معين' : 'Diamond', icon: <Diamond className="w-3.5 h-3.5" /> },
                      { id: 'star' as MobileDrawTool, label: isAr ? 'نجمة' : 'Star', icon: <Star className="w-3.5 h-3.5" /> },
                      { id: 'arrow' as MobileDrawTool, label: isAr ? 'سهم' : 'Arrow', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
                      { id: 'double_arrow' as MobileDrawTool, label: isAr ? 'سهم مزدوج' : '2x Arrow', icon: <MoveHorizontal className="w-3.5 h-3.5" /> },
                      { id: 'line' as MobileDrawTool, label: isAr ? 'خط' : 'Line', icon: <Minus className="w-3.5 h-3.5" /> },
                      { id: 'polyline' as MobileDrawTool, label: isAr ? 'مسار متعدد' : 'Polyline', icon: <Spline className="w-3.5 h-3.5" /> },
                      { id: 'dimension' as MobileDrawTool, label: isAr ? 'بُعد' : 'Dim', icon: <Ruler className="w-3.5 h-3.5" /> },
                      { id: 'centerline' as MobileDrawTool, label: isAr ? 'محور' : 'Centerline', icon: <Minus className="w-3.5 h-3.5" /> },
                      { id: 'ruler' as MobileDrawTool, label: isAr ? 'مسطرة' : 'Ruler', icon: <Ruler className="w-3.5 h-3.5" /> },
                      { id: 'check_mark' as MobileDrawTool, label: isAr ? 'اعتماد' : 'Pass', icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> },
                      { id: 'cross_mark' as MobileDrawTool, label: isAr ? 'رفض' : 'Fail', icon: <XCircle className="w-3.5 h-3.5 text-rose-400" /> },
                      { id: 'hazard_zone' as MobileDrawTool, label: isAr ? 'خطر' : 'Hazard', icon: <ShieldAlert className="w-3.5 h-3.5 text-amber-400" /> },
                      { id: 'stamp_badge' as MobileDrawTool, label: isAr ? 'ختم' : 'Stamp', icon: <Stamp className="w-3.5 h-3.5" /> },
                      { id: 'textbox' as MobileDrawTool, label: isAr ? 'نص' : 'Text', icon: <Type className="w-3.5 h-3.5" /> },
                    ]
                  ).map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setMobileDrawTool(tool.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-md flex items-center gap-1 border shrink-0 transition-colors ${
                        mobileDrawTool === tool.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      {tool.icon}
                      <span>{tool.label}</span>
                    </button>
                  ))}
                </div>

                {/* Stroke Width Slider + Line Style Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800 text-[11px] text-slate-200">
                  <div className="flex items-center gap-2 flex-1 min-w-[165px]">
                    <span className="text-slate-400 shrink-0">{isAr ? 'السمك:' : 'Stroke:'}</span>
                    <input
                      type="range"
                      min={1}
                      max={16}
                      step={0.5}
                      value={mobileStrokeWidth}
                      onChange={(e) => {
                        const w = Number(e.target.value);
                        setMobileStrokeWidth(w);
                        setDrawnShape((prev) => (prev ? { ...prev, strokeWidth: w } : prev));
                      }}
                      className="flex-1 accent-blue-500 h-1.5 cursor-pointer"
                      aria-label={isAr ? 'سمك الخط' : 'Stroke width'}
                    />
                    <span className="font-code font-bold text-blue-300 w-9 text-end tabular-nums">
                      {mobileStrokeWidth}px
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'solid' as const, label: isAr ? 'متصل' : 'Solid' },
                        { id: 'dashed' as const, label: isAr ? 'متقطع' : 'Dash' },
                        { id: 'dash_dot' as const, label: isAr ? 'محور' : 'Center' },
                      ]
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setMobileLineStyle(st.id);
                          setDrawnShape((prev) => (prev ? { ...prev, lineStyle: st.id } : prev));
                        }}
                        className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors ${
                          mobileLineStyle === st.id
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Prominent Bottom Sticky Touch Action Bar: Pin Lock Toggle + Confirm & Continue */}
          <div className="shrink-0 p-3 bg-[#0F1623] border-t border-slate-800 flex items-center gap-2 pb-safe">
            <button
              type="button"
              onClick={() => {
                setIsPinLocked((prev) => {
                  const next = !prev;
                  if (next) setHasTappedMap(true);
                  return next;
                });
              }}
              className={`min-h-[52px] px-3.5 rounded-xl border font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 transition-colors ${
                isPinLocked
                  ? 'bg-slate-800 hover:bg-slate-700 border-amber-500/70 text-amber-300'
                  : 'bg-blue-600 hover:bg-blue-500 border-blue-500 text-white'
              }`}
            >
              {isPinLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>{isPinLocked ? (isAr ? 'تحرير الدبوس' : 'Unlock Pin') : (isAr ? 'تثبيت الدبوس' : 'Lock Pin')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHasTappedMap(true);
                setIsPinLocked(true);
                setIsMapExpanded(false);
                setSheetExpanded(true);
                setTimeout(() => noteTextareaRef.current?.focus(), 140);
              }}
              className="flex-1 min-h-[52px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition-colors"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>
                {isAr
                  ? 'تم — تثبيت وحفظ الموقع للتفاصيل'
                  : 'Done — Lock Pin & Add Details'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ANIMATED CHECKMARK CONFIRMATION OVERLAY ON SAVE (ZERO AUTO-SYNC)      */}
      {/* ===================================================================== */}
      {showSuccessCheckModal && (
        <div
          onClick={() => setShowSuccessCheckModal(null)}
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-6"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="bg-white dark:bg-[#0F1623] border border-emerald-500/40 rounded-2xl p-6 max-w-xs w-full text-center shadow-2xl space-y-3">
            <div className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-lg">
              <Check className="w-9 h-9 stroke-[3]" />
            </div>
            <div className="font-code text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {showSuccessCheckModal.serial}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isAr ? 'تم الحفظ بنجاح!' : 'Saved Successfully!'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? isOnline && cloudUser && systemSettings.mobileConfig?.autoSyncOnOnline !== false
                  ? 'تم الحفظ بنجاح وتتم الآن المزامنة التلقائية مع السحابة والكمبيوتر.'
                  : 'تم حفظ الملاحظة محلياً بأمان وستتم مزامنتها تلقائياً بمجرد توفر الإنترنت.'
                : isOnline && cloudUser && systemSettings.mobileConfig?.autoSyncOnOnline !== false
                ? 'Saved safely & auto-syncing with Cloud and Desktop.'
                : 'Saved locally & will sync automatically once internet returns.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
