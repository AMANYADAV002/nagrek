"use client";

import { FormEvent, useState } from "react";
import { Empty, Loading, Unavailable } from "@/components/states";
import { useApi } from "@/components/use-api";
import { postJson } from "@/lib/api";

type Concept = { title: string; source: string; concept: string; tags: string[]; origin_filename: string };
type Payload = { concepts: Concept[] };

export default function ResearchPage() {
  const state = useApi<Payload>("/api/research/concepts");
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");
  const [concept, setConcept] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const content = `title: ${title}\nsource: ${source}\nconcept: ${concept}\n`;
    try {
      const result = await postJson<{ stored: Concept[]; rejected: string[] }>("/api/research/ingest", {
        filename: "note.md",
        content,
      });
      setMessage(result.rejected[0] ?? (result.stored.length ? "Stored one short concept." : "Nothing stored."));
      setTitle("");
      setSource("");
      setConcept("");
      window.location.reload();
    } catch {
      setMessage("API unavailable. The note was not stored.");
    }
  }

  return (
    <section>
      <h1 className="text-lg">Research</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#8e9488]">
        Short original notes only. A concept longer than 400 characters is rejected and is not stored.
        PDF is not accepted in this build.
      </p>
      {state.status === "loading" && <div className="mt-6"><Loading /></div>}
      {state.status === "unavailable" && <div className="mt-6"><Unavailable /></div>}
      {state.status === "ok" && state.data.concepts.length === 0 && (
        <div className="mt-6">
          <Empty title="No concepts stored" detail="The library is empty. Paste a short note below if you want to keep one." />
        </div>
      )}
      {state.status === "ok" && state.data.concepts.length > 0 && (
        <ul className="mt-6 max-w-2xl space-y-4">
          {state.data.concepts.map((item) => (
            <li key={`${item.title}-${item.concept}`} className="border border-[#2c332c] px-4 py-3">
              <p className="text-sm">{item.title}</p>
              <p className="mt-1 text-xs text-[#8e9488]">{item.source} · {item.origin_filename}</p>
              <p className="mt-2 text-sm leading-6">{item.concept}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="mt-8 max-w-xl space-y-3">
        <input className="w-full border border-[#2c332c] bg-[#141816] px-3 py-2 text-sm" placeholder="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
        <input className="w-full border border-[#2c332c] bg-[#141816] px-3 py-2 text-sm" placeholder="Source" value={source} onChange={(event) => setSource(event.target.value)} />
        <textarea className="h-24 w-full border border-[#2c332c] bg-[#141816] px-3 py-2 text-sm" placeholder="Concept, one short paragraph" value={concept} onChange={(event) => setConcept(event.target.value)} />
        <button className="border border-[#b08948] px-3 py-2 text-sm text-[#b08948]" type="submit">Store note</button>
        {message && <p className="text-sm text-[#8e9488]">{message}</p>}
      </form>
    </section>
  );
}
