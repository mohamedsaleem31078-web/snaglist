import { migrateObservationState } from '../domain/domainState';
import type {
  Discipline,
  Observation,
  ObservationPriority,
  ObservationReviewStage,
  ObservationStatus,
} from '../types';
import { isObservationOverdue } from './slaTracker';

export type ObservationFilterStatus = ObservationStatus | 'all' | 'overdue';
export type ObservationGroupBy = 'none' | 'zone' | 'discipline' | 'contractor' | 'overdue' | 'priority';

export interface ObservationFilterOptions {
  disciplineId?: string;
  status?: string;
  priority?: ObservationPriority | 'all';
  onlyOverdue?: boolean;
  onlyBeforeAfter?: boolean;
  searchQuery?: string;
  dateFrom?: string;
  dateTo?: string;
  includeDrafts?: boolean;
  includeUnpublished?: boolean;
}

export interface ObservationPartition {
  key: string;
  label: string;
  items: Observation[];
}

export function resolveObservationReviewStage(
  obs: Pick<Observation, 'status' | 'reviewStage'>
): ObservationReviewStage {
  if (obs.reviewStage) return obs.reviewStage;
  if (obs.status === 'closed') return 'closed';
  if (obs.status === 'verified') return 'consultant_verified';
  if (obs.status === 'in_progress') return 'contractor_fixed';
  return 'open';
}

