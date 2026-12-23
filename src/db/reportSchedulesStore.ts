import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ScheduledReportServerRule {
  id: string;
  ownerUid: string;
  ownerEmail?: string;
  reportType: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  recipients: string[];
  enabled: boolean;
  nextRunAt: number;
  lastRunAt?: number;
  lastStatus?: string;
  projectStats?: {
    projectName?: string;
    totalCount?: number;
    openCount?: number;
    closedCount?: number;
  };
  createdAt: string;
  updatedAt: string;
}

function resolveStorePath(): string {
  const localDir = path.resolve(process.cwd(), '.data');
  try {
    if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return path.join(localDir, 'gem_report_schedules.json');
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'gem-site-manager');
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, 'gem_report_schedules.json');
  }
}

const STORE_PATH = resolveStorePath();

function readAll(): ScheduledReportServerRule[] {
  try {
    if (!fs.existsSync(STORE_PATH)) return [];
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: ScheduledReportServerRule[]): void {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(items.slice(0, 200), null, 2), 'utf8');
  } catch (err) {
    console.warn('reportSchedulesStore write warning:', err);
  }
}

export function listSchedules(ownerUid?: string): ScheduledReportServerRule[] {
  const all = readAll();
  if (!ownerUid) return all;
  return all.filter((r) => r.ownerUid === ownerUid || r.ownerUid === 'local');
}

export function getScheduleById(id: string): ScheduledReportServerRule | undefined {
  return readAll().find((r) => r.id === id);
}

export function upsertSchedule(rule: ScheduledReportServerRule): ScheduledReportServerRule {
  const all = readAll();
  const idx = all.findIndex((r) => r.id === rule.id);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...rule, updatedAt: new Date().toISOString() };
  } else {
    all.unshift(rule);
  }
  writeAll(all);
  return rule;
}

export function patchSchedule(
  id: string,
  ownerUid: string,
  patch: Partial<Pick<ScheduledReportServerRule, 'enabled' | 'frequency' | 'recipients' | 'nextRunAt'>>
): ScheduledReportServerRule | null {
  const all = readAll();
  const idx = all.findIndex((r) => r.id === id && (r.ownerUid === ownerUid || r.ownerUid === 'local' || ownerUid === 'local'));
  if (idx < 0) return null;
  const updated: ScheduledReportServerRule = {
    ...all[idx],
    ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
    ...(patch.frequency ? { frequency: patch.frequency } : {}),
    ...(Array.isArray(patch.recipients) ? { recipients: patch.recipients.slice(0, 20) } : {}),
    ...(typeof patch.nextRunAt === 'number' ? { nextRunAt: patch.nextRunAt } : {}),
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updated;
  writeAll(all);
  return updated;
}

export function deleteSchedule(id: string, ownerUid: string): boolean {
  const all = readAll();
  const next = all.filter(
    (r) => !(r.id === id && (r.ownerUid === ownerUid || r.ownerUid === 'local' || ownerUid === 'local'))
  );
  if (next.length === all.length) return false;
  writeAll(next);
  return true;
}

export function computeNextRunTimestamp(frequency: 'daily' | 'weekly' | 'monthly', fromMs = Date.now()): number {
  const day = 86400000;
  if (frequency === 'daily') return fromMs + day;
  if (frequency === 'weekly') return fromMs + 7 * day;
  return fromMs + 30 * day;
}

export function markScheduleExecuted(
  id: string,
  statusMsg: string,
  advanceNextRun = true
): ScheduledReportServerRule | null {
  const all = readAll();
  const idx = all.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const now = Date.now();
  const current = all[idx];
  const updated: ScheduledReportServerRule = {
    ...current,
    lastRunAt: now,
    lastStatus: statusMsg,
    nextRunAt: advanceNextRun ? computeNextRunTimestamp(current.frequency, now) : current.nextRunAt,
    updatedAt: new Date(now).toISOString(),
  };
  all[idx] = updated;
  writeAll(all);
  return updated;
}
