"use client";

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

export default function CommandPage() {
  const health = useApi<Health>("/health");
  const regime = useApi<Regime>("/api/regime");
  const risk = useApi<Risk>("/api/risk/status");
  const strategies = useApi<Strategies>("/api/strategies");
  const portfolio = useApi<Portfolio>("/api/portfolio");
  const data = useApi<DataStatus>("/api/data/status");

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
    </section>
  );
}
