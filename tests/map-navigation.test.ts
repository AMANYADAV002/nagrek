import { describe, expect, it } from "vitest";
import { cleanTrack, distanceToPathMeters, pathDistanceMeters, remainingDistanceMeters, routeAnchored, trackDistanceMeters } from "@/lib/map/measure";
import { parsePhoton } from "@/lib/map/photon";
import { arrivedAt, countdown, maneuverOf, pointAtDistance, shouldReroute, upcomingStep } from "@/lib/map/navigation";
import { decodePolyline, parseValhalla, preferenceLabel, type RouteStep, valhallaBody } from "@/lib/map/valhalla";
import { parseVoiceCommand } from "@/lib/map/voice";

describe("route geometry", () => {
  it("keeps the marker on FROM when a line starts in another city", () => {
    const bengaluru: [number, number] = [77.5946, 12.9716];
    const nearby: [number, number] = [77.6, 12.98];
    const chandigarh: [number, number] = [76.7794, 30.7333];
    expect(routeAnchored([bengaluru, nearby], bengaluru, nearby)).toBe(true);
    expect(routeAnchored([chandigarh, nearby], bengaluru, nearby)).toBe(false);
  });

  it("decodes a Valhalla precision-6 shape onto Bengaluru", () => {
    const line = decodePolyline("ogvvWsd__sCvA_FjBgIuAe@eBQm@G_Bk@yFtTm@p");
    expect(line[0][0]).toBeCloseTo(77.5947, 3);
    expect(line[0][1]).toBeCloseTo(12.9717, 3);
    expect(line.length).toBeGreaterThan(2);
  });

  it("labels a route from the costing flag that was actually sent", () => {
    const fastest = valhallaBody({
      points: [{ latitude: 12.97, longitude: 77.59 }, { latitude: 12.84, longitude: 77.66 }],
      mode: "auto",
      preference: "fastest",
      avoidTolls: true,
      avoidHighways: false,
      avoidFerries: true,
    });
    const options = fastest.costing_options as { auto: { shortest: boolean; use_tolls: number } };
    expect(options.auto.shortest).toBe(false);
    expect(options.auto.use_tolls).toBe(0);
    expect(preferenceLabel("fastest")).toBe("Fastest by time");
    expect(preferenceLabel("shortest")).toBe("Shortest by distance");
  });

  it("sends shortest and every avoid flag together", () => {
    const body = valhallaBody({
      points: [{ latitude: 12.97, longitude: 77.59 }, { latitude: 12.84, longitude: 77.66 }],
      mode: "auto",
      preference: "shortest",
      avoidTolls: true,
      avoidHighways: true,
      avoidFerries: true,
    });
    const options = (body.costing_options as { auto: { shortest: boolean; use_tolls: number; use_highways: number; use_ferries: number } }).auto;
    expect(options).toEqual({ shortest: true, use_tolls: 0, use_highways: 0, use_ferries: 0 });
    expect(preferenceLabel("shortest")).toBe("Shortest by distance");
  });

  it("does not call an alternate route the shortest one", () => {
    const routes = parseValhalla({
      trip: { summary: { length: 10, time: 100, has_toll: false, has_highway: true, has_ferry: false }, legs: [{ shape: "ogvvWsd__sCvA_FjBgIuAe@eBQm@G_Bk@yFtTm@p", maneuvers: [{ instruction: "Drive east.", length: 1, time: 10, begin_shape_index: 0 }] }] },
      alternates: [{ trip: { summary: { length: 12, time: 110, has_toll: false, has_highway: false, has_ferry: false }, legs: [{ shape: "ogvvWsd__sCvA_FjBgIuAe@eBQm@G_Bk@yFtTm@p", maneuvers: [{ instruction: "Drive east.", length: 1, time: 10, begin_shape_index: 0 }] }] } }],
    }, {
      points: [{ latitude: 12.97, longitude: 77.59 }, { latitude: 12.84, longitude: 77.66 }],
      mode: "auto",
      preference: "fastest",
      avoidTolls: false,
      avoidHighways: false,
      avoidFerries: false,
    });
    expect(routes).toHaveLength(2);
    expect(routes.every((route) => route.preference === "fastest" && route.trafficAware === false)).toBe(true);
  });
});

