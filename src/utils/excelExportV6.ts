import ExcelJS from 'exceljs';
import {
  CustomTableColumn,
  Discipline,
  IRMaster,
  Observation,
  PlanningActivity,
  ProjectMetadata,
} from '../types';
import { getStatusLabel, resolveImageAsDataUrl, selectObservationPhotosForPrint } from './helpers';
import { filterObservations, partitionObservations, type ObservationGroupBy } from './observationFilters';
import { isObservationOverdue } from './slaTracker';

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

function blendHexWithWhite(hex?: string, ratio = 0.12): string {
  if (!hex) return 'FFF8FAFC';
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 'FFF8FAFC';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return 'FFF8FAFC';
  const mix = (ch: number) =>
    Math.min(255, Math.max(0, Math.round(ch * ratio + 255 * (1 - ratio))))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `FF${mix(r)}${mix(g)}${mix(b)}`;
}

/**
 * 1. Observations Punch List Real .xlsx Export with Embedded Photos & Print Setup
 */
export async function exportObservationsXlsx(
  observations: Observation[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar',
  options?: {
    colorCodedRows?: boolean;
    photoMode?: 'first' | 'all';
    groupBy?: ObservationGroupBy;
    onlyOverdue?: boolean;
    customColumns?: CustomTableColumn[];
    columnLabelOverrides?: Record<string, string>;
  }
): Promise<void> {
  const isAr = language === 'ar';
  const customCols = (options?.customColumns || []).filter((c) => c.visible !== false);
  const labelOverrides = options?.columnLabelOverrides || {};
  const useColorCoding = Boolean(options?.colorCodedRows);
  const photoMode: 'first' | 'all' = options?.photoMode || 'first';
  const groupBy: ObservationGroupBy = options?.groupBy || 'none';
  const onlyOverdue = Boolean(options?.onlyOverdue);
  const filteredObservations = onlyOverdue
    ? filterObservations(observations, { onlyOverdue: true })
    : observations;
  const partitions = partitionObservations(filteredObservations, groupBy, disciplines, language).filter(
    (g) => g.items.length > 0
  );
  const groupHeaderRowsCount = groupBy !== 'none' ? partitions.length : 0;

  const photoColCount =
    photoMode === 'first'
      ? 1
      : Math.min(6, Math.max(2, ...filteredObservations.map((o) => o.photos?.length || 0)));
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

  const photoColumns = Array.from({ length: photoColCount }, (_, idx) => ({
    key: `photo${idx + 1}`,
    width: 20,
  }));

  const extraCols = customCols.map((c) => ({ key: `cf_${c.id}`, width: 18 }));

  sheet.columns = [
    { key: 'idx', width: 6 },
    { key: 'serial', width: 14 },
    { key: 'discipline', width: 16 },
    { key: 'subDiscipline', width: 16 },
    { key: 'zone', width: 20 },
    { key: 'title', width: 26 },
    { key: 'desc', width: 36 },
    ...photoColumns,
    { key: 'status', width: 16 },
    { key: 'createdAt', width: 14 },
    { key: 'closedAt', width: 14 },
    ...extraCols,
  ];

  const totalCols = 10 + photoColCount + customCols.length;
  const statusColNum = 8 + photoColCount;
  const statusColLetter = sheet.getColumn(statusColNum).letter;
  const lastColLetter = sheet.getColumn(totalCols).letter;

  // Title Banner
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = isAr
    ? `سجل حصر الملاحظات الميدانية — ${project?.projectNameAr || 'المتحف المصري الكبير'}`
    : `Site Observations Punch List — ${project?.projectNameEn || 'Grand Egyptian Museum'}`;
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 34;

  // Meta Banner
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const metaCell = sheet.getCell('A2');
  metaCell.value = isAr
    ? `اللوحة: ${project?.drawingNumber || ''} | إجمالي الملاحظات: ${filteredObservations.length} | مغلقة: ${filteredObservations.filter((o) => o.status === 'closed').length} | الصور: ${photoMode === 'first' ? 'أول صورة فقط' : 'كافة الصور'} | تاريخ التصدير: ${new Date().toLocaleDateString('ar-EG')}`
    : `Drawing: ${project?.drawingNumber || ''} | Total: ${filteredObservations.length} | Closed: ${filteredObservations.filter((o) => o.status === 'closed').length} | Photos: ${photoMode === 'first' ? 'First Only' : 'All'} | Exported: ${new Date().toLocaleDateString('en-US')}`;
  metaCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 22;

  // Row 3: Live Dynamic Excel Formula Summary Strip
  const lastRow = Math.max(5, 4 + filteredObservations.length + groupHeaderRowsCount);
  const closedText = isAr ? 'مغلق' : 'Closed';
  const openText = isAr ? 'مفتوح' : 'Open';
  const sumRow = sheet.getRow(3);
  sumRow.height = 24;
  sumRow.getCell(2).value = isAr ? 'إجمالي السجل:' : 'Total Count:';
  sumRow.getCell(3).value = filteredObservations.length > 0 ? { formula: `COUNTA(B5:B${lastRow})` } : 0;
  sumRow.getCell(4).value = isAr ? 'مغلق:' : 'Closed:';
  sumRow.getCell(5).value = filteredObservations.length > 0 ? { formula: `COUNTIF(${statusColLetter}5:${statusColLetter}${lastRow},"*${closedText}*")` } : 0;
  sumRow.getCell(6).value = isAr ? 'مفتوح:' : 'Open:';
  sumRow.getCell(7).value = filteredObservations.length > 0 ? { formula: `COUNTIF(${statusColLetter}5:${statusColLetter}${lastRow},"*${openText}*")` } : 0;
  sumRow.getCell(Math.max(8, statusColNum - 1)).value = isAr ? 'نسبة الإغلاق:' : 'Closure Rate:';
  sumRow.getCell(statusColNum).value = { formula: `IF(C3>0,E3/C3,0)` };
  sumRow.getCell(statusColNum).numFmt = '0.0%';
  for (let c = 1; c <= totalCols; c++) {
    const cell = sumRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F2237' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD97706' } },
      bottom: { style: 'thin', color: { argb: 'FFD97706' } },
    };
  }

  const photoHeaders =
    photoMode === 'first'
      ? [isAr ? 'الصورة الرئيسية' : 'Cover Photo']
      : Array.from({ length: photoColCount }, (_, idx) =>
          isAr ? `صورة ${idx + 1}` : `Photo ${idx + 1}`
        );

  const customHeaders = customCols.map((c) => (isAr ? c.labelAr : c.labelEn));
  const headers = isAr
    ? [
        '#',
        labelOverrides.serial || 'ID',
        labelOverrides.discipline || 'البند',
        labelOverrides.subDiscipline || 'نوع البند',
        labelOverrides.location || 'الموقع',
        'الوصف المختصر',
        labelOverrides.description || 'التفاصيل الفنية',
        ...photoHeaders,
        labelOverrides.status || 'الحالة',
        labelOverrides.createdAt || 'تاريخ الرصد',
        labelOverrides.closedAt || 'تاريخ الإغلاق',
        ...customHeaders,
      ]
    : [
        '#',
        labelOverrides.serial || 'ID',
        labelOverrides.discipline || 'Discipline',
        labelOverrides.subDiscipline || 'Sub-Discipline',
        labelOverrides.location || 'Location',
        'Title',
        labelOverrides.description || 'Description',
        ...photoHeaders,
        labelOverrides.status || 'Status',
        labelOverrides.createdAt || 'Created',
        labelOverrides.closedAt || 'Closed',
        ...customHeaders,
      ];

  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F172A' } },
      bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  let rowIdx = 5;
  let itemNum = 0;

  for (const group of partitions) {
    if (groupBy !== 'none') {
      sheet.mergeCells(`A${rowIdx}:${lastColLetter}${rowIdx}`);
      const gRow = sheet.getRow(rowIdx);
      gRow.height = 24;
      const gCell = gRow.getCell(1);
      gCell.value = `${group.label} (${group.items.length})`;
      gCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F2237' } };
      gCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      gCell.alignment = { horizontal: isAr ? 'right' : 'left', vertical: 'middle' };
      for (let c = 1; c <= totalCols; c++) {
        gRow.getCell(c).border = {
          top: { style: 'thin', color: { argb: 'FF94A3B8' } },
          bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
        };
      }
      rowIdx += 1;
    }

    for (const obs of group.items) {
      itemNum += 1;
      const currentRowIdx = rowIdx;
      const disc = discMap.get(obs.disciplineId);
      const statusInfo = getStatusLabel(obs.status);
      const overdue = isObservationOverdue(obs);
      const assigneeSuffix = obs.assignedTo || obs.contractor ? `\n${isAr ? 'المسؤول:' : 'Assignee:'} ${obs.assignedTo || obs.contractor}` : '';

      const customCells = customCols.map((c) => obs.customFields?.[c.id] ?? c.defaultValue ?? '-');
      const row = sheet.getRow(currentRowIdx);
      row.values = [
        itemNum,
        obs.serialNumber,
        disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId,
        obs.subDiscipline || '-',
        obs.locationZone,
        obs.title,
        `${obs.description || ''}${assigneeSuffix}`.trim(),
        ...Array.from({ length: photoColCount }, () => ''),
        `${isAr ? statusInfo.textAr : statusInfo.textEn}${overdue ? (isAr ? ' (متأخرة)' : ' (Overdue)') : ''}`,
        obs.createdAt || '-',
        obs.closedAt || (obs.dueDate ? `${isAr ? 'استحقاق:' : 'Due:'} ${obs.dueDate}` : '-'),
        ...customCells,
      ];

      const hasPhotos = (obs.photos?.length || 0) > 0;
      row.height = hasPhotos ? 88 : 30;

      const rowTintArgb = useColorCoding
        ? blendHexWithWhite(disc?.color, itemNum % 2 === 1 ? 0.11 : 0.16)
        : itemNum % 2 === 1
        ? 'FFFFFFFF'
        : 'FFF8FAFC';

      row.eachCell((cell, colNum) => {
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          horizontal: colNum === 6 || colNum === 7 ? (isAr ? 'right' : 'left') : 'center',
          vertical: 'middle',
          wrapText: true,
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: rowTintArgb },
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      // Discipline Color Badge (Col 3)
      const discCell = row.getCell(3);
      discCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hexToArgb(disc?.color, 'FF0F2237') } };
      discCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };

      // Status Color Badge
      const statusArgb =
        obs.status === 'closed'
          ? 'FF059669'
          : overdue || obs.status === 'open'
          ? 'FFDC2626'
          : obs.status === 'verified'
          ? 'FF0D9488'
          : obs.status === 'reopened'
          ? 'FF9333EA'
          : obs.status === 'disputed'
          ? 'FF9F1239'
          : 'FFD97706';
      const stCell = row.getCell(statusColNum);
      stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusArgb } };
      stCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };

      const photos = selectObservationPhotosForPrint(obs.photos, photoMode).slice(0, photoColCount);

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
            tl: { col: 7 + pIdx + 0.06, row: currentRowIdx - 1 + 0.06 } as any,
            ext: { width: 118, height: 96 },
          });
        }
      }

      rowIdx += 1;
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Punch-List-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportAnnotatedPlanXlsx(
  planImageDataUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const workbook = new ExcelJS.Workbook();

  const planSheet = workbook.addWorksheet(isAr ? 'المخطط المعتمد' : 'Annotated Plan', {
    views: [{ rightToLeft: isAr }],
    pageSetup: { paperSize: 8 as unknown as ExcelJS.PaperSize, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  planSheet.mergeCells('A1:H1');
  const tCell = planSheet.getCell('A1');
  tCell.value = isAr
    ? `المخطط الهندسي الموقّع عليه الملاحظات — ${project?.drawingNumber || ''}`
    : `Annotated Master Blueprint — ${project?.drawingNumber || ''}`;
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  planSheet.getRow(1).height = 30;

  const parsedPlan = dataUrlToBase64(planImageDataUrl);
  if (parsedPlan) {
    const imgId = workbook.addImage({ base64: parsedPlan.base64, extension: parsedPlan.ext });
    planSheet.addImage(imgId, {
      tl: { col: 0, row: 2 } as any,
      ext: { width: 960, height: 580 },
    });
  }

  const listSheet = workbook.addWorksheet(isAr ? 'دليل الدبابيس' : 'Pins Index', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 2 }],
  });
  listSheet.columns = [
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 20 },
    { width: 36 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
  ];
  listSheet.getRow(1).values = isAr
    ? ['ID', 'البند', 'نوع البند', 'الموقع', 'الوصف', 'الحالة', 'X %', 'Y %']
    : ['ID', 'Discipline', 'Sub-Discipline', 'Location', 'Description', 'Status', 'X %', 'Y %'];
  listSheet.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  observations.forEach((obs, i) => {
    const d = discMap.get(obs.disciplineId);
    const st = getStatusLabel(obs.status);
    listSheet.getRow(i + 2).values = [
      obs.serialNumber,
      d ? (isAr ? d.nameAr : d.nameEn) : obs.disciplineId,
      obs.subDiscipline || '-',
      obs.locationZone,
      obs.title,
      isAr ? st.textAr : st.textEn,
      obs.pin.x.toFixed(1),
      obs.pin.y.toFixed(1),
    ];
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Annotated-Plan-${new Date().toISOString().slice(0, 10)}.xlsx`);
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

/**
 * 4. Executive Dashboard Matrix (.xlsx) with Real Formulas across Disciplines & Statuses
 */
export async function exportDashboardKpiXlsx(
  observations: Observation[],
  disciplines: Discipline[],
  project?: Partial<ProjectMetadata>,
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const workbook = new ExcelJS.Workbook();
  const s = workbook.addWorksheet(isAr ? 'ملخص الأداء والموقف' : 'Executive Summary', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 3 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  s.columns = [
    { width: 28 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
  ];

  s.mergeCells('A1:G1');
  const t = s.getCell('A1');
  t.value = isAr
    ? `لوحة الموقف التنفيذي حسب التخصص — ${project?.projectNameAr || 'المتحف المصري الكبير'}`
    : `Executive Status Matrix by Discipline — ${project?.projectNameEn || 'Grand Egyptian Museum'}`;
  t.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  t.alignment = { horizontal: 'center', vertical: 'middle' };
  s.getRow(1).height = 32;

  const hdr = s.getRow(3);
  hdr.values = isAr
    ? ['التخصص الهندسي', 'إجمالي', 'مفتوح', 'قيد التنفيذ', 'تم الفحص', 'مغلق', 'نسبة الإغلاق %']
    : ['Discipline', 'Total', 'Open', 'In Progress', 'Verified', 'Closed', 'Closure %'];
  hdr.height = 24;
  hdr.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  disciplines.forEach((d, idx) => {
    const rIdx = idx + 4;
    const list = observations.filter((o) => o.disciplineId === d.id);
    const open = list.filter((o) => o.status === 'open' || o.status === 'reopened' || o.status === 'disputed').length;
    const prog = list.filter((o) => o.status === 'in_progress').length;
    const ver = list.filter((o) => o.status === 'verified').length;
    const cl = list.filter((o) => o.status === 'closed').length;
    const row = s.getRow(rIdx);
    row.values = [
      isAr ? `${d.nameAr} (${d.code})` : `${d.nameEn} (${d.code})`,
      { formula: `SUM(C${rIdx}:F${rIdx})` },
      open,
      prog,
      ver,
      cl,
      { formula: `IF(B${rIdx}>0,F${rIdx}/B${rIdx},0)` },
    ];
    row.height = 22;
    row.getCell(7).numFmt = '0.0%';
    row.eachCell((c, colNum) => {
      c.alignment = { horizontal: colNum === 1 ? (isAr ? 'right' : 'left') : 'center', vertical: 'middle' };
      c.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  const totIdx = 4 + disciplines.length;
  const totRow = s.getRow(totIdx);
  const lastD = Math.max(4, totIdx - 1);
  totRow.values = [
    isAr ? 'الإجمالي العام للمشروع' : 'Project Grand Total',
    { formula: `SUM(B4:B${lastD})` },
    { formula: `SUM(C4:C${lastD})` },
    { formula: `SUM(D4:D${lastD})` },
    { formula: `SUM(E4:E${lastD})` },
    { formula: `SUM(F4:F${lastD})` },
    { formula: `IF(B${totIdx}>0,F${totIdx}/B${totIdx},0)` },
  ];
  totRow.height = 26;
  totRow.getCell(7).numFmt = '0.0%';
  totRow.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FF0F2237' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = {
      top: { style: 'medium', color: { argb: 'FF0F2237' } },
      bottom: { style: 'medium', color: { argb: 'FF0F2237' } },
    };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Dashboard-Matrix-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 5. Daily Photo Gallery Export (.xlsx) with Embedded Photos & Formula Count
 */
export async function exportGalleryXlsx(
  photos: Array<{
    date: string;
    time?: string;
    zone: string;
    disciplineId?: string;
    caption?: string;
    url: string;
    annotatedUrl?: string;
  }>,
  disciplines: Discipline[],
  language: 'ar' | 'en' = 'ar'
): Promise<void> {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const workbook = new ExcelJS.Workbook();
  const s = workbook.addWorksheet(isAr ? 'معرض الصور الميداني' : 'Site Photo Gallery', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 3 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  s.columns = [
    { width: 6 },
    { width: 13 },
    { width: 10 },
    { width: 22 },
    { width: 18 },
    { width: 42 },
    { width: 28 },
  ];

  s.mergeCells('A1:G1');
  const t = s.getCell('A1');
  t.value = isAr ? 'سجل معرض الصور الميداني — المتحف المصري الكبير' : 'GEM Field Photo Gallery Register';
  t.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  t.alignment = { horizontal: 'center', vertical: 'middle' };
  s.getRow(1).height = 30;

  const sRow = s.getRow(2);
  sRow.getCell(2).value = isAr ? 'إجمالي الصور:' : 'Total Photos:';
  sRow.getCell(3).value = photos.length > 0 ? { formula: `COUNTA(B4:B${3 + photos.length})` } : 0;
  sRow.getCell(2).font = { bold: true };
  sRow.getCell(3).font = { bold: true };

  const h = s.getRow(3);
  h.values = isAr
    ? ['#', 'التاريخ', 'الوقت', 'المنطقة', 'التخصص', 'الوصف والتعليق الهندسي', 'الصورة']
    : ['#', 'Date', 'Time', 'Zone', 'Discipline', 'Caption', 'Photo'];
  h.height = 24;
  h.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const subset = photos.slice(0, 80);
  for (let i = 0; i < subset.length; i++) {
    const p = subset[i];
    const rIdx = i + 4;
    const d = p.disciplineId ? discMap.get(p.disciplineId) : undefined;
    const row = s.getRow(rIdx);
    row.values = [
      i + 1,
      p.date,
      p.time || '-',
      p.zone,
      d ? (isAr ? d.nameAr : d.nameEn) : p.disciplineId || '-',
      p.caption || '-',
      '',
    ];
    row.height = 92;
    row.eachCell((c, colNum) => {
      c.alignment = { horizontal: colNum === 6 ? (isAr ? 'right' : 'left') : 'center', vertical: 'middle', wrapText: true };
      c.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    const dataUrl = await resolveImageAsDataUrl(p.annotatedUrl || p.url, 360);
    const parsed = dataUrlToBase64(dataUrl);
    if (parsed) {
      const imgId = workbook.addImage({ base64: parsed.base64, extension: parsed.ext });
      s.addImage(imgId, {
        tl: { col: 6.08, row: rIdx - 0.92 } as any,
        ext: { width: 155, height: 110 },
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Photo-Gallery-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * 6. Official Photographic Progress Report (.xlsx) with Embedded Photos & Formulas
 */
export async function exportProgressReportXlsx(params: {
  reportTitle: string;
  reportSubtitle: string;
  reportDate: string;
  sections: Array<{
    sectionNumber: string;
    title: string;
    bullets: string[];
    photos: Array<{ url: string; caption: string }>;
  }>;
  language?: 'ar' | 'en';
}): Promise<void> {
  const isAr = params.language !== 'en';
  const workbook = new ExcelJS.Workbook();
  const s = workbook.addWorksheet(isAr ? 'التقرير المصور' : 'Photo Report', {
    views: [{ rightToLeft: isAr, state: 'frozen', ySplit: 4 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  s.columns = [
    { width: 8 },
    { width: 24 },
    { width: 46 },
    { width: 32 },
    { width: 30 },
  ];

  s.mergeCells('A1:E1');
  const t = s.getCell('A1');
  t.value = `${params.reportTitle} — ${params.reportSubtitle} (${params.reportDate})`;
  t.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  t.alignment = { horizontal: 'center', vertical: 'middle' };
  s.getRow(1).height = 30;

  let totalRows = 0;
  params.sections.forEach((sec) => {
    totalRows += Math.max(1, sec.photos.length);
  });

  const kpiRow = s.getRow(2);
  kpiRow.getCell(2).value = isAr ? 'عدد البنود والصور:' : 'Total Entries:';
  kpiRow.getCell(3).value = totalRows > 0 ? { formula: `COUNTA(A5:A${4 + totalRows})` } : 0;
  kpiRow.getCell(2).font = { bold: true };
  kpiRow.getCell(3).font = { bold: true };

  const h = s.getRow(4);
  h.values = isAr
    ? ['القسم', 'البند الرئيسي', 'الملحوظات والتفاصيل الهندسية', 'التعليق على الصورة', 'الصورة الموثقة']
    : ['Sec', 'Discipline Section', 'Engineering Notes', 'Photo Caption', 'Photo'];
  h.height = 24;
  h.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  let rowCursor = 5;
  for (const sec of params.sections) {
    const bulletSummary = sec.bullets.map((b, bi) => `${bi + 1}. ${b}`).join('\n');
    const items = sec.photos.length > 0 ? sec.photos : [{ url: '', caption: '-' }];
    for (let i = 0; i < items.length; i++) {
      const ph = items[i];
      const row = s.getRow(rowCursor);
      row.values = [
        sec.sectionNumber,
        sec.title,
        i === 0 ? bulletSummary : '',
        ph.caption || '-',
        '',
      ];
      row.height = ph.url ? 96 : 48;
      row.eachCell((c, colNum) => {
        c.alignment = { horizontal: colNum === 3 || colNum === 4 ? (isAr ? 'right' : 'left') : 'center', vertical: 'middle', wrapText: true };
        c.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });
      if (ph.url) {
        const dataUrl = await resolveImageAsDataUrl(ph.url, 360);
        const parsed = dataUrlToBase64(dataUrl);
        if (parsed) {
          const imgId = workbook.addImage({ base64: parsed.base64, extension: parsed.ext });
          s.addImage(imgId, {
            tl: { col: 4.08, row: rowCursor - 0.92 } as any,
            ext: { width: 160, height: 112 },
          });
        }
      }
      rowCursor++;
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadWorkbook(buffer, `GEM-Photo-Report-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

