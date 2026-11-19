import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  Crosshair,
  Globe,
  ImagePlus,
  ListChecks,
  Loader2,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Mic,
  Minimize2,
  Monitor,
  Pencil,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  DailyPhoto,
  Discipline,
  Observation,
  ObservationPriority,
  PhotoAnnotation,
  ProjectMetadata,
  SystemSettings,
} from '../types';
import { compressImage } from '../utils/imageCompressor';
import { generateNextSerial, getStatusLabel } from '../utils/helpers';
import { detectDeviceSource, enqueuePendingSync, type SyncResultSummary } from '../utils/cloudSync';
import { blobToDataUrl, UniversalVoiceRecorder } from '../utils/audioRecorder';
import { ImageMarkupModal } from './ImageMarkupModal';

interface DraftCapturedPhoto {
  id: string;
  originalUrl: string;
  annotatedUrl?: string;
  caption: string;
}

type MobileSubTab = 'capture' | 'notes' | 'map' | 'sync';
type NotesFilterMode = 'all' | 'today' | 'mobile' | 'pending';

interface MobileFieldViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  systemSettings: SystemSettings;
  cloudUser: User | null;
  isSyncing: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  lastSyncSummary: SyncResultSummary | null;
  syncError: string | null;
  standaloneMode?: boolean;
  onSwitchToDesktop?: () => void;
  onEnterStandaloneMobile?: () => void;
  onToggleLanguage?: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onTriggerSync: (pushAll?: boolean) => Promise<void>;
  onSaveFieldCapture: (obs: Observation, galleryPhotos: DailyPhoto[]) => Promise<void>;
  onSelectObservation: (obs: Observation) => void;
  onOpenPlanView: () => void;
  language?: 'ar' | 'en';
}

const MAX_ZOOM = 8;
const ZOOM_PRESETS = [1, 2, 4, 6, 8];

