import React, { useState, useEffect, useRef } from 'react';
import {
  X, Check, Camera, Image as ImageIcon, MapPin,
  Trash2, Edit3, Upload, Layers, Shapes, Type, CalendarCheck2,
  Maximize2, ZoomIn, ZoomOut, RotateCcw, Crosshair,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ShieldCheck, Cloud, Navigation, Sparkles, Loader2
} from 'lucide-react';
import {
  CustomTableColumn,
  Discipline,
  GpsCoords,
  Observation,
  ObservationPriority,
  ObservationReviewStage,
  ObservationStatus,
  PhotoAnnotation,
  PhotoSvgAnnotation,
  PinAnnotationShape,
} from '../types';
import { authorizedFetch } from '../lib/apiClient';
import { generateNextSerial, buildRevisionCloudPath } from '../utils/helpers';
import { computeCursorCenteredZoom, buildStarPointsString, pointsToSmoothSvgPath } from '../utils/cadGeometry';
import { compressImage } from '../utils/imageCompressor';
import { ImageMarkupModal } from './ImageMarkupModal';
import { ValidationAlertModal, type ValidationIssueItem } from './ValidationAlertModal';
import { ActionButton } from './ActionButton';
import { TagInput } from './ui/TagInput';
import { CharacterCounter } from './ui/CharacterCounter';
import { usePersistentDraft } from '../hooks/usePersistentDraft';
import {
  approvalStateFromWorkState,
  assertTransition,
  createClientOperationId,
  createUuid,
  getSyncStateMeta,
  getWorkStateMeta,
  migrateObservationState,
  validateObservationForPublish,
  workStateFromLegacyStatus,
  type WorkState,
} from '../domain/domainState';

import { DEFAULT_SUB_DISCIPLINES } from '../data/initialData';

interface ObservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (observation: Observation, actionKind?: 'save' | 'submit' | 'publish') => void;
  disciplines: Discipline[];
  allObservations: Observation[];
  editObservation?: Observation | null;
  initialPinCoords?: { x: number; y: number } | null;
  initialShape?: PinAnnotationShape | null;
  blueprintUrl?: string;
  customSubDisciplines?: Record<string, string[]>;
  customLocations?: string[];
  customContractors?: string[];
  customColumns?: CustomTableColumn[];
  language?: 'ar' | 'en';
}

