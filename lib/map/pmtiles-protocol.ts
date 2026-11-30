import type { AddProtocolAction } from "maplibre-gl";

let registered = false;

/** Registers the PMTiles protocol once. Safe to call again. */
export async function registerPmtiles(maplibregl: { addProtocol: (name: string, action: AddProtocolAction) => void }) {
  if (registered) return;
  const { Protocol } = await import("pmtiles");
  const protocol = new Protocol({ metadata: true });
  maplibregl.addProtocol("pmtiles", protocol.tile.bind(protocol) as AddProtocolAction);
  registered = true;
}
