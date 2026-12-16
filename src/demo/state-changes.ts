/**
 * Top-level change sets between two workspace states (or two record payloads).
 * Used so a small action transfers only the sections it changed: server to
 * database and server to browser. Comparison is by stable JSON, so object key
 * order never hides or invents a change.
 */
export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object")
    return JSON.stringify(value) ?? "null";
  if (Array.isArray(value))
    return `[${value.map((item) => (item === undefined ? "null" : stableJson(item))).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
}

export type StateChanges = {
  changes: Record<string, unknown>;
  removed: string[];
};

/** Keys of `next` whose content differs from `base`, plus keys that disappeared. */
export function topLevelChanges(base: object, next: object): StateChanges {
  const before = base as Record<string, unknown>,
    after = next as Record<string, unknown>;
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(after))
    if (
      value !== undefined &&
      (!(key in before) || stableJson(before[key]) !== stableJson(value))
    )
      changes[key] = value;
  const removed = Object.keys(before).filter(
    (key) => before[key] !== undefined && after[key] === undefined,
  );
  return { changes, removed };
}

export function applyTopLevelChanges<T extends object>(
  base: T,
  { changes, removed }: StateChanges,
): T {
  const next: Record<string, unknown> = { ...base, ...changes };
  for (const key of removed) delete next[key];
  return next as T;
}

/** SHA-256 of the stable JSON, hex. Web Crypto works in Node 24 and browsers. */
export async function stateChecksum(value: unknown) {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(stableJson(value)),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
