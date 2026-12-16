import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { verifiedUser } from "../../src/server/supabase/verified-user";

const url = "https://fixture.supabase.co";
const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

async function signedSession(claims: Record<string, unknown>) {
  const { privateKey, publicKey } = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", publicKey)),
    kid: "fixture-key",
    alg: "ES256",
    use: "sig",
  };
  const body = `${b64({ alg: "ES256", typ: "JWT", kid: "fixture-key" })}.${b64({
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  })}`;
  const signature = Buffer.from(
    await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privateKey,
      Buffer.from(body),
    ),
  ).toString("base64url");
  return { token: `${body}.${signature}`, jwk };
}

function clientFor(token: string, jwk: object, calls: string[]) {
  const session = {
    access_token: token,
    refresh_token: "fixture-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: "fixture" },
  };
  const store = new Map<string, string>();
  return createClient(url, "sb_publishable_fixture", {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `fixture-${Math.random()}`,
      storage: {
        getItem: (key) => store.get(key) ?? JSON.stringify(session),
        setItem: (key, value) => void store.set(key, value),
        removeItem: (key) => void store.delete(key),
      },
    },
    global: {
      fetch: async (input) => {
        const path = new URL(String(input)).pathname;
        calls.push(path);
        if (path === "/auth/v1/.well-known/jwks.json")
          return Response.json({ keys: [jwk] });
        return Response.json({ message: "unexpected" }, { status: 500 });
      },
    },
  });
}

test("signed sessions are verified locally without an Auth user request", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const { token, jwk } = await signedSession({
    sub: id,
    email: "demo@example.test",
    role: "authenticated",
    is_anonymous: false,
  });
  const calls: string[] = [];
  const client = clientFor(token, jwk, calls);
  assert.deepEqual(await verifiedUser(client), {
    id,
    email: "demo@example.test",
  });
  assert.deepEqual(await verifiedUser(client), {
    id,
    email: "demo@example.test",
  });
  // The public key is fetched once and cached; /auth/v1/user is never called.
  assert.deepEqual(calls, ["/auth/v1/.well-known/jwks.json"]);
});

test("tampered, anonymous and missing sessions are rejected", async () => {
  const good = await signedSession({ sub: "a", role: "authenticated" });
  const [header, , signature] = good.token.split(".");
  const forged = `${header}.${b64({
    sub: "b",
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.${signature}`;
  assert.equal(await verifiedUser(clientFor(forged, good.jwk, [])), null);
  const anonymous = await signedSession({
    sub: "c",
    role: "authenticated",
    is_anonymous: true,
  });
  assert.equal(
    await verifiedUser(clientFor(anonymous.token, anonymous.jwk, [])),
    null,
  );
  const stub = (result: unknown) => ({
    auth: { getClaims: async () => result as never },
  });
  assert.equal(await verifiedUser(stub({ data: null, error: null })), null);
  assert.equal(
    await verifiedUser(stub({ data: null, error: new Error("expired") })),
    null,
  );
  assert.equal(
    await verifiedUser(
      stub({ data: { claims: { sub: "d", role: "anon" } }, error: null }),
    ),
    null,
  );
  assert.equal(
    await verifiedUser({
      auth: {
        getClaims: async () => {
          throw new Error("network");
        },
      },
    }),
    null,
  );
});
