import React, { useState, useEffect } from 'react';
import {
  Settings, Save, Download, Upload, RotateCcw,
  Trash2, Plus, Check, Layers, MapPin, HardHat,
  Building2, Database, RefreshCw, Palette, Type as TypeIcon,
  Gauge, Cpu, HardDrive,
  FileArchive, ShieldCheck, Smartphone, Cloud, Copy,
  Columns, Sliders, Printer, Shapes, Users, UserPlus, KeyRound, Shield, X,
  Languages, Image as ImageIcon, Loader2, Bell
} from 'lucide-react';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import type { User } from 'firebase/auth';
import {
  AuditLogEntry, ColumnVisibility, DailyPhoto, Discipline,
  MobileTargetModule, Observation, PlanningActivity, ProjectMetadata,
  RecycleBinEntry, SystemSettings, PinShapeType, TeamWorkspaceRole, IRMaster, IRTemplate, WhatsAppPendingItem
} from '../types';
import {
  DEFAULT_SUB_DISCIPLINES,
  INITIAL_DISCIPLINES,
  INITIAL_OBSERVATIONS,
  INITIAL_PLANNING_ACTIVITIES,
  INITIAL_PROJECT,
} from '../data/initialData';
import { exportToJSON } from '../utils/helpers';
import { compressImage } from '../utils/imageCompressor';
import {
  createAutoSnapshot,
  exportCompleteZipBackup,
  listAutoSnapshots,
  parseBackupFile,
  restoreAutoSnapshot,
  type AutoSnapshotMeta,
} from '../utils/backupManager';
import { exportOfflineSyncPackage } from '../utils/offlineSyncPackage';
import {
  createTeamWorkspace,
  joinTeamWorkspace,
  listTeamMembers,
  removeTeamMember,
  updateTeamMemberRole,
  syncTeamObservations,
  type TeamMemberRecord,
} from '../utils/cloudSync';
import {
  calculateStorageFootprintKB,
  getPreV6RollbackSnapshot,
  listDailyBackupSnapshots,
  restoreDailyBackupSnapshot,
  type DailyBackupSnapshotMeta,
  MigrationStatus,
} from '../utils/storageEngine';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../services/notificationService';
import { usePWAInstall } from '../hooks/usePWAInstall';

type SettingsSectionId =
  | 'appearance'
  | 'mobile_sync'
  | 'project'
  | 'disciplines'
  | 'lists'
  | 'validation_columns'
  | 'cad_print'
  | 'backup';

