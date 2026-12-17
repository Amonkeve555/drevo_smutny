import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMapyOptimize } from "../../src/server/maps/mapy";
import { bestOrder } from "../../src/domain/mapy";

/** Points on a line: Sivice at x=0, stops at given x; travel time = |dx|. */
function lineCosts(xs: number[]) {
  return xs.map((a) => xs.map((b) => Math.abs(a - b)));
}
function brute(cost: number[][], roundTrip: boolean) {
  const n = cost.length - 1;
  let best = Infinity;
  const perm = (rest: number[], path: number[]) => {
    if (!rest.length) {
      const full = [0, ...path, ...(roundTrip ? [0] : [])];
      const total = full
        .slice(1)
        .reduce((sum, to, i) => sum + cost[full[i]][to], 0);
      best = Math.min(best, total);
      return;
    }
    rest.forEach((node, i) =>
      perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...path, node]),
    );
  };
  perm(
    Array.from({ length: n }, (_, i) => i + 1),
    [],
  );
  return best;
}
const length = (cost: number[][], order: number[], roundTrip: boolean) => {
  const full = [0, ...order, ...(roundTrip ? [0] : [])];
  return full.slice(1).reduce((sum, to, i) => sum + cost[full[i]][to], 0);
};

test("bestOrder visits stops along a line nearest first", () => {
  const cost = lineCosts([0, 30, 10, 20]);
  assert.deepEqual(bestOrder(cost, false), [2, 3, 1]);
  assert.equal(length(cost, bestOrder(cost, true), true), 60);
  assert.deepEqual(bestOrder([[0]], true), []);
  assert.deepEqual(bestOrder(lineCosts([0, 5]), true), [1]);
});

test("bestOrder matches brute force on random asymmetric costs", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) % 1000) + 1;
  for (let n = 2; n <= 7; n++)
    for (const roundTrip of [true, false]) {
      const cost = Array.from({ length: n + 1 }, (_, a) =>
        Array.from({ length: n + 1 }, (_, b) => (a === b ? 0 : random())),
      );
      const order = bestOrder(cost, roundTrip);
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        Array.from({ length: n }, (_, i) => i + 1),
      );
      assert.equal(length(cost, order, roundTrip), brute(cost, roundTrip));
    }
});

test("bestOrder handles 15 stops quickly", () => {
  const xs = [0, ...Array.from({ length: 15 }, (_, i) => ((i * 7) % 15) + 1)];
  const started = Date.now();
  const order = bestOrder(lineCosts(xs), false);
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual(
    order.map((node) => xs[node]),
    Array.from({ length: 15 }, (_, i) => i + 1),
  );
});

const request = (body: unknown) =>
  new Request("http://localhost/api/maps/optimize", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost",
      host: "localhost",
    },
    body: JSON.stringify(body),
  });
/** Every place geocodes to lon = its x; the matrix uses |dx| minutes and km. */
function fakeMapy(calls: URL[], xs: Record<string, number>, broken = false) {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname === "/v1/geocode") {
      const query = url.searchParams.get("query")!;
      return Response.json({
        items: [
          {
            name: query,
            location: "Česko",
            position: { lon: xs[query], lat: 49 },
          },
        ],
      });
    }
    assert.equal(url.pathname, "/v1/routing/matrix-m");
    const lon = (value: string) =>
      value.split(";").map((pair) => Number(pair.split(",")[0]));
    const starts = lon(url.searchParams.get("starts")!),
      ends = lon(url.searchParams.get("ends")!);
    assert.ok(starts.length * ends.length <= 100);
    return Response.json({
      matrix: starts.map((a) =>
        ends.map((b) =>
          broken && a !== b && b === 3
            ? { length: -3, duration: -3 }
            : {
                length: Math.abs(a - b) * 1000,
                duration: Math.abs(a - b) * 60,
              },
        ),
      ),
    });
  }) as typeof fetch;
}
const options = (calls: URL[], xs: Record<string, number>, broken = false) => ({
  key: "test-key",
  fetcher: fakeMapy(calls, xs, broken),
  signedIn: async () => true,
});

test("optimize proposes the shortest order and the time it saves", async () => {
  const calls: URL[] = [];
  const xs = { Sivice: 0, A: 30, B: 10, C: 20 };
  const response = await handleMapyOptimize(
    request({ places: ["A", "B", "C"], roundTrip: false }),
    options(calls, xs),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.order, [1, 2, 0]);
  assert.equal(body.km, 30);
  assert.equal(body.minutes, 30);
  assert.equal(body.savedMinutes, 30);
  assert.ok(
    calls.every((url) => url.searchParams.get("apikey") === "test-key"),
  );
});

test("optimize splits the matrix into requests of at most 100 cells", async () => {
  const calls: URL[] = [];
  const names = Array.from({ length: 12 }, (_, i) => `Stop ${i}`);
  const xs: Record<string, number> = { Sivice: 0 };
  names.forEach((name, i) => (xs[name] = 12 - i));
  const response = await handleMapyOptimize(
    request({ places: names, roundTrip: true }),
    options(calls, xs),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.order, [...names.keys()].reverse());
  assert.ok(
    calls.filter((url) => url.pathname === "/v1/routing/matrix-m").length > 1,
  );
});

test("optimize refuses one stop and reports unreachable places", async () => {
  const xs = { Sivice: 0, A: 3, B: 1 };
  assert.equal(
    (
      await handleMapyOptimize(
        request({ places: ["A"], roundTrip: true }),
        options([], xs),
      )
    ).status,
    400,
  );
  const response = await handleMapyOptimize(
    request({ places: ["A", "B"], roundTrip: true }),
    options([], xs, true),
  );
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /\S/);
});
