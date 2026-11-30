import type { IceConfig } from "@/lib/webrtc/types";

export type PeerIce = { iceServers: RTCIceServer[]; iceTransportPolicy: "relay" | "all" };

/** Used when no TURN relay is configured, so two browsers can still find each other. */
export const DIRECT_STUN: RTCIceServer = { urls: ["stun:stun.l.google.com:19302"] };

function urlsOf(server: RTCIceServer): string[] {
  return Array.isArray(server.urls) ? server.urls : [server.urls];
}

function turnServers(servers: RTCIceServer[] | undefined): RTCIceServer[] {
  return (servers ?? []).filter((server) => {
    const urls = urlsOf(server);
    return urls.length > 0 && urls.every((url) => url.startsWith("turn:") || url.startsWith("turns:"));
  });
}

function stunServers(servers: RTCIceServer[] | undefined): RTCIceServer[] {
  return (servers ?? []).filter((server) => {
    const urls = urlsOf(server);
    return urls.length > 0 && urls.every((url) => url.startsWith("stun:") || url.startsWith("stuns:"));
  });
}

/**
 * Public STUN plus any TURN credentials the server minted.
 * Policy stays "all": a missing or unreachable relay must not hide the camera.
 *
 * TURN placeholder (server env, never a phone number or email):
 *   TURN_URLS=turn:your-turn.example.com:3478
 *   TURN_SECRET=long-random-secret
 * The credential route then adds { urls, username, credential } for this call only.
 */
export function peerIce(config: IceConfig): PeerIce {
  const stun = stunServers(config.iceServers);
  const turn = turnServers(config.iceServers);
  return { iceServers: [...(stun.length ? stun : [DIRECT_STUN]), ...turn], iceTransportPolicy: "all" };
}

/** STUN servers from NEXT_PUBLIC_STUN_URLS, or the default public server. */
export function configuredStunServers(raw = process.env.NEXT_PUBLIC_STUN_URLS): RTCIceServer[] {
  const urls = (raw || "stun:stun.l.google.com:19302")
    .split(",")
    .map((item) => item.trim())
    .filter((url) => url.startsWith("stun:") || url.startsWith("stuns:"));
  return urls.length ? [{ urls }] : [DIRECT_STUN];
}
