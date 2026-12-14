"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { prepareMapWorker, webgl2Available } from "@/lib/map/engine";
import { loadStreetStyle, paintStreetScene } from "@/lib/map/maptoolkit";
const BENGALURU: [number, number] = [77.5946, 12.9716];

/**
 * Isolated Maptoolkit prototype. It does not mount the production MapEngine.
 * Building height comes from the style's OSM `height` property. The stock
 * extrusion is nearly transparent until zoom 18, so this page raises opacity
 * enough to see those blocks. It does not invent heights.
 */
export function FreeMapLab() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [status, setStatus] = useState("Starting the map…");
  const [fault, setFault] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;

    void (async () => {
      if (!webgl2Available()) {
        setFault("This browser cannot draw the map because WebGL is unavailable.");
        setStatus("WebGL unavailable");
        return;
      }
      const maplibregl = await import("maplibre-gl");
      if (cancelled) return;
      await prepareMapWorker(maplibregl);
      if (cancelled) return;
      const style = await loadStreetStyle();
      if (cancelled) return;
      map = new maplibregl.Map({
        container,
        style,
        center: BENGALURU,
        zoom: 15.6,
        pitch: 60,
        bearing: -24,
        minZoom: 2,
        maxZoom: 17,
        maxPitch: 75,
        attributionControl: { compact: false },
        canvasContextAttributes: { antialias: true, failIfMajorPerformanceCaveat: false },
        fadeDuration: 0,
      });
      mapRef.current = map;
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
      map.on("style.load", () => {
        if (cancelled || !map) return;
        paintStreetScene(map);
        map.resize();
      });
      map.on("error", (event) => {
        const message = (event as unknown as { error?: { message?: string } }).error?.message ?? "";
        if (/glyph|sprite/i.test(message)) return;
        if (!cancelled && /failed to fetch|style|tile|terrain/i.test(message)) {
          setFault(message);
          setStatus("A map request failed");
        }
      });
      map.once("idle", () => {
        if (cancelled) return;
        container.dataset.mapReady = "1";
        setStatus("Bengaluru · Street 3D");
        setFault(null);
      });
    })().catch((error: unknown) => {
      if (cancelled) return;
      const message = error instanceof Error ? error.message : "The map could not start.";
      setFault(message);
      setStatus("The map could not start");
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  function locate() {
    const map = mapRef.current;
    if (!map) return;
    if (!navigator.geolocation) {
      setStatus("This browser has no location.");
      return;
    }
    setStatus("Asking for location…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lng = pos.coords.longitude;
        const lat = pos.coords.latitude;
        const maplibregl = await import("maplibre-gl");
        if (mapRef.current !== map) return;
        const dot = document.createElement("div");
        dot.style.cssText = "width:14px;height:14px;border-radius:999px;background:#f4f8ff;box-shadow:0 0 0 6px rgba(120,170,255,.35);";
        new maplibregl.Marker({ element: dot }).setLngLat([lng, lat]).addTo(map);
        map.flyTo({ center: [lng, lat], zoom: 16, pitch: 60, speed: 1.2, essential: true });
        setStatus("Your location");
      },
      () => setStatus("Location is off. Bengaluru stays on the map."),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 },
    );
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "#090c10", color: "#f4f1e8" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      <header
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 2,
          display: "flex",
          gap: 8,
          alignItems: "center",
          maxWidth: "min(36rem, calc(100% - 5rem))",
        }}
      >
        <p
          role="status"
          style={{
            margin: 0,
            borderRadius: 999,
            background: "rgba(9,12,16,.88)",
            padding: "8px 12px",
            fontSize: 13,
          }}
        >
          {status}
        </p>
      </header>
      <div style={{ position: "absolute", right: 12, bottom: 72, zIndex: 2, display: "grid", gap: 8 }}>
        <LabButton label="Turn left" onClick={() => mapRef.current?.easeTo({ bearing: (mapRef.current.getBearing() ?? 0) - 25, duration: 600 })} />
        <LabButton label="Turn right" onClick={() => mapRef.current?.easeTo({ bearing: (mapRef.current.getBearing() ?? 0) + 25, duration: 600 })} />
        <LabButton label="Tilt" onClick={() => mapRef.current?.easeTo({ pitch: 62, duration: 600 })} />
        <LabButton label="Level" onClick={() => mapRef.current?.easeTo({ pitch: 0, duration: 600 })} />
        <LabButton label="Zoom in" onClick={() => mapRef.current?.zoomIn({ duration: 400 })} />
        <LabButton label="Zoom out" onClick={() => mapRef.current?.zoomOut({ duration: 400 })} />
        <LabButton label="My location" onClick={locate} />
      </div>
      <a
        href="https://www.maptoolkit.org/"
        target="_blank"
        rel="noopener noreferrer"
        style={{ position: "absolute", left: 8, bottom: 8, zIndex: 2 }}
      >
        {/* Required Maptoolkit attribution. The copyright line comes from the style. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="https://www.maptoolkit.org/assets/maptoolkit-attribution.png" alt="Maptoolkit" style={{ height: 24, display: "block" }} />
      </a>
      <p style={{ position: "absolute", top: 52, left: 12, zIndex: 2, margin: 0, maxWidth: 320, borderRadius: 12, background: "rgba(9,12,16,.88)", padding: "6px 10px", fontSize: 11, color: "#d5dbe3" }}>
        3D blocks use OpenStreetMap heights where mapped. This is not a photorealistic city model.
      </p>
      {fault && (
        <div role="alert" style={{ position: "absolute", inset: 0, zIndex: 3, display: "grid", placeItems: "center", background: "rgba(9,12,16,.92)", padding: 24, textAlign: "center" }}>
          <p style={{ maxWidth: 360 }}>{fault}</p>
        </div>
      )}
    </div>
  );
}

function LabButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: 0,
        borderRadius: 999,
        background: "rgba(9,12,16,.88)",
        color: "#f4f1e8",
        padding: "8px 12px",
        fontSize: 13,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
}
