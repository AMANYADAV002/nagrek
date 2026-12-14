"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { cleanTrack, haversineMeters, movingSeconds, trackDistanceMeters, type TrackFix } from "@/lib/map/measure";
import { dishesFor } from "@/lib/data/city-guide";
import { parseNominatim } from "@/lib/map/nominatim";
import { osrmProfile, parseOsrm } from "@/lib/map/osrm";
import { overpassQuery, parseOverpass } from "@/lib/map/overpass";
import { parsePhoton, type PlaceHit } from "@/lib/map/photon";
import { parseValhalla, preferenceLabel, valhallaBody, type RouteOption, type RouteRequest, type TravelMode } from "@/lib/map/valhalla";
import { NEARBY, type NearbyCategory } from "@/lib/map/voice";
import { getMember, type Caller, type Fail } from "@/lib/server/caller";
import type { PlanId } from "@/lib/types";
import { rateLimited, SLOW_DOWN } from "@/lib/server/rate-limit";

const PHOTON = "https://photon.komoot.io";
const NOMINATIM = "https://nominatim.openstreetmap.org";
const OSRM = "https://router.project-osrm.org";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const VALHALLA = process.env.VALHALLA_URL || "https://valhalla1.openstreetmap.de";
const GEO_AGENT = "Nagrek/1.0 (local map; founder@nagrek.com)";
let lastNominatimAt = 0;
const CACHE_MS = 10 * 60_000;

const point = z.object({
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
});

const routeSchema = z.object({
  points: z.array(point).min(2).max(6),
  mode: z.enum(["auto", "pedestrian", "bicycle", "motorcycle"]),
  preference: z.enum(["fastest", "shortest"]),
  avoidTolls: z.boolean(),
  avoidHighways: z.boolean(),
  avoidFerries: z.boolean(),
});

const placeSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(280).optional(),
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
  address: z.string().trim().max(240).optional(),
  category: z.string().trim().min(1).max(40),
});

const fixSchema = z.object({
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
  accuracy: z.number().gte(0).lte(5000),
  recordedAt: z.number().int(),
});

type CacheEntry = { at: number; places: PlaceHit[] };
const searchCache = new Map<string, CacheEntry>();

async function clientKey(bucket: string) {
  const headerStore = await headers();
  const ip = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return `${bucket}:${ip}`;
}

async function nominatimSlot() {
  const wait = Math.max(0, 1100 - (Date.now() - lastNominatimAt));
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastNominatimAt = Date.now();
}

function missingTable(error: { message?: string; code?: string } | null) {
  if (!error) return null;
  if (error.code === "42P01" || /relation|does not exist|schema cache/i.test(error.message ?? "")) {
    return "Saved places and journeys are not in the database yet. Run supabase/migrations/20261204153000_maps_navigation.sql in the Supabase SQL editor.";
  }
  return "That could not be saved. Try again.";
}

