import React, { useState, useMemo } from 'react';
import {
  FileCheck, Plus, Search, Printer, FileText, Download,
  History, GitCompare, LayoutTemplate, CheckCircle2, Clock,
  AlertTriangle, XCircle, Trash2, ArrowRight, ArrowLeft,
  Paperclip, Link2, Camera, Lock, Eye, Sliders, ArrowUp, ArrowDown, X,
  ImagePlus, Save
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

type IRSubTab =
  | 'dashboard'
  | 'official_forms'
  | 'register'
  | 'pending'
  | 'revisions'
  | 'reports'
  | 'templates';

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
  const [subTab, setSubTab] = useState<IRSubTab>('dashboard');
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

  // Official Forms Studio state (Form 1: IR, Form 2: CIR, Form 3+: 4-photos-per-A4)
  const [formSaveMessage, setFormSaveMessage] = useState<string | null>(null);
  const [galleryPickerTarget, setGalleryPickerTarget] = useState<{ pageId: string; slotIndex: number } | null>(null);
  const [reportDiscFilter, setReportDiscFilter] = useState<string>('all');
  const [reportCodeFilter, setReportCodeFilter] = useState<string>('all');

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

    const frozenHtml = `
      <div style="font-family:Cairo,Arial,sans-serif;padding:24px;color:#0f172a;border:2px solid #0f2237;background:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #cbd5e1;padding-bottom:12px;margin-bottom:14px;">
          <img src="${tpl.headerLeftLogo}" style="height:52px;" />
          <div style="text-align:center;">
            <div style="font-weight:900;font-size:16px;color:#0f2237;">${tpl.headerTitleAr}</div>
            <div style="font-size:11px;color:#475569;font-weight:700;">${tpl.headerTitleEn}</div>
          </div>
          <img src="${tpl.headerRightLogo}" style="height:36px;" />
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">IR Reference</td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;">${ir.irReference} (Rev. ${rev.revisionNumber})</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Discipline</td><td style="padding:6px;border:1px solid #cbd5e1;">${disc ? `${disc.nameAr} / ${disc.nameEn}` : ir.disciplineId}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Work / Activity</td><td style="padding:6px;border:1px solid #cbd5e1;">${ir.workTitle}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Location</td><td style="padding:6px;border:1px solid #cbd5e1;">${ir.locationZone}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Received / Reviewed</td><td style="padding:6px;border:1px solid #cbd5e1;">${rev.receivedDate} / ${rev.reviewedDate || '-'}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Result Code</td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;color:${badge.color};">${rev.resultCode} - ${badge.labelAr} (${badge.labelEn})</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Notes</td><td style="padding:6px;border:1px solid #cbd5e1;">${rev.notes || '-'}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Consultant Comments</td><td style="padding:6px;border:1px solid #cbd5e1;">${rev.reviewerComments || '-'}</td></tr>
        </table>
        <div style="font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;">
          Issued Snapshot Locked At: ${new Date(nowIso).toLocaleString()} | Template: ${tpl.name} | Linked Obs: ${linkedSerials.join(', ') || 'None'}
        </div>
      </div>
    `;

    const snapshot: IRIssuedSnapshot = {
      issuedAt: nowIso,
      issuedBy: engineerName,
      templateId: tpl.id,
      templateName: tpl.name,
      headerLeftLogo: tpl.headerLeftLogo,
      headerRightLogo: tpl.headerRightLogo,
      titleAr: tpl.headerTitleAr,
      titleEn: tpl.headerTitleEn,
      irReference: ir.irReference,
      revisionNumber: rev.revisionNumber,
      disciplineLabel: disc ? `${disc.nameAr} / ${disc.nameEn}` : ir.disciplineId,
      workTitle: ir.workTitle,
      locationZone: ir.locationZone,
      drawingRef: ir.drawingRef,
      receivedDate: rev.receivedDate,
      reviewedDate: rev.reviewedDate,
      resultCode: rev.resultCode,
      resultLabelAr: badge.labelAr,
      resultLabelEn: badge.labelEn,
      statusLabelAr: badge.labelAr,
      statusLabelEn: badge.labelEn,
      notes: rev.notes,
      reviewerComments: rev.reviewerComments,
      linkedObservationSerials: linkedSerials,
      linkedPhotoCount: rev.linkedPhotoIds.length,
      frozenHtml,
    };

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
      items: [],
    };
    saveTargetFormIr(
      {
        ...activeFormIR,
        photoAppendixPages: [...existing, nextPage],
        updatedAt: new Date().toISOString(),
      },
      `Added 4-Photo A4 Page to ${activeFormIR.irReference}`
    );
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
    const items = [...pages[pIdx].items];
    const newItem = {
      id: `ir-ph-${Date.now()}-${slotIndex}`,
      url,
      caption: file.name.replace(/\.[^/.]+$/, ''),
    };
    if (slotIndex < items.length) items[slotIndex] = { ...items[slotIndex], url };
    else items.push(newItem);
    pages[pIdx] = { ...pages[pIdx], items: items.slice(0, 4) };
    saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages, updatedAt: new Date().toISOString() });
  };

  const handlePickGalleryPhotoForSlot = (url: string, caption: string) => {
    if (!activeFormIR || !galleryPickerTarget) return;
    const { pageId, slotIndex } = galleryPickerTarget;
    const pages = [...(activeFormIR.photoAppendixPages || [])];
    const pIdx = pages.findIndex((p) => p.id === pageId);
    if (pIdx < 0) return;
    const items = [...pages[pIdx].items];
    if (slotIndex < items.length) {
      items[slotIndex] = { ...items[slotIndex], url, caption: items[slotIndex].caption || caption };
    } else {
      items.push({ id: `ir-ph-${Date.now()}`, url, caption });
    }
    pages[pIdx] = { ...pages[pIdx], items: items.slice(0, 4) };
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

  const subNavItems: { id: IRSubTab; ar: string; en: string; count?: number }[] = [
    { id: 'dashboard', ar: 'لوحة مؤشرات IR', en: 'IR Dashboard' },
    { id: 'official_forms', ar: 'طلب فحص جديد / النموذج الرسمي (IR & CIR)', en: 'New IR / Official Form (IR & CIR)' },
    { id: 'register', ar: 'سجل طلبات الفحص', en: 'IR Register', count: irMasters.length },
    { id: 'pending', ar: 'طلبات قيد الفحص', en: 'Pending IRs', count: pendingQueue.length },
    { id: 'revisions', ar: 'تاريخ المراجعات والمقارنة', en: 'Revisions History' },
    { id: 'reports', ar: 'التقارير والطباعة', en: 'IR Reports' },
    { id: 'templates', ar: 'القوالب والإعدادات', en: 'Templates & Settings' },
  ];

  return (
    <div className="space-y-4 text-slate-800" dir={isAr ? 'rtl' : 'ltr'}>
      {/* 1. Top Header & Sub-Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                onClick={onBack}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 border border-slate-200"
              >
                {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{isAr ? 'رجوع' : 'Back'}</span>
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">
                {isAr ? 'نظام إدارة طلبات الفحص الهندسية (IR)' : 'Inspection Request Management (IR)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isAr
                  ? 'إنشاء وطباعة وتصدير طلبات الفحص على النموذج الرسمي المعتمد مع سجل المراجعات المتكامل'
                  : 'Create, print & export Official IR & CIR Forms with full revision history & reports'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => exportIRRegisterXlsx(irMasters, disciplines, project, language)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير إكسل (.xlsx)' : 'Export Excel (.xlsx)'}</span>
            </button>
            <button
              onClick={handleStartNewOfficialDraft}
              className="px-3.5 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'طلب فحص جديد' : 'New IR'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-100">
          {subNavItems.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                if (tab.id !== 'official_forms') setDraftIr(null);
                setSubTab(tab.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                subTab === tab.id
                  ? 'bg-[#0f2237] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>{isAr ? tab.ar : tab.en}</span>
              {tab.count !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                    subTab === tab.id ? 'bg-amber-500 text-slate-950' : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: IR DASHBOARD                                                 */}
      {/* =================================================================== */}
      {subTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <span className="text-xs font-bold text-slate-500 block">
                {isAr ? 'إجمالي طلبات الفحص (IRs)' : 'Total Master IRs'}
              </span>
              <div className="text-3xl font-black text-slate-900 mt-1 tabular-nums">{stats.total}</div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {isAr ? `إجمالي المراجعات المسجلة: ${stats.totalRevisionsLogged}` : `${stats.totalRevisionsLogged} total revisions tracked`}
              </span>
            </div>

            <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-xs">
              <span className="text-xs font-bold text-amber-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{isAr ? 'قيد الفحص / الانتظار' : 'Pending Review'}</span>
              </span>
              <div className="text-3xl font-black text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
              <button
                onClick={() => setSubTab('pending')}
                className="text-[11px] font-bold text-amber-800 hover:underline mt-1"
              >
                {isAr ? 'فتح قائمة الانتظار ←' : 'Open Pending Queue →'}
              </button>
            </div>

            <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-xs">
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'طلبات معتمدة (A + B)' : 'Approved (A & B)'}</span>
              </span>
              <div className="text-3xl font-black text-emerald-700 mt-1 tabular-nums">{stats.approved}</div>
              <span className="text-[11px] text-emerald-600 mt-1 block">
                {isAr ? `A بدون ملاحظات: ${stats.byCode.A} | B بملاحظات: ${stats.byCode.B}` : `Code A: ${stats.byCode.A} | Code B: ${stats.byCode.B}`}
              </span>
            </div>

            <div className="bg-white border border-rose-200 rounded-xl p-4 shadow-xs">
              <span className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعادة تقديم / مرفوض (C + D)' : 'Revise / Rejected (C & D)'}</span>
              </span>
              <div className="text-3xl font-black text-rose-700 mt-1 tabular-nums">{stats.rejectedOrRevise}</div>
              <span className="text-[11px] text-rose-600 mt-1 block">
                {isAr ? `كود C: ${stats.byCode.C} | كود D: ${stats.byCode.D}` : `Code C: ${stats.byCode.C} | Code D: ${stats.byCode.D}`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Result Code Breakdown */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
              <h3 className="font-bold text-sm text-slate-900 border-b pb-2">
                {isAr ? 'توزيع طلبات الفحص حسب الكود الهندسي (لكل IR رئيسي)' : 'Distribution by Engineering Result Code'}
              </h3>
              <div className="space-y-2.5 text-xs">
                {resultMeanings.map((def) => {
                  const cnt = stats.byCode[def.code];
                  const pct = stats.total ? Math.round((cnt / stats.total) * 100) : 0;
                  return (
                    <div key={def.code} className="space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-6 h-6 rounded flex items-center justify-center text-white font-mono font-bold text-xs"
                            style={{ backgroundColor: def.color }}
                          >
                            {def.code}
                          </span>
                          <span>{isAr ? def.labelAr : def.labelEn}</span>
                        </div>
                        <span className="font-mono font-bold text-slate-700">
                          {cnt} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: def.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent IR Activity */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <h3 className="font-bold text-sm text-slate-900">
                  {isAr ? 'أحدث طلبات الفحص في السجل' : 'Latest Inspection Requests'}
                </h3>
                <button
                  onClick={() => setSubTab('register')}
                  className="text-xs font-bold text-amber-700 hover:underline"
                >
                  {isAr ? 'عرض السجل الكامل' : 'View All'}
                </button>
              </div>
              <div className="space-y-2">
                {irMasters.slice(0, 6).map((ir) => {
                  const disc = discMap.get(ir.disciplineId);
                  const badge = getResultBadgeInfo(ir.latestResultCode);
                  return (
                    <button
                      key={ir.id}
                      onClick={() => {
                        setSelectedIrId(ir.id);
                        setSubTab('revisions');
                      }}
                      className={`w-full p-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 flex items-center justify-between gap-2 text-xs transition-colors ${
                        isAr ? 'text-right' : 'text-left'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-bold text-slate-900">
                          <span className="font-mono text-indigo-700">{ir.irReference}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-[10px] font-mono">
                            Rev.{ir.currentRevisionNumber}
                          </span>
                          <span className="truncate">{ir.workTitle}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId} · {ir.locationZone} · {ir.receivedDate}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded text-white font-bold text-[11px] shrink-0"
                        style={{ backgroundColor: badge.color }}
                      >
                        {ir.latestResultCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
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
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs no-print">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                {isCreatingNew ? (
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 font-black">
                      {isAr ? '✨ وضع إنشاء طلب فحص جديد على النموذج الرسمي' : '✨ New Official IR Draft'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftIr(null);
                        setFormErrorMessage(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                    >
                      {isAr ? 'العودة للطلبات المحفوظة' : 'Cancel Draft'}
                    </button>
                  </div>
                ) : (
                  <>
                    <label className="font-black text-slate-700 whitespace-nowrap">
                      {isAr ? 'الطلب المحدد:' : 'Active IR:'}
                    </label>
                    <select
                      value={activeFormIR.id}
                      onChange={(e) => {
                        setDraftIr(null);
                        setSelectedIrId(e.target.value);
                      }}
                      className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 font-bold text-slate-900"
                    >
                      {irMasters.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.officialForm?.irNo || m.irReference} (Rev.{m.currentRevisionNumber}) — {m.workTitle}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleStartNewOfficialDraft}
                      className="px-3 py-1.5 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAr ? 'نموذج جديد فارغ' : 'Blank New IR'}</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCirSheetInForm}
                    onChange={(e) => setIncludeCirSheetInForm(e.target.checked)}
                    className="accent-amber-600"
                  />
                  <span>{isAr ? 'تضمين صفحة الملاحظات CIR' : 'Include CIR Sheet'}</span>
                </label>

                <button
                  type="button"
                  onClick={handleAddPhotoAppendixPage}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isAr ? '+ إضافة صفحة صور A4 (4 صور)' : '+ Add 4-Photo A4 Page'}</span>
                </button>

                {isCreatingNew ? (
                  <button
                    type="button"
                    onClick={handleSaveDraftOfficialIR}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center gap-1.5 shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ طلب الفحص الجديد بالسجل' : 'Save New IR to Register'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFormSaveMessage(isAr ? 'تم حفظ تعديلات نموذج الفحص والملاحظات والصور في السجل' : 'IR Form, CIR & photo pages saved');
                      setTimeout(() => setFormSaveMessage(null), 3000);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-xs"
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
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0f2237] hover:bg-[#1a385c] text-white font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isAr ? 'طباعة الآن' : 'Print'}</span>
                </button>
              </div>
            </div>

            {formErrorMessage && (
              <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 no-print">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>{formErrorMessage}</span>
              </div>
            )}

            {formSaveMessage && (
              <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 no-print">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{formSaveMessage}</span>
              </div>
            )}

            {/* =============================================================== */}
            {/* SHEET 1: EXACT INSPECTION REQUEST FORM (IR) — MATCHING SCAN 2    */}
            {/* =============================================================== */}
            <div className="bg-white border-2 border-slate-800 max-w-[820px] mx-auto shadow-lg print:shadow-none text-slate-900 text-[12px]" dir="ltr">
              {/* Top 3 Logos Header Table */}
              <div className="grid grid-cols-3 border-b-2 border-slate-800 items-center px-4 py-2.5">
                <div className="flex items-center justify-start">
                  <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-9 w-auto object-contain" />
                </div>
                <div className="flex items-center justify-center">
                  <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-12 w-auto object-contain" />
                </div>
                <div className="flex items-center justify-end gap-3 font-sans">
                  <span className="text-xl font-black tracking-tight text-slate-900">GIS</span>
                  <div className="flex items-center gap-1.5 border-l border-slate-300 pl-2.5">
                    <div className="leading-tight text-center">
                      <div className="text-lg font-black italic text-slate-900">Savita</div>
                      <div className="text-[8px] font-bold tracking-widest uppercase text-slate-700">CONSTRUCTION</div>
                    </div>
                    <svg className="w-7 h-7 text-slate-800 shrink-0" viewBox="0 0 36 36" fill="none">
                      <circle cx="18" cy="18" r="16" stroke="currentColor" strokeWidth="2.2" />
                      <path d="M12 22c3-7 9-7 12-12-2 8-4 14-12 12z" fill="currentColor" />
                    </svg>
                  </div>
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

            {/* =============================================================== */}
            {/* SHEET 2: EXACT CONSULTANT CIR COMMENTS SHEET — MATCHING SCAN 1   */}
            {/* =============================================================== */}
            {includeCirSheetInForm && (
              <div className="bg-white border border-slate-300 max-w-[820px] mx-auto p-8 shadow-lg print:shadow-none print:border-0 text-slate-900 page-break-before" dir="ltr">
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
                    className="mt-2 px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs flex items-center gap-1 no-print"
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
            )}

            {/* =============================================================== */}
            {/* SHEETS 3+: 4-PHOTOS-PER-A4 APPENDIX PAGES WITH CAPTIONS           */}
            {/* =============================================================== */}
            {photoPages.map((page, pIdx) => (
              <div key={page.id} className="bg-white border border-slate-300 max-w-[820px] mx-auto p-6 shadow-lg print:shadow-none print:border-0 page-break-before" dir={isAr ? 'rtl' : 'ltr'}>
                <div className="flex items-center justify-between border-b-2 border-slate-300 pb-2.5 mb-4" dir="ltr">
                  <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-11 w-auto object-contain" />
                  <div className="text-center flex-1 px-2">
                    <input
                      type="text"
                      value={page.pageTitle || `${activeFormIR.irReference} — Photographic Inspection Appendix (${pIdx + 1}/${photoPages.length})`}
                      onChange={(e) => {
                        const pages = (activeFormIR.photoAppendixPages || []).map((p) =>
                          p.id === page.id ? { ...p, pageTitle: e.target.value } : p
                        );
                        saveTargetFormIr({ ...activeFormIR, photoAppendixPages: pages });
                      }}
                      className="w-full text-center font-black text-sm text-[#0f2237] bg-transparent focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-7 w-auto object-contain" />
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

                {/* 2x2 A4 Grid (4 Photos per Page) */}
                <div className="grid grid-cols-2 gap-4">
                  {[0, 1, 2, 3].map((slotIdx) => {
                    const item = page.items[slotIdx];
                    return (
                      <div key={slotIdx} className="border border-slate-300 rounded-lg p-2.5 flex flex-col justify-between min-h-[260px] bg-slate-50/30 print:bg-white">
                        {item ? (
                          <>
                            <div className="relative h-48 flex items-center justify-center overflow-hidden rounded bg-white">
                              <img src={item.url} alt={item.caption} className="max-h-full max-w-full object-contain" />
                              <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-85 hover:opacity-100 no-print">
                                <button
                                  type="button"
                                  onClick={() => setGalleryPickerTarget({ pageId: page.id, slotIndex: slotIdx })}
                                  className="px-2 py-1 rounded bg-white/95 border border-slate-300 text-[10px] font-bold shadow-xs hover:bg-amber-50"
                                >
                                  {isAr ? 'تبديل من المعرض' : 'Gallery'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePhotoSlot(page.id, item.id)}
                                  className="p-1 rounded bg-rose-600 text-white shadow-xs"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <input
                              type="text"
                              value={item.caption}
                              onChange={(e) => handleUpdatePhotoSlotCaption(page.id, item.id, e.target.value)}
                              placeholder={isAr ? 'اكتب تعليق الصورة أسفلها...' : 'Write photo caption...'}
                              className="mt-2 w-full text-center font-bold text-xs text-slate-900 bg-transparent border-t border-slate-200 pt-1.5 focus:outline-none"
                            />
                          </>
                        ) : (
                          <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-xs py-8 no-print">
                            <Camera className="w-7 h-7 text-slate-300" />
                            <span>{isAr ? `صورة #${slotIdx + 1} (صفحة A4)` : `Photo Slot #${slotIdx + 1}`}</span>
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
                                {isAr ? 'من المعرض' : 'From Gallery'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Gallery Photo Picker Modal */}
            {galleryPickerTarget && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print">
                <div className="bg-white rounded-2xl border border-slate-300 w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
                  <div className="px-5 py-3 border-b flex items-center justify-between bg-slate-50">
                    <h3 className="font-black text-sm">{isAr ? 'اختر صورة من معرض المشروع اليومي' : 'Pick Photo from Project Gallery'}</h3>
                    <button type="button" onClick={() => setGalleryPickerTarget(null)} className="p-1 rounded hover:bg-slate-200">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {dailyPhotos.map((ph) => (
                      <button
                        type="button"
                        key={ph.id}
                        onClick={() => handlePickGalleryPhotoForSlot(ph.annotatedUrl || ph.url, ph.caption || `${ph.zone} — ${ph.date}`)}
                        className="border border-slate-200 hover:border-teal-600 rounded-xl overflow-hidden text-right bg-slate-50 flex flex-col"
                      >
                        <img src={ph.annotatedUrl || ph.url} alt="" className="w-full h-32 object-cover" />
                        <div className="p-2 text-[11px] font-bold text-slate-800 truncate w-full">{ph.caption || ph.zone}</div>
                      </button>
                    ))}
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
      {subTab === 'register' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs bg-slate-50">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث بالرقم المرجعي IR أو البند أو الموقع...' : 'Search by IR reference, work, location...'}
                className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-300 bg-white"
              />
            </div>

            <select
              value={discFilter}
              onChange={(e) => setDiscFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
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
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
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

          <div className="overflow-x-auto">
            <table className={`w-full text-xs border-collapse ${isAr ? 'text-right' : 'text-left'}`}>
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{isAr ? 'المرجع IR' : 'IR Ref'}</th>
                  <th className="py-3 px-3">{isAr ? 'التخصص' : 'Discipline'}</th>
                  <th className="py-3 px-3">{isAr ? 'البند / العمل' : 'Work'}</th>
                  <th className="py-3 px-3">{isAr ? 'الموقع' : 'Location'}</th>
                  <th className="py-3 px-3 text-center">{isAr ? 'المراجعة' : 'Revision'}</th>
                  <th className="py-3 px-3">{isAr ? 'تاريخ الاستلام' : 'Received'}</th>
                  <th className="py-3 px-3 text-center">{isAr ? 'النتيجة' : 'Result'}</th>
                  <th className="py-3 px-3">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-3 px-4 text-center">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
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
                      <tr key={ir.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-black text-indigo-800 whitespace-nowrap">
                          {ir.irReference}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-semibold">
                          {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900">
                          <div>{ir.workTitle}</div>
                          {latest && (latest.linkedObservationIds.length > 0 || latest.linkedPhotoIds.length > 0) && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {latest.linkedObservationIds.length > 0 && `🔗 ${latest.linkedObservationIds.length} Obs `}
                              {latest.linkedPhotoIds.length > 0 && `📷 ${latest.linkedPhotoIds.length}`}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700">{ir.locationZone}</td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono font-bold">
                            Rev. {ir.currentRevisionNumber}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600">{ir.receivedDate}</td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className="inline-block min-w-[28px] px-2 py-0.5 rounded text-white font-mono font-black"
                            style={{ backgroundColor: badge.color }}
                          >
                            {ir.latestResultCode}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-semibold" style={{ color: badge.color }}>
                          {isAr ? badge.labelAr : badge.labelEn}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedIrId(ir.id);
                                setSubTab('official_forms');
                              }}
                              className="px-2.5 py-1 rounded bg-teal-50 hover:bg-teal-100 text-teal-800 font-bold flex items-center gap-1"
                              title={isAr ? 'فتح النماذج الرسمية IR & CIR + صفحات الصور' : 'Open Official Forms'}
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              <span>{isAr ? 'النموذج' : 'Form'}</span>
                            </button>
                            <button
                              onClick={() => {
                                setSelectedIrId(ir.id);
                                setSubTab('revisions');
                              }}
                              className="px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold flex items-center gap-1"
                              title={isAr ? 'فتح تاريخ المراجعات والمقارنة' : 'Revisions & Diff'}
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>{isAr ? 'التاريخ' : 'History'}</span>
                            </button>
                            <button
                              onClick={() => handleOpenAddRevision(ir)}
                              className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold"
                              title={isAr ? 'إضافة مراجعة جديدة' : 'Add Revision'}
                            >
                              +Rev
                            </button>
                            <button
                              onClick={() => exportIRFormToDocx(ir, disciplines, resultMeanings, language)}
                              className="p-1.5 rounded bg-slate-100 hover:bg-blue-50 text-blue-700"
                              title={isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setPrintPreviewIr(ir)}
                              className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                              title={isAr ? 'معاينة وطباعة' : 'Print'}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteIR(ir.id)}
                              className="p-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700"
                              title={isAr ? 'نقل لسلة المحذوفات' : 'Move to Recycle Bin'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      {subTab === 'pending' && (
        <div className="space-y-3">
          {pendingQueue.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 text-sm font-bold">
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
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-indigo-800 text-sm">{ir.irReference}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-mono font-bold">
                        Rev. {ir.currentRevisionNumber}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded text-white font-bold"
                        style={{ backgroundColor: badge.color }}
                      >
                        {ir.latestResultCode} — {isAr ? badge.labelAr : badge.labelEn}
                      </span>
                      <span className="text-slate-500">
                        {disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId} · {ir.locationZone}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 text-sm">{ir.workTitle}</div>
                    <p className="text-slate-600">{latest?.notes || ir.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-slate-500 font-bold me-1">
                      {isAr ? 'اعتماد سريع:' : 'Quick Grade:'}
                    </span>
                    {resultMeanings.map((def) => (
                      <button
                        key={def.code}
                        onClick={() => handleGradeLatestRevision(ir, def.code)}
                        className="px-2.5 py-1.5 rounded-lg text-white font-bold shadow-2xs hover:opacity-90"
                        style={{ backgroundColor: def.color }}
                        title={isAr ? def.labelAr : def.labelEn}
                      >
                        {def.code}
                      </button>
                    ))}
                    <button
                      onClick={() => handleOpenAddRevision(ir)}
                      className="px-3 py-1.5 rounded-lg bg-[#0f2237] text-white font-bold hover:bg-[#1a385c]"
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
      {subTab === 'revisions' && (
        <div className="space-y-4">
          {/* IR Selector Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <label className="font-bold text-slate-700 whitespace-nowrap">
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
                className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold text-slate-900"
              >
                {irMasters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.irReference} (Rev.{m.currentRevisionNumber}) — {m.workTitle} [{m.locationZone}]
                  </option>
                ))}
              </select>
            </div>

            {selectedIR && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleOpenAddRevision(selectedIR)}
                  className="px-3 py-2 rounded-lg bg-[#b47728] hover:bg-[#996521] text-white font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? `إضافة مراجعة Rev.${selectedIR.currentRevisionNumber + 1}` : `Add Rev.${selectedIR.currentRevisionNumber + 1}`}</span>
                </button>
                <button
                  onClick={() => exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language)}
                  className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 font-bold flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Word (.docx)</span>
                </button>
                <button
                  onClick={() => setPrintPreviewIr(selectedIR)}
                  className="px-3 py-2 rounded-lg bg-[#0f2237] text-white font-bold flex items-center gap-1.5"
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
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block">{isAr ? 'المرجع' : 'Reference'}</span>
                  <span className="font-mono font-black text-indigo-800 text-sm">{selectedIR.irReference}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'البند' : 'Work Title'}</span>
                  <span className="font-bold text-slate-900">{selectedIR.workTitle}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'الموقع' : 'Location'}</span>
                  <span className="font-semibold text-slate-800">{selectedIR.locationZone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'إجمالي المراجعات' : 'Revisions Count'}</span>
                  <span className="font-mono font-bold text-slate-900">{selectedIR.revisions.length}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{isAr ? 'النتيجة الحالية' : 'Current Result'}</span>
                  <span
                    className="inline-block px-2 py-0.5 rounded text-white font-bold mt-0.5"
                    style={{ backgroundColor: getResultBadgeInfo(selectedIR.latestResultCode).color }}
                  >
                    {selectedIR.latestResultCode} — {isAr ? getResultBadgeInfo(selectedIR.latestResultCode).labelAr : getResultBadgeInfo(selectedIR.latestResultCode).labelEn}
                  </span>
                </div>
              </div>

              {/* Chronological Revisions Lineage (Every revision keeps its own Result Code & Notes!) */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3 text-xs">
                <h3 className="font-bold text-sm text-slate-900 border-b pb-2 flex items-center gap-2">
                  <History className="w-4 h-4 text-indigo-600" />
                  <span>{isAr ? 'السجل التاريخي الكامل لكل مراجعة (نتيجة مستقلة لكل Rev)' : 'Full Revision Timeline (Independent Preserved Outcomes)'}</span>
                </h3>

                <div className="space-y-3">
                  {selectedIR.revisions.map((rev) => {
                    const b = getResultBadgeInfo(rev.resultCode);
                    return (
                      <div key={rev.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2.5 py-1 rounded-lg bg-[#0f2237] text-white font-mono font-black">
                              Rev. {rev.revisionNumber}
                            </span>
                            <span
                              className="px-2.5 py-1 rounded-lg text-white font-bold"
                              style={{ backgroundColor: b.color }}
                            >
                              {rev.resultCode} — {isAr ? b.labelAr : b.labelEn}
                            </span>
                            <span className="text-slate-500 font-mono">
                              {isAr ? 'استلام:' : 'Received:'} {rev.receivedDate}
                              {rev.reviewedDate ? ` · ${isAr ? 'مراجعة:' : 'Reviewed:'} ${rev.reviewedDate}` : ''}
                            </span>
                            <span className="text-slate-600 font-semibold">{rev.inspectorName}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {rev.issuedSnapshot ? (
                              <button
                                onClick={() => setViewingSnapshot(rev.issuedSnapshot!)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold flex items-center gap-1"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>{isAr ? 'عرض النسخة المعتمدة المحفوظة' : 'View Frozen Issued Copy'}</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleIssueFreezeSnapshot(selectedIR, rev)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-amber-50 text-slate-800 font-bold flex items-center gap-1"
                              >
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                                <span>{isAr ? 'إصدار وحفظ نسخة المستند' : 'Issue & Freeze Snapshot'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white p-3 rounded-lg border border-slate-200">
                          <div>
                            <span className="font-bold text-slate-500 block text-[11px]">
                              {isAr ? 'ملاحظات المعاينة:' : 'Inspection Notes:'}
                            </span>
                            <p className="text-slate-800 mt-0.5">{rev.notes || '-'}</p>
                          </div>
                          <div>
                            <span className="font-bold text-slate-500 block text-[11px]">
                              {isAr ? 'توصيات وتعليقات الاستشاري:' : 'Consultant Comments:'}
                            </span>
                            <p className="text-slate-800 mt-0.5">{rev.reviewerComments || '-'}</p>
                          </div>
                        </div>

                        {/* Linked Observations & Photos (Zero Duplication Reference) */}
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
                                  className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-amber-900 font-bold flex items-center gap-1 hover:bg-amber-100"
                                >
                                  <Link2 className="w-3 h-3" />
                                  <span className="font-mono">{o.serialNumber}</span>
                                  <span>{o.title.slice(0, 24)}</span>
                                </button>
                              );
                            })}
                            {rev.linkedPhotoIds.map((pid) => {
                              const ph = photoMap.get(pid);
                              if (!ph) return null;
                              return (
                                <div key={pid} className="flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200">
                                  <img src={ph.annotatedUrl || ph.url} alt="" className="w-7 h-7 rounded object-cover" />
                                  <span className="text-[11px] text-slate-700">{ph.zone}</span>
                                </div>
                              );
                            })}
                            {rev.attachments.map((att) => (
                              <span key={att.id} className="px-2 py-1 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 flex items-center gap-1">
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
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <GitCompare className="w-4 h-4 text-amber-600" />
                      <span>{isAr ? 'مقارنة التغييرات بين نسختي المراجعة (Diff Comparator)' : 'Side-by-Side Revision Diff Comparator'}</span>
                    </h3>

                    <div className="flex items-center gap-2">
                      <select
                        value={leftRevisionObj.revisionNumber}
                        onChange={(e) => setCompareLeftRev(Number(e.target.value))}
                        className="bg-slate-50 border border-slate-300 rounded px-2 py-1 font-mono font-bold"
                      >
                        {selectedIR.revisions.map((r) => (
                          <option key={r.id} value={r.revisionNumber}>
                            Rev. {r.revisionNumber} ({r.resultCode})
                          </option>
                        ))}
                      </select>
                      <span className="font-bold text-slate-400">vs</span>
                      <select
                        value={rightRevisionObj.revisionNumber}
                        onChange={(e) => setCompareRightRev(Number(e.target.value))}
                        className="bg-slate-50 border border-slate-300 rounded px-2 py-1 font-mono font-bold"
                      >
                        {selectedIR.revisions.map((r) => (
                          <option key={r.id} value={r.revisionNumber}>
                            Rev. {r.revisionNumber} ({r.resultCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className={`w-full border-collapse text-xs ${isAr ? 'text-right' : 'text-left'}`}>
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5 border border-slate-200 w-36">{isAr ? 'البند المقارن' : 'Field'}</th>
                          <th className="p-2.5 border border-slate-200">Rev. {leftRevisionObj.revisionNumber}</th>
                          <th className="p-2.5 border border-slate-200">Rev. {rightRevisionObj.revisionNumber}</th>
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
                            <tr key={idx} className={changed ? 'bg-amber-50/70' : 'bg-white'}>
                              <td className="p-2.5 border border-slate-200 font-bold text-slate-800">
                                {row.label}
                                {changed && (
                                  <span className="ms-1.5 px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 text-[9px] font-black">
                                    {isAr ? 'تغيّر' : 'Changed'}
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 border border-slate-200 text-slate-700">{row.a}</td>
                              <td className="p-2.5 border border-slate-200 font-semibold text-slate-900">{row.b}</td>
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
      {subTab === 'reports' && (() => {
        const filteredReportIrs = irMasters.filter((m) => {
          if (reportDiscFilter !== 'all' && m.disciplineId !== reportDiscFilter) return false;
          if (reportCodeFilter !== 'all' && m.latestResultCode !== reportCodeFilter) return false;
          return true;
        });
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4 text-xs no-print">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <h3 className="text-base font-black text-slate-900">
                  {isAr ? 'مركز تقارير وطباعة طلبات الفحص (IR & CIR)' : 'IR Reports, Print & Formal Export Center'}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reportDiscFilter}
                    onChange={(e) => setReportDiscFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-bold"
                  >
                    <option value="all">{isAr ? 'كل التخصصات' : 'All Disciplines'}</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>{isAr ? d.nameAr : d.nameEn}</option>
                    ))}
                  </select>
                  <select
                    value={reportCodeFilter}
                    onChange={(e) => setReportCodeFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-bold"
                  >
                    <option value="all">{isAr ? 'كل الأكواد' : 'All Codes'}</option>
                    <option value="Pending">Pending</option>
                    {resultMeanings.map((m) => (
                      <option key={m.code} value={m.code}>{m.code} — {isAr ? m.labelAr : m.labelEn}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => window.print()}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0f2237] text-white font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isAr ? 'طباعة التقرير المجمع' : 'Print Summary Report'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  onClick={() => exportIRRegisterXlsx(filteredReportIrs, disciplines, project, language)}
                  className={`p-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 space-y-1.5 ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <Download className="w-6 h-6 text-emerald-700" />
                  <div className="font-black text-sm">{isAr ? 'تصدير سجل الـ IR الكامل Excel (.xlsx)' : 'Export Filtered IR Register (.xlsx)'}</div>
                  <p className="text-emerald-800 text-[11px]">
                    {isAr
                      ? 'ورقتين: ملخص الطلبات بدون تكرار المراجعات + ورقة السجل التاريخي الكامل'
                      : '2 Sheets: Unique Master Register + Full Revision Lineage'}
                  </p>
                </button>

                <button
                  onClick={() => selectedIR && exportIRFormToDocx(selectedIR, disciplines, resultMeanings, language, { includeCIR: true, includePhotoAppendix: true })}
                  className={`p-4 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-900 space-y-1.5 ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <FileText className="w-6 h-6 text-blue-700" />
                  <div className="font-black text-sm">
                    {isAr
                      ? `تصدير الطلب الرسمي (${selectedIR?.irReference || ''}) Word (.docx)`
                      : `Export ${selectedIR?.irReference || 'Selected IR'} (.docx)`}
                  </div>
                  <p className="text-blue-800 text-[11px]">
                    {isAr
                      ? 'يشمل نموذج IR الرسمي + ورقة ملاحظات الاستشاري CIR + ملاحق الصور 4/صفحة'
                      : 'Includes Official IR Form + CIR Comments Sheet + 4-Photo A4 Appendix Pages'}
                  </p>
                </button>

                <button
                  onClick={() => selectedIR && setPrintPreviewIr(selectedIR)}
                  className={`p-4 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 space-y-1.5 ${isAr ? 'text-right' : 'text-left'}`}
                >
                  <Printer className="w-6 h-6 text-slate-800" />
                  <div className="font-black text-sm">{isAr ? 'معاينة وطباعة مستند IR + CIR رسمي' : 'Official IR + CIR Print Preview'}</div>
                  <p className="text-slate-600 text-[11px]">
                    {isAr
                      ? 'معاينة مطابقة للنماذج المعتمدة بدون أزرار أو أيقونات تحكم'
                      : 'Clean button-free preview matching official IR & CIR forms'}
                  </p>
                </button>
              </div>
            </div>

            {/* Clean Printable IR Summary Table */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm print:border-0 print:shadow-none print:p-0">
              <div className="flex items-center justify-between border-b-2 border-slate-300 pb-3 mb-4" dir="ltr">
                <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-9 w-auto object-contain" />
                <div className="text-center">
                  <div className="font-black text-sm text-[#0f2237]">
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
                    <tr className="bg-[#0f2237] text-white">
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
                          <td className="p-2 border border-slate-300 font-mono font-bold text-indigo-800">{m.officialForm?.irNo || m.irReference}</td>
                          <td className="p-2 border border-slate-300">{d ? (isAr ? d.nameAr : d.nameEn) : m.disciplineId}</td>
                          <td className="p-2 border border-slate-300 font-semibold">{m.officialForm?.subject || m.workTitle}</td>
                          <td className="p-2 border border-slate-300">{m.locationZone}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono">Rev.{m.currentRevisionNumber}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono">{m.receivedDate}</td>
                          <td className="p-2 border border-slate-300 text-center font-mono font-black" style={{ color: badge.color }}>{m.latestResultCode}</td>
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
      {/* TAB 7: TEMPLATES & SETTINGS                                         */}
      {/* =================================================================== */}
      {subTab === 'templates' && activeTemplate && (
        <div className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div className="flex items-center gap-2">
                <LayoutTemplate className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    {isAr ? 'إدارة قوالب وترويسة نموذج طلب الفحص (IR Template)' : 'IR Form Template & Official Letterhead Designer'}
                  </h3>
                  <p className="text-slate-500 text-[11px]">
                    {isAr ? 'تستخدم الترويسة الرسمية المعتمدة بشكل افتراضي ويمكنك تخصيصها أو رفع خلفية نموذج خاص لاحقاً' : 'Uses official GEM/Hill/EHAF letterhead by default; customizable anytime'}
                  </p>
                </div>
              </div>
              <button
                onClick={onNavigateToSettings}
                className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold flex items-center gap-1.5 hover:bg-indigo-100"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{isAr ? 'تعديل معاني أكواد A/B/C/D في الإعدادات' : 'Edit A/B/C/D Result Meanings'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'اسم القالب:' : 'Template Name:'}</label>
                <input
                  type="text"
                  value={activeTemplate.name}
                  onChange={(e) => handleUpdateActiveTemplate({ name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{isAr ? 'العنوان بالعربية:' : 'Header Title (AR):'}</label>
                  <input
                    type="text"
                    value={activeTemplate.headerTitleAr}
                    onChange={(e) => handleUpdateActiveTemplate({ headerTitleAr: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{isAr ? 'العنوان بالإنجليزية:' : 'Header Title (EN):'}</label>
                  <input
                    type="text"
                    value={activeTemplate.headerTitleEn}
                    onChange={(e) => handleUpdateActiveTemplate({ headerTitleEn: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 font-mono text-[11px]"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 font-bold text-slate-800">
                <span>{isAr ? 'رفع صورة خلفية/ترويسة مخصصة لاحقاً' : 'Upload Custom Form Background'}</span>
                <input type="file" accept="image/*" onChange={handleUploadTemplateBackground} className="hidden" />
              </label>
              {activeTemplate.customBackgroundUrl && (
                <button
                  type="button"
                  onClick={() => handleUpdateActiveTemplate({ customBackgroundUrl: undefined })}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold border border-rose-200"
                >
                  {isAr ? 'إزالة الخلفية المخصصة واستعادة الافتراضي' : 'Remove Custom Background'}
                </button>
              )}
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeTemplate.showBorders}
                  onChange={(e) => handleUpdateActiveTemplate({ showBorders: e.target.checked })}
                  className="accent-amber-600"
                />
                <span>{isAr ? 'إظهار حدود الجدول عند الطباعة' : 'Show Table Borders'}</span>
              </label>
            </div>

            {/* Field Ordering & Visibility */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="font-bold text-slate-800">{isAr ? 'ترتيب وإظهار حقول نموذج طلب الفحص:' : 'IR Form Field Ordering & Visibility:'}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[...activeTemplate.fields]
                  .sort((a, b) => a.order - b.order)
                  .map((field) => (
                    <div
                      key={field.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <label className="flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={field.visible}
                          onChange={(e) => {
                            const updated = activeTemplate.fields.map((f) =>
                              f.id === field.id ? { ...f, visible: e.target.checked } : f
                            );
                            handleUpdateActiveTemplate({ fields: updated });
                          }}
                          className="accent-amber-600"
                        />
                        <span>{isAr ? field.labelAr : field.labelEn}</span>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveTemplateField(field.id, -1)}
                          className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveTemplateField(field.id, 1)}
                          className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100"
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
      )}

      {/* =================================================================== */}
      {/* ADD NEW REVISION MODAL                                              */}
      {/* =================================================================== */}
      {isAddRevOpen && selectedIR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 no-print">
          <form
            onSubmit={handleSaveNewRevision}
            className="bg-white border border-slate-300 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-slate-900">
                {isAr
                  ? `إضافة مراجعة جديدة للطلب ${selectedIR.irReference} (Rev. ${selectedIR.currentRevisionNumber + 1})`
                  : `Add New Revision for ${selectedIR.irReference} (Rev. ${selectedIR.currentRevisionNumber + 1})`}
              </h3>
              <button type="button" onClick={() => setIsAddRevOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">{isAr ? 'تاريخ التقديم / الاستلام:' : 'Submission Date:'}</label>
                <input
                  type="date"
                  value={revDate}
                  onChange={(e) => setRevDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isAr ? 'نتيجة المراجعة الجديدة:' : 'Revision Result:'}</label>
                <select
                  value={revResultCode}
                  onChange={(e) => setRevResultCode(e.target.value as IRResultCode)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-bold"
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
              <label className="block font-bold mb-1">{isAr ? 'التغييرات والأعمال المنفذة في هذه المراجعة:' : 'Inspection Notes / Changes:'}</label>
              <textarea
                rows={3}
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
                required
                placeholder={isAr ? 'اشرح ما تم تلافيه أو تعديله في هذه النسخة...' : 'Describe rectifications made...'}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-bold mb-1">{isAr ? 'تعليقات وتوصيات المراجعة:' : 'Reviewer Comments:'}</label>
              <textarea
                rows={2}
                value={revComments}
                onChange={(e) => setRevComments(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 font-bold flex items-center gap-1.5">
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
                <button type="button" onClick={() => setIsAddRevOpen(false)} className="px-4 py-2 rounded-lg bg-slate-100 font-bold">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-[#0f2237] text-white font-bold">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-300 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between no-print">
              <div className="flex items-center gap-2 text-emerald-900 font-black text-xs">
                <Lock className="w-4 h-4" />
                <span>
                  {isAr
                    ? `نسخة مستند محفوظة تاريخياً — ${viewingSnapshot.irReference} (Rev. ${viewingSnapshot.revisionNumber})`
                    : `Frozen Issued Record — ${viewingSnapshot.irReference} (Rev. ${viewingSnapshot.revisionNumber})`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2237] text-white font-bold text-xs flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isAr ? 'طباعة النسخة المحفوظة' : 'Print Frozen Copy'}</span>
                </button>
                <button onClick={() => setViewingSnapshot(null)} className="p-1 rounded-lg hover:bg-emerald-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto bg-white">
              <div dangerouslySetInnerHTML={{ __html: viewingSnapshot.frozenHtml }} />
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
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-2 sm:p-5">
            <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between no-print">
                <div className="flex items-center gap-2 font-black text-sm text-slate-900">
                  <Eye className="w-4 h-4 text-amber-600" />
                  <span>{isAr ? `معاينة الطباعة الرسمية — ${form.irNo || printPreviewIr.irReference}` : `Official Print Preview — ${form.irNo || printPreviewIr.irReference}`}</span>
                </div>
                <button onClick={() => setPrintPreviewIr(null)} className="p-1.5 rounded-lg hover:bg-slate-200">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
                {/* Clean Paper Sheets */}
                <div className="flex-1 bg-slate-200/80 p-4 sm:p-6 overflow-y-auto space-y-6">
                  {/* Sheet 1: Exact Official IR Form */}
                  <div className="bg-white text-slate-900 max-w-[780px] mx-auto border-2 border-slate-800 shadow-xl print:shadow-none text-[11px]" dir="ltr">
                    <div className="grid grid-cols-3 border-b-2 border-slate-800 items-center px-4 py-2">
                      <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-8 w-auto object-contain" />
                      <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-11 w-auto object-contain mx-auto" />
                      <div className="flex items-center justify-end gap-2 font-black text-sm">
                        <span>GIS</span>
                        <span className="border-l border-slate-300 pl-2 italic">Savita CONSTRUCTION</span>
                      </div>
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

                  {/* Sheets 3+: 4-Photo A4 Pages */}
                  {printIncludePhotoPages && photoPages.map((pg, idx) => (
                    <div key={pg.id} className="bg-white text-slate-900 max-w-[780px] mx-auto p-6 border border-slate-300 shadow-xl print:shadow-none print:border-0 page-break-before" dir={printLang === 'ar' ? 'rtl' : 'ltr'}>
                      <div className="flex items-center justify-between border-b border-slate-300 pb-2 mb-4" dir="ltr">
                        <img src="/assets/aistudio/gem_official_logo.jpg" alt="GEM" className="h-10 w-auto" />
                        <div className="font-black text-xs text-center">{pg.pageTitle || `${printPreviewIr.irReference} — Photo Appendix (${idx + 1})`}</div>
                        <img src="/assets/aistudio/hill_ehaf_official_logo.jpg" alt="Hill / EHAF" className="h-7 w-auto" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        {pg.items.slice(0, 4).map((it) => (
                          <div key={it.id} className="border border-slate-300 rounded p-2 text-center">
                            <img src={it.url} alt={it.caption} className="w-full h-48 object-contain mx-auto" />
                            <div className="mt-2 font-bold text-xs text-slate-900">{it.caption}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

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
                <div className="w-full lg:w-72 bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-200 p-4 space-y-3 text-xs no-print">
                  <button
                    onClick={() => window.print()}
                    className="w-full py-2.5 rounded-xl bg-[#b47728] hover:bg-[#996521] text-white font-black text-sm flex items-center justify-center gap-2 shadow"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isAr ? 'بدء الطباعة الآن' : 'Print Document'}</span>
                  </button>

                  <button
                    onClick={() => exportIRFormToDocx(printPreviewIr, disciplines, resultMeanings, language, { includeCIR: printIncludeCirSheet, includePhotoAppendix: printIncludePhotoPages })}
                    className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-2 shadow"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isAr ? 'تصدير Word (.docx)' : 'Export Word (.docx)'}</span>
                  </button>

                  <label className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 cursor-pointer font-semibold">
                    <input type="checkbox" checked={printIncludeCirSheet} onChange={(e) => setPrintIncludeCirSheet(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'تضمين صفحة ملاحظات CIR' : 'Include CIR Comments Sheet'}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 cursor-pointer font-semibold">
                    <input type="checkbox" checked={printIncludePhotoPages} onChange={(e) => setPrintIncludePhotoPages(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'تضمين صفحات الصور (4/صفحة)' : 'Include Photo Appendix Pages'}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 cursor-pointer font-semibold">
                    <input type="checkbox" checked={printIncludeRevisionsTable} onChange={(e) => setPrintIncludeRevisionsTable(e.target.checked)} className="accent-amber-600" />
                    <span>{isAr ? 'تضمين جدول تاريخ المراجعات' : 'Include Revisions History Table'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
