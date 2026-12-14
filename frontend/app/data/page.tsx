"use client";

import { useState } from "react";
import { PriceChart } from "@/components/price-chart";
import { SimulationLabel } from "@/components/simulation-label";
import { Empty, Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";
import { getJson } from "@/lib/api";

type Status = { mode: string; network: string; requires_network: boolean; bars_loaded: number; note: string };
type Fixture = {
  synthetic: boolean;
  disclaimer: string;
  symbol: string;
  bars: { time: string; open: string; high: string; low: string; close: string; volume: number }[];
};

export default function DataPage() {
  const status = useApi<Status>("/api/data/status");
  const [fixture, setFixture] = useState<Fixture | null>(null);
  const [error, setError] = useState("");
  const [loadedCount, setLoadedCount] = useState<number | null>(null);
  const [loadedNote, setLoadedNote] = useState<string | null>(null);

  async function loadFixture() {
    try {
      const loaded = await getJson<Fixture>("/api/data/synthetic");
      const next = await getJson<Status>("/api/data/status");
      setFixture(loaded);
      setLoadedCount(next.bars_loaded);
      setLoadedNote(next.note);
      setError("");
    } catch {
      setError("The synthetic fixture could not be loaded. No prices were substituted.");
    }
  }

  if (status.status === "loading") return <Loading />;
  if (status.status === "unavailable") return <Unavailable />;

  return (
    <section>
      <h1 className="text-lg">Market Data</h1>
      <dl className="mt-6 max-w-xl">
        <Field label="Mode" value={status.data.mode} />
        <Field label="Network" value={status.data.network} />
        <Field label="Requires network" value={String(status.data.requires_network)} />
        <Field label="Bars loaded" value={String(loadedCount ?? status.data.bars_loaded)} />
        <Field label="Note" value={loadedNote ?? status.data.note} />
      </dl>
      {!fixture && (
        <div className="mt-6">
          <Empty
            title="No chart"
            detail="No series is loaded. Index levels are not estimated. The chart appears only after you load the labeled synthetic fixture."
          />
          <button className="mt-4 border border-[#b08948] px-3 py-2 text-sm text-[#b08948]" type="button" onClick={loadFixture}>
            Load labeled synthetic fixture
          </button>
          {error && <p className="mt-2 text-sm text-[#b85c4a]">{error}</p>}
        </div>
      )}
      {fixture && (
        <div className="mt-6">
          <SimulationLabel />
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#b08948]">{fixture.disclaimer}</p>
          <p className="mt-2 text-xs text-[#8e9488]">
            {fixture.symbol} · synthetic {String(fixture.synthetic)} · the chart converts decimal strings to display numbers only
          </p>
          {fixture.bars.length > 0 ? <PriceChart bars={fixture.bars} /> : <Empty title="Empty fixture" detail="The fixture returned no bars." />}
          <div className="mt-4 max-h-64 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#8e9488]">
                <tr>
                  {["Time", "Open", "High", "Low", "Close", "Volume"].map((heading) => (
                    <th key={heading} className="py-1 pr-3 font-normal">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="mono">
                {fixture.bars.map((bar) => (
                  <tr key={bar.time}>
                    <td className="py-1 pr-3">{bar.time}</td>
                    <td className="py-1 pr-3">{bar.open}</td>
                    <td className="py-1 pr-3">{bar.high}</td>
                    <td className="py-1 pr-3">{bar.low}</td>
                    <td className="py-1 pr-3">{bar.close}</td>
                    <td className="py-1 pr-3">{bar.volume}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
