"use client";

import { SimulationLabel } from "@/components/simulation-label";
import { Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Health = {
  status: string;
  service: string;
  version: string;
  live_trading_enabled: boolean;
  live_broker_wired: boolean;
  effective_mode: string;
  kill_switch: boolean;
  database: { dialect: string; connected: boolean };
};

type Regime = { regime: string; reason: string };
type Risk = { available: boolean; reconciliation: string; kill_switch: boolean };
type Strategies = { strategies: { name: string }[] };
type Portfolio = { status: string; performance: null };
type DataStatus = { mode: string; network: string; bars_loaded: number; note: string };
type BacktestRun = {
  strategy: string;
  disposition: string;
  profit_claim: boolean;
  promoted: boolean;
  fail_closed: boolean;
  net_pnl: string;
};
type Backtest = {
  label: string;
  seed: number;
  live_pnl: null;
  index_levels: null;
  runs: BacktestRun[];
};

export default function CommandPage() {
  const health = useApi<Health>("/health");
  const regime = useApi<Regime>("/api/regime");
  const risk = useApi<Risk>("/api/risk/status");
  const strategies = useApi<Strategies>("/api/strategies");
  const portfolio = useApi<Portfolio>("/api/portfolio");
  const data = useApi<DataStatus>("/api/data/status");
  const backtest = useApi<Backtest>("/api/backtests/synthetic");

  if (health.status === "loading") return <Loading />;
  if (health.status === "unavailable") return <Unavailable />;

  return (
    <section>
      <h1 className="text-lg">Command</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#8e9488]">
        Local paper console. Figures below are fields returned by the API. Missing services stay blank.
      </p>
      <dl className="mt-6 max-w-2xl">
        <Field label="Service" value={health.data.service} />
        <Field label="Version" value={health.data.version} />
        <Field label="Effective mode" value={health.data.effective_mode} />
        <Field label="Live trading flag" value={String(health.data.live_trading_enabled)} />
        <Field label="Live broker wired" value={String(health.data.live_broker_wired)} />
        <Field label="Kill switch" value={String(health.data.kill_switch)} />
        <Field label="Database dialect" value={health.data.database.dialect} />
        <Field label="Database connected" value={String(health.data.database.connected)} />
        <Field label="Regime" value={regime.status === "ok" ? regime.data.regime : regime.status} />
        <Field label="Risk guardian" value={risk.status === "ok" ? String(risk.data.available) : risk.status} />
        <Field
          label="Reconciliation"
          value={risk.status === "ok" ? risk.data.reconciliation : risk.status}
        />
        <Field
          label="Strategies"
          value={strategies.status === "ok" ? String(strategies.data.strategies.length) : strategies.status}
        />
        <Field
          label="Portfolio"
          value={portfolio.status === "ok" ? portfolio.data.status : portfolio.status}
        />
        <Field
          label="Market data"
          value={data.status === "ok" ? `${data.data.bars_loaded} local bars, ${data.data.network}` : data.status}
        />
      </dl>
      <div className="mt-8 max-w-2xl">
        <SimulationLabel />
        {backtest.status === "loading" && <p className="mt-3 text-sm text-[#8e9488]">Loading the simulation.</p>}
        {backtest.status === "unavailable" && (
          <p className="mt-3 text-sm text-[#8e9488]">Simulation endpoint unavailable. No live P&L is substituted.</p>
        )}
        {backtest.status === "ok" && (
          <dl className="mt-4">
            <Field label="Label" value={backtest.data.label} />
            <Field label="Seed" value={String(backtest.data.seed)} />
            <Field label="Strategy" value={backtest.data.runs[0]?.strategy ?? "none"} />
            <Field label="Disposition" value={backtest.data.runs[0]?.disposition ?? "none"} />
            <Field label="Profit claim" value={String(backtest.data.runs[0]?.profit_claim ?? false)} />
            <Field label="Promoted" value={String(backtest.data.runs[0]?.promoted ?? false)} />
            <Field label="Fail closed" value={String(backtest.data.runs[0]?.fail_closed ?? true)} />
            <Field label="Simulation sample net" value={backtest.data.runs[0]?.net_pnl ?? "null"} />
            <Field label="Live P&L" value={backtest.data.live_pnl === null ? "null" : "present"} />
            <Field label="Index levels" value={backtest.data.index_levels === null ? "null" : "present"} />
          </dl>
        )}
      </div>
    </section>
  );
}
