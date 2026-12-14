"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clock, Compass, Flame, Heart, Home, ListChecks, LogOut, Map, MapPinCheck, Menu, Phone, Radar, Sparkles, Ticket, User, Users, X,
} from "lucide-react";
import { Wordmark } from "@/components/brand/wordmark";
import { LayeredAvatar } from "@/components/avatar/layered-avatar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { getPlan } from "@/lib/config/plans";
import { useSession } from "@/lib/mock/session";
import { signOutEverywhere } from "@/lib/db/remote";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/match", label: "Match", icon: Radar },
  { href: "/call", label: "Call", icon: Phone },
  { href: "/map", label: "Map", icon: Map },
  { href: "/coupons", label: "Coupons", icon: Ticket },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/history", label: "History", icon: Clock },
  { href: "/stories", label: "Stories", icon: Sparkles },
  { href: "/streak", label: "Streak", icon: Flame },
  { href: "/connections", label: "People", icon: Users },
  { href: "/visits", label: "Visits", icon: MapPinCheck },
  { href: "/explore", label: "Explore places", icon: Compass },
  { href: "/wishlist", label: "Wish list", icon: ListChecks },
  { href: "/avatar", label: "Avatar studio", icon: Heart },
];

function isActive(pathname: string, href: string) {
  if (href === "/call") return pathname === "/call";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppNav() {
  const pathname = usePathname();
  const session = useSession();
  const plan = getPlan(session?.plan);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const setOpen = useCallback((next: boolean | ((value: boolean) => boolean)) => {
    setOpenPath((current) => {
      const isOpen = current === pathname;
      const value = typeof next === "function" ? next(isOpen) : next;
      return value ? pathname : null;
    });
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setOpen(false)}
        aria-hidden={!open}
      />
      <aside
        id="app-menu"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-white/8 bg-ink shadow-2xl transition-transform duration-300 ease-out",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <Wordmark href="/dashboard" className="text-xl" />
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-full text-soft hover:bg-white/5 hover:text-cream">
            <X className="size-4" />
          </button>
        </div>
        <nav aria-label="Pages" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#efd19c]",
                  active ? "bg-[#8f2948]/35 text-cream shadow-[inset_3px_0_0_#efd19c]" : "text-soft hover:bg-white/5 hover:text-cream",
                )}
              >
                <Icon className="size-4 text-peach" aria-hidden />
                {label}
              </Link>
            );
          })}
          {session?.user && (
            <button
              type="button"
              onClick={() => void signOutEverywhere()}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-soft hover:bg-white/5 hover:text-cream"
            >
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          )}
        </nav>
        {session?.user && (
          <div className="flex items-center gap-3 border-t border-white/8 p-4">
            <div className="size-9 shrink-0">
              <LayeredAvatar config={session.avatar} title={session.user.name} />
            </div>
            <p className="min-w-0 text-sm">
              <span className="block truncate">{session.user.name}</span>
              <span className="text-xs text-peach">{plan ? `${plan.name} plan` : "No plan"}</span>
            </p>
          </div>
        )}
      </aside>

      <header className="sticky top-0 z-30 border-b border-[#efd19c]/15 bg-[#10090d]/80 shadow-[0_12px_40px_rgba(0,0,0,0.28)] backdrop-blur-xl">
        <div className="flex h-16 items-center gap-2 px-3 md:px-5">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="app-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
            className="grid size-11 place-items-center rounded-full text-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#efd19c]"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Wordmark href="/dashboard" className="text-xl" />
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </div>
      </header>
    </>
  );
}
