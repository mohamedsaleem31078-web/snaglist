import React, { useState } from 'react';
import { 
  Camera, Upload, Calendar, MapPin, Plus, 
  Trash2, Edit3, Image as ImageIcon, 
  Search, Check, CheckSquare, Square,
  Printer, ArrowRight, ArrowLeft, X
} from 'lucide-react';
import { DailyPhoto, Discipline, ProjectMetadata } from '../types';
import { compressImage } from '../utils/imageCompressor';
import { ImageMarkupModal } from './ImageMarkupModal';
import { getPhotoGridCssClass } from '../utils/printEngine';

interface DailyPhotoGalleryProps {
  photos: DailyPhoto[];
  onAddPhotos: (newPhotos: DailyPhoto[]) => void;
  onUpdatePhoto: (photo: DailyPhoto) => void;
  onDeletePhoto: (id: string) => void;
  disciplines: Discipline[];
  project: ProjectMetadata;
  language: 'ar' | 'en';
  onCreateSnagFromPhoto: (photo: DailyPhoto) => void;
  onAddToPhotoReport: (photo: DailyPhoto) => void;
  onSendPhotosToLetters?: (selectedPhotos: DailyPhoto[]) => void;
  onBack?: () => void;
}

export const DailyPhotoGallery: React.FC<DailyPhotoGalleryProps> = ({
  photos,
  onAddPhotos,
  onUpdatePhoto,
  onDeletePhoto,
  project,
  language,
  onCreateSnagFromPhoto,
  onAddToPhotoReport,
  onBack,
}) => {
  const isAr = language === 'ar';
  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterZone, setFilterZone] = useState<string>('all');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Multi-selection state
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());

  // Markup modal & Metadata drawer state
  const [markupPhoto, setMarkupPhoto] = useState<DailyPhoto | null>(null);
  const [editingMetaPhoto, setEditingMetaPhoto] = useState<DailyPhoto | null>(null);

  // Print Preview Studio State (Timestamps OFF by default per V6 Part 8)
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [printLang, setPrintLang] = useState<'ar' | 'en'>(language);
  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [printGridCount, setPrintGridCount] = useState<1 | 2 | 4 | 6 | 8 | 10>(4);
  const [showPrintHeader, setShowPrintHeader] = useState(true);
  const [showPrintCaptions, setShowPrintCaptions] = useState(true);
  const [showPrintTimestamps, setShowPrintTimestamps] = useState(false);

  // Group photos by date & zone
  const uniqueDates = Array.from(new Set(photos.map(p => p.date))).sort().reverse();
  const uniqueZones = Array.from(new Set(photos.map(p => p.zone).filter(Boolean)));

  // Filter photos
  const filtered = photos.filter(p => {
    if (selectedDate !== 'all' && p.date !== selectedDate) return false;
    if (filterZone !== 'all' && p.zone !== filterZone) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCaption = (p.caption || '').toLowerCase().includes(q);
      const matchZone = (p.zone || '').toLowerCase().includes(q);
      const matchMaterial = (p.material || '').toLowerCase().includes(q);
      const matchWork = (p.workCategory || '').toLowerCase().includes(q);
      const matchIr = (p.linkedIrReference || '').toLowerCase().includes(q);
      const matchKw = (p.keywords || []).some(k => k.toLowerCase().includes(q));
      if (!matchCaption && !matchZone && !matchMaterial && !matchWork && !matchIr && !matchKw) return false;
    }
    return true;
  });

  const selectedPhotos = photos.filter(p => selectedPhotoIds.has(p.id));

  // Multi-file processing helper
  const processFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

    const newItems: DailyPhoto[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      try {
        const compressedUrl = await compressImage(file, 1600, 1600, 0.82);
        newItems.push({
          id: `photo-${Date.now()}-${i}`,
          url: compressedUrl,
          date: todayStr,
          time: timeStr,
          zone: 'Piazza',
          caption: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
        });
      } catch (err) {
        console.error('Failed to compress image:', err);
      }
    }

    if (newItems.length > 0) {
      onAddPhotos(newItems);
    }
    setIsUploading(false);
  };

  const handleFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await processFiles(e.target.files);
      e.target.value = '';
    }
  };

  // Drag and Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedPhotoIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedPhotoIds.size === filtered.length) {
      setSelectedPhotoIds(new Set());
    } else {
      setSelectedPhotoIds(new Set(filtered.map(p => p.id)));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedPhotoIds.size === 0) return;
    const count = selectedPhotoIds.size;
    if (window.confirm(isAr ? `هل أنت متأكد من حذف ${count} صورة محددة؟` : `Delete ${count} selected photos?`)) {
      selectedPhotoIds.forEach(id => onDeletePhoto(id));
      setSelectedPhotoIds(new Set());
    }
  };

  const handleSaveMarkup = (annotatedUrl: string, captionText: string) => {
    if (!markupPhoto) return;
    onUpdatePhoto({
      ...markupPhoto,
      annotatedUrl,
      caption: captionText || markupPhoto.caption,
    });
    setMarkupPhoto(null);
  };

  // Open Print Preview Modal
  const handlePrintDailyGallery = () => {
    setPrintLang(language);
    setIsPrintPreviewOpen(true);
  };

  const executeNativePrint = () => {
    setIsPrintPreviewOpen(false);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const isPrintAr = printLang === 'ar';

  return (
    <div 
      className="space-y-4 text-slate-800"
      dir={isAr ? 'rtl' : 'ltr'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <style>{`@media print { @page { size: ${paperSize.toUpperCase()} ${orientation}; margin: 8mm; } }`}</style>

      {/* 1. Official Printable Header (Visible only on print) */}
      {showPrintHeader && (
        <div className="hidden print:block border-2 border-slate-900 p-4 mb-4 rounded-md" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-3" dir="ltr">
            <img
              src="/assets/aistudio/gem_official_logo.jpg"
              alt=""
              className="h-12 w-auto object-contain"
            />
            <div className="text-center px-3">
              <h1 className="text-base font-extrabold text-slate-900">
                {isPrintAr ? 'سجل التوثيق الفوتوغرافي اليومي لمشروع المتحف المصري الكبير' : 'Grand Egyptian Museum - Daily Field Photographic Log'}
              </h1>
              <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {isPrintAr ? 'التاريخ:' : 'Date:'} {selectedDate === 'all' ? new Date().toISOString().slice(0, 10) : selectedDate} · {isPrintAr ? 'الموقع:' : 'Zone:'} {filterZone === 'all' ? (project.zoneOrArea || 'Plaza') : filterZone}
              </p>
            </div>
            <img
              src="/assets/aistudio/hill_ehaf_official_logo.jpg"
              alt=""
              className="h-10 w-auto object-contain"
            />
          </div>
          <div className="grid grid-cols-4 gap-2 text-[10px] bg-slate-50 p-2 rounded border border-slate-300">
            <div><span className="font-bold">{isPrintAr ? 'المشروع:' : 'Project:'}</span> {isPrintAr ? project.projectNameAr : project.projectNameEn}</div>
            <div><span className="font-bold">{isPrintAr ? 'اللوحة:' : 'Drawing:'}</span> {project.drawingNumber}</div>
            <div><span className="font-bold">{isPrintAr ? 'الاستشاري:' : 'Consultant:'}</span> {isPrintAr ? 'هيل إنترناشونال / إيهاب' : 'Hill International / EHAF'}</div>
            <div><span className="font-bold">{isPrintAr ? 'عدد الصور:' : 'Photos:'}</span> {filtered.length}</div>
          </div>
        </div>
      )}

      {/* 2. Top Header & Action Controls (Hidden on print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors shrink-0"
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Camera className="w-5 h-5 text-amber-600" />
              <span>{isAr ? 'معرض الصور الميداني اليومي' : 'Daily Field Photo Gallery'}</span>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                {photos.length} {isAr ? 'صورة' : 'Photos'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr 
                ? 'رفع وحفظ صور الموقع اليومية بالتاريخ والوقت مع أدوات التعليم وإدراجها في التقارير والملاحظات'
                : 'Capture, archive, mark up, and organize daily site photos for official reports and observations'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handlePrintDailyGallery}
            className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all"
            title={isAr ? 'معاينة وطباعة سجل الصور' : 'Print Preview Photo Log'}
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>{isAr ? 'معاينة وطباعة السجل' : 'Print Preview'}</span>
          </button>

          <label className="cursor-pointer px-4 py-2 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-all">
            <Upload className="w-4 h-4" />
            <span>{isUploading ? (isAr ? 'جاري ضغط وحفظ الصور...' : 'Compressing...') : (isAr ? 'رفع صور من الجهاز' : 'Upload Photos')}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesUpload}
              className="hidden"
              disabled={isUploading}
            />
          </label>
        </div>
      </div>

      {/* Drag & Drop Overlay indicator */}
      {isDragging && (
        <div className="bg-amber-50 border-2 border-dashed border-amber-500 rounded-xl p-8 text-center animate-pulse no-print">
          <Upload className="w-8 h-8 text-amber-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-amber-900">
            {isAr ? 'أفلت الصور هنا لرفعها وضغطها فوراً في المعرض' : 'Drop photos here to upload and compress into the gallery'}
          </p>
        </div>
      )}

      {/* 3. Filters Strip & Bulk Actions (Hidden on print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        
        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث في تعليقات الصور أو المواقع...' : 'Search photo captions or zones...'}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg pr-9 pl-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-amber-600"
          />
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-500" />
          <select
            value={selectedDate}
            onChange={e => setSelectedDate(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none"
          >
            <option value="all">{isAr ? 'كافة التواريخ' : 'All Dates'}</option>
            {uniqueDates.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        {/* Zone Filter */}
        {uniqueZones.length > 0 && (
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-slate-500" />
            <select
              value={filterZone}
              onChange={e => setFilterZone(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none"
            >
              <option value="all">{isAr ? 'كافة المناطق' : 'All Zones'}</option>
              {uniqueZones.map(z => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </div>
        )}

        {/* Multi-Select Toggle */}
        <button
          onClick={handleSelectAll}
          className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold flex items-center gap-1.5"
        >
          {selectedPhotoIds.size === filtered.length && filtered.length > 0 ? (
            <CheckSquare className="w-4 h-4 text-amber-600" />
          ) : (
            <Square className="w-4 h-4 text-slate-400" />
          )}
          <span>{selectedPhotoIds.size === filtered.length ? (isAr ? 'إلغاء التحديد' : 'Deselect All') : (isAr ? 'تحديد الكل' : 'Select All')}</span>
        </button>
      </div>

      {/* 4. Sticky Bulk Selection Toolbar when items are selected */}
      {selectedPhotoIds.size > 0 && (
        <div className="bg-slate-900 text-white rounded-xl p-3 shadow-xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-150 no-print">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center">
              {selectedPhotoIds.size}
            </span>
            <span className="text-xs font-bold">
              {isAr ? `تم تحديد ${selectedPhotoIds.size} صورة` : `${selectedPhotoIds.size} photos selected`}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Send to Photo Report Studio */}
            <button
              onClick={() => {
                if (selectedPhotos.length > 0) {
                  onAddToPhotoReport(selectedPhotos[0]);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{isAr ? 'إدراج في التقرير المصور' : 'Send to Photo Report'}</span>
            </button>

            {/* Delete Selected */}
            <button
              onClick={handleDeleteSelected}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'حذف المحدد' : 'Delete'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 5. Photo Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-slate-300 rounded-2xl p-12 text-center no-print">
          <ImageIcon className="w-12 h-12 text-slate-400 mx-auto mb-3" />
          <h3 className="font-bold text-sm text-slate-800">
            {isAr ? 'لا توجد صور في المعرض لهذا التاريخ' : 'No photos found for selected filter'}
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {isAr ? 'اضغط على زر "رفع صور من الجهاز" أو اسحب الصور مباشرة إلى الصفحة' : 'Click "Upload Photos" or drag & drop image files anywhere'}
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 print:${getPhotoGridCssClass(printGridCount)} print:gap-3`}>
          {filtered.map(photo => {
            const displayUrl = photo.annotatedUrl || photo.url;
            const isSelected = selectedPhotoIds.has(photo.id);

            return (
              <div
                key={photo.id}
                className={`bg-white border rounded-xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between print:border-slate-300 print:shadow-none print:break-inside-avoid ${
                  isSelected ? 'border-amber-500 ring-2 ring-amber-400' : 'border-slate-200'
                }`}
              >
                {/* Clean White Photo Frame (No black backdrop) */}
                <div className="relative group bg-white p-1.5 h-48 print:h-52 overflow-hidden flex items-center justify-center border-b border-slate-100">
                  <img
                    src={displayUrl}
                    alt={photo.caption || 'Site Photo'}
                    className="max-h-full max-w-full object-contain group-hover:scale-102 transition-transform duration-300 rounded"
                  />

                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleSelect(photo.id);
                    }}
                    className="absolute top-2 left-2 z-10 cursor-pointer no-print"
                  >
                    <div className={`w-6 h-6 rounded-md flex items-center justify-center border shadow ${
                      isSelected ? 'bg-amber-500 border-amber-600 text-slate-950 font-bold' : 'bg-black/60 border-white/60 text-transparent hover:border-amber-400'
                    }`}>
                      <Check className="w-4 h-4" />
                    </div>
                  </div>

                  {showPrintTimestamps && (
                    <div className="absolute top-2 right-2 bg-black/75 text-white text-[10px] font-mono px-2 py-0.5 rounded shadow-sm">
                      {photo.date} · {photo.time}
                    </div>
                  )}

                  {photo.annotatedUrl && (
                    <div className="absolute bottom-2 left-2 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-sm no-print">
                      ✓ {isAr ? 'محددة هندسياً' : 'Annotated'}
                    </div>
                  )}

                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity no-print">
                    <button
                      onClick={() => setMarkupPhoto(photo)}
                      className="p-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow"
                      title={isAr ? 'تحديد وتعليم' : 'Markup'}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDeletePhoto(photo.id)}
                      className="p-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs shadow"
                      title={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Photo Details */}
                <div className="p-3 space-y-2 flex-1 flex flex-col justify-between text-xs">
                  <div>
                    <input
                      type="text"
                      value={photo.caption || ''}
                      onChange={e => onUpdatePhoto({ ...photo, caption: e.target.value })}
                      placeholder={isAr ? 'تعليق أو وصف الصورة...' : 'Caption or note...'}
                      className="w-full font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs focus:bg-white focus:border-amber-600 print:hidden"
                    />
                    {showPrintCaptions && photo.caption && (
                      <p className="hidden print:block font-bold text-slate-900 text-xs text-center">
                        {photo.caption}
                      </p>
                    )}

                    {showPrintTimestamps && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
                        <span className="flex items-center gap-1 font-medium">
                          <MapPin className="w-3 h-3 text-amber-600" />
                          <span>{photo.zone || 'Piazza'}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {photo.time}
                        </span>
                      </div>
                    )}
                    {/* Metadata Badges (Material / Category / Linked IR / Observation) */}
                    {(photo.material || photo.workCategory || photo.linkedIrReference || photo.linkedObservationId) && (
                      <div className="flex flex-wrap gap-1 mt-1.5 no-print">
                        {photo.workCategory && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[9px] font-bold">{photo.workCategory}</span>
                        )}
                        {photo.material && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[9px] font-bold">{photo.material}</span>
                        )}
                        {photo.linkedIrReference && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-mono text-[9px] font-bold">{photo.linkedIrReference}</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Action Buttons (Hidden on print) */}
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-1 no-print">
                    <button
                      onClick={() => setEditingMetaPhoto(photo)}
                      className="px-2 py-1.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold text-[10px]"
                      title={isAr ? 'بيانات التصنيف والربط' : 'Edit Metadata & Links'}
                    >
                      {isAr ? 'تصنيف' : 'Meta'}
                    </button>
                    <button
                      onClick={() => onCreateSnagFromPhoto(photo)}
                      className="flex-1 py-1.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[10px] flex items-center justify-center gap-1 transition-colors"
                      title={isAr ? 'إنشاء ملاحظة جديدة على المخطط بهذه الصورة' : 'Create Snag with this Photo'}
                    >
                      <Plus className="w-3 h-3 text-amber-700" />
                      <span>{isAr ? 'ملاحظة' : 'Snag'}</span>
                    </button>

                    <button
                      onClick={() => onAddToPhotoReport(photo)}
                      className="flex-1 py-1.5 rounded bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-900 font-bold text-[10px] flex items-center justify-center gap-1 transition-colors"
                      title={isAr ? 'إدراج في التقرير المصور' : 'Insert into Photo Report'}
                    >
                      <ImageIcon className="w-3 h-3 text-blue-700" />
                      <span>{isAr ? 'للتقرير' : 'Report'}</span>
                    </button>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* 7. Image Markup Modal */}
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

      {/* 8. Integrated Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 max-h-[95vh] flex flex-col font-sans">
            <div className="flex items-center justify-between px-6 py-3.5 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isPrintAr ? 'معاينة وخيارات طباعة سجل الصور اليومي' : 'Daily Photo Log Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isPrintAr ? 'معاينة الورقة الرسمية قبل الطباعة' : 'Official document preview before printing'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              <div className="flex-1 bg-slate-200/70 p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                <div className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded p-6 w-full select-none ${orientation === 'landscape' ? 'max-w-[960px]' : 'max-w-[780px]'}`} dir={isPrintAr ? 'rtl' : 'ltr'}>
                  {showPrintHeader && (
                    <div className="border-2 border-slate-900 p-3 mb-4 rounded-md">
                      <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                        <img src="/assets/aistudio/gem_official_logo.jpg" alt="" className="h-10 w-auto object-contain" />
                        <div className="text-center px-3">
                          <span className="text-xs font-black text-slate-900 block">
                            {isPrintAr ? 'سجل التوثيق الفوتوغرافي اليومي للموقع' : 'Daily Site Photographic Log Sheet'}
                          </span>
                          <span className="text-[9px] text-slate-600 font-mono">
                            {isPrintAr ? 'التاريخ:' : 'Date:'} {selectedDate === 'all' ? new Date().toISOString().slice(0, 10) : selectedDate}
                          </span>
                        </div>
                        <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="" className="h-8 w-auto object-contain" />
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-[9px] bg-slate-100 p-1.5 rounded">
                        <div><strong>{isPrintAr ? 'المشروع:' : 'Project:'}</strong> {isPrintAr ? project.projectNameAr : project.projectNameEn}</div>
                        <div><strong>{isPrintAr ? 'اللوحة:' : 'Drawing:'}</strong> {project.drawingNumber}</div>
                        <div><strong>{isPrintAr ? 'المنطقة:' : 'Zone:'}</strong> {filterZone === 'all' ? (isPrintAr ? 'كافة المناطق' : 'All Zones') : filterZone}</div>
                        <div><strong>{isPrintAr ? 'عدد الصور:' : 'Total Photos:'}</strong> {filtered.length}</div>
                      </div>
                    </div>
                  )}

                  <div className={`grid gap-3 ${getPhotoGridCssClass(printGridCount)}`}>
                    {filtered.map(photo => (
                      <div key={photo.id} className="border border-slate-200 rounded overflow-hidden bg-white">
                        <div className="relative bg-white p-1 h-40 flex items-center justify-center">
                          <img src={photo.annotatedUrl || photo.url} alt="" className="max-h-full max-w-full object-contain" />
                          {showPrintTimestamps && (
                            <div className="absolute top-1.5 right-1.5 bg-slate-900/75 text-white text-[9px] font-mono px-1.5 py-0.5 rounded">
                              {photo.date} · {photo.time}
                            </div>
                          )}
                        </div>
                        {(showPrintCaptions || showPrintTimestamps) && (
                          <div className="p-2 bg-slate-50 border-t border-slate-200 text-center space-y-1">
                            {showPrintCaptions && (
                              <p className="font-bold text-slate-900 text-[10px]">{photo.caption || (isPrintAr ? 'توثيق ميداني' : 'Site Photo')}</p>
                            )}
                            {showPrintTimestamps && (
                              <p className="text-[9px] text-slate-500">{photo.zone || 'Piazza'}</p>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="w-full lg:w-72 bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-200 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-xl bg-[#b47728] hover:bg-[#996521] text-white font-black text-sm flex items-center justify-center gap-2 shadow"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrintAr ? 'بدء الطباعة الآن' : 'Print Now'}</span>
                </button>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'لغة المستند:' : 'Print Language:'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPrintLang('ar')} className={`py-1.5 rounded-lg border font-bold ${isPrintAr ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'}`}>عربي</button>
                    <button type="button" onClick={() => setPrintLang('en')} className={`py-1.5 rounded-lg border font-bold ${!isPrintAr ? 'bg-[#0f2237] text-white border-[#0f2237]' : 'bg-slate-50 text-slate-700 border-slate-300'}`}>English</button>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'الورقة وتوزيع الصور بالصفحة:' : 'Paper & Photos per Page:'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'a3')} className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                      <option value="a4">A4</option>
                      <option value="a3">A3</option>
                    </select>
                    <select value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')} className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                      <option value="portrait">{isPrintAr ? 'رأسي' : 'Portrait'}</option>
                      <option value="landscape">{isPrintAr ? 'أفقي' : 'Landscape'}</option>
                    </select>
                  </div>
                  <select value={printGridCount} onChange={e => setPrintGridCount(Number(e.target.value) as 1 | 2 | 4 | 6 | 8 | 10)} className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold">
                    <option value={1}>{isPrintAr ? 'صورة واحدة كبيرة بالصفحة (1)' : '1 Photo / Page'}</option>
                    <option value={2}>{isPrintAr ? 'صورتان بالصفحة (2)' : '2 Photos / Page'}</option>
                    <option value={4}>{isPrintAr ? '4 صور بالصفحة (2×2)' : '4 Photos / Page'}</option>
                    <option value={6}>{isPrintAr ? '6 صور بالصفحة (3×2)' : '6 Photos / Page'}</option>
                    <option value={8}>{isPrintAr ? '8 صور بالصفحة (4×2)' : '8 Photos / Page'}</option>
                    <option value={10}>{isPrintAr ? '10 صور بالصفحة (5×2)' : '10 Photos / Page'}</option>
                  </select>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="font-bold text-slate-900 block">{isPrintAr ? 'إظهار أو إخفاء أقسام:' : 'Sections:'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintHeader} onChange={e => setShowPrintHeader(e.target.checked)} className="accent-amber-600" />
                    <span>{isPrintAr ? 'الترويسة والشعارات' : 'Header & Logos'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintCaptions} onChange={e => setShowPrintCaptions(e.target.checked)} className="accent-amber-600" />
                    <span>{isPrintAr ? 'تعليقات ووصف الصور' : 'Photo Captions'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintTimestamps} onChange={e => setShowPrintTimestamps(e.target.checked)} className="accent-amber-600" />
                    <span>{isPrintAr ? 'إظهار التاريخ والموقع (اختياري)' : 'Show Date & Zone (Optional)'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Extended Metadata Modal (Part 8: Material, Category, Source, Keywords, Links) */}
      {editingMetaPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 no-print" dir={isAr ? 'rtl' : 'ltr'}>
          <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-black text-slate-900 text-sm">{isAr ? 'بيانات التصنيف والربط الميداني' : 'Photo Classification & Traceability'}</h3>
              <button type="button" onClick={() => setEditingMetaPhoto(null)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isAr ? 'المنطقة / الموقع:' : 'Zone / Location:'}</label>
                <input
                  type="text"
                  value={editingMetaPhoto.zone || ''}
                  onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, zone: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isAr ? 'تصنيف العمل:' : 'Work Category:'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.workCategory || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, workCategory: e.target.value })}
                    placeholder={isAr ? 'رخام، عزل، كهرباء...' : 'Marble, MEP...'}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isAr ? 'نوع الخامة / البند:' : 'Material:'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.material || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, material: e.target.value })}
                    placeholder={isAr ? 'رخام، جرانيت، PVC...' : 'Granite, PVC...'}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isAr ? 'رقم IR المرتبط:' : 'Linked IR Ref:'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.linkedIrReference || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, linkedIrReference: e.target.value })}
                    placeholder="IR-025"
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">{isAr ? 'المصدر:' : 'Source:'}</label>
                  <select
                    value={editingMetaPhoto.source || 'upload'}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, source: e.target.value as DailyPhoto['source'] })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5"
                  >
                    <option value="upload">{isAr ? 'رفع يدوي' : 'Manual Upload'}</option>
                    <option value="whatsapp">{isAr ? 'الواتساب' : 'WhatsApp'}</option>
                    <option value="ir">{isAr ? 'طلب فحص IR' : 'IR Inspection'}</option>
                    <option value="observation">{isAr ? 'ملاحظة موقع' : 'Site Observation'}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isAr ? 'كلمات مفتاحية (مفصولة بفاصلة):' : 'Keywords (comma separated):'}</label>
                <input
                  type="text"
                  value={(editingMetaPhoto.keywords || []).join(', ')}
                  onChange={e =>
                    setEditingMetaPhoto({
                      ...editingMetaPhoto,
                      keywords: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
                    })
                  }
                  placeholder={isAr ? 'واجهات، تبلل، لحام...' : 'facade, alignment, weld...'}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
            </div>
            <div className="pt-2 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMetaPhoto(null)} className="px-3 py-1.5 rounded-lg bg-slate-100 font-bold text-slate-700">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdatePhoto(editingMetaPhoto);
                  setEditingMetaPhoto(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-[#0f2237] text-white font-bold"
              >
                {isAr ? 'حفظ البيانات' : 'Save Metadata'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
