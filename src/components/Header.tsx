import React, { useState, useRef } from 'react';
import {
  Sparkles,
  Undo2,
  Redo2,
  Sliders,
  Globe,
  Plus,
  Search,
  Trash2,
  History,
  Cloud,
  CloudOff,
  RefreshCw,
  ChevronDown,
  Download,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Zap,
  ShieldCheck,
  CheckCircle2,
  Settings,
  LogOut,
  LogIn,
  User,
  Printer,
  Keyboard,
  Sun,
  Moon,
  Smartphone,
  Bell,
  HardHat,
  Eye,
} from 'lucide-react';
import { AppTabId, ProjectMetadata, ToolbarConfig } from '../types';
import type { SyncProgressInfo } from '../utils/cloudSync';
import type { AppNotification } from '../services/notificationService';
import { PWAInstallBanner } from './PWAInstallBanner';
import { broadcastCloseOtherDropdowns, useClickOutside } from '../hooks/useClickOutside';

interface HeaderProps {
  project: ProjectMetadata;
  activeTab: AppTabId;
  setActiveTab: (tab: AppTabId) => void;
  onOpenNewObservation: () => void;
  onPrintActiveView?: () => void;
  onOpenPrintModal?: () => void;
  onOpenDownloadModal: () => void;
  onOpenAiDrawer: () => void;
  onOpenToolbarCustomizer: () => void;
  onOpenGlobalSearch: () => void;
  onOpenRecycleBin: () => void;
  onOpenAuditTrail: () => void;
  onOpenShortcutsHelp?: () => void;
  recycleBinCount?: number;
  cloudUserEmail?: string | null;
  userName?: string | null;
  isOnline?: boolean;
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  pendingSyncCount?: number;
  isSyncing?: boolean;
  syncProgress?: SyncProgressInfo | null;
  lastSavedTime?: string;
  hasUnsavedChanges?: boolean;
  notifications?: AppNotification[];
  unreadNotificationCount?: number;
  onMarkNotificationRead?: (id: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onOpenNotificationTarget?: (notification: AppNotification) => void;
  isClientMode?: boolean;
  onToggleClientMode?: () => void;
  onOpenContractorPortal?: () => void;
  onTriggerCloudSync?: (mode?: 'delta' | 'full') => void;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  toolbarConfig?: ToolbarConfig;
  language: 'ar' | 'en';
  onToggleLanguage: () => void;
  theme?: 'light' | 'slate_navy' | 'dark';
  onToggleTheme?: () => void;
  sidebarCollapsed?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onToggleMobileDrawer?: () => void;
  onToggleSidebarCollapse?: () => void;
}

const TAB_TITLES: Record<AppTabId, { ar: string; en: string; sectionAr: string; sectionEn: string }> = {
  dashboard: { ar: 'لوحة التحكم', en: 'Dashboard', sectionAr: 'الرئيسية', sectionEn: 'Overview' },
  mobile_field: { ar: 'التسجيل الميداني', en: 'Field Capture', sectionAr: 'الميدان', sectionEn: 'Field' },
  table: { ar: 'سجل الملاحظات', en: 'Snaglist Register', sectionAr: 'الجودة والفحص', sectionEn: 'Quality' },
  plan: { ar: 'المخططات', en: 'Drawings CAD', sectionAr: 'الجودة والفحص', sectionEn: 'Quality' },
  ir: { ar: 'طلبات الفحص (IR)', en: 'Inspections (IR)', sectionAr: 'الجودة والفحص', sectionEn: 'Quality' },
  reports: { ar: 'التقارير الهندسية', en: 'Engineering Reports', sectionAr: 'التقارير والصور', sectionEn: 'Docs' },
  photo_reports: { ar: 'التقارير المصورة', en: 'Photo Reports', sectionAr: 'التقارير والصور', sectionEn: 'Docs' },
  gallery: { ar: 'معرض الصور', en: 'Photo Gallery', sectionAr: 'التقارير والصور', sectionEn: 'Docs' },
  planning: { ar: 'الجدول الزمني', en: 'Time Schedule', sectionAr: 'التخطيط', sectionEn: 'Planning' },
  letters: { ar: 'الخطابات الرسمية', en: 'Official Letters', sectionAr: 'المراسلات', sectionEn: 'Letters' },
  settings: { ar: 'الإعدادات', en: 'Settings', sectionAr: 'المنظومة', sectionEn: 'System' },
};

export const Header: React.FC<HeaderProps> = ({
  project,
  activeTab,
  setActiveTab,
  onOpenNewObservation,
  onPrintActiveView,
  onOpenPrintModal,
  onOpenDownloadModal,
  onOpenAiDrawer,
  onOpenToolbarCustomizer,
  onOpenGlobalSearch,
  onOpenRecycleBin,
  onOpenAuditTrail,
  onOpenShortcutsHelp,
  recycleBinCount = 0,
  cloudUserEmail = null,
  userName = null,
  isOnline: isOnlineProp,
  autoSyncEnabled = true,
  onToggleAutoSync,
  pendingSyncCount = 0,
  isSyncing = false,
  syncProgress = null,
  lastSavedTime,
  hasUnsavedChanges = false,
  notifications = [],
  unreadNotificationCount = 0,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onOpenNotificationTarget,
  isClientMode = false,
  onToggleClientMode,
  onOpenContractorPortal,
  onTriggerCloudSync,
  onSignInGoogle,
  onSignOutGoogle,
  toolbarConfig,
  language,
  onToggleLanguage,
  theme = 'light',
  onToggleTheme,
  sidebarCollapsed = false,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onToggleMobileDrawer,
  onToggleSidebarCollapse,
}) => {
  const isAr = language === 'ar';
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const syncRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useClickOutside(userMenuRef, userMenuOpen, () => setUserMenuOpen(false), 'hdr-user');
  useClickOutside(syncRef, syncMenuOpen, () => setSyncMenuOpen(false), 'hdr-sync');
  useClickOutside(notifRef, notifMenuOpen, () => setNotifMenuOpen(false), 'hdr-notif');

  const safeToolbar: ToolbarConfig = toolbarConfig || {
    showNewSnag: true,
    showPrint: true,
    showExcel: true,
    showGallery: true,
    showAiAssistant: true,
    showDownload: true,
    showUndo: true,
    buttonOrder: ['new_snag', 'print', 'gallery', 'ai', 'download', 'undo'],
  };

  const tabMeta = TAB_TITLES[activeTab] || TAB_TITLES.dashboard;
  const displayName =
    userName || (cloudUserEmail ? cloudUserEmail.split('@')[0] : isAr ? 'مهندس الاستشاري' : 'Site Engineer');
  const avatarInitials =
    displayName
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'GM';

  const isOnline =
    typeof isOnlineProp === 'boolean'
      ? isOnlineProp
      : typeof navigator !== 'undefined'
      ? navigator.onLine
      : true;
  const isDark = theme === 'dark';

  const syncStatusLabel = !isOnline
    ? isAr
      ? 'غير متصل'
      : 'Offline'
    : isSyncing
    ? syncProgress && syncProgress.total > 0 && syncProgress.phase !== 'auth'
      ? `${syncProgress.done}/${syncProgress.total}`
      : isAr
      ? 'جاري المزامنة…'
      : 'Syncing…'
    : pendingSyncCount > 0
    ? isAr
      ? `${pendingSyncCount} بانتظار المزامنة`
      : `${pendingSyncCount} pending`
    : cloudUserEmail
    ? isAr
      ? 'متزامن'
      : 'Synced'
    : isAr
    ? 'مزامنة السحابة'
    : 'Cloud Sync';

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 backdrop-blur md:px-6 no-print">
      {/* Start Zone: Mobile Menu + Sidebar Collapse + Search Trigger */}
      <div className="flex items-center gap-2 min-w-0">
        {onToggleMobileDrawer && (
          <button
            type="button"
            onClick={onToggleMobileDrawer}
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--foreground)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press shrink-0"
            aria-label={isAr ? 'فتح القائمة' : 'Open menu'}
          >
            <Menu className="size-4" />
          </button>
        )}
        {onToggleSidebarCollapse && (
          <button
            type="button"
            onClick={onToggleSidebarCollapse}
            className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press shrink-0"
            title={isAr ? 'طي / توسيع القائمة' : 'Toggle sidebar'}
            aria-label={isAr ? 'طي القائمة' : 'Toggle sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelRightOpen className="size-4" />
            ) : (
              <PanelRightClose className="size-4" />
            )}
          </button>
        )}

        {/* Lovable Search Trigger */}
        <button
          type="button"
          onClick={onOpenGlobalSearch}
          className="inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press min-w-0 cursor-pointer"
          title={isAr ? 'بحث في المشروع (Ctrl+K)' : 'Search project (Ctrl+K)'}
        >
          <Search className="size-4 shrink-0" />
          <span className="hidden truncate md:inline text-xs font-medium">
            {isAr ? 'بحث في المشروع' : 'Search project'}
          </span>
          <kbd className="hidden xl:inline text-[10px] font-code text-[var(--muted-foreground)] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)]">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* End Zone: Theme Toggle + Sync Pill + Primary CTA + Avatar Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? (isAr ? 'الوضع الفاتح' : 'Light mode') : isAr ? 'الوضع الداكن' : 'Dark mode'}
            aria-label={isDark ? (isAr ? 'الوضع الفاتح' : 'Light mode') : isAr ? 'الوضع الداكن' : 'Dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press cursor-pointer"
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        )}

        {/* Lovable Pill Cloud Sync Trigger + Popover */}
        <div className="relative flex items-center shrink-0" ref={syncRef}>
          <button
            type="button"
            onClick={() => {
              const next = !syncMenuOpen;
              if (next) broadcastCloseOtherDropdowns('hdr-sync');
              setSyncMenuOpen(next);
            }}
            className={`relative flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-medium transition-colors hover:bg-[var(--muted-bg)] cursor-pointer btn-press ${
              !isOnline
                ? 'text-[var(--st-open)]'
                : pendingSyncCount > 0
                ? 'text-[var(--st-progress)]'
                : cloudUserEmail
                ? 'text-[var(--st-closed)]'
                : 'text-[var(--foreground)]'
            }`}
            title={
              cloudUserEmail
                ? isAr
                  ? `متصل بالسحابة (${cloudUserEmail})`
                  : `Connected (${cloudUserEmail})`
                : isAr
                ? 'خيارات المزامنة السحابية'
                : 'Cloud Sync Options'
            }
          >
            {isSyncing ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : !isOnline ? (
              <CloudOff className="size-4" />
            ) : pendingSyncCount > 0 ? (
              <RefreshCw className="size-4" />
            ) : (
              <Cloud className="size-4" />
            )}
            <span className="hidden sm:inline">{syncStatusLabel}</span>
            {pendingSyncCount > 0 && (
              <span className="grid min-w-5 place-items-center rounded-full bg-[var(--st-progress)] px-1 text-[10px] font-bold text-white tabular-nums sm:hidden">
                {pendingSyncCount}
              </span>
            )}
            <ChevronDown className="size-3 opacity-60 hidden sm:inline" />
          </button>

          {syncMenuOpen && (
            <div
              className={`absolute top-full mt-2 ${
                isAr ? 'left-0' : 'right-0'
              } w-80 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)] shadow-[var(--shadow-pop)] z-50 overflow-hidden`}
            >
              <div className="border-b border-[var(--border)] p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {cloudUserEmail ? (
                    <CheckCircle2 className="size-4 text-[var(--st-closed)] shrink-0" />
                  ) : !isOnline ? (
                    <CloudOff className="size-4 text-[var(--st-open)] shrink-0" />
                  ) : (
                    <Cloud className="size-4 text-[var(--gem-accent)] shrink-0" />
                  )}
                  <span className="truncate">
                    {!isOnline
                      ? isAr
                        ? 'لا يوجد اتصال — الملاحظات محفوظة محلياً'
                        : 'Offline — Saved locally'
                      : cloudUserEmail
                      ? isAr
                        ? 'متصل بالسحابة'
                        : 'Connected to Cloud'
                      : isAr
                      ? 'جاهز للاتصال بالسحابة'
                      : 'Ready for Cloud Sync'}
                  </span>
                </div>
                {cloudUserEmail && (
                  <div className="mt-1 text-[11px] font-code text-[var(--muted-foreground)] truncate">
                    {cloudUserEmail}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[var(--muted-foreground)]">
                    {autoSyncEnabled
                      ? isAr
                        ? 'وضع المزامنة: تلقائية فور توفر الإنترنت'
                        : 'Sync mode: Auto when online'
                      : isAr
                      ? 'وضع المزامنة: يدوية (متوقفة مؤقتاً)'
                      : 'Sync mode: Manual (paused)'}
                  </span>
                  {onToggleAutoSync && (
                    <button
                      type="button"
                      onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer shrink-0 ${
                        autoSyncEnabled
                          ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {autoSyncEnabled ? (isAr ? 'مفعّلة' : 'Auto ON') : isAr ? 'تفعيل' : 'Enable'}
                    </button>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md bg-[var(--muted-bg)] px-2.5 py-2">
                    <div className="text-[var(--muted-foreground)]">
                      {isAr ? 'بانتظار الإرسال' : 'Pending Sync'}
                    </div>
                    <div className="text-lg font-bold tabular-nums">{pendingSyncCount}</div>
                  </div>
                  <div className="rounded-md bg-[var(--muted-bg)] px-2.5 py-2">
                    <div className="text-[var(--muted-foreground)]">
                      {isAr ? 'وضع الشبكة' : 'Network'}
                    </div>
                    <div className="mt-1 font-semibold">
                      {isOnline ? (isAr ? 'متصل' : 'Online') : isAr ? 'أوفلاين' : 'Offline'}
                    </div>
                  </div>
                </div>

                {isSyncing && syncProgress && syncProgress.total > 0 && (
                  <div className="mt-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      <span>{isAr ? 'تقدم المزامنة' : 'Upload progress'}</span>
                      <span>
                        {syncProgress.done}/{syncProgress.total} (
                        {Math.min(100, Math.round((syncProgress.done / syncProgress.total) * 100))}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--muted-bg)] overflow-hidden">
                      <div
                        className="h-full bg-[#D66926] transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(6, Math.round((syncProgress.done / syncProgress.total) * 100)))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {lastSavedTime && (
                  <div className="mt-2 text-[11px] text-[var(--muted-foreground)] flex items-center justify-between">
                    <span>{isAr ? 'آخر حفظ محلي' : 'Last auto-save'}</span>
                    <span className="font-code tabular-nums">
                      {hasUnsavedChanges ? (isAr ? 'جاري الحفظ...' : 'Saving...') : lastSavedTime}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2 p-4">
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    setSyncMenuOpen(false);
                    if (cloudUserEmail) onTriggerCloudSync?.('delta');
                    else onSignInGoogle?.();
                  }}
                  className="w-full h-9 px-3 rounded-md gem-accent-bg text-white font-medium text-xs flex items-center gap-2 transition-colors btn-press disabled:opacity-50 cursor-pointer"
                >
                  <Zap className="size-4" />
                  <span>{isAr ? 'مزامنة الجديد فقط (Delta)' : 'Sync New Only (Delta)'}</span>
                </button>
                <p className="px-1 text-[11px] text-[var(--muted-foreground)]">
                  {isAr ? 'يرسل ما لم يُرسل بعد — الأسرع.' : 'Sends only unsynced items — fastest.'}
                </p>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    setSyncMenuOpen(false);
                    if (cloudUserEmail) onTriggerCloudSync?.('full');
                    else onSignInGoogle?.();
                  }}
                  className="w-full h-9 px-3 rounded-md border border-[var(--input)] bg-[var(--surface)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] font-medium text-xs flex items-center gap-2 transition-colors btn-press disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="size-4 text-[var(--gem-accent)]" />
                  <span>{isAr ? 'مزامنة الكل (فحص دون تكرار)' : 'Full Sync (Zero Duplicates)'}</span>
                </button>
                <p className="px-1 text-[11px] text-[var(--muted-foreground)]">
                  {isAr
                    ? 'يعيد فحص كل ما على هذا الجهاز مع السحابة دون أي تكرار.'
                    : 'Re-verifies all local records and photos with cloud.'}
                </p>
              </div>

              <div className="border-t border-[var(--border)] p-2">
                <button
                  type="button"
                  onClick={() => {
                    setSyncMenuOpen(false);
                    setActiveTab('mobile_field');
                  }}
                  className="w-full h-9 px-3 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] font-medium text-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Smartphone className="size-4" />
                  <span>{isAr ? 'التسجيل الميداني من الهاتف' : 'Open Mobile Field Capture'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Single Global Primary CTA */}
        {safeToolbar.showNewSnag && (
          <button
            type="button"
            onClick={onOpenNewObservation}
            className="h-9 px-3.5 rounded-md gem-accent-bg text-white font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs btn-press cursor-pointer"
          >
            <Plus className="size-4" />
            <span>{isAr ? 'ملاحظة جديدة' : 'New Snag'}</span>
          </button>
        )}

        {/* Notifications Bell Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              const next = !notifMenuOpen;
              if (next) broadcastCloseOtherDropdowns('hdr-notif');
              setNotifMenuOpen(next);
            }}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press cursor-pointer"
            title={isAr ? 'التنبيهات والإشعارات' : 'Notifications'}
            aria-label={isAr ? 'التنبيهات' : 'Notifications'}
          >
            <Bell className="size-4" />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-1 end-1 min-w-4 h-4 px-1 rounded-full bg-[#D66926] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
              </span>
            )}
          </button>

          {notifMenuOpen && (
            <div
              className={`absolute top-full mt-2 ${
                isAr ? 'left-0' : 'right-0'
              } w-80 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)] shadow-[var(--shadow-pop)] z-50 overflow-hidden`}
            >
              <div className="px-3.5 py-2.5 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-xs font-semibold">
                  {isAr ? 'الإشعارات الهندسية' : 'Engineering Alerts'}
                </span>
                {unreadNotificationCount > 0 && onMarkAllNotificationsRead && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="text-[11px] font-medium text-[#D66926] hover:underline cursor-pointer"
                  >
                    {isAr ? 'تعليم الكل كمقروء' : 'Mark all read'}
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border)]">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                    {isAr ? 'لا توجد إشعارات جديدة' : 'No notifications yet'}
                  </div>
                ) : (
                  notifications.slice(0, 15).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onMarkNotificationRead?.(n.id);
                        setNotifMenuOpen(false);
                        onOpenNotificationTarget?.(n);
                      }}
                      className={`w-full px-3.5 py-2.5 text-start hover:bg-[var(--muted-bg)] transition-colors cursor-pointer ${
                        !n.read ? 'bg-[#D66926]/5' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">
                          {isAr ? n.titleAr : n.titleEn}
                        </span>
                        {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-[#D66926] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2 mt-0.5">
                        {isAr ? n.bodyAr : n.bodyEn}
                      </p>
                      <div className="text-[10px] font-code text-[var(--muted-foreground)] mt-1">
                        {n.createdAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Lovable Circular Account Avatar + Full Tools Dropdown */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => {
              const next = !userMenuOpen;
              if (next) broadcastCloseOtherDropdowns('hdr-user');
              setUserMenuOpen(next);
            }}
            className="size-9 rounded-full bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold text-xs flex items-center justify-center hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors btn-press shrink-0 cursor-pointer"
            title={displayName}
            aria-label={isAr ? 'قائمة الحساب' : 'Account Menu'}
          >
            <span>{avatarInitials}</span>
          </button>

          {userMenuOpen && (
            <div
              className={`absolute top-full mt-2 ${
                isAr ? 'left-0' : 'right-0'
              } w-72 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)] shadow-[var(--shadow-pop)] p-1.5 z-50 space-y-1`}
            >
              <div className="px-2.5 py-2 rounded-md bg-[var(--muted-bg)] flex items-center gap-2.5">
                <div className="size-8 rounded-full bg-[var(--sidebar)] text-white font-semibold text-xs flex items-center justify-center shrink-0">
                  <User className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{displayName}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)] truncate">
                    {cloudUserEmail || (isAr ? project.projectNameAr : project.projectNameEn)}
                  </div>
                </div>
              </div>

              {safeToolbar.showUndo && (
                <div className="grid grid-cols-2 gap-1 px-0.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUndo?.();
                      setUserMenuOpen(false);
                    }}
                    disabled={!canUndo}
                    className="px-2.5 py-1.5 rounded-md bg-[var(--muted-bg)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="size-3.5" />
                    <span>{isAr ? 'تراجع' : 'Undo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRedo?.();
                      setUserMenuOpen(false);
                    }}
                    disabled={!canRedo}
                    className="px-2.5 py-1.5 rounded-md bg-[var(--muted-bg)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Redo2 className="size-3.5" />
                    <span>{isAr ? 'إعادة' : 'Redo'}</span>
                  </button>
                </div>
              )}

              {safeToolbar.showPrint && (onPrintActiveView || onOpenPrintModal) && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    if (onPrintActiveView) onPrintActiveView();
                    else onOpenPrintModal?.();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Printer className="size-4 text-[var(--muted-foreground)]" />
                  <span>{isAr ? `طباعة القسم (${tabMeta.ar})` : `Print Active (${tabMeta.en})`}</span>
                </button>
              )}

              {onOpenPrintModal && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onOpenPrintModal();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Printer className="size-4 text-[var(--gem-accent)]" />
                  <span>{isAr ? 'استوديو الطباعة المتقدمة A4/A3' : 'Advanced Print Studio'}</span>
                </button>
              )}

              {safeToolbar.showAiAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onOpenAiDrawer();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Sparkles className="size-4 text-[var(--gem-accent)]" />
                  <span>{isAr ? 'المساعد الهندسي الذكي' : 'Engineering AI Assistant'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenRecycleBin();
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center justify-between text-xs font-medium cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="size-4 text-[var(--st-open)]" />
                  <span>{isAr ? 'سلة المحذوفات' : 'Recycle Bin'}</span>
                </span>
                {recycleBinCount > 0 && (
                  <span className="font-code text-[11px] text-[var(--st-open)] font-semibold">
                    {recycleBinCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenAuditTrail();
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
              >
                <History className="size-4 text-[var(--st-verified)]" />
                <span>{isAr ? 'سجل العمليات' : 'Audit Trail'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onToggleLanguage();
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center justify-between text-xs font-medium cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Globe className="size-4 text-[var(--st-closed)]" />
                  <span>{isAr ? 'English / العربية' : 'العربية / English'}</span>
                </span>
                <span className="font-code text-[10px] text-[var(--muted-foreground)]">{isAr ? 'AR' : 'EN'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenToolbarCustomizer();
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
              >
                <Sliders className="size-4 text-[var(--muted-foreground)]" />
                <span>{isAr ? 'تخصيص شريط الأدوات' : 'Customize Toolbar'}</span>
              </button>

              {onOpenShortcutsHelp && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onOpenShortcutsHelp();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center justify-between text-xs font-medium cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="size-4 text-[var(--muted-foreground)]" />
                    <span>{isAr ? 'اختصارات لوحة المفاتيح' : 'Keyboard Shortcuts'}</span>
                  </span>
                  <kbd className="font-code text-[10px] text-[var(--muted-foreground)] px-1.5 py-0.5 rounded bg-[var(--muted-bg)]">
                    ?
                  </kbd>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenDownloadModal();
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
              >
                <Download className="size-4 text-[var(--muted-foreground)]" />
                <span>{isAr ? 'تطبيق الموبايل والنسخ الاحتياطي' : 'Mobile App & Bundles'}</span>
              </button>

              {onOpenContractorPortal && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onOpenContractorPortal();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <HardHat className="size-4 text-[#D66926]" />
                  <span>{isAr ? 'بوابة المقاول والتلافي' : 'Contractor Portal'}</span>
                </button>
              )}

              {onToggleClientMode && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onToggleClientMode();
                  }}
                  className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center justify-between text-xs font-medium cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Eye className="size-4 text-[var(--muted-foreground)]" />
                    <span>{isAr ? 'وضع عرض المالك (قراءة فقط)' : 'Client Read-Only View'}</span>
                  </span>
                  {isClientMode && (
                    <span className="font-code text-[10px] text-[#D66926] font-bold">ON</span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setActiveTab('settings');
                }}
                className="w-full px-2.5 py-2 rounded-md hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] flex items-center gap-2 text-xs font-medium cursor-pointer"
              >
                <Settings className="size-4 text-[var(--muted-foreground)]" />
                <span>{isAr ? 'الإعدادات' : 'Settings'}</span>
              </button>

              <div className="pt-1 border-t border-[var(--border)] space-y-1">
                <PWAInstallBanner language={language} variant="compact" />

                {cloudUserEmail ? (
                  onSignOutGoogle && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSignOutGoogle();
                      }}
                      className="w-full px-2.5 py-2 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[var(--st-open)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                    >
                      <LogOut className="size-4" />
                      <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                    </button>
                  )
                ) : (
                  onSignInGoogle && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSignInGoogle();
                      }}
                      className="w-full px-2.5 py-2 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-[var(--st-closed)] flex items-center gap-2 text-xs font-medium cursor-pointer"
                    >
                      <LogIn className="size-4" />
                      <span>{isAr ? 'تسجيل الدخول السحابي (Google)' : 'Sign In with Google'}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
