import { sanitizeReportHtml } from './htmlSanitizer';
import { idbGet, idbSet } from './storageEngine';
import { compressImage } from './imageCompressor';
import { parseCsvText } from './excelImporter';

export type CustomFormKind = 'docx' | 'html' | 'xlsx' | 'csv' | 'image';

export interface CustomFormTemplate {
  id: string;
  name: string;
  kind: CustomFormKind;
  target: 'report' | 'letter';
  htmlContent: string;
  backgroundImageUrl?: string;
  textFields?: Array<{ key: string; label: string; value: string }>;
  createdAt: string;
  updatedAt: string;
}

export const CUSTOM_REPORT_FORMS_STORE_KEY = 'gem_custom_report_forms_v1';
export const CUSTOM_LETTER_FORMS_STORE_KEY = 'gem_custom_letter_forms_v1';

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function sanitizeFormHtml(rawHtml: string): string {
  const cleaned = sanitizeReportHtml(rawHtml || '');
  return cleaned.trim();
}

/**
 * Extract top-level blocks matching <tagName ...>...</tagName> cleanly without breaking on nested tags of the same type.
 */
function extractXmlBlocks(xml: string, tagName: string): { content: string; start: number; end: number }[] {
  const results: { content: string; start: number; end: number }[] = [];
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let cursor = 0;

  while (cursor < xml.length) {
    const startIdx = xml.indexOf(openToken, cursor);
    if (startIdx < 0) break;
    const afterName = xml[startIdx + openToken.length];
    if (afterName && afterName !== '>' && !/\s/.test(afterName) && afterName !== '/') {
      cursor = startIdx + openToken.length;
      continue;
    }

    // Check self-closing
    const gtIdx = xml.indexOf('>', startIdx);
    if (gtIdx < 0) break;
    if (xml[gtIdx - 1] === '/') {
      results.push({ content: xml.slice(startIdx, gtIdx + 1), start: startIdx, end: gtIdx + 1 });
      cursor = gtIdx + 1;
      continue;
    }

    let depth = 1;
    let searchIdx = gtIdx + 1;
    while (depth > 0 && searchIdx < xml.length) {
      const nextOpen = xml.indexOf(openToken, searchIdx);
      const nextClose = xml.indexOf(closeToken, searchIdx);
      if (nextClose < 0) break;
      if (nextOpen >= 0 && nextOpen < nextClose) {
        const ch = xml[nextOpen + openToken.length];
        if (!ch || ch === '>' || /\s/.test(ch) || ch === '/') {
          const innerGt = xml.indexOf('>', nextOpen);
          if (innerGt >= 0 && xml[innerGt - 1] !== '/') {
            depth += 1;
          }
          searchIdx = (innerGt >= 0 ? innerGt : nextOpen) + 1;
          continue;
        }
        searchIdx = nextOpen + openToken.length;
      } else {
        depth -= 1;
        if (depth === 0) {
          const endIdx = nextClose + closeToken.length;
          results.push({ content: xml.slice(startIdx, endIdx), start: startIdx, end: endIdx });
          cursor = endIdx;
          break;
        }
        searchIdx = nextClose + closeToken.length;
      }
    }
    if (depth > 0) break;
  }

  return results;
}

function docxParagraphToHtml(pXml: string): string {
  const styleMatch = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
  const styleVal = (styleMatch?.[1] || '').toLowerCase();
  const runs = extractXmlBlocks(pXml, 'w:r');
  let innerHtml = '';

  if (runs.length > 0) {
    for (const run of runs) {
      const hasBold = /<w:b\b(?![^>]*w:val="0")/i.test(run.content);
      const hasBr = /<w:br\b/i.test(run.content);
      const tMatches = run.content.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
      let runText = tMatches
        .map((m) => decodeXmlEntities(m.replace(/<w:t\b[^>]*>/i, '').replace(/<\/w:t>/i, '')))
        .join('');
      if (!runText && hasBr) {
        innerHtml += '<br />';
        continue;
      }
      if (!runText) continue;
      const escaped = escapeHtml(runText);
      innerHtml += hasBold ? `<strong>${escaped}</strong>` : escaped;
      if (hasBr) innerHtml += '<br />';
    }
  } else {
    const tMatches = pXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
    innerHtml = escapeHtml(
      tMatches
        .map((m) => decodeXmlEntities(m.replace(/<w:t\b[^>]*>/i, '').replace(/<\/w:t>/i, '')))
        .join('')
    );
  }

  if (!innerHtml.trim()) return '<p><br /></p>';
  if (styleVal.includes('heading1') || styleVal.includes('title')) {
    return `<h2>${innerHtml}</h2>`;
  }
  if (styleVal.includes('heading2') || styleVal.includes('subtitle')) {
    return `<h3>${innerHtml}</h3>`;
  }
  return `<p>${innerHtml}</p>`;
}

