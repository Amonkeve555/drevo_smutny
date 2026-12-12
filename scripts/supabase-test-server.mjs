// Isolated fake auth/provider contract for browser tests. No real credentials or email.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const fixtures = JSON.parse(
  await readFile(new URL("../src/demo/fixtures.json", import.meta.url), "utf8"),
);
const snapshots = new Map();
const id = "00000000-0000-4000-8000-000000000001";
const user = {
  id,
  aud: "authenticated",
  role: "authenticated",
  email: "tester@example.invalid",
  email_confirmed_at: new Date().toISOString(),
  app_metadata: {},
  user_metadata: {},
  identities: [],
  created_at: new Date().toISOString(),
};
const jwt = [
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  ),
  Buffer.from(
    JSON.stringify({
      sub: id,
      exp: Math.floor(Date.now() / 1000) + 3600,
      role: "authenticated",
    }),
  ).toString("base64url"),
  "fixture-signature",
].join(".");
createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  const reply = (data, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (path === "/health") return reply({ ok: true });
  if (path === "/auth/v1/token") {
    if (body.email !== user.email || body.password !== "fixture-password-only")
      return reply(
        {
          error: "invalid_grant",
          error_description: "Invalid login credentials",
        },
        400,
      );
    return reply({
      access_token: jwt,
      refresh_token: "fixture-refresh-token",
      expires_in: 3600,
      token_type: "bearer",
      user,
    });
  }
  const token = req.headers.authorization === `Bearer ${jwt}`;
  if (!token) return reply({ message: "Unauthorized" }, 401);
  if (path === "/auth/v1/user") return reply(user);
  if (path === "/auth/v1/logout") return reply({});
  if (!snapshots.has(id))
    snapshots.set(id, {
      tenantId: id,
      revision: 0,
      state: structuredClone(fixtures.initial),
    });
  const snapshot = snapshots.get(id);
  if (path === "/rest/v1/rpc/get_demo_workspace") return reply(snapshot);
  if (path === "/rest/v1/rpc/save_demo_workspace") {
    if (body.expected_revision !== snapshot.revision) return reply(null);
    snapshot.state = body.next_state;
    return reply(++snapshot.revision);
  }
  reply({ error: "Not found" }, 404);
}).listen(54329, "127.0.0.1");
