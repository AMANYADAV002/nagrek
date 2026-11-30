"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { Map, Ticket } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/glass/section-heading";
import { InteractiveCard, StaggerItem, StaggerList } from "@/components/ui/MotionPrimitives";
import { claimReward, loadRewards, type RewardsData } from "@/lib/actions/rewards";
import { rewards as demoRewards, sponsorFor, sponsors as demoSponsors } from "@/lib/mock/rewards";
import { backendEnabled } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

const filters = ["All", "Cafe", "Restaurant", "Hotel"] as const;

export function CouponVault() {
  const live = backendEnabled();
  const [data, setData] = useState<RewardsData | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!live) return;
    void loadRewards().then(setData);
  }, [live]);

  const sponsors = live ? (data?.sponsors ?? []) : demoSponsors;
  const rewards = live ? (data?.rewards ?? []) : demoRewards;
  const cards = rewards
    .map((reward) => ({ reward, sponsor: sponsors.find((s) => s.id === reward.sponsorId) ?? sponsorFor(reward.sponsorId) }))
    .filter((card) => filter === "All" || card.sponsor?.kind === filter.toLowerCase());

  async function unlock(id: string) {
    if (!live) return toast.message("Coupon codes are issued after a verified visit on a live account.");
    setBusy(id);
    const res = await claimReward(id);
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    setCodes((current) => ({ ...current, [id]: res.code }));
    toast.success("Coupon unlocked");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Coupon vault"
        title="Partner tables."
        description="Deals stay locked until the visit streak says you can claim one. The code is issued on the server, then shown only to you."
        action={
          <Link href="/map" className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm hover:border-peach/60">
            <Map className="size-4 text-peach" aria-hidden /> View on GTA Map
          </Link>
        }
      />
      <div className="mb-6 flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm",
              filter === item ? "border-transparent bg-brand text-ink" : "border-white/12 text-cream/80",
            )}
          >
            {item}
          </button>
        ))}
      </div>
      {!cards.length ? (
        <p className="text-sm text-soft">{live && !data ? "Loading deals…" : "No deals in this filter."}</p>
      ) : (
        <StaggerList className="grid gap-4 md:grid-cols-2">
          {cards.map(({ reward, sponsor }) => {
            const owned = codes[reward.id] ?? data?.claimed.find((claim) => claim.rewardId === reward.id)?.code ?? null;
            return (
              <StaggerItem key={reward.id}>
                <InteractiveCard className="flex h-full flex-col gap-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold tracking-[0.18em] text-peach uppercase">{sponsor?.name ?? "Partner"}</p>
                      <h2 className="mt-1 font-heading text-2xl">{reward.title}</h2>
                    </div>
                    <Ticket className="size-5 text-peach" aria-hidden />
                  </div>
                  <p className="text-sm leading-relaxed text-soft">{reward.description}</p>
                  <p className="text-xs text-soft">{reward.minVisits} verified visit{reward.minVisits === 1 ? "" : "s"} · {reward.stock} left</p>
                  {owned ? (
                    <p className="rounded-2xl bg-ink/70 px-4 py-3 font-heading text-lg tracking-wide text-cream">{owned}</p>
                  ) : (
                    <SlideUnlock disabled={busy === reward.id} onUnlock={() => void unlock(reward.id)} />
                  )}
                  <Link href="/map" className="text-sm font-semibold text-peach">
                    View on GTA Map
                  </Link>
                </InteractiveCard>
              </StaggerItem>
            );
          })}
        </StaggerList>
      )}
    </div>
  );
}

function SlideUnlock({ disabled, onUnlock }: { disabled: boolean; onUnlock: () => void }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  if (reduce) {
    return (
      <button type="button" disabled={disabled} onClick={onUnlock} className="h-12 rounded-full bg-brand text-sm font-bold text-ink disabled:opacity-50">
        Claim coupon
      </button>
    );
  }
  return (
    <div className="relative h-12 overflow-hidden rounded-full border border-white/10 bg-white/[0.04]">
      <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs tracking-wide text-soft">Slide to unlock</span>
      <motion.button
        type="button"
        aria-label="Slide to unlock the coupon"
        disabled={disabled}
        drag="x"
        dragConstraints={{ left: 0, right: 168 }}
        dragElastic={0.04}
        style={{ x }}
        onDragEnd={(_, info) => {
          if (info.offset.x > 130) onUnlock();
          void animate(x, 0, { type: "spring", stiffness: 420, damping: 32 });
        }}
        className="absolute top-1 left-1 h-10 rounded-full bg-brand px-4 text-xs font-bold text-ink"
      >
        Claim
      </motion.button>
    </div>
  );
}
