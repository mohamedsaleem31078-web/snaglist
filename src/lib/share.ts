import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { createUuid } from '../domain/domainState';
import type { Observation } from '../types';

export interface SharedReportSummary {
  id: string;
  reportType: string;
  projectName: string;
  totalCount: number;
  openCount: number;
  closedCount: number;
  createdAt: string;
  expiresAt: number;
}

const LOCAL_SHARED_KEY = 'gem:shared-reports';
const LOCAL_SCHEDULED_KEY = 'gem:scheduled-reports';

export interface ScheduledReportRule {
  id: string;
  reportType: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  recipients: string[];
  enabled: boolean;
  nextRunAt: number;
  lastRunAt?: number;
  lastStatus?: string;
  createdAt: string;
}

export async function createShareLink(
  reportType: string,
  payload: { projectName: string; observations: Observation[] },
  expiresInHours = 168
): Promise<{ url: string; syncedToCloud: boolean }> {
  const id = createUuid().replace(/-/g, '').slice(0, 16);
  const expiresAt = Date.now() + expiresInHours * 3600 * 1000;
  const openCount = payload.observations.filter((o) => o.status !== 'closed').length;
  const closedCount = payload.observations.filter((o) => o.status === 'closed').length;

  const summary: SharedReportSummary = {
    id,
    reportType,
    projectName: payload.projectName.slice(0, 140),
    totalCount: payload.observations.length,
    openCount,
    closedCount,
    createdAt: new Date().toISOString(),
    expiresAt,
  };

  try {
    const raw = localStorage.getItem(LOCAL_SHARED_KEY);
    const list: SharedReportSummary[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(LOCAL_SHARED_KEY, JSON.stringify([summary, ...list].slice(0, 20)));
  } catch {
    // ignore storage errors
  }

  let syncedToCloud = false;
  const uid = auth.currentUser?.uid;
  if (uid && navigator.onLine) {
    try {
      await setDoc(doc(db, 'users', uid, 'sharedReports', id), {
        id,
        ownerId: uid,
        reportType: reportType.slice(0, 40),
        projectName: summary.projectName,
        totalCount: summary.totalCount,
        openCount: summary.openCount,
        closedCount: summary.closedCount,
        expiresAt,
        createdAt: serverTimestamp(),
      });
      syncedToCloud = true;
    } catch {
      syncedToCloud = false;
    }
  }

  const token = btoa(unescape(encodeURIComponent(JSON.stringify(summary))));
  const base = typeof window !== 'undefined' ? window.location.origin : 'https://gem-site.app';
  return {
    url: `${base}/?report=${encodeURIComponent(id)}&summary=${encodeURIComponent(token)}`,
    syncedToCloud,
  };
}

function readLocalSchedules(): ScheduledReportRule[] {
  try {
    const raw = localStorage.getItem(LOCAL_SCHEDULED_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeLocalSchedules(list: ScheduledReportRule[]): void {
  try {
    localStorage.setItem(LOCAL_SCHEDULED_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // ignore
  }
}

export async function saveScheduledReport(
  reportType: string,
  frequency: 'daily' | 'weekly' | 'monthly',
  recipients: string[],
  projectStats?: { projectName?: string; totalCount?: number; openCount?: number; closedCount?: number }
): Promise<{ rule: ScheduledReportRule; syncedToCloud: boolean; serverScheduled?: boolean }> {
  const id = createUuid().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  const day = 86400000;
  const nextRunAt =
    frequency === 'daily' ? now + day : frequency === 'weekly' ? now + 7 * day : now + 30 * day;

  const rule: ScheduledReportRule = {
    id,
    reportType: reportType.slice(0, 40),
    frequency,
    recipients: recipients.slice(0, 20),
    enabled: true,
    nextRunAt,
    createdAt: new Date(now).toISOString(),
  };

  writeLocalSchedules([rule, ...readLocalSchedules()]);

  let syncedToCloud = false;
  let serverScheduled = false;

  const user = auth.currentUser;
  if (user && navigator.onLine) {
    try {
      await setDoc(doc(db, 'users', user.uid, 'scheduledReports', id), {
        id,
        ownerId: user.uid,
        reportType: rule.reportType,
        frequency: rule.frequency,
        recipients: rule.recipients,
        enabled: true,
        nextRunAt: rule.nextRunAt,
        createdAt: serverTimestamp(),
      });
      syncedToCloud = true;
    } catch {
      syncedToCloud = false;
    }
  }

  try {
    const token = user ? await user.getIdToken().catch(() => '') : '';
    const res = await fetch('/api/reports/schedules', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        id: rule.id,
        reportType: rule.reportType,
        frequency: rule.frequency,
        recipients: rule.recipients,
        nextRunAt: rule.nextRunAt,
        ownerEmail: user?.email || undefined,
        projectStats,
      }),
    });
    if (res.ok) {
      serverScheduled = true;
    }
  } catch {
    // Offline fallback stays safely in localStorage
  }

  return { rule, syncedToCloud, serverScheduled };
}

export async function listScheduledReports(): Promise<ScheduledReportRule[]> {
  const local = readLocalSchedules();
  try {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken().catch(() => '') : '';
    const res = await fetch('/api/reports/schedules', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.schedules)) {
        const mergedMap = new Map<string, ScheduledReportRule>();
        local.forEach((r) => mergedMap.set(r.id, r));
        data.schedules.forEach((r: ScheduledReportRule) => mergedMap.set(r.id, r));
        const merged = Array.from(mergedMap.values()).sort((a, b) =>
          String(b.createdAt).localeCompare(String(a.createdAt))
        );
        writeLocalSchedules(merged);
        return merged;
      }
    }
  } catch {
    // fallback to local
  }
  return local;
}

export async function toggleScheduledReport(id: string, enabled: boolean): Promise<ScheduledReportRule[]> {
  const updated = readLocalSchedules().map((r) => (r.id === id ? { ...r, enabled } : r));
  writeLocalSchedules(updated);

  const user = auth.currentUser;
  if (user && navigator.onLine) {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'scheduledReports', id), { enabled });
    } catch {
      // ignore if missing
    }
  }
  try {
    const token = user ? await user.getIdToken().catch(() => '') : '';
    await fetch(`/api/reports/schedules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ enabled }),
    });
  } catch {
    // ignore
  }
  return updated;
}

export async function deleteScheduledReport(id: string): Promise<ScheduledReportRule[]> {
  const updated = readLocalSchedules().filter((r) => r.id !== id);
  writeLocalSchedules(updated);

  const user = auth.currentUser;
  if (user && navigator.onLine) {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'scheduledReports', id));
    } catch {
      // ignore
    }
  }
  try {
    const token = user ? await user.getIdToken().catch(() => '') : '';
    await fetch(`/api/reports/schedules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    // ignore
  }
  return updated;
}

export async function runScheduledReportNow(
  id: string,
  projectStats?: { projectName?: string; totalCount?: number; openCount?: number; closedCount?: number }
): Promise<{ ok: boolean; deliveryMode?: string; message?: string }> {
  try {
    const user = auth.currentUser;
    const token = user ? await user.getIdToken().catch(() => '') : '';
    const res = await fetch(`/api/reports/schedules/${encodeURIComponent(id)}/run-now`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ projectStats }),
    });
    const data = await res.json();
    return {
      ok: Boolean(res.ok && data?.ok),
      deliveryMode: data?.deliveryMode,
      message: data?.message,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Network error' };
  }
}

export async function copyShareLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}
