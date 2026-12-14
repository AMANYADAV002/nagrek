"use client";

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
  synthetic: boolean;
  disclaimer: string;
  round_trips: number;
  sample_gross_pnl: string;
  sample_costs: string;
  sample_net_pnl: string;
  disposition: string;
  profit_claim: boolean;
  fixture_rates: boolean;
  signal_count: number;
};

export default function StrategiesPage() {
  const listed = useApi<{ strategies: Strategy[] }>("/api/strategies");
  const runs = useApi<{ disclaimer: string; runs: Run[] }>("/api/strategies/synthetic-runs");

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
      <div className="mt-8 max-w-3xl border border-[#b08948] px-4 py-4">
        <p className="text-sm text-[#b08948]">Synthetic fixture sample</p>
        {runs.status === "loading" && <div className="mt-3"><Loading /></div>}
        {runs.status === "unavailable" && <div className="mt-3"><Unavailable /></div>}
        {runs.status === "ok" && (
          <>
            <p className="mt-2 text-sm leading-6 text-[#e4e0d4]">{runs.data.disclaimer}</p>
            {runs.data.runs.map((run) => (
              <dl key={run.strategy} className="mt-4">
                <Field label="Strategy" value={run.strategy} />
                <Field label="Synthetic" value={String(run.synthetic)} />
                <Field label="Fixture rates" value={String(run.fixture_rates)} />
                <Field label="Signals" value={String(run.signal_count)} />
                <Field label="Round trips" value={String(run.round_trips)} />
                <Field label="Disposition" value={run.disposition} />
                <Field label="Profit claim" value={String(run.profit_claim)} />
                <Field label="Sample gross" value={run.sample_gross_pnl} />
                <Field label="Sample costs" value={run.sample_costs} />
                <Field label="Sample net" value={run.sample_net_pnl} />
              </dl>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