describe("gps track distance", () => {
  const line: [number, number][] = [[77.59, 12.97], [77.60, 12.97], [77.61, 12.97]];

  it("measures the path instead of the straight line from start to end", () => {
    const bent: [number, number][] = [[77.59, 12.97], [77.60, 12.98], [77.61, 12.97]];
    const straight = pathDistanceMeters([bent[0], bent[2]]);
    expect(pathDistanceMeters(bent)).toBeGreaterThan(straight);
  });

  it("drops a noisy jump before adding distance", () => {
    const start = Date.parse("2026-12-04T10:00:00Z");
    const fixes = [
      { longitude: 77.59, latitude: 12.97, accuracy: 8, recordedAt: start },
      { longitude: 77.60, latitude: 12.97, accuracy: 10, recordedAt: start + 30_000 },
      { longitude: 80, latitude: 13, accuracy: 5, recordedAt: start + 31_000 },
      { longitude: 77.61, latitude: 12.97, accuracy: 12, recordedAt: start + 60_000 },
    ];
    expect(cleanTrack(fixes).map((fix) => fix.longitude)).toEqual([77.59, 77.6, 77.61]);
    expect(trackDistanceMeters(fixes)).toBeLessThan(20_000);
  });

  it("flags a point far from the road as off the route", () => {
    const onRoad = distanceToPathMeters([77.60, 12.97], line);
    const offRoad = distanceToPathMeters([77.60, 12.99], line);
    expect(onRoad).toBeLessThan(30);
    expect(offRoad).toBeGreaterThan(60);
    expect(remainingDistanceMeters([77.60, 12.97], line)).toBeGreaterThan(1000);
  });
});

describe("place and voice parsing", () => {
  it("reads a Photon place without inventing a rating", () => {
    const [place] = parsePhoton({
      features: [{
        properties: { osm_type: "N", osm_id: 1, osm_value: "town", name: "Electronic City", county: "Bangalore South", state: "Karnataka", country: "India" },
        geometry: { type: "Point", coordinates: [77.6686, 12.8436] },
      }],
    });
    expect(place.name).toBe("Electronic City");
    expect(place.category).toBe("town");
    expect(place.latitude).toBeCloseTo(12.8436);
    expect(JSON.stringify(place)).not.toMatch(/rating|hours/i);
  });

  it("turns speech into a confirmation, not a started trip", () => {
    expect(parseVoiceCommand("Navigate to Electronic City")).toEqual({ type: "navigate", query: "Electronic City" });
    expect(parseVoiceCommand("Find nearby hospitals")).toEqual({ type: "nearby", category: "hospital" });
    expect(parseVoiceCommand("पेट्रोल पंप पास में दिखाओ")).toEqual({ type: "nearby", category: "fuel" });
    expect(parseVoiceCommand("Navigate home")).toEqual({ type: "home" });
    expect(parseVoiceCommand("hello there")).toEqual({ type: "unknown", text: "hello there" });
  });
});

describe("turn by turn", () => {
  const line: [number, number][] = [[77.59, 12.97], [77.595, 12.97], [77.6, 12.97]];
  const steps: RouteStep[] = [
    { instruction: "Head east.", distanceKm: 0.2, durationSec: 30, shapeIndex: 0, maneuver: "depart", at: line[0] },
    { instruction: "Turn left onto 100 Feet Road", distanceKm: 0.4, durationSec: 40, shapeIndex: 1, maneuver: "turn", modifier: "left", name: "100 Feet Road", at: line[1] },
    { instruction: "You have arrived.", distanceKm: 0, durationSec: 0, shapeIndex: 2, maneuver: "arrive", at: line[2] },
  ];

  it("names the maneuver and the countdown", () => {
    expect(maneuverOf(steps[1])).toBe("left");
    expect(maneuverOf({ maneuver: "roundabout" })).toBe("roundabout");
    expect(maneuverOf({ modifier: "uturn" })).toBe("uturn");
    expect(countdown(350)).toBe("In 350 m");
    expect(countdown(1200)).toBe("In 1.2 km");
  });

  it("advances within 25 m of a turn and detects arrival within 30 m", () => {
    expect(upcomingStep(line[0], steps, line)?.step.modifier).toBe("left");
    expect(upcomingStep(line[1], steps, line)?.step.maneuver).toBe("arrive");
    expect(arrivedAt(line[2], line[2])).toBe(true);
    expect(arrivedAt(line[0], line[2])).toBe(false);
  });

  it("reroutes only after 50 m and a 20 second gap", () => {
    expect(shouldReroute(40, 30_000, 0)).toBe(false);
    expect(shouldReroute(80, 10_000, 0)).toBe(false);
    expect(shouldReroute(80, 30_000, 0)).toBe(true);
  });

  it("moves a simulated drive along the route", () => {
    const moved = pointAtDistance(line, 40);
    expect(moved.done).toBe(false);
    expect(moved.point[0]).toBeGreaterThan(line[0][0]);
    expect(pointAtDistance(line, 100_000).done).toBe(true);
  });
});
