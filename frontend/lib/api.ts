// Empty by default so the browser calls the command center's own origin.
// next.config.mjs forwards /health and /api to 127.0.0.1:8000 on the same machine.
export const apiBase = process.env.NEXT_PUBLIC_QUANTNEXUS_API ?? "";

export async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as T;
  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }
  return payload;
}
