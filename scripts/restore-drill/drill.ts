import { chmod, copyFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import type { ExecClient, PostgresCluster } from "./postgres-cluster";

/**
 * Backup/restore drill for the Business Hub application schemas.
 *
 * 1. Dump the source database's application schemas with pg_dump (custom format).
 * 2. Restore it into a fresh database in a disposable local cluster, after
 *    recreating the Supabase roles/auth stubs that the schema depends on.
 * 3. Compare source and restored database: per-table row counts and content
 *    fingerprints, RLS flags, policies, grants, functions, triggers and
 *    constraints.
 *
 * The source is only read. The report contains names, counts and hashes,
 * never row content.
 */

export interface TableCheck {
  table: string;
  sourceRows: number;
  restoredRows: number;
  match: boolean;
}
export interface DrillReport {
  ok: boolean;
  serverVersion: string;
  dumpBytes: number;
  dumpSeconds: number;
  restoreSeconds: number;
  tables: TableCheck[];
  structure: {
    check: string;
    source: number;
    restored: number;
    match: boolean;
  }[];
  problems: string[];
}

type Queryable = Pick<pg.Client, "query">;

/** Schemas owned by the application; Supabase-managed schemas are excluded. */
export const appSchemas = ["public", "business_hub_private"];
const inApp = `(${appSchemas.map((s) => `'${s}'`).join(",")})`;

// Constraint text drops parentheses: PostgreSQL re-deparses nested ANDs
// (e.g. from BETWEEN) with different grouping after a dump round trip.
const structureQueries: Record<string, string> = {
  "tables with RLS": `select n.nspname || '.' || c.relname || ':' || c.relrowsecurity || ':' || c.relforcerowsecurity as k
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ${inApp} and c.relkind in ('r','p')`,
  policies: `select schemaname || '.' || tablename || ':' || policyname || ':' || cmd || ':' || permissive || ':' ||
      array_to_string(roles,',') || ':' || coalesce(md5(qual),'') || ':' || coalesce(md5(with_check),'') as k
    from pg_policies where schemaname in ${inApp}`,
  "table grants": `select table_schema || '.' || table_name || ':' || grantee || ':' || privilege_type as k
    from information_schema.role_table_grants where table_schema in ${inApp}
      and grantee in ('anon','authenticated','PUBLIC')`,
  "function grants": `select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
      coalesce(r.rolname,'PUBLIC') as k
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace,
      lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      left join pg_roles r on r.oid=a.grantee
    where n.nspname in ${inApp} and a.privilege_type='EXECUTE'
      and (a.grantee=0 or r.rolname in ('anon','authenticated'))`,
  functions: `select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
      p.prosecdef || ':' || coalesce(array_to_string(p.proconfig,','),'') || ':' || md5(p.prosrc) as k
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ${inApp}`,
  triggers: `select n.nspname || '.' || c.relname || ':' || t.tgname || ':' || t.tgenabled::text || ':' || md5(pg_get_triggerdef(t.oid)) as k
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ${inApp} and not t.tgisinternal`,
  constraints: `select n.nspname || '.' || c.relname || ':' || k.conname || ':' || k.contype::text || ':' || k.convalidated || ':' ||
      md5(regexp_replace(pg_get_constraintdef(k.oid), '[()]', '', 'g')) as k
    from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ${inApp}`,
  "schema grants": `select n.nspname || ':' || coalesce(r.rolname,'PUBLIC') || ':' || a.privilege_type as k
    from pg_namespace n, lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
      left join pg_roles r on r.oid=a.grantee
    where n.nspname in ${inApp} and (a.grantee=0 or r.rolname in ('anon','authenticated'))`,
  indexes: `select schemaname || '.' || tablename || ':' || indexname || ':' || md5(indexdef) as k
    from pg_indexes where schemaname in ${inApp}`,
};

async function keys(db: Queryable, sql: string) {
  const r = await db.query<{ k: string }>(sql);
  return new Set(r.rows.map((x) => x.k));
}

async function tableFingerprints(db: Queryable) {
  const tables = (
    await db.query<{ t: string }>(
      `select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname in ${inApp} and c.relkind in ('r','p') order by 1`,
    )
  ).rows.map((r) => r.t);
  const out = new Map<string, { rows: number; hash: string }>();
  for (const t of tables) {
    const [schema, name] = t.split(".");
    const id = `${pg.escapeIdentifier(schema)}.${pg.escapeIdentifier(name)}`;
    const r = await db.query<{ n: string; h: string }>(
      `select count(*)::text as n,
         md5(coalesce(string_agg(md5(x::text), '' order by md5(x::text)), '')) as h
       from ${id} x`,
    );
    out.set(t, { rows: Number(r.rows[0].n), hash: r.rows[0].h });
  }
  return out;
}

/** Roles referenced by public-schema ACLs that a restore target must have. */
async function referencedRoles(db: Queryable) {
  const r = await db.query<{ role: string }>(
    `select distinct r.rolname as role from (
       select (aclexplode(c.relacl)).grantee g from pg_class c join pg_namespace n on n.oid=c.relnamespace
         where n.nspname in ${inApp} and c.relacl is not null
       union select (aclexplode(p.proacl)).grantee from pg_proc p join pg_namespace n on n.oid=p.pronamespace
         where n.nspname in ${inApp} and p.proacl is not null
       union select (aclexplode(n.nspacl)).grantee from pg_namespace n where n.nspname in ${inApp}
       union select (aclexplode(d.defaclacl)).grantee from pg_default_acl d
       union select d.defaclrole from pg_default_acl d
     ) a join pg_roles r on r.oid=a.g where r.rolname !~ '^pg_'`,
  );
  return r.rows.map((x) => x.role);
}

/** Supabase-compatible auth stubs; only user ids are carried over, no e-mails. */
const authStubSql = `create schema if not exists auth;
create table if not exists auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
create or replace function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $f$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid(),auth.jwt() to anon,authenticated;`;

async function prepareTarget(source: Queryable, target: ExecClient) {
  for (const role of await referencedRoles(source)) {
    await target.exec(
      `do $r$ begin create role ${pg.escapeIdentifier(role)}; exception when duplicate_object then null; end $r$`,
    );
  }
  for (const role of ["anon", "authenticated"])
    await target.exec(
      `do $r$ begin create role ${role}; exception when duplicate_object then null; end $r$`,
    );
  await target.exec(authStubSql);
  const users = await source.query<{ id: string; c: Date | null }>(
    "select id, email_confirmed_at as c from auth.users",
  );
  for (const u of users.rows)
    await target.query(
      "insert into auth.users(id,email_confirmed_at) values ($1,$2) on conflict do nothing",
      [u.id, u.c],
    );
}

export async function compareDatabases(source: Queryable, restored: Queryable) {
  const problems: string[] = [];
  const [a, b] = [
    await tableFingerprints(source),
    await tableFingerprints(restored),
  ];
  const tables: TableCheck[] = [];
  for (const t of new Set([...a.keys(), ...b.keys()])) {
    const s = a.get(t),
      r = b.get(t);
    const match = !!s && !!r && s.rows === r.rows && s.hash === r.hash;
    if (!match) problems.push(`table ${t}: content differs`);
    tables.push({
      table: t,
      sourceRows: s?.rows ?? -1,
      restoredRows: r?.rows ?? -1,
      match,
    });
  }
  const structure = [];
  for (const [check, sql] of Object.entries(structureQueries)) {
    const [s, r] = [await keys(source, sql), await keys(restored, sql)];
    const missing = [...s].filter((k) => !r.has(k)),
      extra = [...r].filter((k) => !s.has(k));
    const match = missing.length === 0 && extra.length === 0;
    if (!match)
      problems.push(
        `${check}: ${missing.length} missing, ${extra.length} unexpected (${[
          ...missing,
          ...extra,
        ]
          .slice(0, 3)
          .map((k) => k.split(":").slice(0, 2).join(":"))
          .join(", ")})`,
      );
    structure.push({ check, source: s.size, restored: r.size, match });
  }
  return { tables, structure, problems };
}

export async function runRestoreDrill(
  sourceUrl: string,
  cluster: PostgresCluster,
  options: {
    targetDatabase?: string;
    keepTarget?: boolean;
    /** Copy the verified dump here (mode 0600) before the cluster is removed. */
    saveDumpTo?: string;
  } = {},
): Promise<DrillReport & { restored?: ExecClient }> {
  const source = new pg.Client({ connectionString: sourceUrl });
  await source.connect();
  try {
    await source.query("set default_transaction_read_only = on");
    const serverVersion = (
      await source.query<{ v: string }>(
        "select current_setting('server_version') as v",
      )
    ).rows[0].v;
    const dumpFile = join(cluster.socketDir, "public.dump");
    // Keep the password out of pg_dump's argv (visible in process lists).
    const parsed = new URL(sourceUrl);
    const password = decodeURIComponent(parsed.password);
    parsed.password = "";
    const dumpEnv: Record<string, string> = password
      ? { PGPASSWORD: password }
      : {};
    let t = Date.now();
    cluster.run(
      "pg_dump",
      [
        "--format=custom",
        ...appSchemas.map((s) => `--schema=${s}`),
        "--no-owner",
        "--no-subscriptions",
        "--no-publications",
        "--file",
        dumpFile,
        parsed.toString(),
      ],
      dumpEnv,
    );
    const dumpSeconds = (Date.now() - t) / 1000;
    const dumpBytes = (await stat(dumpFile)).size;
    const name = options.targetDatabase ?? "restore_drill";
    await cluster.createDatabase(name);
    const target = await cluster.connect(name);
    try {
      await prepareTarget(source, target);
      // A fresh database already has the public schema; keep it (with its
      // initial privileges) and let the dump re-apply its grants.
      const listFile = join(cluster.socketDir, "restore.list");
      const toc = cluster
        .run("pg_restore", ["--list", dumpFile])
        .split("\n")
        .filter((l) => !/ SCHEMA - public /.test(l))
        .join("\n");
      await writeFile(listFile, toc);
      await chmod(listFile, 0o644);
      t = Date.now();
      cluster.run("pg_restore", [
        "--use-list",
        listFile,
        "--no-owner",
        "--exit-on-error",
        "--single-transaction",
        "--dbname",
        cluster.url(name),
        dumpFile,
      ]);
      const restoreSeconds = (Date.now() - t) / 1000;
      await target.query("analyze");
      if (options.saveDumpTo) {
        await copyFile(dumpFile, options.saveDumpTo);
        await chmod(options.saveDumpTo, 0o600);
      }
      const cmp = await compareDatabases(source, target);
      const report = {
        ok: cmp.problems.length === 0 && cmp.tables.length > 0,
        serverVersion,
        dumpBytes,
        dumpSeconds,
        restoreSeconds,
        ...cmp,
      };
      if (options.keepTarget) return { ...report, restored: target };
      await target.end();
      return report;
    } catch (e) {
      await target.end();
      throw e;
    }
  } finally {
    await source.end();
  }
}
