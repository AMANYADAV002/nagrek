import { describe, expect, it } from "vitest";
import { mapProviderChain, nextUntriedProvider, rewriteBasemapStyle, safeMapUrl } from "@/lib/map/providers";

const base = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
  sources: {
    openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/backup_planet" },
  },
  layers: [{ id: "background", type: "background" }],
};

describe("map providers", () => {
  it("uses OpenFreeMap when no archive is configured and never repeats a provider", () => {
    const chain = mapProviderChain({});
    expect(chain.map((item) => item.id)).toEqual(["openfreemap"]);
    expect(nextUntriedProvider(chain, ["openfreemap"])).toBeNull();
  });

  it("tries a self-hosted archive first, then OpenFreeMap, then a custom style", () => {
    const chain = mapProviderChain({
      pmtilesUrl: "https://maps.example.com/karnataka.pmtiles",
      customStyleUrl: "https://maps.example.com/style.json",
    });
    expect(chain.map((item) => item.id)).toEqual(["pmtiles", "openfreemap", "custom"]);
    expect(nextUntriedProvider(chain, ["pmtiles"])?.id).toBe("openfreemap");
    expect(nextUntriedProvider(chain, ["pmtiles", "openfreemap"])?.id).toBe("custom");
    expect(nextUntriedProvider(chain, ["pmtiles", "openfreemap", "custom"])).toBeNull();
  });

  it("rejects paid and credentialed map URLs", () => {
    expect(safeMapUrl("https://api.mapbox.com/styles/v1/mapbox/dark-v11?access_token=pk.secret")).toBeNull();
    expect(safeMapUrl("mapbox://styles/mapbox/dark-v11")).toBeNull();
    expect(safeMapUrl("javascript:alert(1)")).toBeNull();
    expect(safeMapUrl("http://example.com/city.pmtiles")).toBeNull();
    expect(safeMapUrl("http://localhost:3000/city.pmtiles")).toContain("localhost");
  });

  it("points labels at local glyphs and swaps only the PMTiles source", () => {
    const hosted = rewriteBasemapStyle(base, { id: "pmtiles", label: "Self-hosted map", url: "https://maps.example.com/city.pmtiles" });
    expect(hosted.glyphs).toBe("/fonts/{fontstack}/{range}.pbf");
    expect(hosted.sources?.openmaptiles.url).toBe("pmtiles://https://maps.example.com/city.pmtiles");
    expect(hosted.sprite).toContain("tiles.openfreemap.org");
    const free = rewriteBasemapStyle(base, { id: "openfreemap", label: "OpenFreeMap" });
    expect(free.sources?.openmaptiles.url).toBe("https://tiles.openfreemap.org/backup_planet");
    expect(JSON.stringify(hosted)).not.toContain("access_token");
  });
});
