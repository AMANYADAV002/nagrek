"use client";

import { usePathname } from "next/navigation";
import { AppNav } from "@/components/layout/app-nav";

/** App chrome. The tactical map fills the space beside the left rail. */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const map = usePathname() === "/map";
  return (
    <div className="min-h-dvh">
      <AppNav />
      <main id="main" className={map ? "h-[calc(100dvh-4rem)]" : "mx-auto w-full max-w-6xl px-4 pt-6 pb-12 md:px-8"}>
        {children}
      </main>
    </div>
  );
}
