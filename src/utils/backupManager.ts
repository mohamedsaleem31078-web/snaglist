import JSZip from 'jszip';
import {
  AuditLogEntry,
  DailyPhoto,
  Discipline,
  IRMaster,
  IRTemplate,
  Observation,
  OfficialLetterDocument,
  PhotoReportDocument,
  PlanningActivity,
  ProjectMetadata,
  RecycleBinEntry,
  SystemSettings,
  WhatsAppPendingItem,
} from '../types';
import { STORAGE_KEYS } from './helpers';
import { idbGet, V6_STORE_KEYS } from './storageEngine';

export interface CompleteBackupPayload {
  version: string;
  exportedAt: string;
  project: ProjectMetadata;
  disciplines: Discipline[];
  observations: Observation[];
  planningActivities: PlanningActivity[];
  dailyPhotos: DailyPhoto[];
  progressReport?: PhotoReportDocument | null;
  officialLetters?: OfficialLetterDocument[];
  irMasters: IRMaster[];
  irTemplates: IRTemplate[];
  whatsappQueue: WhatsAppPendingItem[];
  recycleBin: RecycleBinEntry[];
  auditLogs: AuditLogEntry[];
  systemSettings: SystemSettings;
}

async function readReportOrLettersFallback<T>(lsKey: string): Promise<T | null> {
  const fromIdb = await idbGet<T>(lsKey);
  if (fromIdb !== null) return fromIdb;
  try {
    const raw = localStorage.getItem(lsKey);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function exportCompleteZipBackup(
  state: Omit<CompleteBackupPayload, 'version' | 'exportedAt' | 'progressReport' | 'officialLetters'>
): Promise<{ filename: string; sizeKB: number }> {
  const progressReport = await readReportOrLettersFallback<PhotoReportDocument>(STORAGE_KEYS.PROGRESS_REPORT);
  const officialLetters = await readReportOrLettersFallback<OfficialLetterDocument[]>(STORAGE_KEYS.OFFICIAL_LETTERS);

  const payload: CompleteBackupPayload = {
    version: '6.0.0',
    exportedAt: new Date().toISOString(),
    ...state,
    progressReport,
    officialLetters: officialLetters || [],
  };

  const zip = new JSZip();

  const manifest = {
    application: 'GEM Construction Management System V6',
    version: payload.version,
    exportedAt: payload.exportedAt,
    projectName: state.project.projectNameAr,
    drawingNumber: state.project.drawingNumber,
    counts: {
      observations: state.observations.length,
      planningActivities: state.planningActivities.length,
      dailyPhotos: state.dailyPhotos.length,
      irMasters: state.irMasters.length,
      irRevisionsTotal: state.irMasters.reduce((acc, m) => acc + (m.revisions?.length || 0), 0),
      irTemplates: state.irTemplates.length,
      whatsappQueue: state.whatsappQueue.length,
      recycleBin: state.recycleBin.length,
      auditLogs: state.auditLogs.length,
    },
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('database.json', JSON.stringify(payload, null, 2));

  // Extract inline base64 media into organized folder inside zip for transparent human inspection
  const mediaFolder = zip.folder('media');
  if (mediaFolder) {
    let imgIdx = 0;
    const addDataUrlFile = (prefix: string, dataUrl?: string) => {
      if (!dataUrl || !dataUrl.startsWith('data:')) return;
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return;
      const mime = match[1];
      const base64 = match[2];
      const ext = mime.includes('png') ? 'png' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'jpg';
      imgIdx++;
      mediaFolder.file(`${prefix}_${imgIdx}.${ext}`, base64, { base64: true });
    };

    addDataUrlFile('blueprint', state.project.blueprintUrl);
    state.observations.forEach((o) => {
      o.photos?.forEach((p) => {
        addDataUrlFile(`obs_${o.serialNumber}`, p.markedUpUrl || p.annotatedUrl || p.originalUrl);
      });
    });
    state.dailyPhotos.forEach((d, idx) => {
      addDataUrlFile(`gallery_${idx + 1}`, d.annotatedUrl || d.url);
    });
    state.whatsappQueue.forEach((w, idx) => {
      w.attachments?.forEach((a) => {
        addDataUrlFile(`whatsapp_${idx + 1}_${a.kind}`, a.dataUrl);
      });
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const filename = `GEM-Full-Backup-${new Date().toISOString().slice(0, 10)}.gembackup.zip`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { filename, sizeKB: Math.round(blob.size / 1024) };
}

export async function parseBackupFile(file: File): Promise<Partial<CompleteBackupPayload>> {
  if (file.name.toLowerCase().endsWith('.zip') || file.name.toLowerCase().endsWith('.gembackup')) {
    const zip = await JSZip.loadAsync(file);
    const dbEntry = zip.file('database.json');
    if (!dbEntry) {
      throw new Error('ملف النسخة الاحتياطية المضغوط لا يحتوي على قاعدة البيانات database.json');
    }
    const text = await dbEntry.async('string');
    const parsed = JSON.parse(text);
    return parsed as Partial<CompleteBackupPayload>;
  }

  const text = await file.text();
  const parsed = JSON.parse(text);
  return parsed as Partial<CompleteBackupPayload>;
}

export { V6_STORE_KEYS };
