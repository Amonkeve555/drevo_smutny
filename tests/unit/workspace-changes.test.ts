import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb } from "../helpers/business-db";
import type { BusinessRpc } from "../../src/server/business/repository";
import { TeamRepository } from "../../src/server/business/team-repository";
import { toAssistantRecords } from "../../src/server/business/assistant-records";
import { applyCatalogCommand } from "../../src/domain/catalog";
import { applyInventoryCommand } from "../../src/domain/inventory";
import { applyPurchaseCommand } from "../../src/domain/purchasing";
import { applyStockEffects } from "../../src/domain/stock";
import {
  applyPatch,
  diffState,
  type StatePatch,
  applyTopLevelChanges,
  stableJson,
  stateChecksum,
  topLevelChanges,
} from "../../src/demo/state-changes";
import { demoSchema } from "../../src/demo/schema";

test("top-level changes ignore key order and round-trip with removals", async () => {
  assert.equal(
    stableJson({ b: 1, a: [1, { d: 2, c: 3 }] }),
    stableJson({ a: [1, { c: 3, d: 2 }], b: 1 }),
  );
  const base = { a: 1, b: { x: 1, y: 2 }, c: [1], gone: true };
  const next = { b: { y: 2, x: 1 }, a: 2, c: [1], added: "z" };
  const delta = topLevelChanges(base, next);
  assert.deepEqual(delta, { changes: { a: 2, added: "z" }, removed: ["gone"] });
  const merged = applyTopLevelChanges(base, delta);
  assert.equal(stableJson(merged), stableJson(next));
  assert.equal(await stateChecksum(merged), await stateChecksum(next));
  assert.notEqual(await stateChecksum(base), await stateChecksum(next));
});

test("partial saves send only changed sections and store the same state as a full save", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const sent: Record<string, unknown>[] = [];
    const recording: BusinessRpc = (name, args) => {
      if (name.startsWith("save_team_workspace"))
        sent.push({
          name,
          keys: [
            ...Object.keys((args?.changes ?? args?.payload) as object),
            ...Object.keys((args?.rows ?? {}) as object),
          ],
          size: JSON.stringify(args).length,
        });
      return rpc(name, args);
    };
    const repo = new TeamRepository(recording);
    let w = await repo.load();
    const steps = [
      (state: typeof w.state) =>
        applyCatalogCommand(state, {
          kind: "catalog-add-supplier",
          requestId: crypto.randomUUID(),
          name: "Pila Novák (fiktivní)",
          focus: "Řezivo",
          description: "",
        }),
      (state: typeof w.state) =>
        applyInventoryCommand(state, {
          kind: "replenish",
          productId: state.products![0].id,
        }),
      (state: typeof w.state) =>
        applyPurchaseCommand(state, {
          kind: "purchase-create",
          requestId: crypto.randomUUID(),
          productId: null,
          name: "Fiktivní materiál",
          quantity: "2",
          unit: "ks",
          supplier: "Pila Novák (fiktivní)",
        }),
      // A stock balance change must still be explained by a ledger movement.
      (state: typeof w.state) => {
        const stock = structuredClone(state.stock);
        stock[0] = { ...stock[0], qty: stock[0].qty + 3 };
        return applyStockEffects(state, { ...state, stock });
      },
      // Nothing changed: still a valid save that advances the revision.
      (state: typeof w.state) => state,
    ];
    for (const step of steps) {
      sent.length = 0;
      const next = step(w.state);
      const saved = await repo.save(w.revision, next, w, false, w.state);
      assert.equal(saved.error, false);
      assert.equal(saved.revision, w.revision + 1);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].name, "save_team_workspace_rows");
      const all = Object.keys(toAssistantRecords(next));
      assert.ok(
        (sent[0].keys as string[]).length < all.length,
        `sent ${String(sent[0].keys)}`,
      );
      const loaded = await repo.load();
      // What the database now holds equals what the server returned to the browser
      // (movement times are assigned by the database, as with full saves).
      const comparable = (state: typeof w.state) =>
        stableJson({
          ...demoSchema.parse(state),
          stockMovements: state.stockMovements?.map((m) => ({
            ...m,
            at: null,
          })),
        });
      assert.equal(comparable(loaded.state), comparable(saved.state!));
      w = loaded;
    }
    assert.ok(
      w.state.suppliers!.some((s) => s.name === "Pila Novák (fiktivní)"),
    );
    assert.ok(w.state.purchases.some((p) => p.name === "Fiktivní materiál"));

    // Stale revision: nothing written, the caller gets a conflict.
    const stale = await repo.save(w.revision - 1, w.state, w, false, w.state);
    assert.deepEqual(stale, { revision: null, error: false });

    // Database rules still see the whole state: an unexplained balance change is refused.
    const stock = structuredClone(w.state.stock);
    stock[0] = { ...stock[0], qty: stock[0].qty + 5 };
    const refused = await repo.save(
      w.revision,
      { ...w.state, stock },
      w,
      false,
      w.state,
    );
    assert.equal(refused.error, true);

    // Unknown sections and other companies are rejected.
    const bad = await rpc("save_team_workspace_changes", {
      expected_tenant: w.tenantId,
      expected_selection: w.selectionVersion,
      expected_revision: w.revision,
      changes: { secrets: [] },
    });
    assert.match(
      String((bad.error as { message?: string })?.message),
      /Invalid workspace changes/,
    );
    const foreign = await rpc("save_team_workspace_changes", {
      expected_tenant: crypto.randomUUID(),
      expected_selection: w.selectionVersion,
      expected_revision: w.revision,
      changes: {},
    });
    assert.ok(foreign.error);
    assert.equal((await repo.load()).revision, w.revision);
  } finally {
    await db.close();
  }
});

