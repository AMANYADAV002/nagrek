import { LoadMap } from "@/components/map/load-map";

/** Temporary local preview so the map can be checked without a session. Removed after verification. */
export default function MapPreviewPage() {
  return (
    <div className="h-dvh bg-[#3d4654]">
      <LoadMap />
    </div>
  );
}
