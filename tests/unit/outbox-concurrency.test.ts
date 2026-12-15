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
import { SimulationProcessor } from "../../src/server/actions/processor";
import {
  findPostgresBin,
  startCluster,
  type ExecClient,
  type PostgresCluster,
} from "../../scripts/restore-drill/postgres-cluster";

// Real PostgreSQL with several connections: PGlite runs a single session and
// cannot show lock waits, deadlocks or a crashed worker. Skipped when no
// PostgreSQL server binaries are installed (set PG_BIN to point at them).
const bin = findPostgresBin();
const skip = bin ? false : "PostgreSQL binaries not found (set PG_BIN)";
let cluster: PostgresCluster;
let dbCount = 0;
before(async () => {
  if (bin) cluster = await startCluster(bin);
});
after(async () => {
  await cluster?.stop();
});

const payload = {
  sender: "obchod@example.test",
  recipient: "zakaznik@example.test",
  subject: "Fiktivní souběh",
  body: "Žádný skutečný e-mail.",
};

/** Fresh database, signed-in owner, one approved simulation, plus N worker connections. */
async function setup(workers: number) {
  const name = `outbox_${++dbCount}`;
  await cluster.createDatabase(name);
  const admin = await cluster.connect(name);
  const env = await businessDb({}, admin);
  await env.login();
  const scope = await new TeamRepository(env.rpc).load();
  const repo = new ActionRepository(env.rpc);
  const p = await repo.mutate(scope, {
    kind: "create",
    id: crypto.randomUUID(),
    payload,
  });
  const review = {
    id: p.id,
    expectedVersion: 1,
    expectedHash: p.revisions[0].hash,
    confirmed: true as const,
  };
  await repo.mutate(scope, { ...review, kind: "approve" });
  await admin.query("reset role");
  const conns: ExecClient[] = [];
  const sessions = [];
  for (let i = 0; i < workers; i++) {
    const c = await cluster.connect(name);
    // A terminated worker connection (simulated crash) must not crash the test runner.
    c.on("error", () => {});
    const s = bindBusinessDb(c);
    await s.login();
    conns.push(c);
    sessions.push(s);
  }
  const facts = async () =>
    (
      await admin.query<{
        status: string;
        attempts: number;
        receipts: string;
        claims: string;
      }>(
        `select j.status, j.attempts,
           (select count(*) from public.bh_simulation_receipts r where r.proposal_id=j.proposal_id)::text as receipts,
           (select count(*) from public.bh_outbox_attempts a where a.proposal_id=j.proposal_id)::text as claims
         from public.bh_outbox_jobs j where j.proposal_id=$1 and j.version=1`,
        [p.id],
      )
    ).rows[0];
  const close = async () => {
    for (const c of conns) await c.end().catch(() => {});
    await admin.end();
  };
  return { admin, env, scope, review, sessions, conns, facts, close, p };
}

type Session = ReturnType<typeof bindBusinessDb>;
/** RPC that rejects with the original database error, keeping its SQLSTATE. */
const raw =
  (w: Session): Session["rpc"] =>
  async (name, args) => {
    const r = await w.rpc(name, args);
    if (r.error) throw r.error;
    return r;
  };
/** SQLSTATE of a rejected RPC, to tell expected lock conflicts from deadlocks. */
const code = (e: unknown) =>
  (e as { code?: string })?.code ??
  ((e as { cause?: { code?: string } })?.cause?.code || "unknown");

test(
  "parallel workers on one job produce exactly one effect and no deadlock",
  { skip },
  async () => {
    const s = await setup(8);
    try {
      const results = await Promise.allSettled(
        s.sessions.map((w) =>
          new SimulationProcessor(raw(w)).execute(s.scope, {
            ...s.review,
            kind: "simulate",
          }),
        ),
      );
      const failures = results.flatMap((r) =>
        r.status === "rejected" ? [code(r.reason)] : [],
      );
      assert.ok(!failures.includes("40P01"), "no deadlock");
      // Losers wait on the job row lock and then see a running or finished job.
      assert.ok(
        failures.every((c) => c === "40001"),
        failures.join(","),
      );
      assert.ok(results.some((r) => r.status === "fulfilled"));
      assert.deepEqual(await s.facts(), {
        status: "simulated",
        attempts: 1,
        receipts: "1",
        claims: "1",
      });
    } finally {
      await s.close();
    }
  },
);

