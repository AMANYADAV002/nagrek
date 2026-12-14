"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { calculateRoute, reversePlace, searchPlaces } from "@/lib/actions/maps";
import { places as curatedPlaces } from "@/lib/mock/places";
import { replaceAbort, whenCurrent } from "@/lib/map/abortable";
import { haversineMeters, routeAnchored } from "@/lib/map/measure";
import type { PlaceHit } from "@/lib/map/photon";
import { preferenceLabel, type RouteOption, type RoutePreference, type TravelMode } from "@/lib/map/valhalla";
import type { MapTools } from "@/components/map/map-tools";

const HISTORY_KEY = "nagrek-place-history";

function locationFailure(code: number): string {
  if (code === 1) return "Location is blocked for this site. Allow it in the browser lock, then press Current location again.";
  if (code === 3) return "Location timed out. Press Current location again. The map will not guess a city.";
  return "This browser could not read a location fix. Press Current location again, or type a start in FROM.";
}

export type StartFix = { latitude: number; longitude: number; source: "gps" | "map" | "search"; label?: string };

type Session = {
  query: string;
  setQuery: (value: string) => void;
  suggestions: PlaceHit[];
  history: PlaceHit[];
  destination: PlaceHit | null;
  partner: boolean;
  choose: (place: PlaceHit) => void;
  swapEnds: () => void;
  preference: RoutePreference;
  setPreference: (value: RoutePreference) => void;
  avoidTolls: boolean;
  setAvoidTolls: (value: boolean) => void;
  avoidHighways: boolean;
  setAvoidHighways: (value: boolean) => void;
  avoidFerries: boolean;
  setAvoidFerries: (value: boolean) => void;
  mode: TravelMode;
  setMode: (value: TravelMode) => void;
  stops: PlaceHit[];
  addStop: (place: PlaceHit) => void;
  routes: RouteOption[];
  selected: number;
  selectRoute: (index: number) => void;
  note: string | null;
  setNote: (value: string | null) => void;
  searchNote: string | null;
  routing: boolean;
  start: StartFix | null;
  refreshGps: () => void;
  recalculateFrom: (origin: { latitude: number; longitude: number }) => Promise<void>;
  originQuery: string;
  setOriginQuery: (value: string) => void;
  originSuggestions: PlaceHit[];
  chooseOrigin: (place: PlaceHit) => void;
  useCurrentLocation: () => void;
  nav: "idle" | "running" | "paused";
  progress: string | null;
  startNavigation: () => void;
  pauseNavigation: () => void;
  stopNavigation: () => void;
  recenter: () => void;
};

const RouteContext = createContext<Session | null>(null);

