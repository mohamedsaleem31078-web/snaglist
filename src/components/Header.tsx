import React from 'react';
import {
  LayoutDashboard, Map, CheckSquare, Calendar, FileText, Settings,
  Camera, Sparkles, Undo2, Redo2, Sliders, Globe, Layers, ScrollText,
  Plus, Search, Trash2, History, FileCheck, MessageSquare, Smartphone, Cloud, CloudOff, RefreshCw
} from 'lucide-react';
import { AppTabId, ProjectMetadata, ToolbarConfig } from '../types';

interface HeaderProps {
  project: ProjectMetadata;
  activeTab: AppTabId;
  setActiveTab: (tab: AppTabId) => void;
  onOpenNewObservation: () => void;
  onOpenPrintModal: () => void;
  onOpenDownloadModal: () => void;
  onOpenAiDrawer: () => void;
  onOpenToolbarCustomizer: () => void;
  onOpenGlobalSearch: () => void;
  onOpenRecycleBin: () => void;
  onOpenAuditTrail: () => void;
  recycleBinCount?: number;
  whatsappPendingCount?: number;
  irPendingCount?: number;
  cloudUserEmail?: string | null;
  pendingSyncCount?: number;
  isSyncing?: boolean;
  onTriggerCloudSync?: () => void;
  onSignInGoogle?: () => void;
  toolbarConfig?: ToolbarConfig;
  language: 'ar' | 'en';
  onToggleLanguage: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  isSaved?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  onOpenNewObservation,
  onOpenAiDrawer,
  onOpenToolbarCustomizer,
  onOpenGlobalSearch,
  onOpenRecycleBin,
  onOpenAuditTrail,
  recycleBinCount = 0,
  whatsappPendingCount = 0,
  irPendingCount = 0,
  cloudUserEmail = null,
  pendingSyncCount = 0,
  isSyncing = false,
  onTriggerCloudSync,
  onSignInGoogle,
  toolbarConfig,
  language,
  onToggleLanguage,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  const isAr = language === 'ar';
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

