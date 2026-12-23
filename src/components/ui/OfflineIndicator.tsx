import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RefreshCw, WifiOff } from 'lucide-react';
import type { SyncProgressInfo } from '../../utils/cloudSync';

interface OfflineIndicatorProps {
  language?: 'ar' | 'en';
  isSyncing?: boolean;
  syncProgress?: SyncProgressInfo | null;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  language = 'ar',
  isSyncing = false,
  syncProgress = null,
}) => {
  const [offline, setOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const isAr = language === 'ar';

  useEffect(() => {
    const handleOnline = () => setOffline(false);
    const handleOffline = () => setOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const hasRatio = Boolean(syncProgress && syncProgress.total > 0);
  const pct = hasRatio
    ? Math.min(100, Math.max(8, Math.round((syncProgress!.done / syncProgress!.total) * 100)))
    : 38;

  return (
    <>
      {isSyncing && !offline && (
        <>
          <div
            aria-hidden="true"
            className="fixed top-0 inset-x-0 h-[3px] z-[1160] bg-slate-200/50 dark:bg-slate-800/70 overflow-hidden no-print"
          >
            <div
              className="h-full bg-[#D66926] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div
            role="status"
            dir={isAr ? 'rtl' : 'ltr'}
            className="fixed bottom-4 end-4 z-[1155] rounded-full bg-slate-900/90 text-white px-3 py-1.5 text-[11px] font-medium flex items-center gap-2 shadow-lg border border-slate-700/80 no-print"
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#D66926] shrink-0" />
            <span className="tabular-nums">
              {hasRatio
                ? isAr
                  ? `جاري المزامنة ${syncProgress!.done}/${syncProgress!.total} (${pct}%)`
                  : `Syncing ${syncProgress!.done}/${syncProgress!.total} (${pct}%)`
                : isAr
                ? 'جاري المزامنة السحابية...'
                : 'Cloud syncing...'}
            </span>
          </div>
        </>
      )}

      <AnimatePresence>
        {offline && (
          <motion.div
            initial={{ y: -32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -32, opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="status"
            dir={isAr ? 'rtl' : 'ltr'}
            className="fixed top-0 inset-x-0 z-[1150] bg-amber-600 text-white px-4 py-1.5 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm no-print"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isAr
                ? 'وضع الأوفلاين نشط — التغييرات والصور تُحفظ محلياً وتُزامَن عند عودة الشبكة'
                : 'Offline mode active — edits and photos save locally until reconnected'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
