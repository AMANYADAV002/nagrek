export type PlaceHit = {
  id: string;
  name: string;
  address: string;
  category: string | null;
  latitude: number;
  longitude: number;
};

type PhotonFeature = {
  properties?: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    postcode?: string;
  };
  geometry?: { type?: string; coordinates?: [number, number] };
};

export function parsePhoton(payload: unknown): PlaceHit[] {
  const features = (payload as { features?: PhotonFeature[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const places: PlaceHit[] = [];
  for (const feature of features) {
    const coords = feature.geometry?.coordinates;
    const props = feature.properties;
    if (!coords || coords.length < 2 || !props) continue;
    const [longitude, latitude] = coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const name = props.name?.trim() || props.street?.trim() || "Unnamed place";
    const address = [props.housenumber, props.street, props.city, props.county, props.state, props.postcode, props.country]
      .filter((part) => part && part !== name)
      .join(", ");
    places.push({
      id: `${props.osm_type ?? "x"}:${props.osm_id ?? places.length}`,
      name,
      address,
      category: props.osm_value ?? props.osm_key ?? null,
      latitude,
      longitude,
    });
  }
  return places;
}
