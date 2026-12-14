import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { AssistantRepository } from "../../src/server/business/assistant-repository";
import { toAssistantRecords } from "../../src/server/business/assistant-records";
import { applyAssistantCommand } from "../../src/domain/assistant";
import { createDemoState } from "../../src/demo/schema";
import { auditPageSchema } from "../../src/server/audit/schema";
import { handleAuditRead } from "../../src/server/audit/handler";

test("database audit records one authenticated metadata row per committed revision and retains it through reset", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new AssistantRepository(rpc);
    let w = await repo.load();
    const first = auditPageSchema.parse(
      (await rpc("list_workspace_audit")).data,
    );
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0].actor_id, firstActor);
    assert.equal(first.items[0].revision, w.revision);
    const state = applyAssistantCommand(w.state, {
      kind: "assistant-ask",
      requestId: "private",
      question: "Confidential fictional audit test question",
    });
    assert.equal((await repo.save(w.revision, state)).error, false);
    w = await repo.load();
    let page = auditPageSchema.parse((await rpc("list_workspace_audit")).data);
    assert.equal(page.items.length, 2);
    assert.ok(!JSON.stringify(page).includes("Confidential"));
    assert.equal(page.items[0].previous_revision, w.revision - 1);
    assert.deepEqual(Object.keys(page.items[0]).sort(), [
      "actor_id",
      "previous_revision",
      "recorded_at",
      "revision",
    ]);
    const before = structuredClone(page);
    const payload = toAssistantRecords(w.state);
    payload.turns[0].target_tab = 12;
    assert.ok(
      (
        await rpc("save_assistant_workspace", {
          expected_revision: w.revision,
          payload,
        })
      ).error,
    );
    assert.deepEqual(
      auditPageSchema.parse((await rpc("list_workspace_audit")).data),
      before,
    );
    assert.equal((await repo.save(w.revision - 1, w.state)).revision, null);
    assert.deepEqual(
      auditPageSchema.parse((await rpc("list_workspace_audit")).data),
      before,
    );
    assert.equal(
      (await repo.save(w.revision, createDemoState(), true)).error,
      false,
    );
    w = await repo.load();
    page = auditPageSchema.parse((await rpc("list_workspace_audit")).data);
    assert.equal(page.items.length, 3);
    assert.equal(page.items[0].revision, w.revision);
    assert.equal(w.state.chat.length, 0);
  } finally {
    await db.close();
  }
});

test("audit captures the old snapshot writer and refuses forged snapshot attribution", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const old = await db.query<{
      data: {
        tenantId: string;
        revision: number;
        state: ReturnType<typeof createDemoState>;
      };
    }>("select public.get_demo_workspace() as data");
    const w = old.rows[0].data;
    await db.query("select public.save_demo_workspace($1,$2)", [
      w.revision,
      JSON.stringify({ ...w.state, km: 88 }),
    ]);
    let page = auditPageSchema.parse((await rpc("list_workspace_audit")).data);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].actor_id, firstActor);
    await db.exec("reset role");
    await db.query(
      "update public.bh_demo_snapshots set revision=revision+1,updated_by=$1 where tenant_id=$2",
      [secondActor, w.tenantId],
    );
    await login();
    page = auditPageSchema.parse((await rpc("list_workspace_audit")).data);
    assert.equal(page.items[0].actor_id, firstActor);
    await db.exec("reset role");
    await assert.rejects(
      db.query(
        "update public.bh_demo_snapshots set revision=revision+2 where tenant_id=$1",
        [w.tenantId],
      ),
      /Invalid audited/,
    );
  } finally {
    await db.close();
  }
});

test("audit cursor pages are bounded, ordered and stable while newer saves arrive", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new AssistantRepository(rpc);
    let w = await repo.load();
    for (let i = 0; i < 5; i++) {
      assert.equal(
        (await repo.save(w.revision, { ...w.state, km: 100 + i })).error,
        false,
      );
      w = await repo.load();
    }
    const first = auditPageSchema.parse(
      (await rpc("list_workspace_audit", { page_size: 2 })).data,
    );
    assert.deepEqual(
      first.items.map((e) => e.revision),
      [6, 5],
    );
    assert.equal(first.nextBeforeRevision, 5);
    assert.equal(
      (await repo.save(w.revision, { ...w.state, km: 999 })).error,
      false,
    );
    const next = auditPageSchema.parse(
      (
        await rpc("list_workspace_audit", {
          before_revision: first.nextBeforeRevision,
          page_size: 2,
        })
      ).data,
    );
    assert.deepEqual(
      next.items.map((e) => e.revision),
      [4, 3],
    );
    const last = auditPageSchema.parse(
      (
        await rpc("list_workspace_audit", {
          before_revision: next.nextBeforeRevision,
          page_size: 2,
        })
      ).data,
    );
    assert.deepEqual(
      last.items.map((e) => e.revision),
      [2, 1],
    );
    assert.equal(last.nextBeforeRevision, null);
    for (const args of [
      { page_size: 0 },
      { page_size: 101 },
      { page_size: null },
      { before_revision: 0 },
    ]) {
      if (args.page_size === null)
        await assert.rejects(
          db.exec("select public.list_workspace_audit(null,null)"),
        );
      else assert.ok((await rpc("list_workspace_audit", args)).error);
    }
  } finally {
    await db.close();
  }
});

