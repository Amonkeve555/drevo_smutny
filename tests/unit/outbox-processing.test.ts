import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { ActionRepository } from "../../src/server/actions/repository";
import {
  SimulationProcessor,
  RetryableSimulationError,
  type SimulationLease,
} from "../../src/server/actions/processor";
const payload = {
  sender: "obchod@example.test",
  recipient: "zakaznik@example.test",
  subject: "Fiktivní zpracování",
  body: "Žádný skutečný e-mail.",
};
async function setup() {
  const db = await businessDb();
  await db.login();
  const scope = await new TeamRepository(db.rpc).load(),
    repo = new ActionRepository(db.rpc);
  const p = await repo.mutate(scope, {
    kind: "create",
    id: crypto.randomUUID(),
    payload,
  });
  const command = {
    kind: "simulate" as const,
    id: p.id,
    expectedVersion: 1,
    expectedHash: p.revisions[0].hash,
    confirmed: true as const,
  };
  await repo.mutate(scope, { ...command, kind: "approve" });
  const step = (operation: string, extra: Record<string, unknown> = {}) =>
    db.rpc("process_simulation_job", {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
      command: {
        ...Object.fromEntries(
          Object.entries(command).filter(([k]) => k !== "kind"),
        ),
        operation,
        ...extra,
      },
    });
  return { ...db, scope, repo, command, step };
}

test("one active claim, receipt-gated completion, private tokens and terminal replay", async () => {
  const s = await setup();
  try {
    const c = await s.step("claim");
    assert.equal(c.error, null);
    const token = (c.data as { token: string }).token;
    assert.ok(token);
    assert.ok((await s.step("claim")).error);
    assert.ok((await s.step("complete", { token })).error);
    const running = await s.repo.get(s.scope, s.command.id);
    assert.equal(running.revisions[0].job?.status, "running");
    assert.ok(!JSON.stringify(running).includes(token));
    assert.equal(running.attemptHistory.length, 1);
    for (const table of ["bh_outbox_claims", "bh_simulation_receipts"])
      await assert.rejects(
        s.db.exec(`select * from public.${table}`),
        /permission denied/,
      );
    assert.ok(
      (
        await s.rpc("mutate_action_proposal", {
          expected_tenant: s.scope.tenantId,
          expected_selection: s.scope.selectionVersion,
          command: s.command,
        })
      ).error,
    );
    assert.equal((await s.step("receipt", { token })).error, null);
    assert.equal((await s.step("complete", { token })).error, null);
    assert.ok((await s.step("receipt", { token })).error);
    const done = await s.repo.mutate(s.scope, s.command);
    assert.equal(done.revisions[0].job?.status, "simulated");
    assert.equal(done.revisions[0].job?.attempts, 1);
    assert.deepEqual(await s.repo.mutate(s.scope, s.command), done);
    assert.equal(done.attemptHistory[0].outcome, "simulated");
    assert.equal(done.events.filter((e) => e.kind === "simulated").length, 1);
  } finally {
    await s.db.close();
  }
});

test("known no-effect failures respect backoff and stop after three attempts", async () => {
  const s = await setup();
  try {
    let calls = 0;
    const processor = new SimulationProcessor(s.rpc, async () => {
      calls++;
      throw new RetryableSimulationError("fixture no effect");
    });
    for (let attempt = 1; attempt <= 3; attempt++) {
      await processor.execute(s.scope, s.command);
      const p = await s.repo.get(s.scope, s.command.id);
      assert.equal(p.revisions[0].job?.status, "failed");
      assert.equal(p.revisions[0].job?.attempts, attempt);
      assert.equal(p.attemptHistory.length, attempt);
      if (attempt < 3) {
        assert.ok(p.revisions[0].job?.nextAttemptAt);
        await assert.rejects(processor.execute(s.scope, s.command));
        assert.equal(calls, attempt);
        await s.db.exec("reset role");
        await s.db.query(
          "update public.bh_outbox_jobs set next_attempt_at=now()-interval '1 second' where tenant_id=$1 and proposal_id=$2",
          [s.scope.tenantId, s.command.id],
        );
        await s.login();
      }
    }
    await processor.execute(s.scope, s.command);
    assert.equal(calls, 3);
    const p = await s.repo.get(s.scope, s.command.id);
    assert.equal(p.revisions[0].job?.nextAttemptAt, null);
    assert.equal(p.revisions[0].job?.reason, "retry-exhausted");
    assert.equal(p.events[0].kind, "retry-exhausted");
    const newer = await s.repo.mutate(s.scope, {
      kind: "edit",
      id: s.command.id,
      expectedVersion: 1,
      payload: { ...payload, body: "Nový obsah k novému schválení" },
    });
    assert.equal(newer.version, 2);
    assert.equal(newer.revisions[0].approval, null);
    assert.equal(newer.revisions[1].job?.status, "cancelled");
  } finally {
    await s.db.close();
  }
});

