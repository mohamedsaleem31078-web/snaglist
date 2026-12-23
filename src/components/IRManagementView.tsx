import React, { useState, useMemo, useRef } from 'react';
import {
  FileCheck, Plus, Search, Printer, FileText, Download,
  History, GitCompare, LayoutTemplate, CheckCircle2, Clock,
  AlertTriangle, XCircle, Trash2, Upload,
  Paperclip, Link2, Camera, Lock, Eye, Sliders, ArrowUp, ArrowDown, X,
  ImagePlus, Save, LayoutList, ChevronDown, FileSpreadsheet
} from 'lucide-react';
import {
  CIRCommentSheetData, DailyPhoto, Discipline, IRActionCodeLong, IRAttachment,
  IRDisciplineCell, IRIssuedSnapshot, IRMaster, IRPhotoAppendixPage,
  IRResultCode, IRResultDefinition, IRRevision, IRStatus, IRTemplate,
  Observation, OfficialIRFormData, ProjectMetadata
} from '../types';
import { compressImage } from '../utils/imageCompressor';
import { exportIRRegisterXlsx } from '../utils/excelExportV6';
import { exportIRFormToDocx } from '../utils/wordExportV6';
import { parseWordDocumentToIR } from '../utils/wordImportIr';
import { printIsolatedElement } from '../utils/universalExporter';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { sanitizeReportHtml } from '../utils/htmlSanitizer';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { IrKpiSummaryRow } from './ir/IrKpiSummaryRow';
import { IrTemplateEditorSection } from './ir/IrTemplateEditorSection';
import { DocumentsView } from './DocumentsView';
import { buildIrFrozenSnapshot } from '../utils/irReportBuilder';

type IRSubTab =
  | 'workbench'
  | 'official_forms'
  | 'revisions_reports'
  | 'documents'
  | 'templates';

type IRWorkbenchMode = 'detail' | 'kanban' | 'register' | 'pending';

interface IRManagementViewProps {
  project: ProjectMetadata;
  disciplines: Discipline[];
  irMasters: IRMaster[];
  templates: IRTemplate[];
  resultMeanings: IRResultDefinition[];
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  engineerName?: string;
  onAddIR: (ir: IRMaster) => void;
  onUpdateIR: (ir: IRMaster, details?: string) => void;
  onDeleteIR: (irId: string) => void;
  onUpdateTemplates: (templates: IRTemplate[]) => void;
  onNavigateToSettings: () => void;
  onOpenObservation?: (obs: Observation) => void;
  onBack?: () => void;
  language: 'ar' | 'en';
}

