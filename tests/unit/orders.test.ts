import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { normalizeCaseState, orderHref } from "../../src/demo/case-adapter";
import {
  applyOrderCommand,
  orderSignature,
  type OrderCommand,
} from "../../src/domain/orders";
import {
  applyDeliveryCommand,
  deliverySignature,
} from "../../src/domain/deliveries";
import { dashboardSummary, pipelineRows } from "../../src/domain/dashboard";
import { handleOrderCommand } from "../../src/server/orders/handler";
import type { DemoCommandPersistence } from "../../src/server/demo/command-handler";
const create: OrderCommand = {
  kind: "order-create",
  requestId: "a7876801-388a-49e4-a6aa-9907155194ac",
  fields: {
    name: "Fiktivní pergola",
    customer: "Ukázkový zákazník",
    place: "Fiktivní místo",
  },
};
const now = "2026-12-13T12:00:00Z";
test("creation is request-bound, idempotent and keeps unrelated customer records unlinked", () => {
  const source = createDemoState(),
    state = applyOrderCommand(source, create, now),
    order = state.orders.at(-1)!;
  assert.equal(source.orders.length, 3);
  assert.equal(order.status, "Přijato");
  assert.equal(order.number, "Z-1045");
  assert.equal(order.quoteId, undefined);
  assert.deepEqual(applyOrderCommand(state, create, now), state);
  assert.throws(() =>
    applyOrderCommand(state, {
      ...create,
      fields: { ...create.fields, name: "Different" },
    }),
  );
  assert.throws(() =>
    applyOrderCommand(state, {
      ...create,
      fields: { ...create.fields, name: " " },
    }),
  );
  assert.equal(dashboardSummary(state).active, 7);
  const row = pipelineRows(state).find((row) => row.id === order.number)!;
  assert.equal(row.href, `/orders/${order.id}`);
  assert.equal(row.net, null);
  assert.equal(row.stage, 1);
  state.orders.reverse();
  assert.equal(
    pipelineRows(state).find((row) => row.id === order.number)!.href,
    row.href,
  );
});
test("standalone preparation, edits, planning and delivery share guarded transitions and history", () => {
  let state = normalizeCaseState(createDemoState());
  const id = "demo-order-2";
  const ready: OrderCommand = {
    kind: "order-ready",
    orderId: id,
    expected: orderSignature(state, id),
    acknowledged: true,
  };
  assert.throws(() =>
    applyOrderCommand(state, {
      ...ready,
      acknowledged: false,
    } as unknown as OrderCommand),
  );
  state = applyOrderCommand(state, ready, now);
  assert.deepEqual(
    applyOrderCommand(
      state,
      { ...ready, expected: orderSignature(state, id) },
      now,
    ),
    state,
  );
  assert.throws(() => applyOrderCommand(state, ready, now));
  const stock = structuredClone(state.stock);
  for (const kind of [
    "delivery-add",
    "delivery-dispatch",
    "delivery-complete",
  ] as const) {
    const order = state.orders.find((order) => order.id === id)!;
    if (kind === "delivery-dispatch") {
      assert.throws(() =>
        applyOrderCommand(state, {
          kind: "order-edit",
          orderId: id,
          expected: orderSignature(state, id),
          fields: { name: "new", customer: "", place: "" },
        }),
      );
    }
    state = applyDeliveryCommand(
      state,
      { kind, orderId: id, expected: deliverySignature(order) },
      now,
    );
  }
  assert.equal(state.orders[1].status, "Dokončeno");
  assert.ok(!state.routeOrderIds!.includes(id));
  assert.deepEqual(state.stock, stock);
  assert.equal(state.purchases.length, 0);
  assert.equal(
    pipelineRows(state).find((row) => row.id === "Z-1043")!.stage,
    6,
  );
  assert.throws(() =>
    applyOrderCommand(state, {
      kind: "order-wait",
      orderId: id,
      expected: orderSignature(state, id),
    }),
  );
  assert.equal(state.orders[1].deliveryEvents!.length, 4);
});
test("waiting removes planned stops; stale edits, missing records and linked/orphan quotes cannot bypass case rules", () => {
  let state = normalizeCaseState(createDemoState());
  const id = "demo-order-1";
  const stale = orderSignature(state, id);
  state = applyOrderCommand(
    state,
    { kind: "order-wait", orderId: id, expected: stale },
    now,
  );
  assert.ok(!state.routeOrderIds!.includes(id));
  assert.deepEqual(state.route, [2]);
  assert.throws(() =>
    applyOrderCommand(state, {
      kind: "order-ready",
      orderId: id,
      expected: stale,
      acknowledged: true,
    }),
  );
  state = applyOrderCommand(
    state,
    {
      kind: "order-edit",
      orderId: id,
      expected: orderSignature(state, id),
      fields: { name: "<script>alert(1)</script>", customer: "", place: "" },
    },
    now,
  );
  assert.equal(state.orders[0].place, "");
  state = applyOrderCommand(
    state,
    {
      kind: "order-ready",
      orderId: id,
      expected: orderSignature(state, id),
      acknowledged: true,
    },
    now,
  );
  assert.throws(() =>
    applyDeliveryCommand(state, {
      kind: "delivery-add",
      orderId: id,
      expected: deliverySignature(state.orders[0]),
    }),
  );
  assert.throws(() =>
    applyOrderCommand(state, {
      kind: "order-wait",
      orderId: "missing",
      expected: "",
    }),
  );
  state.orders[0].quoteId = "missing-quote";
  assert.equal(orderHref(state, id), `/orders/${id}`);
  assert.throws(() =>
    applyOrderCommand(state, {
      kind: "order-wait",
      orderId: id,
      expected: orderSignature(state, id),
    }),
  );
});
test("order endpoint rejects unauthenticated/foreign/stale/strict inputs and final CAS conflicts", async () => {
  let state = createDemoState(),
    revision = 3,
    authenticated = true,
    race = false,
    writes = 0;
  const persistence: DemoCommandPersistence = {
    async read() {
      return {
        status: authenticated ? 200 : 401,
        data: authenticated ? { tenantId: "fixture", state, revision } : null,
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
    handleOrderCommand(
      new Request("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      persistence,
    );
  authenticated = false;
  assert.equal((await send({ revision, command: create })).status, 401);
  authenticated = true;
  assert.equal(
    (await send({ revision, command: create }, "https://evil.invalid")).status,
    403,
  );
  assert.equal((await send({ revision: 2, command: create })).status, 409);
  assert.equal(
    (await send({ revision, command: create, tenantId: "other" })).status,
    400,
  );
  assert.equal(
    (await send({ revision, command: { ...create, status: "Dokončeno" } }))
      .status,
    400,
  );
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command: create })).status, 409);
  assert.equal(state.orders.length, 3);
  race = false;
  assert.equal((await send({ revision, command: create })).status, 200);
  assert.equal(state.orders.length, 4);
});
test("a company without orders numbers its first order Z-1, demo companies continue after the fixtures", () => {
  const empty = {
    ...createDemoState(),
    orders: [],
    route: [],
    routeOrderIds: [],
  };
  const first = applyOrderCommand(empty, create, now).orders.at(-1)!;
  assert.equal(first.number, "Z-1");
  const demo = applyOrderCommand(createDemoState(), create, now).orders.at(-1)!;
  assert.ok(Number(demo.number!.slice(2)) > 1041);
});
