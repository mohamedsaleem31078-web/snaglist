import React from 'react';
import { 
  X, Check, Eye, EyeOff, ArrowUp, ArrowDown, 
  RotateCcw, Sliders, CheckSquare, Plus, Printer, 
  Download, Camera, Sparkles, Undo2 
} from 'lucide-react';
import { ToolbarConfig } from '../types';

interface ToolbarCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: ToolbarConfig;
  onUpdateConfig: (newConfig: ToolbarConfig) => void;
  language: 'ar' | 'en';
}

const BUTTON_DEFINITIONS: Record<string, { labelAr: string; labelEn: string; icon: any }> = {
  new_snag: { labelAr: 'ملاحظة جديدة (+)', labelEn: 'New Observation (+)', icon: Plus },
  print: { labelAr: 'طباعة وتصدير', labelEn: 'Print & Export', icon: Printer },
  gallery: { labelAr: 'معرض الصور اليومي', labelEn: 'Daily Field Gallery', icon: Camera },
  ai: { labelAr: 'المساعد الذكي (AI)', labelEn: 'AI Assistant', icon: Sparkles },
  download: { labelAr: 'تحميل وتثبيت البرنامج', labelEn: 'Download / Install App', icon: Download },
  undo: { labelAr: 'التراجع والإعادة', labelEn: 'Undo / Redo', icon: Undo2 },
};

export const ToolbarCustomizerModal: React.FC<ToolbarCustomizerModalProps> = ({
  isOpen,
  onClose,
  config,
  onUpdateConfig,
  language,
}) => {
  const isAr = language === 'ar';
  if (!isOpen) return null;

  const safeConfig: ToolbarConfig = config || {
    showNewSnag: true,
    showPrint: true,
    showExcel: true,
    showGallery: true,
    showAiAssistant: true,
    showDownload: true,
    showUndo: true,
    buttonOrder: ['new_snag', 'print', 'gallery', 'ai', 'download', 'undo'],
  };

  const currentOrder = safeConfig.buttonOrder || ['new_snag', 'print', 'gallery', 'ai', 'download', 'undo'];

  const handleToggleVisibility = (key: string) => {
    switch (key) {
      case 'new_snag':
        onUpdateConfig({ ...safeConfig, showNewSnag: !safeConfig.showNewSnag });
        break;
      case 'print':
        onUpdateConfig({ ...safeConfig, showPrint: !safeConfig.showPrint });
        break;
      case 'gallery':
        onUpdateConfig({ ...safeConfig, showGallery: !safeConfig.showGallery });
        break;
      case 'ai':
        onUpdateConfig({ ...safeConfig, showAiAssistant: !safeConfig.showAiAssistant });
        break;
      case 'download':
        onUpdateConfig({ ...safeConfig, showDownload: !safeConfig.showDownload });
        break;
      case 'undo':
        onUpdateConfig({ ...safeConfig, showUndo: !safeConfig.showUndo });
        break;
    }
  };

  const isVisible = (key: string) => {
    switch (key) {
      case 'new_snag': return safeConfig.showNewSnag;
      case 'print': return safeConfig.showPrint;
      case 'gallery': return safeConfig.showGallery;
      case 'ai': return safeConfig.showAiAssistant;
      case 'download': return safeConfig.showDownload;
      case 'undo': return safeConfig.showUndo;
      default: return true;
    }
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentOrder.length) return;

    const copy = [...currentOrder];
    const temp = copy[index];
    copy[index] = copy[targetIndex];
    copy[targetIndex] = temp;

    onUpdateConfig({
      ...config,
      buttonOrder: copy,
    });
  };

  const handleResetDefaults = () => {
    onUpdateConfig({
      showNewSnag: true,
      showPrint: true,
      showExcel: true,
      showGallery: true,
      showAiAssistant: true,
      showDownload: true,
      showUndo: true,
      buttonOrder: ['new_snag', 'print', 'gallery', 'ai', 'download', 'undo'],
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="bg-white dark:bg-[#0F1623] rounded-lg max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col font-sans text-slate-900 dark:text-slate-100">
        
        {/* Header */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                {isAr ? 'تخصيص وترتيب أزرار شريط التحكم' : 'Customize Toolbar Buttons'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? 'إظهار أو إخفاء أي زر وإعادة ترتيب مكانه لمنع زحمة الشاشة' : 'Show, hide or reorder buttons to avoid clutter'}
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

        {/* List of Buttons */}
        <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto bg-[#F8FAFC] dark:bg-[#090D16]">
          {currentOrder.map((btnKey, idx) => {
            const def = BUTTON_DEFINITIONS[btnKey] || { labelAr: btnKey, labelEn: btnKey, icon: CheckSquare };
            const visible = isVisible(btnKey);
            const Icon = def.icon;

            return (
              <div
                key={btnKey}
                className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                  visible
                    ? 'bg-white dark:bg-[#0F1623] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                    : 'bg-slate-100/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800/60 text-slate-400 line-through'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-code font-semibold flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <Icon className={`w-4 h-4 ${visible ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                  <span className="font-semibold text-xs">
                    {isAr ? def.labelAr : def.labelEn}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleMove(idx, 'up')}
                    disabled={idx === 0}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-20 text-slate-600 dark:text-slate-300"
                    title={isAr ? 'تحريك لأعلى' : 'Move Up'}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => handleMove(idx, 'down')}
                    disabled={idx === currentOrder.length - 1}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-20 text-slate-600 dark:text-slate-300"
                    title={isAr ? 'تحريك لأسفل' : 'Move Down'}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => handleToggleVisibility(btnKey)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors border ${
                      visible
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                        : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{visible ? (isAr ? 'ظاهر' : 'Visible') : (isAr ? 'مخفي' : 'Hidden')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <button
            onClick={handleResetDefaults}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isAr ? 'استعادة الترتيب الافتراضي' : 'Reset Defaults'}</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors"
          >
            {isAr ? 'حفظ وتطبيق' : 'Save & Apply'}
          </button>
        </div>

      </div>
    </div>
  );
};
