import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type { Discipline, Observation } from '../types';
import {
  autoDetectColumnMapping,
  buildObservationsFromImport,
  parseSpreadsheetFile,
  type ColumnMapping,
  type ImportFieldKey,
  type ParsedSpreadsheetData,
} from '../utils/excelImporter';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  disciplines: Discipline[];
  existingObservations: Observation[];
  inspectorName?: string;
  language: 'ar' | 'en';
  onImport: (observations: Observation[]) => void;
}

const TARGET_FIELDS: Array<{ key: Exclude<ImportFieldKey, 'ignore'>; labelAr: string; labelEn: string }> = [
  { key: 'title', labelAr: 'عنوان الملاحظة *', labelEn: 'Title *' },
  { key: 'description', labelAr: 'الوصف الهندسي', labelEn: 'Description' },
  { key: 'serialNumber', labelAr: 'الرقم المسلسل', labelEn: 'Serial No.' },
  { key: 'discipline', labelAr: 'التخصص / البند', labelEn: 'Discipline' },
  { key: 'subDiscipline', labelAr: 'البند الفرعي', labelEn: 'Sub-Discipline' },
  { key: 'locationZone', labelAr: 'المنطقة / القطاع', labelEn: 'Location Zone' },
  { key: 'contractor', labelAr: 'المقاول المسئول', labelEn: 'Contractor' },
  { key: 'priority', labelAr: 'الأولوية', labelEn: 'Priority' },
  { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
  { key: 'dueDate', labelAr: 'تاريخ الاستحقاق', labelEn: 'Due Date' },
];

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  disciplines,
  existingObservations,
  inspectorName,
  language,
  onImport,
}) => {
  const isAr = language === 'ar';
  const [sheet, setSheet] = useState<ParsedSpreadsheetData | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const previewResult = useMemo(() => {
    if (!sheet) return { validObservations: [] as Observation[], skippedRowsCount: 0, duplicateSerials: [] as string[] };
    return buildObservationsFromImport({
      rows: sheet.rows,
      mapping,
      disciplines,
      existingObservations,
      inspectorName,
    });
  }, [sheet, mapping, disciplines, existingObservations, inspectorName]);

  if (!isOpen) return null;

  const getHeaderForField = (fieldKey: Exclude<ImportFieldKey, 'ignore'>): string => {
    const found = Object.entries(mapping).find(([, val]) => val === fieldKey);
    return found ? found[0] : '';
  };

  const handleSelectHeaderForField = (fieldKey: Exclude<ImportFieldKey, 'ignore'>, headerName: string) => {
    setMapping((prev) => {
      const next: ColumnMapping = { ...prev };
      Object.keys(next).forEach((hdr) => {
        if (next[hdr] === fieldKey) next[hdr] = 'ignore';
      });
      if (headerName) {
        next[headerName] = fieldKey;
      }
      return next;
    });
  };

  const handleFilePick = async (file?: File | null) => {
    if (!file) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setErrorMsg(isAr ? 'الملف فارغ أو لا يحتوي على صفوف بيانات.' : 'The file contains no data rows.');
        setSheet(null);
      } else {
        setFileName(file.name);
        setSheet(parsed);
        setMapping(autoDetectColumnMapping(parsed.headers));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || (isAr ? 'تعذر قراءة ملف Excel / CSV' : 'Failed to parse spreadsheet'));
      setSheet(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = () => {
    if (previewResult.validObservations.length === 0) return;
    onImport(previewResult.validObservations);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#D66926]" />
            <h3 className="text-sm font-semibold">
              {isAr ? 'استيراد الملاحظات من Excel / CSV' : 'Import Observations from Excel / CSV'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFilePick(e.dataTransfer.files?.[0]);
            }}
            className="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-[#0B0F17] hover:border-[#D66926] cursor-pointer transition-colors"
          >
            {loading ? (
              <Loader2 className="w-7 h-7 animate-spin text-[#D66926]" />
            ) : (
              <Upload className="w-7 h-7 text-[#D66926]" />
            )}
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              {fileName
                ? fileName
                : isAr
                ? 'اسحب ملف .xlsx أو .csv هنا أو اضغط للاختيار'
                : 'Drag & drop .xlsx / .csv file here or click to browse'}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr
                ? 'يدعم الأعمدة العربية والإنجليزية مع ربط الحقول تلقائياً'
                : 'Supports Arabic & English headers with automatic field mapping'}
            </div>
            <input
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => void handleFilePick(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {sheet && (
            <>
              <div className="space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {isAr ? 'مطابقة أعمدة الملف:' : 'Column Mapping:'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                  {TARGET_FIELDS.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        {isAr ? field.labelAr : field.labelEn}
                      </label>
                      <select
                        value={getHeaderForField(field.key)}
                        onChange={(e) => handleSelectHeaderForField(field.key, e.target.value)}
                        className="w-full h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-xs"
                      >
                        <option value="">{isAr ? '— تجاهل —' : '— Ignore —'}</option>
                        {sheet.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  {isAr
                    ? `جاهز للاستيراد: ${previewResult.validObservations.length} ملاحظة`
                    : `Ready to import: ${previewResult.validObservations.length} observations`}
                </span>
                {previewResult.duplicateSerials.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4" />
                    {isAr
                      ? `يوجد ${previewResult.duplicateSerials.length} رقم مسلسل مطابق لسجل قائم`
                      : `${previewResult.duplicateSerials.length} duplicate serials detected`}
                  </span>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto max-h-56">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2 text-start">#</th>
                      <th className="p-2 text-start">{isAr ? 'الكود' : 'Serial'}</th>
                      <th className="p-2 text-start">{isAr ? 'العنوان' : 'Title'}</th>
                      <th className="p-2 text-start">{isAr ? 'المنطقة' : 'Zone'}</th>
                      <th className="p-2 text-start">{isAr ? 'الأولوية' : 'Priority'}</th>
                      <th className="p-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewResult.validObservations.slice(0, 12).map((obs, idx) => (
                      <tr key={obs.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="p-2 font-code text-slate-400">{idx + 1}</td>
                        <td className="p-2 font-code font-semibold">{obs.serialNumber}</td>
                        <td className="p-2 max-w-[260px] truncate">{obs.title}</td>
                        <td className="p-2">{obs.locationZone}</td>
                        <td className="p-2">{obs.priority}</td>
                        <td className="p-2">{obs.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 px-4 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={previewResult.validObservations.length === 0}
            className="min-h-9 px-4 rounded-lg bg-[#D66926] hover:bg-[#c25b1d] disabled:opacity-45 text-white text-xs font-semibold"
          >
            {isAr
              ? `استيراد (${previewResult.validObservations.length})`
              : `Import (${previewResult.validObservations.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};
