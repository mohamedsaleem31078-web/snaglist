import React, { useState, useEffect } from 'react';
import { 
  Search, Plus, Printer, FileSpreadsheet, FileText,
  Download, Upload, Eye, Edit, Trash2,
  SlidersHorizontal, ArrowRight, MoreHorizontal
} from 'lucide-react';
import { Discipline, Observation, ObservationStatus, ProjectMetadata, ColumnVisibility } from '../types';
import { getStatusLabel } from '../utils/helpers';
import { exportObservationsToDocx } from '../utils/wordExportV6';

interface ObservationsTableViewProps {
  project: ProjectMetadata;
  observations: Observation[];
  disciplines: Discipline[];
  selectedDisciplineFilter?: string;
  selectedStatusFilter?: string;
  onSelectObservation: (obs: Observation) => void;
  onEditObservation: (obs: Observation) => void;
  onDeleteObservation: (obsId: string) => void;
  onQuickStatusChange: (obsId: string, newStatus: ObservationStatus) => void;
  onOpenNewObservation: () => void;
  onOpenPrintModal: (filter?: { disciplineId?: string; status?: string }) => void;
  onExportCSV: () => void;
  onExportJSON: () => void;
  onImportJSON: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenDisciplineManager: () => void;
  onBack?: () => void;
  language?: 'ar' | 'en';
}

