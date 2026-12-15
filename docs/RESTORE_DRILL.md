# Backup restore drill

Implemented 2026-12-15 as the v0.11 restore item. No migration and no application change: this is operations tooling plus an automated test.

## What it does

`scripts/restore-drill/` dumps the application schemas (`public`, `business_hub_private`) of a source database with `pg_dump --format=custom`, restores the dump into a fresh database inside a disposable local PostgreSQL cluster (private Unix socket, no network listener) and compares source and restored database:

- every table: row count and an order-independent content fingerprint (md5 of row hashes);
- security structure: RLS flags, policies (including qualifier hashes), table/function/schema grants to `anon`, `authenticated` and `PUBLIC`, function definitions with `security definer`/`search_path` settings, triggers, constraints (validated state) and indexes.

The source is only read (read-only session plus `pg_dump`). The report holds names, counts and hashes, never row content. The cluster and dump are deleted afterwards unless `--save-dump` asks to keep the verified dump.

Before restoring, the target gets the roles that the source ACLs reference and Supabase-compatible `auth.uid()`/`auth.jwt()` stubs. Only `auth.users` ids and confirmation times are copied, never e-mails or credentials, so foreign keys to accounts restore.

## Automated test

`tests/unit/restore-drill.test.ts` (part of `npm test`) runs the whole pipeline on local PostgreSQL with migrations applied by the existing test helper: two companies, business records, an executed simulation job with receipt and an owner-only private file. It asserts that

- all tables and security structure match after restore;
- the application reads the same workspace state and document list from the restored database;
- after restore a second account still sees only its own company, cannot read file contents, and anonymous access is denied;
- the comparison is not vacuous: a changed row and a disabled RLS flag are both reported.

The test needs PostgreSQL server binaries (`initdb`, `pg_ctl`, `pg_dump`, `pg_restore`). It finds them through `PG_BIN`, `pg_config --bindir` or common Linux/Homebrew paths and is skipped otherwise. As root it runs the cluster as the `postgres` OS user. The test helper now accepts a real PostgreSQL connection besides PGlite (`businessDb(options, client)`, `bindBusinessDb(client)`); this also prepares multi-connection concurrency tests.

## Hosted drill (manual)

The hosted project runs PostgreSQL 17 on the Supabase **Free plan, which has no automatic backups** ([Supabase FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups)). Until a paid plan with daily backups/PITR is chosen, a dump made with this tool is the only backup. Choosing a plan is a cost decision for the owner.

Run from a trusted machine with PostgreSQL 17+ binaries (for example `brew install postgresql@17`, then `PG_BIN=/opt/homebrew/opt/postgresql@17/bin`):

```sh
SOURCE_DATABASE_URL='postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres' \
  npm run restore:drill -- --report restore-drill.json --save-dump business-hub-YYYY-MM-DD.dump
```

Use the session pooler (or direct) connection string from the Supabase dashboard (Connect). Never commit, paste into chat or log it; the tool passes the password to `pg_dump` via `PGPASSWORD`, not argv, and masks it in errors. Exit code 0 means the restore matched. Record date, result, dump size and restore duration (`restoreSeconds`, an RTO indication) in the acceptance notes below.

A saved dump contains company data, once real data exists including personal data: store it encrypted and outside the repository, and include it in the retention policy.

## Limits

- Restores into a local cluster, not into a new Supabase project. A full disaster recovery also needs auth accounts (`supabase db dump --role-only`/auth schema), storage settings, secrets and Vercel environment variables; that runbook remains open.
- Logical dump at one point in time; no point-in-time recovery. Writes after the dump are lost on restore.
- Constraint text is compared without parentheses because PostgreSQL re-groups nested `AND`s after a round trip.
- No scheduler: dumps are made when someone runs the tool.

## Acceptance record

| Date       | Source                     | Result | Notes                                 |
| ---------- | -------------------------- | ------ | ------------------------------------- |
| 2026-12-15 | local test cluster (PG 16) | pass   | automated test and CLI end-to-end run |
| —          | hosted project (PG 17)     | open   | needs the owner's connection string   |