  const navBtn = (id: AppTabId, icon: React.ReactNode, label: string, badgeCount?: number) => {
    const active = activeTab === id;
    return (
      <button
        key={id}
        onClick={() => setActiveTab(id)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold text-xs whitespace-nowrap transition-all shrink-0 ${
          active
            ? 'bg-amber-700/80 text-amber-100 border border-amber-500/50 shadow-inner'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
        }`}
      >
        {icon}
        <span>{label}</span>
        {badgeCount !== undefined && badgeCount > 0 && (
          <span className="px-1.5 py-0.2 bg-amber-500 text-slate-950 font-mono font-black text-[10px] rounded">
            {badgeCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm no-print">
      {/* 1. Official Letterhead Row */}
      <div className="px-4 sm:px-8 py-2.5 flex items-center justify-between border-b border-slate-200 bg-white" dir="ltr">
        <div className="flex items-center shrink-0">
          <img
            src="/assets/aistudio/gem_official_logo.jpg"
            alt="The Grand Egyptian Museum"
            className="h-10 sm:h-12 w-auto object-contain"
          />
        </div>

        <div className="text-center px-2">
          <h1 className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
            {isAr ? 'منظومة إدارة تنفيذ المتحف المصري الكبير' : 'GEM Construction Management'}
          </h1>
        </div>

        <div className="flex items-center shrink-0">
          <img
            src="/assets/aistudio/hill_ehaf_official_logo.jpg"
            alt="Hill International - EHAF Consulting Engineers"
            className="h-8 sm:h-10 w-auto object-contain"
          />
        </div>
      </div>

      {/* 2. Dark Navy Navigation Tab Bar & Action Strip */}
      <div className="bg-[#0f2237] px-3 sm:px-5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between text-xs select-none gap-1.5 py-1.5">
        <nav className="flex items-center gap-1 overflow-x-auto py-0.5 scrollbar-none">
          {navBtn('dashboard', <LayoutDashboard className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'لوحة التحكم' : 'Dashboard')}
          {navBtn('mobile_field', <Smartphone className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'الموبايل الميداني' : 'Mobile Field', pendingSyncCount)}
          {navBtn('plan', <Map className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'المخططات والمواقع' : 'Drawings')}
          {navBtn('table', <CheckSquare className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'سجل الملاحظات' : 'Punch List')}
          {navBtn('ir', <FileCheck className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'طلبات الفحص' : 'IR Requests', irPendingCount)}
          {navBtn('planning', <Calendar className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'البرنامج الزمني' : 'Schedule')}
          {navBtn('photo_studio', <FileText className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'التقرير المصور' : 'Photo Report')}
          {navBtn('gallery', <Camera className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'معرض الصور' : 'Gallery')}
          {navBtn('letters', <ScrollText className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'الخطابات الرسمية' : 'Letters')}
          {navBtn('whatsapp', <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />, isAr ? 'الواتساب' : 'WhatsApp', whatsappPendingCount)}
          {navBtn('reports', <Layers className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'التقارير' : 'Reports')}
          {navBtn('settings', <Settings className="w-3.5 h-3.5 text-amber-400" />, isAr ? 'الإعدادات' : 'Settings')}
        </nav>

        {/* Action Strip */}
        <div className="flex items-center justify-end gap-1.5 shrink-0 py-0.5 border-t xl:border-t-0 border-slate-800/80">
          {cloudUserEmail ? (
            <button
              onClick={onTriggerCloudSync}
              disabled={isSyncing}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold text-xs shadow-xs transition-colors shrink-0"
              title={cloudUserEmail}
            >
              {isSyncing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isAr ? 'مزامنة الموبايل' : 'Mobile Sync'}</span>
              {pendingSyncCount > 0 && (
                <span className="px-1 bg-amber-400 text-slate-950 font-mono text-[10px] rounded font-black">
                  {pendingSyncCount}
                </span>
              )}
            </button>
          ) : (
            <button
              onClick={onSignInGoogle}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs transition-colors shrink-0"
              title={isAr ? 'تسجيل الدخول للمزامنة السحابية بين الموبايل والكمبيوتر' : 'Sign In to Cloud Sync'}
            >
              <CloudOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isAr ? 'ربط السحابة' : 'Cloud Sync'}</span>
            </button>
          )}

          {safeToolbar.showNewSnag && (
            <button
              onClick={onOpenNewObservation}
              className="px-2.5 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1 shadow-xs transition-colors shrink-0"
              title={isAr ? 'إضافة ملاحظة هندسية جديدة' : 'Add New Observation'}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'ملاحظة جديدة' : 'New Issue'}</span>
            </button>
          )}

          {/* Global Search (Ctrl+K) */}
          <button
            onClick={onOpenGlobalSearch}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition-colors shrink-0"
            title={isAr ? 'بحث شامل في كل الأقسام (Ctrl+K)' : 'Global Search (Ctrl+K)'}
          >
            <Search className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{isAr ? 'بحث' : 'Search'}</span>
          </button>

          {/* Recycle Bin */}
          <button
            onClick={onOpenRecycleBin}
            className="relative p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors shrink-0"
            title={isAr ? 'سلة المحذوفات واستعادة السجلات' : 'Recycle Bin'}
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            {recycleBinCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 px-1 min-w-[16px] h-4 bg-rose-600 text-white text-[9px] font-mono font-bold rounded flex items-center justify-center">
                {recycleBinCount}
              </span>
            )}
          </button>

          {/* Audit Trail */}
          <button
            onClick={onOpenAuditTrail}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors shrink-0"
            title={isAr ? 'سجل التدقيق والعمليات' : 'Audit Trail'}
          >
            <History className="w-3.5 h-3.5 text-sky-400" />
          </button>

          {/* Universal Undo / Redo */}
          {safeToolbar.showUndo && (
            <div className="flex items-center bg-slate-900/90 rounded-lg p-0.5 border border-slate-700/80 shrink-0">
              <button
                onClick={onUndo}
                disabled={!canUndo}
                className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 rounded hover:bg-slate-800 transition-colors"
                title={isAr ? 'تراجع (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onRedo}
                disabled={!canRedo}
                className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 rounded hover:bg-slate-800 transition-colors"
                title={isAr ? 'إعادة (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* AI Assistant */}
          {safeToolbar.showAiAssistant && (
            <button
              onClick={onOpenAiDrawer}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-colors shrink-0"
              title={isAr ? 'المساعد الهندسي الذكي' : 'Engineering AI Assistant'}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>AI</span>
            </button>
          )}

          {/* Language Switcher */}
          <button
            onClick={onToggleLanguage}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs transition-colors shrink-0"
            title={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
          >
            <Globe className="w-3.5 h-3.5 text-amber-400" />
            <span>{isAr ? 'EN' : 'عربي'}</span>
          </button>

          {/* Toolbar Customizer */}
          <button
            onClick={onOpenToolbarCustomizer}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors shrink-0"
            title={isAr ? 'تخصيص الأزرار' : 'Customize Toolbar'}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

