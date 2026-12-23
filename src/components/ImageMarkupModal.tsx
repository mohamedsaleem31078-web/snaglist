import React, { useRef, useState, useEffect } from 'react';
import {
  X, Check, RotateCcw, RotateCw, Trash2, ArrowUpRight,
  Square, Circle, Type, Pencil, ZoomIn, ZoomOut,
  Highlighter, ArrowLeftRight, Cloud, CheckCircle2, XCircle, Stamp
} from 'lucide-react';
import type { PhotoSvgAnnotation } from '../types';
import { usePersistentDraft } from '../hooks/usePersistentDraft';

interface ImageMarkupModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  photoId: string;
  initialCaption?: string;
  initialSvgAnnotations?: PhotoSvgAnnotation[];
  onSave: (annotatedDataUrl: string, updatedCaption: string, svgAnnotations?: PhotoSvgAnnotation[]) => void;
}

type ToolType =
  | 'brush'
  | 'highlighter'
  | 'circle'
  | 'ellipse'
  | 'arrow'
  | 'double_arrow'
  | 'rect'
  | 'cloud'
  | 'check_mark'
  | 'cross_mark'
  | 'stamp_badge'
  | 'text';

interface DrawingAction {
  tool: ToolType;
  color: string;
  strokeWidth: number;
  opacity?: number;
  points?: { x: number; y: number }[];
  startX?: number;
  startY?: number;
  endX?: number;
  endY?: number;
  text?: string;
}