test(
  "a worker that dies after claiming leaves an uncertain job that is reconciled, then retried once",
  { skip },
  async () => {
    const s = await setup(2);
    try {
      const [a, b] = s.sessions;
      const claim = await a.rpc("process_simulation_job", {
        expected_tenant: s.scope.tenantId,
        expected_selection: s.scope.selectionVersion,
        command: { ...s.review, operation: "claim" },
      });
      assert.equal(claim.error, null);
      // Crash: the worker's connection disappears before any effect.
      await s.admin.query(
        "select pg_terminate_backend(pid) from pg_stat_activity where pid=$1",
        [(s.conns[0] as unknown as { processID: number }).processID],
      );
      // While the lease is valid nobody else may start or decide the outcome.
      const proc = new SimulationProcessor(b.rpc);
      await assert.rejects(
        proc.execute(s.scope, { ...s.review, kind: "simulate" }),
      );
      // 30 seconds later (simulated): the next request records the unknown outcome.
      await s.admin.query(
        "update public.bh_outbox_jobs set lease_expires_at=now()-interval '1 second' where proposal_id=$1",
        [s.p.id],
      );
      await proc.execute(s.scope, { ...s.review, kind: "simulate" });
      assert.equal((await s.facts()).status, "uncertain");
      // Reconciliation finds no receipt (no effect happened) and schedules a retry.
      await proc.execute(s.scope, { ...s.review, kind: "reconcile" });
      assert.equal((await s.facts()).status, "failed");
      await s.admin.query(
        "update public.bh_outbox_jobs set next_attempt_at=now()-interval '1 second' where proposal_id=$1",
        [s.p.id],
      );
      await proc.execute(s.scope, { ...s.review, kind: "simulate" });
      assert.deepEqual(await s.facts(), {
        status: "simulated",
        attempts: 2,
        receipts: "1",
        claims: "2",
      });
    } finally {
      await s.close();
    }
  },
);

test(
  "a worker that dies after the effect is reconciled without a second effect",
  { skip },
  async () => {
    const s = await setup(2);
    try {
      const [a, b] = s.sessions;
      const args = (operation: string, extra = {}) => ({
        expected_tenant: s.scope.tenantId,
        expected_selection: s.scope.selectionVersion,
        command: { ...s.review, operation, ...extra },
      });
      const token = (
        (await a.rpc("process_simulation_job", args("claim"))).data as {
          token: string;
        }
      ).token;
      assert.equal(
        (await a.rpc("process_simulation_job", args("receipt", { token })))
          .error,
        null,
      );
      await s.admin.query("select pg_terminate_backend($1)", [
        (s.conns[0] as unknown as { processID: number }).processID,
      ]);
      await s.admin.query(
        "update public.bh_outbox_jobs set lease_expires_at=now()-interval '1 second' where proposal_id=$1",
        [s.p.id],
      );
      const proc = new SimulationProcessor(b.rpc);
      // A blind retry is refused: claiming an expired job only marks it uncertain.
      await proc.execute(s.scope, { ...s.review, kind: "simulate" });
      assert.equal((await s.facts()).status, "uncertain");
      await proc.execute(s.scope, { ...s.review, kind: "reconcile" });
      assert.deepEqual(await s.facts(), {
        status: "simulated",
        attempts: 1,
        receipts: "1",
        claims: "1",
      });
    } finally {
      await s.close();
    }
  },
);

