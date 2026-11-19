import { Discipline, Observation, ObservationPriority, ObservationStatus, ProjectMetadata } from '../types';

export const STORAGE_KEYS = {
  OBSERVATIONS: 'gem_observations_v2',
  DISCIPLINES: 'gem_disciplines_v2',
  PROJECT: 'gem_project_metadata_v2',
  PLANNING: 'gem_planning_activities_v2',
  SETTINGS: 'gem_system_settings_v2',
  DAILY_PHOTOS: 'gem_daily_photos_v2',
  PROGRESS_REPORT: 'gem_progress_report_v2',
  OFFICIAL_LETTERS: 'gem_official_letters_v2',
};

export const resolveImageAsDataUrl = async (src: string, maxDim = 900): Promise<string> => {
  if (!src) return '';
  if (src.startsWith('data:image/')) {
    // Convert SVG data URI to PNG data URI for MS Office compatibility
    if (!src.startsWith('data:image/svg+xml')) return src;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 300;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
          return;
        }
      } catch {
        // Fallback to original url
      }
      resolve(src.startsWith('/') ? `${window.location.origin}${src}` : src);
    };
    img.onerror = () => resolve(src.startsWith('/') ? `${window.location.origin}${src}` : src);
    img.src = src;
  });
};

export const getStatusLabel = (status: ObservationStatus): { 
  textAr: string; 
  textEn: string; 
  combined: string; 
  color: string; 
  bg: string; 
  border: string;
  pillBg: string;
  pillText: string;
  topStripe: string;
} => {
  switch (status) {
    case 'open':
      return { 
        textAr: 'مفتوحة', 
        textEn: 'OPEN', 
        combined: 'OPEN / مفتوحة', 
        color: 'text-red-700', 
        bg: 'bg-red-50', 
        border: 'border-red-200',
        pillBg: 'bg-red-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-red-500'
      };
    case 'in_progress':
      return { 
        textAr: 'قيد التنفيذ', 
        textEn: 'IN PROGRESS', 
        combined: 'IN PROGRESS / قيد التنفيذ', 
        color: 'text-amber-800', 
        bg: 'bg-amber-50', 
        border: 'border-amber-200',
        pillBg: 'bg-amber-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-amber-500'
      };
    case 'verified':
      return { 
        textAr: 'تم التحقق', 
        textEn: 'VERIFIED', 
        combined: 'VERIFIED / تم التحقق', 
        color: 'text-teal-800', 
        bg: 'bg-teal-50', 
        border: 'border-teal-200',
        pillBg: 'bg-teal-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-teal-500'
      };
    case 'reopened':
      return { 
        textAr: 'أُعيد فتحها', 
        textEn: 'REOPENED', 
        combined: 'REOPENED / أُعيد فتحها', 
        color: 'text-purple-800', 
        bg: 'bg-purple-50', 
        border: 'border-purple-200',
        pillBg: 'bg-purple-700',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-purple-500'
      };
    case 'closed':
      return { 
        textAr: 'مغلقة', 
        textEn: 'CLOSED', 
        combined: 'CLOSED / مغلقة', 
        color: 'text-emerald-800', 
        bg: 'bg-emerald-50', 
        border: 'border-emerald-200',
        pillBg: 'bg-emerald-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-emerald-500'
      };
    case 'disputed':
      return { 
        textAr: 'متنازع عليها', 
        textEn: 'DISPUTED', 
        combined: 'DISPUTED / متنازع عليها', 
        color: 'text-rose-800', 
        bg: 'bg-rose-50', 
        border: 'border-rose-200',
        pillBg: 'bg-rose-800',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-rose-600'
      };
    case 'distributed':
      return { 
        textAr: 'تم التوزيع', 
        textEn: 'DISTRIBUTED', 
        combined: 'DISTRIBUTED / تم التوزيع', 
        color: 'text-blue-800', 
        bg: 'bg-blue-50', 
        border: 'border-blue-200',
        pillBg: 'bg-blue-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-blue-500'
      };
    default:
      return { 
        textAr: 'غير محدد', 
        textEn: 'UNKNOWN', 
        combined: 'UNKNOWN', 
        color: 'text-slate-700', 
        bg: 'bg-slate-50', 
        border: 'border-slate-200',
        pillBg: 'bg-slate-600',
        pillText: 'text-white',
        topStripe: 'border-t-4 border-t-slate-400'
      };
  }
};

