"use client";

import { useEffect, useRef, useState } from "react";
import type { MapTools } from "@/components/map/map-tools";
import { useRouteSession } from "@/components/map/route-session";
import { distanceToPathMeters, remainingDistanceMeters } from "@/lib/map/measure";
import { arrivedAt, countdown, maneuverOf, pointAtDistance, shouldReroute, splitTravel, upcomingStep, voicePhrase, type ManeuverKind } from "@/lib/map/navigation";

export type NavCue = {
  kind: ManeuverKind;
  instruction: string;
  street: string;
  countdown: string;
  meters: number;
};

export type NavTrip = {
  remainingKm: number;
  remainingMin: number;
  eta: string;
  rerouting: boolean;
};

export type NavArrival = {
  distanceKm: number;
  minutes: number;
  partner: boolean;
  name: string;
};

const STEP_METERS = 40;
const STEP_MS = 280;

export function useNavigation(tools: MapTools) {
  const route = useRouteSession();
  const routeRef = useRef(route);
  const toolsRef = useRef(tools);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [simulated, setSimulated] = useState(false);
  const [locked, setLocked] = useState(true);
  const [cue, setCue] = useState<NavCue | null>(null);
  const [trip, setTrip] = useState<NavTrip | null>(null);
  const [arrival, setArrival] = useState<NavArrival | null>(null);

  useEffect(() => {
    routeRef.current = route;
    toolsRef.current = tools;
  });

  useEffect(() => {
    tools.setFollowListener(setLocked);
    return () => tools.setFollowListener(null);
  }, [tools]);

  useEffect(() => {
    if (route.nav !== "running") return;
    const started = Date.now();
    let spoken = "";
    let lastReroute = 0;
    let distance = 0;
    let stopped = false;
    const speak = (text: string) => {
      if (mutedRef.current || spoken === text || !window.speechSynthesis) return;
      spoken = text;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-IN";
      window.speechSynthesis.speak(utterance);
    };
    const finish = (lng: number, lat: number) => {
      if (stopped) return;
      stopped = true;
      const live = routeRef.current;
      const line = live.routes[live.selected];
      const dest = live.destination;
      const traveled = line ? Math.max(0, line.distanceKm - remainingDistanceMeters([lng, lat], line.geometry) / 1000) : 0;
      setArrival({
        distanceKm: traveled,
        minutes: Math.max(1, Math.round((Date.now() - started) / 60000)),
        partner: live.partner,
        name: dest?.name ?? "your destination",
      });
      setCue(null);
      setTrip(null);
      window.speechSynthesis?.cancel();
      live.stopNavigation();
      toolsRef.current.flyTo([lng, lat], 15.4);
    };
    const apply = (lng: number, lat: number, heading: number | null, fromGps: boolean) => {
      if (stopped) return;
      const live = routeRef.current;
      const line = live.routes[live.selected];
      const origin = live.start;
      const dest = live.destination;
      if (!line || !origin || !dest) return;
      const point: [number, number] = [lng, lat];
      if (!fromGps) toolsRef.current.setUserLocation(point, heading, true);
      const next = upcomingStep(point, line.steps, line.geometry);
      if (next) {
        const kind = maneuverOf(next.step);
        const street = next.step.name || "";
        setCue({
          kind,
          instruction: next.step.instruction,
          street,
          countdown: countdown(next.meters),
          meters: next.meters,
        });
        const bucket = next.meters >= 1000 ? Math.round(next.meters / 200) : Math.round(next.meters / 50);
        if (bucket === 4 || bucket === 2 || next.meters < 80) speak(voicePhrase(next.meters, next.step.instruction));
      }
      const parts = splitTravel(point, line.geometry);
      if (parts.ahead.length > 1) {
        toolsRef.current.showRoutes([
          { geometry: parts.traveled, selected: false },
          { geometry: parts.ahead, selected: true },
        ], { fit: false });
      }
      const remaining = remainingDistanceMeters(point, line.geometry);
      const etaSeconds = (remaining / Math.max(line.distanceKm * 1000, 1)) * line.durationSec;
      const eta = new Date(Date.now() + etaSeconds * 1000);
      const off = distanceToPathMeters(point, line.geometry);
      const rerouting = shouldReroute(off, Date.now(), lastReroute);
      setTrip({
        remainingKm: remaining / 1000,
        remainingMin: Math.max(1, Math.round(etaSeconds / 60)),
        eta: eta.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        rerouting,
      });
      if (arrivedAt(point, [dest.longitude, dest.latitude])) {
        finish(lng, lat);
        return;
      }
      if (fromGps && rerouting) {
        lastReroute = Date.now();
        live.setNote("Rerouting…");
        void live.recalculateFrom({ latitude: lat, longitude: lng });
      }
    };

    let stopListen = () => {};
    let timer = 0;
    toolsRef.current.setNavigationFollow(true);
    if (simulated) {
      toolsRef.current.holdLive(true);
      timer = window.setInterval(() => {
        const line = routeRef.current.routes[routeRef.current.selected];
        if (!line) return;
        distance += STEP_METERS;
        const next = pointAtDistance(line.geometry, distance);
        apply(next.point[0], next.point[1], next.heading, false);
        if (next.done) finish(next.point[0], next.point[1]);
      }, STEP_MS);
    } else if (!navigator.geolocation) {
      route.setNote("This browser has no location. Press Simulate Trip to try the turns.");
    } else {
      toolsRef.current.holdLive(false);
      toolsRef.current.beginLiveLocation();
      stopListen = toolsRef.current.addLiveListener((event) => {
        if (!event.ok) {
          if (event.code === 1 || event.code === 0) routeRef.current.setNote(event.message);
          return;
        }
        apply(event.sample.longitude, event.sample.latitude, event.sample.arrow, true);
      });
    }
    return () => {
      stopped = true;
      stopListen();
      toolsRef.current.holdLive(false);
      toolsRef.current.setNavigationFollow(false);
      if (timer) window.clearInterval(timer);
      window.speechSynthesis?.cancel();
    };
  }, [route.nav, simulated]);

  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    if (mutedRef.current) window.speechSynthesis?.cancel();
  }

  function toggleSimulate() {
    setSimulated((value) => !value);
    setArrival(null);
  }

  function closeArrival() {
    setArrival(null);
    setSimulated(false);
  }

  return {
    muted,
    toggleMute,
    simulated,
    toggleSimulate,
    locked,
    recenter() {
      tools.lockFollow();
      route.recenter();
    },
    cue: route.nav === "running" ? cue : null,
    trip: route.nav === "running" ? trip : null,
    arrival,
    closeArrival,
    running: route.nav === "running",
  };
}
