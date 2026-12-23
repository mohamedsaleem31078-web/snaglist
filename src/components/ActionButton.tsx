import React, { useState } from 'react';
import { Check, Loader2, RotateCcw, Send, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';

export type ActionKind = 'save' | 'submit' | 'publish' | 'send' | 'approve' | 'delete';
export type ActionState = 'idle' | 'working' | 'success' | 'error';

export interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  action: ActionKind;
  state?: ActionState;
  isAr?: boolean;
  onConfirmHighImpact?: () => boolean | Promise<boolean>;
  confirmTitle?: string;
  confirmMessage?: string;
  confirmDetails?: string[];
  requireConfirmModal?: boolean;
}

const labels: Record<ActionKind, { ar: string; en: string }> = {
  save: { ar: 'حفظ مسودة', en: 'Save draft' },
  submit: { ar: 'إرسال للمراجعة', en: 'Submit for review' },
  publish: { ar: 'نشر للفريق', en: 'Publish' },
  send: { ar: 'توزيع', en: 'Send' },
  approve: { ar: 'اعتماد رسمي', en: 'Approve' },
  delete: { ar: 'حذف', en: 'Delete' },
};

const defaultConfirmCopy: Record<
  Extract<ActionKind, 'publish' | 'send' | 'approve' | 'delete'>,
  { titleAr: string; titleEn: string; msgAr: string; msgEn: string }
> = {
  publish: {
    titleAr: 'تأكيد نشر السجل للفريق',
    titleEn: 'Confirm Publishing Record',
    msgAr: 'سيصبح هذا السجل مرئياً لأعضاء مساحة العمل المشتركة والاستشاري وفق صلاحياتهم.',
    msgEn: 'This record will become visible to shared workspace members and consultants.',
  },
  send: {
    titleAr: 'تأكيد التوزيع والإرسال',
    titleEn: 'Confirm Distribution / Send',
    msgAr: 'سيتم إرسال إشعار/نسخة للقنوات والمستلمين المحددين دون تكرار السجل الأصلي.',
    msgEn: 'Selected recipients and channels will be notified without duplicating the record.',
  },
  approve: {
    titleAr: 'تأكيد الاعتماد الهندسي الرسمي',
    titleEn: 'Confirm Official Approval',
    msgAr: 'سيتم توثيق الاعتماد بهويتك والوقت الحالي ورقم الإصدار في سجل التدقيق.',
    msgEn: 'Approval will be logged with your identity, timestamp, and revision in the audit trail.',
  },
  delete: {
    titleAr: 'تأكيد حذف السجل',
    titleEn: 'Confirm Record Deletion',
    msgAr: 'سيتم نقل السجل إلى سلة المحذوفات مع الاحتفاظ بسجل التدقيق الكامل.',
    msgEn: 'The record will move to the Recycle Bin while preserving the audit trail.',
  },
};

export function ActionButton({
  action,
  state = 'idle',
  isAr = true,
  onConfirmHighImpact,
  confirmTitle,
  confirmMessage,
  confirmDetails,
  requireConfirmModal = false,
  children,
  onClick,
  disabled,
  className = '',
  ...rest
}: ActionButtonProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingEvent, setPendingEvent] = useState<React.MouseEvent<HTMLButtonElement> | null>(null);

  const highImpact =
    action === 'publish' ||
    action === 'send' ||
    action === 'approve' ||
    action === 'delete';

  const text = children || (isAr ? labels[action].ar : labels[action].en);
  const color =
    action === 'delete'
      ? 'bg-rose-600 hover:bg-rose-700'
      : action === 'approve'
        ? 'bg-emerald-600 hover:bg-emerald-700'
        : action === 'publish'
          ? 'gem-accent-bg'
          : action === 'submit'
            ? 'bg-amber-600 hover:bg-amber-700'
            : action === 'send'
              ? 'bg-[var(--sidebar)] hover:bg-[var(--sidebar-accent)]'
              : 'bg-[var(--sidebar)] hover:bg-[var(--sidebar-accent)]';

  const renderIcon = () => {
    if (state === 'working') return <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />;
    if (state === 'success') return <Check className="w-3.5 h-3.5 shrink-0" />;
    if (state === 'error') return <RotateCcw className="w-3.5 h-3.5 shrink-0" />;
    switch (action) {
      case 'publish':
        return <UploadCloud className="w-3.5 h-3.5 shrink-0" />;
      case 'send':
        return <Send className="w-3.5 h-3.5 shrink-0" />;
      case 'approve':
        return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
      case 'delete':
        return <Trash2 className="w-3.5 h-3.5 shrink-0" />;
      default:
        return <Check className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  const runAction = async (event: React.MouseEvent<HTMLButtonElement>) => {
    if (highImpact && onConfirmHighImpact) {
      const confirmed = await onConfirmHighImpact();
      if (!confirmed) return;
    }
    onClick?.(event);
  };

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = async (event) => {
    if (highImpact && requireConfirmModal && !onConfirmHighImpact) {
      event.persist?.();
      setPendingEvent(event);
      setConfirmOpen(true);
      return;
    }
    await runAction(event);
  };

  const ariaText =
    typeof text === 'string'
      ? text
      : isAr
        ? labels[action].ar
        : labels[action].en;

  const modalCopy = highImpact
    ? defaultConfirmCopy[action as Extract<ActionKind, 'publish' | 'send' | 'approve' | 'delete'>]
    : null;

  return (
    <>
      <button
        {...rest}
        type={rest.type || 'button'}
        disabled={disabled || state === 'working'}
        aria-busy={state === 'working'}
        aria-label={rest['aria-label'] || ariaText}
        onClick={handleClick}
        className={`min-h-9 inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold text-white transition-[color,background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 cursor-pointer ${color} ${className}`}
      >
        {renderIcon()}
        <span>
          {state === 'working'
            ? isAr
              ? 'جارٍ التنفيذ...'
              : 'Working...'
            : state === 'success'
              ? isAr
                ? 'تم بنجاح'
                : 'Done'
              : state === 'error'
                ? isAr
                  ? 'فشل — إعادة المحاولة'
                  : 'Failed — retry'
                : text}
        </span>
      </button>

      {modalCopy && (
        <ConfirmDialog
          isOpen={confirmOpen}
          isAr={isAr}
          tone={
            action === 'delete'
              ? 'danger'
              : action === 'approve'
                ? 'approve'
                : action === 'publish'
                  ? 'primary'
                  : 'warning'
          }
          title={confirmTitle || (isAr ? modalCopy.titleAr : modalCopy.titleEn)}
          message={confirmMessage || (isAr ? modalCopy.msgAr : modalCopy.msgEn)}
          details={confirmDetails}
          onCancel={() => {
            setConfirmOpen(false);
            setPendingEvent(null);
          }}
          onConfirm={() => {
            const ev = pendingEvent;
            setConfirmOpen(false);
            setPendingEvent(null);
            if (ev) onClick?.(ev);
          }}
        />
      )}
    </>
  );
}
