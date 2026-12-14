"use client";

import { SimulationLabel } from "@/components/simulation-label";
import { Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";
import { postJson } from "@/lib/api";

type Simulation = {
  label: string;
  runs: { rejected_count: number; fail_closed: boolean; promoted: boolean }[];
};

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
  const simulation = useApi<Simulation>("/api/backtests/synthetic");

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
      <div className="mt-8 max-w-xl">
        <SimulationLabel />
        <p className="mt-3 text-sm leading-6 text-[#8e9488]">
          The synthetic backtest uses this guardian. A rejected order is not filled. This block is not a live P&L.
        </p>
        {simulation.status === "ok" && (
          <dl className="mt-3">
            <Field label="Label" value={simulation.data.label} />
            <Field
              label="Rejected orders"
              value={String(simulation.data.runs.reduce((sum, run) => sum + run.rejected_count, 0))}
            />
            <Field
              label="Fail closed"
              value={String(simulation.data.runs.some((run) => run.fail_closed))}
            />
            <Field
              label="Promoted"
              value={String(simulation.data.runs.some((run) => run.promoted))}
            />
          </dl>
        )}
        {simulation.status === "unavailable" && (
          <p className="mt-3 text-sm text-[#8e9488]">Simulation endpoint unavailable. Risk status above is unchanged.</p>
        )}
      </div>
    </section>
  );
}
