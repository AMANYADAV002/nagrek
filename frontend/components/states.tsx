export function Loading() {
  return <p className="text-sm text-[#8e9488]">Loading the local API.</p>;
}

export function Unavailable() {
  return (
    <div className="border border-[#2c332c] bg-[#141816] px-4 py-6">
      <p className="text-sm text-[#b08948]">API unavailable</p>
      <p className="mt-2 max-w-xl text-sm leading-6 text-[#8e9488]">
        The QUANTNEXUS API is not responding. This page calls its own origin, and the server
        forwards /health and /api to 127.0.0.1:8000. Nothing on this page is filled in with a
        substitute price or profit.
      </p>
    </div>
  );
}

export function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="border border-dashed border-[#2c332c] px-4 py-8">
      <p className="text-sm text-[#b08948]">{title}</p>
      <p className="mt-2 max-w-xl text-sm leading-6 text-[#8e9488]">{detail}</p>
    </div>
  );
}

export function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[11rem_1fr] gap-3 border-b border-[#2c332c] py-2 text-sm">
      <dt className="text-[#8e9488]">{label}</dt>
      <dd className="mono break-words text-[#e4e0d4]">{value}</dd>
    </div>
  );
}
