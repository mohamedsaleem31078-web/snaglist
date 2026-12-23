import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';
export type ToastPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface ToastOptions {
  type?: ToastType;
  title?: string;
  message: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
  position?: ToastPosition;
}

interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration: number;
  action?: ToastOptions['action'];
  position: ToastPosition;
}

interface ToastContextValue {
  toast: (opts: ToastOptions) => string;
  success: (message: string, title?: string) => string;
  error: (message: string, title?: string) => string;
  warning: (message: string, title?: string) => string;
  info: (message: string, title?: string) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TYPE_STYLES: Record<
  ToastType,
  {
    icon: React.ReactNode;
    borderClass: string;
    iconBgClass: string;
    actionClass: string;
  }
> = {
  success: {
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
    borderClass: 'border-emerald-200 dark:border-emerald-800/80',
    iconBgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
    actionClass: 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40',
  },
  error: {
    icon: <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
    borderClass: 'border-rose-200 dark:border-rose-800/80',
    iconBgClass: 'bg-rose-50 dark:bg-rose-950/50',
    actionClass: 'border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40',
  },
  warning: {
    icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
    borderClass: 'border-amber-200 dark:border-amber-800/80',
    iconBgClass: 'bg-amber-50 dark:bg-amber-950/50',
    actionClass: 'border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40',
  },
  info: {
    icon: <Info className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
    borderClass: 'border-blue-200 dark:border-blue-800/80',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/50',
    actionClass: 'border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40',
  },
};

const POS_CLASSES: Record<ToastPosition, string> = {
  'top-left': 'top-4 left-4 items-start',
  'top-center': 'top-4 left-1/2 -translate-x-1/2 items-center',
  'top-right': 'top-4 right-4 items-end',
  'bottom-left': 'bottom-4 left-4 items-start',
  'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2 items-center',
  'bottom-right': 'bottom-4 right-4 items-end',
};

export const ToastProvider: React.FC<{
  children: React.ReactNode;
  defaultPosition?: ToastPosition;
}> = ({ children, defaultPosition = 'top-center' }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (opts: ToastOptions) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = {
        id,
        type: opts.type ?? 'info',
        title: opts.title,
        message: opts.message,
        duration: opts.duration ?? 3800,
        action: opts.action,
        position: opts.position ?? defaultPosition,
      };
      setToasts((prev) => [...prev.slice(-4), item]);
      if (item.duration > 0) {
        window.setTimeout(() => dismiss(id), item.duration);
      }
      return id;
    },
    [defaultPosition, dismiss]
  );

  const clear = useCallback(() => setToasts([]), []);

  const api: ToastContextValue = useMemo(
    () => ({
      toast: push,
      success: (message, title) => push({ type: 'success', message, title }),
      error: (message, title) => push({ type: 'error', message, title }),
      warning: (message, title) => push({ type: 'warning', message, title }),
      info: (message, title) => push({ type: 'info', message, title }),
      dismiss,
      clear,
    }),
    [push, dismiss, clear]
  );

  const grouped = toasts.reduce<Record<string, ToastItem[]>>((acc, item) => {
    (acc[item.position] ||= []).push(item);
    return acc;
  }, {});

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="fixed inset-0 pointer-events-none z-[1200] no-print"
      >
        {(Object.keys(grouped) as ToastPosition[]).map((pos) => (
          <div
            key={pos}
            className={`absolute flex flex-col gap-2 pointer-events-none w-max max-w-[min(420px,calc(100vw-24px))] ${POS_CLASSES[pos]}`}
          >
            <AnimatePresence>
              {grouped[pos].map((item) => {
                const st = TYPE_STYLES[item.type];
                return (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: -10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                    role="status"
                    className={`pointer-events-auto flex items-start gap-2.5 min-w-[260px] bg-white dark:bg-[#0F1623] border ${st.borderClass} rounded-xl px-3.5 py-2.5 shadow-[var(--shadow-pop)] text-slate-900 dark:text-slate-100`}
                  >
                    <div
                      aria-hidden="true"
                      className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center ${st.iconBgClass}`}
                    >
                      {st.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      {item.title && (
                        <div className="text-xs font-semibold text-slate-900 dark:text-white mb-0.5">
                          {item.title}
                        </div>
                      )}
                      <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed break-words">
                        {item.message}
                      </div>
                      {item.action && (
                        <button
                          type="button"
                          onClick={() => {
                            item.action?.onClick();
                            dismiss(item.id);
                          }}
                          className={`mt-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${st.actionClass}`}
                        >
                          {item.action.label}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => dismiss(item.id)}
                      aria-label="Close notification"
                      className="shrink-0 w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: () => '',
      success: () => '',
      error: () => '',
      warning: () => '',
      info: () => '',
      dismiss: () => {},
      clear: () => {},
    };
  }
  return ctx;
}
