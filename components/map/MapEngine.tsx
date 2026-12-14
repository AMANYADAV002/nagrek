"use client";

import { memo, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapHud } from "@/components/map/MapHud";
import type { LiveEvent, MapTools } from "@/components/map/map-tools";
import { observeMapResize, prepareMapWorker, webgl2Available } from "@/lib/map/engine";
import { syncLocationLayer } from "@/lib/map/location-layer";
import { angleDelta, compassHeading, createTrackState, normalizeHeading, pushDevice, pushFix, yawFromQuaternion, type LiveSample } from "@/lib/map/live-position";
import { applyGtaStyle } from "@/lib/map/gtaStyleEngine";
import { setBuildingLayer, setTerrainLayer } from "@/lib/map/maptoolkit";
import { haversineMeters, type LngLat } from "@/lib/map/measure";
import { registerPmtiles } from "@/lib/map/pmtiles-protocol";
import {
  loadBasemapStyle,
  mapProviderChain,
  nextUntriedProvider,
  OPENFREEMAP_MAX_ZOOM,
  rewriteBasemapStyle,
  type Camera,
  type MapProvider,
  type MapProviderId,
} from "@/lib/map/providers";
const START: Camera = { center: [77.5946, 12.9716], zoom: 15.4, bearing: -24, pitch: 60 };

const MapCanvas = memo(function MapCanvas({ canvasRef }: { canvasRef: RefObject<HTMLDivElement | null> }) {
  return <div ref={canvasRef} className="map-stage absolute inset-0" />;
});

type Mode = "2d" | "3d";
type Phase = "loading" | "ready" | "error";

