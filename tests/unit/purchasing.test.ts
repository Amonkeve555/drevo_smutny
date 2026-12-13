import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand } from "../../src/domain/cases";
import { applyInventoryCommand } from "../../src/domain/inventory";
import {
  applyPurchaseCommand,
  purchaseRows,
  purchaseSignature,
  type ManualPurchaseCommand,
} from "../../src/domain/purchasing";
import { handlePurchaseCommand } from "../../src/server/purchasing/handler";
import type { DemoCommandPersistence } from "../../src/server/demo/command-handler";
function seed() {
  let state = ensureDemoQuote(createDemoState(), "demo-mail-1").state;
  for (const kind of ["approve-quote", "confirm", "prepare-purchases"] as const)
    state = applyCaseCommand(state, { kind, quoteId: "N-1001" });
  return applyInventoryCommand(state, {
    kind: "replenish",
    productId: "larch-decking",
  });
}
const manual: ManualPurchaseCommand = {
  kind: "purchase-create",
  requestId: "458c3b9a-7264-45f1-bfac-2633c5492091",
  productId: "larch-decking",
  name: "ignored catalog name",
  quantity: "1,25",
  unit: "m²",
  supplier: "Dodavatel B – stavebniny",
};
test("explicit material/unit matches warn across origins and suppliers without auto-merging", () => {
  const state = applyPurchaseCommand(seed(), manual);
  const rows = purchaseRows(state);
  assert.equal(rows.length, 4);
  const stock = rows.find((row) => row.origin === "stock")!;
  assert.equal(stock.overlaps.length, 2);
  assert.equal(stock.purchase.qty, "48 m²");
  assert.equal(stock.sourceHref, "/inventory?product=larch-decking");
  const caseRow = rows.find(
    (row) =>
      row.purchase.productId === "larch-decking" && row.origin === "case",
  )!;
  assert.equal(caseRow.sourceHref, "/cases/N-1001?section=purchasing");
  state.purchases.find((purchase) => purchase.id === stock.id)!.received = true;
  assert.equal(
    purchaseRows(state).find((row) => row.id === stock.id)!.overlaps.length,
    0,
  );
  assert.equal(
    purchaseRows(state).find((row) => row.id === caseRow.id)!.overlaps.length,
    1,
  );
  state.purchases.find(
    (purchase) => purchase.id === `manual-${manual.requestId}`,
  )!.unit = "ks";
  assert.equal(
    purchaseRows(state).find((row) => row.id === caseRow.id)!.overlaps.length,
    0,
  );
});
test("legacy/free text records never infer material or quote links from names", () => {
  const state = createDemoState();
  state.purchases.push({
    name: "Terasové prkno modřín",
    qty: "48 m²",
    supplier: "Dodavatel A – dřevo",
    approved: false,
  });
  const row = purchaseRows(state)[0];
  assert.equal(row.linkedMaterial, false);
  assert.equal(row.sourceHref, null);
  assert.equal(row.id, "demo-purchase-1");
  state.purchases[0].quoteId = "missing";
  assert.equal(purchaseRows(state)[0].actionable, false);
});
test("manual creation is exact, validated and retry-safe with request IDs bound to content", () => {
  const original = createDemoState();
  let state = applyPurchaseCommand(original, manual);
  state = applyPurchaseCommand(state, manual);
  assert.equal(state.purchases.length, 1);
  assert.equal(original.purchases.length, 0);
  assert.equal(state.purchases[0].qty, "1.25 m²");
  assert.equal(state.purchases[0].name, "Terasové prkno modřín");
  assert.equal(state.purchases[0].approved, false);
  assert.throws(
    () => applyPurchaseCommand(state, { ...manual, quantity: "2" }),
    /jiný obsah/,
  );
  for (const quantity of ["", "-1", "0", "1e3", "NaN", "1.00001"])
    assert.throws(() =>
      applyPurchaseCommand(original, { ...manual, quantity }),
    );
  assert.throws(
    () => applyPurchaseCommand(original, { ...manual, unit: "ks" }),
    /Jednotka/,
  );
  assert.throws(
    () => applyPurchaseCommand(original, { ...manual, productId: "delivery" }),
    /služby/,
  );
});
test("approval and receipt use current payloads and shared case transitions, preserve stock and stay idempotent", () => {
  let state = seed();
  let row = purchaseRows(state).find((row) => row.origin === "case")!;
  const receive = {
    kind: "purchase-receive",
    purchaseId: row.id,
    expected: purchaseSignature(row.purchase),
  } as const;
  assert.throws(() => applyPurchaseCommand(state, receive), /schvalte/);
  const approve = { ...receive, kind: "purchase-approve" } as const;
  state = applyPurchaseCommand(state, approve);
  state = applyPurchaseCommand(state, approve);
  assert.equal(
    state.quotes[0].events!.filter((event) =>
      event.text.startsWith("Nákup schválen"),
    ).length,
    1,
  );
  state = applyPurchaseCommand(state, receive);
  state = applyPurchaseCommand(state, receive);
  assert.equal(state.stock[0].qty, 12);
  assert.equal(state.purchases[0].received, true);
  row = purchaseRows(state).find((row) => row.origin === "stock")!;
  const stale = {
    kind: "purchase-approve",
    purchaseId: row.id,
    expected: purchaseSignature(row.purchase),
  } as const;
  state.purchases.find((purchase) => purchase.id === row.id)!.qty = "999 m²";
  assert.throws(() => applyPurchaseCommand(state, stale), /se změnil/);
  assert.throws(
    () => applyPurchaseCommand(state, { ...stale, purchaseId: "unknown" }),
    /dostupný/,
  );
});
test("purchase API enforces session, origin, strict inputs and both revision checks", async () => {
  let state = createDemoState(),
    revision = 3,
    writes = 0,
    authenticated = true,
    race = false;
  const persistence: DemoCommandPersistence = {
    async read() {
      return {
        status: authenticated ? 200 : 401,
        data: authenticated ? { tenantId: "fixture", revision, state } : null,
      };
    },
    async save(expected, next) {
      writes++;
      if (race || revision !== expected)
        return { revision: null, error: false };
      state = next;
      return { revision: ++revision, error: false };
    },
  };
  const send = (body: unknown, origin = "http://localhost:3000") =>
    handlePurchaseCommand(
      new Request("http://localhost:3000/api/purchases", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      persistence,
    );
  assert.equal(
    (await send({ revision, command: manual }, "https://evil.invalid")).status,
    403,
  );
  authenticated = false;
  assert.equal((await send({ revision, command: manual })).status, 401);
  authenticated = true;
  assert.equal(
    (await send({ revision, command: { ...manual, approved: true } })).status,
    400,
  );
  assert.equal(
    (await send({ revision, command: manual, tenantId: "other" })).status,
    400,
  );
  assert.equal((await send({ revision: 2, command: manual })).status, 409);
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command: manual })).status, 409);
  assert.equal(state.purchases.length, 0);
  race = false;
  assert.equal((await send({ revision, command: manual })).status, 200);
  assert.equal(state.purchases.length, 1);
});
