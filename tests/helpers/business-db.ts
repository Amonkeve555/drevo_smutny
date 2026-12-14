import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import type { BusinessRpc } from "../../src/server/business/repository";
export const firstActor = "00000000-0000-4000-8000-000000000001";
export const secondActor = "00000000-0000-4000-8000-000000000002";
export async function businessDb() {
  const db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;create function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $f$;grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid(),auth.jwt() to anon,authenticated;insert into auth.users values ('${firstActor}'),('${secondActor}');`,
  );
  for (const name of [
    "20261212195436_business_hub_demo_workspaces.sql",
    "20261213125814_business_records.sql",
    "20261213193731_supply_records.sql",
    "20261213204118_delivery_records.sql",
    "20261214074617_mail_records.sql",
    "20261214074634_assistant_records.sql",
    "20261214082149_workspace_audit.sql",
  ])
    await db.exec(
      await readFile(
        new URL(`../../supabase/migrations/${name}`, import.meta.url),
        "utf8",
      ),
    );
  const login = async (actor = firstActor, role = "authenticated") => {
    await db.exec("reset role");
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims','{}',false)",
      [actor],
    );
    await db.exec(`set role ${role === "anon" ? "anon" : "authenticated"}`);
  };
  const rpc: BusinessRpc = async (name, args = {}) => {
    const signatures: Record<string, string> = {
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
      migrate_business_workspace: "$1::integer,$2::jsonb",
      save_business_workspace: "$1::integer,$2::jsonb",
      reset_business_workspace: "$1::integer,$2::jsonb",
    };
    if (!Object.hasOwn(signatures, name))
      throw new Error("RPC not allowlisted");
    try {
      const result = await db.query<{ data: unknown }>(
        `select public.${name}(${signatures[name]}) as data`,
        name === "list_workspace_audit"
          ? [args.before_revision ?? null, args.page_size ?? 25]
          : name.startsWith("get_")
            ? []
            : [args.expected_revision, JSON.stringify(args.payload)],
      );
      return { data: result.rows[0].data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  };
  return { db, login, rpc };
}
