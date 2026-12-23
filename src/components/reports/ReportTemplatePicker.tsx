import React from 'react';
import { BarChart3, Camera, ClipboardList, FileText } from 'lucide-react';

export type ReportTemplateId = 'punch_list' | 'son_cards' | 'executive' | 'minimal';

interface ReportTemplateItem {
  id: ReportTemplateId;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  icon: React.ReactNode;
}

export const REPORT_TEMPLATES: ReportTemplateItem[] = [
  {
    id: 'punch_list',
    nameAr: 'سجل حصر قياسي',
    nameEn: 'Standard Punch List',
    descAr: 'كافة الأعمدة والصور الميدانية',
    descEn: 'Full register with field photos',
    icon: <ClipboardList className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
  },
  {
    id: 'executive',
    nameAr: 'ملخص تنفيذي',
    nameEn: 'Executive Summary',
    descAr: 'تحليل التخصصات ونسب الإنجاز',
    descEn: 'Discipline KPIs & completion chart',
    icon: <BarChart3 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
  },
  {
    id: 'son_cards',
    nameAr: 'بطاقات معاينة مصورة',
    nameEn: 'Photo Notice Cards',
    descAr: 'التركيز على صور قبل وبعد التلافي',
    descEn: 'Before & after photographic proof',
    icon: <Camera className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
  },
  {
    id: 'minimal',
    nameAr: 'بيان مختصر للمقاول',
    nameEn: 'Compact Action Log',
    descAr: 'البنود القائمة للمتابعة السريعة',
    descEn: 'Pending items for quick follow-up',
    icon: <FileText className="w-5 h-5 text-slate-600 dark:text-slate-300" />,
  },
];

interface ReportTemplatePickerProps {
  selected: ReportTemplateId;
  onChange: (id: ReportTemplateId) => void;
  language?: 'ar' | 'en';
}

export const ReportTemplatePicker: React.FC<ReportTemplatePickerProps> = ({
  selected,
  onChange,
  language = 'ar',
}) => {
  const isAr = language === 'ar';

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 no-print">
      {REPORT_TEMPLATES.map((tpl) => {
        const active = selected === tpl.id;
        return (
          <button
            key={tpl.id}
            type="button"
            onClick={() => onChange(tpl.id)}
            className={`text-start p-3 rounded-lg border transition-colors flex items-start gap-2.5 ${
              active
                ? 'bg-blue-50/70 dark:bg-blue-950/35 border-blue-500 text-slate-900 dark:text-white'
                : 'bg-white dark:bg-[#0F1623] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <div className="shrink-0 mt-0.5">{tpl.icon}</div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {isAr ? tpl.nameAr : tpl.nameEn}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {isAr ? tpl.descAr : tpl.descEn}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
