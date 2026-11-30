"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { InteractiveCard } from "@/components/ui/MotionPrimitives";
import { cn } from "@/lib/utils";

const cravings = ["All", "Coffee", "Pizza", "Dosa", "North Indian"] as const;

const spots = [
  { name: "Indiranagar", craving: "Coffee", center: [77.64, 12.98] as [number, number] },
  { name: "Koramangala", craving: "Pizza", center: [77.62, 12.93] as [number, number] },
  { name: "MG Road", craving: "North Indian", center: [77.61, 12.98] as [number, number] },
  { name: "Jayanagar", craving: "Dosa", center: [77.58, 12.93] as [number, number] },
];

export function MapHud({
  mode,
  notice,
  onMode,
  onZoomIn,
  onZoomOut,
  onNorth,
  onLocate,
  onFly,
}: {
  mode: "2d" | "3d";
  notice: string | null;
  onMode: (mode: "2d" | "3d") => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onNorth: () => void;
  onLocate: () => void;
  onFly: (center: [number, number]) => void;
}) {
  const [query, setQuery] = useState("");
  const [craving, setCraving] = useState<(typeof cravings)[number]>("All");
  const visible = spots.filter((spot) => {
    const matchesCraving = craving === "All" || spot.craving === craving;
    const matchesQuery = spot.name.toLowerCase().includes(query.trim().toLowerCase());
    return matchesCraving && matchesQuery;
  });
  const control = "grid size-10 place-items-center rounded-full border border-white/15 bg-ink/80 text-xs text-cream backdrop-blur-xl hover:border-peach/50";

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-3 p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link href="/dashboard" className="rounded-full border border-white/15 bg-ink/80 px-3 py-2 text-xs text-cream backdrop-blur-xl">
            Back
          </Link>
          <label className="glass flex h-11 flex-1 items-center gap-2 rounded-full px-4">
            <Search className="size-4 text-peach" aria-hidden />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a Bengaluru neighborhood"
              className="w-full bg-transparent text-sm text-cream outline-none placeholder:text-soft"
              aria-label="Search the map"
            />
          </label>
        </div>
        <div className="pointer-events-auto flex gap-2 overflow-x-auto no-scrollbar">
          {cravings.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={craving === item}
              onClick={() => setCraving(item)}
              className={cn(
                "shrink-0 rounded-full border px-4 py-2 text-xs font-medium",
                craving === item ? "border-transparent bg-brand text-ink" : "border-white/15 bg-ink/75 text-cream backdrop-blur-xl",
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="absolute top-36 right-4 z-10 flex flex-col gap-2">
        <button type="button" className={control} aria-pressed={mode === "2d"} onClick={() => onMode("2d")}>2D</button>
        <button type="button" className={control} aria-pressed={mode === "3d"} onClick={() => onMode("3d")}>3D</button>
        <button type="button" className={control} aria-label="Zoom in" onClick={onZoomIn}>+</button>
        <button type="button" className={control} aria-label="Zoom out" onClick={onZoomOut}>−</button>
        <button type="button" className={control} aria-label="Reset north" onClick={onNorth}>N</button>
        <button type="button" className={control} aria-label="Locate me" onClick={onLocate}>Me</button>
      </div>

      <div className="absolute inset-x-0 bottom-24 z-10 flex gap-3 overflow-x-auto px-4 no-scrollbar lg:bottom-4">
        {visible.map((spot) => (
          <InteractiveCard key={spot.name} className="w-56 shrink-0 p-4">
            <p className="text-[10px] font-bold tracking-[0.16em] text-peach uppercase">{spot.craving}</p>
            <h2 className="mt-1 font-heading text-lg">{spot.name}</h2>
            <button type="button" className="mt-3 text-sm font-semibold text-peach" onClick={() => onFly(spot.center)}>
              Fly here
            </button>
          </InteractiveCard>
        ))}
        {!visible.length && <p className="rounded-2xl bg-ink/80 px-4 py-3 text-sm text-soft">No neighborhood matches that.</p>}
      </div>
      {notice && <p role="status" className="absolute bottom-36 left-4 z-10 max-w-xs rounded-xl bg-ink/90 px-3 py-2 text-xs text-cream">{notice}</p>}
    </>
  );
}
