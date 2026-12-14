export type DatabaseState = "ok" | "error" | "not_configured";

/** Production must have a reachable database. Local development may run without one. */
export function healthReady(input: { nodeEnv: string | undefined; database: DatabaseState }): { status: "ok" | "degraded"; http: 200 | 503 } {
  if (input.nodeEnv === "production" && input.database !== "ok") return { status: "degraded", http: 503 };
  if (input.database === "error") return { status: "degraded", http: 503 };
  return { status: "ok", http: 200 };
}
