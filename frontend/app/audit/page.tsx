"use client";

import { Empty, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";

type Event = {
  event_time: string;
  action: string;
  entity_type: string;
  entity_id: string;
  event_hash: string;
  payload: Record<string, unknown>;
};

export default function AuditPage() {
  const state = useApi<{ events: Event[] }>("/api/audit");
  if (state.status === "loading") return <Loading />;
  if (state.status === "unavailable") return <Unavailable />;
  if (state.data.events.length === 0) {
    return (
      <section>
        <h1 className="text-lg">Audit</h1>
        <div className="mt-6">
          <Empty title="No audit events" detail="The in-memory trail is empty for this process." />
        </div>
      </section>
    );
  }
  return (
    <section>
      <h1 className="text-lg">Audit</h1>
      <ul className="mt-6 max-w-3xl space-y-3 text-sm">
        {state.data.events.map((event) => (
          <li key={event.event_hash} className="border-b border-[#2c332c] py-2">
            <p className="mono text-xs text-[#8e9488]">{event.event_time}</p>
            <p className="mt-1">{event.action} · {event.entity_type} · {event.entity_id}</p>
            <p className="mono mt-1 text-xs text-[#8e9488]">{JSON.stringify(event.payload)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
