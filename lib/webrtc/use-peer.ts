"use client";

import { useEffect, useRef, useState } from "react";
import { canApplyLocalAnswer } from "@/lib/webrtc/answer-gate";
import { peerIce } from "@/lib/webrtc/ice-policy";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { CallTextMessage, IceConfig, PeerState, SignalMessage } from "@/lib/webrtc/types";

interface Options {
  /** Private Realtime topic, `room:<matchId>` or `call:<callId>`. RLS limits it to the two participants. */
  topic: string;
  me: string;
  partnerId: string;
  /** "a" makes offers; "b" answers. Avoids offer collisions. */
  role: "a" | "b";
  /** Null when the camera/mic is blocked: the call still connects, receive-only. */
  localStream: MediaStream | null;
  /** Start once the media attempt has finished. */
  enabled: boolean;
  /** False for voice calls: no video is sent or requested. */
  video?: boolean;
  /** STUN/TURN for this call, fetched from the server. */
  loadIce: () => Promise<IceConfig>;
  /** First time the two browsers connect. */
  onConnected?: () => void;
  /** Text on the same private channel, event "chat". Does not touch the media stream. */
  onChat?: (message: CallTextMessage) => void;
}

/**
 * One-to-one WebRTC call. Signalling runs on a private Realtime channel that only the two
 * participants can use (RLS on realtime.messages). Media goes browser-to-browser, or through
 * the TURN relay. Nothing is recorded.
 */
