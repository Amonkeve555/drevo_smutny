import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { BusinessRepository } from "../../src/server/business/repository";
import {
  toBusinessRecords,
  fromBusinessRecords,
} from "../../src/server/business/records";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand, caseTotals } from "../../src/domain/cases";
const now = "2026-12-13T12:00:00Z";
function quoted() {
  return ensureDemoQuote(createDemoState(), "demo-mail-1").state;
}
test("normalized record projection preserves exact financial values, stable links and sealed versions", () => {
  let state = quoted();
  state = applyCaseCommand(
    state,
    { kind: "approve-quote", quoteId: "N-1001" },
    now,
  );
  const payload = toBusinessRecords(state),
    restored = fromBusinessRecords(payload);
  assert.equal(payload.lines[0].product_id, "larch-decking");
  assert.equal(payload.lines[0].price, "890");
  assert.ok(!("quotes" in payload.remainder));
  assert.ok(!("orders" in payload.remainder));
  assert.deepEqual(caseTotals(restored.quotes[0]), caseTotals(state.quotes[0]));
  assert.deepEqual(toBusinessRecords(restored), payload);
  assert.equal(restored.quotes[0].mailId, "demo-mail-1");
});
test("actual business migration and RPCs store orders/quotes outside JSON and preserve updates atomically", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repository = new BusinessRepository(rpc);
    let workspace = await repository.load();
    assert.equal(workspace.revision, 1);
    assert.equal(workspace.state.orders.length, 3);
    assert.equal(
      (await db.query("select * from public.bh_orders")).rows.length,
      3,
    );
    assert.equal(
      (
        await db.query<{ value: boolean }>(
          "select state ? 'orders' as value from public.bh_demo_snapshots",
        )
      ).rows[0].value,
      false,
    );
    let state = ensureDemoQuote(workspace.state, "demo-mail-1").state;
    let saved = await repository.save(workspace.revision, state);
    assert.equal(saved.error, false);
    assert.equal(saved.revision, 2);
    workspace = await repository.load();
    state = applyCaseCommand(
      workspace.state,
      { kind: "approve-quote", quoteId: "N-1001" },
      now,
    );
    saved = await repository.save(workspace.revision, state);
    assert.equal(saved.error, false);
    workspace = await repository.load();
    state = applyCaseCommand(
      workspace.state,
      { kind: "confirm", quoteId: "N-1001" },
      now,
    );
    saved = await repository.save(workspace.revision, state);
    assert.equal(saved.error, false);
    const rows = await db.query<{ quote_id: string; quote_version: number }>(
      "select quote_id,quote_version from public.bh_orders where quote_id is not null",
    );
    assert.deepEqual(rows.rows, [{ quote_id: "N-1001", quote_version: 1 }]);
    workspace = await repository.load();
    assert.equal(workspace.state.quotes[0].approvedRevisions!.length, 1);
    assert.equal(workspace.state.orders.length, 4);
    const actor = await db.query<{ recorded_by: string }>(
      "select recorded_by from public.bh_quote_revisions",
    );
    assert.equal(actor.rows[0].recorded_by, firstActor);
  } finally {
    await db.close();
  }
});

