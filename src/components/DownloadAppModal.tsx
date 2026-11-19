import React, { useState } from 'react';
import {
  X, Download, Monitor, Check, Copy, HardDrive,
  ShieldCheck, Laptop, Share2, Save, Database, Terminal, FolderOpen, Code2
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ProjectMetadata } from '../types';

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
  const [activeTab, setActiveTab] = useState<'install' | 'guide'>('install');

  if (!isOpen) return null;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-200"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden text-slate-800 max-h-[92vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0f2237] text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 font-bold shadow-md shrink-0">
              <Download className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {isAr ? 'تحميل وتثبيت البرنامج على الجهاز' : 'Download & Install Desktop Application'}
              </h2>
              <p className="text-xs text-amber-300">
                {isAr
                  ? 'نسخة مستقلة جاهزة للتشغيل الفوري بضغطة زر وبدون الحاجة للإنترنت أو برامج إضافية'
                  : 'Standalone offline desktop launcher — ready to run with zero prerequisites'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-200 bg-slate-100 px-6 pt-2 text-xs font-bold gap-2">
          <button
            onClick={() => setActiveTab('install')}
            className={`py-2 px-4 rounded-t-lg transition-all border-t-2 ${
              activeTab === 'install'
                ? 'bg-white text-slate-900 border-amber-500 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 border-transparent'
            }`}
          >
            {isAr ? 'تحميل نسخة الكمبيوتر والتثبيت' : 'Desktop Download & Install'}
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`py-2 px-4 rounded-t-lg transition-all border-t-2 ${
              activeTab === 'guide'
                ? 'bg-white text-slate-900 border-amber-500 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 border-transparent'
            }`}
          >
            {isAr ? 'طريقة الحفظ ونقل البيانات' : 'Data Auto-Save & Backup Guide'}
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">

          {activeTab === 'install' && (
            <>
              {/* PRIMARY METHOD: Updated Zero-Dependency Windows/Mac Desktop ZIP */}
              <div className="bg-gradient-to-br from-amber-50 to-orange-50/70 border-2 border-amber-500 rounded-2xl p-5 space-y-4 shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 font-bold shadow-md shrink-0">
                      <HardDrive className="w-5 h-5 text-slate-950" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {isAr ? 'حزمة سطح المكتب المستقلة المحدثة' : 'Standalone Offline Desktop Package'}
                      </h3>
                      <p className="text-xs text-amber-900 font-medium">
                        {isAr
                          ? 'تعمل على أي جهاز ويندوز بدون تثبيت Node.js أو أي إضافات وبدون إنترنت'
                          : 'Runs directly on Windows 10/11, macOS, or Linux without extra installations'}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[10px] shadow-xs">
                    {isAr ? 'مُحدّثة وتعمل فوراً' : 'Verified Offline Ready'}
                  </span>
                </div>

                {/* Clear 3-Step Launcher Guide matching exact files inside ZIP */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-1">
                    <strong className="text-slate-900 font-bold text-xs flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                      <span>{isAr ? '1. استخراج المجلد' : '1. Extract ZIP Folder'}</span>
                    </strong>
                    <p className="text-slate-600 leading-relaxed">
                      {isAr
                        ? 'اضغط كليك يمين على الملف المضغوط ثم "استخراج الكل" (Extract All) داخل أي مجلد على جهازك.'
                        : 'Right-click the downloaded ZIP file and choose "Extract All" to a folder on your PC.'}
                    </p>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-1">
                    <strong className="text-slate-900 font-bold text-xs flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{isAr ? '2. أيقونة "تشغيل" خارج المجلد' : '2. One-Click Launch Outside Folder'}</span>
                    </strong>
                    <p className="text-slate-600 leading-relaxed">
                      {isAr ? (
                        <>
                          بعد فك الضغط ستجد أيقونة خارج المجلد مكتوب عليها{' '}
                          <span className="font-bold text-amber-900 bg-amber-50 px-1.5 rounded">
                            تشغيل
                          </span>{' '}
                          — اضغط عليها مرتين ليعمل البرنامج بأحدث تعديلات فوراً.
                        </>
                      ) : (
                        <>
                          Double-click{' '}
                          <span className="font-mono font-bold text-amber-900 bg-amber-50 px-1 rounded">
                            تشغيل.vbs
                          </span>{' '}
                          right outside the folder to open the latest build immediately.
                        </>
                      )}
                    </p>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-1">
                    <strong className="text-slate-900 font-bold text-xs flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-blue-600" />
                      <span>{isAr ? '3. تحديث تلقائي واختصار سطح المكتب' : '3. Auto-Update & Desktop Icon'}</span>
                    </strong>
                    <p className="text-slate-600 leading-relaxed">
                      {isAr
                        ? 'ينشئ المشغّل اختصار البرنامج على سطح المكتب، ويغلق أي نسخة قديمة ويمسح الكاش تلقائياً لضمان ظهور كل التعديلات.'
                        : 'Updates your Desktop shortcut and replaces any old running server or cache automatically.'}
                    </p>
                  </div>
                </div>

                {/* Big Direct Download Button */}
                <a
                  href={`/api/download/desktop-package?t=${Date.now()}`}
                  download="GEM_Construction_Management_Desktop.zip"
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg hover:shadow-xl transition-all cursor-pointer no-underline"
                >
                  <Download className="w-5 h-5 text-white" />
                  <span>
                    {isAr
                      ? 'تحميل حزمة البرنامج للكمبيوتر الآن (.zip)'
                      : 'Download Desktop Package Now (.zip)'}
                  </span>
                </a>

                <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-amber-200/80 gap-2">
                  <span className="flex items-center gap-1 font-semibold text-emerald-800">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>
                      {isAr
                        ? 'تشغيل مضمون بدون إنترنت مع حفظ تلقائي لحظي وعند الإغلاق'
                        : 'Guaranteed offline execution with automatic save on close'}
                    </span>
                  </span>
                  <span className="font-mono text-slate-500">
                    {isAr ? 'يعمل على Windows 10 / 11 و Mac' : 'Windows 10/11 & macOS Compatible'}
                  </span>
                </div>
              </div>

              {/* SECOND METHOD: Direct Browser / PWA Desktop Install */}
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-slate-700" />
                  <h3 className="text-xs font-bold text-slate-800">
                    {isAr
                      ? 'الطريقة السريعة الثانية: التثبيت المباشر كتطبيق من المتصفح'
                      : 'Alternative Method: Direct Browser App Install (PWA)'}
                  </h3>
                </div>

                <p className="text-slate-600 text-[11px] leading-relaxed">
                  {isAr
                    ? 'يمكنك تثبيت البرنامج مباشرة من متصفح Edge أو Chrome ليظهر كأيقونة على سطح المكتب وشريط المهام بدون تحميل ملفات مضغوطة.'
                    : 'Install directly from Microsoft Edge or Google Chrome to add a native app icon to your desktop and taskbar.'}
                </p>

                {isInstalled ? (
                  <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-800 font-bold text-xs flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>
                      {isAr
                        ? 'البرنامج مثبت بالفعل ويعمل كتطبيق سطح مكتب مستقل!'
                        : 'Already installed as a standalone desktop app!'}
                    </span>
                  </div>
                ) : isInstallable ? (
                  <button
                    onClick={install}
                    className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
                  >
                    <Monitor className="w-4 h-4 text-slate-950" />
                    <span>
                      {isAr ? 'تثبيت البرنامج مباشرة على الجهاز الآن' : 'Install App on This Device Now'}
                    </span>
                  </button>
                ) : isIOS ? (
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 space-y-1 text-[11px]">
                    <strong className="block text-xs font-bold">
                      {isAr ? 'طريقة التثبيت على آيفون / آيباد:' : 'Install on iPhone / iPad:'}
                    </strong>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>{isAr ? 'اضغط على زر المشاركة (Share) في متصفح Safari.' : 'Tap Share in Safari.'}</li>
                      <li>{isAr ? 'اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).' : 'Tap Add to Home Screen.'}</li>
                    </ol>
                  </div>
                ) : (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-slate-700 space-y-1 text-[11px]">
                    <strong className="block text-xs font-bold text-amber-900">
                      {isAr ? 'خطوة التثبيت من متصفح Edge أو Chrome:' : 'Browser Installation Step:'}
                    </strong>
                    <p>
                      {isAr
                        ? 'افتح قائمة المتصفح (⋮) أو (⋯) أعلى الشاشة ← التطبيقات (Apps) ← تثبيت هذا الموقع كتطبيق (Install this site as an app).'
                        : 'Open browser menu → Apps → Install this site as an app.'}
                    </p>
                  </div>
                )}
              </div>

              {/* THIRD METHOD: Portable Offline Database Backup */}
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Database className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {isAr ? 'تصدير نسخة احتياطية كاملة للبيانات (.gemdata)' : 'Export Full Portable Data Backup (.gemdata)'}
                  </h3>
                </div>

                <p className="text-slate-600 text-[11px] leading-relaxed">
                  {isAr
                    ? 'ملف واحد خفيف يحتوي على كافة الملاحظات والصور والجدول الزمني لنقله عبر فلاشة USB إلى النسخة المثبتة على جهازك.'
                    : 'Single portable file containing all snags, photos, schedules, and settings for transferring between devices.'}
                </p>

                <button
                  onClick={() => {
                    onExportPortablePackage();
                    onClose();
                  }}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>{isAr ? 'تحميل ملف البيانات (.gemdata)' : 'Download Data Package (.gemdata)'}</span>
                </button>
              </div>

              {/* FOURTH METHOD: Full Developer Source Code ZIP */}
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-5 h-5 text-indigo-700" />
                    <h3 className="text-sm font-bold text-slate-900">
                      {isAr ? 'تحميل الكود المصدري الكامل للمشروع (Source Code .zip)' : 'Download Full Project Source Code (.zip)'}
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-mono text-[10px] font-bold">
                    src + server + package.json
                  </span>
                </div>

                <p className="text-slate-600 text-[11px] leading-relaxed">
                  {isAr
                    ? 'ملف مضغوط نظيف يحتوي على كافة ملفات الكود المصدري (src و server.ts و package.json و public و scripts و tsconfig) جاهز للتطوير عبر npm install ثم npm run dev.'
                    : 'Clean archive containing full source code (src/, server.ts, package.json, public/, scripts/, tsconfig.json) ready for local npm install & npm run dev.'}
                </p>

                <a
                  href={`/api/download/source-code?t=${Date.now()}`}
                  download="GEM_Construction_Management_SourceCode.zip"
                  className="w-full py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all no-underline"
                >
                  <Download className="w-4 h-4 text-indigo-200" />
                  <span>{isAr ? 'تحميل الكود المصدري الكامل (.zip)' : 'Download Full Source Code (.zip)'}</span>
                </a>
              </div>

              {/* Direct Access Link */}
              <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-2">
                <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                  <Share2 className="w-4 h-4 text-emerald-600" />
                  <span>{isAr ? 'رابط الوصول المباشر:' : 'Direct Access Link:'}</span>
                </h4>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={window.location.href}
                    dir="ltr"
                    className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-600 font-mono text-[11px] flex-1 select-all"
                  />
                  <button
                    onClick={handleCopyLink}
                    className="px-3 py-1.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ' : 'Copy')}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'guide' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <Save className="w-4 h-4 text-emerald-600" />
                  <span>{isAr ? '1. الحفظ التلقائي الدائم للبيانات' : '1. Automatic Local Persistence'}</span>
                </div>
                <p className="text-slate-700 text-[11px] leading-relaxed">
                  {isAr
                    ? 'يتم حفظ كل ملاحظة وصورة وتعديل تلقائياً على جهازك بمجرد كتابته. عند تشغيل البرنامج على الكمبيوتر عبر ملف START_GEM_APP.bat يعمل دائماً على منفذ ثابت لضمان بقاء بياناتك محفوظة في مكانها كل مرة تفتح فيها البرنامج.'
                    : 'Every snag, photo, and schedule update is saved automatically. The desktop launcher binds to a consistent local port so your data stays intact across restarts.'}
                </p>
              </div>

              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <Database className="w-4 h-4 text-blue-600" />
                  <span>{isAr ? '2. نقل شغلك من المتصفح إلى نسخة الكمبيوتر' : '2. Transfer Data Between Browser & Desktop'}</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-slate-700 text-[11px]">
                  <li>{isAr ? 'اضغط "تحميل ملف البيانات (.gemdata)" لحفظ أحدث الملاحظات والصور.' : 'Download the (.gemdata) backup file.'}</li>
                  <li>{isAr ? 'افتح نسخة الكمبيوتر ثم اذهب إلى الإعدادات ← استيراد وفتح نسخة محمولة.' : 'Open the Desktop app → Settings → Import / Restore Backup.'}</li>
                  <li>{isAr ? 'اختر الملف فتنتقل كافة بياناتك وصورك فوراً بدون إنترنت.' : 'Select the file to restore everything immediately offline.'}</li>
                </ol>
              </div>

              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  <span>{isAr ? '3. نصيحة مهمة عند فك الضغط على ويندوز' : '3. Important Windows Extraction Tip'}</span>
                </div>
                <p className="text-slate-700 text-[11px] leading-relaxed">
                  {isAr
                    ? 'تأكد من فك ضغط الملف بالكامل داخل مجلد مستقل (مثل مجلد على سطح المكتب أو القرص D) وعدم تشغيل الملفات من داخل نافذة المعاينة للملف المضغوط.'
                    : 'Always extract the entire ZIP folder first before double-clicking START_GEM_APP.bat.'}
                </p>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
          <span className="text-[11px] text-slate-500 font-medium">
            {isAr ? 'المتحف المصري الكبير · منظومة إدارة التنفيذ' : 'Grand Egyptian Museum · Construction Management'}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

      </div>
    </div>
  );
};
