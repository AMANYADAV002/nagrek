"use client";

import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapWorkerUrl, webgl2Available } from "@/lib/map/engine";
import { applyGtaStyle } from "@/lib/map/gtaStyleEngine";
import { MapHud } from "@/components/map/MapHud";
import { roundCoord } from "@/lib/validation/onboarding";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const CENTER: [number, number] = [77.5946, 12.9716];

type Mode = "2d" | "3d";

/**
 * Full-viewport tactical map. Tiles come from OpenFreeMap. No API key.
 * The player dot uses the same rounded coordinate as the rest of Nagrek.
 */
export function MapEngine() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const markerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const [mode, setMode] = useState<Mode>("3d");
  const [fault, setFault] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let sizeWatcher: ResizeObserver | null = null;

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

    void (async () => {
      await waitForSize();
      if (cancelled) return;
      const maplibregl = await import("maplibre-gl");
      if (cancelled) return;
      maplibregl.setWorkerUrl(mapWorkerUrl());
      if (!webgl2Available()) {
        setFault("This browser cannot draw the map because WebGL is unavailable.");
        return;
      }
      let map: import("maplibre-gl").Map;
      try {
        map = new maplibregl.Map({
          container,
          style: STYLE,
          center: CENTER,
          zoom: 13.5,
          pitch: 45,
          bearing: -15,
          minZoom: 2,
          maxZoom: 15,
          maxPitch: 60,
          fadeDuration: 120,
          attributionControl: { compact: true, customAttribution: "© OpenStreetMap contributors · OpenFreeMap" },
          canvasContextAttributes: { antialias: false, failIfMajorPerformanceCaveat: false },
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        });
      } catch (error) {
        if (!cancelled) setFault(error instanceof Error ? error.message : "The map could not start.");
        return;
      }
      if (cancelled) {
        map.remove();
        return;
      }
      mapRef.current = map;
      let ready = false;
      const paint = () => {
        if (cancelled || mapRef.current !== map) return;
        try {
          applyGtaStyle(map);
        } catch {
          // The base map stays visible if the tactical paint cannot be applied.
        }
      };
      map.on("style.load", paint);
      map.on("load", () => {
        ready = true;
        if (cancelled || mapRef.current !== map) return;
        setFault(null);
        map.resize();
        paint();
        window.setTimeout(() => {
          if (mapRef.current === map) map.resize();
        }, 200);
      });
      map.on("error", (event) => {
        const detail = event as { sourceId?: string; tile?: unknown; error?: Error };
        if (detail.sourceId || detail.tile || ready) return;
        const message = detail.error?.message ?? "";
        if (!cancelled && /style|failed to fetch/i.test(message)) {
          setFault("The map could not be loaded. Check your connection and try again.");
        }
      });
      observer = new ResizeObserver(() => {
        if (mapRef.current === map) map.resize();
      });
      observer.observe(container);
    })();

    return () => {
      cancelled = true;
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
      bearing: next === "3d" ? -15 : 0,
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
        map.flyTo({ center: [lng, lat], zoom: 15.5, speed: 1.4, curve: 1.4, essential: true });
      },
      () => setNotice("Location is off. The map is still available."),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 },
    );
  }

  return (
    <section aria-label="Tactical map" className="relative h-[calc(100dvh-4rem)] w-full bg-[#181b20]">
      <div ref={containerRef} className="map-stage absolute inset-0" />
      <MapHud
        mode={mode}
        notice={notice}
        onMode={easeMode}
        onZoomIn={() => mapRef.current?.zoomIn({ duration: 250 })}
        onZoomOut={() => mapRef.current?.zoomOut({ duration: 250 })}
        onNorth={() => mapRef.current?.resetNorthPitch({ duration: 500 })}
        onLocate={locate}
        onFly={(center) => mapRef.current?.flyTo({ center, zoom: 14.5, speed: 1.2, curve: 1.2, essential: true })}
      />
      {fault && (
        <div role="alert" className="absolute inset-0 z-20 grid place-items-center bg-[#181b20] p-6 text-center text-sm text-[#e2e8f0]">
          {fault}
        </div>
      )}
    </section>
  );
}
