import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState, type DemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand, caseShortages } from "../../src/domain/cases";
import {
  applyInventoryCommand,
  inventoryItems,
} from "../../src/domain/inventory";
import { applyStockEffects, reservations } from "../../src/domain/stock";
import {
  applyCatalogCommand,
  productSignature,
} from "../../src/domain/catalog";
import { businessDb } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { handleInventoryCommand } from "../../src/server/inventory/handler";
import type { CasePersistence } from "../../src/server/cases/handler";

const seed = () => ensureDemoQuote(createDemoState(), "demo-mail-1").state;
/** Runs a case command the way both the API and the local store do. */
const run = (
  state: DemoState,
  command: Parameters<typeof applyCaseCommand>[1],
) => applyStockEffects(state, applyCaseCommand(state, command));
const larch = (state: DemoState) => inventoryItems(state)[0];

/** N-1001 needs 22 m² larch with 12 in stock: confirm, buy 10, receive, dispatch. */
function throughDispatch() {
  let state = seed();
  for (const kind of ["approve-quote", "confirm", "prepare-purchases"] as const)
    state = run(state, { kind, quoteId: "N-1001" });
  const purchase = state.purchases.find(
    (p) => p.productId === "larch-decking",
  )!;
  return { state, purchase };
}

test("a confirmed order reserves its material and other cases see only what is free", () => {
  let { state } = throughDispatch();
  assert.equal(reservations(state).get("larch-decking")?.toString(), "22");
  assert.equal(larch(state).reserved, "22");
  assert.equal(larch(state).available, "-10");
  // The order's own case does not compete with its own reservation.
  assert.equal(caseShortages(state, state.quotes[0])[0], "10");
  // A second case for the same material sees nothing left in stock.
  state = ensureDemoQuote(state, "demo-mail-2").state;
  const other = state.quotes.find((q) => q.id !== "N-1001")!;
  other.lines = [{ ...other.lines[0], pid: 0, productId: undefined, qty: 5 }];
  assert.equal(caseShortages(state, other)[0], "5");
});

test("receiving a purchase adds stock once and records the receipt", () => {
  const start = throughDispatch(),
    purchase = start.purchase;
  let state = start.state;
  state = run(state, {
    kind: "approve-purchase",
    quoteId: "N-1001",
    purchaseId: purchase.id!,
  });
  assert.equal(larch(state).qty, 12);
  state = run(state, {
    kind: "receive",
    quoteId: "N-1001",
    purchaseId: purchase.id!,
  });
  assert.equal(larch(state).qty, 22);
  const receipt = state.stockMovements!.find((m) => m.kind === "receipt")!;
  assert.deepEqual(
    [receipt.id, receipt.quantity, receipt.balance, receipt.purchaseId],
    [`receipt-${purchase.id}`, "10", "22", purchase.id],
  );
  // Replay of the same receive changes nothing.
  const again = run(state, {
    kind: "receive",
    quoteId: "N-1001",
    purchaseId: purchase.id!,
  });
  assert.equal(larch(again).qty, 22);
  assert.equal(again.stockMovements!.length, state.stockMovements!.length);
  // The untracked screws purchase is received without a stock movement.
  assert.equal(
    state.stockMovements!.filter((m) => m.productId !== "larch-decking").length,
    0,
  );
});

test("dispatch issues the order's material, releases the reservation and blocks when stock is short", () => {
  let { state } = throughDispatch();
  for (const purchase of state.purchases.filter((p) => p.quoteId === "N-1001"))
    for (const kind of ["approve-purchase", "receive"] as const)
      state = run(state, { kind, quoteId: "N-1001", purchaseId: purchase.id! });
  state = run(state, { kind: "ready", quoteId: "N-1001", acknowledged: true });
  state = run(state, { kind: "plan", quoteId: "N-1001" });
  const count = (s: DemoState, counted: string) =>
    applyStockEffects(
      s,
      applyInventoryCommand(s, {
        kind: "stock-adjust",
        requestId: crypto.randomUUID(),
        productId: "larch-decking",
        counted,
        note: "Inventura",
      }),
    );
  const short = count(state, "15");
  assert.throws(
    () => run(short, { kind: "dispatch", quoteId: "N-1001" }),
    /Na skladě chybí 7 m²/,
  );
  state = run(state, { kind: "dispatch", quoteId: "N-1001" });
  assert.equal(larch(state).qty, 0);
  assert.equal(larch(state).reserved, "0");
  const issue = state.stockMovements!.find((m) => m.kind === "issue")!;
  assert.deepEqual(
    [issue.quantity, issue.balance, issue.orderId],
    ["-22", "0", "order-N-1001"],
  );
  // Delivery after dispatch does not issue again.
  state = run(state, { kind: "deliver", quoteId: "N-1001" });
  assert.equal(
    state.stockMovements!.filter((m) => m.kind === "issue").length,
    1,
  );
});

