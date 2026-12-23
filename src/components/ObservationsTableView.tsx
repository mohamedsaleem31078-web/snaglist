import React, { useState, useEffect, useRef } from 'react';
import {
  Search, FileSpreadsheet, FileText, Printer,
  Download, Upload, Eye, Edit, Trash2, Copy, ChevronDown, ChevronUp,
  SlidersHorizontal, Image as ImageIcon, Palette, Layers,
  Table2, Columns3, LayoutPanelLeft, Camera, HardHat, MapPin, ShieldAlert, Clock,
  ArrowUpDown, ArrowUp, ArrowDown, Crosshair, FolderTree, Plus
} from 'lucide-react';
import {
  CustomTableColumn,
  Discipline,
  Observation,
  ObservationPriority,
  ObservationStatus,
  ProjectMetadata,
  ColumnVisibility,
  TeamWorkspaceRole,
} from '../types';
import { slugifyCustomColumnId } from '../utils/aiOrchestrator';
import { getStatusLabel, exportPlanWithPins, sortObservationPhotos } from '../utils/helpers';
import { broadcastCloseOtherDropdowns, useClickOutside } from '../hooks/useClickOutside';
import { exportObservationsXlsx } from '../utils/excelExportV6';
import { computeObservationSla, isObservationOverdue } from '../utils/slaTracker';
import {
  filterObservations,
  getReviewStageLabel,
  ObservationGroupBy,
  partitionObservations,
  resolveObservationReviewStage,
} from '../utils/observationFilters';
import { ExcelImportModal } from './ExcelImportModal';
import { SiteGpsMapModal } from './SiteGpsMapModal';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';

interface ObservationsTableViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  selectedDisciplineFilter?: string;
  selectedStatusFilter?: string;
  columnVisibility?: ColumnVisibility;
  onColumnVisibilityChange?: (cols: ColumnVisibility) => void;
  colorCodedRows?: boolean;
  onToggleColorCodedRows?: (enabled: boolean) => void;
  onSelectObservation: (obs: Observation) => void;
  onEditObservation: (obs: Observation) => void;
  onUpdateObservation?: (obs: Observation) => void;
  onLocateOnPlan?: (obs: Observation) => void;
  onDuplicateObservation?: (obs: Observation) => void;
  onDeleteObservation: (obsId: string) => void;
  onQuickStatusChange: (obsId: string, newStatus: ObservationStatus) => void;
  onOpenNewObservation: () => void;
  onOpenPrintModal: (filter?: { disciplineId?: string; status?: string }) => void;
  onExportCSV: () => void;
  onExportJSON: () => void;
  onImportJSON: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onImportObservations?: (imported: Observation[]) => void;
  onOpenContractorPortal?: () => void;
  availableContractors?: string[];
  userRole?: TeamWorkspaceRole;
  isClientMode?: boolean;
  onOpenDisciplineManager: () => void;
  customColumns?: CustomTableColumn[];
  onUpdateCustomColumns?: (cols: CustomTableColumn[]) => void;
  columnLabelOverrides?: Record<string, string>;
  onUpdateColumnLabelOverrides?: (overrides: Record<string, string>) => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
}

type ObservationsViewMode = 'table' | 'split' | 'board';
type SortField = 'default' | 'serial' | 'priority' | 'dueDate' | 'createdAt' | 'status';

const PRIORITY_WEIGHT: Record<ObservationPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_META: Record<ObservationPriority, { labelAr: string; labelEn: string; dot: string; cls: string }> = {
  critical: {
    labelAr: 'حرج',
    labelEn: 'Critical',
    dot: '#dc2626',
    cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30',
  },
  high: {
    labelAr: 'عاجل',
    labelEn: 'High',
    dot: '#d97706',
    cls: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30',
  },
  medium: {
    labelAr: 'متوسط',
    labelEn: 'Medium',
    dot: '#2563eb',
    cls: 'text-blue-700 dark:text-blue-300 bg-blue-500/10 border-blue-500/30',
  },
  low: {
    labelAr: 'بسيط',
    labelEn: 'Low',
    dot: '#64748b',
    cls: 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/30',
  },
};

function getDotColor(status: ObservationStatus): string {
  switch (status) {
    case 'closed':
      return '#059669';
    case 'verified':
      return '#2563eb';
    case 'in_progress':
      return '#0284c7';
    case 'reopened':
      return '#ea580c';
    case 'disputed':
      return '#64748b';
    default:
      return '#dc2626';
  }
}

