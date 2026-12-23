import React from 'react';
import {
  Building2,
  CalendarRange,
  Camera,
  CheckSquare,
  ClipboardCheck,
  FileBarChart2,
  FilePenLine,
  LayoutDashboard,
  Map,
  NotebookTabs,
  Settings,
  Smartphone,
  X,
} from 'lucide-react';
import type { AppTabId, ProjectMetadata } from '../types';

interface WorkspaceSidebarProps {
  project: ProjectMetadata;
  activeTab: AppTabId;
  setActiveTab: (tab: AppTabId) => void;
  language: 'ar' | 'en';
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  counts?: {
    openSnags?: number;
    pendingSync?: number;
    photos?: number;
    pendingIrs?: number;
  };
  customLabels?: Record<string, string>;
}

interface SidebarItem {
  id: AppTabId;
  labelAr: string;
  labelEn: string;
  icon: React.ReactNode;
  badge?: number;
}

interface SidebarGroup {
  id: string;
  labelAr: string;
  labelEn: string;
  items: SidebarItem[];
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  project,
  activeTab,
  setActiveTab,
  language,
  collapsed,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  counts = {},
  customLabels = {},
}) => {
  const isAr = language === 'ar';

  const navGroups: SidebarGroup[] = [
    {
      id: 'main',
      labelAr: 'الرئيسية',
      labelEn: 'Overview',
      items: [
        {
          id: 'dashboard',
          labelAr: 'لوحة التحكم',
          labelEn: 'Dashboard',
          icon: <LayoutDashboard className="size-[18px] shrink-0" />,
        },
        {
          id: 'mobile_field',
          labelAr: 'التسجيل الميداني',
          labelEn: 'Field Capture',
          icon: <Smartphone className="size-[18px] shrink-0" />,
          badge: counts.pendingSync,
        },
      ],
    },
    {
      id: 'quality',
      labelAr: 'الجودة والموقع',
      labelEn: 'Quality & Site',
      items: [
        {
          id: 'table',
          labelAr: 'سجل الملاحظات',
          labelEn: 'Snaglist',
          icon: <CheckSquare className="size-[18px] shrink-0" />,
          badge: counts.openSnags,
        },
        {
          id: 'plan',
          labelAr: 'المخططات',
          labelEn: 'Drawings',
          icon: <Map className="size-[18px] shrink-0" />,
        },
        {
          id: 'ir',
          labelAr: 'طلبات الفحص',
          labelEn: 'Inspections (IR)',
          icon: <ClipboardCheck className="size-[18px] shrink-0" />,
          badge: counts.pendingIrs,
        },
      ],
    },
    {
      id: 'docs',
      labelAr: 'التقارير والصور',
      labelEn: 'Reports & Media',
      items: [
        {
          id: 'reports',
          labelAr: 'التقارير الهندسية',
          labelEn: 'Engineering Reports',
          icon: <FileBarChart2 className="size-[18px] shrink-0" />,
        },
        {
          id: 'photo_reports',
          labelAr: 'التقارير المصورة',
          labelEn: 'Photo Reports',
          icon: <NotebookTabs className="size-[18px] shrink-0" />,
        },
        {
          id: 'gallery',
          labelAr: 'معرض الصور',
          labelEn: 'Photo Gallery',
          icon: <Camera className="size-[18px] shrink-0" />,
          badge: counts.photos,
        },
      ],
    },
    {
      id: 'planning',
      labelAr: 'التخطيط والمراسلات',
      labelEn: 'Schedule & Letters',
      items: [
        {
          id: 'planning',
          labelAr: 'الجدول الزمني',
          labelEn: 'Time Schedule',
          icon: <CalendarRange className="size-[18px] shrink-0" />,
        },
        {
          id: 'letters',
          labelAr: 'الخطابات الرسمية',
          labelEn: 'Official Letters',
          icon: <FilePenLine className="size-[18px] shrink-0" />,
        },
      ],
    },
  ];

  const renderNavButton = (
    item: SidebarItem,
    isRail: boolean,
    isMobileOverlay: boolean
  ) => {
    const isActive = activeTab === item.id;
    const overrideAr =
      item.id === 'table'
        ? customLabels.punchListTitle
        : item.id === 'mobile_field'
          ? customLabels.mobileAppName
          : undefined;
    const displayLabel = isAr ? overrideAr || item.labelAr : item.labelEn;
    return (
      <button
        key={item.id}
        type="button"
        title={isRail ? displayLabel : undefined}
        onClick={() => {
          setActiveTab(item.id);
          if (isMobileOverlay) onCloseMobileDrawer();
        }}
        className={`group relative flex h-9 w-full items-center gap-3 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isRail ? 'justify-center px-0' : 'px-2.5'
        } ${
          isActive
            ? 'bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)] font-semibold'
            : 'text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-accent)]/75 hover:text-[var(--sidebar-accent-foreground)]'
        }`}
      >
        {isActive && (
          <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-[var(--sidebar-primary)]" />
        )}
        <span
          className={
            isActive
              ? 'text-[var(--sidebar-primary)]'
              : 'text-[var(--sidebar-muted)] group-hover:text-[var(--sidebar-foreground)]'
          }
        >
          {item.icon}
        </span>
        {!isRail && (
          <span className="flex-1 truncate text-start">
            {displayLabel}
          </span>
        )}
        {!isRail && item.badge !== undefined && item.badge > 0 && (
          <span
            className={`font-code tabular-nums text-[11px] shrink-0 px-1.5 py-0.5 rounded ${
              isActive
                ? 'bg-[var(--sidebar-primary)]/20 text-[var(--sidebar-primary)] font-semibold'
                : 'text-[var(--sidebar-muted)]'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (isMobileOverlay: boolean) => {
    const isRail = !isMobileOverlay && collapsed;
    const isSettingsActive = activeTab === 'settings';

    return (
      <div className="flex flex-col h-full bg-[var(--sidebar)] text-[var(--sidebar-foreground)] border-e border-[var(--sidebar-border)] select-none">
        {/* Top Project Identity Lockup (Lovable Dark Slate Header) */}
        <div
          className={`flex h-16 items-center gap-3 border-b border-[var(--sidebar-border)] px-4 shrink-0 ${
            isRail ? 'justify-center px-0' : 'justify-between'
          }`}
        >
          <div className={`flex items-center gap-3 min-w-0 ${isRail ? 'justify-center' : ''}`}>
            <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-white p-0.5">
              {project.logoUrl ? (
                <img
                  src={project.logoUrl}
                  alt="GEM"
                  className="size-full object-contain"
                />
              ) : (
                <Building2 className="size-5 text-[var(--primary)]" />
              )}
            </div>
            {!isRail && (
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[var(--sidebar-accent-foreground)]">
                  GEM Site Manager
                </div>
                <div className="truncate text-[11px] text-[var(--sidebar-muted)]">
                  {isAr ? project.projectNameAr : project.projectNameEn}
                </div>
              </div>
            )}
          </div>

          {isMobileOverlay && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              className="p-1.5 rounded-md text-[var(--sidebar-muted)] hover:text-white hover:bg-[var(--sidebar-accent)]"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 4 Grouped Sections matching Lovable */}
        <nav className="flex-1 flex flex-col gap-5 overflow-y-auto px-3 py-4">
          {navGroups.map((group) => (
            <div key={group.id}>
              {!isRail && (
                <div className="mb-1.5 px-2 text-[11px] font-semibold tracking-wide text-[var(--sidebar-muted)]">
                  {isAr ? group.labelAr : group.labelEn}
                </div>
              )}
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => renderNavButton(item, isRail, isMobileOverlay))}
              </div>
            </div>
          ))}
        </nav>

        {/* Pinned Footer: Settings */}
        <div className="border-t border-[var(--sidebar-border)] p-3 space-y-1.5">
          <button
            type="button"
            title={isRail ? (isAr ? 'الإعدادات' : 'Settings') : undefined}
            onClick={() => {
              setActiveTab('settings');
              if (isMobileOverlay) onCloseMobileDrawer();
            }}
            className={`group relative flex h-9 w-full items-center gap-3 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRail ? 'justify-center px-0' : 'px-2.5'
            } ${
              isSettingsActive
                ? 'bg-[var(--sidebar-accent)] text-[var(--sidebar-accent-foreground)] font-semibold'
                : 'text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-accent)]/75 hover:text-[var(--sidebar-accent-foreground)]'
            }`}
          >
            {isSettingsActive && (
              <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-[var(--sidebar-primary)]" />
            )}
            <Settings
              className={`size-[18px] shrink-0 ${
                isSettingsActive
                  ? 'text-[var(--sidebar-primary)]'
                  : 'text-[var(--sidebar-muted)] group-hover:text-[var(--sidebar-foreground)]'
              }`}
            />
            {!isRail && (
              <span className="truncate">{isAr ? 'الإعدادات' : 'Settings'}</span>
            )}
          </button>

          {!isRail && (
            <div className="px-2.5 pt-0.5 text-[10px] font-code text-[var(--sidebar-muted)] truncate">
              {project.drawingNumber || 'GEM-PLZ'}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col transition-[width] duration-200 lg:flex z-30 no-print ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobileDrawer}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
