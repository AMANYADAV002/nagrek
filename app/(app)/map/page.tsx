import type { Metadata } from "next";
import { LoadMap } from "@/components/map/load-map";

export const metadata: Metadata = { title: "Tactical map", robots: { index: false } };

export default async function TacticalMapPage({
  searchParams,
}: {
  searchParams: Promise<{ lat?: string; lng?: string; name?: string }>;
}) {
  const query = await searchParams;
  const latitude = Number(query.lat);
  const longitude = Number(query.lng);
  const pin = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude, name: query.name?.slice(0, 80) }
    : null;
  return (
    <div className="h-full w-full">
      <LoadMap initialPin={pin} />
    </div>
  );
}
