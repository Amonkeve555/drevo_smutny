import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  bindBusinessDb,
  businessDb,
  firstActor,
  secondActor,
} from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { ActionRepository } from "../../src/server/actions/repository";
import { DocumentRepository } from "../../src/server/documents/repository";
import {
  findPostgresBin,
  startCluster,
  type PostgresCluster,
} from "../../scripts/restore-drill/postgres-cluster";
import {
  compareDatabases,
  runRestoreDrill,
} from "../../scripts/restore-drill/drill";

// Needs local PostgreSQL binaries (initdb, pg_ctl, pg_dump, pg_restore).
// Set PG_BIN to point at them; without them this file is skipped.
const bin = findPostgresBin();
const skip = bin ? false : "PostgreSQL binaries not found (set PG_BIN)";
let cluster: PostgresCluster;

before(async () => {
  if (bin) cluster = await startCluster(bin);
});
after(async () => {
  await cluster?.stop();
});

/** Two companies with business records, an executed simulation and a private file. */
async function seedSource() {
  await cluster.createDatabase("source");
  const client = await cluster.connect("source");
  const env = await businessDb({}, client);
  await env.login();
  const team = new TeamRepository(env.rpc);
  const owner = await team.load();
  const scope = {
    tenantId: owner.tenantId,
    selectionVersion: owner.selectionVersion,
  };
  const actions = new ActionRepository(env.rpc);
  const p = await actions.mutate(scope, {
    kind: "create",
    id: crypto.randomUUID(),
    payload: {
      sender: "obchod@example.test",
      recipient: "zakaznik@example.test",
      subject: "Fiktivní obnova",
      body: "Žádný skutečný e-mail.",
    },
  });
  const command = {
    id: p.id,
    expectedVersion: 1,
    expectedHash: p.revisions[0].hash,
    confirmed: true as const,
  };
  await actions.mutate(scope, { ...command, kind: "approve" });
  await actions.mutate(scope, { ...command, kind: "simulate" });
  await new DocumentRepository(env.rpc).upload(scope, {
    id: crypto.randomUUID(),
    fileName: "Dodací list.pdf",
    mediaType: "application/pdf",
    visibility: "owners",
    orderId: null,
    content: new TextEncoder().encode("%PDF-1.4\nfiktivní\n%%EOF"),
  });
  await env.login(secondActor);
  const other = await team.load();
  await env.db.exec("reset role");
  return { client, owner, other };
}

test(
  "backup restore drill reproduces data, security rules and isolation",
  { skip },
  async () => {
    const { client, owner, other } = await seedSource();
    try {
      const report = await runRestoreDrill(cluster.url("source"), cluster, {
        keepTarget: true,
      });
      const restored = report.restored!;
      try {
        assert.deepEqual(report.problems, []);
        assert.equal(report.ok, true);
        assert.ok(report.dumpBytes > 0);
        for (const name of [
          "bh_tenants",
          "bh_orders",
          "bh_outbox_jobs",
          "bh_simulation_receipts",
          "bh_documents",
          "bh_document_contents",
        ]) {
          const t = report.tables.find((x) => x.table === `public.${name}`);
          assert.ok(t, name);
          assert.ok(t.sourceRows > 0, `${name} has rows`);
          assert.equal(t.restoredRows, t.sourceRows);
        }
        for (const s of report.structure) {
          assert.ok(s.source > 0, `${s.check} present`);
          assert.equal(s.match, true, s.check);
        }

        // The restored database works for the application and keeps isolation.
        const env = bindBusinessDb(restored);
        await env.login();
        const back = await new TeamRepository(env.rpc).load();
        assert.equal(back.tenantId, owner.tenantId);
        assert.deepEqual(back.state, owner.state);
        const docs = await new DocumentRepository(env.rpc).list(
          { tenantId: back.tenantId, selectionVersion: back.selectionVersion },
          null,
          null,
          25,
        );
        assert.equal(docs.items.length, 1);
        await env.login(secondActor);
        const seen = await restored.query<{ id: string }>(
          "select tenant_id as id from public.bh_orders",
        );
        assert.ok(seen.rows.every((r) => r.id === other.tenantId));
        assert.ok(!seen.rows.some((r) => r.id === owner.tenantId));
        await assert.rejects(
          restored.query("select * from public.bh_document_contents"),
        );
        await env.login(firstActor, "anon");
        await assert.rejects(restored.query("select * from public.bh_tenants"));
        await restored.query("reset role");

        // The comparison is not vacuous: content or security drift is reported.
        await restored.query(
          "update public.bh_orders set position = position + 1000 where tenant_id=$1",
          [owner.tenantId],
        );
        await restored.query(
          "alter table public.bh_documents disable row level security",
        );
        const drift = await compareDatabases(client, restored);
        assert.ok(
          drift.problems.some((p) => p.startsWith("table public.bh_orders")),
        );
        assert.ok(drift.problems.some((p) => p.startsWith("tables with RLS")));
      } finally {
        await restored.end();
      }
    } finally {
      await client.end();
    }
  },
);