interface SettingsViewProps {
  project: ProjectMetadata;
  onUpdateProject: (proj: ProjectMetadata) => void;
  disciplines: Discipline[];
  onAddDiscipline: (d: Discipline) => void;
  onDeleteDiscipline: (id: string) => void;
  observations: Observation[];
  planningActivities?: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  irMasters?: IRMaster[];
  irTemplates?: IRTemplate[];
  whatsappQueue?: WhatsAppPendingItem[];
  recycleBin: RecycleBinEntry[];
  auditLogs: AuditLogEntry[];
  migrationStatus?: MigrationStatus | null;
  onRestoreAllData: (data: any, opts?: { skipSafetySnapshot?: boolean }) => void;
  systemSettings: SystemSettings;
  onUpdateSystemSettings: (s: SystemSettings) => void;
  onBatchTranslateProject?: (targetLang: 'ar' | 'en') => Promise<{ updatedCount: number } | void>;
  onLogAudit?: (action: AuditLogEntry['action'], targetLabel: string, details?: string) => void;
  onBack?: () => void;
  onOpenDownloadModal?: () => void;
  cloudUser?: User | null;
  cloudUserEmail?: string | null;
  pendingSyncCount?: number;
  isSyncing?: boolean;
  onSignInGoogle?: () => Promise<void>;
  onSignOutGoogle?: () => Promise<void>;
  onTriggerSync?: (pushAll?: boolean) => Promise<void>;
  onSyncWorkspaceNow?: (direction: 'push' | 'pull') => Promise<void>;
  onMergeOfflineSync?: (file: File) => Promise<{ addedObservations: number; updatedObservations: number; addedPhotos: number }>;
  onTeamMergedObservations?: (merged: Observation[]) => void;
  onLoadSample50?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  project,
  onUpdateProject,
  disciplines,
  onAddDiscipline,
  onDeleteDiscipline,
  observations,
  planningActivities = [],
  dailyPhotos,
  irMasters = [],
  irTemplates = [],
  whatsappQueue = [],
  recycleBin,
  auditLogs,
  migrationStatus,
  onRestoreAllData,
  systemSettings,
  onUpdateSystemSettings,
  onBatchTranslateProject,
  onLogAudit,
  onBack,
  onOpenDownloadModal,
  cloudUser = null,
  cloudUserEmail = null,
  pendingSyncCount = 0,
  isSyncing = false,
  onSignInGoogle,
  onSignOutGoogle,
  onTriggerSync,
  onSyncWorkspaceNow,
  onMergeOfflineSync,
  onTeamMergedObservations,
  onLoadSample50,
}) => {
  const isAr = systemSettings.language === 'ar';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('appearance');
  const [copiedMobileUrl, setCopiedMobileUrl] = useState(false);

  const [projForm, setProjForm] = useState<ProjectMetadata>(project);
  const [savedNotice, setSavedNotice] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [batchTranslatingLang, setBatchTranslatingLang] = useState<'ar' | 'en' | null>(null);

  const [teamWsNameInput, setTeamWsNameInput] = useState('فريق موقع المتحف المصري الكبير');
  const [teamJoinIdInput, setTeamJoinIdInput] = useState('');
  const [teamJoinCodeInput, setTeamJoinCodeInput] = useState('');
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [isTeamBusy, setIsTeamBusy] = useState(false);

  const [newDiscNameAr, setNewDiscNameAr] = useState('');
  const [newDiscNameEn, setNewDiscNameEn] = useState('');
  const [newDiscCode, setNewDiscCode] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('#ea580c');

  const [selectedSubDiscParent, setSelectedSubDiscParent] = useState<string>(disciplines[0]?.id || 'arch');
  const [newSubDiscInput, setNewSubDiscInput] = useState('');

  const [newLocation, setNewLocation] = useState('');
  const [newContractor, setNewContractor] = useState('');

  const [isStressTesting, setIsStressTesting] = useState(false);
  const [stressTestResult, setStressTestResult] = useState<string | null>(null);
  const [storageStats, setStorageStats] = useState({ usedKb: 0, photoCount: 0 });
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'rollback' | 'reset_demo' | null>(null);
  const [dailySnapshots, setDailySnapshots] = useState<DailyBackupSnapshotMeta[]>([]);
  const [autoSnapshots, setAutoSnapshots] = useState<AutoSnapshotMeta[]>([]);
  const [confirmAutoSnapId, setConfirmAutoSnapId] = useState<string | null>(null);
  const [isAutoSnapBusy, setIsAutoSnapBusy] = useState(false);
  const [notifPerm, setNotifPerm] = useState(() => getBrowserNotificationPermission());

  const mobileCfg = systemSettings.mobileConfig || {
    defaultModule: 'snaglist' as MobileTargetModule,
    autoClassifyVoice: true,
    requireMapPinForSnag: true,
    defaultZoom: 1,
    showDrawToolsOnMobile: true,
    batchManualSyncOnly: false,
    autoSyncOnOnline: true,
  };

  useEffect(() => {
    setProjForm(project);
  }, [project]);

  useEffect(() => {
    if (activeSection === 'backup') {
      void listDailyBackupSnapshots().then(setDailySnapshots);
      void listAutoSnapshots().then(setAutoSnapshots);
    }
  }, [activeSection]);

  useEffect(() => {
    let active = true;
    const totalPhotos =
      observations.reduce((acc, o) => acc + (o.photos?.length || 0), 0) + dailyPhotos.length;

    calculateStorageFootprintKB().then((res) => {
      if (active) {
        setStorageStats({
          usedKb: res.totalKB,
          photoCount: totalPhotos,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [observations, dailyPhotos, irMasters, whatsappQueue]);

  const handleRunStressTest = () => {
    setIsStressTesting(true);
    setStressTestResult(null);
    const t0 = performance.now();
    const serializedLen = JSON.stringify({ observations, planningActivities, irMasters }).length;
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

    setTimeout(() => {
      setIsStressTesting(false);
      setStressTestResult(
        isAr
          ? `نتيجة الفحص الفعلي: تم التحقق من (${Math.round(serializedLen / 1024)} KB) في ${elapsedMs}ms عبر ${migrationStatus?.engine === 'indexeddb' ? 'IndexedDB' : 'LocalStorage'}. (${observations.length} ملاحظة، ${irMasters.length} طلب فحص، ${dailyPhotos.length} صورة).`
          : `Verified ${Math.round(serializedLen / 1024)} KB payload in ${elapsedMs}ms (${observations.length} snags, ${irMasters.length} IRs, ${dailyPhotos.length} photos).`
      );
    }, 300);
  };

  const handleSaveProjectInfo = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProject(projForm);
    onLogAudit?.('update', projForm.projectNameAr, 'Updated project metadata');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleAddCustomDiscipline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDiscNameAr.trim() || !newDiscCode.trim()) return;
    const cleanCode = newDiscCode.toUpperCase().trim().replace(/[^A-Z0-9]/g, '');
    const newD: Discipline = {
      id: `disc-${cleanCode.toLowerCase()}-${Date.now()}`,
      code: cleanCode,
      nameAr: newDiscNameAr.trim(),
      nameEn: newDiscNameEn.trim() || cleanCode,
      color: newDiscColor,
      bgLight: `${newDiscColor}20`,
      border: newDiscColor,
      icon: 'Layers',
      currentSequence: 0,
    };
    onAddDiscipline(newD);
    onLogAudit?.('create', `${newD.code} - ${newD.nameAr}`, 'Added discipline');
    setNewDiscNameAr('');
    setNewDiscNameEn('');
    setNewDiscCode('');
  };

  const subDiscMap = systemSettings.customSubDisciplines || DEFAULT_SUB_DISCIPLINES;
  const activeSubList = subDiscMap[selectedSubDiscParent] || DEFAULT_SUB_DISCIPLINES[selectedSubDiscParent] || [];

  const handleAddSubDiscipline = () => {
    const val = newSubDiscInput.trim();
    if (!val) return;
    if (!activeSubList.includes(val)) {
      onUpdateSystemSettings({
        ...systemSettings,
        customSubDisciplines: {
          ...subDiscMap,
          [selectedSubDiscParent]: [...activeSubList, val],
        },
      });
    }
    setNewSubDiscInput('');
  };

  const handleRemoveSubDiscipline = (val: string) => {
    onUpdateSystemSettings({
      ...systemSettings,
      customSubDisciplines: {
        ...subDiscMap,
        [selectedSubDiscParent]: activeSubList.filter((x) => x !== val),
      },
    });
  };

  const handleTriggerBatchTranslate = async (targetLang: 'ar' | 'en') => {
    if (!onBatchTranslateProject) return;
    setBatchTranslatingLang(targetLang);
    try {
      await onBatchTranslateProject(targetLang);
      setSettingsNotice({
        type: 'success',
        msg:
          targetLang === 'en'
            ? isAr
              ? 'تمت ترجمة جميع الملاحظات والصور والواجهة إلى الإنجليزية الاستشارية'
              : 'Translated entire project into Consultant English'
            : isAr
            ? 'تمت ترجمة جميع الملاحظات والصور والواجهة إلى العربية الهندسية'
            : 'Translated entire project into Consultant Arabic',
      });
    } catch {
      setSettingsNotice({
        type: 'error',
        msg: isAr ? 'تعذر إكمال الترجمة الشاملة — تحقق من الاتصال بالإنترنت' : 'Batch translation failed',
      });
    } finally {
      setBatchTranslatingLang(null);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImage(file, 480, 0.9);
      const updated = { ...projForm, logoUrl: compressed };
      setProjForm(updated);
      onUpdateProject(updated);
      onLogAudit?.('update', 'Project Logo', 'Uploaded custom project logo');
      setSettingsNotice({
        type: 'success',
        msg: isAr ? 'تم تحديث شعار المشروع واعتماده في التقارير والطباعة' : 'Custom project logo updated across UI & exports',
      });
    } catch {
      setSettingsNotice({
        type: 'error',
        msg: isAr ? 'تعذر قراءة ملف الشعار' : 'Failed to load logo image',
      });
    }
  };

  const handleResetLogo = () => {
    const updated = { ...projForm, logoUrl: '/assets/aistudio/gem_official_logo.jpg' };
    setProjForm(updated);
    onUpdateProject(updated);
    onLogAudit?.('update', 'Project Logo', 'Reset to default GEM logo');
    setSettingsNotice({
      type: 'success',
      msg: isAr ? 'تمت استعادة شعار المتحف المصري الكبير الافتراضي' : 'Restored default GEM Official Logo',
    });
  };

  const handleAddLocation = () => {
    if (!newLocation.trim()) return;
    if (!systemSettings.customLocations.includes(newLocation.trim())) {
      onUpdateSystemSettings({
        ...systemSettings,
        customLocations: [...systemSettings.customLocations, newLocation.trim()],
      });
    }
    setNewLocation('');
  };

  const handleRemoveLocation = (loc: string) => {
    onUpdateSystemSettings({
      ...systemSettings,
      customLocations: systemSettings.customLocations.filter((l) => l !== loc),
    });
  };

  const handleAddContractor = () => {
    if (!newContractor.trim()) return;
    if (!systemSettings.customContractors.includes(newContractor.trim())) {
      onUpdateSystemSettings({
        ...systemSettings,
        customContractors: [...systemSettings.customContractors, newContractor.trim()],
      });
    }
    setNewContractor('');
  };

  const handleRemoveContractor = (c: string) => {
    onUpdateSystemSettings({
      ...systemSettings,
      customContractors: systemSettings.customContractors.filter((x) => x !== c),
    });
  };

  const handleExportFullZipPackage = async () => {
    setIsExportingZip(true);
    try {
      const res = await exportCompleteZipBackup({
        project: projForm,
        disciplines,
        observations,
        planningActivities,
        dailyPhotos,
        irMasters,
        irTemplates,
        whatsappQueue,
        recycleBin,
        auditLogs,
        systemSettings,
      });
      onLogAudit?.('export', res.filename, `Full ZIP Backup (${res.sizeKB} KB)`);
    } catch {
      setSettingsNotice({ type: 'error', msg: isAr ? 'حدث خطأ أثناء إنشاء النسخة الاحتياطية المضغوطة' : 'Failed to create ZIP backup' });
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportFullPortablePackage = () => {
    const pkg = {
      version: '6.0-portable',
      exportDate: new Date().toISOString(),
      project: projForm,
      disciplines,
      observations,
      planningActivities,
      dailyPhotos,
      irMasters,
      irTemplates,
      whatsappQueue,
      recycleBin,
      auditLogs,
      systemSettings,
    };
    exportToJSON(pkg, `GEM-Portable-Database-${new Date().toISOString().slice(0, 10)}.gemdata`);
    onLogAudit?.('export', 'GEM-Portable-Database.gemdata', 'Exported full JSON database');
  };

  const handleImportPortablePackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await parseBackupFile(file);
      onRestoreAllData(data);
      onLogAudit?.('import', file.name, 'Restored complete database backup');
      setSettingsNotice({
        type: 'success',
        msg: isAr
          ? 'تم استيراد النسخة الاحتياطية بالكامل وتحديث الملاحظات وطلبات الفحص والصور بنجاح!'
          : 'Backup successfully restored across all modules!',
      });
    } catch {
      setSettingsNotice({ type: 'error', msg: isAr ? 'الملف غير صالح أو تالف' : 'Invalid or corrupted backup file' });
    }
    e.target.value = '';
  };

  const executeRollbackPreV6 = async () => {
    setConfirmAction(null);
    const snap = await getPreV6RollbackSnapshot();
    if (!snap) {
      setSettingsNotice({ type: 'error', msg: isAr ? 'لا توجد نقطة استرجاع قديمة محفوظة' : 'No pre-V6 rollback snapshot available' });
      return;
    }
    onRestoreAllData({
      project: snap.gem_project_metadata_v2,
      disciplines: snap.gem_disciplines_v2,
      observations: snap.gem_observations_v2,
      planningActivities: snap.gem_planning_activities_v2,
      dailyPhotos: snap.gem_daily_photos_v2,
      systemSettings: snap.gem_system_settings_v2,
    });
    onLogAudit?.('restore', 'Pre-V6 Snapshot', 'Rolled back to pre-V6 migration snapshot');
    setSettingsNotice({ type: 'success', msg: isAr ? 'تم استرجاع اللقطة السابقة بنجاح' : 'Rolled back snapshot' });
  };

  const executeResetToDemo = () => {
    setConfirmAction(null);
    onRestoreAllData({
      project: INITIAL_PROJECT,
      disciplines: INITIAL_DISCIPLINES,
      observations: INITIAL_OBSERVATIONS,
      planningActivities: INITIAL_PLANNING_ACTIVITIES,
    });
    setProjForm(INITIAL_PROJECT);
    onLogAudit?.('restore', 'GEM Default Demo', 'Reset database to demo defaults');
    setSettingsNotice({ type: 'success', msg: isAr ? 'تم استعادة البيانات الافتراضية' : 'Demo data restored' });
  };

  const navItems: Array<{ id: SettingsSectionId; labelAr: string; labelEn: string; icon: React.ReactNode; descAr: string }> = [
    {
      id: 'appearance',
      labelAr: 'المظهر والخطوط والتسميات',
      labelEn: 'Theme, Fonts & Labels',
      icon: <Palette className="w-4 h-4" />,
      descAr: 'الألوان، الوضع الداكن، الخط العربي، الحجم',
    },
    {
      id: 'mobile_sync',
      labelAr: 'تطبيق الموبايل والمزامنة',
      labelEn: 'Mobile App & Sync',
      icon: <Smartphone className="w-4 h-4" />,
      descAr: 'سلوك الموبايل، المزامنة اليدوية، PWA',
    },
    {
      id: 'project',
      labelAr: 'بيانات المشروع والمخطط',
      labelEn: 'Project & Drawing Info',
      icon: <Building2 className="w-4 h-4" />,
      descAr: 'اسم المشروع، الاستشاري، رقم اللوحة',
    },
    {
      id: 'disciplines',
      labelAr: 'البنود والبنود الفرعية',
      labelEn: 'Disciplines & Sub-Items',
      icon: <Layers className="w-4 h-4" />,
      descAr: 'التخصصات، رخام، ستانلس، زلط، نخيل',
    },
    {
      id: 'lists',
      labelAr: 'المناطق والمقاولين والدبابيس',
      labelEn: 'Zones, Contractors & Pins',
      icon: <MapPin className="w-4 h-4" />,
      descAr: 'دليل المواقع، المقاولين، شكل الدبابيس',
    },
    {
      id: 'validation_columns',
      labelAr: 'الأعمدة وقواعد منع التكرار',
      labelEn: 'Columns & Validation Rules',
      icon: <Columns className="w-4 h-4" />,
      descAr: 'فحص التكرار، الإلزام بالحقول، أعمدة السجل',
    },
    {
      id: 'cad_print',
      labelAr: 'إعدادات المخطط والطباعة',
      labelEn: 'CAD & Print Studio Defaults',
      icon: <Printer className="w-4 h-4" />,
      descAr: 'الشفافية، الألوان، المقاس، ملاءمة العرض',
    },
    {
      id: 'backup',
      labelAr: 'النسخ الاحتياطي والقاعدة',
      labelEn: 'Backups & Database',
      icon: <Database className="w-4 h-4" />,
      descAr: 'فحص القاعدة، تصدير ZIP / JSON، استعادة',
    },
  ];

  const toggleColumn = (key: keyof ColumnVisibility) => {
    onUpdateSystemSettings({
      ...systemSettings,
      columnVisibility: {
        ...systemSettings.columnVisibility,
        [key]: !(systemSettings.columnVisibility[key] ?? true),
      },
    });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <WorkspaceSubBar
        title={isAr ? 'مركز الإعدادات والتحكم' : 'Control & Settings'}
        meta={isAr ? 'المظهر، المزامنة، البنود، ومعايير المشروع' : 'Theme, Sync, Trades & Project Standards'}
        onBack={onBack}
        language={systemSettings.language}
        endControls={
          savedNotice ? (
            <div className="h-7 px-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isAr ? 'تم حفظ التعديلات' : 'Saved'}</span>
            </div>
          ) : undefined
        }
      />

      {settingsNotice && (
        <div
          className={`px-4 py-2 border-b text-xs font-medium flex items-center justify-between gap-2 ${
            settingsNotice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <span>{settingsNotice.msg}</span>
          <button type="button" onClick={() => setSettingsNotice(null)} className="underline text-[11px]">
            {isAr ? 'إغلاق' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* Edge-to-Edge Linear-Style Split Settings Layout */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Vertical Category Rail */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-e border-[var(--border)] bg-[var(--surface)] overflow-x-auto lg:overflow-y-auto p-2 flex lg:flex-col gap-1">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`shrink-0 lg:w-full px-3 py-2 rounded-md flex items-start gap-2.5 transition-colors ${
                  isAr ? 'text-right' : 'text-left'
                } ${
                  active
                    ? 'bg-[var(--primary-soft)] text-[var(--primary)] lg:border-s-2 lg:border-[var(--primary)]'
                    : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <span className={`mt-0.5 shrink-0 ${active ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)]'}`}>
                  {item.icon}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-xs truncate">{isAr ? item.labelAr : item.labelEn}</div>
                  <div className={`hidden lg:block text-[10px] truncate mt-0.5 ${active ? 'text-[var(--primary)]/80' : 'text-[var(--muted-foreground)]'}`}>
                    {item.descAr}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Scrollable Config Canvas */}
        <section className="flex-1 overflow-y-auto bg-[var(--background)] p-4 sm:p-6 lg:p-8">
          <div className="max-w-3xl mx-auto space-y-5">
          {/* SECTION 1: APPEARANCE, THEMES, FONTS & CUSTOM LABELS */}
          {activeSection === 'appearance' && (
            <div className="card-surface p-5 space-y-6">
              <div className="border-b border-[var(--border)] pb-3">
                <h3 className="font-semibold text-sm text-[var(--foreground)] flex items-center gap-2">
                  <Palette className="w-4 h-4 gem-accent-text" />
                  <span>{isAr ? 'تخصيص الثيمات والألوان والخطوط واللغة' : 'Themes, Accent Colors, Typography & Labels'}</span>
                </h3>
              </div>

              {/* Theme Picker */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--muted-foreground)]">
                  {isAr ? 'الوضع العام للواجهة (Theme):' : 'Application Theme:'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {[
                    { id: 'light' as const, title: isAr ? 'الحجر الجيري الدافئ (الافتراضي)' : 'Warm Limestone', swatch: 'bg-[#F8F7F4] border-[#E5E1D8] text-[#2A303B]' },
                    { id: 'slate_navy' as const, title: isAr ? 'الأردوازي الهندسي' : 'Slate Navy', swatch: 'bg-[#ECEAE3] border-[#D5D0C5] text-[#2A303B]' },
                    { id: 'dark' as const, title: isAr ? 'الوضع الداكن (Obsidian)' : 'Obsidian Dark', swatch: 'bg-[#0F1218] border-[#262D3B] text-[#E6E9EF]' },
                  ].map((th) => {
                    const active = (systemSettings.theme || 'light') === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => onUpdateSystemSettings({ ...systemSettings, theme: th.id })}
                        className={`p-3 rounded-md border font-semibold flex items-center justify-between transition-all ${th.swatch} ${
                          active ? 'ring-2 ring-[var(--primary)] border-[var(--primary)]' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <span>{th.title}</span>
                        {active && <Check className="w-4 h-4 gem-accent-text" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Colors + Font Family + Size */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="space-y-2">
                  <label className="block font-semibold text-[var(--muted-foreground)]">
                    {isAr ? 'اللون الرئيسي للأزرار:' : 'Primary Accent Color:'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'amber' as const, hex: '#D66926', label: isAr ? 'عنبري هندسي' : 'Amber' },
                      { id: 'indigo' as const, hex: '#2563EB', label: isAr ? 'كوبالت' : 'Cobalt' },
                      { id: 'emerald' as const, hex: '#059669', label: isAr ? 'زمردي' : 'Emerald' },
                      { id: 'crimson' as const, hex: '#be123c', label: isAr ? 'عنابي' : 'Crimson' },
                    ].map((ac) => {
                      const active = (systemSettings.accentColor || 'amber') === ac.id;
                      return (
                        <button
                          key={ac.id}
                          type="button"
                          onClick={() => onUpdateSystemSettings({ ...systemSettings, accentColor: ac.id })}
                          className={`flex-1 py-2 px-1.5 rounded-md border font-semibold text-white flex items-center justify-center gap-1 text-[11px] ${
                            active ? 'ring-2 ring-offset-2 ring-[var(--primary)] dark:ring-offset-[#161B24]' : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: ac.hex }}
                        >
                          {active && <Check className="w-3 h-3" />}
                          <span>{ac.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <TypeIcon className="w-3.5 h-3.5" />
                    <span>{isAr ? 'الخط العربي الأساسي:' : 'Arabic Font Family:'}</span>
                  </label>
                  <select
                    value={systemSettings.fontFamily || 'ibm'}
                    onChange={(e) =>
                      onUpdateSystemSettings({
                        ...systemSettings,
                        fontFamily: e.target.value as SystemSettings['fontFamily'],
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium text-slate-900 dark:text-white"
                  >
                    <option value="ibm">IBM Plex Sans Arabic (القياسي العالمي)</option>
                    <option value="cairo">Cairo (الهندسي)</option>
                    <option value="tajawal">Tajawal (ناعم واضح)</option>
                    <option value="almarai">Almarai (مكثف للجداول)</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block font-semibold text-slate-600 dark:text-slate-300">
                    {isAr ? 'حجم الخط العام:' : 'Global Font Scale:'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'sm' as const, label: isAr ? 'مضغوط' : 'Small' },
                      { id: 'md' as const, label: isAr ? 'قياسي' : 'Normal' },
                      { id: 'lg' as const, label: isAr ? 'مكبر' : 'Large' },
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => onUpdateSystemSettings({ ...systemSettings, fontSizeScale: sc.id })}
                        className={`py-2 rounded-md border font-semibold ${
                          (systemSettings.fontSizeScale || 'md') === sc.id
                            ? 'gem-accent-bg text-white border-transparent'
                            : 'bg-[var(--muted)]/50 text-[var(--foreground)] border-[var(--border)]'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Language & User Name & Custom Labels */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--border)] text-xs">
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1.5 font-semibold">
                    {isAr ? 'لغة واجهة البرنامج:' : 'Interface Language:'}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSystemSettings({ ...systemSettings, language: 'ar' })}
                      className={`flex-1 py-2 px-3 rounded-md font-semibold border transition-colors ${
                        systemSettings.language === 'ar'
                          ? 'gem-accent-bg text-white border-transparent'
                          : 'bg-[var(--muted)]/50 text-[var(--foreground)] border-[var(--border)]'
                      }`}
                    >
                      العربية
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSystemSettings({ ...systemSettings, language: 'en' })}
                      className={`flex-1 py-2 px-3 rounded-md font-semibold border transition-colors ${
                        systemSettings.language === 'en'
                          ? 'gem-accent-bg text-white border-transparent'
                          : 'bg-[var(--muted)]/50 text-[var(--foreground)] border-[var(--border)]'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1.5 font-semibold">
                    {isAr ? 'اسم المهندس / المسؤول (للتقارير وسجل التدقيق):' : 'Consultant / Engineer Name:'}
                  </label>
                  <input
                    type="text"
                    value={systemSettings.userName || 'Lead Consultant Engineer'}
                    onChange={(e) => onUpdateSystemSettings({ ...systemSettings, userName: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1.5 font-semibold">
                    {isAr ? 'عنوان سجل الملاحظات (قابل للتعديل):' : 'Custom Punch List Heading:'}
                  </label>
                  <input
                    type="text"
                    value={systemSettings.customLabels?.punchListTitle || 'سجل وحصر الملاحظات الهندسية'}
                    onChange={(e) =>
                      onUpdateSystemSettings({
                        ...systemSettings,
                        customLabels: { ...(systemSettings.customLabels || {}), punchListTitle: e.target.value },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1.5 font-semibold">
                    {isAr ? 'اسم تطبيق الموبايل الميداني:' : 'Mobile Field App Header Title:'}
                  </label>
                  <input
                    type="text"
                    value={systemSettings.customLabels?.mobileAppName || 'تطبيق الموقع — GEM'}
                    onChange={(e) =>
                      onUpdateSystemSettings({
                        ...systemSettings,
                        customLabels: { ...(systemSettings.customLabels || {}), mobileAppName: e.target.value },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {onBatchTranslateProject && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Languages className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{isAr ? 'ترجمة شاملة لكامل بيانات المشروع (AR ⇄ EN)' : 'Batch Full-Project AI Translation (AR ⇄ EN)'}</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isAr
                          ? 'تحويل جميع عناوين وأوصاف الملاحظات وتعليقات الصور دفعة واحدة إلى صياغة استشارية عربية أو إنجليزية.'
                          : 'Convert all snag titles, descriptions, sub-trades, and photo captions into formal Consultant English or Arabic.'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <button
                      type="button"
                      disabled={batchTranslatingLang !== null}
                      onClick={() => void handleTriggerBatchTranslate('en')}
                      className="btn-press min-h-[40px] px-4 py-2 rounded-md gem-accent-bg disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      {batchTranslatingLang === 'en' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
                      <span>{isAr ? 'ترجمة كافة السجلات إلى الإنجليزية (EN)' : 'Translate All to English (EN)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={batchTranslatingLang !== null}
                      onClick={() => void handleTriggerBatchTranslate('ar')}
                      className="btn-press min-h-[40px] px-4 py-2 rounded-md bg-[var(--sidebar)] hover:opacity-90 disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      {batchTranslatingLang === 'ar' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
                      <span>{isAr ? 'ترجمة كافة السجلات إلى العربية (AR)' : 'Translate All to Arabic (AR)'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: MOBILE APP BEHAVIOR & CLOUD SYNC */}
          {activeSection === 'mobile_sync' && (
            <div className="space-y-4">
              <div className="card-surface p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-md gem-accent-bg text-white flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                        {isAr ? 'تطبيق الموبايل الميداني والمزامنة السحابية' : 'Mobile Field App & Cloud Sync'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isAr
                          ? 'تسجيل 50-100+ ملاحظة محلياً بسرعة فائقة ثم المزامنة دفعة واحدة عند توفر الإنترنت.'
                          : 'Capture 50-100+ items offline instantaneously and push in a single batch sync.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {cloudUserEmail ? (
                      <>
                        <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-1.5">
                          <Cloud className="w-3.5 h-3.5" />
                          <span>{cloudUserEmail}</span>
                        </span>
                        {onTriggerSync && (
                          <button
                            type="button"
                            onClick={() => void onTriggerSync(true)}
                            disabled={isSyncing}
                            className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-1.5"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                            <span>{isAr ? `مزامنة الآن (${pendingSyncCount})` : `Sync Now (${pendingSyncCount})`}</span>
                          </button>
                        )}
                        {onSignOutGoogle && (
                          <button
                            type="button"
                            onClick={() => void onSignOutGoogle()}
                            className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium"
                          >
                            {isAr ? 'خروج' : 'Sign Out'}
                          </button>
                        )}
                      </>
                    ) : (
                      onSignInGoogle && (
                        <button
                          type="button"
                          onClick={() => void onSignInGoogle()}
                          className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs"
                        >
                          {isAr ? 'تسجيل الدخول بجوجل للمزامنة' : 'Sign In with Google'}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?mode=mobile`;
                      void navigator.clipboard.writeText(url);
                      setCopiedMobileUrl(true);
                      setTimeout(() => setCopiedMobileUrl(false), 2500);
                    }}
                    className={`p-3 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <Copy className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white block">
                        {copiedMobileUrl
                          ? isAr ? 'تم نسخ رابط الموبايل المباشر!' : 'Copied Mobile URL!'
                          : isAr ? 'نسخ رابط وضع الموبايل الميداني' : 'Copy Mobile Field Link'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-code">/?mode=mobile</span>
                    </div>
                  </button>

                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className={`p-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                    >
                      <Smartphone className="w-5 h-5 text-white shrink-0" />
                      <div>
                        <span className="font-semibold text-white block">{isAr ? 'تثبيت كتطبيق دائم (PWA)' : 'Install as App (PWA)'}</span>
                        <span className="text-[11px] text-emerald-100">{isAr ? 'أيقونة دائمة ويعمل أوفلاين' : 'Home screen icon + offline mode'}</span>
                      </div>
                    </button>
                  ) : (
                    <div className={`p-3 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 ${isAr ? 'text-right' : 'text-left'}`}>
                      <Smartphone className="w-5 h-5 text-slate-500 shrink-0" />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {isInstalled
                          ? isAr ? 'التطبيق مثبّت بالفعل على هذا الجهاز' : 'App Installed on Device'
                          : isIOS
                          ? isAr ? 'على iPhone: زر المشاركة ← إضافة للشاشة الرئيسية' : 'iPhone: Share -> Add to Home Screen'
                          : isAr ? 'على Android Chrome: القائمة ⋮ ← تثبيت التطبيق' : 'Android Chrome: Menu -> Install App'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Mobile Behavior Settings */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'إعدادات سلوك تطبيق الموبايل الميداني:' : 'Mobile Field App Behavior:'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      {isAr ? 'الوضع الافتراضي عند فتح الموبايل:' : 'Default Capture Mode:'}
                    </label>
                    <select
                      value={mobileCfg.defaultModule === 'gallery' ? 'gallery' : 'snaglist'}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          mobileConfig: { ...mobileCfg, defaultModule: e.target.value as MobileTargetModule },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium text-slate-900 dark:text-slate-100"
                    >
                      <option value="snaglist">{isAr ? 'السناج بالمخطط (Snaglist)' : 'Snaglist (Blueprint Pins)'}</option>
                      <option value="gallery">{isAr ? 'معرض الصور (Gallery)' : 'Photo Gallery'}</option>
                    </select>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <label className="flex items-center gap-2.5 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mobileCfg.autoSyncOnOnline !== false}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          onUpdateSystemSettings({
                            ...systemSettings,
                            mobileConfig: {
                              ...mobileCfg,
                              autoSyncOnOnline: enabled,
                              batchManualSyncOnly: !enabled,
                            },
                          });
                        }}
                        className="w-4 h-4 accent-blue-600"
                      />
                      <span>
                        {isAr
                          ? 'المزامنة التلقائية فور توفر الإنترنت (يحفظ محلياً عند انقطاع الشبكة ويرفع تلقائياً بمجرد الاتصال)'
                          : 'Auto-sync on internet connection (saves locally offline and uploads automatically when online)'}
                      </span>
                    </label>

                    <label className="flex items-center gap-2.5 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mobileCfg.autoClassifyVoice}
                        onChange={(e) =>
                          onUpdateSystemSettings({
                            ...systemSettings,
                            mobileConfig: { ...mobileCfg, autoClassifyVoice: e.target.checked },
                          })
                        }
                        className="w-4 h-4 accent-blue-600"
                      />
                      <span>
                        {isAr
                          ? 'تحويل الصوت العامي تلقائياً إلى صياغة هندسية رسمية مع استخراج البند ونوع البند والموقع'
                          : 'Auto-convert voice to formal Consultant Arabic + extract fields'}
                      </span>
                    </label>

                    <label className="flex items-center gap-2.5 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mobileCfg.showDrawToolsOnMobile}
                        onChange={(e) =>
                          onUpdateSystemSettings({
                            ...systemSettings,
                            mobileConfig: { ...mobileCfg, showDrawToolsOnMobile: e.target.checked },
                          })
                        }
                        className="w-4 h-4 accent-blue-600"
                      />
                      <span>
                        {isAr
                          ? 'إظهار أدوات الرسم على مخطط الموبايل (دبوس / سحابة / مستطيل / سهم)'
                          : 'Show CAD drawing tools on Mobile Map'}
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Work <-> Home Full Workspace Cloud Sync (Two-PC Continuity) */}
              {cloudUserEmail && onSyncWorkspaceNow && (
                <div className="bg-white dark:bg-[#0F1623] border border-blue-200 dark:border-blue-800/70 rounded-lg p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                    <div>
                      <h4 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{isAr ? 'مزامنة بيئة العمل الكاملة بين الكمبيوتر في الموقع والمنزل' : 'Two-PC Full Workspace Sync'}</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isAr
                          ? 'رفع أو استدعاء كامل الإعدادات والأنشطة وسجل الفحص والخطابات والتقرير المصور من السحابة للعمل بسلاسة من أي جهاز.'
                          : 'Push or pull complete workspace settings, schedules, IRs, letters, and reports across your Office and Home PCs.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void onSyncWorkspaceNow('push')}
                      className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-60 text-white font-semibold flex items-center gap-2"
                    >
                      <Upload className="w-4 h-4 text-blue-400" />
                      <span>{isAr ? 'رفع بيئة الجهاز الحالي للسحابة' : 'Push Workspace to Cloud'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void onSyncWorkspaceNow('pull')}
                      className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4 text-white" />
                      <span>{isAr ? 'استدعاء بيئة العمل من السحابة' : 'Pull Workspace from Cloud'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Offline .gemsync Sync Package Card */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <FileArchive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'حزمة المزامنة السريعة بدون إنترنت (.gemsync)' : 'Offline Quick Sync Package (.gemsync)'}</span>
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'انقل الملاحظات والصور بين الموبايل والكمبيوتر عبر ملف .gemsync بالبلوتوث أو USB مع دمج ذكي يحافظ على كافة الملاحظات والصور دون أي مسح.'
                    : 'Transfer & smart-merge observations and photos between mobile & desktop offline using compact .gemsync files.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportOfflineSyncPackage({
                        project: projForm,
                        disciplines,
                        systemSettings,
                        observations,
                        dailyPhotos,
                        planningActivities,
                        irMasters,
                      });
                      setSettingsNotice({
                        type: 'success',
                        msg: isAr
                          ? `تم تصدير حزمة ${res.filename} (${res.countObs} ملاحظة، ${res.countPhotos} صورة)`
                          : `Exported ${res.filename}`,
                      });
                    }}
                    className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isAr ? 'تصدير حزمة .gemsync' : 'Export .gemsync'}</span>
                  </button>
                  {onMergeOfflineSync && (
                    <label className="cursor-pointer px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2">
                      <Upload className="w-4 h-4" />
                      <span>{isAr ? 'استيراد ودمج .gemsync' : 'Import & Merge .gemsync'}</span>
                      <input
                        type="file"
                        accept=".gemsync,.json"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const res = await onMergeOfflineSync(file);
                            setSettingsNotice({
                              type: 'success',
                              msg: isAr
                                ? `تم الدمج: +${res.addedObservations} جديدة، ${res.updatedObservations} محدّثة، +${res.addedPhotos} صورة`
                                : `Merged: +${res.addedObservations} new, ${res.updatedObservations} updated`,
                            });
                          } catch {
                            setSettingsNotice({
                              type: 'error',
                              msg: isAr ? 'فشل استيراد ملف .gemsync' : 'Invalid .gemsync file',
                            });
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Team Workspace & RBAC Panel */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <div>
                    <h4 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>{isAr ? 'وضع العمل الجماعي وصلاحيات المهندسين (Team RBAC)' : 'Multi-Engineer Team Workspace (RBAC)'}</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isAr
                        ? 'مشاركة سجل الملاحظات بين أكثر من مهندس واستشاري مع صلاحيات محددة (مالك / استشاري / مهندس موقع / مشاهد).'
                        : 'Collaborate across multiple site engineers & consultants with strict role permissions.'}
                    </p>
                  </div>
                </div>

                {!cloudUser ? (
                  <div className="p-3 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3">
                    <span>{isAr ? 'يرجى تسجيل الدخول بحساب جوجل أولاً لتفعيل غرف الفريق المشتركة.' : 'Sign in with Google first to enable Team Workspaces.'}</span>
                    {onSignInGoogle && (
                      <button type="button" onClick={() => void onSignInGoogle()} className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold shrink-0">
                        {isAr ? 'تسجيل الدخول' : 'Sign In'}
                      </button>
                    )}
                  </div>
                ) : systemSettings.teamWorkspace?.workspaceId ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-md p-3">
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{isAr ? 'اسم الغرفة:' : 'Workspace:'}</span>
                        <span className="font-semibold text-slate-900 dark:text-white">{systemSettings.teamWorkspace.workspaceName}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{isAr ? 'معرّف الغرفة (ID):' : 'Workspace ID:'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(systemSettings.teamWorkspace!.workspaceId!);
                            setSettingsNotice({ type: 'success', msg: isAr ? 'تم نسخ معرّف الغرفة' : 'Workspace ID copied' });
                          }}
                          className="font-code font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1"
                        >
                          <span>{systemSettings.teamWorkspace.workspaceId}</span>
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{isAr ? 'دورك الحالي:' : 'Your Role:'}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold text-[11px]">
                          <Shield className="w-3 h-3" />
                          <span>{systemSettings.teamWorkspace.role}</span>
                        </span>
                        {systemSettings.teamWorkspace.joinCode && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(systemSettings.teamWorkspace!.joinCode!);
                              setSettingsNotice({ type: 'success', msg: isAr ? 'تم نسخ كود الانضمام' : 'Join Code copied' });
                            }}
                            className="ms-2 font-code text-[11px] font-semibold text-blue-700 dark:text-blue-300"
                          >
                            {isAr ? `كود: ${systemSettings.teamWorkspace.joinCode}` : `Code: ${systemSettings.teamWorkspace.joinCode}`}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isTeamBusy}
                        onClick={async () => {
                          setIsTeamBusy(true);
                          try {
                            const res = await syncTeamObservations(
                              cloudUser,
                              systemSettings.teamWorkspace!.workspaceId!,
                              observations,
                              systemSettings.teamWorkspace!.role || 'site_engineer'
                            );
                            onTeamMergedObservations?.(res.mergedObservations);
                            setSettingsNotice({
                              type: 'success',
                              msg: isAr
                                ? `تمت مزامنة الفريق: رفع ${res.pushed} ملاحظة واستلام ${res.pulled} ملاحظة`
                                : `Team sync done: pushed ${res.pushed}, pulled ${res.pulled}`,
                            });
                          } catch (err: any) {
                            let msg = err?.message || 'Team sync failed';
                            try {
                              const parsed = JSON.parse(msg);
                              if (parsed?.error) {
                                msg = String(parsed.error).toLowerCase().includes('permission')
                                  ? isAr
                                    ? `تعذرت صلاحية مزامنة الفريق (${parsed.operationType || 'write'}: ${parsed.path || 'team'})`
                                    : `Team permission denied (${parsed.operationType || 'write'}: ${parsed.path || 'team'})`
                                  : `${parsed.error}`;
                              }
                            } catch {
                              if (String(msg).toLowerCase().includes('missing or insufficient permissions')) {
                                msg = isAr
                                  ? 'تعذرت صلاحية مزامنة الفريق — تأكد من عضويتك ودورك في الغرفة.'
                                  : 'Team permission denied — verify your membership and role.';
                              }
                            }
                            setSettingsNotice({ type: 'error', msg });
                          } finally {
                            setIsTeamBusy(false);
                          }
                        }}
                        className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isTeamBusy ? 'animate-spin' : ''}`} />
                        <span>{isAr ? 'مزامنة الفريق الآن' : 'Sync Team Now'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isTeamBusy}
                        onClick={async () => {
                          setIsTeamBusy(true);
                          try {
                            const list = await listTeamMembers(systemSettings.teamWorkspace!.workspaceId!);
                            setTeamMembers(list);
                          } catch (err: any) {
                            setSettingsNotice({ type: 'error', msg: err?.message || 'Failed to load members' });
                          } finally {
                            setIsTeamBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium"
                      >
                        {isAr ? 'تحديث قائمة الأعضاء' : 'Load Members'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const wsId = systemSettings.teamWorkspace!.workspaceId!;
                          const code = systemSettings.teamWorkspace!.joinCode || '';
                          const inviteUrl = `${window.location.origin}${window.location.pathname}?ws=${encodeURIComponent(wsId)}&code=${encodeURIComponent(code)}`;
                          void navigator.clipboard.writeText(inviteUrl);
                          setSettingsNotice({
                            type: 'success',
                            msg: isAr ? 'تم نسخ رابط دعوة الفريق المباشر' : 'Team invite link copied',
                          });
                        }}
                        className="px-3.5 py-2 rounded-md bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{isAr ? 'نسخ رابط الدعوة' : 'Copy Invite Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSystemSettings({
                            ...systemSettings,
                            teamWorkspace: undefined,
                          })
                        }
                        className="ms-auto px-3 py-2 rounded-md bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-medium"
                      >
                        {isAr ? 'مغادرة الغرفة' : 'Leave Workspace'}
                      </button>
                    </div>

                    {teamMembers.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-700 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                        {teamMembers.map((mem) => (
                          <div key={mem.uid} className="p-2.5 flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">{mem.displayName}</div>
                              <div className="text-[10px] font-code text-slate-400">{mem.uid}</div>
                            </div>
                            {systemSettings.teamWorkspace?.role === 'owner' && mem.uid !== cloudUser.uid ? (
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={mem.role}
                                  onChange={async (e) => {
                                    const nextRole = e.target.value as TeamWorkspaceRole;
                                    try {
                                      await updateTeamMemberRole(
                                        systemSettings.teamWorkspace!.workspaceId!,
                                        mem.uid,
                                        nextRole,
                                        mem.displayName
                                      );
                                      setTeamMembers((prev) =>
                                        prev.map((m) => (m.uid === mem.uid ? { ...m, role: nextRole } : m))
                                      );
                                      setSettingsNotice({ type: 'success', msg: isAr ? 'تم تحديث الصلاحية' : 'Role updated' });
                                    } catch (err: any) {
                                      setSettingsNotice({ type: 'error', msg: err?.message || 'Role update failed' });
                                    }
                                  }}
                                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-medium"
                                >
                                  <option value="consultant">consultant (استشاري)</option>
                                  <option value="site_engineer">site_engineer (مهندس موقع)</option>
                                  <option value="viewer">viewer (مشاهد فقط)</option>
                                </select>
                                <button
                                  type="button"
                                  title={isAr ? 'إزالة العضو' : 'Remove member'}
                                  onClick={async () => {
                                    try {
                                      await removeTeamMember(systemSettings.teamWorkspace!.workspaceId!, mem.uid);
                                      setTeamMembers((prev) => prev.filter((m) => m.uid !== mem.uid));
                                      setSettingsNotice({ type: 'success', msg: isAr ? 'تمت إزالة العضو' : 'Member removed' });
                                    } catch (err: any) {
                                      setSettingsNotice({ type: 'error', msg: err?.message || 'Failed to remove member' });
                                    }
                                  }}
                                  className="p-1.5 rounded-md border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-code text-[11px] font-medium">
                                {mem.role}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>{isAr ? 'إنشاء غرفة فريق جديدة (بصلاحية المالك):' : 'Create New Team Workspace:'}</span>
                      </div>
                      <input
                        type="text"
                        value={teamWsNameInput}
                        onChange={(e) => setTeamWsNameInput(e.target.value)}
                        placeholder={isAr ? 'اسم الفريق / المشروع...' : 'Workspace name...'}
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5"
                      />
                      <button
                        type="button"
                        disabled={isTeamBusy}
                        onClick={async () => {
                          setIsTeamBusy(true);
                          try {
                            const created = await createTeamWorkspace(cloudUser, teamWsNameInput);
                            onUpdateSystemSettings({
                              ...systemSettings,
                              teamWorkspace: {
                                mode: 'team',
                                workspaceId: created.workspaceId,
                                workspaceName: created.name,
                                role: 'owner',
                                joinCode: created.joinCode,
                              },
                            });
                            setSettingsNotice({
                              type: 'success',
                              msg: isAr
                                ? `تم إنشاء غرفة الفريق (${created.workspaceId}) — كود الدعوة: ${created.joinCode}`
                                : `Created workspace ${created.workspaceId} (code: ${created.joinCode})`,
                            });
                          } catch (err: any) {
                            setSettingsNotice({ type: 'error', msg: err?.message || 'Failed to create team workspace' });
                          } finally {
                            setIsTeamBusy(false);
                          }
                        }}
                        className="w-full py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                      >
                        {isAr ? 'إنشاء الغرفة وتوليد كود الدعوة' : 'Create Team Workspace'}
                      </button>
                    </div>

                    <div className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{isAr ? 'الانضمام إلى غرفة فريق قائمة:' : 'Join Existing Team Workspace:'}</span>
                      </div>
                      <input
                        type="text"
                        value={teamJoinIdInput}
                        onChange={(e) => setTeamJoinIdInput(e.target.value)}
                        placeholder={isAr ? 'معرّف الغرفة (ws-...)' : 'Workspace ID (ws-...)'}
                        dir="ltr"
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 font-code"
                      />
                      <input
                        type="text"
                        value={teamJoinCodeInput}
                        onChange={(e) => setTeamJoinCodeInput(e.target.value)}
                        placeholder={isAr ? 'كود الانضمام (Join Code)' : 'Join Code'}
                        dir="ltr"
                        className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 font-code"
                      />
                      <button
                        type="button"
                        disabled={isTeamBusy || !teamJoinIdInput.trim() || !teamJoinCodeInput.trim()}
                        onClick={async () => {
                          setIsTeamBusy(true);
                          try {
                            const joined = await joinTeamWorkspace(cloudUser, teamJoinIdInput, teamJoinCodeInput);
                            onUpdateSystemSettings({
                              ...systemSettings,
                              teamWorkspace: {
                                mode: 'team',
                                workspaceId: joined.workspaceId,
                                workspaceName: joined.name,
                                role: joined.role,
                              },
                            });
                            setSettingsNotice({
                              type: 'success',
                              msg: isAr ? `تم الانضمام إلى الغرفة بدور ${joined.role}` : `Joined workspace as ${joined.role}`,
                            });
                          } catch (err: any) {
                            let msg = err?.message || 'Failed to join workspace';
                            try {
                              const parsed = JSON.parse(msg);
                              if (parsed?.error && String(parsed.error).toLowerCase().includes('permission')) {
                                msg = isAr
                                  ? 'تعذر الانضمام — تأكد من صحة معرّف الغرفة وكود الدعوة.'
                                  : 'Join permission denied — verify Workspace ID and Join Code.';
                              }
                            } catch {
                              if (String(msg).toLowerCase().includes('missing or insufficient permissions')) {
                                msg = isAr
                                  ? 'تعذر الانضمام — تأكد من صحة معرّف الغرفة وكود الدعوة.'
                                  : 'Join permission denied — verify Workspace ID and Join Code.';
                              }
                            }
                            setSettingsNotice({ type: 'error', msg });
                          } finally {
                            setIsTeamBusy(false);
                          }
                        }}
                        className="w-full py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold"
                      >
                        {isAr ? 'انضمام للغرفة' : 'Join Workspace'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: PROJECT METADATA & OFFICIAL LOGO */}
          {activeSection === 'project' && (
            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'بيانات المشروع الرسمية والشعار والمخطط الهندسي:' : 'Official Project Details & Logo:'}</span>
              </h3>

              {/* Custom Official Logo Uploader */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={projForm.logoUrl || '/assets/aistudio/gem_official_logo.jpg'}
                    alt="Project Logo"
                    className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isAr ? 'الشعار الرسمي المعتمد للمشروع (الواجهة والتقارير)' : 'Official Project Logo (Header & Exports)'}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isAr ? 'يظهر في الترويسة وتقارير Word و Excel وملفات الطباعة.' : 'Used across workspace header, DOCX, XLSX & A4 print reports.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <label className="cursor-pointer px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رفع شعار جديد' : 'Upload Logo'}</span>
                    <input type="file" accept="image/*" onChange={(e) => void handleLogoUpload(e)} className="hidden" />
                  </label>
                  {projForm.logoUrl && projForm.logoUrl !== '/assets/aistudio/gem_official_logo.jpg' && (
                    <button
                      type="button"
                      onClick={handleResetLogo}
                      className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-100"
                    >
                      {isAr ? 'استعادة الافتراضي' : 'Reset Default'}
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleSaveProjectInfo} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'اسم المشروع بالعربية:' : 'Project Name (AR):'}</label>
                    <input
                      type="text"
                      value={projForm.projectNameAr}
                      onChange={(e) => setProjForm({ ...projForm, projectNameAr: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-medium text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'اسم المشروع بالإنجليزية:' : 'Project Name (EN):'}</label>
                    <input
                      type="text"
                      value={projForm.projectNameEn}
                      onChange={(e) => setProjForm({ ...projForm, projectNameEn: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-medium text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'رقم اللوحة والمخطط المعتمد:' : 'Drawing Number:'}</label>
                    <input
                      type="text"
                      value={projForm.drawingNumber}
                      onChange={(e) => setProjForm({ ...projForm, drawingNumber: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-code font-semibold text-blue-700 dark:text-blue-400"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'عنوان اللوحة الهندسية:' : 'Drawing Title:'}</label>
                    <input
                      type="text"
                      value={projForm.drawingTitle}
                      onChange={(e) => setProjForm({ ...projForm, drawingTitle: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'مقياس الرسم:' : 'Scale:'}</label>
                    <input
                      type="text"
                      value={projForm.scale}
                      onChange={(e) => setProjForm({ ...projForm, scale: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-code text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'استشاري المشروع:' : 'Consultant:'}</label>
                    <input
                      type="text"
                      value={projForm.consultant}
                      onChange={(e) => setProjForm({ ...projForm, consultant: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'إدارة المشروع:' : 'Project Manager:'}</label>
                    <input
                      type="text"
                      value={projForm.projectManager}
                      onChange={(e) => setProjForm({ ...projForm, projectManager: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-300 mb-1 font-medium">{isAr ? 'المقاول الرئيسي:' : 'Main Contractor:'}</label>
                    <input
                      type="text"
                      value={projForm.contractor}
                      onChange={(e) => setProjForm({ ...projForm, contractor: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    className="btn-press px-4 py-2 rounded-md gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ بيانات المشروع' : 'Save Project Details'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SECTION 4: DISCIPLINES & SUB-DISCIPLINES */}
          {activeSection === 'disciplines' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'إدارة البنود والتخصصات الرئيسية:' : 'Disciplines & Serial Prefixes:'}</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  {disciplines.map((d) => (
                    <div key={d.id} className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded flex items-center justify-center font-semibold text-white text-xs font-code" style={{ backgroundColor: d.color }}>
                          {d.code}
                        </span>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white block">{isAr ? d.nameAr : d.nameEn}</span>
                          <span className="text-[10px] text-slate-500 font-code">{d.code}-001</span>
                        </div>
                      </div>
                      {disciplines.length > 3 && (
                        <button type="button" onClick={() => onDeleteDiscipline(d.id)} className="text-slate-400 hover:text-rose-600 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddCustomDiscipline} className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold whitespace-nowrap">{isAr ? '+ إضافة بند جديد:' : '+ Add Discipline:'}</span>
                  <input
                    type="text"
                    placeholder={isAr ? 'اسم البند بالعربية' : 'Name AR'}
                    value={newDiscNameAr}
                    onChange={(e) => setNewDiscNameAr(e.target.value)}
                    className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 flex-1 min-w-[120px]"
                  />
                  <input
                    type="text"
                    placeholder={isAr ? 'اسم بالإنجليزية' : 'Name EN'}
                    value={newDiscNameEn}
                    onChange={(e) => setNewDiscNameEn(e.target.value)}
                    className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 flex-1 min-w-[120px]"
                  />
                  <input
                    type="text"
                    placeholder={isAr ? 'كود (FAC)' : 'Code'}
                    value={newDiscCode}
                    onChange={(e) => setNewDiscCode(e.target.value)}
                    className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code uppercase w-24"
                  />
                  <input type="color" value={newDiscColor} onChange={(e) => setNewDiscColor(e.target.value)} className="w-8 h-8 rounded border-0 bg-transparent cursor-pointer" />
                  <button type="submit" className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة' : 'Add'}</span>
                  </button>
                </form>
              </div>

              {/* Sub-Disciplines Editor */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                  {isAr ? 'إدارة أنواع البنود الفرعية (رخام، ستانلس، زلط، نخيل...):' : 'Sub-Discipline Presets per Trade:'}
                </h4>

                <div className="flex flex-wrap gap-1.5">
                  {disciplines.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedSubDiscParent(d.id)}
                      className={`px-3 py-1.5 rounded-md font-semibold border transition-colors ${
                        selectedSubDiscParent === d.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {isAr ? d.nameAr : d.nameEn}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {activeSubList.map((sub) => (
                    <span key={sub} className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-medium flex items-center gap-1.5">
                      <span>{sub}</span>
                      <button type="button" onClick={() => handleRemoveSubDiscipline(sub)} className="text-blue-600 hover:text-rose-600">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newSubDiscInput}
                    onChange={(e) => setNewSubDiscInput(e.target.value)}
                    placeholder={isAr ? 'أضف نوع بند فرعي جديد لهذا التخصص (مثلاً: رخام تريستا)...' : 'Add sub-discipline item...'}
                    className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5"
                  />
                  <button type="button" onClick={handleAddSubDiscipline} className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold">
                    {isAr ? 'إضافة' : 'Add'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: ZONES, CONTRACTORS, PINS & COLUMNS */}
          {activeSection === 'lists' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                  <h4 className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
                    <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'دليل المناطق والمواقع بالمشروع:' : 'Zones Directory:'}</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {systemSettings.customLocations.map((loc) => (
                      <span key={loc} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium flex items-center gap-1.5">
                        <span>{loc}</span>
                        <button type="button" onClick={() => handleRemoveLocation(loc)} className="text-slate-400 hover:text-rose-600">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1 text-xs">
                    <input
                      type="text"
                      placeholder={isAr ? 'إضافة موقع جديد...' : 'Add zone...'}
                      value={newLocation}
                      onChange={(e) => setNewLocation(e.target.value)}
                      className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 flex-1"
                    />
                    <button type="button" onClick={handleAddLocation} className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold">
                      {isAr ? 'إضافة' : 'Add'}
                    </button>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                  <h4 className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
                    <HardHat className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{isAr ? 'دليل المقاولين وفرق العمل:' : 'Contractors Directory:'}</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {systemSettings.customContractors.map((c) => (
                      <span key={c} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium flex items-center gap-1.5">
                        <span>{c}</span>
                        <button type="button" onClick={() => handleRemoveContractor(c)} className="text-slate-400 hover:text-rose-600">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1 text-xs">
                    <input
                      type="text"
                      placeholder={isAr ? 'إضافة مقاول جديد...' : 'Add contractor...'}
                      value={newContractor}
                      onChange={(e) => setNewContractor(e.target.value)}
                      className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 flex-1"
                    />
                    <button type="button" onClick={handleAddContractor} className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold">
                      {isAr ? 'إضافة' : 'Add'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4 text-xs">
                <div>
                  <label className="block font-semibold mb-1.5">{isAr ? 'النمط الافتراضي لدبابيس المخطط:' : 'Default Map Pin Shape:'}</label>
                  <select
                    value={systemSettings.pinStyle.shape || 'needle_dot'}
                    onChange={(e) =>
                      onUpdateSystemSettings({
                        ...systemSettings,
                        pinStyle: { ...systemSettings.pinStyle, shape: e.target.value as PinShapeType },
                      })
                    }
                    className="w-full sm:w-80 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium"
                  >
                    <option value="needle_dot">{isAr ? 'دبوس إبرة هندسية دقيقة' : 'Precision Needle Pin'}</option>
                    <option value="bullseye">{isAr ? 'دائرة تصويب هندسية' : 'Bullseye Target'}</option>
                    <option value="teardrop">{isAr ? 'قطرة الخريطة القياسية' : 'Standard Map Pin'}</option>
                    <option value="crosshair">{isAr ? 'علامة تقاطع دقيقة' : 'Crosshair Target'}</option>
                    <option value="flag">{isAr ? 'راية موقع' : 'Site Flag'}</option>
                    <option value="diamond">{isAr ? 'معين هندسي' : 'Engineering Diamond'}</option>
                  </select>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <label className="block font-semibold mb-2">{isAr ? 'الأعمدة الافتراضية في سجل الملاحظات:' : 'Default Punch List Columns:'}</label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['serial', isAr ? 'ID / الكود' : 'ID'],
                        ['discipline', isAr ? 'البند' : 'Discipline'],
                        ['subDiscipline', isAr ? 'نوع البند' : 'Sub-Discipline'],
                        ['location', isAr ? 'الموقع' : 'Location'],
                        ['description', isAr ? 'الوصف' : 'Description'],
                        ['photos', isAr ? 'الصور' : 'Photos'],
                        ['status', isAr ? 'الحالة' : 'Status'],
                        ['createdAt', isAr ? 'تاريخ الرصد' : 'Created Date'],
                        ['closedAt', isAr ? 'تاريخ الإغلاق' : 'Closed Date'],
                        ['contractor', isAr ? 'المقاول' : 'Contractor'],
                      ] as Array<[keyof ColumnVisibility, string]>
                    ).map(([colKey, lbl]) => {
                      const on = systemSettings.columnVisibility[colKey] ?? true;
                      return (
                        <button
                          key={colKey}
                          type="button"
                          onClick={() => toggleColumn(colKey)}
                          className={`px-3 py-1.5 rounded-md border font-medium flex items-center gap-1 ${
                            on
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {on && <Check className="w-3 h-3" />}
                          <span>{lbl}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5B: VALIDATION RULES & COLUMNS */}
          {activeSection === 'validation_columns' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'قواعد منع التكرار والتنبيه بالبيانات الناقصة:' : 'Duplicate Prevention & Validation Rules:'}</span>
                </h3>

                <label className="flex items-center gap-3 font-semibold cursor-pointer p-3 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <input
                    type="checkbox"
                    checked={systemSettings.duplicateCheckEnabled ?? true}
                    onChange={(e) => onUpdateSystemSettings({ ...systemSettings, duplicateCheckEnabled: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <div>
                    <span className="block text-slate-900 dark:text-white">{isAr ? 'تفعيل فحص ومنع تسجيل الملاحظات المكررة تلقائياً' : 'Enable Automatic Duplicate Snag Detection'}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                      {isAr ? 'ينبه المهندس بنافذة منبثقة احترافية عند محاولة حفظ ملاحظة مطابقة في السيريال أو الوصف والموقع.' : 'Alerts the user with a modal if a snag has an identical serial or title/zone.'}
                    </span>
                  </div>
                </label>

                <label className="flex items-center gap-3 font-semibold cursor-pointer p-3 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <input
                    type="checkbox"
                    checked={systemSettings.strictValidationEnabled ?? true}
                    onChange={(e) => onUpdateSystemSettings({ ...systemSettings, strictValidationEnabled: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <div>
                    <span className="block text-slate-900 dark:text-white">{isAr ? 'التحقق الإلزامي من اكتمال الحقول (البند، الموقع، الوصف)' : 'Strict Incomplete Data Validation'}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                      {isAr ? 'يعرض نافذة تنبيه بالبيانات الناقصة بدلاً من الحفظ غير المكتمل أو الحذف الصامت.' : 'Prompts clearly if any mandatory field is missing before saving.'}
                    </span>
                  </div>
                </label>
              </div>

              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                  {isAr ? 'أعمدة سجل الملاحظات الظاهرة افتراضياً:' : 'Default Snaglist Table Columns:'}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['serial', isAr ? 'ID / الكود' : 'ID'],
                      ['discipline', isAr ? 'البند' : 'Discipline'],
                      ['subDiscipline', isAr ? 'نوع البند' : 'Sub-Discipline'],
                      ['location', isAr ? 'الموقع' : 'Location'],
                      ['description', isAr ? 'الوصف' : 'Description'],
                      ['photos', isAr ? 'الصور' : 'Photos'],
                      ['status', isAr ? 'الحالة' : 'Status'],
                      ['createdAt', isAr ? 'تاريخ الرصد' : 'Created Date'],
                      ['closedAt', isAr ? 'تاريخ الإغلاق' : 'Closed Date'],
                      ['contractor', isAr ? 'المقاول' : 'Contractor'],
                    ] as Array<[keyof ColumnVisibility, string]>
                  ).map(([colKey, lbl]) => {
                    const on = systemSettings.columnVisibility[colKey] ?? true;
                    return (
                      <button
                        key={colKey}
                        type="button"
                        onClick={() => toggleColumn(colKey)}
                        className={`px-3 py-1.5 rounded-md border font-medium flex items-center gap-1 ${
                          on
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {on && <Check className="w-3 h-3" />}
                        <span>{lbl}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5C: CAD & PRINT STUDIO DEFAULTS */}
          {activeSection === 'cad_print' && (
            <div className="space-y-4 text-xs">
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
                  <Shapes className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'الإعدادات الافتراضية لأدوات الرسم على المخطط (CAD Blueprint):' : 'CAD Markup Tool Defaults:'}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1.5">
                    <span className="font-medium block text-slate-600 dark:text-slate-300">{isAr ? 'الشفافية الافتراضية للتعبئة:' : 'Default Fill Opacity:'}</span>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      value={Math.round((systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22) * 100)}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          cadDefaults: {
                            defaultShapeColor: systemSettings.cadDefaults?.defaultShapeColor ?? '#dc2626',
                            defaultFillColor: systemSettings.cadDefaults?.defaultFillColor ?? '#2563eb',
                            defaultFillOpacity: Number(e.target.value) / 100,
                            defaultStrokeWidth: systemSettings.cadDefaults?.defaultStrokeWidth ?? 2.5,
                            showGridOverlay: systemSettings.cadDefaults?.showGridOverlay ?? false,
                            showRulerLabels: systemSettings.cadDefaults?.showRulerLabels ?? true,
                          },
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                    <span className="font-code text-blue-700 dark:text-blue-400 font-semibold">{Math.round((systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22) * 100)}%</span>
                  </label>
                  <label className="space-y-1.5">
                    <span className="font-medium block text-slate-600 dark:text-slate-300">{isAr ? 'سُمك الخط الافتراضي:' : 'Default Stroke Width:'}</span>
                    <select
                      value={systemSettings.cadDefaults?.defaultStrokeWidth ?? 2.5}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          cadDefaults: {
                            defaultShapeColor: systemSettings.cadDefaults?.defaultShapeColor ?? '#dc2626',
                            defaultFillColor: systemSettings.cadDefaults?.defaultFillColor ?? '#2563eb',
                            defaultFillOpacity: systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22,
                            defaultStrokeWidth: Number(e.target.value),
                            showGridOverlay: systemSettings.cadDefaults?.showGridOverlay ?? false,
                            showRulerLabels: systemSettings.cadDefaults?.showRulerLabels ?? true,
                          },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2"
                    >
                      <option value={1.5}>1.5px</option>
                      <option value={2.5}>2.5px</option>
                      <option value={4}>4px</option>
                      <option value={6}>6px</option>
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="font-medium block text-slate-600 dark:text-slate-300">{isAr ? 'إظهار قياسات المسطرة:' : 'Ruler Labels:'}</span>
                    <select
                      value={(systemSettings.cadDefaults?.showRulerLabels ?? true) ? 'on' : 'off'}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          cadDefaults: {
                            defaultShapeColor: systemSettings.cadDefaults?.defaultShapeColor ?? '#dc2626',
                            defaultFillColor: systemSettings.cadDefaults?.defaultFillColor ?? '#2563eb',
                            defaultFillOpacity: systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22,
                            defaultStrokeWidth: systemSettings.cadDefaults?.defaultStrokeWidth ?? 2.5,
                            showGridOverlay: systemSettings.cadDefaults?.showGridOverlay ?? false,
                            showRulerLabels: e.target.value === 'on',
                            blueprintWidthMeters: systemSettings.cadDefaults?.blueprintWidthMeters,
                          },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2"
                    >
                      <option value="on">{isAr ? 'مفعّل (عرض الأبعاد)' : 'Enabled'}</option>
                      <option value="off">{isAr ? 'مخفي' : 'Hidden'}</option>
                    </select>
                  </label>
                </div>

                {/* CAD Scale Calibration in Meters */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                      {isAr ? 'معايرة المقياس بالمتر الحقيقي (عرض اللوحة بالمتر):' : 'Calibrated Blueprint Width (Meters):'}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {systemSettings.cadDefaults?.blueprintWidthMeters
                        ? isAr
                          ? `تمت المعايرة: إجمالي عرض اللوحة = ${systemSettings.cadDefaults.blueprintWidthMeters} متر`
                          : `Calibrated: Total blueprint width = ${systemSettings.cadDefaults.blueprintWidthMeters} m`
                        : isAr
                        ? 'غير معايرة بعد (تُستخدم النسب المئوية أو يمكنك المعايرة من أداة المقياس في المخطط)'
                        : 'Not calibrated yet (draw calibration line on Plan View or enter width below)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      placeholder={isAr ? 'عرض اللوحة بالمتر' : 'Width (m)'}
                      value={systemSettings.cadDefaults?.blueprintWidthMeters ?? ''}
                      onChange={(e) => {
                        const v = e.target.value === '' ? undefined : Number(e.target.value);
                        onUpdateSystemSettings({
                          ...systemSettings,
                          cadDefaults: {
                            defaultShapeColor: systemSettings.cadDefaults?.defaultShapeColor ?? '#dc2626',
                            defaultFillColor: systemSettings.cadDefaults?.defaultFillColor ?? '#2563eb',
                            defaultFillOpacity: systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22,
                            defaultStrokeWidth: systemSettings.cadDefaults?.defaultStrokeWidth ?? 2.5,
                            showGridOverlay: systemSettings.cadDefaults?.showGridOverlay ?? false,
                            showRulerLabels: systemSettings.cadDefaults?.showRulerLabels ?? true,
                            blueprintWidthMeters: v && Number.isFinite(v) && v > 0 ? v : undefined,
                          },
                        });
                      }}
                      dir="ltr"
                      className="w-32 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code font-semibold"
                    />
                    {systemSettings.cadDefaults?.blueprintWidthMeters && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSystemSettings({
                            ...systemSettings,
                            cadDefaults: {
                              defaultShapeColor: systemSettings.cadDefaults?.defaultShapeColor ?? '#dc2626',
                              defaultFillColor: systemSettings.cadDefaults?.defaultFillColor ?? '#2563eb',
                              defaultFillOpacity: systemSettings.cadDefaults?.defaultFillOpacity ?? 0.22,
                              defaultStrokeWidth: systemSettings.cadDefaults?.defaultStrokeWidth ?? 2.5,
                              showGridOverlay: systemSettings.cadDefaults?.showGridOverlay ?? false,
                              showRulerLabels: systemSettings.cadDefaults?.showRulerLabels ?? true,
                              blueprintWidthMeters: undefined,
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-semibold"
                      >
                        {isAr ? 'إعادة ضبط' : 'Reset'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
                  <Printer className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'الإعدادات الافتراضية لاستوديو الطباعة والتصدير:' : 'Print Preview Studio Defaults:'}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1.5">
                    <span className="font-medium block text-slate-600 dark:text-slate-300">{isAr ? 'مقاس الورق الافتراضي:' : 'Default Paper Size:'}</span>
                    <select
                      value={systemSettings.printDefaults?.paperSize ?? 'a4'}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          printDefaults: { ...(systemSettings.printDefaults || {}), paperSize: e.target.value as 'a4' | 'a3' },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium"
                    >
                      <option value="a4">A4</option>
                      <option value="a3">A3</option>
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="font-medium block text-slate-600 dark:text-slate-300">{isAr ? 'الاتجاه الافتراضي:' : 'Default Orientation:'}</span>
                    <select
                      value={systemSettings.printDefaults?.orientation ?? 'portrait'}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          printDefaults: { ...(systemSettings.printDefaults || {}), orientation: e.target.value as 'portrait' | 'landscape' },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2 font-medium"
                    >
                      <option value="portrait">{isAr ? 'رأسي (Portrait)' : 'Portrait'}</option>
                      <option value="landscape">{isAr ? 'أفقي (Landscape)' : 'Landscape'}</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2.5 pt-5 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={systemSettings.printDefaults?.fitToPage ?? true}
                      onChange={(e) =>
                        onUpdateSystemSettings({
                          ...systemSettings,
                          printDefaults: { ...(systemSettings.printDefaults || {}), fitToPage: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-blue-600"
                    />
                    <span>{isAr ? 'ملاءمة عرض الصفحة تلقائياً (Fit-to-Page)' : 'Auto Fit-to-Page Width'}</span>
                  </label>
                </div>

                <label className="flex items-center gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={systemSettings.printDefaults?.colorCodedRows ?? false}
                    onChange={(e) =>
                      onUpdateSystemSettings({
                        ...systemSettings,
                        printDefaults: { ...(systemSettings.printDefaults || {}), colorCodedRows: e.target.checked },
                      })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>
                    {isAr
                      ? 'تلوين صفوف جدول السناج حسب لون التخصص تلقائياً في السجل والطباعة و Excel'
                      : 'Color-Code Table Rows by Discipline in Register, Print & Excel'}
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* SECTION 7: BACKUP & DATABASE HEALTH */}
          {activeSection === 'backup' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-md bg-blue-600 text-white">
                      <Gauge className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{isAr ? 'صحة قاعدة البيانات ومحرك IndexedDB' : 'Database Health & Storage Engine'}</span>
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunStressTest}
                    disabled={isStressTesting}
                    className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 transition-colors"
                  >
                    {isStressTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
                    <span>{isAr ? 'فحص سلامة قاعدة البيانات' : 'Verify Database Integrity'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{isAr ? 'إجمالي الملاحظات' : 'Observations'}</span>
                    <span className="text-lg font-semibold font-code tabular-nums">{observations.length}</span>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{isAr ? 'ملاحظات مفتوحة' : 'Open Snags'}</span>
                    <span className="text-lg font-semibold font-code text-blue-600 dark:text-blue-400 tabular-nums">
                      {observations.filter((o) => o.status !== 'closed').length}
                    </span>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{isAr ? 'إجمالي الصور' : 'Stored Photos'}</span>
                    <span className="text-lg font-semibold font-code tabular-nums">{storageStats.photoCount}</span>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px]">{isAr ? 'حجم القاعدة' : 'Footprint'}</span>
                    <span className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 font-code tabular-nums">{storageStats.usedKb} KB</span>
                  </div>
                </div>

                {stressTestResult && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md text-emerald-900 dark:text-emerald-200 text-xs font-medium leading-relaxed">
                    {stressTestResult}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                  {isAr ? 'النسخ الاحتياطي الشامل والاستعادة:' : 'Backup & Restore Hub:'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={handleExportFullZipPackage}
                    disabled={isExportingZip}
                    className={`p-3 rounded-md bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <FileArchive className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-xs block">
                        {isExportingZip ? (isAr ? 'جاري الضغط...' : 'Compressing...') : isAr ? 'تصدير نسخة شاملة (.zip)' : 'Export Full Backup (.zip)'}
                      </span>
                      <span className="text-[10px] opacity-80">{isAr ? 'البيانات والصور والـ IR' : 'All records & media'}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportFullPortablePackage}
                    className={`p-3 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <Download className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-xs block">{isAr ? 'تصدير قاعدة (.gemdata)' : 'Export (.gemdata)'}</span>
                      <span className="text-[10px] opacity-80">{isAr ? 'نسخة محمولة سريعة' : 'Portable JSON'}</span>
                    </div>
                  </button>

                  <label className={`cursor-pointer p-3 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}>
                    <Upload className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-xs block">{isAr ? 'استيراد / استعادة نسخة' : 'Import / Restore Backup'}</span>
                      <span className="text-[10px] opacity-80">.zip / .gemdata / .json</span>
                    </div>
                    <input type="file" accept=".zip,.gembackup,.gemdata,.json" onChange={handleImportPortablePackage} className="hidden" />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      const res = exportOfflineSyncPackage({
                        project: projForm,
                        disciplines,
                        systemSettings,
                        observations,
                        dailyPhotos,
                        planningActivities,
                        irMasters,
                      });
                      setSettingsNotice({
                        type: 'success',
                        msg: isAr ? `تم تصدير ${res.filename}` : `Exported ${res.filename}`,
                      });
                    }}
                    className={`p-3 rounded-md bg-teal-50 dark:bg-teal-950/30 hover:bg-teal-100/80 dark:hover:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <FileArchive className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-xs block">{isAr ? 'تصدير مزامنة (.gemsync)' : 'Export (.gemsync)'}</span>
                      <span className="text-[10px] opacity-80">{isAr ? 'مزامنة بدون إنترنت' : 'Offline sync file'}</span>
                    </div>
                  </button>

                  {onMergeOfflineSync && (
                    <label className={`cursor-pointer p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}>
                      <RefreshCw className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-xs block">{isAr ? 'استيراد ودمج (.gemsync)' : 'Merge (.gemsync)'}</span>
                        <span className="text-[10px] opacity-80">{isAr ? 'دمج ذكي بدون تكرار' : 'Smart merge without duplicates'}</span>
                      </div>
                      <input
                        type="file"
                        accept=".gemsync,.json"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const res = await onMergeOfflineSync(file);
                            setSettingsNotice({
                              type: 'success',
                              msg: isAr
                                ? `تم الدمج: +${res.addedObservations} جديدة، ${res.updatedObservations} محدّثة، +${res.addedPhotos} صورة`
                                : `Merged: +${res.addedObservations} new, ${res.updatedObservations} updated`,
                            });
                          } catch {
                            setSettingsNotice({ type: 'error', msg: isAr ? 'ملف .gemsync غير صالح' : 'Invalid .gemsync file' });
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  )}

                  {onOpenDownloadModal && (
                    <button
                      type="button"
                      onClick={onOpenDownloadModal}
                      className={`p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                    >
                      <HardDrive className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-xs block">{isAr ? 'حزمة الكمبيوتر (.zip)' : 'Desktop Bundle (.zip)'}</span>
                        <span className="text-[10px] opacity-80">{isAr ? 'نسخة مستقلة' : 'Offline desktop bundle'}</span>
                      </div>
                    </button>
                  )}

                  {migrationStatus?.hasLegacySnapshot && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('rollback')}
                      className={`p-3 rounded-md bg-purple-50 dark:bg-purple-950/30 hover:bg-purple-100/80 border border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                    >
                      <ShieldCheck className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-xs block">{isAr ? 'نقطة استرجاع ما قبل V6' : 'Rollback Pre-V6'}</span>
                        <span className="text-[10px] opacity-80">{isAr ? 'رجوع آمن للنسخة الأصلية' : 'Restore snapshot'}</span>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmAction('reset_demo')}
                    className={`p-3 rounded-md bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                  >
                    <RotateCcw className="w-5 h-5 text-slate-500 shrink-0" />
                    <div>
                      <span className="font-semibold text-xs block">{isAr ? 'استعادة البيانات الافتراضية' : 'Reset Demo Data'}</span>
                      <span className="text-[10px] opacity-80">{isAr ? 'بيانات المتحف التجريبية' : 'Restore defaults'}</span>
                    </div>
                  </button>

                  {onLoadSample50 && (
                    <button
                      type="button"
                      onClick={onLoadSample50}
                      className={`p-3 rounded-md bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-3 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                    >
                      <Database className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-xs block">{isAr ? 'تحميل 50 ملاحظة اختبارية بالصور' : 'Load 50 Multi-Photo Test Snags'}</span>
                        <span className="text-[10px] opacity-80">{isAr ? '2–4 صور لكل ملاحظة للتجربة الشاملة' : '2–4 real photos per observation'}</span>
                      </div>
                    </button>
                  )}
                </div>

                {confirmAction && (
                  <div className="p-3.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-rose-900 dark:text-rose-200">
                    <span>
                      {confirmAction === 'rollback'
                        ? isAr ? 'هل تريد استرجاع لقطة البيانات المحفوظة قبل ترقية V6؟' : 'Confirm rollback to Pre-V6 snapshot?'
                        : isAr ? 'هل تريد استعادة البيانات الافتراضية للمتحف؟ سيتم استبدال البيانات الحالية.' : 'Confirm resetting database to demo defaults?'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (confirmAction === 'rollback' ? void executeRollbackPreV6() : executeResetToDemo())}
                        className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                      >
                        {isAr ? 'تأكيد التنفيذ' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                      >
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                      {isAr ? 'النسخ التلقائية اليومية (آخر 7 أيام):' : 'Automatic Daily Snapshots (Rolling 7 Days):'}
                    </h4>
                    <button
                      type="button"
                      onClick={async () => {
                        const perm = await requestBrowserNotificationPermission();
                        setNotifPerm(perm);
                        setSettingsNotice({
                          type: perm === 'granted' ? 'success' : 'error',
                          msg:
                            perm === 'granted'
                              ? isAr
                                ? 'تم تفعيل إشعارات المتصفح الفورية'
                                : 'Browser push notifications enabled'
                              : isAr
                              ? 'إشعارات المتصفح غير مفعلة أو محجوبة'
                              : 'Browser notifications denied or unsupported',
                        });
                      }}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-[#D66926] text-[11px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Bell className="w-3.5 h-3.5 text-[#D66926]" />
                      <span>
                        {notifPerm === 'granted'
                          ? isAr ? 'إشعارات المتصفح: مفعّلة' : 'Browser Alerts: Enabled'
                          : isAr ? 'تفعيل إشعارات المتصفح' : 'Enable Browser Alerts'}
                      </span>
                    </button>
                  </div>

                  {dailySnapshots.length === 0 ? (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr ? 'يتم حفظ النسخة التلقائية الأولى في الخلفية كل 30 ثانية.' : 'Daily automatic snapshots are created automatically in the background.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {dailySnapshots.map((snap) => (
                        <div
                          key={snap.key}
                          className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold font-code">{snap.date}</div>
                            <div className="text-[10px] text-slate-500">
                              {snap.observationCount} {isAr ? 'ملاحظة' : 'snags'} · {snap.photoCount} {isAr ? 'صورة' : 'photos'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const restored = await restoreDailyBackupSnapshot(snap.key);
                              if (!restored) return;
                              onRestoreAllData({
                                observations: restored.observations,
                                dailyPhotos: restored.dailyPhotos,
                              });
                              setSettingsNotice({
                                type: 'success',
                                msg: isAr ? `تمت استعادة نسخة ${snap.date}` : `Restored snapshot ${snap.date}`,
                              });
                            }}
                            className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]"
                          >
                            {isAr ? 'استعادة' : 'Restore'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rolling 7 Auto-Snapshots (Workspace Full Safety Snapshots) */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-xs text-slate-900 dark:text-white">
                        {isAr ? 'اللقطات الاحتياطية التلقائية الكاملة (حد أقصى 7):' : 'Rolling Full Workspace Auto-Snapshots (Max 7):'}
                      </h4>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {isAr
                          ? 'تُحفظ تلقائياً عند التشغيل اليومي وقبل عمليات الاستيراد والدمج والاستعادة لحماية بياناتك.'
                          : 'Created on daily startup, before bulk imports, and automatically before any restore.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isAutoSnapBusy}
                      onClick={async () => {
                        setIsAutoSnapBusy(true);
                        try {
                          const created = await createAutoSnapshot(
                            {
                              project: projForm,
                              disciplines,
                              observations,
                              planningActivities,
                              dailyPhotos,
                              irMasters,
                              irTemplates,
                              whatsappQueue,
                              recycleBin,
                              auditLogs,
                              systemSettings,
                            },
                            'manual'
                          );
                          const refreshed = await listAutoSnapshots();
                          setAutoSnapshots(refreshed);
                          onLogAudit?.('export', created.label, 'Created manual workspace auto-snapshot');
                          setSettingsNotice({
                            type: 'success',
                            msg: isAr ? '✓ تم حفظ لقطة احتياطية كاملة للمساحة الآن' : '✓ Manual workspace snapshot saved',
                          });
                        } finally {
                          setIsAutoSnapBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isAr ? 'حفظ لقطة الآن' : 'Create Snapshot Now'}</span>
                    </button>
                  </div>

                  {autoSnapshots.length === 0 ? (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr ? 'لا توجد لقطات مسجلة بعد — اضغط "حفظ لقطة الآن" لإنشاء أول نقطة استرجاع.' : 'No workspace auto-snapshots yet.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {autoSnapshots.map((snap) => {
                        const isConfirming = confirmAutoSnapId === snap.id;
                        const reasonBadge =
                          snap.reason === 'daily_startup'
                            ? isAr ? 'تشغيل يومي' : 'Daily Startup'
                            : snap.reason === 'pre_import'
                            ? isAr ? 'قبل استيراد' : 'Pre-Import'
                            : snap.reason === 'pre_restore_safety'
                            ? isAr ? 'أمان ما قبل الاستعادة' : 'Pre-Restore Safety'
                            : isAr ? 'يدوي' : 'Manual';
                        return (
                          <div
                            key={snap.id}
                            className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900 dark:text-white truncate">{snap.label}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                                  {reasonBadge}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-code mt-0.5">
                                {snap.createdAt ? new Date(snap.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US') : ''} · {snap.counts.observations} {isAr ? 'ملاحظة' : 'obs'} · {snap.counts.dailyPhotos} {isAr ? 'صورة' : 'photos'} · {snap.counts.irMasters} IR
                              </div>
                            </div>

                            {isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isAutoSnapBusy}
                                  onClick={async () => {
                                    setIsAutoSnapBusy(true);
                                    try {
                                      const res = await restoreAutoSnapshot(snap.id, {
                                        project: projForm,
                                        disciplines,
                                        observations,
                                        planningActivities,
                                        dailyPhotos,
                                        irMasters,
                                        irTemplates,
                                        whatsappQueue,
                                        recycleBin,
                                        auditLogs,
                                        systemSettings,
                                      });
                                      onRestoreAllData(res.restoredData, { skipSafetySnapshot: true });
                                      const refreshed = await listAutoSnapshots();
                                      setAutoSnapshots(refreshed);
                                      setConfirmAutoSnapId(null);
                                      onLogAudit?.('restore', snap.label, 'Restored workspace auto-snapshot (pre-restore safety created)');
                                      setSettingsNotice({
                                        type: 'success',
                                        msg: isAr
                                          ? `✓ تمت استعادة "${snap.label}" مع حفظ لقطة أمان تلقائية للبيانات السابقة`
                                          : `✓ Restored "${snap.label}" (pre-restore safety snapshot saved)`,
                                      });
                                    } finally {
                                      setIsAutoSnapBusy(false);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px]"
                                >
                                  {isAr ? 'تأكيد الاستعادة' : 'Confirm Restore'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAutoSnapId(null)}
                                  className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]"
                                >
                                  {isAr ? 'إلغاء' : 'Cancel'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmAutoSnapId(snap.id)}
                                className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]"
                              >
                                {isAr ? 'استعادة' : 'Restore'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
};
