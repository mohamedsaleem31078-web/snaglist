import type { PhotoReportCard, PhotoReportDocument, PhotoReportTemplateId } from '../types';
import { escapeHtml, sanitizeFormHtml } from './customFormImporter';
import { idbGet, idbSet } from './storageEngine';

export interface GlobalPhotoReportTemplateMeta {
  id: PhotoReportTemplateId;
  nameAr: string;
  nameEn: string;
  standardSource: string;
  layoutType: PhotoReportDocument['layoutType'];
  renderMode: 'grid' | 'table' | 'cards' | 'single_sheet' | 'compact_matrix' | 'executive_brief';
  photoCols: 1 | 2 | 3;
  accentHex: string;
  headerBgHex: string;
  descriptionAr: string;
  descriptionEn: string;
  featuresAr: string[];
  featuresEn: string[];
}

export const GLOBAL_PHOTO_REPORT_TEMPLATES: GlobalPhotoReportTemplateMeta[] = [
  {
    id: 'gem_pmc_classic',
    nameAr: 'نموذج GEM / Hill-EHAF الاستشاري القياسي',
    nameEn: 'GEM / Hill-EHAF PMC Standard (4-Grid)',
    standardSource: 'EHAF & Hill International PMC Standard',
    layoutType: '4-grid',
    renderMode: 'grid',
    photoCols: 2,
    accentHex: '#0F172A',
    headerBgHex: '#FFFFFF',
    descriptionAr: 'التنسيق المعتمد لمشروع المتحف المصري الكبير: ترويسة رسمية بشعار المتحف وHill/EHAF وشبكة 2×2 متوازنة مع جدول اعتماد ثلاثي.',
    descriptionEn: 'Official GEM balanced 2x2 grid with dual GEM + Hill/EHAF branding, executive summary, and triple sign-off footer.',
    featuresAr: ['شبكة 2×2 متوازنة', 'شعارات رسمية مدمجة', 'توقيع استشاري + مقاول'],
    featuresEn: ['Balanced 2x2 grid', 'Dual official logos', '3-party sign-off block'],
  },
  {
    id: 'procore_table_log',
    nameAr: 'نموذج Procore الجدولي عالي الكثافة',
    nameEn: 'Procore Inspection Table Log',
    standardSource: 'Procore Field Photo & Punch Log',
    layoutType: '4-grid',
    renderMode: 'table',
    photoCols: 2,
    accentHex: '#D66926',
    headerBgHex: '#0F2237',
    descriptionAr: 'تقرير جدولي احترافي يضع كل بند في صف منظّم: الرقم | الصورة الميدانية | الوصف والمنطقة | الإجراء والحالة — مثالي للتسليمات الرسمية.',
    descriptionEn: 'Structured inspection log table (# | Site Photo | Defect & Zone | Corrective Action & Status) built for formal submittals.',
    featuresAr: ['جدول صفوف منظم', 'مقارنة سريعة للبنود', 'ممتاز للطباعة وExcel'],
    featuresEn: ['Structured table rows', 'High-density scannability', 'Crisp print pagination'],
  },
  {
    id: 'planradar_two_col',
    nameAr: 'نموذج PlanRadar لبطاقات العيوب المصورة',
    nameEn: 'PlanRadar Visual Defect Cards',
    standardSource: 'PlanRadar Site Defect Report',
    layoutType: '2-side',
    renderMode: 'cards',
    photoCols: 2,
    accentHex: '#1D4ED8',
    headerBgHex: '#1E293B',
    descriptionAr: 'بطاقات هندسية مزدوجة بشريط بيانات علوي مميز (رقم البند + الموقع + الحالة) وصورة مؤطرة وصناديق وصف وإجراء تصحيحي منفصلة.',
    descriptionEn: 'Dual-column defect dossier cards with structured header bar, framed evidence photo, and boxed corrective instructions.',
    featuresAr: ['شريط بيانات لكل بطاقة', 'فصل واضح للوصف والإجراء', 'مناسب لمحاضر الاستلام'],
    featuresEn: ['Metadata card header', 'Boxed defect & action', 'Snag & handover ready'],
  },
  {
    id: 'fieldwire_single_detail',
    nameAr: 'نموذج Fieldwire المفصّل (صورة كاملة/بند)',
    nameEn: 'Fieldwire Single-Item Audit Sheet',
    standardSource: 'Fieldwire Detailed Field Report',
    layoutType: '1-large',
    renderMode: 'single_sheet',
    photoCols: 1,
    accentHex: '#0284C7',
    headerBgHex: '#0F172A',
    descriptionAr: 'بند واحد كبير لكل مقطع مع صورة عالية الوضوح بكامل العرض، موصى به لعدم التوافق (NCR) وتقارير الفحص التفصيلية.',
    descriptionEn: 'Full-width single-item engineering sheet prioritizing large annotated imagery and detailed contractual instructions.',
    featuresAr: ['صورة كبيرة عالية الوضوح', 'ممتاز لملفات NCR/WIR', 'مساحة شرح موسعة'],
    featuresEn: ['Full-width inspection photo', 'Ideal for NCR / WIR', 'Expanded commentary box'],
  },
  {
    id: 'dalux_compact_6grid',
    nameAr: 'نموذج Dalux الشبكي السريع (6 صور/صفحة)',
    nameEn: 'Dalux Compact 6-Grid Site Walk',
    standardSource: 'Dalux Field Progress Matrix',
    layoutType: '6-grid',
    renderMode: 'compact_matrix',
    photoCols: 3,
    accentHex: '#059669',
    headerBgHex: '#14532D',
    descriptionAr: 'شبكة ثلاثية مضغوطة تستوعب 6 بنود وصور في الصفحة الواحدة لجولات المتابعة اليومية السريعة دون إهدار للورق.',
    descriptionEn: 'Compact 3-column photographic matrix fitting 6 documented site walkthrough items per sheet cleanly.',
    featuresAr: ['3 أعمدة مضغوطة', 'توفير صفحات الطباعة', 'مؤشر حالة ولون فوري'],
    featuresEn: ['Dense 3-column grid', 'Paper-efficient walks', 'Inline status indicators'],
  },
  {
    id: 'autodesk_executive_brief',
    nameAr: 'نموذج Autodesk Build الموجز التنفيذي',
    nameEn: 'Autodesk Build Executive Brief',
    standardSource: 'Autodesk Construction Cloud Report',
    layoutType: '4-grid',
    renderMode: 'executive_brief',
    photoCols: 2,
    accentHex: '#7C3AED',
    headerBgHex: '#1B202A',
    descriptionAr: 'تقرير قيادي يبدأ بشريط مؤشرات الأداء (إجمالي / مفتوحة / قيد التنفيذ / معتمدة) ثم بنود مصورة منسقة وجدول خلاصة للمقاول والمالك.',
    descriptionEn: 'Executive progress report pairing an automatic KPI tally strip with 2-column visual records and employer sign-off.',
    featuresAr: ['شريط إحصائيات تلقائي', 'موجز إداري للقيادة', 'شعار GEM + Hill/EHAF'],
    featuresEn: ['Auto KPI rollup strip', 'Executive-ready format', 'Dual official logos'],
  },
];