export const IRManagementView: React.FC<IRManagementViewProps> = ({
  project,
  disciplines,
  irMasters,
  templates,
  resultMeanings,
  observations,
  dailyPhotos,
  engineerName = 'Consultant Engineer (EHAF)',
  onAddIR,
  onUpdateIR,
  onDeleteIR,
  onUpdateTemplates,
  onNavigateToSettings,
  onOpenObservation,
  onBack,
  language,
}) => {
  const isAr = language === 'ar';
  const [subTab, setSubTab] = useState<IRSubTab>('workbench');
  const [workbenchMode, setWorkbenchMode] = useState<IRWorkbenchMode>('detail');
  const [revReportMode, setRevReportMode] = useState<'revisions' | 'reports'>('revisions');
  const [showHeaderExportMenu, setShowHeaderExportMenu] = useState(false);
  const [showDetailExportMenu, setShowDetailExportMenu] = useState(false);
  const headerExportRef = useRef<HTMLDivElement>(null);
  const detailExportRef = useRef<HTMLDivElement>(null);
  useClickOutside(headerExportRef, showHeaderExportMenu, () => setShowHeaderExportMenu(false), 'ir-header-export');
  useClickOutside(detailExportRef, showDetailExportMenu, () => setShowDetailExportMenu(false), 'ir-detail-export');
  const [selectedIrId, setSelectedIrId] = useState<string>(irMasters[0]?.id || '');

  // Register filters
  const [searchQuery, setSearchQuery] = useState('');
  const [discFilter, setDiscFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<string>('all');

  // Draft mode for creating a brand-new IR directly on the Official Form
  const [draftIr, setDraftIr] = useState<IRMaster | null>(null);
  const [includeCirSheetInForm, setIncludeCirSheetInForm] = useState<boolean>(true);
  const [formErrorMessage, setFormErrorMessage] = useState<string | null>(null);

  const nextOfficialIrNumber = useMemo(() => {
    const nums = irMasters
      .map((m) => {
        const ref = m.officialForm?.irNo || m.irReference || '';
        const match = ref.match(/(\d+)(?!.*\d)/);
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const nextNum = (nums.length ? Math.max(...nums) : 15) + 1;
    return `GEM-PLZ-ARCH-SHED-GIS-IR-${String(nextNum).padStart(3, '0')}`;
  }, [irMasters]);

  // Revision Comparator state
  const [compareLeftRev, setCompareLeftRev] = useState<number>(0);
  const [compareRightRev, setCompareRightRev] = useState<number>(1);

  // New Revision modal state
  const [isAddRevOpen, setIsAddRevOpen] = useState(false);
  const [revDate, setRevDate] = useState(new Date().toISOString().slice(0, 10));
  const [revResultCode, setRevResultCode] = useState<IRResultCode>('Pending');
  const [revNotes, setRevNotes] = useState('');
  const [revComments, setRevComments] = useState('');
  const [revLinkedObs, setRevLinkedObs] = useState<string[]>([]);
  const [revLinkedPhotos, setRevLinkedPhotos] = useState<string[]>([]);
  const [revAttachments, setRevAttachments] = useState<IRAttachment[]>([]);

  // Print Preview Modal & Frozen Snapshot Viewer
  const [printPreviewIr, setPrintPreviewIr] = useState<IRMaster | null>(null);
  const [viewingSnapshot, setViewingSnapshot] = useState<IRIssuedSnapshot | null>(null);
  const [printLang] = useState<'ar' | 'en'>(language);
  const [printIncludeRevisionsTable, setPrintIncludeRevisionsTable] = useState(false);
  const [printIncludeCirSheet, setPrintIncludeCirSheet] = useState(true);
  const [printIncludePhotoPages, setPrintIncludePhotoPages] = useState(true);

  // Official Forms Studio state (Form 1: IR, Form 2: CIR, Form 3+: Configurable Photos-per-A4 Appendix)
  const [formSaveMessage, setFormSaveMessage] = useState<string | null>(null);
  const [galleryPickerTarget, setGalleryPickerTarget] = useState<{ pageId: string; slotIndex: number } | null>(null);
  const [openFormatPageId, setOpenFormatPageId] = useState<string | null>(null);
  const [confirmDeleteIrId, setConfirmDeleteIrId] = useState<string | null>(null);
  const [reportDiscFilter, setReportDiscFilter] = useState<string>('all');
  const [reportCodeFilter, setReportCodeFilter] = useState<string>('all');
  const [isImportingWord, setIsImportingWord] = useState(false);
  const wordImportInputRef = useRef<HTMLInputElement>(null);

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);
  const obsMap = useMemo(() => new Map(observations.map((o) => [o.id, o])), [observations]);
  const photoMap = useMemo(() => new Map(dailyPhotos.map((p) => [p.id, p])), [dailyPhotos]);
  const activeTemplate = useMemo(
    () => templates.find((t) => t.isDefault) || templates[0],
    [templates]
  );

  const selectedIR = useMemo(
    () => irMasters.find((m) => m.id === selectedIrId) || irMasters[0] || null,
    [irMasters, selectedIrId]
  );

  const activeFormIR = draftIr || selectedIR;

  // Resolve status & labels dynamically from configurable IRResultDefinition
  const resolveStatusFromResult = (code: IRResultCode): IRStatus => {
    if (code === 'Pending') return 'pending';
    const def = resultMeanings.find((m) => m.code === code);
    return def?.mappedStatus || 'pending';
  };

  const getResultBadgeInfo = (code: IRResultCode) => {
    if (code === 'Pending') {
      return {
        labelAr: 'قيد المراجعة',
        labelEn: 'Pending',
        color: '#64748b',
      };
    }
    const def = resultMeanings.find((m) => m.code === code);
    return {
      labelAr: def?.labelAr || code,
      labelEn: def?.labelEn || code,
      color: def?.color || '#334155',
    };
  };

  // Strict Master IR KPIs (never inflated by revision count!)
  const stats = useMemo(() => {
    const total = irMasters.length;
    const pending = irMasters.filter((m) => m.latestStatus === 'pending').length;
    const approved = irMasters.filter(
      (m) => m.latestStatus === 'approved' || m.latestStatus === 'approved_with_comments'
    ).length;
    const rejectedOrRevise = irMasters.filter(
      (m) => m.latestStatus === 'revise_resubmit' || m.latestStatus === 'rejected'
    ).length;
    const totalRevisionsLogged = irMasters.reduce((acc, m) => acc + m.revisions.length, 0);

    const byCode = {
      A: irMasters.filter((m) => m.latestResultCode === 'A').length,
      B: irMasters.filter((m) => m.latestResultCode === 'B').length,
      C: irMasters.filter((m) => m.latestResultCode === 'C').length,
      D: irMasters.filter((m) => m.latestResultCode === 'D').length,
      Pending: irMasters.filter((m) => m.latestResultCode === 'Pending').length,
    };

    const byDiscipline = disciplines
      .map((d) => ({
        discipline: d,
        count: irMasters.filter((m) => m.disciplineId === d.id).length,
      }))
      .filter((x) => x.count > 0);

    return { total, pending, approved, rejectedOrRevise, totalRevisionsLogged, byCode, byDiscipline };
  }, [irMasters, disciplines]);

  const filteredMasters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return irMasters.filter((m) => {
      if (discFilter !== 'all' && m.disciplineId !== discFilter) return false;
      if (resultFilter !== 'all' && m.latestResultCode !== resultFilter) return false;
      if (!q) return true;
      return (
        m.irReference.toLowerCase().includes(q) ||
        m.workTitle.toLowerCase().includes(q) ||
        m.locationZone.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [irMasters, searchQuery, discFilter, resultFilter]);

  const pendingQueue = useMemo(
    () =>
      irMasters.filter(
        (m) => m.latestStatus === 'pending' || m.latestStatus === 'revise_resubmit'
      ),
    [irMasters]
  );

  // Attachment upload helper
  const handleFileUpload = async (
    files: FileList | null,
    setter: React.Dispatch<React.SetStateAction<IRAttachment[]>>
  ) => {
    if (!files) return;
    const items: IRAttachment[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        let dataUrl = '';
        if (f.type.startsWith('image/')) {
          dataUrl = await compressImage(f, 1280, 1280, 0.82);
        } else {
          dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(f);
          });
        }
        items.push({
          id: `att-${Date.now()}-${i}`,
          name: f.name,
          mimeType: f.type || 'application/octet-stream',
          dataUrl,
          uploadedAt: new Date().toISOString(),
        });
      } catch {
        // skip unreadable file
      }
    }
    if (items.length > 0) {
      setter((prev) => [...prev, ...items]);
    }
  };

  const resolveDisciplineFromCell = (cell?: IRDisciplineCell): string => {
    if (cell === 'Elec' || cell === 'L.C') return disciplines.find((d) => d.code === 'ELEC')?.id || disciplines[0]?.id || 'elec';
    if (cell === 'Mech' || cell === 'Plum.' || cell === 'HVAC' || cell === 'Fire Fighting') {
      return disciplines.find((d) => d.code === 'MECH')?.id || disciplines[0]?.id || 'mep';
    }
    return disciplines.find((d) => d.code === 'ARCH')?.id || disciplines[0]?.id || 'arch';
  };

  const handleImportWordIRFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImportingWord(true);
    setFormErrorMessage(null);
    try {
      const bundle = await parseWordDocumentToIR(file, engineerName);
      onAddIR(bundle.irMaster);
      setSelectedIrId(bundle.irMaster.id);
      setDraftIr(null);
      setSubTab('official_forms');
      setFormSaveMessage(
        isAr
          ? `تم استيراد ملف Word بنجاح وتوزيع بياناته على القسم: ${bundle.extractedSummary}`
          : `Word IR imported across all tabs: ${bundle.extractedSummary}`
      );
      setTimeout(() => setFormSaveMessage(null), 6000);
    } catch (err) {
      console.error('Word IR import error:', err);
      setFormErrorMessage(
        isAr
          ? 'تعذر قراءة ملف Word — تأكد أن الملف بصيغة (.docx) صالحة لطلب فحص IR.'
          : 'Could not parse Word file — please select a valid (.docx) IR form.'
      );
      setTimeout(() => setFormErrorMessage(null), 5000);
    } finally {
      setIsImportingWord(false);
    }
  };

  // Start a fresh New Inspection Request directly on the exact Official Form (IR + optional CIR + 4-Photo Pages)
  const handleStartNewOfficialDraft = () => {
    const now = new Date();
    const isoDate = now.toISOString().slice(0, 10);
    const ddmmyyyy = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const draftId = `ir-m-${Date.now()}`;
    const newIrNo = nextOfficialIrNumber;

    const freshMaster: IRMaster = {
      id: draftId,
      irReference: newIrNo,
      disciplineId: resolveDisciplineFromCell('Arch'),
      workTitle: '',
      description: '',
      locationZone: 'piazza',
      drawingRef: project.drawingNumber || 'GEMIII-PL-CS-LP-BD-DWG-ES-920635',
      currentRevisionNumber: 0,
      latestResultCode: 'Pending',
      latestStatus: 'pending',
      receivedDate: isoDate,
      templateId: activeTemplate?.id,
      revisions: [
        {
          id: `${draftId}-r0`,
          masterIrId: draftId,
          revisionNumber: 0,
          submittedDate: isoDate,
          receivedDate: isoDate,
          inspectorName: engineerName,
          contractorRep: 'SAVITA CONSTRUCTION',
          resultCode: 'Pending',
          status: 'pending',
          notes: '',
          reviewerComments: '',
          linkedObservationIds: [],
          linkedPhotoIds: [],
          attachments: [],
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
      officialForm: {
        headerBannerTitle: 'Opening Ceremony Damages Repair',
        formTitle: 'Inspection Request Form (IR)',
        projectNo: 'PLZ.01',
        irNo: newIrNo,
        revisionNo: '0',
        fromParty: 'SAVITA CONSTRUCTION',
        dateStr: ddmmyyyy,
        toParty: 'PMC',
        attachedSummary: '1 X A4 + 1 X A3',
        ccParty: 'SCA',
        disciplineCell: 'Arch',
        subject: '',
        description: '',
        clientComments: '',
        clientName: '',
        clientSignature: '',
        clientDate: '',
        pmcComments: '',
        pmcName: engineerName,
        pmcSignature: '',
        pmcDate: ddmmyyyy,
        isPmcChecked: true,
        isDtChecked: false,
        actionCode: undefined,
        dateReceived: ddmmyyyy,
        dateReturned: '',
      },
      cirSheet: {
        cirNumber: `${newIrNo} - A`,
        location: 'piazza',
        date: ddmmyyyy,
        actionCode: 'C',
        subjectAr: '',
        commentsHeadingAr: 'الملاحظات التالية :',
        comments: [''],
        signatureName: engineerName,
        signatureDate: ddmmyyyy,
      },
      photoAppendixPages: [],
      createdAt: isoDate,
      updatedAt: now.toISOString(),
    };

    setFormErrorMessage(null);
    setFormSaveMessage(null);
    setIncludeCirSheetInForm(true);
    setDraftIr(freshMaster);
    setSubTab('official_forms');
  };

  const handleSaveDraftOfficialIR = () => {
    if (!draftIr) return;
    const form = draftIr.officialForm!;
    if (!form.subject.trim() && !form.description.trim()) {
      setFormErrorMessage(
        isAr
          ? 'يرجى كتابة Subject (عنوان الطلب) أو Description قبل حفظ طلب الفحص في السجل.'
          : 'Please enter a Subject or Description before saving the Inspection Request.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const mappedCode: IRResultCode =
      form.actionCode && ['A', 'B', 'C', 'D'].includes(form.actionCode)
        ? (form.actionCode as IRResultCode)
        : 'Pending';
    const mappedStatus = resolveStatusFromResult(mappedCode);
    const revNum = parseInt(form.revisionNo || '0', 10) || 0;
    const refStr = (form.irNo || draftIr.irReference).trim();
    const workTitle = form.subject.trim() || refStr;

    const rev0: IRRevision = {
      ...draftIr.revisions[0],
      revisionNumber: revNum,
      resultCode: mappedCode,
      status: mappedStatus,
      reviewedDate: mappedCode !== 'Pending' ? draftIr.receivedDate : undefined,
      contractorRep: form.fromParty || 'SAVITA CONSTRUCTION',
      notes: form.description || '',
      reviewerComments: includeCirSheetInForm
        ? (draftIr.cirSheet?.comments || []).filter((c) => c.trim()).join('\n')
        : form.pmcComments || '',
      updatedAt: nowIso,
    };

    const masterToSave: IRMaster = {
      ...draftIr,
      irReference: refStr,
      disciplineId: resolveDisciplineFromCell(form.disciplineCell),
      workTitle,
      description: form.description || workTitle,
      locationZone: draftIr.cirSheet?.location || draftIr.locationZone || 'piazza',
      currentRevisionNumber: revNum,
      latestResultCode: mappedCode,
      latestStatus: mappedStatus,
      revisions: [rev0],
      cirSheet: includeCirSheetInForm ? draftIr.cirSheet : undefined,
      updatedAt: nowIso,
    };

    onAddIR(masterToSave);
    setDraftIr(null);
    setSelectedIrId(masterToSave.id);
    setFormErrorMessage(null);
    setFormSaveMessage(
      isAr
        ? `✅ تم حفظ طلب الفحص الرسمي (${refStr}) في السجل بنجاح! يمكنك طباعته أو تصديره إلى Word الآن.`
        : `✅ Saved Official IR (${refStr}) to Register!`
    );
    setTimeout(() => setFormSaveMessage(null), 5000);
  };

  // Grade current revision in Pending Queue or Revisions History without erasing older revisions
  const handleGradeLatestRevision = (ir: IRMaster, code: IRResultCode, comments?: string) => {
    const newStatus = resolveStatusFromResult(code);
    const nowIso = new Date().toISOString();
    const latestIdx = ir.revisions.length - 1;
    if (latestIdx < 0) return;

    const updatedRevisions = ir.revisions.map((r, idx) =>
      idx === latestIdx
        ? {
            ...r,
            resultCode: code,
            status: newStatus,
            reviewedDate: new Date().toISOString().slice(0, 10),
            reviewerComments: comments !== undefined ? comments : r.reviewerComments,
            updatedAt: nowIso,
          }
        : r
    );

    onUpdateIR(
      {
        ...ir,
        latestResultCode: code,
        latestStatus: newStatus,
        revisions: updatedRevisions,
        updatedAt: nowIso,
      },
      `Graded ${ir.irReference} Rev.${ir.currentRevisionNumber} -> Code ${code}`
    );
  };

  // Add Revision (Rev +1) while locking historical revisions intact
  const handleOpenAddRevision = (ir: IRMaster) => {
    const latest = ir.revisions[ir.revisions.length - 1];
    setSelectedIrId(ir.id);
    setRevDate(new Date().toISOString().slice(0, 10));
    setRevResultCode('Pending');
    setRevNotes('');
    setRevComments('');
    setRevLinkedObs(latest?.linkedObservationIds || []);
    setRevLinkedPhotos(latest?.linkedPhotoIds || []);
    setRevAttachments([]);
    setIsAddRevOpen(true);
  };

  const handleSaveNewRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIR) return;
    const nextRevNum = selectedIR.revisions.length
      ? Math.max(...selectedIR.revisions.map((r) => r.revisionNumber)) + 1
      : 0;
    const nowIso = new Date().toISOString();
    const nextStatus = resolveStatusFromResult(revResultCode);

    const newRev: IRRevision = {
      id: `${selectedIR.id}-r${nextRevNum}-${Date.now()}`,
      masterIrId: selectedIR.id,
      revisionNumber: nextRevNum,
      submittedDate: revDate,
      receivedDate: revDate,
      reviewedDate: revResultCode !== 'Pending' ? revDate : undefined,
      inspectorName: engineerName,
      contractorRep: selectedIR.revisions[0]?.contractorRep || project.contractor,
      resultCode: revResultCode,
      status: nextStatus,
      notes: revNotes.trim() || (isAr ? 'إعادة تقديم للفحص بعد استيفاء الملاحظات' : 'Resubmitted for inspection after rectification'),
      reviewerComments: revComments.trim(),
      linkedObservationIds: revLinkedObs,
      linkedPhotoIds: revLinkedPhotos,
      attachments: revAttachments,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const updatedMaster: IRMaster = {
      ...selectedIR,
      currentRevisionNumber: nextRevNum,
      latestResultCode: revResultCode,
      latestStatus: nextStatus,
      receivedDate: revDate,
      revisions: [...selectedIR.revisions, newRev],
      updatedAt: nowIso,
    };

    onUpdateIR(updatedMaster, `Added ${selectedIR.irReference} Rev.${nextRevNum}`);
    setCompareLeftRev(Math.max(0, nextRevNum - 1));
    setCompareRightRev(nextRevNum);
    setIsAddRevOpen(false);
  };

  // Issue & Freeze Snapshot on specific revision (Requirement #5: Preserve issued copy permanently even if template changes!)
  const handleIssueFreezeSnapshot = (ir: IRMaster, rev: IRRevision) => {
    const tpl = templates.find((t) => t.id === ir.templateId) || activeTemplate;
    const disc = discMap.get(ir.disciplineId);
    const badge = getResultBadgeInfo(rev.resultCode);
    const linkedSerials = rev.linkedObservationIds
      .map((id) => obsMap.get(id)?.serialNumber)
      .filter(Boolean) as string[];
    const nowIso = new Date().toISOString();

    const snapshot = buildIrFrozenSnapshot({
      ir,
      rev,
      template: tpl,
      discipline: disc,
      badge,
      linkedSerials,
      engineerName,
      issuedAtIso: nowIso,
    });

    const updatedRevs = ir.revisions.map((r) =>
      r.id === rev.id ? { ...r, issuedSnapshot: snapshot, updatedAt: nowIso } : r
    );
    onUpdateIR(
      { ...ir, revisions: updatedRevs, updatedAt: nowIso },
      `Issued & locked official snapshot for ${ir.irReference} Rev.${rev.revisionNumber}`
    );
    setViewingSnapshot(snapshot);
  };

  // Template Customization Helpers
  const handleUpdateActiveTemplate = (patch: Partial<IRTemplate>) => {
    if (!activeTemplate) return;
    const updated = templates.map((t) =>
      t.id === activeTemplate.id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
    );
    onUpdateTemplates(updated);
  };

  const handleMoveTemplateField = (fieldId: string, dir: -1 | 1) => {
    if (!activeTemplate) return;
    const sorted = [...activeTemplate.fields].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((f) => f.id === fieldId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
    const swap = sorted[targetIdx];
    sorted[targetIdx] = sorted[idx];
    sorted[idx] = swap;
    const reordered = sorted.map((f, i) => ({ ...f, order: i + 1 }));
    handleUpdateActiveTemplate({ fields: reordered });
  };

  const handleUploadTemplateBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await compressImage(f, 1600, 1600, 0.88);
    handleUpdateActiveTemplate({ customBackgroundUrl: dataUrl });
    e.target.value = '';
  };

  // Helper to toggle linked observation or photo IDs cleanly without copying media
  const toggleIdInList = (id: string, list: string[], setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const DISCIPLINE_BAR_CELLS: IRDisciplineCell[] = ['Arch', 'Elec', 'L.C', 'Plum.', 'HVAC', 'Mech', 'Fire Fighting'];

  const ACTION_BAR_OPTIONS: { code: IRActionCodeLong; label: string }[] = [
    { code: 'A', label: 'A- Proceed' },
    { code: 'B', label: 'B- Proceed With Comments' },
    { code: 'C', label: 'C- Do Not Proceed, Revise & Resubmit' },
    { code: 'D', label: 'D- Rejected' },
    { code: 'E', label: 'E- Information Only' },
  ];

  const getOfficialFormForIr = (ir: IRMaster): OfficialIRFormData => {
    const latest = ir.revisions[ir.revisions.length - 1];
    return (
      ir.officialForm || {
        headerBannerTitle: 'Opening Ceremony Damages Repair',
        formTitle: 'Inspection Request Form (IR)',
        projectNo: 'PLZ.01',
        irNo: ir.irReference,
        revisionNo: String(ir.currentRevisionNumber),
        fromParty: latest?.contractorRep || 'SAVITA CONSTRUCTION',
        dateStr: ir.receivedDate,
        toParty: 'PMC',
        attachedSummary: '1 X A4 + 1 X A3',
        ccParty: 'SCA',
        disciplineCell: ir.disciplineId === 'elec' ? 'Elec' : ir.disciplineId === 'mep' ? 'Mech' : 'Arch',
        subject: ir.workTitle,
        description: latest?.notes || ir.description || '',
        clientComments: '',
        clientName: '',
        clientSignature: '',
        clientDate: '',
        pmcComments: latest?.reviewerComments || '',
        pmcName: latest?.inspectorName || '',
        pmcSignature: '',
        pmcDate: latest?.reviewedDate || ir.receivedDate,
        isPmcChecked: true,
        isDtChecked: false,
        actionCode: (['A', 'B', 'C', 'D'].includes(ir.latestResultCode) ? ir.latestResultCode : undefined) as IRActionCodeLong | undefined,
        dateReceived: ir.receivedDate,
        dateReturned: latest?.reviewedDate || '',
      }
    );
  };

  const getCirSheetForIr = (ir: IRMaster): CIRCommentSheetData => {
    const latest = ir.revisions[ir.revisions.length - 1];
    return (
      ir.cirSheet || {
        cirNumber: ir.irReference,
        location: ir.locationZone,
        date: ir.receivedDate,
        actionCode: (['A', 'B', 'C', 'D'].includes(ir.latestResultCode) ? ir.latestResultCode : 'C') as IRActionCodeLong,
        subjectAr: ir.workTitle,
        commentsHeadingAr: 'الملاحظات التالية :',
        comments: latest?.reviewerComments
          ? [latest.reviewerComments]
          : ['يرجى مراجعة الملاحظات الميدانية واستكمال البنود وفق المواصفات الفنية المعتمدة.'],
        signatureName: latest?.inspectorName || engineerName,
        signatureDate: latest?.reviewedDate || ir.receivedDate,
      }
    );
  };

  const saveTargetFormIr = (updated: IRMaster, details?: string) => {
    if (draftIr && updated.id === draftIr.id) {
      setDraftIr(updated);
    } else {
      onUpdateIR(updated, details);
    }
  };

  const updateSelectedIrOfficialForm = (patch: Partial<OfficialIRFormData>) => {
    if (!activeFormIR) return;
    const nextForm: OfficialIRFormData = { ...getOfficialFormForIr(activeFormIR), ...patch };
    const nextCode =
      patch.actionCode && ['A', 'B', 'C', 'D'].includes(patch.actionCode)
        ? (patch.actionCode as IRResultCode)
        : activeFormIR.latestResultCode;
    const nextStatus = patch.actionCode ? resolveStatusFromResult(nextCode) : activeFormIR.latestStatus;
    saveTargetFormIr(
      {
        ...activeFormIR,
        officialForm: nextForm,
        irReference: patch.irNo ?? activeFormIR.irReference,
        disciplineId: patch.disciplineCell ? resolveDisciplineFromCell(patch.disciplineCell) : activeFormIR.disciplineId,
        workTitle: patch.subject ?? activeFormIR.workTitle,
        description: patch.description ?? activeFormIR.description,
        latestResultCode: nextCode,
        latestStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      },
      `Updated Official IR Form for ${activeFormIR.irReference}`
    );
  };

  const updateSelectedIrCirSheet = (patch: Partial<CIRCommentSheetData>) => {
    if (!activeFormIR) return;
    const nextCir: CIRCommentSheetData = { ...getCirSheetForIr(activeFormIR), ...patch };
    saveTargetFormIr(
      {
        ...activeFormIR,
        cirSheet: nextCir,
        locationZone: patch.location ?? activeFormIR.locationZone,
        updatedAt: new Date().toISOString(),
      },
      `Updated CIR Comments Sheet for ${activeFormIR.irReference}`
    );
  };

  const handleAddPhotoAppendixPage = () => {
    if (!activeFormIR) return;
    const existing = activeFormIR.photoAppendixPages || [];
    const nextPage: IRPhotoAppendixPage = {
      id: `ir-photo-page-${Date.now()}`,
      pageTitle: `Photographic Appendix — Sheet ${existing.length + 1}`,
      layoutCols: 2,
      photosPerPage: 4,
      items: [],
    };
    saveTargetFormIr(
      {
        ...activeFormIR,
        photoAppendixPages: [...existing, nextPage],
        updatedAt: new Date().toISOString(),
      },
      `Added Photo Appendix Page to ${activeFormIR.irReference}`
    );
  };

  const handleUpdatePhotoPageConfig = (pageId: string, patch: Partial<IRPhotoAppendixPage>) => {
    if (!activeFormIR) return;
    const pages = (activeFormIR.photoAppendixPages || []).map((p) =>
      p.id === pageId ? { ...p, ...patch } : p
    );
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  const handleUpdatePhotoItemProps = (
    pageId: string,
    itemId: string,
    patch: Partial<IRPhotoAppendixPage['items'][number]>
  ) => {
    if (!activeFormIR) return;
    const pages = (activeFormIR.photoAppendixPages || []).map((p) =>
      p.id === pageId
        ? { ...p, items: p.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)) }
        : p
    );
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  const handleRemovePhotoAppendixPage = (pageId: string) => {
    if (!activeFormIR) return;
    const existing = activeFormIR.photoAppendixPages || [];
    saveTargetFormIr({
      ...activeFormIR,
      photoAppendixPages: existing.filter((p) => p.id !== pageId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleUploadPhotoToSlot = async (pageId: string, slotIndex: number, file: File) => {
    if (!activeFormIR) return;
    const url = await compressImage(file, 1280, 1280, 0.85);
    const pages = [...(activeFormIR.photoAppendixPages || [])];
    const pIdx = pages.findIndex((p) => p.id === pageId);
    if (pIdx < 0) return;
    const maxSlots = pages[pIdx].photosPerPage || 4;
    const items = [...pages[pIdx].items];
    const newItem = {
      id: `ir-ph-${Date.now()}-${slotIndex}`,
      url,
      caption: file.name.replace(/\.[^/.]+$/, ''),
    };
    if (slotIndex < items.length) items[slotIndex] = { ...items[slotIndex], url };
    else items.push(newItem);
    pages[pIdx] = { ...pages[pIdx], items: items.slice(0, maxSlots) };
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  const handlePickGalleryPhotoForSlot = (url: string, caption: string) => {
    if (!activeFormIR || !galleryPickerTarget) return;
    const { pageId, slotIndex } = galleryPickerTarget;
    const pages = [...(activeFormIR.photoAppendixPages || [])];
    const pIdx = pages.findIndex((p) => p.id === pageId);
    if (pIdx < 0) return;
    const maxSlots = pages[pIdx].photosPerPage || 4;
    const items = [...pages[pIdx].items];
    if (slotIndex >= 0 && slotIndex < items.length) {
      items[slotIndex] = { ...items[slotIndex], url, caption: items[slotIndex].caption || caption };
    } else {
      items.push({ id: `ir-ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, url, caption });
    }
    pages[pIdx] = { ...pages[pIdx], items: items.slice(0, maxSlots) };
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
    setGalleryPickerTarget(null);
  };

  const handleUpdatePhotoSlotCaption = (pageId: string, itemId: string, caption: string) => {
    if (!activeFormIR) return;
    const pages = (activeFormIR.photoAppendixPages || []).map((p) =>
      p.id === pageId ? { ...p, items: p.items.map((it) => (it.id === itemId ? { ...it, caption } : it)) } : p
    );
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  const handleRemovePhotoSlot = (pageId: string, itemId: string) => {
    if (!activeFormIR) return;
    const pages = (activeFormIR.photoAppendixPages || []).map((p) =>
      p.id === pageId ? { ...p, items: p.items.filter((it) => it.id !== itemId) } : p
    );
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  // Diff comparison helper for Revisions History tab
  const leftRevisionObj = selectedIR?.revisions.find((r) => r.revisionNumber === compareLeftRev) || selectedIR?.revisions[0];
  const rightRevisionObj = selectedIR?.revisions.find((r) => r.revisionNumber === compareRightRev) || selectedIR?.revisions[selectedIR.revisions.length - 1];

  const subNavItems: { id: IRSubTab; ar: string; en: string; count?: number; icon?: React.ReactNode }[] = [
    { id: 'workbench', ar: 'منصة المتابعة واللوحة', en: 'IR Workspace', count: irMasters.length, icon: <LayoutList className="w-3.5 h-3.5" /> },
    { id: 'official_forms', ar: 'النماذج الرسمية A4', en: 'Official A4 Forms', icon: <FileCheck className="w-3.5 h-3.5" /> },
    { id: 'revisions_reports', ar: 'المراجعات والتقارير', en: 'Revisions & Reports', icon: <History className="w-3.5 h-3.5" /> },
    { id: 'documents', ar: 'مراقبة المستندات', en: 'Documents', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'templates', ar: 'القوالب والإعدادات', en: 'Templates', icon: <LayoutTemplate className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-900 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <WorkspaceSubBar
        onBack={onBack}
        language={language}
        tabs={subNavItems.map((t) => ({
          id: t.id,
          label: isAr ? t.ar : t.en,
          count: t.count,
          icon: t.icon,
        }))}
        activeTabId={subTab}
        onSelectTab={(id) => {
          const next = id as IRSubTab;
          if (next !== 'official_forms') setDraftIr(null);
          setSubTab(next);
        }}
        secondaryRow={
          subTab === 'workbench' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="inline-flex items-center bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
                {(
                  [
                    { id: 'detail', ar: 'عرض تفصيلي', en: 'Detail Workbench' },
                    { id: 'kanban', ar: 'لوحة Kanban', en: 'Kanban Board' },
                    { id: 'register', ar: 'السجل الكامل', en: 'Register Table' },
                    { id: 'pending', ar: `المعلق (${pendingQueue.length})`, en: `Pending (${pendingQueue.length})` },
                  ] as { id: IRWorkbenchMode; ar: string; en: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setWorkbenchMode(m.id)}
                    className={`h-7 px-3 rounded-md font-medium whitespace-nowrap transition-colors ${
                      workbenchMode === m.id
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {isAr ? m.ar : m.en}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-code tabular-nums">
                {isAr ? `${filteredMasters.length} من أصل ${irMasters.length} طلب فحص` : `${filteredMasters.length} of ${irMasters.length} IRs`}
              </span>
            </div>
          ) : subTab === 'revisions_reports' ? (
            <div className="inline-flex items-center bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setRevReportMode('revisions')}
                className={`h-7 px-3 rounded-md font-medium transition-colors ${
                  revReportMode === 'revisions' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isAr ? 'سجل المراجعات والمقارنة' : 'Revisions & Diff'}
              </button>
              <button
                type="button"
                onClick={() => setRevReportMode('reports')}
                className={`h-7 px-3 rounded-md font-medium transition-colors ${
                  revReportMode === 'reports' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isAr ? 'التقارير المجمعة' : 'Summary Reports'}
              </button>
            </div>
          ) : undefined
        }
        endControls={
          <div className="flex items-center gap-2">
            <div className="relative" ref={headerExportRef}>
              <button
                type="button"
                onClick={() => setShowHeaderExportMenu(p => { if (!p) broadcastCloseOtherDropdowns('ir-header-export'); return !p; })}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{isAr ? 'تصدير' : 'Export'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
              {showHeaderExportMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-56 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-xl shadow-[var(--shadow-pop)] p-1.5 z-50 text-xs space-y-0.5"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => { setShowHeaderExportMenu(false); exportIRRegisterXlsx(irMasters, disciplines, project, language); }}
                    className="w-full text-start px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>{isAr ? 'سجل الـ IR الكامل (.xlsx)' : 'Full IR Register (.xlsx)'}</span>
                  </button>
                  {selectedIR && (
                    <button
                      type="button"
                      onClick={() => { setShowHeaderExportMenu(false); exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language, { includeCIR: true, includePhotoAppendix: true }); }}
                      className="w-full text-start px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isAr ? 'نموذج الطلب Word (.docx)' : 'Selected IR Word (.docx)'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderExportMenu(false);
                      const el = document.getElementById('ir-active-workspace-surface');
                      if (el) printIsolatedElement(el, { title: isAr ? 'تقرير طلبات الفحص' : 'IR Register' });
                    }}
                    className="w-full text-start px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{isAr ? 'طباعة / PDF' : 'Print / PDF'}</span>
                  </button>
                </div>
              )}
            </div>

            <input
              ref={wordImportInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleImportWordIRFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={isImportingWord}
              onClick={() => wordImportInputRef.current?.click()}
              className="h-8 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap"
              title={isAr ? 'استيراد طلب فحص IR من ملف Word (.docx) وتعبئة القسم تلقائياً' : 'Import IR from Word (.docx)'}
            >
              <Upload className={`w-3.5 h-3.5 ${isImportingWord ? 'animate-bounce' : ''}`} />
              <span>{isImportingWord ? (isAr ? 'جاري الاستيراد...' : 'Importing...') : (isAr ? 'استيراد Word (IR)' : 'Import Word IR')}</span>
            </button>

            <button
              onClick={handleStartNewOfficialDraft}
              className="btn-press h-8 px-3.5 rounded-md gem-accent-bg text-white font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'طلب فحص جديد' : 'New IR'}</span>
            </button>
          </div>
        }
      />

      <div id="ir-active-workspace-surface" className="flex-1 flex flex-col min-h-0 bg-[var(--background)]">
      {/* =================================================================== */}
      {/* TAB 1: MASTER-DETAIL INSPECTION WORKBENCH + ALIGNED 4-CARD KPI ROW  */}
      {/* =================================================================== */}
      {subTab === 'workbench' && workbenchMode === 'detail' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Balanced 4-Card KPI Row */}
          <IrKpiSummaryRow
            stats={stats}
            isAr={isAr}
            onOpenPendingQueue={() => setWorkbenchMode('pending')}
          />

          {/* Master-Detail Split Workbench */}
          <div className="mx-4 sm:mx-6 mb-5 flex-1 flex flex-col lg:flex-row min-h-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1623] overflow-hidden">
            {/* Left Queue (Master List) */}
            <div className="w-full lg:w-[370px] xl:w-[400px] border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-800 flex flex-col max-h-[420px] lg:max-h-[calc(100vh-165px)] shrink-0">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isAr ? 'بحث في طلبات الفحص IR...' : 'Search IRs...'}
                    className="w-full h-7 ps-8 pe-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <select
                    value={discFilter}
                    onChange={(e) => setDiscFilter(e.target.value)}
                    className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
                  >
                    <option value="all">{isAr ? 'كل التخصصات' : 'All Disciplines'}</option>
                    {disciplines.map((d) => <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>)}
                  </select>
                  <select
                    value={resultFilter}
                    onChange={(e) => setResultFilter(e.target.value)}
                    className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
                  >
                    <option value="all">{isAr ? 'كل النتائج' : 'All Codes'}</option>
                    <option value="Pending">Pending</option>
                    {resultMeanings.map((m) => <option key={m.code} value={m.code}>{m.code} — {isAr ? m.labelAr : m.labelEn}</option>)}
                  </select>
                </div>
              </div>

              <div className="overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800/80 flex-1">
                {filteredMasters.map((ir) => {
                  const disc = discMap.get(ir.disciplineId);
                  const badge = getResultBadgeInfo(ir.latestResultCode);
                  const isActive = selectedIR?.id === ir.id;
                  return (
                    <button
                      key={ir.id}
                      type="button"
                      onClick={() => setSelectedIrId(ir.id)}
                      className={`w-full px-4 py-3 transition-colors flex items-start justify-between gap-2 text-xs ${
                        isAr ? 'text-right' : 'text-left'
                      } ${isActive ? 'bg-blue-50/70 dark:bg-blue-950/25 border-s-2 border-s-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-code font-semibold text-blue-600 dark:text-blue-400 tabular-nums">{ir.irReference}</span>
                          <span className="text-[10px] font-code text-slate-400">Rev.{ir.currentRevisionNumber}</span>
                        </div>
                        <div className="font-medium text-slate-900 dark:text-white line-clamp-1">{ir.workTitle}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId} · {ir.locationZone} · {ir.receivedDate}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded text-white font-code font-semibold text-[11px] shrink-0"
                        style={{ backgroundColor: badge.color }}
                      >
                        {ir.latestResultCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Detail Workbench */}
            <div className="flex-1 p-5 sm:p-6 overflow-y-auto space-y-5">
              {selectedIR ? (() => {
                const disc = discMap.get(selectedIR.disciplineId);
                const badge = getResultBadgeInfo(selectedIR.latestResultCode);
                const latest = selectedIR.revisions[selectedIR.revisions.length - 1];
                const stageIdx =
                  selectedIR.latestResultCode === 'A' || selectedIR.latestResultCode === 'B'
                    ? 4
                    : selectedIR.cirSheet?.comments?.some((c) => c.trim())
                    ? 3
                    : latest?.notes
                    ? 2
                    : 1;
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-code font-semibold text-base text-blue-600 dark:text-blue-400">{selectedIR.irReference}</span>
                          <span className="text-xs font-code text-slate-400">Rev. {selectedIR.currentRevisionNumber}</span>
                          <span className="px-2 py-0.5 rounded text-white font-semibold text-[11px]" style={{ backgroundColor: badge.color }}>
                            {selectedIR.latestResultCode} — {isAr ? badge.labelAr : badge.labelEn}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1.5">{selectedIR.workTitle}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {disc ? (isAr ? disc.nameAr : disc.nameEn) : selectedIR.disciplineId} · {selectedIR.locationZone} · {selectedIR.drawingRef}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleOpenAddRevision(selectedIR)}
                          className="h-7 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium text-xs"
                        >
                          {isAr ? `+ مراجعة Rev.${selectedIR.currentRevisionNumber + 1}` : `+ Rev.${selectedIR.currentRevisionNumber + 1}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubTab('official_forms')}
                          className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5"
                        >
                          <FileCheck className="w-3.5 h-3.5" />
                          <span>{isAr ? 'النموذج الرسمي A4' : 'Official A4 Form'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Clean 4-Stage Pipeline Bar */}
                    <div className="grid grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-x rtl:divide-x-reverse divide-slate-200 dark:divide-slate-800 text-[11px]">
                      {[
                        { num: 1, ar: 'تقديم المقاول', en: 'Submitted' },
                        { num: 2, ar: 'الفحص الميداني', en: 'Site Check' },
                        { num: 3, ar: 'ملاحظات CIR', en: 'CIR Sheet' },
                        { num: 4, ar: 'الاعتماد النهائي', en: 'Decision' },
                      ].map((st) => {
                        const done = stageIdx >= st.num;
                        return (
                          <div
                            key={st.num}
                            className={`px-3 py-2 text-center font-medium ${
                              done
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-50/70 dark:bg-[#0B0F17] text-slate-400'
                            }`}
                          >
                            <div className="font-code text-[10px] font-semibold">{done ? '✓' : st.num}</div>
                            <div className="truncate mt-0.5">{isAr ? st.ar : st.en}</div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Scope & Consultant Remarks */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs pt-1">
                      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0F17]">
                        <div className="font-semibold text-slate-500 dark:text-slate-400 text-[11px] mb-1.5">{isAr ? 'وصف الأعمال والفحص' : 'Inspection Scope'}</div>
                        <p className="text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                          {latest?.notes || selectedIR.description || '-'}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0F17]">
                        <div className="font-semibold text-blue-600 dark:text-blue-400 text-[11px] mb-1.5">{isAr ? 'توصيات الاستشاري (CIR)' : 'Consultant Remarks'}</div>
                        <p className="text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                          {latest?.reviewerComments || (selectedIR.cirSheet?.comments || []).filter(Boolean).join('\n') || '-'}
                        </p>
                      </div>
                    </div>

                    {/* Footer Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <div className="flex items-center gap-2">
                        <label className="font-medium text-slate-600 dark:text-slate-400">{isAr ? 'نتيجة الفحص:' : 'Action Code:'}</label>
                        <select
                          value={selectedIR.latestResultCode}
                          onChange={(e) => handleGradeLatestRevision(selectedIR, e.target.value as IRResultCode)}
                          className="h-7 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="Pending">{isAr ? 'Pending — قيد الفحص' : 'Pending Review'}</option>
                          {resultMeanings.map((def) => (
                            <option key={def.code} value={def.code}>
                              {def.code} — {isAr ? def.labelAr : def.labelEn}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="relative" ref={detailExportRef}>
                        <button
                          type="button"
                          onClick={() => setShowDetailExportMenu(p => { if (!p) broadcastCloseOtherDropdowns('ir-detail-export'); return !p; })}
                          className="h-7 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium flex items-center gap-1.5"
                        >
                          <span>{isAr ? 'تصدير والمراجعات' : 'Export & History'}</span>
                          <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                        </button>
                        {showDetailExportMenu && (
                          <div
                            className="absolute end-0 bottom-full mb-1.5 w-52 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1 z-50 text-xs space-y-0.5"
                            onClick={e => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => { setShowDetailExportMenu(false); setSubTab('revisions_reports'); setRevReportMode('revisions'); }}
                              className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                            >
                              <History className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              <span>{isAr ? `سجل المراجعات (${selectedIR.revisions.length})` : `Revisions (${selectedIR.revisions.length})`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { setShowDetailExportMenu(false); exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language, { includeCIR: true, includePhotoAppendix: true }); }}
                              className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تصدير Word (.docx)' : 'Word (.docx)'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { setShowDetailExportMenu(false); setPrintPreviewIr(selectedIR); }}
                              className="w-full text-start px-2.5 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                            >
                              <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              <span>{isAr ? 'معاينة A4 كاملة' : 'Full A4 Preview'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                );
              })() : (
                <div className="py-12 text-center text-slate-400 font-medium text-sm">
                  {isAr ? 'اختر طلب فحص من القائمة لعرض تفاصيله' : 'Select an IR to inspect details'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1C: KANBAN SUBMITTAL PIPELINE                                   */}
      {/* =================================================================== */}
      {subTab === 'workbench' && workbenchMode === 'kanban' && (
        <div className="flex-1 p-4 sm:p-5 overflow-x-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-start">
            {[
              { id: 'pending', titleAr: 'قيد المراجعة (Pending)', titleEn: 'Pending Review', dotCls: 'bg-slate-400', items: irMasters.filter((m) => m.latestResultCode === 'Pending') },
              { id: 'A', titleAr: 'معتمد بدون ملاحظات (Code A)', titleEn: 'Approved (Code A)', dotCls: 'bg-emerald-500', items: irMasters.filter((m) => m.latestResultCode === 'A') },
              { id: 'B', titleAr: 'معتمد بملاحظات (Code B)', titleEn: 'Approved w/ Notes (B)', dotCls: 'bg-blue-500', items: irMasters.filter((m) => m.latestResultCode === 'B') },
              { id: 'CD', titleAr: 'إعادة تقديم / مرفوض (C & D)', titleEn: 'Revise / Rejected (C & D)', dotCls: 'bg-rose-500', items: irMasters.filter((m) => m.latestResultCode === 'C' || m.latestResultCode === 'D') },
            ].map((col) => (
              <div key={col.id} className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col max-h-[680px]">
                <div className="px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
                  <span className="flex items-center gap-2">
                    <span className={`size-2 rounded-full ${col.dotCls}`} />
                    <span>{isAr ? col.titleAr : col.titleEn}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-code text-[11px] tabular-nums">{col.items.length}</span>
                </div>
                <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                  {col.items.length === 0 ? (
                    <div className="py-8 text-center text-[11px] text-slate-400 font-medium">{isAr ? 'لا توجد طلبات' : 'Empty'}</div>
                  ) : (
                    col.items.map((ir) => {
                      const disc = discMap.get(ir.disciplineId);
                      return (
                        <div key={ir.id} className="bg-slate-50/60 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg p-3 space-y-2 text-xs transition-colors">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-code font-semibold text-blue-600 dark:text-blue-400 text-[11px] truncate">{ir.irReference}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-code text-[10px] font-medium text-slate-600 dark:text-slate-300">Rev.{ir.currentRevisionNumber}</span>
                          </div>
                          <div className="font-medium text-slate-900 dark:text-white line-clamp-2">{ir.workTitle}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId} · {ir.locationZone}
                          </div>
                          <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIrId(ir.id);
                                setSubTab('official_forms');
                              }}
                              className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-[10px] font-semibold"
                            >
                              {isAr ? 'النموذج A4' : 'Form A4'}
                            </button>
                            <div className="flex items-center gap-1">
                              {(['A', 'B', 'C'] as IRResultCode[]).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => handleGradeLatestRevision(ir, c)}
                                  className={`w-6 h-6 rounded font-code font-semibold text-[10px] text-white ${c === 'A' ? 'bg-emerald-600 hover:bg-emerald-500' : c === 'B' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-rose-600 hover:bg-rose-500'}`}
                                  title={`Grade ${c}`}
                                >
                                  {c}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1B: OFFICIAL INTERACTIVE IR + CIR FORMS & 4-PHOTO A4 APPENDIX    */}
      {/* =================================================================== */}
      {subTab === 'official_forms' && activeFormIR && (() => {
        const form = getOfficialFormForIr(activeFormIR);
        const cir = getCirSheetForIr(activeFormIR);
        const photoPages = activeFormIR.photoAppendixPages || [];
        const isCreatingNew = Boolean(draftIr);
        return (
          <div className="space-y-5">
            {/* Sticky Control Bar (Hidden in Print) */}
            <div className="bg-white dark:bg-[#0F1623] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                {isCreatingNew ? (
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold">
                      {isAr ? 'مسودة طلب فحص جديد على النموذج الرسمي' : 'New Official IR Draft'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftIr(null);
                        setFormErrorMessage(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium"
                    >
                      {isAr ? 'العودة للطلبات المحفوظة' : 'Cancel Draft'}
                    </button>
                  </div>
                ) : (
                  <>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {isAr ? 'الطلب المحدد:' : 'Active IR:'}
                    </label>
                    <select
                      value={activeFormIR.id}
                      onChange={(e) => {
                        setDraftIr(null);
                        setSelectedIrId(e.target.value);
                      }}
                      className="flex-1 h-7 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-slate-900 dark:text-white"
                    >
                      {irMasters.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.officialForm?.irNo || m.irReference} (Rev.{m.currentRevisionNumber}) — {m.workTitle}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-medium cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeCirSheetInForm}
                    onChange={(e) => setIncludeCirSheetInForm(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>{isAr ? 'تضمين صفحة الملاحظات CIR' : 'Include CIR Sheet'}</span>
                </label>

                <button
                  type="button"
                  disabled={isImportingWord}
                  onClick={() => wordImportInputRef.current?.click()}
                  className="h-7 px-2.5 rounded-md border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isImportingWord ? (isAr ? 'جاري الاستيراد...' : 'Importing...') : (isAr ? 'استيراد من Word (.docx)' : 'Import Word (.docx)')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddPhotoAppendixPage}
                  className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1.5"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? '+ ملحق 4 صور A4' : '+ 4-Photo A4 Sheet'}</span>
                </button>

                {isCreatingNew ? (
                  <button
                    type="button"
                    onClick={handleSaveDraftOfficialIR}
                    className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ طلب الفحص الجديد' : 'Save New IR'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFormSaveMessage(isAr ? 'تم حفظ تعديلات نموذج الفحص والملاحظات والصور في السجل' : 'IR Form, CIR & photo pages saved');
                      setTimeout(() => setFormSaveMessage(null), 3000);
                    }}
                    className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ التعديلات' : 'Save Changes'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    exportIRFormToDocx(activeFormIR, disciplines, resultMeanings, language, {
                      includeCIR: includeCirSheetInForm,
                      includePhotoAppendix: true,
                    })
                  }
                  className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-blue-600 dark:text-blue-400 font-medium flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Word</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('ir-forms-bundle-root');
                    if (el) printIsolatedElement(el, { title: `IR_${activeFormIR.irReference}` });
                  }}
                  className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isAr ? 'طباعة كافة الأوراق' : 'Print All'}</span>
                </button>
              </div>
            </div>

            {formErrorMessage && (
              <div className="mx-4 sm:mx-6 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-lg px-4 py-2 text-xs font-medium flex items-center gap-2 no-print">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>{formErrorMessage}</span>
              </div>
            )}

            {formSaveMessage && (
              <div className="mx-4 sm:mx-6 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-lg px-4 py-2 text-xs font-medium flex items-center gap-2 no-print">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{formSaveMessage}</span>
              </div>
            )}

            <div id="ir-forms-bundle-root" className="space-y-6 px-4 sm:px-6 pb-8">
            {/* =============================================================== */}
            {/* SHEET 1: EXACT INSPECTION REQUEST FORM (IR) + INDIVIDUAL EXPORT */}
            {/* =============================================================== */}
            <div className="max-w-[820px] mx-auto space-y-1.5">
              <div className="flex items-center justify-between px-1 no-print">
                <span className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                  {isAr ? 'الورقة 1 — نموذج طلب الفحص الرسمي (Form 1: IR)' : 'Sheet 1 — Official Inspection Request (IR)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('ir-sheet-1-form');
                    if (el) printIsolatedElement(el, { title: `${activeFormIR.irReference}_Form1` });
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[#e6e3dd] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[11px] font-bold flex items-center gap-1"
                >
                  <Printer className="w-3 h-3 text-amber-600" />
                  <span>{isAr ? 'طباعة الورقة 1' : 'Print Sheet 1'}</span>
                </button>
              </div>
            <div id="ir-sheet-1-form" className="bg-white border-2 border-slate-800 shadow-lg print:shadow-none text-slate-900 text-[12px]" dir="ltr">
              {/* Top 3 Logos Header Table: GEM Left | GIS Center Only | Hill / EHAF Right */}
              <div className="grid grid-cols-3 border-b-2 border-slate-800 items-center px-4 py-2.5">
                <div className="flex items-center justify-start">
                  <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-12 w-auto object-contain" />
                </div>
                <div className="flex items-center justify-center font-sans">
                  <span className="text-2xl font-black tracking-tight text-slate-900">GIS</span>
                </div>
                <div className="flex items-center justify-end">
                  <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-9 w-auto object-contain" />
                </div>
              </div>

              {/* Banner Title Rows */}
              <div className="border-b border-slate-800 bg-slate-100/70 text-center py-1 font-bold text-sm">
                <input
                  type="text"
                  value={form.headerBannerTitle || 'Opening Ceremony Damages Repair'}
                  onChange={(e) => updateSelectedIrOfficialForm({ headerBannerTitle: e.target.value })}
                  className="w-full text-center bg-transparent focus:bg-white focus:outline-none font-bold"
                />
              </div>
              <div className="border-b border-slate-800 bg-slate-200/70 text-center py-1 font-bold text-xs">
                <input
                  type="text"
                  value={form.formTitle || 'Inspection Request Form (IR)'}
                  onChange={(e) => updateSelectedIrOfficialForm({ formTitle: e.target.value })}
                  className="w-full text-center bg-transparent focus:bg-white focus:outline-none font-bold"
                />
              </div>
              <div className="border-b-2 border-slate-800 text-center py-1 font-bold text-xs flex items-center justify-center gap-1">
                <span>Project No:</span>
                <input
                  type="text"
                  value={form.projectNo || 'PLZ.01'}
                  onChange={(e) => updateSelectedIrOfficialForm({ projectNo: e.target.value })}
                  className="w-24 bg-transparent focus:bg-white focus:outline-none font-bold text-center font-mono"
                />
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-12 border-b border-slate-800">
                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">IR No:</div>
                <div className="col-span-5 px-2.5 py-1 border-r border-b border-slate-700 font-mono font-bold">
                  <input type="text" value={form.irNo || ''} onChange={(e) => updateSelectedIrOfficialForm({ irNo: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>
                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">Revision No:</div>
                <div className="col-span-3 px-2.5 py-1 border-b border-slate-700 font-mono">
                  <input type="text" value={form.revisionNo || ''} onChange={(e) => updateSelectedIrOfficialForm({ revisionNo: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>

                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">From:</div>
                <div className="col-span-5 px-2.5 py-1 border-r border-b border-slate-700 font-bold">
                  <input type="text" value={form.fromParty || ''} onChange={(e) => updateSelectedIrOfficialForm({ fromParty: e.target.value })} className="w-full bg-transparent focus:outline-none uppercase" />
                </div>
                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">Date:</div>
                <div className="col-span-3 px-2.5 py-1 border-b border-slate-700 font-mono">
                  <input type="text" value={form.dateStr || ''} onChange={(e) => updateSelectedIrOfficialForm({ dateStr: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>

                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">To:</div>
                <div className="col-span-5 px-2.5 py-1 border-r border-b border-slate-700 font-semibold">
                  <input type="text" value={form.toParty || 'PMC'} onChange={(e) => updateSelectedIrOfficialForm({ toParty: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>
                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-b border-slate-700">Attached:</div>
                <div className="col-span-3 px-2.5 py-1 border-b border-slate-700">
                  <input type="text" value={form.attachedSummary || ''} onChange={(e) => updateSelectedIrOfficialForm({ attachedSummary: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>

                <div className="col-span-2 bg-slate-100 px-2.5 py-1.5 font-bold border-r border-slate-700">C.C:</div>
                <div className="col-span-5 px-2.5 py-1 border-r border-slate-700">
                  <input type="text" value={form.ccParty || 'SCA'} onChange={(e) => updateSelectedIrOfficialForm({ ccParty: e.target.value })} className="w-full bg-transparent focus:outline-none" />
                </div>
                <div className="col-span-5 bg-slate-50" />
              </div>

              {/* MIR Submission Description Header */}
              <div className="bg-slate-300/80 border-b border-slate-800 px-2.5 py-1 font-bold">MIR Submission Description</div>

              {/* 7-Column Clickable Discipline Bar */}
              <div className="grid grid-cols-12 border-b border-slate-800">
                <div className="col-span-2 bg-slate-200 border-r border-slate-700 flex items-center justify-center font-bold p-2">
                  Discipline:
                </div>
                <div className="col-span-10 grid grid-cols-7">
                  {DISCIPLINE_BAR_CELLS.map((cell) => {
                    const isActive = form.disciplineCell === cell;
                    return (
                      <button
                        type="button"
                        key={cell}
                        onClick={() => updateSelectedIrOfficialForm({ disciplineCell: cell })}
                        className="border-r last:border-r-0 border-slate-700 flex flex-col text-center focus:outline-none cursor-pointer"
                      >
                        <div className="w-full py-1.5 border-b border-slate-700 font-bold text-[11px] bg-slate-50">{cell}</div>
                        <div className={`w-full h-7 flex items-center justify-center font-bold text-xs ${isActive ? 'bg-[#3b6e3c] text-white' : 'bg-white hover:bg-emerald-50'}`}>
                          {isActive ? '✓' : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Subject Bar */}
              <div className="grid grid-cols-12 border-b border-slate-800">
                <div className="col-span-2 bg-slate-200 px-2.5 py-1.5 font-bold border-r border-slate-700">Subject:</div>
                <div className="col-span-10 px-3 py-1">
                  <input
                    type="text"
                    value={form.subject || ''}
                    placeholder="Write Work Subject (e.g., Metal TRIM / Marble Fixing)..."
                    onChange={(e) => updateSelectedIrOfficialForm({ subject: e.target.value })}
                    className="w-full text-center font-bold text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>

              {/* Description Multi-line Block */}
              <div className="bg-slate-100 border-b border-slate-700 px-2.5 py-1 font-bold">Description</div>
              <div className="border-b-2 border-slate-800 p-2.5">
                <textarea
                  rows={6}
                  value={form.description || ''}
                  placeholder="Enter detailed inspection description / location / material specifications..."
                  onChange={(e) => updateSelectedIrOfficialForm({ description: e.target.value })}
                  className="w-full text-xs leading-relaxed bg-transparent focus:bg-slate-50/50 focus:outline-none resize-y"
                />
              </div>

              {/* Client's Comments (Optional) */}
              <div className="bg-slate-300/80 border-b border-slate-700 px-2.5 py-1 font-bold">Client&apos;s Comments (Optional)</div>
              <div className="border-b border-slate-700 p-2.5">
                <textarea
                  rows={3}
                  value={form.clientComments || ''}
                  onChange={(e) => updateSelectedIrOfficialForm({ clientComments: e.target.value })}
                  placeholder="Optional client comments..."
                  className="w-full text-xs bg-transparent focus:outline-none resize-y"
                />
              </div>
              <div className="grid grid-cols-12 border-b-2 border-slate-800 text-[11px]">
                <div className="col-span-5 px-2.5 py-1.5 border-r border-slate-700 flex items-center gap-1">
                  <span className="font-bold">Name:</span>
                  <input type="text" value={form.clientName || ''} onChange={(e) => updateSelectedIrOfficialForm({ clientName: e.target.value })} className="flex-1 bg-transparent focus:outline-none" />
                </div>
                <div className="col-span-4 px-2.5 py-1.5 border-r border-slate-700 flex items-center gap-1">
                  <span className="font-bold">Signature:</span>
                  <input type="text" value={form.clientSignature || ''} onChange={(e) => updateSelectedIrOfficialForm({ clientSignature: e.target.value })} className="flex-1 bg-transparent focus:outline-none italic" />
                </div>
                <div className="col-span-3 px-2.5 py-1.5 flex items-center gap-1">
                  <span className="font-bold">Date:</span>
                  <input type="text" value={form.clientDate || ''} onChange={(e) => updateSelectedIrOfficialForm({ clientDate: e.target.value })} className="flex-1 bg-transparent focus:outline-none font-mono" />
                </div>
              </div>

              {/* PMC's Comments */}
              <div className="bg-slate-300/80 border-b border-slate-700 px-2.5 py-1 font-bold">PMC&apos;s Comments</div>
              <div className="border-b border-slate-700 p-2.5">
                <textarea
                  rows={3}
                  value={form.pmcComments || ''}
                  onChange={(e) => updateSelectedIrOfficialForm({ pmcComments: e.target.value })}
                  placeholder="Consultant / PMC remarks..."
                  className="w-full text-xs bg-transparent focus:outline-none resize-y"
                />
              </div>
              <div className="grid grid-cols-12 border-b border-slate-800 text-[11px]">
                <div className="col-span-5 border-r border-slate-700">
                  <div className="px-2.5 py-1 border-b border-slate-700 flex items-center gap-1">
                    <span className="font-bold">Name:</span>
                    <input type="text" value={form.pmcName || ''} onChange={(e) => updateSelectedIrOfficialForm({ pmcName: e.target.value })} className="flex-1 bg-transparent focus:outline-none font-semibold" />
                  </div>
                  <label className="flex items-center justify-center gap-2 py-1 cursor-pointer font-bold">
                    <input type="checkbox" checked={Boolean(form.isPmcChecked)} onChange={(e) => updateSelectedIrOfficialForm({ isPmcChecked: e.target.checked })} className="accent-slate-900" />
                    <span>PMC</span>
                  </label>
                </div>
                <div className="col-span-4 border-r border-slate-700">
                  <div className="px-2.5 py-1 border-b border-slate-700 flex items-center gap-1">
                    <span className="font-bold">Signature:</span>
                    <input type="text" value={form.pmcSignature || ''} onChange={(e) => updateSelectedIrOfficialForm({ pmcSignature: e.target.value })} className="flex-1 bg-transparent focus:outline-none italic" />
                  </div>
                  <label className="flex items-center justify-center gap-2 py-1 cursor-pointer font-bold">
                    <input type="checkbox" checked={Boolean(form.isDtChecked)} onChange={(e) => updateSelectedIrOfficialForm({ isDtChecked: e.target.checked })} className="accent-slate-900" />
                    <span>DT</span>
                  </label>
                </div>
                <div className="col-span-3 px-2.5 py-2 flex items-start gap-1">
                  <span className="font-bold">Date:</span>
                  <input type="text" value={form.pmcDate || ''} onChange={(e) => updateSelectedIrOfficialForm({ pmcDate: e.target.value })} className="flex-1 bg-transparent focus:outline-none font-mono" />
                </div>
              </div>

              {/* Action Code 5-Column Checkbox Bar */}
              <div className="bg-slate-200 border-b border-slate-700 px-2.5 py-0.5 font-bold text-[11px]">Action Code</div>
              <div className="grid grid-cols-5 border-b border-slate-800 text-center text-[10px]">
                {ACTION_BAR_OPTIONS.map((ac) => {
                  const isChecked = form.actionCode === ac.code;
                  return (
                    <button
                      type="button"
                      key={ac.code}
                      onClick={() => updateSelectedIrOfficialForm({ actionCode: ac.code })}
                      className={`p-1.5 border-r last:border-r-0 border-slate-700 flex flex-col items-center justify-between gap-1.5 cursor-pointer ${isChecked ? 'bg-emerald-50 font-black' : 'bg-white hover:bg-slate-50 font-bold'}`}
                    >
                      <span>{ac.label}</span>
                      <span className={`w-4 h-4 border border-slate-800 flex items-center justify-center text-xs ${isChecked ? 'bg-slate-900 text-white' : 'bg-white'}`}>
                        {isChecked ? '✓' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Footer Dates */}
              <div className="grid grid-cols-2 text-[11px]">
                <div className="px-2.5 py-2 border-r border-slate-700 flex items-center gap-2">
                  <span className="font-bold">Date Received:</span>
                  <input type="text" value={form.dateReceived || ''} onChange={(e) => updateSelectedIrOfficialForm({ dateReceived: e.target.value })} className="flex-1 bg-transparent focus:outline-none font-mono" />
                </div>
                <div className="px-2.5 py-2 flex items-center gap-2">
                  <span className="font-bold">Date Returned:</span>
                  <input type="text" value={form.dateReturned || ''} onChange={(e) => updateSelectedIrOfficialForm({ dateReturned: e.target.value })} className="flex-1 bg-transparent focus:outline-none font-mono" />
                </div>
              </div>
            </div>
            </div>

            {/* =============================================================== */}
            {/* SHEET 2: EXACT CONSULTANT CIR COMMENTS SHEET + INDIVIDUAL EXPORT */}
            {/* =============================================================== */}
            {includeCirSheetInForm && (
              <div className="max-w-[820px] mx-auto space-y-1.5">
                <div className="flex items-center justify-between px-1 no-print">
                  <span className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                    {isAr ? 'الورقة 2 — ورقة ملاحظات الاستشاري (Form 2: CIR)' : 'Sheet 2 — Consultant Comments Sheet (CIR)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('ir-sheet-2-cir');
                      if (el) printIsolatedElement(el, { title: `${activeFormIR.irReference}_CIR_Sheet` });
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[#e6e3dd] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[11px] font-bold flex items-center gap-1"
                  >
                    <Printer className="w-3 h-3 text-amber-600" />
                    <span>{isAr ? 'طباعة الورقة 2' : 'Print Sheet 2'}</span>
                  </button>
                </div>
              <div id="ir-sheet-2-cir" className="bg-white border border-slate-300 p-8 shadow-lg print:shadow-none print:border-0 text-slate-900 page-break-before" dir="ltr">
                {/* Top Logos */}
                <div className="flex items-start justify-between mb-5">
                  <div className="space-y-1 text-sm font-bold">
                    <div className="flex items-center gap-2">
                      <span className="text-base">CIR Number:</span>
                      <input
                        type="text"
                        value={cir.cirNumber}
                        onChange={(e) => updateSelectedIrCirSheet({ cirNumber: e.target.value })}
                        className="font-bold text-base bg-transparent border-b border-dashed border-transparent hover:border-slate-300 focus:border-slate-700 focus:outline-none w-80"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Location:</span>
                      <input
                        type="text"
                        value={cir.location}
                        onChange={(e) => updateSelectedIrCirSheet({ location: e.target.value })}
                        className="font-semibold bg-transparent border-b border-dashed border-transparent hover:border-slate-300 focus:border-slate-700 focus:outline-none w-60"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Date:</span>
                      <input
                        type="text"
                        value={cir.date}
                        onChange={(e) => updateSelectedIrCirSheet({ date: e.target.value })}
                        className="font-semibold font-mono bg-transparent border-b border-dashed border-transparent hover:border-slate-300 focus:border-slate-700 focus:outline-none w-40"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-3">
                    <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-14 w-auto object-contain" />
                    <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill International / EHAF" className="h-8 w-auto object-contain" />
                  </div>
                </div>

                <div className="font-bold underline text-base mb-3">Description:</div>

                <div className="text-center font-bold text-base mb-4 flex items-center justify-center gap-2">
                  <span>Action Code: &quot;</span>
                  <select
                    value={cir.actionCode}
                    onChange={(e) => updateSelectedIrCirSheet({ actionCode: e.target.value as IRActionCodeLong })}
                    className="bg-transparent font-black text-center focus:outline-none cursor-pointer"
                  >
                    {(['A', 'B', 'C', 'D', 'E'] as IRActionCodeLong[]).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <span>&quot;</span>
                </div>

                <div className="text-center mb-5" dir="rtl">
                  <input
                    type="text"
                    value={cir.subjectAr}
                    placeholder="اكتب موضوع الفحص بالعربية..."
                    onChange={(e) => updateSelectedIrCirSheet({ subjectAr: e.target.value })}
                    className="w-full text-center font-black text-base underline bg-transparent focus:outline-none"
                  />
                </div>

                <div className="text-right font-black underline text-sm mb-3" dir="rtl">
                  {cir.commentsHeadingAr || 'الملاحظات التالية :'}
                </div>

                <div className="space-y-2.5 text-sm leading-relaxed" dir="rtl">
                  {cir.comments.map((cmt, idx) => (
                    <div key={idx} className="flex items-start gap-2 group">
                      <span className="font-black text-slate-900 pt-1 min-w-[24px]">{idx + 1}.</span>
                      <textarea
                        rows={2}
                        value={cmt}
                        placeholder="اكتب نص الملاحظة الهندسية..."
                        onChange={(e) => {
                          const next = [...cir.comments];
                          next[idx] = e.target.value;
                          updateSelectedIrCirSheet({ comments: next });
                        }}
                        className="flex-1 bg-transparent hover:bg-slate-50 focus:bg-white rounded p-1 border border-transparent focus:border-slate-300 focus:outline-none resize-y"
                      />
                      <button
                        type="button"
                        onClick={() => updateSelectedIrCirSheet({ comments: cir.comments.filter((_, i) => i !== idx) })}
                        className="opacity-0 group-hover:opacity-100 p-1 text-rose-600 hover:bg-rose-50 rounded no-print"
                        title={isAr ? 'حذف الملاحظة' : 'Remove comment'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => updateSelectedIrCirSheet({ comments: [...cir.comments, ''] })}
                    className="mt-2 px-3 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-semibold text-xs flex items-center gap-1 no-print"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة بند ملاحظة مرقم جديد' : 'Add Numbered Observation'}</span>
                  </button>
                </div>

                {/* Signature Footer */}
                <div className="mt-10 pt-4 border-t border-slate-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-bold">Date:</span>
                    <input
                      type="text"
                      value={cir.signatureDate || ''}
                      onChange={(e) => updateSelectedIrCirSheet({ signatureDate: e.target.value })}
                      className="bg-transparent focus:outline-none w-36"
                    />
                  </div>
                  <div className="flex items-center gap-2" dir="rtl">
                    <span className="font-bold">{isAr ? 'التوقيع:' : 'Signature:'}</span>
                    <input
                      type="text"
                      value={cir.signatureName || ''}
                      onChange={(e) => updateSelectedIrCirSheet({ signatureName: e.target.value })}
                      className="bg-transparent font-bold focus:outline-none w-44 text-right"
                    />
                  </div>
                </div>
              </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SHEETS 3+: CONFIGURABLE PHOTO APPENDIX PAGES WITH PER-SHEET BAR */}
            {/* =============================================================== */}
            {photoPages.map((page, pIdx) => {
              const perPage = page.photosPerPage || 4;
              const cols = page.layoutCols || (perPage === 1 ? 1 : perPage === 3 || perPage === 6 ? 3 : 2);
              const gridCls =
                cols === 1 ? 'grid-cols-1' : cols === 3 ? 'grid-cols-3' : cols === 4 ? 'grid-cols-4' : 'grid-cols-2';
              const slotIndices = Array.from({ length: perPage }, (_, idx) => idx);
              const sheetDomId = `ir-photo-sheet-${page.id}`;

              return (
                <div key={page.id} className="max-w-[820px] mx-auto space-y-1.5">
                  <div className="flex items-center justify-between px-1 no-print">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {isAr ? `ملحق الصور #${pIdx + 1} (${page.items.length}/${perPage} صورة)` : `Photo Appendix #${pIdx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById(sheetDomId);
                        if (el) printIsolatedElement(el, { title: `${activeFormIR.irReference}_Photos_${pIdx + 1}` });
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3 text-blue-600" />
                      <span>{isAr ? `طباعة الملحق #${pIdx + 1}` : `Print Appendix #${pIdx + 1}`}</span>
                    </button>
                  </div>
                <div id={sheetDomId} className="bg-white text-slate-900 border border-slate-300 p-6 shadow-lg print:shadow-none print:border-0 page-break-before" dir={isAr ? 'rtl' : 'ltr'}>
                  <div className="flex items-center justify-between border-b-2 border-slate-300 pb-2.5 mb-4" dir="ltr">
                    <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-11 w-auto object-contain" />
                    <div className="text-center flex-1 px-2">
                      <input
                        type="text"
                        value={page.pageTitle || `${activeFormIR.irReference} — Photographic Inspection Appendix (${pIdx + 1}/${photoPages.length})`}
                        onChange={(e) => handleUpdatePhotoPageConfig(page.id, { pageTitle: e.target.value })}
                        className="w-full text-center font-bold text-sm text-[#0f2237] bg-transparent focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-7 w-auto object-contain" />
                      {/* Consolidated Format Dropdown (تنسيق ▾) */}
                      <div className="relative no-print" dir={isAr ? 'rtl' : 'ltr'}>
                        <button
                          type="button"
                          onClick={() => setOpenFormatPageId(openFormatPageId === page.id ? null : page.id)}
                          className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-semibold text-[11px] flex items-center gap-1"
                        >
                          <Sliders className="w-3 h-3 text-blue-600" />
                          <span>{isAr ? `تنسيق (${perPage}/صفحة)` : `Format (${perPage}/pg)`}</span>
                        </button>
                        {openFormatPageId === page.id && (
                          <div className="absolute end-0 top-full mt-1 w-64 bg-white border border-slate-300 rounded-lg shadow-2xl p-3 z-40 space-y-2.5 text-xs text-slate-800">
                            <div>
                              <span className="font-semibold text-[10px] text-slate-500 block mb-1">
                                {isAr ? 'عدد الصور بالصفحة:' : 'Photos Per Page:'}
                              </span>
                              <div className="grid grid-cols-6 gap-1">
                                {([1, 2, 3, 4, 6, 8] as const).map((cnt) => (
                                  <button
                                    key={cnt}
                                    type="button"
                                    onClick={() => {
                                      const nextCols: 1 | 2 | 3 | 4 =
                                        cnt === 1 ? 1 : cnt === 3 || cnt === 6 ? 3 : cnt === 8 ? 4 : 2;
                                      handleUpdatePhotoPageConfig(page.id, { photosPerPage: cnt, layoutCols: nextCols });
                                    }}
                                    className={`py-1 rounded font-code font-semibold border ${
                                      perPage === cnt
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                                    }`}
                                  >
                                    {cnt}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <span className="font-semibold text-[10px] text-slate-500 block mb-1">
                                {isAr ? 'أعمدة الشبكة:' : 'Grid Columns:'}
                              </span>
                              <div className="grid grid-cols-4 gap-1">
                                {([1, 2, 3, 4] as const).map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => handleUpdatePhotoPageConfig(page.id, { layoutCols: c })}
                                    className={`py-1 rounded font-code font-semibold border ${
                                      cols === c
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-slate-50 text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    {c} col
                                  </button>
                                ))}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setGalleryPickerTarget({ pageId: page.id, slotIndex: Math.min(page.items.length, perPage - 1) });
                                setOpenFormatPageId(null);
                              }}
                              className="w-full py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px]"
                            >
                              {isAr ? '+ إضافة صورة من المعرض اليومي' : '+ Add from Project Gallery'}
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemovePhotoAppendixPage(page.id)}
                        className="p-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 no-print"
                        title={isAr ? 'حذف صفحة الصور' : 'Delete Page'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Dynamic Photos Grid */}
                  <div className={`grid ${gridCls} gap-3`}>
                    {slotIndices.map((slotIdx) => {
                      const item = page.items[slotIdx];
                      const alignClass =
                        item?.align === 'left'
                          ? 'justify-start'
                          : item?.align === 'right'
                          ? 'justify-end'
                          : 'justify-center';
                      const imgWidth = item?.align === 'full' ? 100 : item?.widthPct || 100;
                      const boxHeight = item?.heightPx || (perPage <= 2 ? 270 : perPage >= 6 ? 145 : 195);

                      return (
                        <div key={slotIdx} className="border border-slate-300 rounded-lg p-2 flex flex-col justify-between bg-slate-50/30 print:bg-white">
                          {item ? (
                            <>
                              <div
                                className={`relative flex items-center overflow-hidden rounded bg-white ${alignClass}`}
                                style={{ height: `${boxHeight}px` }}
                              >
                                {item.url?.trim() ? (
                                  <img
                                    src={item.url}
                                    alt={item.caption}
                                    style={{ width: `${imgWidth}%` }}
                                    className={`max-h-full ${item.align === 'full' ? 'object-cover h-full' : 'object-contain'}`}
                                  />
                                ) : (
                                  <span className="text-xs text-slate-400 mx-auto">-</span>
                                )}
                                <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-90 hover:opacity-100 no-print flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePhotoItemProps(page.id, item.id, { locked: !item.locked })}
                                    className={`p-1 rounded border text-[10px] font-semibold shadow-xs ${
                                      item.locked ? 'bg-blue-600 text-white border-blue-600' : 'bg-white/95 text-slate-700 border-slate-300'
                                    }`}
                                    title={item.locked ? (isAr ? 'فك القفل' : 'Unlock') : (isAr ? 'قفل الموضع والحجم' : 'Lock Size')}
                                  >
                                    <Lock className="w-3 h-3" />
                                  </button>
                                  {!item.locked && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setGalleryPickerTarget({ pageId: page.id, slotIndex: slotIdx })}
                                        className="px-2 py-0.5 rounded bg-white/95 border border-slate-300 text-[10px] font-semibold shadow-xs hover:bg-blue-50"
                                      >
                                        {isAr ? 'المعرض' : 'Gallery'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePhotoSlot(page.id, item.id)}
                                        className="p-1 rounded bg-rose-600 text-white shadow-xs"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Per-Item Formatting Controls (Hidden if locked and in print) */}
                              {!item.locked && (
                                <div className="flex flex-wrap items-center justify-between gap-1 mt-1.5 px-1 py-1 bg-slate-100 rounded border border-slate-200 text-[10px] no-print">
                                  <div className="flex items-center gap-0.5">
                                    {(['right', 'center', 'left', 'full'] as const).map((al) => (
                                      <button
                                        key={al}
                                        type="button"
                                        onClick={() => handleUpdatePhotoItemProps(page.id, item.id, { align: al })}
                                        className={`px-1.5 py-0.5 rounded font-bold ${
                                          (item.align || 'center') === al ? 'bg-[#0f2237] text-white' : 'bg-white text-slate-600'
                                        }`}
                                      >
                                        {al === 'right' ? (isAr ? 'يمين' : 'R') : al === 'left' ? (isAr ? 'يسار' : 'L') : al === 'full' ? (isAr ? 'ملء' : 'Full') : (isAr ? 'وسط' : 'C')}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="flex items-center gap-1 font-mono">
                                    <select
                                      value={item.widthPct || 100}
                                      onChange={(e) => handleUpdatePhotoItemProps(page.id, item.id, { widthPct: Number(e.target.value) })}
                                      className="bg-white border border-slate-300 rounded px-1 py-0.5 text-[10px]"
                                      title={isAr ? 'العرض %' : 'Width %'}
                                    >
                                      {[50, 70, 85, 100].map((w) => (
                                        <option key={w} value={w}>{w}%</option>
                                      ))}
                                    </select>
                                    <select
                                      value={item.heightPx || 195}
                                      onChange={(e) => handleUpdatePhotoItemProps(page.id, item.id, { heightPx: Number(e.target.value) })}
                                      className="bg-white border border-slate-300 rounded px-1 py-0.5 text-[10px]"
                                      title={isAr ? 'الارتفاع px' : 'Height px'}
                                    >
                                      {[140, 175, 195, 240, 300].map((h) => (
                                        <option key={h} value={h}>{h}px</option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              )}

                              <input
                                type="text"
                                value={item.caption}
                                readOnly={Boolean(item.locked)}
                                onChange={(e) => handleUpdatePhotoSlotCaption(page.id, item.id, e.target.value)}
                                placeholder={isAr ? 'اكتب تعليق الصورة أسفلها...' : 'Write photo caption...'}
                                className="mt-1.5 w-full text-center font-bold text-xs text-slate-900 bg-transparent border-t border-slate-200 pt-1 focus:outline-none"
                              />
                            </>
                          ) : (
                            <div className="h-full min-h-[160px] flex flex-col items-center justify-center gap-2 text-slate-400 text-xs py-6 no-print">
                              <Camera className="w-6 h-6 text-slate-300" />
                              <span>{isAr ? `صورة #${slotIdx + 1}` : `Slot #${slotIdx + 1}`}</span>
                              <div className="flex items-center gap-2">
                                <label className="cursor-pointer px-2.5 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[11px]">
                                  <span>{isAr ? 'من الجهاز' : 'Upload'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadPhotoToSlot(page.id, slotIdx, f);
                                      e.target.value = '';
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setGalleryPickerTarget({ pageId: page.id, slotIndex: slotIdx })}
                                  className="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px]"
                                >
                                  {isAr ? 'من المعرض' : 'Gallery'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                </div>
              );
            })}
            </div>

            {/* Gallery Photo Picker Modal (Uses Clean Raw Image) */}
            {galleryPickerTarget && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 no-print">
                <div className="bg-white dark:bg-[#0F1623] rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl text-slate-900 dark:text-slate-100">
                  <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#0B0F17]">
                    <h3 className="font-semibold text-sm">{isAr ? 'اختر صورة من معرض المشروع اليومي (نسخة نظيفة)' : 'Pick Clean Photo from Project Gallery'}</h3>
                    <button type="button" onClick={() => setGalleryPickerTarget(null)} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[...dailyPhotos]
                      .sort((a, b) => {
                        const aIsIr = a.targetModule === 'ir' || Boolean(a.linkedIrReference) ? 1 : 0;
                        const bIsIr = b.targetModule === 'ir' || Boolean(b.linkedIrReference) ? 1 : 0;
                        if (aIsIr !== bIsIr) return bIsIr - aIsIr;
                        return `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`);
                      })
                      .map((ph) => {
                        const isIrPhoto = ph.targetModule === 'ir' || Boolean(ph.linkedIrReference);
                        return (
                          <button
                            type="button"
                            key={ph.id}
                            onClick={() => handlePickGalleryPhotoForSlot(ph.url, ph.caption || `${ph.zone} — ${ph.date}`)}
                            className={`border rounded-lg overflow-hidden text-start bg-slate-50 dark:bg-slate-900 flex flex-col relative transition-colors ${
                              isIrPhoto ? 'border-blue-500 ring-1 ring-blue-400/50' : 'border-slate-200 dark:border-slate-700 hover:border-blue-500'
                            }`}
                          >
                            {isIrPhoto && (
                              <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-semibold">
                                {ph.linkedIrReference ? `IR: ${ph.linkedIrReference}` : isAr ? 'من الموبايل (IR)' : 'Mobile IR'}
                              </span>
                            )}
                            {ph.url?.trim() ? (
                              <img src={ph.url} alt="" className="w-full h-32 object-cover" />
                            ) : (
                              <div className="w-full h-32 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-400">-</div>
                            )}
                            <div className="p-2 text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate w-full">
                              {ph.caption || ph.zone}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* TAB 3: IR REGISTER                                                  */}
      {/* =================================================================== */}
      {subTab === 'workbench' && workbenchMode === 'register' && (
        <div className="flex-1 bg-white dark:bg-[#0F1623] flex flex-col overflow-hidden">
          <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs bg-slate-50/70 dark:bg-[#0B0F17]">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث بالرقم المرجعي IR أو البند أو الموقع...' : 'Search by IR reference, work, location...'}
                className="w-full h-7 ps-8 pe-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={discFilter}
              onChange={(e) => setDiscFilter(e.target.value)}
              className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
            >
              <option value="all">{isAr ? 'كافة التخصصات' : 'All Disciplines'}</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {isAr ? d.nameAr : d.nameEn}
                </option>
              ))}
            </select>

            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
            >
              <option value="all">{isAr ? 'كافة النتائج' : 'All Results'}</option>
              <option value="Pending">Pending</option>
              {resultMeanings.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} — {isAr ? m.labelAr : m.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className={`w-full text-xs border-collapse ${isAr ? 'text-right' : 'text-left'}`}>
              <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-400 text-[11px] font-semibold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-4">{isAr ? 'المرجع IR' : 'IR Ref'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'التخصص' : 'Discipline'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'البند / العمل' : 'Work'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'الموقع' : 'Location'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'المراجعة' : 'Revision'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'تاريخ الاستلام' : 'Received'}</th>
                  <th className="py-2.5 px-3 text-center">{isAr ? 'النتيجة' : 'Result'}</th>
                  <th className="py-2.5 px-3">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 px-4 text-center no-print">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {filteredMasters.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      {isAr ? 'لا توجد طلبات فحص مطابقة' : 'No matching IR records'}
                    </td>
                  </tr>
                ) : (
                  filteredMasters.map((ir) => {
                    const disc = discMap.get(ir.disciplineId);
                    const badge = getResultBadgeInfo(ir.latestResultCode);
                    const latest = ir.revisions[ir.revisions.length - 1];
                    return (
                      <tr key={ir.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-2.5 px-4 font-code font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          {ir.irReference}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                          {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                          <div>{ir.workTitle}</div>
                          {latest && (latest.linkedObservationIds.length > 0 || latest.linkedPhotoIds.length > 0) && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-code">
                              {latest.linkedObservationIds.length > 0 && `${latest.linkedObservationIds.length} Obs `}
                              {latest.linkedPhotoIds.length > 0 && `· ${latest.linkedPhotoIds.length} Photos`}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{ir.locationZone}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-code font-medium text-[11px]">
                            Rev.{ir.currentRevisionNumber}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-code text-slate-500 dark:text-slate-400 tabular-nums">{ir.receivedDate}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className="inline-block min-w-[28px] px-2 py-0.5 rounded text-white font-code font-semibold text-[11px]"
                            style={{ backgroundColor: badge.color }}
                          >
                            {ir.latestResultCode}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium" style={{ color: badge.color }}>
                          {isAr ? badge.labelAr : badge.labelEn}
                        </td>
                        <td className="py-2.5 px-4 no-print">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => {
                                setSelectedIrId(ir.id);
                                setSubTab('official_forms');
                              }}
                              className="px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1"
                              title={isAr ? 'فتح النماذج الرسمية IR & CIR' : 'Open Official Forms'}
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              <span>{isAr ? 'النموذج' : 'Form'}</span>
                            </button>
                            <button
                              onClick={() => {
                                setSelectedIrId(ir.id);
                                setSubTab('revisions_reports');
                                setRevReportMode('revisions');
                              }}
                              className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1"
                              title={isAr ? 'تاريخ المراجعات والمقارنة' : 'Revisions & Diff'}
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>{isAr ? 'السجل' : 'History'}</span>
                            </button>
                            <button
                              onClick={() => handleOpenAddRevision(ir)}
                              className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-code font-semibold"
                              title={isAr ? 'إضافة مراجعة جديدة' : 'Add Revision'}
                            >
                              +Rev
                            </button>
                            <button
                              onClick={() => exportIRFormToDocx(ir, disciplines, resultMeanings, language)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                              title={isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setPrintPreviewIr(ir)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
                              title={isAr ? 'معاينة وطباعة' : 'Print'}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteIrId === ir.id ? (
                              <span className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1 py-0.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteIR(ir.id);
                                    setConfirmDeleteIrId(null);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold"
                                >
                                  {isAr ? 'حذف' : 'Del'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteIrId(null)}
                                  className="p-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteIrId(ir.id)}
                                className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600"
                                title={isAr ? 'نقل لسلة المحذوفات' : 'Move to Recycle Bin'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: PENDING IRS QUEUE                                            */}
      {/* =================================================================== */}
      {subTab === 'workbench' && workbenchMode === 'pending' && (
        <div className="flex-1 p-4 sm:p-6 space-y-2.5 overflow-y-auto">
          {pendingQueue.length === 0 ? (
            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center text-slate-400 text-sm font-medium">
              {isAr ? 'لا توجد طلبات معلقة أو مطلوبة لإعادة الفحص حالياً' : 'No pending IRs requiring immediate action'}
            </div>
          ) : (
            pendingQueue.map((ir) => {
              const disc = discMap.get(ir.disciplineId);
              const latest = ir.revisions[ir.revisions.length - 1];
              const badge = getResultBadgeInfo(ir.latestResultCode);
              return (
                <div
                  key={ir.id}
                  className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-code font-semibold text-blue-600 dark:text-blue-400 text-sm">{ir.irReference}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-code font-medium text-[11px]">
                        Rev.{ir.currentRevisionNumber}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded text-white font-semibold text-[11px]"
                        style={{ backgroundColor: badge.color }}
                      >
                        {ir.latestResultCode} — {isAr ? badge.labelAr : badge.labelEn}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId} · {ir.locationZone}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white text-sm">{ir.workTitle}</div>
                    <p className="text-slate-600 dark:text-slate-300">{latest?.notes || ir.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-slate-500 font-medium me-1">
                      {isAr ? 'اعتماد سريع:' : 'Quick Grade:'}
                    </span>
                    {resultMeanings.map((def) => (
                      <button
                        key={def.code}
                        onClick={() => handleGradeLatestRevision(ir, def.code)}
                        className="px-2.5 py-1 rounded-md text-white font-semibold hover:opacity-90 font-code"
                        style={{ backgroundColor: def.color }}
                        title={isAr ? def.labelAr : def.labelEn}
                      >
                        {def.code}
                      </button>
                    ))}
                    <button
                      onClick={() => handleOpenAddRevision(ir)}
                      className="px-3 py-1 rounded-md bg-slate-900 dark:bg-blue-600 text-white font-semibold hover:opacity-90"
                    >
                      {isAr ? '+ مراجعة جديدة' : '+ New Revision'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: REVISIONS HISTORY, FROZEN SNAPSHOT & SIDE-BY-SIDE DIFF       */}
      {/* =================================================================== */}
      {subTab === 'revisions_reports' && revReportMode === 'revisions' && (
        <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto">
          {/* IR Selector Bar */}
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <label className="font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                {isAr ? 'اختر طلب الفحص:' : 'Select Master IR:'}
              </label>
              <select
                value={selectedIR?.id || ''}
                onChange={(e) => {
                  const next = irMasters.find((m) => m.id === e.target.value);
                  setSelectedIrId(e.target.value);
                  if (next && next.revisions.length >= 2) {
                    setCompareLeftRev(next.revisions[0].revisionNumber);
                    setCompareRightRev(next.revisions[next.revisions.length - 1].revisionNumber);
                  }
                }}
                className="flex-1 h-8 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 font-medium text-slate-900 dark:text-white"
              >
                {irMasters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.irReference} (Rev.{m.currentRevisionNumber}) — {m.workTitle} [{m.locationZone}]
                  </option>
                ))}
              </select>
            </div>

            {selectedIR && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleOpenAddRevision(selectedIR)}
                  className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? `مراجعة Rev.${selectedIR.currentRevisionNumber + 1}` : `Add Rev.${selectedIR.currentRevisionNumber + 1}`}</span>
                </button>
                <button
                  onClick={() => exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language)}
                  className="h-8 px-3 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 font-medium flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Word</span>
                </button>
                <button
                  onClick={() => setPrintPreviewIr(selectedIR)}
                  className="h-8 px-3 rounded-md bg-slate-900 dark:bg-slate-700 text-white font-medium flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isAr ? 'معاينة وطباعة' : 'Print'}</span>
                </button>
              </div>
            )}
          </div>

          {selectedIR && (
            <>
              {/* Master Header Summary */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block">{isAr ? 'المرجع' : 'Reference'}</span>
                  <span className="font-code font-semibold text-blue-600 dark:text-blue-400 text-sm">{selectedIR.irReference}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'البند' : 'Work Title'}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{selectedIR.workTitle}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'الموقع' : 'Location'}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{selectedIR.locationZone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'إجمالي المراجعات' : 'Revisions Count'}</span>
                  <span className="font-code font-semibold text-slate-900 dark:text-white">{selectedIR.revisions.length}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'النتيجة الحالية' : 'Current Result'}</span>
                  <span
                    className="inline-block px-2 py-0.5 rounded text-white font-semibold mt-0.5 text-[11px]"
                    style={{ backgroundColor: getResultBadgeInfo(selectedIR.latestResultCode).color }}
                  >
                    {selectedIR.latestResultCode} — {isAr ? getResultBadgeInfo(selectedIR.latestResultCode).labelAr : getResultBadgeInfo(selectedIR.latestResultCode).labelEn}
                  </span>
                </div>
              </div>

              {/* Chronological Revisions Lineage */}
              <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 text-xs">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2.5 flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? 'السجل التاريخي الكامل لكل مراجعة' : 'Full Revision Timeline'}</span>
                </h3>

                <div className="space-y-2.5">
                  {selectedIR.revisions.map((rev) => {
                    const b = getResultBadgeInfo(rev.resultCode);
                    return (
                      <div key={rev.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-800 text-white font-code font-semibold text-[11px]">
                              Rev.{rev.revisionNumber}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded text-white font-semibold text-[11px]"
                              style={{ backgroundColor: b.color }}
                            >
                              {rev.resultCode} — {isAr ? b.labelAr : b.labelEn}
                            </span>
                            <span className="text-slate-500 font-code text-[11px]">
                              {isAr ? 'استلام:' : 'Received:'} {rev.receivedDate}
                              {rev.reviewedDate ? ` · ${isAr ? 'مراجعة:' : 'Reviewed:'} ${rev.reviewedDate}` : ''}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300 font-medium">{rev.inspectorName}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {rev.issuedSnapshot ? (
                              <button
                                onClick={() => setViewingSnapshot(rev.issuedSnapshot!)}
                                className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>{isAr ? 'عرض النسخة المعتمدة' : 'View Frozen Copy'}</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleIssueFreezeSnapshot(selectedIR, rev)}
                                className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1"
                              >
                                <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                <span>{isAr ? 'إصدار وحفظ نسخة' : 'Issue & Freeze'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white dark:bg-[#0F1623] p-3 rounded-md border border-slate-200 dark:border-slate-800">
                          <div>
                            <span className="font-semibold text-slate-500 dark:text-slate-400 block text-[11px]">
                              {isAr ? 'ملاحظات المعاينة:' : 'Inspection Notes:'}
                            </span>
                            <p className="text-slate-800 dark:text-slate-200 mt-0.5">{rev.notes || '-'}</p>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-500 dark:text-slate-400 block text-[11px]">
                              {isAr ? 'توصيات وتعليقات الاستشاري:' : 'Consultant Comments:'}
                            </span>
                            <p className="text-slate-800 dark:text-slate-200 mt-0.5">{rev.reviewerComments || '-'}</p>
                          </div>
                        </div>

                        {(rev.linkedObservationIds.length > 0 || rev.linkedPhotoIds.length > 0 || rev.attachments.length > 0) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {rev.linkedObservationIds.map((obsId) => {
                              const o = obsMap.get(obsId);
                              if (!o) return null;
                              return (
                                <button
                                  key={obsId}
                                  type="button"
                                  onClick={() => onOpenObservation?.(o)}
                                  className="px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1 hover:bg-blue-100"
                                >
                                  <Link2 className="w-3 h-3" />
                                  <span className="font-code">{o.serialNumber}</span>
                                  <span>{o.title.slice(0, 24)}</span>
                                </button>
                              );
                            })}
                            {rev.linkedPhotoIds.map((pid) => {
                              const ph = photoMap.get(pid);
                              if (!ph) return null;
                              const phSrc = (ph.annotatedUrl || ph.url || '').trim();
                              return (
                                <div key={pid} className="flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                  {phSrc ? <img src={phSrc} alt="" className="w-6 h-6 rounded object-cover" /> : null}
                                  <span className="text-[11px] text-slate-700 dark:text-slate-300">{ph.zone}</span>
                                </div>
                              );
                            })}
                            {rev.attachments.map((att) => (
                              <span key={att.id} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1">
                                <Paperclip className="w-3 h-3" />
                                <span>{att.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Side-by-Side Diff Comparator */}
              {selectedIR.revisions.length >= 2 && leftRevisionObj && rightRevisionObj && (
                <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>{isAr ? 'مقارنة التغييرات بين نسختي المراجعة (Diff)' : 'Side-by-Side Revision Diff Comparator'}</span>
                    </h3>

                    <div className="flex items-center gap-2">
                      <select
                        value={leftRevisionObj.revisionNumber}
                        onChange={(e) => setCompareLeftRev(Number(e.target.value))}
                        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-code font-medium"
                      >
                        {selectedIR.revisions.map((r) => (
                          <option key={r.id} value={r.revisionNumber}>
                            Rev.{r.revisionNumber} ({r.resultCode})
                          </option>
                        ))}
                      </select>
                      <span className="font-semibold text-slate-400">vs</span>
                      <select
                        value={rightRevisionObj.revisionNumber}
                        onChange={(e) => setCompareRightRev(Number(e.target.value))}
                        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 font-code font-medium"
                      >
                        {selectedIR.revisions.map((r) => (
                          <option key={r.id} value={r.revisionNumber}>
                            Rev.{r.revisionNumber} ({r.resultCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className={`w-full border-collapse text-xs ${isAr ? 'text-right' : 'text-left'}`}>
                      <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-300 font-semibold">
                        <tr>
                          <th className="p-2.5 border border-slate-200 dark:border-slate-800 w-40">{isAr ? 'البند المقارن' : 'Field'}</th>
                          <th className="p-2.5 border border-slate-200 dark:border-slate-800">Rev.{leftRevisionObj.revisionNumber}</th>
                          <th className="p-2.5 border border-slate-200 dark:border-slate-800">Rev.{rightRevisionObj.revisionNumber}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          {
                            label: isAr ? 'النتيجة الهندسية' : 'Result Code',
                            a: `${leftRevisionObj.resultCode} (${getResultBadgeInfo(leftRevisionObj.resultCode).labelAr})`,
                            b: `${rightRevisionObj.resultCode} (${getResultBadgeInfo(rightRevisionObj.resultCode).labelAr})`,
                          },
                          {
                            label: isAr ? 'تاريخ الاستلام / المراجعة' : 'Dates',
                            a: `${leftRevisionObj.receivedDate} / ${leftRevisionObj.reviewedDate || '-'}`,
                            b: `${rightRevisionObj.receivedDate} / ${rightRevisionObj.reviewedDate || '-'}`,
                          },
                          {
                            label: isAr ? 'الملاحظات الميدانية' : 'Inspection Notes',
                            a: leftRevisionObj.notes || '-',
                            b: rightRevisionObj.notes || '-',
                          },
                          {
                            label: isAr ? 'تعليقات الاستشاري' : 'Reviewer Comments',
                            a: leftRevisionObj.reviewerComments || '-',
                            b: rightRevisionObj.reviewerComments || '-',
                          },
                          {
                            label: isAr ? 'الملاحظات والصور المرتبطة' : 'Linked Obs & Photos',
                            a: `${leftRevisionObj.linkedObservationIds.length} Obs · ${leftRevisionObj.linkedPhotoIds.length} Photos`,
                            b: `${rightRevisionObj.linkedObservationIds.length} Obs · ${rightRevisionObj.linkedPhotoIds.length} Photos`,
                          },
                        ].map((row, idx) => {
                          const changed = row.a !== row.b;
                          return (
                            <tr key={idx} className={changed ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'bg-white dark:bg-[#0F1623]'}>
                              <td className="p-2.5 border border-slate-200 dark:border-slate-800 font-semibold text-slate-800 dark:text-slate-100">
                                {row.label}
                                {changed && (
                                  <span className="ms-1.5 px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[9px] font-semibold">
                                    {isAr ? 'تغيّر' : 'Changed'}
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">{row.a}</td>
                              <td className="p-2.5 border border-slate-200 dark:border-slate-800 font-medium text-slate-900 dark:text-white">{row.b}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 6: IR REPORTS & EXPORTS                                         */}
      {/* =================================================================== */}
      {subTab === 'revisions_reports' && revReportMode === 'reports' && (() => {
        const filteredReportIrs = irMasters.filter((m) => {
          if (reportDiscFilter !== 'all' && m.disciplineId !== reportDiscFilter) return false;
          if (reportCodeFilter !== 'all' && m.latestResultCode !== reportCodeFilter) return false;
          return true;
        });
        return (
          <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto">
            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4 text-xs no-print">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isAr ? 'مركز تقارير وطباعة طلبات الفحص (IR & CIR)' : 'IR Reports, Print & Formal Export Center'}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reportDiscFilter}
                    onChange={(e) => setReportDiscFilter(e.target.value)}
                    className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-medium"
                  >
                    <option value="all">{isAr ? 'كل التخصصات' : 'All Disciplines'}</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                  <select
                    value={reportCodeFilter}
                    onChange={(e) => setReportCodeFilter(e.target.value)}
                    className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-medium"
                  >
                    <option value="all">{isAr ? 'كل الأكواد' : 'All Codes'}</option>
                    <option value="Pending">Pending</option>
                    {resultMeanings.map((m) => (
                      <option key={m.code} value={m.code}>{m.code} — {isAr ? m.labelAr : m.labelEn}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  onClick={() => exportIRRegisterXlsx(filteredReportIrs, disciplines, project, language)}
                  className={`p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] hover:border-emerald-500 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white space-y-1 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <Download className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <div className="font-semibold text-sm">{isAr ? 'سجل الـ IR الكامل (.xlsx)' : 'Filtered IR Register (.xlsx)'}</div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                    {isAr
                      ? 'ورقتين: ملخص الطلبات + السجل التاريخي الكامل'
                      : '2 Sheets: Unique Master Register + Full Revision Lineage'}
                  </p>
                </button>

                <button
                  onClick={() => selectedIR && exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language, { includeCIR: true, includePhotoAppendix: true })}
                  className={`p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] hover:border-blue-500 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white space-y-1 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <div className="font-semibold text-sm">
                    {isAr
                      ? `تصدير (${selectedIR?.irReference || ''}) Word`
                      : `Export ${selectedIR?.irReference || 'Selected IR'} (.docx)`}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                    {isAr
                      ? 'نموذج IR الرسمي + ورقة CIR + ملاحق الصور'
                      : 'Includes Official IR Form + CIR Sheet + Photo Appendix'}
                  </p>
                </button>

                <button
                  onClick={() => selectedIR && setPrintPreviewIr(selectedIR)}
                  className={`p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] hover:border-blue-500 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white space-y-1 transition-colors ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <Printer className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                  <div className="font-semibold text-sm">{isAr ? 'معاينة وطباعة IR + CIR رسمي' : 'Official IR + CIR Print Preview'}</div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                    {isAr
                      ? 'معاينة مطابقة للنماذج المعتمدة جاهزة للطباعة'
                      : 'Clean button-free preview matching official forms'}
                  </p>
                </button>
              </div>
            </div>

            {/* Clean Printable IR Summary Table */}
            <div id="ir-summary-printable-table" className="bg-white text-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-5 shadow-xs print:border-0 print:shadow-none print:p-0">
              <div className="flex items-center justify-between border-b-2 border-slate-300 pb-3 mb-4" dir="ltr">
                <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-9 w-auto object-contain" />
                <div className="text-center">
                  <div className="font-bold text-sm text-slate-900">
                    {isAr ? 'تقرير ملخص طلبات فحص الأعمال الهندسية (IR Summary Report)' : 'Inspection Request Summary Report (IR Log)'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Total Master IRs: {filteredReportIrs.length} · Approved: {filteredReportIrs.filter((x) => x.latestResultCode === 'A' || x.latestResultCode === 'B').length} · Pending/Revise: {filteredReportIrs.filter((x) => x.latestResultCode === 'C' || x.latestResultCode === 'Pending').length}
                  </div>
                </div>
                <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-12 w-auto object-contain" />
              </div>

              <div className="overflow-x-auto">
                <table className={`w-full text-xs border-collapse ${isAr ? 'text-right' : 'text-left'}`}>
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="p-2.5 border border-slate-300">IR Reference</th>
                      <th className="p-2.5 border border-slate-300">{isAr ? 'التخصص' : 'Discipline'}</th>
                      <th className="p-2.5 border border-slate-300">{isAr ? 'البند / الموضوع' : 'Subject'}</th>
                      <th className="p-2.5 border border-slate-300">{isAr ? 'الموقع' : 'Location'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">Rev</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الاستلام' : 'Received'}</th>
                      <th className="p-2.5 border border-slate-300 text-center">{isAr ? 'الكود' : 'Code'}</th>
                      <th className="p-2.5 border border-slate-300">{isAr ? 'الحالة' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReportIrs.map((m) => {
                      const d = discMap.get(m.disciplineId);
                      const badge = getResultBadgeInfo(m.latestResultCode);
                      return (
                        <tr key={m.id} className="even:bg-slate-50">
                          <td className="p-2 border border-slate-300 font-mono font-bold text-blue-700">{m.officialForm?.irNo || m.irReference}</td>
                          <td className="p-2 border border-slate-300">{d ? (isAr ? d.nameAr : d.nameEn) : m.disciplineId}</td>
                          <td className="p-2 border border-slate-300 font-semibold">{m.officialForm?.subject || m.workTitle}</td>
                          <td className="p-2 border border-slate-300">{m.locationZone}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono">Rev.{m.currentRevisionNumber}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono">{m.receivedDate}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono font-bold" style={{ color: badge.color }}>{m.latestResultCode}</td>
                          <td className="p-2 border border-slate-300 font-semibold">{isAr ? badge.labelAr : badge.labelEn}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* TAB 6: DOCUMENT CONTROL REGISTER (SHOP DRAWINGS / SUBMITTALS / RFI) */}
      {/* =================================================================== */}
      {subTab === 'documents' && (
        <DocumentsView
          disciplines={disciplines}
          observations={observations}
          irMasters={irMasters}
          zones={Array.from(new Set(observations.map((o) => o.locationZone).filter(Boolean)))}
          language={language}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 7: TEMPLATES & SETTINGS                                         */}
      {/* =================================================================== */}
      {subTab === 'templates' && activeTemplate && (
        <IrTemplateEditorSection
          activeTemplate={activeTemplate}
          isAr={isAr}
          onUpdateActiveTemplate={handleUpdateActiveTemplate}
          onUploadTemplateBackground={handleUploadTemplateBackground}
          onMoveTemplateField={handleMoveTemplateField}
          onNavigateToSettings={onNavigateToSettings}
        />
      )}

      {/* =================================================================== */}
      {/* ADD NEW REVISION MODAL                                              */}
      {/* =================================================================== */}
      {isAddRevOpen && selectedIR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print">
          <form
            onSubmit={handleSaveNewRevision}
            className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isAr
                  ? `إضافة مراجعة جديدة للطلب ${selectedIR.irReference} (Rev.${selectedIR.currentRevisionNumber + 1})`
                  : `Add New Revision for ${selectedIR.irReference} (Rev.${selectedIR.currentRevisionNumber + 1})`}
              </h3>
              <button type="button" onClick={() => setIsAddRevOpen(false)} className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isAr ? 'تاريخ التقديم / الاستلام' : 'Submission Date'}</label>
                <input
                  type="date"
                  value={revDate}
                  onChange={(e) => setRevDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 font-code"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isAr ? 'نتيجة المراجعة الجديدة' : 'Revision Result'}</label>
                <select
                  value={revResultCode}
                  onChange={(e) => setRevResultCode(e.target.value as IRResultCode)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 font-medium"
                >
                  <option value="Pending">{isAr ? 'قيد المراجعة (Pending)' : 'Pending Review'}</option>
                  {resultMeanings.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.code} — {isAr ? m.labelAr : m.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isAr ? 'التغييرات والأعمال المنفذة في هذه المراجعة' : 'Inspection Notes / Changes'}</label>
              <textarea
                rows={3}
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
                required
                placeholder={isAr ? 'اشرح ما تم تلافيه أو تعديله في هذه النسخة...' : 'Describe rectifications made...'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isAr ? 'تعليقات وتوصيات المراجعة' : 'Reviewer Comments'}</label>
              <textarea
                rows={2}
                value={revComments}
                onChange={(e) => setRevComments(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="cursor-pointer px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                <span>{isAr ? `إرفاق ملفات (${revAttachments.length})` : `Attachments (${revAttachments.length})`}</span>
                <input
                  type="file"
                  multiple
                  onChange={(e) => handleFileUpload(e.target.files, setRevAttachments)}
                  className="hidden"
                />
              </label>

              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setIsAddRevOpen(false)} className="px-3.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold">
                  {isAr ? 'حفظ المراجعة الجديدة' : 'Save Revision'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* FROZEN ISSUED SNAPSHOT VIEWER MODAL                                 */}
      {/* =================================================================== */}
      {viewingSnapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900 flex items-center justify-between no-print">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                <Lock className="w-4 h-4" />
                <span>
                  {isAr
                    ? `نسخة مستند محفوظة تاريخياً — ${viewingSnapshot.irReference} (Rev.${viewingSnapshot.revisionNumber})`
                    : `Frozen Issued Record — ${viewingSnapshot.irReference} (Rev.${viewingSnapshot.revisionNumber})`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const el = document.getElementById('ir-frozen-snapshot-sheet');
                    if (el) printIsolatedElement(el, { title: `IR_Snapshot_${viewingSnapshot.irReference}` });
                  }}
                  className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isAr ? 'طباعة النسخة' : 'Print Frozen Copy'}</span>
                </button>
                <button onClick={() => setViewingSnapshot(null)} className="p-1 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="ir-frozen-snapshot-sheet" className="p-6 overflow-y-auto bg-white text-slate-900">
              <div dangerouslySetInnerHTML={{ __html: sanitizeReportHtml(viewingSnapshot.frozenHtml) }} />
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* OFFICIAL IR PRINT PREVIEW STUDIO MODAL                              */}
      {/* =================================================================== */}
      {printPreviewIr && activeTemplate && (() => {
        const form = getOfficialFormForIr(printPreviewIr);
        const cir = printPreviewIr.cirSheet;
        const photoPages = printPreviewIr.photoAppendixPages || [];
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2 sm:p-5">
            <div className="bg-white dark:bg-[#0F1623] rounded-xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between no-print">
                <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                  <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{isAr ? `معاينة الطباعة الرسمية — ${form.irNo || printPreviewIr.irReference}` : `Official Print Preview — ${form.irNo || printPreviewIr.irReference}`}</span>
                </div>
                <button onClick={() => setPrintPreviewIr(null)} className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
                {/* Clean Paper Sheets */}
                <div id="ir-preview-modal-sheets" className="flex-1 bg-slate-100 dark:bg-[#090D16] p-4 sm:p-6 overflow-y-auto space-y-6">
                  {/* Sheet 1: Exact Official IR Form */}
                  <div className="bg-white text-slate-900 max-w-[780px] mx-auto border-2 border-slate-800 shadow-xl print:shadow-none text-[11px]" dir="ltr">
                    <div className="grid grid-cols-3 border-b-2 border-slate-800 items-center px-4 py-2">
                      <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-11 w-auto object-contain" />
                      <div className="flex items-center justify-center font-black text-lg text-slate-900">
                        <span>GIS</span>
                      </div>
                      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-8 w-auto object-contain ms-auto" />
                    </div>
                    <div className="border-b border-slate-800 bg-slate-100 text-center py-1 font-bold text-xs">{form.headerBannerTitle || 'Opening Ceremony Damages Repair'}</div>
                    <div className="border-b border-slate-800 bg-slate-200 text-center py-1 font-bold text-xs">{form.formTitle || 'Inspection Request Form (IR)'}</div>
                    <div className="border-b-2 border-slate-800 text-center py-0.5 font-bold text-[11px]">Project No: {form.projectNo || 'PLZ.01'}</div>

                    <div className="grid grid-cols-12 border-b border-slate-800">
                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">IR No:</div>
                      <div className="col-span-5 p-1.5 border-r border-b border-slate-700 font-mono font-bold">{form.irNo || printPreviewIr.irReference}</div>
                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">Revision No:</div>
                      <div className="col-span-3 p-1.5 border-b border-slate-700 font-mono">{form.revisionNo || printPreviewIr.currentRevisionNumber}</div>

                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">From:</div>
                      <div className="col-span-5 p-1.5 border-r border-b border-slate-700 font-bold">{form.fromParty || 'SAVITA CONSTRUCTION'}</div>
                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">Date:</div>
                      <div className="col-span-3 p-1.5 border-b border-slate-700 font-mono">{form.dateStr || printPreviewIr.receivedDate}</div>

                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">To:</div>
                      <div className="col-span-5 p-1.5 border-r border-b border-slate-700">{form.toParty || 'PMC'}</div>
                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-b border-slate-700">Attached:</div>
                      <div className="col-span-3 p-1.5 border-b border-slate-700">{form.attachedSummary || '-'}</div>

                      <div className="col-span-2 bg-slate-100 p-1.5 font-bold border-r border-slate-700">C.C:</div>
                      <div className="col-span-5 p-1.5 border-r border-slate-700">{form.ccParty || 'SCA'}</div>
                      <div className="col-span-5 bg-slate-50" />
                    </div>

                    <div className="bg-slate-300 border-b border-slate-800 px-2 py-1 font-bold">MIR Submission Description</div>
                    <div className="grid grid-cols-12 border-b border-slate-800">
                      <div className="col-span-2 bg-slate-200 border-r border-slate-700 flex items-center justify-center font-bold p-1.5">Discipline:</div>
                      <div className="col-span-10 grid grid-cols-7">
                        {DISCIPLINE_BAR_CELLS.map((cell) => {
                          const isActive = form.disciplineCell === cell;
                          return (
                            <div key={cell} className="border-r last:border-r-0 border-slate-700 text-center">
                              <div className="py-1 border-b border-slate-700 font-bold text-[10px] bg-slate-50">{cell}</div>
                              <div className={`h-5 flex items-center justify-center font-bold ${isActive ? 'bg-[#3b6e3c] text-white' : 'bg-white'}`}>{isActive ? '✓' : ''}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-12 border-b border-slate-800">
                      <div className="col-span-2 bg-slate-200 p-1.5 font-bold border-r border-slate-700">Subject:</div>
                      <div className="col-span-10 p-1.5 text-center font-bold">{form.subject || printPreviewIr.workTitle}</div>
                    </div>

                    <div className="bg-slate-100 border-b border-slate-700 px-2 py-1 font-bold">Description</div>
                    <div className="border-b-2 border-slate-800 p-2.5 whitespace-pre-line min-h-[90px]">{form.description || printPreviewIr.description || '-'}</div>

                    <div className="bg-slate-300 border-b border-slate-700 px-2 py-1 font-bold">Client&apos;s Comments (Optional)</div>
                    <div className="border-b border-slate-700 p-2.5 min-h-[44px]">{form.clientComments || ''}</div>
                    <div className="grid grid-cols-12 border-b-2 border-slate-800 text-[10px]">
                      <div className="col-span-5 p-1.5 border-r border-slate-700"><strong>Name:</strong> {form.clientName || ''}</div>
                      <div className="col-span-4 p-1.5 border-r border-slate-700"><strong>Signature:</strong> {form.clientSignature || ''}</div>
                      <div className="col-span-3 p-1.5"><strong>Date:</strong> {form.clientDate || ''}</div>
                    </div>

                    <div className="bg-slate-300 border-b border-slate-700 px-2 py-1 font-bold">PMC&apos;s Comments</div>
                    <div className="border-b border-slate-700 p-2.5 min-h-[48px]">{form.pmcComments || ''}</div>
                    <div className="grid grid-cols-12 border-b border-slate-800 text-[10px]">
                      <div className="col-span-5 border-r border-slate-700">
                        <div className="p-1.5 border-b border-slate-700"><strong>Name:</strong> {form.pmcName || ''}</div>
                        <div className="p-1 text-center font-bold">{form.isPmcChecked ? '☑' : '☐'} PMC</div>
                      </div>
                      <div className="col-span-4 border-r border-slate-700">
                        <div className="p-1.5 border-b border-slate-700"><strong>Signature:</strong> {form.pmcSignature || ''}</div>
                        <div className="p-1 text-center font-bold">{form.isDtChecked ? '☑' : '☐'} DT</div>
                      </div>
                      <div className="col-span-3 p-1.5"><strong>Date:</strong> {form.pmcDate || ''}</div>
                    </div>

                    <div className="bg-slate-200 border-b border-slate-700 px-2 py-0.5 font-bold text-[10px]">Action Code</div>
                    <div className="grid grid-cols-5 border-b border-slate-800 text-center text-[9px]">
                      {ACTION_BAR_OPTIONS.map((ac) => (
                        <div key={ac.code} className="p-1 border-r last:border-r-0 border-slate-700 flex flex-col items-center gap-1">
                          <span className="font-bold">{ac.label}</span>
                          <span className="text-xs font-black">{form.actionCode === ac.code ? '☑' : '☐'}</span>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 text-[10px]">
                      <div className="p-2 border-r border-slate-700"><strong>Date Received:</strong> {form.dateReceived || printPreviewIr.receivedDate}</div>
                      <div className="p-2"><strong>Date Returned:</strong> {form.dateReturned || ''}</div>
                    </div>
                  </div>

                  {/* Sheet 2: CIR Comments Sheet */}
                  {printIncludeCirSheet && cir && (
                    <div className="bg-white text-slate-900 max-w-[780px] mx-auto p-8 border border-slate-300 shadow-xl print:shadow-none print:border-0 page-break-before" dir="ltr">
                      <div className="flex items-start justify-between mb-5">
                        <div className="space-y-1 text-xs font-bold">
                          <div className="text-sm">CIR Number: {cir.cirNumber}</div>
                          <div>Location: {cir.location}</div>
                          <div>Date: {cir.date}</div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-12 w-auto object-contain" />
                          <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-7 w-auto object-contain" />
                        </div>
                      </div>
                      <div className="font-bold underline text-sm mb-2">Description:</div>
                      <div className="text-center font-black text-sm mb-3">Action Code: &quot; {cir.actionCode} &quot;</div>
                      <div className="text-center font-black underline text-sm mb-4" dir="rtl">{cir.subjectAr}</div>
                      <div className="text-right font-black underline text-xs mb-2" dir="rtl">{cir.commentsHeadingAr || 'الملاحظات التالية :'}</div>
                      <div className="space-y-2 text-xs leading-relaxed" dir="rtl">
                        {cir.comments.map((c, idx) => (
                          <div key={idx} className="flex items-start gap-2">
                            <span className="font-bold">{idx + 1}.</span>
                            <span>{c}</span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-8 pt-3 border-t border-slate-200 flex justify-between text-xs">
                        <span>{cir.signatureDate ? `Date: ${cir.signatureDate}` : ''}</span>
                        <span className="font-bold" dir="rtl">{cir.signatureName || ''}</span>
                      </div>
                    </div>
                  )}

                  {/* Sheets 3+: Configurable Photo Appendix Pages */}
                  {printIncludePhotoPages && photoPages.map((pg, idx) => {
                    const pPer = pg.photosPerPage || 4;
                    const pCols = pg.layoutCols || (pPer === 1 ? 1 : pPer === 3 || pPer === 6 ? 3 : 2);
                    const pGridCls =
                      pCols === 1 ? 'grid-cols-1' : pCols === 3 ? 'grid-cols-3' : pCols === 4 ? 'grid-cols-4' : 'grid-cols-2';
                    return (
                      <div key={pg.id} className="bg-white text-slate-900 max-w-[780px] mx-auto p-6 border border-slate-300 shadow-xl print:shadow-none print:border-0 page-break-before" dir={printLang === 'ar' ? 'rtl' : 'ltr'}>
                        <div className="flex items-center justify-between border-b border-slate-300 pb-2 mb-4" dir="ltr">
                          <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-10 w-auto" />
                          <div className="font-black text-xs text-center">{pg.pageTitle || `${printPreviewIr.irReference} — Photo Appendix (${idx + 1})`}</div>
                          <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-7 w-auto" />
                        </div>
                        <div className={`grid ${pGridCls} gap-3`}>
                          {pg.items.slice(0, pPer).map((it) => (
                            <div
                              key={it.id}
                              className={`border border-slate-300 rounded p-2 flex flex-col justify-between ${
                                it.align === 'left' ? 'items-start' : it.align === 'right' ? 'items-end' : 'items-center'
                              }`}
                            >
                              {it.url?.trim() ? (
                                <img
                                  src={it.url}
                                  alt={it.caption}
                                  style={{
                                    width: it.align === 'full' ? '100%' : `${it.widthPct || 100}%`,
                                    height: `${it.heightPx || (pPer <= 2 ? 250 : pPer >= 6 ? 130 : 185)}px`,
                                  }}
                                  className={it.align === 'full' ? 'object-cover' : 'object-contain'}
                                />
                              ) : null}
                              <div className="mt-1.5 w-full text-center font-bold text-xs text-slate-900">{it.caption}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {printIncludeRevisionsTable && (
                    <div className="bg-white text-slate-900 max-w-[780px] mx-auto p-6 border border-slate-300 shadow-xl print:shadow-none page-break-before" dir={printLang === 'ar' ? 'rtl' : 'ltr'}>
                      <div className="font-black text-xs text-[#0f2237] mb-2">
                        {printLang === 'ar' ? 'جدول تسلسل المراجعات والنتائج:' : 'Revision Lineage & Results History:'}
                      </div>
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-[#0f2237] text-white">
                            <th className="p-2 border border-slate-300">{printLang === 'ar' ? 'المراجعة' : 'Rev'}</th>
                            <th className="p-2 border border-slate-300">{printLang === 'ar' ? 'الاستلام' : 'Received'}</th>
                            <th className="p-2 border border-slate-300">{printLang === 'ar' ? 'النتيجة' : 'Result'}</th>
                            <th className="p-2 border border-slate-300">{printLang === 'ar' ? 'الملاحظات والتعليقات' : 'Notes & Comments'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {printPreviewIr.revisions.map((r) => (
                            <tr key={r.id}>
                              <td className="p-2 border border-slate-300 font-mono font-bold text-center">Rev. {r.revisionNumber}</td>
                              <td className="p-2 border border-slate-300 font-mono text-center">{r.receivedDate}</td>
                              <td className="p-2 border border-slate-300 font-mono font-black text-center">{r.resultCode}</td>
                              <td className="p-2 border border-slate-300">{r.reviewerComments || r.notes || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Print Sidebar Options (Hidden during print) */}
                <div className="w-full lg:w-72 bg-white dark:bg-[#0F1623] border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs text-slate-800 dark:text-slate-100 no-print">
                  <button
                    onClick={() => {
                      const el = document.getElementById('ir-preview-modal-sheets');
                      if (el) printIsolatedElement(el, { title: `IR_${printPreviewIr.irReference}` });
                    }}
                    className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isAr ? 'بدء الطباعة الآن' : 'Print Document'}</span>
                  </button>

                  <button
                    onClick={() => exportIRFormToDocx(printPreviewIr, disciplines, resultMeanings, language, { includeCIR: printIncludeCirSheet, includePhotoAppendix: printIncludePhotoPages })}
                    className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400 font-semibold flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                  </button>

                  <label className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B0F17] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer font-medium">
                    <input type="checkbox" checked={printIncludeCirSheet} onChange={(e) => setPrintIncludeCirSheet(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'تضمين صفحة ملاحظات CIR' : 'Include CIR Comments Sheet'}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B0F17] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer font-medium">
                    <input type="checkbox" checked={printIncludePhotoPages} onChange={(e) => setPrintIncludePhotoPages(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'تضمين صفحات الصور (4/صفحة)' : 'Include Photo Appendix Pages'}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-slate-50 dark:bg-[#0B0F17] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer font-medium">
                    <input type="checkbox" checked={printIncludeRevisionsTable} onChange={(e) => setPrintIncludeRevisionsTable(e.target.checked)} className="accent-blue-600" />
                    <span>{isAr ? 'تضمين جدول تاريخ المراجعات' : 'Include Revisions History Table'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      </div>
    </div>
  );
};
