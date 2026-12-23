import React, { useState } from 'react';
import {
  X, Download, Monitor, Check, Copy, HardDrive,
  ShieldCheck, Laptop, Share2, Save, Database, Terminal, FolderOpen, Code2, Smartphone, ExternalLink, Loader2, AlertCircle
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ProjectMetadata } from '../types';
import { firebaseProjectId } from '../firebase';

interface DownloadAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportPortablePackage: () => void;
  project: ProjectMetadata;
  language?: 'ar' | 'en';
}

export const DownloadAppModal: React.FC<DownloadAppModalProps> = ({
  isOpen,
  onClose,
  onExportPortablePackage,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMobileLink, setCopiedMobileLink] = useState(false);
  const [copiedLocalhost, setCopiedLocalhost] = useState(false);
  const [activeTab, setActiveTab] = useState<'install' | 'guide'>('install');
  const [downloadingKind, setDownloadingKind] = useState<'desktop' | 'source' | null>(null);
  const [downloadError, setDownloadError] = useState<{ kind: 'desktop' | 'source'; msg: string } | null>(null);

  if (!isOpen) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  const isLocalDesktopServer =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    Number(window.location.port || 0) >= 4173 &&
    Number(window.location.port || 0) <= 4199;
  const mobileAppUrl = origin ? `${origin}/?mode=mobile` : '/?mode=mobile';
  const desktopAppUrl = origin ? `${origin}/?mode=desktop` : '/?mode=desktop';
  const firebaseDomainsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;

  const hasValidZipStructure = (bytes: Uint8Array): boolean => {
    if (bytes.byteLength < 100_000) return false;
    // Check ZIP Local File Header magic "PK\x03\x04"
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
      return false;
    }
    // Verify End of Central Directory "PK\x05\x06" exists near the end of the stream (proves non-truncated download)
    const searchStart = Math.max(0, bytes.byteLength - 65_600);
    for (let i = bytes.byteLength - 22; i >= searchStart; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        return true;
      }
    }
    return false;
  };

  const handleVerifiedZipDownload = async (kind: 'desktop' | 'source') => {
    if (downloadingKind) return;
    setDownloadError(null);
    setDownloadingKind(kind);

    const filename =
      kind === 'desktop'
        ? 'GEM_Construction_Management_Desktop.zip'
        : 'GEM_Construction_Management_SourceCode.zip';
    const primaryUrl =
      kind === 'desktop'
        ? `/api/download/desktop-package?t=${Date.now()}`
        : `/api/download/source-code?t=${Date.now()}`;
    const fallbackUrl =
      kind === 'desktop'
        ? `/assets/downloads/GEM_Construction_Management_Desktop.zip?t=${Date.now()}`
        : `/assets/downloads/GEM_Construction_Management_SourceCode.zip?t=${Date.now()}`;

    try {
      let validBuffer: ArrayBuffer | null = null;
      for (const candidateUrl of [primaryUrl, fallbackUrl]) {
        try {
          const resp = await fetch(candidateUrl, { cache: 'no-store' });
          if (!resp.ok) continue;
          const ctype = (resp.headers.get('content-type') || '').toLowerCase();
          if (ctype.includes('text/html')) continue;
          const buf = await resp.arrayBuffer();
          if (hasValidZipStructure(new Uint8Array(buf))) {
            validBuffer = buf;
            break;
          }
        } catch {
          // Try next candidate
        }
      }

      if (!validBuffer) {
        setDownloadError({
          kind,
          msg: isLocalDesktopServer
            ? isAr
              ? 'أنت تستخدم الآن نسخة الكمبيوتر المحلية — لتحميل التحديث الجديد يرجى فتح رابط البرنامج من المتصفح السحابي ثم الضغط على التحميل.'
              : 'You are currently running the local offline desktop app — open the web app URL in your browser to download the latest ZIP update.'
            : isAr
            ? 'تعذر التحقق من سلامة الملف المضغوط أو اكتمل بشكل ناقص — يرجى إعادة المحاولة أثناء استقرار الإنترنت.'
            : 'Could not verify a complete valid ZIP file — please retry with a stable internet connection.',
        });
        return;
      }

      const blob = new Blob([validBuffer], { type: 'application/zip' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } finally {
      setDownloadingKind(null);
    }
  };

  const handleCopyLink = () => {
    void navigator.clipboard.writeText(desktopAppUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyMobileLink = () => {
    void navigator.clipboard.writeText(mobileAppUrl);
    setCopiedMobileLink(true);
    setTimeout(() => setCopiedMobileLink(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[92vh] flex flex-col font-sans">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="GEM"
              className="w-10 h-10 rounded-lg bg-white p-0.5 shrink-0 border border-slate-200 dark:border-slate-700"
            />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'تثبيت تطبيق المتحف على الكمبيوتر والموبايل' : 'Install GEM App on PC & Mobile'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'أيقونة المتحف المصري الكبير دائمة + مزامنة فورية 100% + نسخة أوفلاين'
                  : 'Official GEM Museum icon + Instant Cloud Sync + Offline Desktop edition'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] px-5 pt-2 text-xs font-semibold gap-2">
          <button
            onClick={() => setActiveTab('install')}
            className={`py-2 px-4 border-b-2 transition-colors ${
              activeTab === 'install'
                ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-transparent'
            }`}
          >
            {isAr ? 'التثبيت المباشر ونسخة الكمبيوتر' : 'Direct App Install & Desktop'}
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`py-2 px-4 border-b-2 transition-colors ${
              activeTab === 'guide'
                ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-transparent'
            }`}
          >
            {isAr ? 'طريقة الحفظ والمزامنة' : 'Sync & Auto-Save Guide'}
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs bg-[#F8FAFC] dark:bg-[#090D16]">

          {activeTab === 'install' && (
            <>
              {/* RECOMMENDED #1: Permanent Standalone Desktop + Mobile App */}
              <div className="bg-slate-900 dark:bg-[#0B0F17] text-white border border-slate-800 rounded-lg p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <img
                      src="/pwa-192x192.png"
                      alt="GEM Museum Logo"
                      className="w-11 h-11 rounded-lg bg-white p-0.5 border border-slate-700 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-semibold text-white">
                          {isAr ? 'التثبيت الدائم بأيقونة المتحف للكمبيوتر والموبايل' : 'Permanent App Install (PC & Mobile)'}
                        </h3>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          <span>{isAr ? 'المزامنة تعمل فوراً' : 'Zero-Setup Cloud Sync'}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 font-medium mt-0.5">
                        {isAr
                          ? 'ينشئ أيقونة دائمة بشعار المتحف المصري الكبير على سطح المكتب وشاشة الموبايل'
                          : 'Creates a permanent GEM Museum icon on Desktop & Phone with working Sync'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* PC Direct Install Actions */}
                <div className="bg-slate-800/80 border border-slate-700 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-blue-300 flex items-center gap-1.5">
                      <Laptop className="w-4 h-4" />
                      <span>{isAr ? 'أولاً: تثبيت البرنامج الدائم على الكمبيوتر (Desktop App)' : '1. Desktop App (Windows / Mac)'}</span>
                    </span>
                    {isInstalled && (
                      <span className="text-emerald-400 text-[11px] font-semibold inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>{isAr ? 'مثبت ويعمل الآن' : 'Installed'}</span>
                      </span>
                    )}
                  </div>

                  {!isInstalled && (
                    <div className="flex flex-wrap gap-2">
                      {isInstallable && (
                        <button
                          type="button"
                          onClick={() => void install()}
                          className="flex-1 min-w-[200px] py-2.5 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Monitor className="w-4 h-4" />
                          <span>{isAr ? 'تثبيت برنامج الكمبيوتر بأيقونة المتحف الآن' : 'Install Desktop App Now'}</span>
                        </button>
                      )}
                      {inIframe && (
                        <a
                          href={desktopAppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 min-w-[200px] py-2.5 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 no-underline"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>{isAr ? 'فتح وتثبيت برنامج الكمبيوتر بأيقونة المتحف' : 'Open & Install Desktop App'}</span>
                        </a>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isAr
                      ? 'في Chrome أو Microsoft Edge: اضغط أيقونة التثبيت في شريط العنوان ثم «تثبيت»، ليظهر على سطح المكتب وشريط المهام كبرنامج ويندوز مستقل.'
                      : 'In Chrome/Edge: click the Install icon in the address bar → Install to pin it as a permanent Desktop App.'}
                  </p>
                </div>

                {/* Mobile Direct Install Actions */}
                <div className="bg-slate-800/80 border border-slate-700 rounded-lg p-3 space-y-2.5">
                  <div className="font-semibold text-blue-300 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4" />
                    <span>{isAr ? 'ثانياً: تثبيت تطبيق الموبايل المستقل (شاشة رئيسية / Samsung)' : '2. Permanent Standalone Mobile Field App'}</span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={mobileAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-[200px] py-2 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 no-underline"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{isAr ? 'فتح وتثبيت تطبيق الموبايل بأيقونة GEM' : 'Open & Install Standalone Mobile App'}</span>
                    </a>
                    {isInstallable && (
                      <button
                        type="button"
                        onClick={() => void install()}
                        className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isAr ? 'تثبيت الآن كـ App' : 'Install App Now'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-md p-2">
                    <input
                      type="text"
                      readOnly
                      value={mobileAppUrl}
                      dir="ltr"
                      className="bg-transparent text-slate-200 font-code text-[11px] flex-1 px-1.5 select-all focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCopyMobileLink}
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1 shrink-0"
                    >
                      {copiedMobileLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedMobileLink ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ رابط الموبايل' : 'Copy Link')}</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isIOS
                      ? isAr
                        ? 'على الآيفون (Safari): افتح الرابط أعلاه ← زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، لتنزل أيقونة التطبيق ويعمل بكامل الشاشة.'
                        : 'On iPhone Safari: Share → Add to Home Screen for a full-screen standalone icon.'
                      : isAr
                      ? 'على أجهزة أندرويد وSamsung (Chrome / Samsung Internet): اضغط زر التثبيت أعلاه أو من قائمة المتصفح «تثبيت التطبيق / Install app» ليُثبَّت كتطبيق WebAPK رسمي بأيقونته في قائمة تطبيقات الموبايل ويعمل بدون شريط متصفح وبدون إنترنت (ملاحظة: المتصفح لا يولّد ملف تثبيت .apk ثنائي منفصل).'
                      : 'On Android & Samsung (Chrome / Samsung Internet): choose "Install app" from the menu to install as a standalone WebAPK icon in your app drawer (browsers do not compile standalone binary .apk files).'}
                  </p>
                </div>
              </div>

              {/* SECOND METHOD: Standalone Offline Windows/Mac Desktop ZIP */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-md bg-blue-600 flex items-center justify-center text-white font-semibold shrink-0">
                      <HardDrive className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? 'نسخة سطح المكتب المستقلة للعمل بدون إنترنت (.zip)' : 'Standalone Offline Desktop Package (.zip)'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                        {isAr
                          ? 'تعمل محلياً بدون إنترنت وتزامن تلقائياً فور عودة الاتصال — بأيقونة المتحف المصري الكبير'
                          : 'Runs offline on Windows/Mac and auto-syncs immediately whenever internet connects'}
                      </p>
                    </div>
                  </div>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                    {isAr ? 'أيقونة المتحف الجديدة' : 'Updated GEM Icon'}
                  </span>
                </div>

                {/* Clear 3-Step Launcher Guide */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div className="p-3 bg-slate-50 dark:bg-[#0B0F17] rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                    <strong className="text-slate-900 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isAr ? '1. استخراج المجلد' : '1. Extract ZIP Folder'}</span>
                    </strong>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr
                        ? 'اضغط كليك يمين على الملف المضغوط ثم "استخراج الكل" (Extract All) داخل أي مجلد على جهازك.'
                        : 'Right-click the downloaded ZIP file and choose "Extract All".'}
                    </p>
                  </div>

                  <div className="p-3 bg-slate-50 dark:bg-[#0B0F17] rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                    <strong className="text-slate-900 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{isAr ? '2. تشغيل بأيقونة "تشغيل"' : '2. Click Launcher'}</span>
                    </strong>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr
                        ? 'بعد فك الضغط ستجد أيقونة «تشغيل» خارج المجلد — اضغط عليها مرتين لفتح البرنامج فوراً.'
                        : 'Double-click تشغيل.vbs outside the folder to launch immediately.'}
                    </p>
                  </div>

                  <div className="p-3 bg-slate-50 dark:bg-[#0B0F17] rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                    <strong className="text-slate-900 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isAr ? '3. اختصار سطح المكتب' : '3. Desktop Shortcut'}</span>
                    </strong>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isAr
                        ? 'يُنشئ المشغّل اختصاراً دائماً بأيقونة المتحف على سطح المكتب.'
                        : 'Automatically creates a Desktop shortcut with the GEM logo.'}
                    </p>
                  </div>
                </div>

                {/* Big Verified Direct Download Button */}
                <button
                  type="button"
                  disabled={downloadingKind !== null}
                  onClick={() => void handleVerifiedZipDownload('desktop')}
                  className="w-full py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {downloadingKind === 'desktop' ? (
                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 text-white" />
                  )}
                  <span>
                    {downloadingKind === 'desktop'
                      ? isAr
                        ? 'جاري تحميل وفحص الملف المضغوط...'
                        : 'Downloading & verifying ZIP...'
                      : isAr
                      ? 'تحميل نسخة الكمبيوتر المحلية (.zip)'
                      : 'Download Desktop Package (.zip)'}
                  </span>
                </button>
                {downloadError?.kind === 'desktop' && (
                  <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-[11px] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{downloadError.msg}</span>
                  </div>
                )}

                {/* Clear one-time note for Google Sync on localhost:4173 */}
                <div className="bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 text-[11px] text-slate-700 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {isAr
                      ? 'ملاحظة لمرة واحدة لتفعيل المزامنة داخل النسخة المضغوطة (localhost):'
                      : 'One-time step to enable Google Sync on localhost:'}
                  </div>
                  <p className="leading-relaxed">
                    {isAr
                      ? 'لأن النسخة المضغوطة تعمل محلياً على (localhost)، يجب إضافة كلمة localhost مرة واحدة فقط داخل النطاقات المعتمدة (Authorized domains) في Firebase أو تثبيت التطبيق بالطريقة الأولى أعلاه التي لا تحتاج أي إعداد.'
                      : 'Because the ZIP runs locally on localhost, add "localhost" once to Firebase Authorized Domains, or use Option #1 above for zero setup.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText('localhost');
                        setCopiedLocalhost(true);
                        setTimeout(() => setCopiedLocalhost(false), 2000);
                      }}
                      className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-[11px] flex items-center gap-1"
                    >
                      {copiedLocalhost ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedLocalhost ? (isAr ? 'تم نسخ localhost' : 'Copied localhost') : (isAr ? 'نسخ localhost' : 'Copy localhost')}</span>
                    </button>
                    <a
                      href={firebaseDomainsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] flex items-center gap-1 no-underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{isAr ? 'فتح إعدادات Firebase Auth' : 'Open Firebase Domains'}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* THIRD METHOD: Portable Offline Database Backup */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'تصدير نسخة احتياطية كاملة للبيانات (.gemdata)' : 'Export Full Portable Data Backup (.gemdata)'}
                  </h3>
                </div>

                <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
                  {isAr
                    ? 'ملف واحد خفيف يحتوي على كافة الملاحظات والصور والجدول الزمني لنقله عبر فلاشة USB إلى أي جهاز.'
                    : 'Single portable file containing all snags, photos, schedules, and settings.'}
                </p>

                <button
                  onClick={() => {
                    onExportPortablePackage();
                    onClose();
                  }}
                  className="w-full py-2.5 rounded-md bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isAr ? 'تحميل ملف البيانات (.gemdata)' : 'Download Data Package (.gemdata)'}</span>
                </button>
              </div>

              {/* FOURTH METHOD: Full Developer Source Code ZIP */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {isAr ? 'تحميل الكود المصدري الكامل للمشروع (Source Code .zip)' : 'Download Full Project Source Code (.zip)'}
                    </h3>
                  </div>
                  <span className="text-indigo-600 dark:text-indigo-300 font-code text-[10px] font-semibold">
                    src · server · package.json
                  </span>
                </div>

                <button
                  type="button"
                  disabled={downloadingKind !== null}
                  onClick={() => void handleVerifiedZipDownload('source')}
                  className="w-full py-2.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {downloadingKind === 'source' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {downloadingKind === 'source'
                      ? isAr
                        ? 'جاري تحميل وفحص الكود المصدري...'
                        : 'Downloading & verifying source ZIP...'
                      : isAr
                      ? 'تحميل الكود المصدري الكامل (.zip)'
                      : 'Download Full Source Code (.zip)'}
                  </span>
                </button>
                {downloadError?.kind === 'source' && (
                  <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-[11px] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{downloadError.msg}</span>
                  </div>
                )}
              </div>

              {/* Direct Desktop Access Link */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <h4 className="font-semibold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{isAr ? 'رابط تشغيل الكمبيوتر المباشر:' : 'Direct Desktop Access Link:'}</span>
                </h4>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={desktopAppUrl}
                    dir="ltr"
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-700 dark:text-slate-300 font-code text-[11px] flex-1 select-all"
                  />
                  <button
                    onClick={handleCopyLink}
                    className="px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center gap-1"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ' : 'Copy')}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'guide' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300 font-semibold text-sm">
                  <Save className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{isAr ? '1. الحفظ التلقائي والمزامنة الشاملة للكمبيوتر والموبايل' : '1. Zero-Loss Local Save & Cloud Sync'}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed">
                  {isAr
                    ? 'يتم حفظ كل ملاحظة وصورة فورياً على جهازك في قاعدة IndexedDB لا تضيع أبداً، وعند الضغط على «مزامنة الآن» ترتفع الملاحظات والصور بالتوازي وبأقصى سرعة وتسمع تلقائياً في المخططات وسجل الملاحظات ومعرض الصور والتقرير المصور والتقارير.'
                    : 'Every observation and photo is saved immediately in IndexedDB and synced in parallel across Plan, Punch List, Gallery, Photo Report, and Reports.'}
                </p>
              </div>

              <div className="p-4 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 dark:text-blue-300 font-semibold text-sm">
                  <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? '2. نقل شغلك احتياطياً بدون إنترنت (.gemdata)' : '2. Offline Portable Transfer (.gemdata)'}</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300 text-[11px]">
                  <li>{isAr ? 'اضغط "تحميل ملف البيانات (.gemdata)" لحفظ أحدث الملاحظات والصور.' : 'Download the (.gemdata) backup file.'}</li>
                  <li>{isAr ? 'افتح البرنامج على الجهاز الآخر — الإعدادات — استيراد نسخة محمولة.' : 'Open the app on target PC → Settings → Restore Backup.'}</li>
                </ol>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? '3. نصيحة مهمة عند استخدام الملف المضغوط' : '3. Important ZIP Extraction Tip'}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed">
                  {isAr
                    ? 'قم باستخراج الملف المضغوط أولاً بالكامل، ثم شغّل أيقونة «تشغيل». وللمزامنة السحابية أضف localhost في Firebase Auth مرة واحدة أو ثبت التطبيق بالطريقة الأولى المباشرة.'
                    : 'Always extract the full ZIP folder first before clicking تشغيل.vbs.'}
                </p>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            {isAr ? 'المتحف المصري الكبير · منظومة إدارة التنفيذ' : 'Grand Egyptian Museum · Construction Management'}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

      </div>
    </div>
  );
};
