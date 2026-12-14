import type { PlaceHit } from "@/lib/map/photon";

type OverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: { name?: string; amenity?: string; tourism?: string; leisure?: string; cuisine?: string };
};

export function parseOverpass(payload: unknown): PlaceHit[] {
  const elements = (payload as { elements?: OverpassElement[] } | null)?.elements;
  if (!Array.isArray(elements)) return [];
  const places: PlaceHit[] = [];
  for (const element of elements) {
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    if (typeof latitude !== "number" || typeof longitude !== "number") continue;
    const tags = element.tags ?? {};
    if (!tags.name) continue;
    places.push({
      id: `osm:${element.type ?? "node"}:${element.id ?? places.length}`,
      name: tags.name,
      address: tags.cuisine ? tags.cuisine.replace(/;/g, ", ") : "",
      category: tags.amenity || tags.tourism || tags.leisure || null,
      latitude,
      longitude,
    });
  }
  return places;
}

export function overpassQuery(category: string, latitude: number, longitude: number): string {
  const filters: Record<string, string> = {
    food: '["amenity"~"restaurant|fast_food"]',
    cafes: '["amenity"="cafe"]',
    attractions: '["tourism"~"attraction|museum|viewpoint"]',
    parks: '["leisure"="park"]',
    hotels: '["tourism"="hotel"]',
    fuel: '["amenity"="fuel"]',
    hospitals: '["amenity"="hospital"]',
    pharmacies: '["amenity"="pharmacy"]',
  };
  const filter = filters[category] ?? filters.food;
  const around = `(around:7000,${latitude},${longitude})`;
  return `[out:json][timeout:20];(node${filter}${around};way${filter}${around};);out center 30;`;
}
