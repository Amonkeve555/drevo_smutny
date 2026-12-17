import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import {
  applyDeliveryCommand,
  deliveryRows,
  deliverySignature,
  type DeliveryCommand,
} from "../../src/domain/deliveries";
import { deliveryNote, driverSheet } from "../../src/domain/driver-sheet";

const now = "2026-12-18T09:30:00.000Z";
const apply = (
  state: ReturnType<typeof createDemoState>,
  ...commands: DeliveryCommand[]
) =>
  commands.reduce(
    (current, command) => applyDeliveryCommand(current, command, now),
    state,
  );
const order = (
  state: ReturnType<typeof createDemoState>,
  kind: "delivery-dispatch" | "delivery-complete",
): DeliveryCommand => ({
  kind,
  orderId: "demo-order-3",
  expected: deliverySignature(
    deliveryRows(state).find((row) => row.id === "demo-order-3")!.order,
  ),
});
const photo = "0b9a9a8e-6a43-4c35-9b3e-2a0f7c1d2e11";

test("proof can be saved only for delivered stops and is shown on sheet and note", () => {
  let state = apply(
    normalizeCaseState(createDemoState()),
    { kind: "run-create", runId: "run-a", date: "2026-12-18", name: "" },
    { kind: "run-assign", orderId: "demo-order-3", runId: "run-a" },
  );
  const proof: DeliveryCommand = {
    kind: "stop-proof",
    stopId: "demo-order-3",
    receivedBy: "  Jan Dvořák ",
    note: "Složeno za domem",
    documentIds: [photo, photo],
  };
  assert.throws(() => apply(state, proof), /doručené zastávky/);
  state = apply(state, order(state, "delivery-dispatch"));
  state = apply(state, order(state, "delivery-complete"), proof);
  assert.deepEqual(state.deliveryProofs!["demo-order-3"], {
    receivedBy: "Jan Dvořák",
    note: "Složeno za domem",
    at: now,
    documentIds: [photo],
  });
  assert.equal(
    driverSheet(state, "run-a")!.stops[0].proof?.receivedBy,
    "Jan Dvořák",
  );
  const note = deliveryNote(state, "demo-order-3")!;
  assert.equal(note.proof?.note, "Složeno za domem");
  assert.match(note.date, /2026/);
  assert.equal(deliveryNote(state, "missing"), null);
  // Saving an empty proof removes it.
  state = apply(state, {
    ...proof,
    receivedBy: "",
    note: " ",
    documentIds: [],
  });
  assert.equal(state.deliveryProofs!["demo-order-3"], undefined);
});

test("reopening a manual stop drops its proof; bad document ids are rejected", () => {
  let state = apply(
    normalizeCaseState(createDemoState()),
    { kind: "run-create", runId: "run-a", date: "2026-12-18", name: "" },
    {
      kind: "stop-save",
      runId: "run-a",
      stop: {
        id: "ms-1",
        kind: "pickup",
        title: "Vyzvednout palety",
        place: "Brno",
        contact: "",
        phone: "",
        note: "",
      },
    },
    { kind: "stop-done", stopId: "ms-1", done: true },
    {
      kind: "stop-proof",
      stopId: "ms-1",
      receivedBy: "Sklad",
      note: "",
      documentIds: [],
    },
  );
  assert.equal(state.deliveryProofs!["ms-1"].receivedBy, "Sklad");
  state = apply(state, { kind: "stop-done", stopId: "ms-1", done: false });
  assert.equal(state.deliveryProofs!["ms-1"], undefined);
  assert.throws(() =>
    apply(state, {
      kind: "stop-proof",
      stopId: "ms-1",
      receivedBy: "x",
      note: "",
      documentIds: ["../etc/passwd"],
    }),
  );
});
