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

export function buildDynamicPrintCss(settings: Partial<PrintSettings> & { marginsMm?: PrintPreset['marginsMm']; fontSizePt?: number; fitScalePercent?: number }): string {
  const size = settings.paperSize === 'a3' ? 'A3' : settings.paperSize === 'letter' ? 'letter' : 'A4';
  const orient = settings.orientation === 'portrait' ? 'portrait' : 'landscape';
  const m = settings.marginsMm || DEFAULT_PRINT_PRESET.marginsMm;
  const fontPt = settings.fontSizePt || 10;
  const scale = (settings.fitScalePercent || 100) / 100;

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
