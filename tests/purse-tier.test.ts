import { describe, expect, it } from "vitest";
import { purseTier } from "@/lib/matching/purse";

describe("purseTier", () => {
  it("names the top of a food budget", () => {
    expect(purseTier([100, 400])).toBe("Street");
    expect(purseTier([300, 800])).toBe("Casual");
    expect(purseTier([500, 1500])).toBe("Sit-down");
    expect(purseTier([600, 2000])).toBe("Feast");
  });
});
