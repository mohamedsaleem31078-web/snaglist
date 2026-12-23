import React, { useMemo, useState } from 'react';
import {
  X, Printer, Edit, MapPin,
  FileText, Camera, Layers, ShieldCheck, Cloud, Award, Tag, QrCode, ZoomIn,
  Clock, ShieldAlert, UserCheck, CheckCircle2, RotateCcw, Wrench
} from 'lucide-react';
import { Discipline, Observation, ObservationReviewStage, ProjectMetadata, TeamWorkspaceRole } from '../types';
import { getStatusLabel } from '../utils/helpers';
import { ActionButton } from './ActionButton';
import { PhotoPreview, type PreviewPhotoItem } from './ui/PhotoPreview';
import { ObservationQRCode } from './ui/QRCode';
import { CommentThread } from './comments/CommentThread';
import {
  getSyncStateMeta,
  getWorkStateMeta,
  migrateObservationState,
} from '../domain/domainState';
import { computeObservationSla, isObservationOverdue } from '../utils/slaTracker';
import { getReviewStageLabel, resolveObservationReviewStage } from '../utils/observationFilters';

interface ObservationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  observation: Observation | null;
  disciplines: Discipline[];
  project: ProjectMetadata;
  onEdit: (obs: Observation) => void;
  onPrintSingle: (obs: Observation) => void;
  onTransitionWorkState?: (
    obs: Observation,
    action: 'submit' | 'publish' | 'approve' | 'delete'
  ) => Promise<void> | void;
  onUpdateReviewStage?: (obs: Observation, nextStage: ObservationReviewStage) => Promise<void> | void;
  onAddComment?: (obsId: string, text: string) => void;
  userRole?: TeamWorkspaceRole;
  currentUserName?: string;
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
  onTransitionWorkState,
  onUpdateReviewStage,
  onAddComment,
  userRole,
  currentUserName,
  language = 'ar',
}) => {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const isAr = language === 'ar';

  const previewPhotos = useMemo<PreviewPhotoItem[]>(() => {
    const photos = observation?.photos || [];
    const items: PreviewPhotoItem[] = [];
    for (const ph of photos) {
      const url = (ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
      if (!url) continue;
      const stageLabel =
        ph.stage === 'after'
          ? isAr ? 'بعد التلافي' : 'After'
          : ph.stage === 'reopen'
          ? isAr ? 'إعادة فتح' : 'Re-open'
          : isAr ? 'قبل التلافي' : 'Before';
      items.push({ url, caption: ph.caption, stageLabel });
    }
    return items;
  }, [observation?.photos, isAr]);

  if (!isOpen || !observation) return null;
  const disc = disciplines.find(d => d.id === observation.disciplineId);
  const statusInfo = getStatusLabel(observation.status);
  const migrated = migrateObservationState(observation);
  const workMeta = getWorkStateMeta(migrated.state!.workState, isAr);
  const syncMeta = getSyncStateMeta(migrated.state!.syncState, isAr);
  const approvalState = migrated.state!.approvalState;
  const approvalLabel =
    approvalState === 'approved'
      ? isAr ? 'معتمد' : 'Approved'
      : approvalState === 'pending'
      ? isAr ? 'بانتظار الاعتماد' : 'Pending Approval'
      : approvalState === 'rejected'
      ? isAr ? 'مرفوض / معاد' : 'Returned'
      : isAr ? 'غير مطلوب' : 'Not Required';
  const slaSummary = computeObservationSla(observation);
  const overdue = isObservationOverdue(observation);
  const reviewStage = resolveObservationReviewStage(observation);
  const reviewStageMeta = getReviewStageLabel(reviewStage, language);
  const canVerifyOrClose = userRole !== 'viewer' && userRole !== 'site_engineer';
  const canMutate = userRole !== 'viewer';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 md:p-6 overflow-y-auto animate-in fade-in duration-200"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gem-obs-detail-title"
    >
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-4xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[94vh] flex flex-col my-auto font-sans">

        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="px-2.5 py-1 rounded-md text-xs sm:text-sm font-code tabular-nums font-semibold text-white shrink-0"
              style={{ backgroundColor: disc?.color || '#2563EB' }}
            >
              {observation.serialNumber}
            </span>
            <div className="min-w-0">
              <h2 id="gem-obs-detail-title" className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {isAr ? 'إشعار ملاحظة موقع رسمية' : 'Official Site Observation Notice'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAr ? project.projectNameAr : project.projectNameEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ms-auto">
            <button
              type="button"
              onClick={() => onPrintSingle(observation)}
              aria-label={isAr ? 'طباعة الملاحظة' : 'Print observation'}
              className="min-h-11 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(observation);
              }}
              aria-label={isAr ? 'تعديل الملاحظة' : 'Edit observation'}
              className="min-h-11 px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium flex items-center gap-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>{isAr ? 'تعديل' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق التفاصيل' : 'Close observation details'}
              className="min-h-11 min-w-11 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Explicit WorkState, SyncState, ApprovalState, Revision Bar */}
        <div className="px-5 py-2.5 bg-slate-100/70 dark:bg-[#0D131F] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${workMeta.toneClass}`}>
              <ShieldCheck className="w-3 h-3" />
              <span>{isAr ? 'حالة العمل:' : 'Work:'} {workMeta.label}</span>
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${syncMeta.toneClass}`}>
              <Cloud className="w-3 h-3" />
              <span>{isAr ? 'المزامنة:' : 'Sync:'} {syncMeta.label}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold">
              <Award className="w-3 h-3 text-amber-500" />
              <span>{isAr ? 'الاعتماد:' : 'Approval:'} {approvalLabel}</span>
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${reviewStageMeta.toneClass}`}>
              <Wrench className="w-3 h-3" />
              <span>{isAr ? 'مرحلة المراجعة:' : 'Stage:'} {reviewStageMeta.label}</span>
            </span>
            {overdue && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold">
                <ShieldAlert className="w-3 h-3" />
                <span>{isAr ? `متأخرة (${slaSummary.overdueDays} يوم)` : `Overdue (${slaSummary.overdueDays}d)`}</span>
              </span>
            )}
            <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-code font-semibold text-slate-700 dark:text-slate-200">
              Rev {migrated.revision ?? 0}
            </span>
          </div>

          {onTransitionWorkState && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(migrated.state!.workState === 'draft' || migrated.state!.workState === 'in_progress' || migrated.state!.workState === 'returned') && (
                <ActionButton
                  action="submit"
                  isAr={isAr}
                  onClick={() => void onTransitionWorkState(observation, 'submit')}
                />
              )}
              {migrated.state!.workState !== 'published' && (
                <ActionButton
                  action="publish"
                  isAr={isAr}
                  requireConfirmModal
                  confirmDetails={[
                    isAr ? `السجل: ${observation.serialNumber}` : `Record: ${observation.serialNumber}`,
                    isAr ? `الجمهور: فريق مساحة العمل المشتركة` : `Audience: Shared workspace members`,
                  ]}
                  onClick={() => void onTransitionWorkState(observation, 'publish')}
                />
              )}
              <ActionButton
                action="approve"
                isAr={isAr}
                requireConfirmModal
                confirmDetails={[
                  isAr ? `المُعتمد: ${currentUserName || (isAr ? 'مهندس استشاري' : 'Consultant')}` : `Approver: ${currentUserName || 'Consultant'}`,
                  isAr ? `الدور: ${userRole || 'consultant'} · الإصدار Rev ${migrated.revision ?? 0}` : `Role: ${userRole || 'consultant'} · Rev ${migrated.revision ?? 0}`,
                  isAr ? 'نطاق القرار: اعتماد السجل الرسمي وحفظ الأثر في سجل التدقيق' : 'Scope: Official record sign-off recorded in Audit Log',
                ]}
                onClick={() => void onTransitionWorkState(observation, 'approve')}
              />
              <ActionButton
                action="delete"
                isAr={isAr}
                requireConfirmModal
                confirmDetails={[
                  isAr ? 'النقل إلى سلة المحذوفات مع إمكانية الاستعادة.' : 'Moves to Recycle Bin (recoverable).',
                  isAr ? 'لن يُمحى أثر القرار من سجل التدقيق (Audit Trail).' : 'Audit trail history remains preserved.',
                ]}
                onClick={() => void onTransitionWorkState(observation, 'delete')}
              />
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1 bg-white dark:bg-[#0F1623]">

          {/* Top Info Banner */}
          <div className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 mb-1.5 flex-wrap text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      observation.status === 'closed'
                        ? 'bg-emerald-500'
                        : observation.status === 'verified'
                        ? 'bg-teal-500'
                        : observation.status === 'in_progress'
                        ? 'bg-blue-500'
                        : observation.status === 'disputed'
                        ? 'bg-purple-500'
                        : 'bg-rose-500'
                    }`}
                  />
                  <span>{isAr ? statusInfo.textAr : statusInfo.textEn}</span>
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'البند:' : 'Discipline:'} {disc ? (isAr ? disc.nameAr : disc.nameEn) : observation.disciplineId}</span>
                </span>
                {observation.subDiscipline && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-blue-700 dark:text-blue-300 font-semibold">
                      {observation.subDiscipline}
                    </span>
                  </>
                )}
                {observation.annotationShape && observation.annotationShape.kind !== 'pin' && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-[11px] font-code text-indigo-700 dark:text-indigo-300 font-semibold">
                      CAD: {observation.annotationShape.kind}
                    </span>
                  </>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {observation.title}
              </h3>
            </div>

            <div className="flex flex-col items-end text-xs text-slate-500 dark:text-slate-400 font-code tabular-nums">
              <span>{isAr ? 'تاريخ الرصد:' : 'Created:'} {observation.createdAt}</span>
              {observation.closedAt && (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  {isAr ? 'تاريخ الإغلاق:' : 'Closed:'} {observation.closedAt}
                </span>
              )}
            </div>
          </div>

          {/* Location, Drawing Reference, Assignee & Due Date */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white dark:bg-[#0B0F17] p-4 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'الموقع والمنطقة بالمخطط:' : 'Location Zone:'}</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                {observation.locationZone}
              </span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'رقم اللوحة المعتمد:' : 'Drawing Reference:'}</span>
              <span className="font-code tabular-nums font-semibold text-slate-900 dark:text-blue-300">
                {observation.drawingReference || project.drawingNumber}
              </span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'إحداثيات الدبوس على المخطط:' : 'Pin Coordinates:'}</span>
              <span className="font-code font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                X: {observation.pin.x.toFixed(1)}% | Y: {observation.pin.y.toFixed(1)}%
              </span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'المكلف بالتنفيذ / المقاول:' : 'Assigned To / Contractor:'}</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{observation.assignedTo || observation.contractor || (isAr ? 'غير معيّن' : 'Unassigned')}</span>
              </span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'الموعد المستهدف للإغلاق:' : 'Target Due Date:'}</span>
              <span className={`font-code tabular-nums font-semibold flex items-center gap-1.5 ${overdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'}`}>
                <Clock className="w-3.5 h-3.5" />
                <span>{observation.dueDate || slaSummary.dueDateIso}</span>
                {overdue && (
                  <span className="font-sans text-[10px] px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                    {isAr ? `متأخرة ${slaSummary.overdueDays}ي` : `${slaSummary.overdueDays}d late`}
                  </span>
                )}
              </span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5">{isAr ? 'مسار التحقق والاعتماد (2-Step):' : 'Two-Step Verification Stage:'}</span>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {onUpdateReviewStage && canMutate && reviewStage === 'open' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateReviewStage(observation, 'contractor_fixed')}
                    className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold text-[11px] flex items-center gap-1 transition-colors"
                  >
                    <Wrench className="w-3 h-3" />
                    <span>{isAr ? 'تأكيد إصلاح المقاول' : 'Mark Contractor Fixed'}</span>
                  </button>
                )}
                {onUpdateReviewStage && canVerifyOrClose && (reviewStage === 'open' || reviewStage === 'contractor_fixed') && (
                  <button
                    type="button"
                    onClick={() => void onUpdateReviewStage(observation, 'consultant_verified')}
                    className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-[11px] flex items-center gap-1 transition-colors"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>{isAr ? 'تحقق الاستشاري' : 'Consultant Verify'}</span>
                  </button>
                )}
                {onUpdateReviewStage && canVerifyOrClose && reviewStage === 'consultant_verified' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateReviewStage(observation, 'closed')}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] flex items-center gap-1 transition-colors"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{isAr ? 'إغلاق نهائي معتمد' : 'Approve Final Close'}</span>
                  </button>
                )}
                {onUpdateReviewStage && canMutate && reviewStage === 'closed' && (
                  <button
                    type="button"
                    onClick={() => void onUpdateReviewStage(observation, 'open')}
                    className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px] flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isAr ? 'إعادة فتح الملاحظة' : 'Reopen Observation'}</span>
                  </button>
                )}
                {!onUpdateReviewStage && (
                  <span className={`px-2 py-0.5 rounded border font-semibold ${reviewStageMeta.toneClass}`}>
                    {reviewStageMeta.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Technical Description & Engineering Tags */}
          <div className="bg-slate-50 dark:bg-[#0B0F17] p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'الوصف الفني للملاحظة:' : 'Technical Description:'}</span>
              </h4>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {observation.description || (isAr ? 'لم يتم إدخال تفاصيل إضافية' : 'No additional details provided')}
              </p>
            </div>
            {(observation.tags || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {(observation.tags || []).map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 text-[11px] font-medium text-blue-700 dark:text-blue-300"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Photo Gallery with Before vs After / Re-open Comparison */}
          {(() => {
            const allPhotos = observation.photos || [];
            const beforePhotos = allPhotos.filter(p => p.stage !== 'after' && p.stage !== 'reopen');
            const afterPhotos = allPhotos.filter(p => p.stage === 'after');
            const showSideBySide = beforePhotos.length > 0 && afterPhotos.length > 0;

            return (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    {isAr ? 'الصور الميدانية المرفقة والتعليقات' : 'Attached Field Photos & Comments'}
                    {allPhotos.length > 0 ? ` (${allPhotos.length})` : ''}
                  </span>
                </h4>

                {showSideBySide && (
                  <div className="bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                      <span>{isAr ? 'مقارنة قبل وبعد التلافي (Before vs After Closure)' : 'Before vs After Rectification Comparison'}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-600 text-white">
                        {isAr ? 'توثيق إغلاق' : 'Closure Proof'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-900 text-white">
                            {isAr ? 'قبل التلافي (الملاحظة)' : 'Before (Defect)'}
                          </span>
                          {beforePhotos[0].uploadedAt && (
                            <span className="text-[10px] font-code tabular-nums text-slate-400">{beforePhotos[0].uploadedAt}</span>
                          )}
                        </div>
                        <div className="h-52 rounded-md overflow-hidden bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                          {(() => {
                            const beforeSrc = (beforePhotos[0].markedUpUrl || beforePhotos[0].annotatedUrl || beforePhotos[0].originalUrl || '').trim();
                            return beforeSrc ? (
                              <img
                                src={beforeSrc}
                                alt="Before"
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">{isAr ? 'لا توجد صورة' : 'No image'}</span>
                            );
                          })()}
                        </div>
                        {beforePhotos[0].caption && (
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">{beforePhotos[0].caption}</p>
                        )}
                      </div>

                      <div className="bg-white dark:bg-[#0B0F17] border border-emerald-300 dark:border-emerald-800/60 rounded-lg p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-600 text-white">
                            {isAr ? 'بعد التلافي (الإغلاق)' : 'After (Rectified)'}
                          </span>
                          {afterPhotos[0].uploadedAt && (
                            <span className="text-[10px] font-code tabular-nums text-slate-400">{afterPhotos[0].uploadedAt}</span>
                          )}
                        </div>
                        <div className="h-52 rounded-md overflow-hidden bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                          {(() => {
                            const afterSrc = (afterPhotos[0].markedUpUrl || afterPhotos[0].annotatedUrl || afterPhotos[0].originalUrl || '').trim();
                            return afterSrc ? (
                              <img
                                src={afterSrc}
                                alt="After"
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">{isAr ? 'لا توجد صورة' : 'No image'}</span>
                            );
                          })()}
                        </div>
                        {afterPhotos[0].caption && (
                          <p className="text-[11px] text-emerald-900 dark:text-emerald-300 font-medium">{afterPhotos[0].caption}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {allPhotos.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {allPhotos.map((photo, idx) => {
                      const displayUrl = (photo.markedUpUrl || photo.annotatedUrl || photo.originalUrl || '').trim();
                      const hasAnnotation = Boolean(photo.markedUpUrl || photo.annotatedUrl);
                      const isAfter = photo.stage === 'after';
                      const isReopen = photo.stage === 'reopen';

                      return (
                        <div
                          key={photo.id}
                          className={`border rounded-lg overflow-hidden p-3 flex flex-col gap-2 ${
                            isAfter
                              ? 'bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                              : isReopen
                              ? 'bg-orange-50/30 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/60'
                              : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div
                            onClick={() => {
                              if (!displayUrl) return;
                              const matchIdx = previewPhotos.findIndex((p) => p.url === displayUrl);
                              setPreviewIndex(matchIdx >= 0 ? matchIdx : 0);
                            }}
                            className={`relative rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-56 flex items-center justify-center group ${
                              displayUrl ? 'cursor-zoom-in' : ''
                            }`}
                          >
                            {displayUrl ? (
                              <>
                                <img
                                  src={displayUrl}
                                  alt={`${isAr ? 'صورة' : 'Photo'} ${idx + 1}`}
                                  className="max-h-full max-w-full object-contain transition-transform duration-150 group-hover:scale-[1.02]"
                                />
                                <span className="absolute bottom-2 end-2 w-7 h-7 rounded-full bg-slate-900/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                  <ZoomIn className="w-3.5 h-3.5" />
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">{isAr ? 'الصورة غير متوفرة' : 'Image unavailable'}</span>
                            )}
                            <span
                              className={`absolute top-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded shadow-xs ${
                                isAfter ? 'bg-emerald-600 text-white' : isReopen ? 'bg-orange-600 text-white' : 'bg-slate-900 text-white'
                              }`}
                            >
                              {isAfter
                                ? (isAr ? 'بعد التلافي' : 'After')
                                : isReopen
                                ? (isAr ? 'إعادة فتح' : 'Re-open')
                                : (isAr ? 'قبل التلافي' : 'Before')}
                            </span>
                            {hasAnnotation && (
                              <span className="absolute top-2 right-2 bg-blue-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded shadow-xs">
                                {isAr ? 'محددة هندسياً' : 'Annotated'}
                              </span>
                            )}
                          </div>

                          {photo.caption && (
                            <div className="bg-white dark:bg-slate-950 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200">
                              <span className="font-semibold text-blue-600 dark:text-blue-400 block mb-0.5">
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

                {/* QR Reference Card & Pin Map Label */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 dark:bg-[#0B0F17] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>{isAr ? 'رمز QR للوصول الميداني السريع' : 'Field Quick-Scan QR Reference'}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr
                        ? 'امسح الرمز لفتح هذه الملاحظة مباشرة أو مشاركتها ضمن تقارير التسليم.'
                        : 'Scan this QR code to open this observation directly or embed in handover sheets.'}
                    </p>
                    {observation.pinCustomText && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        <span>{isAr ? 'النص المختصر على المخطط:' : 'Map Label:'}</span>
                        <span className="font-code">{observation.pinCustomText}</span>
                      </div>
                    )}
                  </div>
                  <ObservationQRCode
                    observationId={observation.id}
                    serialNumber={observation.serialNumber}
                    size={88}
                  />
                </div>
              </div>
            );
          })()}

          {/* Field Engineering Discussion Thread */}
          {onAddComment && (
            <CommentThread
              comments={observation.comments || []}
              onAdd={(txt) => onAddComment(observation.id, txt)}
              currentUserName={currentUserName || (isAr ? 'مهندس استشاري' : 'Consultant Engineer')}
              language={language}
            />
          )}

        </div>

      </div>

      <PhotoPreview
        photos={previewPhotos}
        index={previewIndex ?? 0}
        open={previewIndex !== null}
        onClose={() => setPreviewIndex(null)}
        onChange={setPreviewIndex}
        language={language}
      />
    </div>
  );
};
