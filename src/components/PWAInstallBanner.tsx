import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Laptop, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallBannerProps {
  language?: 'ar' | 'en';
  variant?: 'banner' | 'compact';
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  language = 'ar',
  variant = 'banner',
}) => {
  const isAr = language === 'ar';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Never show once running inside the installed standalone app
  if (isInstalled) {
    return null;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  const mobileUrl = origin ? `${origin}/?mode=mobile` : '/?mode=mobile';
  const desktopUrl = origin ? `${origin}/?mode=desktop` : '/?mode=desktop';
  const isMobileViewport =
    typeof window !== 'undefined' &&
    (window.location.search.includes('mode=mobile') || window.innerWidth < 820);
  const targetInstallUrl = variant === 'banner' || isMobileViewport ? mobileUrl : desktopUrl;

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetInstallUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handlePrimaryClick()}
          className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shrink-0"
          title={
            isAr
              ? 'تثبيت البرنامج بأيقونة المتحف المصري الكبير على الكمبيوتر والموبايل'
              : 'Install GEM Standalone App with Museum Icon'
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isAr ? 'تثبيت التطبيق' : 'Install App'}</span>
        </button>

        {showGuideModal && (
          <InstallGuideModal
            isAr={isAr}
            isIOS={isIOS}
            inIframe={inIframe}
            isDesktopMode={!isMobileViewport}
            installUrl={targetInstallUrl}
            copiedUrl={copiedUrl}
            onCopyUrl={handleCopyUrl}
            onClose={() => setShowGuideModal(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="bg-slate-900 dark:bg-[#0B0F17] text-slate-100 border border-slate-800 rounded-lg p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="GEM Site"
            className="w-11 h-11 rounded-lg border border-blue-500/40 bg-[#0F1623] shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">
              {isAr ? 'ثبّت تطبيق المتحف بأيقونة عالية الدقة' : 'Install GEM App Icon'}
            </div>
            <div className="text-[11px] text-blue-300 leading-snug mt-0.5">
              {isInstallable
                ? isAr
                  ? 'اضغط التثبيت لإضافة أيقونة المتحف المصري الكبير مباشرة للشاشة الرئيسية'
                  : 'Tap Install to add permanent GEM Museum icon'
                : inIframe
                ? isAr
                  ? 'افتح في نافذة مستقلة لتثبيت أيقونة المتحف الدائمة على موبايلك أو جهازك'
                  : 'Open in standalone tab to install permanent Museum icon'
                : isIOS
                ? isAr
                  ? 'يعمل كتطبيق مستقل بدون شريط متصفح — اضغط لخطوات آيفون'
                  : 'Standalone mode — tap for iPhone Safari steps'
                : isAr
                ? 'تثبيت مباشر بأيقونة المتحف على Android أو iPhone أو Windows'
                : 'Add permanent Museum icon on Android, iPhone, or Windows'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handlePrimaryClick()}
          className="min-h-[42px] px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Smartphone className="w-4 h-4" />
          <span>
            {isInstallable
              ? isAr
                ? 'تثبيت الآن'
                : 'Install Now'
              : isAr
              ? 'تثبيت الأيقونة'
              : 'Install Icon'}
          </span>
        </button>
      </div>

      {showGuideModal && (
        <InstallGuideModal
          isAr={isAr}
          isIOS={isIOS}
          inIframe={inIframe}
          isDesktopMode={!isMobileViewport}
          installUrl={targetInstallUrl}
          copiedUrl={copiedUrl}
          onCopyUrl={handleCopyUrl}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </>
  );
};

interface InstallGuideModalProps {
  isAr: boolean;
  isIOS: boolean;
  inIframe: boolean;
  isDesktopMode: boolean;
  installUrl: string;
  copiedUrl: boolean;
  onCopyUrl: () => void;
  onClose: () => void;
}

const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isAr,
  isIOS,
  inIframe,
  isDesktopMode,
  installUrl,
  copiedUrl,
  onCopyUrl,
  onClose,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    dir={isAr ? 'rtl' : 'ltr'}
  >
    <div className="bg-white dark:bg-[#0F1623] rounded-lg border border-slate-200 dark:border-slate-800 w-full max-w-md shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/pwa-192x192.png" alt="GEM" className="w-8 h-8 rounded-md bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0" />
          <div>
            <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              {isAr ? 'تثبيت تطبيق المتحف المصري الكبير' : 'Install Permanent GEM App'}
            </h3>
            <p className="text-[11px] text-blue-600 dark:text-blue-400">
              {isAr ? 'أيقونة رسمية دائمة على الشاشة — مزامنة سحابية فورية' : 'Permanent icon with instant Cloud Sync'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 text-xs leading-relaxed">
        {inIframe && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3 space-y-2">
            <div className="font-semibold text-amber-900 dark:text-amber-200 text-xs">
              {isAr
                ? 'أنت داخل إطار المعاينة — افتح التطبيق في نافذة مستقلة لتظهر علامة التثبيت:'
                : 'Preview frame blocks browser install prompt — open in full tab first:'}
            </div>
            <a
              href={installUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 no-underline"
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                {isAr ? '1. فتح في نافذة التثبيت المباشر (بأيقونة المتحف)' : '1. Open Standalone Install Window'}
              </span>
            </a>
          </div>
        )}

        {isDesktopMode ? (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3.5 space-y-2 text-emerald-900 dark:text-emerald-200">
            <div className="font-semibold text-sm flex items-center gap-1.5">
              <Laptop className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{isAr ? 'التثبيت كبرنامج دائم على الكمبيوتر (Windows / Mac):' : 'Install on Desktop (Chrome / Edge):'}</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 font-medium">
              <li>{isAr ? 'افتح الرابط في نافذة مستقلة من متصفح Chrome أو Microsoft Edge.' : 'Open the URL in Chrome or Microsoft Edge.'}</li>
              <li>{isAr ? 'اضغط أيقونة التثبيت في شريط العنوان أعلى المتصفح، أو القائمة ثم تثبيت التطبيق (Install App).' : 'Click the Install icon in the address bar or menu then Install App.'}</li>
              <li>{isAr ? 'سيظهر البرنامج بأيقونة المتحف المصري الكبير على سطح المكتب وشريط المهام وتعمل المزامنة فوراً.' : 'The GEM Museum icon appears on Desktop & Taskbar with live sync ready.'}</li>
            </ol>
          </div>
        ) : isIOS ? (
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3.5 space-y-2 text-blue-900 dark:text-blue-200">
            <div className="font-semibold text-sm flex items-center gap-1.5">
              <Share className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{isAr ? 'خطوات آيفون / آيباد (Safari):' : 'iPhone / iPad (Safari):'}</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 font-medium">
              <li>{isAr ? 'تأكد من فتح الرابط داخل متصفح Safari.' : 'Open this link directly in Safari.'}</li>
              <li>{isAr ? 'اضغط على زر المشاركة (Share) أسفل الشاشة.' : 'Tap the Share button at the bottom.'}</li>
              <li>{isAr ? 'اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen) ثم «إضافة».' : 'Tap Add to Home Screen, then Add.'}</li>
            </ol>
          </div>
        ) : (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3.5 space-y-2 text-emerald-900 dark:text-emerald-200">
            <div className="font-semibold text-sm">
              {isAr ? 'خطوات تثبيت الأيقونة على Android (Chrome):' : 'Android Chrome Install Steps:'}
            </div>
            <ol className="list-decimal list-inside space-y-1.5 font-medium">
              <li>{isAr ? 'افتح الرابط في نافذة Chrome مستقلة على هاتفك.' : 'Open the link directly in Android Chrome.'}</li>
              <li>{isAr ? 'اضغط قائمة المتصفح أعلى الشاشة ثم «تثبيت التطبيق» أو «الإضافة إلى الشاشة الرئيسية».' : 'Tap browser menu then Install app or Add to Home screen.'}</li>
              <li>{isAr ? 'ستظهر أيقونة المتحف المصري الكبير على شاشة هاتفك لفتحه دائماً بضغطة واحدة.' : 'The GEM Museum icon will appear on your Home Screen.'}</li>
            </ol>
          </div>
        )}

        <div className="bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2">
          <div className="font-semibold text-slate-700 dark:text-slate-200">
            {isDesktopMode
              ? isAr
                ? 'رابط برنامج الكمبيوتر المباشر:'
                : 'Direct Desktop App Link:'
              : isAr
              ? 'رابط تطبيق الموبايل الدائم:'
              : 'Direct Mobile App Link:'}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={installUrl}
              dir="ltr"
              className="flex-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-[11px] text-slate-700 dark:text-slate-200 select-all"
            />
            <button
              type="button"
              onClick={onCopyUrl}
              className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-xs flex items-center gap-1 shrink-0"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUrl ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[42px] rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs"
        >
          {isAr ? 'تم الفهم — إغلاق' : 'Got it'}
        </button>
      </div>
    </div>
  </div>
);
