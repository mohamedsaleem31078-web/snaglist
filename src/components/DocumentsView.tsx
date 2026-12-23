import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  History,
  Link2,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Discipline,
  IRMaster,
  Observation,
  ProjectDocument,
  ProjectDocumentStatus,
  ProjectDocumentType,
} from '../types';
import { V6_STORE_KEYS, idbGet, idbSet } from '../utils/storageEngine';
import { createUuid } from '../domain/domainState';

interface DocumentsViewProps {
  disciplines: Discipline[];
  observations: Observation[];
  irMasters: IRMaster[];
  zones: string[];
  language: 'ar' | 'en';
}

const DOC_TYPES: Array<{ id: ProjectDocumentType; labelAr: string; labelEn: string }> = [
  { id: 'shop_drawing', labelAr: 'لوحة تنفيذية (Shop Drawing)', labelEn: 'Shop Drawing' },
  { id: 'submittal', labelAr: 'اعتماد مواد (Submittal)', labelEn: 'Material Submittal' },
  { id: 'method_statement', labelAr: 'طريقة تنفيذ (Method Statement)', labelEn: 'Method Statement' },
  { id: 'rfi', labelAr: 'استفسار فني (RFI)', labelEn: 'RFI' },
];

const DOC_STATUSES: Array<{ id: ProjectDocumentStatus; labelAr: string; labelEn: string }> = [
  { id: 'draft', labelAr: 'مسودة', labelEn: 'Draft' },
  { id: 'submitted', labelAr: 'مقدم للمراجعة', labelEn: 'Submitted' },
  { id: 'approved', labelAr: 'معتمد (A)', labelEn: 'Approved (A)' },
  { id: 'approved_with_comments', labelAr: 'معتمد بملاحظات (B)', labelEn: 'Approved w/ Comments (B)' },
  { id: 'revise_resubmit', labelAr: 'إعادة تقديم (C)', labelEn: 'Revise & Resubmit (C)' },
  { id: 'rejected', labelAr: 'مرفوض (D)', labelEn: 'Rejected (D)' },
];

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  disciplines,
  observations,
  irMasters,
  zones,
  language,
}) => {
  const isAr = language === 'ar';
  const [docs, setDocs] = useState<ProjectDocument[]>(() => {
    try {
      const raw = localStorage.getItem(V6_STORE_KEYS.PROJECT_DOCUMENTS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ProjectDocumentType | 'all'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ProjectDocument | null>(null);

  const [docNumber, setDocNumber] = useState('');
  const [docType, setDocType] = useState<ProjectDocumentType>('shop_drawing');
  const [title, setTitle] = useState('');
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id || 'arch');
  const [zone, setZone] = useState(zones[0] || 'Piazza');
  const [revision, setRevision] = useState('Rev.00');
  const [status, setStatus] = useState<ProjectDocumentStatus>('submitted');
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [linkedObsIds, setLinkedObsIds] = useState<string[]>([]);
  const [linkedIrIds, setLinkedIrIds] = useState<string[]>([]);

  useEffect(() => {
    void idbGet<ProjectDocument[]>(V6_STORE_KEYS.PROJECT_DOCUMENTS).then((stored) => {
      if (Array.isArray(stored) && stored.length > 0) {
        setDocs(stored);
      }
    });
  }, []);

  const persistDocs = (next: ProjectDocument[]) => {
    setDocs(next);
    try {
      localStorage.setItem(V6_STORE_KEYS.PROJECT_DOCUMENTS, JSON.stringify(next));
    } catch {
      // ignore LS quota; IDB holds full file payloads
    }
    void idbSet(V6_STORE_KEYS.PROJECT_DOCUMENTS, next);
  };

  const openNewModal = () => {
    setEditingDoc(null);
    setDocNumber(`GEM-DOC-${String(docs.length + 1).padStart(3, '0')}`);
    setDocType('shop_drawing');
    setTitle('');
    setDisciplineId(disciplines[0]?.id || 'arch');
    setZone(zones[0] || 'Piazza');
    setRevision('Rev.00');
    setStatus('submitted');
    setReviewerNotes('');
    setFileUrl('');
    setFileName('');
    setLinkedObsIds([]);
    setLinkedIrIds([]);
    setIsModalOpen(true);
  };

  const openEditModal = (doc: ProjectDocument) => {
    setEditingDoc(doc);
    setDocNumber(doc.docNumber);
    setDocType(doc.docType);
    setTitle(doc.title);
    setDisciplineId(doc.disciplineId);
    setZone(doc.zone);
    setRevision(doc.revision);
    setStatus(doc.status);
    setReviewerNotes(doc.reviewerNotes || '');
    setFileUrl(doc.fileUrl || '');
    setFileName(doc.fileName || '');
    setLinkedObsIds(doc.linkedObservationIds || []);
    setLinkedIrIds(doc.linkedIrIds || []);
    setIsModalOpen(true);
  };

  const handleFileAttach = (file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFileUrl(reader.result);
        setFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !docNumber.trim()) return;
    const nowIso = new Date().toISOString();
    const revEntry = {
      rev: revision.trim() || 'Rev.00',
      date: nowIso.slice(0, 10),
      status,
      notes: reviewerNotes.trim() || undefined,
    };

    if (editingDoc) {
      const history = editingDoc.revisionHistory || [];
      const changed = editingDoc.revision !== revision || editingDoc.status !== status;
      const updated: ProjectDocument = {
        ...editingDoc,
        docNumber: docNumber.trim(),
        docType,
        title: title.trim(),
        disciplineId,
        zone,
        revision: revision.trim(),
        status,
        reviewerNotes: reviewerNotes.trim(),
        fileUrl,
        fileName,
        linkedObservationIds: linkedObsIds,
        linkedIrIds,
        revisionHistory: changed ? [revEntry, ...history] : history,
        updatedAt: nowIso,
      };
      persistDocs(docs.map((d) => (d.id === editingDoc.id ? updated : d)));
    } else {
      const created: ProjectDocument = {
        id: `doc-${createUuid().slice(0, 10)}`,
        docNumber: docNumber.trim(),
        docType,
        title: title.trim(),
        disciplineId,
        zone,
        revision: revision.trim(),
        status,
        submittedDate: nowIso.slice(0, 10),
        reviewerNotes: reviewerNotes.trim(),
        fileUrl,
        fileName,
        linkedObservationIds: linkedObsIds,
        linkedIrIds,
        revisionHistory: [revEntry],
        updatedAt: nowIso,
      };
      persistDocs([created, ...docs]);
    }
    setIsModalOpen(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (typeFilter !== 'all' && d.docType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.docNumber.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.zone.toLowerCase().includes(q)
      );
    });
  }, [docs, search, typeFilter]);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
      <div className="card-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileText className="w-4 h-4 text-[#D66926]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              {isAr ? 'سجل مراقبة المستندات والاعتمادات' : 'Document Control Light'}
            </h3>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {isAr
                ? 'اللوحات التنفيذية، اعتمادات المواد، طرق التنفيذ، وRFIs وربطها بالملاحظات'
                : 'Shop Drawings, Submittals, Method Statements, RFIs & Revision tracking'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="h-9 px-3.5 rounded-lg bg-[#D66926] hover:bg-[#c25b1d] text-white font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isAr ? 'إضافة مستند' : 'New Document'}</span>
        </button>
      </div>

      <div className="card-surface p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'بحث برقم المستند أو العنوان...' : 'Search doc # or title...'}
            className="w-full h-8 ps-8 pe-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ProjectDocumentType | 'all')}
          className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17]"
        >
          <option value="all">{isAr ? 'جميع الأنواع' : 'All Types'}</option>
          {DOC_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {isAr ? t.labelAr : t.labelEn}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card-surface p-8 text-center text-[var(--muted-foreground)]">
          {isAr
            ? 'لا توجد مستندات مسجلة بعد. اضغط "إضافة مستند" للبدء.'
            : 'No documents recorded yet. Click "New Document" to register one.'}
        </div>
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-2.5 text-start">{isAr ? 'رقم المستند' : 'Doc No.'}</th>
                <th className="p-2.5 text-start">{isAr ? 'النوع' : 'Type'}</th>
                <th className="p-2.5 text-start">{isAr ? 'العنوان' : 'Title'}</th>
                <th className="p-2.5 text-start">{isAr ? 'المراجعة' : 'Rev'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="p-2.5 text-start">{isAr ? 'الروابط' : 'Links'}</th>
                <th className="p-2.5 text-end">{isAr ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((doc) => {
                const tInfo = DOC_TYPES.find((t) => t.id === doc.docType);
                const sInfo = DOC_STATUSES.find((s) => s.id === doc.status);
                return (
                  <tr
                    key={doc.id}
                    className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="p-2.5 font-code font-bold">{doc.docNumber}</td>
                    <td className="p-2.5">{tInfo ? (isAr ? tInfo.labelAr : tInfo.labelEn) : doc.docType}</td>
                    <td className="p-2.5 font-medium max-w-[260px] truncate">{doc.title}</td>
                    <td className="p-2.5 font-code">{doc.revision}</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                        {sInfo ? (isAr ? sInfo.labelAr : sInfo.labelEn) : doc.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-[11px] text-slate-500">
                      {(doc.linkedObservationIds?.length || 0) + (doc.linkedIrIds?.length || 0)}
                    </td>
                    <td className="p-2.5 text-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(doc)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#D66926]"
                        >
                          {isAr ? 'فتح' : 'Open'}
                        </button>
                        <button
                          type="button"
                          onClick={() => persistDocs(docs.filter((x) => x.id !== doc.id))}
                          className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-[1150] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                {editingDoc
                  ? isAr ? `تحديث المستند ${editingDoc.docNumber}` : `Edit ${editingDoc.docNumber}`
                  : isAr ? 'إضافة مستند جديد' : 'Register New Document'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{isAr ? 'رقم المستند' : 'Doc Number'}</label>
                <input
                  type="text"
                  required
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isAr ? 'نوع المستند' : 'Type'}</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as ProjectDocumentType)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                >
                  {DOC_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {isAr ? t.labelAr : t.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">{isAr ? 'عنوان المستند' : 'Document Title'}</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isAr ? 'رقم المراجعة' : 'Revision'}</label>
                <input
                  type="text"
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-code"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isAr ? 'الحالة' : 'Status'}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectDocumentStatus)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                >
                  {DOC_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {isAr ? s.labelAr : s.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#D66926]" />
                <span>{fileName || (isAr ? 'إرفاق ملف PDF / صورة' : 'Attach File')}</span>
                <input type="file" onChange={(e) => handleFileAttach(e.target.files?.[0])} className="hidden" />
              </label>
              {fileUrl && (
                <a
                  href={fileUrl}
                  download={fileName || 'document'}
                  className="inline-flex items-center gap-1 text-[#D66926] underline"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تنزيل المرفق' : 'Download'}</span>
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'ربط بملاحظات سناج' : 'Link Observations'}</span>
                </label>
                <select
                  multiple
                  value={linkedObsIds}
                  onChange={(e) =>
                    setLinkedObsIds(Array.from(e.target.selectedOptions).map((o) => o.value))
                  }
                  className="w-full h-24 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                >
                  {observations.slice(0, 60).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.serialNumber} — {o.title.slice(0, 32)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'ربط بطلبات فحص IR' : 'Link IRs'}</span>
                </label>
                <select
                  multiple
                  value={linkedIrIds}
                  onChange={(e) =>
                    setLinkedIrIds(Array.from(e.target.selectedOptions).map((o) => o.value))
                  }
                  className="w-full h-24 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                >
                  {irMasters.slice(0, 60).map((ir) => (
                    <option key={ir.id} value={ir.id}>
                      {ir.irReference} — {ir.workTitle.slice(0, 32)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editingDoc?.revisionHistory && editingDoc.revisionHistory.length > 0 && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-semibold flex items-center gap-1">
                  <History className="w-3.5 h-3.5" />
                  <span>{isAr ? 'سجل المراجعات' : 'Revision History'}</span>
                </div>
                {editingDoc.revisionHistory.slice(0, 5).map((h, i) => (
                  <div key={i} className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span className="font-code">{h.rev}</span>
                    <span>{h.status}</span>
                    <span>{h.date}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-9 px-4 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#D66926] hover:bg-[#c25b1d] text-white font-semibold"
              >
                {isAr ? 'حفظ المستند' : 'Save Document'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