export async function searchPlaces(query: string, near?: { latitude: number; longitude: number }) {
  const text = query.trim();
  if (text.length < 3 || text.length > 80) return { ok: false as const, error: "Type at least 3 characters." };
  if (await clientKey("geo").then((key) => rateLimited(key, 30, 60_000))) return SLOW_DOWN;
  const focus = near && point.safeParse(near).success ? near : undefined;
  const cacheKey = `${text.toLowerCase()}|${focus ? `${focus.latitude.toFixed(2)},${focus.longitude.toFixed(2)}` : ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return { ok: true as const, places: cached.places };
  try {
    await nominatimSlot();
    const lookup = new URL("/search", NOMINATIM);
    lookup.searchParams.set("q", text);
    lookup.searchParams.set("format", "jsonv2");
    lookup.searchParams.set("limit", "6");
    lookup.searchParams.set("addressdetails", "1");
    if (focus) {
      lookup.searchParams.set("lat", String(focus.latitude));
      lookup.searchParams.set("lon", String(focus.longitude));
    }
    const response = await fetch(lookup, {
      headers: { Accept: "application/json", "User-Agent": GEO_AGENT },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return { ok: false as const, error: "Place search is unavailable right now." };
    const places = parseNominatim(await response.json());
    searchCache.set(cacheKey, { at: Date.now(), places });
    return { ok: true as const, places };
  } catch {
    return { ok: false as const, error: "Place search could not be reached." };
  }
}

export async function reversePlace(latitude: number, longitude: number) {
  const parsed = point.safeParse({ latitude, longitude });
  if (!parsed.success) return { ok: false as const, error: "That point is not a location." };
  if (await clientKey("rev").then((key) => rateLimited(key, 20, 60_000))) return SLOW_DOWN;
  const url = new URL("/reverse", PHOTON);
  url.searchParams.set("lat", String(parsed.data.latitude));
  url.searchParams.set("lon", String(parsed.data.longitude));
  url.searchParams.set("lang", "en");
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return { ok: false as const, error: "No address was found for that point." };
    const [place] = parsePhoton(await response.json());
    if (!place) return { ok: false as const, error: "No address was found for that point." };
    return { ok: true as const, place: { ...place, latitude: parsed.data.latitude, longitude: parsed.data.longitude } };
  } catch {
    return { ok: false as const, error: "Address lookup could not be reached." };
  }
}

const exploreCache = new Map<string, { at: number; places: PlaceHit[]; dishes: string[] }>();

export async function exploreAround(input: { name: string; latitude: number; longitude: number; category: string }) {
  const parsed = point.safeParse(input);
  const name = input.name.trim().slice(0, 80);
  if (!parsed.success || name.length < 2) return { ok: false as const, error: "Choose a city first." };
  if (await clientKey("overpass").then((key) => rateLimited(key, 12, 60_000))) return SLOW_DOWN;
  const category = input.category || "food";
  const cacheKey = `${name.toLowerCase()}|${category}|${parsed.data.latitude.toFixed(2)},${parsed.data.longitude.toFixed(2)}`;
  const cached = exploreCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return { ok: true as const, places: cached.places, dishes: cached.dishes, cached: true };
  }
  try {
    const body = `data=${encodeURIComponent(overpassQuery(category, parsed.data.latitude, parsed.data.longitude))}`;
    let payload: unknown = null;
    for (const endpoint of OVERPASS) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": GEO_AGENT },
          body,
          signal: AbortSignal.timeout(12_000),
        });
        if (!response.ok) continue;
        payload = await response.json();
        break;
      } catch {
        // Try the next public Overpass instance.
      }
    }
    if (!payload) return { ok: false as const, error: "Place search for that city is unavailable right now." };
    const origin: [number, number] = [parsed.data.longitude, parsed.data.latitude];
    const places = parseOverpass(payload)
      .sort((a, b) => haversineMeters(origin, [a.longitude, a.latitude]) - haversineMeters(origin, [b.longitude, b.latitude]))
      .slice(0, 24);
    const dishes = dishesFor(name, places.flatMap((place) => place.address.split(",").map((part) => part.trim())));
    exploreCache.set(cacheKey, { at: Date.now(), places, dishes });
    return { ok: true as const, places, dishes, cached: false };
  } catch {
    return { ok: false as const, error: "The place directory could not be reached." };
  }
}

export async function nearbyPlaces(category: NearbyCategory, near: { latitude: number; longitude: number }) {
  const known = NEARBY.find((item) => item.id === category);
  const parsed = point.safeParse(near);
  if (!known || !parsed.success) return { ok: false as const, error: "That nearby search is not available." };
  const result = await searchPlaces(known.query, parsed.data);
  if (!result.ok) return result;
  return { ok: true as const, places: result.places, category: known.label };
}

export async function calculateRoute(input: RouteRequest): Promise<{ ok: true; routes: RouteOption[]; note: string } | { ok: false; error: string }> {
  const parsed = routeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That route request is not valid." };
  if (await clientKey("route").then((key) => rateLimited(key, 30, 60_000))) return SLOW_DOWN;
  const request = parsed.data;
  try {
    const profile = osrmProfile(request.mode);
    const coords = request.points.map((stop) => `${stop.longitude},${stop.latitude}`).join(";");
    const osrmUrl = new URL(`/route/v1/${profile}/${coords}`, OSRM);
    osrmUrl.searchParams.set("overview", "full");
    osrmUrl.searchParams.set("geometries", "geojson");
    osrmUrl.searchParams.set("steps", "true");
    osrmUrl.searchParams.set("alternatives", "true");
    const osrmResponse = await fetch(osrmUrl, {
      headers: { Accept: "application/json", "User-Agent": GEO_AGENT },
      signal: AbortSignal.timeout(8_000),
    });
    if (osrmResponse.ok) {
      const routes = parseOsrm(await osrmResponse.json(), request);
      if (routes.length) {
        const exclusions = request.avoidTolls || request.avoidHighways || request.avoidFerries
          ? " Public OSRM does not apply toll, highway, or ferry exclusions."
          : "";
        return { ok: true as const, routes, note: `${preferenceLabel(request.preference)}. Times are ordinary estimates. Live traffic is not included.${exclusions}` };
      }
    }
    const response = await fetch(`${VALHALLA.replace(/\/$/, "")}/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(valhallaBody(request)),
      signal: AbortSignal.timeout(8_000),
    });
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      const message = typeof payload?.error === "string" ? payload.error.slice(0, 180) : "";
      return { ok: false, error: message || "No road route was found for those points." };
    }
    const routes = parseValhalla(payload, request);
    if (!routes.length) return { ok: false, error: "No road route was found for those points." };
    const label = preferenceLabel(request.preference);
    return {
      ok: true,
      routes,
      note: `${label}. Times are ordinary estimates. Live traffic is not included.`,
    };
  } catch {
    return { ok: false, error: "The routing service could not be reached." };
  }
}