function docxTableToHtml(tblXml: string): string {
  const rows = extractXmlBlocks(tblXml, 'w:tr');
  if (rows.length === 0) return '';
  const rowHtmls = rows.map((tr, rIdx) => {
    const cells = extractXmlBlocks(tr.content, 'w:tc');
    const tag = rIdx === 0 ? 'th' : 'td';
    const cellHtmls = cells.map((tc) => {
      const paras = extractXmlBlocks(tc.content, 'w:p');
      const cellBody = paras
        .map((p) => {
          const tMatches = p.content.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
          return escapeHtml(
            tMatches
              .map((m) => decodeXmlEntities(m.replace(/<w:t\b[^>]*>/i, '').replace(/<\/w:t>/i, '')))
              .join('')
          );
        })
        .filter(Boolean)
        .join('<br />');
      return `<${tag} style="border:1px solid #cbd5e1;padding:6px 8px;vertical-align:top;">${cellBody || '&nbsp;'}</${tag}>`;
    });
    return `<tr>${cellHtmls.join('')}</tr>`;
  });
  return `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><tbody>${rowHtmls.join('')}</tbody></table>`;
}

/**
 * Pure XML-to-HTML extractor for Word (.docx) word/document.xml.
 * Preserves headings, bold text, paragraphs, and tables safely in both Browser and Node.js.
 */
export function extractDocxXmlToHtml(xmlText: string): string {
  if (!xmlText || typeof xmlText !== 'string') return '';
  const bodyMatch = xmlText.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i);
  const body = bodyMatch ? bodyMatch[1] : xmlText;

  const topTables = extractXmlBlocks(body, 'w:tbl');
  const topParas = extractXmlBlocks(body, 'w:p');

  type BlockItem = { start: number; html: string };
  const blocks: BlockItem[] = [];

  for (const tbl of topTables) {
    blocks.push({ start: tbl.start, html: docxTableToHtml(tbl.content) });
  }
  for (const p of topParas) {
    const insideTable = topTables.some((tbl) => p.start >= tbl.start && p.end <= tbl.end);
    if (!insideTable) {
      blocks.push({ start: p.start, html: docxParagraphToHtml(p.content) });
    }
  }

  blocks.sort((a, b) => a.start - b.start);
  return sanitizeFormHtml(blocks.map((b) => b.html).join('\n'));
}

