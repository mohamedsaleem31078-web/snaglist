import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2, Pause, Play, Plus, Send, Trash2, X } from 'lucide-react';
import { useToast } from '../ui/Toast';
import {
  deleteScheduledReport,
  listScheduledReports,
  runScheduledReportNow,
  saveScheduledReport,
  toggleScheduledReport,
  type ScheduledReportRule,
} from '../../lib/share';

interface ScheduleReportModalProps {
  open: boolean;
  onClose: () => void;
  reportType: string;
  language?: 'ar' | 'en';
  projectStats?: {
    projectName?: string;
    totalCount?: number;
    openCount?: number;
    closedCount?: number;
  };
}

type Frequency = 'daily' | 'weekly' | 'monthly';

export const ScheduleReportModal: React.FC<ScheduleReportModalProps> = ({
  open,
  onClose,
  reportType,
  language = 'ar',
  projectStats,
}) => {
  const isAr = language === 'ar';
  const toast = useToast();
  const [freq, setFreq] = useState<Frequency>('weekly');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [inputEmail, setInputEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [schedules, setSchedules] = useState<ScheduledReportRule[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void listScheduledReports().then(setSchedules);
  }, [open]);

  if (!open) return null;

  const addEmail = () => {
    const clean = inputEmail.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || recipients.includes(clean)) return;
    setRecipients((prev) => [...prev, clean]);
    setInputEmail('');
  };

  const handleSave = async () => {
    if (recipients.length === 0) {
      toast.warning(isAr ? 'أضف بريداً إلكترونياً واحداً على الأقل' : 'Add at least one recipient email');
      return;
    }
    setSaving(true);
    try {
      const { syncedToCloud, serverScheduled } = await saveScheduledReport(
        reportType,
        freq,
        recipients,
        projectStats
      );
      toast.success(
        serverScheduled
          ? isAr
            ? 'تم حفظ وجدولة التقرير التلقائي على الخادم'
            : 'Automated schedule saved on server'
          : syncedToCloud
          ? isAr
            ? 'تم حفظ وجدولة التقرير في السحابة بنجاح'
            : 'Report schedule saved to cloud'
          : isAr
          ? 'تم حفظ الجدولة محلياً بنجاح'
          : 'Report schedule saved locally'
      );
      setRecipients([]);
      const updated = await listScheduledReports();
      setSchedules(updated);
    } catch {
      toast.error(isAr ? 'تعذر حفظ جدولة التقرير' : 'Failed to schedule report');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: ScheduledReportRule) => {
    const next = await toggleScheduledReport(rule.id, !rule.enabled);
    setSchedules(next);
  };

  const handleDelete = async (id: string) => {
    const next = await deleteScheduledReport(id);
    setSchedules(next);
    toast.info(isAr ? 'تم حذف قاعدة الجدولة' : 'Schedule deleted');
  };

  const handleRunNow = async (id: string) => {
    setRunningId(id);
    try {
      const res = await runScheduledReportNow(id, projectStats);
      if (res.ok) {
        toast.success(
          res.deliveryMode === 'resend'
            ? isAr
              ? 'تم إرسال التقرير بالبريد الإلكتروني بنجاح'
              : 'Scheduled report dispatched via email'
            : isAr
            ? 'تم تنفيذ التقرير وتسجيل الإرسال في الخادم'
            : 'Report executed and logged on server'
        );
        const refreshed = await listScheduledReports();
        setSchedules(refreshed);
      } else {
        toast.warning(res.message || (isAr ? 'تعذر التشغيل الفوري' : 'Could not run schedule'));
      }
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#D66926]" />
            <h3 className="text-sm font-semibold">
              {isAr ? 'جدولة إرسال التقرير تلقائياً' : 'Schedule Automated Report'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {isAr ? 'دورية الإرسال' : 'Frequency'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['daily', 'weekly', 'monthly'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFreq(item)}
                  className={`min-h-10 rounded-lg border text-xs font-semibold transition-colors ${
                    freq === item
                      ? 'bg-[#D66926] text-white border-[#D66926]'
                      : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#D66926]'
                  }`}
                >
                  {item === 'daily'
                    ? isAr ? 'يومي' : 'Daily'
                    : item === 'weekly'
                    ? isAr ? 'أسبوعي' : 'Weekly'
                    : isAr ? 'شهري' : 'Monthly'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {isAr ? 'المستلمون (البريد الإلكتروني)' : 'Recipients'}
            </label>
            <div className="flex gap-2 mb-2">
              <input
                type="email"
                value={inputEmail}
                onChange={(e) => setInputEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addEmail();
                  }
                }}
                placeholder="engineer@project.com"
                dir="ltr"
                className="flex-1 min-h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#D66926]"
              />
              <button
                type="button"
                onClick={addEmail}
                className="min-h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة' : 'Add'}</span>
              </button>
            </div>

            {recipients.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {recipients.map((email) => (
                  <button
                    key={email}
                    type="button"
                    onClick={() => setRecipients((prev) => prev.filter((x) => x !== email))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 text-xs text-orange-800 dark:text-orange-300"
                  >
                    <span dir="ltr">{email}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {schedules.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isAr ? `الجداول المفعّلة (${schedules.length})` : `Active Schedules (${schedules.length})`}
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {schedules.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-1.5">
                        <span className="uppercase font-code text-[11px]">{rule.reportType}</span>
                        <span className="text-[11px] text-slate-500">· {rule.frequency}</span>
                        {!rule.enabled && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                            {isAr ? 'متوقف' : 'Paused'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate" dir="ltr">
                        {rule.recipients.join(', ')}
                      </div>
                      {rule.lastStatus && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                          {rule.lastStatus}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleRunNow(rule.id)}
                        disabled={runningId === rule.id}
                        title={isAr ? 'تشغيل وإرسال الآن' : 'Run now'}
                        className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#D66926] text-slate-700 dark:text-slate-200"
                      >
                        {runningId === rule.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggle(rule)}
                        title={rule.enabled ? (isAr ? 'إيقاف مؤقت' : 'Pause') : (isAr ? 'تفعيل' : 'Enable')}
                        className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-700 dark:text-slate-200"
                      >
                        {rule.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rule.id)}
                        title={isAr ? 'حذف' : 'Delete'}
                        className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-rose-500 text-rose-600 dark:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-10 px-4 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-10 px-4 rounded-lg bg-[#D66926] hover:bg-[#c25b1d] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-55"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isAr ? 'حفظ الجدولة' : 'Save Schedule'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
