import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { toAssistantRecords } from "../../src/server/business/assistant-records";
type Payload = ReturnType<typeof toAssistantRecords>;
import { createDemoState, createEmptyState } from "../../src/demo/schema";
import { getProducts } from "../../src/demo/case-adapter";
import {
  applyCatalogCommand,
  contactsSignature,
} from "../../src/domain/catalog";
import { applyCaseCommand } from "../../src/domain/cases";
import { ensureDemoQuote } from "../../src/domain/inbox";
import {
  inventoryItems,
  applyInventoryCommand,
} from "../../src/domain/inventory";
import { applyPurchaseCommand } from "../../src/domain/purchasing";
import { supplierRows } from "../../src/domain/suppliers";
import {
  applySettingsCommand,
  settingsSnapshotHash,
} from "../../src/domain/settings";

const supplierRequest = "11111111-1111-4111-8111-111111111111";
const productRequest = "22222222-2222-4222-8222-222222222222";
function withAdditions(state = createDemoState()) {
  state = applyCatalogCommand(state, {
    kind: "catalog-add-supplier",
    requestId: supplierRequest,
    name: "Pila Novák (fiktivní)",
    focus: "Řezivo",
    description: "Hranoly a fošny",
  });
  return applyCatalogCommand(state, {
    kind: "catalog-add-product",
    requestId: productRequest,
    name: "Hranol smrk 100 × 100",
    unit: "m",
    supplierId: `supplier-${supplierRequest}`,
    quantity: "25,5",
    minimum: "40",
    cost: "89,90",
    price: "0",
  });
}

test("catalog commands append suppliers and stocked goods with idempotent request IDs", () => {
  const legacy = createDemoState();
  assert.equal(legacy.products, undefined);
  const state = withAdditions(legacy);
  assert.equal(state.suppliers!.length, 3);
  assert.equal(state.products!.length, 7);
  assert.equal(state.stock.length, 5);
  // Materializing the legacy fixture catalog keeps existing IDs and positions.
  assert.deepEqual(
    getProducts(state)
      .slice(0, 6)
      .map((p) => [p.id, p.legacyIndex]),
    getProducts(legacy).map((p) => [p.id, p.legacyIndex]),
  );
  const item = inventoryItems(state).find((i) => i.name.startsWith("Hranol"))!;
  assert.equal(item.qty, 25.5);
  assert.equal(item.min, 40);
  assert.equal(item.low, true);
  assert.equal(item.supplier, "Pila Novák (fiktivní)");
  const supplier = supplierRows(state).find(
    (s) => s.id === `supplier-${supplierRequest}`,
  )!;
  assert.deepEqual(
    supplier.products.map((p) => p.id),
    [`product-${productRequest}`],
  );
  // Exact retry is a no-op; reused request with other content and duplicates fail.
  assert.deepEqual(withAdditions(state), state);
  assert.throws(
    () =>
      applyCatalogCommand(state, {
        kind: "catalog-add-supplier",
        requestId: supplierRequest,
        name: "Jiný",
        focus: "",
        description: "",
      }),
    /jiným obsahem/,
  );
  assert.throws(
    () =>
      applyCatalogCommand(state, {
        kind: "catalog-add-supplier",
        requestId: crypto.randomUUID(),
        name: " pila novák (FIKTIVNÍ) ",
        focus: "",
        description: "",
      }),
    /už existuje/,
  );
  for (const bad of [
    { unit: "l" },
    { quantity: "-1" },
    { cost: "1e9" },
    { supplierId: "missing-supplier" },
  ])
    assert.throws(() =>
      applyCatalogCommand(state, {
        kind: "catalog-add-product",
        requestId: crypto.randomUUID(),
        name: "Jiná položka",
        unit: "ks",
        supplierId: null,
        quantity: "1",
        minimum: "0",
        cost: "1",
        price: "0",
        ...bad,
      } as never),
    );
  // Replenishment and manual purchases work with the added entries.
  const replenished = applyInventoryCommand(state, {
    kind: "replenish",
    productId: `product-${productRequest}`,
  });
  assert.equal(replenished.purchases.at(-1)!.qty, "14.5 m");
  const manual = applyPurchaseCommand(state, {
    kind: "purchase-create",
    requestId: crypto.randomUUID(),
    productId: null,
    name: "Fošna",
    quantity: "3",
    unit: "m³",
    supplier: "Pila Novák (fiktivní)",
  });
  assert.equal(
    manual.purchases.at(-1)!.supplierId,
    `supplier-${supplierRequest}`,
  );
  assert.throws(() =>
    applyPurchaseCommand(state, {
      kind: "purchase-create",
      requestId: crypto.randomUUID(),
      productId: null,
      name: "Fošna",
      quantity: "3",
      unit: "ks",
      supplier: "Neznámý dodavatel",
    }),
  );
  // Quotation lines still use the fixed legacy catalog positions.
  const quoted = ensureDemoQuote(state, "demo-mail-1").state;
  assert.throws(
    () =>
      applyCaseCommand(quoted, {
        kind: "add-line",
        quoteId: "N-1001",
        productId: `product-${productRequest}`,
      }),
    /kalkulaci/,
  );
  // Empty companies can start their own directory and stock.
  const empty = withAdditions(createEmptyState());
  assert.equal(empty.products!.length, 1);
  assert.equal(empty.products![0].stock, 0);
  assert.equal(empty.stock.length, 1);
});

