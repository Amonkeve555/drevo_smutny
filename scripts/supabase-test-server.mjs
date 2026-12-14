// Isolated fake auth/provider contract for browser tests. No real credentials or email.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
  create function auth.jwt() returns jsonb language sql stable as $f$ select '{}'::jsonb $f$;
  grant usage on schema public,auth to anon,authenticated;
  grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
  insert into auth.users values ('00000000-0000-4000-8000-000000000001');
`);
for (const name of [
  "20261212195436_business_hub_demo_workspaces.sql",
  "20261213125814_business_records.sql",
  "20261213193731_supply_records.sql",
  "20261213204118_delivery_records.sql",
  "20261214074617_mail_records.sql",
  "20261214074634_assistant_records.sql",
  "20261214082149_workspace_audit.sql",
]) {
  await db.exec(
    await readFile(
      new URL(`../supabase/migrations/${name}`, import.meta.url),
      "utf8",
    ),
  );
}
let queue = Promise.resolve();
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
  const name = path.replace("/rest/v1/rpc/", "");
  const signatures = {
    get_business_workspace: "",
    get_supply_workspace: "",
    get_delivery_workspace: "",
    get_mail_workspace: "",
    get_assistant_workspace: "",
    list_workspace_audit: "$1::integer,$2::integer",
    migrate_assistant_workspace: "$1::integer,$2::jsonb",
    save_assistant_workspace: "$1::integer,$2::jsonb",
    reset_assistant_workspace: "$1::integer,$2::jsonb",
    migrate_mail_workspace: "$1::integer,$2::jsonb",
    save_mail_workspace: "$1::integer,$2::jsonb",
    reset_mail_workspace: "$1::integer,$2::jsonb",
    migrate_delivery_workspace: "$1::integer,$2::jsonb",
    save_delivery_workspace: "$1::integer,$2::jsonb",
    reset_delivery_workspace: "$1::integer,$2::jsonb",
    migrate_supply_workspace: "$1::integer,$2::jsonb",
    save_supply_workspace: "$1::integer,$2::jsonb",
    reset_supply_workspace: "$1::integer,$2::jsonb",
    get_demo_workspace: "",
    save_demo_workspace: "$1::integer,$2::jsonb",
    save_business_workspace: "$1::integer,$2::jsonb",
    migrate_business_workspace: "$1::integer,$2::jsonb",
    reset_business_workspace: "$1::integer,$2::jsonb",
  };
  if (!path.startsWith("/rest/v1/rpc/") || !Object.hasOwn(signatures, name))
    return reply({ error: "Not found" }, 404);
  const run = queue.then(() =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        id,
      ]);
      await tx.exec("set local role authenticated");
      const args =
        name === "list_workspace_audit"
          ? [body.before_revision ?? null, body.page_size ?? 25]
          : name.startsWith("get_")
            ? []
            : [
                body.expected_revision,
                JSON.stringify(body.payload ?? body.next_state),
              ];
      const result = await tx.query(
        `select public.${name}(${signatures[name]}) as result`,
        args,
      );
      return result.rows[0].result;
    }),
  );
  queue = run.catch(() => {});
  try {
    return reply(await run);
  } catch (error) {
    return reply({ message: error.message }, 400);
  }
}).listen(54329, "127.0.0.1");
