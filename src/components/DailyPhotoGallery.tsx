import React, { useState, useRef } from 'react';
import JSZip from 'jszip';
import {
  Upload, Calendar, MapPin, Plus, ChevronDown, FileSpreadsheet,
  Trash2, Edit3, Image as ImageIcon, Layers, SlidersHorizontal,
  Search, Check, CheckSquare, Square, ArrowDownUp,
  Printer, X, Download
} from 'lucide-react';
import { DailyPhoto, Discipline, Observation, PhotoSvgAnnotation, ProjectMetadata } from '../types';
import { compressImage } from '../utils/imageCompressor';
import { ImageMarkupModal } from './ImageMarkupModal';
import { getPhotoGridCssClass } from '../utils/printEngine';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { printIsolatedElement } from '../utils/universalExporter';
import { exportGalleryXlsx } from '../utils/excelExportV6';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';

interface DailyPhotoGalleryProps {
  photos: DailyPhoto[];
  observations?: Observation[];
  onAddPhotos: (newPhotos: DailyPhoto[]) => void;
  onUpdatePhoto: (photo: DailyPhoto) => void;
  onDeletePhoto: (id: string) => void;
  onDeduplicatePhotos?: () => number;
  disciplines: Discipline[];
  project: ProjectMetadata;
  language: 'ar' | 'en';
  onCreateSnagFromPhoto: (photo: DailyPhoto) => void;
  onAddToPhotoReport?: (photo: DailyPhoto) => void;
  onOpenLinkedObservation?: (obs: Observation) => void;
  onBack?: () => void;
}