test("database accepts appended catalog entries, keeps existing ones immutable and reset removes additions", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    let w = await repo.load();
    assert.equal(
      (await repo.save(w.revision, withAdditions(w.state), w)).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.suppliers!.length, 3);
    assert.equal(w.state.products!.length, 7);
    assert.equal(w.state.stock.at(-1)!.qty, 25.5);
    await db.exec("reset role");
    const row = (
      await db.query<{ stock_slot: number; cost: string; supplier_id: string }>(
        "select stock_slot,cost::text,supplier_id from public.bh_products where id=$1",
        [`product-${productRequest}`],
      )
    ).rows[0];
    assert.deepEqual(row, {
      stock_slot: 4,
      cost: "89.9",
      supplier_id: `supplier-${supplierRequest}`,
    });
    await login();
    // Existing and added rows cannot be edited or removed through ordinary saves.
    for (const mutate of [
      (s: typeof w.state) => {
        s.suppliers![0].name = "Přejmenovaný";
      },
      (s: typeof w.state) => {
        s.suppliers!.pop();
      },
      (s: typeof w.state) => {
        s.products!.at(-1)!.price = 5;
      },
      (s: typeof w.state) => {
        s.products!.pop();
        s.stock.pop();
      },
    ]) {
      const next = structuredClone(w.state);
      mutate(next);
      const r = await repo.save(w.revision, next, w);
      assert.equal(r.revision, null);
      assert.equal(r.error, true);
    }
    // Database rejects additions the domain would reject (unit, duplicate name).
    for (const bad of [
      (p: Payload) =>
        p.products.push({
          ...p.products.at(-1)!,
          id: "raw-unit",
          position: 7,
          stock_slot: 5,
          name: "Litr",
          stock_name: "Litr",
          unit: "l",
        }),
      (p: Payload) =>
        p.suppliers.push({
          ...p.suppliers.at(-1)!,
          id: "dup-name",
          position: 3,
        }),
    ]) {
      const payload = toAssistantRecords(w.state);
      bad(payload);
      const r = await rpc("save_team_workspace", {
        expected_tenant: w.tenantId,
        expected_selection: w.selectionVersion,
        expected_revision: w.revision,
        payload,
      });
      assert.match(
        String((r.error as { message?: string })?.message ?? r.error),
        /Invalid catalog addition/,
      );
    }
    // Another account never sees these entries.
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    assert.equal(other.state.suppliers!.length, 2);
    assert.equal(other.state.products!.length, 6);
    await login();
    w = await repo.load();
    const reset = await applySettingsCommand(w.state, {
      kind: "demo-reset",
      acknowledged: true,
      expected: await settingsSnapshotHash(w.state),
    });
    assert.equal((await repo.save(w.revision, reset, w, true)).error, false);
    w = await repo.load();
    assert.equal(w.state.suppliers!.length, 2);
    assert.equal(w.state.products!.length, 6);
    assert.equal(w.state.stock.length, 4);
  } finally {
    await db.close();
  }
});

test("an empty company can build its own supplier directory and stock", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    const home = await repo.load();
    const id = crypto.randomUUID();
    assert.equal(
      (
        await rpc("create_empty_workspace", {
          expected_tenant: home.tenantId,
          expected_selection: home.selectionVersion,
          request_id: id,
          workspace_name: "Prázdná firma",
          confirmed: true,
        })
      ).error,
      null,
    );
    await rpc("switch_team", {
      expected_tenant: home.tenantId,
      expected_selection: home.selectionVersion,
      target_tenant: id,
    });
    let w = await repo.load();
    const onlySupplier = applyCatalogCommand(w.state, {
      kind: "catalog-add-supplier",
      requestId: crypto.randomUUID(),
      name: "První dodavatel",
      focus: "",
      description: "",
    });
    assert.equal((await repo.save(w.revision, onlySupplier, w)).error, false);
    w = await repo.load();
    assert.equal(w.state.suppliers!.length, 1);
    assert.equal(w.state.products!.length, 0);
    assert.equal(
      (await repo.save(w.revision, withAdditions(w.state), w)).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.suppliers!.length, 2);
    assert.equal(inventoryItems(w.state)[0].qty, 25.5);
  } finally {
    await db.close();
  }
});

