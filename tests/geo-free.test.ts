import { describe, expect, it } from "vitest";
import { dishesFor } from "@/lib/data/city-guide";
import { parseNominatim } from "@/lib/map/nominatim";
import { parseOsrm } from "@/lib/map/osrm";
import { overpassQuery, parseOverpass } from "@/lib/map/overpass";

const request = {
  points: [
    { latitude: 12.97, longitude: 77.59 },
    { latitude: 12.84, longitude: 77.66 },
  ],
  mode: "auto" as const,
  preference: "fastest" as const,
  avoidTolls: false,
  avoidHighways: false,
  avoidFerries: false,
};

describe("free geo parsers", () => {
  it("reads Nominatim rows and skips rows without coordinates", () => {
    const places = parseNominatim([
      { place_id: 9, lat: "12.97", lon: "77.59", display_name: "Bengaluru, India", name: "Bengaluru", type: "city" },
      { place_id: 10, lat: "nope", lon: "77" },
    ]);
    expect(places).toHaveLength(1);
    expect(places[0].name).toBe("Bengaluru");
    expect(places[0].longitude).toBeCloseTo(77.59);
  });

  it("reads an OSRM road route instead of a straight line", () => {
    const routes = parseOsrm({
      routes: [{
        distance: 1000,
        duration: 120,
        geometry: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
        legs: [{ steps: [{ distance: 1000, duration: 120, name: "Residency Road", maneuver: { type: "depart", modifier: "straight", location: [77.59, 12.97] } }] }],
      }],
    }, request);
    expect(routes).toHaveLength(1);
    expect(routes[0].distanceKm).toBeCloseTo(1);
    expect(routes[0].geometry.length).toBeGreaterThan(1);
    expect(routes[0].steps[0].instruction).toContain("Residency Road");
    expect(routes[0].steps[0].maneuver).toBe("depart");
    expect(routes[0].steps[0].name).toBe("Residency Road");
    expect(routes[0].trafficAware).toBe(false);
  });

  it("reads an OSRM GeoJSON line", () => {
    const routes = parseOsrm({
      routes: [{
        distance: 500,
        duration: 60,
        geometry: { coordinates: [[77.59, 12.97], [77.60, 12.98]] },
        legs: [{ steps: [{ distance: 500, duration: 60, name: "100 Feet Road", maneuver: { type: "turn", modifier: "left", location: [77.60, 12.98] } }] }],
      }],
    }, request);
    expect(routes[0].geometry[1]).toEqual([77.60, 12.98]);
    expect(routes[0].steps[0].modifier).toBe("left");
    expect(routes[0].steps[0].at).toEqual([77.60, 12.98]);
  });

  it("keeps named Overpass places and builds a bounded query", () => {
    const places = parseOverpass({
      elements: [
        { type: "node", id: 1, lat: 12.97, lon: 77.59, tags: { name: "Vidyarthi Bhavan", amenity: "restaurant", cuisine: "south_indian" } },
        { type: "node", id: 2, lat: 12.98, lon: 77.6, tags: { amenity: "cafe" } },
      ],
    });
    expect(places.map((place) => place.name)).toEqual(["Vidyarthi Bhavan"]);
    expect(overpassQuery("cafes", 12.97, 77.59)).toContain('["amenity"="cafe"]');
    expect(dishesFor("Bengaluru", [])).toContain("Masala dosa");
    expect(dishesFor("Unknown", ["dosa", "dosa"])).toEqual(["dosa"]);
  });
});
