import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import {
  applyInventoryCommand,
  inventoryItems,
} from "../../src/domain/inventory";
import { applyCaseCommand } from "../../src/domain/cases";
import { dashboardSummary } from "../../src/domain/dashboard";
import { handleInventoryCommand } from "../../src/server/inventory/handler";
import type { CasePersistence } from "../../src/server/cases/handler";
const seed = () => ensureDemoQuote(createDemoState(), "demo-mail-1").state;
const command = { kind: "replenish", productId: "larch-decking" } as const;
test("inventory links use explicit product and quote IDs; standalone names never create demand", () => {
  const state = seed();
  const items = inventoryItems(state);
  assert.equal(items.length, 5);
  assert.equal(
    items.filter((item) => item.low).length,
    dashboardSummary(state).lowStock,
  );
  assert.equal(items.filter((item) => item.qty !== null).length, 4);
  assert.ok(!items.some((item) => item.id === "delivery"));
  assert.deepEqual(
    items[0].cases.map((item) => [item.quoteId, item.requested, item.shortage]),
    [["N-1001", "22", "10"]],
  );
  assert.equal(items[0].topUp, "48");
  assert.equal(items[4].qty, null);
  assert.equal(items[4].missingCases[0].shortage, "2");
  assert.equal(
    items[1].cases.length,
    0,
    "unlinked KVH order is not guessed from its name",
  );
});
test("repeated fractional product lines aggregate per case without allocating stock across cases", () => {
  const state = ensureDemoQuote(seed(), "demo-mail-2").state;
  state.quotes[0].lines = [
    { pid: 0, qty: 11.9999, cost: 1, price: 2 },
    { pid: 0, qty: 1, cost: 1, price: 2 },
  ];
  state.quotes[1].lines = [{ pid: 0, qty: 20, cost: 1, price: 2 }];
  const product = inventoryItems(state)[0];
  assert.deepEqual(
    product.cases.map((item) => [item.requested, item.shortage]),
    [
      ["12.9999", "0.9999"],
      ["20", "8"],
    ],
  );
  assert.equal(product.missingCases.length, 2);
});
test("manual readiness is disclosed and completed cases leave active material demand", () => {
  let state = seed();
  state = applyCaseCommand(state, { kind: "approve-quote", quoteId: "N-1001" });
  state = applyCaseCommand(state, { kind: "confirm", quoteId: "N-1001" });
  assert.equal(inventoryItems(state)[0].missingCases.length, 1);
  state = applyCaseCommand(state, {
    kind: "ready",
    quoteId: "N-1001",
    acknowledged: true,
  });
  assert.equal(inventoryItems(state)[0].cases[0].verified, true);
  assert.equal(inventoryItems(state)[0].missingCases.length, 0);
  state = applyCaseCommand(state, { kind: "plan", quoteId: "N-1001" });
  state = applyCaseCommand(state, { kind: "dispatch", quoteId: "N-1001" });
  state = applyCaseCommand(state, { kind: "deliver", quoteId: "N-1001" });
  assert.equal(inventoryItems(state)[0].cases.length, 0);
});
test("minimum replenishment is exact, idempotent and unapproved without changing inventory or case procurement", () => {
  const original = seed();
  original.stock[0].qty = 59.9999;
  let state = applyInventoryCommand(original, command);
  state = applyInventoryCommand(state, command);
  assert.equal(original.purchases.length, 0);
  assert.equal(state.purchases.length, 1);
  assert.equal(state.purchases[0].qty, "0.0001 m²");
  assert.equal(state.purchases[0].approved, false);
  assert.equal(state.purchases[0].quoteId, undefined);
  assert.equal(state.stock[0].qty, 59.9999);
  assert.equal(state.quotes[0].purchaseCreated, undefined);
  state.purchases[0].received = true;
  assert.equal(applyInventoryCommand(state, command).purchases.length, 1);
  for (const productId of ["delivery", "screw-pack", "osb-18", "unknown"])
    assert.throws(() =>
      applyInventoryCommand(original, { kind: "replenish", productId }),
    );
});
test("inventory endpoint rejects forged payloads, anonymous requests and conflicts before and at CAS", async () => {
  let state = createDemoState(),
    revision = 1,
    writes = 0,
    authenticated = true,
    race = false;
  const persistence: CasePersistence = {
    async read() {
      return {
        status: authenticated ? 200 : 401,
        data: authenticated
          ? { tenantId: "fixture-tenant", revision, state }
          : null,
      };
    },
    async save(expected, next) {
      writes++;
      if (race || expected !== revision)
        return { revision: null, error: false };
      state = next;
      return { revision: ++revision, error: false };
    },
  };
  const request = (body: unknown, origin = "http://localhost:3000") =>
    new Request("http://localhost:3000/api/inventory", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const send = (body: unknown, origin?: string) =>
    handleInventoryCommand(request(body, origin), persistence);
  assert.equal(
    (await send({ revision, command }, "https://evil.invalid")).status,
    403,
  );
  authenticated = false;
  assert.equal((await send({ revision, command })).status, 401);
  authenticated = true;
  assert.equal(
    (await send({ revision, command: { ...command, quantity: 999 } })).status,
    400,
  );
  assert.equal(
    (await send({ revision, command, tenantId: "other" })).status,
    400,
  );
  assert.equal((await send({ revision: 0, command })).status, 409);
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command })).status, 409);
  assert.equal(state.purchases.length, 0);
  race = false;
  const result = await send({ revision, command });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).state.purchases[0].quantity, 48);
  assert.equal((await send({ revision, command })).status, 200);
  assert.equal(state.purchases.length, 1);
});
