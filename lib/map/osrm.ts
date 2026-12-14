import type { LngLat } from "@/lib/map/measure";
import { decodePolyline, type RouteOption, type RouteRequest, type RouteStep } from "@/lib/map/valhalla";

type OsrmStep = {
  distance?: number;
  duration?: number;
  name?: string;
  maneuver?: { type?: string; modifier?: string; location?: [number, number] };
};

type OsrmRoute = {
  distance?: number;
  duration?: number;
  geometry?: string | { coordinates?: [number, number][] };
  legs?: { steps?: OsrmStep[] }[];
};

function nearestIndex(point: [number, number] | undefined, line: LngLat[]): number {
  if (!point || line.length === 0) return 0;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < line.length; index += 1) {
    const [lng, lat] = line[index];
    const score = (lng - point[0]) ** 2 + (lat - point[1]) ** 2;
    if (score < bestDistance) {
      best = index;
      bestDistance = score;
    }
  }
  return best;
}

function instruction(step: OsrmStep): string {
  const type = step.maneuver?.type ?? "continue";
  const modifier = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : "";
  const road = step.name ? ` onto ${step.name}` : "";
  if (type === "arrive") return "You have arrived.";
  if (type === "depart") return `Head${modifier}${road}`.replace(/\s+/g, " ").trim();
  const sentence = `${type}${modifier}${road}`.replace(/_/g, " ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function readGeometry(geometry: OsrmRoute["geometry"]): LngLat[] {
  if (typeof geometry === "string") return decodePolyline(geometry, 5);
  const coordinates = geometry?.coordinates;
  if (!Array.isArray(coordinates)) return [];
  return coordinates.filter((pair) => Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]));
}

function readRoute(route: OsrmRoute, request: RouteRequest): RouteOption | null {
  if (!route.geometry) return null;
  const geometry = readGeometry(route.geometry);
  if (geometry.length < 2) return null;
  const steps: RouteStep[] = [];
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      const at = step.maneuver?.location;
      steps.push({
        instruction: instruction(step),
        distanceKm: (step.distance ?? 0) / 1000,
        durationSec: step.duration ?? 0,
        shapeIndex: nearestIndex(at, geometry),
        maneuver: step.maneuver?.type,
        modifier: step.maneuver?.modifier,
        name: step.name,
        at: at && at.length >= 2 ? [at[0], at[1]] : undefined,
      });
    }
  }
  return {
    preference: request.preference,
    mode: request.mode,
    distanceKm: (route.distance ?? 0) / 1000,
    durationSec: route.duration ?? 0,
    trafficAware: false,
    hasToll: false,
    hasHighway: false,
    hasFerry: false,
    geometry,
    steps,
  };
}

export function osrmProfile(mode: RouteRequest["mode"]): "driving" | "foot" | "bike" {
  if (mode === "pedestrian") return "foot";
  if (mode === "bicycle") return "bike";
  return "driving";
}

/** Public OSRM returns road alternatives. It does not report tolls or live traffic. */
export function parseOsrm(payload: unknown, request: RouteRequest): RouteOption[] {
  const routes = (payload as { routes?: OsrmRoute[] } | null)?.routes;
  if (!Array.isArray(routes)) return [];
  const parsed = routes.flatMap((route) => {
    const option = readRoute(route, request);
    return option ? [option] : [];
  });
  parsed.sort((a, b) => (request.preference === "shortest" ? a.distanceKm - b.distanceKm : a.durationSec - b.durationSec));
  return parsed;
}
