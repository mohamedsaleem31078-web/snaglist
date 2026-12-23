import { PrintSettings } from '../types';

export interface PrintPreset {
  paperSize: 'a4' | 'a3' | 'letter';
  orientation: 'portrait' | 'landscape';
  marginsMm: { top: number; right: number; bottom: number; left: number };
  fontSizePt: number;
  fitScalePercent: number;
  showBorders: boolean;
  includePageNumbers: boolean;
}

export const DEFAULT_PRINT_PRESET: PrintPreset = {
  paperSize: 'a4',
  orientation: 'landscape',
  marginsMm: { top: 8, right: 8, bottom: 10, left: 8 },
  fontSizePt: 10,
  fitScalePercent: 100,
  showBorders: true,
  includePageNumbers: true,
};

export function buildDynamicPrintCss(
  settings: Partial<PrintSettings> & {
    marginsMm?: PrintPreset['marginsMm'];
    fontSizePt?: number;
    fitScalePercent?: number;
    fitToPage?: boolean;
  }
): string {
  const size = settings.paperSize === 'a3' ? 'A3' : settings.paperSize === 'letter' ? 'letter' : 'A4';
  const orient = settings.orientation === 'portrait' ? 'portrait' : 'landscape';
  const m = settings.marginsMm || DEFAULT_PRINT_PRESET.marginsMm;
  const fontPt = settings.fontSizePt || 10;
  const scale = settings.fitToPage === false ? 1 : (settings.fitScalePercent || 100) / 100;

  return `
    @media print {
      @page {
        size: ${size} ${orient};
        margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
      }
      body {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        background: #ffffff !important;
      }
      .gem-print-sheet {
        font-size: ${fontPt}pt !important;
        transform: ${scale !== 1 ? `scale(${scale})` : 'none'};
        transform-origin: top center;
        width: ${scale < 1 ? `${Math.round(100 / scale)}%` : '100%'};
        max-width: 100% !important;
      }
      .gem-page-break {
        page-break-after: always;
        break-after: page;
      }
      .gem-avoid-break {
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  `;
}

/**
 * Render an observation punch list or summary table into a high-resolution PNG/JPG image download.
 */
export async function exportPrintSheetImage(
  title: string,
  subtitle: string,
  headers: string[],
  rows: string[][],
  format: 'png' | 'jpeg' = 'png',
  filename = 'GEM-Report'
): Promise<void> {
  const width = 1600;
  const rowHeight = 46;
  const headerTop = 160;
  const paddingX = 48;
  const height = Math.max(520, headerTop + 60 + rows.length * rowHeight + 60);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#0f2237';
  ctx.fillRect(0, 0, width, 110);
  ctx.fillStyle = '#b47728';
  ctx.fillRect(0, 110, width, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Cairo, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(title, width - paddingX, 52);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '18px Cairo, Arial, sans-serif';
  ctx.fillText(subtitle, width - paddingX, 86);

  // Column widths
  const tableW = width - paddingX * 2;
  const colW = tableW / Math.max(1, headers.length);

  // Table header
  ctx.fillStyle = '#0f2237';
  ctx.fillRect(paddingX, headerTop, tableW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Cairo, Arial, sans-serif';
  ctx.textAlign = 'center';
  headers.forEach((h, i) => {
    const cx = width - paddingX - i * colW - colW / 2;
    ctx.fillText(h.slice(0, 26), cx, headerTop + 28);
  });

  // Rows
  rows.forEach((row, rIdx) => {
    const y = headerTop + 44 + rIdx * rowHeight;
    ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(paddingX, y, tableW, rowHeight);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(paddingX, y, tableW, rowHeight);

    ctx.fillStyle = '#0f172a';
    ctx.font = '15px Cairo, Arial, sans-serif';
    row.forEach((cell, cIdx) => {
      const cx = width - paddingX - cIdx * colW - colW / 2;
      ctx.fillText(String(cell || '-').slice(0, 28), cx, y + 28);
    });
  });

  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const url = canvas.toDataURL(mime, 0.94);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.${ext}`;
  a.click();
}

export function getPhotoGridCssClass(count: 1 | 2 | 4 | 6 | 8 | 10 = 4): string {
  switch (count) {
    case 1:
      return 'grid-cols-1';
    case 2:
      return 'grid-cols-2';
    case 4:
      return 'grid-cols-2';
    case 6:
      return 'grid-cols-3';
    case 8:
      return 'grid-cols-4';
    case 10:
      return 'grid-cols-5';
    default:
      return 'grid-cols-2';
  }
}

export const ALL_SNAG_PRINT_FIELDS: { key: string; labelAr: string; labelEn: string }[] = [
  { key: 'serial', labelAr: 'الرقم التسلسلي', labelEn: 'Serial ID' },
  { key: 'discipline', labelAr: 'التخصص', labelEn: 'Discipline' },
  { key: 'location', labelAr: 'الموقع / المنطقة', labelEn: 'Location / Zone' },
  { key: 'description', labelAr: 'وصف الملاحظة', labelEn: 'Observation Description' },
  { key: 'photos', labelAr: 'الصور المرفقة', labelEn: 'Attached Photos' },
  { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
  { key: 'createdAt', labelAr: 'تاريخ الرصد', labelEn: 'Created Date' },
  { key: 'closedAt', labelAr: 'تاريخ الإغلاق', labelEn: 'Closed Date' },
];
