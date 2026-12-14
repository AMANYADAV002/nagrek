import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

/** Verified 2026-12-04. Street is the Maptoolkit style that extrudes buildings. No API key. */
export const STREET_STYLE_URL = "https://styles.maptoolkit.org/street-3d.json";

type TerrainSpec = { source: string; exaggeration?: number };

const terrainMemory = new WeakMap<MapLibreMap, TerrainSpec>();

/**
 * Caps terrain at zoom 12. MapTilerhorn returns 404 for Bengaluru above that,
 * and MapLibre will overzoom the last good tile instead.
 */
export async function loadStreetStyle(): Promise<StyleSpecification> {
  const response = await fetch(STREET_STYLE_URL);
  if (!response.ok) throw new Error(`Map style request failed (${response.status}).`);
  const style = (await response.json()) as StyleSpecification;
  for (const source of Object.values(style.sources ?? {})) {
    if (source.type === "raster-dem") source.maxzoom = 12;
  }
  return style;
}

/** Darkens the street style and makes mapped building blocks visible. Does not invent heights. */
export function paintStreetScene(map: MapLibreMap) {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    try {
      if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", "#16181e");
      if (layer.id.startsWith("water_area")) map.setPaintProperty(layer.id, "fill-color", "#102833");
      if (layer.id === "nature_landuse" || layer.id === "nature_natural") map.setPaintProperty(layer.id, "fill-color", "#1a2822");
      if (layer.id === "building_base") map.setPaintProperty(layer.id, "fill-color", "#2a3140");
      if (layer.type === "line" && layer.id.includes("casing")) map.setPaintProperty(layer.id, "line-color", "#0b0d12");
      if (layer.type === "line" && layer.id.startsWith("road_major") && !layer.id.includes("casing") && !layer.id.includes("blur") && !layer.id.includes("tunnel")) {
        map.setPaintProperty(layer.id, "line-color", "#e7edf5");
      }
      if (layer.type === "line" && layer.id.startsWith("road_minor") && !layer.id.includes("casing") && !layer.id.includes("blur") && !layer.id.includes("tunnel")) {
        map.setPaintProperty(layer.id, "line-color", "#7f8b9c");
      }
      if (layer.type === "symbol") {
        map.setPaintProperty(layer.id, "text-color", "#f4f1e8");
        map.setPaintProperty(layer.id, "text-halo-color", "#090c10");
        map.setPaintProperty(layer.id, "text-halo-width", 1.1);
      }
    } catch {
      // Data-driven or icon-only layers reject a flat color. The base style remains.
    }
  }
  if (!map.getLayer("building_extruded_multicolored")) return;
  map.setPaintProperty("building_extruded_multicolored", "fill-extrusion-color", "#d7dee8");
  map.setPaintProperty("building_extruded_multicolored", "fill-extrusion-opacity", [
    "interpolate",
    ["linear"],
    ["zoom"],
    14,
    0.25,
    15.2,
    0.92,
  ]);
}

export function setBuildingLayer(map: MapLibreMap, visible: boolean) {
  if (!map.getLayer("building_extruded_multicolored")) return false;
  map.setLayoutProperty("building_extruded_multicolored", "visibility", visible ? "visible" : "none");
  return true;
}

export function setTerrainLayer(map: MapLibreMap, enabled: boolean) {
  if (!enabled) {
    const current = map.getTerrain();
    if (current) terrainMemory.set(map, current);
    map.setTerrain(null);
    return true;
  }
  const remembered = terrainMemory.get(map);
  const source = map.getSource("rgb-tiles") ? "rgb-tiles" : remembered?.source;
  if (!source || !map.getSource(source)) return false;
  map.setTerrain({ source, exaggeration: remembered?.exaggeration ?? 1 });
  return true;
}