async function member(): Promise<(Caller & { plan: PlanId }) | Fail> {
  const caller = await getMember();
  if (!("userId" in caller)) return caller;
  return caller;
}

export async function listSavedPlaces() {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { data, error } = await caller.admin
    .from("saved_places")
    .select("id, name, description, latitude, longitude, address, category, created_at, updated_at")
    .eq("user_id", caller.userId)
    .order("updated_at", { ascending: false });
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const, places: data ?? [] };
}

export async function savePlace(input: z.infer<typeof placeSchema>) {
  const parsed = placeSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Check the place name and location." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const row = {
    user_id: caller.userId,
    name: parsed.data.name,
    description: parsed.data.description ?? "",
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    address: parsed.data.address ?? "",
    category: parsed.data.category.toLowerCase(),
    updated_at: new Date().toISOString(),
  };
  if (row.category === "home" || row.category === "work") {
    const remove = caller.admin.from("saved_places").delete().eq("user_id", caller.userId).eq("category", row.category);
    if (parsed.data.id) await remove.neq("id", parsed.data.id);
    else await remove;
  }
  const { data, error } = parsed.data.id
    ? await caller.admin.from("saved_places").update(row).eq("id", parsed.data.id).eq("user_id", caller.userId).select("id").single()
    : await caller.admin.from("saved_places").insert(row).select("id").single();
  const failure = missingTable(error);
  if (failure || !data) return { ok: false as const, error: failure ?? "That place could not be saved." };
  return { ok: true as const, id: data.id as string };
}

export async function deleteSavedPlace(id: string) {
  if (!z.string().uuid().safeParse(id).success) return { ok: false as const, error: "That place was not found." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { error } = await caller.admin.from("saved_places").delete().eq("id", id).eq("user_id", caller.userId);
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const };
}

export async function mapSettings() {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { data, error } = await caller.admin
    .from("user_map_settings")
    .select("history_enabled, retain_days")
    .eq("user_id", caller.userId)
    .maybeSingle();
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const, historyEnabled: Boolean(data?.history_enabled), retainDays: data?.retain_days ?? 90 };
}

export async function setMapSettings(input: { historyEnabled: boolean; retainDays: number }) {
  const parsed = z.object({ historyEnabled: z.boolean(), retainDays: z.number().int().min(7).max(3650) }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Keep history for between 7 and 3650 days." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { error } = await caller.admin.from("user_map_settings").upsert({
    user_id: caller.userId,
    history_enabled: parsed.data.historyEnabled,
    retain_days: parsed.data.retainDays,
    updated_at: new Date().toISOString(),
  });
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  if (!parsed.data.historyEnabled) {
    await caller.admin.from("trips").update({ status: "discarded", ended_at: new Date().toISOString() }).eq("user_id", caller.userId).in("status", ["active", "paused"]);
  }
  return { ok: true as const };
}

