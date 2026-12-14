import { safeOfmPath } from "@/lib/map/ofm-proxy";

export const runtime = "nodejs";

const UPSTREAM = "https://tiles.openfreemap.org";
const MAX_BYTES = 8_000_000;
const tileCache = new Map<string, { type: string; body: ArrayBuffer }>();

function rememberTile(key: string, type: string, body: ArrayBuffer) {
  tileCache.delete(key);
  tileCache.set(key, { type, body });
  while (tileCache.size > 400) {
    const oldest = tileCache.keys().next().value;
    if (!oldest) break;
    tileCache.delete(oldest);
  }
}

function wantsJson(joined: string, contentType: string) {
  return contentType.includes("json") || joined === "planet" || joined.startsWith("styles/") || joined.endsWith(".json");
}

/** Serves the OpenFreeMap style and tiles from this site, so a browser that blocks the tile host can still draw. */
export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const joined = safeOfmPath(path);
  if (!joined) return new Response("Not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const cached = tileCache.get(joined);
  if (cached) {
    return new Response(cached.body.slice(0), {
      headers: { "Content-Type": cached.type, "Cache-Control": "public, max-age=86400" },
    });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${UPSTREAM}/${joined}`, {
      headers: { "User-Agent": "Nagrek/1.0 (local map; founder@nagrek.com)", Accept: "*/*" },
      signal: AbortSignal.timeout(12_000),
      redirect: "follow",
    });
  } catch {
    return new Response("The map tiles could not be reached.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (!upstream.ok || !upstream.url.startsWith(`${UPSTREAM}/`)) {
    return new Response(null, { status: upstream.ok ? 502 : upstream.status });
  }

  const declared = Number(upstream.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    return new Response("The map tiles could not be reached.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
  if (wantsJson(joined, contentType)) {
    const body = (await upstream.text()).replaceAll(UPSTREAM, "/api/ofm");
    if (body.length > MAX_BYTES) {
      return new Response("The map tiles could not be reached.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    return new Response(body, {
      headers: {
        "Content-Type": contentType.includes("json") ? contentType : "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) {
    return new Response("The map tiles could not be reached.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  rememberTile(joined, contentType, body);
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
