import { test } from "node:test";
import assert from "node:assert/strict";
import completed from "../baseline/completed-workflow.json";
import {
  createDemoState,
  demoSchema,
  readDemoSnapshot,
} from "../../src/demo/schema";
import {
  dashboardSummary,
  filterPipeline,
  pipelineRows,
  quoteNet,
  sumNet,
} from "../../src/domain/dashboard";
import { answerDemoQuestion } from "../../src/features/dashboard/assistant-rules";
test("clean demo has six unrelated cases, two shortages, and two stops", () => {
  assert.deepEqual(dashboardSummary(createDemoState()), {
    pending: 3,
    active: 6,
    lowStock: 2,
    stops: 2,
    stages: [3, 0, 0, 1, 2, 0, 0],
  });
});
test("completed prototype workflow projects correctly after crossing the migration boundary", () => {
  const state = demoSchema.parse(completed);
  assert.equal(dashboardSummary(state).pending, 2);
  assert.equal(dashboardSummary(state).active, 5);
  const row = pipelineRows(state).find((row) => row.id === "N-1001");
  assert.equal(row?.stage, 6);
  assert.equal(row?.net, "21120");
  assert.equal(
    pipelineRows(state).filter((row) => row.customer === "Petr Novák").length,
    2,
  );
});
test("unpriced records stay unpriced; net values use exact decimal sums", () => {
  assert.equal(sumNet(pipelineRows(createDemoState())), "0");
  const state = demoSchema.parse(completed);
  assert.equal(
    quoteNet({
      ...state.quotes[0],
      lines: [{ pid: 0, qty: 0.1, price: 0.2, cost: 0 }],
    }),
    "0.02",
  );
});
test("Czech case-insensitive search and phase filtering work together", () => {
  const rows = pipelineRows(createDemoState());
  assert.equal(filterPipeline(rows, "all", " NOVÁK ").length, 2);
  assert.equal(filterPipeline(rows, "4", "novák").length, 1);
  assert.equal(filterPipeline(rows, "all", "neexistuje").length, 0);
});
test("invalid storage fails safely without trusting relationships or non-finite amounts", () => {
  for (const raw of [
    "{",
    "{}",
    "null",
    JSON.stringify({ ...createDemoState(), route: [1000] }),
    JSON.stringify({ ...createDemoState(), km: -1 }),
  ]) {
    assert.ok(readDemoSnapshot(raw).error);
    assert.equal(readDemoSnapshot(raw).state.mails.length, 3);
  }
  assert.equal(readDemoSnapshot(null).error, null);
});
test("rule-based assistant uses current state and cannot search or take external actions", () => {
  assert.match(
    answerDemoQuestion("Vyhledej na internetu", createDemoState()).a,
    /nemám přístup/,
  );
  assert.equal(
    answerDemoQuestion("Co mám objednat?", createDemoState()).tab,
    3,
  );
  assert.match(
    answerDemoQuestion("Kdo čeká na odpověď?", demoSchema.parse(completed)).a,
    /Stavby Morava/,
  );
});

test("assistant categories resolve only to current React routes, including empty case lists", async () => {
  const { destinationForTab } = await import("../../src/domain/dashboard");
  for (const [tab, href] of [
    [0, "/"],
    [1, "/inbox"],
    [2, "/orders"],
    [3, "/inventory"],
    [4, "/purchases"],
    [5, "/deliveries"],
    [6, "/settings/suppliers"],
    [8, "/settings"],
    [9, "/cases?section=calculation"],
    [10, "/cases"],
    [11, "/?view=pipeline"],
    [-1, "/"],
    [999, "/"],
  ] as const)
    assert.equal(destinationForTab(tab), href);
});
