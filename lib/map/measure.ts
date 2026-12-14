export type LngLat = [number, number];

export type TrackFix = {
  longitude: number;
  latitude: number;
  accuracy: number;
  recordedAt: number;
};

const EARTH_M = 6_371_000;
const MAX_ACCURACY_M = 50;
const MAX_SPEED_MPS = 55;

/** True when the drawn line still begins at FROM and ends at TO. */
export function routeAnchored(line: readonly LngLat[], start: LngLat, end: LngLat, limitMeters = 20_000): boolean {
  if (line.length < 2) return false;
  return haversineMeters(start, line[0]) <= limitMeters && haversineMeters(end, line[line.length - 1]) <= limitMeters;
}

export function haversineMeters(a: LngLat, b: LngLat): number {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathDistanceMeters(points: readonly LngLat[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) sum += haversineMeters(points[i - 1], points[i]);
  return sum;
}

/** Keeps fixes that are precise enough and do not imply an impossible jump. */
export function cleanTrack(fixes: readonly TrackFix[]): TrackFix[] {
  const sorted = [...fixes].sort((a, b) => a.recordedAt - b.recordedAt);
  const kept: TrackFix[] = [];
  for (const fix of sorted) {
    if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) continue;
    if (!Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > MAX_ACCURACY_M) continue;
    const prev = kept.at(-1);
    if (prev) {
      const meters = haversineMeters([prev.longitude, prev.latitude], [fix.longitude, fix.latitude]);
      const seconds = (fix.recordedAt - prev.recordedAt) / 1000;
      if (seconds <= 0) continue;
      if (meters / seconds > MAX_SPEED_MPS) continue;
    }
    kept.push(fix);
  }
  return kept;
}

export function trackDistanceMeters(fixes: readonly TrackFix[]): number {
  return pathDistanceMeters(cleanTrack(fixes).map((fix) => [fix.longitude, fix.latitude]));
}

/** Counts time only across gaps shorter than two minutes, so a pause is not travel time. */
export function movingSeconds(fixes: readonly TrackFix[]): number {
  const kept = cleanTrack(fixes);
  let total = 0;
  for (let i = 1; i < kept.length; i += 1) {
    const gap = (kept[i].recordedAt - kept[i - 1].recordedAt) / 1000;
    if (gap > 0 && gap < 120) total += gap;
  }
  return Math.round(total);
}

function projectMeters(point: LngLat, origin: LngLat): [number, number] {
  const lat0 = (origin[1] * Math.PI) / 180;
  const x = ((point[0] - origin[0]) * Math.PI) / 180 * Math.cos(lat0) * EARTH_M;
  const y = ((point[1] - origin[1]) * Math.PI) / 180 * EARTH_M;
  return [x, y];
}

function closestSegment(point: LngLat, line: readonly LngLat[]) {
  let best = Infinity;
  let bestIndex = 0;
  let bestAlong = 0;
  const lengths: number[] = [];
  for (let i = 1; i < line.length; i += 1) {
    const span = haversineMeters(line[i - 1], line[i]);
    lengths.push(span);
    const origin = line[i - 1];
    const a = projectMeters(line[i - 1], origin);
    const b = projectMeters(line[i], origin);
    const p = projectMeters(point, origin);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    const closest: LngLat = [origin[0] + (line[i][0] - origin[0]) * t, origin[1] + (line[i][1] - origin[1]) * t];
    const meters = haversineMeters(point, closest);
    if (meters < best) {
      best = meters;
      bestIndex = i - 1;
      bestAlong = span * t;
    }
  }
  return { best, bestIndex, bestAlong, lengths };
}

/** Shortest distance from a point to a road line, in meters. */
export function distanceToPathMeters(point: LngLat, line: readonly LngLat[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return haversineMeters(point, line[0]);
  return closestSegment(point, line).best;
}

export function remainingDistanceMeters(point: LngLat, line: readonly LngLat[]): number {
  if (line.length < 2) return 0;
  const { bestIndex, bestAlong, lengths } = closestSegment(point, line);
  let rest = lengths[bestIndex] - bestAlong;
  for (let i = bestIndex + 1; i < lengths.length; i += 1) rest += lengths[i];
  return Math.max(0, rest);
}

export function nearestShapeIndex(point: LngLat, line: readonly LngLat[]): number {
  let best = Infinity;
  let index = 0;
  for (let i = 0; i < line.length; i += 1) {
    const meters = haversineMeters(point, line[i]);
    if (meters < best) {
      best = meters;
      index = i;
    }
  }
  return index;
}
