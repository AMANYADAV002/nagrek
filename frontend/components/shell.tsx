"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApi } from "@/components/use-api";

const NAV = [
  ["/", "01", "Command"],
  ["/research", "02", "Research"],
  ["/strategies", "03", "Strategies"],
  ["/risk", "04", "Risk Guardian"],
  ["/orders", "05", "Paper Orders"],
  ["/portfolio", "06", "Portfolio"],
  ["/data", "07", "Market Data"],
  ["/regime", "08", "Regime"],
  ["/costs", "09", "Costs"],
  ["/audit", "10", "Audit"],
  ["/settings", "11", "Settings"],
] as const;

type Health = {
  effective_mode?: string;
  live_trading_enabled?: boolean;
  live_broker_wired?: boolean;
  kill_switch?: boolean;
};

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const health = useApi<Health>("/health");
  const mode = health.status === "ok" ? health.data.effective_mode ?? "unknown" : "api unavailable";
  const live = health.status === "ok" ? health.data.live_trading_enabled : null;
  const wired = health.status === "ok" ? health.data.live_broker_wired : null;

  return (
    <div className="min-h-screen bg-[#0c0f0c] text-[#e4e0d4]">
      <aside className="fixed inset-y-0 left-0 hidden w-56 border-r border-[#2c332c] bg-[#101410] md:block">
        <div className="px-4 py-5">
          <p className="text-[11px] tracking-[0.22em] text-[#b08948]">QUANTNEXUS</p>
          <p className="mt-1 text-[11px] text-[#8e9488]">NSE / BSE cash · paper</p>
        </div>
        <nav className="px-2">
          {NAV.map(([href, index, label]) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`mb-0.5 flex items-baseline gap-3 px-2 py-1.5 text-sm ${
                  active ? "bg-[#1b211c] text-[#e4e0d4]" : "text-[#8e9488] hover:text-[#e4e0d4]"
                }`}
              >
                <span className="mono text-[10px] text-[#b08948]">{index}</span>
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="md:pl-56">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[#2c332c] px-4 py-3 text-xs">
          <p className="mono text-[#b08948]">MODE {mode}</p>
          <p className="mono">{live === false ? "LIVE FLAG OFF" : live === true ? "LIVE FLAG SET, BROKER STILL UNWIRED" : "LIVE FLAG UNKNOWN"}</p>
          <p className="mono">{wired === false ? "LIVE BROKER NOT WIRED" : wired === true ? "LIVE BROKER WIRED" : "BROKER STATE UNKNOWN"}</p>
        </header>
        <nav className="flex gap-3 overflow-x-auto border-b border-[#2c332c] px-4 py-2 md:hidden">
          {NAV.map(([href, , label]) => (
            <Link key={href} href={href} className="shrink-0 text-xs text-[#8e9488]">
              {label}
            </Link>
          ))}
        </nav>
        <main className="px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
