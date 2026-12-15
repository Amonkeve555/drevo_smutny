/**
 * Restore drill against a real (e.g. hosted Supabase) database.
 *
 *   SOURCE_DATABASE_URL='postgresql://…' npm run restore:drill -- \
 *     [--report drill.json] [--save-dump business-hub.dump]
 *
 * Reads the source only (read-only session + pg_dump), restores into a
 * disposable local cluster, compares, prints a summary and deletes the
 * cluster and dump. Never commit or log the connection string. See
 * docs/RESTORE_DRILL.md.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { findPostgresBin, startCluster } from "./postgres-cluster";
import { runRestoreDrill } from "./drill";

async function main() {
  const url = process.env.SOURCE_DATABASE_URL;
  if (!url)
    throw new Error("Set SOURCE_DATABASE_URL (not committed, not logged).");
  const reportIndex = process.argv.indexOf("--report");
  const reportPath = reportIndex > 0 ? process.argv[reportIndex + 1] : null;
  const dumpIndex = process.argv.indexOf("--save-dump");
  const saveDumpTo =
    dumpIndex > 0 ? resolve(process.argv[dumpIndex + 1]) : undefined;
  const bin = findPostgresBin();
  if (!bin)
    throw new Error("PostgreSQL client/server binaries not found; set PG_BIN.");

  const probe = new pg.Client({ connectionString: url });
  await probe.connect();
  const serverMajor = Math.floor(
    Number(
      (await probe.query<{ v: string }>("show server_version_num")).rows[0].v,
    ) / 10000,
  );
  await probe.end();
  const { execFileSync } = await import("node:child_process");
  const localMajor = Number(
    /(\d+)/.exec(
      execFileSync(`${bin}/pg_dump`, ["--version"], { encoding: "utf8" }),
    )![1],
  );
  if (localMajor < serverMajor)
    throw new Error(
      `pg_dump ${localMajor} cannot dump server ${serverMajor}; install PostgreSQL ${serverMajor}+ and set PG_BIN.`,
    );

  const cluster = await startCluster(bin);
  try {
    const started = Date.now();
    const report = await runRestoreDrill(url, cluster, { saveDumpTo });
    const summary = {
      ok: report.ok,
      when: new Date().toISOString(),
      serverVersion: report.serverVersion,
      localPostgres: localMajor,
      dumpMegabytes: +(report.dumpBytes / 1e6).toFixed(2),
      dumpSeconds: report.dumpSeconds,
      restoreSeconds: report.restoreSeconds,
      totalSeconds: (Date.now() - started) / 1000,
      tables: report.tables.length,
      rows: report.tables.reduce((n, t) => n + t.sourceRows, 0),
      structure: report.structure,
      problems: report.problems,
      savedDump: saveDumpTo && report.ok ? saveDumpTo : null,
    };
    console.log(JSON.stringify(summary, null, 2));
    if (reportPath)
      await writeFile(
        reportPath,
        JSON.stringify({ ...summary, tableDetail: report.tables }, null, 2),
      );
    process.exitCode = report.ok ? 0 : 1;
  } finally {
    await cluster.stop();
  }
}

main().catch((e: unknown) => {
  // Error text from pg/pg_dump can echo the host; never the password.
  console.error(
    e instanceof Error ? e.message.replace(/:\/\/[^@\s]*@/g, "://***@") : e,
  );
  process.exitCode = 1;
});