test(
  "processing, edits, cancels and approver removal racing on several connections never deadlock",
  { skip },
  async () => {
    const s = await setup(6);
    try {
      // Second member as operator who also approves; the owner removes them mid-run.
      await s.admin.query(
        "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'operator')",
        [s.scope.tenantId, secondActor],
      );
      await s.admin.query(
        "update public.bh_workspace_selections set tenant_id=$1,selection_version=selection_version+1 where user_id=$2",
        [s.scope.tenantId, secondActor],
      );
      const codes: string[] = [],
        outcomes: string[] = [];
      for (let round = 0; round < 12; round++) {
        await s.env.login();
        const repo = new ActionRepository(s.env.rpc);
        const p = await repo.mutate(s.scope, {
          kind: "create",
          id: crypto.randomUUID(),
          payload: { ...payload, subject: `Kolo ${round}` },
        });
        const review = {
          id: p.id,
          expectedVersion: 1,
          expectedHash: p.revisions[0].hash,
          confirmed: true as const,
        };
        await s.admin.query("reset role");
        const [w1, w2, editor, canceller, approver, ownerConn] = s.sessions;
        // The operator approves; the owner flips their role while work runs.
        await approver.login(secondActor);
        const approverScope = await new TeamRepository(approver.rpc).load();
        if (approverScope.role === "operator")
          await new ActionRepository(approver.rpc).mutate(approverScope, {
            ...review,
            kind: "approve",
          });
        else await repo.mutate(s.scope, { ...review, kind: "approve" });
        const ownerScope = await new TeamRepository(ownerConn.rpc).load();
        // Read everything first: all operations must start together.
        const teamRevision = (
          await s.admin.query<{ r: number }>(
            "select team_revision as r from public.bh_tenants where id=$1",
            [s.scope.tenantId],
          )
        ).rows[0].r;
        const thunks = [
          () =>
            new SimulationProcessor(raw(w1)).execute(s.scope, {
              ...review,
              kind: "simulate",
            }),
          () =>
            new SimulationProcessor(raw(w2)).execute(s.scope, {
              ...review,
              kind: "simulate",
            }),
          () =>
            new ActionRepository(raw(editor)).mutate(s.scope, {
              kind: "edit",
              id: p.id,
              expectedVersion: 1,
              payload: { ...payload, body: `Úprava ${round}` },
            }),
          () =>
            new ActionRepository(raw(canceller)).mutate(s.scope, {
              ...review,
              kind: "cancel",
            }),
          () =>
            raw(ownerConn)("manage_team", {
              expected_tenant: ownerScope.tenantId,
              expected_selection: ownerScope.selectionVersion,
              expected_team_revision: teamRevision,
              command: {
                kind: "role",
                userId: secondActor,
                expectedRole: round % 2 ? "viewer" : "operator",
                role: round % 2 ? "operator" : "viewer",
                confirmed: true,
              },
            }),
        ];
        // Random start offsets vary which operation reaches the locks first.
        const ops = thunks.map((run) =>
          new Promise<void>((r) => setTimeout(r, Math.random() * 8)).then(
            async (): Promise<unknown> => run(),
          ),
        );
        const results = await Promise.allSettled(ops);
        for (const r of results)
          if (r.status === "rejected") codes.push(code(r.reason));
        // Whatever won, the job is in one consistent state with at most one effect.
        const state = (
          await s.admin.query<{ status: string; receipts: string }>(
            `select j.status,(select count(*) from public.bh_simulation_receipts r where r.proposal_id=j.proposal_id and r.version=1)::text as receipts
           from public.bh_outbox_jobs j where j.proposal_id=$1 and j.version=1`,
            [p.id],
          )
        ).rows[0];
        assert.ok(
          [
            "simulated",
            "cancelled",
            "queued",
            "failed",
            "uncertain",
            "blocked",
          ].includes(state.status),
          state.status,
        );
        assert.ok(Number(state.receipts) <= 1);
        if (state.status === "simulated") assert.equal(state.receipts, "1");
        outcomes.push(state.status);
      }
      assert.ok(!codes.includes("40P01"), `deadlock among ${codes.join(",")}`);
      if (process.env.OUTBOX_RACE_DEBUG) console.log(codes.join(","), outcomes);
    } finally {
      await s.close();
    }
  },
);

test(
  "two companies process in parallel without waiting on each other",
  { skip },
  async () => {
    const s = await setup(1);
    try {
      // Second company: the second account's own demo workspace.
      const other = await cluster.connect(`outbox_${dbCount}`);
      const o = bindBusinessDb(other);
      await o.login(secondActor);
      const scope2 = await new TeamRepository(o.rpc).load();
      const repo2 = new ActionRepository(o.rpc);
      const p2 = await repo2.mutate(scope2, {
        kind: "create",
        id: crypto.randomUUID(),
        payload,
      });
      const review2 = {
        id: p2.id,
        expectedVersion: 1,
        expectedHash: p2.revisions[0].hash,
        confirmed: true as const,
      };
      await repo2.mutate(scope2, { ...review2, kind: "approve" });
      // Company A holds its job row locked in an open transaction.
      await s.admin.query("begin");
      await s.admin.query(
        "select 1 from public.bh_outbox_jobs where proposal_id=$1 for update",
        [s.p.id],
      );
      await o.db.query("set statement_timeout='5s'");
      await new SimulationProcessor(o.rpc).execute(scope2, {
        ...review2,
        kind: "simulate",
      });
      await s.admin.query("rollback");
      const done = await s.admin.query<{ status: string }>(
        "select status from public.bh_outbox_jobs where proposal_id=$1",
        [p2.id],
      );
      assert.equal(done.rows[0].status, "simulated");
      // Company B cannot touch company A's job.
      await assert.rejects(
        new SimulationProcessor(raw(o)).execute(scope2, {
          ...s.review,
          kind: "simulate",
        }),
      );
      await other.end();
      void firstActor;
    } finally {
      await s.close();
    }
  },
);