export function usePeer({ topic, me, partnerId, role, localStream, enabled, video = true, loadIce, onConnected, onChat }: Options) {
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<PeerState>("waiting");
  const leaveRef = useRef<() => void>(() => {});
  const sendChatRef = useRef<(message: CallTextMessage) => void>(() => {});
  const loadIceRef = useRef(loadIce);
  const onConnectedRef = useRef(onConnected);
  const onChatRef = useRef(onChat);
  useEffect(() => {
    loadIceRef.current = loadIce;
    onConnectedRef.current = onConnected;
    onChatRef.current = onChat;
  });

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!enabled || !supabase) return;
    let closed = false;
    let started = false;
    const queued: RTCIceCandidateInit[] = [];
    let pc: RTCPeerConnection | null = null;
    let stats: ReturnType<typeof setInterval> | null = null;

    const channel = supabase.channel(topic, { config: { private: true, broadcast: { self: false } } });
    // Payloads are anonymous ids plus WebRTC session data. No phone number or email.
    let open = false;
    const outbox: SignalMessage[] = [];
    const send = (message: SignalMessage) => {
      if (!open) {
        outbox.push(message);
        return;
      }
      void channel.send({ type: "broadcast", event: "signal", payload: message });
    };
    sendChatRef.current = (message) => void channel.send({ type: "broadcast", event: "chat", payload: message });

    const flush = async () => {
      while (pc?.remoteDescription && queued.length) await pc.addIceCandidate(queued.shift()).catch(() => {});
    };

    const offer = async (iceRestart = false) => {
      if (!pc || pc.signalingState !== "stable") return;
      if (!iceRestart && pc.connectionState === "connected") return;
      setState((s) => (s === "connected" ? s : "connecting"));
      try {
        const sdp = await pc.createOffer({ iceRestart });
        if (!pc || pc.signalingState !== "stable") return;
        await pc.setLocalDescription(sdp);
        send({ type: "offer", from: me, to: partnerId, sdp });
      } catch {
        // The peer connection moved on. The next join can offer again once it is stable.
      }
    };

    const handle = async (msg: SignalMessage) => {
      if (closed || !pc || msg.from !== partnerId) return;
      if ("to" in msg && msg.to !== me) return;
      switch (msg.type) {
        case "join":
          if (role === "a") await offer();
          else send({ type: "hello", from: me, to: partnerId });
          break;
        case "hello":
          if (role === "a") await offer();
          break;
        case "offer": {
          // Join and hello each produce an offer. A second copy, applied while the first
          // answer already left the connection stable, throws InvalidStateError.
          if (role !== "b" || pc.signalingState !== "stable") return;
          if (pc.remoteDescription?.sdp && msg.sdp.sdp && pc.remoteDescription.sdp === msg.sdp.sdp) return;
          setState((s) => (s === "connected" ? s : "connecting"));
          await pc.setRemoteDescription(msg.sdp);
          if (closed || !canApplyLocalAnswer(pc.signalingState)) return;
          await flush();
          if (closed || !canApplyLocalAnswer(pc.signalingState)) return;
          const answer = await pc.createAnswer();
          if (closed || !canApplyLocalAnswer(pc.signalingState)) return;
          await pc.setLocalDescription(answer);
          if (pc.localDescription) send({ type: "answer", from: me, to: partnerId, sdp: pc.localDescription.toJSON() });
          break;
        }
        case "answer":
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(msg.sdp);
            await flush();
          }
          break;
        case "ice":
          if (pc.remoteDescription) await pc.addIceCandidate(msg.candidate).catch(() => {});
          else queued.push(msg.candidate);
          break;
        case "leave":
          setState("left");
          break;
      }
    };

    let tail = Promise.resolve();
    const enqueue = (msg: SignalMessage) => {
      tail = tail.then(() => handle(msg)).catch(() => {});
    };

    (async () => {
      const ice = await loadIceRef.current();
      if (closed) return;
      if (ice.relayOnly && ice.iceServers.length === 0) {
        setState("failed");
        return;
      }
      const chosen = peerIce(ice);
      // stun:stun.l.google.com:19302 is always included by peerIce.
      // TURN credentials, when TURN_URLS and TURN_SECRET are set, are appended for
      // cross-network calls. Nothing here is a phone number or an email address.
      pc = new RTCPeerConnection({ iceServers: chosen.iceServers, iceTransportPolicy: chosen.iceTransportPolicy });

      const remote = new MediaStream();
      if (localStream) {
        for (const track of localStream.getTracks()) pc.addTrack(track, localStream);
      }
      const sending = new Set(pc.getSenders().map((sender) => sender.track?.kind).filter(Boolean));
      if (!sending.has("audio")) pc.addTransceiver("audio", { direction: "recvonly" });
      if (video && !sending.has("video")) pc.addTransceiver("video", { direction: "recvonly" });

      pc.ontrack = (event) => {
        if (!remote.getTracks().some((track) => track.id === event.track.id)) remote.addTrack(event.track);
        setRemoteStream(remote);
      };
      pc.onicecandidate = (e) => e.candidate && send({ type: "ice", from: me, to: partnerId, candidate: e.candidate.toJSON() });
      pc.onconnectionstatechange = () => {
        const s = pc?.connectionState;
        if (s === "connected") {
          setState("connected");
          if (!started) {
            started = true;
            onConnectedRef.current?.();
          }
        } else if (s === "disconnected") setState("reconnecting");
        else if (s === "failed") {
          setState("reconnecting");
          if (role === "a") void offer(true);
        }
      };

      // Weak-network hint from round-trip time and packet loss on the active candidate pair.
      stats = setInterval(async () => {
        if (!pc || pc.connectionState !== "connected") return;
        const report = await pc.getStats();
        let rtt = 0;
        let lost = 0;
        let received = 0;
        report.forEach((r) => {
          if (r.type === "candidate-pair" && r.state === "succeeded" && r.nominated) rtt = r.currentRoundTripTime ?? 0;
          if (r.type === "inbound-rtp") {
            lost += r.packetsLost ?? 0;
            received += r.packetsReceived ?? 0;
          }
        });
        const lossRate = received ? lost / (lost + received) : 0;
        setState((s) => (s === "connected" || s === "weak" ? (rtt > 0.4 || lossRate > 0.05 ? "weak" : "connected") : s));
      }, 4000);

      await supabase.realtime.setAuth();
      channel
        .on("broadcast", { event: "signal" }, ({ payload }) => enqueue(payload as SignalMessage))
        .on("broadcast", { event: "chat" }, ({ payload }) => {
          const message = payload as CallTextMessage;
          if (!message?.body || message.from === me) return;
          onChatRef.current?.(message);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            open = true;
            for (const message of outbox.splice(0)) void channel.send({ type: "broadcast", event: "signal", payload: message });
            send({ type: "join", from: me });
          }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setState("failed");
        });
    })();

    // "leave" only on a deliberate hang-up or tab close, never on effect cleanup:
    // React remounts in development and that would end the partner's call.
    const leave = () => send({ type: "leave", from: me });
    leaveRef.current = leave;
    window.addEventListener("pagehide", leave);

    return () => {
      closed = true;
      open = false;
      if (stats) clearInterval(stats);
      window.removeEventListener("pagehide", leave);
      pc?.getReceivers().forEach((receiver) => receiver.track?.stop());
      pc?.close();
      void supabase.removeChannel(channel);
    };
  }, [enabled, topic, me, partnerId, role, localStream, video]);

  return { remoteStream, state, leave: () => leaveRef.current(), sendChat: (message: CallTextMessage) => sendChatRef.current(message) };
}
