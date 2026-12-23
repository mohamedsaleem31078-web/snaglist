import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  MapPin, Search, Eye, Download, Printer,
  Maximize2, Minimize2, Edit, Trash2, Camera,
  EyeOff, ArrowRight, ZoomIn, ZoomOut, RotateCcw,
  Square, Circle, Minus, Pentagon, Check, X, Type,
  Shapes, ChevronDown, Droplets, Highlighter, Cloud,
  Plus, PenTool, MoveUpRight, FileDown, Sparkles, AlertTriangle,
  Eraser, Undo2, FileSpreadsheet, FileText, Triangle, ArrowLeftRight, Ruler, Star, Settings,
  Hand, MousePointer, Layers, Upload, Lock, Unlock, Grid, MessageSquare,  Hexagon, Crosshair, Diamond, Spline, CheckCircle2, XCircle, ShieldAlert, Stamp, MinusCircle,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { pointsToSmoothSvgPath, computeCursorCenteredZoom, buildStarPointsString } from '../utils/cadGeometry';
import {
  AnnotationShapeType,
  Discipline,
  Observation,
  ObservationStatus,
  PinAnnotationShape,
  PinLabelType,
  PinShapeType,
  ProjectMetadata,
} from '../types';
import {
  getStatusLabel,
  exportPlanWithPins,
  exportPlanToPdf,
  buildAnnotatedPlanCanvas,
  buildRevisionCloudPath,
  computeBlueprintWidthMeters,
  computeCalibratedDistanceLabel,
  computeCalibratedAreaLabel,
} from '../utils/helpers';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { computeObservationSla, isObservationOverdue } from '../utils/slaTracker';
import { filterObservations } from '../utils/observationFilters';
export { pointsToSmoothSvgPath };

export type PlanDrawTarget = 'new_obs' | 'attach_selected' | 'free_sketch';
export type PlanToolMode = AnnotationShapeType | 'eraser' | 'calibrate_ruler' | 'select' | null;

interface InteractivePlanViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  focusedObservationId?: string | null;
  onClearFocusedObservation?: () => void;
  onAddObservationAtCoords: (coords: { x: number; y: number }, shape?: PinAnnotationShape) => void;
  onOpenNewObservation: () => void;
  onSelectObservation: (obs: Observation) => void;
  onEditObservation: (obs: Observation) => void;
  onUpdateObservation?: (obs: Observation) => void;
  onDeleteObservation: (obsId: string) => void;
  onQuickStatusChange: (obsId: string, newStatus: ObservationStatus) => void;
  onOpenPrintModal: () => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
  initialPinStyle?: { shape: PinShapeType; size: 'micro' | 'small' | 'normal' | 'large'; labelType: PinLabelType };
  onPinStyleChange?: (style: { shape?: PinShapeType; size?: 'micro' | 'small' | 'normal' | 'large'; labelType?: PinLabelType }) => void;
  blueprintWidthMeters?: number;
  onCalibrateScale?: (widthMeters: number | undefined) => void;
  onUpdateBlueprintUrl?: (dataUrl: string, drawingTitle?: string, drawingNumber?: string) => void;
}

const QUICK_SWATCHES = [
  '#2563eb',
  '#dc2626',
  '#f59e0b',
  '#0284c7',
  '#059669',
  '#7c3aed',
  '#ec4899',
  '#ffffff',
  '#0f172a',
];

