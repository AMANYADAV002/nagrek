"use client";

import { useEffect, useState } from "react";
import {
  appendJourneyPoints,
  deleteAllJourneys,
  deleteJourney,
  deleteSavedPlace,
  exportJourneys,
  frequentPlaces,
  journeyDetail,
  listJourneys,
  listSavedPlaces,
  mapSettings,
  savePlace,
  setJourneyStatus,
  setMapSettings,
  startJourney,
} from "@/lib/actions/maps";
import type { PlaceHit } from "@/lib/map/photon";
import type { TravelMode } from "@/lib/map/valhalla";
import type { MapTools } from "@/components/map/map-tools";

type Saved = {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  address: string;
  category: string;
};

type Journey = {
  id: string;
  origin_name: string;
  destination_name: string;
  started_at: string;
  total_distance_meters: number | null;
  duration_seconds: number | null;
  travel_mode: string;
  status: string;
};

export function MapLibrary({ draft, tools, mode }: { draft: PlaceHit | null; tools: MapTools; mode: TravelMode }) {
  const [places, setPlaces] = useState<Saved[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState(draft?.name ?? "");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("saved");
  const [historyOn, setHistoryOn] = useState(false);
  const [retainDays, setRetainDays] = useState(90);
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState<"off" | "active" | "paused">("off");
  const [tripId, setTripId] = useState<string | null>(null);
  const [range, setRange] = useState<"day" | "week" | "month" | "all">("week");
  const [totals, setTotals] = useState({ distance: 0, duration: 0 });
  const [frequent, setFrequent] = useState<{ name: string; count: number }[]>([]);

  async function refresh() {
    const [saved, history, settings, popular] = await Promise.all([listSavedPlaces(), listJourneys(range), mapSettings(), frequentPlaces()]);
    if (!saved.ok) setNotice(saved.error);
    else setPlaces(saved.places as Saved[]);
    if (history.ok) {
      setJourneys(history.journeys as Journey[]);
      setTotals({ distance: history.totalDistance, duration: history.totalDuration });
    } else setNotice(history.error);
    if (settings.ok) {
      setHistoryOn(settings.historyEnabled);
      setRetainDays(settings.retainDays);
    }
    if (popular.ok) setFrequent(popular.places);
  }

  useEffect(() => {
    // Loads this account's places when the panel opens or the range changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  async function store(nextCategory = category) {
    if (!draft) {
      setNotice("Choose a place on the map first.");
      return;
    }
    const result = await savePlace({
      name: name || draft.name,
      description,
      latitude: draft.latitude,
      longitude: draft.longitude,
      address: draft.address,
      category: nextCategory,
    });
    setNotice(result.ok ? "Saved to your account." : result.error);
    if (result.ok) await refresh();
  }

  async function beginRecording() {
    if (!draft) {
      setNotice("Choose a destination before recording a journey.");
      return;
    }
    if (!consent) {
      setNotice("Confirm what will be recorded before tracking starts.");
      return;
    }
    const settings = await setMapSettings({ historyEnabled: true, retainDays });
    if (!settings.ok) {
      setNotice(settings.error);
      return;
    }
    const [longitude, latitude] = tools.getCenter();
    const started = await startJourney({
      originName: "Map center",
      destinationName: draft.name,
      origin: { latitude, longitude },
      destination: { latitude: draft.latitude, longitude: draft.longitude },
      mode,
      geometry: [],
    });
    if (!started.ok) {
      setNotice(started.error);
      return;
    }
    setTripId(started.id);
    setRecording("active");
    setHistoryOn(true);
    setNotice(started.existing ? "A journey is already open. Continue that one or end it first." : "Recording this journey in this tab. It stops if you leave or reload until you resume it.");
  }

  async function finish(keep: boolean) {
    if (!tripId) return;
    const result = await setJourneyStatus(tripId, keep ? "completed" : "discarded");
    setNotice(result.ok ? (keep ? "Journey saved. Distance uses the recorded points, not a straight line." : "Journey discarded.") : result.error);
    setRecording("off");
    setTripId(null);
    await refresh();
  }

  async function download(format: "csv" | "gpx") {
    const file = await exportJourneys(format);
    if (!file.ok) {
      setNotice(file.error);
      return;
    }
    const blob = new Blob([file.body], { type: format === "csv" ? "text/csv" : "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="pointer-events-auto mt-2 max-h-[40vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#090c10]/92 p-3 text-cream lg:max-h-[50vh]">
      <h2 className="text-sm font-semibold">Saved places</h2>
      <label className="mt-2 block text-[11px] text-soft">Name
        <input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-9 w-full rounded-full bg-white/5 px-3 text-sm text-cream outline-none" />
      </label>
      <label className="mt-2 block text-[11px] text-soft">Note
        <input value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 h-9 w-full rounded-full bg-white/5 px-3 text-sm text-cream outline-none" />
      </label>
      <label className="mt-2 block text-[11px] text-soft">Category
        <input value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 h-9 w-full rounded-full bg-white/5 px-3 text-sm text-cream outline-none" />
      </label>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button type="button" className="rounded-full bg-brand px-3 py-1.5 font-semibold text-ink" onClick={() => void store()}>Save pin</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void store("home")}>Set home</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void store("work")}>Set work</button>
      </div>
      <ul className="mt-2 space-y-1">
        {places.map((place) => (
          <li key={place.id} className="rounded-xl bg-white/5 px-3 py-2 text-xs">
            <button type="button" className="text-left" onClick={() => tools.flyTo([place.longitude, place.latitude], 15.4)}>
              <span className="block">{place.name}</span>
              <span className="text-soft">{place.category} · {place.address}</span>
            </button>
            <button type="button" className="mt-1 text-peach" onClick={() => void deleteSavedPlace(place.id).then(() => refresh())}>Remove</button>
          </li>
        ))}
      </ul>
      <h2 className="mt-4 text-sm font-semibold">Journey history</h2>
      <p className="mt-1 text-[11px] text-soft">History is off until you turn it on. Nagrek stores time, accuracy, and position for the journeys you record. Nothing is tracked in the background, and a browser cannot keep recording after this tab closes.</p>
      <label className="mt-2 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        I understand and agree to record this journey.
      </label>
      <label className="mt-2 block text-[11px] text-soft">Keep history for
        <input type="number" min={7} max={3650} value={retainDays} onChange={(event) => setRetainDays(Number(event.target.value))} className="ml-2 w-20 rounded-full bg-white/5 px-2 py-1 text-cream" />
        days
      </label>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void setMapSettings({ historyEnabled: historyOn, retainDays }).then((result) => setNotice(result.ok ? "Retention saved." : result.error))}>Save retention</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void setMapSettings({ historyEnabled: false, retainDays }).then(() => { setHistoryOn(false); setNotice("History recording is off."); })}>Disable history</button>
        <button type="button" className="rounded-full bg-brand px-3 py-1.5 font-semibold text-ink" onClick={() => void beginRecording()} disabled={recording === "active"}>Start journey</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" disabled={recording !== "active" || !tripId} onClick={() => tripId && void setJourneyStatus(tripId, "paused").then(() => setRecording("paused"))}>Pause</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" disabled={recording !== "paused" || !tripId} onClick={() => tripId && void setJourneyStatus(tripId, "active").then(() => setRecording("active"))}>Resume</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void finish(true)}>Complete</button>
      </div>
      <p className="mt-1 text-[11px] text-soft">{recording === "off" ? "Not recording." : recording === "paused" ? "Recording is paused." : "Recording in this tab."} {historyOn ? "History is enabled on your account." : "History is disabled on your account."}</p>
      <div className="mt-2 flex gap-1 text-[11px]">
        {(["day", "week", "month", "all"] as const).map((item) => (
          <button key={item} type="button" aria-pressed={range === item} className="rounded-full bg-white/10 px-2 py-1" onClick={() => setRange(item)}>{item}</button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-soft">{(totals.distance / 1000).toFixed(1)} km · {Math.round(totals.duration / 60)} min in this list</p>
      {frequent.length > 0 && <p className="text-[11px] text-soft">Often: {frequent.map((place) => `${place.name} (${place.count})`).join(", ")}</p>}
      <ul className="mt-2 space-y-1">
        {journeys.map((journey) => (
          <li key={journey.id} className="rounded-xl bg-white/5 px-3 py-2 text-xs">
            <button
              type="button"
              className="text-left"
              onClick={() => void journeyDetail(journey.id).then((result) => {
                if (!result.ok) {
                  setNotice(result.error);
                  return;
                }
                const line = (result.points as { longitude: number; latitude: number }[]).map((point) => [point.longitude, point.latitude] as [number, number]);
                if (line.length > 1) tools.showRoutes([{ geometry: line, selected: true }]);
                else setNotice("That journey has no recorded points yet.");
              })}
            >
              {journey.origin_name} to {journey.destination_name}
              <span className="mt-1 block text-soft">{journey.status} · {((journey.total_distance_meters ?? 0) / 1000).toFixed(1)} km · {journey.travel_mode}</span>
            </button>
            <button type="button" className="mt-1 text-peach" onClick={() => void deleteJourney(journey.id).then(() => refresh())}>Delete</button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void download("csv")}>Export CSV</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void download("gpx")}>Export GPX</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => void deleteAllJourneys().then((result) => { setNotice(result.ok ? "All journeys deleted." : result.error); return refresh(); })}>Delete all</button>
      </div>
      {notice && <p role="status" className="mt-2 text-xs text-peach">{notice}</p>}
      <PointFlush tripId={recording === "active" ? tripId : null} />
    </div>
  );
}

const points: { latitude: number; longitude: number; accuracy: number; recordedAt: number }[] = [];

function PointFlush({ tripId }: { tripId: string | null }) {
  useEffect(() => {
    if (!tripId || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition((position) => {
      points.push({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        recordedAt: position.timestamp,
      });
      if (points.length < 8) return;
      const batch = points.splice(0, points.length);
      void appendJourneyPoints(tripId, batch);
    });
    const timer = window.setInterval(() => {
      if (!points.length) return;
      const batch = points.splice(0, points.length);
      void appendJourneyPoints(tripId, batch);
    }, 15_000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
      if (points.length) {
        const batch = points.splice(0, points.length);
        void appendJourneyPoints(tripId, batch);
      }
    };
  }, [tripId]);
  return null;
}