export const getPriorityBadge = (priority?: ObservationPriority): { textAr: string; textEn: string; color: string; badge: string } => {
  switch (priority || 'medium') {
    case 'critical':
      return { textAr: 'حرجة وعاجلة جداً', textEn: 'CRITICAL', color: 'text-red-700', badge: 'bg-red-600 text-white animate-pulse' };
    case 'high':
      return { textAr: 'عالية الأهمية', textEn: 'HIGH', color: 'text-orange-700', badge: 'bg-orange-500 text-white' };
    case 'medium':
      return { textAr: 'متوسطة', textEn: 'MEDIUM', color: 'text-amber-700', badge: 'bg-amber-500 text-white' };
    case 'low':
      return { textAr: 'منخفضة / عادية', textEn: 'LOW', color: 'text-slate-700', badge: 'bg-slate-500 text-white' };
    default:
      return { textAr: 'عادية', textEn: 'NORMAL', color: 'text-slate-600', badge: 'bg-slate-400 text-white' };
  }
};

export const generateNextSerial = (disciplineCode: string, observations: Observation[]): string => {
  const prefix = disciplineCode.toUpperCase().trim();
  const pattern = new RegExp(`^${prefix}[-_](?:DEMO[-_])?(\\d+)`, 'i');
  
  let maxSeq = 0;
  for (const obs of observations) {
    const match = obs.serialNumber.match(pattern);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextNum = maxSeq + 1;
  const padded = String(nextNum).padStart(3, '0');
  return `${prefix}-${padded}`;
};

export const exportToRichExcel = async (
  observations: Observation[],
  disciplines: Discipline[],
  project?: { projectNameAr?: string; projectNameEn?: string; drawingNumber?: string },
  filename = 'GEM-Official-Punch-List.xls',
  language: 'ar' | 'en' = 'ar'
) => {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map(d => [d.id, d]));

  // Pre-resolve logos and first photos for embedded viewing in Excel
  const [gemLogoData, hillLogoData] = await Promise.all([
    resolveImageAsDataUrl('/assets/aistudio/gem_official_logo.jpg', 260),
    resolveImageAsDataUrl('/assets/aistudio/hill_ehaf_official_logo.jpg', 240),
  ]);

  const resolvedRows = await Promise.all(
    observations.map(async (obs) => {
      const photos = await Promise.all(
        (obs.photos || []).slice(0, 2).map((p) =>
          resolveImageAsDataUrl(p.markedUpUrl || p.annotatedUrl || p.originalUrl, 360)
        )
      );
      return { obs, photos };
    })
  );

  const escapeHtml = (str: string) =>
    (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const rowsHtml = resolvedRows.map(({ obs, photos }, idx) => {
    const disc = discMap.get(obs.disciplineId);
    const discName = disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId;
    const discColor = disc?.color || '#0f2237';
    const statusLabel = getStatusLabel(obs.status);

    let statusBg = '#64748b';
    if (obs.status === 'open') statusBg = '#dc2626';
    else if (obs.status === 'in_progress') statusBg = '#d97706';
    else if (obs.status === 'verified') statusBg = '#2563eb';
    else if (obs.status === 'closed') statusBg = '#059669';
    else if (obs.status === 'reopened') statusBg = '#db2777';

    const photosHtml = photos.filter(Boolean).map(src =>
      `<img src="${src}" width="128" height="86" style="border:1px solid #cbd5e1;" />`
    ).join('&nbsp;');

    const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    const rowHeight = photos.length > 0 ? '96pt' : '34pt';

    return `
      <tr style="background-color: ${rowBg}; height: ${rowHeight};">
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #64748b;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: Consolas, monospace; font-weight: bold; text-align: center; color: #0f2237;">${escapeHtml(obs.serialNumber)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; background-color: ${discColor}; color: #ffffff; font-weight: bold; font-size: 11px;">
          ${escapeHtml(discName)}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold; color: #1e293b;">${escapeHtml(obs.locationZone)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold; color: #0f2237;">${escapeHtml(obs.title)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; color: #334155; text-align: ${isAr ? 'right' : 'left'};">${escapeHtml(obs.description)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; background-color: ${statusBg}; color: #ffffff; font-weight: bold; font-size: 11px;">
          ${isAr ? statusLabel.textAr : statusLabel.textEn}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-family: Consolas, monospace; white-space: nowrap;">${escapeHtml(obs.createdAt || '-')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-family: Consolas, monospace; white-space: nowrap; color: ${obs.closedAt ? '#059669' : '#94a3b8'}; font-weight: bold;">${escapeHtml(obs.closedAt || '-')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; vertical-align: middle;">
          ${photosHtml || `<span style="color:#94a3b8; font-size:10px;">${isAr ? 'لا توجد صور' : 'No photos'}</span>`}
        </td>
      </tr>
    `;
  }).join('');

  const lastRow = observations.length + 5;

  const htmlContent = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>${isAr ? 'سجل الملاحظات' : 'Punch List'}</x:Name>
              <x:WorksheetOptions>
                ${isAr ? '<x:DisplayRightToLeft/>' : ''}
                <x:FreezePanes/>
                <x:FrozenNoSplit/>
                <x:SplitHorizontal>5</x:SplitHorizontal>
                <x:TopRowBottomPane>5</x:TopRowBottomPane>
                <x:ActivePane>2</x:ActivePane>
              </x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        body { font-family: 'Cairo', 'Segoe UI', Arial, Tahoma, sans-serif; color: #0f172a; }
        table { border-collapse: collapse; table-layout: fixed; width: 100%; direction: ${isAr ? 'rtl' : 'ltr'}; }
        th { background-color: #0f2237; color: #ffffff; font-weight: bold; text-align: center; padding: 10px 6px; border: 1px solid #0f2237; font-size: 12px; height: 34pt; }
        td { font-size: 11px; vertical-align: middle; word-wrap: break-word; }
      </style>
    </head>
    <body dir="${isAr ? 'rtl' : 'ltr'}">
      <table>
        <colgroup>
          <col width="45" />
          <col width="105" />
          <col width="120" />
          <col width="145" />
          <col width="180" />
          <col width="290" />
          <col width="110" />
          <col width="105" />
          <col width="105" />
          <col width="280" />
        </colgroup>
        <thead>
          <tr style="height: 54pt; background-color: #ffffff;">
            <td colspan="2" style="border: 1px solid #cbd5e1; text-align: center; padding: 4px;">
              <img src="${gemLogoData}" height="52" />
            </td>
            <td colspan="6" style="border: 1px solid #cbd5e1; text-align: center; padding: 6px;">
              <div style="font-size: 16px; font-weight: bold; color: #0f2237;">
                ${isAr ? 'سجل حصر ومعاينة ملاحظات الموقع - المتحف المصري الكبير' : 'Grand Egyptian Museum - Site Observation Punch List'}
              </div>
              <div style="font-size: 11px; color: #475569; margin-top: 3px;">
                ${isAr
                  ? `المشروع: ${escapeHtml(project?.projectNameAr || 'المتحف المصري الكبير')} | اللوحة: ${escapeHtml(project?.drawingNumber || '')} | تاريخ التصدير: ${new Date().toLocaleDateString('ar-EG')}`
                  : `Project: ${escapeHtml(project?.projectNameEn || 'Grand Egyptian Museum')} | Drawing: ${escapeHtml(project?.drawingNumber || '')} | Exported: ${new Date().toLocaleDateString('en-US')}`
                }
              </div>
            </td>
            <td colspan="2" style="border: 1px solid #cbd5e1; text-align: center; padding: 4px;">
              <img src="${hillLogoData}" height="44" />
            </td>
          </tr>
          <tr style="height: 22pt; background-color: #f1f5f9;">
            <td colspan="10" style="border: 1px solid #cbd5e1; text-align: ${isAr ? 'right' : 'left'}; padding: 4px 8px; font-weight: bold; color: #0f2237; font-size: 11px;">
              ${isAr
                ? `إجمالي الملاحظات: ${observations.length} | مغلقة: ${observations.filter(o => o.status === 'closed').length} | قائمة: ${observations.filter(o => o.status !== 'closed').length}`
                : `Total Observations: ${observations.length} | Closed: ${observations.filter(o => o.status === 'closed').length} | Pending: ${observations.filter(o => o.status !== 'closed').length}`}
            </td>
          </tr>
          <tr style="height: 8pt;"><td colspan="10"></td></tr>
          <tr style="height: 10pt;"><td colspan="10"></td></tr>
          <tr x:autofilter="all" x:autofilterrange="A5:J${lastRow}">
            <th>#</th>
            <th>${isAr ? 'الرقم التسلسلي' : 'Serial ID'}</th>
            <th>${isAr ? 'البند والتخصص' : 'Discipline'}</th>
            <th>${isAr ? 'الموقع' : 'Location Zone'}</th>
            <th>${isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
            <th>${isAr ? 'التفاصيل الفنية' : 'Technical Details'}</th>
            <th>${isAr ? 'الحالة' : 'Status'}</th>
            <th>${isAr ? 'تاريخ الرصد' : 'Created Date'}</th>
            <th>${isAr ? 'تاريخ الإغلاق' : 'Closed Date'}</th>
            <th>${isAr ? 'الصور المرفقة' : 'Attached Photos'}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob(['\uFEFF' + htmlContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.xls') ? filename : `${filename}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportHtmlToWordDoc = (
  innerHtml: string,
  filename = 'GEM-Document.doc',
  options?: { dir?: 'rtl' | 'ltr'; orientation?: 'portrait' | 'landscape'; fontFamily?: string }
) => {
  const dir = options?.dir || 'rtl';
  const orient = options?.orientation || 'portrait';
  const font = options?.fontFamily || "'Cairo', 'Calibri', Arial, sans-serif";
  const pageSize = orient === 'landscape' ? '29.7cm 21cm' : '21cm 29.7cm';

  const wordDocHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
      <title>${filename}</title>
      <!--[if gte mso 9]>
      <xml>
        <w:WordDocument>
          <w:View>Print</w:View>
          <w:Zoom>100</w:Zoom>
          <w:DoNotOptimizeForBrowser/>
        </w:WordDocument>
      </xml>
      <![endif]-->
      <style>
        @page Section1 {
          size: ${pageSize};
          mso-page-orientation: ${orient};
          margin: 1.5cm 1.5cm 1.8cm 1.5cm;
        }
        div.Section1 { page: Section1; }
        body {
          font-family: ${font};
          color: #111827;
          margin: 0;
          padding: 0;
          direction: ${dir};
        }
        table { border-collapse: collapse; width: 100%; }
        img { max-width: 100%; }
      </style>
    </head>
    <body dir="${dir}">
      <div class="Section1">
        ${innerHtml}
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(['\uFEFF' + wordDocHtml], { type: 'application/msword;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportObservationsToWordDoc = async (
  observations: Observation[],
  disciplines: Discipline[],
  project?: { projectNameAr?: string; projectNameEn?: string; drawingNumber?: string },
  language: 'ar' | 'en' = 'ar'
) => {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map(d => [d.id, d]));

  const [gemLogoData, hillLogoData] = await Promise.all([
    resolveImageAsDataUrl('/assets/aistudio/gem_official_logo.jpg', 280),
    resolveImageAsDataUrl('/assets/aistudio/hill_ehaf_official_logo.jpg', 220),
  ]);

  const resolvedRows = await Promise.all(
    observations.map(async (obs) => {
      const photos = await Promise.all(
        (obs.photos || []).slice(0, 2).map((p) =>
          resolveImageAsDataUrl(p.markedUpUrl || p.annotatedUrl || p.originalUrl, 450)
        )
      );
      return { obs, photos };
    })
  );

  const escapeHtml = (str: string) =>
    (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const rowsHtml = resolvedRows.map(({ obs, photos }, idx) => {
    const disc = discMap.get(obs.disciplineId);
    const statusLabel = getStatusLabel(obs.status);
    const photosMarkup = photos.filter(Boolean).map(src =>
      `<img src="${src}" width="150" height="105" style="border:1px solid #cbd5e1; margin:2px;" />`
    ).join(' ');

    return `
      <tr style="background-color:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #cbd5e1; padding:6px; font-family:Consolas,monospace; font-weight:bold; text-align:center;">${escapeHtml(obs.serialNumber)}</td>
        <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; text-align:center;">${escapeHtml(disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId)}</td>
        <td style="border:1px solid #cbd5e1; padding:6px;">${escapeHtml(obs.locationZone)}</td>
        <td style="border:1px solid #cbd5e1; padding:6px;">
          <div style="font-weight:bold; color:#0f2237;">${escapeHtml(obs.title)}</div>
          ${obs.description ? `<div style="font-size:10px; color:#475569; margin-top:3px;">${escapeHtml(obs.description)}</div>` : ''}
        </td>
        <td style="border:1px solid #cbd5e1; padding:6px; text-align:center; font-size:10px;">
          <div>${escapeHtml(obs.createdAt || '-')}</div>
          ${obs.closedAt ? `<div style="color:#059669; font-weight:bold;">${isAr ? 'إغلاق:' : 'Closed:'} ${escapeHtml(obs.closedAt)}</div>` : ''}
        </td>
        <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${photosMarkup || '-'}</td>
        <td style="border:1px solid #cbd5e1; padding:6px; text-align:center; font-weight:bold;">${isAr ? statusLabel.textAr : statusLabel.textEn}</td>
      </tr>
    `;
  }).join('');

  const bodyHtml = `
    <table style="border:2px solid #0f2237; margin-bottom:14px;" dir="ltr">
      <tr>
        <td style="width:25%; text-align:left; padding:8px;"><img src="${gemLogoData}" height="56" /></td>
        <td style="width:50%; text-align:center; padding:8px;">
          <div style="font-size:16px; font-weight:bold; color:#0f2237;">
            ${isAr ? 'سجل حصر الملاحظات والاستلامات الميدانية' : 'OFFICIAL SITE OBSERVATION PUNCH LIST'}
          </div>
          <div style="font-size:11px; color:#475569; margin-top:4px;">
            ${isAr ? `اللوحة: ${escapeHtml(project?.drawingNumber || '')}` : `Drawing No.: ${escapeHtml(project?.drawingNumber || '')}`}
          </div>
        </td>
        <td style="width:25%; text-align:right; padding:8px;"><img src="${hillLogoData}" height="38" /></td>
      </tr>
    </table>
    <table style="width:100%; border-collapse:collapse; font-size:11px;" dir="${isAr ? 'rtl' : 'ltr'}">
      <thead>
        <tr style="background-color:#0f2237; color:#ffffff;">
          <th style="border:1px solid #0f2237; padding:7px;">#</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الرقم' : 'Serial ID'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'التخصص' : 'Discipline'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الموقع' : 'Zone'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'وصف الملاحظة' : 'Observation Description'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'تاريخ الرصد / الإغلاق' : 'Dates'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الصور المرفقة' : 'Photos'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الحالة' : 'Status'}</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  exportHtmlToWordDoc(bodyHtml, `GEM-Punch-List-${new Date().toISOString().slice(0, 10)}.doc`, {
    dir: isAr ? 'rtl' : 'ltr',
    orientation: 'landscape',
  });
};

export const exportToCSV = (
  observations: Observation[],
  disciplines: Discipline[],
  filename = 'GEM-Construction-Snags.csv',
  language: 'ar' | 'en' = 'ar'
) => {
  const isAr = language === 'ar';
  const discMap = new Map(disciplines.map(d => [d.id, isAr ? d.nameAr : d.nameEn]));

  const headers = isAr
    ? ['الرقم التسلسلي', 'البند والتخصص', 'الموقع', 'وصف الملاحظة', 'التفاصيل الفنية', 'الحالة', 'تاريخ الرصد', 'عدد الصور']
    : ['Serial ID', 'Discipline', 'Zone', 'Observation Description', 'Technical Details', 'Status', 'Created Date', 'Photos Count'];

  const rows = observations.map(obs => {
    const discName = discMap.get(obs.disciplineId) || obs.disciplineId;
    const statusObj = getStatusLabel(obs.status);
    const statusLabel = isAr ? statusObj.textAr : statusObj.textEn;

    return [
      `"${obs.serialNumber}"`,
      `"${discName}"`,
      `"${(obs.locationZone || '').replace(/"/g, '""')}"`,
      `"${obs.title.replace(/"/g, '""')}"`,
      `"${(obs.description || '').replace(/"/g, '""')}"`,
      `"${statusLabel}"`,
      `"${obs.createdAt}"`,
      `"${obs.photos?.length || 0}"`,
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);

  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportToJSON = (data: any, filename?: string) => {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename || `GEM-Portable-Database-${new Date().toISOString().slice(0, 10)}.gemdata`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

async function buildAnnotatedPlanCanvas(
  imageUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  projectName: string,
  drawingNumber: string
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageUrl;

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 2400;
      canvas.height = img.naturalHeight || 1600;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context failed'));
        return;
      }

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const discMap = new Map(disciplines.map(d => [d.id, d]));

      observations.forEach(obs => {
        const disc = discMap.get(obs.disciplineId);
        const pinColor = disc ? disc.color : '#e11d48';

        if (obs.annotationShape && obs.annotationShape.points?.length > 0) {
          const shape = obs.annotationShape;
          const sColor =
            shape.strokeColor ||
            (shape.kind === 'water_area' ? '#0284c7' : shape.kind === 'highlight_area' ? '#eab308' : pinColor);
          const fColor = shape.fillColor || sColor;
          const fillOp = shape.fillOpacity ?? 0.24;
          const strokeOp = shape.strokeOpacity ?? 1;
          const pts = shape.points.map(pt => ({
            px: (pt.x / 100) * canvas.width,
            py: (pt.y / 100) * canvas.height,
          }));

          ctx.save();
          ctx.strokeStyle = hexToRgba(sColor, strokeOp);
          ctx.fillStyle = hexToRgba(fColor, fillOp);
          ctx.lineWidth = Math.max(3, (shape.strokeWidth || 2.5) * 2);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          if (shape.lineStyle === 'dashed' || shape.kind === 'cloud') {
            ctx.setLineDash([14, 9]);
          } else if (shape.lineStyle === 'dotted') {
            ctx.setLineDash([4, 8]);
          }
          if (shape.hasGlow) {
            ctx.shadowColor = sColor;
            ctx.shadowBlur = 18;
          }

          if ((shape.kind === 'rect' || shape.kind === 'highlight_area' || shape.kind === 'water_area' || shape.kind === 'cloud') && pts.length >= 2) {
            const x = Math.min(pts[0].px, pts[1].px);
            const y = Math.min(pts[0].py, pts[1].py);
            const w = Math.abs(pts[1].px - pts[0].px);
            const h = Math.abs(pts[1].py - pts[0].py);
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
          } else if (shape.kind === 'circle' && pts.length >= 2) {
            const r = Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py);
            ctx.beginPath();
            ctx.arc(pts[0].px, pts[0].py, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (shape.kind === 'line' && pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0].px, pts[0].py);
            ctx.lineTo(pts[1].px, pts[1].py);
            ctx.stroke();
          } else if (shape.kind === 'arrow' && pts.length >= 2) {
            const [p0, p1] = pts;
            const angle = Math.atan2(p1.py - p0.py, p1.px - p0.px);
            const headLen = Math.max(20, ctx.lineWidth * 4.2);
            ctx.beginPath();
            ctx.moveTo(p0.px, p0.py);
            ctx.lineTo(p1.px, p1.py);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(p1.px, p1.py);
            ctx.lineTo(p1.px - headLen * Math.cos(angle - Math.PI / 6), p1.py - headLen * Math.sin(angle - Math.PI / 6));
            ctx.lineTo(p1.px - headLen * Math.cos(angle + Math.PI / 6), p1.py - headLen * Math.sin(angle + Math.PI / 6));
            ctx.closePath();
            ctx.fillStyle = hexToRgba(sColor, strokeOp);
            ctx.fill();
          } else if (shape.kind === 'freehand' && pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0].px, pts[0].py);
            pts.slice(1).forEach(p => ctx.lineTo(p.px, p.py));
            ctx.stroke();
          } else if (shape.kind === 'polygon' && pts.length >= 3) {
            ctx.beginPath();
            ctx.moveTo(pts[0].px, pts[0].py);
            pts.slice(1).forEach(p => ctx.lineTo(p.px, p.py));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (shape.kind === 'text' && pts.length >= 1 && (shape.textContent || shape.text)) {
            const pxFont = Math.max(18, Math.round((shape.fontSize || 2.2) * 10));
            ctx.font = `bold ${pxFont}px Arial, sans-serif`;
            ctx.fillStyle = hexToRgba(sColor, strokeOp);
            ctx.fillText(shape.textContent || shape.text || '', pts[0].px, pts[0].py);
          }
          ctx.restore();
        }

        const posX = (obs.pin.x / 100) * canvas.width;
        const posY = (obs.pin.y / 100) * canvas.height;

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;

        ctx.beginPath();
        ctx.arc(posX, posY, 18, 0, Math.PI * 2);
        ctx.fillStyle = pinColor;
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(posX, posY, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.restore();
        ctx.font = 'bold 14px Arial, sans-serif';
        const labelText = obs.pinCustomText ? `${obs.serialNumber} · ${obs.pinCustomText}` : obs.serialNumber;
        const textMetrics = ctx.measureText(labelText);
        const boxWidth = textMetrics.width + 16;
        const boxHeight = 24;

        ctx.fillStyle = '#0f172a';
        ctx.roundRect(posX - boxWidth / 2, posY - 46, boxWidth, boxHeight, 6);
        ctx.fill();
        ctx.strokeStyle = pinColor;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, posX, posY - 34);
      });

      // Top logo banner stamp
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.roundRect(canvas.width - 500, 20, 480, 100, 10);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(projectName, canvas.width - 30, 50);
      ctx.font = 'bold 13px Arial';
      ctx.fillStyle = '#b45309';
      ctx.fillText('Hill International · EHAF Consulting Engineers', canvas.width - 30, 75);
      ctx.font = '12px monospace';
      ctx.fillStyle = '#475569';
      ctx.fillText(`DWG: ${drawingNumber} · TOTAL PINS: ${observations.length}`, canvas.width - 30, 98);

      resolve(canvas);
    };

    img.onerror = (e) => reject(e);
  });
}

export const exportPlanWithPins = async (
  imageUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  projectName: string,
  drawingNumber: string
): Promise<void> => {
  const canvas = await buildAnnotatedPlanCanvas(imageUrl, observations, disciplines, projectName, drawingNumber);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `GEM-Marked-Layout-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const exportPlanToPdf = async (
  imageUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  projectName: string,
  drawingNumber: string
): Promise<void> => {
  const canvas = await buildAnnotatedPlanCanvas(imageUrl, observations, disciplines, projectName, drawingNumber);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const b64 = jpegDataUrl.split(',')[1];
  const binStr = atob(b64);
  const imgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    imgBytes[i] = binStr.charCodeAt(i);
  }

  const pageW = 842; // A3-ratio wide landscape pt
  const pageH = Math.round((pageW * canvas.height) / canvas.width);
  const encoder = new TextEncoder();

  const headerStr = `%PDF-1.4\n%\xFF\xFF\xFF\xFF\n`;
  const obj1 = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const obj2 = `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`;
  const obj3 = `3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 4 0 R >> >> /MediaBox [0 0 ${pageW} ${pageH}] /Contents 5 0 R >>\nendobj\n`;
  const obj4Head = `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`;
  const obj4Foot = `\nendstream\nendobj\n`;
  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  const obj5 = `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushText = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushText(headerStr);
  offsets.push(cursor); pushText(obj1);
  offsets.push(cursor); pushText(obj2);
  offsets.push(cursor); pushText(obj3);
  offsets.push(cursor); pushText(obj4Head); pushBytes(imgBytes); pushText(obj4Foot);
  offsets.push(cursor); pushText(obj5);

  const xrefOffset = cursor;
  let xref = `xref\n0 6\n0000000000 65535 f \n`;
  offsets.forEach(off => {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  });
  xref += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  pushText(xref);

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const pdfBytes = new Uint8Array(totalLen);
  let pos = 0;
  chunks.forEach(c => {
    pdfBytes.set(c, pos);
    pos += c.length;
  });

  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `GEM-Marked-Plan-${drawingNumber || 'Layout'}-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
