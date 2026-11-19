import React from 'react';
import {
  X, Printer, Edit, MapPin,
  FileText, Camera, Layers
} from 'lucide-react';
import { Discipline, Observation, ProjectMetadata } from '../types';
import { getStatusLabel } from '../utils/helpers';

interface ObservationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  observation: Observation | null;
  disciplines: Discipline[];
  project: ProjectMetadata;
  onEdit: (obs: Observation) => void;
  onPrintSingle: (obs: Observation) => void;
  language?: 'ar' | 'en';
}

export const ObservationDetailModal: React.FC<ObservationDetailModalProps> = ({
  isOpen,
  onClose,
  observation,
  disciplines,
  project,
  onEdit,
  onPrintSingle,
  language = 'ar',
}) => {
  if (!isOpen || !observation) return null;

  const isAr = language === 'ar';
  const disc = disciplines.find(d => d.id === observation.disciplineId);
  const statusInfo = getStatusLabel(observation.status);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 md:p-6 overflow-y-auto animate-in fade-in duration-200"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden text-slate-800 max-h-[94vh] flex flex-col my-auto font-sans">

        {/* Header Bar - Clean Light Executive Design */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="px-2.5 py-1 rounded-xl text-xs sm:text-sm font-mono font-bold text-white shadow-xs shrink-0"
              style={{ backgroundColor: disc?.color || '#0f2237' }}
            >
              {observation.serialNumber}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 truncate">
                {isAr ? 'إشعار ملاحظة موقع رسمية' : 'Official Site Observation Notice'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isAr ? project.projectNameAr : project.projectNameEn}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 ms-auto">
            <button
              onClick={() => onPrintSingle(observation)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onEdit(observation);
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>{isAr ? 'تعديل' : 'Edit'}</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-lg bg-slate-200/70 hover:bg-slate-300 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">

          {/* Top Info Banner */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${statusInfo.bg} ${statusInfo.color} ${statusInfo.border}`}>
                  {isAr ? statusInfo.textAr : statusInfo.textEn}
                </span>
                <span className="text-xs text-slate-600 font-semibold flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isAr ? 'البند:' : 'Discipline:'} {disc ? (isAr ? disc.nameAr : disc.nameEn) : observation.disciplineId}</span>
                </span>
              </div>
              <h3 className="text-lg font-black text-slate-900 mt-1">
                {observation.title}
              </h3>
            </div>

            <div className="flex flex-col items-end text-xs text-slate-500 font-mono">
              <span>{isAr ? 'تاريخ الرصد:' : 'Created:'} {observation.createdAt}</span>
              {observation.closedAt && (
                <span className="text-emerald-700 font-bold">
                  {isAr ? 'تاريخ الإغلاق:' : 'Closed:'} {observation.closedAt}
                </span>
              )}
            </div>
          </div>

          {/* Location & Drawing Reference */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-xl border border-slate-200 text-xs shadow-2xs">
            <div>
              <span className="text-slate-500 block mb-0.5">{isAr ? 'الموقع والمنطقة بالمخطط:' : 'Location Zone:'}</span>
              <span className="font-bold text-slate-900 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-amber-600" />
                {observation.locationZone}
              </span>
            </div>

            <div>
              <span className="text-slate-500 block mb-0.5">{isAr ? 'رقم اللوحة المعتمد:' : 'Drawing Reference:'}</span>
              <span className="font-mono font-bold text-[#0f2237]">
                {observation.drawingReference || project.drawingNumber}
              </span>
            </div>

            <div>
              <span className="text-slate-500 block mb-0.5">{isAr ? 'إحداثيات الدبوس على المخطط:' : 'Pin Coordinates:'}</span>
              <span className="font-mono font-bold text-slate-700">
                X: {observation.pin.x.toFixed(1)}% | Y: {observation.pin.y.toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Technical Description */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h4 className="text-xs font-bold text-[#0f2237] mb-2 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-600" />
              <span>{isAr ? 'الوصف الفني للملاحظة:' : 'Technical Description:'}</span>
            </h4>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {observation.description || (isAr ? 'لم يتم إدخال تفاصيل إضافية' : 'No additional details provided')}
            </p>
          </div>

          {/* Photo Gallery with Captions and Annotations */}
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Camera className="w-4 h-4 text-amber-600" />
              <span>
                {isAr ? 'الصور الميدانية المرفقة والتعليقات' : 'Attached Field Photos & Comments'}
                {observation.photos?.length > 0 ? ` (${observation.photos.length})` : ''}
              </span>
            </h4>

            {observation.photos && observation.photos.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {observation.photos.map((photo, idx) => {
                  const displayUrl = photo.markedUpUrl || photo.annotatedUrl || photo.originalUrl;
                  const hasAnnotation = Boolean(photo.markedUpUrl || photo.annotatedUrl);

                  return (
                    <div
                      key={photo.id}
                      className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden p-3 flex flex-col gap-2"
                    >
                      <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-white h-56 flex items-center justify-center">
                        <img
                          src={displayUrl}
                          alt={`${isAr ? 'صورة' : 'Photo'} ${idx + 1}`}
                          className="max-h-full max-w-full object-contain"
                        />
                        {hasAnnotation && (
                          <span className="absolute top-2 right-2 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                            {isAr ? 'محددة هندسياً' : 'Annotated'}
                          </span>
                        )}
                      </div>

                      {photo.caption && (
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs text-slate-700">
                          <span className="font-bold text-amber-700 block mb-0.5">
                            {isAr ? `تعليق الصورة #${idx + 1}:` : `Photo #${idx + 1} Caption:`}
                          </span>
                          <span>{photo.caption}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                {isAr ? 'لا توجد صور مرفقة لهذه الملاحظة' : 'No photos attached to this observation'}
              </p>
            )}
            {observation.pinCustomText && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
                <span>{isAr ? 'النص المختصر على المخطط:' : 'Map Label:'}</span>
                <span className="font-mono">{observation.pinCustomText}</span>
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};