test("tenant-scoped keys/RLS and private helpers deny cross-company, direct, anonymous and revoked access", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repository = new BusinessRepository(rpc);
    await login(firstActor);
    let a = await repository.load();
    const saveA = await repository.save(
      a.revision,
      ensureDemoQuote(a.state, "demo-mail-1").state,
    );
    assert.equal(saveA.error, false);
    a = await repository.load();
    await login(secondActor);
    let b = await repository.load();
    assert.notEqual(a.tenantId, b.tenantId);
    assert.equal(
      (
        await repository.save(
          b.revision,
          ensureDemoQuote(b.state, "demo-mail-1").state,
        )
      ).error,
      false,
    );
    b = await repository.load();
    for (const name of [
      "bh_quotes",
      "bh_quote_lines",
      "bh_quote_revisions",
      "bh_quote_revision_lines",
      "bh_orders",
      "bh_record_workspaces",
    ])
      assert.equal(
        (
          await db.query(`select * from public.${name} where tenant_id=$1`, [
            a.tenantId,
          ])
        ).rows.length,
        0,
      );
    await assert.rejects(
      db.exec("update public.bh_quotes set notes='bad'"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select business_hub_private.read_records($1)", [a.tenantId]),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select business_hub_private.write_records(0,'{}','reset')"),
      /permission denied/,
    );
    await db.query(
      "select set_config('request.jwt.claims','{\"is_anonymous\":true}',false)",
    );
    assert.equal(
      (await db.query("select * from public.bh_orders")).rows.length,
      0,
    );
    await assert.rejects(repository.load());
    await login(secondActor);
    await db.exec("reset role");
    await db.query(
      "update public.bh_memberships set role='viewer' where user_id=$1",
      [secondActor],
    );
    await login(secondActor);
    assert.equal((await repository.load()).tenantId, b.tenantId);
    assert.equal((await repository.save(b.revision, b.state)).error, true);
    await db.exec("reset role");
    await db.query("delete from public.bh_memberships where user_id=$1", [
      secondActor,
    ]);
    await login(secondActor);
    await assert.rejects(repository.load());
    assert.equal(
      (await db.query("select * from public.bh_orders")).rows.length,
      0,
    );
    await login(firstActor, "anon");
    await assert.rejects(repository.load());
    await assert.rejects(
      db.exec("select * from public.bh_orders"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
test("sealed revisions reject whole-state tampering atomically while new revisions and notes remain editable", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repository = new BusinessRepository(rpc);
    let workspace = await repository.load();
    const state = applyCaseCommand(
      ensureDemoQuote(workspace.state, "demo-mail-1").state,
      { kind: "approve-quote", quoteId: "N-1001" },
      now,
    );
    assert.equal(
      (await repository.save(workspace.revision, state)).error,
      false,
    );
    workspace = await repository.load();
    for (const change of [
      (state: typeof workspace.state) => {
        state.quotes[0].lines[0].price = 1;
      },
      (state: typeof workspace.state) => {
        state.quotes[0].approvedRevisions![0].lines[0].price = 1;
      },
      (state: typeof workspace.state) => {
        state.quotes[0].approvedRevisions = [];
      },
      (state: typeof workspace.state) => {
        state.quotes[0].customer = "Other";
      },
      (state: typeof workspace.state) => {
        state.quotes[0].state = "Koncept";
      },
    ]) {
      const next = structuredClone(workspace.state);
      change(next);
      next.km = 999;
      assert.equal(
        (await repository.save(workspace.revision, next)).error,
        true,
      );
      const unchanged = await repository.load();
      assert.equal(unchanged.revision, workspace.revision);
      assert.equal(unchanged.state.km, 42);
      assert.equal(unchanged.state.quotes[0].lines[0].price, 890);
    }
    let next = applyCaseCommand(
      workspace.state,
      { kind: "revise", quoteId: "N-1001" },
      now,
    );
    next.quotes[0].lines[0].price = 900;
    next.quotes[0].notes = "Fictional note";
    assert.equal(
      (await repository.save(workspace.revision, next)).error,
      false,
    );
    workspace = await repository.load();
    assert.equal(workspace.state.quotes[0].lines[0].price, 900);
    assert.equal(
      workspace.state.quotes[0].approvedRevisions![0].lines[0].price,
      890,
    );
    next = applyCaseCommand(
      workspace.state,
      { kind: "approve-quote", quoteId: "N-1001" },
      now,
    );
    assert.equal(
      (await repository.save(workspace.revision, next)).error,
      false,
    );
    assert.equal(
      (await db.query("select * from public.bh_quote_revisions")).rows.length,
      2,
    );
    assert.equal(
      (await db.query("select * from public.bh_quote_revision_lines")).rows
        .length,
      6,
    );
  } finally {
    await db.close();
  }
});
test("legacy cutover preserves fixture data, reconciles races and blocks old writers after migration", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    await db.exec("select public.get_demo_workspace()");
    const before = applyCaseCommand(
      quoted(),
      { kind: "approve-quote", quoteId: "N-1001" },
      now,
    );
    before.quotes[0].notes = "Preserved";
    await db.query("select public.save_demo_workspace(0,$1::jsonb)", [
      JSON.stringify(before),
    ]);
    let raced = false;
    const repository = new BusinessRepository(async (name, args) => {
      if (name === "migrate_business_workspace" && !raced) {
        raced = true;
        const changed = structuredClone(before);
        changed.km = 111;
        await db.query("select public.save_demo_workspace(1,$1::jsonb)", [
          JSON.stringify(changed),
        ]);
      }
      return rpc(name, args);
    });
    const workspace = await repository.load();
    assert.equal(workspace.revision, 3);
    assert.equal(workspace.state.km, 111);
    assert.equal(workspace.state.quotes[0].notes, "Preserved");
    assert.equal(
      workspace.state.quotes[0].approvedRevisions![0].lines[0].price,
      890,
    );
    assert.equal((await repository.load()).revision, 3);
    await assert.rejects(
      db.query("select public.save_demo_workspace(3,$1::jsonb)", [
        JSON.stringify(before),
      ]),
      /Workspace migrated/,
    );
    await assert.rejects(
      db.query(
        "select business_hub_private.save_snapshot_workspace_v1(3,$1::jsonb)",
        [JSON.stringify(before)],
      ),
      /permission denied/,
    );
    assert.equal(
      (await db.query("select * from public.bh_record_workspaces")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});
test("CAS handles concurrent/stale/null writes and invalid FK/decimals roll back all changes", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repository = new BusinessRepository(rpc);
    let workspace = await repository.load();
    const results = await Promise.all([
      repository.save(workspace.revision, { ...workspace.state, km: 50 }),
      repository.save(workspace.revision, { ...workspace.state, km: 60 }),
    ]);
    assert.equal(results.filter((r) => r.revision !== null).length, 1);
    assert.equal(
      results.filter((r) => !r.error && r.revision === null).length,
      1,
    );
    workspace = await repository.load();
    const payload = toBusinessRecords(workspace.state);
    assert.equal(
      (
        await rpc("save_business_workspace", {
          expected_revision: null,
          payload,
        })
      ).data,
      null,
    );
    const invalid = structuredClone(payload);
    invalid.orders[0].quote_id = "missing";
    invalid.orders[0].quote_version = 1;
    invalid.remainder.km = 999;
    assert.ok(
      (
        await rpc("save_business_workspace", {
          expected_revision: workspace.revision,
          payload: invalid,
        })
      ).error,
    );
    assert.equal((await repository.load()).revision, workspace.revision);
    assert.notEqual((await repository.load()).state.km, 999);
    const next = ensureDemoQuote(workspace.state, "demo-mail-1").state;
    next.quotes[0].lines[0].qty = 0.1;
    next.quotes[0].lines[0].price = 0.2;
    assert.equal(
      (await repository.save(workspace.revision, next)).error,
      false,
    );
    workspace = await repository.load();
    assert.equal(
      (
        await db.query<{ value: string }>(
          "select (quantity*price)::text as value from public.bh_quote_lines where position=0",
        )
      ).rows[0].value,
      "0.02",
    );
    const bad = toBusinessRecords(workspace.state);
    bad.lines[0].quantity = "NaN";
    assert.ok(
      (
        await rpc("save_business_workspace", {
          expected_revision: workspace.revision,
          payload: bad,
        })
      ).error,
    );
    assert.equal((await repository.load()).revision, workspace.revision);
  } finally {
    await db.close();
  }
});
test("explicit fictional reset is separate from ordinary saves, atomic, versioned and leaves migration active", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repository = new BusinessRepository(rpc);
    let workspace = await repository.load();
    const state = applyCaseCommand(
      ensureDemoQuote(workspace.state, "demo-mail-1").state,
      { kind: "approve-quote", quoteId: "N-1001" },
      now,
    );
    assert.equal(
      (await repository.save(workspace.revision, state)).error,
      false,
    );
    workspace = await repository.load();
    assert.equal(
      (await repository.save(workspace.revision, createDemoState())).error,
      true,
    );
    assert.equal(
      (await repository.save(workspace.revision - 1, createDemoState(), true))
        .revision,
      null,
    );
    assert.equal(
      (await repository.save(workspace.revision, createDemoState(), true))
        .error,
      false,
    );
    workspace = await repository.load();
    assert.equal(workspace.state.quotes.length, 0);
    assert.equal(workspace.state.orders.length, 3);
    for (const table of [
      "bh_quote_lines",
      "bh_quote_revisions",
      "bh_quote_revision_lines",
    ])
      assert.equal(
        (await db.query(`select * from public.${table}`)).rows.length,
        0,
      );
    assert.equal(
      (await db.query("select * from public.bh_record_workspaces")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

test("composite revision FK cannot link an order to another tenant and reordering keeps stable routes", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repository = new BusinessRepository(rpc);
    await login(firstActor);
    let a = await repository.load();
    let state = ensureDemoQuote(a.state, "demo-mail-1").state;
    for (const kind of ["approve-quote", "confirm"] as const)
      state = applyCaseCommand(state, { kind, quoteId: "N-1001" }, now);
    assert.equal((await repository.save(a.revision, state)).error, false);
    a = await repository.load();
    await login(secondActor);
    let b = await repository.load();
    const forged = toBusinessRecords(b.state);
    forged.orders[0].quote_id = "N-1001";
    forged.orders[0].quote_version = 1;
    Object.assign(forged.orders[0], { tenant_id: a.tenantId });
    assert.ok(
      (
        await rpc("save_business_workspace", {
          expected_revision: b.revision,
          payload: forged,
        })
      ).error,
    );
    assert.equal((await repository.load()).revision, b.revision);
    const reordered = structuredClone(b.state);
    reordered.orders.reverse();
    assert.equal((await repository.save(b.revision, reordered)).error, false);
    b = await repository.load();
    assert.deepEqual(
      b.state.orders.map((o) => o.id),
      ["demo-order-3", "demo-order-2", "demo-order-1"],
    );
    assert.deepEqual(b.state.routeOrderIds, ["demo-order-1", "demo-order-3"]);
    assert.deepEqual(b.state.route, [2, 0]);
  } finally {
    await db.close();
  }
});