export function csvRowsToEditableHtml(csvText: string): string {
  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0 && rows.length === 0) {
    return '<p></p>';
  }
  const headCells = headers
    .map(
      (h) =>
        `<th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#ffffff;font-weight:700;">${escapeHtml(
          h
        )}</th>`
    )
    .join('');
  const bodyRows = rows
    .map(
      (r) =>
        `<tr>${headers
          .map(
            (h) =>
              `<td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(r[h] || '')}</td>`
          )
          .join('')}</tr>`
    )
    .join('');
  return sanitizeFormHtml(
    `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
  );
}

export async function importCustomFormFile(
  file: File,
  target: 'report' | 'letter'
): Promise<CustomFormTemplate> {
  const name = file.name.replace(/\.[^.]+$/, '') || 'Custom Form';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const nowIso = new Date().toISOString();
  const id = `cform-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (ext === 'docx') {
    const JSZip = (await import('jszip')).default;
    const buf = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buf);
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) {
      throw new Error('Invalid .docx archive: missing word/document.xml');
    }
    const xmlText = await docEntry.async('text');
    const htmlContent = extractDocxXmlToHtml(xmlText) || `<p>${escapeHtml(name)}</p>`;
    return {
      id,
      name,
      kind: 'docx',
      target,
      htmlContent,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const rawPreview = await file.slice(0, 512).text();
    if (ext === 'xls' && /<(html|table|tr|td)/i.test(rawPreview)) {
      const fullHtml = await file.text();
      const bodyMatch = fullHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
      return {
        id,
        name,
        kind: 'xlsx',
        target,
        htmlContent: sanitizeFormHtml(bodyMatch ? bodyMatch[1] : fullHtml),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const buf = await file.arrayBuffer();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) {
      return {
        id,
        name,
        kind: 'xlsx',
        target,
        htmlContent: `<p>${escapeHtml(name)}</p>`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const tableRows: string[] = [];
    const maxCols = Math.max(1, ws.columnCount || 1);
    ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
      const cells: string[] = [];
      for (let c = 1; c <= maxCols; c++) {
        const val = row.getCell(c).text ?? '';
        const tag = rowNum === 1 ? 'th' : 'td';
        const style =
          rowNum === 1
            ? 'border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#ffffff;font-weight:700;'
            : 'border:1px solid #cbd5e1;padding:6px 8px;';
        cells.push(`<${tag} style="${style}">${escapeHtml(val) || '&nbsp;'}</${tag}>`);
      }
      tableRows.push(`<tr>${cells.join('')}</tr>`);
    });

    const htmlContent = sanitizeFormHtml(
      `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><tbody>${tableRows.join(
        ''
      )}</tbody></table>`
    );
    return {
      id,
      name,
      kind: 'xlsx',
      target,
      htmlContent,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (ext === 'csv') {
    const text = await file.text();
    return {
      id,
      name,
      kind: 'csv',
      target,
      htmlContent: csvRowsToEditableHtml(text),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (ext === 'html' || ext === 'htm') {
    const raw = await file.text();
    const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    return {
      id,
      name,
      kind: 'html',
      target,
      htmlContent: sanitizeFormHtml(bodyMatch ? bodyMatch[1] : raw),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (ext === 'txt') {
    const raw = await file.text();
    const htmlContent = sanitizeFormHtml(
      raw
        .split(/\r?\n/)
        .map((line) => `<p>${escapeHtml(line) || '<br />'}</p>`)
        .join('\n')
    );
    return {
      id,
      name,
      kind: 'html',
      target,
      htmlContent,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (['png', 'jpg', 'jpeg', 'webp', 'jfif'].includes(ext) || file.type.startsWith('image/')) {
    const bgDataUrl = await compressImage(file, 1650, 2300, 0.88);
    const defaultBody =
      target === 'letter'
        ? `<h3>${escapeHtml(name)}</h3><p><strong>المرجع / Ref:</strong> GEM-LET-${new Date()
            .toISOString()
            .slice(0, 10)}</p><p><strong>الموضوع / Subject:</strong> ...</p><p>السادة / ...</p><p>برجاء التكرم بمراجعة البنود الموضحة واستكمال الإجراء اللازم...</p>`
        : `<h3>${escapeHtml(name)}</h3><table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">م</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">البند</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">الملاحظة / التوصية</th><th style="border:1px solid #cbd5e1;padding:6px;background:#0f2237;color:#fff;">الحالة</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px;">1</td><td style="border:1px solid #cbd5e1;padding:6px;">-</td><td style="border:1px solid #cbd5e1;padding:6px;">-</td><td style="border:1px solid #cbd5e1;padding:6px;">قيد المراجعة</td></tr></tbody></table>`;
    return {
      id,
      name,
      kind: 'image',
      target,
      backgroundImageUrl: bgDataUrl,
      htmlContent: sanitizeFormHtml(defaultBody),
      textFields: [
        { key: 'ref', label: 'المرجع / Ref', value: `GEM-${new Date().toISOString().slice(0, 10)}` },
        { key: 'date', label: 'التاريخ / Date', value: new Date().toLocaleDateString('en-GB') },
        { key: 'subject', label: 'الموضوع / Subject', value: name },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  throw new Error(`Unsupported form format: .${ext}`);
}

export async function loadCustomFormTemplates(
  target: 'report' | 'letter'
): Promise<CustomFormTemplate[]> {
  const key = target === 'report' ? CUSTOM_REPORT_FORMS_STORE_KEY : CUSTOM_LETTER_FORMS_STORE_KEY;
  const list = await idbGet<CustomFormTemplate[]>(key);
  return Array.isArray(list) ? list : [];
}

export async function saveCustomFormTemplates(
  target: 'report' | 'letter',
  list: CustomFormTemplate[]
): Promise<void> {
  const key = target === 'report' ? CUSTOM_REPORT_FORMS_STORE_KEY : CUSTOM_LETTER_FORMS_STORE_KEY;
  await idbSet(key, list);
}

/**
 * Convert editable HTML form (paragraphs, headings, tables) back into a clean editable .docx document.
 */
export async function exportCustomFormToDocx(params: {
  title: string;
  htmlContent: string;
  backgroundImageUrl?: string;
  orientation?: 'portrait' | 'landscape';
  direction?: 'rtl' | 'ltr';
  filename?: string;
}): Promise<void> {
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    ImageRun,
    Packer,
    PageOrientation,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');

  const isRtl = params.direction !== 'ltr';
  const docChildren: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];

  docChildren.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      bidirectional: isRtl,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: params.title,
          bold: true,
          size: 28,
          font: 'Cairo',
          color: '0F2237',
        }),
      ],
    })
  );

  if (params.backgroundImageUrl?.startsWith('data:image/')) {
    try {
      const b64 = params.backgroundImageUrl.split(',')[1] || '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const isPng = params.backgroundImageUrl.toLowerCase().includes('png');
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new ImageRun({
              data: bytes,
              transformation: { width: 520, height: 180 },
              type: isPng ? 'png' : 'jpg',
            }),
          ],
        })
      );
    } catch {
      // ignore invalid background image bytes
    }
  }

  const container = document.createElement('div');
  container.innerHTML = sanitizeFormHtml(params.htmlContent);

  const pushNode = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'table') {
      const trs = Array.from(node.querySelectorAll('tr'));
      if (trs.length === 0) return;
      const rows = trs.map(
        (tr, rIdx) =>
          new TableRow({
            tableHeader: rIdx === 0,
            children: Array.from(tr.querySelectorAll('th, td')).map(
              (cell) =>
                new TableCell({
                  shading: rIdx === 0 ? { fill: '0F2237' } : undefined,
                  children: [
                    new Paragraph({
                      alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                      bidirectional: isRtl,
                      children: [
                        new TextRun({
                          text: (cell.textContent || '').trim() || ' ',
                          bold: rIdx === 0 || cell.tagName.toLowerCase() === 'th',
                          color: rIdx === 0 ? 'FFFFFF' : '0F172A',
                          size: 19,
                          font: 'Cairo',
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      );
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
      docChildren.push(new Paragraph({ spacing: { after: 100 } }));
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const txt = (node.textContent || '').trim();
      if (!txt) return;
      docChildren.push(
        new Paragraph({
          heading: tag === 'h1' ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          spacing: { before: 120, after: 80 },
          children: [new TextRun({ text: txt, bold: true, size: 24, font: 'Cairo', color: '0F2237' })],
        })
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const lis = Array.from(node.querySelectorAll('li'));
      lis.forEach((li, idx) => {
        const txt = (li.textContent || '').trim();
        if (!txt) return;
        docChildren.push(
          new Paragraph({
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRtl,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `${tag === 'ol' ? `${idx + 1}. ` : '• '}${txt}`,
                size: 20,
                font: 'Cairo',
              }),
            ],
          })
        );
      });
      return;
    }

    if (tag === 'div' && node.querySelector('table, h1, h2, h3, p, ul, ol')) {
      Array.from(node.children).forEach((child) => pushNode(child));
      return;
    }

    const txt = (node.textContent || '').trim();
    if (txt) {
      docChildren.push(
        new Paragraph({
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          spacing: { after: 80 },
          children: [new TextRun({ text: txt, size: 20, font: 'Cairo' })],
        })
      );
    }
  };

  Array.from(container.children).forEach((el) => pushNode(el));
  if (docChildren.length === 1 && container.textContent?.trim()) {
    docChildren.push(
      new Paragraph({
        alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: isRtl,
        children: [new TextRun({ text: container.textContent.trim(), size: 20, font: 'Cairo' })],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation:
                params.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 640, bottom: 640, left: 640, right: 640 },
          },
        },
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const baseName = params.filename || `GEM-Form-${new Date().toISOString().slice(0, 10)}`;
  a.download = baseName.endsWith('.docx') ? baseName : `${baseName}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Convert editable HTML form into a real Excel (.xlsx) workbook with formatting.
 */
export async function exportCustomFormToXlsx(params: {
  title: string;
  htmlContent: string;
  language?: 'ar' | 'en';
  filename?: string;
}): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const isAr = params.language !== 'en';
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet(isAr ? 'النموذج المخصص' : 'Custom Form', {
    views: [{ rightToLeft: isAr }],
  });

  sheet.mergeCells('A1:F1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = params.title;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2237' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  const container = document.createElement('div');
  container.innerHTML = sanitizeFormHtml(params.htmlContent);

  let rowCursor = 3;
  const tables = Array.from(container.querySelectorAll('table'));
  if (tables.length > 0) {
    for (const tbl of tables) {
      const trs = Array.from(tbl.querySelectorAll('tr'));
      trs.forEach((tr, rIdx) => {
        const vals = Array.from(tr.querySelectorAll('th, td')).map((c) => (c.textContent || '').trim());
        const row = sheet.getRow(rowCursor++);
        row.values = vals;
        row.height = 24;
        row.eachCell((cell) => {
          cell.font = { bold: rIdx === 0, size: 10.5, color: { argb: rIdx === 0 ? 'FFFFFFFF' : 'FF0F172A' } };
          if (rIdx === 0) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
          }
          cell.alignment = { horizontal: isAr ? 'right' : 'left', vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        });
      });
      rowCursor += 1;
    }
  } else {
    const lines = (container.textContent || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    lines.forEach((line) => {
      const row = sheet.getRow(rowCursor++);
      row.getCell(1).value = line;
      row.getCell(1).alignment = { horizontal: isAr ? 'right' : 'left', wrapText: true };
    });
  }

  sheet.columns.forEach((col) => {
    col.width = 24;
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const baseName = params.filename || `GEM-Form-${new Date().toISOString().slice(0, 10)}`;
  a.download = baseName.endsWith('.xlsx') ? baseName : `${baseName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
