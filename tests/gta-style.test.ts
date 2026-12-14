import { describe, expect, it } from "vitest";
import { gtaPaintFor, unclipBaseLayer } from "@/lib/map/gtaStyleEngine";

describe("GTA tactical style", () => {
  it("recolors land, water, parks, and roads and hides the flat building fill", () => {
    expect(gtaPaintFor({ id: "background", type: "background" })).toMatchObject({ color: "#3d4654", property: "background-color" });
    expect(gtaPaintFor({ id: "water", type: "fill", sourceLayer: "water" })).toMatchObject({ color: "#0c1016" });
    expect(gtaPaintFor({ id: "park", type: "fill", sourceLayer: "park" })).toMatchObject({ color: "#31483c" });
    expect(gtaPaintFor({ id: "road_motorway", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#f7f8fa" });
    expect(gtaPaintFor({ id: "road_motorway_casing", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#1a1e26" });
    expect(gtaPaintFor({ id: "road_minor", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#7d8b9e" });
    expect(gtaPaintFor({ id: "building", type: "fill", sourceLayer: "building" })?.property).toBe("fill-opacity");
    expect(gtaPaintFor({ id: "landuse_residential", type: "fill", sourceLayer: "landuse" })).toMatchObject({ color: "#3d4654" });
    expect(gtaPaintFor({ id: "road_major_rail", type: "line", sourceLayer: "transportation" })).toBeNull();
    expect(gtaPaintFor({ id: "label_city", type: "symbol" })).toBeNull();
  });

  it("keeps land, water, and main roads visible when zoomed out", () => {
    expect(unclipBaseLayer({ id: "water", type: "fill", sourceLayer: "water", minzoom: 4 })).toBe(true);
    expect(unclipBaseLayer({ id: "road_motorway", type: "line", sourceLayer: "transportation", minzoom: 5 })).toBe(true);
    expect(unclipBaseLayer({ id: "road_minor", type: "line", sourceLayer: "transportation", minzoom: 12 })).toBe(false);
    expect(unclipBaseLayer({ id: "background", type: "background" })).toBe(false);
  });
});