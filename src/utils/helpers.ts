import { Discipline, Observation, ObservationPriority, ObservationStatus, PinAnnotationShape, ProjectMetadata } from '../types';
import { filterObservations, partitionObservations, type ObservationGroupBy } from './observationFilters';
import { isObservationOverdue } from './slaTracker';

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

export const sortObservationPhotos = (photos?: Observation['photos']) => {
  if (!Array.isArray(photos) || photos.length === 0) return [];
  const rank = (st?: string) => (st === 'before' || !st ? 0 : st === 'after' ? 1 : 2);
  return [...photos].sort((a, b) => rank(a.stage) - rank(b.stage));
};

export const selectObservationPhotosForPrint = (
  photos?: Observation['photos'],
  photoMode: 'first' | 'all' = 'first'
) => {
  const sorted = sortObservationPhotos(photos);
  if (sorted.length === 0) return [];
  if (photoMode === 'first') return [sorted[0]];
  return sorted;
};

export const exportToRichExcel = async (
  observations: Observation[],
  disciplines: Discipline[],
  project?: { projectNameAr?: string; projectNameEn?: string; drawingNumber?: string },
  filename = 'GEM-Official-Punch-List.xls',
  language: 'ar' | 'en' = 'ar',
  options?: { photoMode?: 'first' | 'all' }
) => {
  const isAr = language === 'ar';
  const photoMode: 'first' | 'all' = options?.photoMode || 'first';
  const discMap = new Map(disciplines.map(d => [d.id, d]));

  // Pre-resolve official logo for embedded viewing in Excel
  const gemLogoData = await resolveImageAsDataUrl((project as Partial<ProjectMetadata>)?.logoUrl || '/assets/aistudio/gem_official_logo.jpg', 260);

  const resolvedRows = await Promise.all(
    observations.map(async (obs) => {
      const picked = selectObservationPhotosForPrint(obs.photos, photoMode);
      const photos = await Promise.all(
        picked.map((p) =>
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
    else if (obs.status === 'verified') statusBg = '#0d9488';
    else if (obs.status === 'closed') statusBg = '#059669';
    else if (obs.status === 'reopened') statusBg = '#7e22ce';
    else if (obs.status === 'disputed') statusBg = '#9f1239';

    const photosHtml = photos.filter(Boolean).map(src =>
      `<div style="margin-bottom:4px;"><img src="${src}" width="128" height="86" style="border:1px solid #cbd5e1; display:block; margin:0 auto;" /></div>`
    ).join('');

    const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    const rowHeight = photos.length > 0 ? `${Math.max(96, photos.length * 92)}pt` : '34pt';

    return `
      <tr style="background-color: ${rowBg}; height: ${rowHeight};">
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #64748b;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: Consolas, monospace; font-weight: bold; text-align: center; color: #0f2237;">${escapeHtml(obs.serialNumber)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; background-color: ${discColor}; color: #ffffff; font-weight: bold; font-size: 11px;">
          ${escapeHtml(discName)}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #0f2237;">${escapeHtml(obs.subDiscipline || '-')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold; color: #1e293b;">${escapeHtml(obs.locationZone)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold; color: #0f2237;">${escapeHtml(obs.title)}${obs.description ? `<div style="font-weight:normal; color:#334155; font-size:10px; margin-top:3px;">${escapeHtml(obs.description)}</div>` : ''}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; vertical-align: middle;">
          ${photosHtml || `<span style="color:#94a3b8; font-size:10px;">${isAr ? 'لا توجد صور' : 'No photos'}</span>`}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; background-color: ${statusBg}; color: #ffffff; font-weight: bold; font-size: 11px;">
          ${isAr ? statusLabel.textAr : statusLabel.textEn}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-family: Consolas, monospace; white-space: nowrap;">${escapeHtml(obs.createdAt || '-')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-family: Consolas, monospace; white-space: nowrap; color: ${obs.closedAt ? '#059669' : '#94a3b8'}; font-weight: bold;">${escapeHtml(obs.closedAt || '-')}</td>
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
          <col width="115" />
          <col width="115" />
          <col width="145" />
          <col width="320" />
          <col width="280" />
          <col width="110" />
          <col width="105" />
          <col width="105" />
        </colgroup>
        <thead>
          <tr style="height: 54pt; background-color: #ffffff;">
            <td colspan="2" style="border: 1px solid #cbd5e1; text-align: center; padding: 4px;">
              ${gemLogoData ? `<img src="${gemLogoData}" height="52" />` : ''}
            </td>
            <td colspan="8" style="border: 1px solid #cbd5e1; text-align: center; padding: 6px;">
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
            <th>${isAr ? 'ID' : 'Serial ID'}</th>
            <th>${isAr ? 'البند' : 'Discipline'}</th>
            <th>${isAr ? 'نوع البند' : 'Sub-Discipline'}</th>
            <th>${isAr ? 'الموقع' : 'Location'}</th>
            <th>${isAr ? 'الوصف' : 'Description'}</th>
            <th>${isAr ? 'الصور' : 'Photos'}</th>
            <th>${isAr ? 'الحالة' : 'Status'}</th>
            <th>${isAr ? 'تاريخ الرصد' : 'Created Date'}</th>
            <th>${isAr ? 'تاريخ الإغلاق' : 'Closed Date'}</th>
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
  language: 'ar' | 'en' = 'ar',
  options?: { photoMode?: 'first' | 'all'; groupBy?: ObservationGroupBy; onlyOverdue?: boolean }
) => {
  const isAr = language === 'ar';
  const photoMode: 'first' | 'all' = options?.photoMode || 'first';
  const groupBy: ObservationGroupBy = options?.groupBy || 'none';
  const onlyOverdue = Boolean(options?.onlyOverdue);
  const filteredObs = onlyOverdue
    ? filterObservations(observations, { onlyOverdue: true })
    : observations;
  const partitions = partitionObservations(filteredObs, groupBy, disciplines, language);
  const discMap = new Map(disciplines.map(d => [d.id, d]));

  const gemLogoData = await resolveImageAsDataUrl((project as Partial<ProjectMetadata>)?.logoUrl || '/assets/aistudio/gem_official_logo.jpg', 280);

  const escapeHtml = (str: string) =>
    (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const resolvedPartitions = await Promise.all(
    partitions.map(async (group) => ({
      ...group,
      rows: await Promise.all(
        group.items.map(async (obs) => {
          const picked = selectObservationPhotosForPrint(obs.photos, photoMode);
          const photos = await Promise.all(
            picked.map(async (p) => ({
              stage: p.stage,
              src: await resolveImageAsDataUrl(p.markedUpUrl || p.annotatedUrl || p.originalUrl, 450),
            }))
          );
          return { obs, photos };
        })
      ),
    }))
  );

  let rowIdx = 0;
  const rowsHtml = resolvedPartitions
    .filter((g) => g.rows.length > 0)
    .map((group) => {
      const groupBanner =
        groupBy !== 'none'
          ? `<tr><td colspan="9" style="background-color:#e2e8f0; color:#0f2237; font-weight:bold; padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(group.label)} (${group.rows.length})</td></tr>`
          : '';
      const itemRows = group.rows
        .map(({ obs, photos }) => {
          rowIdx += 1;
          const disc = discMap.get(obs.disciplineId);
          const statusLabel = getStatusLabel(obs.status);
          const overdue = isObservationOverdue(obs);
          const photosMarkup = photos
            .filter((p) => Boolean(p.src))
            .map((p) => {
              const badgeText =
                p.stage === 'after'
                  ? isAr ? 'بعد' : 'After'
                  : p.stage === 'reopen'
                  ? isAr ? 'إعادة فتح' : 'Re-open'
                  : isAr ? 'قبل' : 'Before';
              const badgeColor = p.stage === 'after' ? '#059669' : p.stage === 'reopen' ? '#ea580c' : '#d97706';
              return `<div style="display:block; margin:4px auto; text-align:center;"><div style="font-size:9px; font-weight:bold; color:${badgeColor}; margin-bottom:2px;">${badgeText}</div><img src="${p.src}" width="140" height="96" style="border:1px solid #cbd5e1; display:block; margin:0 auto;" /></div>`;
            })
            .join('');

          const assigneeHtml =
            obs.assignedTo || obs.contractor
              ? `<div style="font-size:9.5px; color:#334155; margin-top:2px;">${isAr ? 'المسؤول:' : 'Assignee:'} ${escapeHtml(obs.assignedTo || obs.contractor || '')}</div>`
              : '';
          const overdueHtml = overdue
            ? `<div style="font-size:9px; color:#b91c1c; font-weight:bold; margin-top:2px;">${isAr ? '⚠ متأخرة' : '⚠ OVERDUE'}</div>`
            : '';
          const dueHtml = obs.dueDate
            ? `<div style="color:${overdue ? '#b91c1c' : '#475569'}; font-weight:${overdue ? 'bold' : 'normal'};">${isAr ? 'الاستحقاق:' : 'Due:'} ${escapeHtml(obs.dueDate)}</div>`
            : '';

          return `
            <tr style="background-color:${rowIdx % 2 === 1 ? '#ffffff' : '#f8fafc'};">
              <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${rowIdx}</td>
              <td style="border:1px solid #cbd5e1; padding:6px; font-family:Consolas,monospace; font-weight:bold; text-align:center;">${escapeHtml(obs.serialNumber)}</td>
              <td style="border:1px solid #cbd5e1; padding:6px; font-weight:bold; text-align:center;">${escapeHtml(disc ? (isAr ? disc.nameAr : disc.nameEn) : obs.disciplineId)}</td>
              <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${escapeHtml(obs.subDiscipline || '-')}</td>
              <td style="border:1px solid #cbd5e1; padding:6px;">${escapeHtml(obs.locationZone)}</td>
              <td style="border:1px solid #cbd5e1; padding:6px;">
                <div style="font-weight:bold; color:#0f2237;">${escapeHtml(obs.title)}</div>
                ${obs.description ? `<div style="font-size:10px; color:#475569; margin-top:3px;">${escapeHtml(obs.description)}</div>` : ''}
                ${assigneeHtml}
              </td>
              <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${photosMarkup || '-'}</td>
              <td style="border:1px solid #cbd5e1; padding:6px; text-align:center; font-weight:bold;">${isAr ? statusLabel.textAr : statusLabel.textEn}${overdueHtml}</td>
              <td style="border:1px solid #cbd5e1; padding:6px; text-align:center; font-size:10px;">
                <div>${escapeHtml(obs.createdAt || '-')}</div>
                ${dueHtml}
                ${obs.closedAt ? `<div style="color:#059669; font-weight:bold;">${isAr ? 'إغلاق:' : 'Closed:'} ${escapeHtml(obs.closedAt)}</div>` : ''}
              </td>
            </tr>
          `;
        })
        .join('');
      return `${groupBanner}${itemRows}`;
    })
    .join('');

  const bodyHtml = `
    <table style="border:2px solid #0f2237; margin-bottom:14px;" dir="ltr">
      <tr>
        <td style="width:25%; text-align:left; padding:8px;">${gemLogoData ? `<img src="${gemLogoData}" height="56" />` : ''}</td>
        <td style="width:50%; text-align:center; padding:8px;">
          <div style="font-size:16px; font-weight:bold; color:#0f2237;">
            ${isAr ? 'سجل حصر الملاحظات والاستلامات الميدانية' : 'OFFICIAL SITE OBSERVATION PUNCH LIST'}
          </div>
          <div style="font-size:11px; color:#475569; margin-top:4px;">
            ${isAr ? `اللوحة: ${escapeHtml(project?.drawingNumber || '')}` : `Drawing No.: ${escapeHtml(project?.drawingNumber || '')}`}
          </div>
        </td>
        <td style="width:25%; text-align:right; padding:8px; font-size:11px; font-weight:bold; color:#0f2237;">
          ${escapeHtml(isAr ? project?.projectNameAr || 'المتحف المصري الكبير' : project?.projectNameEn || 'Grand Egyptian Museum')}
        </td>
      </tr>
    </table>
    <table style="width:100%; border-collapse:collapse; font-size:11px;" dir="${isAr ? 'rtl' : 'ltr'}">
      <thead>
        <tr style="background-color:#0f2237; color:#ffffff;">
          <th style="border:1px solid #0f2237; padding:7px;">#</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'ID' : 'Serial ID'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'البند' : 'Discipline'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'نوع البند' : 'Sub-Discipline'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الموقع' : 'Zone'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الوصف' : 'Description'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الصور' : 'Photos'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'الحالة' : 'Status'}</th>
          <th style="border:1px solid #0f2237; padding:7px;">${isAr ? 'تاريخ الرصد / الإغلاق' : 'Dates'}</th>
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

export function buildRevisionCloudPath(x: number, y: number, w: number, h: number): string {
  const safeW = Math.max(1.5, w);
  const safeH = Math.max(1.5, h);
  const segX = Math.max(3, Math.min(8, Math.round(safeW / 2.2)));
  const segY = Math.max(2, Math.min(6, Math.round(safeH / 2.2)));
  const dx = safeW / segX;
  const dy = safeH / segY;
  const rx = dx * 0.55;
  const ry = dy * 0.55;
  const parts: string[] = [`M ${x.toFixed(2)} ${y.toFixed(2)}`];
  for (let i = 0; i < segX; i++) {
    const nx = x + (i + 1) * dx;
    parts.push(`A ${rx.toFixed(2)} ${(dx * 0.48).toFixed(2)} 0 0 1 ${nx.toFixed(2)} ${y.toFixed(2)}`);
  }
  for (let j = 0; j < segY; j++) {
    const ny = y + (j + 1) * dy;
    parts.push(`A ${(dy * 0.48).toFixed(2)} ${ry.toFixed(2)} 0 0 1 ${(x + safeW).toFixed(2)} ${ny.toFixed(2)}`);
  }
  for (let i = segX - 1; i >= 0; i--) {
    const nx = x + i * dx;
    parts.push(`A ${rx.toFixed(2)} ${(dx * 0.48).toFixed(2)} 0 0 1 ${nx.toFixed(2)} ${(y + safeH).toFixed(2)}`);
  }
  for (let j = segY - 1; j >= 0; j--) {
    const ny = y + j * dy;
    parts.push(`A ${(dy * 0.48).toFixed(2)} ${ry.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${ny.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function drawCanvasRevisionCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const safeW = Math.max(24, w);
  const safeH = Math.max(20, h);
  const segX = Math.max(3, Math.min(8, Math.round(safeW / 55)));
  const segY = Math.max(2, Math.min(6, Math.round(safeH / 55)));
  const stepX = safeW / segX;
  const stepY = safeH / segY;
  ctx.beginPath();
  for (let i = 0; i < segX; i++) {
    ctx.arc(x + stepX * i + stepX / 2, y, stepX / 2, Math.PI, 0, false);
  }
  for (let j = 0; j < segY; j++) {
    ctx.arc(x + safeW, y + stepY * j + stepY / 2, stepY / 2, -Math.PI / 2, Math.PI / 2, false);
  }
  for (let i = segX - 1; i >= 0; i--) {
    ctx.arc(x + stepX * i + stepX / 2, y + safeH, stepX / 2, 0, Math.PI, false);
  }
  for (let j = segY - 1; j >= 0; j--) {
    ctx.arc(x, y + stepY * j + stepY / 2, stepY / 2, Math.PI / 2, -Math.PI / 2, false);
  }
  ctx.closePath();
}

function createCanvasHatchPattern(
  ctx: CanvasRenderingContext2D,
  hatch: 'diagonal' | 'cross' | 'dots',
  color: string,
  alpha: number
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 18;
  tile.height = 18;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.strokeStyle = hexToRgba(color, Math.min(0.85, Math.max(0.3, alpha + 0.25)));
  tctx.fillStyle = hexToRgba(color, Math.min(0.85, Math.max(0.3, alpha + 0.25)));
  tctx.lineWidth = 2;
  if (hatch === 'diagonal') {
    tctx.beginPath();
    tctx.moveTo(0, 18);
    tctx.lineTo(18, 0);
    tctx.stroke();
  } else if (hatch === 'cross') {
    tctx.beginPath();
    tctx.moveTo(0, 0);
    tctx.lineTo(18, 18);
    tctx.moveTo(18, 0);
    tctx.lineTo(0, 18);
    tctx.stroke();
  } else {
    tctx.beginPath();
    tctx.arc(9, 9, 2.3, 0, Math.PI * 2);
    tctx.fill();
  }
  return ctx.createPattern(tile, 'repeat');
}

function drawVectorShapeOnPlanCanvas(
  ctx: CanvasRenderingContext2D,
  shape: PinAnnotationShape,
  canvasWidth: number,
  canvasHeight: number,
  fallbackColor: string,
  fallbackLabel: string,
  blueprintWidthMeters?: number
): void {
  if (!shape || shape.kind === 'pin' || !shape.points?.length) return;
  const sColor =
    shape.strokeColor ||
    (shape.kind === 'water_area' ? '#0284c7' : shape.kind === 'highlight_area' ? '#eab308' : fallbackColor);
  const fColor = shape.fillColor || sColor;
  const fillOp = shape.fillOpacity ?? 0.24;
  const strokeOp = shape.strokeOpacity ?? 1;
  const pts = shape.points.map(pt => ({
    px: (pt.x / 100) * canvasWidth,
    py: (pt.y / 100) * canvasHeight,
  }));

  ctx.save();
  ctx.strokeStyle = hexToRgba(sColor, strokeOp);
  const hatchKind = shape.kind === 'water_area' ? 'cross' : shape.hatch && shape.hatch !== 'none' ? shape.hatch : null;
  const hatchPattern = hatchKind ? createCanvasHatchPattern(ctx, hatchKind, fColor, fillOp) : null;
  ctx.fillStyle = hatchPattern || hexToRgba(fColor, fillOp);
  ctx.lineWidth = Math.max(3, (shape.strokeWidth || 2.5) * 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.lineStyle === 'dashed') {
    ctx.setLineDash([14, 9]);
  } else if (shape.lineStyle === 'dotted') {
    ctx.setLineDash([4, 8]);
  } else if (shape.lineStyle === 'dash_dot') {
    ctx.setLineDash([16, 6, 4, 6]);
  }
  if (shape.hasGlow) {
    ctx.shadowColor = sColor;
    ctx.shadowBlur = 18;
  }

  if ((shape.kind === 'rect' || shape.kind === 'highlight_area' || shape.kind === 'water_area') && pts.length >= 2) {
    const x = Math.min(pts[0].px, pts[1].px);
    const y = Math.min(pts[0].py, pts[1].py);
    const w = Math.abs(pts[1].px - pts[0].px);
    const h = Math.abs(pts[1].py - pts[0].py);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  } else if (shape.kind === 'cloud' && pts.length >= 2) {
    const x = Math.min(pts[0].px, pts[1].px);
    const y = Math.min(pts[0].py, pts[1].py);
    const w = Math.abs(pts[1].px - pts[0].px);
    const h = Math.abs(pts[1].py - pts[0].py);
    drawCanvasRevisionCloud(ctx, x, y, w, h);
    ctx.fill();
    ctx.stroke();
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
  } else if (shape.kind === 'callout' && pts.length >= 2) {
    const [p0, p1] = pts;
    const angle = Math.atan2(p1.py - p0.py, p1.px - p0.px);
    const headLen = Math.max(18, ctx.lineWidth * 3.6);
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

    const label = shape.textContent || shape.text || fallbackLabel || 'Note';
    ctx.font = `bold ${Math.max(18, Math.round((shape.fontSize || 2.0) * 10))}px Arial, sans-serif`;
    const bw = Math.max(110, ctx.measureText(label).width + 26);
    const bh = 36;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(p0.px - bw / 2, p0.py - bh / 2, bw, bh, 8);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(sColor, strokeOp);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p0.px, p0.py);
  } else if (shape.kind === 'freehand' && pts.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    pts.slice(1).forEach(p => ctx.lineTo(p.px, p.py));
    ctx.stroke();
  } else if ((shape.kind === 'polygon' || shape.kind === 'area_measure') && pts.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    pts.slice(1).forEach(p => ctx.lineTo(p.px, p.py));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (shape.kind === 'area_measure') {
      const cx = pts.reduce((s, p) => s + p.px, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.py, 0) / pts.length;
      const areaLabel =
        shape.textContent ||
        computeCalibratedAreaLabel(shape.points, blueprintWidthMeters, canvasWidth / Math.max(1, canvasHeight), true);
      ctx.font = 'bold 16px monospace';
      const tw = ctx.measureText(areaLabel).width + 18;
      ctx.fillStyle = '#0f2237';
      ctx.fillRect(cx - tw / 2, cy - 13, tw, 26);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - tw / 2, cy - 13, tw, 26);
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(areaLabel, cx, cy);
    }
  } else if (shape.kind === 'triangle' && pts.length >= 2) {
    const topX = (pts[0].px + pts[1].px) / 2;
    const topY = Math.min(pts[0].py, pts[1].py);
    const botY = Math.max(pts[0].py, pts[1].py);
    const leftX = Math.min(pts[0].px, pts[1].px);
    const rightX = Math.max(pts[0].px, pts[1].px);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(leftX, botY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape.kind === 'double_arrow' && pts.length >= 2) {
    const [p0, p1] = pts;
    const angle = Math.atan2(p1.py - p0.py, p1.px - p0.px);
    const headLen = Math.max(18, ctx.lineWidth * 3.8);
    ctx.beginPath();
    ctx.moveTo(p0.px, p0.py);
    ctx.lineTo(p1.px, p1.py);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = hexToRgba(sColor, strokeOp);
    ctx.beginPath();
    ctx.moveTo(p1.px, p1.py);
    ctx.lineTo(p1.px - headLen * Math.cos(angle - Math.PI / 6), p1.py - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(p1.px - headLen * Math.cos(angle + Math.PI / 6), p1.py - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    const rev = angle + Math.PI;
    ctx.beginPath();
    ctx.moveTo(p0.px, p0.py);
    ctx.lineTo(p0.px - headLen * Math.cos(rev - Math.PI / 6), p0.py - headLen * Math.sin(rev - Math.PI / 6));
    ctx.lineTo(p0.px - headLen * Math.cos(rev + Math.PI / 6), p0.py - headLen * Math.sin(rev + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  } else if (shape.kind === 'ruler' && pts.length >= 2) {
    const [p0, p1] = pts;
    ctx.beginPath();
    ctx.moveTo(p0.px, p0.py);
    ctx.lineTo(p1.px, p1.py);
    ctx.stroke();
    const pctDist = Math.hypot(shape.points[1].x - shape.points[0].x, shape.points[1].y - shape.points[0].y);
    const distLabel = shape.textContent || `${pctDist.toFixed(1)}%`;
    const midX = (p0.px + p1.px) / 2;
    const midY = (p0.py + p1.py) / 2;
    ctx.font = 'bold 16px monospace';
    const tw = ctx.measureText(distLabel).width + 14;
    ctx.fillStyle = '#0f2237';
    ctx.fillRect(midX - tw / 2, midY - 12, tw, 24);
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(distLabel, midX, midY);
  } else if (shape.kind === 'textbox' && pts.length >= 1) {
    const x = pts.length >= 2 ? Math.min(pts[0].px, pts[1].px) : pts[0].px - 90;
    const y = pts.length >= 2 ? Math.min(pts[0].py, pts[1].py) : pts[0].py - 28;
    const w = pts.length >= 2 ? Math.max(120, Math.abs(pts[1].px - pts[0].px)) : 180;
    const h = pts.length >= 2 ? Math.max(44, Math.abs(pts[1].py - pts[0].py)) : 56;
    ctx.fillStyle = hexToRgba(fColor, Math.max(0.82, fillOp));
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    const label = shape.textContent || shape.text || fallbackLabel;
    ctx.font = `bold ${Math.max(16, Math.round((shape.fontSize || 2.0) * 9))}px Arial, sans-serif`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2, w - 12);
  } else if (shape.kind === 'text' && pts.length >= 1 && (shape.textContent || shape.text)) {
    const pxFont = Math.max(18, Math.round((shape.fontSize || 2.2) * 10));
    ctx.font = `bold ${pxFont}px Arial, sans-serif`;
    ctx.fillStyle = hexToRgba(sColor, strokeOp);
    ctx.fillText(shape.textContent || shape.text || '', pts[0].px, pts[0].py);
  } else if (shape.kind === 'ellipse' && pts.length >= 2) {
    const cx = (pts[0].px + pts[1].px) / 2;
    const cy = (pts[0].py + pts[1].py) / 2;
    const rx = Math.max(6, Math.abs(pts[1].px - pts[0].px) / 2);
    const ry = Math.max(6, Math.abs(pts[1].py - pts[0].py) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (shape.kind === 'diamond' && pts.length >= 2) {
    const cx = (pts[0].px + pts[1].px) / 2;
    const cy = (pts[0].py + pts[1].py) / 2;
    const x0 = Math.min(pts[0].px, pts[1].px);
    const x1 = Math.max(pts[0].px, pts[1].px);
    const y0 = Math.min(pts[0].py, pts[1].py);
    const y1 = Math.max(pts[0].py, pts[1].py);
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.lineTo(x1, cy);
    ctx.lineTo(cx, y1);
    ctx.lineTo(x0, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape.kind === 'star' && pts.length >= 2) {
    const cx = (pts[0].px + pts[1].px) / 2;
    const cy = (pts[0].py + pts[1].py) / 2;
    const outerR = Math.max(14, Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py) / 2);
    const innerR = outerR * 0.44;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 === 0 ? outerR : innerR;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape.kind === 'polyline' && pts.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    pts.slice(1).forEach(p => ctx.lineTo(p.px, p.py));
    ctx.stroke();
  } else if (shape.kind === 'centerline' && pts.length >= 2) {
    ctx.save();
    ctx.setLineDash([18, 6, 4, 6]);
    ctx.beginPath();
    ctx.moveTo(pts[0].px, pts[0].py);
    ctx.lineTo(pts[1].px, pts[1].py);
    ctx.stroke();
    ctx.restore();
  } else if (shape.kind === 'dimension' && pts.length >= 2) {
    const [p0, p1] = pts;
    const angle = Math.atan2(p1.py - p0.py, p1.px - p0.px);
    const perp = angle + Math.PI / 2;
    const tick = 10;
    ctx.beginPath();
    ctx.moveTo(p0.px, p0.py);
    ctx.lineTo(p1.px, p1.py);
    ctx.moveTo(p0.px - tick * Math.cos(perp), p0.py - tick * Math.sin(perp));
    ctx.lineTo(p0.px + tick * Math.cos(perp), p0.py + tick * Math.sin(perp));
    ctx.moveTo(p1.px - tick * Math.cos(perp), p1.py - tick * Math.sin(perp));
    ctx.lineTo(p1.px + tick * Math.cos(perp), p1.py + tick * Math.sin(perp));
    ctx.stroke();
    const label = shape.textContent || `${Math.hypot(shape.points[1].x - shape.points[0].x, shape.points[1].y - shape.points[0].y).toFixed(1)}%`;
    const midX = (p0.px + p1.px) / 2;
    const midY = (p0.py + p1.py) / 2;
    ctx.font = 'bold 15px monospace';
    const tw = ctx.measureText(label).width + 14;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(midX - tw / 2, midY - 12, tw, 24);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, midY);
  } else if (shape.kind === 'hazard_zone' && pts.length >= 2) {
    const x = Math.min(pts[0].px, pts[1].px);
    const y = Math.min(pts[0].py, pts[1].py);
    const w = Math.max(20, Math.abs(pts[1].px - pts[0].px));
    const h = Math.max(20, Math.abs(pts[1].py - pts[0].py));
    const pat = createCanvasHatchPattern(ctx, 'diagonal', sColor, Math.max(0.35, fillOp));
    ctx.fillStyle = pat || hexToRgba(sColor, 0.25);
    ctx.fillRect(x, y, w, h);
    ctx.save();
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  } else if (shape.kind === 'check_mark' && pts.length >= 1) {
    const cx = pts.length >= 2 ? (pts[0].px + pts[1].px) / 2 : pts[0].px;
    const cy = pts.length >= 2 ? (pts[0].py + pts[1].py) / 2 : pts[0].py;
    const r = pts.length >= 2 ? Math.max(16, Math.min(48, Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py) / 2)) : 22;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba('#10b981', 0.2);
    ctx.fill();
    ctx.strokeStyle = '#059669';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy + r * 0.05);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.48, cy - r * 0.32);
    ctx.stroke();
  } else if (shape.kind === 'cross_mark' && pts.length >= 1) {
    const cx = pts.length >= 2 ? (pts[0].px + pts[1].px) / 2 : pts[0].px;
    const cy = pts.length >= 2 ? (pts[0].py + pts[1].py) / 2 : pts[0].py;
    const r = pts.length >= 2 ? Math.max(16, Math.min(48, Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py) / 2)) : 22;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba('#dc2626', 0.18);
    ctx.fill();
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.4);
    ctx.lineTo(cx + r * 0.4, cy + r * 0.4);
    ctx.moveTo(cx + r * 0.4, cy - r * 0.4);
    ctx.lineTo(cx - r * 0.4, cy + r * 0.4);
    ctx.stroke();
  } else if (shape.kind === 'stamp_badge' && pts.length >= 1) {
    const x = pts.length >= 2 ? Math.min(pts[0].px, pts[1].px) : pts[0].px - 60;
    const y = pts.length >= 2 ? Math.min(pts[0].py, pts[1].py) : pts[0].py - 20;
    const w = pts.length >= 2 ? Math.max(100, Math.abs(pts[1].px - pts[0].px)) : 120;
    const h = pts.length >= 2 ? Math.max(36, Math.abs(pts[1].py - pts[0].py)) : 40;
    ctx.fillStyle = hexToRgba(sColor, 0.14);
    ctx.strokeStyle = hexToRgba(sColor, strokeOp);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = hexToRgba(sColor, strokeOp);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shape.textContent || 'APPROVED', x + w / 2, y + h / 2, w - 12);
  }
  ctx.restore();
}

export async function buildAnnotatedPlanCanvas(
  imageUrl: string,
  observations: Observation[],
  disciplines: Discipline[],
  projectName: string,
  drawingNumber: string,
  extraFreeShapes: PinAnnotationShape[] = [],
  blueprintWidthMeters?: number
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

      // Render direct sketch/markup layer shapes first
      extraFreeShapes.forEach(freeSh => {
        drawVectorShapeOnPlanCanvas(
          ctx,
          freeSh,
          canvas.width,
          canvas.height,
          '#b47728',
          freeSh.textContent || '',
          blueprintWidthMeters
        );
      });

      observations.forEach(obs => {
        const disc = discMap.get(obs.disciplineId);
        const pinColor = disc ? disc.color : '#e11d48';
        const obsLabel = obs.pinCustomText || obs.serialNumber;

        if (obs.annotationShape && obs.annotationShape.points?.length > 0) {
          drawVectorShapeOnPlanCanvas(
            ctx,
            obs.annotationShape,
            canvas.width,
            canvas.height,
            pinColor,
            obsLabel,
            blueprintWidthMeters
          );
        }
        if (Array.isArray(obs.extraShapes)) {
          obs.extraShapes.forEach(extraSh => {
            drawVectorShapeOnPlanCanvas(
              ctx,
              extraSh,
              canvas.width,
              canvas.height,
              pinColor,
              obsLabel,
              blueprintWidthMeters
            );
          });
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
      ctx.fillText('Grand Egyptian Museum · Engineering Site Operations', canvas.width - 30, 75);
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
  drawingNumber: string,
  extraFreeShapes: PinAnnotationShape[] = [],
  blueprintWidthMeters?: number
): Promise<void> => {
  const canvas = await buildAnnotatedPlanCanvas(
    imageUrl,
    observations,
    disciplines,
    projectName,
    drawingNumber,
    extraFreeShapes,
    blueprintWidthMeters
  );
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
  drawingNumber: string,
  extraFreeShapes: PinAnnotationShape[] = [],
  blueprintWidthMeters?: number
): Promise<void> => {
  const canvas = await buildAnnotatedPlanCanvas(
    imageUrl,
    observations,
    disciplines,
    projectName,
    drawingNumber,
    extraFreeShapes,
    blueprintWidthMeters
  );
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

export function computeBlueprintWidthMeters(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  realMeters: number,
  aspectRatio = 1.414
): number | null {
  const safeMeters = Number(realMeters);
  if (!Number.isFinite(safeMeters) || safeMeters <= 0) return null;
  const safeAspect = Math.max(0.25, aspectRatio || 1.414);
  const normDist = Math.hypot((p1.x - p0.x) / 100, (p1.y - p0.y) / 100 / safeAspect);
  if (normDist < 0.002) return null;
  return Number((safeMeters / normDist).toFixed(3));
}

export function computeCalibratedDistanceLabel(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  blueprintWidthMeters?: number,
  aspectRatio = 1.414,
  isAr = true
): string {
  if (blueprintWidthMeters && blueprintWidthMeters > 0) {
    const safeAspect = Math.max(0.25, aspectRatio || 1.414);
    const normDist = Math.hypot((p1.x - p0.x) / 100, (p1.y - p0.y) / 100 / safeAspect);
    const meters = normDist * blueprintWidthMeters;
    if (meters < 1) {
      const cm = Math.round(meters * 100);
      return isAr ? `${cm} سم` : `${cm} cm`;
    }
    return isAr ? `${meters.toFixed(2)} م` : `${meters.toFixed(2)} m`;
  }
  const distPct = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  return `${distPct.toFixed(1)}%`;
}

export function computeCalibratedAreaLabel(
  points: { x: number; y: number }[],
  blueprintWidthMeters?: number,
  aspectRatio = 1.414,
  isAr = true
): string {
  if (!points || points.length < 3) return isAr ? '0 م²' : '0 m²';
  const safeAspect = Math.max(0.25, aspectRatio || 1.414);
  const widthM = blueprintWidthMeters && blueprintWidthMeters > 0 ? blueprintWidthMeters : 100;
  const heightM = widthM / safeAspect;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const ax = (a.x / 100) * widthM;
    const ay = (a.y / 100) * heightM;
    const bx = (b.x / 100) * widthM;
    const by = (b.y / 100) * heightM;
    sum += ax * by - bx * ay;
  }
  const area = Math.abs(sum) / 2;
  if (blueprintWidthMeters && blueprintWidthMeters > 0) {
    return isAr ? `${area.toFixed(2)} م²` : `${area.toFixed(2)} m²`;
  }
  return `${area.toFixed(1)} %²`;
}

