import { describe, expect, it } from "vitest";
import { whenCurrent } from "@/lib/map/abortable";
import { sizeChanged } from "@/lib/map/engine";

describe("map view updates", () => {
  it("ignores a resize that does not change the container", () => {
    expect(sizeChanged({ width: 800, height: 600 }, 800, 600)).toBe(false);
    expect(sizeChanged({ width: 800, height: 600 }, 0, 600)).toBe(false);
    expect(sizeChanged({ width: 800, height: 600 }, 801, 600)).toBe(true);
  });

  it("drops a geocode result once a newer request has aborted it", async () => {
    let finish: (value: string) => void = () => {};
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const controller = new AbortController();
    const pending = whenCurrent(controller.signal, work);
    controller.abort();
    finish("old");
    await expect(pending).resolves.toBeUndefined();
    const next = new AbortController();
    await expect(whenCurrent(next.signal, Promise.resolve("new"))).resolves.toBe("new");
  });
});
