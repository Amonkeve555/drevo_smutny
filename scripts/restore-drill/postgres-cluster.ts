import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { chmod, chown, mkdtemp, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import pg from "pg";

export type ExecClient = pg.Client & { exec(text: string): Promise<unknown> };

/**
 * Disposable local PostgreSQL cluster for tests that need real server
 * behaviour (several connections, pg_dump/pg_restore). Listens on a private
 * Unix socket only; nothing is exposed on the network.
 */
export function findPostgresBin(): string | null {
  const explicit = process.env.PG_BIN;
  if (explicit) return existsSync(join(explicit, "initdb")) ? explicit : null;
  try {
    const dir = execFileSync("pg_config", ["--bindir"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (existsSync(join(dir, "initdb"))) return dir;
  } catch {
    /* fall through */
  }
  for (const root of [
    "/usr/lib/postgresql",
    "/opt/homebrew/opt",
    "/usr/local/opt",
  ]) {
    if (!existsSync(root)) continue;
    const candidates = readdirSync(root)
      .filter((v) => /^(postgresql@)?\d+$/.test(v))
      .sort(
        (a, b) => Number(b.replace(/\D/g, "")) - Number(a.replace(/\D/g, "")),
      );
    for (const v of candidates) {
      const dir = join(root, v, "bin");
      if (existsSync(join(dir, "initdb"))) return dir;
    }
  }
  return null;
}

export interface PostgresCluster {
  bin: string;
  socketDir: string;
  port: number;
  user: string;
  run(tool: string, args: string[], env?: Record<string, string>): string;
  createDatabase(name: string): Promise<void>;
  url(database: string): string;
  connect(database: string): Promise<ExecClient>;
  stop(): Promise<void>;
}

export async function startCluster(bin: string): Promise<PostgresCluster> {
  const dir = await mkdtemp(join(tmpdir(), "bh-pg-"));
  const data = join(dir, "data");
  // initdb refuses to run as root; delegate to the postgres OS user there.
  const asRoot = process.getuid?.() === 0;
  const osUser = asRoot ? "postgres" : userInfo().username;
  if (asRoot) {
    const id = Number(execFileSync("id", ["-u", osUser], { encoding: "utf8" }));
    const gid = Number(
      execFileSync("id", ["-g", osUser], { encoding: "utf8" }),
    );
    await chown(dir, id, gid);
  }
  await chmod(dir, 0o700);
  const run = (tool: string, args: string[], env?: Record<string, string>) => {
    const cmd = asRoot ? "runuser" : join(bin, tool);
    const argv = asRoot ? ["-u", osUser, "--", join(bin, tool), ...args] : args;
    const r = spawnSync(cmd, argv, {
      encoding: "utf8",
      env: env ? { ...process.env, ...env } : process.env,
    });
    if (r.status !== 0)
      throw new Error(`${tool} failed: ${r.stderr || r.stdout || r.error}`);
    return r.stdout;
  };
  const port = 20000 + Math.floor(Math.random() * 20000);
  run("initdb", [
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "trust",
    "--no-sync",
    "-E",
    "UTF8",
    "--locale=C",
  ]);
  run("pg_ctl", [
    "-D",
    data,
    "-w",
    "-l",
    join(dir, "server.log"),
    "-o",
    `-p ${port} -k ${dir} -c listen_addresses='' -c fsync=off`,
    "start",
  ]);
  const cluster: PostgresCluster = {
    bin,
    socketDir: dir,
    port,
    user: "postgres",
    run,
    async createDatabase(name) {
      const admin = await cluster.connect("postgres");
      try {
        await admin.query(`create database ${pg.escapeIdentifier(name)}`);
      } finally {
        await admin.end();
      }
    },
    url(database) {
      return `postgresql://postgres@localhost/${encodeURIComponent(database)}?host=${encodeURIComponent(dir)}&port=${port}`;
    },
    async connect(database) {
      const client = new pg.Client({
        host: dir,
        port,
        user: "postgres",
        database,
      });
      await client.connect();
      const db = client as ExecClient;
      db.exec = (text: string) => client.query(text);
      return db;
    },
    async stop() {
      try {
        run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
  return cluster;
}
