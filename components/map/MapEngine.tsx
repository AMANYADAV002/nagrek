"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapHud } from "@/components/map/MapHud";
import { prepareMapWorker, webgl2Available } from "@/lib/map/engine";
import { applyGtaStyle } from "@/lib/map/gtaStyleEngine";
import { registerPmtiles } from "@/lib/map/pmtiles-protocol";
import {
  loadBasemapStyle,
  mapProviderChain,
  nextUntriedProvider,
  rewriteBasemapStyle,
  type Camera,
  type MapProvider,
  type MapProviderId,
} from "@/lib/map/providers";
import { roundCoord } from "@/lib/validation/onboarding";

const START: Camera = { center: [77.5946, 12.9716], zoom: 14.2, bearing: -18, pitch: 52 };

type Mode = "2d" | "3d";
type Phase = "loading" | "ready" | "error";

function readCamera(map: MapLibreMap): Camera {
  const center = map.getCenter();
  return { center: [center.lng, center.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}

async function styleFor(provider: MapProvider): Promise<string | StyleSpecification> {
  if (provider.id === "custom" && provider.url) return provider.url;
  if (provider.id === "pmtiles") {
    const maplibregl = await import("maplibre-gl");
    await registerPmtiles(maplibregl);
  }
  return rewriteBasemapStyle(await loadBasemapStyle(), provider) as StyleSpecification;
}

/**
 * One MapLibre instance for the tactical map. A self-hosted PMTiles archive is
 * used when configured. Otherwise OpenFreeMap serves the vector tiles.
 */
export function MapEngine() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const cameraRef = useRef<Camera>(START);
  const [mode, setMode] = useState<Mode>("3d");
  const [phase, setPhase] = useState<Phase>("loading");
  const [providerLabel, setProviderLabel] = useState("OpenFreeMap");
  const [fault, setFault] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let sizeWatcher: ResizeObserver | null = null;
    let timer = 0;
    const used: MapProviderId[] = [];
    const chain = mapProviderChain({
      pmtilesUrl: process.env.NEXT_PUBLIC_MAP_PMTILES_URL,
      customStyleUrl: process.env.NEXT_PUBLIC_MAP_STYLE_URL,
    });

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

    const paint = (map: MapLibreMap, providerId: MapProviderId) => {
      if (providerId === "custom") return;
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
          const style = await styleFor(provider);
          if (cancelled) return;
          map = new maplibregl.Map({
            container,
            style,
            center: cameraRef.current.center,
            zoom: cameraRef.current.zoom,
            pitch: cameraRef.current.pitch,
            bearing: cameraRef.current.bearing,
            minZoom: 2,
            maxZoom: 16,
            maxPitch: 60,
            fadeDuration: 120,
            attributionControl: { compact: true, customAttribution: "© OpenStreetMap contributors" },
            canvasContextAttributes: { antialias: false, failIfMajorPerformanceCaveat: false },
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          });
        } catch (error) {
          lastError = error instanceof Error ? error.message : lastError;
          provider = nextUntriedProvider(chain, used);
        }
      }
      if (!map) {
        if (!cancelled) {
          setFault(lastError);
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

      let active = used[used.length - 1] ?? "openfreemap";
      let sawTile = false;
      let tileErrors = 0;
      let switching = false;

      const clearTimer = () => {
        if (timer) window.clearTimeout(timer);
        timer = 0;
      };
      const armTimer = () => {
        clearTimer();
        timer = window.setTimeout(() => {
          if (!sawTile) void handoff("The map tiles did not arrive. Check the connection and try again.");
        }, 10_000);
      };

      const handoff = async (reason: string) => {
        if (switching || cancelled || sawTile || mapRef.current !== map) return;
        const upcoming = nextUntriedProvider(chain, used);
        if (!upcoming) {
          setFault(reason);
          setPhase("error");
          return;
        }
        switching = true;
        clearTimer();
        used.push(upcoming.id);
        active = upcoming.id;
        sawTile = false;
        tileErrors = 0;
        cameraRef.current = readCamera(map);
        setProviderLabel(upcoming.label);
        setNotice(`Showing ${upcoming.label}.`);
        setPhase("loading");
        try {
          const style = await styleFor(upcoming);
          if (cancelled || mapRef.current !== map) return;
          map.setStyle(style, { diff: false });
          armTimer();
        } catch (error) {
          switching = false;
          await handoff(error instanceof Error ? error.message : reason);
          return;
        }
        switching = false;
      };

      map.on("style.load", () => {
        if (cancelled || mapRef.current !== map) return;
        paint(map, active);
        const camera = cameraRef.current;
        map.jumpTo({ center: camera.center, zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch });
        map.resize();
      });
      map.on("moveend", () => {
        if (mapRef.current === map) cameraRef.current = readCamera(map);
      });
      map.on("sourcedata", (event) => {
        const detail = event as { tile?: unknown };
        if (!detail.tile || sawTile) return;
        sawTile = true;
        tileErrors = 0;
        clearTimer();
        if (!cancelled) {
          setFault(null);
          setPhase("ready");
        }
      });
      map.on("error", (event) => {
        const detail = event as unknown as { error?: Error; sourceId?: string };
        const message = detail.error?.message ?? "";
        if (/glyph|sprite/i.test(message)) return;
        if (detail.sourceId) {
          tileErrors += 1;
          if (tileErrors >= 4 && !sawTile) void handoff(message || "Vector tiles failed to load.");
          return;
        }
        if (!sawTile && /style|failed to fetch|pmtiles|tilejson/i.test(message)) {
          void handoff(message || "The map style could not be loaded.");
        }
      });
      armTimer();
      observer = new ResizeObserver(() => {
        if (mapRef.current === map) map.resize();
      });
      observer.observe(container);
    })().catch((error: unknown) => {
      if (cancelled) return;
      setFault(error instanceof Error ? error.message : "The map could not start.");
      setPhase("error");
    });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      sizeWatcher?.disconnect();
      observer?.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      const map = mapRef.current;
      mapRef.current = null;
      map?.remove();
    };
  }, []);

  function easeMode(next: Mode) {
    const map = mapRef.current;
    setMode(next);
    if (!map) return;
    map.easeTo({
      pitch: next === "3d" ? 55 : 0,
      bearing: next === "3d" ? -18 : 0,
      duration: 700,
      essential: true,
    });
  }

  function locate() {
    const map = mapRef.current;
    if (!map) return;
    if (!navigator.geolocation) {
      setNotice("This browser has no location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setNotice("That location could not be used.");
          return;
        }
        setNotice(null);
        if (mapRef.current !== map) return;
        const maplibregl = await import("maplibre-gl");
        if (mapRef.current !== map) return;
        markerRef.current?.remove();
        const el = document.createElement("div");
        el.setAttribute("aria-hidden", "true");
        el.style.cssText = "width:14px;height:14px;border-radius:999px;background:#f4f8ff;box-shadow:0 0 0 7px rgba(120,170,255,.35),0 0 16px 4px rgba(120,170,255,.8);";
        const tip = document.createElement("div");
        tip.style.cssText = "position:absolute;left:50%;top:-9px;margin-left:-5px;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #9ec0ff;";
        el.style.position = "relative";
        el.append(tip);
        const marker = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" })
          .setLngLat([lng, lat])
          .addTo(map);
        markerRef.current = marker;
        cameraRef.current = { center: [lng, lat], zoom: 15.2, bearing: map.getBearing(), pitch: map.getPitch() };
        map.flyTo({ center: [lng, lat], zoom: 15.2, speed: 1.4, curve: 1.4, essential: true });
      },
      () => setNotice("Location is off. The map is still available."),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 },
    );
  }

  return (
    <section aria-label="Tactical map" className="relative w-full bg-[#181b20]" style={{ height: "calc(100dvh - 4rem)" }}>
      <div ref={containerRef} className="map-stage absolute inset-0" />
      <MapHud
        mode={mode}
        notice={notice}
        onMode={easeMode}
        onZoomIn={() => mapRef.current?.zoomIn({ duration: 250 })}
        onZoomOut={() => mapRef.current?.zoomOut({ duration: 250 })}
        onNorth={() => mapRef.current?.resetNorthPitch({ duration: 500 })}
        onLocate={locate}
        onFly={(center) => {
          cameraRef.current = { ...cameraRef.current, center, zoom: 14.6 };
          mapRef.current?.flyTo({ center, zoom: 14.6, speed: 1.2, curve: 1.2, essential: true });
        }}
      />
      {phase === "loading" && !fault && (
        <p role="status" className="pointer-events-none absolute top-24 left-4 z-20 rounded-full bg-[#090c10]/85 px-3 py-1 text-xs text-[#f4f1e8]">
          Loading {providerLabel}…
        </p>
      )}
      {fault && (
        <div role="alert" className="absolute inset-0 z-20 grid place-items-center bg-[#181b20]/95 p-6 text-center text-sm text-[#e2e8f0]">
          <p className="max-w-sm">{fault}</p>
        </div>
      )}
    </section>
  );
}