export const ObservationModal: React.FC<ObservationModalProps> = ({
  isOpen,
  onClose,
  onSave,
  disciplines,
  allObservations,
  editObservation,
  initialPinCoords,
  initialShape,
  blueprintUrl = '/assets/aistudio/______e3f46fda.jfif',
  customSubDisciplines,
  customLocations = [],
  customContractors = [],
  customColumns = [],
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const subDiscMap = customSubDisciplines || DEFAULT_SUB_DISCIPLINES;

  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string>(
    disciplines[0]?.id || 'arch'
  );
  const [subDiscipline, setSubDiscipline] = useState<string>('');
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [locationZone, setLocationZone] = useState<string>('Piazza');
  const [status, setStatus] = useState<ObservationStatus>('open');
  const [closedAt, setClosedAt] = useState<string>('');
  const [contractor, setContractor] = useState<string>('');
  const [priority, setPriority] = useState<ObservationPriority>('medium');
  const [dueDate, setDueDate] = useState<string>('');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [reviewStage, setReviewStage] = useState<ObservationReviewStage>('open');
  const [pinCustomText, setPinCustomText] = useState<string>('');
  const [pinCoords, setPinCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [annotationShape, setAnnotationShape] = useState<PinAnnotationShape | undefined>(undefined);
  const [photos, setPhotos] = useState<PhotoAnnotation[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [gpsCoords, setGpsCoords] = useState<GpsCoords | undefined>(editObservation?.gpsCoords);
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, string>>(editObservation?.customFields || {});
  const [isAnalyzingVision, setIsAnalyzingVision] = useState(false);
  const [visionStatusMsg, setVisionStatusMsg] = useState<string | null>(null);

  const [markupPhoto, setMarkupPhoto] = useState<{
    id: string;
    url: string;
    caption?: string;
    svgAnnotations?: PhotoSvgAnnotation[];
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [alertModal, setAlertModal] = useState<{
    mode: 'incomplete' | 'duplicate';
    title: string;
    subtitle?: string;
    issues: ValidationIssueItem[];
    pendingObs?: Observation;
  } | null>(null);
  const wasOpenRef = useRef(false);

  // Fullscreen High-Res Blueprint Pin-Picker State
  const [isPinPickerOpen, setIsPinPickerOpen] = useState(false);
  const [pickerPin, setPickerPin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [pickerZoom, setPickerZoom] = useState(1);
  const [pickerPan, setPickerPan] = useState({ x: 0, y: 0 });
  const pickerViewRef = useRef({ scale: 1, x: 0, y: 0 });
  const pickerViewportRef = useRef<HTMLDivElement | null>(null);
  const pickerImageRef = useRef<HTMLImageElement | null>(null);
  const pickerDragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startPanX: 0, startPanY: 0 });

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    if (wasOpenRef.current && !editObservation) {
      return;
    }
    wasOpenRef.current = true;

    if (editObservation) {
      setSelectedDisciplineId(editObservation.disciplineId);
      setSubDiscipline(editObservation.subDiscipline || '');
      setSerialNumber(editObservation.serialNumber);
      setTitle(editObservation.title);
      setDescription(editObservation.description || '');
      setLocationZone(editObservation.locationZone || 'Piazza');
      setStatus(editObservation.status || 'open');
      setClosedAt(editObservation.closedAt || '');
      setContractor(editObservation.contractor || '');
      setPriority(editObservation.priority || 'medium');
      setDueDate(editObservation.dueDate || '');
      setAssignedTo(editObservation.assignedTo || '');
      setReviewStage(
        editObservation.reviewStage ||
          (editObservation.status === 'closed'
            ? 'closed'
            : editObservation.status === 'verified'
            ? 'consultant_verified'
            : 'open')
      );
      setPinCustomText(editObservation.pinCustomText || '');
      setPinCoords(editObservation.pin || { x: 50, y: 50 });
      setAnnotationShape(editObservation.annotationShape);
      setPhotos(editObservation.photos || []);
      setTags(editObservation.tags || []);
      setGpsCoords(editObservation.gpsCoords);
      setCustomFields(editObservation.customFields || {});
    } else {
      const defaultDisc = disciplines[0];
      const initialDiscId = defaultDisc?.id || 'arch';
      setSelectedDisciplineId(initialDiscId);
      setSubDiscipline((subDiscMap[initialDiscId] && subDiscMap[initialDiscId][0]) || '');
      const generated = generateNextSerial(defaultDisc?.code || 'ARC', allObservations);
      setSerialNumber(generated);
      setTitle('');
      setDescription('');
      setLocationZone('Piazza');
      setStatus('open');
      setClosedAt('');
      setContractor('');
      setPriority('medium');
      setDueDate('');
      setAssignedTo('');
      setReviewStage('open');
      setPinCustomText('');
      setPinCoords(initialPinCoords || { x: 50, y: 50 });
      setAnnotationShape(initialShape || undefined);
      setPhotos([]);
      setTags([]);
      setGpsCoords(undefined);
      setCustomFields({});
    }
  }, [isOpen, editObservation, initialPinCoords, initialShape, disciplines, allObservations]);

  const draftKey = editObservation ? `edit_obs_${editObservation.id}` : 'new_observation';
  const { clear: clearObservationDraft, flush: flushObservationDraft } = usePersistentDraft(
    draftKey,
    {
      selectedDisciplineId,
      subDiscipline,
      serialNumber,
      title,
      description,
      locationZone,
      status,
      closedAt,
      contractor,
      priority,
      dueDate,
      assignedTo,
      reviewStage,
      pinCustomText,
      gpsCoords,
      tags,
      photos,
      customFields,
    },
    isOpen,
    (draft) => {
      const hasContent = Boolean(
        draft.title ||
          draft.description ||
          draft.contractor ||
          draft.assignedTo ||
          draft.dueDate ||
          (draft.customFields && Object.keys(draft.customFields as Record<string, string>).length > 0) ||
          (Array.isArray(draft.tags) && draft.tags.length > 0) ||
          (Array.isArray(draft.photos) && draft.photos.length > 0)
      );
      if (!hasContent) return;
      if (typeof draft.selectedDisciplineId === 'string' && draft.selectedDisciplineId) setSelectedDisciplineId(draft.selectedDisciplineId);
      if (typeof draft.subDiscipline === 'string') setSubDiscipline(draft.subDiscipline);
      if (typeof draft.serialNumber === 'string' && draft.serialNumber && !editObservation) setSerialNumber(draft.serialNumber);
      if (typeof draft.title === 'string' && draft.title) setTitle(draft.title);
      if (typeof draft.description === 'string') setDescription(draft.description);
      if (typeof draft.locationZone === 'string' && draft.locationZone) setLocationZone(draft.locationZone);
      if (typeof draft.status === 'string' && draft.status) setStatus(draft.status as ObservationStatus);
      if (typeof draft.closedAt === 'string') setClosedAt(draft.closedAt);
      if (typeof draft.contractor === 'string') setContractor(draft.contractor);
      if (typeof draft.priority === 'string' && draft.priority) setPriority(draft.priority as ObservationPriority);
      if (typeof draft.dueDate === 'string') setDueDate(draft.dueDate);
      if (typeof draft.assignedTo === 'string') setAssignedTo(draft.assignedTo);
      if (typeof draft.reviewStage === 'string' && draft.reviewStage) setReviewStage(draft.reviewStage as ObservationReviewStage);
      if (typeof draft.pinCustomText === 'string') setPinCustomText(draft.pinCustomText);
      if (draft.gpsCoords && typeof draft.gpsCoords === 'object') setGpsCoords(draft.gpsCoords as GpsCoords);
      if (draft.customFields && typeof draft.customFields === 'object') setCustomFields(draft.customFields as Record<string, string>);
      if (Array.isArray(draft.tags)) setTags(draft.tags as string[]);
      if (Array.isArray(draft.photos) && draft.photos.length > 0) setPhotos(draft.photos as PhotoAnnotation[]);
    }
  );

  const handleSafeClose = () => {
    flushObservationDraft();
    onClose();
  };

  const handleDisciplineChange = (newDiscId: string) => {
    setSelectedDisciplineId(newDiscId);
    const presets = subDiscMap[newDiscId] || [];
    if (!editObservation) {
      setSubDiscipline(presets[0] || '');
      const disc = disciplines.find(d => d.id === newDiscId);
      if (disc) {
        const next = generateNextSerial(disc.code, allObservations);
        setSerialNumber(next);
      }
    }
  };

  const handleStatusChange = (newStatus: ObservationStatus) => {
    setStatus(newStatus);
    if (newStatus === 'closed' && !closedAt) {
      setClosedAt(new Date().toISOString().slice(0, 10));
    } else if (newStatus !== 'closed') {
      setClosedAt('');
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    stage: 'before' | 'after' | 'reopen' = 'before'
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhotos(true);
    const added: PhotoAnnotation[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      try {
        const compressedUrl = await compressImage(file, 1600, 1600, 0.85);
        added.push({
          id: `photo-${createUuid()}`,
          originalUrl: compressedUrl,
          caption: '',
          uploadedAt: new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US'),
          stage,
        });
      } catch (err) {
        console.error('Image compression failed:', err);
      }
    }

    if (added.length > 0) {
      setPhotos(prev => [...prev, ...added]);
    }
    setIsUploadingPhotos(false);
    e.target.value = '';
  };

  const handleTogglePhotoStage = (photoId: string) => {
    setPhotos(prev =>
      prev.map(p => {
        if (p.id !== photoId) return p;
        const nextStage: 'before' | 'after' | 'reopen' =
          p.stage === 'before' || !p.stage
            ? 'after'
            : p.stage === 'after'
            ? 'reopen'
            : 'before';
        return { ...p, stage: nextStage };
      })
    );
  };

  const handleUpdateCaption = (photoId: string, captionText: string) => {
    setPhotos(prev =>
      prev.map(p => (p.id === photoId ? { ...p, caption: captionText } : p))
    );
  };

  const handleDeletePhoto = (photoId: string) => {
    setPhotos(prev => prev.filter(p => p.id !== photoId));
  };

  const handleSaveMarkup = (
    annotatedDataUrl: string,
    updatedCaption: string,
    svgAnnotations?: PhotoSvgAnnotation[]
  ) => {
    if (!markupPhoto) return;
    setPhotos(prev =>
      prev.map(p =>
        p.id === markupPhoto.id
          ? {
              ...p,
              annotatedUrl: annotatedDataUrl,
              markedUpUrl: annotatedDataUrl,
              svgAnnotations,
              caption: updatedCaption,
            }
          : p
      )
    );
    setMarkupPhoto(null);
  };

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation || isCapturingGps) return;
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
          capturedAt: new Date().toISOString(),
        });
        setIsCapturingGps(false);
      },
      () => {
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleMiniMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setPinCoords({
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    });
  };

  const openFullPinPicker = () => {
    setPickerPin({ x: pinCoords.x, y: pinCoords.y });
    pickerViewRef.current = { scale: 1.4, x: 0, y: 0 };
    setPickerZoom(1.4);
    setPickerPan({ x: 0, y: 0 });
    setIsPinPickerOpen(true);
  };

  const applyPickerZoom = React.useCallback((factor: number, clientX?: number, clientY?: number) => {
    const vp = pickerViewportRef.current;
    let pointerOffset: { dx: number; dy: number } | undefined;
    if (vp && clientX !== undefined && clientY !== undefined) {
      const rect = vp.getBoundingClientRect();
      pointerOffset = {
        dx: clientX - (rect.left + rect.width / 2),
        dy: clientY - (rect.top + rect.height / 2),
      };
    }
    const next = computeCursorCenteredZoom(pickerViewRef.current, factor, pointerOffset, 0.8, 16);
    if (next === pickerViewRef.current) return;
    pickerViewRef.current = next;
    setPickerZoom(next.scale);
    setPickerPan({ x: next.x, y: next.y });
  }, []);

  useEffect(() => {
    if (!isPinPickerOpen) return;
    const el = pickerViewportRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.16 : 0.86;
      applyPickerZoom(factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [isPinPickerOpen, applyPickerZoom]);

  const nudgePickerPin = (dx: number, dy: number) => {
    setPickerPin(prev => ({
      x: Number(Math.max(0, Math.min(100, prev.x + dx)).toFixed(2)),
      y: Number(Math.max(0, Math.min(100, prev.y + dy)).toFixed(2)),
    }));
  };

  const handlePickerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    pickerDragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: pickerViewRef.current.x,
      startPanY: pickerViewRef.current.y,
    };
  };

  const handlePickerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = pickerDragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 5) {
      d.moved = true;
      const nx = d.startPanX + dx;
      const ny = d.startPanY + dy;
      pickerViewRef.current = { ...pickerViewRef.current, x: nx, y: ny };
      setPickerPan({ x: nx, y: ny });
    }
  };

  const handlePickerMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = pickerDragRef.current;
    const wasTap = d.active && !d.moved;
    d.active = false;
    d.moved = false;
    if (!wasTap || !pickerImageRef.current) return;
    const rect = pickerImageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    if (x >= 0 && x <= 100 && y >= 0 && y <= 100) {
      setPickerPin({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
    }
  };

  const [pendingActionKind, setPendingActionKind] = useState<'save' | 'submit' | 'publish'>('save');

  const commitSaveObservation = (obs: Observation, actionKind: 'save' | 'submit' | 'publish' = pendingActionKind) => {
    setAlertModal(null);
    clearObservationDraft();
    onSave(obs, actionKind);
    onClose();
  };

  const handleActionSave = (actionKind: 'save' | 'submit' | 'publish') => {
    setPendingActionKind(actionKind);
    const missingIssues: ValidationIssueItem[] = [];
    if (!title.trim()) {
      missingIssues.push({
        field: isAr ? 'وصف الملاحظة / العنوان' : 'Observation Title',
        message: isAr ? 'يرجى إدخال عنوان أو وصف مختصر واضح للملاحظة.' : 'Please enter a concise observation title.',
      });
    }
    if (!locationZone.trim()) {
      missingIssues.push({
        field: isAr ? 'الموقع / المنطقة' : 'Location Zone',
        message: isAr ? 'يرجى تحديد الموقع أو المنطقة الهندسية.' : 'Please select a location zone.',
      });
    }
    if (!serialNumber.trim()) {
      missingIssues.push({
        field: isAr ? 'الرقم التسلسلي' : 'Serial Number',
        message: isAr ? 'يرجى التأكد من وجود رقم سيريال للملاحظة.' : 'Serial number is required.',
      });
    }

    if (actionKind === 'submit' || actionKind === 'publish') {
      const check = validateObservationForPublish({
        title,
        locationZone,
        disciplineId: selectedDisciplineId,
        description,
      });
      if (!check.valid && check.missingFields.includes('description')) {
        missingIssues.push({
          field: isAr ? 'الوصف الفني للملاحظة' : 'Technical Description',
          message: isAr
            ? 'النشر أو الإرسال للمراجعة يتطلب كتابة الوصف الفني الكامل للملاحظة.'
            : 'Submitting or publishing requires a technical description.',
        });
      }
      if (!check.valid && check.missingFields.includes('disciplineId')) {
        missingIssues.push({
          field: isAr ? 'البند والتخصص' : 'Discipline',
          message: isAr ? 'يرجى اختيار البند الهندسي.' : 'Please select a discipline.',
        });
      }
    }

    if (missingIssues.length > 0) {
      setValidationError(missingIssues[0].message);
      setAlertModal({
        mode: 'incomplete',
        title: isAr ? 'بيانات الملاحظة غير مكتملة' : 'Incomplete Observation Data',
        subtitle:
          actionKind === 'save'
            ? isAr
              ? 'يرجى استكمال الحقول الإلزامية قبل الحفظ'
              : 'Please complete required fields before saving'
            : isAr
              ? 'لا يمكن الإرسال أو النشر بسجل ناقص الحقول المطلوبة'
              : 'Cannot submit or publish with missing required fields',
        issues: missingIssues,
      });
      return;
    }
    setValidationError(null);

    const existingMigrated = editObservation ? migrateObservationState(editObservation) : null;
    const baseWorkState: WorkState = existingMigrated?.state?.workState || workStateFromLegacyStatus(status);
    let targetWorkState: WorkState = baseWorkState;
    if (actionKind === 'save') {
      targetWorkState = existingMigrated ? baseWorkState : 'draft';
    } else if (actionKind === 'submit') {
      targetWorkState = 'submitted';
      if (baseWorkState !== 'submitted') {
        try {
          assertTransition(baseWorkState, 'submitted');
        } catch {
          targetWorkState = 'submitted';
        }
      }
    } else if (actionKind === 'publish') {
      targetWorkState = 'published';
      if (baseWorkState !== 'published') {
        try {
          assertTransition(baseWorkState, 'published');
        } catch {
          targetWorkState = 'published';
        }
      }
    }

    const nowIso = new Date().toISOString();
    const prevRev = existingMigrated?.revision ?? 0;
    const opId = createClientOperationId(`gem-${actionKind}`);
    const baseObs: Observation = {
      id: editObservation ? editObservation.id : `obs-${createUuid()}`,
      serialNumber: serialNumber.trim(),
      disciplineId: selectedDisciplineId,
      subDiscipline: subDiscipline.trim() || undefined,
      targetModule: editObservation?.targetModule || 'snaglist',
      title: title.trim(),
      description: description.trim(),
      locationZone: locationZone.trim() || 'Piazza',
      pin: pinCoords,
      ...(gpsCoords ? { gpsCoords } : {}),
      annotationShape,
      pinCustomText: pinCustomText.trim() || undefined,
      contractor: contractor.trim() || undefined,
      assignedTo: assignedTo.trim() || undefined,
      priority,
      dueDate: dueDate || undefined,
      reviewStage: status === 'closed' ? 'closed' : reviewStage,
      status: actionKind === 'publish' && status === 'open' ? 'distributed' : status,
      photos,
      tags: tags.length > 0 ? tags : undefined,
      comments: editObservation?.comments,
      createdAt: editObservation ? editObservation.createdAt : nowIso.slice(0, 10),
      closedAt: status === 'closed' ? (closedAt || nowIso.slice(0, 10)) : undefined,
      updatedAt: nowIso,
      syncStatus: 'pending_sync',
      revision: prevRev,
      baseRevision: existingMigrated?.baseRevision ?? prevRev,
      clientOperationId: opId,
      ...(Object.keys(customFields).length > 0 ? { customFields } : {}),
      state: {
        workState: targetWorkState,
        syncState: 'queued',
        approvalState: approvalStateFromWorkState(targetWorkState, existingMigrated?.state?.approvalState),
        notificationState: existingMigrated?.state?.notificationState || 'not_sent',
        revision: prevRev,
        baseRevision: existingMigrated?.baseRevision ?? prevRev,
        clientOperationId: opId,
        localUpdatedAt: nowIso,
        serverUpdatedAt: existingMigrated?.state?.serverUpdatedAt,
      },
    };

    // Duplicate Check against existing observations
    const normalizedTitle = baseObs.title.toLowerCase().trim();
    const duplicateMatches = allObservations.filter((existing) => {
      if (existing.id === baseObs.id) return false;
      if (existing.serialNumber.toLowerCase() === baseObs.serialNumber.toLowerCase()) return true;
      const sameTitle =
        existing.title.toLowerCase().trim() === normalizedTitle &&
        existing.locationZone.toLowerCase().trim() === baseObs.locationZone.toLowerCase().trim() &&
        existing.disciplineId === baseObs.disciplineId;
      const veryClosePin =
        existing.disciplineId === baseObs.disciplineId &&
        Math.hypot((existing.pin?.x ?? 0) - baseObs.pin.x, (existing.pin?.y ?? 0) - baseObs.pin.y) < 1.2 &&
        existing.title.toLowerCase().trim() === normalizedTitle;
      return sameTitle || veryClosePin;
    });

    if (duplicateMatches.length > 0 && !editObservation) {
      setAlertModal({
        mode: 'duplicate',
        title: isAr ? 'تنبيه: ملاحظة مكررة محتملة!' : 'Warning: Potential Duplicate Observation',
        subtitle: isAr
          ? 'تم العثور على ملاحظة مسجلة مسبقاً بنفس البيانات أو الرقم'
          : 'A matching observation already exists in the register',
        issues: duplicateMatches.slice(0, 3).map((m) => ({
          field: m.serialNumber,
          message: `${m.title} (${m.locationZone})`,
        })),
        pendingObs: baseObs,
      });
      return;
    }

    commitSaveObservation(baseObs, actionKind);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleActionSave('save');
  };

  if (!isOpen) return null;

  const currentDisc = disciplines.find(d => d.id === selectedDisciplineId);
  const shapeLabel =
    annotationShape?.kind === 'rect'
      ? isAr ? 'منطقة مستطيلة / بلاطات' : 'Rectangular Area'
      : annotationShape?.kind === 'circle'
      ? isAr ? 'منطقة دائرية' : 'Circular Zone'
      : annotationShape?.kind === 'triangle'
      ? isAr ? 'مثلث تحديد' : 'Triangle Marker'
      : annotationShape?.kind === 'double_arrow'
      ? isAr ? 'سهم مزدوج الاتجاه' : 'Double Arrow'
      : annotationShape?.kind === 'textbox'
      ? isAr ? 'صندوق نص توضيحي' : 'Text Callout Box'
      : annotationShape?.kind === 'ruler'
      ? isAr ? 'مسطرة قياس' : 'Measurement Ruler'
      : annotationShape?.kind === 'line'
      ? isAr ? 'مسار خطي' : 'Linear Segment'
      : annotationShape?.kind === 'arrow'
      ? isAr ? 'سهم توجيهي' : 'Directional Arrow'
      : annotationShape?.kind === 'freehand'
      ? isAr ? 'رسم حر بالقلم' : 'Freehand Stroke'
      : annotationShape?.kind === 'cloud'
      ? isAr ? 'سحابة مراجعة' : 'Revision Cloud'
      : annotationShape?.kind === 'highlight_area'
      ? isAr ? 'منطقة مظللة' : 'Highlighted Zone'
      : annotationShape?.kind === 'water_area'
      ? isAr ? 'تجمع مياه / عزل' : 'Water Area'
      : annotationShape?.kind === 'polygon'
      ? isAr ? 'مضلع منطقة متعددة النقاط' : 'Polygon Zone'
      : '';

  const migratedHeaderState = editObservation ? migrateObservationState(editObservation) : null;
  const headerWorkMeta = getWorkStateMeta(migratedHeaderState?.state?.workState || 'draft', isAr);
  const headerSyncMeta = getSyncStateMeta(migratedHeaderState?.state?.syncState || 'local_only', isAr);

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 md:p-6 overflow-y-auto" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[92vh] flex flex-col my-auto font-sans">

          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-md flex items-center justify-center font-semibold text-white text-xs font-code shrink-0"
                style={{ backgroundColor: currentDisc?.color || '#2563EB' }}
              >
                {currentDisc?.code || 'GEM'}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                  <span>{editObservation ? (isAr ? 'تعديل بيانات الملاحظة' : 'Edit Observation') : (isAr ? 'إضافة ملاحظة جديدة على المخطط' : 'Add New Observation')}</span>
                  <span className="font-code tabular-nums text-xs px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 font-semibold">
                    {serialNumber}
                  </span>
                  <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${headerWorkMeta.toneClass}`}>
                    <ShieldCheck className="w-3 h-3" />
                    <span>{headerWorkMeta.label}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${headerSyncMeta.toneClass}`}>
                    <Cloud className="w-3 h-3" />
                    <span>{headerSyncMeta.label}</span>
                  </span>
                  <span className="text-[10px] font-code px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Rev {migratedHeaderState?.revision ?? 0}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'سجل ملاحظات المتحف المصري الكبير' : 'The Grand Egyptian Museum Punch List'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSafeClose}
              aria-label={isAr ? 'إغلاق نافذة الملاحظة' : 'Close observation modal'}
              className="min-h-10 min-w-10 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-5 flex-1 text-xs bg-white dark:bg-[#0F1623]">
            {validationError && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-3.5 py-2 rounded-md font-semibold flex items-center justify-between gap-2">
                <span>{validationError}</span>
                <button
                  type="button"
                  onClick={() => setValidationError(null)}
                  className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 1. Discipline, Sub-Discipline & Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-[#0B0F17] p-4 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? '1. البند والتخصص:' : '1. Discipline:'}</span>
                </label>
                <select
                  value={selectedDisciplineId}
                  onChange={e => handleDisciplineChange(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  {disciplines.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {isAr ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {isAr ? 'نوع البند (Sub-Discipline):' : 'Sub-Discipline:'}
                </label>
                <input
                  type="text"
                  list="gem-sub-disc-list"
                  value={subDiscipline}
                  onChange={e => setSubDiscipline(e.target.value)}
                  placeholder={isAr ? 'مثال: رخام وتريستا / ستانلس / نخيل...' : 'e.g. Marble / Stainless / Palms...'}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
                <datalist id="gem-sub-disc-list">
                  {(subDiscMap[selectedDisciplineId] || []).map(sd => (
                    <option key={sd} value={sd} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {isAr ? 'حالة الملاحظة:' : 'Observation Status:'}
                </label>
                <select
                  value={status}
                  onChange={e => handleStatusChange(e.target.value as ObservationStatus)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="open">{isAr ? 'مفتوحة (جديدة)' : 'Open (New)'}</option>
                  <option value="in_progress">{isAr ? 'قيد التنفيذ والمعالجة' : 'In Progress'}</option>
                  <option value="verified">{isAr ? 'تم التحقق والفحص' : 'Verified'}</option>
                  <option value="closed">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</option>
                  <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                  <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                </select>
              </div>

              {(subDiscMap[selectedDisciplineId] || []).length > 0 && (
                <div className="sm:col-span-3 flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'اختيار سريع لنوع البند:' : 'Quick presets:'}</span>
                  {(subDiscMap[selectedDisciplineId] || []).map(sd => (
                    <button
                      key={sd}
                      type="button"
                      onClick={() => setSubDiscipline(sd)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                        subDiscipline === sd
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sd}
                    </button>
                  ))}
                </div>
              )}

              {status === 'closed' && (
                <div className="sm:col-span-3 flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <label className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isAr ? 'تاريخ إغلاق الملاحظة:' : 'Closing Date:'}</span>
                  </label>
                  <input
                    type="date"
                    value={closedAt}
                    onChange={e => setClosedAt(e.target.value)}
                    className="bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-700 rounded-md px-3 py-1.5 text-xs font-code tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>

            {/* 2. Work Item Title + Custom Pin Label */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isAr ? '2. وصف الملاحظة / العنوان المختصر: *' : '2. Observation Description / Title: *'}
                  </label>
                  <CharacterCounter value={title} max={120} />
                </div>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={isAr ? 'مثال: رخام التيراس الخارجي، نخل بلدي، زلط بازلتي...' : 'e.g. Terrace Marble, Palm Trees, Gravel...'}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5 flex items-center gap-1">
                  <Type className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'كتابة مختصرة على الدبوس:' : 'Custom Pin Text:'}</span>
                </label>
                <input
                  type="text"
                  value={pinCustomText}
                  onChange={e => setPinCustomText(e.target.value)}
                  placeholder={isAr ? 'اختياري (مثال: A12)' : 'Optional pin label'}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* 3. Description, Location Zone & Engineering Tags */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isAr ? '3. الوصف الفني للملاحظة:' : '3. Technical Description:'}
                  </label>
                  <CharacterCounter value={description} max={2000} />
                </div>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder={isAr ? 'اكتب تفاصيل الملاحظة والخلل المطلوب إصلاحه...' : 'Describe the observation defect and required fix...'}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {isAr ? 'الموقع / المنطقة:' : 'Location / Zone:'}
                </label>
                <input
                  type="text"
                  list="gem-location-zones"
                  value={locationZone}
                  onChange={e => setLocationZone(e.target.value)}
                  placeholder={isAr ? 'مثال: Piazza أو مدخل 1' : 'e.g. Piazza or Gate 1'}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
                <datalist id="gem-location-zones">
                  {customLocations.map(loc => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 dark:bg-[#0B0F17] p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'المقاول المسؤول:' : 'Contractor:'}
                  </label>
                  <input
                    type="text"
                    list="gem-contractors-list"
                    value={contractor}
                    onChange={e => setContractor(e.target.value)}
                    placeholder={isAr ? 'اختر أو اكتب اسم المقاول' : 'Contractor name'}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                  />
                  <datalist id="gem-contractors-list">
                    {customContractors.map(c => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'تعيين إلى مهندس:' : 'Assigned To:'}
                  </label>
                  <input
                    type="text"
                    value={assignedTo}
                    onChange={e => setAssignedTo(e.target.value)}
                    placeholder={isAr ? 'اسم المهندس المتابع' : 'Assignee engineer'}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'الأولوية:' : 'Priority:'}
                  </label>
                  <select
                    value={priority}
                    onChange={e => setPriority(e.target.value as ObservationPriority)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    <option value="critical">{isAr ? 'حرجة (Critical)' : 'Critical'}</option>
                    <option value="high">{isAr ? 'عالية (High)' : 'High'}</option>
                    <option value="medium">{isAr ? 'متوسطة (Medium)' : 'Medium'}</option>
                    <option value="low">{isAr ? 'منخفضة (Low)' : 'Low'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'تاريخ الاستحقاق (SLA):' : 'Due Date:'}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-code tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? 'مرحلة المراجعة:' : 'Review Stage:'}
                  </label>
                  <select
                    value={reviewStage}
                    onChange={e => setReviewStage(e.target.value as ObservationReviewStage)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    <option value="open">{isAr ? 'مفتوحة للمقاول' : 'Open'}</option>
                    <option value="contractor_fixed">{isAr ? 'أصلحها المقاول' : 'Contractor Fixed'}</option>
                    <option value="consultant_verified">{isAr ? 'اعتمدها الاستشاري' : 'Consultant Verified'}</option>
                    <option value="closed">{isAr ? 'مغلقة نهائياً' : 'Closed'}</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-3">
                <TagInput
                  value={tags}
                  onChange={setTags}
                  label={isAr ? 'الوسوم الهندسية والتصنيفات السريعة:' : 'Engineering Tags:'}
                  suggestions={
                    isAr
                      ? ['أولوية-عاجلة', 'تسريب-مياه', 'تشطيب-رخام', 'سلامة-مهنية', 'كهرباء', 'أعمال-نجارة']
                      : ['urgent', 'water-leak', 'marble-finish', 'safety', 'electrical', 'carpentry']
                  }
                  language={language}
                />
              </div>

              {customColumns.length > 0 && (
                <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-blue-50/40 dark:bg-blue-950/15 p-3 rounded-lg border border-blue-200/80 dark:border-blue-900/50">
                  {customColumns.map((cc) => (
                    <div key={cc.id}>
                      <label className="block text-[11px] font-semibold text-blue-900 dark:text-blue-200 mb-1">
                        {isAr ? cc.labelAr : cc.labelEn}:
                      </label>
                      <input
                        type={cc.type === 'date' ? 'date' : cc.type === 'number' ? 'number' : 'text'}
                        value={customFields[cc.id] ?? cc.defaultValue ?? ''}
                        onChange={(e) =>
                          setCustomFields((prev) => ({
                            ...prev,
                            [cc.id]: e.target.value,
                          }))
                        }
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Pin Placement & High-Resolution Interactive Blueprint Picker */}
            <div className="bg-slate-50 dark:bg-[#0B0F17] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? '4. تحديد موقع الدبوس على المخطط:' : '4. Pin Coordinates on Blueprint:'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {annotationShape && annotationShape.kind !== 'pin' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 px-2 py-0.5 rounded-md">
                      <Shapes className="w-3 h-3" />
                      {shapeLabel}
                    </span>
                  )}
                  <div className="font-code text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 px-2 py-1 rounded-md border border-blue-200 dark:border-blue-800/60 tabular-nums">
                    X: {pinCoords.x}% · Y: {pinCoords.y}%
                  </div>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={isCapturingGps}
                    title={gpsCoords ? `${gpsCoords.lat}, ${gpsCoords.lng}` : (isAr ? 'التقاط إحداثيات GPS' : 'Capture GPS')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {isCapturingGps
                        ? (isAr ? 'GPS...' : 'GPS...')
                        : gpsCoords
                        ? `${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)}`
                        : (isAr ? 'التقاط GPS' : 'GPS')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={openFullPinPicker}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors shadow-2xs whitespace-nowrap shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{isAr ? 'فتح الخريطة ووضع الدبوس بدقة' : 'Open Map & Place Pin'}</span>
                  </button>
                </div>
              </div>

              <div
                onClick={handleMiniMapClick}
                className="relative w-full h-40 bg-slate-900 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 cursor-crosshair group shadow-inner"
                title={isAr ? 'انقر هنا لإسقاط سريع أو افتح الخريطة عالية الدقة للتكبير' : 'Click for quick drop or open high-res map to zoom'}
              >
                <img
                  src={blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                  alt="Blueprint Mini View"
                  className="w-full h-full object-contain select-none pointer-events-none"
                />

                {annotationShape && annotationShape.kind !== 'pin' && annotationShape.points.length >= 2 && (() => {
                  const pts = annotationShape.points;
                  const p0 = pts[0];
                  const p1 = pts[1] || pts[0];
                  const col = annotationShape.strokeColor || currentDisc?.color || '#2563eb';
                  const rx = Math.min(p0.x, p1.x);
                  const ry = Math.min(p0.y, p1.y);
                  const rw = Math.abs(p1.x - p0.x);
                  const rh = Math.abs(p1.y - p0.y);
                  const dash =
                    annotationShape.lineStyle === 'dashed'
                      ? '3 1.5'
                      : annotationShape.lineStyle === 'dotted'
                      ? '0.9 1.2'
                      : annotationShape.lineStyle === 'dash_dot'
                      ? '4 1.2 0.8 1.2'
                      : undefined;
                  return (
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                      {(annotationShape.kind === 'rect' ||
                        annotationShape.kind === 'highlight_area' ||
                        annotationShape.kind === 'water_area' ||
                        annotationShape.kind === 'hazard_zone' ||
                        annotationShape.kind === 'textbox' ||
                        annotationShape.kind === 'stamp_badge') && (
                        <rect
                          x={rx}
                          y={ry}
                          width={rw}
                          height={rh}
                          fill={annotationShape.kind === 'hazard_zone' ? '#f59e0b' : col}
                          fillOpacity="0.24"
                          stroke={col}
                          strokeWidth="1.5"
                          strokeDasharray={dash}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'cloud' && (
                        <path
                          d={buildRevisionCloudPath(rx, ry, rw, rh)}
                          fill={col}
                          fillOpacity="0.2"
                          stroke={col}
                          strokeWidth="1.5"
                          strokeDasharray={dash}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'circle' && (
                        <circle
                          cx={p0.x}
                          cy={p0.y}
                          r={Math.hypot(p1.x - p0.x, p1.y - p0.y)}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          strokeDasharray={dash}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'ellipse' && (
                        <ellipse
                          cx={(p0.x + p1.x) / 2}
                          cy={(p0.y + p1.y) / 2}
                          rx={Math.max(0.5, rw / 2)}
                          ry={Math.max(0.5, rh / 2)}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          strokeDasharray={dash}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'triangle' && (
                        <polygon
                          points={`${(p0.x + p1.x) / 2},${ry} ${rx + rw},${ry + rh} ${rx},${ry + rh}`}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'diamond' && (
                        <polygon
                          points={`${(p0.x + p1.x) / 2},${ry} ${rx + rw},${(p0.y + p1.y) / 2} ${(p0.x + p1.x) / 2},${ry + rh} ${rx},${(p0.y + p1.y) / 2}`}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'star' && (
                        <polygon
                          points={buildStarPointsString(p0, p1)}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {(annotationShape.kind === 'line' ||
                        annotationShape.kind === 'arrow' ||
                        annotationShape.kind === 'double_arrow' ||
                        annotationShape.kind === 'callout' ||
                        annotationShape.kind === 'ruler' ||
                        annotationShape.kind === 'dimension' ||
                        annotationShape.kind === 'centerline') && (
                        <line
                          x1={p0.x}
                          y1={p0.y}
                          x2={p1.x}
                          y2={p1.y}
                          stroke={col}
                          strokeWidth="2.5"
                          strokeDasharray={annotationShape.kind === 'centerline' ? '4 1.2 0.8 1.2' : dash}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'check_mark' && (
                        <polyline
                          points={`${rx + rw * 0.14},${ry + rh * 0.54} ${rx + rw * 0.42},${ry + rh * 0.82} ${rx + rw * 0.88},${ry + rh * 0.18}`}
                          fill="none"
                          stroke={col}
                          strokeWidth="2.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'cross_mark' && (
                        <g stroke={col} strokeWidth="2.5" vectorEffect="non-scaling-stroke">
                          <line x1={rx + rw * 0.18} y1={ry + rh * 0.18} x2={rx + rw * 0.82} y2={ry + rh * 0.82} />
                          <line x1={rx + rw * 0.82} y1={ry + rh * 0.18} x2={rx + rw * 0.18} y2={ry + rh * 0.82} />
                        </g>
                      )}
                      {annotationShape.kind === 'freehand' && (
                        <path
                          d={pointsToSmoothSvgPath(pts)}
                          fill="none"
                          stroke={col}
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {annotationShape.kind === 'polyline' && (
                        <polyline
                          points={pts.map(p => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke={col}
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {(annotationShape.kind === 'polygon' || annotationShape.kind === 'area_measure') && (
                        <polygon
                          points={pts.map(p => `${p.x},${p.y}`).join(' ')}
                          fill={col}
                          fillOpacity="0.22"
                          stroke={col}
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </svg>
                  );
                })()}

                <div
                  className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
                  style={{ left: `${pinCoords.x}%`, top: `${pinCoords.y}%` }}
                >
                  <div
                    className="w-5 h-5 rounded-full border-2 border-white shadow-md flex items-center justify-center text-[8px] font-bold text-white"
                    style={{ backgroundColor: currentDisc?.color || '#2563EB' }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </div>
                  <div className="w-0.5 h-2 bg-white shadow" />
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openFullPinPicker();
                  }}
                  className="absolute bottom-2 end-2 px-2.5 py-1 rounded-md bg-slate-950/85 hover:bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 border border-slate-700 transition-colors"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>{isAr ? 'تكبير ووضع الدبوس' : 'Zoom & Place'}</span>
                </button>
              </div>
            </div>

            {/* 5. Photos Section (Before / After / Re-open Closure) */}
            {(() => {
              const beforePhotos = photos.filter(p => p.stage !== 'after' && p.stage !== 'reopen');
              const afterPhotos = photos.filter(p => p.stage === 'after');
              const reopenPhotos = photos.filter(p => p.stage === 'reopen');

              const renderPhotoCard = (photo: PhotoAnnotation, stage: 'before' | 'after' | 'reopen') => (
                <div
                  key={photo.id}
                  className={`p-3 rounded-lg space-y-2 relative border ${
                    stage === 'after'
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                      : stage === 'reopen'
                      ? 'bg-orange-50/40 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/60'
                      : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="relative h-32 bg-slate-100 dark:bg-slate-950 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                    {(() => {
                      const pSrc = (photo.markedUpUrl || photo.annotatedUrl || photo.originalUrl || '').trim();
                      return pSrc ? (
                        <img
                          src={pSrc}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      );
                    })()}
                    <span
                      className={`absolute top-1.5 right-1.5 px-2 py-0.5 rounded text-[10px] font-semibold shadow-xs ${
                        stage === 'after'
                          ? 'bg-emerald-600 text-white'
                          : stage === 'reopen'
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-900 text-white'
                      }`}
                    >
                      {stage === 'after'
                        ? (isAr ? 'بعد التلافي' : 'After')
                        : stage === 'reopen'
                        ? (isAr ? 'إعادة فتح' : 'Re-open')
                        : (isAr ? 'قبل التلافي' : 'Before')}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo.id)}
                      className="absolute top-1.5 left-1.5 p-1 bg-rose-600 text-white rounded hover:bg-rose-700 shadow-xs"
                      title={isAr ? 'حذف الصورة' : 'Delete photo'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setMarkupPhoto({
                          id: photo.id,
                          url: photo.originalUrl,
                          caption: photo.caption,
                          svgAnnotations: photo.svgAnnotations,
                        })
                      }
                      className="absolute bottom-1.5 left-1.5 px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded text-[10px] flex items-center gap-1 shadow-md"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isAr ? 'أدوات التحديد والتعليم' : 'Markup Tools'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTogglePhotoStage(photo.id)}
                      className="absolute bottom-1.5 right-1.5 px-2 py-1 bg-slate-900/85 hover:bg-slate-900 text-white font-semibold rounded text-[10px] shadow-md"
                      title={isAr ? 'تبديل المرحلة (قبل / بعد / إعادة فتح)' : 'Cycle stage (Before / After / Re-open)'}
                    >
                      {stage === 'before'
                        ? (isAr ? 'تحويل لبعد' : 'To After')
                        : stage === 'after'
                        ? (isAr ? 'لإعادة فتح' : 'To Re-open')
                        : (isAr ? 'تحويل لقبل' : 'To Before')}
                    </button>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={photo.caption || ''}
                      onChange={e => handleUpdateCaption(photo.id, e.target.value)}
                      placeholder={
                        stage === 'after'
                          ? (isAr ? 'تعليق التلافي / الاستلام...' : 'Closure / rectification caption...')
                          : stage === 'reopen'
                          ? (isAr ? 'سبب إعادة فتح الملاحظة...' : 'Re-open observation caption...')
                          : (isAr ? 'اكتب تعليقاً على هذه الصورة...' : 'Enter caption for this photo...')
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              );

              return (
                <div className="space-y-4">
                  {/* 5A. Before Photos */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>
                          {isAr
                            ? `5. صور الملاحظة / قبل التلافي (Before) (${beforePhotos.length}):`
                            : `5. Observation Photos / Before (${beforePhotos.length}):`}
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        {beforePhotos.length > 0 && (
                          <button
                            type="button"
                            disabled={isAnalyzingVision}
                            onClick={async () => {
                              const firstSrc =
                                beforePhotos[0]?.markedUpUrl ||
                                beforePhotos[0]?.annotatedUrl ||
                                beforePhotos[0]?.originalUrl;
                              if (!firstSrc) return;
                              setIsAnalyzingVision(true);
                              setVisionStatusMsg(null);
                              try {
                                const resp = await authorizedFetch('/api/ai/analyze-photo', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    imageDataUrl: firstSrc,
                                    language,
                                    disciplines,
                                    zones: customLocations,
                                    subDisciplinesMap: subDiscMap,
                                  }),
                                });
                                const data = await resp.json();
                                if (!resp.ok || !data?.defect) {
                                  throw new Error(data?.message || 'Vision analysis failed');
                                }
                                const d = data.defect;
                                if (d.title) setTitle(d.title);
                                if (d.formalDescription) {
                                  const fullDesc = d.actionRequired
                                    ? `${d.formalDescription}\n${isAr ? 'الإجراء المطلوب:' : 'Required Action:'} ${d.actionRequired}`
                                    : d.formalDescription;
                                  setDescription(fullDesc);
                                }
                                if (d.disciplineId) setSelectedDisciplineId(d.disciplineId);
                                if (d.subDiscipline) setSubDiscipline(d.subDiscipline);
                                if (d.priority) setPriority(d.priority);
                                if (d.locationZone) setLocationZone(d.locationZone);
                                setVisionStatusMsg(
                                  isAr
                                    ? `✓ تم فحص الصورة وتعبئة البيانات هندسياً (${data.modelUsed || 'Vision AI'})`
                                    : `✓ Photo inspected & fields filled (${data.modelUsed || 'Vision AI'})`
                                );
                              } catch (err: any) {
                                setVisionStatusMsg(
                                  err?.message ||
                                    (isAr ? 'تعذر تحليل الصورة حالياً.' : 'Could not analyze photo right now.')
                                );
                              } finally {
                                setIsAnalyzingVision(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-2xs"
                          >
                            {isAnalyzingVision ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isAnalyzingVision
                                ? isAr ? 'جاري فحص الصورة...' : 'Inspecting...'
                                : isAr ? 'تحليل الصورة بالذكاء الاصطناعي' : 'AI Vision Inspect'}
                            </span>
                          </button>
                        )}
                        <label className="cursor-pointer px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5 transition-colors">
                          <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>{isUploadingPhotos ? (isAr ? 'جاري المعالجة...' : 'Processing...') : (isAr ? 'رفع صورة قبل التلافي' : 'Upload Before Photo')}</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={e => handleFileUpload(e, 'before')}
                            className="hidden"
                            disabled={isUploadingPhotos}
                          />
                        </label>
                      </div>
                    </div>

                    {visionStatusMsg && (
                      <div className="px-3 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-200 text-[11px] font-medium">
                        {visionStatusMsg}
                      </div>
                    )}

                    {beforePhotos.length === 0 ? (
                      <div className="p-5 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-center bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400">
                        <ImageIcon className="w-7 h-7 mx-auto text-slate-400 mb-1" />
                        <p className="text-xs font-semibold">{isAr ? 'لا توجد صور مرفقة للملاحظة بعد' : 'No before photos attached yet'}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {isAr ? 'ارفع صور الخلل قبل المعالجة واستخدم أدوات التحديد بالأسهم والدوائر' : 'Upload defect photos and mark them up with arrows and callouts'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {beforePhotos.map(photo => renderPhotoCard(photo, 'before'))}
                      </div>
                    )}
                  </div>

                  {/* 5B. After Closure Photos */}
                  <div className="space-y-2.5 bg-emerald-50/40 dark:bg-emerald-950/15 border border-emerald-200 dark:border-emerald-900/60 rounded-lg p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {isAr
                            ? `صور المعالجة والإغلاق (بعد التلافي - After) (${afterPhotos.length}):`
                            : `Rectification & Closure Photos (After) (${afterPhotos.length}):`}
                        </span>
                      </label>

                      <label className="cursor-pointer px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isUploadingPhotos ? (isAr ? 'جاري المعالجة...' : 'Processing...') : (isAr ? 'رفع صورة بعد التلافي' : 'Upload After Photo')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={e => handleFileUpload(e, 'after')}
                          className="hidden"
                          disabled={isUploadingPhotos}
                        />
                      </label>
                    </div>

                    {afterPhotos.length === 0 ? (
                      <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 bg-white dark:bg-slate-950 border border-dashed border-emerald-300 dark:border-emerald-800 rounded-md p-3 text-center">
                        {isAr
                          ? 'عند انتهاء المقاول من معالجة الملاحظة، ارفع صور الإغلاق هنا للمقارنة التلقائية (قبل وبعد التلافي).'
                          : 'Upload completion/closure photos here for automatic Before vs After comparison.'}
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {afterPhotos.map(photo => renderPhotoCard(photo, 'after'))}
                        </div>
                        {status !== 'closed' && status !== 'verified' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800 rounded-md px-3 py-2 text-[11px]">
                            <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                              {isAr ? 'تم إرفاق صور بعد التلافي — هل تريد تحديث الحالة؟' : 'After closure photos added — update status?'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStatusChange('verified')}
                                className="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                              >
                                {isAr ? 'تم التحقق والفحص' : 'Mark Verified'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange('closed')}
                                className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                              >
                                {isAr ? 'إغلاق معتمد' : 'Mark Closed'}
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* 5C. Re-open Photos */}
                  <div className="space-y-2.5 bg-orange-50/40 dark:bg-orange-950/15 border border-orange-200 dark:border-orange-900/60 rounded-lg p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-orange-900 dark:text-orange-300 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                        <span>
                          {isAr
                            ? `صور إعادة الفتح والمتابعة (Re-open) (${reopenPhotos.length}):`
                            : `Re-open Follow-up Photos (${reopenPhotos.length}):`}
                        </span>
                      </label>

                      <label className="cursor-pointer px-3 py-1.5 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isUploadingPhotos ? (isAr ? 'جاري المعالجة...' : 'Processing...') : (isAr ? 'رفع صورة إعادة فتح' : 'Upload Re-open Photo')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={e => handleFileUpload(e, 'reopen')}
                          className="hidden"
                          disabled={isUploadingPhotos}
                        />
                      </label>
                    </div>

                    {reopenPhotos.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {reopenPhotos.map(photo => renderPhotoCard(photo, 'reopen'))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          </form>

          {/* Footer */}
          <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleSafeClose}
              aria-label={isAr ? 'إلغاء وإغلاق' : 'Cancel and close'}
              className="min-h-11 px-4 py-2 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                action="save"
                isAr={isAr}
                onClick={() => handleActionSave('save')}
              >
                {editObservation
                  ? isAr ? 'حفظ محلياً (مسودة)' : 'Save Draft Locally'
                  : isAr ? 'حفظ مسودة محلياً' : 'Save Draft'}
              </ActionButton>
              <ActionButton
                action="submit"
                isAr={isAr}
                onClick={() => handleActionSave('submit')}
              />
              <ActionButton
                action="publish"
                isAr={isAr}
                requireConfirmModal
                confirmTitle={isAr ? 'نشر الملاحظة لمساحة عمل الفريق' : 'Publish Observation to Team'}
                confirmMessage={
                  isAr
                    ? 'الجمهور المستهدف: أعضاء مساحة العمل المشتركة والاستشاريون المصرّح لهم. هل تريد المتابعة؟'
                    : 'Target audience: Authorized team workspace members & consultants. Proceed?'
                }
                confirmDetails={[
                  isAr ? `السجل: ${serialNumber}` : `Record: ${serialNumber}`,
                  isAr ? `الموقع: ${locationZone || '-'}` : `Zone: ${locationZone || '-'}`,
                ]}
                onClick={() => handleActionSave('publish')}
              />
            </div>
          </div>

        </div>
      </div>

      {/* High-Resolution Interactive Blueprint Pin-Picker Modal */}
      {isPinPickerOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/95 backdrop-blur-sm flex flex-col text-white"
          dir={isAr ? 'rtl' : 'ltr'}
          onClick={e => e.stopPropagation()}
        >
          {/* Top Picker Bar */}
          <div className="px-4 py-3 border-b border-slate-800 bg-[#0F1623] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-400">
                <Crosshair className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold">
                  {isAr ? 'تحديد موقع الدبوس بدقة عالية على المخطط' : 'High-Resolution Blueprint Pin Placement'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {isAr
                    ? 'قم بالتكبير بعجلة الماوس أو الأزرار · اسحب لتحريك اللوحة · انقر لوضع الدبوس'
                    : 'Scroll or click +/- to zoom · Drag to pan · Click blueprint to drop pin'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-code text-xs px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-blue-300 tabular-nums">
                X: {pickerPin.x}% · Y: {pickerPin.y}%
              </span>
              <span className="font-code text-xs px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-300 tabular-nums">
                {Math.round(pickerZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setIsPinPickerOpen(false)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Blueprint Viewport */}
          <div
            ref={pickerViewportRef}
            className="relative flex-1 overflow-hidden bg-[#090D16] flex items-center justify-center select-none cursor-crosshair"
            onMouseDown={handlePickerMouseDown}
            onMouseMove={handlePickerMouseMove}
            onMouseUp={handlePickerMouseUp}
            onMouseLeave={() => { pickerDragRef.current.active = false; }}
          >
            <div
              className="relative inline-block"
              style={{
                transform: `translate3d(${pickerPan.x}px, ${pickerPan.y}px, 0) scale(${pickerZoom})`,
                transformOrigin: 'center',
              }}
            >
              <img
                ref={pickerImageRef}
                src={blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                alt="High-Resolution Blueprint"
                draggable={false}
                className="max-h-[76vh] max-w-[92vw] w-auto h-auto object-contain block pointer-events-none select-none rounded shadow-2xl"
              />

              {/* Faint reference dots for existing observations */}
              {allObservations.slice(0, 150).map(obs => (
                <div
                  key={obs.id}
                  style={{
                    left: `${obs.pin.x}%`,
                    top: `${obs.pin.y}%`,
                    transform: `translate(-50%, -50%) scale(${1 / pickerZoom})`,
                  }}
                  className="absolute w-2.5 h-2.5 rounded-full bg-emerald-400/75 border border-white/80 pointer-events-none"
                />
              ))}

              {/* Active Pin Being Placed */}
              <div
                style={{
                  left: `${pickerPin.x}%`,
                  top: `${pickerPin.y}%`,
                  transform: `translate(-50%, -100%) scale(${1 / pickerZoom})`,
                  transformOrigin: 'bottom center',
                }}
                className="absolute pointer-events-none z-20 flex flex-col items-center"
              >
                <span className="mb-0.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-blue-400 text-white font-code text-[10px] font-bold whitespace-nowrap shadow">
                  {serialNumber || 'NEW'}
                </span>
                <div className="relative flex items-center justify-center">
                  <span
                    className="w-7 h-7 rounded-full border-2 border-white shadow-xl flex items-center justify-center"
                    style={{ backgroundColor: currentDisc?.color || '#2563eb' }}
                  >
                    <MapPin className="w-4 h-4 text-white" />
                  </span>
                </div>
                <div className="w-0.5 h-2 bg-white shadow" />
              </div>
            </div>

            {/* Directional Fine-Tune Nudge Pad (Bottom End) */}
            <div
              className="absolute bottom-4 end-4 bg-[#0F1623]/95 border border-slate-700 rounded-xl p-2 shadow-2xl flex flex-col items-center gap-1"
              onMouseDown={e => e.stopPropagation()}
              onClick={e => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => nudgePickerPin(0, -0.25)}
                className="w-8 h-8 rounded-md bg-slate-800 hover:bg-blue-600 flex items-center justify-center"
                title={isAr ? 'تحريك لأعلى' : 'Nudge Up'}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgePickerPin(-0.25, 0)}
                  className="w-8 h-8 rounded-md bg-slate-800 hover:bg-blue-600 flex items-center justify-center"
                  title={isAr ? 'تحريك لليسار' : 'Nudge Left'}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <div className="w-8 h-8 rounded-md bg-slate-900 border border-slate-700 flex items-center justify-center text-[9px] font-code text-slate-400">
                  ±0.25
                </div>
                <button
                  type="button"
                  onClick={() => nudgePickerPin(0.25, 0)}
                  className="w-8 h-8 rounded-md bg-slate-800 hover:bg-blue-600 flex items-center justify-center"
                  title={isAr ? 'تحريك لليمين' : 'Nudge Right'}
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => nudgePickerPin(0, 0.25)}
                className="w-8 h-8 rounded-md bg-slate-800 hover:bg-blue-600 flex items-center justify-center"
                title={isAr ? 'تحريك لأسفل' : 'Nudge Down'}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom Action & Zoom Bar */}
          <div className="px-4 py-3 border-t border-slate-800 bg-[#0F1623] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPickerZoom(0.78)}
                className="px-3 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <ZoomOut className="w-4 h-4" />
                <span>{isAr ? 'تصغير' : 'Zoom Out'}</span>
              </button>
              <button
                type="button"
                onClick={() => applyPickerZoom(1.32)}
                className="px-3 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <ZoomIn className="w-4 h-4" />
                <span>{isAr ? 'تكبير' : 'Zoom In'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  pickerViewRef.current = { scale: 1, x: 0, y: 0 };
                  setPickerZoom(1);
                  setPickerPan({ x: 0, y: 0 });
                }}
                className="px-3 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>100%</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPinPickerOpen(false)}
                className="px-4 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinCoords({ x: pickerPin.x, y: pickerPin.y });
                  setIsPinPickerOpen(false);
                }}
                className="px-5 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md"
              >
                <Check className="w-4 h-4" />
                <span>{isAr ? 'تثبيت موقع الدبوس' : 'Confirm Pin Location'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {markupPhoto && (
        <ImageMarkupModal
          isOpen={Boolean(markupPhoto)}
          onClose={() => setMarkupPhoto(null)}
          imageUrl={markupPhoto.url}
          photoId={markupPhoto.id}
          initialCaption={markupPhoto.caption}
          initialSvgAnnotations={markupPhoto.svgAnnotations}
          onSave={handleSaveMarkup}
        />
      )}

      {alertModal && (
        <ValidationAlertModal
          isOpen={Boolean(alertModal)}
          mode={alertModal.mode}
          title={alertModal.title}
          subtitle={alertModal.subtitle}
          issues={alertModal.issues}
          onClose={() => setAlertModal(null)}
          onProceedAnyway={
            alertModal.mode === 'duplicate' && alertModal.pendingObs
              ? () => commitSaveObservation(alertModal.pendingObs!)
              : undefined
          }
          proceedLabel={isAr ? 'حفظ على أي حال' : 'Save Anyway'}
          closeLabel={isAr ? 'مراجعة البيانات' : 'Review Data'}
        />
      )}
    </>
  );
};