export async function startJourney(input: { originName: string; destinationName: string; origin: z.infer<typeof point>; destination: z.infer<typeof point>; mode: TravelMode; geometry: [number, number][] }) {
  const parsed = z.object({
    originName: z.string().trim().max(80),
    destinationName: z.string().trim().max(80),
    origin: point,
    destination: point,
    mode: z.enum(["auto", "pedestrian", "bicycle", "motorcycle"]),
    geometry: z.array(z.tuple([z.number(), z.number()])).max(5000),
  }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "That journey could not be started." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const settings = await caller.admin.from("user_map_settings").select("history_enabled").eq("user_id", caller.userId).maybeSingle();
  const failure = missingTable(settings.error);
  if (failure) return { ok: false as const, error: failure };
  if (!settings.data?.history_enabled) return { ok: false as const, error: "Turn on journey history and confirm before tracking starts." };
  const existing = await caller.admin.from("trips").select("id, status").eq("user_id", caller.userId).in("status", ["active", "paused"]).limit(1).maybeSingle();
  if (existing.data?.id) return { ok: true as const, id: existing.data.id as string, existing: true };
  const { data, error } = await caller.admin.from("trips").insert({
    user_id: caller.userId,
    origin_name: parsed.data.originName || "Start",
    destination_name: parsed.data.destinationName || "Destination",
    origin_latitude: parsed.data.origin.latitude,
    origin_longitude: parsed.data.origin.longitude,
    destination_latitude: parsed.data.destination.latitude,
    destination_longitude: parsed.data.destination.longitude,
    travel_mode: parsed.data.mode,
    route_geometry: parsed.data.geometry,
    status: "active",
  }).select("id").single();
  const insertFailure = missingTable(error);
  if (insertFailure || !data) return { ok: false as const, error: insertFailure ?? "The journey could not be started." };
  return { ok: true as const, id: data.id as string, existing: false };
}

export async function appendJourneyPoints(tripId: string, fixes: TrackFix[]) {
  if (!z.string().uuid().safeParse(tripId).success) return { ok: false as const, error: "That journey was not found." };
  const parsed = z.array(fixSchema).max(40).safeParse(fixes);
  if (!parsed.success) return { ok: false as const, error: "Those location points could not be stored." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const trip = await caller.admin.from("trips").select("id, status").eq("id", tripId).eq("user_id", caller.userId).maybeSingle();
  if (!trip.data || trip.data.status !== "active") return { ok: false as const, error: "This journey is not recording." };
  const cleaned = cleanTrack(parsed.data.map((fix) => ({ ...fix, recordedAt: fix.recordedAt })));
  if (!cleaned.length) return { ok: true as const, stored: 0 };
  const { error } = await caller.admin.from("trip_points").insert(cleaned.map((fix) => ({
    trip_id: tripId,
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracy,
    recorded_at: new Date(fix.recordedAt).toISOString(),
  })));
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const, stored: cleaned.length };
}

export async function setJourneyStatus(tripId: string, status: "active" | "paused" | "completed" | "discarded") {
  if (!z.string().uuid().safeParse(tripId).success) return { ok: false as const, error: "That journey was not found." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const points = await caller.admin.from("trip_points").select("latitude, longitude, accuracy, recorded_at").eq("trip_id", tripId);
  const trip = await caller.admin.from("trips").select("id").eq("id", tripId).eq("user_id", caller.userId).maybeSingle();
  if (!trip.data) return { ok: false as const, error: "That journey was not found." };
  const fixes: TrackFix[] = ((points.data ?? []) as { latitude: number; longitude: number; accuracy: number; recorded_at: string }[]).map((row) => ({
    latitude: row.latitude as number,
    longitude: row.longitude as number,
    accuracy: row.accuracy as number,
    recordedAt: new Date(row.recorded_at as string).getTime(),
  }));
  const patch: Record<string, unknown> = { status };
  if (status === "completed" || status === "discarded") {
    patch.ended_at = new Date().toISOString();
    patch.total_distance_meters = Math.round(trackDistanceMeters(fixes));
    patch.duration_seconds = movingSeconds(fixes);
  }
  const { error } = await caller.admin.from("trips").update(patch).eq("id", tripId).eq("user_id", caller.userId);
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const, distanceMeters: (patch.total_distance_meters as number | undefined) ?? null };
}

export async function listJourneys(range: "day" | "week" | "month" | "all") {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const settings = await caller.admin.from("user_map_settings").select("retain_days").eq("user_id", caller.userId).maybeSingle();
  const retainDays = settings.data?.retain_days ?? 90;
  const cutoff = new Date(Date.now() - retainDays * 86_400_000).toISOString();
  await caller.admin.from("trips").delete().eq("user_id", caller.userId).lt("started_at", cutoff);
  let since = 0;
  if (range === "day") since = Date.now() - 86_400_000;
  if (range === "week") since = Date.now() - 7 * 86_400_000;
  if (range === "month") since = Date.now() - 30 * 86_400_000;
  let query = caller.admin
    .from("trips")
    .select("id, origin_name, destination_name, started_at, ended_at, total_distance_meters, duration_seconds, travel_mode, status")
    .eq("user_id", caller.userId)
    .neq("status", "discarded")
    .order("started_at", { ascending: false })
    .limit(50);
  if (since) query = query.gte("started_at", new Date(since).toISOString());
  const { data, error } = await query;
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  const rows = data ?? [];
  const totalDistance = rows.reduce((sum, row) => sum + (row.total_distance_meters ?? 0), 0);
  const totalDuration = rows.reduce((sum, row) => sum + (row.duration_seconds ?? 0), 0);
  return { ok: true as const, journeys: rows, totalDistance, totalDuration };
}

export async function journeyDetail(tripId: string) {
  if (!z.string().uuid().safeParse(tripId).success) return { ok: false as const, error: "That journey was not found." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const trip = await caller.admin.from("trips").select("*").eq("id", tripId).eq("user_id", caller.userId).maybeSingle();
  if (!trip.data) return { ok: false as const, error: "That journey was not found." };
  const points = await caller.admin.from("trip_points").select("latitude, longitude, accuracy, recorded_at").eq("trip_id", tripId).order("recorded_at");
  return { ok: true as const, journey: trip.data, points: points.data ?? [] };
}

export async function deleteJourney(tripId: string) {
  if (!z.string().uuid().safeParse(tripId).success) return { ok: false as const, error: "That journey was not found." };
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { error } = await caller.admin.from("trips").delete().eq("id", tripId).eq("user_id", caller.userId);
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const };
}

export async function deleteAllJourneys() {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { error } = await caller.admin.from("trips").delete().eq("user_id", caller.userId);
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  return { ok: true as const };
}

export async function exportJourneys(format: "csv" | "gpx") {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const trips = await caller.admin.from("trips").select("id, origin_name, destination_name, started_at, ended_at, total_distance_meters, duration_seconds, travel_mode, status").eq("user_id", caller.userId).neq("status", "discarded");
  const failure = missingTable(trips.error);
  if (failure) return { ok: false as const, error: failure };
  const rows = trips.data ?? [];
  if (format === "csv") {
    const header = "id,origin,destination,started,ended,distance_meters,duration_seconds,mode,status";
    const body = rows.map((row) => [row.id, row.origin_name, row.destination_name, row.started_at, row.ended_at, row.total_distance_meters, row.duration_seconds, row.travel_mode, row.status]
      .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","));
    return { ok: true as const, filename: "nagrek-journeys.csv", body: [header, ...body].join("\n") };
  }
  const ids = rows.map((row) => row.id as string);
  const points = ids.length
    ? await caller.admin.from("trip_points").select("trip_id, latitude, longitude, recorded_at").in("trip_id", ids).order("recorded_at")
    : { data: [] };
  const byTrip = new Map<string, { latitude: number; longitude: number }[]>();
  for (const pointRow of points.data ?? []) {
    const list = byTrip.get(pointRow.trip_id as string) ?? [];
    list.push({ latitude: pointRow.latitude as number, longitude: pointRow.longitude as number });
    byTrip.set(pointRow.trip_id as string, list);
  }
  const tracks = rows.map((row) => {
    const trkpts = (byTrip.get(row.id as string) ?? []).map((item) => `<trkpt lat="${item.latitude}" lon="${item.longitude}"></trkpt>`).join("");
    return `<trk><name>${escapeXml(row.origin_name)} to ${escapeXml(row.destination_name)}</name><trkseg>${trkpts}</trkseg></trk>`;
  }).join("");
  return { ok: true as const, filename: "nagrek-journeys.gpx", body: `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1">${tracks}</gpx>` };
}

function escapeXml(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function frequentPlaces() {
  const caller = await member();
  if (!("userId" in caller)) return caller;
  const { data, error } = await caller.admin
    .from("trips")
    .select("destination_name, destination_latitude, destination_longitude")
    .eq("user_id", caller.userId)
    .eq("status", "completed");
  const failure = missingTable(error);
  if (failure) return { ok: false as const, error: failure };
  const counts = new Map<string, { name: string; count: number }>();
  for (const row of data ?? []) {
    const key = `${Number(row.destination_latitude).toFixed(3)},${Number(row.destination_longitude).toFixed(3)}`;
    const current = counts.get(key) ?? { name: row.destination_name as string, count: 0 };
    current.count += 1;
    counts.set(key, current);
  }
  const places = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  return { ok: true as const, places };
}
