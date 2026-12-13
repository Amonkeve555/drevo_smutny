import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState, demoSchema } from "../../src/demo/schema";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand } from "../../src/domain/cases";
import {
  applyDeliveryCommand,
  deliveryRows,
  deliverySignature,
  deliveryTotals,
  parseDistance,
  type DeliveryCommand,
} from "../../src/domain/deliveries";
import { dashboardSummary, pipelineRows } from "../../src/domain/dashboard";
import { handleDeliveryCommand } from "../../src/server/deliveries/handler";
import type { DemoCommandPersistence } from "../../src/server/demo/command-handler";
const now = "2026-12-13T12:00:00Z";
const command = (
  state: ReturnType<typeof createDemoState>,
  kind:
    | "delivery-add"
    | "delivery-remove"
    | "delivery-dispatch"
    | "delivery-complete",
  id: string,
): DeliveryCommand => {
  const row = deliveryRows(state).find((row) => row.id === id)!;
  return { kind, orderId: id, expected: deliverySignature(row.order) };
};
test("legacy route normalization preserves stop order and stable references after orders reorder", () => {
  const original = createDemoState(),
    state = normalizeCaseState(original);
  assert.deepEqual(state.routeOrderIds, ["demo-order-1", "demo-order-3"]);
  state.orders.reverse();
  const normalized = normalizeCaseState(state);
  assert.deepEqual(normalized.route, [2, 0]);
  assert.deepEqual(normalized.routeOrderIds, state.routeOrderIds);
  assert.equal(original.routeOrderIds, undefined);
  assert.equal(dashboardSummary(normalized).stops, 2);
  assert.throws(() =>
    demoSchema.parse({ ...normalized, routeOrderIds: ["missing"] }),
  );
  assert.throws(() =>
    demoSchema.parse({
      ...normalized,
      routeOrderIds: ["demo-order-1", "demo-order-1"],
    }),
  );
});
test("distance validation and exact transport arithmetic preserve 42km fixture and fractional half-up rounding", () => {
  assert.deepEqual(deliveryTotals(42), {
    net: "840.00",
    vat: "176.40",
    gross: "1016.40",
  });
  assert.equal(parseDistance("0"), 0);
  assert.equal(parseDistance("1,2345"), 1.2345);
  assert.deepEqual(deliveryTotals("0.3333"), {
    net: "6.67",
    vat: "1.40",
    gross: "8.07",
  });
  for (const value of [
    "",
    "-1",
    "NaN",
    "Infinity",
    "1e3",
    "1.00001",
    "1000001",
  ])
    assert.throws(() => parseDistance(value));
  const state = applyDeliveryCommand(createDemoState(), {
    kind: "delivery-distance",
    value: "12,5",
  });
  assert.equal(state.km, 12.5);
  assert.equal(state.quotes.length, 0);
});
test("route reordering is absolute, retry safe and rejects lost/duplicate/stale stops", () => {
  let state = normalizeCaseState(createDemoState());
  const reorder = {
    kind: "delivery-reorder",
    expected: state.routeOrderIds!,
    orderIds: [...state.routeOrderIds!].reverse(),
  } as const;
  state = applyDeliveryCommand(state, reorder);
  state = applyDeliveryCommand(state, reorder);
  assert.deepEqual(state.route, [2, 0]);
  assert.throws(() =>
    applyDeliveryCommand(state, { ...reorder, orderIds: ["demo-order-1"] }),
  );
  assert.throws(() =>
    applyDeliveryCommand(state, {
      ...reorder,
      orderIds: ["demo-order-1", "demo-order-1"],
    }),
  );
  assert.throws(
    () =>
      applyDeliveryCommand(state, {
        ...reorder,
        expected: [],
        orderIds: ["demo-order-1", "demo-order-3"],
      }),
    /změnil/,
  );
  state = applyDeliveryCommand(
    state,
    command(state, "delivery-dispatch", "demo-order-3"),
    now,
  );
  assert.throws(
    () =>
      applyDeliveryCommand(state, {
        ...reorder,
        expected: state.routeOrderIds!,
        orderIds: ["demo-order-1", "demo-order-3"],
      }),
    /Během/,
  );
  assert.throws(
    () =>
      applyDeliveryCommand(
        state,
        command(state, "delivery-remove", "demo-order-3"),
      ),
    /Probíhající/,
  );
});
test("standalone orders require readiness, address and planning; retries never duplicate events or stops", () => {
  let state = normalizeCaseState(createDemoState());
  assert.throws(
    () =>
      applyDeliveryCommand(
        state,
        command(state, "delivery-add", "demo-order-2"),
      ),
    /připravenou/,
  );
  const remove = command(state, "delivery-remove", "demo-order-1");
  state = applyDeliveryCommand(state, remove);
  state = applyDeliveryCommand(state, remove);
  assert.throws(
    () =>
      applyDeliveryCommand(
        state,
        command(state, "delivery-dispatch", "demo-order-1"),
      ),
    /plánu/,
  );
  const add = command(state, "delivery-add", "demo-order-1");
  state = applyDeliveryCommand(state, add, now);
  state = applyDeliveryCommand(state, add, now);
  assert.equal(state.routeOrderIds!.length, 2);
  const dispatch = command(state, "delivery-dispatch", "demo-order-1");
  state = applyDeliveryCommand(state, dispatch, now);
  state = applyDeliveryCommand(state, dispatch, now);
  const complete = command(state, "delivery-complete", "demo-order-1");
  state = applyDeliveryCommand(state, complete, now);
  state = applyDeliveryCommand(state, complete, now);
  assert.equal(state.orders[0].status, "Dokončeno");
  assert.equal(state.orders[0].deliveryEvents!.length, 3);
  assert.equal(state.routeOrderIds!.length, 1);
  assert.equal(pipelineRows(state).filter((row) => row.stage === 6).length, 1);
  const stale = command(state, "delivery-add", "demo-order-3");
  state.orders[2].place = "Jiná adresa";
  assert.throws(() => applyDeliveryCommand(state, stale), /se změnily/);
  state.orders[2].place = "";
  assert.throws(
    () =>
      applyDeliveryCommand(
        state,
        command(state, "delivery-dispatch", "demo-order-3"),
      ),
    /Chybí/,
  );
});
test("case and global delivery commands share transitions, history, route removal and address checks", () => {
  let state: ReturnType<typeof createDemoState> = ensureDemoQuote(
    createDemoState(),
    "demo-mail-1",
  ).state;
  for (const kind of ["approve-quote", "confirm"] as const)
    state = applyCaseCommand(state, { kind, quoteId: "N-1001" }, now);
  assert.throws(
    () =>
      applyDeliveryCommand(
        state,
        command(state, "delivery-add", "order-N-1001"),
      ),
    /materiál/,
  );
  state = applyCaseCommand(
    state,
    { kind: "ready", quoteId: "N-1001", acknowledged: true },
    now,
  );
  state = applyDeliveryCommand(
    state,
    command(state, "delivery-add", "order-N-1001"),
    now,
  );
  const mismatch = structuredClone(state);
  mismatch.orders.at(-1)!.place = "Jiná adresa";
  assert.throws(
    () => applyCaseCommand(mismatch, { kind: "dispatch", quoteId: "N-1001" }),
    /připravte/,
  );
  assert.throws(
    () =>
      applyDeliveryCommand(
        mismatch,
        command(mismatch, "delivery-dispatch", "order-N-1001"),
      ),
    /liší/,
  );
  state = applyDeliveryCommand(
    state,
    command(state, "delivery-dispatch", "order-N-1001"),
    now,
  );
  state = applyCaseCommand(state, { kind: "deliver", quoteId: "N-1001" }, now);
  assert.ok(!state.routeOrderIds!.includes("order-N-1001"));
  assert.equal(dashboardSummary(state).stops, 2);
  assert.equal(state.stock[0].qty, 12);
  assert.ok(
    state.quotes[0].events!.some((event) =>
      event.text.includes("Doručení potvrzeno"),
    ),
  );
});
test("delivery API enforces session, origin, strict inputs and optimistic concurrency at read/save", async () => {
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
  const request = { kind: "delivery-distance", value: "20,5" };
  const send = (body: unknown, origin = "http://localhost:3000") =>
    handleDeliveryCommand(
      new Request("http://localhost:3000/api/deliveries", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      persistence,
    );
  assert.equal(
    (await send({ revision, command: request }, "https://evil.invalid")).status,
    403,
  );
  authenticated = false;
  assert.equal((await send({ revision, command: request })).status, 401);
  authenticated = true;
  assert.equal(
    (await send({ revision, command: { ...request, status: "Dokončeno" } }))
      .status,
    400,
  );
  assert.equal(
    (await send({ revision, command: request, tenantId: "other" })).status,
    400,
  );
  assert.equal((await send({ revision: 2, command: request })).status, 409);
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command: request })).status, 409);
  assert.equal(state.km, 42);
  race = false;
  assert.equal((await send({ revision, command: request })).status, 200);
  assert.equal(state.km, 20.5);
});
