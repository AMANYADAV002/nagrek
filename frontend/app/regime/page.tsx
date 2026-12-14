"use client";

import { Empty, Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Regime = { regime: string; indices: unknown[]; levels: null; reason: string };

export default function RegimePage() {
  const state = useApi<Regime>("/api/regime");
  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  const regime = state.data;
  return (
    <section>
      <h1 className="text-lg">Regime</h1>
      {regime.regime === "unknown" && (
        <div className="mt-6">
          <Empty title="Regime unknown" detail={regime.reason} />
        </div>
      )}
      <dl className="mt-6 max-w-xl">
        <Field label="Regime" value={regime.regime} />
        <Field label="Indices" value={regime.indices.length === 0 ? "none" : String(regime.indices.length)} />
        <Field label="Levels" value={regime.levels === null ? "null" : "present"} />
      </dl>
    </section>
  );
}