test("unknown result after effect requires reconciliation and cannot execute/edit/cancel blindly", async () => {
  const s = await setup();
  try {
    let calls = 0;
    const processor = new SimulationProcessor(s.rpc, async (lease) => {
      calls++;
      assert.equal(
        (await s.step("receipt", { token: lease.token })).error,
        null,
      );
      throw Error("lost result");
    });
    await processor.execute(s.scope, s.command);
    let p = await s.repo.get(s.scope, s.command.id);
    assert.equal(p.revisions[0].job?.status, "uncertain");
    await processor.execute(s.scope, s.command);
    assert.equal(calls, 1);
    await assert.rejects(
      s.repo.mutate(s.scope, {
        kind: "edit",
        id: p.id,
        expectedVersion: 1,
        payload: { ...payload, body: "Edit while uncertain" },
      }),
    );
    await assert.rejects(
      s.repo.mutate(s.scope, { ...s.command, kind: "cancel" }),
    );
    p = await s.repo.mutate(s.scope, { ...s.command, kind: "reconcile" });
    assert.equal(p.revisions[0].job?.status, "simulated");
    assert.equal(p.revisions[0].job?.attempts, 1);
    assert.equal(p.attemptHistory[0].outcome, "simulated");
    assert.equal(p.events.filter((e) => e.kind === "reconciled").length, 1);
    assert.deepEqual(
      await s.repo.mutate(s.scope, { ...s.command, kind: "reconcile" }),
      p,
    );
  } finally {
    await s.db.close();
  }
});

test("expired claims reject stale tokens; absent mock receipt can retry only after reconciliation", async () => {
  const s = await setup();
  try {
    const first = await s.step("claim"),
      token = (first.data as { token: string }).token;
    await s.db.exec("reset role");
    await s.db.query(
      "update public.bh_outbox_jobs set lease_expires_at=now()-interval '1 second' where tenant_id=$1 and proposal_id=$2",
      [s.scope.tenantId, s.command.id],
    );
    await s.login();
    const stale = await s.step("receipt", { token });
    assert.equal((stale.data as { accepted: boolean }).accepted, false);
    assert.equal(
      (await s.repo.get(s.scope, s.command.id)).revisions[0].job?.status,
      "uncertain",
    );
    let p = await s.repo.mutate(s.scope, { ...s.command, kind: "reconcile" });
    assert.equal(p.revisions[0].job?.status, "failed");
    assert.equal(p.revisions[0].job?.attempts, 1);
    await s.db.exec("reset role");
    await s.db.query(
      "update public.bh_outbox_jobs set next_attempt_at=now()-interval '1 second' where tenant_id=$1 and proposal_id=$2",
      [s.scope.tenantId, s.command.id],
    );
    await s.login();
    const next = await s.step("claim"),
      token2 = (next.data as { token: string }).token;
    assert.notEqual(token2, token);
    assert.ok((await s.step("receipt", { token })).error);
    assert.equal((await s.step("receipt", { token: token2 })).error, null);
    assert.equal((await s.step("complete", { token: token2 })).error, null);
    p = await s.repo.get(s.scope, s.command.id);
    assert.equal(p.revisions[0].job?.status, "simulated");
    assert.equal(p.revisions[0].job?.attempts, 2);
    assert.equal(p.attemptHistory.length, 2);
  } finally {
    await s.db.close();
  }
});

