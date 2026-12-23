import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import {
  captureElementDataUrl,
  exportElementAsImage,
  exportElementAsPdf,
  exportElementSnapshotToDocx,
  printIsolatedElement,
} from '../utils/universalExporter';
import { broadcastCloseOtherDropdowns, useClickOutside } from '../hooks/useClickOutside';

export interface PageExportToolbarProps {
  targetRef?: React.RefObject<HTMLElement | null>;
  targetSelector?: string;
  pageTitleAr?: string;
  pageTitleEn?: string;
  pageTitle?: string;
  exportTitle?: string;
  filenamePrefix?: string;
  fileBaseName?: string;
  orientation?: 'portrait' | 'landscape';
  paperSize?: 'a4' | 'a3';
  onExportWord?: () => Promise<void> | void;
  onExportExcel?: () => Promise<void> | void;
  onOpenCustomPrint?: () => void;
  onPrintCustom?: () => void;
  compact?: boolean;
  language?: 'ar' | 'en';
}

export const PageExportToolbar: React.FC<PageExportToolbarProps> = ({
  targetRef,
  targetSelector = '#gem-active-workspace-page',
  pageTitleAr,
  pageTitleEn,
  pageTitle,
  exportTitle,
  filenamePrefix,
  fileBaseName,
  orientation = 'landscape',
  paperSize = 'a4',
  onExportWord,
  onExportExcel,
  onOpenCustomPrint,
  onPrintCustom,
  compact = false,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [menuOpen, setMenuOpen] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOrient, setPreviewOrient] = useState<'portrait' | 'landscape'>(orientation);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const menuId = React.useId();

  useClickOutside(dropdownRef, menuOpen, () => setMenuOpen(false), `export-tb-${menuId}`);

  const resolveTargetElement = (): HTMLElement | null => {
    if (targetRef?.current) return targetRef.current;
    return document.querySelector(targetSelector) as HTMLElement | null;
  };

  const effectiveTitleAr = pageTitleAr || pageTitle || exportTitle || 'صفحة النظام';
  const effectiveTitleEn = pageTitleEn || pageTitle || exportTitle || 'GEM Page';
  const effectivePrefix = filenamePrefix || fileBaseName || exportTitle?.replace(/[^\w\u0600-\u06FF-]+/g, '_') || 'GEM-Page';
  const effectiveCustomPrint = onOpenCustomPrint || onPrintCustom;
  const title = isAr ? effectiveTitleAr : effectiveTitleEn;
  const stamp = new Date().toISOString().slice(0, 10);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setMenuOpen(false);
    setBusyLabel(label);
    setExportErr(null);
    try {
      await fn();
    } catch (err: any) {
      setExportErr(err?.message || (isAr ? 'تعذر إتمام التصدير' : 'Export failed'));
      setTimeout(() => setExportErr(null), 4000);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleOpenPreview = () =>
    runAction(isAr ? 'تجهيز المعاينة...' : 'Preparing preview...', async () => {
      const el = resolveTargetElement();
      if (!el) throw new Error(isAr ? 'لم يتم العثور على الصفحة النشطة' : 'Active page element not found');
      const snap = await captureElementDataUrl(el, 'png', 2);
      setPreviewUrl(snap);
    });

  const handleDirectPrint = () =>
    runAction(isAr ? 'تجهيز الطباعة...' : 'Printing...', async () => {
      const el = resolveTargetElement();
      if (!el) {
        if (effectiveCustomPrint) {
          effectiveCustomPrint();
          return;
        }
        window.print();
        return;
      }
      await printIsolatedElement(el, { orientation: previewOrient, paperSize, title });
    });

  const handleSaveImage = (fmt: 'png' | 'jpeg') =>
    runAction(fmt.toUpperCase(), async () => {
      const el = resolveTargetElement();
      if (!el) throw new Error('Active element missing');
      await exportElementAsImage(el, fmt, `${effectivePrefix}-${stamp}`);
    });

  const handleSavePdf = () =>
    runAction('PDF', async () => {
      const el = resolveTargetElement();
      if (!el) throw new Error('Active element missing');
      await exportElementAsPdf(el, {
        filename: `${effectivePrefix}-${stamp}.pdf`,
        orientation: previewOrient,
        paperSize,
        title,
      });
    });

  const handleSaveWord = () =>
    runAction('Word', async () => {
      if (onExportWord) {
        await onExportWord();
        return;
      }
      const el = resolveTargetElement();
      if (!el) throw new Error('Active element missing');
      await exportElementSnapshotToDocx(el, {
        filename: `${effectivePrefix}-${stamp}.docx`,
        title,
        orientation: previewOrient,
      });
    });

  const handleSaveExcel = () =>
    runAction('Excel', async () => {
      if (!onExportExcel) return;
      await onExportExcel();
    });

  return (
    <>
      <div className="relative inline-flex items-center gap-1 no-print" ref={dropdownRef} data-export-ignore="true">
        {!compact && (
          <button
            type="button"
            onClick={handleDirectPrint}
            disabled={Boolean(busyLabel)}
            className="px-2.5 h-7 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            title={isAr ? `طباعة: ${effectiveTitleAr}` : `Print: ${effectiveTitleEn}`}
          >
            {busyLabel ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />}
            <span>{isAr ? 'طباعة' : 'Print'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            const next = !menuOpen;
            if (next) broadcastCloseOtherDropdowns(`export-tb-${menuId}`);
            setMenuOpen(next);
          }}
          disabled={Boolean(busyLabel)}
          className={`flex items-center gap-1.5 h-7 rounded-md font-medium text-xs border transition-colors whitespace-nowrap shrink-0 ${
            compact
              ? 'px-2 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              : 'px-2.5 gem-accent-bg border-transparent text-white shadow-2xs'
          }`}
        >
          {busyLabel ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className={`w-3.5 h-3.5 ${compact ? 'gem-accent-text' : 'text-white'}`} />
          )}
          <span>{busyLabel || (isAr ? 'تصدير' : 'Export')}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
        </button>

        {exportErr && (
          <span className="text-[11px] font-medium text-rose-600 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
            {exportErr}
          </span>
        )}

        {menuOpen && (
          <div
            className={`absolute top-full mt-1.5 ${isAr ? 'left-0' : 'right-0'} w-64 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-[var(--shadow-pop)] p-1.5 z-50 text-xs text-slate-800 dark:text-slate-100 space-y-0.5`}
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 border-b border-slate-100 dark:border-slate-800 truncate">
              {title}
            </div>

            <button
              type="button"
              onClick={handleOpenPreview}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <Eye className="w-3.5 h-3.5 text-blue-600" />
              <span>{isAr ? 'معاينة طبق الأصل قبل الطباعة' : 'WYSIWYG Print Preview'}</span>
            </button>

            <button
              type="button"
              onClick={handleDirectPrint}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isAr ? 'طباعة هذه الصفحة منفردة' : 'Print Current Page Only'}</span>
            </button>

            {effectiveCustomPrint && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  effectiveCustomPrint();
                }}
                className="w-full px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-2 text-blue-600 dark:text-blue-400"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعدادات الطباعة الرسمية المتقدمة' : 'Advanced Print Studio'}</span>
              </button>
            )}

            <div className="border-t border-slate-100 dark:border-slate-800 my-1" />

            <button
              type="button"
              onClick={handleSavePdf}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 font-medium flex items-center justify-between text-rose-700 dark:text-rose-400"
            >
              <span className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ PDF جاهز للطباعة' : 'Save Print-Ready PDF'}</span>
              </span>
              <span className="font-mono text-[10px] opacity-75">A4/A3</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveImage('png')}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center justify-between text-slate-700 dark:text-slate-200"
            >
              <span className="flex items-center gap-2">
                <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                <span>{isAr ? 'حفظ كصورة فائقة الدقة (PNG)' : 'Save High-Res PNG'}</span>
              </span>
              <span className="font-mono text-[10px] opacity-75">2x HD</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveImage('jpeg')}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center justify-between text-slate-700 dark:text-slate-300"
            >
              <span className="flex items-center gap-2">
                <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>{isAr ? 'حفظ كصورة JPG خفيفة' : 'Save Image (JPG)'}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveWord}
              className="w-full px-2.5 py-1.5 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium flex items-center justify-between text-blue-700 dark:text-blue-400"
            >
              <span className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
              </span>
            </button>

            {onExportExcel && (
              <button
                type="button"
                onClick={handleSaveExcel}
                className="w-full px-2.5 py-1.5 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-medium flex items-center justify-between text-emerald-700 dark:text-emerald-400"
              >
                <span className="flex items-center gap-2">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير Excel (+ المعادلات)' : 'Export Excel + Formulas'}</span>
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live WYSIWYG Print Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-xs flex flex-col no-print"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="bg-[#0F1623] border-b border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-white">
            <div>
              <h3 className="font-semibold text-sm">{title}</h3>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'معاينة طبق الأصل لما سيظهر في الطباعة وملف PDF'
                  : 'Exact WYSIWYG Print & PDF Preview'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-slate-900 border border-slate-800 rounded-md p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewOrient('portrait')}
                  className={`px-2.5 py-1 rounded font-medium ${previewOrient === 'portrait' ? 'bg-blue-600 text-white' : 'text-slate-300'}`}
                >
                  {isAr ? 'طولي (Portrait)' : 'Portrait'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOrient('landscape')}
                  className={`px-2.5 py-1 rounded font-medium ${previewOrient === 'landscape' ? 'bg-blue-600 text-white' : 'text-slate-300'}`}
                >
                  {isAr ? 'عرضي (Landscape)' : 'Landscape'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  void handleDirectPrint();
                }}
                className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isAr ? 'طباعة الآن' : 'Print Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  void handleSavePdf();
                }}
                className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ PDF' : 'Save PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  void handleSaveImage('png');
                }}
                className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-6 flex items-start justify-center">
            <div className="bg-white shadow-2xl rounded-md p-4 max-w-5xl w-full border border-slate-300">
              {previewUrl?.trim() ? <img src={previewUrl} alt={title} className="w-full h-auto rounded border border-slate-200" /> : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
