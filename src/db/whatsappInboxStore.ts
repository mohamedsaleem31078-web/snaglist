import fs from 'fs';
import path from 'path';
import { isSqlConfigured } from './index.ts';
import {
  ackSqlWhatsappItems,
  enqueueSqlWhatsappItems,
  listUnconsumedSqlWhatsappItems,
} from './syncRepo.ts';

export interface PersistentWhatsAppAttachment {
  kind: 'image' | 'audio' | 'document';
  mimeType: string;
  dataUrl?: string;
  fileName?: string;
  mediaId?: string;
}

export interface PersistentWhatsAppSuggestion {
  title: string;
  formalDescription: string;
  disciplineId: string;
  disciplineCode: string;
  subDiscipline: string;
  locationZone: string;
}

export interface PersistentWhatsAppQueueRecord {
  id: string;
  receivedAt: string;
  consumedAt: string | null;
  payload: Record<string, unknown> | null;
  senderName: string;
  senderPhone: string;
  rawText: string;
  sourceMethod: 'webhook';
  attachments?: PersistentWhatsAppAttachment[];
  aiSuggestion?: PersistentWhatsAppSuggestion;
}

export interface WhatsAppStoreOptions {
  filePath?: string;
  preferFileOnly?: boolean;
}

const DEFAULT_INBOX_FILE = path.join(process.cwd(), 'data', 'whatsapp_inbox_queue.json');
const CONSUMED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function ensureDirForFile(targetFile: string) {
  const dir = path.dirname(targetFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readQueueFile(targetFile: string): PersistentWhatsAppQueueRecord[] {
  try {
    if (!fs.existsSync(targetFile)) return [];
    const raw = fs.readFileSync(targetFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is PersistentWhatsAppQueueRecord =>
        Boolean(x && typeof x === 'object' && typeof (x as PersistentWhatsAppQueueRecord).id === 'string')
    );
  } catch {
    return [];
  }
}

function writeQueueFileAtomic(targetFile: string, records: PersistentWhatsAppQueueRecord[]) {
  ensureDirForFile(targetFile);
  const tmpFile = `${targetFile}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, targetFile);
}

function pruneOldConsumed(records: PersistentWhatsAppQueueRecord[], nowMs = Date.now()): PersistentWhatsAppQueueRecord[] {
  return records.filter((rec) => {
    if (!rec.consumedAt) return true;
    const consumedMs = Date.parse(rec.consumedAt);
    if (!Number.isFinite(consumedMs)) return true;
    return nowMs - consumedMs < CONSUMED_RETENTION_MS;
  });
}

export async function enqueueWhatsappWebhookItems(
  items: Array<Omit<PersistentWhatsAppQueueRecord, 'consumedAt'> & { consumedAt?: string | null }>,
  options: WhatsAppStoreOptions = {}
): Promise<PersistentWhatsAppQueueRecord[]> {
  if (!items || items.length === 0) return [];
  const normalized: PersistentWhatsAppQueueRecord[] = items.map((item) => ({
    id: String(item.id),
    receivedAt: String(item.receivedAt || new Date().toISOString()),
    consumedAt: item.consumedAt ?? null,
    payload: item.payload ?? null,
    senderName: String(item.senderName || 'Site Contact'),
    senderPhone: String(item.senderPhone || ''),
    rawText: String(item.rawText || ''),
    sourceMethod: 'webhook',
    ...(Array.isArray(item.attachments) ? { attachments: item.attachments } : {}),
    ...(item.aiSuggestion ? { aiSuggestion: item.aiSuggestion } : {}),
  }));

  if (!options.preferFileOnly && isSqlConfigured()) {
    try {
      await enqueueSqlWhatsappItems(normalized);
      return normalized;
    } catch {
      // Fall through to durable atomic JSON file queue if SQL is temporarily unavailable
    }
  }

  const targetFile = options.filePath || DEFAULT_INBOX_FILE;
  const existing = pruneOldConsumed(readQueueFile(targetFile));
  const map = new Map(existing.map((r) => [r.id, r]));
  for (const rec of normalized) {
    if (!map.has(rec.id)) {
      map.set(rec.id, rec);
    }
  }
  const merged = Array.from(map.values()).slice(-500);
  writeQueueFileAtomic(targetFile, merged);
  return normalized;
}

export async function listUnconsumedWhatsappWebhookItems(
  options: WhatsAppStoreOptions = {}
): Promise<PersistentWhatsAppQueueRecord[]> {
  if (!options.preferFileOnly && isSqlConfigured()) {
    try {
      const sqlRows = await listUnconsumedSqlWhatsappItems();
      return sqlRows.map((row) => ({
        id: row.id,
        receivedAt: row.receivedAt,
        consumedAt: row.consumedAt ?? null,
        payload: (row.payload as Record<string, unknown> | null) ?? null,
        senderName: row.senderName,
        senderPhone: row.senderPhone,
        rawText: row.rawText,
        sourceMethod: 'webhook',
        attachments: (row.attachments as unknown as PersistentWhatsAppAttachment[]) || undefined,
        aiSuggestion: (row.aiSuggestion as unknown as PersistentWhatsAppSuggestion) || undefined,
      }));
    } catch {
      // Fallback to local atomic queue
    }
  }

  const targetFile = options.filePath || DEFAULT_INBOX_FILE;
  const records = readQueueFile(targetFile);
  return records.filter((rec) => rec.consumedAt === null || rec.consumedAt === undefined);
}

export async function ackWhatsappWebhookItems(
  ids: string[],
  options: WhatsAppStoreOptions = {}
): Promise<{ acknowledgedIds: string[]; remainingCount: number }> {
  const cleanIds = Array.from(new Set((ids || []).map((id) => String(id).trim()).filter(Boolean)));
  if (cleanIds.length === 0) {
    const remaining = await listUnconsumedWhatsappWebhookItems(options);
    return { acknowledgedIds: [], remainingCount: remaining.length };
  }

  const nowIso = new Date().toISOString();

  if (!options.preferFileOnly && isSqlConfigured()) {
    try {
      const res = await ackSqlWhatsappItems(cleanIds, nowIso);
      return res;
    } catch {
      // Fallback to atomic JSON queue
    }
  }

  const targetFile = options.filePath || DEFAULT_INBOX_FILE;
  const idSet = new Set(cleanIds);
  const existing = readQueueFile(targetFile);
  const acknowledgedIds: string[] = [];

  const updated = existing.map((rec) => {
    if (idSet.has(rec.id) && !rec.consumedAt) {
      acknowledgedIds.push(rec.id);
      return { ...rec, consumedAt: nowIso };
    }
    return rec;
  });

  const pruned = pruneOldConsumed(updated);
  writeQueueFileAtomic(targetFile, pruned);
  const remainingCount = pruned.filter((rec) => rec.consumedAt === null || rec.consumedAt === undefined).length;
  return { acknowledgedIds, remainingCount };
}

export async function purgeOldConsumedWhatsappItems(
  olderThanMs = CONSUMED_RETENTION_MS,
  options: WhatsAppStoreOptions = {}
): Promise<number> {
  const targetFile = options.filePath || DEFAULT_INBOX_FILE;
  const existing = readQueueFile(targetFile);
  const nowMs = Date.now();
  const kept = existing.filter((rec) => {
    if (!rec.consumedAt) return true;
    const ms = Date.parse(rec.consumedAt);
    return !Number.isFinite(ms) || nowMs - ms < olderThanMs;
  });
  if (kept.length !== existing.length) {
    writeQueueFileAtomic(targetFile, kept);
  }
  return existing.length - kept.length;
}
