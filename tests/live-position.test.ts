import { describe, expect, it } from "vitest";
import {
  chooseHeading,
  circleRing,
  compassHeading,
  coneRing,
  createTrackState,
  pushDevice,
  pushFix,
  stepHeading,
} from "@/lib/map/live-position";

describe("live position", () => {
  it("reads compass heading and still turns from a relative gyro", () => {
    expect(compassHeading({ webkitCompassHeading: 45, absolute: false, alpha: 10 })).toBe(45);
    expect(compassHeading({ absolute: true, alpha: 90 })).toBe(270);
    expect(compassHeading({ absolute: false, alpha: 90 })).toBe(270);
  });

  it("holds a sudden heading jump until a second reading agrees", () => {
    const first = stepHeading({ shown: 10, pending: null, count: 0 }, 200);
    expect(first.shown).toBe(10);
    const second = stepHeading(first, 198);
    expect(second.shown).not.toBe(10);
  });

  it("uses the phone compass while standing and the GPS course while moving", () => {
    const still = chooseHeading({ device: 20, travel: 90, course: 180, speed: 0 });
    expect(still.source).toBe("device");
    expect(still.mapBearing).toBeNull();
    expect(still.arrow).toBe(20);

    const moving = chooseHeading({ device: 20, travel: 90, course: 100, speed: 4 });
    expect(moving.source).toBe("device");
    expect(moving.arrow).toBe(20);
    expect(moving.mapBearing).toBe(100);

    const disagree = chooseHeading({ device: 20, travel: 10, course: 200, speed: 4 });
    expect(disagree.arrow).toBe(20);
    expect(disagree.mapBearing).toBe(10);

    const noCompass = chooseHeading({ device: null, travel: 90, course: 100, speed: 4 });
    expect(noCompass.source).toBe("course");
    expect(noCompass.arrow).toBe(100);
  });

  it("rejects an impossible jump and does not spin the arrow while barely moving", () => {
    const start = pushFix(createTrackState(), {
      longitude: 77.59,
      latitude: 12.97,
      accuracy: 8,
      speed: 0,
      course: null,
      at: 1_000,
    }, 30);
    expect(start.sample?.arrow).toBeCloseTo(30, 0);
    expect(start.sample?.mapBearing).toBeNull();

    const jump = pushFix(start.state, {
      longitude: 77.8,
      latitude: 13.2,
      accuracy: 40,
      speed: 2,
      course: 10,
      at: 2_000,
    }, 30);
    expect(jump.sample).toBeNull();
    expect(jump.state.point).toEqual(start.state.point);

    const creep = pushFix(start.state, {
      longitude: 77.59001,
      latitude: 12.97001,
      accuracy: 8,
      speed: 0.2,
      course: 200,
      at: 3_000,
    }, 40);
    expect(creep.sample?.source).toBe("device");
    expect(creep.sample?.mapBearing).toBeNull();
  });

  it("turns the arrow with the device even while moving", () => {
    const moving = pushFix(createTrackState(), {
      longitude: 77.59,
      latitude: 12.97,
      accuracy: 5,
      speed: 5,
      course: 90,
      at: 1_000,
    }, 10);
    const turned = pushDevice(moving.state, 200);
    expect(turned.arrow).toBe(200);
    expect(moving.sample?.mapBearing).toBe(90);
  });

  it("draws the accuracy ring and a north-facing cone without inventing a tighter radius", () => {
    const ring = circleRing([77.59, 12.97], 25);
    expect(ring[0][1]).toBeGreaterThan(12.97);
    const cone = coneRing([77.59, 12.97], 0, 40);
    expect(cone[1][1]).toBeGreaterThan(12.97);
    expect(cone[0]).toEqual([77.59, 12.97]);
  });
});
