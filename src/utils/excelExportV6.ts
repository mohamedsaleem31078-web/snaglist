import ExcelJS from 'exceljs';
import {
  Discipline,
  IRMaster,
  Observation,
  PlanningActivity,
  ProjectMetadata,
} from '../types';
import { getStatusLabel, resolveImageAsDataUrl } from './helpers';

function downloadWorkbook(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function dataUrlToBase64(dataUrl: string): { base64: string; ext: 'png' | 'jpeg' } | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  return { base64: match[2], ext };
}

function hexToArgb(hex?: string, fallback = 'FF0F2237'): string {
  if (!hex) return fallback;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) return `FF${clean.toUpperCase()}`;
  return fallback;
}

/**
 * 1. Observations Punch List Real .xlsx Export with Embedded Photos & Print Setup
 */
export async function exportObservationsXlsx(
  observations: Observation[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GEM Construction Management';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(isAr ? 'سجل الملاحظات' : 'Punch List', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 4 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  sheet.columns = [
    { key: 'idx', width: 6 },
    { key: 'serial', width: 14 },
    { key: 'discipline', width: 16 },
    { key: 'zone', width: 22 },
    { key: 'title', width: 28 },
    { key: 'desc', width: 42 },
    { key: 'status', width: 16 },
    { key: 'createdAt', width: 14 },
    { key: 'closedAt', width: 14 },
    { key: 'photo1', width: 24 },
    { key: 'photo2', width: 24 },
  ];

  // Title Banner
  sheet.mergeCells('A1:K1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = isAr
    ? `سجل حصر الملاحظات الميدانية — ${project?.projectNameAr || 'المتحف المصري الكبير'}`
    : `Site Observations Punch List — ${project?.projectNameEn || 'Grand Egyptian Museum'}`;
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 34;

  // Meta Banner
  sheet.mergeCells('A2:K2');
  const metaCell = sheet.getCell('A2');
  metaCell.value = isAr
    ? `اللوحة: ${project?.drawingNumber || ''} | إجمالي الملاحظات: ${observations.length} | مغلقة: ${observations.filter((o) => o.status === 'closed').length} | تاريخ التصدير: ${new Date().toLocaleDateString('ar-EG')}`
    : `Drawing: ${project?.drawingNumber || ''} | Total: ${observations.length} | Closed: ${observations.filter((o) => o.status === 'closed').length} | Exported: ${new Date().toLocaleDateString('en-US')}`;
  metaCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 22;

  sheet.getRow(3).height = 8;

  // Headers Row 4
  const headers = isAr
    ? ['#', 'الرقم التسلسلي', 'التخصص', 'الموقع', 'وصف الملاحظة', 'التفاصيل الفنية', 'الحالة', 'تاريخ الرصد', 'تاريخ الإغلاق', 'صورة 1', 'صورة 2']
    : ['#', 'Serial ID', 'Discipline', 'Location Zone', 'Observation Description', 'Technical Details', 'Status', 'Created', 'Closed', 'Photo 1', 'Photo 2'];

  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F172A' } },
      bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  for (let i = 0; i < observations.length; i++) {
    const obs = observations[i];
    const rowIdx = i + 5;
    const disc = discMap.get(obs.disciplineId);
    const statusInfo = getStatusLabel(obs.status);

    const row = sheet.getRow(rowIdx);
    row.values = [
      i + 1,
      obs.serialNumber,
      disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId,
      obs.locationZone,
      obs.title,
      obs.description || '',
      isAr ? statusInfo.textAr : statusInfo.textEn,
      obs.createdAt || '-',
      obs.closedAt || '-',
      '',
      '',
    ];

    const hasPhotos = (obs.photos?.length || 0) > 0;
    row.height = hasPhotos ? 88 : 30;

    row.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal: colNum === 5 || colNum === 6 ? (isAr ? 'right' : 'left') : 'center',
        vertical: 'middle',
        wrapText: true,
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: i % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    // Discipline Color Badge
    const discCell = row.getCell(3);
    discCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hexToArgb(disc?.color, 'FF0F2237') } };
    discCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };

    // Status Color Badge
    const statusArgb =
      obs.status === 'closed'
        ? 'FF059669'
        : obs.status === 'open'
        ? 'FFDC2626'
        : obs.status === 'verified'
        ? 'FF2563EB'
        : obs.status === 'reopened'
        ? 'FF9333EA'
        : 'FFD97706';
    const stCell = row.getCell(7);
    stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusArgb } };
    stCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };

    // Embed up to 2 photos directly into columns J (9) and K (10)
    const photos = (obs.photos || []).slice(0, 2);
    for (let pIdx = 0; pIdx < photos.length; pIdx++) {
      const p = photos[pIdx];
      const rawUrl = p.markedUpUrl || p.annotatedUrl || p.originalUrl;
      const dataUrl = await resolveImageAsDataUrl(rawUrl, 360);
      const parsed = dataUrlToBase64(dataUrl);
      if (parsed) {
        const imgId = workbook.addImage({
          base64: parsed.base64,
          extension: parsed.ext,
        });
        sheet.addImage(imgId, {
          tl: { col: 9 + pIdx + 0.08, row: rowIdx - 1 + 0.08 } as any,
          ext: { width: 130, height: 102 },
        });
      }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Punch-List-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 2. Master Schedule + Weekly Gantt Visual Sheet .xlsx Export (Part 6.3)
 */
export async function exportPlanningGanttXlsx(
  activities: PlanningActivity[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(isAr ? 'البرنامج الزمني' : 'Master Schedule', {
    views: [{ rightToLeft: isAr, state: 'frozen', xSplit: 7, ySplit: 4 }],
    pageSetup: { paperSize: 8 as unknown as ExcelJS.PaperSize, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, // A3 Landscape
  });

  // Compute min & max week spans
  const dates = activities.flatMap((a) => [new Date(a.plannedStartDate), new Date(a.plannedEndDate)]).filter((d) => !isNaN(d.getTime()));
  const minTime = dates.length ? Math.min(...dates.map((d) => d.getTime())) : Date.now();
  const maxTime = dates.length ? Math.max(...dates.map((d) => d.getTime())) : Date.now() + 90 * 86400000;

  const weekStarts: Date[] = [];
  let cursor = new Date(minTime);
  cursor.setDate(cursor.getDate() - cursor.getDay());
  const endBoundary = new Date(maxTime + 7 * 86400000);
  while (cursor <= endBoundary && weekStarts.length < 40) {
    weekStarts.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }

  const baseCols = [
    { key: 'code', width: 13 },
    { key: 'name', width: 38 },
    { key: 'disc', width: 14 },
    { key: 'start', width: 12 },
    { key: 'end', width: 12 },
    { key: 'dur', width: 10 },
    { key: 'prog', width: 12 },
  ];
  const weekCols = weekStarts.map((_, idx) => ({ key: `w${idx}`, width: 4.5 }));
  sheet.columns = [...baseCols, ...weekCols];

  sheet.mergeCells(1, 1, 1, baseCols.length + weekCols.length);
  const tCell = sheet.getCell(1, 1);
  tCell.value = isAr
    ? `البرنامج الزمني التنفيذي (مخطط جانت الأسبوعي) — ${project?.projectNameAr || 'المتحف المصري الكبير'}`
    : `Master Construction Schedule & Weekly Gantt — ${project?.projectNameEn || 'Grand Egyptian Museum'}`;
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 30;

  // Row 3: Months / Week Labels
  const hRow = sheet.getRow(4);
  hRow.values = [
    isAr ? 'الكود' : 'Code',
    isAr ? 'اسم النشاط' : 'Activity Name',
    isAr ? 'التخصص' : 'Discipline',
    isAr ? 'البداية' : 'Start',
    isAr ? 'النهاية' : 'Finish',
    isAr ? 'المدة (يوم)' : 'Days',
    isAr ? 'الإنجاز %' : 'Progress %',
    ...weekStarts.map((d) => `${d.getDate()}/${d.getMonth() + 1}`),
  ];
  hRow.height = 24;
  hRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  activities.forEach((act, idx) => {
    const rIdx = idx + 5;
    const disc = discMap.get(act.disciplineId);
    const sDate = new Date(act.plannedStartDate);
    const eDate = new Date(act.plannedEndDate);
    const durDays = Math.max(1, Math.round((eDate.getTime() - sDate.getTime()) / 86400000));

    const row = sheet.getRow(rIdx);
    row.values = [
      act.code,
      isAr ? act.nameAr : act.nameEn,
      disc ? (isAr ? disc.nameAr : disc.nameEn) : act.disciplineId,
      act.plannedStartDate,
      act.plannedEndDate,
      durDays,
      act.actualProgress / 100,
    ];
    row.height = act.type === 'Summary' ? 24 : 20;

    row.getCell(7).numFmt = '0%';

    for (let c = 1; c <= baseCols.length; c++) {
      const cell = row.getCell(c);
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: act.type === 'Summary',
        color: { argb: 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: act.type === 'Summary' ? 'FFE2E8F0' : idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
      };
      cell.alignment = { horizontal: c === 2 ? (isAr ? 'right' : 'left') : 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    }

    // Visual Gantt Weekly Bars
    weekStarts.forEach((wkStart, wIdx) => {
      const wkEnd = new Date(wkStart.getTime() + 7 * 86400000);
      const overlaps = sDate <= wkEnd && eDate >= wkStart;
      const gCell = row.getCell(baseCols.length + 1 + wIdx);
      gCell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
      if (overlaps) {
        const barArgb =
          act.actualProgress >= 100
            ? 'FF059669'
            : act.status === 'delayed'
            ? 'FFDC2626'
            : act.actualProgress > 0
            ? 'FF2563EB'
            : 'FF94A3B8';
        gCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: barArgb } };
      }
    });
  });

  // Summary average formula row
  const sumRowIdx = activities.length + 5;
  const sumRow = sheet.getRow(sumRowIdx);
  sumRow.getCell(2).value = isAr ? 'متوسط الإنجاز الكلي للبرنامج' : 'Overall Average Progress';
  sumRow.getCell(2).font = { bold: true };
  if (activities.length > 0) {
    sumRow.getCell(7).value = { formula: `AVERAGE(G5:G${sumRowIdx - 1})` };
    sumRow.getCell(7).numFmt = '0.0%';
    sumRow.getCell(7).font = { bold: true, color: { argb: 'FF0F2237' } };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Master-Schedule-Gantt-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 3. Inspection Requests (IR Register + Full Revision History) Real .xlsx Export
 */
export async function exportIRRegisterXlsx(
  irMasters: IRMaster[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const workbook = new ExcelJS.Workbook();

  // Sheet 1: Unique Master IR Register (no duplicate stats!)
  const s1 = workbook.addWorksheet(isAr ? 'سجل طلبات الفحص' : 'IR Master Register', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 3 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  s1.columns = [
    { width: 6 },
    { width: 16 },
    { width: 16 },
    { width: 32 },
    { width: 22 },
    { width: 12 },
    { width: 14 },
    { width: 12 },
    { width: 22 },
    { width: 34 },
  ];

  s1.mergeCells('A1:J1');
  const h1 = s1.getCell('A1');
  h1.value = isAr
    ? `سجل طلبات الفحص المعتمد (IR Register) — ${project?.projectNameAr || 'المتحف المصري الكبير'}`
    : `Official Inspection Request Register — ${project?.projectNameEn || 'Grand Egyptian Museum'}`;
  h1.font = { size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  h1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  h1.alignment = { horizontal: 'center', vertical: 'middle' };
  s1.getRow(1).height = 30;

  const rHeader = s1.getRow(3);
  rHeader.values = isAr
    ? ['#', 'المرجع IR', 'التخصص', 'بند العمل', 'الموقع', 'آخر مراجعة', 'تاريخ الاستلام', 'النتيجة', 'الحالة الحالية', 'ملاحظات آخر مراجعة']
    : ['#', 'IR Reference', 'Discipline', 'Work Title', 'Location', 'Revision', 'Received', 'Result', 'Current Status', 'Latest Comments'];
  rHeader.height = 24;
  rHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  irMasters.forEach((ir, idx) => {
    const disc = discMap.get(ir.disciplineId);
    const latestRev = ir.revisions[ir.revisions.length - 1];
    const row = s1.getRow(idx + 4);
    row.values = [
      idx + 1,
      ir.irReference,
      disc ? (isAr ? disc.nameAr : disc.nameEn) : ir.disciplineId,
      ir.workTitle,
      ir.locationZone,
      `Rev ${ir.currentRevisionNumber}`,
      ir.receivedDate,
      ir.latestResultCode,
      ir.latestStatus,
      latestRev?.reviewerComments || latestRev?.notes || '-',
    ];
    row.height = 24;
    row.eachCell((c) => {
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  // Sheet 2: Full Revision Audit History (Every Rev 0, Rev 1, Rev 2 preserved)
  const s2 = workbook.addWorksheet(isAr ? 'تاريخ المراجعات' : 'Revision History', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 2 }],
  });
  s2.columns = [
    { width: 16 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 12 },
    { width: 22 },
    { width: 38 },
  ];
  const h2 = s2.getRow(1);
  h2.values = isAr
    ? ['المرجع IR', 'رقم المراجعة', 'تاريخ التقديم', 'تاريخ الفحص', 'النتيجة', 'المفتش', 'الملاحظات والتعليقات']
    : ['IR Ref', 'Revision', 'Submitted', 'Reviewed', 'Result', 'Inspector', 'Notes & Comments'];
  h2.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  });

  let revRow = 2;
  irMasters.forEach((ir) => {
    ir.revisions.forEach((rev) => {
      s2.getRow(revRow++).values = [
        ir.irReference,
        `Rev ${rev.revisionNumber}`,
        rev.submittedDate,
        rev.reviewedDate || '-',
        rev.resultCode,
        rev.inspectorName,
        `${rev.notes}${rev.reviewerComments ? ` | ${rev.reviewerComments}` : ''}`,
      ];
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-IR-Register-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
