import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { SupplyRepository } from "../../src/server/business/supply-repository";
import { BusinessRepository } from "../../src/server/business/repository";
import {
  toSupplyRecords,
  fromSupplyRecords,
} from "../../src/server/business/supply-records";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand } from "../../src/domain/cases";
import {
  applyPurchaseCommand,
  purchaseSignature,
} from "../../src/domain/purchasing";
import { supplierRows } from "../../src/domain/suppliers";
import { getProducts, lineProduct } from "../../src/demo/case-adapter";
const now = "2026-12-13T12:00:00Z";
function prepared(source = createDemoState()) {
  let state = ensureDemoQuote(source, "demo-mail-1").state;
  for (const kind of ["approve-quote", "confirm", "prepare-purchases"] as const)
    state = applyCaseCommand(state, { kind, quoteId: "N-1001" }, now);
  return state;
}
test("supply projection preserves unresolved text, fractional quantities and stable catalog IDs", () => {
  const source = prepared();
  source.purchases.push({
    id: "free-text",
    name: "Fictional custom material",
    qty: "1,25 balení",
    supplier: "Unknown demo supplier",
    quantity: 1.25,
    approved: false,
    productId: "unknown-product",
    lineId: "unknown-line",
    quoteId: "unknown-quote",
  });
  const payload = toSupplyRecords(source);
  for (const key of [
    "products",
    "suppliers",
    "stock",
    "purchases",
    "quotes",
    "orders",
  ])
    assert.ok(!(key in payload.remainder));
  assert.equal(payload.products.length, 6);
  assert.equal(payload.suppliers.length, 2);
  const raw = payload.purchase_items.find(
    (i) => i.purchase_id === "free-text",
  )!;
  assert.equal(raw.quantity, "1.25");
  assert.equal(raw.product_id, null);
  assert.equal(raw.line_id, null);
  assert.equal(raw.source_product_id, "unknown-product");
  const restored = fromSupplyRecords(payload);
  assert.deepEqual(toSupplyRecords(restored), payload);
  restored.products!.reverse();
  assert.equal(
    lineProduct(restored.quotes[0].lines[0], restored).id,
    "larch-decking",
  );
  assert.equal(
    getProducts(restored).find((p) => p.id === "larch-decking")!.legacyIndex,
    0,
  );
});
test("actual supply migration stores tenant catalog, proposal items and sealed case/order FKs outside JSON", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new SupplyRepository(rpc);
    let w = await repo.load();
    assert.equal(w.revision, 1);
    assert.equal(w.state.products!.length, 6);
    assert.equal(w.state.suppliers!.length, 2);
    const saved = await repo.save(w.revision, prepared(w.state));
    assert.equal(saved.error, false);
    w = await repo.load();
    const rows = await db.query<{
      product_id: string;
      line_id: string;
      quote_id: string;
      order_id: string;
    }>(
      "select i.product_id,i.line_id,p.quote_id,p.order_id from public.bh_purchase_items i join public.bh_purchases p using(tenant_id) where i.purchase_id=p.id and p.quote_id is not null",
    );
    assert.equal(rows.rows.length, 2);
    assert.ok(
      rows.rows.every(
        (r) =>
          r.quote_id === "N-1001" && r.order_id && r.line_id && r.product_id,
      ),
    );
    assert.equal(
      (
        await db.query<{ v: boolean }>(
          "select state ?| array['products','suppliers','stock','purchases','quotes','orders'] as v from public.bh_demo_snapshots",
        )
      ).rows[0].v,
      false,
    );
    const supplier = supplierRows(w.state).find((s) => s.id === "supplier-a")!;
    assert.equal(supplier.products.length, 3);
    assert.ok(supplier.purchases.some((p) => p.quoteId === "N-1001"));
    assert.deepEqual(w.state.stock, createDemoState().stock);
  } finally {
    await db.close();
  }
});
test("cutover from V1 reconciles stale migration, retains current balances and blocks all older writers", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const old = new BusinessRepository(rpc);
    let before = await old.load();
    before.state.stock[0].qty = 7;
    assert.equal((await old.save(before.revision, before.state)).error, false);
    before = await old.load();
    let raced = false;
    const repo = new SupplyRepository(async (name, args) => {
      if (name === "migrate_supply_workspace" && !raced) {
        raced = true;
        assert.equal(
          (await old.save(before.revision, { ...before.state, km: 88 })).error,
          false,
        );
      }
      return rpc(name, args);
    });
    const w = await repo.load();
    assert.equal(w.revision, 4);
    assert.equal(w.state.km, 88);
    assert.equal(w.state.stock[0].qty, 7);
    assert.equal((await repo.load()).revision, w.revision);
    assert.equal((await old.save(w.revision, before.state)).error, true);
    assert.equal(
      (await old.save(w.revision, createDemoState(), true)).error,
      true,
    );
    await assert.rejects(
      db.query("select public.save_demo_workspace($1,$2)", [
        w.revision,
        JSON.stringify(before.state),
      ]),
      /Workspace migrated/,
    );
    const payload = toSupplyRecords(w.state);
    assert.equal(
      (await rpc("save_supply_workspace", { expected_revision: null, payload }))
        .data,
      null,
    );
    const results = await Promise.all([
      repo.save(w.revision, { ...w.state, km: 50 }),
      repo.save(w.revision, { ...w.state, km: 60 }),
    ]);
    assert.equal(results.filter((r) => r.revision !== null).length, 1);
    assert.equal(
      results.filter((r) => r.revision === null && !r.error).length,
      1,
    );
  } finally {
    await db.close();
  }
});
test("approved supply payloads are immutable, receipts are monotonic and stock remains unchanged", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new SupplyRepository(rpc);
    let w = await repo.load();
    let state = prepared(w.state);
    const p = state.purchases.find((p) => p.quoteId === "N-1001")!;
    state = applyPurchaseCommand(state, {
      kind: "purchase-approve",
      purchaseId: p.id!,
      expected: purchaseSignature(p),
    });
    assert.equal((await repo.save(w.revision, state)).error, false);
    w = await repo.load();
    for (const mutation of [
      (s: typeof state) => {
        s.purchases.find(
          (p) =>
            p.id === state.purchases.find((p) => p.quoteId === "N-1001")!.id,
        )!.quantity = 999;
      },
      (s: typeof state) => {
        s.purchases.find((p) => p.quoteId === "N-1001")!.approved = false;
      },
      (s: typeof state) => {
        s.purchases = s.purchases.filter((p) => p.quoteId !== "N-1001");
      },
    ]) {
      const next = structuredClone(w.state);
      mutation(next);
      next.km = 999;
      assert.equal((await repo.save(w.revision, next)).error, true);
      assert.equal((await repo.load()).revision, w.revision);
    }
    const approved = w.state.purchases.find((p) => p.quoteId === "N-1001")!;
    state = applyPurchaseCommand(w.state, {
      kind: "purchase-receive",
      purchaseId: approved.id!,
      expected: purchaseSignature(approved),
    });
    assert.equal((await repo.save(w.revision, state)).error, false);
    w = await repo.load();
    assert.deepEqual(w.state.stock, createDemoState().stock);
    const downgrade = structuredClone(w.state);
    downgrade.purchases.find((p) => p.id === approved.id)!.received = false;
    assert.equal((await repo.save(w.revision, downgrade)).error, true);
    assert.equal(
      (await repo.save(w.revision, createDemoState(), true)).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.quotes.length, 0);
    assert.equal(w.state.orders.length, 3);
    assert.equal(w.state.products!.length, 6);
    assert.equal(
      (
        await db.query<{ v: number }>(
          "select supply_version as v from public.bh_record_workspaces",
        )
      ).rows[0].v,
      1,
    );
  } finally {
    await db.close();
  }
});
test("supply RLS, composite FKs and role checks deny cross-tenant/direct/private/anonymous writes", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new SupplyRepository(rpc);
    await login(firstActor);
    let a = await repo.load();
    assert.equal((await repo.save(a.revision, prepared(a.state))).error, false);
    a = await repo.load();
    await login(secondActor);
    const b = await repo.load();
    assert.notEqual(a.tenantId, b.tenantId);
    for (const table of [
      "bh_products",
      "bh_suppliers",
      "bh_purchases",
      "bh_purchase_items",
    ]) {
      assert.equal(
        (
          await db.query(`select * from public.${table} where tenant_id=$1`, [
            a.tenantId,
          ])
        ).rows.length,
        0,
      );
      await assert.rejects(
        db.query(`delete from public.${table}`),
        /permission denied/,
      );
    }
    for (const query of [
      "select business_hub_private.read_supply_records($1)",
      "select business_hub_private.seed_supply_catalog($1)",
    ])
      await assert.rejects(db.query(query, [a.tenantId]), /permission denied/);
    await assert.rejects(
      db.exec(
        "select business_hub_private.write_supply_records(1,'{}','reset')",
      ),
      /permission denied/,
    );
    const forged = toSupplyRecords({
      ...b.state,
      purchases: [
        {
          id: "forged",
          name: "Fictional material",
          qty: "1 ks",
          supplier: "Unknown fictional supplier",
          approved: false,
        },
      ],
    });
    Object.assign(forged.purchases[0], {
      tenant_id: a.tenantId,
      quote_id: "N-1001",
      source_quote_id: "N-1001",
      quote_version: 1,
      order_id: a.state.orders.find((o) => o.quoteId === "N-1001")!.id,
    });
    assert.ok(
      (
        await rpc("save_supply_workspace", {
          expected_revision: b.revision,
          payload: forged,
        })
      ).error,
    );
    assert.equal((await repo.load()).revision, b.revision);
    await db.query(
      "select set_config('request.jwt.claims','{\"is_anonymous\":true}',false)",
    );
    assert.equal(
      (await db.query("select * from public.bh_products")).rows.length,
      0,
    );
    await assert.rejects(repo.load());
    await login(secondActor);
    await db.exec("reset role");
    await db.query(
      "update public.bh_memberships set role='viewer' where user_id=$1",
      [secondActor],
    );
    await login(secondActor);
    assert.equal((await repo.load()).tenantId, b.tenantId);
    assert.equal((await repo.save(b.revision, b.state)).error, true);
    await login(firstActor, "anon");
    await assert.rejects(repo.load());
  } finally {
    await db.close();
  }
});
test("invalid supply values/links roll back atomically and unresolved proposals survive reload without name matching", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new SupplyRepository(rpc);
    let w = await repo.load();
    const next = structuredClone(w.state);
    next.purchases.push({
      id: "raw",
      name: "OSB 18 mm",
      qty: "one pallet",
      supplier: "Unresolved fictional supplier",
      approved: false,
    });
    assert.equal((await repo.save(w.revision, next)).error, false);
    w = await repo.load();
    assert.equal(
      w.state.purchases.find((p) => p.id === "raw")!.productId,
      undefined,
    );
    const payload = toSupplyRecords(w.state);
    assert.equal(
      payload.purchases.find((p) => p.id === "raw")!.supplier_id,
      null,
    );
    for (const change of [
      // Prices are editable since catalog editing; fixture names are not.
      (p: typeof payload) => {
        p.products[0].name = "Renamed";
        p.products[0].stock_name = "Renamed";
      },
      (p: typeof payload) => {
        p.purchases[0].supplier_id = "supplier-a";
      },
      (p: typeof payload) => {
        p.products[0].stock_quantity = "NaN";
      },
      (p: typeof payload) => {
        p.purchase_items[0].product_id = "missing";
      },
      (p: typeof payload) => {
        p.purchases[0].received = true;
        p.purchases[0].approved = false;
      },
      (p: typeof payload) => {
        p.remainder.purchases = [];
      },
    ]) {
      const invalid = structuredClone(payload);
      change(invalid);
      invalid.remainder.km = 999;
      assert.ok(
        (
          await rpc("save_supply_workspace", {
            expected_revision: w.revision,
            payload: invalid,
          })
        ).error,
      );
      assert.equal((await repo.load()).revision, w.revision);
    }
  } finally {
    await db.close();
  }
});
