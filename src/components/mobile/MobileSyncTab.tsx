import React from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudUpload,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Map as MapIcon,
  Monitor,
  MoreVertical,
  PlugZap,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AIToolPermissions,
  DailyPhoto,
  Discipline,
  Observation,
  ProjectMetadata,
  SystemSettings,
} from '../../types';
import type { SyncProgressInfo, SyncResultSummary } from '../../utils/cloudSync';
import { exportOfflineSyncPackage } from '../../utils/offlineSyncPackage';
import { PWAInstallBanner } from '../PWAInstallBanner';

export interface MobileSyncTabProps {
  language: 'ar' | 'en';
  project: ProjectMetadata;
  disciplines: Discipline[];
  systemSettings: SystemSettings;
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  snagOnlyObservations: Observation[];
  pendingSyncCount: number;
  isSyncing: boolean;
  syncProgress: SyncProgressInfo | null;
  lastSyncSummary?: SyncResultSummary | null;
  isOnline: boolean;
  syncError?: string | null;
  offlineAuthGuardMsg: string | null;
  cloudUser: User | null;
  syncConflictsCount: number;
  showAllSyncQueue: boolean;
  setShowAllSyncQueue: React.Dispatch<React.SetStateAction<boolean>>;
  localCacheKB: number | null;
  blueprintCacheState: 'unknown' | 'cached' | 'not_cached' | 'caching';
  cacheClearing: boolean;
  cacheActionNotice: string | null;
  offlineSyncMsg: { ok: boolean; text: string } | null;
  setOfflineSyncMsg: React.Dispatch<React.SetStateAction<{ ok: boolean; text: string } | null>>;
  isMergingOffline: boolean;
  setIsMergingOffline: React.Dispatch<React.SetStateAction<boolean>>;
  aiBridgeEnabled: boolean;
  aiBridgePerms: AIToolPermissions;
  aiCommandText: string;
  setAiCommandText: React.Dispatch<React.SetStateAction<string>>;
  aiCommandBusy: boolean;
  aiCommandResult: { ok: boolean; text: string } | null;
  showAdvancedAiPairing: boolean;
  setShowAdvancedAiPairing: React.Dispatch<React.SetStateAction<boolean>>;
  bridgeQrDataUrl: string | null;
  activeBridgeToken: string;
  showBridgeToken: boolean;
  setShowBridgeToken: React.Dispatch<React.SetStateAction<boolean>>;
  copiedBridgeBundle: boolean;
  copiedCurlCmd: boolean;
  copiedBridgeEndpoint: boolean;
  linkCopiedToast: boolean;
  formatTime12h: (timeStr?: string) => string;
  onTriggerSync: (forceAll?: boolean) => Promise<void>;
  handleSafeCloudAuthOrSync: () => void;
  onOpenConflictResolver?: () => void;
  onSelectObservation: (obs: Observation) => void;
  onSignOutGoogle: () => Promise<void>;
  handleCacheOfflineBlueprint: () => Promise<void>;
  handleClearLocalCache: () => Promise<void>;
  onMergeOfflineSync?: (
    file: File
  ) => Promise<{ addedObservations: number; updatedObservations: number; addedPhotos: number }>;
  toggleAiBridgeMaster: (enabled: boolean) => void;
  updateAiPermission: (key: keyof AIToolPermissions, value: boolean) => void;
  rotateAiBridgeToken: () => void;
  handleRunAiBridgeCommand: () => Promise<void>;
  handleCopyBridgeBundle: () => Promise<void>;
  handleCopyBridgeCurl: () => Promise<void>;
  handleCopyBridgeEndpoint: () => Promise<void>;
  handleCopyMobileUrl: () => Promise<void>;
  onToggleLanguage?: () => void;
  onToggleAutoSync?: (enabled: boolean) => void;
  onSwitchToDesktop?: () => void;
  onOpenPlanView: () => void;
}

