import type { Metadata } from "next";
import { MatchDiscovery } from "@/components/matching/match-discovery";

export const metadata: Metadata = { title: "Craving match" };

export default function MatchPage() {
  return <MatchDiscovery />;
}
