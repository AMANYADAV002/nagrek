import type { LngLat } from "@/lib/map/measure";

export type TravelMode = "auto" | "pedestrian" | "bicycle" | "motorcycle";
export type RoutePreference = "fastest" | "shortest";

export type RouteRequest = {
  points: { latitude: number; longitude: number }[];
  mode: TravelMode;
  preference: RoutePreference;
  avoidTolls: boolean;
  avoidHighways: boolean;
  avoidFerries: boolean;
};

export type RouteStep = {
  instruction: string;
  distanceKm: number;
  durationSec: number;
  shapeIndex: number;
  maneuver?: string;
  modifier?: string;
  name?: string;
  at?: LngLat;
};

export type RouteOption = {
  preference: RoutePreference;
  mode: TravelMode;
  distanceKm: number;
  durationSec: number;
  trafficAware: false;
  hasToll: boolean;
  hasHighway: boolean;
  hasFerry: boolean;
  geometry: LngLat[];
  steps: RouteStep[];
};

type ValhallaManeuver = {
  instruction?: string;
  length?: number;
  time?: number;
  begin_shape_index?: number;
};

type ValhallaTrip = {
  summary?: { time?: number; length?: number; has_toll?: boolean; has_highway?: boolean; has_ferry?: boolean };
  legs?: { shape?: string; maneuvers?: ValhallaManeuver[] }[];
};

/** Valhalla's route shape uses polyline precision 6. */
export function decodePolyline(value: string, precision = 6): LngLat[] {
  const coordinates: LngLat[] = [];
  const factor = 10 ** precision;
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  while (index < value.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = value.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    latitude += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      byte = value.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    longitude += result & 1 ? ~(result >> 1) : result >> 1;
    coordinates.push([longitude / factor, latitude / factor]);
  }
  return coordinates;
}

export function valhallaBody(request: RouteRequest): Record<string, unknown> {
  const costingOptions: Record<string, number | boolean> = {
    shortest: request.preference === "shortest",
    use_ferries: request.avoidFerries ? 0 : 1,
  };
  if (request.mode === "auto" || request.mode === "motorcycle") {
    costingOptions.use_highways = request.avoidHighways ? 0 : 1;
    costingOptions.use_tolls = request.avoidTolls ? 0 : 1;
  }
  return {
    locations: request.points.map((point) => ({ lat: point.latitude, lon: point.longitude })),
    costing: request.mode,
    costing_options: { [request.mode]: costingOptions },
    alternates: 2,
    directions_options: { units: "kilometers", language: "en-US" },
  };
}

function readTrip(trip: ValhallaTrip, request: RouteRequest): RouteOption | null {
  const leg = trip.legs?.[0];
  if (!leg?.shape || !trip.summary) return null;
  const geometry = decodePolyline(leg.shape);
  if (geometry.length < 2) return null;
  const steps = (leg.maneuvers ?? []).flatMap((step) => {
    if (!step.instruction) return [];
    return [{
      instruction: step.instruction,
      distanceKm: step.length ?? 0,
      durationSec: step.time ?? 0,
      shapeIndex: step.begin_shape_index ?? 0,
    }];
  });
  return {
    preference: request.preference,
    mode: request.mode,
    distanceKm: trip.summary.length ?? 0,
    durationSec: trip.summary.time ?? 0,
    trafficAware: false,
    hasToll: Boolean(trip.summary.has_toll),
    hasHighway: Boolean(trip.summary.has_highway),
    hasFerry: Boolean(trip.summary.has_ferry),
    geometry,
    steps,
  };
}

export function parseValhalla(payload: unknown, request: RouteRequest): RouteOption[] {
  const body = payload as { trip?: ValhallaTrip; alternates?: { trip?: ValhallaTrip }[] } | null;
  const routes: RouteOption[] = [];
  if (body?.trip) {
    const primary = readTrip(body.trip, request);
    if (primary) routes.push(primary);
  }
  for (const alternate of body?.alternates ?? []) {
    if (!alternate.trip) continue;
    const route = readTrip(alternate.trip, request);
    if (route) routes.push(route);
  }
  return routes;
}

export function preferenceLabel(preference: RoutePreference): string {
  return preference === "shortest" ? "Shortest by distance" : "Fastest by time";
}
