import type { Observation, ObservationPriority } from '../types';

export const DEFAULT_SLA_DAYS_BY_PRIORITY: Record<ObservationPriority, number> = {
  critical: 1,
  high: 3,
  medium: 7,
  low: 14,
};

export type SlaHealthStatus = 'closed' | 'overdue' | 'due_soon' | 'on_track';

export interface ObservationSlaSummary {
  status: SlaHealthStatus;
  dueDateIso: string;
  targetDays: number;
  elapsedDays: number;
  remainingDays: number;
  overdueDays: number;
  isOverdue: boolean;
}

export interface ContractorSlaSummary {
  contractor: string;
  totalOpen: number;
  overdueCount: number;
  dueSoonCount: number;
  onTrackCount: number;
  maxOverdueDays: number;
}

const DAY_MS = 86_400_000;

function parseDateMidnightMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const isoMatch = dateStr.match(/^(\d{4}-\d{2}-\d{2})/);
  const parsed = Date.parse(isoMatch ? `${isoMatch[1]}T00:00:00Z` : dateStr);
  return Number.isFinite(parsed) ? parsed : null;
}

export function computeObservationSla(
  obs: Pick<Observation, 'status' | 'priority' | 'createdAt' | 'dueDate' | 'reviewStage'>,
  referenceDateMs = Date.now()
): ObservationSlaSummary {
  const priority: ObservationPriority = obs.priority || 'medium';
  const targetDays = DEFAULT_SLA_DAYS_BY_PRIORITY[priority] ?? 7;

  const createdMs = parseDateMidnightMs(obs.createdAt) ?? referenceDateMs;
  const explicitDueMs = parseDateMidnightMs(obs.dueDate);
  const dueMs = explicitDueMs ?? createdMs + targetDays * DAY_MS;
  const dueDateIso = new Date(dueMs).toISOString().slice(0, 10);

  const elapsedDays = Math.max(0, Math.floor((referenceDateMs - createdMs) / DAY_MS));

  if (obs.status === 'closed' || obs.status === 'verified' || obs.reviewStage === 'closed') {
    return {
      status: 'closed',
      dueDateIso,
      targetDays,
      elapsedDays,
      remainingDays: 0,
      overdueDays: 0,
      isOverdue: false,
    };
  }

  const diffDays = Math.ceil((dueMs - referenceDateMs) / DAY_MS);
  if (diffDays < 0) {
    return {
      status: 'overdue',
      dueDateIso,
      targetDays,
      elapsedDays,
      remainingDays: 0,
      overdueDays: Math.abs(diffDays),
      isOverdue: true,
    };
  }

  if (diffDays <= 2) {
    return {
      status: 'due_soon',
      dueDateIso,
      targetDays,
      elapsedDays,
      remainingDays: diffDays,
      overdueDays: 0,
      isOverdue: false,
    };
  }

  return {
    status: 'on_track',
    dueDateIso,
    targetDays,
    elapsedDays,
    remainingDays: diffDays,
    overdueDays: 0,
    isOverdue: false,
  };
}

export function isObservationOverdue(
  obs: Pick<Observation, 'status' | 'priority' | 'createdAt' | 'dueDate' | 'reviewStage'>,
  referenceDateMs = Date.now()
): boolean {
  return computeObservationSla(obs, referenceDateMs).isOverdue;
}

export function summarizeSlaByContractor(
  observations: Observation[],
  referenceDateMs = Date.now()
): ContractorSlaSummary[] {
  const map = new Map<string, ContractorSlaSummary>();

  for (const obs of observations) {
    if (obs.targetModule === 'photo_report') continue;
    const sla = computeObservationSla(obs, referenceDateMs);
    if (sla.status === 'closed') continue;

    const contractorName = obs.contractor?.trim() || 'غير محدد / Unassigned';
    const current = map.get(contractorName) || {
      contractor: contractorName,
      totalOpen: 0,
      overdueCount: 0,
      dueSoonCount: 0,
      onTrackCount: 0,
      maxOverdueDays: 0,
    };

    current.totalOpen += 1;
    if (sla.status === 'overdue') {
      current.overdueCount += 1;
      current.maxOverdueDays = Math.max(current.maxOverdueDays, sla.overdueDays);
    } else if (sla.status === 'due_soon') {
      current.dueSoonCount += 1;
    } else {
      current.onTrackCount += 1;
    }
    map.set(contractorName, current);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.overdueCount !== a.overdueCount) return b.overdueCount - a.overdueCount;
    return b.totalOpen - a.totalOpen;
  });
}
