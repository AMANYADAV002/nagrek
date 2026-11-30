import { describe, expect, it } from "vitest";
import { gtaPaintFor } from "@/lib/map/gtaStyleEngine";

describe("GTA tactical style", () => {
  it("recolors land, water, parks, and roads and hides the flat building fill", () => {
    expect(gtaPaintFor({ id: "background", type: "background" })).toMatchObject({ color: "#181b20", property: "background-color" });
    expect(gtaPaintFor({ id: "water", type: "fill", sourceLayer: "water" })).toMatchObject({ color: "#090c10" });
    expect(gtaPaintFor({ id: "park", type: "fill", sourceLayer: "park" })).toMatchObject({ color: "#19261f" });
    expect(gtaPaintFor({ id: "road_motorway", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#e2e8f0" });
    expect(gtaPaintFor({ id: "road_motorway_casing", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#000000" });
    expect(gtaPaintFor({ id: "road_minor", type: "line", sourceLayer: "transportation" })).toMatchObject({ color: "#334155" });
    expect(gtaPaintFor({ id: "building", type: "fill", sourceLayer: "building" })?.property).toBe("fill-opacity");
    expect(gtaPaintFor({ id: "landuse_residential", type: "fill", sourceLayer: "landuse" })).toMatchObject({ color: "#181b20" });
    expect(gtaPaintFor({ id: "road_major_rail", type: "line", sourceLayer: "transportation" })).toBeNull();
    expect(gtaPaintFor({ id: "label_city", type: "symbol" })).toBeNull();
  });
});