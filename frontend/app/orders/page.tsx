"use client";

import { Empty, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Order = {
  id: string;
  state: string;
  symbol: string;
  side: string;
  quantity: number;
  filled_quantity: number;
  limit_price: string;
  mode: string;
  synthetic_data: boolean;
  rejection_reasons: string[];
};

export default function OrdersPage() {
  const state = useApi<{ orders: Order[] }>("/api/orders");
  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  if (state.data.orders.length === 0) {
    return (
      <section>
        <h1 className="text-lg">Paper Orders</h1>
        <div className="mt-6">
          <Empty
            title="No paper orders"
            detail="This session has no orders. The blotter does not show sample trades."
          />
        </div>
      </section>
    );
  }
  return (
    <section>
      <h1 className="text-lg">Paper Orders</h1>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-[#8e9488]">
            <tr>
              {["State", "Symbol", "Side", "Qty", "Filled", "Limit", "Mode", "Synthetic", "Reasons"].map((heading) => (
                <th key={heading} className="border-b border-[#2c332c] py-2 pr-3 font-normal">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="mono">
            {state.data.orders.map((order) => (
              <tr key={order.id}>
                <td className="py-2 pr-3">{order.state}</td>
                <td className="py-2 pr-3">{order.symbol}</td>
                <td className="py-2 pr-3">{order.side}</td>
                <td className="py-2 pr-3">{order.quantity}</td>
                <td className="py-2 pr-3">{order.filled_quantity}</td>
                <td className="py-2 pr-3">{order.limit_price}</td>
                <td className="py-2 pr-3">{order.mode}</td>
                <td className="py-2 pr-3">{String(order.synthetic_data)}</td>
                <td className="py-2 pr-3">{order.rejection_reasons.join("; ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
