export const LIBERTY_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
export const LOCAL_GLYPHS = "/api/ofm/fonts/{fontstack}/{range}.pbf";

export type MapProviderId = "pmtiles" | "maptoolkit" | "openfreemap" | "custom";

export type MapProvider = {
  id: MapProviderId;
  label: string;
  url?: string;
};

export type Camera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

type StyleSource = {
  type?: string;
  url?: string;
  tiles?: string[];
  attribution?: string;
  minzoom?: number;
  maxzoom?: number;
};

/** OpenFreeMap's planet archive stops at this zoom. Higher views scale these tiles instead of requesting blanks. */
export const OPENFREEMAP_MAX_ZOOM = 14;

export type BasemapStyle = {
  version?: number;
  sources?: Record<string, StyleSource>;
  glyphs?: string;
  sprite?: string;
  layers?: unknown[];
};

const BLOCKED = /mapbox:\/\/|api\.mapbox\.com|maps\.googleapis\.com|access_token=/i;

/** Accepts an https tile or style URL. Local http is allowed so a dev archive can be used. */
export function safeMapUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || BLOCKED.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol === "http:" && !local) return null;
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Primary is a self-hosted PMTiles archive when configured.
 * Maptoolkit Street 3D is the free extruded-building style.
 * OpenFreeMap is the fallback when that style cannot load.
 * A custom style is tried only after those, and only when its URL is set.
 */
export function mapProviderChain(input: { pmtilesUrl?: string; customStyleUrl?: string }): MapProvider[] {
  const chain: MapProvider[] = [];
  const pmtiles = safeMapUrl(input.pmtilesUrl);
  if (pmtiles) chain.push({ id: "pmtiles", label: "Self-hosted map", url: pmtiles });
  chain.push({ id: "maptoolkit", label: "Maptoolkit" });
  chain.push({ id: "openfreemap", label: "OpenFreeMap" });
  const custom = safeMapUrl(input.customStyleUrl);
  if (custom) chain.push({ id: "custom", label: "Custom style", url: custom });
  return chain;
}

export function nextUntriedProvider(chain: readonly MapProvider[], used: readonly MapProviderId[]): MapProvider | null {
  return chain.find((item) => !used.includes(item.id)) ?? null;
}

/**
 * Points labels at same-origin glyph files and, for PMTiles, swaps the vector source.
 * The archive must use the OpenMapTiles schema (the same layers as OpenFreeMap).
 * A Protomaps basemap archive uses different layer names and will not match this style.
 */
function anchor(value: string): string {
  if (typeof window === "undefined") return value;
  const local = value
    .replace(/^https?:\/\/tiles\.openfreemap\.org(?=\/|$)/, "/api/ofm")
    .replace(/^https?:\/\/[^/]+(?=\/api\/ofm(?:\/|$))/, "");
  if (local.startsWith("/")) return `${window.location.origin}${local}`;
  return local;
}

export function rewriteBasemapStyle(style: BasemapStyle, provider: MapProvider): BasemapStyle {
  const next = structuredClone(style);
  next.glyphs = anchor(LOCAL_GLYPHS);
  if (typeof next.sprite === "string") next.sprite = anchor(next.sprite);
  for (const source of Object.values(next.sources ?? {})) {
    if (source.url) source.url = anchor(source.url);
    if (source.tiles) source.tiles = source.tiles.map((tile) => anchor(tile));
  }
  if (next.sources?.openmaptiles) {
    next.sources.openmaptiles.minzoom = 0;
    next.sources.openmaptiles.maxzoom = OPENFREEMAP_MAX_ZOOM;
  }
  if (provider.id === "pmtiles" && provider.url && next.sources?.openmaptiles) {
    next.sources.openmaptiles = {
      type: "vector",
      url: `pmtiles://${provider.url}`,
      attribution: "© OpenStreetMap contributors",
      minzoom: 0,
      maxzoom: OPENFREEMAP_MAX_ZOOM,
    };
  }
  return next;
}

let styleRequest: Promise<BasemapStyle> | null = null;

export function loadBasemapStyle(): Promise<BasemapStyle> {
  const url = typeof window === "undefined" ? LIBERTY_STYLE_URL : "/api/ofm/styles/liberty?v=3";
  const run = (styleRequest ??= fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`Map style request failed (${response.status}).`);
    return response.json() as Promise<BasemapStyle>;
  }));
  return run.then((style) => structuredClone(style)).catch((error: unknown) => {
    styleRequest = null;
    throw error;
  });
}
