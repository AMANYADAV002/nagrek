"use client";

import { SimulationLabel } from "@/components/simulation-label";
import { Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Strategy = {
  name: string;
  source: string;
  hypothesis: string;
  rules: string;
  status: string;
  validation: string;
  parameters: Record<string, string | number>;
};

type Run = {
  strategy: string;
  label: string;
  synthetic: boolean;
  fill_count: number;
  rejected_count: number;
  gross_pnl: string;
  costs: string;
  net_pnl: string;
  disposition: string;
  profit_claim: boolean;
  promoted: boolean;
  promotion: string;
  fail_closed: boolean;
  regime: string;
  regime_confidence: string;
  abstained: boolean;
  seed: number;
};

type Backtest = {
  label: string;
  disclaimer: string;
  seed: number;
  live_pnl: null;
  index_levels: null;
  profit_claim: boolean;
  runs: Run[];
};

export default function StrategiesPage() {
  const listed = useApi<{ strategies: Strategy[] }>("/api/strategies");
  const runs = useApi<Backtest>("/api/backtests/synthetic");

  if (listed.status === "loading") return <Loading />;
  if (listed.status === "unavailable") return <Unavailable />;

  return (
    <section>
      <h1 className="text-lg">Strategies</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#8e9488]">
        Specifications only. Validation status is the value returned by the API.
      </p>
      <div className="mt-6 space-y-8">
        {listed.data.strategies.map((item) => (
          <article key={item.name} className="max-w-3xl border border-[#2c332c] px-4 py-3">
            <h2 className="text-sm">{item.name}</h2>
            <dl className="mt-3">
              <Field label="Source" value={item.source} />
              <Field label="Status" value={item.status} />
              <Field label="Validation" value={item.validation} />
              <Field label="Hypothesis" value={item.hypothesis} />
              <Field label="Rules" value={item.rules} />
              <Field label="Parameters" value={JSON.stringify(item.parameters)} />
            </dl>
          </article>
        ))}
      </div>
      <div className="mt-8 max-w-3xl">
        <SimulationLabel />
        {runs.status === "loading" && <div className="mt-3"><Loading /></div>}
        {runs.status === "unavailable" && <div className="mt-3"><Unavailable /></div>}
        {runs.status === "ok" && (
          <div className="mt-4 border border-[#b08948] px-4 py-4">
            <p className="text-sm leading-6 text-[#e4e0d4]">{runs.data.disclaimer}</p>
            <dl className="mt-3">
              <Field label="Label" value={runs.data.label} />
              <Field label="Seed" value={String(runs.data.seed)} />
              <Field label="Live P&L" value={runs.data.live_pnl === null ? "null" : "present"} />
              <Field label="Index levels" value={runs.data.index_levels === null ? "null" : "present"} />
              <Field label="Profit claim" value={String(runs.data.profit_claim)} />
            </dl>
            {runs.data.runs.map((run) => (
              <dl key={run.strategy} className="mt-4">
                <Field label="Strategy" value={run.strategy} />
                <Field label="Synthetic" value={String(run.synthetic)} />
                <Field label="Regime" value={run.regime} />
                <Field label="Abstained" value={String(run.abstained)} />
                <Field label="Fills" value={String(run.fill_count)} />
                <Field label="Rejected orders" value={String(run.rejected_count)} />
                <Field label="Fail closed" value={String(run.fail_closed)} />
                <Field label="Disposition" value={run.disposition} />
                <Field label="Promotion" value={run.promotion} />
                <Field label="Promoted" value={String(run.promoted)} />
                <Field label="Simulation sample gross" value={run.gross_pnl} />
                <Field label="Simulation sample costs" value={run.costs} />
                <Field label="Simulation sample net" value={run.net_pnl} />
              </dl>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