test("without the partial-save function the full save is used", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const names: string[] = [];
    const repo = new TeamRepository(async (name, args) => {
      names.push(name);
      if (
        name === "save_team_workspace_rows" ||
        name === "save_team_workspace_changes"
      )
        return {
          data: null,
          error: { code: "PGRST202", message: "not found" },
        };
      return rpc(name, args);
    });
    const w = await repo.load();
    const next = applyCatalogCommand(w.state, {
      kind: "catalog-add-supplier",
      requestId: crypto.randomUUID(),
      name: "Pila Záložní (fiktivní)",
      focus: "Řezivo",
      description: "",
    });
    const saved = await repo.save(w.revision, next, w, false, w.state);
    assert.equal(saved.error, false);
    assert.deepEqual(names.slice(-3), [
      "save_team_workspace_rows",
      "save_team_workspace_changes",
      "save_team_workspace",
    ]);
    assert.ok(
      (await repo.load()).state.suppliers!.some(
        (s) => s.name === "Pila Záložní (fiktivní)",
      ),
    );
  } finally {
    await db.close();
  }
});

test("browser commands receive only changed sections and merge them to the saved state", async () => {
  const { CloudStore } = await import("../../src/demo/cloud-store");
  const { handleInventoryCommand } =
    await import("../../src/server/inventory/handler");
  const { createDemoState } = await import("../../src/demo/schema");
  let stored = demoSchema.parse(createDemoState());
  let revision = 1;
  const bases: unknown[] = [];
  const persistence = {
    read: async () => ({
      status: 200,
      data: { tenantId: "tenant-a", revision, state: stored },
    }),
    save: async (
      expected: number,
      state: typeof stored,
      _scope?: unknown,
      options?: { base?: typeof stored },
    ) => {
      bases.push(options?.base);
      stored = state;
      revision = expected + 1;
      return { revision, error: false, state };
    },
  };
  let tamper = false;
  const bodies: Record<string, unknown>[] = [];
  const store = new CloudStore(async (url, init) => {
    if (!init?.method)
      return Response.json({ tenantId: "tenant-a", revision, state: stored });
    const request = new Request(`http://app.test${String(url)}`, {
      ...init,
      headers: { ...(init.headers as object), origin: "http://app.test" },
    });
    const response = await handleInventoryCommand(request, persistence);
    const body = await response.json();
    bodies.push(body);
    if (tamper) body.checksum = "0".repeat(64);
    return Response.json(body, { status: response.status });
  });
  await store.load();
  const productId = store.snapshot!.state.products?.[0]?.id ?? "larch-decking";
  const result = await store.executeInventory({ kind: "replenish", productId });
  assert.equal(result.error, null);
  // The server got the stored state as the base and answered with a partial result.
  assert.ok(bases[0], "save received the stored base state");
  assert.equal(bodies[0].state, undefined);
  const patch = bodies[0].patch as StatePatch;
  assert.deepEqual(
    [...Object.keys(patch.set), ...Object.keys(patch.rows)],
    ["purchases"],
  );
  assert.equal(store.snapshot!.revision, 2);
  assert.equal(
    stableJson(store.snapshot!.state),
    stableJson(demoSchema.parse(stored)),
  );
  // A merged state that does not match the server checksum is replaced by a fresh load.
  tamper = true;
  const second = await store.executeInventory({
    kind: "replenish",
    productId: store.snapshot!.state.products?.[1]?.id ?? "kvh-120-160",
  });
  assert.equal(second.error, null);
  assert.equal(store.snapshot!.revision, revision);
  assert.equal(
    stableJson(store.snapshot!.state),
    stableJson(demoSchema.parse(stored)),
  );
});

