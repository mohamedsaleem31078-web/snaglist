import React, { useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { ObservationComment } from '../../types';

interface CommentThreadProps {
  comments: ObservationComment[];
  onAdd: (text: string) => void;
  currentUserName: string;
  language?: 'ar' | 'en';
}

export const CommentThread: React.FC<CommentThreadProps> = ({
  comments,
  onAdd,
  currentUserName,
  language = 'ar',
}) => {
  const isAr = language === 'ar';
  const [text, setText] = useState('');

  const submit = () => {
    const clean = text.trim();
    if (!clean) return;
    onAdd(clean);
    setText('');
  };

  return (
    <div className="bg-slate-50 dark:bg-[#0B0F17] p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>{isAr ? `سجل التعليقات الهندسية (${comments.length})` : `Engineering Comments (${comments.length})`}</span>
        </h4>
      </div>

      {comments.length === 0 ? (
        <div className="py-3 text-center text-xs text-slate-400">
          {isAr ? 'لا توجد تعليقات مضافة بعد على هذه الملاحظة.' : 'No comments posted yet on this observation.'}
        </div>
      ) : (
        <div className="space-y-2.5 max-h-56 overflow-y-auto pe-1">
          {comments.map((comment) => {
            const initial = (comment.authorName || 'E').trim().charAt(0).toUpperCase();
            return (
              <div key={comment.id} className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                  {initial}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 text-[11px] mb-1">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {comment.authorName}
                    </span>
                    <span className="font-code tabular-nums text-slate-400">
                      {new Date(comment.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-GB', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words">
                    {comment.text}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-end gap-2 pt-1">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          maxLength={1000}
          placeholder={
            isAr
              ? `أضف تعليقاً هندسياً باسم ${currentUserName}... (Ctrl+Enter للإرسال)`
              : `Comment as ${currentUserName}... (Ctrl+Enter to send)`
          }
          className="flex-1 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 resize-y"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!text.trim()}
          className="min-h-[42px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{isAr ? 'إرسال' : 'Send'}</span>
        </button>
      </div>
    </div>
  );
};
