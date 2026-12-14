import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { ActionRepository } from "../../src/server/actions/repository";
import { handleActions } from "../../src/server/actions/handler";
import {
  actionProposalSchema,
  actionListSchema,
} from "../../src/domain/action-approvals";
const payload = {
  sender: "obchod@example.test",
  recipient: "zakaznik@example.test",
  subject: "Ukázková odpověď",
  body: "Pouze fiktivní text, bez skutečného odeslání.",
};

test("durable reviewed approvals enqueue atomically, edits invalidate queued versions, exact retries do not duplicate simulation", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const w = await new TeamRepository(rpc).load();
    const repo = new ActionRepository(rpc);
    const id = crypto.randomUUID();
    let p = await repo.mutate(w, { kind: "create", id, payload });
    assert.equal(p.version, 1);
    assert.equal(p.revisions[0].approval, null);
    assert.deepEqual(
      await repo.mutate(w, {
        kind: "create",
        id,
        payload: {
          body: payload.body,
          subject: payload.subject,
          recipient: payload.recipient,
          sender: payload.sender,
        },
      }),
      p,
    );
    const review = {
      id,
      expectedVersion: 1,
      expectedHash: p.revisions[0].hash,
      confirmed: true as const,
    };
    assert.ok(
      (
        await rpc("mutate_action_proposal", {
          expected_tenant: w.tenantId,
          expected_selection: w.selectionVersion,
          command: { kind: "approve", ...review, confirmed: false },
        })
      ).error,
    );
    await assert.rejects(
      repo.mutate(w, {
        kind: "approve",
        ...review,
        expectedHash: "0".repeat(64),
      }),
    );
    assert.equal(
      (await db.query("select * from public.bh_outbox_jobs")).rows.length,
      0,
    );
    p = await repo.mutate(w, { kind: "approve", ...review });
    assert.equal(p.revisions[0].job?.status, "queued");
    assert.equal(p.revisions[0].approval?.actorId, firstActor);
    assert.equal(
      (new Date(p.revisions[0].approval!.expiresAt).getTime() -
        new Date(p.revisions[0].approval!.approvedAt).getTime()) /
        60000,
      15,
    );
    assert.deepEqual(await repo.mutate(w, { kind: "approve", ...review }), p);
    const approval = p.revisions[0].approval;
    p = await repo.mutate(w, {
      kind: "edit",
      id,
      expectedVersion: 1,
      payload: { ...payload, body: "Upravený text" },
    });
    assert.equal(p.version, 2);
    assert.equal(p.revisions[0].approval, null);
    assert.equal(p.revisions[1].job?.status, "cancelled");
    assert.deepEqual(p.revisions[1].approval, approval);
    await assert.rejects(repo.mutate(w, { kind: "simulate", ...review }));
    const newer = {
      ...review,
      expectedVersion: 2,
      expectedHash: p.revisions[0].hash,
    };
    p = await repo.mutate(w, { kind: "approve", ...newer });
    p = await repo.mutate(w, { kind: "simulate", ...newer });
    assert.equal(p.revisions[0].job?.status, "simulated");
    assert.equal(p.revisions[0].job?.attempts, 1);
    assert.deepEqual(await repo.mutate(w, { kind: "simulate", ...newer }), p);
    assert.equal(p.events.filter((e) => e.kind === "simulated").length, 1);
    const canonical = await repo.get(w, id);
    assert.deepEqual(canonical, p);
    assert.ok(!JSON.stringify(p.events).includes(payload.body));
    await assert.rejects(
      repo.mutate(w, { kind: "edit", id, expectedVersion: 1, payload }),
    );
  } finally {
    await db.close();
  }
});

