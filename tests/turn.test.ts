import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { peerIce } from "@/lib/webrtc/ice-policy";

vi.mock("server-only", () => ({}));
const { iceConfigFor } = await import("@/lib/webrtc/turn");

const NOW = Date.UTC(2026, 10, 9, 12, 0, 0);

describe("iceConfigFor", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns no servers and stays relay-only without TURN configured", () => {
    vi.stubEnv("TURN_URLS", "");
    const ice = iceConfigFor("user-1", NOW);
    expect(ice.relayOnly).toBe(true);
    expect(ice.iceServers).toHaveLength(0);
  });

  it("mints coturn shared-secret credentials that expire in 2 hours and drops STUN urls", () => {
    vi.stubEnv("TURN_URLS", "stun:stun.l.google.com:19302,turn:turn.example.com:3478,turns:turn.example.com:5349");
    vi.stubEnv("TURN_SECRET", "s3cret");
    const ice = iceConfigFor("user-1", NOW);
    expect(ice.relayOnly).toBe(true);
    expect(ice.iceServers).toHaveLength(1);
    const turn = ice.iceServers[0]!;
    const expiry = NOW / 1000 + 7200;
    expect(turn.username).toBe(`${expiry}:user-1`);
    expect(turn.credential).toBe(createHmac("sha1", "s3cret").update(`${expiry}:user-1`).digest("base64"));
    expect(turn.urls).toEqual(["turn:turn.example.com:3478", "turns:turn.example.com:5349"]);
  });

  it("stays relay-only even when the old force flag is off", () => {
    vi.stubEnv("TURN_URLS", "turn:turn.example.com:3478");
    vi.stubEnv("TURN_SECRET", "s3cret");
    vi.stubEnv("TURN_FORCE_RELAY", "");
    expect(iceConfigFor("u", NOW).relayOnly).toBe(true);
    vi.stubEnv("TURN_URLS", "stun:stun.l.google.com:19302");
    expect(iceConfigFor("u", NOW)).toEqual({ iceServers: [], relayOnly: true });
  });
});

describe("peerIce", () => {
  it("uses public STUN when no relay is configured", () => {
    expect(peerIce({ iceServers: [], relayOnly: false })).toEqual({
      iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }],
      iceTransportPolicy: "all",
    });
  });

  it("still offers STUN when the relay flag is set but no TURN server exists", () => {
    expect(peerIce({ iceServers: [], relayOnly: true })).toEqual({
      iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }],
      iceTransportPolicy: "all",
    });
  });

  it("keeps TURN beside STUN so a dead relay does not hide the camera", () => {
    const ice = peerIce({ iceServers: [{ urls: "turn:turn.example.com:3478", username: "u", credential: "c" }], relayOnly: true });
    expect(ice.iceTransportPolicy).toBe("all");
    expect(ice.iceServers.map((server) => server.urls)).toEqual([["stun:stun.l.google.com:19302"], "turn:turn.example.com:3478"]);
  });
});