test("row patches carry only changed rows and rebuild the same arrays", () => {
  const body = "x".repeat(200);
  const base = {
    mails: [
      { id: "a", subject: "A", body },
      { id: "b", subject: "B", body },
      { id: "c", subject: "C", body },
    ],
    km: 1,
  };
  const next = {
    mails: [
      { id: "c", subject: "C", body },
      { id: "a", subject: "A2", body },
      { id: "d", subject: "D", body },
    ],
    km: 1,
  };
  const patch = diffState(base, next);
  assert.deepEqual(patch.set, {});
  assert.deepEqual(patch.rows.mails, {
    key: "id",
    order: ["c", "a", "d"],
    upsert: [
      { id: "a", subject: "A2", body },
      { id: "d", subject: "D", body },
    ],
  });
  assert.equal(stableJson(applyPatch(base, patch)), stableJson(next));
  // Arrays without unique ids are sent whole.
  const plain = diffState({ route: [0, 1] }, { route: [1, 0] });
  assert.deepEqual(plain.set, { route: [1, 0] });
  assert.throws(() =>
    applyPatch(base, {
      set: {},
      rows: { mails: { key: "id", order: ["zzz"], upsert: [] } },
      removed: [],
    }),
  );
});

test("one changed e-mail sends one row; the database rejects unknown or duplicate rows", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const sent: { name: string; args: Record<string, unknown> }[] = [];
    const repo = new TeamRepository((name, args) => {
      if (name.startsWith("save_team_workspace"))
        sent.push({ name, args: args ?? {} });
      return rpc(name, args);
    });
    let w = await repo.load();
    const target = w.state.mails[1].id!;
    const next = structuredClone(w.state);
    next.mails[1] = { ...next.mails[1], draft: "Upravený koncept odpovědi" };
    const saved = await repo.save(w.revision, next, w, false, w.state);
    assert.equal(saved.error, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].name, "save_team_workspace_rows");
    const rows = sent[0].args.rows as Record<
      string,
      { upsert: Record<string, unknown>[] }
    >;
    assert.deepEqual(Object.keys(sent[0].args.changes as object), []);
    assert.deepEqual(Object.keys(rows), ["reply_drafts"]);
    assert.deepEqual(
      rows.reply_drafts.upsert.map((d) => d.mail_id),
      [target],
    );
    w = await repo.load();
    assert.equal(w.state.mails[1].draft, "Upravený koncept odpovědi");
    assert.equal(stableJson(w.state.mails[0]), stableJson(next.mails[0]));
    const scope = {
      expected_tenant: w.tenantId,
      expected_selection: w.selectionVersion,
      expected_revision: w.revision,
    };
    const ids = w.state.mails.map((m) => m.id!);
    for (const bad of [
      { key: "mail_id", order: [...ids, "missing"], upsert: [] },
      { key: "mail_id", order: [ids[0], ids[0]], upsert: [] },
      { key: "name", order: ids, upsert: [] },
    ]) {
      const result = await rpc("save_team_workspace_rows", {
        ...scope,
        changes: {},
        rows: { reply_drafts: bad },
      });
      assert.ok(result.error, JSON.stringify(bad));
    }
    // A section cannot be both replaced and patched, and only known sections exist.
    for (const rows of [{ remainder: { key: "id", order: [], upsert: [] } }]) {
      const result = await rpc("save_team_workspace_rows", {
        ...scope,
        changes: {},
        rows,
      });
      assert.match(
        String((result.error as { message?: string })?.message),
        /Invalid workspace changes/,
      );
    }
    // Stale revision: nothing written.
    const stale = await rpc("save_team_workspace_rows", {
      ...scope,
      expected_revision: w.revision - 1,
      changes: {},
      rows: {},
    });
    assert.equal(stale.data, null);
    assert.equal((await repo.load()).revision, w.revision);
  } finally {
    await db.close();
  }
});
