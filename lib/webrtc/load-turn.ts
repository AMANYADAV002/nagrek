"use client";

import type { IceConfig } from "@/lib/webrtc/types";
import { peerIce } from "@/lib/webrtc/ice-policy";

const EMPTY: IceConfig = { iceServers: [], relayOnly: true };

/** Voice and video calls load ICE servers for this room. TURN when configured, otherwise STUN. */
export async function loadTurnCredentials(body: { callId: string } | { matchId: string }): Promise<IceConfig> {
  try {
    const res = await fetch("/api/turn-credentials", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return EMPTY;
    const json = (await res.json()) as Partial<IceConfig>;
    const config: IceConfig = {
      iceServers: json.iceServers ?? [],
      relayOnly: json.relayOnly !== false,
    };
    if (!peerIce(config)) return EMPTY;
    return config;
  } catch {
    return EMPTY;
  }
}