export const PRIMARY_PHOTO_REPORT_PREF_KEY = 'gem_primary_photo_report_pref_v1';

export interface PrimaryPhotoReportPref {
  kind: 'global' | 'custom';
  id: string;
  updatedAt: string;
}

export interface PrimaryPrefKvAdapter {
  get<T>(key: string): Promise<T | null>;
  set(key: string, val: unknown): Promise<boolean>;
}

const defaultKv: PrimaryPrefKvAdapter = {
  get: idbGet,
  set: idbSet,
};

export function getGlobalPhotoReportTemplate(templateId?: string): GlobalPhotoReportTemplateMeta {
  return (
    GLOBAL_PHOTO_REPORT_TEMPLATES.find((t) => t.id === templateId) ||
    GLOBAL_PHOTO_REPORT_TEMPLATES[0]
  );
}

/**
 * Non-destructively transforms a live PhotoReportDocument to any global template
 * while preserving every card, photo, edit, title, zone, contractor, and note.
 */
export function applyGlobalTemplateToReport(
  report: PhotoReportDocument,
  templateId: PhotoReportTemplateId
): PhotoReportDocument {
  const tpl = getGlobalPhotoReportTemplate(templateId);
  return {
    ...report,
    templateId: tpl.id,
    layoutType: tpl.layoutType,
    customFormId: undefined,
    customFormName: undefined,
    showBrandedLogos: report.showBrandedLogos !== false,
  };
}

export async function savePrimaryPhotoReportPreference(
  pref: PrimaryPhotoReportPref,
  kv: PrimaryPrefKvAdapter = defaultKv
): Promise<PrimaryPhotoReportPref> {
  const stamped: PrimaryPhotoReportPref = {
    ...pref,
    updatedAt: pref.updatedAt || new Date().toISOString(),
  };
  await kv.set(PRIMARY_PHOTO_REPORT_PREF_KEY, stamped);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PRIMARY_PHOTO_REPORT_PREF_KEY, JSON.stringify(stamped));
    }
  } catch {
    // ignore localStorage mirror errors
  }
  return stamped;
}