test("execution rechecks approver role and expiry; cancelled/blocked/expired jobs cannot execute and fresh versions need fresh approval", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const w = await new TeamRepository(rpc).load(),
      repo = new ActionRepository(rpc);
    const create = async () => {
      const id = crypto.randomUUID();
      const p = await repo.mutate(w, { kind: "create", id, payload });
      const review = {
        id,
        expectedVersion: 1,
        expectedHash: p.revisions[0].hash,
        confirmed: true as const,
      };
      await repo.mutate(w, { kind: "approve", ...review });
      return review;
    };
    const expired = await create();
    await db.exec("reset role");
    await db.query(
      "update public.bh_action_approvals set approved_at=now()-interval '16 minutes',expires_at=now()-interval '1 minute' where tenant_id=$1 and proposal_id=$2",
      [w.tenantId, expired.id],
    );
    await login();
    let p = await repo.mutate(w, { kind: "simulate", ...expired });
    assert.equal(p.revisions[0].job?.status, "expired");
    assert.equal(p.revisions[0].job?.attempts, 0);
    p = await repo.mutate(w, {
      kind: "edit",
      id: expired.id,
      expectedVersion: 1,
      payload,
    });
    assert.equal(p.version, 2);
    assert.equal(p.revisions[0].approval, null);
    await assert.rejects(
      repo.mutate(w, { kind: "simulate", ...expired, expectedVersion: 2 }),
    );
    const cancel = await create();
    p = await repo.mutate(w, { kind: "cancel", ...cancel });
    assert.equal(p.revisions[0].job?.reason, "human");
    assert.deepEqual(await repo.mutate(w, { kind: "simulate", ...cancel }), p);
    const revoked = await create();
    await db.exec("reset role");
    await db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'owner')",
      [w.tenantId, secondActor],
    );
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    await rpc("switch_team", {
      expected_tenant: other.tenantId,
      expected_selection: other.selectionVersion,
      target_tenant: w.tenantId,
    });
    const shared = await new TeamRepository(rpc).load();
    await db.exec("reset role");
    await db.query(
      "update public.bh_memberships set role='viewer' where tenant_id=$1 and user_id=$2",
      [w.tenantId, firstActor],
    );
    await login(secondActor);
    p = await repo.mutate(shared, { kind: "simulate", ...revoked });
    assert.equal(p.revisions[0].job?.status, "blocked");
    assert.equal(p.revisions[0].job?.reason, "approver-revoked");
    assert.equal(p.revisions[0].job?.attempts, 0);
  } finally {
    await db.close();
  }
});

test("action tables/RPCs deny foreign tenant, viewer/anonymous writes, forged authority and unscoped/ABA requests; demo flags grant no authority", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const workspaces = new TeamRepository(rpc),
      repo = new ActionRepository(rpc);
    await login();
    const a = await workspaces.load();
    const p = await repo.mutate(a, {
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
    const demo = structuredClone(a.state);
    demo.mails[0].sent = true;
    assert.equal((await workspaces.save(a.revision, demo, a)).error, false);
    await assert.rejects(repo.mutate(a, { kind: "simulate", ...review }));
    for (const table of [
      "bh_action_proposals",
      "bh_action_versions",
      "bh_action_approvals",
      "bh_outbox_jobs",
      "bh_action_events",
    ])
      await assert.rejects(
        db.exec(`delete from public.${table}`),
        /permission denied/,
      );
    await assert.rejects(
      db.exec("select business_hub_private.read_action_proposal(null,null)"),
      /permission denied/,
    );
    for (const extra of [
      { actor_id: secondActor },
      { connector: "live-mail" },
      { approved: true },
    ])
      assert.ok(
        (
          await rpc("mutate_action_proposal", {
            expected_tenant: a.tenantId,
            expected_selection: a.selectionVersion,
            command: { kind: "approve", ...review, ...extra },
          })
        ).error,
      );
    await login(secondActor);
    const b = await workspaces.load();
    await assert.rejects(repo.get(b, p.id));
    await assert.rejects(repo.get(a, p.id));
    assert.equal(
      (await db.query("select * from public.bh_action_versions")).rows.length,
      0,
    );
    await db.exec("reset role");
    await db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'viewer')",
      [a.tenantId, secondActor],
    );
    await login(secondActor);
    await rpc("switch_team", {
      expected_tenant: b.tenantId,
      expected_selection: b.selectionVersion,
      target_tenant: a.tenantId,
    });
    const viewer = await workspaces.load();
    assert.equal((await repo.get(viewer, p.id)).id, p.id);
    await assert.rejects(repo.mutate(viewer, { kind: "approve", ...review }));
    await rpc("switch_team", {
      expected_tenant: a.tenantId,
      expected_selection: viewer.selectionVersion,
      target_tenant: b.tenantId,
    });
    await assert.rejects(repo.list(b, null, 20));
    await login(firstActor, "anon");
    await assert.rejects(repo.get(a, p.id));
  } finally {
    await db.close();
  }
});