export const ObservationsTableView: React.FC<ObservationsTableViewProps> = ({
  project,
  observations,
  disciplines,
  selectedDisciplineFilter = 'all',
  selectedStatusFilter = 'all',
  columnVisibility,
  onColumnVisibilityChange,
  colorCodedRows: controlledColorCodedRows,
  onToggleColorCodedRows,
  onSelectObservation,
  onEditObservation,
  onUpdateObservation,
  onLocateOnPlan,
  onDuplicateObservation,
  onDeleteObservation,
  onQuickStatusChange,
  onOpenPrintModal,
  onExportJSON,
  onImportJSON,
  onImportObservations,
  onOpenContractorPortal,
  availableContractors = [],
  userRole = 'consultant',
  isClientMode = false,
  onOpenDisciplineManager,
  customColumns = [],
  onUpdateCustomColumns,
  columnLabelOverrides = {},
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const canMutate = !isClientMode && userRole !== 'viewer';
  const canDelete = canMutate && userRole !== 'site_engineer';
  const [viewMode, setViewMode] = useState<ObservationsViewMode>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>(selectedDisciplineFilter);
  const [statusFilter, setStatusFilter] = useState<string>(selectedStatusFilter);
  const [priorityFilter, setPriorityFilter] = useState<ObservationPriority | 'all'>('all');
  const [groupBy, setGroupBy] = useState<ObservationGroupBy>('none');
  const [sortField, setSortField] = useState<SortField>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [splitSelectedId, setSplitSelectedId] = useState<string | null>(null);
  const [bulkContractor, setBulkContractor] = useState<string>('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<boolean>(false);

  useEffect(() => {
    setDisciplineFilter(selectedDisciplineFilter);
  }, [selectedDisciplineFilter]);

  useEffect(() => {
    setStatusFilter(selectedStatusFilter);
  }, [selectedStatusFilter]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showColumnPanel, setShowColumnPanel] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [isGpsMapOpen, setIsGpsMapOpen] = useState(false);
  const [localColorCodedRows, setLocalColorCodedRows] = useState(false);
  const colorCodedRows = controlledColorCodedRows !== undefined ? controlledColorCodedRows : localColorCodedRows;
  const setColorCodedRows = (updater: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof updater === 'function' ? updater(colorCodedRows) : updater;
    setLocalColorCodedRows(nextVal);
    onToggleColorCodedRows?.(nextVal);
  };
  const [onlyBeforeAfter, setOnlyBeforeAfter] = useState(false);
  const [expandedPhotoObsIds, setExpandedPhotoObsIds] = useState<Set<string>>(() => new Set());
  const [exportPhotoMode, setExportPhotoMode] = useState<'first' | 'all'>('first');
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<'date' | 'text' | 'number'>('date');
  const visibleCustomColumns = customColumns.filter((c) => c.visible !== false);
  const getHeaderLabel = (key: string, defaultAr: string, defaultEn: string) =>
    columnLabelOverrides[key] || (isAr ? defaultAr : defaultEn);

  const toggleExpandRowPhotos = (obsId: string) => {
    setExpandedPhotoObsIds((prev) => {
      const next = new Set(prev);
      if (next.has(obsId)) next.delete(obsId);
      else next.add(obsId);
      return next;
    });
  };

  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const columnPanelRef = useRef<HTMLDivElement | null>(null);

  useClickOutside(optionsMenuRef, showOptionsMenu, () => setShowOptionsMenu(false), 'tbl-options');
  useClickOutside(columnPanelRef, showColumnPanel, () => setShowColumnPanel(false), 'tbl-cols');

  const [localCols, setLocalCols] = useState<ColumnVisibility>({
    serial: true,
    discipline: true,
    subDiscipline: true,
    location: true,
    description: true,
    contractor: false,
    assignedTo: true,
    photos: true,
    priority: true,
    status: true,
    createdAt: true,
    closedAt: true,
    dueDate: true,
    inspector: false,
    actions: true,
  });

  const cols = columnVisibility
    ? {
        ...localCols,
        ...columnVisibility,
        subDiscipline: columnVisibility.subDiscipline ?? true,
        assignedTo: columnVisibility.assignedTo ?? true,
        dueDate: columnVisibility.dueDate ?? true,
        priority: columnVisibility.priority ?? true,
      }
    : localCols;

  const updateCols = (updater: (prev: ColumnVisibility) => ColumnVisibility) => {
    const next = updater(cols);
    setLocalCols(next);
    onColumnVisibilityChange?.(next);
  };

  const discMap = new Map(disciplines.map((d) => [d.id, d]));

  const contractorChoices = Array.from(
    new Set(
      [
        ...availableContractors,
        ...observations.map((o) => o.contractor || o.assignedTo || '').filter(Boolean),
      ]
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );

  const statusCounts = {
    all: observations.length,
    open: observations.filter((o) => o.status === 'open').length,
    in_progress: observations.filter((o) => o.status === 'in_progress').length,
    verified: observations.filter((o) => o.status === 'verified').length,
    closed: observations.filter((o) => o.status === 'closed').length,
    disputed: observations.filter((o) => o.status === 'disputed').length,
    reopened: observations.filter((o) => o.status === 'reopened').length,
    overdue: observations.filter((o) => isObservationOverdue(o)).length,
  };

  const beforeAfterCount = observations.filter(
    (o) => o.photos?.some((p) => p.stage !== 'after') && o.photos?.some((p) => p.stage === 'after')
  ).length;

  const baseFiltered = filterObservations(observations, {
    disciplineId: disciplineFilter,
    status: statusFilter,
    priority: priorityFilter,
    onlyBeforeAfter,
    searchQuery,
  });

  const filtered =
    sortField === 'default'
      ? baseFiltered
      : [...baseFiltered].sort((a, b) => {
          const mul = sortDir === 'asc' ? 1 : -1;
          if (sortField === 'serial') {
            return a.serialNumber.localeCompare(b.serialNumber, undefined, { numeric: true }) * mul;
          }
          if (sortField === 'priority') {
            const pa = PRIORITY_WEIGHT[a.priority || 'medium'] ?? 2;
            const pb = PRIORITY_WEIGHT[b.priority || 'medium'] ?? 2;
            return (pa - pb) * mul;
          }
          if (sortField === 'dueDate') {
            const da = a.dueDate || computeObservationSla(a).dueDateIso;
            const db = b.dueDate || computeObservationSla(b).dueDateIso;
            return da.localeCompare(db) * mul;
          }
          if (sortField === 'createdAt') {
            return (a.createdAt || '').localeCompare(b.createdAt || '') * mul;
          }
          if (sortField === 'status') {
            return (a.status || '').localeCompare(b.status || '') * mul;
          }
          return 0;
        });

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDir === 'desc') setSortDir('asc');
      else {
        setSortField('default');
        setSortDir('desc');
      }
    } else {
      setSortField(field);
      setSortDir(field === 'priority' ? 'desc' : 'asc');
    }
  };

  const groupedPartitions = partitionObservations(filtered, groupBy, disciplines, language);

  const activeSplitObs =
    filtered.find((o) => o.id === splitSelectedId) || filtered[0] || null;

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((o) => o.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkStatusChange = (newStatus: ObservationStatus) => {
    if (selectedIds.length === 0) return;
    selectedIds.forEach((id) => onQuickStatusChange(id, newStatus));
    setSelectedIds([]);
  };

  const handleBulkPriorityChange = (nextPriority: ObservationPriority) => {
    if (selectedIds.length === 0 || !onUpdateObservation) return;
    const selectedSet = new Set(selectedIds);
    observations.forEach((o) => {
      if (selectedSet.has(o.id)) {
        onUpdateObservation({ ...o, priority: nextPriority, updatedAt: new Date().toISOString() });
      }
    });
    setTableNotice(
      isAr
        ? `تم تحديث أولوية ${selectedIds.length} ملاحظة إلى ${PRIORITY_META[nextPriority].labelAr}`
        : `Updated priority for ${selectedIds.length} observations`
    );
    setTimeout(() => setTableNotice(null), 3000);
    setSelectedIds([]);
  };

  const handleBulkContractorAssign = (contractorName: string) => {
    if (selectedIds.length === 0 || !onUpdateObservation || !contractorName.trim()) return;
    const selectedSet = new Set(selectedIds);
    observations.forEach((o) => {
      if (selectedSet.has(o.id)) {
        onUpdateObservation({
          ...o,
          contractor: contractorName.trim(),
          assignedTo: contractorName.trim(),
          updatedAt: new Date().toISOString(),
        });
      }
    });
    setBulkContractor('');
    setTableNotice(
      isAr
        ? `تم إسناد ${selectedIds.length} ملاحظة إلى: ${contractorName.trim()}`
        : `Assigned ${selectedIds.length} items to ${contractorName.trim()}`
    );
    setTimeout(() => setTableNotice(null), 3000);
    setSelectedIds([]);
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0 || !canDelete) return;
    selectedIds.forEach((id) => onDeleteObservation(id));
    setConfirmBulkDelete(false);
    setSelectedIds([]);
  };

  const handleExportPlanPng = async () => {
    setShowOptionsMenu(false);
    try {
      await exportPlanWithPins(project.blueprintUrl, filtered, disciplines, project.projectNameAr, project.drawingNumber);
    } catch {
      setTableNotice(isAr ? 'تعذر تصدير صورة المخطط' : 'Failed to export plan PNG');
      setTimeout(() => setTableNotice(null), 3000);
    }
  };

  const boardColumns: Array<{ id: ObservationStatus; labelAr: string; labelEn: string; dot: string }> = [
    { id: 'open', labelAr: 'مفتوحة', labelEn: 'Open', dot: '#dc2626' },
    { id: 'in_progress', labelAr: 'قيد المعالجة', labelEn: 'In Progress', dot: '#0284c7' },
    { id: 'verified', labelAr: 'تم الفحص', labelEn: 'Verified', dot: '#2563eb' },
    { id: 'reopened', labelAr: 'أعيد فتحها', labelEn: 'Reopened', dot: '#ea580c' },
    { id: 'closed', labelAr: 'مغلقة', labelEn: 'Closed', dot: '#059669' },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--background)] text-[var(--foreground)]" dir={isAr ? 'rtl' : 'ltr'}>
      {/* 1. Unified Edge-to-Edge WorkspaceSubBar */}
      <WorkspaceSubBar
        language={language}
        onBack={onBack}
        tabs={[
          { id: 'table', label: isAr ? 'جدول' : 'Table', icon: <Table2 className="w-3.5 h-3.5" /> },
          { id: 'split', label: isAr ? 'معاينة' : 'Split', icon: <LayoutPanelLeft className="w-3.5 h-3.5" /> },
          { id: 'board', label: isAr ? 'كانبان' : 'Board', icon: <Columns3 className="w-3.5 h-3.5" /> },
        ]}
        activeTabId={viewMode}
        onSelectTab={(id) => setViewMode(id as ObservationsViewMode)}
        startExtra={
          <span className="text-xs font-code text-[var(--muted-foreground)] tabular-nums">
            {filtered.length} / {observations.length}
          </span>
        }
        endControls={
          <div className="relative" ref={optionsMenuRef}>
            <button
              type="button"
              onClick={() => {
                const next = !showOptionsMenu;
                if (next) broadcastCloseOtherDropdowns('tbl-options');
                setShowOptionsMenu(next);
              }}
              className="btn-press px-2.5 h-7 rounded-md bg-[var(--card)] hover:bg-[var(--muted)] border border-[var(--border)] text-[var(--foreground)] font-medium text-xs flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 gem-accent-text" />
              <span>{isAr ? 'خيارات وتصدير' : 'Export & Columns'}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showOptionsMenu ? 'rotate-180' : ''}`} />
            </button>

            {showOptionsMenu && (
              <div className="absolute end-0 top-full mt-1.5 w-64 bg-[var(--card)] border border-[var(--border)] rounded-lg shadow-[var(--shadow-pop)] p-1.5 z-40 text-xs space-y-0.5">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {isAr ? 'تصدير وطباعة الجدول' : 'Export & Print'}
                </div>
                <button
                  onClick={() => {
                    onOpenPrintModal({ disciplineId: disciplineFilter, status: statusFilter });
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isAr ? 'طباعة التقرير المعتمد / PDF' : 'Print Official / PDF'}</span>
                </button>
                <div className="px-2.5 py-1 flex items-center justify-between gap-1 text-[10px]">
                  <span className="font-semibold text-slate-500">{isAr ? 'صور التصدير:' : 'Export Photos:'}</span>
                  <div className="inline-flex rounded border border-[var(--border)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExportPhotoMode('first')}
                      className={`px-1.5 py-0.5 font-semibold ${exportPhotoMode === 'first' ? 'gem-accent-bg text-white' : 'text-[var(--muted-foreground)]'}`}
                    >
                      {isAr ? 'أول صورة' : 'First'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportPhotoMode('all')}
                      className={`px-1.5 py-0.5 font-semibold ${exportPhotoMode === 'all' ? 'gem-accent-bg text-white' : 'text-[var(--muted-foreground)]'}`}
                    >
                      {isAr ? 'الكل' : 'All'}
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => {
                    void exportObservationsXlsx(filtered, disciplines, project, language, {
                      colorCodedRows,
                      photoMode: exportPhotoMode,
                      customColumns: visibleCustomColumns,
                      columnLabelOverrides,
                    });
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isAr ? 'تصدير Excel بالصور (.xlsx)' : 'Export Excel (.xlsx)'}</span>
                </button>
                <button
                  onClick={async () => {
                    setShowOptionsMenu(false);
                    const { exportObservationsToDocx } = await import('../utils/wordExportV6');
                    await exportObservationsToDocx(filtered, disciplines, project, language, {
                      photoMode: exportPhotoMode,
                    });
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                </button>
                <button
                  onClick={handleExportPlanPng}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isAr ? 'تصدير المخطط بالرموز (PNG)' : 'Export Annotated Plan PNG'}</span>
                </button>

                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {isAr ? 'تخصيص الجدول والبيانات' : 'Table & Data'}
                </div>
                <button
                  onClick={() => {
                    setShowColumnPanel((p) => !p);
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 gem-accent-text" />
                  <span>{isAr ? 'تخصيص الأعمدة الظاهرة' : 'Column Visibility'}</span>
                </button>
                <button
                  onClick={() => {
                    setColorCodedRows((p) => !p);
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    <Palette className="w-3.5 h-3.5 text-blue-600" />
                    <span>{isAr ? 'تلوين الصفوف بالتخصص' : 'Color-Code by Discipline'}</span>
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                      colorCodedRows
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {colorCodedRows ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  onClick={() => {
                    onOpenDisciplineManager();
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <Layers className="w-3.5 h-3.5 gem-accent-text" />
                  <span>{isAr ? 'إدارة البنود وأنواعها' : 'Manage Disciplines'}</span>
                </button>

                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                {canMutate && onImportObservations && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsExcelImportOpen(true);
                      setShowOptionsMenu(false);
                    }}
                    className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#D66926]" />
                    <span>{isAr ? 'استيراد Excel / CSV' : 'Import Excel / CSV'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsGpsMapOpen(true);
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isAr ? 'خريطة GPS الميدانية' : 'Field GPS Map'}</span>
                </button>
                {onOpenContractorPortal && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOptionsMenu(false);
                      onOpenContractorPortal();
                    }}
                    className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                  >
                    <HardHat className="w-3.5 h-3.5 text-amber-600" />
                    <span>{isAr ? 'بوابة المقاول والتلافي' : 'Contractor Portal'}</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    onExportJSON();
                    setShowOptionsMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isAr ? 'نسخة احتياطية JSON' : 'Backup JSON'}</span>
                </button>
                {canMutate && (
                  <label className="w-full text-start px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>{isAr ? 'استيراد نسخة احتياطية' : 'Import JSON'}</span>
                    <input
                      type="file"
                      accept=".gemdata,.json"
                      onChange={(e) => {
                        onImportJSON(e);
                        setShowOptionsMenu(false);
                      }}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            )}

            {showColumnPanel && (
              <div
                ref={columnPanelRef}
                className="absolute end-0 top-full mt-1.5 w-64 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-3 z-50 text-xs space-y-1.5 max-h-[75vh] overflow-y-auto"
              >
                <div className="font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center justify-between">
                  <span>{isAr ? 'إظهار وإدارة الأعمدة' : 'Manage Columns'}</span>
                  <button onClick={() => setShowColumnPanel(false)} className="text-slate-400 hover:text-slate-800 dark:hover:text-white">
                    ✕
                  </button>
                </div>
                {[
                  { key: 'serial' as const, label: getHeaderLabel('serial', 'ID (السيريال)', 'Serial ID') },
                  { key: 'discipline' as const, label: getHeaderLabel('discipline', 'البند', 'Discipline') },
                  { key: 'subDiscipline' as const, label: getHeaderLabel('subDiscipline', 'نوع البند', 'Sub-Discipline') },
                  { key: 'location' as const, label: getHeaderLabel('location', 'الموقع', 'Location Zone') },
                  { key: 'assignedTo' as const, label: getHeaderLabel('assignedTo', 'المكلف / المقاول', 'Assignee') },
                  { key: 'description' as const, label: getHeaderLabel('description', 'الوصف', 'Description') },
                  { key: 'photos' as const, label: getHeaderLabel('photos', 'الصور', 'Photos') },
                  { key: 'priority' as const, label: getHeaderLabel('priority', 'الأولوية', 'Priority') },
                  { key: 'status' as const, label: getHeaderLabel('status', 'الحالة', 'Status') },
                  { key: 'dueDate' as const, label: getHeaderLabel('dueDate', 'الموعد المستهدف', 'Due Date') },
                  { key: 'createdAt' as const, label: getHeaderLabel('createdAt', 'تاريخ الرصد', 'Created Date') },
                  { key: 'closedAt' as const, label: getHeaderLabel('closedAt', 'تاريخ الإغلاق', 'Closed Date') },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 p-1 rounded">
                    <input
                      type="checkbox"
                      checked={cols[item.key] !== false}
                      onChange={(e) => updateCols((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                      className="accent-blue-600"
                    />
                    <span className="truncate">{item.label}</span>
                  </label>
                ))}

                {customColumns.length > 0 && (
                  <div className="pt-1.5 mt-1 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? 'الأعمدة المخصصة:' : 'Custom Columns:'}
                    </div>
                    {customColumns.map((cc) => (
                      <div key={cc.id} className="flex items-center justify-between gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 p-1 rounded">
                        <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={cc.visible !== false}
                            onChange={(e) =>
                              onUpdateCustomColumns?.(
                                customColumns.map((item) =>
                                  item.id === cc.id ? { ...item, visible: e.target.checked } : item
                                )
                              )
                            }
                            className="accent-blue-600 shrink-0"
                          />
                          <span className="truncate">{isAr ? cc.labelAr : cc.labelEn}</span>
                        </label>
                        {canMutate && onUpdateCustomColumns && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCustomColumns(customColumns.filter((item) => item.id !== cc.id))
                            }
                            className="text-rose-500 hover:text-rose-700 p-0.5 shrink-0"
                            title={isAr ? 'حذف العمود' : 'Remove column'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {canMutate && onUpdateCustomColumns && (
                  <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {isAr ? '+ إضافة عمود جديد:' : '+ Add Custom Column:'}
                    </div>
                    <input
                      type="text"
                      value={newColLabel}
                      onChange={(e) => setNewColLabel(e.target.value)}
                      placeholder={isAr ? 'مثال: تاريخ بداية البند' : 'e.g. Item Start Date'}
                      className="w-full h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] focus:outline-none focus:border-blue-500"
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        value={newColType}
                        onChange={(e) => setNewColType(e.target.value as 'date' | 'text' | 'number')}
                        className="flex-1 h-7 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                      >
                        <option value="date">{isAr ? 'تاريخ' : 'Date'}</option>
                        <option value="text">{isAr ? 'نص' : 'Text'}</option>
                        <option value="number">{isAr ? 'رقم' : 'Number'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const label = newColLabel.trim();
                          if (!label) return;
                          const id = slugifyCustomColumnId(label);
                          const nextList = [
                            ...customColumns.filter((c) => c.id !== id),
                            { id, labelAr: label, labelEn: label, type: newColType, visible: true },
                          ];
                          onUpdateCustomColumns(nextList);
                          setNewColLabel('');
                        }}
                        className="h-7 px-2.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isAr ? 'إضافة' : 'Add'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        }
        secondaryRow={
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            {/* Status Segment Bar */}
            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'all', labelAr: 'الكل', labelEn: 'All', count: statusCounts.all },
                { id: 'open', labelAr: 'مفتوحة', labelEn: 'Open', count: statusCounts.open },
                { id: 'in_progress', labelAr: 'قيد المعالجة', labelEn: 'In Progress', count: statusCounts.in_progress },
                { id: 'verified', labelAr: 'تم الفحص', labelEn: 'Verified', count: statusCounts.verified },
                { id: 'closed', labelAr: 'مغلقة', labelEn: 'Closed', count: statusCounts.closed },
                { id: 'overdue', labelAr: 'متأخرة', labelEn: 'Overdue', count: statusCounts.overdue, isOverdueTab: true },
                { id: 'disputed', labelAr: 'متنازع عليها', labelEn: 'Disputed', count: statusCounts.disputed },
                { id: 'reopened', labelAr: 'أعيد فتحها', labelEn: 'Reopened', count: statusCounts.reopened },
              ].map((tab) => {
                const active = statusFilter === tab.id;
                const overdueHighlight = 'isOverdueTab' in tab && tab.isOverdueTab && tab.count > 0 && !active;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[var(--foreground)] text-[var(--background)] shadow-xs'
                        : overdueHighlight
                        ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20'
                        : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <span>{isAr ? tab.labelAr : tab.labelEn}</span>
                    <span className={`font-mono text-[11px] tabular-nums ${active ? 'opacity-80' : 'text-[var(--muted-foreground)]'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Discipline Filters */}
            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative min-w-[200px] flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isAr ? 'بحث بالرقم، الوصف، الموقع...' : 'Filter ID, description, zone...'}
                  className="w-full h-7 bg-[var(--card)] border border-[var(--border)] rounded-md ps-8 pe-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <button
                type="button"
                onClick={() => setOnlyBeforeAfter((v) => !v)}
                className={`h-7 px-2.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  onlyBeforeAfter
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-[var(--card)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--muted)]'
                }`}
              >
                <span>{isAr ? 'قبل / بعد' : 'Before / After'}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-85">{beforeAfterCount}</span>
              </button>

              {(() => {
                const multiPhotoIds = filtered.filter((o) => (o.photos?.length || 0) > 1).map((o) => o.id);
                const allExpanded = multiPhotoIds.length > 0 && multiPhotoIds.every((id) => expandedPhotoObsIds.has(id));
                if (multiPhotoIds.length === 0) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (allExpanded) {
                        setExpandedPhotoObsIds(new Set());
                      } else {
                        setExpandedPhotoObsIds(new Set(multiPhotoIds));
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      allExpanded
                        ? 'gem-accent-bg text-white border-transparent'
                        : 'bg-[var(--card)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--muted)]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {allExpanded
                        ? isAr ? 'طي كل الصور' : 'Collapse Photos'
                        : isAr ? 'توسيع كل الصور' : 'Expand All Photos'}
                    </span>
                  </button>
                );
              })()}

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as ObservationPriority | 'all')}
                className="h-7 bg-[var(--card)] border border-[var(--border)] rounded-md px-2 text-xs text-[var(--foreground)] font-medium focus:outline-none focus:border-[var(--primary)]"
                aria-label={isAr ? 'تصفية بالأولوية' : 'Filter priority'}
              >
                <option value="all">{isAr ? 'كل الأولويات' : 'All Priorities'}</option>
                <option value="critical">{isAr ? 'حرج (Critical)' : 'Critical'}</option>
                <option value="high">{isAr ? 'عاجل (High)' : 'High'}</option>
                <option value="medium">{isAr ? 'متوسط (Medium)' : 'Medium'}</option>
                <option value="low">{isAr ? 'بسيط (Low)' : 'Low'}</option>
              </select>

              <div className="inline-flex items-center h-7 bg-[var(--card)] border border-[var(--border)] rounded-md px-1.5 gap-1">
                <FolderTree className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" />
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as ObservationGroupBy)}
                  className="bg-transparent text-xs text-[var(--foreground)] font-medium focus:outline-none"
                  aria-label={isAr ? 'تجميع حسب' : 'Group by'}
                >
                  <option value="none" className="bg-[var(--card)]">{isAr ? 'بدون تجميع' : 'No Group'}</option>
                  <option value="zone" className="bg-[var(--card)]">{isAr ? 'تجميع: الموقع' : 'Group: Zone'}</option>
                  <option value="discipline" className="bg-[var(--card)]">{isAr ? 'تجميع: البند' : 'Group: Discipline'}</option>
                  <option value="contractor" className="bg-[var(--card)]">{isAr ? 'تجميع: المقاول' : 'Group: Contractor'}</option>
                  <option value="priority" className="bg-[var(--card)]">{isAr ? 'تجميع: الأولوية' : 'Group: Priority'}</option>
                  <option value="overdue" className="bg-[var(--card)]">{isAr ? 'تجميع: التأخير SLA' : 'Group: SLA'}</option>
                </select>
              </div>

              <select
                value={disciplineFilter}
                onChange={(e) => setDisciplineFilter(e.target.value)}
                className="h-7 bg-[var(--card)] border border-[var(--border)] rounded-md px-2 text-xs text-[var(--foreground)] font-medium focus:outline-none focus:border-[var(--primary)]"
              >
                <option value="all">{isAr ? `كافة البنود (${disciplines.length})` : 'All Disciplines'}</option>
                {disciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} - {isAr ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        }
      />

      {tableNotice && (
        <div className="bg-[var(--primary-soft)] border-b border-[var(--border)] text-[var(--foreground)] px-4 sm:px-6 py-2 text-xs font-medium flex items-center justify-between">
          <span>{tableNotice}</span>
          <button type="button" onClick={() => setTableNotice(null)}>✕</button>
        </div>
      )}

      {/* VIEW MODE 1: EDGE-TO-EDGE DENSE TABLE */}
      {viewMode === 'table' && (
        <div id="obs-table-export-root" className="flex-1 bg-[var(--card)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--muted)]/60 text-[var(--muted-foreground)] font-semibold border-b border-[var(--border)] text-[11px]">
                  <th className="py-2.5 px-3 text-center w-10 no-print">
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                      onChange={toggleSelectAll}
                      className="accent-[var(--primary)] cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-2.5 text-center w-10 whitespace-nowrap font-mono">{isAr ? 'م' : '#'}</th>
                  {cols.serial && (
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('serial')} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
                        <span>{getHeaderLabel('serial', 'ID', 'ID')}</span>
                        {sortField === 'serial' ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
                      </button>
                    </th>
                  )}
                  {cols.discipline && <th className="py-2.5 px-3 text-right whitespace-nowrap">{getHeaderLabel('discipline', 'البند', 'Discipline')}</th>}
                  {cols.subDiscipline !== false && <th className="py-2.5 px-3 text-right whitespace-nowrap">{getHeaderLabel('subDiscipline', 'نوع البند', 'Sub-Discipline')}</th>}
                  {cols.location && <th className="py-2.5 px-3 text-right whitespace-nowrap">{getHeaderLabel('location', 'الموقع', 'Location')}</th>}
                  {cols.assignedTo !== false && <th className="py-2.5 px-3 text-right whitespace-nowrap">{getHeaderLabel('assignedTo', 'المكلف', 'Assignee')}</th>}
                  {cols.description && <th className="py-2.5 px-3 text-right">{getHeaderLabel('description', 'الوصف', 'Description')}</th>}
                  {cols.photos && <th className="py-2.5 px-3 text-center whitespace-nowrap">{getHeaderLabel('photos', 'الصور', 'Photos')}</th>}
                  {cols.priority !== false && (
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('priority')} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
                        <span>{getHeaderLabel('priority', 'الأولوية', 'Priority')}</span>
                        {sortField === 'priority' ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
                      </button>
                    </th>
                  )}
                  {cols.status && (
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
                        <span>{getHeaderLabel('status', 'الحالة', 'Status')}</span>
                        {sortField === 'status' ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
                      </button>
                    </th>
                  )}
                  {cols.dueDate !== false && (
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('dueDate')} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
                        <span>{getHeaderLabel('dueDate', 'الموعد المستهدف', 'Due Date')}</span>
                        {sortField === 'dueDate' ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
                      </button>
                    </th>
                  )}
                  {cols.createdAt !== false && (
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('createdAt')} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
                        <span>{getHeaderLabel('createdAt', 'تاريخ الرصد', 'Created')}</span>
                        {sortField === 'createdAt' ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-40" />}
                      </button>
                    </th>
                  )}
                  {cols.closedAt !== false && <th className="py-2.5 px-3 text-center whitespace-nowrap">{getHeaderLabel('closedAt', 'تاريخ الإغلاق', 'Closed')}</th>}
                  {visibleCustomColumns.map((cc) => (
                    <th key={cc.id} className="py-2.5 px-3 text-center whitespace-nowrap bg-blue-50/40 dark:bg-blue-950/20 text-blue-800 dark:text-blue-200">
                      {isAr ? cc.labelAr : cc.labelEn}
                    </th>
                  ))}
                  {cols.actions && <th className="py-2.5 px-3 text-center whitespace-nowrap no-print">{isAr ? 'الإجراءات' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={16 + visibleCustomColumns.length} className="py-16 text-center text-slate-400">
                      <p className="text-sm font-medium">{isAr ? 'لا توجد ملاحظات تطابق معايير البحث' : 'No observations found'}</p>
                    </td>
                  </tr>
                ) : (
                  (groupBy === 'none'
                    ? [{ key: 'all', label: '', items: filtered.slice(0, visibleLimit) }]
                    : groupedPartitions
                  ).map((partition) => (
                    <React.Fragment key={partition.key}>
                      {groupBy !== 'none' && (
                        <tr className="bg-[var(--muted)]/90 border-y border-[var(--border)]">
                          <td colSpan={16 + visibleCustomColumns.length} className="py-2 px-3 text-start">
                            <div className="flex items-center justify-between text-xs font-semibold text-[var(--foreground)]">
                              <span>{partition.label}</span>
                              <span className="font-code text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                {partition.items.length}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                      {partition.items.map((obs, idx) => {
                    const disc = discMap.get(obs.disciplineId);
                    const isSelected = selectedIds.includes(obs.id);
                    const statusInfo = getStatusLabel(obs.status);

                    return (
                      <tr
                        key={obs.id}
                        className={`hover:bg-[var(--primary-soft)]/50 transition-colors ${
                          isSelected ? 'bg-[var(--primary-soft)]' : ''
                        }`}
                        style={colorCodedRows && disc ? { backgroundColor: `${disc.color}16` } : undefined}
                      >
                        <td className="py-2.5 px-3 text-center no-print">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(obs.id)}
                            className="accent-[var(--primary)] cursor-pointer"
                          />
                        </td>

                        <td className="py-2.5 px-2.5 text-center font-mono text-[var(--muted-foreground)] tabular-nums whitespace-nowrap">
                          {idx + 1}
                        </td>

                        {cols.serial && (
                          <td className="py-2.5 px-3 font-mono font-semibold text-[var(--foreground)] whitespace-nowrap">
                            <button onClick={() => onSelectObservation(obs)} className="hover:text-[var(--primary)] text-right">
                              {obs.serialNumber}
                            </button>
                          </td>
                        )}

                        {cols.discipline && (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: disc?.color || '#2563eb' }}
                              />
                              <span>{disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}</span>
                            </span>
                          </td>
                        )}

                        {cols.subDiscipline !== false && (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {obs.subDiscipline ? (
                              <span className="text-slate-600 dark:text-slate-300 text-xs">{obs.subDiscipline}</span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-700">-</span>
                            )}
                          </td>
                        )}

                        {cols.location && (
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {obs.locationZone}
                          </td>
                        )}

                        {cols.assignedTo !== false && (
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap text-xs">
                            {obs.assignedTo || obs.contractor || <span className="text-slate-300 dark:text-slate-700">-</span>}
                          </td>
                        )}

                        {cols.description && (
                          <td className="py-2.5 px-3 max-w-md">
                            <div
                              onClick={() => onSelectObservation(obs)}
                              className="font-medium text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer truncate"
                            >
                              {obs.title}
                            </div>
                            {obs.description && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {obs.description}
                              </p>
                            )}
                          </td>
                        )}

                        {cols.photos && (
                          <td className="py-2 px-3 text-center align-top whitespace-nowrap">
                            {obs.photos?.length > 0 ? (() => {
                              const sortedPhotos = sortObservationPhotos(obs.photos);
                              const hasMultiple = sortedPhotos.length > 1;
                              const isExpanded = expandedPhotoObsIds.has(obs.id);
                              const coverPhoto = sortedPhotos[0];

                              const renderThumbCard = (
                                ph: typeof coverPhoto,
                                showOverlayCount: boolean,
                                onCardClick: () => void = () => onSelectObservation(obs)
                              ) => {
                                const stage = ph.stage === 'after' ? 'after' : ph.stage === 'reopen' ? 'reopen' : 'before';
                                const tagBg =
                                  stage === 'after'
                                    ? 'bg-emerald-700/90'
                                    : stage === 'reopen'
                                    ? 'bg-orange-600/90'
                                    : 'bg-slate-900/85';
                                const tagText =
                                  stage === 'after'
                                    ? (isAr ? 'بعد' : 'After')
                                    : stage === 'reopen'
                                    ? (isAr ? 'إعادة' : 'Reopen')
                                    : (isAr ? 'قبل' : 'Before');
                                const phSrc = (ph.thumbnailUrl || ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl || '').trim();
                                return (
                                  <button
                                    key={ph.id}
                                    type="button"
                                    onClick={onCardClick}
                                    className="relative w-20 h-14 rounded-md overflow-hidden border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 shadow-sm hover:border-blue-500 transition-colors block"
                                    title={
                                      showOverlayCount
                                        ? (isAr ? 'عرض باقي الصور المكدسة' : 'Expand stacked photos')
                                        : ph.caption || (isAr ? 'عرض الصورة' : 'View photo')
                                    }
                                  >
                                    {phSrc ? (
                                      <img
                                        src={phSrc}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : null}
                                    <span className={`absolute bottom-0 inset-x-0 ${tagBg} text-white text-[9px] leading-tight text-center font-semibold py-0.5`}>
                                      {tagText}
                                    </span>
                                    {showOverlayCount && (
                                      <span className="absolute top-0.5 end-0.5 bg-slate-950/85 text-white text-[9px] font-code font-bold px-1 py-0.5 rounded">
                                        1/{sortedPhotos.length}
                                      </span>
                                    )}
                                  </button>
                                );
                              };

                              if (!hasMultiple) {
                                return (
                                  <div className="inline-flex flex-col items-center">
                                    {renderThumbCard(coverPhoto, false)}
                                  </div>
                                );
                              }

                              if (!isExpanded) {
                                return (
                                  <div className="inline-flex flex-col items-center">
                                    <div className="relative pb-1.5 pe-1.5">
                                      {sortedPhotos.length >= 3 && (
                                        <div className="absolute inset-x-1 bottom-0 top-1.5 translate-x-1 translate-y-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 pointer-events-none" />
                                      )}
                                      <div className="absolute inset-x-0.5 bottom-0.5 top-1 translate-x-0.5 translate-y-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 pointer-events-none" />
                                      <div className="relative z-10">
                                        {renderThumbCard(coverPhoto, true, () => toggleExpandRowPhotos(obs.id))}
                                      </div>
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div className="inline-flex flex-col items-center gap-1.5 p-1 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20">
                                  {sortedPhotos.map((ph) => renderThumbCard(ph, false))}
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandRowPhotos(obs.id)}
                                    aria-label={isAr ? 'طي الصور' : 'Collapse photos'}
                                    title={isAr ? 'طي الصور' : 'Collapse photos'}
                                    className="w-full h-5 rounded bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
                                  >
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })() : (
                              <span className="text-slate-300 dark:text-slate-700 text-[10px]">-</span>
                            )}
                          </td>
                        )}

                        {cols.priority !== false && (() => {
                          const pKey: ObservationPriority = obs.priority || 'medium';
                          const pMeta = PRIORITY_META[pKey];
                          return (
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              {canMutate && onUpdateObservation ? (
                                <select
                                  value={pKey}
                                  onChange={(e) =>
                                    onUpdateObservation({
                                      ...obs,
                                      priority: e.target.value as ObservationPriority,
                                      updatedAt: new Date().toISOString(),
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer focus:outline-none ${pMeta.cls}`}
                                  aria-label={isAr ? 'الأولوية' : 'Priority'}
                                >
                                  <option value="critical" className="bg-[var(--card)] text-[var(--foreground)]">{isAr ? 'حرج' : 'Critical'}</option>
                                  <option value="high" className="bg-[var(--card)] text-[var(--foreground)]">{isAr ? 'عاجل' : 'High'}</option>
                                  <option value="medium" className="bg-[var(--card)] text-[var(--foreground)]">{isAr ? 'متوسط' : 'Medium'}</option>
                                  <option value="low" className="bg-[var(--card)] text-[var(--foreground)]">{isAr ? 'بسيط' : 'Low'}</option>
                                </select>
                              ) : (
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${pMeta.cls}`}>
                                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: pMeta.dot }} />
                                  {isAr ? pMeta.labelAr : pMeta.labelEn}
                                </span>
                              )}
                            </td>
                          );
                        })()}

                        {cols.status && (() => {
                          const sla = computeObservationSla(obs);
                          const stageMeta = getReviewStageLabel(resolveObservationReviewStage(obs), language);
                          return (
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex flex-col items-center gap-1">
                                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                  <span className="size-1.5 rounded-full shrink-0" style={{ backgroundColor: getDotColor(obs.status) }} />
                                  <select
                                    value={obs.status}
                                    disabled={!canMutate}
                                    onChange={(e) => onQuickStatusChange(obs.id, e.target.value as ObservationStatus)}
                                    className="bg-transparent text-[11px] font-medium text-slate-800 dark:text-slate-100 cursor-pointer focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                                    aria-label={isAr ? statusInfo.textAr : statusInfo.textEn}
                                  >
                                    <option value="open" className="bg-white dark:bg-slate-900">{isAr ? 'مفتوحة' : 'Open'}</option>
                                    <option value="in_progress" className="bg-white dark:bg-slate-900">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
                                    <option value="verified" className="bg-white dark:bg-slate-900">{isAr ? 'تم الفحص' : 'Verified'}</option>
                                    <option value="closed" className="bg-white dark:bg-slate-900">{isAr ? 'مغلقة' : 'Closed'}</option>
                                    <option value="reopened" className="bg-white dark:bg-slate-900">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                                    <option value="disputed" className="bg-white dark:bg-slate-900">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                                  </select>
                                </div>
                                {obs.reviewStage && obs.reviewStage !== 'open' && (
                                  <span className={`px-1.5 py-0.2 rounded border text-[9px] font-semibold ${stageMeta.toneClass}`}>
                                    {stageMeta.label}
                                  </span>
                                )}
                                {sla.status === 'overdue' && (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-rose-600 dark:text-rose-400">
                                    <ShieldAlert className="w-2.5 h-2.5" />
                                    {isAr ? `تأخير ${sla.overdueDays}ي` : `${sla.overdueDays}d late`}
                                  </span>
                                )}
                                {sla.status === 'due_soon' && (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                                    <Clock className="w-2.5 h-2.5" />
                                    {isAr ? `باقي ${sla.remainingDays}ي` : `${sla.remainingDays}d left`}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })()}

                        {cols.dueDate !== false && (() => {
                          const sla = computeObservationSla(obs);
                          return (
                            <td className="py-2.5 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                              <span
                                className={
                                  sla.isOverdue
                                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                    : 'text-slate-600 dark:text-slate-300'
                                }
                              >
                                {obs.dueDate || sla.dueDateIso}
                              </span>
                            </td>
                          );
                        })()}

                        {cols.createdAt !== false && (
                          <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {obs.createdAt || '-'}
                          </td>
                        )}

                        {cols.closedAt !== false && (
                          <td className="py-2.5 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                            {obs.closedAt ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">{obs.closedAt}</span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-700">-</span>
                            )}
                          </td>
                        )}

                        {visibleCustomColumns.map((cc) => {
                          const cellVal = obs.customFields?.[cc.id] ?? cc.defaultValue ?? '';
                          return (
                            <td key={cc.id} className="py-1.5 px-2.5 text-center whitespace-nowrap">
                              {canMutate && onUpdateObservation ? (
                                <input
                                  type={cc.type === 'date' ? 'date' : cc.type === 'number' ? 'number' : 'text'}
                                  value={cellVal}
                                  placeholder={cc.type === 'date' ? '' : '-'}
                                  onChange={(e) =>
                                    onUpdateObservation({
                                      ...obs,
                                      customFields: {
                                        ...(obs.customFields || {}),
                                        [cc.id]: e.target.value,
                                      },
                                    })
                                  }
                                  className={`h-7 px-1.5 rounded border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 text-[11px] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 ${
                                    cc.type === 'date'
                                      ? 'font-mono w-[124px]'
                                      : cc.type === 'number'
                                        ? 'font-mono w-20 text-center'
                                        : 'w-28'
                                  }`}
                                />
                              ) : (
                                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                  {cellVal || '-'}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        {cols.actions && (
                          <td className="py-2 px-3 text-center whitespace-nowrap no-print">
                            <div className="flex items-center justify-center gap-0.5">
                              {onLocateOnPlan && (
                                <button
                                  type="button"
                                  onClick={() => onLocateOnPlan(obs)}
                                  className="p-1.5 rounded text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title={isAr ? 'تحديد على المخطط' : 'Locate on Plan'}
                                >
                                  <Crosshair className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => onSelectObservation(obs)}
                                className="p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title={isAr ? 'عرض التفاصيل' : 'View'}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canMutate && (
                                <button
                                  onClick={() => onEditObservation(obs)}
                                  className="p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title={isAr ? 'تعديل' : 'Edit'}
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canMutate && onDuplicateObservation && (
                                <button
                                  onClick={() => onDuplicateObservation(obs)}
                                  className="p-1.5 rounded text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title={isAr ? 'تكرار' : 'Duplicate'}
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                confirmDeleteId === obs.id ? (
                                  <div className="inline-flex items-center gap-1 ms-1">
                                    <button
                                      onClick={() => {
                                        onDeleteObservation(obs.id);
                                        setConfirmDeleteId(null);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-medium"
                                    >
                                      {isAr ? 'تأكيد' : 'Yes'}
                                    </button>
                                    <button
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px]"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setConfirmDeleteId(obs.id)}
                                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title={isAr ? 'حذف' : 'Delete'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                      })}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {groupBy === 'none' && filtered.length > visibleLimit && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                {isAr
                  ? `عرض ${Math.min(visibleLimit, filtered.length)} من أصل ${filtered.length} ملاحظة`
                  : `Showing ${Math.min(visibleLimit, filtered.length)} of ${filtered.length} observations`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((l) => l + 60)}
                  className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                >
                  {isAr ? 'تحميل 60 إضافية' : 'Load +60'}
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filtered.length)}
                  className="btn-press px-3 py-1.5 rounded-md gem-accent-bg text-white font-semibold"
                >
                  {isAr ? `عرض الكل (${filtered.length})` : `Show All (${filtered.length})`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: MASTER-DETAIL SPLIT INSPECTOR */}
      {viewMode === 'split' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 bg-[var(--card)]">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-e border-[var(--border)] overflow-y-auto divide-y divide-[var(--border)] max-h-[76vh]">
            {filtered.map((obs) => {
              const disc = discMap.get(obs.disciplineId);
              const active = activeSplitObs?.id === obs.id;
              return (
                <button
                  key={obs.id}
                  type="button"
                  onClick={() => setSplitSelectedId(obs.id)}
                  className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors ${
                    active ? 'bg-[var(--primary-soft)]' : 'hover:bg-[var(--muted)]/50'
                  }`}
                >
                  <span className="size-2 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: getDotColor(obs.status) }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-code font-semibold text-[var(--foreground)]">{obs.serialNumber}</span>
                      <span className="text-[var(--muted-foreground)]">{obs.createdAt}</span>
                    </div>
                    <div className="text-xs font-medium text-[var(--foreground)] truncate mt-0.5">{obs.title}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">
                      {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId} · {obs.locationZone}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 p-5 overflow-y-auto">
            {activeSplitObs ? (
              <div className="max-w-2xl space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div>
                    <div className="font-code text-xs font-semibold gem-accent-text">
                      {activeSplitObs.serialNumber}
                    </div>
                    <h3 className="text-base font-semibold text-[var(--foreground)] mt-0.5">{activeSplitObs.title}</h3>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {onLocateOnPlan && (
                      <button
                        type="button"
                        onClick={() => onLocateOnPlan(activeSplitObs)}
                        className="btn-press h-8 px-3 rounded-md border border-[var(--border)] text-xs font-medium hover:bg-[var(--muted)] flex items-center gap-1.5"
                      >
                        <Crosshair className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isAr ? 'على المخطط' : 'On Plan'}</span>
                      </button>
                    )}
                    {canMutate && (
                      <button
                        onClick={() => onEditObservation(activeSplitObs)}
                        className="btn-press h-8 px-3 rounded-md border border-[var(--border)] text-xs font-medium hover:bg-[var(--muted)] flex items-center gap-1.5"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                    )}
                    <button
                      onClick={() => onSelectObservation(activeSplitObs)}
                      className="btn-press h-8 px-3 rounded-md gem-accent-bg text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isAr ? 'البطاقة الكاملة' : 'Full Card'}</span>
                    </button>
                  </div>
                </div>

                {activeSplitObs.photos?.length > 0 && (
                  <div className="flex flex-col gap-3 max-w-md">
                    {activeSplitObs.photos.map((p) => {
                      const pSrc = (p.markedUpUrl || p.annotatedUrl || p.originalUrl || '').trim();
                      return (
                      <div key={p.id} className="relative aspect-[4/3] rounded-md overflow-hidden border border-[var(--border)] bg-[var(--muted)]">
                        {pSrc ? <img src={pSrc} alt="" className="w-full h-full object-cover" /> : null}
                        <span className="absolute bottom-1.5 start-1.5 bg-slate-950/80 text-white text-[10px] px-2 py-0.5 rounded font-semibold">
                          {p.stage === 'after'
                            ? (isAr ? 'بعد' : 'After')
                            : p.stage === 'reopen'
                            ? (isAr ? 'إعادة فتح' : 'Re-open')
                            : (isAr ? 'قبل' : 'Before')}
                        </span>
                      </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-3 border-y border-[var(--border)] text-xs">
                  <div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{isAr ? 'الموقع' : 'Location'}</div>
                    <div className="font-medium mt-0.5">{activeSplitObs.locationZone}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{isAr ? 'المكلف / المقاول' : 'Assignee / Contractor'}</div>
                    <div className="font-medium mt-0.5">{activeSplitObs.assignedTo || activeSplitObs.contractor || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{isAr ? 'الموعد المستهدف' : 'Due Date'}</div>
                    <div className={`font-code mt-0.5 ${isObservationOverdue(activeSplitObs) ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'font-medium'}`}>
                      {activeSplitObs.dueDate || computeObservationSla(activeSplitObs).dueDateIso}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">{isAr ? 'تحديث الحالة' : 'Status'}</div>
                    <select
                      value={activeSplitObs.status}
                      disabled={!canMutate}
                      onChange={(e) => onQuickStatusChange(activeSplitObs.id, e.target.value as ObservationStatus)}
                      className="mt-0.5 h-7 px-2 rounded border border-[var(--border)] bg-[var(--card)] text-xs font-medium disabled:opacity-60"
                    >
                      <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                      <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
                      <option value="verified">{isAr ? 'تم الفحص' : 'Verified'}</option>
                      <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
                      <option value="reopened">{isAr ? 'أعيد فتحها' : 'Reopened'}</option>
                      <option value="disputed">{isAr ? 'متنازع عليها' : 'Disputed'}</option>
                    </select>
                  </div>
                </div>

                <p className="text-xs text-[var(--muted-foreground)] leading-relaxed whitespace-pre-line">
                  {activeSplitObs.description}
                </p>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-[var(--muted-foreground)]">
                {isAr ? 'اختر ملاحظة للمعاينة' : 'Select an observation'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW MODE 3: KANBAN BOARD BY STATUS */}
      {viewMode === 'board' && (
        <div className="flex-1 overflow-x-auto p-4 bg-[var(--background)]">
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3 min-w-[920px]">
            {boardColumns.map((col) => {
              const items = filtered.filter((o) => o.status === col.id);
              return (
                <div key={col.id} className="flex flex-col card-surface overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                      <span className="size-2 rounded-full" style={{ backgroundColor: col.dot }} />
                      <span>{isAr ? col.labelAr : col.labelEn}</span>
                    </span>
                    <span className="font-code text-[11px] text-slate-400 tabular-nums">{items.length}</span>
                  </div>

                  <div className="p-2 space-y-2 max-h-[68vh] overflow-y-auto">
                    {items.map((obs) => {
                      const thumb = obs.photos?.[0]?.thumbnailUrl || obs.photos?.[0]?.markedUpUrl || obs.photos?.[0]?.annotatedUrl || obs.photos?.[0]?.originalUrl;
                      return (
                        <div
                          key={obs.id}
                          onClick={() => onSelectObservation(obs)}
                          className="p-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 cursor-pointer space-y-2 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-code font-semibold text-slate-900 dark:text-white">{obs.serialNumber}</span>
                            <span className="size-1.5 rounded-full" style={{ backgroundColor: getDotColor(obs.status) }} />
                          </div>
                          {thumb ? (
                            <img src={thumb} alt="" loading="lazy" decoding="async" className="w-full h-24 object-cover rounded border border-slate-100 dark:border-slate-800" />
                          ) : (
                            <div className="w-full h-12 rounded bg-slate-50 dark:bg-slate-800/50 flex items-center justify-center text-slate-300">
                              <Camera className="w-4 h-4" />
                            </div>
                          )}
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-100 line-clamp-2">
                            {obs.title}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {obs.locationZone}
                          </div>
                        </div>
                      );
                    })}
                    {items.length === 0 && (
                      <div className="py-8 text-center text-[11px] text-slate-400">
                        {isAr ? 'لا توجد بنود' : 'Empty'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Floating Contextual Bulk Action Dock */}
      {canMutate && selectedIds.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-5 left-1/2 -translate-x-1/2 z-40 bg-[var(--foreground)] text-[var(--background)] border border-[var(--border)] rounded-xl px-4 py-2 shadow-2xl flex flex-wrap items-center gap-2.5 text-xs no-print max-w-[95vw]">
          <span className="font-semibold tabular-nums">
            {isAr ? `محدد: ${selectedIds.length}` : `${selectedIds.length} selected`}
          </span>
          <div className="h-4 w-px bg-current/20" />
          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => handleBulkStatusChange('in_progress')} className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded font-medium">
              {isAr ? 'قيد التنفيذ' : 'Progress'}
            </button>
            <button onClick={() => handleBulkStatusChange('verified')} className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded font-medium">
              {isAr ? 'تم الفحص' : 'Verified'}
            </button>
            <button onClick={() => handleBulkStatusChange('closed')} className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-medium">
              {isAr ? 'إغلاق معتمد' : 'Closed'}
            </button>

            {onUpdateObservation && (
              <select
                value=""
                onChange={(e) => {
                  const val = e.target.value as ObservationPriority | '';
                  if (val) handleBulkPriorityChange(val);
                }}
                className="h-7 px-2 rounded bg-white/15 border border-white/25 text-[11px] font-medium focus:outline-none cursor-pointer"
                aria-label={isAr ? 'تعيين الأولوية' : 'Set Priority'}
              >
                <option value="" className="text-slate-900">{isAr ? 'الأولوية ▾' : 'Priority ▾'}</option>
                <option value="critical" className="text-slate-900">{isAr ? 'حرج' : 'Critical'}</option>
                <option value="high" className="text-slate-900">{isAr ? 'عاجل' : 'High'}</option>
                <option value="medium" className="text-slate-900">{isAr ? 'متوسط' : 'Medium'}</option>
                <option value="low" className="text-slate-900">{isAr ? 'بسيط' : 'Low'}</option>
              </select>
            )}

            {onUpdateObservation && contractorChoices.length > 0 && (
              <select
                value={bulkContractor}
                onChange={(e) => {
                  if (e.target.value) handleBulkContractorAssign(e.target.value);
                }}
                className="h-7 px-2 rounded bg-white/15 border border-white/25 text-[11px] font-medium focus:outline-none cursor-pointer max-w-[160px]"
                aria-label={isAr ? 'إسناد لمقاول' : 'Assign Contractor'}
              >
                <option value="" className="text-slate-900">{isAr ? 'إسناد لمقاول ▾' : 'Assign ▾'}</option>
                {contractorChoices.map((c) => (
                  <option key={c} value={c} className="text-slate-900">{c}</option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => onOpenPrintModal({ disciplineId: disciplineFilter, status: statusFilter })}
              className="px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded font-medium inline-flex items-center gap-1"
            >
              <Printer className="w-3 h-3" />
              <span>{isAr ? 'طباعة' : 'Print'}</span>
            </button>

            {canDelete && (
              confirmBulkDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleBulkDelete}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-semibold"
                  >
                    {isAr ? 'تأكيد الحذف' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="px-2 py-1 opacity-75 hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="px-2 py-1 bg-rose-600/85 hover:bg-rose-600 text-white rounded font-medium inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isAr ? 'حذف' : 'Delete'}</span>
                </button>
              )
            )}

            <button
              onClick={() => {
                setSelectedIds([]);
                setConfirmBulkDelete(false);
              }}
              className="px-2 py-1 opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <ExcelImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
        disciplines={disciplines}
        existingObservations={observations}
        language={language}
        onImport={(imported) => {
          onImportObservations?.(imported);
          setTableNotice(
            isAr ? `✓ تم استيراد ${imported.length} ملاحظة بنجاح` : `✓ Imported ${imported.length} observations`
          );
          setTimeout(() => setTableNotice(null), 4000);
        }}
      />

      <SiteGpsMapModal
        isOpen={isGpsMapOpen}
        onClose={() => setIsGpsMapOpen(false)}
        observations={filtered}
        disciplines={disciplines}
        language={language}
        onOpenObservation={(obs) => {
          setIsGpsMapOpen(false);
          onSelectObservation(obs);
        }}
      />
    </div>
  );
};