test("manual count records an adjustment with its reason and replays idempotently", () => {
  const state = seed();
  const command = {
    kind: "stock-adjust" as const,
    requestId: crypto.randomUUID(),
    productId: "larch-decking",
    counted: "10,5",
    note: "Inventura",
  };
  const next = applyStockEffects(state, applyInventoryCommand(state, command));
  assert.equal(larch(next).qty, 10.5);
  assert.equal(next.stockMovements!.length, 1);
  assert.deepEqual(
    [next.stockMovements![0].quantity, next.stockMovements![0].note],
    ["-1.5", "Inventura"],
  );
  assert.equal(applyInventoryCommand(next, command), next);
  assert.throws(
    () =>
      applyInventoryCommand(next, {
        ...command,
        requestId: crypto.randomUUID(),
      }),
    /nemění/,
  );
  assert.throws(() => applyInventoryCommand(state, { ...command, note: " " }));
  assert.throws(() =>
    applyInventoryCommand(state, { ...command, counted: "-1" }),
  );
});

test("database keeps the ledger append-only and refuses balance changes without a movement", async () => {
  const env = await businessDb();
  await env.login();
  const repo = new TeamRepository(env.rpc);
  let w = await repo.load();
  const scope = { tenantId: w.tenantId, selectionVersion: w.selectionVersion };
  // A balance change without a movement (old client or forged full save) fails.
  const forged = structuredClone(w.state);
  forged.stock[0].qty = 500;
  assert.equal((await repo.save(w.revision, forged, scope)).error, true);
  // A counted adjustment persists with the ledger entry and the database time.
  const next = applyStockEffects(
    w.state,
    applyInventoryCommand(w.state, {
      kind: "stock-adjust",
      requestId: crypto.randomUUID(),
      productId: "larch-decking",
      counted: "20",
      note: "Inventura",
    }),
  );
  assert.equal((await repo.save(w.revision, next, scope)).error, false);
  w = await repo.load();
  assert.equal(w.state.stock[0].qty, 20);
  assert.equal(w.state.stockMovements?.length, 1);
  assert.match(w.state.stockMovements![0].at, /^\d{4}-\d\d-\d\dT.*Z$/);
  // Recorded movements cannot be rewritten or forged.
  const rewritten = structuredClone(w.state);
  rewritten.stockMovements![0].quantity = "100";
  assert.equal((await repo.save(w.revision, rewritten, scope)).error, true);
  // A forged save cannot drop goods that have receipts or issues; goods with
  // only manual adjustments can be removed.
  const requestId = crypto.randomUUID();
  const added = applyCatalogCommand(w.state, {
    kind: "catalog-add-product",
    requestId,
    name: "Hranol smrk 100 × 100",
    unit: "m",
    supplierId: null,
    quantity: "5",
    minimum: "0",
    cost: "1",
    price: "2",
  });
  assert.equal((await repo.save(w.revision, added, scope)).error, false);
  w = await repo.load();
  const addedId = w.state.products!.find((p) =>
    p.name.startsWith("Hranol"),
  )!.id;
  const remove = (s: DemoState) =>
    applyCatalogCommand(s, {
      kind: "catalog-delete-product",
      productId: addedId,
      expected: productSignature(
        s,
        s.products!.find((p) => p.id === addedId)!,
      ),
    });
  await env.db.exec("reset role");
  await env.db.query(
    "insert into public.bh_stock_movements(tenant_id,id,product_id,kind,quantity,balance,purchase_id) values($1,'receipt-x',$2,'receipt',1,6,'x')",
    [w.tenantId, addedId],
  );
  await env.login();
  w = await repo.load();
  assert.throws(() => remove(w.state), /příjmy nebo výdeje/);
  const forced = remove({ ...w.state, stockMovements: [] });
  assert.equal((await repo.save(w.revision, forced, scope)).error, true);
  await env.db.exec("reset role");
  await env.db.query(
    "delete from public.bh_stock_movements where id='receipt-x'",
  );
  await env.login();
  w = await repo.load();
  assert.equal(
    (await repo.save(w.revision, remove(w.state), scope)).error,
    false,
  );
  // Members read only their own company's movements.
  await env.login("00000000-0000-4000-8000-000000000002");
  await new TeamRepository(env.rpc).load();
  const seen = await env.db.query("select * from public.bh_stock_movements");
  assert.equal(seen.rows.length, 0);
  await assert.rejects(
    env.db.query(
      "insert into public.bh_stock_movements(tenant_id,id,product_id,kind,quantity,balance,note) values($1,'x','larch-decking','adjustment',1,1,'x')",
      [w.tenantId],
    ),
  );
});

test("the inventory API records adjustments through the same ledger", async () => {
  const state = seed();
  let saved: DemoState | null = null;
  const persistence: CasePersistence = {
    read: async () => ({
      status: 200,
      data: { tenantId: "t", revision: 1, state },
    }),
    save: async (_revision, next) => {
      saved = next;
      return { revision: 2, error: false };
    },
  };
  const response = await handleInventoryCommand(
    new Request("http://127.0.0.1:3000/api/inventory", {
      method: "POST",
      headers: {
        origin: "http://127.0.0.1:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        revision: 1,
        command: {
          kind: "stock-adjust",
          requestId: crypto.randomUUID(),
          productId: "osb-18",
          counted: "140",
          note: "Poškozené desky",
        },
      }),
    }),
    persistence,
  );
  assert.equal(response.status, 200);
  assert.equal(saved!.stockMovements![0].quantity, "-5");
});