export async function loadPrimaryPhotoReportPreference(
  kv: PrimaryPrefKvAdapter = defaultKv
): Promise<PrimaryPhotoReportPref | null> {
  try {
    const stored = await kv.get<PrimaryPhotoReportPref>(PRIMARY_PHOTO_REPORT_PREF_KEY);
    if (stored && (stored.kind === 'global' || stored.kind === 'custom') && stored.id) {
      return stored;
    }
  } catch {
    // ignore IDB read error
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PRIMARY_PHOTO_REPORT_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PrimaryPhotoReportPref;
        if (parsed && (parsed.kind === 'global' || parsed.kind === 'custom') && parsed.id) {
          return parsed;
        }
      }
    }
  } catch {
    // ignore localStorage error
  }
  return null;
}

export function buildCustomFormBodyFromCards(
  cards: PhotoReportCard[],
  isAr: boolean
): string {
  const headerRow = isAr
    ? '<tr><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">#</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">العنوان والموقع</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">التوصيف الفني والإجراء</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">الحالة</th></tr>'
    : '<tr><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">#</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">Item & Zone</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">Observation & Corrective Action</th><th style="border:1px solid #cbd5e1;padding:6px 8px;background:#0f2237;color:#fff;">Status</th></tr>';
  const rows = cards
    .map(
      (c, idx) =>
        `<tr><td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;font-weight:bold;">${idx + 1}</td><td style="border:1px solid #cbd5e1;padding:6px 8px;"><strong>${escapeHtml(
          c.title
        )}</strong><br/><span style="color:#475569;font-size:11px;">${escapeHtml(
          c.location
        )}</span></td><td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(
          c.description
        )}<br/><span style="color:#1e3a8a;font-size:11px;">${escapeHtml(
          c.actionRequired
        )}</span></td><td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;">${escapeHtml(
          c.status.toUpperCase()
        )}</td></tr>`
    )
    .join('');
  return sanitizeFormHtml(
    `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;"><thead>${headerRow}</thead><tbody>${rows}</tbody></table>`
  );
}

/**
 * Exports a clean printable Word HTML (.doc) archive preserving GEM + Hill/EHAF logos,
 * selected global template table/card arrangement, and high-res photos.
 */