test("suppliers carry several editable contacts, persisted in their own table", async () => {
  const contacts = [
    {
      name: "Jan Novák",
      role: "obchod",
      phone: "+420 601 000 111",
      email: "jan@example.test",
    },
    { name: "Eva Malá", role: "", phone: "", email: "eva@example.test" },
  ];
  let state = applyCatalogCommand(createDemoState(), {
    kind: "catalog-add-supplier",
    requestId: supplierRequest,
    name: "Pila Novák (fiktivní)",
    focus: "",
    description: "",
    contacts,
  });
  const id = `supplier-${supplierRequest}`;
  const supplier = () => state.suppliers!.find((s) => s.id === id)!;
  assert.deepEqual(supplier().contacts, [
    { id: `contact-${supplierRequest}-1`, ...contacts[0] },
    {
      id: `contact-${supplierRequest}-2`,
      name: "Eva Malá",
      email: "eva@example.test",
    },
  ]);
  assert.throws(() =>
    applyCatalogCommand(state, {
      kind: "catalog-add-supplier",
      requestId: crypto.randomUUID(),
      name: "Jiný",
      focus: "",
      description: "",
      contacts: [{ name: "X", role: "", phone: "", email: "neplatny" }],
    }),
  );
  // Edit: keep one, change it, add a new one to a fixture supplier too.
  const expected = contactsSignature(supplier().contacts);
  const edit = {
    kind: "catalog-set-supplier-contacts" as const,
    requestId: crypto.randomUUID(),
    supplierId: id,
    expected,
    contacts: [
      {
        id: `contact-${supplierRequest}-2`,
        name: "Eva Malá",
        role: "účetní",
        phone: "",
        email: "eva@example.test",
      },
      { name: "Petr Dvořák", role: "", phone: "777 123 456", email: "" },
    ],
  };
  state = applyCatalogCommand(state, edit);
  assert.equal(supplier().contacts!.length, 2);
  assert.equal(supplier().contacts![0].role, "účetní");
  assert.deepEqual(applyCatalogCommand(state, edit), state);
  assert.throws(
    () =>
      applyCatalogCommand(state, {
        ...edit,
        requestId: crypto.randomUUID(),
        contacts: [],
      }),
    /změnily/,
  );
  state = applyCatalogCommand(state, {
    kind: "catalog-set-supplier-contacts",
    requestId: crypto.randomUUID(),
    supplierId: "supplier-a",
    expected: contactsSignature(),
    contacts: [{ name: "Fiktivní obchodník", role: "", phone: "", email: "" }],
  });

  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    let w = await repo.load();
    const next = structuredClone(w.state);
    next.suppliers = state.suppliers;
    assert.equal((await repo.save(w.revision, next, w)).error, false);
    w = await repo.load();
    assert.deepEqual(w.state.suppliers, state.suppliers);
    await db.exec("reset role");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from public.bh_supplier_contacts",
        )
      ).rows[0].n,
      3,
    );
    await login();
    // Older application payloads without contacts keep stored contacts.
    const legacy = toAssistantRecords(w.state) as Record<string, unknown>;
    delete legacy.supplier_contacts;
    const saved = await rpc("save_team_workspace", {
      expected_tenant: w.tenantId,
      expected_selection: w.selectionVersion,
      expected_revision: w.revision,
      payload: legacy,
    });
    assert.equal(saved.error, null);
    w = await repo.load();
    assert.equal(
      w.state.suppliers!.find((s) => s.id === id)!.contacts!.length,
      2,
    );
    // Database rejects malformed contacts even if the app check is bypassed.
    const bad = toAssistantRecords(w.state);
    bad.supplier_contacts[0].email = "not-an-email";
    const r = await rpc("save_team_workspace", {
      expected_tenant: w.tenantId,
      expected_selection: w.selectionVersion,
      expected_revision: w.revision,
      payload: bad,
    });
    assert.ok(r.error);
    // Other tenants cannot read them.
    await login(secondActor);
    await new TeamRepository(rpc).load();
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from public.bh_supplier_contacts",
        )
      ).rows[0].n,
      0,
    );
    await login();
    const reset = await applySettingsCommand(w.state, {
      kind: "demo-reset",
      acknowledged: true,
      expected: await settingsSnapshotHash(w.state),
    });
    assert.equal((await repo.save(w.revision, reset, w, true)).error, false);
    w = await repo.load();
    assert.ok(w.state.suppliers!.every((s) => !s.contacts));
  } finally {
    await db.close();
  }
});