test("proposal pages are tenant scoped, bounded and stable during new inserts; invalid payloads roll back", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const w = await new TeamRepository(rpc).load(),
      repo = new ActionRepository(rpc);
    for (let i = 0; i < 4; i++)
      await repo.mutate(w, {
        kind: "create",
        id: crypto.randomUUID(),
        payload: { ...payload, subject: `Návrh ${i}` },
      });
    const first = await repo.list(w, null, 2);
    assert.equal(first.items.length, 2);
    assert.ok(first.nextBeforeId);
    await repo.mutate(w, { kind: "create", id: crypto.randomUUID(), payload });
    const second = await repo.list(w, first.nextBeforeId, 2);
    assert.equal(second.items.length, 2);
    assert.equal(second.nextBeforeId, null);
    assert.ok(
      second.items.every((p) => !first.items.some((q) => q.id === p.id)),
    );
    await assert.rejects(repo.list(w, null, 26));
    await assert.rejects(repo.list(w, crypto.randomUUID(), 2));
    for (const invalid of [
      { ...payload, body: " " },
      { ...payload, body: "\u00a0" },
      { ...payload, body: "x" + " ".repeat(10000) },
      { ...payload, subject: "😀".repeat(101) },
      { ...payload, recipient: "not-address" },
      { ...payload, subject: "Header\r\nInjected" },
      { ...payload, connector: "live" },
    ])
      assert.ok(
        (
          await rpc("mutate_action_proposal", {
            expected_tenant: w.tenantId,
            expected_selection: w.selectionVersion,
            command: {
              kind: "create",
              id: crypto.randomUUID(),
              payload: invalid,
            },
          })
        ).error,
      );
    assert.equal((await repo.list(w, null, 25)).items.length, 5);
  } finally {
    await db.close();
  }
});

test("actions HTTP boundary denies origin/auth/size/forged scope and payload fields without exposing provider details", async () => {
  let auth = true,
    calls = 0;
  const access = {
    async authorize() {
      return auth;
    },
    async list() {
      calls++;
      return actionListSchema.parse({ items: [], nextBeforeId: null });
    },
    async get() {
      throw Error("private provider detail");
    },
    async mutate() {
      calls++;
      throw Error("private provider detail");
    },
  };
  const scope = { tenantId: firstActor, selectionVersion: 1 };
  const call = (value: unknown, origin = "http://localhost:3000") =>
    handleActions(
      new Request("http://localhost:3000/api/actions", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: typeof value === "string" ? value : JSON.stringify(value),
      }),
      access,
    );
  assert.equal((await call({}, "https://foreign.test")).status, 403);
  auth = false;
  assert.equal((await call({})).status, 401);
  auth = true;
  assert.equal((await call("x".repeat(64001))).status, 413);
  for (const value of [
    {
      scope,
      command: {
        kind: "approve",
        id: crypto.randomUUID(),
        expectedVersion: 1,
        expectedHash: "0".repeat(64),
      },
    },
    {
      scope,
      command: {
        kind: "create",
        id: crypto.randomUUID(),
        payload: { ...payload, connector: "live" },
      },
    },
  ])
    assert.equal((await call(value)).status, 400);
  assert.equal(calls, 0);
  const r = await call({
    scope,
    command: { kind: "create", id: crypto.randomUUID(), payload },
  });
  assert.equal(r.status, 409);
  assert.ok(!(await r.text()).includes("private provider"));
  const get = (
    query: string,
    headers: Record<string, string> = {
      "x-workspace-id": firstActor,
      "x-workspace-selection": "1",
    },
  ) =>
    handleActions(
      new Request("http://localhost:3000/api/actions" + query, { headers }),
      access,
    );
  assert.equal((await get("", {})).status, 400);
  assert.equal((await get("?limit=26")).status, 400);
  assert.equal((await get("?tenantId=foreign")).status, 400);
  assert.equal((await get("?limit=2&limit=3")).status, 400);
  assert.equal(
    (await get("")).headers.get("cache-control"),
    "private, no-store",
  );
  assert.ok(actionProposalSchema);
});

test("approval rolls back with failed outbox insertion and the same reviewed request can recover", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const w = await new TeamRepository(rpc).load(),
      repo = new ActionRepository(rpc);
    let p = await repo.mutate(w, {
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
    await db.exec("reset role");
    await db.exec(
      "create function public.reject_test_job() returns trigger language plpgsql as $$begin raise check_violation using message='fixture failure';end$$;create trigger reject_test_job before insert on public.bh_outbox_jobs for each row execute function public.reject_test_job();",
    );
    await login();
    await assert.rejects(repo.mutate(w, { kind: "approve", ...review }));
    p = await repo.get(w, p.id);
    assert.equal(p.revisions[0].approval, null);
    assert.equal(p.revisions[0].job, null);
    assert.equal(p.events.length, 1);
    await db.exec("reset role");
    await db.exec(
      "drop trigger reject_test_job on public.bh_outbox_jobs;drop function public.reject_test_job();",
    );
    await login();
    p = await repo.mutate(w, { kind: "approve", ...review });
    assert.equal(p.revisions[0].job?.status, "queued");
    assert.equal(p.events.length, 2);
  } finally {
    await db.close();
  }
});
