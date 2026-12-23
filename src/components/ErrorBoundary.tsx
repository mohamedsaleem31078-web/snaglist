import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; language?: 'ar' | 'en' },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; language?: 'ar' | 'en' }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error?.message || 'Unexpected error';
    try {
      const parsed = JSON.parse(displayMsg);
      if (parsed && parsed.error) {
        displayMsg = `${parsed.operationType || 'sync'}: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: displayMsg };
  }

  componentDidCatch(error: Error) {
    console.error('GEM ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const isAr = (this.props.language || 'ar') === 'ar';
      return (
        <div
          className="min-h-[240px] flex flex-col items-center justify-center p-6 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg m-4 text-center shadow-sm"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="w-12 h-12 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 flex items-center justify-center mb-3">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            {isAr ? 'تعذر إتمام العملية السحابية' : 'Cloud Operation Interrupted'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mb-4 break-words">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