export function getReviewStageLabel(
  stage: ObservationReviewStage | undefined,
  language: 'ar' | 'en' = 'ar'
): { label: string; toneClass: string } {
  const isAr = language === 'ar';
  switch (stage) {
    case 'contractor_fixed':
      return {
        label: isAr ? 'تم الإصلاح من المقاول' : 'Contractor Fixed',
        toneClass: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
      };
    case 'consultant_verified':
      return {
        label: isAr ? 'تحقق الاستشاري' : 'Consultant Verified',
        toneClass: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
      };
    case 'closed':
      return {
        label: isAr ? 'مغلق ومعتمد نهائياً' : 'Closed Approved',
        toneClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'open':
    default:
      return {
        label: isAr ? 'مفتوحة للمقاول' : 'Open Action',
        toneClass: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
  }
}

export function filterObservations(
  observations: Observation[],
  opts: ObservationFilterOptions = {},
  referenceDateMs = Date.now()
): Observation[] {
  const {
    disciplineId = 'all',
    status = 'all',
    priority = 'all',
    onlyOverdue = false,
    onlyBeforeAfter = false,
    searchQuery = '',
    dateFrom,
    dateTo,
    includeDrafts = true,
    includeUnpublished = true,
  } = opts;

  const q = searchQuery.trim().toLowerCase();

  return observations.filter((obs) => {
    if (disciplineId !== 'all' && obs.disciplineId !== disciplineId) return false;
    if (priority !== 'all' && (obs.priority || 'medium') !== priority) return false;

    if (status === 'overdue') {
      if (!isObservationOverdue(obs, referenceDateMs)) return false;
    } else if (status !== 'all' && obs.status !== status) {
      return false;
    }

    if (onlyOverdue && !isObservationOverdue(obs, referenceDateMs)) {
      return false;
    }

    if (onlyBeforeAfter) {
      const hasBefore = obs.photos?.some((p) => p.stage !== 'after');
      const hasAfter = obs.photos?.some((p) => p.stage === 'after');
      if (!hasBefore || !hasAfter) return false;
    }

    if (dateFrom && obs.createdAt < dateFrom) return false;
    if (dateTo && obs.createdAt > dateTo) return false;

    if (!includeDrafts || !includeUnpublished) {
      const migrated = migrateObservationState(obs);
      const ws = migrated.state?.workState || 'draft';
      if (!includeDrafts && ws === 'draft') return false;
      if (!includeUnpublished && (ws === 'draft' || ws === 'in_progress' || ws === 'returned')) return false;
    }

    if (q) {
      const matchSerial = obs.serialNumber.toLowerCase().includes(q);
      const matchTitle = (obs.title || '').toLowerCase().includes(q);
      const matchDesc = (obs.description || '').toLowerCase().includes(q);
      const matchZone = (obs.locationZone || '').toLowerCase().includes(q);
      const matchSub = (obs.subDiscipline || '').toLowerCase().includes(q);
      const matchCustom = (obs.pinCustomText || '').toLowerCase().includes(q);
      const matchAssignee = (obs.assignedTo || '').toLowerCase().includes(q);
      const matchContractor = (obs.contractor || '').toLowerCase().includes(q);
      if (
        !matchSerial &&
        !matchTitle &&
        !matchDesc &&
        !matchZone &&
        !matchSub &&
        !matchCustom &&
        !matchAssignee &&
        !matchContractor
      ) {
        return false;
      }
    }

    return true;
  });
}

export function partitionObservations(
  observations: Observation[],
  groupBy: ObservationGroupBy,
  disciplines: Discipline[],
  language: 'ar' | 'en' = 'ar',
  referenceDateMs = Date.now()
): ObservationPartition[] {
  const isAr = language === 'ar';
  if (!groupBy || groupBy === 'none') {
    return [{ key: 'all', label: isAr ? 'كافة الملاحظات' : 'All Observations', items: observations }];
  }

  const discMap = new Map(disciplines.map((d) => [d.id, d]));
  const buckets = new Map<string, ObservationPartition>();

  for (const obs of observations) {
    let key = 'other';
    let label = isAr ? 'غير مصنف' : 'Uncategorized';

    if (groupBy === 'zone') {
      const zone = (obs.locationZone || '').trim();
      key = zone || '__no_zone__';
      label = zone || (isAr ? 'بدون قطاع محدد' : 'No Zone Specified');
    } else if (groupBy === 'discipline') {
      const disc = discMap.get(obs.disciplineId);
      key = obs.disciplineId || '__no_disc__';
      label = disc ? `${disc.code} — ${isAr ? disc.nameAr : disc.nameEn}` : obs.disciplineId || (isAr ? 'غير مصنف' : 'Other');
    } else if (groupBy === 'contractor') {
      const contractor = (obs.contractor || obs.assignedTo || '').trim();
      key = contractor || '__unassigned__';
      label = contractor || (isAr ? 'غير معين لمقاول' : 'Unassigned Contractor');
    } else if (groupBy === 'overdue') {
      const overdue = isObservationOverdue(obs, referenceDateMs);
      if (overdue) {
        key = 'overdue';
        label = isAr ? 'ملاحظات متأخرة عن الموعد (Overdue)' : 'Overdue Observations';
      } else if (obs.status === 'closed' || obs.status === 'verified' || obs.reviewStage === 'closed') {
        key = 'closed';
        label = isAr ? 'ملاحظات مغلقة / معتمدة' : 'Closed / Verified';
      } else {
        key = 'on_track';
        label = isAr ? 'ضمن المهلة الزمنية (On Track)' : 'Within SLA Schedule';
      }
    } else if (groupBy === 'priority') {
      const p: ObservationPriority = obs.priority || 'medium';
      key = p;
      const pLabels: Record<ObservationPriority, string> = {
        critical: isAr ? 'حرج (Critical)' : 'Critical',
        high: isAr ? 'عاجل / عالٍ (High)' : 'High',
        medium: isAr ? 'متوسط (Medium)' : 'Medium',
        low: isAr ? 'بسيط / منخفض (Low)' : 'Low',
      };
      label = pLabels[p];
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(obs);
    } else {
      buckets.set(key, { key, label, items: [obs] });
    }
  }

  const list = Array.from(buckets.values());
  if (groupBy === 'overdue') {
    const order: Record<string, number> = { overdue: 0, on_track: 1, closed: 2 };
    list.sort((a, b) => (order[a.key] ?? 9) - (order[b.key] ?? 9));
  } else if (groupBy === 'priority') {
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    list.sort((a, b) => (order[a.key] ?? 9) - (order[b.key] ?? 9));
  }
  return list;
}