export const DailyPhotoGallery: React.FC<DailyPhotoGalleryProps> = ({
  photos,
  observations = [],
  onAddPhotos,
  onUpdatePhoto,
  onDeletePhoto,
  onDeduplicatePhotos,
  disciplines,
  project,
  language,
  onCreateSnagFromPhoto,
  onAddToPhotoReport,
  onOpenLinkedObservation,
  onBack,
}) => {
  const isAr = language === 'ar';
  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterZone, setFilterZone] = useState<string>('all');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<boolean>(false);
  const [showGalleryMenu, setShowGalleryMenu] = useState<boolean>(false);
  const galleryMenuRef = useRef<HTMLDivElement | null>(null);
  useClickOutside(galleryMenuRef, showGalleryMenu, () => setShowGalleryMenu(false), 'gallery-actions');

  // Multi-selection state & progressive gallery pagination for 150+ site photos
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState<number>(50);

  // Markup modal & Metadata drawer state
  const [markupPhoto, setMarkupPhoto] = useState<DailyPhoto | null>(null);
  const [editingMetaPhoto, setEditingMetaPhoto] = useState<DailyPhoto | null>(null);

  React.useEffect(() => {
    setVisibleCount(50);
  }, [selectedDate, disciplineFilter, filterZone, searchQuery, sortOrder]);

  // Print Preview Studio State (Timestamps OFF by default per V6 Part 8)
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [printLang, setPrintLang] = useState<'ar' | 'en'>(language);
  const [paperSize, setPaperSize] = useState<'a4' | 'a3'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [printGridCount, setPrintGridCount] = useState<1 | 2 | 4 | 6 | 8 | 10>(4);
  const [showPrintHeader, setShowPrintHeader] = useState(true);
  const [showPrintCaptions, setShowPrintCaptions] = useState(true);
  const [showPrintTimestamps, setShowPrintTimestamps] = useState(false);

  const formatTime12h = (timeStr?: string): string => {
    if (!timeStr) return '12:00 PM';
    const match = timeStr.match(/(\d{1,2}):(\d{2})/);
    if (!match) return timeStr;
    let h = parseInt(match[1], 10);
    const m = match[2];
    const ampm = h >= 12 ? (isAr ? 'م' : 'PM') : (isAr ? 'ص' : 'AM');
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
  };

  const resolvePhotoDisciplineId = (p: DailyPhoto): string => {
    if (p.disciplineId) return p.disciplineId;
    const text = `${p.caption || ''} ${p.workCategory || ''} ${p.material || ''} ${(p.keywords || []).join(' ')}`.toLowerCase();
    if (/كهرب|كشاف|كابل|إنارة|سماعة|لوحة|elec|light|cable|lamp/.test(text)) return 'elec';
    if (/ميكانيك|ري|محبس|ماسورة|صرف|تكييف|mech|irrig|pipe|valve|hvac/.test(text)) return 'mep';
    if (/مظل|حديد|لحام|صدأ|ستيل|خرسان|steel|struct|shed|concrete/.test(text)) return 'struct';
    if (/لاندسكيب|زراع|نخيل|زلط|نجيل|حوض|جيوجريد|recreation|sculpture|land|palm|plant/.test(text)) return 'land';
    if (/رخام|بلاط|تكسير|جراوت|جريلات|دهان|معمار|arch|marble|tile|piazza/.test(text)) return 'arch';
    return 'arch';
  };

  // Group photos by date & zone + resolve Snaglist serial link
  const obsSerialById = React.useMemo(
    () => new Map(observations.map((o) => [o.id, o.serialNumber])),
    [observations]
  );

  const resolvePhotoSerial = (p: DailyPhoto): string | undefined => {
    if (p.linkedSerialNumber) return p.linkedSerialNumber;
    if (p.linkedObservationId && obsSerialById.has(p.linkedObservationId)) {
      return obsSerialById.get(p.linkedObservationId);
    }
    const kwMatch = (p.keywords || []).find((k) => /^[A-Z]{2,5}-\d{3,4}$/i.test(k.trim()));
    if (kwMatch) return kwMatch.trim().toUpperCase();
    const capMatch = (p.caption || '').match(/\b([A-Z]{2,5}-\d{3,4})\b/i);
    return capMatch ? capMatch[1].toUpperCase() : undefined;
  };

  const disciplineCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: photos.length };
    disciplines.forEach((d) => {
      counts[d.id] = 0;
    });
    for (const p of photos) {
      const did = resolvePhotoDisciplineId(p);
      counts[did] = (counts[did] || 0) + 1;
    }
    return counts;
  }, [photos, disciplines]);

  const uniqueDates = Array.from(new Set(photos.map(p => p.date))).sort().reverse();
  const uniqueZones = Array.from(new Set(photos.map(p => p.zone).filter(Boolean)));
  const discMap = new Map(disciplines.map(d => [d.id, d]));

  // Filter & sort chronologically by Date & Time (newest or oldest)
  const filtered = photos
    .filter(p => {
      if (selectedDate !== 'all' && p.date !== selectedDate) return false;
      if (filterZone !== 'all' && p.zone !== filterZone) return false;
      if (disciplineFilter !== 'all' && resolvePhotoDisciplineId(p) !== disciplineFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const serial = (resolvePhotoSerial(p) || '').toLowerCase();
        const matchSerial = serial.includes(q);
        const matchDate = (p.date || '').toLowerCase().includes(q);
        const matchTime = (p.time || '').toLowerCase().includes(q);
        const matchCaption = (p.caption || '').toLowerCase().includes(q);
        const matchZone = (p.zone || '').toLowerCase().includes(q);
        const matchMaterial = (p.material || '').toLowerCase().includes(q);
        const matchWork = (p.workCategory || '').toLowerCase().includes(q);
        const matchKw = (p.keywords || []).some(k => k.toLowerCase().includes(q));
        if (!matchSerial && !matchDate && !matchTime && !matchCaption && !matchZone && !matchMaterial && !matchWork && !matchKw) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ka = `${a.date || '0000-00-00'}T${a.time || '00:00'}`;
      const kb = `${b.date || '0000-00-00'}T${b.time || '00:00'}`;
      return sortOrder === 'oldest' ? ka.localeCompare(kb) : kb.localeCompare(ka);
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
          zone: filterZone !== 'all' ? filterZone : 'Piazza',
          disciplineId: disciplineFilter !== 'all' ? disciplineFilter : disciplines[0]?.id || 'arch',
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
    selectedPhotoIds.forEach(id => onDeletePhoto(id));
    setSelectedPhotoIds(new Set());
    setConfirmBulkDelete(false);
  };

  // Render crisp bottom white [Date | Zone | Caption] bar onto offscreen canvas for PC Download ONLY (never mutates photo.url)
  const renderStampedPhotoBlob = (photo: DailyPhoto): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const w = img.naturalWidth || 1200;
        const h = img.naturalHeight || 900;
        const barH = Math.max(76, Math.round(h * 0.11));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h + barH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, w, h);

        // White footer strip with top border line
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, h, w, barH);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(0, h, w, Math.max(2, Math.round(barH * 0.03)));

        const fontSize = Math.max(18, Math.round(barH * 0.34));
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${fontSize}px Cairo, Arial, sans-serif`;
        ctx.textBaseline = 'middle';

        const serialTag = resolvePhotoSerial(photo);
        const metaText = `${serialTag ? `${serialTag} | ` : ''}${photo.date || ''} ${photo.time || ''} | ${photo.zone || 'GEM Plaza'}`;
        const captionText = (photo.caption || '').trim();
        const combined = captionText ? `${metaText} | ${captionText}` : metaText;
        ctx.textAlign = 'center';
        ctx.fillText(combined, w / 2, h + barH / 2, w - 36);

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Failed to encode photo'));
          },
          'image/jpeg',
          0.92
        );
      };
      img.onerror = () => reject(new Error('Failed to load image for download'));
      const imgUrl = (photo.annotatedUrl || photo.url || '').trim();
      if (!imgUrl) {
        reject(new Error('Empty image URL'));
        return;
      }
      img.src = imgUrl;
    });
  };

  const handleDownloadSingleToPc = async (photo: DailyPhoto) => {
    try {
      const blob = await renderStampedPhotoBlob(photo);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeZone = (photo.zone || 'GEM').replace(/[^\w\u0600-\u06FF-]+/g, '_');
      a.href = url;
      a.download = `${photo.date || 'photo'}_${safeZone}_${photo.id.slice(-5)}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Single photo download failed:', err);
    }
  };

  const handleDownloadZipToPc = async (list: DailyPhoto[]) => {
    if (list.length === 0) return;
    setIsDownloadingZip(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        try {
          const blob = await renderStampedPhotoBlob(p);
          const safeZone = (p.zone || 'GEM').replace(/[^\w\u0600-\u06FF-]+/g, '_');
          const fileName = `${String(i + 1).padStart(2, '0')}_${p.date || 'date'}_${safeZone}.jpg`;
          zip.file(fileName, blob);
        } catch {
          // skip failed photo
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GEM_Photos_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleSaveMarkup = (
    annotatedUrl: string,
    captionText: string,
    svgAnnotations?: PhotoSvgAnnotation[]
  ) => {
    if (!markupPhoto) return;
    onUpdatePhoto({
      ...markupPhoto,
      annotatedUrl,
      svgAnnotations,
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
      const el = document.getElementById('daily-gallery-printable-grid');
      if (el) {
        void printIsolatedElement(el, {
          orientation,
          paperSize,
          title: isPrintAr ? 'سجل معرض الصور الميداني' : 'Daily Field Photo Gallery',
        });
      } else {
        window.print();
      }
    }, 150);
  };

  const isPrintAr = printLang === 'ar';

  return (
    <div
      className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100"
      dir={isAr ? 'rtl' : 'ltr'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <style>{`@media print { @page { size: ${paperSize.toUpperCase()} ${orientation}; margin: 8mm; } }`}</style>

      {/* 1. Official Printable Header (GEM Logo ONLY) */}
      {showPrintHeader && (
        <div className="hidden print:block border-2 border-slate-900 p-4 mb-4 rounded-md" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-3" dir="ltr">
            <img src={project.logoUrl || '/assets/aistudio/gem_official_logo.jpg'} alt="GEM Logo" className="h-12 w-auto object-contain" />
            <div className="text-center px-3 flex-1">
              <h1 className="text-base font-bold text-slate-900">
                {isPrintAr ? 'سجل التوثيق الفوتوغرافي اليومي لمشروع المتحف المصري الكبير' : 'Grand Egyptian Museum - Daily Field Photographic Log'}
              </h1>
              <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {isPrintAr ? 'التاريخ:' : 'Date:'} {selectedDate === 'all' ? new Date().toISOString().slice(0, 10) : selectedDate} · {isPrintAr ? 'الموقع:' : 'Zone:'} {filterZone === 'all' ? (project.zoneOrArea || 'Plaza') : filterZone}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 text-[10px] bg-slate-50 p-2 rounded border border-slate-300">
            <div><span className="font-bold">{isPrintAr ? 'المشروع:' : 'Project:'}</span> {isPrintAr ? project.projectNameAr : project.projectNameEn}</div>
            <div><span className="font-bold">{isPrintAr ? 'اللوحة:' : 'Drawing:'}</span> {project.drawingNumber}</div>
            <div><span className="font-bold">{isPrintAr ? 'الاستشاري:' : 'Consultant:'}</span> {project.consultant || (isPrintAr ? 'استشاري المشروع' : 'Project Consultant')}</div>
            <div><span className="font-bold">{isPrintAr ? 'عدد الصور:' : 'Photos:'}</span> {filtered.length}</div>
          </div>
        </div>
      )}

      {/* 2. Architectural Command Sub-Bar + Discipline Folder Tabs */}
      <WorkspaceSubBar
        onBack={onBack}
        language={language}
        tabs={[
          { id: 'all', label: isAr ? 'الكل' : 'All', count: disciplineCounts.all },
          ...disciplines.map((d) => ({
            id: d.id,
            label: isAr ? d.nameAr : d.nameEn,
            count: disciplineCounts[d.id] || 0,
          })),
        ]}
        activeTabId={disciplineFilter}
        onSelectTab={(id) => setDisciplineFilter(id)}
        endControls={
          <>
            <div className="relative" ref={galleryMenuRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !showGalleryMenu;
                  if (next) broadcastCloseOtherDropdowns('gallery-actions');
                  setShowGalleryMenu(next);
                }}
                className="h-7 px-2.5 rounded-md bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{isAr ? 'تصدير وأدوات' : 'Export & Tools'}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showGalleryMenu ? 'rotate-180' : ''}`} />
              </button>

              {showGalleryMenu && (
                <div className="absolute end-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1 z-40 text-xs space-y-0.5">
                  <button
                    type="button"
                    onClick={() => { setShowGalleryMenu(false); void handleDownloadZipToPc(filtered); }}
                    disabled={isDownloadingZip || filtered.length === 0}
                    className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 font-medium flex items-center gap-2 text-slate-700 dark:text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isDownloadingZip ? (isAr ? 'جاري التجهيز...' : 'Zipping...') : (isAr ? 'تحميل الصور ZIP للكمبيوتر' : 'Download ZIP Archive')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowGalleryMenu(false); void exportGalleryXlsx(filtered, disciplines, language); }}
                    className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-slate-700 dark:text-slate-200"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'تصدير سجل Excel (.xlsx)' : 'Export Excel (.xlsx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowGalleryMenu(false); handlePrintDailyGallery(); }}
                    className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-slate-700 dark:text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{isAr ? 'استوديو الطباعة و PDF' : 'Print Studio / PDF'}</span>
                  </button>
                  {onDeduplicatePhotos && photos.length > 1 && (
                    <>
                      <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                      <button
                        type="button"
                        onClick={() => { setShowGalleryMenu(false); onDeduplicatePhotos(); }}
                        className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-rose-600 dark:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تنظيف الصور المكررة' : 'Remove Duplicates'}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <label className="btn-press cursor-pointer h-7 px-3 rounded-md gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploading ? (isAr ? 'جاري الحفظ...' : 'Uploading...') : (isAr ? 'رفع صور' : 'Upload Photos')}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFilesUpload}
                className="hidden"
                disabled={isUploading}
              />
            </label>
          </>
        }
        secondaryRow={
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-3.5 h-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث برقم الملاحظة أو التعليق أو المنطقة...' : 'Search by Snag serial, date, caption, zone...'}
                className="w-full h-7 bg-[var(--card)] border border-[var(--border)] rounded-md ps-8 pe-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
                className="h-7 px-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-[var(--foreground)] font-medium flex items-center gap-1.5"
                title={isAr ? 'تبديل ترتيب العرض بالتاريخ والوقت' : 'Toggle chronological sort'}
              >
                <ArrowDownUp className="w-3.5 h-3.5 gem-accent-text" />
                <span>{sortOrder === 'oldest' ? (isAr ? 'الأقدم فالأحدث' : 'Oldest First') : (isAr ? 'الأحدث فالأقدم' : 'Newest First')}</span>
              </button>

              <div className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                <select
                  value={selectedDate}
                  onChange={e => setSelectedDate(e.target.value)}
                  className="h-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  <option value="all">{isAr ? 'كل التواريخ' : 'All Dates'}</option>
                  {uniqueDates.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {uniqueZones.length > 0 && (
                <div className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                  <select
                    value={filterZone}
                    onChange={e => setFilterZone(e.target.value)}
                    className="h-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">{isAr ? 'كل المناطق' : 'All Zones'}</option>
                    {uniqueZones.map(z => (
                      <option key={z} value={z}>{z}</option>
                    ))}
                  </select>
                </div>
              )}

              <button
                onClick={handleSelectAll}
                className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1.5"
              >
                {selectedPhotoIds.size === filtered.length && filtered.length > 0 ? (
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{selectedPhotoIds.size === filtered.length && filtered.length > 0 ? (isAr ? 'إلغاء' : 'Clear') : (isAr ? 'تحديد الكل' : 'Select All')}</span>
              </button>
            </div>
          </div>
        }
      />

      {/* Drag & Drop Overlay indicator */}
      {isDragging && (
        <div className="mx-4 sm:mx-6 mt-4 bg-blue-50 dark:bg-blue-950/30 border-2 border-dashed border-blue-500 rounded-xl p-8 text-center no-print">
          <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">
            {isAr ? 'أفلت الصور هنا لرفعها وضغطها فوراً في المعرض' : 'Drop photos here to upload and compress into the gallery'}
          </p>
        </div>
      )}

      {/* 4. Floating/Sticky Bulk Selection Toolbar when items are selected */}
      {selectedPhotoIds.size > 0 && (
        <div className="bg-slate-900 dark:bg-[#0B0F17] text-white border-b border-slate-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-semibold text-xs font-code tabular-nums">
              {selectedPhotoIds.size}
            </span>
            <span className="text-xs font-medium">
              {isAr ? `صورة محددة للعمليات الجماعية` : `photos selected`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleDownloadZipToPc(selectedPhotos)}
              disabled={isDownloadingZip}
              className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحميل ZIP' : 'Download ZIP'}</span>
            </button>

            {onAddToPhotoReport && (
              <button
                onClick={() => {
                  selectedPhotos.forEach(p => onAddToPhotoReport({ ...p, annotatedUrl: undefined }));
                }}
                className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{isAr ? 'إدراج بالتقرير' : 'Photo Report'}</span>
              </button>
            )}

            {confirmBulkDelete ? (
              <span className="inline-flex items-center gap-1.5 bg-rose-950/70 border border-rose-500 px-2 py-0.5 rounded-md">
                <span className="text-[11px] font-medium">{isAr ? 'تأكيد؟' : 'Confirm?'}</span>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px]"
                >
                  {isAr ? 'حذف' : 'Yes'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(false)}
                  className="px-2 py-0.5 rounded bg-slate-700 text-white text-[11px]"
                >
                  ✕
                </button>
              </span>
            ) : (
              <button
                onClick={() => setConfirmBulkDelete(true)}
                className="h-7 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium text-xs flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'حذف' : 'Delete'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5. Edge-to-Edge Photo Canvas */}
      <div className="flex-1 bg-[var(--background)] p-4 sm:p-6 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="card-surface p-12 text-center no-print">
            <ImageIcon className="w-10 h-10 text-[var(--muted-foreground)] mx-auto mb-3" />
            <h3 className="font-semibold text-sm text-[var(--foreground)]">
              {isAr ? 'لا توجد صور في المعرض لهذا الفلتر' : 'No photos found for selected filter'}
            </h3>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">
              {isAr ? 'اضغط على زر "رفع صور" أو اسحب الصور مباشرة إلى الصفحة' : 'Click "Upload Photos" or drag & drop image files anywhere'}
            </p>
          </div>
        ) : (
          <>
          <div id="daily-gallery-printable-grid" className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 print:${getPhotoGridCssClass(printGridCount)} print:gap-3`}>
            {(isPrintPreviewOpen ? filtered : filtered.slice(0, visibleCount)).map(photo => {
              const displayUrl = (photo.thumbnailUrl || photo.annotatedUrl || photo.url || '').trim();
              const isSelected = selectedPhotoIds.has(photo.id);

              return (
                <div
                  key={photo.id}
                  className={`card-surface overflow-hidden transition-all flex flex-col justify-between print:border-slate-300 print:shadow-none print:break-inside-avoid ${
                    isSelected ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/30' : 'hover:shadow-[var(--shadow-pop)]'
                  }`}
                >
                  {/* Photo Frame */}
                  <div className="relative group bg-slate-50 dark:bg-[#090D16] p-1.5 h-48 print:h-52 overflow-hidden flex items-center justify-center border-b border-slate-200 dark:border-slate-800">
                    {displayUrl ? (
                      <img
                        src={displayUrl}
                        alt={photo.caption || 'Site Photo'}
                        loading="lazy"
                        decoding="async"
                        className="max-h-full max-w-full object-contain group-hover:scale-102 transition-transform duration-300 rounded-sm"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">{isAr ? 'الصورة غير متوفرة' : 'Unavailable'}</span>
                    )}

                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSelect(photo.id);
                      }}
                      className="absolute top-2 left-2 z-10 cursor-pointer no-print"
                    >
                      <div className={`w-6 h-6 rounded-md flex items-center justify-center border shadow-xs ${
                        isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'bg-slate-950/60 border-white/60 text-transparent hover:border-blue-400'
                      }`}>
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    {(() => {
                      const serialBadge = resolvePhotoSerial(photo);
                      const stageKw = (photo.keywords || []).find((k) => k.startsWith('stage:'));
                      const stageLabel =
                        stageKw === 'stage:after'
                          ? (isAr ? 'بعد' : 'After')
                          : stageKw === 'stage:reopen'
                          ? (isAr ? 'إعادة فتح' : 'Reopen')
                          : stageKw === 'stage:before'
                          ? (isAr ? 'قبل' : 'Before')
                          : null;
                      if (!serialBadge && !stageLabel) return null;
                      const linkedObs =
                        (photo.linkedObservationId && observations.find((o) => o.id === photo.linkedObservationId)) ||
                        (serialBadge ? observations.find((o) => o.serialNumber === serialBadge) : undefined);
                      const tagText = [serialBadge, stageLabel].filter(Boolean).join(' · ');
                      if (linkedObs && onOpenLinkedObservation) {
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenLinkedObservation(linkedObs);
                            }}
                            className="absolute top-2 right-2 z-20 bg-slate-900/90 hover:bg-blue-600 text-white border border-slate-700 text-[10px] font-code font-semibold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            title={isAr ? `فتح الملاحظة ${linkedObs.serialNumber}` : `Open ${linkedObs.serialNumber}`}
                          >
                            {tagText || (isAr ? 'ملاحظة' : 'SNAG')}
                          </button>
                        );
                      }
                      return (
                        <div className="absolute top-2 right-2 bg-slate-900/90 text-white border border-slate-700 text-[10px] font-code font-semibold px-2 py-0.5 rounded">
                          {tagText || (isAr ? 'ملاحظة' : 'SNAG')}
                        </div>
                      );
                    })()}

                    {showPrintTimestamps && (
                      <div className="hidden print:block absolute top-2 right-2 bg-black/75 text-white text-[10px] font-mono px-2 py-0.5 rounded">
                        {resolvePhotoSerial(photo) ? `${resolvePhotoSerial(photo)} · ` : ''}{photo.date} · {photo.time}
                      </div>
                    )}

                    {photo.annotatedUrl && (
                      <div className="absolute bottom-2 left-2 bg-emerald-600 text-white text-[10px] font-medium px-2 py-0.5 rounded no-print">
                        {isAr ? 'محددة هندسياً' : 'Annotated'}
                      </div>
                    )}

                    <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity no-print">
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleToPc(photo)}
                        className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow"
                        title={isAr ? 'تحميل للكمبيوتر' : 'Download to PC'}
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setMarkupPhoto(photo)}
                        className="p-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow"
                        title={isAr ? 'تحديد وتعليم' : 'Markup'}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDeletePhoto(photo.id)}
                        className="p-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow"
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
                        className="w-full font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-md px-2 py-1 text-xs focus:bg-white dark:focus:bg-[#0B0F17] focus:border-blue-500 focus:outline-none print:hidden"
                      />
                      {showPrintCaptions && photo.caption && (
                        <p className="hidden print:block font-bold text-slate-900 text-xs text-center">
                          {photo.caption}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-2 no-print tabular-nums">
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                          {photo.zone || 'Piazza'}
                          {(() => {
                            const dObj = discMap.get(resolvePhotoDisciplineId(photo));
                            return dObj ? ` · ${isAr ? dObj.nameAr : dObj.code}` : '';
                          })()}
                        </span>
                        <span className="font-code text-[10px] shrink-0">
                          {photo.date} · {formatTime12h(photo.time)}
                        </span>
                      </div>

                      {showPrintTimestamps && (
                        <div className="hidden print:flex items-center justify-between text-[10px] text-slate-600 mt-1.5">
                          <span className="font-medium">{photo.zone || 'Piazza'}</span>
                          <span className="font-mono">{photo.date} · {formatTime12h(photo.time)}</span>
                        </div>
                      )}

                      {(photo.workCategory || photo.material || photo.linkedIrReference) && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-1 no-print">
                          {[photo.workCategory, photo.material, photo.linkedIrReference].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 no-print">
                      <button
                        onClick={() => onCreateSnagFromPhoto({ ...photo, annotatedUrl: undefined })}
                        className="flex-1 py-1 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-[11px] flex items-center justify-center gap-1 transition-colors"
                      >
                        <Plus className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>{isAr ? 'تحويل لملاحظة' : 'To Snag'}</span>
                      </button>

                      {onAddToPhotoReport && (
                        <button
                          onClick={() => onAddToPhotoReport({ ...photo, annotatedUrl: undefined })}
                          className="flex-1 py-1 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-[11px] flex items-center justify-center gap-1 transition-colors"
                        >
                          <ImageIcon className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                          <span>{isAr ? 'للتقرير' : 'Report'}</span>
                        </button>
                      )}

                      <button
                        onClick={() => setEditingMetaPhoto(photo)}
                        className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                        title={isAr ? 'بيانات التصنيف والربط' : 'Edit Metadata & Links'}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {!isPrintPreviewOpen && filtered.length > visibleCount && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 no-print">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 50)}
                className="h-9 px-4 rounded-lg bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                {isAr
                  ? `عرض 50 صورة إضافية (المعروض ${visibleCount} من ${filtered.length})`
                  : `Load 50 more (${visibleCount} of ${filtered.length})`}
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filtered.length)}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
              >
                {isAr ? `عرض الكل (${filtered.length})` : `Show All (${filtered.length})`}
              </button>
            </div>
          )}
        </>
        )}
      </div>

      {/* 7. Image Markup Modal */}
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

      {/* 8. Integrated Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto no-print" dir={isPrintAr ? 'rtl' : 'ltr'}>
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-6xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100 max-h-[95vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Printer className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isPrintAr ? 'معاينة وخيارات طباعة سجل الصور اليومي' : 'Daily Photo Log Print Preview & Options'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isPrintAr ? 'معاينة الورقة الرسمية قبل الطباعة' : 'Official document preview before printing'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
              <div className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto flex justify-center items-start">
                <div className={`bg-white text-slate-900 shadow-xl border border-slate-300 rounded p-6 w-full select-none ${orientation === 'landscape' ? 'max-w-[960px]' : 'max-w-[780px]'}`} dir={isPrintAr ? 'rtl' : 'ltr'}>
                  {showPrintHeader && (
                    <div className="border-2 border-slate-900 p-3 mb-4 rounded-md">
                      <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2" dir="ltr">
                        <img src={project.logoUrl || '/assets/aistudio/gem_official_logo.jpg'} alt="GEM Logo" className="h-10 w-auto object-contain" />
                        <div className="text-center px-3 flex-1">
                          <span className="text-xs font-bold text-slate-900 block">
                            {isPrintAr ? 'سجل التوثيق الفوتوغرافي اليومي للموقع' : 'Daily Site Photographic Log Sheet'}
                          </span>
                          <span className="text-[9px] text-slate-600 font-mono">
                            {isPrintAr ? 'التاريخ:' : 'Date:'} {selectedDate === 'all' ? new Date().toISOString().slice(0, 10) : selectedDate}
                          </span>
                        </div>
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
                    {filtered.map(photo => {
                      const printSrc = (photo.annotatedUrl || photo.url || '').trim();
                      return (
                      <div key={photo.id} className="border border-slate-200 rounded overflow-hidden bg-white">
                        <div className="relative bg-white p-1 h-40 flex items-center justify-center">
                          {printSrc ? <img src={printSrc} alt="" className="max-h-full max-w-full object-contain" /> : null}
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
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="w-full lg:w-72 bg-white dark:bg-[#0F1623] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs overflow-y-auto">
                <button
                  onClick={executeNativePrint}
                  className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrintAr ? 'بدء الطباعة الآن' : 'Print Now'}</span>
                </button>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'لغة المستند' : 'Print Language'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPrintLang('ar')} className={`py-1.5 rounded-md border font-semibold ${isPrintAr ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>عربي</button>
                    <button type="button" onClick={() => setPrintLang('en')} className={`py-1.5 rounded-md border font-semibold ${!isPrintAr ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>English</button>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'الورقة وتوزيع الصور' : 'Paper & Grid'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={paperSize} onChange={e => setPaperSize(e.target.value as 'a4' | 'a3')} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium">
                      <option value="a4">A4</option>
                      <option value="a3">A3</option>
                    </select>
                    <select value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium">
                      <option value="portrait">{isPrintAr ? 'رأسي' : 'Portrait'}</option>
                      <option value="landscape">{isPrintAr ? 'أفقي' : 'Landscape'}</option>
                    </select>
                  </div>
                  <select value={printGridCount} onChange={e => setPrintGridCount(Number(e.target.value) as 1 | 2 | 4 | 6 | 8 | 10)} className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 font-medium">
                    <option value={1}>{isPrintAr ? 'صورة واحدة كبيرة بالصفحة (1)' : '1 Photo / Page'}</option>
                    <option value={2}>{isPrintAr ? 'صورتان بالصفحة (2)' : '2 Photos / Page'}</option>
                    <option value={4}>{isPrintAr ? '4 صور بالصفحة (2×2)' : '4 Photos / Page'}</option>
                    <option value={6}>{isPrintAr ? '6 صور بالصفحة (3×2)' : '6 Photos / Page'}</option>
                    <option value={8}>{isPrintAr ? '8 صور بالصفحة (4×2)' : '8 Photos / Page'}</option>
                    <option value={10}>{isPrintAr ? '10 صور بالصفحة (5×2)' : '10 Photos / Page'}</option>
                  </select>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <label className="font-semibold text-slate-900 dark:text-slate-100 block">{isPrintAr ? 'خيارات العرض' : 'Sections'}</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintHeader} onChange={e => setShowPrintHeader(e.target.checked)} className="accent-blue-600" />
                    <span>{isPrintAr ? 'الترويسة والشعارات' : 'Header & Logos'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintCaptions} onChange={e => setShowPrintCaptions(e.target.checked)} className="accent-blue-600" />
                    <span>{isPrintAr ? 'تعليقات ووصف الصور' : 'Photo Captions'}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPrintTimestamps} onChange={e => setShowPrintTimestamps(e.target.checked)} className="accent-blue-600" />
                    <span>{isPrintAr ? 'إظهار التاريخ والموقع' : 'Show Date & Zone'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Extended Metadata Modal */}
      {editingMetaPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print" dir={isAr ? 'rtl' : 'ltr'}>
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-2xl p-5 space-y-3 text-xs text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">{isAr ? 'بيانات التصنيف والربط الميداني' : 'Photo Classification & Traceability'}</h3>
              <button type="button" onClick={() => setEditingMetaPhoto(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'البند / التخصص الهندسي' : 'Discipline'}</label>
                <select
                  value={editingMetaPhoto.disciplineId || resolvePhotoDisciplineId(editingMetaPhoto)}
                  onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, disciplineId: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-medium text-slate-900 dark:text-slate-100"
                >
                  {disciplines.map(d => (
                    <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'المنطقة / الموقع' : 'Zone / Location'}</label>
                <input
                  type="text"
                  value={editingMetaPhoto.zone || ''}
                  onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, zone: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'تصنيف العمل' : 'Work Category'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.workCategory || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, workCategory: e.target.value })}
                    placeholder={isAr ? 'رخام، عزل، كهرباء...' : 'Marble, MEP...'}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'نوع الخامة / البند' : 'Material'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.material || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, material: e.target.value })}
                    placeholder={isAr ? 'رخام، جرانيت، PVC...' : 'Granite, PVC...'}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'رقم الملاحظة المرتبط' : 'Linked Snag ID'}</label>
                  <input
                    type="text"
                    value={editingMetaPhoto.linkedSerialNumber || ''}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, linkedSerialNumber: e.target.value })}
                    placeholder="ARC-001"
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'المصدر' : 'Source'}</label>
                  <select
                    value={editingMetaPhoto.source || 'upload'}
                    onChange={e => setEditingMetaPhoto({ ...editingMetaPhoto, source: e.target.value as DailyPhoto['source'] })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-slate-900 dark:text-slate-100"
                  >
                    <option value="upload">{isAr ? 'رفع يدوي' : 'Manual Upload'}</option>
                    <option value="observation">{isAr ? 'ملاحظة موقع' : 'Site Observation'}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-medium text-slate-600 dark:text-slate-400 block mb-1">{isAr ? 'كلمات مفتاحية (مفصولة بفاصلة)' : 'Keywords (comma separated)'}</label>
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
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMetaPhoto(null)} className="px-3.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdatePhoto(editingMetaPhoto);
                  setEditingMetaPhoto(null);
                }}
                className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold"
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
