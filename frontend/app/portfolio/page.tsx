"use client";

import { FormEvent, useState } from "react";
import { Empty, Field, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";
import { postJson } from "@/lib/api";

type Portfolio = {
  status: string;
  reason?: string;
  cash: string | null;
  positions: { symbol: string; quantity: number; average_cost: string }[];
  performance: null;
  ledger_note?: string;
  fees?: string;
  realized_gross?: string;
};

export default function PortfolioPage() {
  const state = useApi<Portfolio>("/api/portfolio");
  const [cash, setCash] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await postJson("/api/portfolio/initialize", { cash });
      window.location.reload();
    } catch {
      setMessage("The ledger was not opened. Check the API and the cash string.");
    }
  }

  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  const book = state.data;

  return (
    <section>
      <h1 className="text-lg">Portfolio</h1>
      {book.status === "empty" ? (
        <div className="mt-6">
          <Empty title="No ledger" detail={book.reason ?? "No portfolio ledger has been initialized."} />
          <dl className="mt-4 max-w-xl">
            <Field label="Cash" value="null" />
            <Field label="Performance" value="null" />
          </dl>
        </div>
      ) : (
        <div className="mt-6 max-w-xl">
          <p className="text-sm text-[#8e9488]">{book.ledger_note}</p>
          <dl className="mt-4">
            <Field label="Status" value={book.status} />
            <Field label="Cash" value={book.cash ?? "null"} />
            <Field label="Fees" value={book.fees ?? "null"} />
            <Field label="Realized gross" value={book.realized_gross ?? "null"} />
            <Field label="Performance" value="null" />
          </dl>
          {book.positions.length === 0 ? (
            <div className="mt-4">
              <Empty title="No positions" detail="The ledger has no open positions." />
            </div>
          ) : (
            <ul className="mt-4 text-sm">
              {book.positions.map((position) => (
                <li key={position.symbol} className="mono border-b border-[#2c332c] py-2">
                  {position.symbol} {position.quantity} @ {position.average_cost}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {book.status === "empty" && (
        <form onSubmit={onSubmit} className="mt-6 max-w-md">
          <p className="text-sm text-[#8e9488]">
            Opening a ledger records the cash string you type. It does not create a profit figure.
          </p>
          <input
            className="mt-3 w-full border border-[#2c332c] bg-[#141816] px-3 py-2 text-sm"
            placeholder="1000000.00"
            value={cash}
            onChange={(event) => setCash(event.target.value)}
          />
          <button className="mt-3 border border-[#b08948] px-3 py-2 text-sm text-[#b08948]" type="submit">
            Open ledger
          </button>
          {message && <p className="mt-2 text-sm text-[#b85c4a]">{message}</p>}
        </form>
      )}
    </section>
  );
}
