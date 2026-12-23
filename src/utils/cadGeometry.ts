export interface CadPoint {
  x: number;
  y: number;
}

/**
 * Converts a sequence of points into a smooth SVG quadratic Bézier curve path
 * using midpoint interpolation so freehand CAD markups render without jagged corners.
 */
export function pointsToSmoothSvgPath(pts: CadPoint[]): string {
  if (!Array.isArray(pts) || pts.length === 0) return '';
  if (pts.length === 1) {
    const p = pts[0];
    return `M ${p.x.toFixed(3)} ${p.y.toFixed(3)}`;
  }
  if (pts.length === 2) {
    const [p0, p1] = pts;
    return `M ${p0.x.toFixed(3)} ${p0.y.toFixed(3)} L ${p1.x.toFixed(3)} ${p1.y.toFixed(3)}`;
  }

  const parts: string[] = [`M ${pts[0].x.toFixed(3)} ${pts[0].y.toFixed(3)}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    parts.push(`Q ${curr.x.toFixed(3)} ${curr.y.toFixed(3)} ${midX.toFixed(3)} ${midY.toFixed(3)}`);
  }
  const last = pts[pts.length - 1];
  parts.push(`L ${last.x.toFixed(3)} ${last.y.toFixed(3)}`);
  return parts.join(' ');
}

export interface ViewportTransformState {
  scale: number;
  x: number;
  y: number;
}

/**
 * Pure cursor-anchored zoom transform for center-origin viewports.
 * Preserves the exact blueprint point under (dx, dy) from viewport center across all 4 quadrants.
 */
export function computeCursorCenteredZoom(
  current: ViewportTransformState,
  factor: number,
  pointerOffsetFromCenter?: { dx: number; dy: number },
  minScale = 0.45,
  maxScale = 24
): ViewportTransformState {
  const newScale = Math.min(maxScale, Math.max(minScale, Number((current.scale * factor).toFixed(4))));
  if (newScale === current.scale || current.scale <= 0) return current;
  const ratio = newScale / current.scale;
  if (pointerOffsetFromCenter) {
    const { dx, dy } = pointerOffsetFromCenter;
    return {
      scale: newScale,
      x: dx - ratio * (dx - current.x),
      y: dy - ratio * (dy - current.y),
    };
  }
  return {
    scale: newScale,
    x: current.x * ratio,
    y: current.y * ratio,
  };
}

/**
 * Generates an SVG points string for a 5-point engineering star inside bounding box [p0, p1].
 */
export function buildStarPointsString(p0: CadPoint, p1: CadPoint): string {
  const cx = (p0.x + p1.x) / 2;
  const cy = (p0.y + p1.y) / 2;
  const outerR = Math.max(0.8, Math.max(Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y)) / 2);
  const innerR = outerR * 0.42;
  const coords: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    coords.push(`${(cx + r * Math.cos(ang)).toFixed(3)},${(cy + r * Math.sin(ang)).toFixed(3)}`);
  }
  return coords.join(' ');
}

