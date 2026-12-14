"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { MapLibrary } from "@/components/map/MapLibrary";
import { MapNavigate } from "@/components/map/MapNavigate";
import type { MapTools } from "@/components/map/map-tools";
import { NavigationHud } from "@/components/map/NavigationHud";
import { optionChip, RouteSession, useRouteSession, type StartFix } from "@/components/map/route-session";
import { haversineMeters } from "@/lib/map/measure";
import type { PlaceHit } from "@/lib/map/photon";
import { preferenceLabel } from "@/lib/map/valhalla";

export function MapHud(props: {
  mode: "2d" | "3d";
  notice: string | null;
  onMode: (mode: "2d" | "3d") => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onNorth: () => void;
  onLocate: () => void;
  onSatellite: () => void;
  satellite: boolean;
  tools: MapTools;
  compact?: boolean;
}) {
  return (
    <RouteSession tools={props.tools}>
      <MapHudBody {...props} />
    </RouteSession>
  );
}

function MapHudBody({
  mode,
  notice,
  onMode,
  onZoomIn,
  onZoomOut,
  onNorth,
  onSatellite,
  satellite,
  tools,
  compact = false,
}: {
  mode: "2d" | "3d";
  notice: string | null;
  onMode: (mode: "2d" | "3d") => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onNorth: () => void;
  onLocate?: () => void;
  onSatellite: () => void;
  satellite: boolean;
  tools: MapTools;
  compact?: boolean;
}) {
  const route = useRouteSession();
  const [sheet, setSheet] = useState<"go" | "library" | null>(null);
  const [draft, setDraft] = useState<PlaceHit | null>(null);
  const control = "grid size-10 place-items-center rounded-full border border-white/15 bg-ink/80 text-xs text-cream backdrop-blur-xl hover:border-peach/50";

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-3 p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link href="/dashboard" className="rounded-full border border-white/15 bg-ink/80 px-3 py-2 text-xs text-cream backdrop-blur-xl">
            Back
          </Link>
          <button type="button" aria-pressed={sheet === "go"} className="rounded-full border border-white/15 bg-[#12161c] px-3 py-2 text-xs text-cream shadow-md" onClick={() => setSheet((value) => value === "go" ? null : "go")}>Go</button>
          <button type="button" aria-pressed={sheet === "library"} className="rounded-full border border-white/15 bg-[#12161c] px-3 py-2 text-xs text-cream shadow-md" onClick={() => setSheet((value) => value === "library" ? null : "library")}>Saved</button>
          {compact && <div className="relative z-40 min-w-0 flex-1">
            <label className="flex h-12 items-center gap-2 rounded-full border border-white/25 bg-[#0e1218] px-4 shadow-[0_10px_28px_rgba(0,0,0,0.55)] ring-1 ring-black/50 hover:border-[#f0b429]/70 focus-within:border-[#f0b429] focus-within:ring-2 focus-within:ring-[#f0b429]/45">
              <Search className="size-5 shrink-0 text-[#f0b429]" aria-hidden />
              <input
                value={route.query}
                onChange={(event) => route.setQuery(event.target.value)}
                placeholder="Search a city, landmark, or address"
                role="combobox"
                className="w-full bg-transparent text-sm text-cream outline-none placeholder:text-[#c5cdd8]"
                aria-label="Search the map"
                aria-autocomplete="list"
                aria-expanded={route.suggestions.length > 0}
                aria-controls="map-place-suggestions"
              />
            </label>
            {route.suggestions.length > 0 && (
              <ul id="map-place-suggestions" role="listbox" aria-label="Place suggestions" className="absolute top-14 right-0 left-0 z-40 max-h-60 overflow-auto rounded-2xl border border-white/20 bg-[#0e1218] p-1 shadow-[0_16px_40px_rgba(0,0,0,0.72)]">
                {route.suggestions.map((place) => (
                  <li key={place.id}>
                    <button type="button" role="option" aria-selected={false} className="w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => route.choose(place)}>
                      <span className="block text-sm text-cream">{place.name}</span>
                      <span className="block text-[11px] text-[#c5cdd8]">{place.address || "OpenStreetMap"}{place.category ? ` · ${place.category}` : ""} · {distanceFromStart(route.start, place)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>}
        </div>
        {!compact && (
          <div className="pointer-events-auto grid max-w-xl gap-2 self-start rounded-2xl border border-white/20 bg-[#0e1218]/95 p-3 shadow-[0_10px_28px_rgba(0,0,0,0.55)]">
            <label className="grid gap-1 text-[11px] font-semibold tracking-wide text-[#e2b93b]">
              FROM
              <span className="flex gap-2">
                <input
                  value={route.originQuery}
                  onChange={(event) => route.setOriginQuery(event.target.value)}
                  placeholder="Your current location"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/20 bg-[#12161c] px-3 text-sm font-normal text-cream outline-none placeholder:text-[#c5cdd8] focus:border-[#ffe14a]"
                  aria-label="Starting location"
                />
                <button type="button" className="rounded-xl bg-[#1a73e8] px-3 text-xs font-semibold text-white" onClick={route.useCurrentLocation}>Current location</button>
                <button type="button" className="rounded-xl border border-white/20 px-3 text-xs text-cream" onClick={route.swapEnds}>Swap</button>
              </span>
            </label>
            {route.originSuggestions.length > 0 && (
              <ul className="max-h-40 overflow-auto rounded-xl border border-white/15 bg-[#12161c] p-1">
                {route.originSuggestions.map((place) => (
                  <li key={`from-${place.id}`}>
                    <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-white/10" onClick={() => route.chooseOrigin(place)}>
                      <span className="block text-sm font-normal text-cream">{place.name}</span>
                      <span className="block text-[11px] font-normal text-[#c5cdd8]">{place.address || "OpenStreetMap"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <label className="grid gap-1 text-[11px] font-semibold tracking-wide text-[#e2b93b]">
              TO
              <input
                value={route.query}
                onChange={(event) => route.setQuery(event.target.value)}
                placeholder="Search a destination"
                role="combobox"
                className="h-11 rounded-xl border border-white/20 bg-[#12161c] px-3 text-sm font-normal text-cream outline-none placeholder:text-[#c5cdd8] focus:border-[#ffe14a]"
                aria-label="Destination"
                aria-autocomplete="list"
                aria-expanded={route.suggestions.length > 0}
                aria-controls="map-destination-suggestions"
              />
            </label>
            {route.suggestions.length > 0 && (
              <ul id="map-destination-suggestions" role="listbox" className="max-h-40 overflow-auto rounded-xl border border-white/15 bg-[#12161c] p-1">
                {route.suggestions.map((place) => (
                  <li key={`to-${place.id}`}>
                    <button type="button" role="option" aria-selected={false} className="w-full rounded-lg px-3 py-2 text-left hover:bg-white/10" onClick={() => route.choose(place)}>
                      <span className="block text-sm font-normal text-cream">{place.name}</span>
                      <span className="block text-[11px] font-normal text-[#c5cdd8]">{place.address || "OpenStreetMap"} · {distanceFromStart(route.start, place)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!route.start && (
          <div className="pointer-events-auto max-w-xl rounded-2xl border border-white/15 bg-[#0e1218]/95 p-3 text-xs text-cream shadow-md">
            <p>Location is used to start a route from where you are, and to follow you after you press Start. You can type a start instead.</p>
            <button type="button" className="mt-2 rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs font-semibold text-white" onClick={route.refreshGps}>Use my location</button>
          </div>
        )}
        {!route.destination && route.note && (
          <p role="status" className="pointer-events-auto max-w-xl rounded-2xl border border-white/15 bg-[#0e1218]/95 px-3 py-2 text-xs text-cream shadow-md">{route.note}</p>
        )}
        {route.searchNote && route.suggestions.length === 0 && (
          <p role="status" className="pointer-events-auto max-w-xl rounded-2xl border border-white/15 bg-[#0e1218]/95 px-3 py-2 text-xs text-cream shadow-md">{route.searchNote}</p>
        )}
        {route.destination && route.nav !== "running" && (
          <div className="pointer-events-auto flex max-w-xl flex-col gap-2 self-start rounded-2xl border border-white/15 bg-[#0e1218]/95 p-3 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap gap-1">
              <button type="button" aria-pressed={route.preference === "fastest"} className={optionChip(route.preference === "fastest")} onClick={() => route.setPreference("fastest")}>Fastest</button>
              <button type="button" aria-pressed={route.preference === "shortest"} className={optionChip(route.preference === "shortest")} onClick={() => route.setPreference("shortest")}>Shortest</button>
              <button type="button" aria-pressed={route.avoidTolls} className={optionChip(route.avoidTolls)} onClick={() => route.setAvoidTolls(!route.avoidTolls)}>Avoid tolls</button>
              <button type="button" aria-pressed={route.avoidHighways} className={optionChip(route.avoidHighways)} onClick={() => route.setAvoidHighways(!route.avoidHighways)}>Avoid highways</button>
              <button type="button" aria-pressed={route.avoidFerries} className={optionChip(route.avoidFerries)} onClick={() => route.setAvoidFerries(!route.avoidFerries)}>Avoid ferries</button>
            </div>
            <p role="status" className="text-xs text-cream">
              {route.routing ? "Updating the route…" : route.routes[route.selected] ? `${route.selected === 0 ? preferenceLabel(route.routes[route.selected].preference) : "Alternative"} · ${route.routes[route.selected].distanceKm.toFixed(1)} km · ${Math.max(1, Math.round(route.routes[route.selected].durationSec / 60))} min · ${route.start?.source === "gps" ? "from your location" : route.start?.source === "search" ? `from ${route.start.label ?? "the chosen place"}` : "from the map center"} · no live traffic` : route.note}
            </p>
            {route.routes.length > 1 && (
              <div className="flex flex-col gap-1">
                {route.routes.map((option, index) => (
                  <button key={`${option.distanceKm}-${index}`} type="button" aria-pressed={route.selected === index} className={optionChip(route.selected === index)} onClick={() => route.selectRoute(index)}>
                    {index === 0 ? preferenceLabel(option.preference) : "Alternative"} · {option.distanceKm.toFixed(1)} km · {Math.max(1, Math.round(option.durationSec / 60))} min
                  </button>
                ))}
              </div>
            )}
            {route.routes[route.selected]?.steps.slice(0, 4).map((step, index) => (
              <p key={`${step.shapeIndex}-${index}`} className="text-[11px] text-[#c5cdd8]">{index + 1}. {step.instruction}</p>
            ))}
            <p className="text-[11px] text-[#c5cdd8]">Hold on the map to set TO. The journey card sits along the bottom.</p>
            {route.progress && <p role="status" className="text-xs text-cream">{route.progress}</p>}
            {route.note && !route.note.includes("No live traffic") && <p role="status" className="text-xs text-[#c5cdd8]">{route.note}</p>}
          </div>
        )}
      </div>

      <NavigationHud tools={tools} />

      <div className="absolute top-36 right-4 z-10 flex flex-col gap-2 max-sm:top-auto max-sm:bottom-28">
        <button type="button" className={control} aria-pressed={mode === "2d"} onClick={() => onMode("2d")}>2D</button>
        <button type="button" className={control} aria-pressed={mode === "3d"} onClick={() => onMode("3d")}>3D</button>
        <button type="button" className={control} aria-pressed={satellite} onClick={onSatellite}>Sat</button>
        <button type="button" className={control} aria-label="Zoom in" onClick={onZoomIn}>+</button>
        <button type="button" className={control} aria-label="Zoom out" onClick={onZoomOut}>−</button>
        <button type="button" className={control} aria-label="Reset north" onClick={onNorth}>N</button>
        <button type="button" className={control} aria-label="Locate me" onClick={route.refreshGps}>Me</button>
      </div>

      {notice && <p role="status" className="absolute bottom-16 left-4 z-10 max-w-xs rounded-xl bg-ink/90 px-3 py-2 text-xs text-cream">{notice}</p>}
      {sheet && (
        <div className="absolute top-28 left-4 z-20">
          <div className={sheet === "go" ? "" : "hidden"}>
            <MapNavigate
              tools={tools}
              onSave={(place) => {
                setDraft(place);
                setSheet("library");
              }}
            />
          </div>
          <div className={sheet === "library" ? "" : "hidden"}>
            <MapLibrary key={draft?.id ?? "new-place"} draft={draft} tools={tools} mode={route.mode} />
          </div>
        </div>
      )}
    </>
  );
}

function distanceFromStart(start: StartFix | null, place: PlaceHit) {
  if (!start) return "searching from the map";
  const meters = haversineMeters([start.longitude, start.latitude], [place.longitude, place.latitude]);
  const label = meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
  return `${label} ${start.source === "gps" ? "from you" : start.source === "search" ? "from the chosen start" : "from the map center"}`;
}
