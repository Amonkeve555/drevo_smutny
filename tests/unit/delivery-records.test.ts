import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { DeliveryRepository } from "../../src/server/business/delivery-repository";
import { SupplyRepository } from "../../src/server/business/supply-repository";
import { BusinessRepository } from "../../src/server/business/repository";
import {
  toDeliveryRecords,
  fromDeliveryRecords,
} from "../../src/server/business/delivery-records";
import { toSupplyRecords } from "../../src/server/business/supply-records";
import { createDemoState } from "../../src/demo/schema";
import {
  normalizeCaseState,
  setRouteOrderIds,
} from "../../src/demo/case-adapter";
import {
  applyDeliveryCommand,
  deliverySignature,
} from "../../src/domain/deliveries";

test("delivery records preserve stable stop order, exact distance and legacy ineligible stops", () => {
  const state = normalizeCaseState(createDemoState());
  state.km = 12.3456;
  const payload = toDeliveryRecords(state);
  assert.equal(payload.delivery_plan.manual_km, "12.3456");
  assert.equal(payload.delivery_stops.length, state.route.length);
  for (const key of ["route", "routeOrderIds", "km"])
    assert.ok(!(key in payload.remainder));
  const reordered = structuredClone(state);
  reordered.orders.reverse();
  setRouteOrderIds(reordered, state.routeOrderIds!);
  assert.deepEqual(
    toDeliveryRecords(reordered).delivery_stops,
    payload.delivery_stops,
  );
  assert.deepEqual(toDeliveryRecords(fromDeliveryRecords(payload)), payload);
  const invalid = structuredClone(payload);
  invalid.delivery_stops[0].position = 99;
  assert.throws(() => fromDeliveryRecords(invalid));
});

test("delivery SQL converts original, business and supply formats without keeping route JSON", async () => {
  for (const predecessor of ["legacy", "business", "supply"] as const) {
    const { db, login, rpc } = await businessDb();
    try {
      await login();
      if (predecessor === "business") await new BusinessRepository(rpc).load();
      if (predecessor === "supply") await new SupplyRepository(rpc).load();
      const repo = new DeliveryRepository(rpc),
        w = await repo.load();
      assert.deepEqual(w.state.route, createDemoState().route);
      assert.equal((await repo.load()).revision, w.revision);
      const row = await db.query<{ invalid: boolean; stops: number }>(
        "select state ?| array['route','routeOrderIds','km'] as invalid, (select count(*)::int from public.bh_delivery_stops) as stops from public.bh_demo_snapshots",
      );
      assert.equal(row.rows[0].invalid, false);
      assert.equal(row.rows[0].stops, w.state.route.length);
      assert.equal(
        (await repo.save(w.revision, { ...w.state, km: 42.1234 })).error,
        false,
      );
      assert.equal((await repo.load()).state.km, 42.1234);
    } finally {
      await db.close();
    }
  }
});

test("delivery cutover retries a racing supply writer and blocks every older writer after conversion", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const old = new SupplyRepository(rpc),
      before = await old.load();
    let raced = false;
    const repo = new DeliveryRepository(async (name, args) => {
      if (name === "migrate_delivery_workspace" && !raced) {
        raced = true;
        assert.equal(
          (await old.save(before.revision, { ...before.state, km: 88 })).error,
          false,
        );
      }
      return rpc(name, args);
    });
    const w = await repo.load();
    assert.equal(w.state.km, 88);
    for (const name of [
      "save_supply_workspace",
      "reset_supply_workspace",
      "migrate_supply_workspace",
    ]) {
      assert.ok(
        (
          await rpc(name, {
            expected_revision: w.revision,
            payload: toSupplyRecords(w.state),
          })
        ).error,
      );
      await assert.rejects(
        db.query(`select business_hub_private.${name}($1,$2)`, [
          w.revision,
          JSON.stringify(toSupplyRecords(w.state)),
        ]),
        /Delivery migrated/,
      );
    }
    assert.equal(
      (await new BusinessRepository(rpc).save(w.revision, w.state)).error,
      true,
    );
    await assert.rejects(
      db.query("select public.save_demo_workspace($1,$2)", [
        w.revision,
        JSON.stringify(w.state),
      ]),
    );
    const concurrent = await Promise.all([
      repo.save(w.revision, { ...w.state, km: 50 }),
      repo.save(w.revision, { ...w.state, km: 60 }),
    ]);
    assert.equal(concurrent.filter((r) => r.revision !== null).length, 1);
    assert.equal(
      concurrent.filter((r) => r.revision === null && !r.error).length,
      1,
    );
    const current = await repo.load();
    assert.deepEqual(await repo.save(w.revision, createDemoState(), true), {
      revision: null,
      error: false,
    });
    assert.deepEqual(await repo.load(), current);
    assert.equal(
      (
        await rpc("save_delivery_workspace", {
          expected_revision: null,
          payload: toDeliveryRecords(current.state),
        })
      ).data,
      null,
    );
  } finally {
    await db.close();
  }
});

