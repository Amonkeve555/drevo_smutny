import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMapySuggest } from "../../src/server/maps/mapy";
import { suggestionValue } from "../../src/domain/mapy";

const request = (body: unknown, origin = "http://localhost") =>
  new Request("http://localhost/api/maps/suggest", {
    method: "POST",
    headers: { "content-type": "application/json", origin, host: "localhost" },
    body: JSON.stringify(body),
  });
function fake(calls: URL[], status = 200) {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    return Response.json(
      {
        items: [
          {
            name: "Masarykova 1",
            location: "Brno, Česko",
            zip: "602 00",
            label: "Adresa",
            position: { lon: 16.6, lat: 49.19 },
            type: "regional.address",
          },
          { name: "Sivice", location: "Česko", type: "regional.municipality" },
          { location: "bez jména" },
        ],
      },
      { status },
    );
  }) as typeof fetch;
}
const options = (calls: URL[], extra = {}) => ({
  key: "test-key",
  fetcher: fake(calls),
  signedIn: async () => true,
  ...extra,
});

test("suggest returns Czech address suggestions ready to fill the field", async () => {
  const calls: URL[] = [];
  const response = await handleMapySuggest(
    request({ query: "Masarykova 1 Br" }),
    options(calls),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(
    body.items.map((item: { value: string }) => item.value),
    ["Masarykova 1, 602 00 Brno", "Sivice"],
  );
  const url = calls[0];
  assert.equal(url.pathname, "/v1/suggest");
  assert.equal(url.searchParams.get("query"), "Masarykova 1 Br");
  assert.equal(url.searchParams.get("locality"), "cz");
  assert.equal(url.searchParams.get("apikey"), "test-key");
  assert.ok(url.searchParams.getAll("type").includes("regional.address"));
  assert.equal(JSON.stringify(body).includes("test-key"), false);
});

test("suggest validates input, origin, sign-in and key", async () => {
  const calls: URL[] = [];
  for (const body of [
    { query: "ab" },
    { query: "x".repeat(151) },
    { q: "Brno" },
  ])
    assert.equal(
      (await handleMapySuggest(request(body), options(calls))).status,
      400,
    );
  assert.equal(
    (
      await handleMapySuggest(
        request({ query: "Brno" }, "https://evil.example"),
        options(calls),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handleMapySuggest(
        request({ query: "Brno" }),
        options(calls, { signedIn: async () => false }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await handleMapySuggest(
        request({ query: "Brno" }),
        options(calls, { key: null }),
      )
    ).status,
    503,
  );
  assert.equal(calls.length, 0);
});

test("suggestion value keeps the street and adds zip and town", () => {
  assert.equal(
    suggestionValue("Hlavní 5", "Pozořice, okres Brno-venkov, Česko", ""),
    "Hlavní 5, Pozořice",
  );
  assert.equal(suggestionValue("Brno", "Brno, Česko", ""), "Brno");
});