export const InteractivePlanView: React.FC<InteractivePlanViewProps> = ({
  project,
  observations,
  disciplines,
  focusedObservationId,
  onClearFocusedObservation,
  onAddObservationAtCoords,
  onSelectObservation,
  onEditObservation,
  onUpdateObservation,
  onDeleteObservation,
  onQuickStatusChange,
  onOpenPrintModal,
  onBack,
  language = 'ar',
  initialPinStyle,
  onPinStyleChange,
  blueprintWidthMeters,
  onCalibrateScale,
  onUpdateBlueprintUrl,
}) => {
  const isAr = language === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const blueprintUploadRef = useRef<HTMLInputElement | null>(null);

  // Pan & Ultra-Precision Cursor-Centered Zoom states (up to 24x / 2400%)
  const [scale, setScale] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const viewRef = useRef<{ scale: number; x: number; y: number }>({ scale: 1, x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const spaceHeldRef = useRef<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number } | null>(null);
  const aspectRatio = naturalDims && naturalDims.h > 0 ? naturalDims.w / naturalDims.h : 1.414;

  // CAD Workspace Tools & Draw Target States
  const [drawMode, setDrawMode] = useState<PlanToolMode>(null);
  const [drawTarget, setDrawTarget] = useState<PlanDrawTarget>('new_obs');
  const [stickyTool, setStickyTool] = useState<boolean>(false);
  const [showStyleBar, setShowStyleBar] = useState<boolean>(false);
  const [showLayersDrawer, setShowLayersDrawer] = useState<boolean>(false);

  // Layer visibility toggles
  const [layerPins, setLayerPins] = useState<boolean>(true);
  const [layerShapes, setLayerShapes] = useState<boolean>(true);
  const [layerSketch, setLayerSketch] = useState<boolean>(true);
  const [layerGrid, setLayerGrid] = useState<boolean>(false);

  // Persistent Direct Blueprint Sketch Layer (per drawingNumber)
  const sketchStorageKey = useMemo(
    () => `gem_plan_sketch_markups_${(project.drawingNumber || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    [project.drawingNumber]
  );

  const [sketchMarkups, setSketchMarkups] = useState<PinAnnotationShape[]>(() => {
    try {
      const raw = localStorage.getItem(
        `gem_plan_sketch_markups_${(project.drawingNumber || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`
      );
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return [];
  });
  const [sketchUndoStack, setSketchUndoStack] = useState<PinAnnotationShape[][]>([]);
  const [selectedSketchId, setSelectedSketchId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(sketchStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        setSketchMarkups(Array.isArray(parsed) ? parsed : []);
      } else {
        setSketchMarkups([]);
      }
      setSelectedSketchId(null);
      setSketchUndoStack([]);
    } catch {
      setSketchMarkups([]);
    }
  }, [sketchStorageKey]);

  const persistSketches = useCallback(
    (next: PinAnnotationShape[], pushUndo = false) => {
      if (pushUndo) {
        setSketchUndoStack(prev => [sketchMarkups, ...prev.slice(0, 19)]);
      }
      setSketchMarkups(next);
      try {
        localStorage.setItem(sketchStorageKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    },
    [sketchMarkups, sketchStorageKey]
  );

  // Scale Calibration
  const [calibrationDraft, setCalibrationDraft] = useState<{
    p0: { x: number; y: number };
    p1: { x: number; y: number };
  } | null>(null);
  const [calibrationMetersInput, setCalibrationMetersInput] = useState<string>('10');
  const [calibrationError, setCalibrationError] = useState<string | null>(null);

  // Dropdown refs
  const [showToolsMenu, setShowToolsMenu] = useState<boolean>(false);
  const [showFilterMenu, setShowFilterMenu] = useState<boolean>(false);
  const [showViewMenu, setShowViewMenu] = useState<boolean>(false);
  const [showSaveMenu, setShowSaveMenu] = useState<boolean>(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const saveMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(toolsMenuRef, showToolsMenu, () => setShowToolsMenu(false), 'plan-tools');
  useClickOutside(filterMenuRef, showFilterMenu, () => setShowFilterMenu(false), 'plan-filter');
  useClickOutside(viewMenuRef, showViewMenu, () => setShowViewMenu(false), 'plan-view');
  useClickOutside(saveMenuRef, showSaveMenu, () => setShowSaveMenu(false), 'plan-save');

  // Drawing Styles
  const [drawColor, setDrawColor] = useState<string>('#2563eb');
  const [drawFillColor, setDrawFillColor] = useState<string>('#2563eb');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(2.5);
  const [drawFillOpacity, setDrawFillOpacity] = useState<number>(0.24);
  const [drawStrokeOpacity, setDrawStrokeOpacity] = useState<number>(1);
  const [drawLineStyle, setDrawLineStyle] = useState<'solid' | 'dashed' | 'dotted' | 'dash_dot'>('solid');
  const [drawHatch, setDrawHatch] = useState<'none' | 'diagonal' | 'cross' | 'dots'>('none');
  const [drawGlow, setDrawGlow] = useState<boolean>(false);
  const [drawTextSize, setDrawTextSize] = useState<number>(2.2);
  const [pendingTextLabel, setPendingTextLabel] = useState<string>('');
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [cursorImgPt, setCursorImgPt] = useState<{ x: number; y: number } | null>(null);
  const [isDrawingDrag, setIsDrawingDrag] = useState<boolean>(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [confirmDeletePin, setConfirmDeletePin] = useState<boolean>(false);
  const [planUndoStack, setPlanUndoStack] = useState<Observation[]>([]);

  // Interactive Move & Resize/Vertex drag state for shapes + Direct Pin dragging
  const [activeShapeEdit, setActiveShapeEdit] = useState<{
    targetType: 'obs_shape' | 'obs_extra' | 'sketch';
    obsId?: string;
    extraIndex?: number;
    sketchId?: string;
    mode: 'move' | 'vertex';
    vertexIndex?: number;
    startPt: { x: number; y: number };
    origPoints: { x: number; y: number }[];
    origPin?: { x: number; y: number };
  } | null>(null);
  const [liveShapeDrag, setLiveShapeDrag] = useState<{
    targetType: 'obs_shape' | 'obs_extra' | 'sketch';
    obsId?: string;
    extraIndex?: number;
    sketchId?: string;
    points: { x: number; y: number }[];
    pin?: { x: number; y: number };
  } | null>(null);

  const [draggingPinState, setDraggingPinState] = useState<{
    obsId: string;
    pin: { x: number; y: number };
  } | null>(null);

  // Filters
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pin customization controls
  const [pinShape, setPinShape] = useState<PinShapeType>(initialPinStyle?.shape || 'needle_dot');
  const [pinSize, setPinSize] = useState<'micro' | 'small' | 'normal' | 'large'>(initialPinStyle?.size || 'micro');
  const [pinLabelType, setPinLabelType] = useState<PinLabelType>(initialPinStyle?.labelType || 'serial');
  const [alwaysShowLabels, setAlwaysShowLabels] = useState<boolean>(false);
  const [labelFontScale, setLabelFontScale] = useState<'xs' | 'sm' | 'md'>('xs');
  const [ghostMode, setGhostMode] = useState<boolean>(false);

  // Selected Pin Popup + Hover Inspection Card + inline custom pin label editing
  const [selectedPinObs, setSelectedPinObs] = useState<Observation | null>(null);
  const [hoveredPin, setHoveredPin] = useState<{ obs: Observation; clientX: number; clientY: number } | null>(null);
  const [inlineCustomText, setInlineCustomText] = useState<string>('');
  const [inlineShapeText, setInlineShapeText] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const el = canvasViewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setViewportDims({ w, h });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen, showLayersDrawer]);

  const fittedImgStyle = useMemo(() => {
    if (!naturalDims || !viewportDims || naturalDims.w <= 0 || naturalDims.h <= 0) return undefined;
    const maxW = viewportDims.w * 0.96;
    const maxH = viewportDims.h * 0.94;
    const fit = Math.min(maxW / naturalDims.w, maxH / naturalDims.h);
    return {
      width: `${Math.max(120, Math.floor(naturalDims.w * fit))}px`,
      height: `${Math.max(120, Math.floor(naturalDims.h * fit))}px`,
    };
  }, [naturalDims, viewportDims]);

  const discMap = useMemo(() => new Map(disciplines.map(d => [d.id, d])), [disciplines]);

  const [showPinPopover, setShowPinPopover] = useState(true);

  const filteredObservations = useMemo(() => {
    return filterObservations(observations, {
      disciplineId: filterDiscipline,
      status: filterStatus,
      searchQuery,
    });
  }, [observations, filterDiscipline, filterStatus, searchQuery]);

  // Keep selectedPinObs synced when parent updates observations
  useEffect(() => {
    if (!selectedPinObs) return;
    const latest = observations.find(o => o.id === selectedPinObs.id);
    if (latest && latest !== selectedPinObs) {
      setSelectedPinObs(latest);
    }
  }, [observations, selectedPinObs]);

  const showTempNotice = useCallback((msg: string) => {
    setPlanNotice(msg);
    setTimeout(() => setPlanNotice(prev => (prev === msg ? null : prev)), 3000);
  }, []);

  // Compute blueprint percentage coordinates cleanly from mouse event (3-decimal millimeter precision)
  const getImgCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const img = imageRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const xPercent = ((clientX - rect.left) / rect.width) * 100;
    const yPercent = ((clientY - rect.top) / rect.height) * 100;
    return {
      x: Math.round(Math.max(0, Math.min(100, xPercent)) * 1000) / 1000,
      y: Math.round(Math.max(0, Math.min(100, yPercent)) * 1000) / 1000,
    };
  };

  // Cursor-centered & Viewport-centered Zoom Math (up to 24x / 2400% in ALL directions)
  const applyZoom = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const vp = canvasViewportRef.current;
    let pointerOffset: { dx: number; dy: number } | undefined;
    if (vp && clientX !== undefined && clientY !== undefined) {
      const rect = vp.getBoundingClientRect();
      pointerOffset = {
        dx: clientX - (rect.left + rect.width / 2),
        dy: clientY - (rect.top + rect.height / 2),
      };
    }
    const next = computeCursorCenteredZoom(viewRef.current, factor, pointerOffset, 0.45, 24);
    if (next === viewRef.current) return;
    viewRef.current = next;
    setScale(next.scale);
    setPosition({ x: next.x, y: next.y });
  }, []);

  useEffect(() => {
    const vp = canvasViewportRef.current;
    if (!vp) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // Support trackpad pinch / wheel smoothly in any direction
      const step = Math.abs(e.deltaY) < 40 ? 1.1 : 1.18;
      const factor = e.deltaY < 0 ? step : 1 / step;
      applyZoom(factor, e.clientX, e.clientY);
    };
    vp.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onNativeWheel);
  }, [applyZoom]);

  const handleZoomStep = (mult: number) => applyZoom(mult);

  const handleResetView = () => {
    viewRef.current = { scale: 1, x: 0, y: 0 };
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  const flyToObservation = useCallback(
    (obs: Observation) => {
      setConfirmDeletePin(false);
      setSelectedPinObs(obs);
      setShowPinPopover(true);
      setSelectedSketchId(null);
      setInlineCustomText(obs.pinCustomText || '');
      setInlineShapeText(obs.annotationShape?.textContent || obs.annotationShape?.text || '');

      const targetScale = Math.max(viewRef.current.scale, 2.5);
      const img = imageRef.current;
      if (img && viewportDims) {
        const baseW = parseFloat(fittedImgStyle?.width || '') || img.offsetWidth || viewportDims.w * 0.8;
        const baseH = parseFloat(fittedImgStyle?.height || '') || img.offsetHeight || viewportDims.h * 0.8;
        const offsetXFromCenter = ((obs.pin.x - 50) / 100) * baseW;
        const offsetYFromCenter = ((obs.pin.y - 50) / 100) * baseH;
        const nextPos = {
          x: -offsetXFromCenter * targetScale,
          y: -offsetYFromCenter * targetScale,
        };
        viewRef.current = { scale: targetScale, x: nextPos.x, y: nextPos.y };
        setScale(targetScale);
        setPosition(nextPos);
      }
    },
    [fittedImgStyle, viewportDims]
  );

  const setZoomPreset = useCallback((nextScale: number) => {
    const clamped = Math.max(0.45, Math.min(24, nextScale));
    if (clamped === 1) {
      viewRef.current = { scale: 1, x: 0, y: 0 };
      setScale(1);
      setPosition({ x: 0, y: 0 });
      return;
    }
    const ratio = clamped / Math.max(viewRef.current.scale, 0.1);
    const nextPos = {
      x: viewRef.current.x * ratio,
      y: viewRef.current.y * ratio,
    };
    viewRef.current = { scale: clamped, x: nextPos.x, y: nextPos.y };
    setScale(clamped);
    setPosition(nextPos);
  }, []);

  const stepPinFocus = useCallback(
    (direction: -1 | 1) => {
      if (filteredObservations.length === 0) return;
      const curIdx = selectedPinObs
        ? filteredObservations.findIndex((o) => o.id === selectedPinObs.id)
        : -1;
      const nextIdx =
        curIdx < 0
          ? direction > 0
            ? 0
            : filteredObservations.length - 1
          : (curIdx + direction + filteredObservations.length) % filteredObservations.length;
      const target = filteredObservations[nextIdx];
      if (target) flyToObservation(target);
    },
    [filteredObservations, flyToObservation, selectedPinObs]
  );

  useEffect(() => {
    if (!focusedObservationId) return;
    const target = observations.find((o) => o.id === focusedObservationId);
    if (!target) return;
    setFilterDiscipline('all');
    setFilterStatus('all');
    setSearchQuery('');
    const timer = window.setTimeout(() => {
      flyToObservation(target);
      onClearFocusedObservation?.();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusedObservationId, observations, flyToObservation, onClearFocusedObservation]);

  type DragShapeTool =
    | 'rect'
    | 'circle'
    | 'ellipse'
    | 'diamond'
    | 'star'
    | 'line'
    | 'arrow'
    | 'double_arrow'
    | 'callout'
    | 'triangle'
    | 'ruler'
    | 'dimension'
    | 'centerline'
    | 'calibrate_ruler'
    | 'textbox'
    | 'freehand'
    | 'cloud'
    | 'highlight_area'
    | 'water_area'
    | 'check_mark'
    | 'cross_mark'
    | 'hazard_zone'
    | 'stamp_badge';

  const isDragShapeMode = (m: PlanToolMode): m is DragShapeTool =>
    m === 'rect' ||
    m === 'circle' ||
    m === 'ellipse' ||
    m === 'diamond' ||
    m === 'star' ||
    m === 'line' ||
    m === 'arrow' ||
    m === 'double_arrow' ||
    m === 'callout' ||
    m === 'triangle' ||
    m === 'ruler' ||
    m === 'dimension' ||
    m === 'centerline' ||
    m === 'calibrate_ruler' ||
    m === 'textbox' ||
    m === 'freehand' ||
    m === 'cloud' ||
    m === 'highlight_area' ||
    m === 'water_area' ||
    m === 'check_mark' ||
    m === 'cross_mark' ||
    m === 'hazard_zone' ||
    m === 'stamp_badge';

  const startToolMode = useCallback((mode: PlanToolMode) => {
    setDraftPoints([]);
    setIsDrawingDrag(false);
    setActiveShapeEdit(null);
    setLiveShapeDrag(null);
    setDraggingPinState(null);
    setConfirmDeletePin(false);
    setShowToolsMenu(false);
    setShowViewMenu(false);
    setShowSaveMenu(false);

    if (mode === 'highlight_area') {
      setDrawColor('#eab308');
      setDrawFillColor('#eab308');
      setDrawFillOpacity(0.32);
    } else if (mode === 'water_area') {
      setDrawColor('#0284c7');
      setDrawFillColor('#0284c7');
      setDrawHatch('cross');
      setDrawFillOpacity(0.38);
    } else if (mode === 'textbox') {
      setDrawColor('#0f2237');
      setDrawFillColor('#ffffff');
      setDrawFillOpacity(0.92);
    } else if (mode === 'callout') {
      setDrawColor('#dc2626');
      setDrawFillColor('#0f172a');
    } else if (mode === 'area_measure') {
      setDrawColor('#059669');
      setDrawFillColor('#10b981');
      setDrawFillOpacity(0.22);
    } else if (mode === 'hazard_zone') {
      setDrawColor('#f59e0b');
      setDrawFillColor('#f59e0b');
      setDrawHatch('diagonal');
      setDrawFillOpacity(0.32);
    } else if (mode === 'check_mark') {
      setDrawColor('#059669');
      setDrawFillColor('#059669');
    } else if (mode === 'cross_mark') {
      setDrawColor('#dc2626');
      setDrawFillColor('#dc2626');
    } else if (mode === 'centerline') {
      setDrawColor('#0284c7');
      setDrawLineStyle('dash_dot');
    } else if (mode === 'dimension') {
      setDrawColor('#2563eb');
      setDrawFillColor('#0f172a');
    } else if (mode === 'stamp_badge') {
      setDrawColor('#7c3aed');
      setDrawFillColor('#7c3aed');
      setDrawFillOpacity(0.92);
    }

    if (mode === null) {
      setDrawMode(null);
    } else {
      setDrawMode(prev => (prev === mode ? null : mode));
    }
  }, []);

  const handlePlanUndo = useCallback(() => {
    if (sketchUndoStack.length > 0 && (drawTarget === 'free_sketch' || planUndoStack.length === 0)) {
      const prevSketches = sketchUndoStack[0];
      setSketchUndoStack(s => s.slice(1));
      persistSketches(prevSketches, false);
      showTempNotice(isAr ? 'تم التراجع عن آخر رسم حر على المخطط' : 'Undid blueprint sketch edit');
      return;
    }
    const last = planUndoStack[0];
    if (!last || !onUpdateObservation) return;
    onUpdateObservation(last);
    setPlanUndoStack(prev => prev.slice(1));
    showTempNotice(isAr ? `تم التراجع واستعادة ${last.serialNumber}` : `Restored ${last.serialNumber}`);
  }, [drawTarget, isAr, onUpdateObservation, persistSketches, planUndoStack, showTempNotice, sketchUndoStack]);

  // Keyboard shortcuts for pro CAD workflow (+ Spacebar temporary pan)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        spaceHeldRef.current = true;
        return;
      }
      if (e.key === 'Escape') {
        setDrawMode(null);
        setDraftPoints([]);
        setIsDrawingDrag(false);
        setActiveShapeEdit(null);
        setLiveShapeDrag(null);
        setShowToolsMenu(false);
        setShowViewMenu(false);
        setShowSaveMenu(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handlePlanUndo();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'v' || k === '1') startToolMode(null);
      else if (k === 's') startToolMode('select');
      else if (k === 'p') startToolMode('pin');
      else if (k === 'c') startToolMode('cloud');
      else if (k === 'a') startToolMode('arrow');
      else if (k === 'r') startToolMode('rect');
      else if (k === 'm') startToolMode('area_measure');
      else if (k === 'g') setLayerGrid(g => !g);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handlePlanUndo, startToolMode]);

  // Commit finished drawn shape to the active drawTarget
  const commitCompletedShape = useCallback(
    (anchor: { x: number; y: number }, shape: PinAnnotationShape) => {
      const finalizedShape: PinAnnotationShape = {
        ...shape,
        id: shape.id || `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };

      if (drawTarget === 'free_sketch' && finalizedShape.kind !== 'pin') {
        persistSketches([...sketchMarkups, finalizedShape], true);
        setSelectedSketchId(finalizedShape.id || null);
        if (!stickyTool) setDrawMode(null);
        showTempNotice(isAr ? 'تم حفظ الرسم/التلوين مباشرة على المخطط' : 'Added direct sketch to blueprint');
        return;
      }

      if (drawTarget === 'attach_selected' && finalizedShape.kind !== 'pin') {
        if (selectedPinObs && onUpdateObservation) {
          setPlanUndoStack(prev => [selectedPinObs, ...prev.slice(0, 14)]);
          const nextExtra = [...(selectedPinObs.extraShapes || []), finalizedShape];
          const updated: Observation = {
            ...selectedPinObs,
            extraShapes: nextExtra,
            updatedAt: new Date().toISOString(),
          };
          onUpdateObservation(updated);
          setSelectedPinObs(updated);
          if (!stickyTool) setDrawMode(null);
          showTempNotice(
            isAr
              ? `تم إرفاق الشكل بالملاحظة ${selectedPinObs.serialNumber} (${nextExtra.length + 1} أشكال)`
              : `Attached shape to ${selectedPinObs.serialNumber}`
          );
          return;
        }
        showTempNotice(
          isAr
            ? 'لم يتم تحديد ملاحظة — تم فتح نافذة إنشاء ملاحظة جديدة للشكل'
            : 'No snag selected — creating new observation for shape'
        );
      }

      if (!stickyTool) setDrawMode(null);
      onAddObservationAtCoords(anchor, finalizedShape);
    },
    [
      drawTarget,
      isAr,
      onAddObservationAtCoords,
      onUpdateObservation,
      persistSketches,
      selectedPinObs,
      showTempNotice,
      sketchMarkups,
      stickyTool,
    ]
  );

  const handleEraseTarget = (obs: Observation, extraIndex?: number) => {
    setPlanUndoStack(prev => [obs, ...prev.slice(0, 14)]);
    if (extraIndex !== undefined && onUpdateObservation) {
      const nextExtras = (obs.extraShapes || []).filter((_, i) => i !== extraIndex);
      onUpdateObservation({
        ...obs,
        extraShapes: nextExtras.length > 0 ? nextExtras : undefined,
        updatedAt: new Date().toISOString(),
      });
      showTempNotice(isAr ? `تم حذف الشكل المرفق من ${obs.serialNumber}` : `Removed attached shape from ${obs.serialNumber}`);
      return;
    }
    if (obs.annotationShape && obs.annotationShape.kind !== 'pin' && onUpdateObservation) {
      onUpdateObservation({ ...obs, annotationShape: undefined, updatedAt: new Date().toISOString() });
      showTempNotice(isAr ? `تم مسح الشكل الهندسي عن ${obs.serialNumber}` : `Cleared shape from ${obs.serialNumber}`);
    } else {
      onDeleteObservation(obs.id);
      showTempNotice(isAr ? `تم نقل ${obs.serialNumber} إلى سلة المحذوفات` : `Removed ${obs.serialNumber}`);
    }
  };

  const handleEraseSketch = (sketchId: string) => {
    persistSketches(
      sketchMarkups.filter(s => s.id !== sketchId),
      true
    );
    if (selectedSketchId === sketchId) setSelectedSketchId(null);
    showTempNotice(isAr ? 'تم مسح عنصر الرسم المباشر (يمكن التراجع)' : 'Erased sketch shape');
  };

  const finishMultiPointShape = () => {
    const minPts = drawMode === 'polyline' ? 2 : 3;
    if (draftPoints.length < minPts || (drawMode !== 'polygon' && drawMode !== 'area_measure' && drawMode !== 'polyline')) return;
    const avgX = draftPoints.reduce((s, p) => s + p.x, 0) / draftPoints.length;
    const avgY = draftPoints.reduce((s, p) => s + p.y, 0) / draftPoints.length;
    const anchor = { x: Math.round(avgX * 100) / 100, y: Math.round(avgY * 100) / 100 };
    const areaText =
      drawMode === 'area_measure'
        ? computeCalibratedAreaLabel(draftPoints, blueprintWidthMeters, aspectRatio, isAr)
        : undefined;
    const shape: PinAnnotationShape = {
      kind: drawMode,
      points: draftPoints,
      strokeColor: drawColor,
      fillColor: drawFillColor,
      strokeWidth: drawStrokeWidth,
      fillOpacity: drawFillOpacity,
      strokeOpacity: drawStrokeOpacity,
      lineStyle: drawLineStyle,
      hatch: drawHatch,
      hasGlow: drawGlow,
      textContent: areaText,
    };
    setDraftPoints([]);
    commitCompletedShape(anchor, shape);
  };

  // Mouse handlers on canvas (Drawing, Select/Drag Pins & Shapes, Vertex Resize, and Pan in any direction)
  const handleMouseDown = (e: React.MouseEvent) => {
    // Allow pan via middle-mouse button or Space+drag regardless of active tool
    if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
      e.preventDefault();
      setIsDragging(true);
      setDragStart({ x: e.clientX - viewRef.current.x, y: e.clientY - viewRef.current.y });
      return;
    }
    if (e.button !== 0) return;

    if (isDragShapeMode(drawMode)) {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      e.stopPropagation();
      setIsDrawingDrag(true);
      setDraftPoints(drawMode === 'freehand' ? [pt] : [pt, pt]);
      return;
    }

    if (drawMode === 'pin' || drawMode === 'polygon' || drawMode === 'polyline' || drawMode === 'area_measure' || drawMode === 'text' || drawMode === 'eraser') {
      return;
    }

    // In Select mode or Pan mode clicking empty canvas pans smoothly
    setIsDragging(true);
    setDragStart({ x: e.clientX - viewRef.current.x, y: e.clientY - viewRef.current.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const imgPt = getImgCoords(e.clientX, e.clientY);
    if (imgPt) setCursorImgPt(imgPt);

    if (draggingPinState) {
      if (!imgPt) return;
      setDraggingPinState({ obsId: draggingPinState.obsId, pin: imgPt });
      return;
    }

    if (activeShapeEdit) {
      if (!imgPt) return;
      const dx = imgPt.x - activeShapeEdit.startPt.x;
      const dy = imgPt.y - activeShapeEdit.startPt.y;
      const clampCoord = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 1000) / 1000;

      if (activeShapeEdit.mode === 'move') {
        const nextPts = activeShapeEdit.origPoints.map(p => ({ x: clampCoord(p.x + dx), y: clampCoord(p.y + dy) }));
        const nextPin = activeShapeEdit.origPin
          ? { x: clampCoord(activeShapeEdit.origPin.x + dx), y: clampCoord(activeShapeEdit.origPin.y + dy) }
          : undefined;
        setLiveShapeDrag({
          targetType: activeShapeEdit.targetType,
          obsId: activeShapeEdit.obsId,
          extraIndex: activeShapeEdit.extraIndex,
          sketchId: activeShapeEdit.sketchId,
          points: nextPts,
          pin: nextPin,
        });
      } else if (activeShapeEdit.mode === 'vertex' && activeShapeEdit.vertexIndex !== undefined) {
        const vIdx = activeShapeEdit.vertexIndex;
        const nextPts = activeShapeEdit.origPoints.map((p, idx) =>
          idx === vIdx ? { x: clampCoord(imgPt.x), y: clampCoord(imgPt.y) } : p
        );
        const avgX = nextPts.reduce((s, p) => s + p.x, 0) / nextPts.length;
        const avgY = nextPts.reduce((s, p) => s + p.y, 0) / nextPts.length;
        setLiveShapeDrag({
          targetType: activeShapeEdit.targetType,
          obsId: activeShapeEdit.obsId,
          extraIndex: activeShapeEdit.extraIndex,
          sketchId: activeShapeEdit.sketchId,
          points: nextPts,
          pin: activeShapeEdit.origPin ? { x: clampCoord(avgX), y: clampCoord(avgY) } : undefined,
        });
      }
      return;
    }

    if (isDrawingDrag && isDragShapeMode(drawMode)) {
      if (!imgPt) return;
      if (drawMode === 'freehand') {
        setDraftPoints(prev => {
          const last = prev[prev.length - 1];
          if (last && Math.hypot(imgPt.x - last.x, imgPt.y - last.y) < 0.25) return prev;
          return [...prev, imgPt];
        });
      } else if (draftPoints.length >= 1) {
        setDraftPoints([draftPoints[0], imgPt]);
      }
      return;
    }

    if (!isDragging) return;
    const nextPos = {
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    };
    viewRef.current = { ...viewRef.current, x: nextPos.x, y: nextPos.y };
    setPosition(nextPos);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (draggingPinState) {
      const targetObs = observations.find(o => o.id === draggingPinState.obsId);
      const finalPin = draggingPinState.pin;
      setDraggingPinState(null);
      if (targetObs && onUpdateObservation && (Math.abs(targetObs.pin.x - finalPin.x) > 0.05 || Math.abs(targetObs.pin.y - finalPin.y) > 0.05)) {
        const updated: Observation = { ...targetObs, pin: finalPin, updatedAt: new Date().toISOString() };
        onUpdateObservation(updated);
        setSelectedPinObs(updated);
        showTempNotice(isAr ? `تم تحريك موقع الدبوس ${targetObs.serialNumber}` : `Moved pin ${targetObs.serialNumber}`);
      }
      return;
    }

    if (activeShapeEdit) {
      const dragged = liveShapeDrag;
      const editMeta = activeShapeEdit;
      setActiveShapeEdit(null);
      setLiveShapeDrag(null);
      if (dragged) {
        if (editMeta.targetType === 'sketch' && editMeta.sketchId) {
          persistSketches(
            sketchMarkups.map(s =>
              s.id === editMeta.sketchId
                ? {
                    ...s,
                    points: dragged.points,
                    ...(s.kind === 'area_measure'
                      ? { textContent: computeCalibratedAreaLabel(dragged.points, blueprintWidthMeters, aspectRatio, isAr) }
                      : s.kind === 'ruler' && dragged.points.length >= 2
                      ? { textContent: computeCalibratedDistanceLabel(dragged.points[0], dragged.points[1], blueprintWidthMeters, aspectRatio, isAr) }
                      : {}),
                  }
                : s
            ),
            true
          );
        } else if (editMeta.obsId && onUpdateObservation) {
          const targetObs = observations.find(o => o.id === editMeta.obsId);
          if (targetObs) {
            if (editMeta.targetType === 'obs_shape' && targetObs.annotationShape) {
              const updatedShape: PinAnnotationShape = {
                ...targetObs.annotationShape,
                points: dragged.points,
                ...(targetObs.annotationShape.kind === 'area_measure'
                  ? { textContent: computeCalibratedAreaLabel(dragged.points, blueprintWidthMeters, aspectRatio, isAr) }
                  : targetObs.annotationShape.kind === 'ruler' && dragged.points.length >= 2
                  ? { textContent: computeCalibratedDistanceLabel(dragged.points[0], dragged.points[1], blueprintWidthMeters, aspectRatio, isAr) }
                  : {}),
              };
              const updated: Observation = {
                ...targetObs,
                pin: dragged.pin || targetObs.pin,
                annotationShape: updatedShape,
                updatedAt: new Date().toISOString(),
              };
              onUpdateObservation(updated);
              setSelectedPinObs(updated);
            } else if (editMeta.targetType === 'obs_extra' && editMeta.extraIndex !== undefined && targetObs.extraShapes) {
              const nextExtras = targetObs.extraShapes.map((es, idx) =>
                idx === editMeta.extraIndex ? { ...es, points: dragged.points } : es
              );
              const updated: Observation = {
                ...targetObs,
                extraShapes: nextExtras,
                updatedAt: new Date().toISOString(),
              };
              onUpdateObservation(updated);
              setSelectedPinObs(updated);
            }
          }
        }
      }
      return;
    }

    if (isDrawingDrag && isDragShapeMode(drawMode) && drawMode) {
      setIsDrawingDrag(false);
      if (drawMode === 'freehand') {
        if (draftPoints.length < 2) {
          setDraftPoints([]);
          return;
        }
        const avgX = draftPoints.reduce((s, p) => s + p.x, 0) / draftPoints.length;
        const avgY = draftPoints.reduce((s, p) => s + p.y, 0) / draftPoints.length;
        const anchor = { x: Math.round(avgX * 100) / 100, y: Math.round(avgY * 100) / 100 };
        const shape: PinAnnotationShape = {
          kind: 'freehand',
          points: draftPoints,
          strokeColor: drawColor,
          fillColor: drawFillColor,
          strokeWidth: drawStrokeWidth,
          fillOpacity: drawFillOpacity,
          strokeOpacity: drawStrokeOpacity,
          lineStyle: drawLineStyle,
          hatch: drawHatch,
          hasGlow: drawGlow,
        };
        setDraftPoints([]);
        commitCompletedShape(anchor, shape);
        return;
      }

      const p0 = draftPoints[0];
      const p1 = getImgCoords(e.clientX, e.clientY) || draftPoints[1] || p0;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (dist < 0.4) {
        setDraftPoints([]);
        return;
      }

      if (drawMode === 'calibrate_ruler') {
        setDrawMode(null);
        setDraftPoints([]);
        setCalibrationError(null);
        setCalibrationMetersInput('10');
        setCalibrationDraft({ p0, p1 });
        return;
      }

      const anchor =
        drawMode === 'circle' || drawMode === 'callout'
          ? drawMode === 'callout' ? p1 : p0
          : { x: Math.round(((p0.x + p1.x) / 2) * 100) / 100, y: Math.round(((p0.y + p1.y) / 2) * 100) / 100 };

      const rulerLabel =
        drawMode === 'ruler' || drawMode === 'dimension'
          ? computeCalibratedDistanceLabel(p0, p1, blueprintWidthMeters, aspectRatio, isAr)
          : undefined;
      const textBoxContent =
        drawMode === 'textbox'
          ? pendingTextLabel.trim() || (isAr ? 'صندوق نص هندسي' : 'Annotation Box')
          : drawMode === 'callout'
          ? pendingTextLabel.trim() || (isAr ? 'تعليق هندسي' : 'CAD Callout')
          : drawMode === 'stamp_badge'
          ? pendingTextLabel.trim() || (isAr ? 'معتمد / فحص' : 'VERIFIED')
          : undefined;

      const shape: PinAnnotationShape = {
        kind: drawMode,
        points: [p0, p1],
        strokeColor: drawColor,
        fillColor: drawFillColor,
        strokeWidth: drawStrokeWidth,
        fillOpacity: drawFillOpacity,
        strokeOpacity: drawStrokeOpacity,
        lineStyle: drawLineStyle,
        hatch: drawHatch,
        hasGlow: drawGlow,
        fontSize: drawTextSize,
        textContent: textBoxContent || rulerLabel,
      };
      setDraftPoints([]);
      commitCompletedShape(anchor, shape);
      return;
    }

    setIsDragging(false);
  };

  const handlePlanClick = (e: React.MouseEvent) => {
    const modeStr = drawMode as string | null;
    if (modeStr === 'pin') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      if (!stickyTool) setDrawMode(null);
      onAddObservationAtCoords(pt, {
        kind: 'pin',
        points: [pt],
        strokeColor: drawColor,
        fillColor: drawFillColor,
        hasGlow: drawGlow,
      });
    } else if (modeStr === 'text') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      const txt = pendingTextLabel.trim() || (isAr ? 'ملاحظة نصية' : 'Text Note');
      commitCompletedShape(pt, {
        kind: 'text',
        points: [pt],
        strokeColor: drawColor,
        strokeOpacity: drawStrokeOpacity,
        fontSize: drawTextSize,
        hasGlow: drawGlow,
        textContent: txt,
      });
    } else if (modeStr === 'polygon' || modeStr === 'area_measure' || modeStr === 'polyline') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      setDraftPoints(prev => [...prev, pt]);
    } else if (modeStr === 'select' || modeStr === null) {
      setSelectedSketchId(null);
    }
  };

  const handlePlanDoubleClick = (e: React.MouseEvent) => {
    const minPts = drawMode === 'polyline' ? 2 : 3;
    if ((drawMode === 'polygon' || drawMode === 'area_measure' || drawMode === 'polyline') && draftPoints.length >= minPts) {
      e.stopPropagation();
      finishMultiPointShape();
    }
  };

  const handleBlueprintFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateBlueprintUrl) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      onUpdateBlueprintUrl(dataUrl, cleanName, cleanName.slice(0, 28));
      handleResetView();
      showTempNotice(
        isAr ? `تم تحميل لوحة المخطط الجديدة: ${cleanName}` : `Loaded new blueprint sheet: ${cleanName}`
      );
    };
    reader.readAsDataURL(file);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleExportPlanImage = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    setShowSaveMenu(false);
    try {
      await exportPlanWithPins(
        project.blueprintUrl,
        filteredObservations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber,
        layerSketch ? sketchMarkups : [],
        blueprintWidthMeters
      );
    } catch {
      showTempNotice(isAr ? 'تعذر تصدير صورة المخطط عالية الدقة' : 'Failed to export plan image');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPlanPdf = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    setShowSaveMenu(false);
    try {
      await exportPlanToPdf(
        project.blueprintUrl,
        filteredObservations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber,
        layerSketch ? sketchMarkups : [],
        blueprintWidthMeters
      );
    } catch {
      showTempNotice(isAr ? 'تعذر تصدير ملف PDF عالي الدقة للمخطط' : 'Failed to export plan PDF');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPlanWord = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    setShowSaveMenu(false);
    try {
      const [canvas, { exportAnnotatedPlanToDocx }] = await Promise.all([
        buildAnnotatedPlanCanvas(
          project.blueprintUrl,
          filteredObservations,
          disciplines,
          project.projectNameAr,
          project.drawingNumber,
          layerSketch ? sketchMarkups : [],
          blueprintWidthMeters
        ),
        import('../utils/wordExportV6'),
      ]);
      await exportAnnotatedPlanToDocx(
        canvas.toDataURL('image/jpeg', 0.92),
        filteredObservations,
        disciplines,
        project,
        language
      );
    } catch {
      showTempNotice(isAr ? 'تعذر تصدير المخطط كملف Word' : 'Failed to export plan Word');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPlanExcel = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    setShowSaveMenu(false);
    try {
      const [canvas, { exportAnnotatedPlanXlsx }] = await Promise.all([
        buildAnnotatedPlanCanvas(
          project.blueprintUrl,
          filteredObservations,
          disciplines,
          project.projectNameAr,
          project.drawingNumber,
          layerSketch ? sketchMarkups : [],
          blueprintWidthMeters
        ),
        import('../utils/excelExportV6'),
      ]);
      await exportAnnotatedPlanXlsx(
        canvas.toDataURL('image/jpeg', 0.92),
        filteredObservations,
        disciplines,
        project,
        language
      );
    } catch {
      showTempNotice(isAr ? 'تعذر تصدير المخطط كملف Excel' : 'Failed to export plan Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const getPinLabel = (obs: Observation, disc?: Discipline) => {
    if (obs.pinCustomText && pinLabelType === 'custom_text') return obs.pinCustomText;
    switch (pinLabelType) {
      case 'serial':
        return obs.pinCustomText ? `${obs.serialNumber} · ${obs.pinCustomText}` : obs.serialNumber;
      case 'code':
        return obs.serialNumber.replace(/^[A-Za-z]+-/, '');
      case 'work_type':
        return obs.title?.slice(0, 12) || (disc?.nameAr || '');
      case 'zone':
        return obs.locationZone?.slice(0, 12) || '';
      case 'custom_text':
        return obs.pinCustomText || obs.serialNumber;
      case 'icon_only':
        return disc?.code?.slice(0, 2) || '•';
      case 'dot_only':
        return '';
      default:
        return obs.serialNumber;
    }
  };

  const sizeMap = {
    micro: { w: 14, h: 20, font: 'text-[7px]' },
    small: { w: 18, h: 24, font: 'text-[8px]' },
    normal: { w: 24, h: 30, font: 'text-[9px]' },
    large: { w: 32, h: 40, font: 'text-[11px]' },
  };
  const currentSize = sizeMap[pinSize] || sizeMap.micro;

  const labelFontClass =
    labelFontScale === 'md' ? 'text-[11px] px-2 py-0.5' : labelFontScale === 'sm' ? 'text-[9.5px] px-1.5 py-0.5' : 'text-[8px] px-1.5 py-0.5';

  const pinInvScale = 1 / Math.pow(Math.max(scale, 0.5), 0.78);

  const renderPinShape = (obs: Observation, disc?: Discipline) => {
    const color = disc ? disc.color : '#0f2237';
    const labelText = getPinLabel(obs, disc);
    const { w, h, font } = currentSize;

    switch (pinShape) {
      case 'teardrop':
        return (
          <div className="flex flex-col items-center select-none">
            <svg width={w} height={h} viewBox="0 0 24 32" fill="none" className="drop-shadow-md">
              <path
                d="M12 0C5.37 0 0 5.37 0 12C0 20.25 12 32 12 32C12 32 24 20.25 24 12C24 5.37 18.63 0 12 0Z"
                fill={color}
                stroke="#ffffff"
                strokeWidth="1.2"
              />
              <circle cx="12" cy="11" r="5" fill="#ffffff" />
              {labelText && (
                <text x="12" y="14" textAnchor="middle" fill="#0f2237" fontSize="6.5" fontWeight="bold" fontFamily="sans-serif">
                  {labelText.slice(0, 4)}
                </text>
              )}
            </svg>
          </div>
        );
      case 'needle_dot':
        return (
          <div className="flex flex-col items-center select-none">
            <svg width={Math.max(10, w - 4)} height={h} viewBox="0 0 14 28" fill="none" className="drop-shadow-md">
              <circle cx="7" cy="6" r="4.5" fill={color} stroke="#ffffff" strokeWidth="1" />
              <circle cx="7" cy="6" r="1.5" fill="#ffffff" />
              <line x1="7" y1="10.5" x2="7" y2="26.5" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
              <circle cx="7" cy="27" r="1.2" fill={color} stroke="#ffffff" strokeWidth="0.6" />
            </svg>
          </div>
        );
      case 'flag':
        return (
          <div className="flex flex-col items-center select-none">
            <div className={`px-1.5 py-0.5 rounded text-white font-mono font-bold shadow-md border border-white flex items-center ${font}`} style={{ backgroundColor: color }}>
              <span>{labelText || obs.serialNumber}</span>
            </div>
            <div className="w-0.5 h-3 bg-white border-l border-slate-700" />
            <div className="w-1.5 h-1.5 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'target_hex':
        return (
          <div className="flex flex-col items-center justify-center select-none">
            <div className="w-5 h-5 rotate-45 border-2 border-white shadow-md flex items-center justify-center" style={{ backgroundColor: color }}>
              <div className="w-1.5 h-1.5 bg-white -rotate-45" />
            </div>
            <div className="w-1 h-1 rounded-full bg-white mt-0.5" />
          </div>
        );
      case 'bullseye':
        return (
          <div className="relative flex items-center justify-center select-none">
            <div className="w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center" style={{ backgroundColor: color }}>
              <div className="w-2.5 h-2.5 rounded-full bg-white flex items-center justify-center">
                <div className="w-1 h-1 rounded-full" style={{ backgroundColor: color }} />
              </div>
            </div>
          </div>
        );
      case 'diamond':
        return (
          <div className="flex flex-col items-center select-none">
            <div className="w-4 h-4 rotate-45 border border-white shadow-md flex items-center justify-center" style={{ backgroundColor: color }}>
              <div className="w-1 h-1 bg-white" />
            </div>
            <div className="w-0.5 h-2 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'badge_shield':
        return (
          <div className="flex flex-col items-center select-none">
            <div className={`px-1.5 py-0.5 rounded-md font-mono font-bold text-white shadow-md border border-white flex items-center gap-0.5 ${font}`} style={{ backgroundColor: color }}>
              <span>{labelText || obs.serialNumber}</span>
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'crosshair':
        return (
          <div className="relative flex items-center justify-center select-none">
            <div className="w-5 h-5 rounded-full border border-white shadow-sm flex items-center justify-center" style={{ backgroundColor: `${color}cc` }}>
              <div className="w-1.5 h-1.5 rounded-full bg-white" />
            </div>
            <div className="w-7 h-[1px] bg-white absolute pointer-events-none" />
            <div className="h-7 w-[1px] bg-white absolute pointer-events-none" />
          </div>
        );
      case 'hazard_triangle':
        return (
          <div className="flex flex-col items-center select-none">
            <svg width={w} height={w} viewBox="0 0 24 24" fill={color} stroke="#ffffff" strokeWidth="1.5">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="17" r="1" fill="#ffffff" stroke="none" />
            </svg>
            <div className="w-1 h-1 rounded-full border border-white -mt-0.5" style={{ backgroundColor: color }} />
          </div>
        );
      case 'star_beacon':
        return (
          <div className="flex flex-col items-center select-none">
            <div className="w-5 h-5 rounded-full border border-white shadow-md flex items-center justify-center text-white" style={{ backgroundColor: color }}>
              <Star className="w-3 h-3 fill-white text-white" />
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'octagon_stop':
        return (
          <div className="flex flex-col items-center select-none">
            <svg width={w} height={w} viewBox="0 0 24 24" fill={color} stroke="#ffffff" strokeWidth="1.5">
              <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86" />
              {labelText && (
                <text x="12" y="14.5" textAnchor="middle" fill="#ffffff" stroke="none" fontSize="6.5" fontWeight="bold" fontFamily="sans-serif">
                  {labelText.slice(0, 4)}
                </text>
              )}
            </svg>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'wrench_mep':
        return (
          <div className="flex flex-col items-center select-none">
            <div className="w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white" style={{ backgroundColor: color }}>
              <Settings className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'camera_pin':
        return (
          <div className="flex flex-col items-center select-none">
            <div className="w-6 h-5 rounded-md border-2 border-white shadow-md flex items-center justify-center text-white" style={{ backgroundColor: color }}>
              <Camera className="w-3 h-3 text-white" />
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'square_badge':
        return (
          <div className="flex flex-col items-center select-none">
            <div className={`px-1.5 py-0.5 rounded-xs font-mono font-bold text-white shadow-md border-2 border-white flex items-center ${font}`} style={{ backgroundColor: color }}>
              <span>{labelText || disc?.code || '■'}</span>
            </div>
            <div className="w-1.5 h-1.5 rotate-45 -mt-1 border-r border-b border-white" style={{ backgroundColor: color }} />
          </div>
        );
      case 'tool_icon':
      default:
        return (
          <div className="flex flex-col items-center select-none">
            <div className={`px-1.5 py-0.5 rounded-full font-bold text-white shadow-md border border-white flex items-center ${font}`} style={{ backgroundColor: color }}>
              <span>{labelText || disc?.code || '•'}</span>
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );
    }
  };

  // Universal Vector Shape SVG Renderer (supports primary obs shapes, obs.extraShapes, and direct sketchMarkups)
  const renderVectorShape = (
    rawSh: PinAnnotationShape,
    opts: {
      key: string;
      targetType: 'obs_shape' | 'obs_extra' | 'sketch';
      obs?: Observation;
      extraIndex?: number;
      disc?: Discipline;
    }
  ) => {
    if (!rawSh || rawSh.kind === 'pin' || !rawSh.points || rawSh.points.length < 1) return null;

    const isDraggingThis =
      liveShapeDrag &&
      liveShapeDrag.targetType === opts.targetType &&
      (opts.targetType === 'sketch'
        ? liveShapeDrag.sketchId === rawSh.id
        : liveShapeDrag.obsId === opts.obs?.id && liveShapeDrag.extraIndex === opts.extraIndex);

    const sh = isDraggingThis ? { ...rawSh, points: liveShapeDrag.points } : rawSh;
    const strokeCol =
      sh.strokeColor ||
      (sh.kind === 'water_area'
        ? '#0284c7'
        : sh.kind === 'highlight_area'
        ? '#eab308'
        : opts.disc?.color || '#d97706');
    const fillCol = sh.fillColor || strokeCol;

    const isSel =
      opts.targetType === 'sketch'
        ? selectedSketchId === rawSh.id
        : opts.obs
        ? selectedPinObs?.id === opts.obs.id
        : false;

    const focusedPinId = hoveredPin?.obs.id || selectedPinObs?.id || null;
    const isHoveredOrSelectedPin =
      opts.targetType !== 'sketch' && Boolean(focusedPinId && opts.obs?.id === focusedPinId);
    const isDimmedByPinFocus =
      opts.targetType !== 'sketch' && Boolean(focusedPinId && !isHoveredOrSelectedPin);

    const opacity = sh.fillOpacity ?? 0.24;
    const baseStrokeOpacity = sh.strokeOpacity ?? 1;
    const sOpacity = isDimmedByPinFocus ? baseStrokeOpacity * 0.35 : baseStrokeOpacity;
    const dashArray =
      sh.lineStyle === 'dashed'
        ? '3 1.6'
        : sh.lineStyle === 'dotted'
        ? '0.9 1.3'
        : sh.lineStyle === 'dash_dot'
        ? '4.5 1.4 0.9 1.4'
        : undefined;

    const handleSelect = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (drawMode === 'eraser') {
        if (opts.targetType === 'sketch' && rawSh.id) {
          handleEraseSketch(rawSh.id);
        } else if (opts.obs) {
          handleEraseTarget(opts.obs, opts.extraIndex);
        }
        return;
      }
      if (opts.targetType === 'sketch') {
        setSelectedPinObs(null);
        setSelectedSketchId(rawSh.id || null);
      } else if (opts.obs) {
        setSelectedSketchId(null);
        setConfirmDeletePin(false);
        setSelectedPinObs(opts.obs);
        setInlineCustomText(opts.obs.pinCustomText || '');
        setInlineShapeText(sh.textContent || sh.text || '');
      }
    };

    const canEditGeometry =
      (drawMode === null || drawMode === 'select') &&
      (opts.targetType === 'sketch' || Boolean(onUpdateObservation));

    const handleStartMove = (e: React.MouseEvent) => {
      if (!canEditGeometry) return;
      if (!isSel && drawMode !== 'select') return;
      e.stopPropagation();
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      if (!isSel) {
        if (opts.targetType === 'sketch') setSelectedSketchId(rawSh.id || null);
        else if (opts.obs) setSelectedPinObs(opts.obs);
      }
      setActiveShapeEdit({
        targetType: opts.targetType,
        obsId: opts.obs?.id,
        extraIndex: opts.extraIndex,
        sketchId: rawSh.id,
        mode: 'move',
        startPt: pt,
        origPoints: sh.points,
        origPin: opts.targetType === 'obs_shape' ? opts.obs?.pin : undefined,
      });
    };

    const handleStartVertex = (e: React.MouseEvent, vIdx: number) => {
      if (!canEditGeometry) return;
      e.stopPropagation();
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      setActiveShapeEdit({
        targetType: opts.targetType,
        obsId: opts.obs?.id,
        extraIndex: opts.extraIndex,
        sketchId: rawSh.id,
        mode: 'vertex',
        vertexIndex: vIdx,
        startPt: pt,
        origPoints: sh.points,
        origPin: opts.targetType === 'obs_shape' ? opts.obs?.pin : undefined,
      });
    };

    const shapeHatch = sh.hatch || 'none';
    const effectiveFill =
      sh.kind === 'water_area'
        ? 'url(#cadHatchCross)'
        : shapeHatch === 'diagonal'
        ? 'url(#cadHatchDiag)'
        : shapeHatch === 'cross'
        ? 'url(#cadHatchCross)'
        : shapeHatch === 'dots'
        ? 'url(#cadHatchDots)'
        : fillCol;

    const handleHover = (e: React.MouseEvent) => {
      if (!opts.obs || isDragging || isDrawingDrag || activeShapeEdit || draggingPinState) return;
      setHoveredPin({ obs: opts.obs, clientX: e.clientX, clientY: e.clientY });
    };

    const commonProps = {
      fill: effectiveFill,
      fillOpacity: isHoveredOrSelectedPin
        ? Math.min(0.65, Math.max(opacity + 0.22, 0.45))
        : isDimmedByPinFocus
        ? opacity * 0.32
        : Math.max(opacity, sh.kind === 'water_area' || shapeHatch !== 'none' ? 0.45 : opacity),
      stroke: isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol,
      strokeOpacity: sOpacity,
      strokeWidth: isHoveredOrSelectedPin
        ? (sh.strokeWidth || 2.5) + 2
        : sh.strokeWidth || 2.5,
      strokeDasharray: dashArray,
      filter: sh.hasGlow || isHoveredOrSelectedPin ? 'url(#pinGlowFilter)' : undefined,
      vectorEffect: 'non-scaling-stroke' as const,
      className: `${isSel || drawMode === 'select' ? 'cursor-move' : 'cursor-pointer'} transition-all pointer-events-auto`,
      onClick: handleSelect,
      onMouseDown: handleStartMove,
      onMouseEnter: handleHover,
      onMouseLeave: () =>
        opts.obs && setHoveredPin(prev => (prev?.obs.id === opts.obs?.id ? null : prev)),
    };

    let shapeEl: React.ReactNode = null;

    if ((sh.kind === 'rect' || sh.kind === 'highlight_area' || sh.kind === 'water_area') && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      shapeEl = (
        <rect
          x={Math.min(p0.x, p1.x)}
          y={Math.min(p0.y, p1.y)}
          width={Math.abs(p1.x - p0.x)}
          height={Math.abs(p1.y - p0.y)}
          {...commonProps}
        />
      );
    } else if (sh.kind === 'cloud' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.abs(p1.x - p0.x);
      const rh = Math.abs(p1.y - p0.y);
      shapeEl = <path d={buildRevisionCloudPath(rx, ry, rw, rh)} {...commonProps} />;
    } else if (sh.kind === 'triangle' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const topX = (p0.x + p1.x) / 2;
      const topY = Math.min(p0.y, p1.y);
      const botY = Math.max(p0.y, p1.y);
      const leftX = Math.min(p0.x, p1.x);
      const rightX = Math.max(p0.x, p1.x);
      shapeEl = (
        <polygon points={`${topX},${topY} ${rightX},${botY} ${leftX},${botY}`} {...commonProps} />
      );
    } else if (sh.kind === 'textbox' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(3, Math.abs(p1.x - p0.x));
      const rh = Math.max(2, Math.abs(p1.y - p0.y));
      shapeEl = (
        <g onClick={handleSelect} onMouseDown={handleStartMove} className="pointer-events-auto cursor-move">
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            rx={0.5}
            fill={fillCol}
            fillOpacity={Math.max(0.85, opacity)}
            stroke={isSel ? '#fbbf24' : strokeCol}
            strokeWidth={isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={rx + rw / 2}
            y={ry + rh / 2 + 0.5}
            textAnchor="middle"
            fill="#0f172a"
            fontSize={sh.fontSize || 1.9}
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {sh.textContent || opts.obs?.pinCustomText || opts.obs?.serialNumber || ''}
          </text>
        </g>
      );
    } else if (sh.kind === 'callout' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const hLen = 1.5;
      const ax1 = p1.x - hLen * Math.cos(angle - Math.PI / 6);
      const ay1 = p1.y - hLen * Math.sin(angle - Math.PI / 6);
      const ax2 = p1.x - hLen * Math.cos(angle + Math.PI / 6);
      const ay2 = p1.y - hLen * Math.sin(angle + Math.PI / 6);
      const label = sh.textContent || sh.text || opts.obs?.pinCustomText || opts.obs?.serialNumber || 'Note';
      const boxW = Math.max(6.5, Math.min(24, label.length * 0.95 + 2.4));
      const boxH = 2.8;
      shapeEl = (
        <g
          onClick={handleSelect}
          onMouseDown={handleStartMove}
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          className="cursor-pointer pointer-events-auto"
        >
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke={isSel ? '#ffffff' : strokeCol}
            strokeOpacity={sOpacity}
            strokeWidth={isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2.5}
            strokeDasharray={dashArray}
            vectorEffect="non-scaling-stroke"
          />
          <polygon
            points={`${p1.x},${p1.y} ${ax1},${ay1} ${ax2},${ay2}`}
            fill={isSel ? '#ffffff' : strokeCol}
            fillOpacity={sOpacity}
          />
          <rect
            x={p0.x - boxW / 2}
            y={p0.y - boxH / 2}
            width={boxW}
            height={boxH}
            rx={0.5}
            fill="#0f172a"
            fillOpacity={0.94}
            stroke={isSel ? '#fbbf24' : strokeCol}
            strokeWidth={isSel ? 2.8 : 1.8}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={p0.x}
            y={p0.y + 0.45}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={sh.fontSize ? sh.fontSize * 0.65 : 1.35}
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {label}
          </text>
        </g>
      );
    } else if (sh.kind === 'text' && sh.points.length >= 1) {
      const p0 = sh.points[0];
      shapeEl = (
        <text
          x={p0.x}
          y={p0.y}
          fill={strokeCol}
          fillOpacity={sOpacity}
          fontSize={sh.fontSize || 2.2}
          fontWeight="bold"
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          className="cursor-pointer pointer-events-auto select-none"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        >
          {sh.textContent || opts.obs?.pinCustomText || opts.obs?.serialNumber || ''}
        </text>
      );
    } else if (sh.kind === 'circle' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      shapeEl = <circle cx={p0.x} cy={p0.y} r={r} {...commonProps} />;
    } else if (sh.kind === 'line' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      shapeEl = (
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={isHoveredOrSelectedPin ? (sh.strokeWidth || 2.5) + 2 : sh.strokeWidth || 2.5}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          filter={sh.hasGlow || isHoveredOrSelectedPin ? 'url(#pinGlowFilter)' : undefined}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        />
      );
    } else if (sh.kind === 'ruler' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      const label = blueprintWidthMeters
        ? computeCalibratedDistanceLabel(p0, p1, blueprintWidthMeters, aspectRatio, isAr)
        : sh.textContent || computeCalibratedDistanceLabel(p0, p1, undefined, aspectRatio, isAr);
      shapeEl = (
        <g onClick={handleSelect} onMouseDown={handleStartMove} className="cursor-pointer pointer-events-auto">
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke={isSel ? '#ffffff' : strokeCol}
            strokeWidth={isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2.5}
            strokeDasharray="2 1"
            vectorEffect="non-scaling-stroke"
          />
          <rect x={midX - 3.2} y={midY - 1.35} width="6.4" height="2.7" rx="0.5" fill="#0f172a" stroke="#60a5fa" strokeWidth="0.3" />
          <text x={midX} y={midY + 0.45} textAnchor="middle" fill="#60a5fa" fontSize="1.3" fontWeight="bold" fontFamily="monospace">
            {label}
          </text>
        </g>
      );
    } else if ((sh.kind === 'arrow' || sh.kind === 'double_arrow') && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const hLen = 1.6;
      const ax1 = p1.x - hLen * Math.cos(angle - Math.PI / 6);
      const ay1 = p1.y - hLen * Math.sin(angle - Math.PI / 6);
      const ax2 = p1.x - hLen * Math.cos(angle + Math.PI / 6);
      const ay2 = p1.y - hLen * Math.sin(angle + Math.PI / 6);
      const rev = angle + Math.PI;
      const bx1 = p0.x - hLen * Math.cos(rev - Math.PI / 6);
      const by1 = p0.y - hLen * Math.sin(rev - Math.PI / 6);
      const bx2 = p0.x - hLen * Math.cos(rev + Math.PI / 6);
      const by2 = p0.y - hLen * Math.sin(rev + Math.PI / 6);
      shapeEl = (
        <g
          filter={sh.hasGlow || isHoveredOrSelectedPin ? 'url(#pinGlowFilter)' : undefined}
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        >
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol}
            strokeOpacity={sOpacity}
            strokeWidth={isHoveredOrSelectedPin ? (sh.strokeWidth || 2.5) + 2 : sh.strokeWidth || 2.5}
            strokeDasharray={dashArray}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polygon points={`${p1.x},${p1.y} ${ax1},${ay1} ${ax2},${ay2}`} fill={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol} fillOpacity={sOpacity} />
          {sh.kind === 'double_arrow' && (
            <polygon points={`${p0.x},${p0.y} ${bx1},${by1} ${bx2},${by2}`} fill={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol} fillOpacity={sOpacity} />
          )}
        </g>
      );
    } else if (sh.kind === 'freehand' && sh.points.length >= 2) {
      shapeEl = (
        <path
          d={pointsToSmoothSvgPath(sh.points)}
          fill="none"
          stroke={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={isHoveredOrSelectedPin ? (sh.strokeWidth || 2.5) + 2 : sh.strokeWidth || 2.5}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
          filter={sh.hasGlow || isHoveredOrSelectedPin ? 'url(#pinGlowFilter)' : undefined}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        />
      );
    } else if (sh.kind === 'ellipse' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      shapeEl = (
        <ellipse
          cx={(p0.x + p1.x) / 2}
          cy={(p0.y + p1.y) / 2}
          rx={Math.max(0.5, Math.abs(p1.x - p0.x) / 2)}
          ry={Math.max(0.5, Math.abs(p1.y - p0.y) / 2)}
          {...commonProps}
        />
      );
    } else if (sh.kind === 'diamond' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      const minX = Math.min(p0.x, p1.x);
      const maxX = Math.max(p0.x, p1.x);
      const minY = Math.min(p0.y, p1.y);
      const maxY = Math.max(p0.y, p1.y);
      shapeEl = <polygon points={`${midX},${minY} ${maxX},${midY} ${midX},${maxY} ${minX},${midY}`} {...commonProps} />;
    } else if (sh.kind === 'star' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      shapeEl = <polygon points={buildStarPointsString(p0, p1)} {...commonProps} />;
    } else if (sh.kind === 'polyline' && sh.points.length >= 2) {
      shapeEl = (
        <polyline
          points={sh.points.map(p => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={isSel ? '#fbbf24' : isHoveredOrSelectedPin ? '#38bdf8' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={isHoveredOrSelectedPin ? (sh.strokeWidth || 2.5) + 2 : sh.strokeWidth || 2.5}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
          filter={sh.hasGlow || isHoveredOrSelectedPin ? 'url(#pinGlowFilter)' : undefined}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        />
      );
    } else if (sh.kind === 'centerline' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      shapeEl = (
        <line
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke={isSel ? '#fbbf24' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={sh.strokeWidth || 2}
          strokeDasharray="4.5 1.4 0.9 1.4"
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        />
      );
    } else if (sh.kind === 'dimension' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 1.1;
      const ny = (dx / len) * 1.1;
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      const dimLabel =
        sh.textContent ||
        computeCalibratedDistanceLabel(p0, p1, blueprintWidthMeters, aspectRatio, isAr);
      shapeEl = (
        <g onClick={handleSelect} onMouseDown={handleStartMove} className="cursor-pointer pointer-events-auto">
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={isSel ? '#fbbf24' : strokeCol} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
          <line x1={p0.x - nx} y1={p0.y - ny} x2={p0.x + nx} y2={p0.y + ny} stroke={isSel ? '#fbbf24' : strokeCol} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
          <line x1={p1.x - nx} y1={p1.y - ny} x2={p1.x + nx} y2={p1.y + ny} stroke={isSel ? '#fbbf24' : strokeCol} strokeWidth={sh.strokeWidth || 2} vectorEffect="non-scaling-stroke" />
          <rect x={midX - 3.6} y={midY - 1.35} width="7.2" height="2.7" rx="0.5" fill="#0f172a" stroke={strokeCol} strokeWidth="0.3" />
          <text x={midX} y={midY + 0.45} textAnchor="middle" fill="#f8fafc" fontSize="1.3" fontWeight="bold" fontFamily="monospace">
            {dimLabel}
          </text>
        </g>
      );
    } else if (sh.kind === 'hazard_zone' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.abs(p1.x - p0.x);
      const rh = Math.abs(p1.y - p0.y);
      shapeEl = (
        <g onClick={handleSelect} onMouseDown={handleStartMove} className="cursor-pointer pointer-events-auto">
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill="url(#cadHatchDiag)"
            fillOpacity={Math.max(0.45, opacity)}
            stroke={isSel ? '#fbbf24' : strokeCol || '#f59e0b'}
            strokeWidth={sh.strokeWidth || 2.5}
            strokeDasharray="3 1.4"
            vectorEffect="non-scaling-stroke"
          />
          <text x={rx + rw / 2} y={ry + rh / 2 + 0.4} textAnchor="middle" fill="#b45309" fontSize="1.5" fontWeight="bold" className="pointer-events-none select-none">
            ⚠
          </text>
        </g>
      );
    } else if (sh.kind === 'check_mark' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(1.5, Math.abs(p1.x - p0.x));
      const rh = Math.max(1.5, Math.abs(p1.y - p0.y));
      shapeEl = (
        <polyline
          points={`${rx + rw * 0.14},${ry + rh * 0.54} ${rx + rw * 0.42},${ry + rh * 0.82} ${rx + rw * 0.88},${ry + rh * 0.18}`}
          fill="none"
          stroke={isSel ? '#fbbf24' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={Math.max(2.2, sh.strokeWidth || 2.5)}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        />
      );
    } else if (sh.kind === 'cross_mark' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(1.5, Math.abs(p1.x - p0.x));
      const rh = Math.max(1.5, Math.abs(p1.y - p0.y));
      shapeEl = (
        <g
          stroke={isSel ? '#fbbf24' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={Math.max(2.2, sh.strokeWidth || 2.5)}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={handleSelect}
          onMouseDown={handleStartMove}
        >
          <line x1={rx + rw * 0.18} y1={ry + rh * 0.18} x2={rx + rw * 0.82} y2={ry + rh * 0.82} />
          <line x1={rx + rw * 0.82} y1={ry + rh * 0.18} x2={rx + rw * 0.18} y2={ry + rh * 0.82} />
        </g>
      );
    } else if (sh.kind === 'stamp_badge' && sh.points.length >= 2) {
      const [p0, p1] = sh.points;
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(4, Math.abs(p1.x - p0.x));
      const rh = Math.max(2.4, Math.abs(p1.y - p0.y));
      const label = sh.textContent || sh.text || opts.obs?.serialNumber || 'VERIFIED';
      shapeEl = (
        <g onClick={handleSelect} onMouseDown={handleStartMove} className="cursor-pointer pointer-events-auto">
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            rx={0.7}
            fill={fillCol}
            fillOpacity={Math.max(0.88, opacity)}
            stroke={isSel ? '#fbbf24' : '#ffffff'}
            strokeWidth={sh.strokeWidth || 2}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={rx + rw / 2}
            y={ry + rh / 2 + 0.45}
            textAnchor="middle"
            fill="#ffffff"
            fontSize={sh.fontSize ? sh.fontSize * 0.72 : 1.5}
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {label}
          </text>
        </g>
      );
    } else if ((sh.kind === 'polygon' || sh.kind === 'area_measure') && sh.points.length >= 3) {
      const cx = sh.points.reduce((s, p) => s + p.x, 0) / sh.points.length;
      const cy = sh.points.reduce((s, p) => s + p.y, 0) / sh.points.length;
      const areaLabel =
        sh.kind === 'area_measure'
          ? computeCalibratedAreaLabel(sh.points, blueprintWidthMeters, aspectRatio, isAr)
          : null;
      shapeEl = (
        <g>
          <polygon points={sh.points.map(p => `${p.x},${p.y}`).join(' ')} {...commonProps} />
          {areaLabel && (
            <g className="pointer-events-none">
              <rect x={cx - 4.2} y={cy - 1.5} width="8.4" height="3" rx="0.5" fill="#0f172a" stroke="#60a5fa" strokeWidth="0.3" />
              <text x={cx} y={cy + 0.45} textAnchor="middle" fill="#60a5fa" fontSize="1.35" fontWeight="bold" fontFamily="monospace">
                {areaLabel}
              </text>
            </g>
          )}
        </g>
      );
    }

    if (!shapeEl) return null;
    return (
      <g key={opts.key}>
        {shapeEl}
        {isSel &&
          canEditGeometry &&
          sh.points.map((pt, idx) => (
            <circle
              key={`vh-${opts.key}-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={0.85}
              fill="#fbbf24"
              stroke="#0f172a"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              className="cursor-nwse-resize pointer-events-auto"
              onMouseDown={e => handleStartVertex(e, idx)}
              onClick={e => e.stopPropagation()}
            />
          ))}
      </g>
    );
  };

  // Organized Full CAD Tool Palette (rendered exclusively in top toolbar dropdown)
  const railToolGroups: Array<{
    groupId: string;
    labelAr: string;
    labelEn: string;
    tools: Array<{
      id: PlanToolMode;
      labelAr: string;
      labelEn: string;
      icon: React.ReactNode;
      accent?: string;
    }>;
  }> = [
    {
      groupId: 'nav',
      labelAr: 'التنقل والتحديد',
      labelEn: 'Navigate & Select',
      tools: [
        { id: null, labelAr: 'تحريك اللوحة (V)', labelEn: 'Pan Canvas (V)', icon: <Hand className="w-4 h-4" /> },
        { id: 'select', labelAr: 'تحديد وتحريك (S)', labelEn: 'Select & Drag (S)', icon: <MousePointer className="w-4 h-4" /> },
        { id: 'pin', labelAr: 'إسقاط دبوس (P)', labelEn: 'Drop Pin (P)', icon: <MapPin className="w-4 h-4" />, accent: 'text-emerald-400' },
      ],
    },
    {
      groupId: 'draw',
      labelAr: 'الرسم والأشكال الهندسية',
      labelEn: 'Geometry & Shapes',
      tools: [
        { id: 'freehand', labelAr: 'قلم رسم ناعم', labelEn: 'Freehand Pen', icon: <PenTool className="w-4 h-4" /> },
        { id: 'cloud', labelAr: 'سحابة مراجعة (C)', labelEn: 'Revision Cloud (C)', icon: <Cloud className="w-4 h-4" /> },
        { id: 'arrow', labelAr: 'سهم توجيه (A)', labelEn: 'Arrow (A)', icon: <MoveUpRight className="w-4 h-4" /> },
        { id: 'double_arrow', labelAr: 'سهم مزدوج', labelEn: 'Double Arrow', icon: <ArrowLeftRight className="w-4 h-4" /> },
        { id: 'rect', labelAr: 'مستطيل (R)', labelEn: 'Rectangle (R)', icon: <Square className="w-4 h-4" /> },
        { id: 'circle', labelAr: 'دائرة هندسية', labelEn: 'Circle', icon: <Circle className="w-4 h-4" /> },
        { id: 'ellipse', labelAr: 'قطع ناقص / بيضاوي', labelEn: 'Ellipse', icon: <Circle className="w-4 h-4 scale-x-125" /> },
        { id: 'triangle', labelAr: 'مثلث', labelEn: 'Triangle', icon: <Triangle className="w-4 h-4" /> },
        { id: 'diamond', labelAr: 'معين هندسي', labelEn: 'Diamond', icon: <Diamond className="w-4 h-4" /> },
        { id: 'star', labelAr: 'نجمة تمييز', labelEn: 'Star Marker', icon: <Star className="w-4 h-4" /> },
        { id: 'polygon', labelAr: 'مضلع مغلق', labelEn: 'Polygon', icon: <Pentagon className="w-4 h-4" /> },
        { id: 'polyline', labelAr: 'مسار متعدد النقاط', labelEn: 'Polyline Path', icon: <Spline className="w-4 h-4" /> },
        { id: 'line', labelAr: 'خط مستقيم', labelEn: 'Line', icon: <Minus className="w-4 h-4" /> },
        { id: 'highlight_area', labelAr: 'تظليل منطقة', labelEn: 'Highlight Fill', icon: <Highlighter className="w-4 h-4" /> },
        { id: 'water_area', labelAr: 'تهشير عزل/مياه', labelEn: 'Water / Hatch', icon: <Droplets className="w-4 h-4" /> },
      ],
    },
    {
      groupId: 'symbols',
      labelAr: 'رموز الفحص والاعتماد',
      labelEn: 'QA Symbols & Stamps',
      tools: [
        { id: 'hazard_zone', labelAr: 'منطقة خطورة / تحذير', labelEn: 'Hazard Zone', icon: <ShieldAlert className="w-4 h-4 text-amber-400" /> },
        { id: 'check_mark', labelAr: 'علامة اعتماد (✓)', labelEn: 'Check Mark (✓)', icon: <CheckCircle2 className="w-4 h-4 text-emerald-400" /> },
        { id: 'cross_mark', labelAr: 'علامة رفض (✕)', labelEn: 'Reject Mark (✕)', icon: <XCircle className="w-4 h-4 text-rose-400" /> },
        { id: 'stamp_badge', labelAr: 'ختم هندسي', labelEn: 'CAD Stamp Badge', icon: <Stamp className="w-4 h-4 text-violet-400" /> },
        { id: 'centerline', labelAr: 'خط محور (Centerline)', labelEn: 'Centerline Axis', icon: <MinusCircle className="w-4 h-4 text-sky-400" /> },
      ],
    },
    {
      groupId: 'measure',
      labelAr: 'القياس والنصوص',
      labelEn: 'Measure & Annotate',
      tools: [
        { id: 'ruler', labelAr: 'مسطرة قياس', labelEn: 'Ruler', icon: <Ruler className="w-4 h-4" /> },
        { id: 'dimension', labelAr: 'خط بُعد هندسي', labelEn: 'Dimension Line', icon: <ArrowLeftRight className="w-4 h-4 text-sky-300" /> },
        { id: 'area_measure', labelAr: 'قياس مساحة م² (M)', labelEn: 'Area Measure m² (M)', icon: <Hexagon className="w-4 h-4" /> },
        { id: 'callout', labelAr: 'تعليق بسهم (Callout)', labelEn: 'Callout Note', icon: <MessageSquare className="w-4 h-4" /> },
        { id: 'textbox', labelAr: 'صندوق نص', labelEn: 'Text Box', icon: <Type className="w-4 h-4" /> },
        { id: 'text', labelAr: 'نص حر مباشر', labelEn: 'Direct Text', icon: <Type className="w-4 h-4 text-blue-300" /> },
        { id: 'eraser', labelAr: 'ممحاة شكل/دبوس', labelEn: 'Eraser', icon: <Eraser className="w-4 h-4 text-rose-400" /> },
      ],
    },
  ];
  const railTools = railToolGroups.flatMap((g) => g.tools);
  const propertiesStripVisible =
    showStyleBar || (Boolean(drawMode) && drawMode !== 'select' && drawMode !== 'eraser');

  const canUndoAny = (planUndoStack.length > 0 && Boolean(onUpdateObservation)) || sketchUndoStack.length > 0;

  return (
    <div
      ref={containerRef}
      className={`flex flex-col bg-[var(--surface)] overflow-hidden font-sans ${
        isFullscreen ? 'fixed inset-0 z-50' : 'h-[calc(100vh-56px)] min-h-[640px]'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Hidden Blueprint File Input */}
      <input
        ref={blueprintUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={handleBlueprintFileChange}
      />

      {/* 1. Unified Edge-to-Edge CAD Sub-Toolbar */}
      <div className="bg-[var(--surface)] px-4 py-2 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 z-20 text-xs text-[var(--foreground)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {onBack && (
            <button
              onClick={onBack}
              className="btn-press px-2 h-7 rounded-md bg-[var(--card)] hover:bg-[var(--muted)] border border-[var(--border)] text-[var(--muted-foreground)] font-medium text-xs flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              title={isAr ? 'رجوع' : 'Back'}
            >
              <ArrowRight className="w-3.5 h-3.5 gem-accent-text" />
              <span className="hidden sm:inline">{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}

          {/* CAD Drop Pin Tool */}
          <button
            type="button"
            onClick={() => startToolMode('pin')}
            className={`btn-press flex items-center gap-1.5 px-3 h-7 rounded-md font-medium text-xs border transition-all whitespace-nowrap shrink-0 ${
              drawMode === 'pin'
                ? 'bg-emerald-600 border-emerald-500 text-white shadow-2xs ring-2 ring-emerald-500/30'
                : 'gem-accent-bg border-transparent text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isAr ? 'إسقاط دبوس' : 'Drop Pin'}</span>
          </button>

          {/* Consolidated CAD Markup Tools */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setShowToolsMenu(p => { if (!p) broadcastCloseOtherDropdowns('plan-tools'); return !p; })}
              className={`btn-press flex items-center gap-1.5 px-2.5 h-7 rounded-md font-medium text-xs border transition-all whitespace-nowrap shrink-0 ${
                drawMode && drawMode !== 'pin'
                  ? 'gem-accent-bg border-transparent text-white'
                  : 'bg-[var(--card)] hover:bg-[var(--muted)] border-[var(--border)] text-[var(--foreground)]'
              }`}
            >
              <Shapes className={`w-3.5 h-3.5 ${drawMode && drawMode !== 'pin' ? 'text-white' : 'gem-accent-text'}`} />
              <span>
                {drawMode && drawMode !== 'pin'
                  ? (isAr ? `أداة: ${drawMode}` : `Tool: ${drawMode}`)
                  : (isAr ? 'أدوات الرسم CAD' : 'CAD Tools')}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {showToolsMenu && (
              <div
                className="absolute start-0 top-full mt-1.5 w-[22rem] bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-3.5 z-50 space-y-3 text-slate-800 dark:text-slate-100 max-h-[82vh] overflow-y-auto"
                onClick={e => e.stopPropagation()}
              >
                <div className="text-[11px] font-semibold gem-accent-text border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'أدوات الرسم والقياس والاعتماد CAD:' : 'CAD Markup, Symbols & Measure:'}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setShowStyleBar(true); setShowToolsMenu(false); }}
                      className="text-[10px] text-blue-600 dark:text-sky-400 hover:underline"
                    >
                      {isAr ? 'سُمك الخط والألوان' : 'Stroke & Colors'}
                    </button>
                    {drawMode && (
                      <button type="button" onClick={() => setDrawMode(null)} className="text-[10px] text-rose-600 dark:text-rose-400 hover:underline">
                        {isAr ? 'إلغاء' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>

                {railToolGroups.map(group => (
                  <div key={group.groupId} className="space-y-1.5">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      {isAr ? group.labelAr : group.labelEn}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {group.tools.map(tool => (
                        <button
                          key={String(tool.id)}
                          type="button"
                          onClick={() => startToolMode(tool.id)}
                          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-start transition-colors ${
                            drawMode === tool.id
                              ? 'gem-accent-bg border-transparent text-white font-semibold'
                              : 'bg-slate-50 dark:bg-[#0B0F17] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className={drawMode === tool.id ? 'text-white' : tool.accent || 'text-blue-600 dark:text-blue-400'}>{tool.icon}</span>
                          <span className="truncate">{isAr ? tool.labelAr : tool.labelEn}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {onCalibrateScale && (
                  <button
                    type="button"
                    onClick={() => startToolMode('calibrate_ruler')}
                    className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border transition-colors text-[11px] ${
                      drawMode === 'calibrate_ruler'
                        ? 'bg-emerald-600 border-emerald-500 text-white font-semibold'
                        : 'bg-emerald-50/70 dark:bg-[#0B0F17] hover:bg-emerald-100 dark:hover:bg-slate-800 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>{isAr ? 'معايرة مقياس اللوحة بالمتر (1:N)' : 'Calibrate Blueprint Scale'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {canUndoAny && (
            <button
              type="button"
              onClick={handlePlanUndo}
              className="btn-press px-2 h-7 rounded-md bg-[var(--card)] hover:bg-[var(--muted)] border border-[var(--border)] text-[var(--foreground)] font-medium text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
              title={isAr ? 'تراجع (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
            >
              <Undo2 className="w-3.5 h-3.5 gem-accent-text" />
              <span className="hidden md:inline">{isAr ? 'تراجع' : 'Undo'}</span>
            </button>
          )}

          {/* Search + Compact Filter Popover */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث...' : 'Search...'}
              className="w-24 sm:w-32 h-7 bg-[var(--card)] border border-[var(--border)] rounded-md pr-7 pl-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>

          <div className="relative" ref={filterMenuRef}>
            <button
              type="button"
              onClick={() => setShowFilterMenu(p => { if (!p) broadcastCloseOtherDropdowns('plan-filter'); return !p; })}
              className={`px-2.5 h-7 rounded-md border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                filterDiscipline !== 'all' || filterStatus !== 'all'
                  ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary)]'
                  : 'bg-[var(--card)] hover:bg-[var(--muted)] border-[var(--border)] text-[var(--foreground)]'
              }`}
            >
              <span>{isAr ? 'تصفية' : 'Filter'}</span>
              {(filterDiscipline !== 'all' || filterStatus !== 'all') && (
                <span className="w-1.5 h-1.5 rounded-full gem-accent-bg" />
              )}
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {showFilterMenu && (
              <div
                className="absolute start-0 top-full mt-1.5 w-64 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-3 z-50 space-y-2.5 text-slate-800 dark:text-slate-100 text-xs"
                onClick={e => e.stopPropagation()}
              >
                <div className="font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'تصفية الدبابيس' : 'Filter Pins'}</span>
                  {(filterDiscipline !== 'all' || filterStatus !== 'all') && (
                    <button
                      type="button"
                      onClick={() => { setFilterDiscipline('all'); setFilterStatus('all'); }}
                      className="text-[11px] text-rose-600 hover:underline"
                    >
                      {isAr ? 'مسح الكل' : 'Reset'}
                    </button>
                  )}
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'التخصص' : 'Discipline'}</span>
                  <select
                    value={filterDiscipline}
                    onChange={e => setFilterDiscipline(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs"
                  >
                    <option value="all">{isAr ? `كافة البنود (${disciplines.length})` : 'All Disciplines'}</option>
                    {disciplines.map(d => (
                      <option key={d.id} value={d.id}>{d.code} - {isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'الحالة' : 'Status'}</span>
                  <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs"
                  >
                    <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
                    <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                    <option value="in_progress">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
                    <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
                    <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
                    <option value="overdue">{isAr ? 'متأخرة (SLA)' : 'Overdue (SLA)'}</option>
                    <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                    <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                  </select>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Right Zone: Consolidated View & Layers + Export + Fullscreen */}
        <div className="flex items-center gap-1.5">
          {/* Unified View, Layers & Pin Display Menu */}
          <div className="relative" ref={viewMenuRef}>
            <button
              type="button"
              onClick={() => setShowViewMenu(p => { if (!p) broadcastCloseOtherDropdowns('plan-view'); return !p; })}
              className="px-2.5 h-7 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5 gem-accent-text" />
              <span>{isAr ? 'العرض والطبقات' : 'Layers'}</span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">({filteredObservations.length})</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {showViewMenu && (
              <div
                className="absolute end-0 top-full mt-1.5 w-72 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-3.5 z-50 space-y-3 text-slate-800 dark:text-slate-100 text-xs max-h-[80vh] overflow-y-auto"
                onClick={e => e.stopPropagation()}
              >
                <div className="font-semibold gem-accent-text border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'خيارات اللوحة والدبابيس' : 'Canvas & Pins Display'}</span>
                  <button type="button" onClick={() => setShowViewMenu(false)} className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-0.5"><X className="w-3.5 h-3.5" /></button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setShowLayersDrawer(v => !v); setShowViewMenu(false); }}
                    className={`px-2.5 py-2 rounded-md border font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      showLayersDrawer ? 'gem-accent-bg text-white border-transparent' : 'bg-slate-50 dark:bg-[#0B0F17] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{isAr ? 'قائمة الملاحظات' : 'Navigator'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStyleBar(s => !s)}
                    className={`px-2.5 py-2 rounded-md border font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      showStyleBar ? 'gem-accent-bg text-white border-transparent' : 'bg-slate-50 dark:bg-[#0B0F17] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full border border-slate-300 dark:border-white" style={{ backgroundColor: drawColor }} />
                    <span>{isAr ? 'شريط الألوان' : 'Style Ribbon'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayerGrid(g => !g)}
                    className={`px-2.5 py-2 rounded-md border font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      layerGrid ? 'bg-blue-600/15 border-blue-500 text-blue-700 dark:text-blue-300' : 'bg-slate-50 dark:bg-[#0B0F17] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>{isAr ? 'شبكة المحاور' : 'CAD Grid'}</span>
                  </button>
                  {onUpdateBlueprintUrl && (
                    <button
                      type="button"
                      onClick={() => { setShowViewMenu(false); blueprintUploadRef.current?.click(); }}
                      className="px-2.5 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-blue-700 dark:text-blue-300 font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تبديل المخطط' : 'Load Sheet'}</span>
                    </button>
                  )}
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'شكل الدبوس:' : 'Pin Shape:'}</span>
                    <select
                      value={pinShape}
                      onChange={e => {
                        const v = e.target.value as PinShapeType;
                        setPinShape(v);
                        onPinStyleChange?.({ shape: v });
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-900 dark:text-blue-300 font-semibold"
                    >
                      <option value="needle_dot">{isAr ? 'إبرة مساحية' : 'Needle'}</option>
                      <option value="teardrop">{isAr ? 'دبوس كلاسيكي' : 'Teardrop'}</option>
                      <option value="flag">{isAr ? 'راية مساحية' : 'Flag'}</option>
                      <option value="target_hex">{isAr ? 'هدف سداسي' : 'Hex Target'}</option>
                      <option value="bullseye">{isAr ? 'هدف بؤري' : 'Bullseye'}</option>
                      <option value="diamond">{isAr ? 'ماسي مدبب' : 'Diamond'}</option>
                      <option value="badge_shield">{isAr ? 'درع ترقيمي' : 'Shield'}</option>
                      <option value="crosshair">{isAr ? 'تقاطع محاور' : 'Crosshair'}</option>
                      <option value="hazard_triangle">{isAr ? 'مثلث تحذير' : 'Triangle'}</option>
                      <option value="star_beacon">{isAr ? 'نجمة موقع' : 'Star'}</option>
                      <option value="tool_icon">{isAr ? 'شارة التخصص' : 'Badge'}</option>
                      <option value="octagon_stop">{isAr ? 'مثمن هندسي' : 'Octagon'}</option>
                      <option value="wrench_mep">{isAr ? 'ترس أعمال MEP' : 'MEP Gear'}</option>
                      <option value="camera_pin">{isAr ? 'نقطة تصوير' : 'Camera Pin'}</option>
                      <option value="square_badge">{isAr ? 'مربع رقمي' : 'Square Tag'}</option>
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'الحجم:' : 'Size:'}</span>
                      <select
                        value={pinSize}
                        onChange={e => {
                          const v = e.target.value as 'micro' | 'small' | 'normal' | 'large';
                          setPinSize(v);
                          onPinStyleChange?.({ size: v });
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="micro">{isAr ? 'دقيق جداً' : 'Micro'}</option>
                        <option value="small">{isAr ? 'صغير' : 'Small'}</option>
                        <option value="normal">{isAr ? 'متوسط' : 'Normal'}</option>
                        <option value="large">{isAr ? 'كبير' : 'Large'}</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{isAr ? 'النص:' : 'Label:'}</span>
                      <select
                        value={pinLabelType}
                        onChange={e => {
                          const v = e.target.value as PinLabelType;
                          setPinLabelType(v);
                          onPinStyleChange?.({ labelType: v });
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="serial">{isAr ? 'السيريال' : 'Serial'}</option>
                        <option value="code">{isAr ? 'الكود' : 'Code'}</option>
                        <option value="work_type">{isAr ? 'الوصف' : 'Title'}</option>
                        <option value="zone">{isAr ? 'المنطقة' : 'Zone'}</option>
                        <option value="custom_text">{isAr ? 'مخصص' : 'Custom'}</option>
                        <option value="icon_only">{isAr ? 'التخصص' : 'Discipline'}</option>
                        <option value="dot_only">{isAr ? 'بدون نص' : 'Pin Only'}</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={alwaysShowLabels} onChange={e => setAlwaysShowLabels(e.target.checked)} className="accent-blue-600" />
                      <span>{isAr ? 'إظهار التسميات دائماً' : 'Always Show Labels'}</span>
                    </label>
                    {alwaysShowLabels && (
                      <select
                        value={labelFontScale}
                        onChange={e => setLabelFontScale(e.target.value as 'xs' | 'sm' | 'md')}
                        className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-blue-700 dark:text-blue-300"
                      >
                        <option value="xs">{isAr ? 'صغير' : 'S'}</option>
                        <option value="sm">{isAr ? 'وسط' : 'M'}</option>
                        <option value="md">{isAr ? 'كبير' : 'L'}</option>
                      </select>
                    )}
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={ghostMode} onChange={e => setGhostMode(e.target.checked)} className="accent-blue-600" />
                    {ghostMode ? <Eye className="w-3.5 h-3.5 text-blue-500" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                    <span>{isAr ? 'إخفاء الدبابيس مؤقتاً (معاينة اللوحة)' : 'Hide Pins Temporarily'}</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Save / Export Dropdown */}
          <div className="relative" ref={saveMenuRef}>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => { setShowSaveMenu(p => { if (!p) broadcastCloseOtherDropdowns('plan-save'); return !p; }); }}
              className="px-2.5 h-7 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 gem-accent-text" />
              <span>{isExporting ? (isAr ? 'جاري التصدير...' : 'Exporting...') : (isAr ? 'تصدير' : 'Export')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showSaveMenu && (
              <div
                className="absolute end-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-1.5 z-50 text-xs text-slate-800 dark:text-slate-100 space-y-0.5"
                onClick={e => e.stopPropagation()}
              >
                <button type="button" onClick={handleExportPlanPdf} className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-rose-600 dark:text-rose-300">
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ المخطط PDF (A3)' : 'Save Plan as PDF'}</span>
                </button>
                <button type="button" onClick={handleExportPlanWord} className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-sky-700 dark:text-sky-300">
                  <FileText className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                </button>
                <button type="button" onClick={handleExportPlanExcel} className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير Excel (.xlsx)' : 'Export Excel (.xlsx)'}</span>
                </button>
                <button type="button" onClick={handleExportPlanImage} className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-300">
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ صورة عالية الدقة PNG' : 'Save High-Res PNG'}</span>
                </button>
                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                <button
                  type="button"
                  onClick={async () => {
                    setShowSaveMenu(false);
                    if (!canvasViewportRef.current) return;
                    setIsExporting(true);
                    try {
                      const { printIsolatedElement } = await import('../utils/universalExporter');
                      await printIsolatedElement(canvasViewportRef.current, {
                        orientation: 'landscape',
                        paperSize: 'a3',
                        title: isAr ? `مخطط الموقع — ${project.drawingNumber}` : `Site Plan — ${project.drawingNumber}`,
                      });
                    } finally {
                      setIsExporting(false);
                    }
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'طباعة العرض الحالي للمخطط' : 'Print Current Viewport'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setShowSaveMenu(false); onOpenPrintModal(); }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-900 dark:text-white"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{isAr ? 'استوديو الطباعة المتقدم' : 'Advanced Print Studio'}</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('gem:open-ai-assist', { detail: { section: 'plan' } }));
              }
            }}
            className="px-2 h-7 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            title={isAr ? 'فتح المساعد الذكي للمخطط' : 'Open Blueprint AI Assistant'}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isAr ? 'ذكاء' : 'AI'}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 h-7 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            title={isAr ? 'ملء الشاشة' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* 2. Auto-Contextual CAD Properties Strip */}
      {propertiesStripVisible && (
        <div
          className="bg-[var(--card)] border-b border-[var(--border)] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] z-20 no-print text-[var(--foreground)]"
          data-export-ignore="true"
        >
          {/* Draw Target Mode + Sticky Lock */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center bg-[var(--muted)] border border-[var(--border)] rounded-md p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setDrawTarget('new_obs')}
                className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  drawTarget === 'new_obs' ? 'gem-accent-bg text-white' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {isAr ? 'ملاحظة جديدة' : 'New Snag'}
              </button>
              <button
                type="button"
                onClick={() => setDrawTarget('attach_selected')}
                className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  drawTarget === 'attach_selected'
                    ? 'bg-sky-600 text-white'
                    : selectedPinObs
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
                title={
                  selectedPinObs
                    ? `${isAr ? 'إرفاق أشكال إضافية للملاحظة' : 'Attach to'} ${selectedPinObs.serialNumber}`
                    : isAr ? 'حدد دبوساً أولاً لإرفاق أشكال متعددة له' : 'Select a pin first'
                }
              >
                {selectedPinObs
                  ? isAr
                    ? `إرفاق بـ ${selectedPinObs.serialNumber}`
                    : `Attach (${selectedPinObs.serialNumber})`
                  : isAr
                  ? 'إضافة للمحددة'
                  : 'Attach Snag'}
              </button>
              <button
                type="button"
                onClick={() => setDrawTarget('free_sketch')}
                className={`px-2 py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  drawTarget === 'free_sketch' ? 'bg-emerald-600 text-white' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {isAr ? 'رسم وتلوين مباشر' : 'Direct Sketch'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStickyTool(v => !v)}
              className={`px-2 py-1 rounded-md border font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                stickyTool
                  ? 'bg-blue-600/15 border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'bg-[var(--muted)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
              title={isAr ? 'تثبيت الأداة للرسم المتكرر بدون إعادة اختيار' : 'Keep tool locked after each shape'}
            >
              {stickyTool ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isAr ? 'تثبيت الأداة' : 'Sticky'}</span>
            </button>
          </div>

          {/* Swatches, Stroke, Fill, Opacity, Hatch, Line Style, Glow */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[var(--muted)] px-2 py-1 rounded-md border border-[var(--border)]">
              {QUICK_SWATCHES.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setDrawColor(c);
                    setDrawFillColor(c);
                  }}
                  className={`w-4 h-4 rounded-full border transition-transform ${
                    drawColor === c ? 'border-[var(--foreground)] scale-115 ring-1 ring-blue-400' : 'border-slate-400 dark:border-slate-700'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <input
                type="color"
                value={drawColor}
                onChange={e => setDrawColor(e.target.value)}
                className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                title={isAr ? 'لون الإطار' : 'Stroke Color'}
              />
              <input
                type="color"
                value={drawFillColor}
                onChange={e => setDrawFillColor(e.target.value)}
                className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                title={isAr ? 'لون التعبئة' : 'Fill Color'}
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[var(--muted)] px-2 py-1 rounded-md border border-[var(--border)]">
              <span className="text-[var(--muted-foreground)]">{isAr ? 'شفافية:' : 'Opacity:'}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(drawFillOpacity * 100)}
                onChange={e => setDrawFillOpacity(Number(e.target.value) / 100)}
                className="w-16 accent-blue-600 cursor-pointer"
              />
              <span className="font-code gem-accent-text w-7 text-end tabular-nums">
                {Math.round(drawFillOpacity * 100)}%
              </span>
            </div>

            <select
              value={drawHatch}
              onChange={e => setDrawHatch(e.target.value as 'none' | 'diagonal' | 'cross' | 'dots')}
              className="bg-[var(--muted)] border border-[var(--border)] rounded-md px-2 py-1 text-[var(--foreground)] font-semibold"
              title={isAr ? 'نمط التهشير CAD' : 'Hatch Pattern'}
            >
              <option value="none">{isAr ? 'تعبئة عادية' : 'Solid'}</option>
              <option value="diagonal">{isAr ? 'تهشير مائل CAD' : 'Diagonal'}</option>
              <option value="cross">{isAr ? 'تهشير شبكي' : 'Cross'}</option>
              <option value="dots">{isAr ? 'نقطي' : 'Dots'}</option>
            </select>

            <div className="flex items-center gap-1.5 bg-[var(--muted)] px-2 py-1 rounded-md border border-[var(--border)]">
              <span className="text-[var(--muted-foreground)]">{isAr ? 'السُمك:' : 'Stroke:'}</span>
              <input
                type="range"
                min={1}
                max={16}
                step={0.5}
                value={drawStrokeWidth}
                onChange={e => setDrawStrokeWidth(Number(e.target.value))}
                className="w-20 accent-blue-600 cursor-pointer"
              />
              <span className="font-code gem-accent-text w-9 text-end tabular-nums">{drawStrokeWidth}px</span>
              <div className="hidden xl:flex items-center gap-0.5 ps-1 border-s border-[var(--border)]">
                {[1, 2.5, 5, 8, 12].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDrawStrokeWidth(preset)}
                    className={`px-1 py-0.5 rounded text-[10px] font-code tabular-nums ${
                      drawStrokeWidth === preset ? 'gem-accent-bg text-white' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={drawLineStyle}
              onChange={e => setDrawLineStyle(e.target.value as 'solid' | 'dashed' | 'dotted' | 'dash_dot')}
              className="bg-[var(--muted)] border border-[var(--border)] rounded-md px-1.5 py-1 text-[var(--foreground)]"
              title={isAr ? 'نمط الخط' : 'Line Style'}
            >
              <option value="solid">{isAr ? 'متصل' : 'Solid'}</option>
              <option value="dashed">{isAr ? 'متقطع' : 'Dashed'}</option>
              <option value="dotted">{isAr ? 'منقط' : 'Dotted'}</option>
              <option value="dash_dot">{isAr ? 'شرطة-نقطة (محور)' : 'Dash-Dot'}</option>
            </select>

            <button
              type="button"
              onClick={() => setDrawGlow(g => !g)}
              className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
                drawGlow ? 'bg-blue-600/20 border-blue-500 text-blue-600 dark:text-blue-300' : 'bg-[var(--muted)] border-[var(--border)] text-[var(--muted-foreground)]'
              }`}
              title={isAr ? 'إضاءة هندسية Glow' : 'Glow'}
            >
              <Sparkles className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {planNotice && (
        <div className="bg-[var(--primary-soft)] border-b border-[var(--border)] px-4 py-1.5 text-xs text-[var(--foreground)] flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 gem-accent-text shrink-0" />
            <span>{planNotice}</span>
          </div>
          <button type="button" onClick={() => setPlanNotice(null)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-0.5"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* 3. Main Viewport Split: Interactive Blueprint Canvas + Optional Layers/Fly-To Drawer */}
      <div className="relative flex-1 flex overflow-hidden min-h-0">
        {/* Blueprint Canvas Viewport */}
        <div
          ref={canvasViewportRef}
          className={`relative flex-1 bg-slate-950 overflow-hidden select-none ${
            drawMode === 'select'
              ? 'cursor-default'
              : drawMode
              ? 'cursor-crosshair'
              : isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => setIsDragging(false)}
          onClick={handlePlanClick}
          onDoubleClick={handlePlanDoubleClick}
        >
          {/* Active Drawing Banner */}
          {drawMode && (
            <div
              className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-white/95 dark:bg-[#0F1623]/95 border border-[var(--primary)]/50 text-slate-900 dark:text-white px-4 py-2 rounded-lg shadow-[var(--shadow-pop)] flex flex-wrap items-center gap-2.5 text-xs font-semibold no-print"
              data-export-ignore="true"
              onClick={e => e.stopPropagation()}
              onMouseDown={e => e.stopPropagation()}
            >
              <span>
                {drawMode === 'select' && (isAr ? 'وضع التحديد والتحريك: اسحب أي دبوس أو شكل لتعديل موقعه وأبعاده' : 'Select & Drag: drag any pin or shape to adjust')}
                {drawMode === 'eraser' && (isAr ? 'اضغط على أي شكل أو دبوس لمسحه (قابل للتراجع)' : 'Click any shape or pin to erase')}
                {drawMode === 'pin' && (isAr ? 'انقر على النقطة المحددة على المخطط لإسقاط الدبوس' : 'Click blueprint to place pin')}
                {drawMode === 'calibrate_ruler' && (isAr ? 'اسحب خطاً بين نقطتين معروفتَي الطول ثم أدخل المسافة بالمتر' : 'Drag between two known points to calibrate meters')}
                {(drawMode === 'callout' || drawMode === 'stamp_badge') &&
                  (isAr ? 'اكتب النص ثم اسحب على المخطط لتحديد الحجم والموقع' : 'Type label then drag on plan')}
                {isDragShapeMode(drawMode) && drawMode !== 'calibrate_ruler' && drawMode !== 'callout' && drawMode !== 'stamp_badge' &&
                  (isAr ? 'اضغط واسحب على المخطط لرسم الشكل باللون والسُمك المختار' : 'Drag on blueprint to draw shape')}
                {drawMode === 'text' && (isAr ? 'اكتب النص ثم انقر على موقعه بالمخطط:' : 'Type text then click plan location:')}
                {(drawMode === 'polygon' || drawMode === 'area_measure' || drawMode === 'polyline') &&
                  (isAr
                    ? `انقر لإضافة نقاط (${draftPoints.length} نقاط) — انقر مرتين أو اضغط إنهاء`
                    : `Click vertices (${draftPoints.length}) — double click or press Finish`)}
              </span>

              {(drawMode === 'text' || drawMode === 'textbox' || drawMode === 'callout' || drawMode === 'stamp_badge') && (
                <input
                  type="text"
                  value={pendingTextLabel}
                  onChange={e => setPendingTextLabel(e.target.value)}
                  placeholder={drawMode === 'stamp_badge' ? (isAr ? 'نص الختم...' : 'Stamp text...') : (isAr ? 'اكتب نص التعليق...' : 'Enter label...')}
                  className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 w-40"
                />
              )}

              {(drawMode === 'polygon' || drawMode === 'area_measure' || drawMode === 'polyline') &&
                draftPoints.length >= (drawMode === 'polyline' ? 2 : 3) && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    finishMultiPointShape();
                  }}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إنهاء الرسم' : 'Finish'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setDrawMode(null);
                  setDraftPoints([]);
                  setIsDrawingDrag(false);
                }}
                className="px-2 py-1 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isAr ? 'إنهاء الأداة' : 'Done'}</span>
              </button>
            </div>
          )}

          {/* Compact Bottom-Left Canvas Navigator HUD: Zoom + Presets + Pin Stepper + Quick Status */}
          <div
            className="absolute bottom-4 left-4 z-30 flex flex-wrap items-center gap-1.5 bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 shadow-[var(--shadow-pop)] text-slate-800 dark:text-white no-print max-w-[92vw]"
            data-export-ignore="true"
            onClick={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
          >
            <button onClick={() => handleZoomStep(0.78)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800" title={isAr ? 'تصغير' : 'Zoom Out'}>
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-code text-xs font-semibold gem-accent-text min-w-[42px] text-center tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <button onClick={() => handleZoomStep(1.28)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800" title={isAr ? 'تكبير حتى 2400%' : 'Zoom In'}>
              <ZoomIn className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-0.5 ps-1 border-s border-slate-200 dark:border-slate-700 text-[10px] font-code">
              <button type="button" onClick={handleResetView} className={`px-1.5 py-0.5 rounded font-semibold ${Math.abs(scale - 1) < 0.05 ? 'gem-accent-bg text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                {isAr ? 'ملاءمة' : 'Fit'}
              </button>
              <button type="button" onClick={() => setZoomPreset(2)} className={`px-1.5 py-0.5 rounded font-semibold ${Math.abs(scale - 2) < 0.15 ? 'gem-accent-bg text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                200%
              </button>
              <button type="button" onClick={() => setZoomPreset(4)} className={`px-1.5 py-0.5 rounded font-semibold ${Math.abs(scale - 4) < 0.25 ? 'gem-accent-bg text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                400%
              </button>
            </div>

            {filteredObservations.length > 0 && (
              <>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                <div className="flex items-center gap-0.5 text-[11px]" dir="ltr">
                  <button
                    type="button"
                    onClick={() => stepPinFocus(-1)}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={isAr ? 'الملاحظة السابقة' : 'Previous Pin'}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-code text-[10px] font-semibold px-1 tabular-nums text-slate-600 dark:text-slate-300">
                    {(() => {
                      const idx = selectedPinObs ? filteredObservations.findIndex(o => o.id === selectedPinObs.id) : -1;
                      return idx >= 0 ? `${idx + 1}/${filteredObservations.length}` : `${filteredObservations.length}`;
                    })()}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepPinFocus(1)}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    title={isAr ? 'الملاحظة التالية' : 'Next Pin'}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}

            <div className="hidden lg:flex items-center gap-0.5 ps-1 border-s border-slate-200 dark:border-slate-700 text-[10px]">
              {[
                { id: 'all', labelAr: 'الكل', labelEn: 'All' },
                { id: 'open', labelAr: 'مفتوحة', labelEn: 'Open' },
                { id: 'overdue', labelAr: 'متأخرة', labelEn: 'Overdue' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setFilterStatus(st.id)}
                  className={`px-1.5 py-0.5 rounded font-semibold transition-colors ${
                    filterStatus === st.id
                      ? st.id === 'overdue'
                        ? 'bg-rose-600 text-white'
                        : 'gem-accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isAr ? st.labelAr : st.labelEn}
                </button>
              ))}
            </div>

            {cursorImgPt && (
              <>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5 hidden xl:block" />
                <span className="hidden xl:inline font-code text-[10px] text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
                  {cursorImgPt.x.toFixed(1)}, {cursorImgPt.y.toFixed(1)}%
                </span>
              </>
            )}
            {blueprintWidthMeters && (
              <>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                <span className="px-1 text-[10px] font-code text-emerald-600 dark:text-emerald-300 font-semibold tabular-nums" title={isAr ? 'عرض المخطط المعاير بالمتر' : 'Calibrated Width'}>
                  {blueprintWidthMeters.toFixed(1)}m
                </span>
              </>
            )}
          </div>

          {/* Clickable Discipline Layer Filter Legend (bottom right) */}
          {!selectedPinObs && (
            <div
              className="hidden md:flex absolute bottom-4 right-4 z-20 items-center gap-1 bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl px-2 py-1.5 shadow-[var(--shadow-pop)] text-[11px] max-w-[46vw] overflow-x-auto no-print"
              data-export-ignore="true"
              onClick={e => e.stopPropagation()}
              onMouseDown={e => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setFilterDiscipline('all')}
                className={`px-2 py-1 rounded-md font-semibold shrink-0 transition-colors ${
                  filterDiscipline === 'all' ? 'gem-accent-bg text-white' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isAr ? `الكل (${observations.length})` : `All (${observations.length})`}
              </button>
              {disciplines.map(d => {
                const count = observations.filter(o => o.disciplineId === d.id).length;
                if (count === 0) return null;
                const active = filterDiscipline === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setFilterDiscipline(prev => (prev === d.id ? 'all' : d.id))}
                    className={`px-2 py-1 rounded-md font-semibold shrink-0 flex items-center gap-1.5 transition-colors border ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-800 text-white border-blue-500'
                        : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                    <span className="font-mono">{d.code}</span>
                    <span className="opacity-70 font-mono text-[10px] tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Transform Container - GPU-locked */}
          <div
            className="absolute inset-0 flex items-center justify-center origin-center"
            style={{
              transform: `translate3d(${position.x}px, ${position.y}px, 0) scale(${scale})`,
            }}
          >
            <div className="relative block leading-none" style={fittedImgStyle}>
              <img
                ref={imageRef}
                src={project.blueprintUrl?.trim() || '/assets/aistudio/______e3f46fda.jfif'}
                alt="Grand Egyptian Museum Master Plan"
                onLoad={e => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
                className={
                  fittedImgStyle
                    ? 'w-full h-full pointer-events-none select-none rounded shadow-2xl block'
                    : 'max-h-[76vh] max-w-full w-auto h-auto pointer-events-none select-none rounded shadow-2xl block'
                }
                draggable={false}
              />

              {/* Saved & Draft Vector Shapes + Sketch Layer + CAD Grid */}
              {!ghostMode && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none z-10"
                >
                  <defs>
                    <filter id="pinGlowFilter" x="-30%" y="-30%" width="160%" height="160%">
                      <feDropShadow dx="0" dy="0" stdDeviation="0.45" floodColor="#f59e0b" floodOpacity="0.9" />
                    </filter>
                    <pattern id="cadHatchDiag" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <line x1="0" y1="0" x2="0" y2="2" stroke="#f59e0b" strokeWidth="0.45" />
                    </pattern>
                    <pattern id="cadHatchCross" width="2.2" height="2.2" patternUnits="userSpaceOnUse">
                      <path d="M 0 0 L 2.2 2.2 M 2.2 0 L 0 2.2" stroke="#0284c7" strokeWidth="0.35" />
                    </pattern>
                    <pattern id="cadHatchDots" width="1.8" height="1.8" patternUnits="userSpaceOnUse">
                      <circle cx="0.9" cy="0.9" r="0.32" fill="#dc2626" />
                    </pattern>
                    <pattern id="cadBlueprintGrid" width="5" height="5" patternUnits="userSpaceOnUse">
                      <path d="M 5 0 L 0 0 0 5" fill="none" stroke="rgba(56, 189, 248, 0.28)" strokeWidth="0.18" />
                    </pattern>
                  </defs>

                  {layerGrid && <rect x="0" y="0" width="100" height="100" fill="url(#cadBlueprintGrid)" />}

                  {/* Direct Sketch Markups Layer */}
                  {layerSketch &&
                    sketchMarkups.map((sk, idx) =>
                      renderVectorShape(sk, {
                        key: `sk-${sk.id || idx}`,
                        targetType: 'sketch',
                      })
                    )}

                  {/* Observation Shapes + Extra Attached Shapes */}
                  {layerShapes &&
                    filteredObservations.map(obs => {
                      const disc = discMap.get(obs.disciplineId);
                      return (
                        <React.Fragment key={`obs-shapes-${obs.id}`}>
                          {obs.annotationShape &&
                            renderVectorShape(obs.annotationShape, {
                              key: `shape-${obs.id}`,
                              targetType: 'obs_shape',
                              obs,
                              disc,
                            })}
                          {obs.extraShapes?.map((ex, eIdx) =>
                            renderVectorShape(ex, {
                              key: `extra-${obs.id}-${eIdx}`,
                              targetType: 'obs_extra',
                              obs,
                              extraIndex: eIdx,
                              disc,
                            })
                          )}
                        </React.Fragment>
                      );
                    })}

                  {/* Draft Shape Previews */}
                  {(drawMode === 'rect' ||
                    drawMode === 'highlight_area' ||
                    drawMode === 'water_area' ||
                    drawMode === 'hazard_zone' ||
                    drawMode === 'textbox' ||
                    drawMode === 'stamp_badge') &&
                    draftPoints.length === 2 && (
                      <rect
                        x={Math.min(draftPoints[0].x, draftPoints[1].x)}
                        y={Math.min(draftPoints[0].y, draftPoints[1].y)}
                        width={Math.abs(draftPoints[1].x - draftPoints[0].x)}
                        height={Math.abs(draftPoints[1].y - draftPoints[0].y)}
                        fill={drawFillColor}
                        fillOpacity={drawMode === 'stamp_badge' ? 0.85 : drawFillOpacity}
                        stroke={drawColor}
                        strokeOpacity={drawStrokeOpacity}
                        strokeWidth={drawStrokeWidth}
                        strokeDasharray="4 2"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  {drawMode === 'cloud' && draftPoints.length === 2 && (
                    <path
                      d={buildRevisionCloudPath(
                        Math.min(draftPoints[0].x, draftPoints[1].x),
                        Math.min(draftPoints[0].y, draftPoints[1].y),
                        Math.abs(draftPoints[1].x - draftPoints[0].x),
                        Math.abs(draftPoints[1].y - draftPoints[0].y)
                      )}
                      fill={drawFillColor}
                      fillOpacity={drawFillOpacity}
                      stroke={drawColor}
                      strokeOpacity={drawStrokeOpacity}
                      strokeWidth={drawStrokeWidth}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {drawMode === 'triangle' &&
                    draftPoints.length === 2 &&
                    (() => {
                      const [p0, p1] = draftPoints;
                      return (
                        <polygon
                          points={`${(p0.x + p1.x) / 2},${Math.min(p0.y, p1.y)} ${Math.max(p0.x, p1.x)},${Math.max(p0.y, p1.y)} ${Math.min(p0.x, p1.x)},${Math.max(p0.y, p1.y)}`}
                          fill={drawFillColor}
                          fillOpacity={drawFillOpacity}
                          stroke={drawColor}
                          strokeOpacity={drawStrokeOpacity}
                          strokeWidth={drawStrokeWidth}
                          strokeDasharray="4 2"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })()}
                  {drawMode === 'diamond' &&
                    draftPoints.length === 2 &&
                    (() => {
                      const [p0, p1] = draftPoints;
                      const mx = (p0.x + p1.x) / 2;
                      const my = (p0.y + p1.y) / 2;
                      return (
                        <polygon
                          points={`${mx},${Math.min(p0.y, p1.y)} ${Math.max(p0.x, p1.x)},${my} ${mx},${Math.max(p0.y, p1.y)} ${Math.min(p0.x, p1.x)},${my}`}
                          fill={drawFillColor}
                          fillOpacity={drawFillOpacity}
                          stroke={drawColor}
                          strokeOpacity={drawStrokeOpacity}
                          strokeWidth={drawStrokeWidth}
                          strokeDasharray="4 2"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })()}
                  {drawMode === 'star' && draftPoints.length === 2 && (
                    <polygon
                      points={buildStarPointsString(draftPoints[0], draftPoints[1])}
                      fill={drawFillColor}
                      fillOpacity={drawFillOpacity}
                      stroke={drawColor}
                      strokeOpacity={drawStrokeOpacity}
                      strokeWidth={drawStrokeWidth}
                      strokeDasharray="4 2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {drawMode === 'circle' && draftPoints.length === 2 && (
                    <circle
                      cx={draftPoints[0].x}
                      cy={draftPoints[0].y}
                      r={Math.hypot(draftPoints[1].x - draftPoints[0].x, draftPoints[1].y - draftPoints[0].y)}
                      fill={drawFillColor}
                      fillOpacity={drawFillOpacity}
                      stroke={drawColor}
                      strokeOpacity={drawStrokeOpacity}
                      strokeWidth={drawStrokeWidth}
                      strokeDasharray="4 2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {drawMode === 'ellipse' && draftPoints.length === 2 && (
                    <ellipse
                      cx={(draftPoints[0].x + draftPoints[1].x) / 2}
                      cy={(draftPoints[0].y + draftPoints[1].y) / 2}
                      rx={Math.max(0.4, Math.abs(draftPoints[1].x - draftPoints[0].x) / 2)}
                      ry={Math.max(0.4, Math.abs(draftPoints[1].y - draftPoints[0].y) / 2)}
                      fill={drawFillColor}
                      fillOpacity={drawFillOpacity}
                      stroke={drawColor}
                      strokeOpacity={drawStrokeOpacity}
                      strokeWidth={drawStrokeWidth}
                      strokeDasharray="4 2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {drawMode === 'check_mark' &&
                    draftPoints.length === 2 &&
                    (() => {
                      const rx = Math.min(draftPoints[0].x, draftPoints[1].x);
                      const ry = Math.min(draftPoints[0].y, draftPoints[1].y);
                      const rw = Math.abs(draftPoints[1].x - draftPoints[0].x);
                      const rh = Math.abs(draftPoints[1].y - draftPoints[0].y);
                      return (
                        <polyline
                          points={`${rx + rw * 0.14},${ry + rh * 0.54} ${rx + rw * 0.42},${ry + rh * 0.82} ${rx + rw * 0.88},${ry + rh * 0.18}`}
                          fill="none"
                          stroke={drawColor}
                          strokeOpacity={drawStrokeOpacity}
                          strokeWidth={Math.max(2, drawStrokeWidth)}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })()}
                  {drawMode === 'cross_mark' &&
                    draftPoints.length === 2 &&
                    (() => {
                      const rx = Math.min(draftPoints[0].x, draftPoints[1].x);
                      const ry = Math.min(draftPoints[0].y, draftPoints[1].y);
                      const rw = Math.abs(draftPoints[1].x - draftPoints[0].x);
                      const rh = Math.abs(draftPoints[1].y - draftPoints[0].y);
                      return (
                        <g stroke={drawColor} strokeOpacity={drawStrokeOpacity} strokeWidth={Math.max(2, drawStrokeWidth)} vectorEffect="non-scaling-stroke">
                          <line x1={rx + rw * 0.18} y1={ry + rh * 0.18} x2={rx + rw * 0.82} y2={ry + rh * 0.82} />
                          <line x1={rx + rw * 0.82} y1={ry + rh * 0.18} x2={rx + rw * 0.18} y2={ry + rh * 0.82} />
                        </g>
                      );
                    })()}
                  {(drawMode === 'line' ||
                    drawMode === 'arrow' ||
                    drawMode === 'double_arrow' ||
                    drawMode === 'callout' ||
                    drawMode === 'ruler' ||
                    drawMode === 'dimension' ||
                    drawMode === 'centerline' ||
                    drawMode === 'calibrate_ruler') &&
                    draftPoints.length === 2 &&
                    (() => {
                      const [dp0, dp1] = draftPoints;
                      const liveRuler =
                        drawMode === 'ruler' || drawMode === 'dimension' || drawMode === 'calibrate_ruler'
                          ? computeCalibratedDistanceLabel(
                              dp0,
                              dp1,
                              drawMode === 'calibrate_ruler' ? undefined : blueprintWidthMeters,
                              aspectRatio,
                              isAr
                            )
                          : null;
                      const mx = (dp0.x + dp1.x) / 2;
                      const my = (dp0.y + dp1.y) / 2;
                      return (
                        <g>
                          <line
                            x1={dp0.x}
                            y1={dp0.y}
                            x2={dp1.x}
                            y2={dp1.y}
                            stroke={drawMode === 'calibrate_ruler' ? '#10b981' : drawColor}
                            strokeOpacity={drawStrokeOpacity}
                            strokeWidth={drawStrokeWidth}
                            strokeDasharray={drawMode === 'centerline' ? '4.5 1.4 0.9 1.4' : '4 2'}
                            vectorEffect="non-scaling-stroke"
                          />
                          {drawMode === 'callout' && (
                            <rect
                              x={dp0.x - 4}
                              y={dp0.y - 1.4}
                              width={8}
                              height={2.8}
                              rx={0.5}
                              fill="#0f172a"
                              stroke={drawColor}
                              strokeWidth="1.5"
                              vectorEffect="non-scaling-stroke"
                            />
                          )}
                          {liveRuler && (
                            <>
                              <rect x={mx - 3.4} y={my - 1.5} width="6.8" height="2.8" rx="0.6" fill="#0f172a" stroke="#60a5fa" strokeWidth="0.3" />
                              <text x={mx} y={my + 0.35} textAnchor="middle" fill="#60a5fa" fontSize="1.35" fontWeight="bold" fontFamily="monospace">
                                {liveRuler}
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })()}
                  {drawMode === 'freehand' && draftPoints.length >= 2 && (
                    <path
                      d={pointsToSmoothSvgPath(draftPoints)}
                      fill="none"
                      stroke={drawColor}
                      strokeOpacity={drawStrokeOpacity}
                      strokeWidth={drawStrokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {(drawMode === 'polygon' || drawMode === 'area_measure' || drawMode === 'polyline') && draftPoints.length >= 1 && (
                    <>
                      {drawMode === 'polyline' ? (
                        <polyline
                          points={draftPoints.map(p => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke={drawColor}
                          strokeWidth={drawStrokeWidth}
                          vectorEffect="non-scaling-stroke"
                        />
                      ) : (
                        <polygon
                          points={draftPoints.map(p => `${p.x},${p.y}`).join(' ')}
                          fill={draftPoints.length >= 3 ? drawFillColor : 'none'}
                          fillOpacity={drawFillOpacity}
                          stroke={drawColor}
                          strokeWidth={drawStrokeWidth}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {draftPoints.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={0.65}
                          fill="#ffffff"
                          stroke={drawColor}
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {drawMode === 'area_measure' &&
                        draftPoints.length >= 3 &&
                        (() => {
                          const cx = draftPoints.reduce((s, p) => s + p.x, 0) / draftPoints.length;
                          const cy = draftPoints.reduce((s, p) => s + p.y, 0) / draftPoints.length;
                          const lbl = computeCalibratedAreaLabel(draftPoints, blueprintWidthMeters, aspectRatio, isAr);
                          return (
                            <g>
                              <rect x={cx - 4.2} y={cy - 1.5} width="8.4" height="3" rx="0.5" fill="#0f172a" stroke="#60a5fa" strokeWidth="0.3" />
                              <text x={cx} y={cy + 0.45} textAnchor="middle" fill="#60a5fa" fontSize="1.35" fontWeight="bold" fontFamily="monospace">
                                {lbl}
                              </text>
                            </g>
                          );
                        })()}
                    </>
                  )}
                </svg>
              )}

              {/* Locked / Draggable Pins Layer */}
              {!ghostMode &&
                layerPins &&
                filteredObservations.map(obs => {
                  const disc = discMap.get(obs.disciplineId);
                  const isSelected = selectedPinObs?.id === obs.id;
                  const isCenterAnchored = pinShape === 'bullseye' || pinShape === 'crosshair';
                  const labelText = getPinLabel(obs, disc);
                  const overdue = isObservationOverdue(obs);
                  const workflowRingColor =
                    obs.status === 'closed'
                      ? '#059669'
                      : obs.status === 'verified'
                      ? '#2563eb'
                      : obs.status === 'in_progress' || obs.status === 'distributed'
                      ? '#0284c7'
                      : obs.status === 'disputed'
                      ? '#9333ea'
                      : '#dc2626';
                  const displayPin =
                    draggingPinState?.obsId === obs.id
                      ? draggingPinState.pin
                      : liveShapeDrag?.obsId === obs.id && liveShapeDrag.pin
                      ? liveShapeDrag.pin
                      : obs.pin;

                  return (
                    <div
                      key={obs.id}
                      onMouseDown={e => {
                        if (drawMode === 'select' && onUpdateObservation) {
                          e.stopPropagation();
                          setHoveredPin(null);
                          setSelectedPinObs(obs);
                          setShowPinPopover(true);
                          setDraggingPinState({ obsId: obs.id, pin: obs.pin });
                        }
                      }}
                      onClick={e => {
                        e.stopPropagation();
                        setHoveredPin(null);
                        if (drawMode === 'eraser') {
                          handleEraseTarget(obs);
                          return;
                        }
                        setSelectedSketchId(null);
                        setConfirmDeletePin(false);
                        setSelectedPinObs(obs);
                        setShowPinPopover(true);
                        setInlineCustomText(obs.pinCustomText || '');
                        setInlineShapeText(obs.annotationShape?.textContent || obs.annotationShape?.text || '');
                      }}
                      onMouseEnter={e => {
                        if (isDragging || isDrawingDrag || activeShapeEdit || draggingPinState) return;
                        setHoveredPin({ obs, clientX: e.clientX, clientY: e.clientY });
                      }}
                      onMouseMove={e => {
                        if (hoveredPin?.obs.id === obs.id) {
                          setHoveredPin({ obs, clientX: e.clientX, clientY: e.clientY });
                        }
                      }}
                      onMouseLeave={() => setHoveredPin(prev => (prev?.obs.id === obs.id ? null : prev))}
                      className={`absolute group ${drawMode === 'select' ? 'cursor-move' : 'cursor-pointer'} ${
                        isSelected ? 'z-30' : 'z-20'
                      }`}
                      style={{
                        left: `${displayPin.x}%`,
                        top: `${displayPin.y}%`,
                        transformOrigin: isCenterAnchored ? 'center center' : 'center bottom',
                        transform: `translate(${isCenterAnchored ? '-50%, -50%' : '-50%, -100%'}) scale(${pinInvScale})`,
                      }}
                    >
                      {overdue && (
                        <span
                          className="absolute inset-0 -m-1 rounded-full ring-2 ring-rose-500/90 pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="absolute -top-1 -end-1 w-2.5 h-2.5 rounded-full border border-white shadow-xs pointer-events-none z-10"
                        style={{ backgroundColor: workflowRingColor }}
                        title={obs.status}
                      />
                      {labelText && (
                        <div
                          className={`absolute bottom-[calc(100%+3px)] left-1/2 -translate-x-1/2 rounded-md font-mono font-bold text-white shadow-lg whitespace-nowrap border pointer-events-none transition-opacity duration-150 ${labelFontClass} ${
                            alwaysShowLabels || isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: isSelected ? '#2563eb' : '#0f172a',
                            borderColor: overdue ? '#f43f5e' : 'rgba(255,255,255,0.8)',
                          }}
                        >
                          <span>{labelText}</span>
                        </div>
                      )}
                      {renderPinShape(obs, disc)}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Click Pin Quick-Preview Popover Card */}
          {selectedPinObs && showPinPopover && !draggingPinState && (() => {
            const pDisc = discMap.get(selectedPinObs.disciplineId);
            const pSt = getStatusLabel(selectedPinObs.status);
            const pOverdue = isObservationOverdue(selectedPinObs);
            const pSla = computeObservationSla(selectedPinObs);
            const thumb = (
              selectedPinObs.photos?.[0]?.markedUpUrl ||
              selectedPinObs.photos?.[0]?.annotatedUrl ||
              selectedPinObs.photos?.[0]?.originalUrl ||
              ''
            ).trim();
            return (
              <div
                className="absolute bottom-4 start-4 z-30 w-80 max-w-[calc(100vw-2rem)] bg-white/96 dark:bg-[#0F1623]/96 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl shadow-[var(--shadow-pop)] p-3 text-xs text-slate-800 dark:text-slate-100 space-y-2.5 no-print"
                data-export-ignore="true"
                dir={isAr ? 'rtl' : 'ltr'}
                onClick={e => e.stopPropagation()}
                onMouseDown={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="px-2 py-0.5 rounded font-code font-semibold text-white shrink-0"
                      style={{ backgroundColor: pDisc?.color || '#2563eb' }}
                    >
                      {selectedPinObs.serialNumber}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${pSt.bg} ${pSt.color}`}>
                      {isAr ? pSt.textAr : pSt.textEn}
                    </span>
                    {pOverdue && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold">
                        {isAr ? `متأخرة ${pSla.overdueDays}ي` : `${pSla.overdueDays}d late`}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPinPopover(false)}
                    className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded"
                    aria-label={isAr ? 'إخفاء المعاينة السريعة' : 'Dismiss preview'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-start gap-2.5">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={selectedPinObs.serialNumber}
                      className="w-16 h-16 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"
                      onClick={() => onSelectObservation(selectedPinObs)}
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                      <Camera className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-white line-clamp-2">{selectedPinObs.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {selectedPinObs.locationZone}
                      {(selectedPinObs.assignedTo || selectedPinObs.contractor)
                        ? ` · ${selectedPinObs.assignedTo || selectedPinObs.contractor}`
                        : ''}
                    </div>
                    <div className="text-[10px] font-code text-slate-500 dark:text-slate-400">
                      {isAr ? 'الموعد:' : 'Due:'} {selectedPinObs.dueDate || pSla.dueDateIso}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectObservation(selectedPinObs)}
                    className="flex-1 py-1.5 px-2.5 rounded-md gem-accent-bg text-white font-semibold flex items-center justify-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isAr ? 'التفاصيل' : 'Open Card'}</span>
                  </button>
                  {selectedPinObs.status !== 'verified' && selectedPinObs.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => {
                        onQuickStatusChange(selectedPinObs.id, 'verified');
                        setSelectedPinObs(prev => (prev ? { ...prev, status: 'verified' } : null));
                      }}
                      className="py-1.5 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحقق' : 'Verify'}</span>
                    </button>
                  )}
                  {selectedPinObs.status === 'verified' && (
                    <button
                      type="button"
                      onClick={() => {
                        onQuickStatusChange(selectedPinObs.id, 'closed');
                        setSelectedPinObs(prev => (prev ? { ...prev, status: 'closed' } : null));
                      }}
                      className="py-1.5 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إغلاق' : 'Close'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Interactive Hover Preview Popover Card */}
          {hoveredPin &&
            hoveredPin.obs.id !== selectedPinObs?.id &&
            (() => {
              const hObs = hoveredPin.obs;
              const hDisc = discMap.get(hObs.disciplineId);
              const hSt = getStatusLabel(hObs.status);
              const hPhotos = (hObs.photos || []).slice(0, 2);
              const vpW = typeof window !== 'undefined' ? window.innerWidth : 1280;
              const vpH = typeof window !== 'undefined' ? window.innerHeight : 800;
              const cardLeft = Math.min(Math.max(12, hoveredPin.clientX + 14), vpW - 310);
              const cardTop = Math.min(Math.max(12, hoveredPin.clientY - 24), vpH - 260);
              return (
                <div
                  className="fixed z-50 w-[290px] bg-white/96 dark:bg-[#0F1623]/96 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-3 text-slate-800 dark:text-slate-100 pointer-events-none"
                  style={{ left: `${cardLeft}px`, top: `${cardTop}px` }}
                  dir={isAr ? 'rtl' : 'ltr'}
                >
                  <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-code font-semibold text-white" style={{ backgroundColor: hDisc?.color || '#2563eb' }}>
                        {hObs.serialNumber}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[115px]">
                        {isAr ? hDisc?.nameAr : hDisc?.nameEn}
                      </span>
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${hSt.bg} ${hSt.color}`}>
                      {isAr ? hSt.textAr : hSt.textEn}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">{hObs.title}</p>
                  {hObs.description && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{hObs.description}</p>}
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-blue-500 shrink-0" />
                      <span className="truncate">{hObs.locationZone}</span>
                    </span>
                    <span className="font-code text-slate-400 dark:text-slate-500 tabular-nums">
                      {hObs.pin.x.toFixed(1)}%, {hObs.pin.y.toFixed(1)}%
                    </span>
                  </div>
                  {hPhotos.length > 0 && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {hPhotos.map((ph, i) => {
                        const src = (ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
                        return (
                          <div key={ph.id || i} className="relative h-20 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
                            {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : null}
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-slate-950/85 text-[9px] text-blue-300 font-semibold">
                              {ph.stage === 'after'
                                ? (isAr ? 'بعد' : 'After')
                                : ph.stage === 'reopen'
                                ? (isAr ? 'إعادة' : 'Reopen')
                                : (isAr ? 'قبل' : 'Before')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Selected Sketch Inspector Bar (color, stroke width, lineStyle, delete) */}
          {selectedSketchId && !selectedPinObs && (() => {
            const selSk = sketchMarkups.find(s => s.id === selectedSketchId);
            if (!selSk) return null;
            return (
              <div
                className="absolute bottom-4 right-4 z-30 bg-white/95 dark:bg-[#0F1623]/95 backdrop-blur-md border border-emerald-500/60 rounded-lg shadow-[var(--shadow-pop)] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2.5 no-print"
                data-export-ignore="true"
                onClick={e => e.stopPropagation()}
                onMouseDown={e => e.stopPropagation()}
              >
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  {isAr ? 'رسم محدد' : 'Selected Sketch'}
                </span>
                <input
                  type="color"
                  value={selSk.strokeColor || '#2563eb'}
                  onChange={e =>
                    persistSketches(
                      sketchMarkups.map(s => (s.id === selectedSketchId ? { ...s, strokeColor: e.target.value, fillColor: e.target.value } : s)),
                      false
                    )
                  }
                  className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  title={isAr ? 'لون الرسم' : 'Color'}
                />
                <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-[#090D16] px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 text-[10px]">{isAr ? 'السُمك:' : 'Stroke:'}</span>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    step={0.5}
                    value={selSk.strokeWidth || 2.5}
                    onChange={e =>
                      persistSketches(
                        sketchMarkups.map(s => (s.id === selectedSketchId ? { ...s, strokeWidth: Number(e.target.value) } : s)),
                        false
                      )
                    }
                    className="w-20 accent-emerald-500 cursor-pointer"
                  />
                  <span className="font-code text-emerald-700 dark:text-emerald-300 text-[10px] w-8 tabular-nums">{selSk.strokeWidth || 2.5}px</span>
                </div>
                <select
                  value={selSk.lineStyle || 'solid'}
                  onChange={e =>
                    persistSketches(
                      sketchMarkups.map(s => (s.id === selectedSketchId ? { ...s, lineStyle: e.target.value as 'solid' | 'dashed' | 'dotted' | 'dash_dot' } : s)),
                      false
                    )
                  }
                  className="bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-[10px] text-slate-800 dark:text-slate-200"
                >
                  <option value="solid">{isAr ? 'متصل' : 'Solid'}</option>
                  <option value="dashed">{isAr ? 'متقطع' : 'Dashed'}</option>
                  <option value="dotted">{isAr ? 'منقط' : 'Dotted'}</option>
                  <option value="dash_dot">{isAr ? 'شرطة-نقطة' : 'Dash-Dot'}</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleEraseSketch(selectedSketchId)}
                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف' : 'Delete'}</span>
                </button>
                <button type="button" onClick={() => setSelectedSketchId(null)} className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-0.5">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })()}
        </div>

        {/* 4. Concept A Docked Side Drawer: Pin Detail Inspector OR CAD Layers & Navigator */}
        {(selectedPinObs || showLayersDrawer) && (
          <aside
            className="w-80 sm:w-[340px] bg-white dark:bg-[#0F1623] border-s border-slate-200 dark:border-slate-800 flex flex-col text-xs text-slate-800 dark:text-slate-200 shrink-0 no-print overflow-hidden"
            data-export-ignore="true"
            onClick={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
          >
          {selectedPinObs ? (
            <div className="flex flex-col h-full overflow-y-auto p-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="px-2 py-0.5 rounded text-xs font-mono font-semibold text-white shrink-0"
                    style={{
                      backgroundColor: discMap.get(selectedPinObs.disciplineId)?.color || '#2563eb',
                    }}
                  >
                    {selectedPinObs.serialNumber}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {isAr ? discMap.get(selectedPinObs.disciplineId)?.nameAr : discMap.get(selectedPinObs.disciplineId)?.nameEn}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPinObs(null)}
                  className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  title={isAr ? 'إغلاق المعاينة' : 'Close Inspector'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {(() => {
                const pinPhotoSrc = (
                  selectedPinObs.photos?.[0]?.markedUpUrl ||
                  selectedPinObs.photos?.[0]?.annotatedUrl ||
                  selectedPinObs.photos?.[0]?.originalUrl ||
                  ''
                ).trim();
                if (!pinPhotoSrc) return null;
                return (
                  <div className="mt-3 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[16/10] bg-slate-100 dark:bg-slate-900 shrink-0">
                    <img
                      src={pinPhotoSrc}
                      alt={selectedPinObs.serialNumber}
                      className="w-full h-full object-cover cursor-pointer"
                      onClick={() => onSelectObservation(selectedPinObs)}
                    />
                  </div>
                );
              })()}

              <div className="mt-3 space-y-1">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white line-clamp-2">{selectedPinObs.title}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 gem-accent-text" />
                  <span>{selectedPinObs.locationZone}</span>
                  <span className="font-mono text-[10px] text-slate-400 mr-auto tabular-nums">
                    ({selectedPinObs.pin.x.toFixed(1)}%, {selectedPinObs.pin.y.toFixed(1)}%)
                  </span>
                </p>
                {(selectedPinObs.assignedTo || selectedPinObs.dueDate || isObservationOverdue(selectedPinObs)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {(selectedPinObs.assignedTo || selectedPinObs.contractor) && (
                      <span>{selectedPinObs.assignedTo || selectedPinObs.contractor}</span>
                    )}
                    <span className="font-code tabular-nums">
                      {selectedPinObs.dueDate || computeObservationSla(selectedPinObs).dueDateIso}
                    </span>
                    {isObservationOverdue(selectedPinObs) && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold">
                        {isAr ? 'متأخرة' : 'Overdue'}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Inline Custom Pin Text Control */}
              {onUpdateObservation && (
                <div className="mt-3 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={inlineCustomText}
                    onChange={e => setInlineCustomText(e.target.value)}
                    placeholder={isAr ? 'نص مختصر يظهر على الدبوس...' : 'Custom pin label...'}
                    className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...selectedPinObs, pinCustomText: inlineCustomText.trim() || undefined };
                      onUpdateObservation(updated);
                      setSelectedPinObs(updated);
                    }}
                    className="px-2.5 py-1.5 rounded-md gem-accent-bg text-white font-medium text-[11px]"
                  >
                    {isAr ? 'تثبيت' : 'Save'}
                  </button>
                </div>
              )}

              {/* Attach Another Shape Quick Action */}
              {onUpdateObservation && (
                <div className="mt-2.5 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {isAr
                      ? `أشكال مرفقة (${(selectedPinObs.extraShapes?.length || 0) + (selectedPinObs.annotationShape && selectedPinObs.annotationShape.kind !== 'pin' ? 1 : 0)})`
                      : `Attached Shapes (${selectedPinObs.extraShapes?.length || 0})`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawTarget('attach_selected');
                        startToolMode('cloud');
                      }}
                      className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium"
                    >
                      {isAr ? '+ سحابة/سهم' : '+ Add Shape'}
                    </button>
                    {(selectedPinObs.extraShapes?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlanUndoStack(p => [selectedPinObs, ...p.slice(0, 14)]);
                          const updated = {
                            ...selectedPinObs,
                            extraShapes: selectedPinObs.extraShapes!.slice(0, -1),
                            updatedAt: new Date().toISOString(),
                          };
                          onUpdateObservation(updated);
                          setSelectedPinObs(updated);
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 font-semibold"
                        title={isAr ? 'حذف آخر شكل مرفق' : 'Pop last extra shape'}
                      >
                        −
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Inline Shape Properties Editor */}
              {onUpdateObservation && selectedPinObs.annotationShape && selectedPinObs.annotationShape.kind !== 'pin' && (
                <div className="mt-2.5 p-2.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gem-accent-text font-semibold">
                    <span>{isAr ? 'تخصيص الشكل الهندسي' : 'Shape Style'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 items-center">
                    <label className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                      <span>{isAr ? 'الإطار:' : 'Stroke:'}</span>
                      <input
                        type="color"
                        value={selectedPinObs.annotationShape.strokeColor || '#2563eb'}
                        onChange={e => {
                          const updated = {
                            ...selectedPinObs,
                            annotationShape: { ...selectedPinObs.annotationShape!, strokeColor: e.target.value },
                          };
                          onUpdateObservation(updated);
                          setSelectedPinObs(updated);
                        }}
                        className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                      <span>{isAr ? 'التعبئة:' : 'Fill:'}</span>
                      <input
                        type="color"
                        value={selectedPinObs.annotationShape.fillColor || selectedPinObs.annotationShape.strokeColor || '#2563eb'}
                        onChange={e => {
                          const updated = {
                            ...selectedPinObs,
                            annotationShape: { ...selectedPinObs.annotationShape!, fillColor: e.target.value },
                          };
                          onUpdateObservation(updated);
                          setSelectedPinObs(updated);
                        }}
                        className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <span className="shrink-0">{isAr ? 'السُمك:' : 'Width:'}</span>
                    <input
                      type="range"
                      min={1}
                      max={16}
                      step={0.5}
                      value={selectedPinObs.annotationShape.strokeWidth || 2.5}
                      onChange={e => {
                        const updated = {
                          ...selectedPinObs,
                          annotationShape: { ...selectedPinObs.annotationShape!, strokeWidth: Number(e.target.value) },
                        };
                        onUpdateObservation(updated);
                        setSelectedPinObs(updated);
                      }}
                      className="flex-1 accent-blue-600"
                    />
                    <span className="font-mono gem-accent-text w-9 text-end tabular-nums">
                      {selectedPinObs.annotationShape.strokeWidth || 2.5}px
                    </span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <span className="shrink-0">{isAr ? 'النمط:' : 'Style:'}</span>
                    <select
                      value={selectedPinObs.annotationShape.lineStyle || 'solid'}
                      onChange={e => {
                        const updated = {
                          ...selectedPinObs,
                          annotationShape: {
                            ...selectedPinObs.annotationShape!,
                            lineStyle: e.target.value as 'solid' | 'dashed' | 'dotted' | 'dash_dot',
                          },
                        };
                        onUpdateObservation(updated);
                        setSelectedPinObs(updated);
                      }}
                      className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-slate-800 dark:text-white"
                    >
                      <option value="solid">{isAr ? 'متصل' : 'Solid'}</option>
                      <option value="dashed">{isAr ? 'متقطع' : 'Dashed'}</option>
                      <option value="dotted">{isAr ? 'منقط' : 'Dotted'}</option>
                      <option value="dash_dot">{isAr ? 'شرطة-نقطة' : 'Dash-Dot'}</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <span className="shrink-0">{isAr ? 'الشفافية:' : 'Opacity:'}</span>
                    <input
                      type="range"
                      min={0}
                      max={95}
                      value={Math.round((selectedPinObs.annotationShape.fillOpacity ?? 0.24) * 100)}
                      onChange={e => {
                        const updated = {
                          ...selectedPinObs,
                          annotationShape: { ...selectedPinObs.annotationShape!, fillOpacity: Number(e.target.value) / 100 },
                        };
                        onUpdateObservation(updated);
                        setSelectedPinObs(updated);
                      }}
                      className="flex-1 accent-blue-600"
                    />
                    <span className="font-mono gem-accent-text w-8 text-end tabular-nums">
                      {Math.round((selectedPinObs.annotationShape.fillOpacity ?? 0.24) * 100)}%
                    </span>
                  </label>
                  {(selectedPinObs.annotationShape.kind === 'text' ||
                    selectedPinObs.annotationShape.kind === 'textbox' ||
                    selectedPinObs.annotationShape.kind === 'callout') && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={inlineShapeText}
                        onChange={e => setInlineShapeText(e.target.value)}
                        placeholder={isAr ? 'النص داخل الشكل...' : 'Shape text...'}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = {
                            ...selectedPinObs,
                            annotationShape: { ...selectedPinObs.annotationShape!, textContent: inlineShapeText },
                          };
                          onUpdateObservation(updated);
                          setSelectedPinObs(updated);
                        }}
                        className="px-2 py-1 rounded bg-blue-600 text-white font-medium"
                      >
                        {isAr ? 'تحديث' : 'Apply'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 mt-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <span
                    className="size-2 rounded-full"
                    style={{
                      backgroundColor:
                        selectedPinObs.status === 'closed'
                          ? '#059669'
                          : selectedPinObs.status === 'in_progress'
                          ? '#0284c7'
                          : '#dc2626',
                    }}
                  />
                  <span>{isAr ? getStatusLabel(selectedPinObs.status).textAr : getStatusLabel(selectedPinObs.status).textEn}</span>
                </span>
                {selectedPinObs.annotationShape && selectedPinObs.annotationShape.kind !== 'pin' && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-medium">
                    {selectedPinObs.annotationShape.kind.toUpperCase()}
                  </span>
                )}
                {selectedPinObs.photos?.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1 ms-auto">
                    <Camera className="w-3 h-3 gem-accent-text" />
                    <span>{selectedPinObs.photos.length}</span>
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between text-xs border-t border-slate-200 dark:border-slate-800 pt-2.5">
                <span className="text-slate-500 dark:text-slate-400">{isAr ? 'تحديث الحالة' : 'Status'}</span>
                <select
                  value={selectedPinObs.status}
                  onChange={e => {
                    const newSt = e.target.value as ObservationStatus;
                    onQuickStatusChange(selectedPinObs.id, newSt);
                    setSelectedPinObs(prev => (prev ? { ...prev, status: newSt } : null));
                  }}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-white font-medium focus:outline-none"
                >
                  <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                  <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
                  <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
                  <option value="closed">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</option>
                  <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                  <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                </select>
              </div>

              <div className="mt-auto pt-4 flex items-center gap-2">
                <button
                  onClick={() => onSelectObservation(selectedPinObs)}
                  className="flex-1 py-2 rounded-md gem-accent-bg text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isAr ? 'فتح البطاقة' : 'View Details'}</span>
                </button>
                <button
                  onClick={() => onEditObservation(selectedPinObs)}
                  className="p-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
                  title={isAr ? 'تعديل الملاحظة' : 'Edit'}
                >
                  <Edit className="w-4 h-4" />
                </button>
                {!confirmDeletePin ? (
                  <button
                    onClick={() => setConfirmDeletePin(true)}
                    className="p-2 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 transition-colors"
                    title={isAr ? 'حذف الملاحظة' : 'Delete'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        onDeleteObservation(selectedPinObs.id);
                        setSelectedPinObs(null);
                        setConfirmDeletePin(false);
                      }}
                      className="px-2 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium text-[11px]"
                    >
                      {isAr ? 'تأكيد' : 'Confirm'}
                    </button>
                    <button onClick={() => setConfirmDeletePin(false)} className="px-1.5 py-1.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Layers className="w-4 h-4 gem-accent-text" />
                <span>{isAr ? 'طبقات المخطط والانتقال السريع' : 'CAD Layers & Navigator'}</span>
              </div>
              <button onClick={() => setShowLayersDrawer(false)} className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Layer Visibility Controls */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50/50 dark:bg-[#0B0F17]/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isAr ? 'إظهار الطبقات' : 'Layer Visibility'}</div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <label className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={layerPins} onChange={e => setLayerPins(e.target.checked)} className="accent-blue-600" />
                  <span>{isAr ? 'الدبابيس' : 'Pins'}</span>
                </label>
                <label className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={layerShapes} onChange={e => setLayerShapes(e.target.checked)} className="accent-blue-600" />
                  <span>{isAr ? 'الأشكال' : 'Shapes'}</span>
                </label>
                <label className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={layerSketch} onChange={e => setLayerSketch(e.target.checked)} className="accent-emerald-600" />
                  <span>{isAr ? `الرسم (${sketchMarkups.length})` : `Sketch (${sketchMarkups.length})`}</span>
                </label>
                <label className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input type="checkbox" checked={layerGrid} onChange={e => setLayerGrid(e.target.checked)} className="accent-blue-600" />
                  <span>{isAr ? 'شبكة CAD' : 'Grid'}</span>
                </label>
              </div>
              {sketchMarkups.length > 0 && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    {isAr ? `${sketchMarkups.length} عنصر رسم مباشر محفوظ` : `${sketchMarkups.length} sketch item(s)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => persistSketches([], true)}
                    className="text-[10px] text-rose-500 dark:text-rose-400 hover:underline font-semibold"
                  >
                    {isAr ? 'مسح طبقة الرسم' : 'Clear Sketches'}
                  </button>
                </div>
              )}
            </div>

            {/* Fly-To Snag List */}
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{isAr ? 'اضغط للتركيز على الدبوس:' : 'Click to Fly To Snag:'}</span>
              <span className="font-code text-blue-600 dark:text-blue-400 tabular-nums">{filteredObservations.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
              {filteredObservations.map(obs => {
                const disc = discMap.get(obs.disciplineId);
                const st = getStatusLabel(obs.status);
                const active = (selectedPinObs as Observation | null)?.id === obs.id;
                return (
                  <button
                    key={obs.id}
                    type="button"
                    onClick={() => flyToObservation(obs)}
                    className={`w-full text-start px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex flex-col gap-1 ${
                      active ? 'bg-blue-50/70 dark:bg-blue-500/15 border-s-2 border-blue-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: disc?.color || '#2563eb' }} />
                        <span className="font-code font-semibold text-slate-900 dark:text-white text-[11px]">{obs.serialNumber}</span>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {isAr ? st.textAr : st.textEn}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 font-semibold line-clamp-1">{obs.title}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                      <span className="truncate">{obs.locationZone}</span>
                      <span className="font-code tabular-nums">
                        {obs.pin.x.toFixed(0)}%,{obs.pin.y.toFixed(0)}%
                      </span>
                    </div>
                  </button>
                );
              })}
              {filteredObservations.length === 0 && (
                <div className="p-6 text-center text-slate-400 text-xs">
                  {isAr ? 'لا توجد ملاحظات مطابقة للبحث' : 'No matching snags'}
                </div>
              )}
            </div>
            </>
          )}
          </aside>
        )}
      </div>

      {/* Inline CAD Scale Calibration Modal */}
      {calibrationDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setCalibrationDraft(null)}>
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-md p-5 space-y-4 text-slate-900 dark:text-slate-100 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Ruler className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-semibold text-sm">{isAr ? 'معايرة مقياس الرسم بالمتر الحقيقي' : 'Calibrate Blueprint Scale (Meters)'}</h3>
              </div>
              <button type="button" onClick={() => setCalibrationDraft(null)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"><X className="w-4 h-4" /></button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? 'أدخل الطول الحقيقي بالمتر للخط الذي قمت برسمه ليتم احتساب جميع قياسات المسطرة والمساحة (م²) بدقة على اللوحة.'
                : 'Enter the real-world length in meters for the line drawn to calibrate ruler & area (m²) measurements.'}
            </p>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-blue-600 dark:text-blue-400">{isAr ? 'الطول الحقيقي بالمتر (م):' : 'Known Real Length (m):'}</label>
              <input
                type="number"
                step="0.01"
                min="0.05"
                value={calibrationMetersInput}
                onChange={e => {
                  setCalibrationMetersInput(e.target.value);
                  setCalibrationError(null);
                }}
                dir="ltr"
                className="w-full bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5 text-sm font-code font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                autoFocus
              />
              {calibrationError && <p className="text-[11px] font-semibold text-rose-500">{calibrationError}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {blueprintWidthMeters && onCalibrateScale && (
                <button
                  type="button"
                  onClick={() => {
                    onCalibrateScale(undefined);
                    setCalibrationDraft(null);
                    showTempNotice(isAr ? 'تم إلغاء معايرة المقياس (عودة للنسب المئوية)' : 'Scale calibration cleared');
                  }}
                  className="me-auto px-3 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 hover:border-rose-500/50 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                >
                  {isAr ? 'إلغاء المعايرة' : 'Reset Scale'}
                </button>
              )}
              <button type="button" onClick={() => setCalibrationDraft(null)} className="px-4 py-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const metersVal = Number(calibrationMetersInput);
                  const widthM = computeBlueprintWidthMeters(calibrationDraft.p0, calibrationDraft.p1, metersVal, aspectRatio);
                  if (!widthM) {
                    setCalibrationError(isAr ? 'يرجى إدخال طول صحيح أكبر من صفر' : 'Enter a valid length > 0');
                    return;
                  }
                  onCalibrateScale?.(widthM);
                  setCalibrationDraft(null);
                  showTempNotice(
                    isAr
                      ? `تمت معايرة المخطط (عرض اللوحة الكلي ≈ ${widthM.toFixed(1)} م) — القياسات والمساحات بالمتر مفعّلة`
                      : `Blueprint calibrated (total width ≈ ${widthM.toFixed(1)}m)`
                  );
                }}
                className="btn-press px-4 py-2 rounded-lg gem-accent-bg text-white text-xs font-semibold transition-colors"
              >
                {isAr ? 'تثبيت المقياس' : 'Apply Scale'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
