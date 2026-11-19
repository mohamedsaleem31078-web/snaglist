import React, { useState, useEffect, useRef } from 'react';
import {
  X, Check, Camera, Image as ImageIcon, MapPin,
  Trash2, Edit3, Upload, Layers, Shapes, Type, CalendarCheck2
} from 'lucide-react';
import {
  Discipline,
  Observation,
  ObservationStatus,
  PhotoAnnotation,
  PinAnnotationShape,
} from '../types';
import { generateNextSerial } from '../utils/helpers';
import { compressImage } from '../utils/imageCompressor';
import { ImageMarkupModal } from './ImageMarkupModal';

interface ObservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (observation: Observation) => void;
  disciplines: Discipline[];
  allObservations: Observation[];
  editObservation?: Observation | null;
  initialPinCoords?: { x: number; y: number } | null;
  initialShape?: PinAnnotationShape | null;
  blueprintUrl?: string;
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
  language = 'ar',
}) => {
  const isAr = language === 'ar';

  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string>(
    disciplines[0]?.id || 'arch'
  );
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [locationZone, setLocationZone] = useState<string>('Piazza');
  const [status, setStatus] = useState<ObservationStatus>('open');
  const [closedAt, setClosedAt] = useState<string>('');
  const [pinCustomText, setPinCustomText] = useState<string>('');
  const [pinCoords, setPinCoords] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [annotationShape, setAnnotationShape] = useState<PinAnnotationShape | undefined>(undefined);
  const [photos, setPhotos] = useState<PhotoAnnotation[]>([]);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);

  const [markupPhoto, setMarkupPhoto] = useState<{ id: string; url: string; caption?: string } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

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
      setSerialNumber(editObservation.serialNumber);
      setTitle(editObservation.title);
      setDescription(editObservation.description || '');
      setLocationZone(editObservation.locationZone || 'Piazza');
      setStatus(editObservation.status || 'open');
      setClosedAt(editObservation.closedAt || '');
      setPinCustomText(editObservation.pinCustomText || '');
      setPinCoords(editObservation.pin || { x: 50, y: 50 });
      setAnnotationShape(editObservation.annotationShape);
      setPhotos(editObservation.photos || []);
    } else {
      const defaultDisc = disciplines[0];
      const initialDiscId = defaultDisc?.id || 'arch';
      setSelectedDisciplineId(initialDiscId);
      const generated = generateNextSerial(defaultDisc?.code || 'ARC', allObservations);
      setSerialNumber(generated);
      setTitle('');
      setDescription('');
      setLocationZone('Piazza');
      setStatus('open');
      setClosedAt('');
      setPinCustomText('');
      setPinCoords(initialPinCoords || { x: 50, y: 50 });
      setAnnotationShape(initialShape || undefined);
      setPhotos([]);
    }
  }, [isOpen, editObservation, initialPinCoords, initialShape, disciplines, allObservations]);

  const handleDisciplineChange = (newDiscId: string) => {
    setSelectedDisciplineId(newDiscId);
    if (!editObservation) {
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

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
          id: `photo-${Date.now()}-${i}`,
          originalUrl: compressedUrl,
          caption: '',
          uploadedAt: new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US'),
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

  const handleUpdateCaption = (photoId: string, captionText: string) => {
    setPhotos(prev =>
      prev.map(p => (p.id === photoId ? { ...p, caption: captionText } : p))
    );
  };

  const handleDeletePhoto = (photoId: string) => {
    setPhotos(prev => prev.filter(p => p.id !== photoId));
  };

  const handleSaveMarkup = (annotatedDataUrl: string, updatedCaption: string) => {
    if (!markupPhoto) return;
    setPhotos(prev =>
      prev.map(p =>
        p.id === markupPhoto.id
          ? { ...p, annotatedUrl: annotatedDataUrl, markedUpUrl: annotatedDataUrl, caption: updatedCaption }
          : p
      )
    );
    setMarkupPhoto(null);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setValidationError(isAr ? 'يرجى كتابة وصف الملاحظة / العنوان المختصر أولاً' : 'Please enter observation description / title');
      return;
    }
    setValidationError(null);

    const obs: Observation = {
      id: editObservation ? editObservation.id : `obs-${Date.now()}`,
      serialNumber,
      disciplineId: selectedDisciplineId,
      title: title.trim(),
      description: description.trim(),
      locationZone: locationZone.trim() || 'Piazza',
      pin: pinCoords,
      annotationShape,
      pinCustomText: pinCustomText.trim() || undefined,
      status,
      photos,
      createdAt: editObservation ? editObservation.createdAt : new Date().toISOString().slice(0, 10),
      closedAt: status === 'closed' ? (closedAt || new Date().toISOString().slice(0, 10)) : undefined,
    };

    onSave(obs);
    onClose();
  };

  if (!isOpen) return null;

  const currentDisc = disciplines.find(d => d.id === selectedDisciplineId);
  const shapeLabel =
    annotationShape?.kind === 'rect'
      ? isAr ? 'منطقة مستطيلة / بلاطات' : 'Rectangular Area'
      : annotationShape?.kind === 'circle'
      ? isAr ? 'منطقة دائرية' : 'Circular Zone'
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

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 md:p-6 overflow-y-auto" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden text-slate-800 max-h-[92vh] flex flex-col my-auto font-sans">

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-xs text-sm"
                style={{ backgroundColor: currentDisc?.color || '#0f2237' }}
              >
                {currentDisc?.code || 'GEM'}
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <span>{editObservation ? (isAr ? 'تعديل بيانات الملاحظة' : 'Edit Observation') : (isAr ? 'إضافة ملاحظة جديدة على المخطط' : 'Add New Observation')}</span>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                    {serialNumber}
                  </span>
                </h2>
                <p className="text-xs text-slate-500">
                  {isAr ? 'سجل ملاحظات المتحف المصري الكبير' : 'The Grand Egyptian Museum Punch List'}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600 hover:text-slate-900 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
            {validationError && (
              <div className="bg-rose-50 border border-rose-300 text-rose-800 px-3.5 py-2 rounded-xl font-bold flex items-center justify-between">
                <span>{validationError}</span>
                <button type="button" onClick={() => setValidationError(null)} className="text-rose-600 hover:text-rose-900">✕</button>
              </div>
            )}

            {/* 1. Discipline & Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isAr ? '1. اختيار البند والتخصص:' : '1. Discipline / Category:'}</span>
                </label>
                <select
                  value={selectedDisciplineId}
                  onChange={e => handleDisciplineChange(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-amber-600 shadow-2xs"
                >
                  {disciplines.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {isAr ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {isAr ? 'حالة الملاحظة:' : 'Observation Status:'}
                </label>
                <select
                  value={status}
                  onChange={e => handleStatusChange(e.target.value as ObservationStatus)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-amber-600 shadow-2xs"
                >
                  <option value="open">{isAr ? 'مفتوحة (جديدة)' : 'Open (New)'}</option>
                  <option value="in_progress">{isAr ? 'قيد التنفيذ والمعالجة' : 'In Progress'}</option>
                  <option value="verified">{isAr ? 'تم التحقق والفحص' : 'Verified'}</option>
                  <option value="closed">{isAr ? 'مغلقة ومعتمدة' : 'Closed'}</option>
                  <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                </select>
              </div>

              {status === 'closed' && (
                <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <label className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                    <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{isAr ? 'تاريخ إغلاق الملاحظة:' : 'Closing Date:'}</span>
                  </label>
                  <input
                    type="date"
                    value={closedAt}
                    onChange={e => setClosedAt(e.target.value)}
                    className="bg-white border border-emerald-300 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              )}
            </div>

            {/* 2. Work Item Title + Custom Pin Label */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  {isAr ? '2. وصف الملاحظة / العنوان المختصر: *' : '2. Observation Description / Title: *'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={isAr ? 'مثال: رخام التيراس الخارجي، نخل بلدي، زلط بازلتي...' : 'e.g. Terrace Marble, Palm Trees, Gravel...'}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-600 shadow-2xs font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1">
                  <Type className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isAr ? 'كتابة مختصرة على الدبوس:' : 'Custom Pin Text:'}</span>
                </label>
                <input
                  type="text"
                  value={pinCustomText}
                  onChange={e => setPinCustomText(e.target.value)}
                  placeholder={isAr ? 'اختياري (مثال: A12)' : 'Optional pin label'}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-600 shadow-2xs"
                />
              </div>
            </div>

            {/* 3. Description & Location Zone */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  {isAr ? '3. الوصف الفني للملاحظة:' : '3. Technical Description:'}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder={isAr ? 'اكتب تفاصيل الملاحظة والخلل المطلوب إصلاحه...' : 'Describe the observation defect and required fix...'}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-600 shadow-2xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  {isAr ? 'الموقع / المنطقة:' : 'Location / Zone:'}
                </label>
                <input
                  type="text"
                  value={locationZone}
                  onChange={e => setLocationZone(e.target.value)}
                  placeholder={isAr ? 'مثال: Piazza أو مدخل 1' : 'e.g. Piazza or Gate 1'}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-600 shadow-2xs"
                />
              </div>
            </div>

            {/* 4. Pin Placement & Shape Indicator */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-amber-600" />
                  <span className="font-bold text-slate-900">
                    {isAr ? '4. موقع الدبوس على المخطط (انقر لتعديل الإحداثيات):' : '4. Pin Coordinates on Blueprint:'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {annotationShape && annotationShape.kind !== 'pin' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                      <Shapes className="w-3 h-3" />
                      {shapeLabel}
                    </span>
                  )}
                  <div className="font-mono text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    X: {pinCoords.x}% | Y: {pinCoords.y}%
                  </div>
                </div>
              </div>

              <div
                onClick={handleMiniMapClick}
                className="relative w-full h-36 bg-slate-200 rounded-lg overflow-hidden border border-slate-300 cursor-crosshair group shadow-inner"
                title={isAr ? 'انقر في أي مكان لإسقاط وتثبيت الدبوس' : 'Click anywhere on drawing to place pin'}
              >
                <img
                  src={blueprintUrl}
                  alt="Blueprint Mini View"
                  className="w-full h-full object-cover select-none pointer-events-none"
                />

                {annotationShape && annotationShape.kind !== 'pin' && annotationShape.points.length >= 2 && (
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                    {annotationShape.kind === 'rect' && (
                      <rect
                        x={Math.min(annotationShape.points[0].x, annotationShape.points[1].x)}
                        y={Math.min(annotationShape.points[0].y, annotationShape.points[1].y)}
                        width={Math.abs(annotationShape.points[1].x - annotationShape.points[0].x)}
                        height={Math.abs(annotationShape.points[1].y - annotationShape.points[0].y)}
                        fill={currentDisc?.color || '#d97706'}
                        fillOpacity="0.22"
                        stroke={currentDisc?.color || '#d97706'}
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {annotationShape.kind === 'circle' && (() => {
                      const p0 = annotationShape.points[0];
                      const p1 = annotationShape.points[1];
                      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
                      return (
                        <circle
                          cx={p0.x}
                          cy={p0.y}
                          r={r}
                          fill={currentDisc?.color || '#d97706'}
                          fillOpacity="0.22"
                          stroke={currentDisc?.color || '#d97706'}
                          strokeWidth="1"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })()}
                    {annotationShape.kind === 'line' && (
                      <line
                        x1={annotationShape.points[0].x}
                        y1={annotationShape.points[0].y}
                        x2={annotationShape.points[1].x}
                        y2={annotationShape.points[1].y}
                        stroke={currentDisc?.color || '#d97706'}
                        strokeWidth="2.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {annotationShape.kind === 'polygon' && (
                      <polygon
                        points={annotationShape.points.map(p => `${p.x},${p.y}`).join(' ')}
                        fill={currentDisc?.color || '#d97706'}
                        fillOpacity="0.22"
                        stroke={currentDisc?.color || '#d97706'}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                )}

                <div
                  className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
                  style={{ left: `${pinCoords.x}%`, top: `${pinCoords.y}%` }}
                >
                  <div
                    className="w-4 h-4 rounded-full border-2 border-white shadow-md flex items-center justify-center text-[8px] font-bold text-white"
                    style={{ backgroundColor: currentDisc?.color || '#0f2237' }}
                  >
                    •
                  </div>
                  <div className="w-0.5 h-1.5 bg-slate-900" />
                </div>
              </div>
            </div>

            {/* 5. Photos Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isAr ? '5. صور الملاحظة وتحديد الخلل الهندسي بالأدوات:' : '5. Photos & Markup Tools:'}</span>
                </label>

                <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all">
                  <Upload className="w-3.5 h-3.5 text-amber-700" />
                  <span>{isUploadingPhotos ? (isAr ? 'جاري المعالجة...' : 'Processing...') : (isAr ? 'تحميل صورة من الكمبيوتر' : 'Upload Photo')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                    disabled={isUploadingPhotos}
                  />
                </label>
              </div>

              {photos.length === 0 ? (
                <div className="p-6 border-2 border-dashed border-slate-200 rounded-xl text-center bg-slate-50 text-slate-500">
                  <ImageIcon className="w-8 h-8 mx-auto text-slate-400 mb-1" />
                  <p className="text-xs font-semibold">{isAr ? 'لا توجد صور مرفقة بعد' : 'No photos attached yet'}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr ? 'يمكنك رفع صور من جهازك لتحديد الملاحظة والتعليم عليها بأدوات الأسهم والدوائر والمقاسات' : 'Upload photos to draw arrows, callouts, and defect measurements'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {photos.map(photo => (
                    <div
                      key={photo.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 relative shadow-2xs"
                    >
                      <div className="relative h-32 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                        <img
                          src={photo.markedUpUrl || photo.annotatedUrl || photo.originalUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(photo.id)}
                          className="absolute top-1.5 left-1.5 p-1 bg-red-600 text-white rounded-md hover:bg-red-700 shadow-xs"
                          title={isAr ? 'حذف الصورة' : 'Delete photo'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setMarkupPhoto({ id: photo.id, url: photo.originalUrl, caption: photo.caption })}
                          className="absolute bottom-1.5 left-1.5 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-md text-[10px] flex items-center gap-1 shadow-md"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{isAr ? 'أدوات التحديد والتعليم' : 'Markup Tools'}</span>
                        </button>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={photo.caption || ''}
                          onChange={e => handleUpdateCaption(photo.id, e.target.value)}
                          placeholder={isAr ? 'اكتب تعليقاً على هذه الصورة...' : 'Enter caption for this photo...'}
                          className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-[11px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-amber-600"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </form>

          {/* Footer */}
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs transition-colors"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>

            <button
              onClick={handleSubmit}
              className="px-5 py-2 rounded-lg bg-[#0f2237] hover:bg-[#1a3654] text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-all"
            >
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{editObservation ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : (isAr ? 'حفظ الملاحظة وإسقاط الدبوس' : 'Save Observation & Lock Pin')}</span>
            </button>
          </div>

        </div>
      </div>

      {markupPhoto && (
        <ImageMarkupModal
          isOpen={Boolean(markupPhoto)}
          onClose={() => setMarkupPhoto(null)}
          imageUrl={markupPhoto.url}
          photoId={markupPhoto.id}
          initialCaption={markupPhoto.caption}
          onSave={handleSaveMarkup}
        />
      )}
    </>
  );
};
