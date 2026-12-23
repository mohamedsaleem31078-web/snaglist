import React, { useState } from 'react';
import { Check, Link2, Loader2 } from 'lucide-react';
import { useToast } from '../ui/Toast';
import { copyShareLink, createShareLink } from '../../lib/share';
import type { Observation } from '../../types';

interface ShareReportButtonProps {
  reportType: string;
  projectName: string;
  observations: Observation[];
  language?: 'ar' | 'en';
}

export const ShareReportButton: React.FC<ShareReportButtonProps> = ({
  reportType,
  projectName,
  observations,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    setBusy(true);
    try {
      const { url } = await createShareLink(reportType, { projectName, observations });
      const ok = await copyShareLink(url);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        toast.success(
          isAr ? 'تم نسخ رابط ملخص التقرير إلى الحافظة' : 'Report summary link copied to clipboard'
        );
      } else {
        toast.info(url, isAr ? 'رابط المشاركة' : 'Share Link');
      }
    } catch {
      toast.error(isAr ? 'تعذر إنشاء رابط المشاركة' : 'Could not create share link');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      disabled={busy}
      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-55 whitespace-nowrap shrink-0"
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
      ) : copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-600" />
      ) : (
        <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      )}
      <span>
        {copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'مشاركة برابط' : 'Share Link'}
      </span>
    </button>
  );
};
