import ExcelJS from 'exceljs';
import type {
  Discipline,
  Observation,
  ObservationPriority,
  ObservationStatus,
} from '../types';
import { createClientOperationId, createUuid, migrateObservationState } from '../domain/domainState';
import { generateNextSerial } from './helpers';

export type ImportFieldKey =
  | 'ignore'
  | 'serialNumber'
  | 'discipline'
  | 'subDiscipline'
  | 'title'
  | 'description'
  | 'locationZone'
  | 'contractor'
  | 'status'
  | 'priority'
  | 'dueDate'
  | 'createdAt';

export interface ParsedSpreadsheetData {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
}

export type ColumnMapping = Record<string, ImportFieldKey>;

export interface BuiltImportPreview {
  validObservations: Observation[];
  duplicateSerials: string[];
  skippedRowsCount: number;
}

const HEADER_ALIASES: Array<{ field: ImportFieldKey; patterns: RegExp[] }> = [
  { field: 'serialNumber', patterns: [/^(id|serial|serial_?number|code|ref|الرقم|الكود|السيريال|رقم الملاحظة)$/i] },
  { field: 'discipline', patterns: [/^(discipline|trade|section|البند|التخصص|القسم)$/i] },
  { field: 'subDiscipline', patterns: [/^(sub_?discipline|sub_?trade|item|النوع|البند الفرعي|نوع البند)$/i] },
  { field: 'title', patterns: [/^(title|subject|snag|observation|summary|العنوان|الملاحظة|وصف مختصر)$/i] },
  { field: 'description', patterns: [/^(description|details|remarks|notes|التفاصيل|الوصف|الوصف الفني|الشرح)$/i] },
  { field: 'locationZone', patterns: [/^(location|zone|area|sector|الموقع|المنطقة|القطاع)$/i] },
  { field: 'contractor', patterns: [/^(contractor|company|responsible|المقاول|الشركة|المسؤول)$/i] },
  { field: 'status', patterns: [/^(status|state|الحالة)$/i] },
  { field: 'priority', patterns: [/^(priority|urgency|severity|الأولوية|الأهمية)$/i] },
  { field: 'dueDate', patterns: [/^(due_?date|deadline|sla|تاريخ الاستحقاق|الموعد النهائي)$/i] },
  { field: 'createdAt', patterns: [/^(created_?at|date|observed|التاريخ|تاريخ الرصد)$/i] },
];

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const usedFields = new Set<ImportFieldKey>();

  for (const header of headers) {
    const clean = header.trim();
    let matched: ImportFieldKey = 'ignore';
    for (const rule of HEADER_ALIASES) {
      if (usedFields.has(rule.field)) continue;
      if (rule.patterns.some((p) => p.test(clean))) {
        matched = rule.field;
        usedFields.add(rule.field);
        break;
      }
    }
    if (matched === 'ignore') {
      const lower = clean.toLowerCase();
      if (!usedFields.has('title') && (lower.includes('title') || lower.includes('عنوان') || lower.includes('ملاحظ'))) {
        matched = 'title';
        usedFields.add('title');
      } else if (!usedFields.has('description') && (lower.includes('desc') || lower.includes('تفصيل') || lower.includes('وصف'))) {
        matched = 'description';
        usedFields.add('description');
      } else if (!usedFields.has('locationZone') && (lower.includes('loc') || lower.includes('zone') || lower.includes('موقع') || lower.includes('منطق'))) {
        matched = 'locationZone';
        usedFields.add('locationZone');
      }
    }
    mapping[header] = matched;
  }
  return mapping;
}

export function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rawRows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\n' || (ch === '\r' && next === '\n')) && !inQuotes) {
      if (ch === '\r') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rawRows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rawRows.push(row);
  }

  if (rawRows.length === 0) return { headers: [], rows: [] };
  const headers = rawRows[0].map((h, idx) => h || `Col_${idx + 1}`);
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < rawRows.length; r++) {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = rawRows[r][idx] || '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheetData> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    const parsed = parseCsvText(text);
    return { ...parsed, fileName: file.name };
  }

  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { headers: [], rows: [], fileName: file.name };

  const headers: string[] = [];
  const headerRow = sheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.text || cell.value || `Col_${colNumber}`).trim();
  });

  const cleanHeaders = headers.filter(Boolean);
  if (cleanHeaders.length === 0) return { headers: [], rows: [], fileName: file.name };

  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((hdr, idx) => {
      if (!hdr) return;
      const cell = row.getCell(idx + 1);
      const val = cell?.text ?? (cell?.value !== null && cell?.value !== undefined ? String(cell.value) : '');
      const trimmed = String(val).trim();
      if (trimmed) hasValue = true;
      obj[hdr] = trimmed;
    });
    if (hasValue) rows.push(obj);
  });

  return { headers: cleanHeaders, rows, fileName: file.name };
}

