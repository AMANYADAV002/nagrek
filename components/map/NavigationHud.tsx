"use client";

import Link from "next/link";
import type { MapTools } from "@/components/map/map-tools";
import { optionChip, useRouteSession } from "@/components/map/route-session";
import type { ManeuverKind } from "@/lib/map/navigation";
import type { TravelMode } from "@/lib/map/valhalla";
import { useNavigation } from "@/components/map/use-navigation";

const MODES: { id: TravelMode; label: string }[] = [
  { id: "auto", label: "Driving" },
  { id: "bicycle", label: "Two-wheeler" },
  { id: "pedestrian", label: "Walking" },
];

function ManeuverIcon({ kind }: { kind: ManeuverKind }) {
  const path = {
    left: "M16 6 L8 14 L16 22 M8 14 H22",
    right: "M8 6 L16 14 L8 22 M16 14 H2",
    straight: "M12 20 V4 M6 10 L12 4 L18 10",
    roundabout: "M12 6 a6 6 0 1 0 0.1 0 M12 4 V8",
    uturn: "M8 8 H14 a4 4 0 0 1 0 8 H6 M6 12 L2 16 L6 20",
    arrive: "M6 20 V6 H14 L18 10 V20",
    depart: "M12 20 V4 M6 10 L12 4 L18 10",
  }[kind];
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0" aria-hidden="true">
      <path d={path} fill="none" stroke="#67e8f9" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function NavigationHud({ tools }: { tools: MapTools }) {
  const route = useRouteSession();
  const nav = useNavigation(tools);
  const selected = route.routes[route.selected];
  const preview = route.destination && selected && route.nav !== "running" && !nav.arrival;

  return (
    <>
      {nav.cue && (
        <div className="pointer-events-auto absolute top-16 left-1/2 z-30 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#67e8f9]/40 bg-[#0e1218]/95 px-4 py-3 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
          <ManeuverIcon kind={nav.cue.kind} />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-[#67e8f9]">{nav.cue.countdown}</p>
            <p className="truncate text-sm text-cream">{nav.cue.instruction.charAt(0).toUpperCase() + nav.cue.instruction.slice(1)}</p>
            {nav.cue.street && <p className="truncate text-xs text-[#c5cdd8]">{nav.cue.street}</p>}
          </div>
          <button type="button" className="rounded-full border border-white/20 px-3 py-2 text-xs text-cream" aria-pressed={!nav.muted} onClick={nav.toggleMute}>
            {nav.muted ? "Unmute" : "Mute"}
          </button>
        </div>
      )}

      {preview && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-[#6d28d9]/50 bg-[#0e1218]/95 p-4 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
          <div className="mb-3 flex flex-wrap gap-1">
            {MODES.map((item) => (
              <button key={item.id} type="button" aria-pressed={route.mode === item.id} className={optionChip(route.mode === item.id)} onClick={() => route.setMode(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-2xl font-semibold text-cream">{selected.distanceKm.toFixed(1)} km</p>
              <p className="text-sm text-[#c5cdd8]">{Math.max(1, Math.round(selected.durationSec / 60))} min · no live traffic</p>
            </div>
            <button type="button" className="rounded-full bg-[#1a73e8] px-5 py-3 text-sm font-semibold text-white" onClick={route.startNavigation}>
              Start Journey
            </button>
          </div>
        </div>
      )}

      {nav.running && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 flex w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#0e1218]/95 px-4 py-3 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
          <div>
            <p className="text-sm text-cream">{nav.trip ? (nav.trip.rerouting ? "Rerouting…" : `${nav.trip.remainingKm.toFixed(1)} km left`) : (route.note || "Starting the journey…")}</p>
            {nav.trip && <p className="text-xs text-[#c5cdd8]">{nav.trip.remainingMin} min · arrive {nav.trip.eta}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {!nav.locked && (
              <button type="button" className="rounded-full border border-white/20 px-3 py-2 text-xs text-cream" onClick={nav.recenter}>Re-center</button>
            )}
            <button type="button" aria-pressed={nav.simulated} className="rounded-full border border-white/20 px-3 py-2 text-xs text-cream" onClick={nav.toggleSimulate}>
              {nav.simulated ? "Stop simulation" : "Simulate Trip"}
            </button>
            <button type="button" className="rounded-full bg-[#e11d48] px-3 py-2 text-xs font-semibold text-white" onClick={() => { route.setNote("Navigation stopped."); route.stopNavigation(); }}>Exit</button>
          </div>
        </div>
      )}

      {nav.arrival && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#0e1218]/80 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#e2b93b]/50 bg-[#12161c] p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
            <p className="text-xs font-semibold tracking-[0.2em] text-[#e2b93b]">MISSION PASSED</p>
            <h2 className="mt-2 text-2xl font-semibold text-cream">Destination reached</h2>
            <p className="mt-2 text-sm text-[#c5cdd8]">{nav.arrival.name}</p>
            <p className="mt-4 text-lg text-cream">{nav.arrival.distanceKm.toFixed(1)} km · {nav.arrival.minutes} min</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {nav.arrival.partner && (
                <Link href="/coupons" className="rounded-full bg-[#e2b93b] px-4 py-2 text-sm font-semibold text-[#12161c]">Unlock Hangout Coupon</Link>
              )}
              <button type="button" className="rounded-full border border-white/20 px-4 py-2 text-sm text-cream" onClick={nav.closeArrival}>Done</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
