import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import type { MapFeatureCollection, OverlayMap } from "@/lib/map/overlay";
import type { StyleDocument } from "@/lib/map/themes";

/** Same-origin worker. The package file is served by app/maplibre-gl-worker. */
export function mapWorkerUrl(): string {
  return `${window.location.origin}/maplibre-gl-worker?v=3`;
}

let workerBlob: string | null = null;

/**
 * MapLibre 6 loads a same-origin module worker directly. The page CSP is also
 * attached to that response and can block its tile fetches. Fetch the script
 * as data, then hand MapLibre a blob URL so the worker uses the page policy.
 */
export async function prepareMapWorker(maplibregl: { setWorkerUrl: (url: string) => void }): Promise<void> {
  if (!workerBlob) {
    const response = await fetch(mapWorkerUrl());
    if (!response.ok) throw new Error(`Map worker request failed (${response.status}).`);
    const source = (await response.text()).replace(/\/\/# sourceMappingURL=.*$/m, "");
    if (!source.includes("MapLibre GL JS")) throw new Error("Map worker script did not load.");
    workerBlob = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  }
  maplibregl.setWorkerUrl(workerBlob);
}

export function webgl2Available(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** The theme documents are MapLibre style v8. The package type is stricter than the JSON. */
export function styleForMap(style: StyleDocument): StyleSpecification {
  return style as StyleSpecification;
}

/**
 * Adapts a live MapLibre map to the overlay helpers.
 * Coupon blips, craving zones, and driving routes are not part of this core.
 */
export function overlayOf(map: MapLibreMap): OverlayMap {
  return {
    getSource: (id) => {
      const source = map.getSource(id);
      if (!source || source.type !== "geojson") return undefined;
      const geo = source as GeoJSONSource;
      return { setData: (data: MapFeatureCollection) => geo.setData(data) };
    },
    addSource: (id, source) => {
      map.addSource(id, source);
    },
    getLayer: (id) => map.getLayer(id),
    addLayer: (layer) => {
      map.addLayer(layer as Parameters<MapLibreMap["addLayer"]>[0]);
    },
    setPaintProperty: (layer, name, value) => {
      if (typeof value !== "string") return;
      if (name === "circle-stroke-color" || name === "text-color" || name === "text-halo-color") {
        map.setPaintProperty(layer, name, value);
      }
    },
    setLayoutProperty: (layer, name, value) => {
      if (name !== "visibility") return;
      map.setLayoutProperty(layer, "visibility", value === "none" ? "none" : "visible");
    },
  };
}
