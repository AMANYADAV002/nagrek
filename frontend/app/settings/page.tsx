"use client";

import { Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Settings = {
  live_trading_enabled: boolean;
  live_broker_wired: boolean;
  effective_mode: string;
  database: { dialect: string; password: null };
};

export default function SettingsPage() {
  const state = useApi<Settings>("/api/settings");
  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  return (
    <section>
      <h1 className="text-lg">Settings</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#8e9488]">
        Public process flags only. Database passwords are not returned.
      </p>
      <dl className="mt-6 max-w-xl">
        <Field label="Live trading flag" value={String(state.data.live_trading_enabled)} />
        <Field label="Live broker wired" value={String(state.data.live_broker_wired)} />
        <Field label="Effective mode" value={state.data.effective_mode} />
        <Field label="Database dialect" value={state.data.database.dialect} />
        <Field label="Database password" value="null" />
      </dl>
    </section>
  );
}