test("audit RLS and grants deny cross-tenant, direct/private/anonymous mutations while allowing viewer reads", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new AssistantRepository(rpc);
    await login(firstActor);
    const a = await repo.load();
    await login(secondActor);
    const b = await repo.load();
    assert.equal(
      (
        await db.query(
          "select * from public.bh_workspace_audit_events where tenant_id=$1",
          [a.tenantId],
        )
      ).rows.length,
      0,
    );
    const page = auditPageSchema.parse(
      (await rpc("list_workspace_audit")).data,
    );
    assert.ok(page.items.every((e) => e.actor_id === secondActor));
    for (const query of [
      "delete from public.bh_workspace_audit_events",
      "update public.bh_workspace_audit_events set actor_id=null",
      "insert into public.bh_workspace_audit_events(tenant_id,revision,previous_revision) values('00000000-0000-4000-8000-000000000001',1,0)",
      "select business_hub_private.record_workspace_change()",
    ])
      await assert.rejects(db.exec(query), /permission denied/);
    await db.query(
      "select set_config('request.jwt.claims','{\"is_anonymous\":true}',false)",
    );
    assert.equal(
      (await db.query("select * from public.bh_workspace_audit_events")).rows
        .length,
      0,
    );
    assert.ok((await rpc("list_workspace_audit")).error);
    await login(secondActor);
    await db.exec("reset role");
    await db.query(
      "update public.bh_memberships set role='viewer' where user_id=$1",
      [secondActor],
    );
    await login(secondActor);
    assert.equal(
      auditPageSchema.parse((await rpc("list_workspace_audit")).data).items
        .length,
      1,
    );
    assert.equal((await repo.save(b.revision, b.state)).error, true);
    await db.exec("reset role");
    await db.query("delete from public.bh_memberships where user_id=$1", [
      secondActor,
    ]);
    await login(secondActor);
    assert.equal(
      (await db.query("select * from public.bh_workspace_audit_events")).rows
        .length,
      0,
    );
    assert.ok((await rpc("list_workspace_audit")).error);
    await login(firstActor, "anon");
    assert.ok((await rpc("list_workspace_audit")).error);
  } finally {
    await db.close();
  }
});

test("audit API bounds paging, rejects tenant injection and reports unavailable data without exposing provider errors", async () => {
  const data = {
    items: [
      {
        revision: 2,
        previous_revision: 1,
        actor_id: firstActor,
        recorded_at: "2026-12-14T08:00:00Z",
      },
    ],
    nextBeforeRevision: null,
  };
  let reads = 0;
  const reader = {
    async read(before: number | null, pageSize: number) {
      reads++;
      assert.equal(before, 9);
      assert.equal(pageSize, 10);
      return { status: 200, data };
    },
  };
  const call = (query: string) =>
    handleAuditRead(
      new Request("http://localhost:3000/api/audit" + query),
      reader,
    );
  for (const query of [
    "?tenantId=foreign",
    "?before=0",
    "?limit=101",
    "?limit=2&limit=3",
    "?before=2.5",
    "?before=2147483648",
  ])
    assert.equal((await call(query)).status, 400);
  assert.equal(reads, 0);
  const ok = await call("?before=9&limit=10");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await ok.json(), data);
  assert.equal(
    (
      await handleAuditRead(new Request("http://localhost:3000/api/audit"), {
        async read() {
          return { status: 401, data: null };
        },
      })
    ).status,
    401,
  );
  const failed = await handleAuditRead(
    new Request("http://localhost:3000/api/audit"),
    {
      async read() {
        throw new Error("private provider detail");
      },
    },
  );
  assert.equal(failed.status, 503);
  assert.ok(!(await failed.text()).includes("private provider"));
});
