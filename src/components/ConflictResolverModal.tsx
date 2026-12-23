import React from 'react';
import { AlertTriangle, Cloud, Copy, Laptop, Trash2, X } from 'lucide-react';
import type { ConflictResult, VersionedObservationRecord } from '../utils/conflictResolver';
import type { Discipline } from '../types';

export type ConflictResolutionChoice = 'keep_local' | 'keep_cloud' | 'fork_new' | 'discard_local';

interface ConflictResolverModalProps {
  isOpen: boolean;
  conflicts: ConflictResult<VersionedObservationRecord>[];
  disciplines: Discipline[];
  isAr: boolean;
  onResolve: (
    conflict: ConflictResult<VersionedObservationRecord>,
    choice: ConflictResolutionChoice
  ) => Promise<void> | void;
  onClose: () => void;
}

const FIELD_LABELS: Record<string, { ar: string; en: string }> = {
  title: { ar: 'العنوان', en: 'Title' },
  description: { ar: 'الوصف الفني', en: 'Description' },
  locationZone: { ar: 'الموقع / المنطقة', en: 'Location Zone' },
  status: { ar: 'حالة البند', en: 'Status' },
  priority: { ar: 'الأولوية', en: 'Priority' },
  pin: { ar: 'إحداثيات الدبوس', en: 'Blueprint Pin' },
  disciplineId: { ar: 'التخصص', en: 'Discipline' },
  subDiscipline: { ar: 'النوع الفرعي', en: 'Sub-discipline' },
  contractor: { ar: 'المقاول', en: 'Contractor' },
  inspectorName: { ar: 'المفتش', en: 'Inspector' },
  photoIds: { ar: 'الصور المرفقة', en: 'Attached Photos' },
};

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  isOpen,
  conflicts,
  disciplines,
  isAr,
  onResolve,
  onClose,
}) => {
  if (!isOpen || conflicts.length === 0) return null;

  const active = conflicts[0];
  const localObs = active.local.observation;
  const remoteObs = active.remote?.observation;
  const isRemoteDeleted = active.kind === 'remote_deleted';
  const disc = disciplines.find((d) => d.id === localObs.disciplineId);

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gem-conflict-title"
    >
      <div className="w-full max-w-3xl rounded-xl bg-white dark:bg-[#0F1623] border border-purple-500/40 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 my-auto">
        <div className="px-5 py-3.5 bg-purple-950/20 dark:bg-purple-950/40 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-purple-600 text-white shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 id="gem-conflict-title" className="text-sm sm:text-base font-bold">
                {isRemoteDeleted
                  ? isAr
                    ? `السجل حُذف من السحابة (${localObs.serialNumber})`
                    : `Remote Deleted (${localObs.serialNumber})`
                  : isAr
                    ? `تعارض تعديلات بين الهاتف والكمبيوتر (${localObs.serialNumber})`
                    : `Sync Conflict Detected (${localObs.serialNumber})`}
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {isAr
                  ? `متبقي ${conflicts.length} تعارض للمراجعة — لن يتم استبدال أي تعديل تلقائياً`
                  : `${conflicts.length} conflict(s) awaiting manual choice — no silent overwrite`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق نافذة التعارض' : 'Close conflict modal'}
            className="min-h-10 min-w-10 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="px-2.5 py-1 rounded-md font-code font-bold text-white"
              style={{ backgroundColor: disc?.color || '#2563eb' }}
            >
              {localObs.serialNumber}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {localObs.locationZone}
            </span>
            {active.changedFields.length > 0 && (
              <span className="px-2 py-1 rounded-md bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 font-semibold">
                {isAr ? 'الحقول المتعارضة:' : 'Conflicting fields:'}{' '}
                {active.changedFields
                  .map((f) => (FIELD_LABELS[f] ? (isAr ? FIELD_LABELS[f].ar : FIELD_LABELS[f].en) : f))
                  .join(' · ')}
              </span>
            )}
          </div>

          <div className={`grid grid-cols-1 ${isRemoteDeleted ? '' : 'md:grid-cols-2'} gap-3`}>
            {/* Local Copy */}
            <div className="rounded-lg border border-blue-400/50 bg-blue-50/40 dark:bg-blue-950/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between border-b border-blue-200 dark:border-blue-900/50 pb-2">
                <span className="font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                  <Laptop className="w-4 h-4" />
                  <span>{isAr ? 'النسخة المحلية (هذا الجهاز)' : 'Local Copy (This Device)'}</span>
                </span>
                <span className="font-code text-[11px] text-slate-500">
                  Rev {active.local.revision}
                </span>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'العنوان' : 'Title'}</div>
                <div className="font-semibold">{localObs.title}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'الوصف' : 'Description'}</div>
                <div className="whitespace-pre-line text-slate-700 dark:text-slate-200">
                  {localObs.description}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 font-code">
                <span>{localObs.locationZone}</span>
                <span>
                  X:{localObs.pin.x.toFixed(1)}% Y:{localObs.pin.y.toFixed(1)}%
                </span>
                <span>{localObs.status}</span>
              </div>
            </div>

            {/* Remote Copy */}
            {remoteObs && active.remote && (
              <div className="rounded-lg border border-emerald-400/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between border-b border-emerald-200 dark:border-emerald-900/50 pb-2">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Cloud className="w-4 h-4" />
                    <span>{isAr ? 'النسخة السحابية (الخادم)' : 'Cloud Copy (Server)'}</span>
                  </span>
                  <span className="font-code text-[11px] text-slate-500">
                    Rev {active.remote.revision}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">{isAr ? 'العنوان' : 'Title'}</div>
                  <div className="font-semibold">{remoteObs.title}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">{isAr ? 'الوصف' : 'Description'}</div>
                  <div className="whitespace-pre-line text-slate-700 dark:text-slate-200">
                    {remoteObs.description}
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 font-code">
                  <span>{remoteObs.locationZone}</span>
                  <span>
                    X:{remoteObs.pin.x.toFixed(1)}% Y:{remoteObs.pin.y.toFixed(1)}%
                  </span>
                  <span>{remoteObs.status}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          {!isRemoteDeleted ? (
            <>
              <button
                type="button"
                onClick={() => void onResolve(active, 'keep_cloud')}
                className="min-h-11 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <Cloud className="w-4 h-4" />
                <span>{isAr ? 'الاحتفاظ بالنسخة السحابية' : 'Keep Cloud Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => void onResolve(active, 'keep_local')}
                className="min-h-11 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400"
              >
                <Laptop className="w-4 h-4" />
                <span>{isAr ? 'الاحتفاظ بالنسخة المحلية' : 'Keep Local Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => void onResolve(active, 'fork_new')}
                className="min-h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <Copy className="w-4 h-4" />
                <span>{isAr ? 'نسخ المحلية كإصدار جديد' : 'Save Local as New Revision'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void onResolve(active, 'discard_local')}
                className="min-h-11 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-rose-400"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isAr ? 'إلغاء النسخة المحلية' : 'Discard Local Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => void onResolve(active, 'fork_new')}
                className="min-h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <Copy className="w-4 h-4" />
                <span>{isAr ? 'نسخ المحلية كإصدار جديد' : 'Save Local as New Revision'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
