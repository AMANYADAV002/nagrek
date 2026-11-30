import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAllowlistedAdmin } from "@/lib/security/admin-allowlist";

describe("operator allowlist", () => {
  it("matches only the named accounts, ignoring case and surrounding space", () => {
    expect(isAllowlistedAdmin("amann2rao@gmail.com")).toBe(true);
    expect(isAllowlistedAdmin("  GtrGamma@gmail.com ")).toBe(true);
    expect(isAllowlistedAdmin("trumbakeshwardatt@gmail.com")).toBe(true);
    expect(isAllowlistedAdmin("trumbakeshwardatt123@gmail.com")).toBe(true);
    expect(isAllowlistedAdmin("someone@gmail.com")).toBe(false);
    expect(isAllowlistedAdmin("amann2rao@gmail.com.evil.test")).toBe(false);
    expect(isAllowlistedAdmin("")).toBe(false);
    expect(isAllowlistedAdmin(null)).toBe(false);
  });

  it("reads the email from the signed-in caller, not from a posted field", () => {
    const src = readFileSync("lib/actions/admin.ts", "utf8");
    expect(src).toContain("isAllowlistedAdmin(caller.email)");
    expect(src).not.toContain("isAllowlistedAdmin(raw");
  });
});
