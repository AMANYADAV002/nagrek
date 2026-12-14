import type { Metadata } from "next";
import { FreeMapLab } from "@/components/map-lab/free-map-lab";

export const metadata: Metadata = {
  title: "Map lab",
  robots: { index: false, follow: false },
};

/** Standalone 3D map. Not linked from the app and not a replacement for /map. */
export default function MapLabPage() {
  return <FreeMapLab />;
}
