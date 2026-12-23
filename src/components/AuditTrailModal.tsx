import React, { useState, useMemo } from 'react';
import { History, X, Search, Download } from 'lucide-react';
import { AuditLogEntry, AuditModule } from '../types';

interface AuditTrailModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: AuditLogEntry[];
  language: 'ar' | 'en';
}

const MODULE_LABELS: Record<AuditModule, { ar: string; en: string }> = {
  observations: { ar: 'الملاحظات', en: 'Observations' },
  plan: { ar: 'المخططات', en: 'Drawings' },
  planning: { ar: 'الجدول الزمني', en: 'Planning' },
  photo_report: { ar: 'التقرير المصور', en: 'Photo Report' },
  gallery: { ar: 'المعرض اليومي', en: 'Gallery' },
  letters: { ar: 'الخطابات', en: 'Letters' },
  ir: { ar: 'طلبات الفحص IR', en: 'Inspection Requests' },
  whatsapp: { ar: 'الواتساب', en: 'WhatsApp' },
  settings: { ar: 'الإعدادات', en: 'Settings' },
  recycle_bin: { ar: 'سلة المحذوفات', en: 'Recycle Bin' },
  backup: { ar: 'النسخ الاحتياطي', en: 'Backup' },
};

const ACTION_LABELS: Record<string, { ar: string; en: string; cls: string }> = {
  create: { ar: 'إضافة', en: 'Create', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  update: { ar: 'تعديل', en: 'Update', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  delete: { ar: 'حذف', en: 'Delete', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  restore: { ar: 'استعادة', en: 'Restore', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  status_change: { ar: 'تغيير حالة', en: 'Status', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  export: { ar: 'تصدير', en: 'Export', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  import: { ar: 'استيراد', en: 'Import', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  approve: { ar: 'اعتماد', en: 'Approve', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  issue_snapshot: { ar: 'إصدار نسخة', en: 'Issued', cls: 'bg-slate-100 text-slate-800 border-slate-300' },
};

export const AuditTrailModal: React.FC<AuditTrailModalProps> = ({
  isOpen,
  onClose,
  logs,
  language,
}) => {
  const isAr = language === 'ar';
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<AuditModule | 'all'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (moduleFilter !== 'all' && entry.module !== moduleFilter) return false;
      if (!q) return true;
      return (
        entry.targetLabel.toLowerCase().includes(q) ||
        (entry.details || '').toLowerCase().includes(q) ||
        entry.user.toLowerCase().includes(q)
      );
    });
  }, [logs, search, moduleFilter]);

  if (!isOpen) return null;

  const handleExportCsv = () => {
    const headers = ['Timestamp', 'Module', 'Action', 'Target', 'Details', 'User'];
    const rows = filtered.map((l) =>
      [l.timestamp, l.module, l.action, l.targetLabel, l.details || '', l.user]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GEM-Audit-Trail-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-5xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'سجل التدقيق والنشاط الهندسي (Audit Trail)' : 'Engineering Audit Trail Log'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'سجل زمني كامل لكافة عمليات الإضافة والتعديل والحذف والاعتماد والتصدير'
                  : 'Chronological ledger of creations, updates, status shifts, approvals, and exports'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 bg-white dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث في السجل بالتفاصيل أو العنصر...' : 'Search audit history...'}
              className="w-full ps-9 pe-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value as any)}
            className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:border-blue-500"
          >
            <option value="all">{isAr ? 'كافة الأقسام' : 'All Modules'}</option>
            {Object.entries(MODULE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {isAr ? v.ar : v.en}
              </option>
            ))}
          </select>

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0F1623]">
          <table className={`w-full text-xs ${isAr ? 'text-right' : 'text-left'} border-collapse`}>
            <thead className="bg-slate-50 dark:bg-[#0B0F17] sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-2.5 px-4">{isAr ? 'التوقيت' : 'Timestamp'}</th>
                <th className="py-2.5 px-3">{isAr ? 'القسم' : 'Module'}</th>
                <th className="py-2.5 px-3">{isAr ? 'العملية' : 'Action'}</th>
                <th className="py-2.5 px-3">{isAr ? 'العنصر' : 'Target'}</th>
                <th className="py-2.5 px-3">{isAr ? 'التفاصيل' : 'Details'}</th>
                <th className="py-2.5 px-4">{isAr ? 'المسؤول' : 'User'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    {isAr ? 'لا توجد حركات مسجلة مطابقة للبحث' : 'No matching audit records'}
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const mod = MODULE_LABELS[log.module] || { ar: log.module, en: log.module };
                  const act = ACTION_LABELS[log.action] || {
                    ar: log.action,
                    en: log.action,
                    cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/60">
                      <td className="py-2.5 px-4 font-code text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {new Date(log.timestamp).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {isAr ? mod.ar : mod.en}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-semibold text-[11px] text-blue-600 dark:text-blue-400">
                          {isAr ? act.ar : act.en}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">{log.targetLabel}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{log.details || '-'}</td>
                      <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">{log.user}</td>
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
