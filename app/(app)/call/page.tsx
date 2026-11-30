import type { Metadata } from "next";
import { CallLobby } from "@/components/calls/call-lobby";

export const metadata: Metadata = { title: "Calls" };

export default function CallLobbyPage() {
  return <CallLobby />;
}
