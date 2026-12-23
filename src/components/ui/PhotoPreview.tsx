import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface PreviewPhotoItem {
  url: string;
  caption?: string;
  stageLabel?: string;
}

interface PhotoPreviewProps {
  photos: PreviewPhotoItem[];
  index: number;
  open: boolean;
  onClose: () => void;
  onChange: (nextIndex: number) => void;
  language?: 'ar' | 'en';
}

export const PhotoPreview: React.FC<PhotoPreviewProps> = ({
  photos,
  index,
  open,
  onClose,
  onChange,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const safeIndex = photos.length > 0 ? ((index % photos.length) + photos.length) % photos.length : 0;
  const active = photos[safeIndex];

  useEffect(() => {
    if (!open || photos.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onChange((safeIndex + (isAr ? 1 : photos.length - 1)) % photos.length);
      else if (e.key === 'ArrowRight') onChange((safeIndex + (isAr ? photos.length - 1 : 1)) % photos.length);
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, safeIndex, photos.length, onClose, onChange, isAr]);

  return (
    <AnimatePresence>
      {open && active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[1300] bg-slate-950/95 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'معاينة الصورة' : 'Photo Preview'}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق المعاينة' : 'Close preview'}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-10"
          >
            <X className="w-5 h-5" />
          </button>

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange((safeIndex - 1 + photos.length) % photos.length);
                }}
                aria-label={isAr ? 'السابق' : 'Previous'}
                className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-10"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange((safeIndex + 1) % photos.length);
                }}
                aria-label={isAr ? 'التالي' : 'Next'}
                className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-10"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl max-h-[88vh] flex flex-col items-center gap-3"
          >
            <motion.img
              key={`${safeIndex}-${active.url.slice(0, 24)}`}
              src={active.url}
              alt={active.caption || `Photo ${safeIndex + 1}`}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.16 }}
              className="max-w-full max-h-[76vh] object-contain rounded-lg shadow-2xl"
            />
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-white/90 bg-slate-900/85 border border-white/15 rounded-lg px-3.5 py-2">
              <span className="font-code tabular-nums font-semibold">
                {safeIndex + 1} / {photos.length}
              </span>
              {active.stageLabel && (
                <>
                  <span className="text-white/40">·</span>
                  <span className="font-semibold text-blue-300">{active.stageLabel}</span>
                </>
              )}
              {active.caption && (
                <>
                  <span className="text-white/40">·</span>
                  <span className="max-w-lg truncate">{active.caption}</span>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
