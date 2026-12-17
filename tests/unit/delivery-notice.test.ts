import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import {
  applyDeliveryCommand,
  type DeliveryCommand,
} from "../../src/domain/deliveries";
import { normalizeTime, windowConflicts } from "../../src/domain/delivery-runs";
import { deliveryNotice, mailtoHref } from "../../src/domain/delivery-notice";
import { driverSheet } from "../../src/domain/driver-sheet";

const now = "2026-12-18T07:00:00.000Z";
const apply = (
  state: ReturnType<typeof createDemoState>,
  ...commands: DeliveryCommand[]
) =>
  commands.reduce(
    (current, command) => applyDeliveryCommand(current, command, now),
    state,
  );
const planned = () =>
  apply(
    normalizeCaseState(createDemoState()),
    { kind: "run-create", runId: "run-a", date: "2026-12-18", name: "" },
    { kind: "run-assign", orderId: "demo-order-1", runId: "run-a" },
    { kind: "run-assign", orderId: "demo-order-3", runId: "run-a" },
  );

test("time windows are validated, cleared and checked against route order", () => {
  let state = apply(planned(), {
    kind: "run-window",
    runId: "run-a",
    stopId: "demo-order-1",
    from: "12:00",
    to: "14:00",
  });
  assert.deepEqual(state.deliveryRuns![0].windows, {
    "demo-order-1": { from: "12:00", to: "14:00" },
  });
  for (const [from, to] of [
    ["9:00", "11:00"],
    ["10:00", "09:00"],
    ["25:00", "26:00"],
    ["08:00", ""],
  ])
    assert.throws(() =>
      apply(state, {
        kind: "run-window",
        runId: "run-a",
        stopId: "demo-order-3",
        from,
        to,
      }),
    );
  state = apply(state, {
    kind: "run-window",
    runId: "run-a",
    stopId: "demo-order-3",
    from: "08:00",
    to: "10:00",
  });
  // The second stop closes before the first one opens: route order can't work.
  assert.deepEqual(windowConflicts(state.deliveryRuns![0]), ["demo-order-3"]);
  assert.equal(driverSheet(state, "run-a")!.stops[1].window, "8:00–10:00");
  state = apply(state, {
    kind: "run-window",
    runId: "run-a",
    stopId: "demo-order-3",
    from: "",
    to: "",
  });
  assert.deepEqual(windowConflicts(state.deliveryRuns![0]), []);
  assert.deepEqual(Object.keys(state.deliveryRuns![0].windows ?? {}), [
    "demo-order-1",
  ]);
  assert.equal(normalizeTime("9"), "09:00");
  assert.equal(normalizeTime("9.30"), "09:30");
  assert.equal(normalizeTime(" 14:05 "), "14:05");
});

test("notice text uses date, window and driver; notified flag is set by hand", () => {
  let state = apply(
    planned(),
    {
      kind: "run-window",
      runId: "run-a",
      stopId: "demo-order-3",
      from: "09:00",
      to: "11:00",
    },
    {
      kind: "run-crew",
      runId: "run-a",
      vehicleId: null,
      driver: "Karel",
      driverPhone: "601 111 222",
    } as DeliveryCommand,
  );
  const notice = deliveryNotice(
    state,
    "run-a",
    "demo-order-3",
    "Dřevo Smutný",
  )!;
  assert.match(notice.body, /mezi 9:00 a 11:00/);
  assert.match(notice.body, /Řidič: Karel, tel\. 601 111 222/);
  assert.match(notice.body, /Dřevo Smutný$/);
  assert.equal(notice.notifiedAt, null);
  assert.equal(deliveryNotice(state, "run-a", "missing", "x"), null);
  state = apply(state, {
    kind: "run-notified",
    runId: "run-a",
    stopId: "demo-order-3",
    notified: true,
  });
  assert.equal(
    deliveryNotice(state, "run-a", "demo-order-3", "x")!.notifiedAt,
    now,
  );
  const href = mailtoHref({
    to: "jan@example.cz",
    subject: "Avízo & info",
    body: "Řádek 1\nŘádek 2",
  });
  assert.ok(
    href.startsWith(
      "mailto:jan@example.cz?subject=Av%C3%ADzo%20%26%20info&body=",
    ),
  );
  assert.ok(href.includes("%0A"));
  assert.ok(
    mailtoHref({ to: null, subject: "a", body: "b" }).startsWith("mailto:?"),
  );
});
