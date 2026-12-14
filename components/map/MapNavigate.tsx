"use client";

import { useEffect, useRef, useState } from "react";
import { listSavedPlaces, reversePlace } from "@/lib/actions/maps";
import { optionChip, useRouteSession } from "@/components/map/route-session";
import { haversineMeters } from "@/lib/map/measure";
import type { PlaceHit } from "@/lib/map/photon";
import type { TravelMode } from "@/lib/map/valhalla";
import { NEARBY, parseVoiceCommand, type NearbyCategory } from "@/lib/map/voice";
import type { MapTools } from "@/components/map/map-tools";

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function speechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

function formatMeters(meters: number) {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

export function MapNavigate({ tools, onSave }: { tools: MapTools; onSave: (place: PlaceHit) => void }) {
  const session = useRouteSession();
  const {
    query, setQuery, suggestions, history, destination, choose, preference, setPreference,
    avoidTolls, setAvoidTolls, avoidHighways, setAvoidHighways, avoidFerries, setAvoidFerries,
    mode, setMode, stops, addStop, routes, selected, selectRoute, note, routing, start,
    nav: sessionNav, progress: sessionProgress, startNavigation: beginNavigation, pauseNavigation: holdNavigation, stopNavigation: endNavigation,
  } = session;
  const [notice, setNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState("en-IN");
  const [pendingVoice, setPendingVoice] = useState<string | null>(null);
  const places = suggestions;
  const [picking, setPicking] = useState(false);
  const [buildings, setBuildings] = useState(true);
  const [terrain, setTerrain] = useState(true);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const spokenRef = useRef<string>("");

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  function distanceLabel(place: PlaceHit) {
    if (!start) return "Distance appears after a start point is known";
    const meters = haversineMeters([start.longitude, start.latitude], [place.longitude, place.latitude]);
    return `${formatMeters(meters)} ${start.source === "gps" ? "from you" : start.source === "search" ? "from the chosen start" : "from the map center"}`;
  }

  async function picked(longitude: number, latitude: number) {
    setPicking(false);
    tools.setPickHandler(null);
    const result = await reversePlace(latitude, longitude);
    const place: PlaceHit = result.ok
      ? result.place
      : { id: `pin:${latitude.toFixed(5)},${longitude.toFixed(5)}`, name: "Dropped pin", address: "", category: null, latitude, longitude };
    choose(place);
  }

  function speak(text: string, force = false) {
    if (muted || typeof window === "undefined" || !window.speechSynthesis) return;
    if (!force && spokenRef.current === text) return;
    spokenRef.current = text;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    window.speechSynthesis.speak(utterance);
  }

  function startNavigation() {
    beginNavigation();
  }

  function pauseNavigation() {
    holdNavigation();
  }

  function stopNavigation() {
    endNavigation();
  }

  async function runVoice(transcript: string) {
    const intent = parseVoiceCommand(transcript);
    if (intent.type === "unknown") {
      setQuery(intent.text);
      setPendingVoice(intent.text ? `Use “${intent.text}” as a search?` : "No words were recognized.");
      return;
    }
    if (intent.type === "nearby") {
      setPendingVoice(`Search nearby ${NEARBY.find((item) => item.id === intent.category)?.label ?? "places"}?`);
      setQuery(intent.category);
      return;
    }
    if (intent.type === "navigate") {
      setPendingVoice(`Search for ${intent.query}? Navigation will not start until you confirm a result.`);
      setQuery(intent.query);
      return;
    }
    setPendingVoice(intent.type === "home" ? "Look up your saved Home?" : "Look up your saved Work?");
  }

  function listen() {
    const Ctor = speechCtor();
    if (!Ctor) {
      setNotice("This browser has no voice recognition. Type the place instead.");
      return;
    }
    const recognition = new Ctor();
    recognition.lang = language;
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      setListening(false);
      void runVoice(transcript);
    };
    recognition.onerror = () => {
      setListening(false);
      setNotice("Voice recognition failed. Type the place instead.");
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  function searchNearby(category: NearbyCategory) {
    const item = NEARBY.find((entry) => entry.id === category);
    if (!item) return;
    setQuery(item.query);
  }

  const active = routes[selected];
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  return (
    <div className="pointer-events-auto max-h-[46vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#090c10]/92 p-3 text-cream shadow-xl backdrop-blur-xl lg:max-h-[70vh]">
      <div className="flex items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search a place"
          aria-label="Search a place"
          className="h-10 w-full rounded-full bg-white/5 px-3 text-sm outline-none"
        />
        <button type="button" className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-xs" onClick={listen} aria-pressed={listening}>
          {listening ? "Listening" : "Mic"}
        </button>
      </div>
      <label className="mt-2 flex items-center justify-between text-[11px] text-soft">
        Voice language
        <select value={language} onChange={(event) => setLanguage(event.target.value)} className="rounded-full bg-white/10 px-2 py-1 text-cream" aria-label="Voice language">
          <option value="en-IN">English</option>
          <option value="hi-IN">Hindi</option>
        </select>
      </label>
      {pendingVoice && (
        <p className="mt-2 text-xs">
          {pendingVoice}
          {(pendingVoice.includes("Home") || pendingVoice.includes("Work")) && (
            <button
              type="button"
              className="ml-2 font-semibold text-peach"
              onClick={() => {
                const category = pendingVoice.includes("Home") ? "home" : "work";
                void listSavedPlaces().then((result) => {
                  if (!result.ok) {
                    setNotice(result.error);
                    return;
                  }
                  const place = (result.places as { id: string; name: string; address: string; category: string; latitude: number; longitude: number }[]).find((item) => item.category === category);
                  if (!place) {
                    setNotice(`Save a ${category} place first.`);
                    return;
                  }
                  choose({
                    id: place.id,
                    name: place.name,
                    address: place.address,
                    category: place.category,
                    latitude: place.latitude,
                    longitude: place.longitude,
                  });
                });
              }}
            >
              Confirm
            </button>
          )}
          <button type="button" className="ml-2 font-semibold text-peach" onClick={() => setPendingVoice(null)}>Dismiss</button>
        </p>
      )}
      <ul className="mt-2 space-y-1">
        {places.map((place) => (
          <li key={place.id}>
            <button type="button" className="w-full rounded-xl bg-white/5 px-3 py-2 text-left" onClick={() => choose(place)}>
              <span className="block text-sm">{place.name}</span>
              <span className="block text-[11px] text-soft">{place.address || "OpenStreetMap place"}{place.category ? ` · ${place.category}` : ""}</span>
              <span className="block text-[11px] text-soft">{distanceLabel(place)} · {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!places.length && history.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {history.map((place) => (
            <button key={place.id} type="button" className="rounded-full bg-white/10 px-2 py-1 text-[11px]" onClick={() => choose(place)}>{place.name}</button>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-1">
        {NEARBY.slice(0, 6).map((item) => (
          <button key={item.id} type="button" className="rounded-full bg-white/10 px-2 py-1 text-[11px]" onClick={() => void searchNearby(item.id)}>{item.label}</button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1 text-[11px]">
        {(["auto", "bicycle", "pedestrian"] as TravelMode[]).map((item) => (
          <button key={item} type="button" aria-pressed={mode === item} className={optionChip(mode === item)} onClick={() => setMode(item)}>
            {item === "auto" ? "Driving" : item === "bicycle" ? "Two-wheeler" : "Walking"}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-soft">Two-wheeler uses the free OSRM cycling profile. Public OSRM has no live traffic.</p>
      <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
        <button type="button" aria-pressed={preference === "fastest"} className={optionChip(preference === "fastest")} onClick={() => setPreference("fastest")}>Fastest</button>
        <button type="button" aria-pressed={preference === "shortest"} className={optionChip(preference === "shortest")} onClick={() => setPreference("shortest")}>Shortest</button>
        <button type="button" aria-pressed={avoidTolls} className={optionChip(avoidTolls)} onClick={() => setAvoidTolls(!avoidTolls)}>Avoid tolls</button>
        <button type="button" aria-pressed={avoidHighways} className={optionChip(avoidHighways)} onClick={() => setAvoidHighways(!avoidHighways)}>Avoid highways</button>
        <button type="button" aria-pressed={avoidFerries} className={optionChip(avoidFerries)} onClick={() => setAvoidFerries(!avoidFerries)}>Avoid ferries</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => destination && addStop(destination)}>Add stop</button>
        <button type="button" aria-pressed={picking} className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => { setPicking(true); tools.setPickHandler((longitude, latitude) => void picked(longitude, latitude)); }}>Drop pin</button>
        {destination && <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => onSave(destination)}>Save</button>}
      </div>
      {stops.length > 0 && <p className="mt-1 text-[11px] text-soft">Stops: {stops.map((stop) => stop.name).join(" · ")}</p>}
      {routes.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Route comparison">
          {routes.map((route, index) => (
            <li key={`${route.distanceKm}-${index}`}>
              <button type="button" aria-pressed={index === selected} className="w-full rounded-xl bg-white/5 px-3 py-2 text-left text-xs" onClick={() => selectRoute(index)}>
                <span className="font-semibold">{index === 0 ? route.preference === "shortest" ? "Shortest by distance" : "Fastest by time" : "Alternative"}</span>
                <span className="mt-1 block text-soft">{route.distanceKm.toFixed(1)} km · {formatDuration(route.durationSec)} · no live traffic{route.hasToll ? " · toll" : ""}{route.hasHighway ? " · highway" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(note || routing) && <p role="status" className="mt-1 text-[11px] text-soft">{routing ? "Updating the route…" : note}</p>}
      {active && (
        <ol className="mt-2 space-y-1 text-[11px] text-soft">
          {active.steps.slice(0, 5).map((step, index) => (
            <li key={`${step.shapeIndex}-${index}`}>{index + 1}. {step.instruction}</li>
          ))}
        </ol>
      )}
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button type="button" className="rounded-full bg-brand px-3 py-1.5 font-semibold text-ink" onClick={startNavigation}>Start</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={pauseNavigation} disabled={sessionNav !== "running"}>Pause</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={stopNavigation}>Stop</button>
        <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => active?.steps[0] && speak(active.steps[0].instruction, true)} disabled={!canSpeak}>Repeat</button>
        <button type="button" aria-pressed={muted} className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => { setMuted((value) => !value); window.speechSynthesis?.cancel(); }}>{muted ? "Unmute" : "Mute"}</button>
      </div>
      {sessionProgress && <p role="status" className="mt-2 text-xs">{sessionProgress}</p>}
      <p className="mt-1 text-[11px] text-soft">{sessionNav === "running" ? "Following this tab. A browser cannot keep navigating after you leave it." : "Navigation is not following your location."}</p>
      <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
        <button type="button" aria-pressed={buildings} className="rounded-full bg-white/10 px-2 py-1" onClick={() => { const next = !buildings; setBuildings(next); if (!tools.setBuildings(next)) setNotice("This style has no building layer."); }}>Buildings</button>
        <button type="button" aria-pressed={terrain} className="rounded-full bg-white/10 px-2 py-1" onClick={() => { const next = !terrain; setTerrain(next); if (!tools.setTerrain(next)) setNotice("This style has no terrain."); }}>Terrain</button>
        <button type="button" disabled className="rounded-full bg-white/5 px-2 py-1 text-soft" title="No free live-traffic feed is available for Bengaluru">Traffic unavailable</button>
        <button type="button" disabled className="rounded-full bg-white/5 px-2 py-1 text-soft" title="No permitted free satellite style is configured">Satellite unavailable</button>
        <button type="button" className="rounded-full bg-white/10 px-2 py-1" onClick={() => tools.toggleFullscreen()}>Full screen</button>
      </div>
      {(notice || offline) && <p role="status" className="mt-2 text-xs text-peach">{offline ? "No network. Search and routing will retry when you are back online." : notice}</p>}
      {!speechCtor() && <p className="mt-1 text-[10px] text-soft">Voice search is unavailable here. Typing still works.</p>}
      {language === "hi-IN" && <p className="mt-1 text-[10px] text-soft">Spoken turns stay in English. The route engine does not return Hindi instructions.</p>}
    </div>
  );
}
