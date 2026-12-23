import JSZip from 'jszip';
import type {
  CIRCommentSheetData,
  IRActionCodeLong,
  IRDisciplineCell,
  IRMaster,
  IRResultCode,
  IRRevision,
  IRStatus,
  OfficialIRFormData,
} from '../types';
import { authorizedFetch } from '../lib/apiClient';

export interface ParsedWordIrBundle {
  irMaster: IRMaster;
  extractedSummary: string;
}

const VALID_DISCIPLINES: IRDisciplineCell[] = ['Arch', 'Elec', 'L.C', 'Plum.', 'HVAC', 'Mech', 'Fire Fighting'];

function extractParagraphText(pEl: Element): string {
  const texts = Array.from(pEl.getElementsByTagName('*'))
    .filter((el) => el.localName === 't' || el.localName === 'br' || el.localName === 'tab')
    .map((el) => {
      if (el.localName === 'br') return '\n';
      if (el.localName === 'tab') return ' ';
      return el.textContent || '';
    });
  return texts.join('').replace(/\s+/g, ' ').trim();
}

function normalizeDateToIso(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${month}-${day}`;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function detectDisciplineCell(text: string): { cell: IRDisciplineCell; disciplineId: string } {
  const low = text.toLowerCase();
  if (/(?:☑|☒|✓|✔|\[x\])\s*elec|\belectrical\b|\bإنارة\b|\bكهرب/i.test(low)) {
    return { cell: 'Elec', disciplineId: 'elec' };
  }
  if (/(?:☑|☒|✓|✔|\[x\])\s*l\.?c\b|\blow current\b|\bcctv\b/i.test(low)) {
    return { cell: 'L.C', disciplineId: 'elec' };
  }
  if (/(?:☑|☒|✓|✔|\[x\])\s*plum|\bplumbing\b|\bصحي\b|\bسباك/i.test(low)) {
    return { cell: 'Plum.', disciplineId: 'mep' };
  }
  if (/(?:☑|☒|✓|✔|\[x\])\s*hvac|\bتكييف/i.test(low)) {
    return { cell: 'HVAC', disciplineId: 'mep' };
  }
  if (/(?:☑|☒|✓|✔|\[x\])\s*fire|\bfire fighting\b|\bحريق/i.test(low)) {
    return { cell: 'Fire Fighting', disciplineId: 'mep' };
  }
  if (/(?:☑|☒|✓|✔|\[x\])\s*mech|\bmechanical\b|\bميكانيك|\bري\b/i.test(low)) {
    return { cell: 'Mech', disciplineId: 'mep' };
  }
  if (/landscape|لاندسكيب|زراع|نخيل|irrigation/i.test(low)) {
    return { cell: 'Arch', disciplineId: 'land' };
  }
  if (/steel|struct|خرسان|حديد|معدن|مدني|civil/i.test(low)) {
    return { cell: 'Arch', disciplineId: 'struct' };
  }
  return { cell: 'Arch', disciplineId: 'arch' };
}

function detectActionCode(text: string): IRActionCodeLong | undefined {
  const explicit = text.match(/(?:action\s*code|result\s*code|status\s*code|code)\s*[:\-]?\s*([A-E])\b/i);
  if (explicit && ['A', 'B', 'C', 'D', 'E'].includes(explicit[1].toUpperCase())) {
    return explicit[1].toUpperCase() as IRActionCodeLong;
  }
  const checked = text.match(/(?:☑|☒|✓|✔|\[x\])\s*([A-E])\s*[-–]/i);
  if (checked) return checked[1].toUpperCase() as IRActionCodeLong;
  if (/\bcode\s*c\b|\brev(?:ise)?\s*(?:&|and)?\s*resubmit/i.test(text)) return 'C';
  if (/\bcode\s*b\b|\bproceed with comments/i.test(text)) return 'B';
  if (/\bcode\s*a\b|\bapproved\b|\bproceed\b/i.test(text)) return 'A';
  if (/\bcode\s*d\b|\brejected\b/i.test(text)) return 'D';
  return undefined;
}

function mapActionToResultStatus(code?: IRActionCodeLong): { resultCode: IRResultCode; status: IRStatus } {
  if (code === 'A') return { resultCode: 'A', status: 'approved' };
  if (code === 'B') return { resultCode: 'B', status: 'approved_with_comments' };
  if (code === 'C') return { resultCode: 'C', status: 'revise_resubmit' };
  if (code === 'D') return { resultCode: 'D', status: 'rejected' };
  return { resultCode: 'Pending', status: 'pending' };
}

export async function parseWordDocumentToIR(
  file: File,
  fallbackEngineer = 'Consultant Engineer (EHAF)'
): Promise<ParsedWordIrBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('INVALID_DOCX');
  }

  const xmlText = await docFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');

  const allParagraphs: string[] = [];
  const tableKeyValues: Record<string, string> = {};
  const tableRowsText: string[] = [];

  // Extract header & main XML paragraphs
  const pNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
  for (const p of pNodes) {
    const txt = extractParagraphText(p);
    if (txt) allParagraphs.push(txt);
  }

  // Extract structured cells from Word tables (<w:tr> -> <w:tc>)
  const trNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'tr');
  for (const tr of trNodes) {
    const tcNodes = Array.from(tr.children).filter((el) => el.localName === 'tc');
    const cells = tcNodes.map((tc) => {
      const ps = Array.from(tc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
      return ps.map(extractParagraphText).filter(Boolean).join(' ').trim();
    });
    const nonEmpty = cells.filter(Boolean);
    if (nonEmpty.length > 0) {
      tableRowsText.push(nonEmpty.join(' | '));
    }
    for (let i = 0; i < cells.length - 1; i++) {
      const key = cells[i].replace(/[:\-]+$/, '').trim().toLowerCase();
      const val = cells[i + 1]?.trim();
      if (key && val && key.length < 48) {
        tableKeyValues[key] = val;
      }
      // Also split inline "Key: Value" inside single cell
      const inlineMatch = cells[i].match(/^([^:]{2,36}):\s*(.+)$/);
      if (inlineMatch) {
        tableKeyValues[inlineMatch[1].trim().toLowerCase()] = inlineMatch[2].trim();
      }
    }
  }

  // Also scan word/header*.xml if present
  const headerNames = Object.keys(zip.files).filter((n) => /^word\/header\d*\.xml$/i.test(n));
  const headerLines: string[] = [];
  for (const hn of headerNames) {
    const hXml = await zip.file(hn)?.async('string');
    if (hXml) {
      const hDoc = parser.parseFromString(hXml, 'application/xml');
      const hPs = Array.from(hDoc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
      for (const p of hPs) {
        const t = extractParagraphText(p);
        if (t) headerLines.push(t);
      }
    }
  }

  const combinedText = [...headerLines, ...allParagraphs].join('\n');

  const pickKV = (patterns: RegExp[]): string => {
    for (const [k, v] of Object.entries(tableKeyValues)) {
      if (patterns.some((rx) => rx.test(k)) && v) return v;
    }
    for (const line of [...headerLines, ...allParagraphs]) {
      for (const rx of patterns) {
        const m = line.match(new RegExp(`${rx.source}\\s*[:\\-]?\\s*(.+)$`, 'i'));
        if (m && m[1]?.trim()) return m[1].trim();
      }
    }
    return '';
  };

  let irRef =
    pickKV([/^ir\s*no\.?$/, /^ir\s*ref(?:erence)?$/, /^رقم\s*(?:الطلب|الفحص)/, /^request\s*no/]) ||
    (combinedText.match(/\b(?:GEM[-\s\dA-Z/]*IR[-\s\dA-Z/]*|IR[-\s\dA-Z/]{2,24}|CIR[-\s\dA-Z/]{2,20})\b/i)?.[0] || '').trim() ||
    file.name.replace(/\.docx$/i, '').slice(0, 28);

  const rawRev = pickKV([/^rev(?:ision)?\.?\s*(?:no)?$/, /^إصدار/, /^مراجعة/]) || (combinedText.match(/rev(?:ision)?\.?\s*[:#]?\s*(\d+)/i)?.[1] || '0');
  const revNum = Math.max(0, parseInt(rawRev.replace(/\D/g, ''), 10) || 0);

  const rawDate = pickKV([/^date$/, /^submitted\s*date$/, /^التاريخ/]) || (combinedText.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b/)?.[1] || '');
  const isoDate = normalizeDateToIso(rawDate);

  const fromParty = pickKV([/^from$/, /^contractor$/, /^من$/, /^المقاول/]) || 'SAVITA CONSTRUCTION';
  const toParty = pickKV([/^to$/, /^consultant$/, /^إلى$/]) || 'PMC / EHAF';
  const ccParty = pickKV([/^c\.?c\.?$/, /^نسخة/]) || 'SCA';
  const projectNo = pickKV([/^project\s*no\.?$/, /^project\s*code$/, /^رقم\s*المشروع/]) || 'PLZ.01';
  const attachedSummary = pickKV([/^attach(?:ed|ments)?$/, /^المرفقات/]) || '1 X A4';

  const subject =
    pickKV([/^subject$/, /^work\s*(?:title|item)$/, /^الموضوع$/, /^بيان\s*الأعمال/]) ||
    allParagraphs.find((p) => p.length > 10 && p.length < 130 && !/inspection request|opening ceremony|project no/i.test(p)) ||
    file.name.replace(/\.docx$/i, '');

  const locationZone =
    pickKV([/^location(?:\s*zone)?$/, /^zone$/, /^sector$/, /^الموقع$/, /^المنطقة/]) ||
    (combinedText.match(/\b(Piazza|Atrium|Recreation Garden|Sculpture Garden|Ticketing[^,\n]*|Parking|Perimeter)\b/i)?.[1] || 'Piazza');

  const description =
    pickKV([/^description$/, /^scope$/, /^التفاصيل$/, /^الوصف/]) ||
    allParagraphs.filter((p) => p.length > 18).slice(0, 4).join('\n');

  const commentLines = allParagraphs
    .filter((p) => /^(?:[\d•\-*]+\s*)?(?:comment|remark|ملاحظ|يلزم|يرجى|عدم|يراعى)/i.test(p) || /ملاحظات/i.test(p))
    .map((p) => p.replace(/^[•\-*\d.)\s]+/, '').trim())
    .filter((p) => p.length > 5 && !/^الملاحظات التالية/.test(p))
    .slice(0, 10);

  const detectedDisc = detectDisciplineCell(`${pickKV([/^discipline$/, /^التخصص/])} ${combinedText}`);
  let actionCode = detectActionCode(combinedText);

  let aiEnriched: Partial<{
    irNo: string;
    revisionNo: string;
    dateStr: string;
    projectNo: string;
    fromParty: string;
    toParty: string;
    ccParty: string;
    disciplineCell: string;
    subject: string;
    description: string;
    locationZone: string;
    actionCode: string;
    comments: string[];
  }> | null = null;

  // Optional online AI structural enrichment for non-standard Word layouts
  if (typeof navigator !== 'undefined' && navigator.onLine && combinedText.trim().length > 20) {
    try {
      const resp = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ir_parse',
          text: `${combinedText.slice(0, 4000)}\n\nTABLES:\n${tableRowsText.slice(0, 2500)}`,
          context: { filename: file.name },
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawJson = String(data?.result || '').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        if (rawJson.startsWith('{')) {
          aiEnriched = JSON.parse(rawJson);
        }
      }
    } catch {
      // Offline or fallback: keep deterministic XML extraction
    }
  }

  const finalIrNo = String(aiEnriched?.irNo || irRef).trim();
  const finalRevNum = aiEnriched?.revisionNo !== undefined ? Math.max(0, parseInt(String(aiEnriched.revisionNo), 10) || revNum) : revNum;
  const finalDate = aiEnriched?.dateStr ? normalizeDateToIso(String(aiEnriched.dateStr)) : isoDate;
  const finalSubject = String(aiEnriched?.subject || subject).trim();
  const finalDesc = String(aiEnriched?.description || description || finalSubject).trim();
  const finalZone = String(aiEnriched?.locationZone || locationZone).trim();
  const finalDiscCell: IRDisciplineCell = VALID_DISCIPLINES.includes(aiEnriched?.disciplineCell as IRDisciplineCell)
    ? (aiEnriched?.disciplineCell as IRDisciplineCell)
    : detectedDisc.cell;
  const finalDiscId =
    finalDiscCell === 'Elec' || finalDiscCell === 'L.C'
      ? 'elec'
      : ['Plum.', 'HVAC', 'Mech', 'Fire Fighting'].includes(finalDiscCell)
      ? 'mep'
      : detectedDisc.disciplineId;

  const aiAction = String(aiEnriched?.actionCode || '').trim().toUpperCase();
  if (!actionCode && ['A', 'B', 'C', 'D', 'E'].includes(aiAction)) {
    actionCode = aiAction as IRActionCodeLong;
  }

  const finalComments =
    Array.isArray(aiEnriched?.comments) && aiEnriched!.comments!.length > 0
      ? aiEnriched!.comments!.map(String).filter(Boolean)
      : commentLines.length > 0
      ? commentLines
      : [finalDesc || finalSubject];

  const { resultCode, status } = mapActionToResultStatus(actionCode);
  const nowIso = new Date().toISOString();
  const irId = `ir-word-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const officialForm: OfficialIRFormData = {
    headerBannerTitle: 'Opening Ceremony Damages Repair',
    formTitle: 'Inspection Request Form (IR)',
    projectNo: String(aiEnriched?.projectNo || projectNo),
    irNo: finalIrNo,
    revisionNo: String(finalRevNum),
    fromParty: String(aiEnriched?.fromParty || fromParty),
    dateStr: finalDate,
    toParty: String(aiEnriched?.toParty || toParty),
    attachedSummary,
    ccParty: String(aiEnriched?.ccParty || ccParty),
    disciplineCell: finalDiscCell,
    subject: finalSubject,
    description: finalDesc,
    clientComments: '',
    clientName: '',
    clientSignature: '',
    clientDate: '',
    pmcComments: finalComments.join('\n'),
    pmcName: fallbackEngineer,
    pmcSignature: '',
    pmcDate: resultCode !== 'Pending' ? finalDate : '',
    isPmcChecked: true,
    isDtChecked: false,
    actionCode,
    dateReceived: finalDate,
    dateReturned: resultCode !== 'Pending' ? finalDate : '',
  };

  const cirSheet: CIRCommentSheetData = {
    cirNumber: finalIrNo,
    location: finalZone,
    date: finalDate,
    actionCode: actionCode || 'C',
    subjectAr: finalSubject,
    commentsHeadingAr: 'الملاحظات التالية :',
    comments: finalComments,
    signatureName: fallbackEngineer,
    signatureDate: finalDate,
  };

  const rev0: IRRevision = {
    id: `${irId}-r${finalRevNum}`,
    masterIrId: irId,
    revisionNumber: finalRevNum,
    submittedDate: finalDate,
    receivedDate: finalDate,
    reviewedDate: resultCode !== 'Pending' ? finalDate : undefined,
    inspectorName: fallbackEngineer,
    contractorRep: officialForm.fromParty || fromParty || 'Main Contractor',
    resultCode,
    status,
    notes: finalDesc,
    reviewerComments: finalComments.join(' | '),
    linkedObservationIds: [],
    linkedPhotoIds: [],
    attachments: [],
    officialForm,
    cirSheet,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const irMaster: IRMaster = {
    id: irId,
    irReference: finalIrNo,
    disciplineId: finalDiscId,
    templateId: 'tpl-gem-standard',
    workTitle: finalSubject,
    description: finalDesc,
    locationZone: finalZone,
    drawingRef: officialForm.projectNo || 'GEM-PLZ-ARC-DWG',
    receivedDate: finalDate,
    currentRevisionNumber: finalRevNum,
    latestResultCode: resultCode,
    latestStatus: status,
    revisions: [rev0],
    officialForm,
    cirSheet,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    irMaster,
    extractedSummary: `${finalIrNo} (${finalDiscCell}) — ${finalSubject}`,
  };
}