export const ImageMarkupModal: React.FC<ImageMarkupModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  photoId,
  initialCaption = '',
  initialSvgAnnotations,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number }>({ width: 800, height: 600 });

  // Freehand Pen (brush) is the default primary tool per user workflow
  const [activeTool, setActiveTool] = useState<ToolType>('brush');
  const [selectedColor, setSelectedColor] = useState<string>('#ef4444');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [markupOpacity, setMarkupOpacity] = useState<number>(1);
  const [textInput, setTextInput] = useState<string>('ملاحظة');
  const [caption, setCaption] = useState<string>(initialCaption);
  const [zoom, setZoom] = useState<number>(1);

  const [actions, setActions] = useState<DrawingAction[]>([]);
  const [redoStack, setRedoStack] = useState<DrawingAction[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentAction, setCurrentAction] = useState<DrawingAction | null>(null);

  const colors = [
    { name: 'أحمر', value: '#ef4444' },
    { name: 'أصفر', value: '#f59e0b' },
    { name: 'أزرق', value: '#3b82f6' },
    { name: 'أخضر', value: '#10b981' },
    { name: 'أبيض', value: '#ffffff' },
    { name: 'أسود', value: '#0f172a' },
  ];

  const hydrateSvgToActions = (
    svgList: PhotoSvgAnnotation[] | undefined,
    width: number,
    height: number
  ): DrawingAction[] => {
    if (!Array.isArray(svgList) || svgList.length === 0) return [];
    const toPx = (pt: { x: number; y: number }) => ({
      x: (pt.x / 100) * width,
      y: (pt.y / 100) * height,
    });
    return svgList.map((s) => {
      const toolMap: Record<PhotoSvgAnnotation['kind'], ToolType> = {
        pen: 'brush',
        highlight: 'highlighter',
        arrow: 'arrow',
        double_arrow: 'double_arrow',
        rect: 'rect',
        circle: 'circle',
        ellipse: 'ellipse',
        line: 'arrow',
        cloud: 'cloud',
        text: 'text',
      };
      const mappedTool = toolMap[s.kind] || 'brush';
      const pts = (s.points || []).map(toPx);
      if (mappedTool === 'brush' || mappedTool === 'highlighter') {
        return {
          tool: mappedTool,
          color: s.color || '#ef4444',
          strokeWidth: s.strokeWidth || 4,
          opacity: s.fillOpacity ?? 1,
          points: pts,
        };
      }
      const p0 = pts[0] || { x: width * 0.5, y: height * 0.5 };
      const p1 = pts[1] || p0;
      return {
        tool: mappedTool,
        color: s.color || '#ef4444',
        strokeWidth: s.strokeWidth || 4,
        opacity: s.fillOpacity ?? 1,
        startX: p0.x,
        startY: p0.y,
        endX: p1.x,
        endY: p1.y,
        ...(s.text ? { text: s.text } : {}),
      };
    });
  };

  useEffect(() => {
    if (!isOpen || !imageUrl) return;
    setCaption(initialCaption || '');
    setActions([]);
    setRedoStack([]);
    setZoom(1);
    setActiveTool('brush');
    setImageLoaded(false);
    const img = new Image();
    img.src = imageUrl;
    img.onload = () => {
      const w = img.naturalWidth || 800;
      const h = img.naturalHeight || 600;
      setNaturalSize({ width: w, height: h });
      if (Array.isArray(initialSvgAnnotations) && initialSvgAnnotations.length > 0) {
        setActions(hydrateSvgToActions(initialSvgAnnotations, w, h));
      }
      setImageLoaded(true);
    };
  }, [isOpen, imageUrl, initialCaption, initialSvgAnnotations]);

  const draftSvgAnnotations = React.useMemo(
    () =>
      imageLoaded
        ? serializeActionsToSvg(actions, naturalSize.width, naturalSize.height)
        : [],
    [actions, imageLoaded, naturalSize.width, naturalSize.height]
  );

  const { clear: clearMarkupDraft, flush: flushMarkupDraft } = usePersistentDraft(
    `image_markup_${photoId || 'active'}`,
    { caption, svgAnnotations: draftSvgAnnotations },
    isOpen && imageLoaded && (actions.length > 0 || caption !== (initialCaption || '')),
    (draft) => {
      if (typeof draft.caption === 'string') setCaption(draft.caption);
      if (Array.isArray(draft.svgAnnotations) && draft.svgAnnotations.length > 0) {
        setActions(hydrateSvgToActions(draft.svgAnnotations, naturalSize.width, naturalSize.height));
      }
    },
    3000
  );

  useEffect(() => {
    if (!imageLoaded) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const allActions = currentAction ? [...actions, currentAction] : actions;
    allActions.forEach(action => {
      drawShape(ctx, action);
    });
  }, [actions, currentAction, imageLoaded]);

  const drawArrowHead = (
    ctx: CanvasRenderingContext2D,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    headLength: number
  ) => {
    const angle = Math.atan2(toY - fromY, toX - fromX);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 6), toY - headLength * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 6), toY - headLength * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const drawShape = (ctx: CanvasRenderingContext2D, action: DrawingAction) => {
    const resScale = Math.max(1, naturalSize.width / 750);
    const scaledStroke = action.strokeWidth * resScale;
    ctx.save();
    ctx.globalAlpha = action.tool === 'highlighter' ? Math.min(0.45, action.opacity ?? 0.38) : (action.opacity ?? 1);
    ctx.strokeStyle = action.color;
    ctx.fillStyle = action.color;
    ctx.lineWidth = action.tool === 'highlighter' ? scaledStroke * 3 : scaledStroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (action.tool) {
      case 'brush':
      case 'highlighter':
        if (action.points && action.points.length > 1) {
          ctx.beginPath();
          ctx.moveTo(action.points[0].x, action.points[0].y);
          for (let i = 1; i < action.points.length; i++) {
            ctx.lineTo(action.points[i].x, action.points[i].y);
          }
          ctx.stroke();
        }
        break;

      case 'circle':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const r = Math.max(4, Math.hypot(action.endX - action.startX, action.endY - action.startY));
          ctx.beginPath();
          ctx.arc(action.startX, action.startY, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;

      case 'ellipse':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const cx = (action.startX + action.endX) / 2;
          const cy = (action.startY + action.endY) / 2;
          const rx = Math.max(4, Math.abs(action.endX - action.startX) / 2);
          const ry = Math.max(4, Math.abs(action.endY - action.startY) / 2);
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;

      case 'arrow':
      case 'double_arrow':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          ctx.beginPath();
          ctx.moveTo(action.startX, action.startY);
          ctx.lineTo(action.endX, action.endY);
          ctx.stroke();
          drawArrowHead(ctx, action.startX, action.startY, action.endX, action.endY, scaledStroke * 3.5);
          if (action.tool === 'double_arrow') {
            drawArrowHead(ctx, action.endX, action.endY, action.startX, action.startY, scaledStroke * 3.5);
          }
        }
        break;

      case 'rect':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const x = Math.min(action.startX, action.endX);
          const y = Math.min(action.startY, action.endY);
          const w = Math.abs(action.endX - action.startX);
          const h = Math.abs(action.endY - action.startY);
          ctx.strokeRect(x, y, w, h);
        }
        break;

      case 'cloud':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const rx = Math.min(action.startX, action.endX);
          const ry = Math.min(action.startY, action.endY);
          const rw = Math.max(12, Math.abs(action.endX - action.startX));
          const rh = Math.max(12, Math.abs(action.endY - action.startY));
          const step = Math.max(18, Math.min(rw, rh) / 4);
          const bumpsX = Math.max(2, Math.round(rw / step));
          const bumpsY = Math.max(2, Math.round(rh / step));
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          for (let i = 0; i < bumpsX; i++) {
            const x1 = rx + (rw * (i + 0.5)) / bumpsX;
            const x2 = rx + (rw * (i + 1)) / bumpsX;
            ctx.quadraticCurveTo(x1, ry - step * 0.45, x2, ry);
          }
          for (let i = 0; i < bumpsY; i++) {
            const y1 = ry + (rh * (i + 0.5)) / bumpsY;
            const y2 = ry + (rh * (i + 1)) / bumpsY;
            ctx.quadraticCurveTo(rx + rw + step * 0.45, y1, rx + rw, y2);
          }
          for (let i = bumpsX; i > 0; i--) {
            const x1 = rx + (rw * (i - 0.5)) / bumpsX;
            const x2 = rx + (rw * (i - 1)) / bumpsX;
            ctx.quadraticCurveTo(x1, ry + rh + step * 0.45, x2, ry + rh);
          }
          for (let i = bumpsY; i > 0; i--) {
            const y1 = ry + (rh * (i - 0.5)) / bumpsY;
            const y2 = ry + (rh * (i - 1)) / bumpsY;
            ctx.quadraticCurveTo(rx - step * 0.45, y1, rx, y2);
          }
          ctx.closePath();
          ctx.stroke();
        }
        break;

      case 'check_mark':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const x0 = Math.min(action.startX, action.endX);
          const y0 = Math.min(action.startY, action.endY);
          const w = Math.max(12, Math.abs(action.endX - action.startX));
          const h = Math.max(12, Math.abs(action.endY - action.startY));
          ctx.beginPath();
          ctx.moveTo(x0 + w * 0.14, y0 + h * 0.54);
          ctx.lineTo(x0 + w * 0.42, y0 + h * 0.82);
          ctx.lineTo(x0 + w * 0.88, y0 + h * 0.18);
          ctx.stroke();
        }
        break;

      case 'cross_mark':
        if (action.startX !== undefined && action.startY !== undefined && action.endX !== undefined && action.endY !== undefined) {
          const x0 = Math.min(action.startX, action.endX);
          const y0 = Math.min(action.startY, action.endY);
          const w = Math.max(12, Math.abs(action.endX - action.startX));
          const h = Math.max(12, Math.abs(action.endY - action.startY));
          ctx.beginPath();
          ctx.moveTo(x0 + w * 0.18, y0 + h * 0.18);
          ctx.lineTo(x0 + w * 0.82, y0 + h * 0.82);
          ctx.moveTo(x0 + w * 0.82, y0 + h * 0.18);
          ctx.lineTo(x0 + w * 0.18, y0 + h * 0.82);
          ctx.stroke();
        }
        break;

      case 'stamp_badge':
        if (action.startX !== undefined && action.startY !== undefined) {
          const label = action.text || 'SNAG';
          const fontSize = Math.max(16, Math.round(scaledStroke * 3.8));
          ctx.font = `bold ${fontSize}px 'Cairo', Arial, sans-serif`;
          const metrics = ctx.measureText(label);
          const bw = metrics.width + 28;
          const bh = fontSize + 18;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.roundRect(action.startX - bw / 2, action.startY - bh / 2, bw, bh, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = action.color === '#0f172a' ? '#ffffff' : action.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, action.startX, action.startY + 1);
        }
        break;

      case 'text':
        if (action.startX !== undefined && action.startY !== undefined && action.text) {
          const fontSize = Math.max(18, Math.round(scaledStroke * 4.2));
          ctx.font = `bold ${fontSize}px 'Cairo', Arial, sans-serif`;
          ctx.textBaseline = 'top';
          const textMetrics = ctx.measureText(action.text);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.beginPath();
          ctx.roundRect(action.startX - 8, action.startY - 6, textMetrics.width + 16, fontSize + 12, 6);
          ctx.fill();
          ctx.fillStyle = action.color === '#0f172a' ? '#ffffff' : action.color;
          ctx.fillText(action.text, action.startX, action.startY);
        }
        break;
    }

    ctx.restore();
  };

  const getCanvasCoordinates = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const commitAction = (next: DrawingAction) => {
    setActions(prev => [...prev, next]);
    setRedoStack([]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    const { x, y } = getCanvasCoordinates(e);

    if (activeTool === 'text' || activeTool === 'stamp_badge') {
      commitAction({
        tool: activeTool,
        color: selectedColor,
        strokeWidth,
        opacity: markupOpacity,
        startX: x,
        startY: y,
        text: textInput.trim() || (activeTool === 'stamp_badge' ? 'معتمد / فحص' : 'ملاحظة'),
      });
      setIsDrawing(false);
      return;
    }

    setIsDrawing(true);

    if (activeTool === 'brush' || activeTool === 'highlighter') {
      setCurrentAction({
        tool: activeTool,
        color: selectedColor,
        strokeWidth,
        opacity: markupOpacity,
        points: [{ x, y }],
      });
    } else {
      setCurrentAction({
        tool: activeTool,
        color: selectedColor,
        strokeWidth,
        opacity: markupOpacity,
        startX: x,
        startY: y,
        endX: x,
        endY: y,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentAction) return;
    e.preventDefault();
    const { x, y } = getCanvasCoordinates(e);

    if (currentAction.tool === 'brush' || currentAction.tool === 'highlighter') {
      setCurrentAction(prev => (prev ? { ...prev, points: [...(prev.points || []), { x, y }] } : null));
    } else {
      setCurrentAction(prev => (prev ? { ...prev, endX: x, endY: y } : null));
    }
  };

  const handlePointerUp = () => {
    if (isDrawing && currentAction) {
      commitAction(currentAction);
    }
    setIsDrawing(false);
    setCurrentAction(null);
  };

  const handleUndo = () => {
    setActions(prev => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack(r => [...r, last]);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack(prev => {
      if (prev.length === 0) return prev;
      const restored = prev[prev.length - 1];
      setActions(a => [...a, restored]);
      return prev.slice(0, -1);
    });
  };

  const handleClear = () => {
    setActions([]);
    setRedoStack([]);
    clearMarkupDraft();
  };

  function serializeActionsToSvg(
    list: DrawingAction[],
    width: number,
    height: number
  ): PhotoSvgAnnotation[] {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const norm = (x: number, y: number) => ({
      x: Number(((x / safeW) * 100).toFixed(2)),
      y: Number(((y / safeH) * 100).toFixed(2)),
    });
    return list.map((a, idx) => {
      const kindMap: Record<ToolType, PhotoSvgAnnotation['kind']> = {
        brush: 'pen',
        highlighter: 'highlight',
        circle: 'circle',
        ellipse: 'ellipse',
        arrow: 'arrow',
        double_arrow: 'double_arrow',
        rect: 'rect',
        cloud: 'cloud',
        check_mark: 'pen',
        cross_mark: 'pen',
        stamp_badge: 'text',
        text: 'text',
      };
      const pts =
        a.points && a.points.length > 0
          ? a.points.map((p) => norm(p.x, p.y))
          : [
              norm(a.startX ?? 0, a.startY ?? 0),
              norm(a.endX ?? a.startX ?? 0, a.endY ?? a.startY ?? 0),
            ];
      return {
        id: `svg-${idx}-${Date.now()}`,
        kind: kindMap[a.tool] || 'pen',
        points: pts,
        color: a.color,
        strokeWidth: a.strokeWidth,
        fillOpacity: a.opacity,
        ...(a.text ? { text: a.text } : {}),
      };
    });
  }

  const handleSaveAnnotatedImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = naturalSize.width;
    compositeCanvas.height = naturalSize.height;
    const compositeCtx = compositeCanvas.getContext('2d');
    if (!compositeCtx) return;

    const svgAnnotations = serializeActionsToSvg(actions, naturalSize.width, naturalSize.height);

    const img = new Image();
    if (imageUrl.startsWith('http')) {
      img.crossOrigin = 'anonymous';
    }
    img.src = imageUrl;
    img.onload = () => {
      compositeCtx.drawImage(img, 0, 0, naturalSize.width, naturalSize.height);
      compositeCtx.drawImage(canvas, 0, 0, naturalSize.width, naturalSize.height);
      const finalDataUrl = compositeCanvas.toDataURL('image/jpeg', 0.9);
      clearMarkupDraft();
      onSave(finalDataUrl, caption, svgAnnotations);
      onClose();
    };
  };

  if (!isOpen) return null;

  const toolButtons: Array<{ id: ToolType; label: string; icon: React.ReactNode }> = [
    { id: 'brush', label: 'قلم', icon: <Pencil className="w-3.5 h-3.5" /> },
    { id: 'highlighter', label: 'هايلايتر', icon: <Highlighter className="w-3.5 h-3.5" /> },
    { id: 'arrow', label: 'سهم', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
    { id: 'double_arrow', label: 'مزدوج', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'circle', label: 'دائرة', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'ellipse', label: 'بيضاوي', icon: <Circle className="w-3.5 h-3.5 scale-x-125" /> },
    { id: 'rect', label: 'مربع', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'cloud', label: 'سحابة', icon: <Cloud className="w-3.5 h-3.5" /> },
    { id: 'check_mark', label: 'صح', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    { id: 'cross_mark', label: 'خطأ', icon: <XCircle className="w-3.5 h-3.5" /> },
    { id: 'stamp_badge', label: 'ختم', icon: <Stamp className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'نص', icon: <Type className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
      <div className="bg-[#0F1623] border border-slate-800 sm:rounded-lg w-full max-w-5xl h-[100dvh] sm:h-[90vh] flex flex-col shadow-2xl overflow-hidden text-slate-100">
        {/* Clean Compact Header */}
        <div className="flex items-center justify-between px-3 sm:px-5 py-2.5 border-b border-slate-800 bg-[#0B0F17] gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-4 h-4 text-blue-400 shrink-0" />
            <h3 className="font-semibold text-sm text-slate-100 truncate">الرسم والتعليق الهندسي على الصورة</h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              className="w-9 h-9 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              title="تصغير"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="w-9 h-9 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              title="تكبير"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={actions.length === 0}
              className="w-9 h-9 sm:w-auto sm:px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1"
              title="تراجع"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">تراجع</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="w-9 h-9 sm:w-auto sm:px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1"
              title="إعادة"
            >
              <RotateCw className="w-4 h-4" />
              <span className="hidden sm:inline">إعادة</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={actions.length === 0}
              className="w-9 h-9 sm:w-auto sm:px-2.5 rounded-md bg-slate-800 hover:bg-rose-950/60 text-rose-400 disabled:opacity-35 text-xs font-semibold flex items-center justify-center gap-1"
              title="مسح"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">مسح</span>
            </button>
            <button
              type="button"
              onClick={() => {
                flushMarkupDraft();
                onClose();
              }}
              className="w-9 h-9 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Expanded CAD Photo Markup Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2 bg-[#0F1623] border-b border-slate-800 text-xs">
          <div className="flex items-center gap-1 bg-[#090D16] p-1 rounded-md border border-slate-800 overflow-x-auto max-w-full">
            {toolButtons.map(tb => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setActiveTool(tb.id)}
                className={`min-h-[36px] flex items-center gap-1 px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                  activeTool === tb.id
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {tb.icon}
                <span>{tb.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#090D16] px-2.5 py-1.5 rounded-md border border-slate-800">
              {colors.map(c => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setSelectedColor(c.value)}
                  className={`w-5 h-5 rounded-full border transition-transform ${
                    selectedColor === c.value ? 'scale-110 ring-2 ring-blue-400 border-white' : 'border-slate-600'
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                />
              ))}
            </div>

            <div className="flex items-center gap-2 bg-[#090D16] px-2.5 py-1.5 rounded-md border border-slate-800">
              <span className="text-slate-400 text-[11px]">السُمك:</span>
              <input
                type="range"
                min={1}
                max={14}
                step={1}
                value={strokeWidth}
                onChange={e => setStrokeWidth(Number(e.target.value))}
                className="w-20 accent-blue-600 cursor-pointer"
              />
              <span className="font-code text-blue-400 w-7 text-end tabular-nums text-[11px]">
                {strokeWidth}px
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-[#090D16] px-2.5 py-1.5 rounded-md border border-slate-800">
              <span className="text-slate-400 text-[11px]">الوضوح:</span>
              <input
                type="range"
                min={25}
                max={100}
                step={5}
                value={Math.round(markupOpacity * 100)}
                onChange={e => setMarkupOpacity(Number(e.target.value) / 100)}
                className="w-16 accent-blue-600 cursor-pointer"
              />
              <span className="font-code text-slate-300 w-8 text-end tabular-nums text-[11px]">
                {Math.round(markupOpacity * 100)}%
              </span>
            </div>

            {(activeTool === 'text' || activeTool === 'stamp_badge') && (
              <input
                type="text"
                value={textInput}
                onChange={e => setTextInput(e.target.value)}
                placeholder={activeTool === 'stamp_badge' ? 'نص الختم...' : 'النص...'}
                className="bg-[#090D16] border border-blue-500/60 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-400 w-36"
              />
            )}
          </div>
        </div>

        {/* Drawing Canvas */}
        <div className="flex-1 bg-[#090D16] overflow-auto flex items-center justify-center p-3 sm:p-4 relative select-none">
          <div
            className="relative rounded-md shadow-2xl overflow-hidden origin-center transition-transform duration-100"
            style={{
              aspectRatio: `${naturalSize.width} / ${naturalSize.height}`,
              transform: `scale(${zoom})`,
            }}
          >
            {imageUrl?.trim() ? (
              <img
                src={imageUrl}
                alt="Site Photo"
                className="max-h-[60dvh] object-contain block pointer-events-none"
              />
            ) : null}
            <canvas
              ref={canvasRef}
              width={naturalSize.width}
              height={naturalSize.height}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
            />
          </div>
        </div>

        {/* Bottom Caption & Save */}
        <div className="px-3 sm:px-5 py-3 bg-[#0B0F17] border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <input
            type="text"
            value={caption}
            onChange={e => setCaption(e.target.value)}
            placeholder="تعليق الصورة (اختياري)..."
            className="flex-1 min-h-[44px] bg-[#0F1623] border border-slate-700 rounded-md px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => {
                flushMarkupDraft();
                onClose();
              }}
              className="min-h-[44px] px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSaveAnnotatedImage}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>حفظ الصورة</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
