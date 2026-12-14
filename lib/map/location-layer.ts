import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { LngLat } from "@/lib/map/measure";
import { circleRing, coneRing } from "@/lib/map/live-position";

const SOURCE = "nagrek-accuracy";

/** Draws the accuracy circle and the facing cone. The blue dot itself stays a marker. */
export function syncLocationLayer(map: MapLibreMap, center: LngLat, accuracy: number | null, heading: number | null) {
  if (!map.isStyleLoaded()) return;
  const features: { type: "Feature"; properties: { kind: string }; geometry: { type: "Polygon"; coordinates: LngLat[][] } }[] = [];
  if (accuracy != null && Number.isFinite(accuracy) && accuracy > 0) {
    features.push({
      type: "Feature",
      properties: { kind: "accuracy" },
      geometry: { type: "Polygon", coordinates: [circleRing(center, accuracy)] },
    });
  }
  if (heading != null && Number.isFinite(heading)) {
    features.push({
      type: "Feature",
      properties: { kind: "cone" },
      geometry: { type: "Polygon", coordinates: [coneRing(center, heading)] },
    });
  }
  const data = { type: "FeatureCollection" as const, features };
  const existing = map.getSource(SOURCE);
  if (existing && existing.type === "geojson") {
    (existing as GeoJSONSource).setData(data);
    return;
  }
  map.addSource(SOURCE, { type: "geojson", data });
  map.addLayer({
    id: "nagrek-accuracy",
    type: "fill",
    source: SOURCE,
    filter: ["==", ["get", "kind"], "accuracy"],
    paint: { "fill-color": "#1a73e8", "fill-opacity": 0.16 },
  });
  map.addLayer({
    id: "nagrek-accuracy-line",
    type: "line",
    source: SOURCE,
    filter: ["==", ["get", "kind"], "accuracy"],
    paint: { "line-color": "#1a73e8", "line-width": 1, "line-opacity": 0.7 },
  });
  map.addLayer({
    id: "nagrek-heading-cone",
    type: "fill",
    source: SOURCE,
    filter: ["==", ["get", "kind"], "cone"],
    paint: { "fill-color": "#1a73e8", "fill-opacity": 0.33 },
  });
}
