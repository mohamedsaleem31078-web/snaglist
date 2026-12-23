import React from 'react';

type ActionKind = 'save' | 'submit' | 'publish' | 'send' | 'approve' | 'delete';
type ActionState = 'idle' | 'working' | 'success' | 'error';

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  action: ActionKind;
  state?: ActionState;
  isAr?: boolean;
  onConfirmHighImpact?: () => boolean | Promise<boolean>;
}

const labels = {
  save: { ar: 'حفظ مسودة', en: 'Save draft' },
  submit: { ar: 'إرسال للمراجعة', en: 'Submit for review' },
  publish: { ar: 'نشر للفريق', en: 'Publish' },
  send: { ar: 'توزيع', en: 'Send' },
  approve: { ar: 'اعتماد رسمي', en: 'Approve' },
  delete: { ar: 'حذف', en: 'Delete' },
};

export function ActionButton({ action, state = 'idle', isAr = true, onConfirmHighImpact, children, onClick, disabled, ...rest }: ActionButtonProps) {
  const highImpact = action === 'publish' || action === 'send' || action === 'approve' || action === 'delete';
  const text = children || (isAr ? labels[action].ar : labels[action].en);
  const color = action === 'delete' ? 'bg-rose-600 hover:bg-rose-700' : action === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : action === 'publish' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-[#0f2237] hover:bg-slate-800';

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = async (event) => {
    if (highImpact && onConfirmHighImpact) {
      const confirmed = await onConfirmHighImpact();
      if (!confirmed) return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...rest}
      type={rest.type || 'button'}
      disabled={disabled || state === 'working'}
      aria-busy={state === 'working'}
      aria-label={typeof text === 'string' ? text : undefined}
      onClick={handleClick}
      className={`min-h-10 rounded-lg px-3 py-2 text-xs font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${color} ${rest.className || ''}`}
    >
      {state === 'working' ? (isAr ? 'جارٍ التنفيذ...' : 'Working...') : state === 'success' ? (isAr ? 'تم بنجاح' : 'Done') : state === 'error' ? (isAr ? 'فشل — إعادة المحاولة' : 'Failed — retry') : text}
    </button>
  );
}
