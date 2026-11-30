"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { redirectFor, type Requirement } from "@/lib/guards";
import { snapshotOf, useSession } from "@/lib/mock/session";
import { whenRouterReady } from "@/lib/nav";
import { FullScreenLoader } from "@/components/glass/states";

/**
 * Client-side route guard for Phase 1 (mock session).
 * TODO(phase-2): proxy.ts enforces the same rules server-side with Supabase.
 */
export function Guard({ need, children }: { need: Requirement; children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const target = session ? redirectFor(need, snapshotOf(session)) : null;

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    // Calling the router before it has started throws, and Next then reloads the tab.
    whenRouterReady(() => {
      if (!cancelled) router.replace(target);
    });
    return () => {
      cancelled = true;
    };
  }, [target, router]);

  if (!session || target) return <FullScreenLoader />;
  return <>{children}</>;
}
