"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Chip } from "@/components/glass/chip";
import { GlassCard } from "@/components/glass/glass-card";
import { PulseButton } from "@/components/ui/MotionPrimitives";
import { saveOnboarding } from "@/lib/actions/account";
import { cravingEmoji, cuisineChips } from "@/lib/data/cravings";
import { updateSession } from "@/lib/mock/session";
import { backendEnabled } from "@/lib/supabase/env";
import { purseTier } from "@/lib/matching/purse";
import { syncBackend } from "@/lib/db/remote";
import type { Preferences } from "@/lib/types";

const STATUS_KEY = "nagrek-craving-now";
const cravingListeners = new Set<() => void>();

function subscribeCraving(listener: () => void) {
  cravingListeners.add(listener);
  return () => cravingListeners.delete(listener);
}

function cravingNow() {
  return window.sessionStorage.getItem(STATUS_KEY) === "1";
}

function setCravingNow(on: boolean) {
  window.sessionStorage.setItem(STATUS_KEY, on ? "1" : "0");
  cravingListeners.forEach((listener) => listener());
}

export function CravingSetup({ prefs }: { prefs: Preferences }) {
  const live = useSyncExternalStore(subscribeCraving, cravingNow, () => false);

  function patch(next: Preferences) {
    updateSession({ preferences: next });
  }

  function persist() {
    if (!backendEnabled()) {
      toast.success("Cravings saved on this device.");
      return;
    }
    syncBackend(() => saveOnboarding({ ...prefs, adult: true, respectful: true }));
  }

  function toggleFood(food: string) {
    const has = prefs.foodInterests.includes(food);
    const foodInterests = has ? prefs.foodInterests.filter((item) => item !== food) : [...prefs.foodInterests, food];
    if (!foodInterests.length) return toast.error("Keep at least one craving.");
    if (foodInterests.length > 10) return toast.error("Up to 10 cravings.");
    patch({ ...prefs, foodInterests });
  }

  function setTop(top: number) {
    const min = Math.min(prefs.budget[0], top - 50);
    patch({ ...prefs, budget: [Math.max(0, min), top] });
  }

  return (
    <GlassCard className="space-y-5 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">Craving right now</h2>
          <p className="text-sm text-soft">A pulse on this device while you are looking for a table.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={live}
          onClick={() => setCravingNow(!live)}
          className={`relative h-7 w-12 rounded-full transition-colors ${live ? "bg-brand" : "bg-white/15"}`}
        >
          <span className={`absolute top-1 size-5 rounded-full bg-cream transition-transform ${live ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
      {live && (
        <p className="flex items-center gap-2 text-sm text-peach">
          <span className="relative grid size-3 place-items-center" aria-hidden>
            <span className="absolute size-3 animate-pulse-ring rounded-full bg-peach/70" />
            <span className="size-2 rounded-full bg-peach" />
          </span>
          Available for a table
        </p>
      )}
      <div>
        <h3 className="mb-3 text-sm font-medium">Live cravings</h3>
        <div className="flex flex-wrap gap-2">
          {cuisineChips.map((food) => (
            <Chip key={food} selected={prefs.foodInterests.includes(food)} onClick={() => toggleFood(food)}>
              {cravingEmoji[food] ?? "🍽️"} {food}
            </Chip>
          ))}
        </div>
      </div>
      <label className="block text-sm">
        <span className="mb-2 flex items-center justify-between">
          Food purse
          <span className="text-peach">{purseTier(prefs.budget)} · up to ₹{prefs.budget[1]}</span>
        </span>
        <input
          type="range"
          min={100}
          max={4000}
          step={50}
          value={prefs.budget[1]}
          onChange={(event) => setTop(Number(event.target.value))}
          className="w-full accent-[#ff7e5f]"
          aria-label="Food purse ceiling"
        />
      </label>
      <PulseButton className="h-11 px-5 text-sm" onClick={persist}>
        Save cravings
      </PulseButton>
    </GlassCard>
  );
}
