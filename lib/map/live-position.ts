import { haversineMeters, type LngLat } from "@/lib/map/measure";
import { bearingDegrees } from "@/lib/map/navigation";

export type HeadingSource = "device" | "course" | "travel" | "none";

export type RawFix = {
  longitude: number;
  latitude: number;
  accuracy: number;
  speed: number | null;
  course: number | null;
  at: number;
};

export type LiveSample = {
  longitude: number;
  latitude: number;
  accuracy: number;
  speed: number | null;
  arrow: number | null;
  mapBearing: number | null;
  source: HeadingSource;
};

type HeadingMemory = { shown: number | null; pending: number | null; count: number };

export type TrackState = {
  point: LngLat | null;
  at: number;
  accuracy: number;
  travel: number | null;
  arrow: HeadingMemory;
  device: HeadingMemory;
};

const MAX_SPEED_MPS = 50;
const MOVE_METERS = 4;
const WALK_MPS = 1.2;

export function createTrackState(): TrackState {
  return {
    point: null,
    at: 0,
    accuracy: Number.POSITIVE_INFINITY,
    travel: null,
    arrow: { shown: null, pending: null, count: 0 },
    device: { shown: null, pending: null, count: 0 },
  };
}

export function normalizeHeading(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const wrapped = degrees % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** Signed shortest turn, in degrees, from one heading to another. */
export function angleDelta(from: number, to: number): number {
  return ((normalizeHeading(to) - normalizeHeading(from) + 540) % 360) - 180;
}

/** Circular smoothing. A single large jump is held until a second reading agrees. */
export function stepHeading(memory: HeadingMemory, next: number | null): HeadingMemory {
  if (next == null || !Number.isFinite(next)) return memory;
  const value = normalizeHeading(next);
  if (memory.shown == null) return { shown: value, pending: null, count: 0 };
  const delta = angleDelta(memory.shown, value);
  if (Math.abs(delta) > 70) {
    const agrees = memory.pending != null && Math.abs(angleDelta(memory.pending, value)) < 25;
    const count = agrees ? memory.count + 1 : 1;
    if (count < 2) return { shown: memory.shown, pending: value, count };
    return { shown: normalizeHeading(memory.shown + delta * 0.45), pending: null, count: 0 };
  }
  return { shown: normalizeHeading(memory.shown + delta * 0.35), pending: null, count: 0 };
}

/**
 * Degrees the device has yawed, clockwise.
 * iOS reports webkitCompassHeading. Other browsers report alpha, including a relative gyro.
 * Relative alpha is not true north, but it still changes as the device turns, which is what rotates the arrow.
 */
export function compassHeading(reading: { alpha?: number | null; absolute?: boolean; webkitCompassHeading?: number | null }): number | null {
  const ios = reading.webkitCompassHeading;
  if (typeof ios === "number" && Number.isFinite(ios)) return normalizeHeading(ios);
  if (typeof reading.alpha !== "number" || !Number.isFinite(reading.alpha)) return null;
  return normalizeHeading(360 - reading.alpha);
}

/** Yaw from a device-orientation quaternion, clockwise degrees. */
export function yawFromQuaternion(x: number, y: number, z: number, w: number): number | null {
  if (![x, y, z, w].every(Number.isFinite)) return null;
  const siny = 2 * (w * z + x * y);
  const cosy = 1 - 2 * (y * y + z * z);
  return normalizeHeading((Math.atan2(siny, cosy) * 180) / Math.PI);
}

export function chooseHeading(input: {
  device: number | null;
  travel: number | null;
  course: number | null;
  speed: number;
}): { arrow: number | null; mapBearing: number | null; source: HeadingSource } {
  const moving = input.speed >= WALK_MPS;
  let mapBearing: number | null = null;
  let movingSource: HeadingSource = "none";
  if (moving && input.course != null && input.course >= 0 && input.course <= 360) {
    if (input.travel == null || Math.abs(angleDelta(input.travel, input.course)) <= 50) {
      mapBearing = normalizeHeading(input.course);
      movingSource = "course";
    }
  }
  if (mapBearing == null && moving && input.travel != null) {
    mapBearing = input.travel;
    movingSource = "travel";
  }
  if (input.device != null) return { arrow: input.device, mapBearing, source: "device" };
  if (mapBearing != null) return { arrow: mapBearing, mapBearing, source: movingSource };
  return { arrow: null, mapBearing: null, source: "none" };
}

export function destinationPoint(origin: LngLat, bearing: number, distanceM: number): LngLat {
  const br = (bearing * Math.PI) / 180;
  const lat = (origin[1] * Math.PI) / 180;
  const dLat = ((distanceM * Math.cos(br)) / 6_371_000) * (180 / Math.PI);
  const dLng = ((distanceM * Math.sin(br)) / (6_371_000 * Math.cos(lat))) * (180 / Math.PI);
  return [origin[0] + dLng, origin[1] + dLat];
}

export function circleRing(origin: LngLat, radiusM: number, steps = 48): LngLat[] {
  const ring: LngLat[] = [];
  for (let index = 0; index <= steps; index += 1) {
    ring.push(destinationPoint(origin, (index / steps) * 360, Math.max(0, radiusM)));
  }
  return ring;
}

export function coneRing(origin: LngLat, heading: number, lengthM = 36, halfAngle = 28): LngLat[] {
  const ring: LngLat[] = [origin];
  const steps = 8;
  for (let index = 0; index <= steps; index += 1) {
    const bearing = heading - halfAngle + ((2 * halfAngle) * index) / steps;
    ring.push(destinationPoint(origin, bearing, lengthM));
  }
  ring.push(origin);
  return ring;
}

function smoothPoint(previous: LngLat, next: LngLat, accuracy: number): LngLat {
  const alpha = accuracy <= 15 ? 0.7 : accuracy <= 40 ? 0.45 : 0.2;
  return [previous[0] + (next[0] - previous[0]) * alpha, previous[1] + (next[1] - previous[1]) * alpha];
}

/** Point the arrow at the device yaw immediately. Map bearing is left to the GPS fix. */
export function pushDevice(state: TrackState, deviceHeading: number | null): { state: TrackState; arrow: number | null } {
  if (deviceHeading == null || !Number.isFinite(deviceHeading)) return { state, arrow: state.arrow.shown };
  const shown = normalizeHeading(deviceHeading);
  const memory = { shown, pending: null, count: 0 };
  return { state: { ...state, device: memory, arrow: memory }, arrow: shown };
}

/** Accept a GPS fix, reject an impossible jump, and choose arrow vs map bearing. */
export function pushFix(state: TrackState, raw: RawFix, deviceHeading: number | null): { state: TrackState; sample: LiveSample | null } {
  if (!Number.isFinite(raw.longitude) || !Number.isFinite(raw.latitude)) return { state, sample: null };
  if (!Number.isFinite(raw.accuracy) || raw.accuracy < 0) return { state, sample: null };
  const device = stepHeading(state.device, deviceHeading);
  let point: LngLat = [raw.longitude, raw.latitude];
  if (state.point) {
    const seconds = Math.max(0.001, (raw.at - state.at) / 1000);
    const distance = haversineMeters(state.point, point);
    if (distance / seconds > MAX_SPEED_MPS) return { state: { ...state, device }, sample: null };
    if (state.accuracy <= 30 && raw.accuracy > 150 && distance < 40) return { state: { ...state, device }, sample: null };
    point = smoothPoint(state.point, point, raw.accuracy);
  }
  let travel = state.travel;
  const moved = state.point ? haversineMeters(state.point, point) : 0;
  const seconds = state.point ? Math.max(0.001, (raw.at - state.at) / 1000) : 0;
  const derived = state.point ? moved / seconds : null;
  const speed = raw.speed != null && raw.speed >= 0 ? raw.speed : derived;
  if (state.point && moved >= MOVE_METERS && (speed ?? 0) >= WALK_MPS) {
    travel = bearingDegrees(state.point, point);
  }
  const choice = chooseHeading({
    device: device.shown,
    travel,
    course: raw.course,
    speed: speed ?? 0,
  });
  const arrow = choice.source === "device" && choice.arrow != null
    ? { shown: choice.arrow, pending: null, count: 0 }
    : stepHeading(state.arrow, choice.arrow);
  const next: TrackState = {
    point,
    at: raw.at,
    accuracy: raw.accuracy,
    travel,
    arrow,
    device,
  };
  return {
    state: next,
    sample: {
      longitude: point[0],
      latitude: point[1],
      accuracy: raw.accuracy,
      speed,
      arrow: arrow.shown,
      mapBearing: choice.mapBearing,
      source: choice.source,
    },
  };
}