function normalizeStatus(raw: string): ObservationStatus {
  const t = raw.toLowerCase().trim();
  if (t.includes('clos') || t.includes('مغلق') || t.includes('تم الإغلاق')) return 'closed';
  if (t.includes('verif') || t.includes('تحقق') || t.includes('معتمد')) return 'verified';
  if (t.includes('prog') || t.includes('تنفيذ') || t.includes('معالج')) return 'in_progress';
  if (t.includes('reopen') || t.includes('إعادة') || t.includes('اعادة')) return 'reopened';
  if (t.includes('disput') || t.includes('متنازع')) return 'disputed';
  return 'open';
}

function normalizePriority(raw: string): ObservationPriority {
  const t = raw.toLowerCase().trim();
  if (t.includes('crit') || t.includes('حرج') || t.includes('طارئ')) return 'critical';
  if (t.includes('high') || t.includes('عالي') || t.includes('عاجل')) return 'high';
  if (t.includes('low') || t.includes('منخفض') || t.includes('بسيط')) return 'low';
  return 'medium';
}

function resolveDiscipline(raw: string, disciplines: Discipline[]): Discipline {
  const t = raw.toLowerCase().trim();
  if (!t) return disciplines[0];
  const hit = disciplines.find(
    (d) =>
      d.id.toLowerCase() === t ||
      d.code.toLowerCase() === t ||
      d.nameAr.toLowerCase().includes(t) ||
      d.nameEn.toLowerCase().includes(t)
  );
  return hit || disciplines[0];
}

export function buildObservationsFromImport(params: {
  rows: Record<string, string>[];
  mapping: ColumnMapping;
  disciplines: Discipline[];
  existingObservations: Observation[];
  inspectorName?: string;
}): BuiltImportPreview {
  const { rows, mapping, disciplines, existingObservations, inspectorName } = params;
  const reverseMap = new Map<ImportFieldKey, string>();
  Object.entries(mapping).forEach(([col, field]) => {
    if (field !== 'ignore' && !reverseMap.has(field)) {
      reverseMap.set(field, col);
    }
  });

  const existingSerials = new Set(existingObservations.map((o) => o.serialNumber.toUpperCase()));
  const duplicateSerials: string[] = [];
  const validObservations: Observation[] = [];
  let skippedRowsCount = 0;

  const tempAllObs = [...existingObservations];
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  for (const row of rows) {
    const getVal = (f: ImportFieldKey): string => {
      const col = reverseMap.get(f);
      return col ? (row[col] || '').trim() : '';
    };

    const rawTitle = getVal('title');
    const rawDesc = getVal('description');
    if (!rawTitle && !rawDesc) {
      skippedRowsCount += 1;
      continue;
    }

    const disc = resolveDiscipline(getVal('discipline'), disciplines);
    let serial = getVal('serialNumber').toUpperCase();
    if (serial && existingSerials.has(serial)) {
      duplicateSerials.push(serial);
    }
    if (!serial) {
      serial = generateNextSerial(disc.code, tempAllObs);
    }
    existingSerials.add(serial);

    const status = normalizeStatus(getVal('status'));
    const priority = normalizePriority(getVal('priority'));
    const createdAtRaw = getVal('createdAt');
    const createdAt = /^\d{4}-\d{2}-\d{2}/.test(createdAtRaw) ? createdAtRaw.slice(0, 10) : todayStr;
    const dueDateRaw = getVal('dueDate');
    const dueDate = /^\d{4}-\d{2}-\d{2}/.test(dueDateRaw) ? dueDateRaw.slice(0, 10) : undefined;

    const obs = migrateObservationState({
      id: `obs-imp-${createUuid().slice(0, 12)}`,
      serialNumber: serial,
      disciplineId: disc.id,
      subDiscipline: getVal('subDiscipline') || undefined,
      targetModule: 'snaglist',
      title: (rawTitle || rawDesc).slice(0, 140),
      description: rawDesc || rawTitle,
      locationZone: getVal('locationZone') || 'Piazza',
      contractor: getVal('contractor') || undefined,
      pin: {
        x: Number((35 + (validObservations.length % 12) * 3.5).toFixed(1)),
        y: Number((35 + Math.floor(validObservations.length / 12) * 4.5).toFixed(1)),
      },
      status,
      priority,
      dueDate,
      photos: [],
      createdAt,
      updatedAt: nowIso,
      inspectorName: inspectorName || 'Bulk Import',
      sourceDevice: 'desktop_pc',
      syncStatus: 'pending_sync',
      revision: 1,
      baseRevision: 0,
      clientOperationId: createClientOperationId('gem-import'),
    });

    validObservations.push(obs);
    tempAllObs.push(obs);
  }

  return { validObservations, duplicateSerials, skippedRowsCount };
}
