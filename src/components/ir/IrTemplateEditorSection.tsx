import React from 'react';
import { ArrowDown, ArrowUp, LayoutTemplate, Sliders } from 'lucide-react';
import type { IRTemplate } from '../../types';

interface IrTemplateEditorSectionProps {
  activeTemplate: IRTemplate;
  isAr: boolean;
  onUpdateActiveTemplate: (patch: Partial<IRTemplate>) => void;
  onUploadTemplateBackground: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onMoveTemplateField: (fieldId: string, dir: -1 | 1) => void;
  onNavigateToSettings: () => void;
}

export const IrTemplateEditorSection: React.FC<IrTemplateEditorSectionProps> = ({
  activeTemplate,
  isAr,
  onUpdateActiveTemplate,
  onUploadTemplateBackground,
  onMoveTemplateField,
  onNavigateToSettings,
}) => {
  return (
    <div className="flex-1 p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <LayoutTemplate className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isAr ? 'إدارة قوالب وترويسة نموذج طلب الفحص (IR Template)' : 'IR Form Template & Official Letterhead Designer'}
              </h3>
              <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                {isAr
                  ? 'تستخدم الترويسة الرسمية المعتمدة بشكل افتراضي ويمكنك تخصيصها'
                  : 'Uses official GEM/Hill/EHAF letterhead by default; customizable anytime'}
              </p>
            </div>
          </div>
          <button
            onClick={onNavigateToSettings}
            className="h-7 px-3 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium flex items-center gap-1.5 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isAr ? 'تعديل معاني أكواد A/B/C/D' : 'Edit A/B/C/D Result Meanings'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
              {isAr ? 'اسم القالب' : 'Template Name'}
            </label>
            <input
              type="text"
              value={activeTemplate.name}
              onChange={(e) => onUpdateActiveTemplate({ name: e.target.value })}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 font-medium"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'العنوان بالعربية' : 'Header Title (AR)'}
              </label>
              <input
                type="text"
                value={activeTemplate.headerTitleAr}
                onChange={(e) => onUpdateActiveTemplate({ headerTitleAr: e.target.value })}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isAr ? 'العنوان بالإنجليزية' : 'Header Title (EN)'}
              </label>
              <input
                type="text"
                value={activeTemplate.headerTitleEn}
                onChange={(e) => onUpdateActiveTemplate({ headerTitleEn: e.target.value })}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-code text-[11px]"
                dir="ltr"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="cursor-pointer px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-medium text-slate-800 dark:text-slate-100">
            <span>{isAr ? 'رفع صورة خلفية/ترويسة مخصصة' : 'Upload Custom Form Background'}</span>
            <input type="file" accept="image/*" onChange={onUploadTemplateBackground} className="hidden" />
          </label>
          {activeTemplate.customBackgroundUrl && (
            <button
              type="button"
              onClick={() => onUpdateActiveTemplate({ customBackgroundUrl: undefined })}
              className="px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-medium border border-rose-200 dark:border-rose-800"
            >
              {isAr ? 'استعادة الافتراضي' : 'Remove Custom Background'}
            </button>
          )}
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={activeTemplate.showBorders}
              onChange={(e) => onUpdateActiveTemplate({ showBorders: e.target.checked })}
              className="accent-blue-600"
            />
            <span>{isAr ? 'إظهار حدود الجدول عند الطباعة' : 'Show Table Borders'}</span>
          </label>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            {isAr ? 'ترتيب وإظهار حقول نموذج طلب الفحص:' : 'IR Form Field Ordering & Visibility:'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[...activeTemplate.fields]
              .sort((a, b) => a.order - b.order)
              .map((field) => (
                <div
                  key={field.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800"
                >
                  <label className="flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={field.visible}
                      onChange={(e) => {
                        const updated = activeTemplate.fields.map((f) =>
                          f.id === field.id ? { ...f, visible: e.target.checked } : f
                        );
                        onUpdateActiveTemplate({ fields: updated });
                      }}
                      className="accent-blue-600"
                    />
                    <span>{isAr ? field.labelAr : field.labelEn}</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onMoveTemplateField(field.id, -1)}
                      className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveTemplateField(field.id, 1)}
                      className="p-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