export const ObservationsTableView: React.FC<ObservationsTableViewProps> = ({
  project,
  observations,
  disciplines,
  selectedDisciplineFilter = 'all',
  selectedStatusFilter = 'all',
  onSelectObservation,
  onEditObservation,
  onDeleteObservation,
  onQuickStatusChange,
  onOpenNewObservation,
  onOpenPrintModal,
  onExportCSV,
  onExportJSON,
  onImportJSON,
  onOpenDisciplineManager,
  onBack,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>(selectedDisciplineFilter);
  const [statusFilter, setStatusFilter] = useState<string>(selectedStatusFilter);

  useEffect(() => {
    setDisciplineFilter(selectedDisciplineFilter);
  }, [selectedDisciplineFilter]);

  useEffect(() => {
    setStatusFilter(selectedStatusFilter);
  }, [selectedStatusFilter]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showColumnDropdown, setShowColumnDropdown] = useState(false);

  // Column Visibility
  const [cols, setCols] = useState<ColumnVisibility>({
    serial: true,
    discipline: true,
    location: true,
    description: true,
    contractor: false,
    photos: true,
    priority: false,
    status: true,
    createdAt: true,
    closedAt: true,
    dueDate: false,
    inspector: false,
    actions: true,
  });

  const discMap = new Map(disciplines.map(d => [d.id, d]));

  // Filter observations
  const filtered = observations.filter(obs => {
    if (disciplineFilter !== 'all' && obs.disciplineId !== disciplineFilter) return false;
    if (statusFilter !== 'all' && obs.status !== statusFilter) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchSerial = obs.serialNumber.toLowerCase().includes(q);
      const matchTitle = (obs.title || '').toLowerCase().includes(q);
      const matchDesc = (obs.description || '').toLowerCase().includes(q);
      const matchZone = (obs.locationZone || '').toLowerCase().includes(q);
      if (!matchSerial && !matchTitle && !matchDesc && !matchZone) {
        return false;
      }
    }
    return true;
  });

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map(o => o.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleBulkStatusChange = (newStatus: ObservationStatus) => {
    if (selectedIds.length === 0) return;
    selectedIds.forEach(id => onQuickStatusChange(id, newStatus));
    setSelectedIds([]);
  };

  return (
    <div className="space-y-3.5 text-slate-800 font-sans" dir={isAr ? 'rtl' : 'ltr'}>
      
      {/* 1. Compact Header Strip (De-cluttered, clean spacing, no button overflow) */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        
        {/* Left: Title & Count */}
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1 transition-colors shrink-0"
              title={isAr ? 'رجوع إلى لوحة التحكم' : 'Back to Dashboard'}
            >
              <ArrowRight className="w-3.5 h-3.5 text-slate-700" />
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                {isAr ? 'سجل وحصر الملاحظات الهندسية' : 'Observations Punch List'}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-bold border border-slate-300">
                {filtered.length} {isAr ? 'من' : 'of'} {observations.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAr ? 'حصر دقيق للملاحظات الميدانية للمتحف المصري الكبير وتصديرها رسمياً' : 'Official field inspection register with photo documentation'}
            </p>
          </div>
        </div>

        {/* Right: Consolidated Action Buttons (Compact & Organized) */}
        <div className="flex flex-wrap items-center gap-2">
          
          {/* Primary Action: New Observation */}
          <button
            onClick={onOpenNewObservation}
            className="px-3 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'ملاحظة جديدة +' : 'New Observation +'}</span>
          </button>

          {/* Print Preview Button */}
          <button
            onClick={() => onOpenPrintModal({ disciplineId: disciplineFilter, status: statusFilter })}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0"
            title={isAr ? 'معاينة وطباعة جدول الملاحظات فقط' : 'Print Official Punch List'}
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>{isAr ? 'طباعة ومعاينة' : 'Print Preview'}</span>
          </button>

          {/* Export Rich Excel */}
          <button
            onClick={onExportCSV}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0"
            title={isAr ? 'تصدير إكسيل منسق بالألوان والصور' : 'Export Styled Excel with Photos'}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>{isAr ? 'تصدير إكسيل' : 'Export Excel'}</span>
          </button>

          {/* Export Word (.docx) */}
          <button
            onClick={() => exportObservationsToDocx(filtered, disciplines, project, language)}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all shrink-0"
            title={isAr ? 'تصدير بصيغة وورد قابلة للتعديل (.docx)' : 'Export Editable Word Document (.docx)'}
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
          </button>

          {/* More Actions Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowMoreMenu(prev => !prev)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1 transition-colors"
              title={isAr ? 'خيارات إضافية' : 'More Options'}
            >
              <MoreHorizontal className="w-4 h-4 text-slate-600" />
              <span>{isAr ? 'خيارات' : 'More'}</span>
            </button>

            {showMoreMenu && (
              <div className="absolute end-0 top-full mt-1 w-48 bg-white border border-slate-300 rounded-xl shadow-xl p-1.5 z-30 text-xs space-y-1">
                <button
                  onClick={() => {
                    setShowColumnDropdown(prev => !prev);
                    setShowMoreMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 font-semibold flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                    <span>{isAr ? 'تخصيص الأعمدة' : 'Customize Columns'}</span>
                  </span>
                </button>

                <button
                  onClick={() => {
                    onExportJSON();
                    setShowMoreMenu(false);
                  }}
                  className="w-full text-start px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-amber-600" />
                  <span>{isAr ? 'تحميل نسخة احتياطية' : 'Backup Database'}</span>
                </button>

                <label className="w-full text-start px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>{isAr ? 'استيراد ملف قاعدة بيانات' : 'Import Database'}</span>
                  <input
                    type="file"
                    accept=".gemdata,.json"
                    onChange={e => {
                      onImportJSON(e);
                      setShowMoreMenu(false);
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Column Visibility Panel (Modal popover) */}
          {showColumnDropdown && (
            <div className="absolute end-6 top-28 w-56 bg-white border border-slate-300 rounded-xl shadow-2xl p-3 z-40 text-xs space-y-2">
              <div className="font-bold text-slate-900 border-b pb-1 flex items-center justify-between">
                <span>{isAr ? 'إظهار وإخفاء الأعمدة:' : 'Column Visibility:'}</span>
                <button onClick={() => setShowColumnDropdown(false)} className="text-slate-400 hover:text-slate-800">✕</button>
              </div>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.serial}
                  onChange={e => setCols(prev => ({ ...prev, serial: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'الرقم' : 'Serial ID'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.discipline}
                  onChange={e => setCols(prev => ({ ...prev, discipline: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'البند والتخصص' : 'Discipline'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.location}
                  onChange={e => setCols(prev => ({ ...prev, location: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'الموقع' : 'Location Zone'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.description}
                  onChange={e => setCols(prev => ({ ...prev, description: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'وصف الملاحظة' : 'Observation Description'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.photos}
                  onChange={e => setCols(prev => ({ ...prev, photos: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'الصور المرفقة' : 'Photos'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.status}
                  onChange={e => setCols(prev => ({ ...prev, status: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'الحالة' : 'Status'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.createdAt !== false}
                  onChange={e => setCols(prev => ({ ...prev, createdAt: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'تاريخ الرصد' : 'Created Date'}</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                <input
                  type="checkbox"
                  checked={cols.closedAt !== false}
                  onChange={e => setCols(prev => ({ ...prev, closedAt: e.target.checked }))}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'تاريخ الإغلاق' : 'Closed Date'}</span>
              </label>
            </div>
          )}

        </div>
      </div>

      {/* 2. Compact Filter Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5 text-xs">
        
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث برقم السيريال، وصف الملاحظة، الموقع...' : 'Search serial, description, zone...'}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-amber-600"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Discipline */}
          <select
            value={disciplineFilter}
            onChange={e => setDisciplineFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-amber-600"
          >
            <option value="all">{isAr ? `كافة البنود (${disciplines.length})` : 'All Categories'}</option>
            {disciplines.map(d => (
              <option key={d.id} value={d.id}>
                {d.code} - {isAr ? d.nameAr : d.nameEn}
              </option>
            ))}
          </select>

          {/* Status */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-amber-600"
          >
            <option value="all">{isAr ? 'كافة الحالات' : 'All Statuses'}</option>
            <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
            <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
            <option value="verified">{isAr ? 'تم التحقق' : 'Verified'}</option>
            <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
          </select>
        </div>
      </div>

      {/* 3. Bulk Actions Bar (Only if rows selected) */}
      {selectedIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 flex items-center justify-between text-xs animate-in fade-in">
          <div className="font-bold text-amber-900 flex items-center gap-2">
            <span>{isAr ? `تم تحديد ${selectedIds.length} ملاحظة` : `${selectedIds.length} items selected`}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-600 font-medium">{isAr ? 'تغيير الحالة:' : 'Change status:'}</span>
            <button
              onClick={() => handleBulkStatusChange('in_progress')}
              className="px-2 py-1 bg-amber-600 text-white rounded font-bold text-[11px]"
            >
              {isAr ? 'قيد التنفيذ' : 'In Progress'}
            </button>
            <button
              onClick={() => handleBulkStatusChange('verified')}
              className="px-2 py-1 bg-blue-600 text-white rounded font-bold text-[11px]"
            >
              {isAr ? 'تم الفحص' : 'Verified'}
            </button>
            <button
              onClick={() => handleBulkStatusChange('closed')}
              className="px-2 py-1 bg-emerald-700 text-white rounded font-bold text-[11px]"
            >
              {isAr ? 'إغلاق معتمد' : 'Closed'}
            </button>
          </div>
        </div>
      )}

      {/* 4. Table View with Requested Exact Columns & Calm Architectural Colors */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#0f2237] text-white font-bold border-b border-[#0f2237]">
                <th className="py-2.5 px-3 text-center w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                    onChange={toggleSelectAll}
                    className="accent-amber-500 cursor-pointer"
                  />
                </th>
                {cols.serial && <th className="py-2.5 px-3 text-right whitespace-nowrap">{isAr ? 'الرقم (ID)' : 'Serial ID'}</th>}
                {cols.discipline && <th className="py-2.5 px-3 text-right whitespace-nowrap">{isAr ? 'البند والتخصص' : 'Discipline'}</th>}
                {cols.location && <th className="py-2.5 px-3 text-right whitespace-nowrap">{isAr ? 'الموقع' : 'Location Zone'}</th>}
                {cols.description && <th className="py-2.5 px-3 text-right">{isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>}
                {cols.photos && <th className="py-2.5 px-3 text-center whitespace-nowrap">{isAr ? 'الصور' : 'Photos'}</th>}
                {cols.status && <th className="py-2.5 px-3 text-center whitespace-nowrap">{isAr ? 'الحالة' : 'Status'}</th>}
                {cols.createdAt !== false && <th className="py-2.5 px-3 text-center whitespace-nowrap">{isAr ? 'تاريخ الرصد' : 'Created'}</th>}
                {cols.closedAt !== false && <th className="py-2.5 px-3 text-center whitespace-nowrap">{isAr ? 'تاريخ الإغلاق' : 'Closed'}</th>}
                {cols.actions && <th className="py-2.5 px-3 text-center whitespace-nowrap no-print">{isAr ? 'الإجراءات' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <p className="text-sm font-semibold">{isAr ? 'لا توجد ملاحظات تطابق معايير البحث' : 'No observations found'}</p>
                  </td>
                </tr>
              ) : (
                filtered.map((obs, idx) => {
                  const disc = discMap.get(obs.disciplineId);
                  const isSelected = selectedIds.includes(obs.id);
                  const statusInfo = getStatusLabel(obs.status);

                  return (
                    <tr 
                      key={obs.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isSelected ? 'bg-amber-50/60' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(obs.id)}
                          className="accent-amber-600 cursor-pointer"
                        />
                      </td>

                      {/* 1. ID / Serial */}
                      {cols.serial && (
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          <button
                            onClick={() => onSelectObservation(obs)}
                            className="hover:text-amber-700 underline text-right"
                          >
                            {obs.serialNumber}
                          </button>
                        </td>
                      )}

                      {/* 2. Discipline / Category */}
                      {cols.discipline && (
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className="inline-block px-2 py-0.5 rounded font-bold text-[10px] text-white shadow-2xs"
                            style={{ backgroundColor: disc?.color || '#0f2237' }}
                          >
                            {disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId}
                          </span>
                        </td>
                      )}

                      {/* 3. Location Zone */}
                      {cols.location && (
                        <td className="py-2 px-3 text-slate-700 font-medium whitespace-nowrap">
                          {obs.locationZone}
                        </td>
                      )}

                      {/* 4. Title / Work Item & Description */}
                      {cols.description && (
                        <td className="py-2 px-3 max-w-md">
                          <div
                            onClick={() => onSelectObservation(obs)}
                            className="font-bold text-slate-900 hover:text-amber-700 cursor-pointer truncate"
                          >
                            {obs.title}
                          </div>
                          {obs.description && (
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {obs.description}
                            </p>
                          )}
                        </td>
                      )}

                      {/* 5. Photos (Stacked Card Deck when > 1 photo so front photo is on top and others behind) */}
                      {cols.photos && (
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          {obs.photos?.length > 0 ? (
                            <div
                              onClick={() => onSelectObservation(obs)}
                              className="relative inline-flex items-center justify-center cursor-pointer group py-1 px-1.5"
                              title={isAr ? `${obs.photos.length} صور مرفقة — اضغط للعرض` : `${obs.photos.length} photos — click to view`}
                            >
                              {/* Back stacked photo cards if more than 1 */}
                              {obs.photos.length > 2 && (
                                <div className="w-11 h-9 rounded border border-slate-300 bg-slate-200 overflow-hidden shadow-xs absolute -top-0.5 -left-0.5 -rotate-6 opacity-80 pointer-events-none">
                                  <img
                                    src={obs.photos[2].markedUpUrl || obs.photos[2].annotatedUrl || obs.photos[2].originalUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              {obs.photos.length > 1 && (
                                <div className="w-11 h-9 rounded border border-slate-300 bg-slate-100 overflow-hidden shadow-xs absolute top-0 left-0 rotate-6 opacity-90 pointer-events-none">
                                  <img
                                    src={obs.photos[1].markedUpUrl || obs.photos[1].annotatedUrl || obs.photos[1].originalUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              {/* Front top photo */}
                              <div className="relative z-10 w-11 h-9 rounded border-2 border-white overflow-hidden shadow-md bg-slate-100">
                                <img
                                  src={obs.photos[0].markedUpUrl || obs.photos[0].annotatedUrl || obs.photos[0].originalUrl}
                                  alt=""
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              </div>
                              {obs.photos.length > 1 && (
                                <span className="relative z-20 -mr-2 -mb-6 bg-[#0f2237] text-white text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full border border-white shadow-xs">
                                  {obs.photos.length}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 text-[10px]">-</span>
                          )}
                        </td>
                      )}

                      {/* 6. Status Selector */}
                      {cols.status && (
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <select
                            value={obs.status}
                            onChange={e => onQuickStatusChange(obs.id, e.target.value as ObservationStatus)}
                            className={`border text-[10px] font-bold rounded-md px-2 py-0.5 cursor-pointer shadow-2xs focus:outline-none ${statusInfo.pillBg} ${statusInfo.pillText}`}
                          >
                            <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                            <option value="in_progress">{isAr ? 'قيد المعالجة' : 'In Progress'}</option>
                            <option value="verified">{isAr ? 'تم الفحص' : 'Verified'}</option>
                            <option value="closed">{isAr ? 'مغلقة' : 'Closed'}</option>
                          </select>
                        </td>
                      )}

                      {/* 6b. Created Date */}
                      {cols.createdAt !== false && (
                        <td className="py-2 px-3 text-center font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {obs.createdAt || '-'}
                        </td>
                      )}

                      {/* 6c. Closed Date */}
                      {cols.closedAt !== false && (
                        <td className="py-2 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                          {obs.closedAt ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                              {obs.closedAt}
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                      )}

                      {/* 7. Actions (Always hidden on print) */}
                      {cols.actions && (
                        <td className="py-2 px-3 text-center whitespace-nowrap no-print">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => onSelectObservation(obs)}
                              className="p-1 rounded text-slate-600 hover:text-amber-700 hover:bg-slate-100"
                              title={isAr ? 'عرض التفاصيل' : 'View Details'}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onEditObservation(obs)}
                              className="p-1 rounded text-slate-600 hover:text-blue-700 hover:bg-slate-100"
                              title={isAr ? 'تعديل' : 'Edit'}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (window.confirm(isAr ? `هل تريد حذف الملاحظة رقم ${obs.serialNumber}؟` : `Delete observation ${obs.serialNumber}?`)) {
                                  onDeleteObservation(obs.id);
                                }
                              }}
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-slate-100"
                              title={isAr ? 'حذف (مع إمكانية التراجع)' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