function readCamera(map: MapLibreMap): Camera {
  const center = map.getCenter();
  return { center: [center.lng, center.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}

async function styleFor(provider: MapProvider): Promise<StyleSpecification> {
  if (provider.id === "pmtiles") {
    const maplibregl = await import("maplibre-gl");
    await registerPmtiles(maplibregl);
  }
  return rewriteBasemapStyle(await loadBasemapStyle(), provider) as StyleSpecification;
}

async function loadStyle(provider: MapProvider): Promise<string | StyleSpecification> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await styleFor(provider);
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw last;
}

/**
 * One MapLibre instance for the tactical map. A self-hosted PMTiles archive is
 * used when configured. Otherwise OpenFreeMap serves the vector tiles.
 */
export function MapEngine({
  initialPin,
  variant = "page",
  onReady,
}: {
  initialPin?: { latitude: number; longitude: number; name?: string } | null;
  variant?: "page" | "embedded";
  onReady?: (tools: MapTools) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const destRef = useRef<import("maplibre-gl").Marker | null>(null);
  const pickRef = useRef<((longitude: number, latitude: number) => void) | null>(null);
  const destGestureRef = useRef<((longitude: number, latitude: number) => void) | null>(null);
  const placeGestureRef = useRef<((place: { longitude: number; latitude: number; name: string; partner: boolean }) => void) | null>(null);
  const followListenerRef = useRef<((locked: boolean) => void) | null>(null);
  const followLockRef = useRef(true);
  const suppressClickRef = useRef(false);
  const liveStopRef = useRef<(() => void) | null>(null);
  const trackRef = useRef(createTrackState());
  const trackingRef = useRef(false);
  const holdLiveRef = useRef(false);
  const navFollowRef = useRef(false);
  const deviceHeadingRef = useRef<number | null>(null);
  const lastSpeedRef = useRef<number | null>(null);
  const lastSampleRef = useRef<LiveSample | null>(null);
  const liveListenersRef = useRef(new Set<(event: LiveEvent) => void>());
  const lastCameraRef = useRef({ at: 0, point: START.center, bearing: START.bearing });
  const absoluteAtRef = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  const cameraRef = useRef<Camera>(START);
  const askedLocation = useRef(false);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  const [mode, setMode] = useState<Mode>("3d");
  const [satellite, setSatellite] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [providerLabel, setProviderLabel] = useState("OpenFreeMap");
  const [fault, setFault] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let stopResize = () => {};
    let sizeWatcher: ResizeObserver | null = null;
    let timer = 0;
    let moveAbort: AbortController | null = null;
    const used: MapProviderId[] = [];
    const chain = mapProviderChain({
      pmtilesUrl: process.env.NEXT_PUBLIC_MAP_PMTILES_URL,
      customStyleUrl: process.env.NEXT_PUBLIC_MAP_STYLE_URL,
    }).filter((item) => item.id === "pmtiles" || item.id === "openfreemap");

    const waitForSize = () =>
      new Promise<void>((resolve) => {
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          resolve();
          return;
        }
        sizeWatcher = new ResizeObserver(() => {
          if (container.clientWidth > 0 && container.clientHeight > 0) {
            sizeWatcher?.disconnect();
            resolve();
          }
        });
        sizeWatcher.observe(container);
      });

    const paint = (map: MapLibreMap) => {
      try {
        applyGtaStyle(map);
      } catch {
        // The base roads stay visible when the tactical paint cannot be applied.
      }
    };

    void (async () => {
      await waitForSize();
      if (cancelled) return;
      if (!webgl2Available()) {
        setFault("This browser cannot draw the map because WebGL is unavailable.");
        setPhase("error");
        return;
      }
      const maplibregl = await import("maplibre-gl");
      if (cancelled) return;
      try {
        await prepareMapWorker(maplibregl);
      } catch (error) {
        if (!cancelled) {
          setFault(error instanceof Error ? error.message : "The map worker could not start.");
          setPhase("error");
        }
        return;
      }

      let provider = nextUntriedProvider(chain, used);
      let map: MapLibreMap | null = null;
      let lastError = "The map could not be loaded.";
      while (provider && !map && !cancelled) {
        used.push(provider.id);
        setProviderLabel(provider.label);
        try {
          const style = await loadStyle(provider);
          if (cancelled) return;
          map = new maplibregl.Map({
            container,
            style,
            center: cameraRef.current.center,
            zoom: cameraRef.current.zoom,
            pitch: cameraRef.current.pitch,
            bearing: cameraRef.current.bearing,
            minZoom: 1,
            maxZoom: OPENFREEMAP_MAX_ZOOM + 4,
            maxPitch: 70,
            fadeDuration: 0,
            refreshExpiredTiles: false,
            cancelPendingTileRequestsWhileZooming: true,
            maxTileCacheSize: 1000,
            maxTileCacheZoomLevels: 8,
            attributionControl: { compact: provider.id !== "maptoolkit" },
            canvasContextAttributes: { antialias: false, failIfMajorPerformanceCaveat: false },
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          });
        } catch (error) {
          if (cancelled) return;
          lastError = error instanceof Error ? error.message : lastError;
          provider = nextUntriedProvider(chain, used);
        }
      }
      if (!map) {
        if (!cancelled) {
          setFault(lastError === "Failed to fetch" ? "The map tiles could not be loaded. Reload this page." : lastError);
          setPhase("error");
        }
        return;
      }
      mapRef.current = map;
      if (cancelled) {
        map.remove();
        if (mapRef.current === map) mapRef.current = null;
        return;
      }

      let sawTile = false;
      let switching = false;

      const clearTimer = () => {
        if (timer) window.clearTimeout(timer);
        timer = 0;
      };
      const armTimer = () => {
        clearTimer();
        timer = window.setTimeout(() => {
          if (!sawTile) void handoff("The map tiles did not arrive. Check the connection and try again.");
        }, 20_000);
      };

      const handoff = async (reason: string) => {
        if (switching || cancelled || sawTile || mapRef.current !== map) return;
        const upcoming = nextUntriedProvider(chain, used);
        if (!upcoming) {
          setFault(reason === "Failed to fetch" ? "The map tiles could not be loaded. Reload this page." : reason);
          setPhase("error");
          return;
        }
        switching = true;
        clearTimer();
        used.push(upcoming.id);
        sawTile = false;
        cameraRef.current = readCamera(map);
        setProviderLabel(upcoming.label);
        setNotice(`Showing ${upcoming.label}.`);
        setPhase("loading");
        try {
          const style = await loadStyle(upcoming);
          if (cancelled || mapRef.current !== map) return;
          map.once("style.load", () => {
            if (cancelled || mapRef.current !== map) return;
            paint(map);
            map.resize();
          });
          map.setStyle(style, { diff: false });
          armTimer();
        } catch (error) {
          switching = false;
          await handoff(error instanceof Error ? error.message : reason);
          return;
        }
        switching = false;
      };

      const applyPaint = () => {
        if (cancelled || mapRef.current !== map) return;
        paint(map);
        map.resize();
      };
      if (map.isStyleLoaded()) applyPaint();
      else map.once("style.load", applyPaint);
      const rememberCamera = () => {
        moveAbort?.abort();
        const controller = new AbortController();
        moveAbort = controller;
        const timeout = window.setTimeout(() => {
          if (controller.signal.aborted || mapRef.current !== map) return;
          cameraRef.current = readCamera(map);
        }, 300);
        controller.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });
      };
      map.on("moveend", rememberCamera);
      map.on("zoomend", rememberCamera);
      let hold: number | null = null;
      const clearHold = () => {
        if (hold !== null) window.clearTimeout(hold);
        hold = null;
      };
      map.on("mousedown", (event) => {
        if (event.originalEvent.button !== 0) return;
        const lng = event.lngLat.lng;
        const lat = event.lngLat.lat;
        clearHold();
        hold = window.setTimeout(() => {
          hold = null;
          suppressClickRef.current = true;
          destGestureRef.current?.(lng, lat);
        }, 500);
      });
      map.on("mouseup", clearHold);
      map.on("movestart", clearHold);
      map.on("contextmenu", (event) => {
        event.originalEvent.preventDefault();
        destGestureRef.current?.(event.lngLat.lng, event.lngLat.lat);
      });
      map.on("dragstart", () => {
        if (!followLockRef.current) return;
        followLockRef.current = false;
        followListenerRef.current?.(false);
      });
      map.on("click", (event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if (map.getLayer("nagrek-places")) {
          const hits = map.queryRenderedFeatures(event.point, { layers: ["nagrek-places"] });
          const hit = hits[0];
          if (hit?.geometry.type === "Point") {
            const [lng, lat] = hit.geometry.coordinates;
            placeGestureRef.current?.({
              longitude: lng,
              latitude: lat,
              name: String(hit.properties?.name ?? "Place"),
              partner: hit.properties?.partner === true || hit.properties?.partner === "true",
            });
            return;
          }
        }
        pickRef.current?.(event.lngLat.lng, event.lngLat.lat);
      });
      const markReady = () => {
        if (sawTile || cancelled) return;
        sawTile = true;
        clearTimer();
        setFault(null);
        setPhase("ready");
        container.dataset.mapReady = "1";
      };
      map.on("sourcedata", (event) => {
        const detail = event as { tile?: unknown };
        if (detail.tile) markReady();
      });
      map.on("idle", () => {
        if (map.areTilesLoaded()) markReady();
      });
      map.on("error", (event) => {
        const detail = event as unknown as { error?: Error; sourceId?: string };
        const message = detail.error?.message ?? "";
        // Missing icons, fonts, and a single tile must not replace the basemap.
        // Four of those used to fire before the first street tile and the overlay
        // then showed the browser's "Failed to fetch".
        if (/glyph|sprite|image|ajaxerror|not found|failed to fetch/i.test(message)) return;
        if (detail.sourceId) return;
        if (!sawTile && /style|pmtiles|tilejson/i.test(message)) {
          void handoff(message || "The map style could not be loaded.");
        }
      });
      armTimer();
      stopResize = observeMapResize(container, () => {
        if (mapRef.current === map) map.resize();
      });
    })().catch((error: unknown) => {
      if (cancelled) return;
      setFault(error instanceof Error ? error.message : "The map could not start.");
      setPhase("error");
    });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      moveAbort?.abort();
      sizeWatcher?.disconnect();
      stopResize();
      markerRef.current?.remove();
      markerRef.current = null;
      const map = mapRef.current;
      mapRef.current = null;
      map?.remove();
    };
  }, []);

  const tools = useMemo<MapTools>(() => {
    async function placeDot(center: LngLat, kind: "user" | "dest", title?: string, heading?: number | null, follow?: boolean) {
      const map = mapRef.current;
      if (!map) return;
      const maplibregl = await import("maplibre-gl");
      if (mapRef.current !== map) return;
      const holder = kind === "user" ? markerRef : destRef;
      const shape = kind === "user" && follow ? "puck" : kind;
      const current = holder.current;
      const node = current?.getElement();
      if (current && node?.dataset.shape === shape) {
        current.setLngLat(center);
        const screen = screenRotation(heading);
        if (screen != null) current.setRotation(screen);
        const arrow = node.querySelector("[data-arrow]");
        if (arrow) arrow.setAttribute("opacity", screen == null ? "0" : "1");
        return;
      }
      holder.current?.remove();
      const el = document.createElement("div");
      el.dataset.shape = shape;
      el.setAttribute("aria-hidden", "true");
      if (kind === "user" && follow) {
        const visible = typeof heading === "number" && heading >= 0 ? "1" : "0";
        el.innerHTML = `<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><path data-arrow opacity="${visible}" d="M18 2 L25 16 L18 13 L11 16 Z" fill="#1a73e8" stroke="#ffffff" stroke-width="1.2"/><circle cx="18" cy="21" r="6.5" fill="#1a73e8" stroke="#ffffff" stroke-width="2"/></svg>`;
        el.style.cssText = "width:36px;height:36px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45));";
      } else if (kind === "user") {
        el.style.cssText = "width:16px;height:16px;border-radius:999px;background:#16a34a;border:2px solid #fff;box-shadow:0 0 0 6px rgba(22,163,74,.35);";
      } else {
        el.style.cssText = "width:16px;height:16px;border-radius:999px;background:#e11d48;border:2px solid #fff;box-shadow:0 0 0 6px rgba(225,29,72,.35);";
      }
      const marker = new maplibregl.Marker({
        element: el,
        rotationAlignment: kind === "user" && follow ? "viewport" : "map",
        pitchAlignment: kind === "user" && follow ? "viewport" : "map",
      }).setLngLat(center);
      const screen = kind === "user" && follow ? screenRotation(heading ?? null) : (typeof heading === "number" && heading >= 0 ? heading : null);
      if (screen != null) marker.setRotation(screen);
      if (title) {
        const label = document.createElement("div");
        label.textContent = title;
        marker.setPopup(new maplibregl.Popup({ offset: 16, closeButton: false }).setDOMContent(label));
      }
      marker.addTo(map);
      holder.current = marker;
    }

    function frameCamera(center: LngLat, bearing: number | null, navigating: boolean) {
      const map = mapRef.current;
      if (!map || !followLockRef.current) return;
      const now = Date.now();
      const last = lastCameraRef.current;
      const moved = last.at === 0 ? 999 : haversineMeters(last.point, center);
      const turn = bearing == null ? 0 : Math.abs(angleDelta(last.bearing, bearing));
      if (now - last.at < 280 && moved < 3 && turn < 3) return;
      lastCameraRef.current = { at: now, point: center, bearing: bearing ?? map.getBearing() };
      if (navigating) {
        map.easeTo({
          center,
          bearing: bearing ?? map.getBearing(),
          pitch: 55,
          zoom: Math.max(map.getZoom(), 17),
          padding: { top: 180, bottom: 28, left: 24, right: 24 },
          duration: 650,
          essential: true,
        });
        return;
      }
      map.easeTo({ center, duration: 600, essential: true });
    }

    function paintSample(sample: LiveSample) {
      const center: LngLat = [sample.longitude, sample.latitude];
      void placeDot(center, "user", undefined, sample.arrow, true);
      const map = mapRef.current;
      if (map) syncLocationLayer(map, center, sample.accuracy, sample.arrow);
      frameCamera(center, navFollowRef.current ? sample.mapBearing : null, navFollowRef.current);
    }

    let arrowFrame = 0;
    let pendingArrow: number | null = null;
    function queueArrow(arrow: number | null) {
      pendingArrow = arrow;
      if (arrowFrame || holdLiveRef.current) return;
      arrowFrame = window.requestAnimationFrame(() => {
        arrowFrame = 0;
        const sample = lastSampleRef.current;
        const map = mapRef.current;
        const next = pendingArrow;
        if (!sample || !map || holdLiveRef.current) return;
        const center: LngLat = [sample.longitude, sample.latitude];
        const marker = markerRef.current;
        const node = marker?.getElement();
        if (marker && node?.dataset.shape === "puck") {
          const screen = screenRotation(next);
          if (screen != null) marker.setRotation(screen);
          node.querySelector("[data-arrow]")?.setAttribute("opacity", screen == null ? "0" : "1");
          syncLocationLayer(map, center, sample.accuracy, next);
          return;
        }
        void placeDot(center, "user", undefined, next, true);
        syncLocationLayer(map, center, sample.accuracy, next);
      });
    }

    function screenRotation(heading: number | null | undefined): number | null {
      if (typeof heading !== "number" || !Number.isFinite(heading) || heading < 0) return null;
      return normalizeHeading(heading - (mapRef.current?.getBearing() ?? 0));
    }

    function emitLive(event: LiveEvent) {
      for (const listener of liveListenersRef.current) listener(event);
    }

    function applyDevice(heading: number) {
      deviceHeadingRef.current = heading;
      const turned = pushDevice(trackRef.current, heading);
      trackRef.current = turned.state;
      queueArrow(turned.arrow);
    }

    return {
      flyTo(center, zoom = 15.4) {
        const map = mapRef.current;
        map?.flyTo({ center, zoom, pitch: map.getPitch(), bearing: map.getBearing(), speed: 1.2, essential: true });
      },
      setUserLocation(center, heading, follow) {
        if (trackingRef.current && !holdLiveRef.current && !follow && lastSampleRef.current) return;
        void placeDot(center, "user", undefined, heading, Boolean(follow));
        const map = mapRef.current;
        if (holdLiveRef.current && map) syncLocationLayer(map, center, null, typeof heading === "number" && heading >= 0 ? heading : null);
        if (!follow || !followLockRef.current) return;
        frameCamera(center, navFollowRef.current && typeof heading === "number" && heading >= 0 ? heading : null, navFollowRef.current);
      },
      setDestination(center, title) {
        void placeDot(center, "dest", title);
      },
      showRoutes(routes, options) {
        const map = mapRef.current;
        if (!map || !map.isStyleLoaded()) return;
        const data = {
          type: "FeatureCollection" as const,
          features: routes.map((route) => ({
            type: "Feature" as const,
            properties: { selected: route.selected },
            geometry: { type: "LineString" as const, coordinates: route.geometry },
          })),
        };
        const existing = map.getSource("nagrek-routes");
        if (existing?.type === "geojson") (existing as GeoJSONSource).setData(data);
        else {
          map.addSource("nagrek-routes", { type: "geojson", data });
          map.addLayer({
            id: "nagrek-route-casing",
            type: "line",
            source: "nagrek-routes",
            paint: { "line-color": "#6d28d9", "line-width": 14, "line-opacity": 0.55 },
          });
          map.addLayer({
            id: "nagrek-route-alt",
            type: "line",
            source: "nagrek-routes",
            filter: ["!=", ["get", "selected"], true],
            paint: { "line-color": "#8b93a7", "line-width": 5, "line-opacity": 0.9 },
          });
          map.addLayer({
            id: "nagrek-route-selected",
            type: "line",
            source: "nagrek-routes",
            filter: ["==", ["get", "selected"], true],
            paint: { "line-color": "#67e8f9", "line-width": 8, "line-opacity": 1 },
          });
        }
        if (map.getLayer("nagrek-route-alt")) {
          map.setPaintProperty("nagrek-route-alt", "line-color", "#8b93a7");
          map.setPaintProperty("nagrek-route-alt", "line-width", 5);
        }
        if (map.getLayer("nagrek-route-selected")) {
          map.setPaintProperty("nagrek-route-selected", "line-color", "#67e8f9");
          map.setPaintProperty("nagrek-route-selected", "line-width", 8);
          map.setPaintProperty("nagrek-route-casing", "line-color", "#6d28d9");
          map.setPaintProperty("nagrek-route-casing", "line-width", 14);
        }
        if (options?.fit === false) return;
        const chosen = routes.find((route) => route.selected) ?? routes[0];
        if (!chosen?.geometry.length) return;
        let minLng = 180;
        let minLat = 90;
        let maxLng = -180;
        let maxLat = -90;
        for (const [lng, lat] of chosen.geometry) {
          minLng = Math.min(minLng, lng);
          maxLng = Math.max(maxLng, lng);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        }
        map.fitBounds?.([[minLng, minLat], [maxLng, maxLat]], { padding: 72, duration: 700, pitch: map.getPitch() });
      },
      showPlaces(places) {
        const map = mapRef.current;
        if (!map?.isStyleLoaded()) return;
        const data = {
          type: "FeatureCollection" as const,
          features: places.map((place) => ({
            type: "Feature" as const,
            properties: { name: place.name, partner: place.partner === true },
            geometry: { type: "Point" as const, coordinates: [place.longitude, place.latitude] },
          })),
        };
        const existing = map.getSource("nagrek-places");
        if (existing?.type === "geojson") (existing as GeoJSONSource).setData(data);
        else {
          map.addSource("nagrek-places", { type: "geojson", data });
          map.addLayer({
            id: "nagrek-places",
            type: "circle",
            source: "nagrek-places",
            paint: { "circle-radius": 6, "circle-color": "#f0b429", "circle-stroke-width": 2, "circle-stroke-color": "#1b0d14" },
          });
        }
      },
      clearRoutes() {
        const source = mapRef.current?.getSource("nagrek-routes");
        if (source?.type === "geojson") (source as GeoJSONSource).setData({ type: "FeatureCollection", features: [] });
      },
      getCenter() {
        const center = mapRef.current?.getCenter();
        return center ? [center.lng, center.lat] : START.center;
      },
      setPickHandler(handler) {
        pickRef.current = handler;
      },
      setDestinationGesture(handler) {
        destGestureRef.current = handler;
      },
      setPlaceGesture(handler) {
        placeGestureRef.current = handler;
      },
      setFollowListener(handler) {
        followListenerRef.current = handler;
      },
      lockFollow() {
        followLockRef.current = true;
        followListenerRef.current?.(true);
        const sample = lastSampleRef.current;
        if (sample) paintSample(sample);
      },
      beginLiveLocation() {
        followLockRef.current = true;
        followListenerRef.current?.(true);
        if (trackingRef.current) {
          if (lastSampleRef.current) {
            paintSample(lastSampleRef.current);
            emitLive({ ok: true, sample: lastSampleRef.current });
          }
          return;
        }
        if (!navigator.geolocation) {
          emitLive({ ok: false, code: 0, message: "This browser has no location." });
          setNotice("This browser has no location.");
          return;
        }
        trackingRef.current = true;
        const attachCompass = () => {
          const read = (event: DeviceOrientationEvent, absolute: boolean) => {
            if (Date.now() - absoluteAtRef.current < 200 && !absolute) return;
            const heading = compassHeading({
              alpha: event.alpha,
              absolute,
              webkitCompassHeading: (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading,
            });
            if (heading == null) return;
            if (absolute || typeof (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading === "number") {
              absoluteAtRef.current = Date.now();
            }
            applyDevice(heading);
          };
          const onAbsolute = (event: Event) => read(event as DeviceOrientationEvent, true);
          const onRelative = (event: Event) => read(event as DeviceOrientationEvent, (event as DeviceOrientationEvent).absolute === true);
          window.addEventListener("deviceorientationabsolute", onAbsolute);
          window.addEventListener("deviceorientation", onRelative);
          let sensor: { stop: () => void } | null = null;
          const Sensor = (window as Window & { RelativeOrientationSensor?: new (options: { frequency: number }) => { start: () => void; stop: () => void; quaternion: number[] | null; onreading: (() => void) | null; onerror: (() => void) | null } }).RelativeOrientationSensor;
          if (typeof Sensor === "function") {
            try {
              const motion = new Sensor({ frequency: 60 });
              motion.onreading = () => {
                const q = motion.quaternion;
                if (!q || q.length < 4) return;
                const yaw = yawFromQuaternion(q[0], q[1], q[2], q[3]);
                if (yaw == null) return;
                absoluteAtRef.current = Date.now();
                applyDevice(yaw);
              };
              motion.onerror = () => {};
              motion.start();
              sensor = motion;
            } catch {
              sensor = null;
            }
          }
          return () => {
            window.removeEventListener("deviceorientationabsolute", onAbsolute);
            window.removeEventListener("deviceorientation", onRelative);
            sensor?.stop();
          };
        };
        let detachCompass = () => {};
        const Orientation = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
        if (typeof Orientation?.requestPermission === "function") {
          void Orientation.requestPermission().then((result) => {
            if (result === "granted" && trackingRef.current) detachCompass = attachCompass();
          }).catch(() => {});
        } else {
          detachCompass = attachCompass();
        }
        const watch = navigator.geolocation.watchPosition(
          (position) => {
            const course = typeof position.coords.heading === "number" && position.coords.heading >= 0 ? position.coords.heading : null;
            const speed = typeof position.coords.speed === "number" && position.coords.speed >= 0 ? position.coords.speed : null;
            const result = pushFix(trackRef.current, {
              longitude: position.coords.longitude,
              latitude: position.coords.latitude,
              accuracy: position.coords.accuracy,
              speed,
              course,
              at: position.timestamp || Date.now(),
            }, deviceHeadingRef.current);
            trackRef.current = result.state;
            if (!result.sample) return;
            lastSpeedRef.current = result.sample.speed;
            lastSampleRef.current = result.sample;
            if (!holdLiveRef.current) paintSample(result.sample);
            emitLive({ ok: true, sample: result.sample });
          },
          (error) => {
            const message = error.code === 1
              ? "Location is blocked. Allow location for this site, then press Current location again."
              : error.code === 3
                ? "Location timed out. The map will not guess a city."
                : "This browser could not read a location fix.";
            setNotice(message);
            emitLive({ ok: false, code: error.code, message });
            if (error.code === 1) {
              navigator.geolocation.clearWatch(watch);
              detachCompass();
              trackingRef.current = false;
            }
          },
          { enableHighAccuracy: true, maximumAge: 1_000, timeout: 20_000 },
        );
        liveStopRef.current = () => {
          navigator.geolocation.clearWatch(watch);
          detachCompass();
          trackingRef.current = false;
        };
      },
      holdLive(held) {
        holdLiveRef.current = held;
      },
      setNavigationFollow(enabled) {
        navFollowRef.current = enabled;
        if (!enabled) return;
        const sample = lastSampleRef.current;
        if (sample && !holdLiveRef.current) paintSample(sample);
      },
      addLiveListener(handler) {
        liveListenersRef.current.add(handler);
        const sample = lastSampleRef.current;
        if (sample) handler({ ok: true, sample });
        return () => liveListenersRef.current.delete(handler);
      },
      setTerrain(enabled) {
        const map = mapRef.current;
        return map ? setTerrainLayer(map, enabled) : false;
      },
      setBuildings(visible) {
        const map = mapRef.current;
        if (!map) return false;
        if (map.getLayer("gta-3d-buildings")) {
          map.setLayoutProperty("gta-3d-buildings", "visibility", visible ? "visible" : "none");
          return true;
        }
        return setBuildingLayer(map, visible);
      },
      toggleFullscreen() {
        const node = sectionRef.current;
        if (!node) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else void node.requestFullscreen();
      },
    };
  }, []);

  useEffect(() => {
    if (phase !== "ready" || !initialPin) return;
    tools.setDestination([initialPin.longitude, initialPin.latitude], initialPin.name || "Shared place");
    tools.flyTo([initialPin.longitude, initialPin.latitude], 16);
  }, [phase, initialPin, tools]);

  useEffect(() => {
    if (variant !== "embedded" || phase !== "ready" || askedLocation.current) return;
    askedLocation.current = true;
    onReadyRef.current?.(tools);
  }, [phase, variant, tools]);

  function easeMode(next: Mode) {
    const map = mapRef.current;
    setMode(next);
    if (!map) return;
    map.easeTo({
      pitch: next === "3d" ? 60 : 0,
      bearing: next === "3d" ? -18 : 0,
      duration: 700,
      essential: true,
    });
  }

  function locate() {
    tools.beginLiveLocation();
  }

  useEffect(() => () => liveStopRef.current?.(), []);

  return (
    <section
      ref={sectionRef}
      aria-label="Tactical map"
      className="relative w-full overflow-hidden bg-[#3d4654]"
      style={{ height: variant === "embedded" ? "min(52vh, 28rem)" : "calc(100dvh - 4rem)" }}
    >
      <MapCanvas canvasRef={containerRef} />
      <MapHud
        mode={mode}
        notice={notice}
        onMode={easeMode}
        onZoomIn={() => mapRef.current?.zoomIn({ duration: 250 })}
        onZoomOut={() => mapRef.current?.zoomOut({ duration: 250 })}
        onNorth={() => mapRef.current?.resetNorthPitch({ duration: 500 })}
        onLocate={locate}
        satellite={satellite}
        onSatellite={() => {
          const map = mapRef.current;
          if (!map?.isStyleLoaded()) return;
          const next = !satellite;
          if (!map.getSource("nagrek-sat")) {
            map.addSource("nagrek-sat", {
              type: "raster",
              tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"],
              tileSize: 256,
              attribution: "Sentinel-2 cloudless by EOX",
              maxzoom: 15,
            });
            const layers = map.getStyle().layers ?? [];
            const before = layers.find((layer) => layer.type !== "background")?.id;
            map.addLayer({ id: "nagrek-sat", type: "raster", source: "nagrek-sat", layout: { visibility: "none" } }, before);
          }
          map.setLayoutProperty("nagrek-sat", "visibility", next ? "visible" : "none");
          setSatellite(next);
        }}
        tools={tools}
        compact={variant === "embedded"}
      />
      {providerLabel === "Maptoolkit" && (
        <a href="https://www.maptoolkit.org/" target="_blank" rel="noopener noreferrer" className="absolute bottom-2 left-2 z-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="https://www.maptoolkit.org/assets/maptoolkit-attribution.png" alt="Maptoolkit" style={{ height: 24 }} />
        </a>
      )}
      <p className="pointer-events-none absolute bottom-10 left-2 z-10 max-w-[14rem] text-[10px] text-[#d5dbe3]">
        3D blocks use OpenStreetMap heights where mapped. This is not a photorealistic city model.
      </p>
      {phase === "loading" && !fault && (
        <p role="status" className="pointer-events-none absolute top-24 left-4 z-20 rounded-full bg-[#090c10]/85 px-3 py-1 text-xs text-[#f4f1e8]">
          Loading {providerLabel}…
        </p>
      )}
      {fault && (
        <div role="alert" className="absolute inset-0 z-20 grid place-items-center bg-[#242930]/95 p-6 text-center text-sm text-[#e2e8f0]">
          <p className="max-w-sm">{fault}</p>
        </div>
      )}
    </section>
  );
}
