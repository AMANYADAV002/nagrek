"use client";

import dynamic from "next/dynamic";
import type { MapTools } from "@/components/map/map-tools";

const Engine = dynamic(() => import("@/components/map/MapEngine").then((mod) => mod.MapEngine), {
  ssr: false,
  loading: () => (
    <div className="grid h-full min-h-[24rem] w-full place-items-center bg-[#3d4654] text-sm text-[#f4f1e8]">
      Loading the map…
    </div>
  ),
});

type MapProps = {
  initialPin?: { latitude: number; longitude: number; name?: string } | null;
  variant?: "page" | "embedded";
  onReady?: (tools: MapTools) => void;
};

/** MapLibre only runs in the browser. The server page never constructs the canvas. */
export function LoadMap(props: MapProps) {
  return <Engine {...props} />;
}
