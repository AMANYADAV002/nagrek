"use client";

import { Empty, Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Costs = { status: string; schedules: unknown[]; note: string };

export default function CostsPage() {
  const state = useApi<Costs>("/api/costs");
  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  return (
    <section>
      <h1 className="text-lg">Costs</h1>
      {state.data.schedules.length === 0 && (
        <div className="mt-6">
          <Empty title="No charge schedule" detail={state.data.note} />
        </div>
      )}
      <dl className="mt-6 max-w-xl">
        <Field label="Status" value={state.data.status} />
        <Field label="Schedules" value={String(state.data.schedules.length)} />
      </dl>
    </section>
  );
}