export const MobileSyncTab: React.FC<MobileSyncTabProps> = ({
  language,
  project,
  disciplines,
  systemSettings,
  observations,
  dailyPhotos,
  snagOnlyObservations,
  pendingSyncCount,
  isSyncing,
  syncProgress,
  lastSyncSummary,
  isOnline,
  syncError,
  offlineAuthGuardMsg,
  cloudUser,
  syncConflictsCount,
  showAllSyncQueue,
  setShowAllSyncQueue,
  localCacheKB,
  blueprintCacheState,
  cacheClearing,
  cacheActionNotice,
  offlineSyncMsg,
  setOfflineSyncMsg,
  isMergingOffline,
  setIsMergingOffline,
  aiBridgeEnabled,
  aiBridgePerms,
  aiCommandText,
  setAiCommandText,
  aiCommandBusy,
  aiCommandResult,
  showAdvancedAiPairing,
  setShowAdvancedAiPairing,
  bridgeQrDataUrl,
  activeBridgeToken,
  showBridgeToken,
  setShowBridgeToken,
  copiedBridgeBundle,
  copiedCurlCmd,
  copiedBridgeEndpoint,
  linkCopiedToast,
  formatTime12h,
  onTriggerSync,
  handleSafeCloudAuthOrSync,
  onOpenConflictResolver,
  onSelectObservation,
  onSignOutGoogle,
  handleCacheOfflineBlueprint,
  handleClearLocalCache,
  onMergeOfflineSync,
  toggleAiBridgeMaster,
  updateAiPermission,
  rotateAiBridgeToken,
  handleRunAiBridgeCommand,
  handleCopyBridgeBundle,
  handleCopyBridgeCurl,
  handleCopyBridgeEndpoint,
  handleCopyMobileUrl,
  onToggleLanguage,
  onToggleAutoSync,
  onSwitchToDesktop,
  onOpenPlanView,
}) => {
  const isAr = language === 'ar';
  const autoSyncOn = systemSettings.mobileConfig?.autoSyncOnOnline !== false;

  const queueItems = snagOnlyObservations.filter((obs) => {
    const st = obs.state?.syncState;
    return (
      obs.syncStatus === 'pending_sync' ||
      obs.syncStatus === 'local_only' ||
      st === 'failed' ||
      st === 'syncing' ||
      st === 'conflict'
    );
  });
  const queueCount = Math.max(pendingSyncCount, queueItems.length);
  const totalForBar =
    isSyncing && syncProgress?.total
      ? syncProgress.total
      : Math.max(queueCount, lastSyncSummary ? lastSyncSummary.pushedObservations : 0, 1);
  const doneForBar =
    isSyncing && syncProgress
      ? Math.min(syncProgress.done, totalForBar)
      : queueCount === 0
      ? totalForBar
      : Math.max(0, totalForBar - queueCount);
  const heroPct = Math.round((doneForBar / Math.max(1, totalForBar)) * 100);
  const lastSyncTimeLabel = lastSyncSummary?.syncedAt
    ? `${lastSyncSummary.syncedAt.slice(0, 10).replace(/-/g, '/')} ${formatTime12h(lastSyncSummary.syncedAt.slice(11, 16))}`
    : isAr
    ? 'لم تتم المزامنة بعد'
    : 'Not synced yet';

  return (
    <div className="space-y-3.5 px-3.5 pt-3 pb-6">
      <PWAInstallBanner language={language} variant="banner" />

      {/* 1. Sync Queue Hero Card */}
      <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-xs">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-full bg-[#22C55E] text-white flex items-center justify-center shadow-sm">
            {isSyncing ? <RefreshCw className="w-6 h-6 animate-spin" /> : <CloudUpload className="w-6 h-6" />}
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {queueCount > 0
                ? isAr
                  ? `${queueCount} بانتظار الإرسال`
                  : `${queueCount} Pending Upload`
                : isAr
                ? 'جميع البيانات متزامنة'
                : 'All Data Synced'}
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {isSyncing && syncProgress
                ? isAr
                  ? `${syncProgress.done} من ${syncProgress.total || queueCount} تم رفعها`
                  : `${syncProgress.done} of ${syncProgress.total || queueCount} uploaded`
                : queueCount > 0
                ? isAr
                  ? `${doneForBar} من ${totalForBar} تم رفعها`
                  : `${doneForBar} of ${totalForBar} uploaded`
                : isAr
                ? 'السجل السحابي والمحلي متطابقان'
                : 'Local & cloud records are up to date'}
            </p>
          </div>

          <div className="w-full space-y-1 pt-1">
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#22C55E] transition-all duration-300"
                style={{ width: `${Math.max(queueCount === 0 ? 100 : 12, heroPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              <span>{isAr ? `${doneForBar} من ${totalForBar}` : `${doneForBar} of ${totalForBar}`}</span>
              <span className="font-code">{heroPct}%</span>
            </div>
          </div>
        </div>

        {/* Live Queue Item Cards */}
        {queueItems.length > 0 && (
          <div className="space-y-2 pt-1">
            {queueItems.slice(0, showAllSyncQueue ? queueItems.length : 12).map((obs, idx) => {
              const validPhotos = (obs.photos || []).filter((ph) =>
                Boolean((ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || ph.thumbnailUrl || '').trim())
              );
              const thumbSrc = validPhotos[0]
                ? (
                    validPhotos[0].thumbnailUrl ||
                    validPhotos[0].markedUpUrl ||
                    validPhotos[0].annotatedUrl ||
                    validPhotos[0].originalUrl ||
                    ''
                  ).trim()
                : '';
              const syncSt = obs.state?.syncState;
              const isConflict = syncSt === 'conflict';
              const isFailed =
                !isConflict && (syncSt === 'failed' || (Boolean(syncError) && !isSyncing && idx === 0));
              const isUploading =
                !isConflict && (syncSt === 'syncing' || (isSyncing && !isFailed && idx === 0));
              const itemPct = isUploading
                ? Math.max(
                    25,
                    Math.min(
                      95,
                      syncProgress?.total ? Math.round((syncProgress.done / syncProgress.total) * 100) || 70 : 70
                    )
                  )
                : 0;

              return (
                <div
                  key={obs.id}
                  className={`rounded-xl border p-2.5 flex items-center gap-3 transition-colors ${
                    isConflict
                      ? 'bg-amber-50 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70'
                      : isFailed
                      ? 'bg-[#FEF2F2] dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/70'
                      : 'bg-[#F8FAFC] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectObservation(obs)}
                    className="w-14 h-14 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700"
                  >
                    {thumbSrc ? (
                      <img src={thumbSrc} alt={obs.serialNumber} className="w-full h-full object-cover block" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Camera className="w-5 h-5" />
                      </div>
                    )}
                  </button>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectObservation(obs)}
                        className="min-w-0 text-start"
                      >
                        <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                          {obs.title}
                        </div>
                        <div className="font-code text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          {obs.serialNumber}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectObservation(obs)}
                        aria-label={isAr ? 'خيارات الملاحظة' : 'Observation details'}
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center shrink-0"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>

                    {isUploading ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[#F05A28] flex items-center gap-1">
                            <span>{isAr ? 'جاري الرفع...' : 'Uploading...'}</span>
                            <ArrowUp className="w-3 h-3" />
                          </span>
                          <span className="font-code text-slate-500 dark:text-slate-400 tabular-nums">{itemPct}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-[#F05A28] transition-all" style={{ width: `${itemPct}%` }} />
                        </div>
                      </div>
                    ) : isConflict ? (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                          <span>{isAr ? 'تعارض إصدارات سحابي' : 'Version conflict'}</span>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        </span>
                        {onOpenConflictResolver && (
                          <button
                            type="button"
                            onClick={onOpenConflictResolver}
                            className="min-h-[30px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 transition-colors whitespace-nowrap"
                          >
                            {isAr ? 'حل التعارض' : 'Resolve'}
                          </button>
                        )}
                      </div>
                    ) : isFailed ? (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                          <span>{isAr ? 'فشل في الإرسال' : 'Upload failed'}</span>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (cloudUser) void onTriggerSync(false);
                            else handleSafeCloudAuthOrSync();
                          }}
                          disabled={isSyncing || !isOnline}
                          aria-label={isAr ? 'إعادة المحاولة' : 'Retry upload'}
                          className="w-7 h-7 rounded-full border border-[#F05A28] text-[#F05A28] bg-white dark:bg-[#141A23] hover:bg-[#F05A28] hover:text-white disabled:opacity-50 flex items-center justify-center transition-colors shrink-0"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <span>{isAr ? 'بانتظار الإرسال' : 'Queued to upload'}</span>
                          <Clock className="w-3 h-3 shrink-0" />
                        </span>
                        <span className="font-code text-[11px] font-semibold text-slate-400 tabular-nums">0%</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {queueItems.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllSyncQueue((v) => !v)}
                className="w-full min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
              >
                {showAllSyncQueue
                  ? isAr
                    ? 'طي القائمة (عرض أول 12 عنصر)'
                    : 'Show fewer (first 12)'
                  : isAr
                  ? `عرض جميع العناصر المنتظرة (${queueItems.length})`
                  : `Show all ${queueItems.length} queued items`}
              </button>
            )}
          </div>
        )}

        {/* Auto-Sync on Internet Status & Quick Toggle */}
        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  autoSyncOn && isOnline
                    ? 'bg-emerald-500'
                    : autoSyncOn
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
                }`}
              />
              <span>
                {autoSyncOn
                  ? isAr
                    ? 'المزامنة التلقائية: مفعّلة فور توفر الإنترنت'
                    : 'Auto-Sync: ON when online'
                  : isAr
                  ? 'المزامنة التلقائية: متوقفة (يدوية)'
                  : 'Auto-Sync: Paused (Manual)'}
              </span>
            </div>
          </div>
          {onToggleAutoSync && (
            <button
              type="button"
              onClick={() => onToggleAutoSync(!autoSyncOn)}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold shrink-0 transition-colors ${
                autoSyncOn
                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700'
              }`}
            >
              {autoSyncOn ? (isAr ? 'تلقائي ✓' : 'Auto ON') : isAr ? 'تفعيل' : 'Enable'}
            </button>
          )}
        </div>

        {/* Last Successful Sync Row */}
        <div className="pt-1 text-center space-y-0.5">
          <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{isAr ? 'آخر مزامنة ناجحة' : 'Last Successful Sync'}</span>
          </div>
          <div className="text-[11px] font-code text-slate-500 dark:text-slate-400 tabular-nums">
            {lastSyncTimeLabel}
          </div>
        </div>

        {/* Stacked Primary & Secondary Sync Actions */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (cloudUser) void onTriggerSync(false);
              else handleSafeCloudAuthOrSync();
            }}
            disabled={isSyncing || !isOnline}
            aria-busy={isSyncing}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>
              {cloudUser
                ? isAr
                  ? 'مزامنة الجديد فقط'
                  : 'Sync New Only'
                : isOnline
                ? isAr
                  ? 'دخول جوجل والمزامنة'
                  : 'Sign In & Sync'
                : isAr
                ? 'تسجيل الدخول محظور أوفلاين'
                : 'Sign In Blocked Offline'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (cloudUser) void onTriggerSync(true);
              else handleSafeCloudAuthOrSync();
            }}
            disabled={isSyncing || !isOnline}
            aria-busy={isSyncing}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#0B0F17] hover:border-[#F05A28] border border-slate-200 dark:border-slate-700 disabled:opacity-50 text-slate-900 dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'مزامنة الكل' : 'Sync All'}</span>
          </button>
        </div>

        {syncConflictsCount > 0 && onOpenConflictResolver && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {isAr
                    ? `يوجد ${syncConflictsCount} تعارض متزامن يتطلب الاختيار`
                    : `${syncConflictsCount} sync conflict(s) require resolution`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenConflictResolver}
              className="min-h-[38px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 whitespace-nowrap transition-colors"
            >
              {isAr ? 'حل التعارضات' : 'Resolve'}
            </button>
          </div>
        )}

        {syncError && (
          <div className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
            {syncError}
          </div>
        )}

        {offlineAuthGuardMsg && (
          <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
            {offlineAuthGuardMsg}
          </div>
        )}

        {!isOnline && (
          <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
            {isAr
              ? 'وضع العمل بدون اتصال نشط. جميع الملاحظات المحلية محفوظة بأمان وستتم مزامنتها تلقائياً بمجرد عودة الإنترنت.'
              : 'Offline mode active. Local observations remain safely queued and will sync automatically when network returns.'}
          </div>
        )}

        {lastSyncSummary && (
          <div className="bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
            <div className="font-semibold font-code tabular-nums">
              {isAr
                ? `آخر مزامنة: رفع ${lastSyncSummary.pushedObservations} ملاحظة و${lastSyncSummary.pushedPhotos} صورة | سحب ${lastSyncSummary.pulledObservations} ملاحظة و${lastSyncSummary.pulledPhotos} صورة`
                : `Last sync: Up ${lastSyncSummary.pushedObservations} obs, ${lastSyncSummary.pushedPhotos} photos | Down ${lastSyncSummary.pulledObservations} obs, ${lastSyncSummary.pulledPhotos} photos`}
            </div>
            {(lastSyncSummary.skippedDuplicates || 0) > 0 && (
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? `تم منع وتجاهل ${lastSyncSummary.skippedDuplicates} صورة/عنصر مكرر تلقائياً`
                    : `Automatically prevented ${lastSyncSummary.skippedDuplicates} duplicates`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Account & Local Storage Cache Card */}
      <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#F05A28] flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                {isAr ? 'حساب السحابة والتخزين' : 'Cloud Account & Cache'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {cloudUser ? cloudUser.email : isAr ? 'غير مسجل الدخول بعد' : 'Not signed in'}
              </p>
            </div>
          </div>
          {cloudUser && (
            <button
              type="button"
              onClick={() => void onSignOutGoogle()}
              className="min-h-[38px] px-3 rounded-xl bg-[#F4F5F7] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 hover:border-rose-500/50 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isAr ? 'خروج' : 'Sign Out'}</span>
            </button>
          )}
        </div>

        <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <Database className="w-4 h-4 text-[#F05A28]" />
              <span>{isAr ? 'التخزين المحلي والمخطط أوفلاين' : 'Local Cache & Offline Blueprint'}</span>
            </span>
            <span className="font-code tabular-nums text-slate-600 dark:text-slate-300">
              {localCacheKB !== null ? `${localCacheKB} KB` : '...'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCacheOfflineBlueprint()}
              disabled={blueprintCacheState === 'caching'}
              className={`w-full min-h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                blueprintCacheState === 'cached'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-[#141A23] border-slate-200 dark:border-slate-700 hover:border-[#F05A28] text-slate-800 dark:text-slate-100'
              }`}
            >
              {blueprintCacheState === 'caching' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F05A28]" />
              ) : blueprintCacheState === 'cached' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#F05A28]" />
              )}
              <span>
                {blueprintCacheState === 'caching'
                  ? isAr
                    ? 'جاري تجهيز المخطط...'
                    : 'Caching Plan...'
                  : blueprintCacheState === 'cached'
                  ? isAr
                    ? 'تحديث نسخة المخطط أوفلاين'
                    : 'Refresh Offline Plan'
                  : isAr
                  ? 'تجهيز المخطط للعمل أوفلاين'
                  : 'Cache Blueprint Offline'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleClearLocalCache()}
              disabled={cacheClearing}
              aria-busy={cacheClearing}
              className="w-full min-h-11 px-3 rounded-xl bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-700 hover:border-[#F05A28] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-500" />
              <span>{isAr ? 'مسح الكاش المحلي فقط' : 'Clear local cache only'}</span>
            </button>
          </div>
          {cacheActionNotice && (
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1.5">
              {cacheActionNotice}
            </div>
          )}
        </div>
      </div>

      {/* 3. Offline .gemsync Bundle Card */}
      <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
            {isAr ? 'مزامنة بدون إنترنت (.gemsync)' : 'Offline Sync Bundle (.gemsync)'}
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isAr
              ? 'صدّر ملف .gemsync وافتحه على الكمبيوتر للدمج الفوري دون أي تكرار.'
              : 'Export a .gemsync package offline and merge cleanly on Desktop.'}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const res = exportOfflineSyncPackage({
                project,
                disciplines,
                systemSettings,
                observations,
                dailyPhotos,
                mobileOnlyDelta: false,
              });
              setOfflineSyncMsg({
                ok: true,
                text: isAr
                  ? `تم تصدير ${res.filename} (${res.countObs} ملاحظة و ${res.countPhotos} صورة)`
                  : `Exported ${res.filename} (${res.countObs} obs, ${res.countPhotos} photos)`,
              });
            }}
            className="min-h-[46px] px-3 py-2 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{isAr ? 'تصدير حزمة .gemsync' : 'Export .gemsync'}</span>
          </button>
          {onMergeOfflineSync && (
            <label className="cursor-pointer min-h-[46px] px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] hover:border-[#F05A28]/50 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap">
              <RefreshCw className={`w-4 h-4 text-[#F05A28] ${isMergingOffline ? 'animate-spin' : ''}`} />
              <span>
                {isMergingOffline
                  ? isAr
                    ? 'جاري الدمج...'
                    : 'Merging...'
                  : isAr
                  ? 'استيراد ودمج .gemsync'
                  : 'Import & Merge .gemsync'}
              </span>
              <input
                type="file"
                accept=".gemsync,.json"
                disabled={isMergingOffline}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setIsMergingOffline(true);
                  try {
                    const res = await onMergeOfflineSync(file);
                    setOfflineSyncMsg({
                      ok: true,
                      text: isAr
                        ? `تم الدمج: +${res.addedObservations} جديدة، ${res.updatedObservations} محدّثة، +${res.addedPhotos} صورة`
                        : `Merged: +${res.addedObservations} new, ${res.updatedObservations} updated, +${res.addedPhotos} photos`,
                    });
                  } catch {
                    setOfflineSyncMsg({
                      ok: false,
                      text: isAr ? 'تعذر قراءة ملف .gemsync' : 'Failed to parse .gemsync file',
                    });
                  } finally {
                    setIsMergingOffline(false);
                  }
                }}
                className="hidden"
              />
            </label>
          )}
        </div>
        {offlineSyncMsg && (
          <div
            className={`rounded-xl p-2.5 text-xs font-medium border ${
              offlineSyncMsg.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            {offlineSyncMsg.text}
          </div>
        )}
      </div>

      {/* 4. AI Tool Bridge & Permissions */}
      <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1E242D] text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                {isAr ? 'أدوات الذكاء الاصطناعي والصلاحيات' : 'AI Tool Bridge & Permissions'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? 'نفّذ أوامر مباشرة أو اربط أداة AI خارجية' : 'Execute AI actions or connect external AI tools'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleAiBridgeMaster(!aiBridgeEnabled)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border flex items-center gap-1 whitespace-nowrap transition-colors ${
              aiBridgeEnabled
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>{aiBridgeEnabled ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'متوقف' : 'Off'}</span>
          </button>
        </div>

        <div className="space-y-2 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 block">
            {isAr ? 'تنفيذ أمر مباشر بالذكاء الاصطناعي داخل البرنامج:' : 'Run In-App AI Action Command:'}
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={aiCommandText}
              onChange={(e) => setAiCommandText(e.target.value)}
              placeholder={
                isAr ? 'مثال: أضف ملاحظة معماري رخام في الساحة أو زامن الجديد...' : 'e.g. Create marble observation at Piazza...'
              }
              className="flex-1 min-h-[44px] bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-700 rounded-xl px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#F05A28]"
            />
            <button
              type="button"
              onClick={() => void handleRunAiBridgeCommand()}
              disabled={aiCommandBusy || !aiCommandText.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] disabled:opacity-50 text-white font-semibold text-xs shrink-0 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {aiCommandBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isAr ? 'تنفيذ' : 'Run'}</span>
            </button>
          </div>

          {aiCommandResult && (
            <div
              className={`rounded-xl p-2.5 text-xs font-medium border ${
                aiCommandResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}
            >
              {aiCommandResult.text}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowAdvancedAiPairing((v) => !v)}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between hover:border-[#F05A28]/50 transition-colors"
        >
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#F05A28]" />
            <span>{isAr ? 'الصلاحيات المتقدمة وربط QR / API' : 'Advanced Permissions & QR / API Pairing'}</span>
          </span>
          {showAdvancedAiPairing ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {showAdvancedAiPairing && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  { key: 'readProjectData' as const, ar: 'قراءة بيانات المشروع والإحصاءات', en: 'Read project records & stats' },
                  { key: 'createObservations' as const, ar: 'إنشاء ملاحظات جديدة تلقائياً', en: 'Create observations' },
                  { key: 'editObservations' as const, ar: 'تعديل الملاحظات وتحديث حالاتها', en: 'Edit & update status' },
                  { key: 'translateAndPolish' as const, ar: 'الترجمة والصياغة الهندسية', en: 'Translate & polish notes' },
                  { key: 'routePhotos' as const, ar: 'توجيه الصور تلقائياً للأقسام', en: 'Route photos to sections' },
                  { key: 'triggerSyncAndReports' as const, ar: 'تشغيل المزامنة وإعداد التقارير', en: 'Trigger sync & reports' },
                ]
              ).map((item) => {
                const active = aiBridgePerms[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => updateAiPermission(item.key, !active)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200'
                        : 'bg-[#F8FAFC] dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span className="truncate">{isAr ? item.ar : item.en}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-code text-[10px] font-semibold shrink-0 flex items-center gap-1 ${
                        active ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {active ? <Check className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {active ? (isAr ? 'مسموح' : 'ON') : isAr ? 'مقيد' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#F05A28]" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {isAr ? 'رمز الجلسة وربط QR للأدوات الخارجية' : 'AI Session Token & QR Handshake'}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {isAr
                        ? 'امسح الـ QR أو انسخ حزمة الربط لمنح أي أداة AI صلاحيات الجلسة'
                        : 'Scan QR or copy JSON bundle to pair external AI agents'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={rotateAiBridgeToken}
                  className="min-h-[36px] px-3 rounded-xl bg-[#F05A28] hover:bg-[#e04e1e] text-white font-semibold text-[11px] flex items-center gap-1 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isAr ? 'توليد رمز جديد' : 'Rotate Token'}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                {bridgeQrDataUrl?.trim() && (
                  <div className="p-2 bg-white rounded-xl border border-slate-200 shrink-0 shadow-xs">
                    <img src={bridgeQrDataUrl} alt="AI Bridge Session QR" className="w-28 h-28 object-contain block" />
                  </div>
                )}

                <div className="flex-1 w-full space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5 bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2">
                    <span className="text-[10px] font-semibold text-slate-400 shrink-0">Token:</span>
                    <code className="flex-1 text-[11px] font-code text-slate-900 dark:text-orange-400 truncate" dir="ltr">
                      {showBridgeToken
                        ? activeBridgeToken
                        : `${activeBridgeToken.slice(0, 6)}••••••••${activeBridgeToken.slice(-3)}`}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowBridgeToken((v) => !v)}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      title={isAr ? 'إظهار / إخفاء الرمز' : 'Show / Hide Token'}
                    >
                      {showBridgeToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyBridgeBundle()}
                      className="min-h-[38px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {copiedBridgeBundle ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedBridgeBundle ? (isAr ? 'تم نسخ الحزمة' : 'Copied') : isAr ? 'نسخ حزمة JSON' : 'Copy JSON'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyBridgeCurl()}
                      className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#141A23] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-[11px] flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {copiedCurlCmd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCurlCmd ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ أمر cURL' : 'Copy cURL'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyBridgeEndpoint()}
                      className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#141A23] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-[11px] flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {copiedBridgeEndpoint ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedBridgeEndpoint ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ Endpoint' : 'Endpoint'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Device Links & Desktop Navigation */}
      <div className="bg-white dark:bg-[#141A23] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 shadow-xs">
        <button
          type="button"
          onClick={() => void handleCopyMobileUrl()}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 hover:border-[#F05A28]/50 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          {linkCopiedToast ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#F05A28]" />}
          <span>{linkCopiedToast ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ رابط تطبيق الموبايل' : 'Copy Mobile URL'}</span>
        </button>
        {onToggleLanguage && (
          <button
            type="button"
            onClick={onToggleLanguage}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 hover:border-[#F05A28]/50 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Globe className="w-4 h-4 text-[#F05A28]" />
            <span>{isAr ? 'EN / عربي' : 'AR / EN'}</span>
          </button>
        )}
        {onSwitchToDesktop ? (
          <button
            type="button"
            onClick={onSwitchToDesktop}
            className="sm:col-span-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1E242D] hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Monitor className="w-4 h-4" />
            <span>{isAr ? 'الانتقال إلى برنامج الكمبيوتر الكامل' : 'Open Full Desktop System'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenPlanView}
            className="sm:col-span-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1E242D] hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <MapIcon className="w-4 h-4" />
            <span>{isAr ? 'فتح المخططات التفاعلية' : 'Open Drawings'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
