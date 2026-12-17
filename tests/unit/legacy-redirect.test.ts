import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";

const oldHost = "business-hub-weld.vercel.app";
const canonical = "untangle-team.vercel.app";

function visit(path: string, host = oldHost, method = "GET") {
  return proxy(
    new NextRequest("https://internal.invalid" + path, {
      headers: { host },
      method,
    }),
  );
}

test("all three production aliases preserve paths and queries on the fixed destination", async () => {
  for (const host of [
    oldHost,
    "business-hub-aib-iz.vercel.app",
    "business-hub-git-main-aib-iz.vercel.app",
  ]) {
    for (const path of [
      "/",
      "/welcome?tag=a%20b&tag=%23c",
      "/orders/a%2Fb?next=https://other.invalid",
      "/auth/password",
      "/login?reset=done",
    ]) {
      const response = await visit(path, host);
      assert.equal(response.status, 308);
      assert.equal(
        response.headers.get("location"),
        "https://" + canonical + path,
      );
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal((await visit("/", host, "HEAD")).status, 308);
  }
});

test("canonical, local, preview and lookalike hosts stay put", async () => {
  for (const host of [
    canonical,
    "127.0.0.1:3000",
    "business-hub-git-preview-aib-iz.vercel.app",
    oldHost + ".example.invalid",
  ]) {
    assert.equal((await visit("/", host)).headers.get("location"), null);
  }
});

test("never move API calls, mutations or in-flight recovery across hosts", async () => {
  for (const path of [
    "/api/workspace",
    "/auth/recovery?code=example",
    "/auth/password?step=new",
    "/auth/password?step=sent",
    "/auth/password?error=expired",
  ]) {
    assert.equal((await visit(path)).headers.get("location"), null, path);
  }
  for (const path of ["/", "/api/auth", "/auth/recovery"]) {
    const response = await visit(path, oldHost, "POST");
    assert.equal(response.headers.get("location"), null, path);
  }
});
