import React, { useState, useRef } from 'react';
import {
  MapPin, Search, Eye, Download, Printer,
  Maximize2, Minimize2, Edit, Trash2, Camera,
  EyeOff, ArrowRight, ZoomIn, ZoomOut, RotateCcw,
  Square, Circle, Minus, Pentagon, Check, X, Type,
  Shapes, ChevronDown, Droplets, Highlighter, Cloud,
  Plus, PenTool, MoveUpRight, FileDown, Sparkles, AlertTriangle
} from 'lucide-react';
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
import { getStatusLabel, exportPlanWithPins, exportPlanToPdf } from '../utils/helpers';

interface InteractivePlanViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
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
}

export const InteractivePlanView: React.FC<InteractivePlanViewProps> = ({
  project,
  observations,
  disciplines,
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
}) => {
  const isAr = language === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  // Pan & High-Precision Cursor-Centered Zoom states (up to 12x / 1200%)
  const [scale, setScale] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Active Mark/Draw Mode & Drawing Style Dropdown
  const [drawMode, setDrawMode] = useState<AnnotationShapeType | null>(null);
  const [showToolsMenu, setShowToolsMenu] = useState<boolean>(false);
  const [drawColor, setDrawColor] = useState<string>('#b47728');
  const [drawFillColor, setDrawFillColor] = useState<string>('#b47728');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(2.5);
  const [drawFillOpacity, setDrawFillOpacity] = useState<number>(0.24);
  const [drawStrokeOpacity, setDrawStrokeOpacity] = useState<number>(1);
  const [drawLineStyle, setDrawLineStyle] = useState<'solid' | 'dashed' | 'dotted'>('solid');
  const [drawGlow, setDrawGlow] = useState<boolean>(false);
  const [drawTextSize, setDrawTextSize] = useState<number>(2.2);
  const [pendingTextLabel, setPendingTextLabel] = useState<string>('');
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [isDrawingDrag, setIsDrawingDrag] = useState<boolean>(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);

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

  // Selected Pin Popup + inline custom pin label editing
  const [selectedPinObs, setSelectedPinObs] = useState<Observation | null>(null);
  const [inlineCustomText, setInlineCustomText] = useState<string>('');

  const discMap = new Map(disciplines.map(d => [d.id, d]));

  const filteredObservations = observations.filter(obs => {
    if (filterDiscipline !== 'all' && obs.disciplineId !== filterDiscipline) return false;
    if (filterStatus !== 'all' && obs.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchSerial = obs.serialNumber.toLowerCase().includes(q);
      const matchTitle = (obs.title || '').toLowerCase().includes(q);
      const matchLocation = (obs.locationZone || '').toLowerCase().includes(q);
      const matchCustom = (obs.pinCustomText || '').toLowerCase().includes(q);
      if (!matchSerial && !matchTitle && !matchLocation && !matchCustom) return false;
    }
    return true;
  });

  // Compute blueprint percentage coordinates cleanly from mouse event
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
      x: Math.round(Math.max(0, Math.min(100, xPercent)) * 100) / 100,
      y: Math.round(Math.max(0, Math.min(100, yPercent)) * 100) / 100,
    };
  };

  // Cursor-centered & Viewport-centered Zoom Math (fixes off-center zoom jump bug)
  const applyZoom = (factor: number, clientX?: number, clientY?: number) => {
    const newScale = Math.min(12, Math.max(0.5, Number((scale * factor).toFixed(3))));
    if (newScale === scale) return;
    const ratio = newScale / scale;
    const vp = canvasViewportRef.current;
    if (vp && clientX !== undefined && clientY !== undefined) {
      const rect = vp.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      setPosition(prev => ({
        x: dx - ratio * (dx - prev.x),
        y: dy - ratio * (dy - prev.y),
      }));
    } else {
      setPosition(prev => ({
        x: prev.x * ratio,
        y: prev.y * ratio,
      }));
    }
    setScale(newScale);
  };

  // Mouse wheel smooth zoom up to 12x (1200%) anchored on cursor
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    applyZoom(factor, e.clientX, e.clientY);
  };

  const handleZoomStep = (mult: number) => {
    applyZoom(mult);
  };

  const handleResetView = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  const isDragShapeMode = (m: AnnotationShapeType | null) =>
    m === 'rect' || m === 'circle' || m === 'line' || m === 'arrow' || m === 'freehand' || m === 'cloud' || m === 'highlight_area' || m === 'water_area';

  const startToolMode = (mode: AnnotationShapeType) => {
    setDraftPoints([]);
    setIsDrawingDrag(false);
    setSelectedPinObs(null);
    setShowToolsMenu(false);
    if (mode === 'highlight_area') {
      setDrawColor('#eab308');
      setDrawFillColor('#eab308');
    } else if (mode === 'water_area') {
      setDrawColor('#0284c7');
      setDrawFillColor('#0284c7');
    }
    setDrawMode(prev => (prev === mode ? null : mode));
  };

  const finishPolygon = () => {
    if (draftPoints.length < 3) return;
    const avgX = draftPoints.reduce((s, p) => s + p.x, 0) / draftPoints.length;
    const avgY = draftPoints.reduce((s, p) => s + p.y, 0) / draftPoints.length;
    const anchor = { x: Math.round(avgX * 100) / 100, y: Math.round(avgY * 100) / 100 };
    const shape: PinAnnotationShape = {
      kind: 'polygon',
      points: draftPoints,
      strokeColor: drawColor,
      fillColor: drawFillColor,
      strokeWidth: drawStrokeWidth,
      fillOpacity: drawFillOpacity,
      strokeOpacity: drawStrokeOpacity,
      lineStyle: drawLineStyle,
      hasGlow: drawGlow,
    };
    setDrawMode(null);
    setDraftPoints([]);
    onAddObservationAtCoords(anchor, shape);
  };

  // Mouse handlers on canvas
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;

    if (isDragShapeMode(drawMode)) {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      e.stopPropagation();
      setIsDrawingDrag(true);
      setDraftPoints(drawMode === 'freehand' ? [pt] : [pt, pt]);
      return;
    }

    if (drawMode === 'pin' || drawMode === 'polygon' || drawMode === 'text') {
      return; // handled on click
    }

    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDrawingDrag && isDragShapeMode(drawMode)) {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      if (drawMode === 'freehand') {
        setDraftPoints(prev => {
          const last = prev[prev.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.25) return prev;
          return [...prev, pt];
        });
      } else if (draftPoints.length >= 1) {
        setDraftPoints([draftPoints[0], pt]);
      }
      return;
    }

    if (!isDragging) return;
    setPosition({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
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
          hasGlow: drawGlow,
        };
        setDrawMode(null);
        setDraftPoints([]);
        onAddObservationAtCoords(anchor, shape);
        return;
      }

      const p0 = draftPoints[0];
      const p1 = getImgCoords(e.clientX, e.clientY) || draftPoints[1] || p0;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (dist < 0.4) {
        setDraftPoints([]);
        return;
      }
      const anchor =
        drawMode === 'circle'
          ? p0
          : { x: Math.round(((p0.x + p1.x) / 2) * 100) / 100, y: Math.round(((p0.y + p1.y) / 2) * 100) / 100 };

      const shape: PinAnnotationShape = {
        kind: drawMode,
        points: [p0, p1],
        strokeColor: drawColor,
        fillColor: drawFillColor,
        strokeWidth: drawStrokeWidth,
        fillOpacity: drawFillOpacity,
        strokeOpacity: drawStrokeOpacity,
        lineStyle: drawLineStyle,
        hasGlow: drawGlow,
      };
      setDrawMode(null);
      setDraftPoints([]);
      onAddObservationAtCoords(anchor, shape);
      return;
    }

    setIsDragging(false);
  };

  const handlePlanClick = (e: React.MouseEvent) => {
    if (drawMode === 'pin') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      setDrawMode(null);
      onAddObservationAtCoords(pt, {
        kind: 'pin',
        points: [pt],
        strokeColor: drawColor,
        fillColor: drawFillColor,
        hasGlow: drawGlow,
      });
    } else if (drawMode === 'text') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      const txt = pendingTextLabel.trim() || (isAr ? 'ملاحظة نصية' : 'Text Note');
      setDrawMode(null);
      onAddObservationAtCoords(pt, {
        kind: 'text',
        points: [pt],
        strokeColor: drawColor,
        strokeOpacity: drawStrokeOpacity,
        fontSize: drawTextSize,
        hasGlow: drawGlow,
        textContent: txt,
      });
    } else if (drawMode === 'polygon') {
      const pt = getImgCoords(e.clientX, e.clientY);
      if (!pt) return;
      setDraftPoints(prev => [...prev, pt]);
    }
  };

  const handlePlanDoubleClick = (e: React.MouseEvent) => {
    if (drawMode === 'polygon' && draftPoints.length >= 3) {
      e.stopPropagation();
      finishPolygon();
    }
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

  const [isExporting, setIsExporting] = useState(false);
  const handleExportPlanImage = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    try {
      await exportPlanWithPins(
        project.blueprintUrl,
        filteredObservations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber
      );
    } catch {
      setPlanNotice(isAr ? 'تعذر تصدير صورة المخطط عالية الدقة' : 'Failed to export plan image');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPlanPdf = async () => {
    setIsExporting(true);
    setPlanNotice(null);
    try {
      await exportPlanToPdf(
        project.blueprintUrl,
        filteredObservations,
        disciplines,
        project.projectNameAr,
        project.drawingNumber
      );
    } catch {
      setPlanNotice(isAr ? 'تعذر تصدير ملف PDF عالي الدقة للمخطط' : 'Failed to export plan PDF');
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

  // Counter-scale pin visual smoothly so it stays crisp and locked to exact pixel at up to 12x zoom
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
            <div className="w-5 h-5 rounded-full border border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: color }}>
              ★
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
            <div className="w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: color }}>
              ⚙
            </div>
            <div className="w-0.5 h-1.5 bg-slate-900" />
            <div className="w-1 h-1 rounded-full border border-white" style={{ backgroundColor: color }} />
          </div>
        );

      case 'camera_pin':
        return (
          <div className="flex flex-col items-center select-none">
            <div className="w-6 h-5 rounded-md border-2 border-white shadow-md flex items-center justify-center text-white text-[9px] font-bold" style={{ backgroundColor: color }}>
              📷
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

  const renderSavedShapeSvg = (obs: Observation, disc?: Discipline) => {
    const sh = obs.annotationShape;
    if (!sh || sh.kind === 'pin' || sh.points.length < 1) return null;
    const strokeCol =
      sh.strokeColor ||
      (sh.kind === 'water_area' ? '#0284c7' : sh.kind === 'highlight_area' ? '#eab308' : disc?.color || '#d97706');
    const fillCol = sh.fillColor || strokeCol;
    const isSel = selectedPinObs?.id === obs.id;
    const opacity = sh.fillOpacity ?? 0.24;
    const sOpacity = sh.strokeOpacity ?? 1;
    const dashArray =
      sh.lineStyle === 'dashed' || sh.kind === 'cloud'
        ? '3 1.6'
        : sh.lineStyle === 'dotted'
        ? '0.9 1.3'
        : undefined;

    const commonProps = {
      fill: fillCol,
      fillOpacity: isSel ? Math.min(0.55, opacity + 0.15) : opacity,
      stroke: isSel ? '#ffffff' : strokeCol,
      strokeOpacity: sOpacity,
      strokeWidth: isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2.5,
      strokeDasharray: dashArray,
      filter: sh.hasGlow ? 'url(#pinGlowFilter)' : undefined,
      vectorEffect: 'non-scaling-stroke' as const,
      className: 'cursor-pointer transition-all pointer-events-auto',
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        setSelectedPinObs(obs);
        setInlineCustomText(obs.pinCustomText || '');
      },
    };

    if ((sh.kind === 'rect' || sh.kind === 'highlight_area' || sh.kind === 'water_area' || sh.kind === 'cloud') && sh.points.length >= 2) {
      const p0 = sh.points[0];
      const p1 = sh.points[1];
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.abs(p1.x - p0.x);
      const rh = Math.abs(p1.y - p0.y);
      return (
        <rect
          key={`shape-${obs.id}`}
          x={rx}
          y={ry}
          width={rw}
          height={rh}
          rx={sh.kind === 'cloud' ? 1.5 : 0}
          {...commonProps}
        />
      );
    }

    if (sh.kind === 'text' && sh.points.length >= 1) {
      const p0 = sh.points[0];
      return (
        <text
          key={`shape-${obs.id}`}
          x={p0.x}
          y={p0.y}
          fill={strokeCol}
          fillOpacity={sOpacity}
          fontSize={sh.fontSize || 2.2}
          fontWeight="bold"
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          className="cursor-pointer pointer-events-auto select-none"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedPinObs(obs);
            setInlineCustomText(obs.pinCustomText || '');
          }}
        >
          {sh.textContent || obs.pinCustomText || obs.serialNumber}
        </text>
      );
    }

    if (sh.kind === 'circle' && sh.points.length >= 2) {
      const p0 = sh.points[0];
      const p1 = sh.points[1];
      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      return <circle key={`shape-${obs.id}`} cx={p0.x} cy={p0.y} r={r} {...commonProps} />;
    }

    if (sh.kind === 'line' && sh.points.length >= 2) {
      const p0 = sh.points[0];
      const p1 = sh.points[1];
      return (
        <line
          key={`shape-${obs.id}`}
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          stroke={isSel ? '#ffffff' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2.5}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedPinObs(obs);
            setInlineCustomText(obs.pinCustomText || '');
          }}
        />
      );
    }

    if (sh.kind === 'arrow' && sh.points.length >= 2) {
      const p0 = sh.points[0];
      const p1 = sh.points[1];
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const hLen = 1.6;
      const ax1 = p1.x - hLen * Math.cos(angle - Math.PI / 6);
      const ay1 = p1.y - hLen * Math.sin(angle - Math.PI / 6);
      const ax2 = p1.x - hLen * Math.cos(angle + Math.PI / 6);
      const ay2 = p1.y - hLen * Math.sin(angle + Math.PI / 6);
      return (
        <g
          key={`shape-${obs.id}`}
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          className="cursor-pointer pointer-events-auto"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedPinObs(obs);
            setInlineCustomText(obs.pinCustomText || '');
          }}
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
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polygon
            points={`${p1.x},${p1.y} ${ax1},${ay1} ${ax2},${ay2}`}
            fill={isSel ? '#ffffff' : strokeCol}
            fillOpacity={sOpacity}
          />
        </g>
      );
    }

    if (sh.kind === 'freehand' && sh.points.length >= 2) {
      return (
        <polyline
          key={`shape-${obs.id}`}
          points={sh.points.map(p => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={isSel ? '#ffffff' : strokeCol}
          strokeOpacity={sOpacity}
          strokeWidth={isSel ? (sh.strokeWidth || 2.5) + 1.5 : sh.strokeWidth || 2.5}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
          filter={sh.hasGlow ? 'url(#pinGlowFilter)' : undefined}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer pointer-events-auto"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedPinObs(obs);
            setInlineCustomText(obs.pinCustomText || '');
          }}
        />
      );
    }

    if (sh.kind === 'polygon' && sh.points.length >= 3) {
      return (
        <polygon
          key={`shape-${obs.id}`}
          points={sh.points.map(p => `${p.x},${p.y}`).join(' ')}
          {...commonProps}
        />
      );
    }

    return null;
  };

  return (
    <div
      ref={containerRef}
      className={`flex flex-col bg-slate-900 rounded-2xl border border-slate-700 shadow-xl overflow-hidden font-sans ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-140px)] min-h-[620px]'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* 1. Primary Header Toolbar */}
      <div className="bg-slate-950 px-3.5 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 z-20 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {onBack && (
            <button
              onClick={onBack}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1 transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}

          {/* Quick Drop Pin / New Observation directly onto Blueprint */}
          <button
            type="button"
            onClick={() => startToolMode('pin')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-xs border transition-all ${
              drawMode === 'pin'
                ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-lg ring-2 ring-emerald-400/60'
                : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white shadow-sm'
            }`}
            title={isAr ? 'توقيع ملاحظة جديدة مباشرة على المخطط' : 'Drop new observation pin on blueprint'}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'إضافة ملاحظة جديدة' : 'New Observation'}</span>
          </button>

          {/* Consolidated Drawing Tools Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowToolsMenu(p => !p)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-xs border transition-all ${
                drawMode && drawMode !== 'pin'
                  ? 'bg-red-600 border-red-400 text-white shadow-lg ring-2 ring-red-400/50'
                  : 'bg-[#b47728] hover:bg-[#9c651f] border-amber-500 text-white shadow-sm'
              }`}
            >
              <Shapes className="w-3.5 h-3.5" />
              <span>
                {drawMode
                  ? (isAr ? `أداة: ${drawMode}` : `Tool: ${drawMode}`)
                  : (isAr ? 'أدوات الرسم والتحديد' : 'Drawing Tools')}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showToolsMenu && (
              <div
                className="absolute start-0 top-full mt-1.5 w-80 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-3.5 z-50 space-y-3 text-slate-100 max-h-[82vh] overflow-y-auto"
                onClick={e => e.stopPropagation()}
              >
                <div className="text-[11px] font-bold text-amber-400 border-b border-slate-800 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'أدوات التحديد والرسم الهندسي:' : 'Plan Markup Tools:'}</span>
                  {drawMode && (
                    <button type="button" onClick={() => setDrawMode(null)} className="text-[10px] text-rose-400 hover:underline">
                      {isAr ? 'إلغاء الأداة' : 'Clear'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button type="button" onClick={() => startToolMode('pin')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'pin' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isAr ? 'إسقاط دبوس' : 'Pin Drop'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('arrow')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'arrow' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <MoveUpRight className="w-3.5 h-3.5 text-orange-400" />
                    <span>{isAr ? 'سهم توجيه' : 'Arrow'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('freehand')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'freehand' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <PenTool className="w-3.5 h-3.5 text-lime-400" />
                    <span>{isAr ? 'قلم رسم حر' : 'Freehand Pen'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('rect')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'rect' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Square className="w-3.5 h-3.5 text-sky-400" />
                    <span>{isAr ? 'مستطيل/بلاطات' : 'Rectangle'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('circle')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'circle' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Circle className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{isAr ? 'دائرة' : 'Circle'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('line')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'line' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Minus className="w-3.5 h-3.5 text-rose-400" />
                    <span>{isAr ? 'مسار خطي' : 'Line'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('polygon')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'polygon' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Pentagon className="w-3.5 h-3.5 text-violet-400" />
                    <span>{isAr ? 'منطقة مضلعة' : 'Polygon'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('cloud')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'cloud' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Cloud className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isAr ? 'سحابة مراجعة' : 'Revision Cloud'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('highlight_area')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'highlight_area' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Highlighter className="w-3.5 h-3.5 text-yellow-400" />
                    <span>{isAr ? 'تظليل مساحة' : 'Highlight Area'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('water_area')} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'water_area' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{isAr ? 'تجمع مياه/عزل' : 'Water / Pool Area'}</span>
                  </button>
                  <button type="button" onClick={() => startToolMode('text')} className={`col-span-2 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border ${drawMode === 'text' ? 'bg-red-600 border-red-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-700'}`}>
                    <Type className="w-3.5 h-3.5 text-pink-400" />
                    <span>{isAr ? 'كتابة نص حر مباشرة على المخطط' : 'Free Text Callout'}</span>
                  </button>
                </div>

                {/* Full Colors, Opacity Sliders, Stroke Width, Line Style, Glow */}
                <div className="pt-2 border-t border-slate-800 space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">{isAr ? 'لون الخط:' : 'Stroke:'}</span>
                    <div className="flex items-center gap-1">
                      {['#b47728', '#dc2626', '#0284c7', '#059669', '#7c3aed', '#eab308'].map(c => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => { setDrawColor(c); setDrawFillColor(c); }}
                          className={`w-4 h-4 rounded-full border-2 ${drawColor === c ? 'border-white scale-115' : 'border-slate-600'}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input type="color" value={drawColor} onChange={e => setDrawColor(e.target.value)} className="w-5 h-5 bg-transparent border-0 cursor-pointer" title={isAr ? 'لون خط مخصص' : 'Custom Stroke Color'} />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">{isAr ? 'لون التعبئة:' : 'Fill Color:'}</span>
                    <div className="flex items-center gap-1.5">
                      <input type="color" value={drawFillColor} onChange={e => setDrawFillColor(e.target.value)} className="w-6 h-5 bg-transparent border-0 cursor-pointer" />
                      <span className="font-mono text-[10px] text-slate-300">{drawFillColor}</span>
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-slate-400">
                      <span>{isAr ? 'شفافية التعبئة الداخلية:' : 'Fill Opacity:'}</span>
                      <span className="font-mono text-amber-300">{Math.round(drawFillOpacity * 100)}%</span>
                    </div>
                    <input type="range" min={0} max={100} value={Math.round(drawFillOpacity * 100)} onChange={e => setDrawFillOpacity(Number(e.target.value) / 100)} className="w-full accent-amber-500 cursor-pointer" />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-slate-400">
                      <span>{isAr ? 'شفافية الإطار والخط:' : 'Stroke Opacity:'}</span>
                      <span className="font-mono text-amber-300">{Math.round(drawStrokeOpacity * 100)}%</span>
                    </div>
                    <input type="range" min={15} max={100} value={Math.round(drawStrokeOpacity * 100)} onChange={e => setDrawStrokeOpacity(Number(e.target.value) / 100)} className="w-full accent-amber-500 cursor-pointer" />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-slate-400">{isAr ? 'سُمك الخط:' : 'Width:'}</span>
                      <select value={drawStrokeWidth} onChange={e => setDrawStrokeWidth(Number(e.target.value))} className="bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-white">
                        <option value={1}>1px</option>
                        <option value={1.5}>1.5px</option>
                        <option value={2.5}>2.5px</option>
                        <option value={4}>4px</option>
                        <option value={6}>6px</option>
                        <option value={8}>8px</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-slate-400">{isAr ? 'نمط الخط:' : 'Line Style:'}</span>
                      <select value={drawLineStyle} onChange={e => setDrawLineStyle(e.target.value as 'solid' | 'dashed' | 'dotted')} className="bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-white">
                        <option value="solid">{isAr ? 'متصل Solid' : 'Solid'}</option>
                        <option value="dashed">{isAr ? 'متقطع Dashed' : 'Dashed'}</option>
                        <option value="dotted">{isAr ? 'منقط Dotted' : 'Dotted'}</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                      <input type="checkbox" checked={drawGlow} onChange={e => setDrawGlow(e.target.checked)} className="accent-amber-500" />
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isAr ? 'تأثير إضاءة وظل (Glow)' : 'Glow Effect'}</span>
                    </label>
                    <select value={drawTextSize} onChange={e => setDrawTextSize(Number(e.target.value))} className="bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-white" title={isAr ? 'حجم النص على المخطط' : 'Text Size'}>
                      <option value={1.6}>A (S)</option>
                      <option value={2.2}>A (M)</option>
                      <option value={3.2}>A (L)</option>
                      <option value={4.2}>A (XL)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث بسيريال أو موقع...' : 'Search...'}
              className="w-28 sm:w-36 bg-slate-900 border border-slate-700 rounded-lg pr-7 pl-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            value={filterDiscipline}
            onChange={e => setFilterDiscipline(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-500"
          >
            <option value="all">{isAr ? `كافة البنود (${disciplines.length})` : 'All Disciplines'}</option>
            {disciplines.map(d => (
              <option key={d.id} value={d.id}>
                {d.code} - {isAr ? d.nameAr : d.nameEn}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-500"
          >
            <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
            <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
            <option value="in_progress">{isAr ? 'قيد التنفيذ' : 'In Progress'}</option>
            <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
            <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
          </select>
        </div>

        {/* Right: Pin Controls, Labels, Export & Print */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={pinShape}
            onChange={e => {
              const v = e.target.value as PinShapeType;
              setPinShape(v);
              onPinStyleChange?.({ shape: v });
            }}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-300 font-semibold focus:outline-none focus:border-amber-500"
            title={isAr ? 'شكل الدبوس' : 'Pin Shape'}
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

          <select
            value={pinSize}
            onChange={e => {
              const v = e.target.value as 'micro' | 'small' | 'normal' | 'large';
              setPinSize(v);
              onPinStyleChange?.({ size: v });
            }}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-500"
            title={isAr ? 'حجم الدبوس' : 'Pin Size'}
          >
            <option value="micro">{isAr ? 'دقيق جداً' : 'Micro'}</option>
            <option value="small">{isAr ? 'صغير' : 'Small'}</option>
            <option value="normal">{isAr ? 'متوسط' : 'Normal'}</option>
            <option value="large">{isAr ? 'كبير' : 'Large'}</option>
          </select>

          <select
            value={pinLabelType}
            onChange={e => {
              const v = e.target.value as PinLabelType;
              setPinLabelType(v);
              onPinStyleChange?.({ labelType: v });
            }}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-500"
            title={isAr ? 'محتوى الكتابة على الدبوس' : 'Pin Label'}
          >
            <option value="serial">{isAr ? 'السيريال + المخصص' : 'Serial'}</option>
            <option value="code">{isAr ? 'الكود الرقمي' : 'Code'}</option>
            <option value="work_type">{isAr ? 'نوع البند' : 'Work Item'}</option>
            <option value="zone">{isAr ? 'المنطقة' : 'Zone'}</option>
            <option value="custom_text">{isAr ? 'النص المخصص' : 'Custom Text'}</option>
            <option value="icon_only">{isAr ? 'كود التخصص' : 'Discipline'}</option>
            <option value="dot_only">{isAr ? 'بدون نص' : 'Pin Only'}</option>
          </select>

          <button
            onClick={() => setAlwaysShowLabels(prev => !prev)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
              alwaysShowLabels
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
            }`}
            title={isAr ? 'تثبيت عرض النص دائماً فوق كل الدبابيس' : 'Always show pin labels'}
          >
            <Type className="w-3 h-3" />
            <span className="hidden lg:inline">{isAr ? 'إظهار النص' : 'Labels'}</span>
          </button>

          {alwaysShowLabels && (
            <select
              value={labelFontScale}
              onChange={e => setLabelFontScale(e.target.value as 'xs' | 'sm' | 'md')}
              className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-[11px] text-amber-300"
              title={isAr ? 'حجم خط التسمية' : 'Label font size'}
            >
              <option value="xs">{isAr ? 'خط صغير' : 'S'}</option>
              <option value="sm">{isAr ? 'خط وسط' : 'M'}</option>
              <option value="md">{isAr ? 'خط كبير' : 'L'}</option>
            </select>
          )}

          <button
            onClick={() => setGhostMode(prev => !prev)}
            className={`p-1.5 rounded-lg border text-xs transition-colors ${
              ghostMode
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
            }`}
            title={isAr ? 'إخفاء/إظهار الدبابيس والأشكال' : 'Toggle pins'}
          >
            {ghostMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={handleExportPlanImage}
            disabled={isExporting}
            className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-amber-400 transition-colors flex items-center gap-1"
            title={isAr ? 'تصدير صورة المخطط عالية الدقة PNG' : 'Export High-Res Plan PNG'}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="text-[10px] font-bold">PNG</span>
          </button>

          <button
            onClick={handleExportPlanPdf}
            disabled={isExporting}
            className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-rose-300 hover:text-rose-200 transition-colors flex items-center gap-1"
            title={isAr ? 'تصدير المخطط كملف PDF عالي الدقة' : 'Export High-Res Plan PDF'}
          >
            <FileDown className="w-3.5 h-3.5" />
            <span className="text-[10px] font-bold">PDF</span>
          </button>

          <button
            onClick={onOpenPrintModal}
            className="px-2.5 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#9c651f] text-white font-bold transition-colors flex items-center gap-1"
            title={isAr ? 'معاينة وطباعة المخطط فقط' : 'Print Plan Preview'}
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="text-[11px]">{isAr ? 'طباعة المخطط' : 'Print Map'}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors"
            title={isAr ? 'ملء الشاشة' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {planNotice && (
        <div className="bg-rose-950/90 border-b border-rose-700 px-4 py-1.5 text-xs text-rose-200 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            <span>{planNotice}</span>
          </div>
          <button type="button" onClick={() => setPlanNotice(null)} className="text-rose-300 hover:text-white font-bold">✕</button>
        </div>
      )}

      {/* 2. Interactive Blueprint Canvas */}
      <div
        ref={canvasViewportRef}
        className={`relative flex-1 bg-slate-950 overflow-hidden select-none ${
          drawMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => setIsDragging(false)}
        onWheel={handleWheel}
        onClick={handlePlanClick}
        onDoubleClick={handlePlanDoubleClick}
      >
        {/* Active Drawing Prompt */}
        {drawMode && (
          <div
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 border border-amber-400/60 text-white px-4 py-2 rounded-xl shadow-2xl flex flex-wrap items-center gap-3 text-xs font-bold"
            onClick={e => e.stopPropagation()}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
            <span>
              {drawMode === 'pin' && (isAr ? 'انقر على النقطة المحددة على المخطط لإسقاط الدبوس' : 'Click blueprint to place pin')}
              {isDragShapeMode(drawMode) &&
                (isAr ? 'اضغط واسحب على المخطط لرسم الشكل باللون المختار' : 'Click & drag on blueprint to draw shape')}
              {drawMode === 'text' && (isAr ? 'اكتب النص ثم انقر على موقعه بالمخطط:' : 'Type label then click plan location:')}
              {drawMode === 'polygon' &&
                (isAr
                  ? `انقر لإضافة نقاط المنطقة (${draftPoints.length} نقاط) ثم اضغط "إنهاء الرسم"`
                  : `Click vertices (${draftPoints.length}), then click Finish`)}
            </span>
            {drawMode === 'text' && (
              <input
                type="text"
                value={pendingTextLabel}
                onChange={e => setPendingTextLabel(e.target.value)}
                placeholder={isAr ? 'اكتب التسمية...' : 'Enter callout...'}
                className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            )}
            {drawMode === 'polygon' && draftPoints.length >= 3 && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  finishPolygon();
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1"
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
              className="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
            </button>
          </div>
        )}

        {/* Zoom Controls HUD (up to 1200%) */}
        <div
          className="absolute bottom-4 left-4 z-30 flex items-center gap-1 bg-slate-900/95 border border-slate-700 rounded-xl px-2 py-1.5 shadow-2xl text-white"
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={() => handleZoomStep(0.78)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-200"
            title={isAr ? 'تصغير' : 'Zoom Out'}
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs font-bold text-amber-400 min-w-[46px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => handleZoomStep(1.28)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-200"
            title={isAr ? 'تكبير عالي الدقة حتى 1200%' : 'Zoom In (up to 1200%)'}
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-slate-700 mx-0.5" />
          <button
            onClick={handleResetView}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 text-[10px] font-bold flex items-center gap-1"
            title={isAr ? 'إعادة ضبط العرض 100%' : 'Reset 100%'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>100%</span>
          </button>
        </div>

        {/* Transform Container - GPU-locked without transition drift */}
        <div
          className="absolute inset-0 flex items-center justify-center origin-center"
          style={{
            transform: `translate3d(${position.x}px, ${position.y}px, 0) scale(${scale})`,
          }}
        >
          {/* Exact-Fit Image Wrapper so SVG & % pins share identical coordinates */}
          <div className="relative block leading-none">
            <img
              ref={imageRef}
              src={project.blueprintUrl}
              alt="Grand Egyptian Museum Master Plan"
              className="max-h-[76vh] w-auto object-contain pointer-events-none select-none rounded shadow-2xl block"
              draggable={false}
            />

            {/* Saved & Draft Vector Shapes Layer */}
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
                </defs>
                {filteredObservations.map(obs => renderSavedShapeSvg(obs, discMap.get(obs.disciplineId)))}

                {/* Draft Shape Preview */}
                {(drawMode === 'rect' || drawMode === 'cloud' || drawMode === 'highlight_area' || drawMode === 'water_area') && draftPoints.length === 2 && (
                  <rect
                    x={Math.min(draftPoints[0].x, draftPoints[1].x)}
                    y={Math.min(draftPoints[0].y, draftPoints[1].y)}
                    width={Math.abs(draftPoints[1].x - draftPoints[0].x)}
                    height={Math.abs(draftPoints[1].y - draftPoints[0].y)}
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
                {(drawMode === 'line' || drawMode === 'arrow') && draftPoints.length === 2 && (
                  <line
                    x1={draftPoints[0].x}
                    y1={draftPoints[0].y}
                    x2={draftPoints[1].x}
                    y2={draftPoints[1].y}
                    stroke={drawColor}
                    strokeOpacity={drawStrokeOpacity}
                    strokeWidth={drawStrokeWidth}
                    strokeDasharray="4 2"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {drawMode === 'freehand' && draftPoints.length >= 2 && (
                  <polyline
                    points={draftPoints.map(p => `${p.x},${p.y}`).join(' ')}
                    fill="none"
                    stroke={drawColor}
                    strokeOpacity={drawStrokeOpacity}
                    strokeWidth={drawStrokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {drawMode === 'polygon' && draftPoints.length >= 1 && (
                  <>
                    <polyline
                      points={draftPoints.map(p => `${p.x},${p.y}`).join(' ')}
                      fill={draftPoints.length >= 3 ? drawFillColor : 'none'}
                      fillOpacity={drawFillOpacity}
                      stroke={drawColor}
                      strokeWidth={drawStrokeWidth}
                      vectorEffect="non-scaling-stroke"
                    />
                    {draftPoints.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={0.6}
                        fill="#ffffff"
                        stroke={drawColor}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </>
                )}
              </svg>
            )}

            {/* Locked Pins Layer */}
            {!ghostMode && filteredObservations.map(obs => {
              const disc = discMap.get(obs.disciplineId);
              const isSelected = selectedPinObs?.id === obs.id;
              const isCenterAnchored = pinShape === 'bullseye' || pinShape === 'crosshair';
              const labelText = getPinLabel(obs, disc);

              return (
                <div
                  key={obs.id}
                  onClick={e => {
                    e.stopPropagation();
                    setSelectedPinObs(obs);
                    setInlineCustomText(obs.pinCustomText || '');
                  }}
                  className={`absolute cursor-pointer group ${isSelected ? 'z-30' : 'z-20'}`}
                  style={{
                    left: `${obs.pin.x}%`,
                    top: `${obs.pin.y}%`,
                    transformOrigin: isCenterAnchored ? 'center center' : 'center bottom',
                    transform: `translate(${isCenterAnchored ? '-50%, -50%' : '-50%, -100%'}) scale(${pinInvScale})`,
                  }}
                >
                  {/* Persistent or Hover Label Tag */}
                  {labelText && (
                    <div
                      className={`absolute bottom-[calc(100%+3px)] left-1/2 -translate-x-1/2 rounded-md font-mono font-bold text-white shadow-lg whitespace-nowrap border border-white/80 pointer-events-none transition-opacity duration-150 ${labelFontClass} ${
                        alwaysShowLabels || isSelected
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100'
                      }`}
                      style={{ backgroundColor: isSelected ? '#b47728' : '#0f2237' }}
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

        {/* Selected Pin Popover Card */}
        {selectedPinObs && (
          <div
            className="absolute bottom-4 right-4 z-30 w-80 sm:w-96 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-2xl shadow-2xl p-4 text-slate-100"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded-lg text-xs font-mono font-bold text-white shadow"
                  style={{
                    backgroundColor: discMap.get(selectedPinObs.disciplineId)?.color || '#f59e0b',
                  }}
                >
                  {selectedPinObs.serialNumber}
                </span>
                <span className="text-xs text-slate-400">
                  {isAr ? discMap.get(selectedPinObs.disciplineId)?.nameAr : discMap.get(selectedPinObs.disciplineId)?.nameEn}
                </span>
              </div>
              <button
                onClick={() => setSelectedPinObs(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="mt-2.5 space-y-1">
              <h4 className="font-bold text-sm text-white line-clamp-2">{selectedPinObs.title}</h4>
              <p className="text-xs text-slate-400 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-amber-500" />
                <span>{selectedPinObs.locationZone}</span>
                <span className="font-mono text-[10px] text-slate-500 mr-auto">
                  ({selectedPinObs.pin.x.toFixed(1)}%, {selectedPinObs.pin.y.toFixed(1)}%)
                </span>
              </p>
            </div>

            {/* Inline Custom Pin Text Control */}
            {onUpdateObservation && (
              <div className="mt-2.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={inlineCustomText}
                  onChange={e => setInlineCustomText(e.target.value)}
                  placeholder={isAr ? 'اكتب نصاً مختصراً يظهر على الدبوس...' : 'Custom pin label...'}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    const updated = { ...selectedPinObs, pinCustomText: inlineCustomText.trim() || undefined };
                    onUpdateObservation(updated);
                    setSelectedPinObs(updated);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px]"
                >
                  {isAr ? 'تثبيت النص' : 'Save'}
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 mt-3">
              <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${getStatusLabel(selectedPinObs.status).bg} ${getStatusLabel(selectedPinObs.status).color}`}>
                {isAr ? getStatusLabel(selectedPinObs.status).textAr : getStatusLabel(selectedPinObs.status).textEn}
              </span>
              {selectedPinObs.annotationShape && selectedPinObs.annotationShape.kind !== 'pin' && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-indigo-950 text-indigo-300 border border-indigo-700 font-semibold">
                  {selectedPinObs.annotationShape.kind.toUpperCase()}
                </span>
              )}
              {selectedPinObs.photos?.length > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 flex items-center gap-1">
                  <Camera className="w-3 h-3 text-amber-400" />
                  <span>{selectedPinObs.photos.length} {isAr ? 'صور' : 'Photos'}</span>
                </span>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between text-xs border-t border-slate-800 pt-2.5">
              <span className="text-slate-400">{isAr ? 'تحديث الحالة:' : 'Update Status:'}</span>
              <select
                value={selectedPinObs.status}
                onChange={e => {
                  const newSt = e.target.value as ObservationStatus;
                  onQuickStatusChange(selectedPinObs.id, newSt);
                  setSelectedPinObs(prev => (prev ? { ...prev, status: newSt } : null));
                }}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-medium focus:outline-none"
              >
                <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
                <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
                <option value="closed">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</option>
              </select>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => onSelectObservation(selectedPinObs)}
                className="flex-1 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isAr ? 'عرض التفاصيل' : 'View Details'}</span>
              </button>
              <button
                onClick={() => onEditObservation(selectedPinObs)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                title={isAr ? 'تعديل الملاحظة' : 'Edit'}
              >
                <Edit className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  if (window.confirm(isAr ? `هل أنت متأكد من حذف الملاحظة رقم ${selectedPinObs.serialNumber}؟` : `Delete observation ${selectedPinObs.serialNumber}?`)) {
                    onDeleteObservation(selectedPinObs.id);
                    setSelectedPinObs(null);
                  }
                }}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-red-950/60 text-red-400 transition-colors"
                title={isAr ? 'حذف الملاحظة' : 'Delete'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
