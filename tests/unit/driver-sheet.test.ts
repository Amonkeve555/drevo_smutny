import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState } from "../../src/demo/schema";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import {
  applyDeliveryCommand,
  type DeliveryCommand,
} from "../../src/domain/deliveries";
import {
  driverSheet,
  mapySearchUrl,
  telHref,
} from "../../src/domain/driver-sheet";

const apply = (
  state: ReturnType<typeof createDemoState>,
  ...commands: DeliveryCommand[]
) =>
  commands.reduce(
    (current, command) => applyDeliveryCommand(current, command),
    state,
  );

test("driver sheet lists the route in driving order with goods and loads", () => {
  const state = apply(
    normalizeCaseState(createDemoState()),
    { kind: "run-create", runId: "run-a", date: "2026-12-18", name: "Brno" },
    { kind: "run-assign", orderId: "demo-order-3", runId: "run-a" },
    {
      kind: "stop-save",
      runId: "run-a",
      stop: {
        id: "ms-1",
        kind: "pickup",
        title: "Vyzvednout OSB desky",
        place: "Brno, Hájecká 12",
        contact: "Sklad",
        phone: "+420 601 234 567",
        note: "Zazvonit u brány",
      },
    },
    { kind: "run-load", runId: "run-a", stopId: "ms-1", value: "120,5" },
    { kind: "run-distance", runId: "run-a", value: "47,3" },
  );
  // Link the order to a quote so its goods show up on the sheet.
  state.quotes.push({
    id: "N-9001",
    mail: 0,
    customer: "Test",
    subject: "OSB",
    place: state.orders[2].place,
    state: "Zakázka potvrzena",
    lines: [{ pid: 0, qty: 12, cost: 1, price: 2 }],
  });
  state.orders[2].quoteId = "N-9001";
  const sheet = driverSheet(state, "run-a")!;
  assert.equal(sheet.title, "Brno");
  assert.equal(sheet.km, 47.3);
  assert.equal(sheet.kg, 120.5);
  assert.equal(sheet.missingLoads, 1);
  assert.deepEqual(
    sheet.stops.map((stop) => [stop.kind, stop.kg]),
    [
      ["Zakázka", null],
      ["Vyzvednutí", 120.5],
    ],
  );
  const order = sheet.stops[0];
  assert.ok(order.place);
  assert.ok(order.goods.length > 0);
  assert.ok(order.goods.every((item) => item.name && item.unit));
  assert.match(order.navigateUrl, /^https:\/\/mapy\.com\/fnc\/v1\/search\?/);
  assert.equal(sheet.stops[1].phone, "+420 601 234 567");
  assert.equal(driverSheet(state, "run-missing"), null);
});

test("phone and navigation links are built safely", () => {
  assert.equal(telHref("+420 601 234 567"), "tel:+420601234567");
  assert.equal(telHref("volat skladníka"), null);
  assert.equal(
    mapySearchUrl("Brno, Masarykova 1 & 2"),
    "https://mapy.com/fnc/v1/search?query=Brno%2C+Masarykova+1+%26+2",
  );
});