test("delivery SQL rejects malformed sequences, missing references and residual routes atomically", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new DeliveryRepository(rpc),
      w = await repo.load(),
      payload = toDeliveryRecords(w.state);
    for (const mutate of [
      (p: typeof payload) => {
        p.delivery_stops[0].order_id = "missing-order";
      },
      (p: typeof payload) => {
        p.delivery_stops[0].order_id = p.delivery_stops[1].order_id;
      },
      (p: typeof payload) => {
        p.delivery_stops[0].position = 4;
      },
      (p: typeof payload) => {
        p.delivery_stops[0].position = p.delivery_stops[1].position;
      },
      (p: typeof payload) => {
        p.delivery_plan.manual_km = "-1";
      },
      (p: typeof payload) => {
        p.delivery_plan.manual_km = "0.00001";
      },
      (p: typeof payload) => {
        p.delivery_plan.manual_km = "NaN";
      },
      (p: typeof payload) => {
        p.remainder.route = [];
      },
    ]) {
      const invalid = structuredClone(payload);
      mutate(invalid);
      assert.ok(
        (
          await rpc("save_delivery_workspace", {
            expected_revision: w.revision,
            payload: invalid,
          })
        ).error,
      );
      assert.deepEqual(await repo.load(), w);
    }
  } finally {
    await db.close();
  }
});

test("delivery records persist dispatch/completion and reset safely clears dependent stops", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new DeliveryRepository(rpc);
    let w = await repo.load();
    const id = w.state.routeOrderIds![0];
    // Existing legacy routes may contain waiting orders; explicitly prepare a fictional order.
    const ready = structuredClone(w.state);
    ready.orders.find((o) => o.id === id)!.status = "Připraveno";
    assert.equal((await repo.save(w.revision, ready)).error, false);
    w = await repo.load();
    for (const kind of ["delivery-dispatch", "delivery-complete"] as const) {
      const order = w.state.orders.find((o) => o.id === id)!;
      const next = applyDeliveryCommand(w.state, {
        kind,
        orderId: id,
        expected: deliverySignature(order),
      });
      assert.equal((await repo.save(w.revision, next)).error, false);
      w = await repo.load();
    }
    assert.ok(!w.state.routeOrderIds!.includes(id));
    assert.equal(w.state.orders.find((o) => o.id === id)!.status, "Dokončeno");
    assert.deepEqual(w.state.stock, createDemoState().stock);
    assert.equal(
      (await repo.save(w.revision, createDemoState(), true)).error,
      false,
    );
    w = await repo.load();
    assert.deepEqual(w.state.route, createDemoState().route);
    assert.equal(
      (
        await db.query<{ v: number }>(
          "select delivery_version as v from public.bh_record_workspaces",
        )
      ).rows[0].v,
      1,
    );
  } finally {
    await db.close();
  }
});

test("delivery RLS, actor-derived writes and private helpers deny tenant, role and anonymous bypasses", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new DeliveryRepository(rpc);
    await login(firstActor);
    let a = await repo.load();
    const unique = structuredClone(a.state);
    unique.orders[0].id = "tenant-a-order";
    setRouteOrderIds(unique, ["tenant-a-order"]);
    assert.equal((await repo.save(a.revision, unique)).error, false);
    a = await repo.load();
    await login(secondActor);
    const b = await repo.load();
    for (const table of ["bh_delivery_plans", "bh_delivery_stops"]) {
      assert.equal(
        (
          await db.query(`select * from public.${table} where tenant_id=$1`, [
            a.tenantId,
          ])
        ).rows.length,
        0,
      );
      await assert.rejects(
        db.exec(`delete from public.${table}`),
        /permission denied/,
      );
    }
    await assert.rejects(
      db.query("select business_hub_private.read_delivery_records($1)", [
        a.tenantId,
      ]),
      /permission denied/,
    );
    await assert.rejects(
      db.exec(
        "select business_hub_private.write_delivery_records(1,'{}','reset')",
      ),
      /permission denied/,
    );
    const forged = toDeliveryRecords(b.state);
    forged.delivery_stops[0].order_id = "tenant-a-order";
    assert.ok(
      (
        await rpc("save_delivery_workspace", {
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
      (await db.exec("select * from public.bh_delivery_stops"))[0].rows.length,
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
    await db.exec("reset role");
    await db.query("delete from public.bh_memberships where user_id=$1", [
      secondActor,
    ]);
    await login(secondActor);
    for (const table of ["bh_delivery_plans", "bh_delivery_stops"])
      assert.equal(
        (await db.query(`select * from public.${table}`)).rows.length,
        0,
      );
    await assert.rejects(repo.load());
    assert.equal((await repo.save(b.revision, b.state)).error, true);
    await login(firstActor, "anon");
    await assert.rejects(repo.load());
  } finally {
    await db.close();
  }
});

test("delivery repository fails closed on provider errors and bounds conversion retries", async () => {
  const state = createDemoState();
  const failed = new DeliveryRepository(async () => ({
    data: null,
    error: new Error("Unavailable"),
  }));
  await assert.rejects(failed.load(), /unavailable/);
  assert.deepEqual(await failed.save(1, state), {
    revision: null,
    error: true,
  });
  const unexpected = new DeliveryRepository(async () => ({
    data: 999,
    error: null,
  }));
  assert.deepEqual(await unexpected.save(1, state), {
    revision: null,
    error: true,
  });
  let reads = 0;
  const racing = new DeliveryRepository(async (name) => {
    if (name === "get_delivery_workspace") {
      reads++;
      return {
        data: { tenantId: firstActor, revision: reads, legacyState: state },
        error: null,
      };
    }
    return { data: null, error: null };
  });
  await assert.rejects(racing.load(), /changed during migration/);
  assert.equal(reads, 3);
});
