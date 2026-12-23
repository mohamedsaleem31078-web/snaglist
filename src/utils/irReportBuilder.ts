import type { Discipline, IRIssuedSnapshot, IRMaster, IRRevision, IRTemplate } from '../types';

export interface BuildIrSnapshotInput {
  ir: IRMaster;
  rev: IRRevision;
  template: IRTemplate;
  discipline?: Discipline;
  badge: {
    labelAr: string;
    labelEn: string;
    color: string;
  };
  linkedSerials: string[];
  engineerName: string;
  issuedAtIso?: string;
}

function escapeHtml(value: string | undefined | null): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildIrFrozenSnapshot({
  ir,
  rev,
  template,
  discipline,
  badge,
  linkedSerials,
  engineerName,
  issuedAtIso = new Date().toISOString(),
}: BuildIrSnapshotInput): IRIssuedSnapshot {
  const disciplineLabel = discipline ? `${discipline.nameAr} / ${discipline.nameEn}` : ir.disciplineId;
  const frozenHtml = `
      <div style="font-family:Cairo,Arial,sans-serif;padding:24px;color:#0f172a;border:2px solid #0f2237;background:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #cbd5e1;padding-bottom:12px;margin-bottom:14px;">
          <img src="${escapeHtml(template.headerLeftLogo)}" style="height:52px;" />
          <div style="text-align:center;">
            <div style="font-weight:900;font-size:16px;color:#0f2237;">${escapeHtml(template.headerTitleAr)}</div>
            <div style="font-size:11px;color:#475569;font-weight:700;">${escapeHtml(template.headerTitleEn)}</div>
          </div>
          <img src="${escapeHtml(template.headerRightLogo)}" style="height:36px;" />
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">IR Reference</td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;">${escapeHtml(ir.irReference)} (Rev. ${rev.revisionNumber})</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Discipline</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(disciplineLabel)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Work / Activity</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(ir.workTitle)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Location</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(ir.locationZone)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Received / Reviewed</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(rev.receivedDate)} / ${escapeHtml(rev.reviewedDate || '-')}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Result Code</td><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;color:${escapeHtml(badge.color)};">${escapeHtml(rev.resultCode)} - ${escapeHtml(badge.labelAr)} (${escapeHtml(badge.labelEn)})</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Notes</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(rev.notes || '-')}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">Consultant Comments</td><td style="padding:6px;border:1px solid #cbd5e1;">${escapeHtml(rev.reviewerComments || '-')}</td></tr>
        </table>
        <div style="font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;">
          Issued Snapshot Locked At: ${escapeHtml(new Date(issuedAtIso).toLocaleString())} | Template: ${escapeHtml(template.name)} | Linked Obs: ${escapeHtml(linkedSerials.join(', ') || 'None')}
        </div>
      </div>
    `;

  return {
    issuedAt: issuedAtIso,
    issuedBy: engineerName,
    templateId: template.id,
    templateName: template.name,
    headerLeftLogo: template.headerLeftLogo,
    headerRightLogo: template.headerRightLogo,
    titleAr: template.headerTitleAr,
    titleEn: template.headerTitleEn,
    irReference: ir.irReference,
    revisionNumber: rev.revisionNumber,
    disciplineLabel,
    workTitle: ir.workTitle,
    locationZone: ir.locationZone,
    drawingRef: ir.drawingRef,
    receivedDate: rev.receivedDate,
    reviewedDate: rev.reviewedDate,
    resultCode: rev.resultCode,
    resultLabelAr: badge.labelAr,
    resultLabelEn: badge.labelEn,
    statusLabelAr: badge.labelAr,
    statusLabelEn: badge.labelEn,
    notes: rev.notes,
    reviewerComments: rev.reviewerComments,
    linkedObservationSerials: linkedSerials,
    linkedPhotoCount: rev.linkedPhotoIds.length,
    frozenHtml,
  };
}
