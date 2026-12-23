export interface PinClusterItem {
  id: string;
  pin: { x: number; y: number };
}

export interface PinCluster<T extends PinClusterItem> {
  id: string;
  center: { x: number; y: number };
  items: T[];
  isCluster: boolean;
}

/**
 * Groups nearby blueprint pins spatially based on current zoom level so densely
 * packed snags cluster cleanly at overview zoom and unpack automatically on zoom-in.
 */
export function clusterBlueprintPins<T extends PinClusterItem>(
  items: T[],
  zoom = 1,
  baseThresholdPct = 4.2
): PinCluster<T>[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const effectiveZoom = Math.max(0.5, zoom);
  const threshold = Math.max(0.45, baseThresholdPct / Math.sqrt(effectiveZoom));
  const visited = new Set<string>();
  const clusters: PinCluster<T>[] = [];

  for (let i = 0; i < items.length; i++) {
    const seed = items[i];
    if (visited.has(seed.id)) continue;
    visited.add(seed.id);

    const group: T[] = [seed];
    let sumX = seed.pin.x;
    let sumY = seed.pin.y;

    for (let j = i + 1; j < items.length; j++) {
      const candidate = items[j];
      if (visited.has(candidate.id)) continue;
      const cx = sumX / group.length;
      const cy = sumY / group.length;
      const dist = Math.hypot(candidate.pin.x - cx, candidate.pin.y - cy);
      if (dist <= threshold) {
        visited.add(candidate.id);
        group.push(candidate);
        sumX += candidate.pin.x;
        sumY += candidate.pin.y;
      }
    }

    clusters.push({
      id: group.length > 1 ? `cluster-${group.map((g) => g.id).sort().join('-').slice(0, 48)}` : seed.id,
      center: {
        x: Math.round((sumX / group.length) * 100) / 100,
        y: Math.round((sumY / group.length) * 100) / 100,
      },
      items: group,
      isCluster: group.length > 1,
    });
  }

  return clusters;
}
