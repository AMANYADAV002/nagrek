import type { FillExtrusionLayerSpecification, Map as MapLibreMap } from "maplibre-gl";

const LAND = "#3d4654";
const WATER = "#0c1016";
const PARK = "#31483c";
const HIGHWAY = "#f7f8fa";
const CASING = "#1a1e26";
const STREET = "#7d8b9e";
const BUILDING = "#f4f5f7";

type PaintTarget = {
  id: string;
  type: string;
  sourceLayer?: string;
};

export type GtaPaint = {
  id: string;
  color: string;
  property: "background-color" | "fill-color" | "line-color" | "fill-opacity" | "raster-opacity";
};

function kind(layer: PaintTarget): "land" | "water" | "park" | "major" | "casing" | "street" | "building" | null {
  const id = layer.id.toLowerCase();
  const source = (layer.sourceLayer ?? "").toLowerCase();
  if (layer.type === "background" || id === "natural_earth") return "land";
  if (source === "water" || id.includes("water")) return "water";
  if (source === "park" || id.includes("park") || id.includes("grass") || id.includes("wood")) return "park";
  if (source === "landcover" || source === "landuse") return "land";
  if (source === "building" || id === "building" || id.startsWith("building")) return "building";
  const road = source === "transportation" || id.includes("road") || id.includes("highway");
  if (!road || layer.type !== "line" || id.includes("rail")) return null;
  if (id.includes("casing")) return "casing";
  if (/motorway|trunk|primary/.test(id)) return "major";
  return "street";
}

/** Paint decisions for one style layer. Pure, so the theme can be tested without WebGL. */
export function gtaPaintFor(layer: PaintTarget): GtaPaint | null {
  if (layer.id === "gta-3d-buildings") return null;
  const role = kind(layer);
  if (role === "land" && layer.type === "background") return { id: layer.id, color: LAND, property: "background-color" };
  if (role === "land" && layer.type === "fill") return { id: layer.id, color: LAND, property: "fill-color" };
  if (role === "land" && layer.type === "raster") return { id: layer.id, color: "0", property: "raster-opacity" };
  if (role === "water" && (layer.type === "fill" || layer.type === "line")) {
    return { id: layer.id, color: WATER, property: layer.type === "line" ? "line-color" : "fill-color" };
  }
  if (role === "park" && layer.type === "fill") return { id: layer.id, color: PARK, property: "fill-color" };
  if (role === "casing") return { id: layer.id, color: CASING, property: "line-color" };
  if (role === "major") return { id: layer.id, color: HIGHWAY, property: "line-color" };
  if (role === "street") return { id: layer.id, color: STREET, property: "line-color" };
  if (role === "building" && (layer.type === "fill" || layer.type === "fill-extrusion")) {
    return { id: layer.id, color: "0", property: "fill-opacity" };
  }
  return null;
}

const BUILDINGS: FillExtrusionLayerSpecification = {
  id: "gta-3d-buildings",
  type: "fill-extrusion",
  source: "openmaptiles",
  "source-layer": "building",
  minzoom: 14.5,
  paint: {
    "fill-extrusion-color": BUILDING,
    "fill-extrusion-opacity": 1,
    "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
    "fill-extrusion-height": [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.8,
      0,
      14.2,
      ["coalesce", ["get", "render_height"], ["get", "height"], 8],
    ],
  },
};

/** Land, water, and main roads stay visible from a world view. Minor streets keep their own zoom. */
export function unclipBaseLayer(layer: PaintTarget & { minzoom?: number }): boolean {
  if (layer.type === "symbol" || layer.type === "fill-extrusion") return false;
  if ((layer.minzoom ?? 0) <= 0) return false;
  const role = kind(layer);
  if (role === "land" && (layer.type === "background" || layer.type === "fill" || layer.type === "raster")) return true;
  if (role === "water") return true;
  const id = layer.id.toLowerCase();
  if (id.includes("link")) return false;
  if (role === "major") return true;
  if (role === "casing" && /motorway|trunk|primary/.test(id)) return true;
  return false;
}

/** Recolors the OpenFreeMap style and raises buildings. Safe to call again after a style reload. */
export function applyGtaStyle(map: MapLibreMap) {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    if (!unclipBaseLayer({
      id: layer.id,
      type: layer.type,
      sourceLayer: "source-layer" in layer ? layer["source-layer"] : undefined,
      minzoom: "minzoom" in layer ? layer.minzoom : undefined,
    }) || !map.getLayer(layer.id)) continue;
    try {
      map.setLayerZoomRange(layer.id, 0, "maxzoom" in layer && typeof layer.maxzoom === "number" ? layer.maxzoom : 24);
    } catch {
      // A layer without a zoom range still keeps its color.
    }
  }
  for (const layer of layers) {
    const paint = gtaPaintFor({
      id: layer.id,
      type: layer.type,
      sourceLayer: "source-layer" in layer ? layer["source-layer"] : undefined,
    });
    if (!paint || !map.getLayer(paint.id)) continue;
    try {
      if (paint.property === "fill-opacity") {
        if (layer.type === "fill-extrusion") map.setLayoutProperty(paint.id, "visibility", "none");
        else map.setPaintProperty(paint.id, "fill-opacity", Number(paint.color));
        continue;
      }
      if (paint.property === "raster-opacity") {
        map.setPaintProperty(paint.id, "raster-opacity", Number(paint.color));
        continue;
      }
      map.setPaintProperty(paint.id, paint.property, paint.color);
    } catch {
      // One mismatched layer must not stop the rest of the map.
    }
  }
  for (const layer of layers) {
    if (layer.type !== "symbol" || !map.getLayer(layer.id)) continue;
    try {
      map.setPaintProperty(layer.id, "text-color", "#f4f1e8");
      map.setPaintProperty(layer.id, "text-halo-color", "#12151a");
      map.setPaintProperty(layer.id, "text-halo-width", 1.2);
    } catch {
      // Icon-only symbol layers have no text paint.
    }
  }
  const beforeLabels = layers.find((layer) => layer.type === "symbol")?.id;
  if (!map.getLayer(BUILDINGS.id)) map.addLayer(BUILDINGS, beforeLabels);
  if (typeof map.setSky === "function") {
    map.setSky({
      "sky-color": "#4a5362",
      "horizon-color": "#4a5362",
      "fog-color": "#4a5362",
      "sky-horizon-blend": 0.55,
      "horizon-fog-blend": 0.45,
      "fog-ground-blend": 0.25,
      "atmosphere-blend": 0.8,
    });
  }
}
