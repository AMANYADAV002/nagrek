import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import type { MapFeatureCollection, OverlayMap } from "@/lib/map/overlay";
import type { StyleDocument } from "@/lib/map/themes";

/**
 * Classic worker. The path ends in .cjs so MapLibre does `new Worker(url)`
 * instead of a module worker. Brave, Edge, and Chrome reject the module worker
 * under this site's CSP and then never deliver a tile. Cursor's browser does not.
 */
export function mapWorkerUrl(): string {
  return `${window.location.origin}/maplibre-gl-worker.cjs?v=6`;
}

/** Point MapLibre at the same-origin classic worker and use the extra cores the machine has. */
export async function prepareMapWorker(maplibregl: {
  setWorkerUrl: (url: string) => void;
  setWorkerCount?: (count: number) => void;
  setMaxParallelImageRequests?: (count: number) => void;
}): Promise<void> {
  const cores = typeof navigator === "undefined" ? 4 : navigator.hardwareConcurrency || 4;
  maplibregl.setWorkerCount?.(Math.min(8, Math.max(2, cores)));
  maplibregl.setMaxParallelImageRequests?.(32);
  maplibregl.setWorkerUrl(mapWorkerUrl());
}

export function sizeChanged(previous: { width: number; height: number }, width: number, height: number) {
  return width > 0 && height > 0 && (width !== previous.width || height !== previous.height);
}

/** Calls resize only when the container's pixel size changes. The camera is left alone. */
export function observeMapResize(element: HTMLElement, onResize: () => void): () => void {
  const previous = { width: element.clientWidth, height: element.clientHeight };
  const observer = new ResizeObserver(() => {
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!sizeChanged(previous, width, height)) return;
    previous.width = width;
    previous.height = height;
    onResize();
  });
  observer.observe(element);
  return () => observer.disconnect();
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
