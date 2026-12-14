import { haversineMeters, nearestShapeIndex, type LngLat } from "@/lib/map/measure";
import type { RouteStep } from "@/lib/map/valhalla";

export type ManeuverKind = "left" | "right" | "straight" | "roundabout" | "uturn" | "arrive" | "depart";

const TURN_METERS = 25;
const ARRIVE_METERS = 30;
const OFF_ROUTE_METERS = 50;
const REROUTE_GAP_MS = 20_000;

export function maneuverOf(step: { maneuver?: string; modifier?: string; instruction?: string }): ManeuverKind {
  const type = (step.maneuver ?? "").toLowerCase();
  const modifier = (step.modifier ?? "").toLowerCase();
  const text = (step.instruction ?? "").toLowerCase();
  if (type === "arrive" || text.includes("arrived")) return "arrive";
  if (type === "roundabout" || type === "rotary" || text.includes("roundabout")) return "roundabout";
  if (modifier.includes("uturn") || type.includes("uturn") || text.includes("u-turn") || text.includes("uturn")) return "uturn";
  if (modifier.includes("left") || text.includes("left")) return "left";
  if (modifier.includes("right") || text.includes("right")) return "right";
  if (type === "depart") return "depart";
  return "straight";
}

/** "In 350 m" or "In 1.2 km". */
export function countdown(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "In 0 m";
  if (meters >= 1000) return `In ${(meters / 1000).toFixed(1)} km`;
  if (meters >= 100) return `In ${Math.round(meters / 10) * 10} m`;
  return `In ${Math.max(0, Math.round(meters))} m`;
}

export function voicePhrase(meters: number, instruction: string): string {
  const line = instruction.replace(/\.$/, "");
  if (meters >= 950) return `In ${(meters / 1000).toFixed(1)} kilometers, ${line}`;
  const rounded = Math.max(20, Math.round(meters / 10) * 10);
  return `In ${rounded} meters, ${line}`;
}

export function bearingDegrees(from: LngLat, to: LngLat): number {
  const [lng1, lat1] = from;
  const [lng2, lat2] = to;
  const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x = Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180)
    - Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(((lng2 - lng1) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function stepPoint(step: RouteStep, line: readonly LngLat[]): LngLat | null {
  if (step.at) return step.at;
  if (!line.length) return null;
  return line[Math.min(Math.max(step.shapeIndex, 0), line.length - 1)];
}

/** The next maneuver that is still more than 25 m ahead. */
export function upcomingStep(point: LngLat, steps: readonly RouteStep[], line: readonly LngLat[]) {
  const passed = nearestShapeIndex(point, line);
  for (const step of steps) {
    if (step.maneuver === "depart") continue;
    const at = stepPoint(step, line);
    if (!at) continue;
    if (step.shapeIndex + 1 < passed && maneuverOf(step) !== "arrive") continue;
    const meters = haversineMeters(point, at);
    if (meters <= TURN_METERS && maneuverOf(step) !== "arrive") continue;
    return { step, meters, at };
  }
  const last = steps[steps.length - 1];
  const at = last ? stepPoint(last, line) : line[line.length - 1];
  return last && at ? { step: last, meters: haversineMeters(point, at), at } : null;
}

export function splitTravel(point: LngLat, line: readonly LngLat[]): { traveled: LngLat[]; ahead: LngLat[] } {
  if (line.length < 2) return { traveled: [...line], ahead: [...line] };
  const index = nearestShapeIndex(point, line);
  return {
    traveled: line.slice(0, Math.max(1, index + 1)),
    ahead: line.slice(Math.max(0, index)),
  };
}

export function shouldReroute(distanceMeters: number, now: number, lastRerouteAt: number): boolean {
  return distanceMeters > OFF_ROUTE_METERS && now - lastRerouteAt > REROUTE_GAP_MS;
}

export function arrivedAt(point: LngLat, destination: LngLat): boolean {
  return haversineMeters(point, destination) <= ARRIVE_METERS;
}

/** Point that sits `distance` meters from the start of the line. */
export function pointAtDistance(line: readonly LngLat[], distance: number): { point: LngLat; heading: number; done: boolean } {
  if (line.length === 0) return { point: [0, 0], heading: 0, done: true };
  if (line.length === 1 || distance <= 0) return { point: line[0], heading: line.length > 1 ? bearingDegrees(line[0], line[1]) : 0, done: distance > 0 && line.length === 1 };
  let left = distance;
  for (let index = 1; index < line.length; index += 1) {
    const span = haversineMeters(line[index - 1], line[index]);
    if (left <= span) {
      const t = span === 0 ? 0 : left / span;
      return {
        point: [
          line[index - 1][0] + (line[index][0] - line[index - 1][0]) * t,
          line[index - 1][1] + (line[index][1] - line[index - 1][1]) * t,
        ],
        heading: bearingDegrees(line[index - 1], line[index]),
        done: false,
      };
    }
    left -= span;
  }
  const prev = line[line.length - 2];
  return { point: line[line.length - 1], heading: bearingDegrees(prev, line[line.length - 1]), done: true };
}