function readHistory(): PlaceHit[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as PlaceHit[];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function remember(place: PlaceHit) {
  const next = [place, ...readHistory().filter((item) => item.id !== place.id)].slice(0, 6);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function RouteSession({ tools, onMode, children }: { tools: MapTools; onMode?: (mode: TravelMode) => void; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceHit[]>([]);
  const [history, setHistory] = useState<PlaceHit[]>(() => (typeof window === "undefined" ? [] : readHistory()));
  const [destination, setDestination] = useState<PlaceHit | null>(null);
  const [partner, setPartner] = useState(false);
  const [stops, setStops] = useState<PlaceHit[]>([]);
  const [preference, setPreference] = useState<RoutePreference>("fastest");
  const [avoidTolls, setAvoidTolls] = useState(false);
  const [avoidHighways, setAvoidHighways] = useState(false);
  const [avoidFerries, setAvoidFerries] = useState(false);
  const [mode, setModeState] = useState<TravelMode>("auto");
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selected, setSelected] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [routing, setRouting] = useState(false);
  const [start, setStart] = useState<StartFix | null>(null);
  const [originQuery, setOriginQueryState] = useState("");
  const [originSuggestions, setOriginSuggestions] = useState<PlaceHit[]>([]);
  const [nav, setNav] = useState<"idle" | "running" | "paused">("idle");
  const [progress, setProgress] = useState<string | null>(null);
  const skipSearch = useRef(false);
  const originSkip = useRef(false);
  const requestId = useRef(0);
  const routeAbort = useRef<AbortController | null>(null);
  const toolsRef = useRef(tools);
  const watchRef = useRef<number | null>(null);
  const following = useRef(false);
  const spokenRef = useRef("");
  const hereRef = useRef<StartFix | null>(null);
  const chooseRef = useRef<(place: PlaceHit) => void>(() => {});
  const liveRef = useRef({ routes, selected, destination, start, preference, mode, stops, avoidTolls, avoidHighways, avoidFerries });
  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);
  useEffect(() => {
    liveRef.current = { routes, selected, destination, start, preference, mode, stops, avoidTolls, avoidHighways, avoidFerries };
  }, [routes, selected, destination, start, preference, mode, stops, avoidTolls, avoidHighways, avoidFerries]);
  useEffect(() => () => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    routeAbort.current?.abort();
  }, []);

  function updateQuery(value: string) {
    setQuery(value);
    if (value.trim().length < 3) {
      setSuggestions([]);
      setSearchNote(null);
    }
  }

  function setMode(value: TravelMode) {
    setModeState(value);
    onMode?.(value);
  }

  const awaitingGps = useRef(false);

  function refreshGps() {
    stopWatch();
    if (!navigator.geolocation) {
      setNote("This browser has no location. Type a start in FROM.");
      return;
    }
    awaitingGps.current = true;
    setNote("Reading your location…");
    toolsRef.current.lockFollow();
    toolsRef.current.beginLiveLocation();
  }

  useEffect(() => {
    return tools.addLiveListener((event) => {
      if (!awaitingGps.current) return;
      if (!event.ok) {
        if (event.code === 3) return;
        awaitingGps.current = false;
        setNote(locationFailure(event.code));
        return;
      }
      awaitingGps.current = false;
      const fix = event.sample;
      setStart({ latitude: fix.latitude, longitude: fix.longitude, source: "gps", label: "Your current location" });
      originSkip.current = true;
      setOriginQueryState("Your current location");
      const accuracy = Math.round(fix.accuracy);
      setNote(accuracy > 80 ? `You are here, within about ${accuracy} m. GPS is coarse.` : `You are here, within about ${accuracy} m.`);
    });
  }, [tools]);

  useEffect(() => {
    if (skipSearch.current) {
      skipSearch.current = false;
      return;
    }
    const text = query.trim();
    if (text.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const [longitude, latitude] = toolsRef.current.getCenter();
      void whenCurrent(controller.signal, searchPlaces(text, { latitude, longitude })).then((result) => {
        if (!result) return;
        if (!result.ok) {
          setSuggestions([]);
          setSearchNote(result.error);
          return;
        }
        setSuggestions(result.places);
        setSearchNote(result.places.length ? null : "No matching place. Try a city, landmark, or address.");
      });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    if (originSkip.current) {
      originSkip.current = false;
      return;
    }
    const text = originQuery.trim();
    if (text.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const [longitude, latitude] = toolsRef.current.getCenter();
      void whenCurrent(controller.signal, searchPlaces(text, { latitude, longitude })).then((result) => {
        if (!result) return;
        if (!result.ok) {
          setOriginSuggestions([]);
          setSearchNote(result.error);
          return;
        }
        setOriginSuggestions(result.places);
        setSearchNote(result.places.length ? null : "No matching start. Try a city, landmark, or address.");
      });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [originQuery]);

  useEffect(() => {
    if (!destination || !start) return;
    const id = ++requestId.current;
    const controller = replaceAbort(routeAbort.current);
    routeAbort.current = controller;
    const timer = window.setTimeout(() => {
      const meters = haversineMeters([start.longitude, start.latitude], [destination.longitude, destination.latitude]);
      if (meters < 40) {
        if (id !== requestId.current || controller.signal.aborted) return;
        setRoutes([]);
        setRouting(false);
        toolsRef.current.clearRoutes();
        setNote("That place is already at the start. Choose a different destination.");
        return;
      }
      setRouting(true);
      const points = [
        { latitude: start.latitude, longitude: start.longitude },
        ...stops.map((stop) => ({ latitude: stop.latitude, longitude: stop.longitude })),
        { latitude: destination.latitude, longitude: destination.longitude },
      ];
      void whenCurrent(controller.signal, calculateRoute({ points, mode, preference, avoidTolls, avoidHighways, avoidFerries })).then((result) => {
        if (!result || id !== requestId.current) return;
        setRouting(false);
        if (!result.ok) {
          setNote(result.error);
          return;
        }
        if (start.source !== "gps") stopWatch();
        const line = result.routes[0]?.geometry ?? [];
        if (!routeAnchored(line, [start.longitude, start.latitude], [destination.longitude, destination.latitude])) {
          setRoutes([]);
          toolsRef.current.clearRoutes();
          toolsRef.current.setUserLocation([start.longitude, start.latitude]);
          setNote("That route left the FROM and TO you chose, so it was not drawn. The marker stays on FROM.");
          return;
        }
        setRoutes(result.routes);
        setSelected(0);
        toolsRef.current.setUserLocation([start.longitude, start.latitude]);
        toolsRef.current.showRoutes(result.routes.map((route, index) => ({ geometry: route.geometry, selected: index === 0 })), { fit: !following.current });
        const from = start.source === "gps" ? "From your location." : start.source === "search" ? `From ${start.label ?? "the chosen place"}.` : "From the map center.";
        setNote(`${preferenceLabel(preference)}. ${result.routes[0].distanceKm.toFixed(1)} km · ${Math.max(1, Math.round(result.routes[0].durationSec / 60))} min. ${from} No live traffic.`);
      });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [destination, start, stops, mode, preference, avoidTolls, avoidHighways, avoidFerries]);

  function chooseOrigin(place: PlaceHit) {
    stopWatch();
    originSkip.current = true;
    setOriginQueryState(place.name);
    setOriginSuggestions([]);
    setStart({ latitude: place.latitude, longitude: place.longitude, source: "search", label: place.name });
    toolsRef.current.setUserLocation([place.longitude, place.latitude]);
  }

  function useCurrentLocation() {
    setOriginQueryState("");
    setOriginSuggestions([]);
    refreshGps();
  }

  function stopWatch() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    following.current = false;
  }

  function startNavigation() {
    const live = liveRef.current;
    const route = live.routes[live.selected];
    const origin = live.start;
    if (!route || !live.destination || !origin) {
      setNote("Calculate a route before starting navigation.");
      return;
    }
    stopWatch();
    following.current = true;
    setNav("running");
    spokenRef.current = "";
    toolsRef.current.lockFollow();
    toolsRef.current.setNavigationFollow(true);
    toolsRef.current.beginLiveLocation();
    toolsRef.current.setUserLocation([origin.longitude, origin.latitude], null, true);
    setNote("Journey started. The arrow follows your location. Simulate Trip plays the route from your desk.");
  }

  function pauseNavigation() {
    stopWatch();
    toolsRef.current.setNavigationFollow(false);
    setNav("paused");
    window.speechSynthesis?.cancel();
    setNote("Navigation is paused. Your position is not being followed.");
  }

  function stopNavigation() {
    stopWatch();
    toolsRef.current.setNavigationFollow(false);
    toolsRef.current.holdLive(false);
    setNav("idle");
    setProgress(null);
    window.speechSynthesis?.cancel();
    spokenRef.current = "";
  }

  function recenter() {
    const here = hereRef.current;
    if (!here) {
      refreshGps();
      return;
    }
    following.current = true;
    toolsRef.current.setUserLocation([here.longitude, here.latitude], null, true);
  }

  function swapEnds() {
    if (!destination) return;
    const previous = start;
    setStart({ latitude: destination.latitude, longitude: destination.longitude, source: "search", label: destination.name });
    originSkip.current = true;
    setOriginQueryState(destination.name);
    toolsRef.current.setUserLocation([destination.longitude, destination.latitude]);
    if (!previous) return;
    const place: PlaceHit = {
      id: `swapped:${previous.latitude.toFixed(5)},${previous.longitude.toFixed(5)}`,
      name: previous.label || (previous.source === "gps" ? "Your current location" : "Chosen start"),
      address: "",
      category: null,
      latitude: previous.latitude,
      longitude: previous.longitude,
    };
    skipSearch.current = true;
    updateQuery(place.name);
    setDestination(place);
    toolsRef.current.setDestination([place.longitude, place.latitude], place.name);
  }

  function choose(place: PlaceHit) {
    skipSearch.current = true;
    updateQuery(place.name);
    setSuggestions([]);
    setPartner(place.id.startsWith("partner:") || curatedPlaces.some((item) => item.sponsored && item.name.toLowerCase() === place.name.toLowerCase()));
    setDestination(place);
    setHistory(remember(place));
    toolsRef.current.setDestination([place.longitude, place.latitude], place.name);
    if (!start) toolsRef.current.flyTo([place.longitude, place.latitude], 14.2);
  }

  chooseRef.current = choose;

  useEffect(() => {
    tools.setDestinationGesture((longitude, latitude) => {
      void reversePlace(latitude, longitude).then((result) => {
        const found = result.ok ? result.place : null;
        chooseRef.current(found ?? {
          id: `pin:${latitude.toFixed(5)},${longitude.toFixed(5)}`,
          name: "Dropped pin",
          address: "",
          category: null,
          latitude,
          longitude,
        });
      });
    });
    tools.setPlaceGesture((hit) => {
      chooseRef.current({
        id: `${hit.partner ? "partner" : "blip"}:${hit.latitude.toFixed(5)},${hit.longitude.toFixed(5)}`,
        name: hit.name,
        address: "",
        category: hit.partner ? "restaurant" : null,
        latitude: hit.latitude,
        longitude: hit.longitude,
      });
    });
    return () => {
      tools.setDestinationGesture(null);
      tools.setPlaceGesture(null);
    };
  }, [tools]);

  function selectRoute(index: number) {
    setSelected(index);
    toolsRef.current.showRoutes(routes.map((route, routeIndex) => ({ geometry: route.geometry, selected: routeIndex === index })));
  }

  async function recalculateFrom(origin: { latitude: number; longitude: number }) {
    if (!destination) return;
    const id = ++requestId.current;
    const controller = replaceAbort(routeAbort.current);
    routeAbort.current = controller;
    setRouting(true);
    const result = await whenCurrent(controller.signal, calculateRoute({
      points: [
        origin,
        ...stops.map((stop) => ({ latitude: stop.latitude, longitude: stop.longitude })),
        { latitude: destination.latitude, longitude: destination.longitude },
      ],
      mode,
      preference,
      avoidTolls,
      avoidHighways,
      avoidFerries,
    }));
    if (!result || id !== requestId.current) return;
    setRouting(false);
    if (!result.ok) {
      setNote(result.error);
      return;
    }
    setRoutes(result.routes);
    setSelected(0);
    toolsRef.current.showRoutes(result.routes.map((route, index) => ({ geometry: route.geometry, selected: index === 0 })), { fit: false });
    setNote(`Recalculated ${preferenceLabel(preference).toLowerCase()} from this position. No live traffic.`);
  }

  const value: Session = {
    query,
    setQuery: updateQuery,
    suggestions,
    history,
    destination,
    partner,
    choose,
    swapEnds,
    preference,
    setPreference,
    avoidTolls,
    setAvoidTolls,
    avoidHighways,
    setAvoidHighways,
    avoidFerries,
    setAvoidFerries,
    mode,
    setMode,
    stops,
    addStop(place) {
      setStops((items) => (items.length >= 3 || items.some((item) => item.id === place.id) ? items : [...items, place]));
    },
    routes,
    selected,
    selectRoute,
    note,
    setNote,
    searchNote,
    routing,
    start,
    refreshGps,
    recalculateFrom,
    originQuery,
    setOriginQuery(value: string) {
      setOriginQueryState(value);
      if (value.trim().length < 3) setOriginSuggestions([]);
    },
    originSuggestions,
    chooseOrigin,
    useCurrentLocation,
    nav,
    progress,
    startNavigation,
    pauseNavigation,
    stopNavigation,
    recenter,
  };

  return <RouteContext.Provider value={value}>{children}</RouteContext.Provider>;
}

export function useRouteSession() {
  const session = useContext(RouteContext);
  if (!session) throw new Error("Route controls are outside the map session.");
  return session;
}

export function optionChip(active: boolean) {
  return active
    ? "rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-ink shadow-sm"
    : "rounded-full border border-white/15 bg-[#12161c] px-3 py-1.5 text-xs text-cream hover:border-peach/60";
}
