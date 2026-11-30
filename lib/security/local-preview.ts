const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Confirmed local accounts are a dev convenience. Production never qualifies,
 * and only the Host header is consulted. X-Forwarded-Host is attacker-controlled
 * on any proxy that forwards it.
 */
export function isLocalPreviewRequest(hostHeader: string | null, nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  if (nodeEnv === "production") return false;
  const first = (hostHeader ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first || first.includes("@") || first.includes("\\") || first.includes("/")) return false;
  let hostname = first;
  if (hostname.startsWith("[")) {
    const end = hostname.indexOf("]");
    if (end <= 1) return false;
    hostname = hostname.slice(1, end);
  } else {
    const port = hostname.lastIndexOf(":");
    if (port > 0) hostname = hostname.slice(0, port);
  }
  return LOOPBACK.has(hostname);
}
