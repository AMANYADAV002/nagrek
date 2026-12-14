import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allowedMediaUrl } from "@/lib/chat/media";
import { allowedPlacesPhotoRedirect } from "@/lib/places/photo-redirect";
import { isAdminPath, sessionRequired } from "@/lib/security/auth-gate";
import { healthReady } from "@/lib/server/health";
import { voiceBytesMatch } from "@/lib/security/voice-bytes";
import { mockCheckoutAllowed } from "@/lib/payments/mode";
import { isLocalPreviewRequest } from "@/lib/security/local-preview";
import { gpsFixSchema } from "@/lib/visits/gps-fix";

describe("local confirmed signup", () => {
  it("allows only a loopback Host header outside production", () => {
    expect(isLocalPreviewRequest("localhost:3000", "development")).toBe(true);
    expect(isLocalPreviewRequest("127.0.0.1:3000", "development")).toBe(true);
    expect(isLocalPreviewRequest("[::1]:3000", "development")).toBe(true);
    expect(isLocalPreviewRequest("localhost.evil.com", "development")).toBe(false);
    expect(isLocalPreviewRequest("evil.com", "development")).toBe(false);
    expect(isLocalPreviewRequest("localhost@evil.com", "development")).toBe(false);
    expect(isLocalPreviewRequest("localhost:3000", "production")).toBe(false);
  });

  it("does not read x-forwarded-host in the signup action", () => {
    const src = readFileSync("lib/actions/local-signup.ts", "utf8");
    expect(src).not.toContain("x-forwarded-host");
    expect(src).toContain('h.get("host")');
  });
});

describe("visit GPS bound", () => {
  const fix = { lat: 28.61, lng: 77.2, accuracy: 20, at: 1_700_000_000_000 };

  it("rejects a fix coarser than the database rule of 100 metres", () => {
    expect(gpsFixSchema.safeParse(fix).success).toBe(true);
    expect(gpsFixSchema.safeParse({ ...fix, accuracy: 101 }).success).toBe(false);
    expect(gpsFixSchema.safeParse({ ...fix, accuracy: 0 }).success).toBe(false);
    expect(gpsFixSchema.safeParse({ ...fix, lat: 91 }).success).toBe(false);
  });
});

describe("checkout mode", () => {
  it("refuses a zero-rupee grant once Razorpay is configured", () => {
    expect(mockCheckoutAllowed({ razorpayConfigured: true, nodeEnv: "production", freePreview: true })).toBe(false);
    expect(mockCheckoutAllowed({ razorpayConfigured: false, nodeEnv: "production", freePreview: true })).toBe(true);
    expect(mockCheckoutAllowed({ razorpayConfigured: false, nodeEnv: "production", freePreview: false })).toBe(false);
    expect(mockCheckoutAllowed({ razorpayConfigured: false, nodeEnv: "development", freePreview: false })).toBe(true);
  });
});

describe("admin profile edits", () => {
  it("does not write the role column from the member editor", () => {
    const src = readFileSync("lib/actions/admin.ts", "utf8");
    const editor = src.slice(src.indexOf("export async function updateAdminUser"));
    expect(editor).toContain("update({ name, handle, bio, suspended })");
    expect(editor).not.toMatch(/\brole\b/);
  });
});

describe("auth outage gate", () => {
  const prefixes = ["/admin", "/map", "/dashboard"];

  it("requires a session on protected routes and fails admin closed", () => {
    expect(sessionRequired("/admin", prefixes)).toBe(true);
    expect(sessionRequired("/admin/reports", prefixes)).toBe(true);
    expect(sessionRequired("/map", prefixes)).toBe(true);
    expect(sessionRequired("/sign-in", prefixes)).toBe(false);
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/users")).toBe(true);
    expect(isAdminPath("/map")).toBe(false);
  });
});

describe("production health", () => {
  it("fails closed in production when the database is missing", () => {
    expect(healthReady({ nodeEnv: "production", database: "not_configured" }).http).toBe(503);
    expect(healthReady({ nodeEnv: "production", database: "error" }).http).toBe(503);
    expect(healthReady({ nodeEnv: "production", database: "ok" }).http).toBe(200);
    expect(healthReady({ nodeEnv: "development", database: "not_configured" }).http).toBe(200);
  });
});

describe("voice note bytes", () => {
  it("accepts a real container and rejects a renamed file", () => {
    const webm = new Uint8Array(16);
    webm.set([0x1a, 0x45, 0xdf, 0xa3], 0);
    const text = new Uint8Array(16);
    text.set([0x3c, 0x73, 0x63, 0x72], 0);
    expect(voiceBytesMatch("audio/webm", webm)).toBe(true);
    expect(voiceBytesMatch("audio/webm", text)).toBe(false);
    expect(voiceBytesMatch("audio/ogg", new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true);
  });
});

describe("Places photo redirects", () => {
  it("follows only Google image hosts", () => {
    expect(allowedPlacesPhotoRedirect("https://lh3.googleusercontent.com/a")).toBe(true);
    expect(allowedPlacesPhotoRedirect("https://places.googleapis.com/v1/places/x/photos/y/media")).toBe(true);
    expect(allowedPlacesPhotoRedirect("http://lh3.googleusercontent.com/a")).toBe(false);
    expect(allowedPlacesPhotoRedirect("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(allowedPlacesPhotoRedirect("https://googleusercontent.com.evil.test/a")).toBe(false);
  });
});

describe("SSRF allowlist", () => {
  it("rejects loopback, metadata, and credentialed GIF urls", () => {
    expect(allowedMediaUrl("https://media.giphy.com/a.gif")).toBe(true);
    expect(allowedMediaUrl("http://127.0.0.1/a.gif")).toBe(false);
    expect(allowedMediaUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(allowedMediaUrl("https://user:pass@media.giphy.com/a.gif")).toBe(false);
    expect(allowedMediaUrl("https://giphy.com.attacker.test/a.gif")).toBe(false);
  });
});
