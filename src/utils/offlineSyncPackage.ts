import type {
  DailyPhoto,
  Discipline,
  IRMaster,
  Observation,
  PlanningActivity,
  ProjectMetadata,
  SystemSettings,
} from '../types';

export interface OfflineSyncBundleV1 {
  format: 'gem-offline-sync-v1';
  exportedAt: string;
  sourceDevice: 'mobile_field' | 'desktop_pc' | 'web';
  project?: ProjectMetadata;
  disciplines?: Discipline[];
  systemSettings?: SystemSettings;
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  planningActivities?: PlanningActivity[];
  irMasters?: IRMaster[];
  officialLetters?: any[];
  progressReport?: any;
}

export interface OfflineMergeResult {
  mergedObservations: Observation[];
  mergedDailyPhotos: DailyPhoto[];
  mergedPlanning?: PlanningActivity[];
  mergedIrs?: IRMaster[];
  mergedLocations?: string[];
  addedObservations: number;
  updatedObservations: number;
  addedPhotos: number;
  exportedAt: string;
  sourceDevice: string;
}

function detectSource(): 'mobile_field' | 'desktop_pc' | 'web' {
  if (typeof window === 'undefined') return 'web';
  if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
    return 'desktop_pc';
  }
  return window.innerWidth < 820 || /android|iphone|ipad|ipod/i.test(navigator.userAgent)
    ? 'mobile_field'
    : 'web';
}

export function exportOfflineSyncPackage(params: {
  project: ProjectMetadata;
  disciplines: Discipline[];
  systemSettings: SystemSettings;
  observations: Observation[];
  dailyPhotos: DailyPhoto[];
  planningActivities?: PlanningActivity[];
  irMasters?: IRMaster[];
  mobileOnlyDelta?: boolean;
}): { filename: string; countObs: number; countPhotos: number } {
  const obsList = params.mobileOnlyDelta
    ? params.observations.filter((o) => o.sourceDevice === 'mobile_field' || o.syncStatus !== 'synced')
    : params.observations;

  const dpList = params.mobileOnlyDelta
    ? params.dailyPhotos.filter((p) => p.syncStatus !== 'synced' || p.source === 'site_camera')
    : params.dailyPhotos;

  let officialLetters: any[] | undefined;
  let progressReport: any | undefined;
  try {
    const rawL = localStorage.getItem('gem_v6_official_letters');
    if (rawL) officialLetters = JSON.parse(rawL);
  } catch {}
  try {
    const rawP = localStorage.getItem('gem_official_photo_report_v2');
    if (rawP) progressReport = JSON.parse(rawP);
  } catch {}

  const bundle: OfflineSyncBundleV1 = {
    format: 'gem-offline-sync-v1',
    exportedAt: new Date().toISOString(),
    sourceDevice: detectSource(),
    project: {
      ...params.project,
      blueprintUrl: params.project.blueprintUrl?.startsWith('data:') && params.project.blueprintUrl.length > 50000
        ? '/assets/aistudio/______e3f46fda.jfif'
        : params.project.blueprintUrl,
    },
    disciplines: params.disciplines,
    systemSettings: params.systemSettings,
    observations: obsList,
    dailyPhotos: dpList,
    planningActivities: params.mobileOnlyDelta ? undefined : params.planningActivities,
    irMasters: params.mobileOnlyDelta ? undefined : params.irMasters,
    officialLetters: params.mobileOnlyDelta ? undefined : officialLetters,
    progressReport: params.mobileOnlyDelta ? undefined : progressReport,
  };

  const json = JSON.stringify(bundle);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const filename = `GEM_Sync_${stamp}.gemsync`;

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { filename, countObs: obsList.length, countPhotos: dpList.length };
}