export function exportPhotoReportToWordHtmlDoc(report: PhotoReportDocument, isAr: boolean): void {
  const tpl = getGlobalPhotoReportTemplate(report.templateId);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const resolveAsset = (url: string) =>
    url.startsWith('/') && origin ? `${origin}${url}` : url;

  const showLogos = report.showBrandedLogos !== false;
  const headerHtml = showLogos
    ? `<table style="width:100%;border-collapse:collapse;border-bottom:2px solid #0f172a;margin-bottom:12px;">
        <tr>
          <td style="width:22%;vertical-align:middle;text-align:right;padding:6px;">
            <img src="${resolveAsset('/assets/aistudio/gem_official_logo.jpg')}" height="52" alt="GEM" />
          </td>
          <td style="width:56%;vertical-align:middle;text-align:center;padding:6px;">
            <div style="font-size:16pt;font-weight:bold;color:#0f172a;">${escapeHtml(report.titleAr)}</div>
            <div style="font-size:10pt;font-weight:bold;color:#475569;">${escapeHtml(report.titleEn)}</div>
          </td>
          <td style="width:22%;vertical-align:middle;text-align:left;padding:6px;">
            <img src="${resolveAsset('/assets/aistudio/hill_ehaf_official_logo.jpg')}" height="42" alt="Hill / EHAF" />
          </td>
        </tr>
      </table>`
    : `<h2 style="text-align:center;">${escapeHtml(isAr ? report.titleAr : report.titleEn)}</h2>`;

  const metaHtml = `<table style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:10pt;">
    <tr>
      <td style="border:1px solid #cbd5e1;padding:6px;background:#f8fafc;"><strong>${isAr ? 'رقم التقرير:' : 'Report No.:'}</strong> ${escapeHtml(report.reportNumber)}</td>
      <td style="border:1px solid #cbd5e1;padding:6px;background:#f8fafc;"><strong>${isAr ? 'التاريخ:' : 'Date:'}</strong> ${escapeHtml(report.date)}</td>
      <td style="border:1px solid #cbd5e1;padding:6px;background:#f8fafc;"><strong>${isAr ? 'الموقع:' : 'Zone:'}</strong> ${escapeHtml(report.zone)}</td>
      <td style="border:1px solid #cbd5e1;padding:6px;background:#f8fafc;"><strong>${isAr ? 'المقاول:' : 'Contractor:'}</strong> ${escapeHtml(report.contractorName)}</td>
    </tr>
  </table>
  <p style="font-size:10pt;line-height:1.5;background:#f8fafc;border:1px solid #e2e8f0;padding:8px;">${escapeHtml(report.headerNote)}</p>`;

  const customHtmlSection = report.customFormHtml
    ? `<div style="margin:12px 0;">${sanitizeFormHtml(report.customFormHtml)}</div>`
    : '';

  let bodyHtml = '';
  if (tpl.renderMode === 'table') {
    const trs = report.cards
      .map(
        (c, i) => `<tr>
          <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;font-weight:bold;">${i + 1}</td>
          <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">${
            c.photoUrl ? `<img src="${resolveAsset(c.photoUrl)}" width="170" alt="" />` : '-'
          }</td>
          <td style="border:1px solid #cbd5e1;padding:6px;">
            <strong>${escapeHtml(c.title)}</strong><br/>
            <span style="color:#475569;font-size:9pt;">${escapeHtml(c.location)}</span><br/>
            ${escapeHtml(c.description)}
          </td>
          <td style="border:1px solid #cbd5e1;padding:6px;">
            ${escapeHtml(c.actionRequired)}<br/>
            <strong style="color:${escapeHtml(tpl.accentHex)};">[${escapeHtml(c.status.toUpperCase())}]</strong>
          </td>
        </tr>`
      )
      .join('');
    bodyHtml = `<table style="width:100%;border-collapse:collapse;font-size:10pt;">
      <thead><tr style="background:${escapeHtml(tpl.headerBgHex)};color:#ffffff;">
        <th style="border:1px solid #cbd5e1;padding:6px;">#</th>
        <th style="border:1px solid #cbd5e1;padding:6px;">${isAr ? 'الصورة' : 'Photo'}</th>
        <th style="border:1px solid #cbd5e1;padding:6px;">${isAr ? 'البند والموقع والوصف' : 'Observation & Zone'}</th>
        <th style="border:1px solid #cbd5e1;padding:6px;">${isAr ? 'الإجراء والحالة' : 'Action & Status'}</th>
      </tr></thead>
      <tbody>${trs}</tbody>
    </table>`;
  } else {
    const cols = tpl.photoCols;
    const rows: string[] = [];
    for (let i = 0; i < report.cards.length; i += cols) {
      const slice = report.cards.slice(i, i + cols);
      const tds = slice
        .map(
          (c, sIdx) => `<td style="width:${Math.floor(100 / cols)}%;border:1px solid #cbd5e1;padding:8px;vertical-align:top;">
            <div style="font-weight:bold;color:${escapeHtml(tpl.accentHex)};margin-bottom:4px;">#${i + sIdx + 1} · ${escapeHtml(c.status.toUpperCase())}</div>
            ${c.photoUrl ? `<div style="text-align:center;margin-bottom:6px;"><img src="${resolveAsset(c.photoUrl)}" width="${cols === 1 ? 460 : cols === 3 ? 180 : 250}" alt="" /></div>` : ''}
            <div style="font-weight:bold;font-size:10.5pt;margin-bottom:2px;">${escapeHtml(c.title)}</div>
            <div style="color:#475569;font-size:9pt;margin-bottom:4px;">${escapeHtml(c.location)}</div>
            <div style="font-size:9.5pt;margin-bottom:4px;">${escapeHtml(c.description)}</div>
            <div style="font-size:9.5pt;color:#1e3a8a;font-weight:bold;">${escapeHtml(c.actionRequired)}</div>
          </td>`
        )
        .join('');
      rows.push(`<tr>${tds}</tr>`);
    }
    bodyHtml = `<table style="width:100%;border-collapse:collapse;">${rows.join('')}</table>`;
  }

  const signOff = `<table style="width:100%;border-collapse:collapse;margin-top:18px;font-size:9.5pt;text-align:center;">
    <tr>
      <td style="border:1px solid #cbd5e1;padding:12px;"><strong>مهندس استشاري الإشراف (EHAF)</strong><br/><br/>______________</td>
      <td style="border:1px solid #cbd5e1;padding:12px;"><strong>مدير مشروع Hill International</strong><br/><br/>______________</td>
      <td style="border:1px solid #cbd5e1;padding:12px;"><strong>مدير جودة BESIX - ORASCOM JV</strong><br/><br/>______________</td>
    </tr>
  </table>`;

  const docString = `<!DOCTYPE html>
  <html dir="${isAr ? 'rtl' : 'ltr'}" lang="${isAr ? 'ar' : 'en'}">
  <head><meta charset="utf-8"><title>${escapeHtml(report.reportNumber)}</title>
  <style>body{font-family:'Cairo','Segoe UI',Arial,sans-serif;color:#0f172a;margin:16px;} img{max-width:100%;height:auto;}</style>
  </head>
  <body>${headerHtml}${metaHtml}${customHtmlSection}${bodyHtml}${signOff}</body></html>`;

  const blob = new Blob(['\uFEFF', docString], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.reportNumber || 'GEM-Photo-Report'}-${report.date}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
