import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  HardHat,
  Search,
  Send,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type { Discipline, Observation, PhotoAnnotation } from '../types';
import { computeObservationSla } from '../utils/slaTracker';
import { compressImage } from '../utils/imageCompressor';
import { createUuid } from '../domain/domainState';

interface ContractorPortalViewProps {
  observations: Observation[];
  disciplines: Discipline[];
  contractors: string[];
  language: 'ar' | 'en';
  onUpdateObservation: (updated: Observation) => void;
  onExit?: () => void;
}

export const ContractorPortalView: React.FC<ContractorPortalViewProps> = ({
  observations,
  disciplines,
  contractors,
  language,
  onUpdateObservation,
  onExit,
}) => {
  const isAr = language === 'ar';
  const [selectedContractor, setSelectedContractor] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'verified'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeObsId, setActiveObsId] = useState<string | null>(null);
  const [responseNote, setResponseNote] = useState('');
  const [afterPhotos, setAfterPhotos] = useState<PhotoAnnotation[]>([]);
  const [uploading, setUploading] = useState(false);

  const uniqueContractors = useMemo(() => {
    const set = new Set<string>(contractors);
    observations.forEach((o) => {
      if (o.contractor?.trim()) set.add(o.contractor.trim());
    });
    return Array.from(set);
  }, [contractors, observations]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return observations
      .filter((o) => {
        if (selectedContractor !== 'all' && (o.contractor || '').trim() !== selectedContractor) {
          return false;
        }
        if (statusFilter === 'active' && (o.status === 'closed' || o.status === 'verified')) {
          return false;
        }
        if (statusFilter === 'verified' && o.status !== 'verified' && o.status !== 'closed') {
          return false;
        }
        if (!q) return true;
        return (
          o.serialNumber.toLowerCase().includes(q) ||
          o.title.toLowerCase().includes(q) ||
          o.locationZone.toLowerCase().includes(q)
        );
      })
      .map((o) => ({ obs: o, sla: computeObservationSla(o) }));
  }, [observations, selectedContractor, statusFilter, searchQuery]);

  const activeObs = useMemo(
    () => observations.find((o) => o.id === activeObsId) || null,
    [observations, activeObsId]
  );

  const handleOpenResponse = (obs: Observation) => {
    setActiveObsId(obs.id);
    setResponseNote(obs.contractorResponse || '');
    setAfterPhotos(obs.photos.filter((p) => p.stage === 'after'));
  };

  const handleAfterPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const added: PhotoAnnotation[] = [];
      for (const file of Array.from(files).slice(0, 4)) {
        const compressed = await compressImage(file, 1400, 1400, 0.82);
        added.push({
          id: `ph-after-${createUuid().slice(0, 8)}`,
          originalUrl: compressed,
          thumbnailUrl: compressed,
          stage: 'after',
          caption: isAr ? 'صورة التلافي (بعد)' : 'Rectification photo (After)',
          uploadedAt: new Date().toISOString(),
        });
      }
      setAfterPhotos((prev) => [...prev, ...added]);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitRectification = (nextStatus: 'in_progress' | 'verified') => {
    if (!activeObs) return;
    const beforeAndReopen = activeObs.photos.filter((p) => p.stage !== 'after');
    const updated: Observation = {
      ...activeObs,
      status: nextStatus,
      contractorResponse: responseNote.trim() || activeObs.contractorResponse,
      photos: [...beforeAndReopen, ...afterPhotos],
      updatedAt: new Date().toISOString(),
    };
    onUpdateObservation(updated);
    setActiveObsId(null);
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="flex-1 flex flex-col min-h-0 bg-[var(--background)] p-4 sm:p-6 gap-4 overflow-y-auto">
      <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#D66926]/12 text-[#D66926] flex items-center justify-center shrink-0">
            <HardHat className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)]">
              {isAr ? 'بوابة متابعة المقاول والتلافي الميداني' : 'Contractor Rectification Portal'}
            </h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              {isAr
                ? 'استعراض الملاحظات المسندة، مهل الاستحقاق (SLA)، ورفع صور التلافي (قبل / بعد)'
                : 'Review assigned snags, SLA deadlines, and submit Before/After rectification evidence'}
            </p>
          </div>
        </div>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 hover:border-[#D66926]"
          >
            <ArrowRight className={`w-3.5 h-3.5 ${isAr ? '' : 'rotate-180'}`} />
            <span>{isAr ? 'العودة للبرنامج' : 'Back to Workspace'}</span>
          </button>
        )}
      </div>

      <div className="card-surface p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث بالكود أو الوصف أو المنطقة...' : 'Search by serial, title, or zone...'}
            className="w-full h-9 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-xs"
          />
        </div>

        <select
          value={selectedContractor}
          onChange={(e) => setSelectedContractor(e.target.value)}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-xs font-medium"
        >
          <option value="all">{isAr ? 'جميع المقاولين' : 'All Contractors'}</option>
          {uniqueContractors.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg">
          {(
            [
              { id: 'active', labelAr: 'المطلوب تلافيها', labelEn: 'Action Required' },
              { id: 'verified', labelAr: 'جاهز للفحص / مغلق', labelEn: 'Ready / Closed' },
              { id: 'all', labelAr: 'الكل', labelEn: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-[#D66926] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isAr ? tab.labelAr : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map(({ obs, sla }) => {
          const disc = disciplines.find((d) => d.id === obs.disciplineId);
          const beforePhoto = obs.photos.find((p) => p.stage !== 'after') || obs.photos[0];
          const afterCount = obs.photos.filter((p) => p.stage === 'after').length;
          return (
            <div key={obs.id} className="card-surface p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-code text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                    {obs.serialNumber}
                  </span>
                  {sla.status === 'overdue' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {isAr ? `متأخر ${sla.overdueDays} يوم` : `${sla.overdueDays}d overdue`}
                    </span>
                  ) : sla.status === 'due_soon' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <Clock className="w-3.5 h-3.5" />
                      {isAr ? `باقي ${sla.remainingDays} يوم` : `${sla.remainingDays}d left`}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {obs.status === 'closed' || obs.status === 'verified'
                        ? isAr ? 'تم التقديم' : 'Submitted'
                        : isAr ? `${sla.remainingDays} يوم متبقي` : `${sla.remainingDays}d SLA`}
                    </span>
                  )}
                </div>

                <div className="text-sm font-semibold text-[var(--foreground)] line-clamp-2">{obs.title}</div>
                <div className="text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-2">
                  <span>{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</span>
                  <span>·</span>
                  <span>{obs.locationZone}</span>
                  {obs.contractor && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">{obs.contractor}</span>
                    </>
                  )}
                </div>

                {beforePhoto && (beforePhoto.thumbnailUrl || beforePhoto.originalUrl) && (
                  <img
                    src={beforePhoto.thumbnailUrl || beforePhoto.annotatedUrl || beforePhoto.originalUrl}
                    alt={obs.title}
                    className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                )}

                {obs.contractorResponse && (
                  <div className="p-2 rounded-md bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-800 dark:text-emerald-300">
                    {obs.contractorResponse}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500">
                  {afterCount > 0
                    ? isAr ? `صور التلافي: ${afterCount}` : `After photos: ${afterCount}`
                    : isAr ? 'بدون صورة بعد التلافي' : 'No after photo'}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenResponse(obs)}
                  className="h-8 px-3 rounded-lg bg-[#D66926] hover:bg-[#c25b1d] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{isAr ? 'رد المقاول والتلافي' : 'Submit Fix'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {activeObs && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveObsId(null);
          }}
          className="fixed inset-0 z-[1150] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="font-code font-bold text-[#D66926]">{activeObs.serialNumber}</span>
                <h3 className="text-sm font-bold mt-0.5">{activeObs.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveObsId(null)}
                className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ×
              </button>
            </div>

            <div>
              <label className="block font-semibold mb-1.5">
                {isAr ? 'بيان التلافي والإجراء المنفذ من المقاول' : 'Contractor Rectification Notes'}
              </label>
              <textarea
                rows={3}
                value={responseNote}
                onChange={(e) => setResponseNote(e.target.value)}
                placeholder={isAr ? 'اكتب تفاصيل المعالجة المنفذة...' : 'Describe rectification completed...'}
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
              />
            </div>

            <div className="space-y-2">
              <label className="block font-semibold">
                {isAr ? 'صور التلافي (بعد المعالجة)' : 'After Rectification Photos'}
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer hover:border-[#D66926]">
                <Camera className="w-4 h-4 text-[#D66926]" />
                <span>{uploading ? (isAr ? 'جاري الضغط...' : 'Compressing...') : isAr ? 'إرفاق صورة التلافي' : 'Upload After Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleAfterPhotoUpload(e.target.files)}
                  className="hidden"
                />
              </label>

              {afterPhotos.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {afterPhotos.map((p) => (
                    <img
                      key={p.id}
                      src={p.thumbnailUrl || p.originalUrl}
                      alt="After"
                      className="w-full h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleSubmitRectification('in_progress')}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث جاري العمل' : 'Mark In Progress'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSubmitRectification('verified')}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'تم التلافي وجاهز للاستلام' : 'Ready for Consultant Verification'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
