import type { PlaceHit } from "@/lib/map/photon";

type NominatimRow = {
  place_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  type?: string;
  class?: string;
  address?: Record<string, string | undefined>;
};

export function parseNominatim(payload: unknown): PlaceHit[] {
  if (!Array.isArray(payload)) return [];
  const places: PlaceHit[] = [];
  for (const row of payload as NominatimRow[]) {
    const latitude = Number(row.lat);
    const longitude = Number(row.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const address = row.address ?? {};
    const name = row.name || address.city || address.town || address.village || row.display_name?.split(",")[0] || "Place";
    places.push({
      id: `nominatim:${row.place_id ?? `${latitude},${longitude}`}`,
      name,
      address: row.display_name || "",
      category: row.type || row.class || null,
      latitude,
      longitude,
    });
  }
  return places;
}
