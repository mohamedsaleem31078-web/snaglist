import React, { useState } from 'react';
import { X, Plus, Check, Layers, Trash2, Edit2, Sparkles, Tag } from 'lucide-react';
import { Discipline, Observation } from '../types';

interface DisciplineManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  disciplines: Discipline[];
  observations: Observation[];
  onAddDiscipline: (newDisc: Discipline) => void;
  onUpdateDiscipline: (updatedDisc: Discipline) => void;
  onDeleteDiscipline: (discId: string) => void;
}

const PRESET_COLORS = [
  '#f59e0b', // Amber
  '#3b82f6', // Blue
  '#06b6d4', // Cyan
  '#8b5cf6', // Violet
  '#10b981', // Emerald
  '#ef4444', // Red
  '#ec4899', // Pink
  '#f97316', // Orange
  '#14b8a6', // Teal
  '#6366f1', // Indigo
  '#84cc16', // Lime
  '#64748b', // Slate
];

const PRESET_SUGGESTIONS = [
  { code: 'QAQC', nameAr: 'ضبط وتوكيد الجودة', nameEn: 'Quality Assurance & QC', color: '#ec4899' },
  { code: 'FAC', nameAr: 'الواجهات والزجاج والألمنيوم', nameEn: 'Façades & Glazing', color: '#06b6d4' },
  { code: 'WATER', nameAr: 'العزل المائي والحراري', nameEn: 'Waterproofing & Insulation', color: '#3b82f6' },
  { code: 'FIRE', nameAr: 'أنظمة إنذار ومكافحة الحريق', nameEn: 'Fire Fighting & Alarm', color: '#ef4444' },
  { code: 'IRRIG', nameAr: 'شبكات الري والمضخات', nameEn: 'Irrigation & Drainage', color: '#10b981' },
  { code: 'MARB', nameAr: 'أعمال الرخام والجرانيت الخاص', nameEn: 'Marble & Granite Finishes', color: '#f59e0b' },
];

export const DisciplineManagerModal: React.FC<DisciplineManagerModalProps> = ({
  isOpen,
  onClose,
  disciplines,
  observations,
  onAddDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [code, setCode] = useState('');
  const [color, setColor] = useState('#ec4899');
  const [modalNotice, setModalNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleApplyPreset = (preset: typeof PRESET_SUGGESTIONS[0]) => {
    setCode(preset.code);
    setNameAr(preset.nameAr);
    setNameEn(preset.nameEn);
    setColor(preset.color);
    setModalNotice(null);
    setShowAddForm(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() || !code.trim()) {
      setModalNotice('يرجى إدخال اسم البند والكود التسلسلي');
      return;
    }

    const cleanCode = code.toUpperCase().trim().replace(/[^A-Z0-9]/g, '');
    const newDisc: Discipline = {
      id: `disc-${cleanCode.toLowerCase()}-${Date.now()}`,
      code: cleanCode,
      nameAr: nameAr.trim(),
      nameEn: nameEn.trim() || cleanCode,
      color,
      bgLight: `${color}20`,
      border: color,
      icon: 'Layers',
      currentSequence: 0,
    };

    onAddDiscipline(newDisc);
    setNameAr('');
    setNameEn('');
    setCode('');
    setModalNotice(null);
    setShowAddForm(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                إدارة البنود والتخصصات الهندسية (Disciplines Manager)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                خصص بنود المشروع وألوان الدبابيس والكود التسلسلي المنفصل لكل تخصص
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 bg-[#F8FAFC] dark:bg-[#090D16]">
          {modalNotice && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{modalNotice}</span>
              <button
                type="button"
                onClick={() => setModalNotice(null)}
                className="text-amber-700 dark:text-amber-300 hover:opacity-80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Quick presets recommendation */}
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>إضافة سريعة لبنود شائعة في مشاريع المتاحف والإنشاءات الكبرى:</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {PRESET_SUGGESTIONS.map(p => (
                <button
                  type="button"
                  key={p.code}
                  onClick={() => handleApplyPreset(p)}
                  className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0F1623] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="font-code tabular-nums font-semibold text-slate-900 dark:text-slate-100">{p.code}:</span>
                  <span>{p.nameAr}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Add New Discipline Form */}
          {showAddForm ? (
            <form onSubmit={handleCreate} className="bg-white dark:bg-[#0F1623] p-4 rounded-lg border border-blue-200 dark:border-blue-900 space-y-4">
              <h3 className="font-semibold text-sm text-blue-600 dark:text-blue-400 flex items-center gap-2">
                <Plus className="w-4 h-4" />
                <span>إدخال بيانات البند والتخصص الجديد</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">اسم البند بالعربية (مثال: عزل مائي، أعمال الواجهات):</label>
                  <input
                    type="text"
                    value={nameAr}
                    onChange={e => setNameAr(e.target.value)}
                    placeholder="اسم البند"
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">الكود التسلسلي المختصر (مثال: WATER, FAC, FIRE):</label>
                  <input
                    type="text"
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    placeholder="PREFIX (e.g. WATER)"
                    className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-slate-900 dark:text-slate-100 font-code uppercase focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              {/* Color picker */}
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">لون الدبوس والشارة على المخطط:</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {PRESET_COLORS.map(c => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setColor(c)}
                      className={`w-7 h-7 rounded-full transition-transform ${
                        color === c ? 'scale-120 ring-2 ring-blue-500 border-2 border-white dark:border-slate-900' : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={color}
                    onChange={e => setColor(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                    title="اختر لوناً مخصصاً"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>حفظ وإضافة البند</span>
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="w-full py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-white dark:bg-[#0F1623] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة بند / تخصص جديد الآن</span>
            </button>
          )}

          {/* Current Disciplines List */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">البنود والتخصصات الحالية بالمشروع:</h4>
            <div className="space-y-2">
              {disciplines.map(d => {
                const count = observations.filter(o => o.disciplineId === d.id).length;
                return (
                  <div
                    key={d.id}
                    className="bg-white dark:bg-[#0F1623] p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-8 h-8 rounded-md flex items-center justify-center font-code tabular-nums font-semibold text-white shrink-0"
                        style={{ backgroundColor: d.color }}
                      >
                        {d.code}
                      </span>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 block">{d.nameAr}</span>
                        <span className="text-slate-500 dark:text-slate-400 font-code text-[11px]">{d.nameEn}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-code tabular-nums px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                        {count} ملاحظة
                      </span>
                      <span className="text-[11px] text-blue-600 dark:text-blue-400 font-code tabular-nums hidden sm:inline">
                        {d.code}-0001
                      </span>
                      {disciplines.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (count > 0) {
                              setModalNotice(`لا يمكن حذف البند لوجود ${count} ملاحظة مرتبطة به`);
                              return;
                            }
                            onDeleteDiscipline(d.id);
                          }}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="حذف البند"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
          >
            إغلاق
          </button>
        </div>

      </div>
    </div>
  );
};