export function mergeOfflineSyncBundle(
  parsed: Partial<OfflineSyncBundleV1>,
  current: {
    observations: Observation[];
    dailyPhotos: DailyPhoto[];
    customLocations: string[];
  }
): OfflineMergeResult {
  const incomingObs: Observation[] = Array.isArray(parsed.observations) ? parsed.observations : [];
  const incomingPhotos: DailyPhoto[] = Array.isArray(parsed.dailyPhotos) ? parsed.dailyPhotos : [];

  if (!Array.isArray(parsed.observations) && !Array.isArray(parsed.dailyPhotos)) {
    throw new Error('Invalid .gemsync archive');
  }

  const obsMap = new Map<string, Observation>();
  for (const o of current.observations) obsMap.set(o.id, o);

  let addedObservations = 0;
  let updatedObservations = 0;

  for (const inc of incomingObs) {
    if (!inc || !inc.id) continue;
    const prev = obsMap.get(inc.id);
    if (!prev) {
      obsMap.set(inc.id, {
        ...inc,
        syncStatus: 'synced',
      });
      addedObservations++;
    } else {
      const incTs = String(inc.updatedAt || inc.createdAt || '');
      const prevTs = String(prev.updatedAt || prev.createdAt || '');
      // Merge photos cleanly by id so no before/after or marked-up photo is ever lost
      const photoMap = new Map<string, typeof prev.photos[number]>();
      for (const ph of prev.photos || []) photoMap.set(ph.id, ph);
      for (const ph of inc.photos || []) {
        const existingPh = photoMap.get(ph.id);
        photoMap.set(ph.id, existingPh ? { ...existingPh, ...ph } : ph);
      }

      if (incTs >= prevTs) {
        obsMap.set(inc.id, {
          ...prev,
          ...inc,
          annotationShape: inc.annotationShape ?? prev.annotationShape,
          extraShapes:
            Array.isArray(inc.extraShapes) && inc.extraShapes.length > 0
              ? inc.extraShapes
              : prev.extraShapes,
          pinCustomText: inc.pinCustomText ?? prev.pinCustomText,
          assignedTo: inc.assignedTo ?? prev.assignedTo,
          dueDate: inc.dueDate ?? prev.dueDate,
          reviewStage: inc.reviewStage ?? prev.reviewStage,
          gpsCoords: inc.gpsCoords ?? prev.gpsCoords,
          inspectorNotes: inc.inspectorNotes ?? prev.inspectorNotes,
          contractorResponse: inc.contractorResponse ?? prev.contractorResponse,
          photos: Array.from(photoMap.values()),
          syncStatus: 'synced',
        });
        updatedObservations++;
      } else {
        // Still merge newly added photos from the other device safely
        obsMap.set(inc.id, {
          ...prev,
          photos: Array.from(photoMap.values()),
        });
      }
    }
  }

  const hashImage = (s?: string): string => {
    const str = String(s || '');
    if (!str) return '';
    return `${str.length}:${str.slice(0, 64)}:${str.slice(Math.floor(str.length / 2), Math.floor(str.length / 2) + 32)}:${str.slice(-48)}`;
  };

  const dpMap = new Map<string, DailyPhoto>();
  const seenHashes = new Set<string>();
  for (const dp of current.dailyPhotos) {
    dpMap.set(dp.id, dp);
    const h = hashImage(dp.annotatedUrl || dp.url);
    if (h) seenHashes.add(`${dp.linkedObservationId || ''}|${h}`);
  }

  let addedPhotos = 0;
  for (const dp of incomingPhotos) {
    if (!dp || !dp.id) continue;
    const h = hashImage(dp.annotatedUrl || dp.url);
    const hashKey = h ? `${dp.linkedObservationId || ''}|${h}` : '';
    if (!dpMap.has(dp.id)) {
      if (hashKey && seenHashes.has(hashKey)) continue;
      dpMap.set(dp.id, { ...dp, syncStatus: 'synced' });
      if (hashKey) seenHashes.add(hashKey);
      addedPhotos++;
    } else {
      const prev = dpMap.get(dp.id)!;
      const incTs = String(dp.updatedAt || `${dp.date} ${dp.time}`);
      const prevTs = String(prev.updatedAt || `${prev.date} ${prev.time}`);
      if (incTs > prevTs) {
        dpMap.set(dp.id, { ...prev, ...dp, syncStatus: 'synced' });
      }
    }
  }

  // Also ensure any incoming observation photos populate gallery cleanly without duplicates
  const mergedObservations = Array.from(obsMap.values()).sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );

  for (const obs of incomingObs) {
    if (!Array.isArray(obs.photos) || obs.photos.length === 0) continue;
    obs.photos.forEach((ph, idx) => {
      const url = ph.markedUpUrl || ph.annotatedUrl || ph.originalUrl;
      if (!url) return;
      const synthId = `dp-sync-${obs.id}-${ph.id || idx}`;
      const phHash = hashImage(url);
      const obsHashKey = phHash ? `${obs.id}|${phHash}` : '';
      const exists = Array.from(dpMap.values()).some(
        (d) =>
          d.id === synthId ||
          (d.linkedObservationId === obs.id &&
            (d.id.endsWith(`-${ph.id}`) || d.url === url || d.annotatedUrl === url)) ||
          (obsHashKey && seenHashes.has(obsHashKey))
      );
      if (!exists) {
        dpMap.set(synthId, {
          id: synthId,
          url: ph.originalUrl || url,
          annotatedUrl: ph.annotatedUrl || ph.markedUpUrl,
          date: String(obs.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 10),
          time: '09:00',
          zone: obs.locationZone || 'Piazza',
          disciplineId: obs.disciplineId,
          subDiscipline: obs.subDiscipline,
          targetModule: obs.targetModule || 'snaglist',
          caption: ph.caption || `${obs.serialNumber} — ${obs.title}`,
          source: 'site_camera',
          linkedObservationId: obs.id,
          updatedAt: obs.updatedAt || new Date().toISOString(),
          syncStatus: 'synced',
        });
        if (obsHashKey) seenHashes.add(obsHashKey);
        addedPhotos++;
      }
    });
  }

  const mergedDailyPhotos = Array.from(dpMap.values()).sort((a, b) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
  );

  const incomingZones = [
    ...(parsed.systemSettings?.customLocations || []),
    ...incomingObs.map((o) => o.locationZone).filter(Boolean),
    ...incomingPhotos.map((p) => p.zone).filter(Boolean),
  ];
  const mergedLocations =
    incomingZones.length > 0
      ? Array.from(new Set([...current.customLocations, ...incomingZones]))
      : undefined;

  if (typeof localStorage !== 'undefined') {
    if (Array.isArray(parsed.officialLetters) && parsed.officialLetters.length > 0) {
      try {
        localStorage.setItem('gem_v6_official_letters', JSON.stringify(parsed.officialLetters));
      } catch {}
    }
    if (parsed.progressReport) {
      try {
        localStorage.setItem('gem_official_photo_report_v2', JSON.stringify(parsed.progressReport));
      } catch {}
    }
  }

  return {
    mergedObservations,
    mergedDailyPhotos,
    mergedPlanning: Array.isArray(parsed.planningActivities) ? parsed.planningActivities : undefined,
    mergedIrs: Array.isArray(parsed.irMasters) ? parsed.irMasters : undefined,
    mergedLocations,
    addedObservations,
    updatedObservations,
    addedPhotos,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    sourceDevice: parsed.sourceDevice || 'unknown',
  };
}

export async function parseAndMergeOfflineSyncPackage(
  file: File,
  current: {
    observations: Observation[];
    dailyPhotos: DailyPhoto[];
    customLocations: string[];
  }
): Promise<OfflineMergeResult> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<OfflineSyncBundleV1>;
  return mergeOfflineSyncBundle(parsed, current);
}
