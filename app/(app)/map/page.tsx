import type { Metadata } from "next";
import { MapEngine } from "@/components/map/MapEngine";

export const metadata: Metadata = { title: "Tactical map", robots: { index: false } };

export default function TacticalMapPage() {
  return (
    <div className="h-full w-full">
      <MapEngine />
    </div>
  );
}