export const MobileFieldView: React.FC<MobileFieldViewProps> = ({
  project,
  disciplines,
  observations,
  systemSettings,
  cloudUser,
  isSyncing,
  isOnline,
  pendingSyncCount,
  lastSyncSummary,
  syncError,
  standaloneMode = false,
  onSwitchToDesktop,
  onEnterStandaloneMobile,
  onToggleLanguage,
  onSignInGoogle,
  onSignOutGoogle,
  onTriggerSync,
  onSaveFieldCapture,
  onSelectObservation,
  onOpenPlanView,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Sub-tab inside the Standalone Mobile App
  const [mobileTab, setMobileTab] = useState<MobileSubTab>('capture');

  // Step 1: Voice & Note Form state
  const [noteText, setNoteText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [disciplineId, setDisciplineId] = useState<string>(disciplines[0]?.id || 'arch');
  const [locationZone, setLocationZone] = useState<string>(
    systemSettings.customLocations[0] || 'Piazza'
  );
  const [priority, setPriority] = useState<ObservationPriority>('high');
  const [contractor, setContractor] = useState<string>(
    systemSettings.customContractors[0] || project.contractor || ''
  );
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

  // Step 2: Map Pin & High-Resolution Zoom/Pinch state (up to 8x)
  const [pinCoords, setPinCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [hasTappedMap, setHasTappedMap] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  // Dedicated Explorer Map tab state
  const [explorerZoom, setExplorerZoom] = useState(1);
  const [explorerPan, setExplorerPan] = useState({ x: 0, y: 0 });
  const [selectedMapObs, setSelectedMapObs] = useState<Observation | null>(null);
  const [draftExplorerPin, setDraftExplorerPin] = useState<{ x: number; y: number } | null>(null);

  // Step 3: Multi-Camera & Image Markup state
  const [capturedPhotos, setCapturedPhotos] = useState<DraftCapturedPhoto[]>([]);
  const [markupPhotoId, setMarkupPhotoId] = useState<string | null>(null);

  // Step 1 Voice Recording & Live Mic Meter state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ type: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const voiceRecorderRef = useRef<UniversalVoiceRecorder | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef<string>('');
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Capture Map Pointer + Two-Finger Pinch refs
  const captureMapContainerRef = useRef<HTMLDivElement | null>(null);
  const explorerMapContainerRef = useRef<HTMLDivElement | null>(null);
  const captureImgRef = useRef<HTMLImageElement | null>(null);
  const explorerImgRef = useRef<HTMLImageElement | null>(null);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    active: boolean;
  } | null>(null);

  // Step 4 Save & Counter state
  const [isSaving, setIsSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [linkCopiedToast, setLinkCopiedToast] = useState(false);

  // Notes browser state
  const [notesFilter, setNotesFilter] = useState<NotesFilterMode>('all');
  const [notesDisciplineFilter, setNotesDisciplineFilter] = useState<string>('all');
  const [notesSearch, setNotesSearch] = useState('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const topScrollRef = useRef<HTMLDivElement | null>(null);

  const selectedDiscipline = useMemo(
    () => disciplines.find((d) => d.id === disciplineId) || disciplines[0],
    [disciplines, disciplineId]
  );

  const nextSerial = useMemo(
    () => generateNextSerial(selectedDiscipline?.code || 'ARC', observations),
    [selectedDiscipline?.code, observations]
  );

  // Live Statistics
  const stats = useMemo(() => {
    const todayObs = observations.filter(
      (o) => o.createdAt === todayIso || (o.updatedAt && o.updatedAt.startsWith(todayIso))
    );
    const mobileObs = observations.filter((o) => o.sourceDevice === 'mobile_field');
    const syncedObs = observations.filter((o) => o.syncStatus === 'synced');
    const pendingObs = observations.filter((o) => o.syncStatus === 'pending_sync');
    const todayPhotos = todayObs.reduce((acc, o) => acc + (o.photos?.length || 0), 0);
    return {
      todayCount: todayObs.length,
      totalCount: observations.length,
      mobileCount: mobileObs.length,
      syncedCount: syncedObs.length,
      pendingObsCount: pendingObs.length,
      todayPhotos,
    };
  }, [observations, todayIso]);

  const filteredObservations = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    return observations.filter((obs) => {
      if (notesFilter === 'today') {
        const isToday = obs.createdAt === todayIso || Boolean(obs.updatedAt && obs.updatedAt.startsWith(todayIso));
        if (!isToday) return false;
      } else if (notesFilter === 'mobile') {
        if (obs.sourceDevice !== 'mobile_field') return false;
      } else if (notesFilter === 'pending') {
        if (obs.syncStatus !== 'pending_sync') return false;
      }

      if (notesDisciplineFilter !== 'all' && obs.disciplineId !== notesDisciplineFilter) {
        return false;
      }

      if (q) {
        const hay = `${obs.serialNumber} ${obs.title} ${obs.description} ${obs.locationZone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [observations, notesFilter, notesDisciplineFilter, notesSearch, todayIso]);

  const markupTargetPhoto = useMemo(
    () => capturedPhotos.find((p) => p.id === markupPhotoId) || null,
    [capturedPhotos, markupPhotoId]
  );

  // Clean up audio hardware on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      try {
        speechRecognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      voiceRecorderRef.current?.cancel();
    };
  }, []);

  const applyClassificationFromText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setNoteText(clean);

    if (!isOnline) {
      setVoiceFeedback({
        type: 'info',
        text: isAr
          ? 'تم كتابة النص محلياً ✓ (سيتم حفظه ومزامنته فور توفر الإنترنت)'
          : 'Text captured locally ✓',
      });
      return;
    }

    try {
      const res = await fetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'whatsapp_classify',
          text: clean,
          context: { zones: systemSettings.customLocations },
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const rawRes = String(data.result || '').trim();
      const jsonMatch = rawRes.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return;
      const parsed = JSON.parse(jsonMatch[0]);

      if (parsed.title) {
        setCustomTitle(String(parsed.title).slice(0, 120));
      }
      if (parsed.summary) {
        setNoteText(String(parsed.summary));
      }
      if (parsed.disciplineCode) {
        const codeUpper = String(parsed.disciplineCode).toUpperCase();
        const matchedDisc = disciplines.find(
          (d) =>
            d.code.toUpperCase() === codeUpper ||
            d.code.toUpperCase().startsWith(codeUpper.slice(0, 3)) ||
            codeUpper.startsWith(d.code.toUpperCase().slice(0, 3))
        );
        if (matchedDisc) setDisciplineId(matchedDisc.id);
      }
      if (parsed.locationZone) {
        setLocationZone(String(parsed.locationZone));
      }
      setVoiceFeedback({
        type: 'ok',
        text: isAr
          ? 'تم التفريغ الصوتي وتحديد البند والمكان تلقائياً ✓'
          : 'Voice transcribed & auto-classified ✓',
      });
    } catch {
      setVoiceFeedback({
        type: 'ok',
        text: isAr ? 'تم تفريغ الكلام بنجاح ✓' : 'Voice transcribed ✓',
      });
    }
  };

  const startVoiceRecording = async () => {
    setVoiceFeedback(null);
    liveTranscriptRef.current = '';
    setRecordingSeconds(0);
    setMicLevel(0);

    // Optional live preview via Web Speech API where supported
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = isAr ? 'ar-EG' : 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event: any) => {
          let assembled = '';
          for (let i = 0; i < event.results.length; i++) {
            assembled += event.results[i][0]?.transcript || '';
          }
          if (assembled.trim()) {
            liveTranscriptRef.current = assembled.trim();
            setNoteText(assembled.trim());
          }
        };
        rec.onerror = () => {
          // UniversalVoiceRecorder handles real audio capture independently
        };
        rec.start();
        speechRecognitionRef.current = rec;
      } catch {
        // SpeechRecognition unavailable in this browser
      }
    }

    try {
      const recorder = new UniversalVoiceRecorder();
      await recorder.start((lvl) => setMicLevel(lvl));
      voiceRecorderRef.current = recorder;
    } catch (err: any) {
      try {
        speechRecognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      if (!speechRecognitionRef.current) {
        const msg =
          err?.message === 'MIC_UNSUPPORTED'
            ? isAr
              ? 'المتصفح لا يدعم تسجيل الميكروفون مباشرة، اكتب الملاحظة في المربع أدناه.'
              : 'Microphone recording is not supported in this browser.'
            : isAr
            ? 'يرجى السماح بالوصول للميكروفون من إعدادات المتصفح والمحاولة مرة أخرى.'
            : 'Please allow microphone permission in your browser settings.';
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
    } catch {
      // ignore
    }

    const recorder = voiceRecorderRef.current;
    voiceRecorderRef.current = null;
    if (!recorder) {
      const liveText = liveTranscriptRef.current.trim();
      if (liveText) {
        await applyClassificationFromText(liveText);
      } else {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? 'لم يتم التقاط أي صوت، حاول التحدث بالقرب من المايك.' : 'No audio captured.',
        });
      }
      return;
    }

    setIsTranscribing(true);
    try {
      const recResult = await recorder.stop();
      const speechText = liveTranscriptRef.current.trim();

      if (recResult.durationMs < 350 && !speechText) {
        setVoiceFeedback({
          type: 'error',
          text: isAr ? 'التسجيل قصير جداً — اضغط وتحدث ثم أوقف التسجيل.' : 'Recording too short.',
        });
        return;
      }

      if (recResult.peakLevel < 0.002 && !speechText && recResult.blob.size > 0) {
        // Warn only if Web Audio measured total silence AND browser SpeechRecognition caught nothing
        setVoiceFeedback({
          type: 'info',
          text: isAr
            ? 'مستوى الصوت منخفض جداً، جاري محاولة التفريغ السحابي...'
            : 'Very low mic level, attempting cloud transcription...',
        });
      }

      let finalTranscript = speechText;
      let serverErrorMsg: string | null = null;

      if (isOnline && recResult.blob.size > 200) {
        try {
          const dataUrl = await blobToDataUrl(recResult.blob);
          const tRes = await fetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioDataUrl: dataUrl,
              mimeType: recResult.mimeType || 'audio/wav',
            }),
          });
          const tData = await tRes.json().catch(() => null);
          if (tRes.ok && tData?.transcript && String(tData.transcript).trim().length > 1) {
            finalTranscript = String(tData.transcript).trim();
          } else if (!tRes.ok) {
            serverErrorMsg = tData?.message || `HTTP ${tRes.status}`;
          }
        } catch (netErr: any) {
          serverErrorMsg = netErr?.message || 'Network error';
        }
      }

      if (finalTranscript) {
        await applyClassificationFromText(finalTranscript);
      } else if (serverErrorMsg) {
        setVoiceFeedback({
          type: 'error',
          text: isAr
            ? `تعذر التفريغ الصوتي: ${serverErrorMsg} — يمكنك الكتابة في المربع أدناه.`
            : `Transcription failed: ${serverErrorMsg}`,
        });
      } else {
        setVoiceFeedback({
          type: 'error',
          text: isAr
            ? 'لم يتعرف التفريغ على كلام واضح، يرجى الاقتراب من المايك أو الكتابة أدناه.'
            : 'No clear speech detected, please try again or type below.',
        });
      }
    } finally {
      setIsTranscribing(false);
    }
  };

  // Multi-photo selection handler
  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const processed: DraftCapturedPhoto[] = [];
    for (const file of files.slice(0, 8)) {
      try {
        const compressed = await compressImage(file, 1200, 1200, 0.78);
        processed.push({
          id: `ph-mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          originalUrl: compressed,
          caption: customTitle.trim() || noteText.trim().slice(0, 60) || locationZone,
        });
      } catch {
        // skip unreadable file
      }
    }

    if (processed.length > 0) {
      setCapturedPhotos((prev) => [...prev, ...processed].slice(0, 8));
    }
    e.target.value = '';
  };

  // Generic Pinch-Zoom / Pan / Tap helpers for both Capture Map and Explorer Map
  const clampZoom = (z: number) => Math.max(1, Math.min(MAX_ZOOM, Number(z.toFixed(2))));

  const handleMapTouchStart = (
    e: React.TouchEvent<HTMLDivElement>,
    currentZoom: number
  ) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = {
        startDist: Math.hypot(dx, dy) || 1,
        startZoom: currentZoom,
        active: true,
      };
      dragStartRef.current = null;
    }
  };

  const handleMapTouchMove = (
    e: React.TouchEvent<HTMLDivElement>,
    setZoom: React.Dispatch<React.SetStateAction<number>>,
    setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    if (e.touches.length === 2 && pinchRef.current?.active) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZoom = clampZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      setZoom(nextZoom);
      if (nextZoom <= 1.02) {
        setPan({ x: 0, y: 0 });
      }
    }
  };

  const handleMapTouchEnd = () => {
    if (pinchRef.current?.active) {
      pinchRef.current = null;
    }
  };

  const handleMapWheel = (
    e: React.WheelEvent<HTMLDivElement>,
    setZoom: React.Dispatch<React.SetStateAction<number>>,
    setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.5 : -0.5;
    setZoom((prev) => {
      const next = clampZoom(prev + delta);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleCapturePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: mapPan.x,
      panY: mapPan.y,
      moved: false,
    };
  };

  const handleCapturePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 6) {
      dragStartRef.current.moved = true;
      if (mapZoom > 1) {
        setMapPan({
          x: dragStartRef.current.panX + dx,
          y: dragStartRef.current.panY + dy,
        });
      }
    }
  };

  const handleCapturePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (pinchRef.current?.active || !start || start.moved) return;

    const imgEl = captureImgRef.current;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pctX = ((e.clientX - rect.left) / rect.width) * 100;
    const pctY = ((e.clientY - rect.top) / rect.height) * 100;
    if (pctX >= 0 && pctX <= 100 && pctY >= 0 && pctY <= 100) {
      setPinCoords({
        x: Number(pctX.toFixed(2)),
        y: Number(pctY.toFixed(2)),
      });
      setHasTappedMap(true);
    }
  };

  const handleExplorerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: explorerPan.x,
      panY: explorerPan.y,
      moved: false,
    };
  };

  const handleExplorerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current?.active || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 6) {
      dragStartRef.current.moved = true;
      if (explorerZoom > 1) {
        setExplorerPan({
          x: dragStartRef.current.panX + dx,
          y: dragStartRef.current.panY + dy,
        });
      }
    }
  };

  const handleExplorerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (pinchRef.current?.active || !start || start.moved) return;

    const imgEl = explorerImgRef.current;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pctX = ((e.clientX - rect.left) / rect.width) * 100;
    const pctY = ((e.clientY - rect.top) / rect.height) * 100;
    if (pctX >= 0 && pctX <= 100 && pctY >= 0 && pctY <= 100) {
      setDraftExplorerPin({
        x: Number(pctX.toFixed(2)),
        y: Number(pctY.toFixed(2)),
      });
      setSelectedMapObs(null);
    }
  };

  const handleSaveAndOpenNext = async () => {
    const trimmedNote = noteText.trim();
    const derivedTitle =
      customTitle.trim() ||
      (trimmedNote ? trimmedNote.slice(0, 65) : `${selectedDiscipline?.nameAr || 'ملاحظة'} - ${locationZone}`);

    setIsSaving(true);
    try {
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5);
      const nowIso = now.toISOString();
      const obsId = `obs-mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const obsPhotos: PhotoAnnotation[] = capturedPhotos.map((cp) => ({
        id: cp.id,
        originalUrl: cp.originalUrl,
        annotatedUrl: cp.annotatedUrl,
        markedUpUrl: cp.annotatedUrl,
        caption: cp.caption || derivedTitle,
        uploadedAt: `${dateStr} ${timeStr}`,
      }));

      const newObs: Observation = {
        id: obsId,
        serialNumber: nextSerial,
        disciplineId,
        title: derivedTitle,
        description: trimmedNote || derivedTitle,
        locationZone,
        drawingReference: project.drawingNumber,
        pin: pinCoords,
        contractor: contractor || undefined,
        status: 'open',
        priority,
        photos: obsPhotos,
        createdAt: dateStr,
        updatedAt: nowIso,
        inspectorName: systemSettings.userName || cloudUser?.displayName || 'Field Engineer',
        sourceDevice: detectDeviceSource(),
        syncStatus: 'pending_sync',
      };

      const galleryEntries: DailyPhoto[] = capturedPhotos.map((cp, idx) => ({
        id: `dp-mob-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        url: cp.annotatedUrl || cp.originalUrl,
        annotatedUrl: cp.annotatedUrl,
        date: dateStr,
        time: timeStr,
        zone: locationZone,
        disciplineId,
        caption: cp.caption || derivedTitle,
        source: 'site_camera',
        linkedObservationId: obsId,
        keywords: ['mobile-field', nextSerial],
        updatedAt: nowIso,
        syncStatus: 'pending_sync',
      }));

      await enqueuePendingSync({
        observationId: obsId,
        dailyPhotoIds: galleryEntries.map((g) => g.id),
      });

      await onSaveFieldCapture(newObs, galleryEntries);

      // Reset form cleanly for fast continuous capture
      setNoteText('');
      setCustomTitle('');
      setCapturedPhotos([]);
      setHasTappedMap(false);
      setVoiceFeedback(null);
      setDraftExplorerPin(null);

      setSavedToast(
        cloudUser && isOnline
          ? isAr
            ? `✓ تم حفظ ${nextSerial} ومزامنتها — جاهز لملاحظة جديدة`
            : `✓ Saved ${nextSerial} & synced — ready for next note`
          : isAr
          ? `✓ تم حفظ ${nextSerial} — جاهز لملاحظة جديدة`
          : `✓ Saved ${nextSerial} locally — ready for next note`
      );
      setTimeout(() => setSavedToast(null), 5000);
      topScrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyMobileUrl = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'mobile');
      await navigator.clipboard.writeText(url.toString());
      setLinkCopiedToast(true);
      setTimeout(() => setLinkCopiedToast(false), 3000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      ref={topScrollRef}
      className={
        standaloneMode
          ? 'min-h-[100dvh] bg-[#f4f6f9] flex flex-col pb-20'
          : 'space-y-4 pb-24'
      }
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. COMPACT NATIVE-STYLE APP TOP BAR */}
      <header
        className={
          standaloneMode
            ? 'sticky top-0 z-30 h-14 bg-[#0f2237] text-white px-3 flex items-center justify-between gap-2 shadow-md border-b border-slate-800'
            : 'bg-[#0f2237] text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md border border-slate-700/70'
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-black text-sm truncate">
                {isAr ? 'تطبيق الموقع — GEM' : 'GEM Field App'}
              </h1>
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black shrink-0">
                {isAr ? `اليوم: ${stats.todayCount}` : `Today: ${stats.todayCount}`}
              </span>
            </div>
            {!standaloneMode && (
              <p className="text-[11px] text-slate-300 truncate">
                {isAr
                  ? 'المايك ← الخريطة (تكبير حتى 8x) ← الكاميرا والتعليم على الصورة ← حفظ ومزامنة'
                  : 'Mic -> High-zoom Map -> Camera & Markup -> Save & Cloud Sync'}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold ${
              isOnline ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            <span className="hidden xs:inline">{isOnline ? (isAr ? 'متصل' : 'Online') : isAr ? 'أوفلاين' : 'Offline'}</span>
          </span>

          {cloudUser ? (
            <button
              type="button"
              onClick={() => void onTriggerSync(false)}
              disabled={isSyncing || !isOnline}
              className="min-h-[38px] px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center gap-1 shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'مزامنة' : 'Sync'}</span>
              {pendingSyncCount > 0 && (
                <span className="px-1 bg-amber-400 text-slate-950 rounded font-mono text-[10px] font-black">
                  {pendingSyncCount}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignInGoogle()}
              className="min-h-[38px] px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isAr ? 'دخول' : 'Sign In'}</span>
            </button>
          )}

          {standaloneMode && onSwitchToDesktop && (
            <button
              type="button"
              onClick={onSwitchToDesktop}
              className="min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1"
              title={isAr ? 'فتح البرنامج الكامل (واجهة الكمبيوتر)' : 'Switch to Full Desktop View'}
            >
              <Monitor className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">{isAr ? 'الكمبيوتر' : 'Desktop'}</span>
            </button>
          )}

          {!standaloneMode && onEnterStandaloneMobile && (
            <button
              type="button"
              onClick={onEnterStandaloneMobile}
              className="min-h-[38px] px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'وضع تطبيق الموبايل المستقل' : 'Standalone App'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <div className={standaloneMode ? 'flex-1 px-3 pt-3 space-y-3 max-w-5xl w-full mx-auto' : 'space-y-4'}>
        {/* Sync Alert or Confirmation Banner */}
        {syncError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
            <CloudOff className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="flex-1">{syncError}</span>
          </div>
        )}

        {savedToast && (
          <div className="bg-emerald-600 text-white rounded-xl px-4 py-3 text-xs sm:text-sm font-black flex items-center gap-2 shadow-md">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{savedToast}</span>
          </div>
        )}

        {/* Today & Progress Summary Strip (visible in Capture & Notes tabs) */}
        {(mobileTab === 'capture' || mobileTab === 'notes') && (
          <div className="grid grid-cols-4 gap-2">
            <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
              <div className="text-lg font-black text-[#0f2237] leading-tight">{stats.todayCount}</div>
              <div className="text-[10px] font-bold text-slate-500">{isAr ? 'ملاحظات اليوم' : 'Today'}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
              <div className="text-lg font-black text-slate-800 leading-tight">{stats.totalCount}</div>
              <div className="text-[10px] font-bold text-slate-500">{isAr ? 'كل الملاحظات' : 'Total'}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
              <div className="text-lg font-black text-emerald-700 leading-tight">{stats.syncedCount}</div>
              <div className="text-[10px] font-bold text-slate-500">{isAr ? 'تمت المزامنة' : 'Synced'}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shadow-2xs">
              <div className="text-lg font-black text-amber-600 leading-tight">
                {Math.max(pendingSyncCount, stats.pendingObsCount)}
              </div>
              <div className="text-[10px] font-bold text-slate-500">{isAr ? 'معلّق' : 'Pending'}</div>
            </div>
          </div>
        )}

        {/* ======================================================= */}
        {/* TAB 1: NEW OBSERVATION CAPTURE                          */}
        {/* ======================================================= */}
        {mobileTab === 'capture' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* LEFT: STEP 1 (MIC + VOICE + NOTE) & STEP 3 (CAMERA + MARKUP) */}
            <div className="lg:col-span-6 space-y-3.5">
              {/* STEP 1: MICROPHONE */}
              <section className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-[#0f2237] text-amber-400 font-black text-xs flex items-center justify-center">
                      1
                    </span>
                    <h2 className="font-black text-sm text-slate-900">
                      {isAr ? 'المايك — تحدّث بالملاحظة' : 'Microphone — Speak Note'}
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-black px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {nextSerial}
                  </span>
                </div>

                {!isRecording ? (
                  <button
                    type="button"
                    onClick={() => void startVoiceRecording()}
                    disabled={isTranscribing}
                    className="w-full min-h-[62px] px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60 text-white font-black text-sm sm:text-base flex items-center justify-center gap-3 shadow-md transition-all"
                  >
                    {isTranscribing ? (
                      <>
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span>{isAr ? 'جاري تفريغ الصوت وتصنيف البند...' : 'Transcribing audio...'}</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-6 h-6 text-amber-300" />
                        <span>{isAr ? 'اضغط وتكلم الآن (المكان + البند + المشكلة)' : 'Tap & Speak Observation'}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => void stopVoiceRecording()}
                      className="w-full min-h-[64px] px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm sm:text-base flex items-center justify-center gap-3 shadow-md"
                    >
                      <Square className="w-6 h-6 fill-white shrink-0" />
                      <span>
                        {isAr
                          ? `جاري الاستماع (${recordingSeconds} ث) — اضغط هنا لإيقاف وتفريغ الصوت`
                          : `Listening (${recordingSeconds}s) — Tap to Finish & Transcribe`}
                      </span>
                    </button>

                    {/* Real-time Audio Level Equalizer Bar */}
                    <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center gap-2">
                      <span className="text-[10px] font-black text-rose-700 shrink-0">
                        {isAr ? 'مستوى المايك:' : 'Mic Level:'}
                      </span>
                      <div className="flex-1 flex items-center gap-1 h-4">
                        {Array.from({ length: 14 }).map((_, idx) => {
                          const threshold = (idx + 1) / 14;
                          const active = micLevel >= threshold * 0.65;
                          return (
                            <div
                              key={idx}
                              className={`flex-1 rounded-sm transition-all duration-75 ${
                                active
                                  ? idx > 10
                                    ? 'bg-rose-600 h-full'
                                    : 'bg-emerald-500 h-3.5'
                                  : 'bg-slate-200 h-1.5'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {voiceFeedback && (
                  <div
                    className={`text-xs font-bold rounded-xl px-3 py-2 border ${
                      voiceFeedback.type === 'error'
                        ? 'text-rose-800 bg-rose-50 border-rose-200'
                        : voiceFeedback.type === 'ok'
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        : 'text-indigo-800 bg-indigo-50 border-indigo-200'
                    }`}
                  >
                    {voiceFeedback.text}
                  </div>
                )}

                <textarea
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: المكان البياتزا بند الرخام بلاطة مكسورة تحتاج تغيير البند معماري...'
                      : 'Observation description (auto-filled from voice or type here)...'
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-amber-600"
                />

                {noteText.trim().length > 4 && !isRecording && (
                  <button
                    type="button"
                    onClick={() => void applyClassificationFromText(noteText)}
                    className="min-h-[36px] text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg px-3 py-1 inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>{isAr ? 'استخراج البند والمكان من النص' : 'Auto-detect Discipline & Zone'}</span>
                  </button>
                )}

                {/* Quick Discipline Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {disciplines.map((d) => {
                    const selected = d.id === disciplineId;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDisciplineId(d.id)}
                        className={`min-h-[40px] px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                          selected
                            ? 'bg-[#0f2237] text-white border-[#0f2237]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} />
                        <span>{isAr ? d.nameAr : d.nameEn}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Location Zone + More toggle */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={locationZone}
                    onChange={(e) => setLocationZone(e.target.value)}
                    className="flex-1 min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs font-bold text-slate-800"
                  >
                    {Array.from(new Set([locationZone, ...systemSettings.customLocations])).map((z) => (
                      <option key={z} value={z}>
                        {isAr ? `الموقع: ${z}` : `Zone: ${z}`}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setShowAdvancedOptions((v) => !v)}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span>{isAr ? 'تفاصيل' : 'Options'}</span>
                    {showAdvancedOptions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>

                {showAdvancedOptions && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder={isAr ? 'عنوان مختصر للملاحظة' : 'Short title'}
                      className="min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs font-bold"
                    />
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as ObservationPriority)}
                      className="min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs font-bold"
                    >
                      <option value="critical">{isAr ? 'أولوية: حرجة' : 'Critical'}</option>
                      <option value="high">{isAr ? 'أولوية: عالية' : 'High'}</option>
                      <option value="medium">{isAr ? 'أولوية: متوسطة' : 'Medium'}</option>
                      <option value="low">{isAr ? 'أولوية: منخفضة' : 'Low'}</option>
                    </select>
                    <select
                      value={contractor}
                      onChange={(e) => setContractor(e.target.value)}
                      className="min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs font-bold"
                    >
                      <option value="">{isAr ? 'المقاول: عام' : 'Contractor: General'}</option>
                      {systemSettings.customContractors.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </section>

              {/* STEP 3: CAMERA CAPTURE + PHOTO MARKUP */}
              <section className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-[#0f2237] text-amber-400 font-black text-xs flex items-center justify-center">
                      3
                    </span>
                    <h2 className="font-black text-sm text-slate-900">
                      {isAr ? 'الكاميرا — صور متعددة + رسم وتحديد' : 'Camera — Multi-Photos & Markup'}
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-500">{capturedPhotos.length} / 8</span>
                </div>

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={(e) => void handlePhotoFiles(e)}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handlePhotoFiles(e)}
                  className="hidden"
                />

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="col-span-2 min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#0f2237] hover:bg-slate-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Camera className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>{isAr ? 'التقاط صورة / صور بالكاميرا' : 'Snap Photos (Camera)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[54px] px-2.5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ImagePlus className="w-4 h-4 shrink-0" />
                    <span>{isAr ? 'الاستوديو' : 'Gallery'}</span>
                  </button>
                </div>

                {capturedPhotos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {capturedPhotos.map((cp, idx) => {
                      const displayUrl = cp.annotatedUrl || cp.originalUrl;
                      return (
                        <div
                          key={cp.id}
                          className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 p-2 space-y-2"
                        >
                          <div className="relative h-36 rounded-lg overflow-hidden bg-slate-900">
                            <img
                              src={displayUrl}
                              alt={cp.caption || `Photo ${idx + 1}`}
                              className="w-full h-full object-contain"
                            />
                            {cp.annotatedUrl && (
                              <span className="absolute top-1.5 start-1.5 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black shadow">
                                {isAr ? 'معلّمة ✓' : 'Marked ✓'}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setCapturedPhotos((prev) => prev.filter((item) => item.id !== cp.id))
                              }
                              className="absolute top-1.5 end-1.5 w-8 h-8 rounded-lg bg-rose-600/90 text-white flex items-center justify-center shadow"
                              aria-label={isAr ? 'حذف' : 'Delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMarkupPhotoId(cp.id)}
                              className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-2xs"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تعليم / رسم على الصورة' : 'Annotate Photo'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT: STEP 2 (HIGH-ZOOM INTERACTIVE MAP UP TO 8x) & STEP 4 SAVE */}
            <div className="lg:col-span-6 space-y-3.5">
              <section
                className={`bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5 ${
                  isMapExpanded ? 'fixed inset-0 z-50 rounded-none flex flex-col bg-white p-3' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[#0f2237] text-amber-400 font-black text-xs flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-black text-sm text-slate-900 truncate">
                        {isAr ? `المخطط (${mapZoom}x) — المس لتحديد الدبوس` : `Site Map (${mapZoom}x) — Tap Pin`}
                      </h2>
                      <p className="text-[11px] text-slate-500 truncate">
                        {hasTappedMap
                          ? `${isAr ? 'تم تحديد الموقع بدقة:' : 'Pinned:'} X ${pinCoords.x}% , Y ${pinCoords.y}%`
                          : isAr
                          ? 'كبّر بإصبعين أو الأزرار حتى 8x ثم المس النقطة بدقة'
                          : 'Pinch or zoom up to 8x, then tap spot'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMapZoom((z) => clampZoom(z + 1))}
                      className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center"
                      title={isAr ? 'تكبير' : 'Zoom In'}
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMapZoom((z) => {
                          const next = clampZoom(z - 1);
                          if (next === 1) setMapPan({ x: 0, y: 0 });
                          return next;
                        })
                      }
                      className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center"
                      title={isAr ? 'تصغير' : 'Zoom Out'}
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMapZoom(1);
                        setMapPan({ x: 0, y: 0 });
                      }}
                      className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center"
                      title={isAr ? 'إعادة الضبط' : 'Reset'}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMapExpanded((v) => !v)}
                      className="w-9 h-9 rounded-lg bg-[#0f2237] text-amber-400 flex items-center justify-center"
                      title={isAr ? 'تكبير ملء الشاشة' : 'Fullscreen Map'}
                    >
                      {isMapExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Zoom Quick Presets Row */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="text-[10px] font-bold text-slate-500 shrink-0">
                    {isAr ? 'نسبة التكبير:' : 'Zoom:'}
                  </span>
                  {ZOOM_PRESETS.map((zVal) => (
                    <button
                      key={zVal}
                      type="button"
                      onClick={() => {
                        setMapZoom(zVal);
                        if (zVal === 1) setMapPan({ x: 0, y: 0 });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-black shrink-0 border ${
                        Math.round(mapZoom) === zVal
                          ? 'bg-[#0f2237] text-amber-400 border-[#0f2237]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {zVal}x
                    </button>
                  ))}
                  {!isMapExpanded && (
                    <button
                      type="button"
                      onClick={() => setIsMapExpanded(true)}
                      className="ms-auto px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-black text-[11px] shrink-0"
                    >
                      {isAr ? 'فتح بشاشة كاملة ←' : 'Fullscreen'}
                    </button>
                  )}
                </div>

                <div
                  ref={captureMapContainerRef}
                  onPointerDown={handleCapturePointerDown}
                  onPointerMove={handleCapturePointerMove}
                  onPointerUp={handleCapturePointerUp}
                  onTouchStart={(e) => handleMapTouchStart(e, mapZoom)}
                  onTouchMove={(e) => handleMapTouchMove(e, setMapZoom, setMapPan)}
                  onTouchEnd={handleMapTouchEnd}
                  onWheel={(e) => handleMapWheel(e, setMapZoom, setMapPan)}
                  className={`relative w-full overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-900 touch-none select-none cursor-crosshair ${
                    isMapExpanded ? 'flex-1' : 'h-72 sm:h-80'
                  }`}
                >
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{
                      transform: `translate(${mapPan.x}px, ${mapPan.y}px) scale(${mapZoom})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <div className="relative inline-block max-w-full max-h-full">
                      <img
                        ref={captureImgRef}
                        src={project.blueprintUrl}
                        alt={project.drawingTitle}
                        draggable={false}
                        className="max-w-full max-h-[68vh] object-contain block pointer-events-none"
                      />

                      {observations.slice(0, 80).map((obs) => (
                        <div
                          key={obs.id}
                          style={{ left: `${obs.pin.x}%`, top: `${obs.pin.y}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-slate-900/65 border border-white/90 pointer-events-none"
                        />
                      ))}

                      {/* Precision Crosshair + Active Pin */}
                      <div
                        style={{ left: `${pinCoords.x}%`, top: `${pinCoords.y}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                      >
                        <Crosshair className="w-5 h-5 text-amber-400 drop-shadow" />
                      </div>
                      <div
                        style={{
                          left: `${pinCoords.x}%`,
                          top: `${pinCoords.y}%`,
                          transform: `translate(-50%, -100%) scale(${Math.max(0.35, 1 / Math.sqrt(mapZoom))})`,
                          transformOrigin: 'bottom center',
                        }}
                        className="absolute pointer-events-none flex flex-col items-center"
                      >
                        <div className="px-1.5 py-0.5 rounded bg-slate-950/90 text-amber-300 text-[10px] font-mono font-black shadow mb-0.5 whitespace-nowrap">
                          {nextSerial}
                        </div>
                        <MapPin
                          className="w-8 h-8 drop-shadow-md"
                          style={{ color: selectedDiscipline?.color || '#d97706', fill: '#fbbf24' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {isMapExpanded && (
                  <button
                    type="button"
                    onClick={() => setIsMapExpanded(false)}
                    className="w-full min-h-[50px] rounded-xl bg-amber-500 text-slate-950 font-black text-sm shadow"
                  >
                    {isAr
                      ? `تثبيت الدبوس (${pinCoords.x}% , ${pinCoords.y}%) والعودة`
                      : `Confirm Pin (${pinCoords.x}%, ${pinCoords.y}%)`}
                  </button>
                )}
              </section>

              {/* STEP 4: BIG SAVE & OPEN NEXT BUTTON */}
              <button
                type="button"
                onClick={() => void handleSaveAndOpenNext()}
                disabled={isSaving}
                className="w-full min-h-[58px] px-5 py-3.5 rounded-2xl bg-[#b47728] hover:bg-[#996521] active:scale-[0.99] disabled:opacity-60 text-white font-black text-base flex items-center justify-center gap-2.5 shadow-lg transition-all"
              >
                {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                <span>{isAr ? 'حفظ الملاحظة وفتح ملاحظة جديدة' : 'Save & Open New Observation'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ======================================================= */}
        {/* TAB 2: MY NOTES REGISTER (ALL OBSERVATIONS + DETAILS)   */}
        {/* ======================================================= */}
        {mobileTab === 'notes' && (
          <div className="space-y-3">
            {/* Search & Filter Controls */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="text"
                    value={notesSearch}
                    onChange={(e) => setNotesSearch(e.target.value)}
                    placeholder={isAr ? 'ابحث في الملاحظات أو المكان أو الكود...' : 'Search observations...'}
                    className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl ps-9 pe-3 text-xs font-bold text-slate-800"
                  />
                </div>
                <select
                  value={notesDisciplineFilter}
                  onChange={(e) => setNotesDisciplineFilter(e.target.value)}
                  className="min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-2.5 text-xs font-bold text-slate-800"
                >
                  <option value="all">{isAr ? 'كل البنود' : 'All Disc.'}</option>
                  {disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isAr ? d.nameAr : d.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: isAr ? `الكل (${stats.totalCount})` : `All (${stats.totalCount})` },
                    { id: 'today', label: isAr ? `اليوم (${stats.todayCount})` : `Today (${stats.todayCount})` },
                    { id: 'mobile', label: isAr ? `الموبايل (${stats.mobileCount})` : `Mobile (${stats.mobileCount})` },
                    { id: 'pending', label: isAr ? `معلّق (${stats.pendingObsCount})` : `Pending (${stats.pendingObsCount})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setNotesFilter(pill.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-black shrink-0 border ${
                      notesFilter === pill.id
                        ? 'bg-[#0f2237] text-amber-300 border-[#0f2237]'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Observations List */}
            {filteredObservations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
                <ListChecks className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-600">
                  {isAr ? 'لا توجد ملاحظات مطابقة لهذا الفلتر.' : 'No matching observations found.'}
                </p>
                <button
                  type="button"
                  onClick={() => setMobileTab('capture')}
                  className="px-4 py-2 rounded-xl bg-[#b47728] text-white font-black text-xs"
                >
                  {isAr ? 'تسجيل ملاحظة جديدة الآن' : 'Capture New Observation'}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredObservations.map((obs) => {
                  const disc = disciplines.find((d) => d.id === obs.disciplineId);
                  const statusInfo = getStatusLabel(obs.status);
                  const firstPhoto =
                    obs.photos?.[0]?.markedUpUrl ||
                    obs.photos?.[0]?.annotatedUrl ||
                    obs.photos?.[0]?.originalUrl;

                  return (
                    <button
                      key={obs.id}
                      type="button"
                      onClick={() => onSelectObservation(obs)}
                      className={`w-full bg-white border border-slate-200 hover:border-amber-400 rounded-2xl p-3 flex items-start gap-3 shadow-2xs transition-all ${
                        isAr ? 'text-right' : 'text-left'
                      }`}
                    >
                      {firstPhoto ? (
                        <img
                          src={firstPhoto}
                          alt={obs.title}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                          <MapPin className="w-6 h-6" />
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-black text-white"
                            style={{ backgroundColor: disc?.color || '#0f2237' }}
                          >
                            {obs.serialNumber}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${statusInfo.bg} ${statusInfo.color} ${statusInfo.border}`}
                          >
                            {isAr ? statusInfo.textAr : statusInfo.textEn}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              obs.syncStatus === 'synced'
                                ? 'bg-emerald-100 text-emerald-800'
                                : obs.syncStatus === 'pending_sync'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {obs.syncStatus === 'synced'
                              ? isAr
                                ? 'متزامن ✓'
                                : 'Synced'
                              : obs.syncStatus === 'pending_sync'
                              ? isAr
                                ? 'بانتظار المزامنة'
                                : 'Pending'
                              : isAr
                              ? 'محلي'
                              : 'Local'}
                          </span>
                        </div>

                        <h3 className="font-black text-xs sm:text-sm text-slate-900 line-clamp-1">
                          {obs.title}
                        </h3>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{obs.description}</p>

                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 font-semibold pt-0.5">
                          <span>📍 {obs.locationZone}</span>
                          <span>• 📷 {obs.photos?.length || 0}</span>
                          <span>• {obs.createdAt}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ======================================================= */}
        {/* TAB 3: FULL SITE BLUEPRINT EXPLORER (1x - 8x ZOOM)      */}
        {/* ======================================================= */}
        {mobileTab === 'map' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-black text-sm text-slate-900">
                  {isAr ? `خريطة المشروع التفاعلية (${explorerZoom}x)` : `Interactive Site Plan (${explorerZoom}x)`}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? 'اضغط على أي دبوس لمعاينة الملاحظة، أو اضغط مكاناً فارغاً لتسجيل ملاحظة جديدة فيه'
                    : 'Tap any pin to inspect, or tap empty plan to place new pin'}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExplorerZoom((z) => clampZoom(z + 1))}
                  className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExplorerZoom((z) => {
                      const next = clampZoom(z - 1);
                      if (next === 1) setExplorerPan({ x: 0, y: 0 });
                      return next;
                    })
                  }
                  className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExplorerZoom(1);
                    setExplorerPan({ x: 0, y: 0 });
                  }}
                  className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {ZOOM_PRESETS.map((zVal) => (
                <button
                  key={zVal}
                  type="button"
                  onClick={() => {
                    setExplorerZoom(zVal);
                    if (zVal === 1) setExplorerPan({ x: 0, y: 0 });
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-black shrink-0 border ${
                    Math.round(explorerZoom) === zVal
                      ? 'bg-[#0f2237] text-amber-400 border-[#0f2237]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {zVal}x
                </button>
              ))}
            </div>

            <div
              ref={explorerMapContainerRef}
              onPointerDown={handleExplorerPointerDown}
              onPointerMove={handleExplorerPointerMove}
              onPointerUp={handleExplorerPointerUp}
              onTouchStart={(e) => handleMapTouchStart(e, explorerZoom)}
              onTouchMove={(e) => handleMapTouchMove(e, setExplorerZoom, setExplorerPan)}
              onTouchEnd={handleMapTouchEnd}
              onWheel={(e) => handleMapWheel(e, setExplorerZoom, setExplorerPan)}
              className="relative w-full h-[58vh] min-h-[340px] overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-900 touch-none select-none cursor-crosshair"
            >
              <div
                className="w-full h-full flex items-center justify-center"
                style={{
                  transform: `translate(${explorerPan.x}px, ${explorerPan.y}px) scale(${explorerZoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <div className="relative inline-block max-w-full max-h-full">
                  <img
                    ref={explorerImgRef}
                    src={project.blueprintUrl}
                    alt={project.drawingTitle}
                    draggable={false}
                    className="max-w-full max-h-[58vh] object-contain block pointer-events-none"
                  />

                  {observations.map((obs) => {
                    const disc = disciplines.find((d) => d.id === obs.disciplineId);
                    const isSel = selectedMapObs?.id === obs.id;
                    return (
                      <button
                        key={obs.id}
                        type="button"
                        onPointerUp={(ev) => {
                          ev.stopPropagation();
                          setSelectedMapObs(obs);
                          setDraftExplorerPin(null);
                        }}
                        style={{
                          left: `${obs.pin.x}%`,
                          top: `${obs.pin.y}%`,
                          transform: `translate(-50%, -100%) scale(${Math.max(0.32, 1 / Math.sqrt(explorerZoom))})`,
                          transformOrigin: 'bottom center',
                        }}
                        className="absolute flex flex-col items-center group"
                      >
                        <span
                          className={`px-1 py-0.2 rounded text-[8px] font-mono font-black text-white shadow ${
                            isSel ? 'ring-2 ring-amber-400' : ''
                          }`}
                          style={{ backgroundColor: disc?.color || '#0f2237' }}
                        >
                          {obs.serialNumber}
                        </span>
                        <MapPin
                          className="w-5 h-5 drop-shadow"
                          style={{
                            color: isSel ? '#f59e0b' : disc?.color || '#d97706',
                            fill: isSel ? '#fef08a' : '#ffffff',
                          }}
                        />
                      </button>
                    );
                  })}

                  {draftExplorerPin && (
                    <div
                      style={{
                        left: `${draftExplorerPin.x}%`,
                        top: `${draftExplorerPin.y}%`,
                        transform: `translate(-50%, -100%) scale(${Math.max(0.35, 1 / Math.sqrt(explorerZoom))})`,
                        transformOrigin: 'bottom center',
                      }}
                      className="absolute pointer-events-none flex flex-col items-center"
                    >
                      <MapPin className="w-7 h-7 text-amber-400 fill-amber-300 drop-shadow-md" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {selectedMapObs && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 truncate">
                    {selectedMapObs.serialNumber} — {selectedMapObs.title}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedMapObs.locationZone} • {selectedMapObs.photos?.length || 0} {isAr ? 'صور' : 'photos'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectObservation(selectedMapObs)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f2237] text-amber-300 font-black text-xs shrink-0"
                >
                  {isAr ? 'فتح التفاصيل' : 'Details'}
                </button>
              </div>
            )}

            {draftExplorerPin && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-900">
                  {isAr
                    ? `نقطة جديدة مختارة (X: ${draftExplorerPin.x}% , Y: ${draftExplorerPin.y}%)`
                    : `Selected Spot (X: ${draftExplorerPin.x}%, Y: ${draftExplorerPin.y}%)`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPinCoords(draftExplorerPin);
                    setHasTappedMap(true);
                    setDraftExplorerPin(null);
                    setMobileTab('capture');
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#b47728] text-white font-black text-xs shrink-0"
                >
                  {isAr ? 'إضافة ملاحظة هنا' : 'Add Note Here'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ======================================================= */}
        {/* TAB 4: SYNC & MOBILE APP CONTROLS                       */}
        {/* ======================================================= */}
        {mobileTab === 'sync' && (
          <div className="space-y-3">
            {/* Cloud Account Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-black text-sm text-slate-900">
                      {isAr ? 'المزامنة السحابية مع الكمبيوتر' : 'Cloud Sync with PC Desktop'}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {cloudUser
                        ? cloudUser.email
                        : isAr
                        ? 'سجّل الدخول بنفس حساب جوجل على الموبايل والكمبيوتر'
                        : 'Sign in with the same Google account on Mobile & PC'}
                    </p>
                  </div>
                </div>
              </div>

              {cloudUser ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void onTriggerSync(true)}
                    disabled={isSyncing || !isOnline}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncing
                        ? isAr
                          ? 'جاري المزامنة الشاملة...'
                          : 'Syncing all...'
                        : isAr
                        ? 'مزامنة شاملة الآن (رفع وسحب الكل)'
                        : 'Full Two-Way Sync Now'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onSignOutGoogle()}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignInGoogle()}
                  className="w-full min-h-[50px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isAr ? 'تسجيل الدخول بحساب جوجل' : 'Sign In with Google'}</span>
                </button>
              )}

              {lastSyncSummary && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 space-y-1">
                  <div className="font-black">{isAr ? '✓ آخر مزامنة مكتملة:' : '✓ Last Completed Sync:'}</div>
                  <div>
                    {isAr
                      ? `تم رفع ${lastSyncSummary.pushedObservations} ملاحظة و${lastSyncSummary.pushedPhotos} صورة — وتم سحب ${lastSyncSummary.pulledObservations} ملاحظة و${lastSyncSummary.pulledPhotos} صورة من السحابة.`
                      : `Pushed ${lastSyncSummary.pushedObservations} obs / ${lastSyncSummary.pushedPhotos} photos — Pulled ${lastSyncSummary.pulledObservations} obs / ${lastSyncSummary.pulledPhotos} photos.`}
                  </div>
                </div>
              )}
            </div>

            {/* App Controls & Switch to Desktop */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5">
              <h3 className="font-black text-xs text-slate-800">
                {isAr ? 'أدوات وخيارات التطبيق' : 'App Options'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMobileUrl()}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Copy className="w-4 h-4 text-amber-600" />
                  <span>
                    {linkCopiedToast
                      ? isAr
                        ? 'تم نسخ رابط الموبايل ✓'
                        : 'Link Copied ✓'
                      : isAr
                      ? 'نسخ رابط تطبيق الموبايل السريع'
                      : 'Copy Mobile App Link'}
                  </span>
                </button>

                {onToggleLanguage && (
                  <button
                    type="button"
                    onClick={onToggleLanguage}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <Globe className="w-4 h-4 text-indigo-600" />
                    <span>{isAr ? 'تبديل اللغة إلى الإنجليزية (EN)' : 'Switch to Arabic'}</span>
                  </button>
                )}

                {onSwitchToDesktop ? (
                  <button
                    type="button"
                    onClick={onSwitchToDesktop}
                    className="sm:col-span-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0f2237] hover:bg-slate-800 text-amber-300 font-black text-xs flex items-center justify-center gap-2"
                  >
                    <Monitor className="w-4 h-4" />
                    <span>{isAr ? 'الانتقال إلى برنامج الكمبيوتر الكامل (كل الأقسام)' : 'Open Full Desktop System'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenPlanView}
                    className="sm:col-span-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0f2237] hover:bg-slate-800 text-amber-300 font-black text-xs flex items-center justify-center gap-2"
                  >
                    <MapIcon className="w-4 h-4" />
                    <span>{isAr ? 'فتح لوحة المخططات الكاملة' : 'Open Full Drawings Workspace'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================= */}
      {/* FIXED BOTTOM APP NAVIGATION BAR (NATIVE MOBILE FEEL)    */}
      {/* ======================================================= */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 backdrop-blur-xs border-t border-slate-200 grid grid-cols-4 shadow-[0_-4px_16px_rgba(15,34,55,0.08)] no-print"
        aria-label={isAr ? 'تنقل تطبيق الموبايل' : 'Mobile Navigation'}
      >
        <button
          type="button"
          onClick={() => setMobileTab('capture')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-black transition-colors ${
            mobileTab === 'capture' ? 'text-[#b47728] bg-amber-50/70' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <PlusCircle className="w-5 h-5" />
          <span>{isAr ? 'ملاحظة جديدة' : 'New Note'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('notes')}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-black transition-colors ${
            mobileTab === 'notes' ? 'text-[#b47728] bg-amber-50/70' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <ListChecks className="w-5 h-5" />
          <span>{isAr ? `ملاحظاتي (${stats.totalCount})` : `Notes (${stats.totalCount})`}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('map')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-black transition-colors ${
            mobileTab === 'map' ? 'text-[#b47728] bg-amber-50/70' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <MapIcon className="w-5 h-5" />
          <span>{isAr ? 'المخطط' : 'Map'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('sync')}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-black transition-colors ${
            mobileTab === 'sync' ? 'text-[#b47728] bg-amber-50/70' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Cloud className="w-5 h-5" />
          <span>{isAr ? 'المزامنة' : 'Sync'}</span>
          {pendingSyncCount > 0 && (
            <span className="absolute top-1.5 end-1/4 px-1 min-w-[16px] h-4 rounded-full bg-amber-500 text-slate-950 font-mono text-[9px] font-black flex items-center justify-center">
              {pendingSyncCount}
            </span>
          )}
        </button>
      </nav>

      {/* Embedded Photo Markup Modal for Annotating Mobile Photos */}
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
                  ? {
                      ...item,
                      annotatedUrl: annotatedDataUrl,
                      caption: updatedCaption || item.caption,
                    }
                  : item
              )
            );
            setMarkupPhotoId(null);
          }}
        />
      )}
    </div>
  );
};
