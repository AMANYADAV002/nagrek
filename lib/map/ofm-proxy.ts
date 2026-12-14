const ROOTS = new Set(["planet", "sprites", "natural_earth", "styles", "fonts"]);

/** A same-origin path under the OpenFreeMap hosts this map actually uses. */
export function safeOfmPath(parts: readonly string[]): string | null {
  if (parts.length === 0 || parts.length > 8) return null;
  const decoded: string[] = [];
  for (const part of parts) {
    if (!part || part === "." || part === ".." || /[\\/%?#]/.test(part)) return null;
    if (!/^[\w .@+-]+$/.test(part)) return null;
    decoded.push(part);
  }
  if (!ROOTS.has(decoded[0])) return null;
  return decoded.join("/");
}
