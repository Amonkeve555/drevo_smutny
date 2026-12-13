import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState, demoSchema } from "../../src/demo/schema";
import {
  applySettingsCommand,
  settingsSnapshotHash,
  settingsCommandSchema,
} from "../../src/domain/settings";
import { supplierRows } from "../../src/domain/suppliers";
import { applyInventoryCommand } from "../../src/domain/inventory";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { handleSettingsCommand } from "../../src/server/settings/handler";
import type { DemoCommandPersistence } from "../../src/server/demo/command-handler";
test("explicit reset restores the whole fictional snapshot without mutating reviewed source", async () => {
  let state = ensureDemoQuote(createDemoState(), "demo-mail-1").state;
  state = applyInventoryCommand(state, {
    kind: "replenish",
    productId: "larch-decking",
  });
  state.km = 100;
  state.mails[0].sent = true;
  const expected = await settingsSnapshotHash(state);
  const result = await applySettingsCommand(state, {
    kind: "demo-reset",
    acknowledged: true,
    expected,
  });
  assert.deepEqual(result, createDemoState());
  assert.equal(state.purchases.length, 1);
  assert.equal(state.km, 100);
  assert.equal(state.quotes.length, 1);
  assert.equal(
    expected,
    await settingsSnapshotHash(
      demoSchema.parse(JSON.parse(JSON.stringify(state))),
    ),
  );
});
test("reset rejects unreviewed content and missing confirmation", async () => {
  const state = createDemoState(),
    expected = await settingsSnapshotHash(state);
  state.mails[0].draft = "Changed since review";
  await assert.rejects(
    applySettingsCommand(state, {
      kind: "demo-reset",
      acknowledged: true,
      expected,
    }),
    /se změnila/,
  );
  assert.equal(
    settingsCommandSchema.safeParse({
      kind: "demo-reset",
      expected,
      acknowledged: false,
    }).success,
    false,
  );
  assert.equal(
    settingsCommandSchema.safeParse({
      kind: "demo-reset",
      expected,
      acknowledged: true,
      next_state: {},
    }).success,
    false,
  );
});
test("supplier directory uses exact fixture labels, explicit materials and stable purchase links", () => {
  const state = applyInventoryCommand(createDemoState(), {
    kind: "replenish",
    productId: "larch-decking",
  });
  state.purchases.push({
    name: "Unmapped purchase",
    qty: "2 ks",
    supplier: "Unknown supplier",
    approved: false,
  });
  const rows = supplierRows(state);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.products.length),
    [3, 2],
  );
  assert.equal(rows[0].purchases.length, 1);
  assert.equal(
    rows[0].purchases[0].href,
    "/purchases?purchase=stock-minimum-larch-decking",
  );
  assert.ok(
    rows[1].products.some(
      (product) => product.href === "/inventory?product=screw-pack",
    ),
  );
  assert.equal(rows[1].purchases.length, 0);
  assert.equal(state.purchases[1].id, undefined);
});
test("reset endpoint checks session, origin, reviewed snapshot, strict command and final revision CAS", async () => {
  let state = createDemoState(),
    revision = 3,
    writes = 0,
    authenticated = true,
    race = false;
  state.km = 80;
  const expected = await settingsSnapshotHash(state),
    command = { kind: "demo-reset", acknowledged: true, expected };
  const persistence: DemoCommandPersistence = {
    async read() {
      return {
        status: authenticated ? 200 : 401,
        data: authenticated ? { tenantId: "fixture", revision, state } : null,
      };
    },
    async save(version, next) {
      writes++;
      if (race || revision !== version) return { revision: null, error: false };
      state = next;
      return { revision: ++revision, error: false };
    },
  };
  const send = (body: unknown, origin = "http://localhost:3000") =>
    handleSettingsCommand(
      new Request("http://localhost:3000/api/settings", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      persistence,
    );
  assert.equal(
    (await send({ revision, command }, "https://evil.invalid")).status,
    403,
  );
  authenticated = false;
  assert.equal((await send({ revision, command })).status, 401);
  authenticated = true;
  assert.equal(
    (await send({ revision, command: { ...command, acknowledged: false } }))
      .status,
    400,
  );
  assert.equal(
    (await send({ revision, command, tenantId: "other" })).status,
    400,
  );
  assert.equal((await send({ revision: 2, command })).status, 409);
  assert.equal(
    (
      await send({
        revision,
        command: { ...command, expected: "0".repeat(64) },
      })
    ).status,
    400,
  );
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command })).status, 409);
  assert.equal(state.km, 80);
  race = false;
  const result = await send({ revision, command });
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).state, createDemoState());
  assert.equal(state.km, 42);
});

test("reset review survives JSONB key reordering but expires on actual content changes", async () => {
  const state = createDemoState();
  state.orders[0].customFixture = {
    z: "preserved",
    a: { second: 2, first: 1 },
  };
  const reordered = structuredClone(state);
  reordered.orders[0].customFixture = {
    a: { first: 1, second: 2 },
    z: "preserved",
  };
  const hash = await settingsSnapshotHash(state);
  assert.equal(await settingsSnapshotHash(reordered), hash);
  reordered.orders[0].place = "Jiné fiktivní místo";
  assert.notEqual(await settingsSnapshotHash(reordered), hash);
});
