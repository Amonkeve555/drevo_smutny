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

/**
 * Row-level patch: arrays of records keyed by a unique `id` (or `mail_id`) send
 * only the rows that changed plus the full key order; other values are sent whole.
 * Used for state sent browser ↔ server and for record payloads server → database.
 */
export type RowPatch = {
  key: "id" | "mail_id";
  order: string[];
  upsert: unknown[];
};
export type StatePatch = {
  set: Record<string, unknown>;
  rows: Record<string, RowPatch>;
  removed: string[];
};

function rowKey(value: unknown): RowPatch["key"] | null {
  if (!Array.isArray(value) || !value.length) return null;
  for (const key of ["id", "mail_id"] as const) {
    const ids = value.map((item) =>
      item && typeof item === "object"
        ? (item as Record<string, unknown>)[key]
        : undefined,
    );
    if (
      ids.every((id) => typeof id === "string") &&
      new Set(ids).size === ids.length
    )
      return key;
  }
  return null;
}

export function diffState(base: object, next: object): StatePatch {
  const { changes, removed } = topLevelChanges(base, next);
  const before = base as Record<string, unknown>;
  const patch: StatePatch = { set: {}, rows: {}, removed };
  for (const [name, value] of Object.entries(changes)) {
    const key = rowKey(value);
    if (key && rowKey(before[name]) === key) {
      const old = new Map(
        (before[name] as Record<string, unknown>[]).map((item) => [
          item[key] as string,
          stableJson(item),
        ]),
      );
      const rows = value as Record<string, unknown>[];
      const row: RowPatch = {
        key,
        order: rows.map((item) => item[key] as string),
        upsert: rows.filter(
          (item) => old.get(item[key] as string) !== stableJson(item),
        ),
      };
      // Rows pay off only when most of the array stayed the same.
      if (JSON.stringify(row).length < JSON.stringify(value).length) {
        patch.rows[name] = row;
        continue;
      }
    }
    patch.set[name] = value;
  }
  return patch;
}

export const emptyPatch = (patch: StatePatch) =>
  !Object.keys(patch.set).length &&
  !Object.keys(patch.rows).length &&
  !patch.removed.length;

export function applyPatch<T extends object>(base: T, patch: StatePatch): T {
  const before = base as Record<string, unknown>;
  const next: Record<string, unknown> = { ...before, ...patch.set };
  for (const [name, row] of Object.entries(patch.rows)) {
    const current = before[name];
    if (!Array.isArray(current) || new Set(row.order).size !== row.order.length)
      throw new Error("Invalid state patch");
    const pick = (items: unknown[]) =>
      new Map(
        items.map((item) => [
          (item as Record<string, unknown>)[row.key] as string,
          item,
        ]),
      );
    const stored = pick(current),
      changed = pick(row.upsert);
    next[name] = row.order.map((id) => {
      const item = changed.get(id) ?? stored.get(id);
      if (item === undefined) throw new Error("Invalid state patch");
      return item;
    });
  }
  for (const key of patch.removed) delete next[key];
  return next as T;
}