test("rights are rechecked before a mock effect, but a recorded earlier effect can be reconciled by another authorized owner", async () => {
  const s = await setup();
  try {
    const claim = await s.step("claim");
    const token = (claim.data as { token: string }).token;
    await s.db.exec("reset role");
    await s.db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'owner')",
      [s.scope.tenantId, secondActor],
    );
    await s.db.query(
      "update public.bh_memberships set role='viewer' where tenant_id=$1 and user_id=$2",
      [s.scope.tenantId, firstActor],
    );
    await s.login();
    assert.ok((await s.step("receipt", { token })).error);
    await s.login(secondActor);
    const repo = new TeamRepository(s.rpc),
      home = await repo.load();
    await s.rpc("switch_team", {
      expected_tenant: home.tenantId,
      expected_selection: home.selectionVersion,
      target_tenant: s.scope.tenantId,
    });
    const other = await repo.load();
    await s.db.exec("reset role");
    await s.db.query(
      "update public.bh_outbox_jobs set lease_expires_at=now()-interval '1 second' where tenant_id=$1 and proposal_id=$2",
      [s.scope.tenantId, s.command.id],
    );
    await s.login(secondActor);
    const blocked = await s.repo.mutate(other, {
      ...s.command,
      kind: "reconcile",
    });
    assert.equal(blocked.revisions[0].job?.status, "blocked");
    // A separate approved version with a committed receipt survives permission revocation as a fact, without another effect.
    await s.db.exec("reset role");
    await s.db.query(
      "update public.bh_memberships set role='owner' where tenant_id=$1 and user_id=$2",
      [s.scope.tenantId, firstActor],
    );
    await s.login();
    const p = await s.repo.mutate(s.scope, {
      kind: "edit",
      id: s.command.id,
      expectedVersion: 1,
      payload,
    });
    const command = {
      ...s.command,
      expectedVersion: 2,
      expectedHash: p.revisions[0].hash,
    };
    await s.repo.mutate(s.scope, { ...command, kind: "approve" });
    let saved: SimulationLease | undefined;
    await new SimulationProcessor(s.rpc, async (lease) => {
      saved = lease;
      const { kind, ...rest } = command;
      void kind;
      const r = await s.rpc("process_simulation_job", {
        expected_tenant: s.scope.tenantId,
        expected_selection: s.scope.selectionVersion,
        command: { ...rest, operation: "receipt", token: lease.token },
      });
      assert.equal(r.error, null);
      throw Error("interrupted");
    }).execute(s.scope, command);
    assert.ok(saved);
    await s.db.exec("reset role");
    await s.db.query(
      "update public.bh_memberships set role='viewer' where tenant_id=$1 and user_id=$2",
      [s.scope.tenantId, firstActor],
    );
    await s.login(secondActor);
    const completed = await s.repo.mutate(other, {
      ...command,
      kind: "reconcile",
    });
    assert.equal(completed.revisions[0].job?.status, "simulated");
    assert.equal(completed.revisions[0].job?.attempts, 1);
  } finally {
    await s.db.close();
  }
});

test("processor denies forged/foreign scope, viewer/anonymous operations and helper access", async () => {
  const s = await setup();
  try {
    await s.login(secondActor);
    const other = await new TeamRepository(s.rpc).load();
    assert.ok((await s.step("claim")).error);
    assert.ok(
      (
        await s.rpc("process_simulation_job", {
          expected_tenant: other.tenantId,
          expected_selection: other.selectionVersion,
          command: {
            operation: "claim",
            id: s.command.id,
            expectedVersion: 1,
            expectedHash: s.command.expectedHash,
            confirmed: true,
          },
        })
      ).error,
    );
    await s.login();
    assert.ok((await s.step("claim", { actorId: secondActor })).error);
    assert.ok((await s.step("live-send")).error);
    await assert.rejects(
      s.db.exec(
        "select business_hub_private.finish_simulation_job(null,null,1,'simulated',null,'simulated')",
      ),
      /permission denied/,
    );
    for (const table of [
      "bh_outbox_attempts",
      "bh_outbox_claims",
      "bh_simulation_receipts",
    ])
      await assert.rejects(
        s.db.exec(`delete from public.${table}`),
        /permission denied/,
      );
    await s.login(firstActor, "anon");
    assert.ok((await s.step("claim")).error);
  } finally {
    await s.db.close();
  }
});

test("upgrade preserves queued/completed old jobs and retires the old direct simulation path", async () => {
  const { readFile } = await import("node:fs/promises");
  const s = await businessDb({ outboxProcessing: false });
  try {
    await s.login();
    const scope = await new TeamRepository(s.rpc).load(),
      repo = new ActionRepository(s.rpc);
    async function proposal(subject: string) {
      const p = await repo.mutate(scope, {
        kind: "create",
        id: crypto.randomUUID(),
        payload: { ...payload, subject },
      });
      const review = {
        id: p.id,
        expectedVersion: 1,
        expectedHash: p.revisions[0].hash,
        confirmed: true as const,
      };
      await repo.mutate(scope, { kind: "approve", ...review });
      return review;
    }
    const old = await proposal("Předchozí simulace"),
      pending = await proposal("Dříve zařazený návrh");
    assert.equal(
      (
        await s.rpc("mutate_action_proposal", {
          expected_tenant: scope.tenantId,
          expected_selection: scope.selectionVersion,
          command: { kind: "simulate", ...old },
        })
      ).error,
      null,
    );
    await s.db.exec("reset role");
    await s.db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/20261214142114_outbox_processing.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await s.login();
    const prior = await repo.get(scope, old.id);
    assert.equal(prior.revisions[0].job?.status, "simulated");
    assert.equal(prior.revisions[0].job?.attempts, 1);
    assert.equal(prior.attemptHistory.length, 0);
    assert.deepEqual(
      await repo.mutate(scope, { kind: "simulate", ...old }),
      prior,
    );
    const done = await repo.mutate(scope, { kind: "simulate", ...pending });
    assert.equal(done.revisions[0].job?.status, "simulated");
    assert.equal(done.attemptHistory.length, 1);
    assert.ok(
      (
        await s.rpc("mutate_action_proposal", {
          expected_tenant: scope.tenantId,
          expected_selection: scope.selectionVersion,
          command: { kind: "simulate", ...old },
        })
      ).error,
    );
  } finally {
    await s.db.close();
  }
});
