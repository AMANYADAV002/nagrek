"use client";

import { Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";
import { postJson } from "@/lib/api";

type Risk = {
  available: boolean;
  kill_switch: boolean;
  circuit_breaker_latched: boolean;
  reconciliation: string;
  live_trading_enabled: boolean;
  live_broker_wired: boolean;
  limits: Record<string, string>;
  pnl_window: string;
};

export default function RiskPage() {
  const state = useApi<Risk>("/api/risk/status");

  async function trip() {
    try {
      await postJson("/api/risk/kill", {});
      window.location.reload();
    } catch {
      window.alert("API unavailable. The kill switch was not changed.");
    }
  }

  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  const risk = state.data;

  return (
    <section>
      <h1 className="text-lg">Risk Guardian</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#8e9488]">{risk.pnl_window}</p>
      <dl className="mt-6 max-w-xl">
        <Field label="Available" value={String(risk.available)} />
        <Field label="Kill switch" value={String(risk.kill_switch)} />
        <Field label="Circuit breaker" value={String(risk.circuit_breaker_latched)} />
        <Field label="Reconciliation" value={risk.reconciliation} />
        <Field label="Live trading flag" value={String(risk.live_trading_enabled)} />
        <Field label="Live broker wired" value={String(risk.live_broker_wired)} />
        {Object.entries(risk.limits).map(([key, value]) => (
          <Field key={key} label={key} value={value} />
        ))}
      </dl>
      <button className="mt-6 border border-[#b85c4a] px-3 py-2 text-sm text-[#b85c4a]" type="button" onClick={trip}>
        Trip kill switch
      </button>
    </section>
  );
}
