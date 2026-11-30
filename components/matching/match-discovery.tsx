"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Radar } from "lucide-react";
import { toast } from "sonner";
import { Chip } from "@/components/glass/chip";
import { PageHeader } from "@/components/glass/section-heading";
import { MatchDeck } from "@/components/matching/match-deck";
import { PulseButton, StaggerItem, StaggerList } from "@/components/ui/MotionPrimitives";
import { postCraving, proposeMatch } from "@/lib/actions/matching";
import { cravingEmoji, cuisineChips } from "@/lib/data/cravings";
import { findLiveMatches } from "@/lib/matching/live";
import type { DeckCard } from "@/lib/matching/deck-queue";
import { useSession } from "@/lib/mock/session";
import { backendEnabled } from "@/lib/supabase/env";

type Phase =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "live"; matches: DeckCard[]; note: string | null };

export function MatchDiscovery() {
  const router = useRouter();
  const session = useSession();
  const [food, setFood] = useState(session?.preferences?.foodInterests[0] ?? "");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  if (!session?.preferences) return null;
  const prefs = session.preferences;
  const blocked = session.blocked;

  async function search() {
    if (!food) return toast.error("Pick a craving first.");
    setPhase({ kind: "searching" });
    if (backendEnabled()) {
      const res = await postCraving(food);
      if (!res.ok) {
        setPhase({ kind: "idle" });
        return toast.error(res.error);
      }
      const matches = res.matches.map((card) => ({
        user: card.person,
        score: card.score,
        distanceKm: card.distanceKm,
        requestId: card.requestId,
      }));
      if (!matches.length) {
        setPhase({ kind: "idle" });
        return toast.message(res.pinged ? `Asked ${res.pinged} people who saved ${food}.` : `Nobody nearby is craving ${food} yet.`);
      }
      setPhase({ kind: "live", matches, note: null });
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
    const found = findLiveMatches(prefs, food, blocked);
    if (found.length) {
      setPhase({ kind: "live", matches: found, note: null });
    } else {
      setPhase({ kind: "idle" });
      toast.message(`Nobody nearby is craving ${food} yet.`);
    }
  }

  async function accept(card: DeckCard) {
    if (backendEnabled() && card.requestId) {
      const res = await proposeMatch(card.requestId);
      if (!res.ok) return res;
      router.push(`/match/${res.matchId}/pre`);
      return { ok: true as const, status: "pending" as const };
    }
    router.push(`/profile/${card.user.id}`);
    return { ok: true as const, status: "pending" as const };
  }

  return (
    <div>
      <PageHeader
        eyebrow="Craving match"
        title={<>Find a food buddy.</>}
        description="Same craving, nearby, and the same dietary line. Left passes. Right sends the invite."
      />
      <StaggerList className="mb-6 flex flex-wrap gap-2">
        {cuisineChips.map((chip) => (
          <StaggerItem key={chip}>
            <Chip selected={food === chip} onClick={() => setFood(chip)}>
              {cravingEmoji[chip] ?? "🍽️"} {chip}
            </Chip>
          </StaggerItem>
        ))}
      </StaggerList>
      <PulseButton className="h-12 px-6 text-sm" disabled={phase.kind === "searching"} onClick={() => void search()}>
        <Radar className="size-4" aria-hidden /> {phase.kind === "searching" ? "Looking nearby…" : "Find Food Buddy"}
      </PulseButton>
      {phase.kind === "live" && (
        <div className="mt-8">
          <MatchDeck
            cards={phase.matches}
            food={food}
            onAccept={accept}
            onDone={() => {
              setPhase({ kind: "idle" });
              toast.message("That's everyone for this craving.");
            }}
            onOpenProfile={(card) => router.push(`/profile/${card.user.id}`)}
          />
        </div>
      )}
    </div>
  );
}
