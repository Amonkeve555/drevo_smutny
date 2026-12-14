import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { teamContextSchema } from "../../src/domain/workspace-access";
import { createHash } from "node:crypto";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
test("shared workspaces preserve data, scope and roles through invitations, switching and revocation", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    const a = await repo.load();
    const scope = {
      expected_tenant: a.tenantId,
      expected_selection: a.selectionVersion,
    };
    let c = teamContextSchema.parse((await rpc("team_context")).data);
    const manage = async (command: unknown) => {
      const r = await rpc("manage_team", {
        ...scope,
        expected_team_revision: c.teamRevision,
        command,
      });
      if (!r.error) c = teamContextSchema.parse(r.data);
      return r;
    };
    assert.ok(
      (
        await manage({
          kind: "remove",
          userId: firstActor,
          expectedRole: "owner",
          confirmed: true,
        })
      ).error,
    );
    assert.equal(
      (
        await manage({
          kind: "invite",
          id: crypto.randomUUID(),
          email: "member@example.test",
          role: "operator",
          tokenHash: hash("code"),
        })
      ).error,
      null,
    );
    assert.ok(!JSON.stringify(c).includes(hash("code")));
    await login(secondActor);
    const b = await repo.load();
    assert.equal(
      (await rpc("accept_team_invite", { token_hash: hash("code") })).error,
      null,
    );
    assert.equal(
      (
        await rpc("switch_team", {
          expected_tenant: b.tenantId,
          expected_selection: b.selectionVersion,
          target_tenant: a.tenantId,
        })
      ).error,
      null,
    );
    const shared = await repo.load();
    assert.equal(shared.role, "operator");
    assert.deepEqual(shared.state, a.state);
    assert.equal(
      (await repo.save(shared.revision, { ...shared.state, km: 123 }, shared))
        .error,
      false,
    );
    assert.ok(
      (
        await rpc("save_assistant_workspace", {
          expected_revision: shared.revision + 1,
          payload: {},
        })
      ).error,
    );
    assert.equal((await repo.save(b.revision, b.state, b)).error, true);
    assert.equal(
      (await repo.save(shared.revision + 1, shared.state, shared, true)).error,
      true,
    );
    await login(firstActor);
    c = teamContextSchema.parse((await rpc("team_context")).data);
    assert.equal(
      (
        await manage({
          kind: "role",
          userId: secondActor,
          expectedRole: "operator",
          role: "viewer",
          confirmed: true,
        })
      ).error,
      null,
    );
    await login(secondActor);
    const viewer = await repo.load();
    assert.equal(viewer.role, "viewer");
    assert.equal(viewer.state.km, 123);
    assert.equal(
      (await repo.save(viewer.revision, viewer.state, viewer)).error,
      true,
    );
    await login(firstActor);
    assert.equal(
      (
        await manage({
          kind: "remove",
          userId: secondActor,
          expectedRole: "viewer",
          confirmed: true,
        })
      ).error,
      null,
    );
    await login(secondActor);
    await assert.rejects(repo.load());
    assert.ok(
      (await rpc("accept_team_invite", { token_hash: hash("code") })).error,
    );
    assert.equal(
      (
        await rpc("switch_team", {
          expected_tenant: a.tenantId,
          expected_selection: viewer.selectionVersion,
          target_tenant: b.tenantId,
        })
      ).error,
      null,
    );
    assert.equal((await repo.load()).state.km, b.state.km);
  } finally {
    await db.close();
  }
});

test("invitation recipient, expiry, revocation, strict payload and team revision are enforced", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new TeamRepository(rpc);
    await login();
    const a = await repo.load();
    const args = {
      expected_tenant: a.tenantId,
      expected_selection: a.selectionVersion,
      expected_team_revision: 0,
    };
    const command = {
      kind: "invite",
      id: crypto.randomUUID(),
      email: "member@example.test",
      role: "viewer",
      tokenHash: hash("recipient"),
    };
    assert.ok(
      (
        await rpc("manage_team", {
          ...args,
          command: { ...command, role: "owner" },
        })
      ).error,
    );
    assert.ok(
      (
        await rpc("manage_team", {
          ...args,
          command: { ...command, extra: true },
        })
      ).error,
    );
    assert.equal((await rpc("manage_team", { ...args, command })).error, null);
    assert.ok(
      (await rpc("accept_team_invite", { token_hash: hash("recipient") }))
        .error,
    );
    assert.ok(
      (
        await rpc("manage_team", {
          ...args,
          command: { kind: "rename", name: "Stale" },
        })
      ).error,
    );
    assert.equal(
      (
        await rpc("manage_team", {
          ...args,
          expected_team_revision: 1,
          command,
        })
      ).error,
      null,
    );
    assert.ok(
      (
        await rpc("manage_team", {
          ...args,
          expected_team_revision: 1,
          command: { ...command, tokenHash: hash("changed") },
        })
      ).error,
    );
    assert.equal(
      (
        await rpc("manage_team", {
          ...args,
          expected_team_revision: 1,
          command: { kind: "revoke-invite", id: command.id, confirmed: true },
        })
      ).error,
      null,
    );
    await login(secondActor);
    await repo.load();
    assert.ok(
      (await rpc("accept_team_invite", { token_hash: hash("recipient") }))
        .error,
    );
    await login();
    const expired = {
      ...command,
      id: crypto.randomUUID(),
      tokenHash: hash("expired"),
    };
    assert.equal(
      (
        await rpc("manage_team", {
          ...args,
          expected_team_revision: 2,
          command: expired,
        })
      ).error,
      null,
    );
    await db.exec("reset role");
    await db.query(
      "update public.bh_team_invitations set expires_at=now()-interval '1 second' where id=$1",
      [expired.id],
    );
    await login(secondActor);
    assert.ok(
      (await rpc("accept_team_invite", { token_hash: hash("expired") })).error,
    );
    await db.exec("reset role");
    await db.query(
      "update auth.users set email_confirmed_at=null where id=$1",
      [secondActor],
    );
    await login();
    assert.equal(
      (
        await rpc("manage_team", {
          ...args,
          expected_team_revision: 3,
          command: {
            ...command,
            id: crypto.randomUUID(),
            tokenHash: hash("unverified"),
          },
        })
      ).error,
      null,
    );
    await login(secondActor);
    assert.ok(
      (await rpc("accept_team_invite", { token_hash: hash("unverified") }))
        .error,
    );
  } finally {
    await db.close();
  }
});

test("selection epoch prevents A-B-A stale saves, forged scopes and legacy bypasses; RLS denies direct mutation", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new TeamRepository(rpc);
    await login();
    const a = await repo.load();
    await login(secondActor);
    const b = await repo.load();
    assert.equal(
      (
        await db.query(
          "select * from public.bh_workspace_selections where user_id=$1",
          [firstActor],
        )
      ).rows.length,
      0,
    );
    for (const sql of [
      "select * from public.bh_team_invitations",
      "delete from public.bh_memberships",
      "update public.bh_workspace_selections set selection_version=1",
      "select business_hub_private.get_team_workspace_pre_team()",
      "select business_hub_private.write_team_workspace(null,null,0,'{}','reset')",
    ]) {
      await assert.rejects(db.exec(sql));
    }
    assert.ok(
      (
        await rpc("switch_team", {
          expected_tenant: b.tenantId,
          expected_selection: b.selectionVersion,
          target_tenant: a.tenantId,
        })
      ).error,
    );
    await db.exec("reset role");
    await db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'operator')",
      [a.tenantId, secondActor],
    );
    await login(secondActor);
    assert.equal(
      (
        await rpc("switch_team", {
          expected_tenant: b.tenantId,
          expected_selection: b.selectionVersion,
          target_tenant: a.tenantId,
        })
      ).error,
      null,
    );
    const aShared = await repo.load();
    assert.equal(
      (
        await rpc("switch_team", {
          expected_tenant: aShared.tenantId,
          expected_selection: aShared.selectionVersion,
          target_tenant: b.tenantId,
        })
      ).error,
      null,
    );
    const current = await repo.load();
    assert.ok(current.selectionVersion > b.selectionVersion);
    assert.equal(current.revision, b.revision);
    assert.equal(
      (await repo.save(b.revision, { ...b.state, km: 999 }, b)).error,
      true,
    );
    assert.equal(
      (
        await repo.save(current.revision, current.state, {
          tenantId: a.tenantId,
          selectionVersion: current.selectionVersion,
        })
      ).error,
      true,
    );
    assert.equal(
      (
        await repo.save(
          current.revision,
          { ...current.state, km: 456 },
          current,
        )
      ).error,
      false,
    );
    for (const name of [
      "get_assistant_workspace",
      "get_business_workspace",
      "get_mail_workspace",
      "get_supply_workspace",
      "get_delivery_workspace",
      "list_workspace_audit",
    ]) {
      assert.ok((await rpc(name)).error, name);
    }
    assert.ok(
      (
        await rpc("list_team_audit", {
          expected_tenant: a.tenantId,
          expected_selection: current.selectionVersion,
          before_revision: null,
          page_size: 10,
        })
      ).error,
    );
    assert.equal(
      (
        await rpc("list_team_audit", {
          expected_tenant: current.tenantId,
          expected_selection: current.selectionVersion,
          before_revision: null,
          page_size: 10,
        })
      ).error,
      null,
    );
    await login(firstActor, "anon");
    assert.ok((await rpc("get_team_workspace")).error);
    assert.ok((await rpc("team_context")).error);
  } finally {
    await db.close();
  }
});

test("co-owner changes keep one owner, management cannot be delegated to operators, and accepted invitations never promote existing members", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    const a = await repo.load();
    let c = teamContextSchema.parse((await rpc("team_context")).data);
    const manage = async (command: unknown) => {
      const r = await rpc("manage_team", {
        expected_tenant: a.tenantId,
        expected_selection: a.selectionVersion,
        expected_team_revision: c.teamRevision,
        command,
      });
      if (!r.error) c = teamContextSchema.parse(r.data);
      return r;
    };
    const invitation = {
      kind: "invite",
      id: crypto.randomUUID(),
      email: "member@example.test",
      role: "viewer",
      tokenHash: hash("existing"),
    };
    assert.equal((await manage(invitation)).error, null);
    await db.exec("reset role");
    await db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,'operator')",
      [a.tenantId, secondActor],
    );
    await login(secondActor);
    const own = await repo.load();
    assert.equal(
      (await rpc("accept_team_invite", { token_hash: hash("existing") })).error,
      null,
    );
    const afterAccept = await rpc("accept_team_invite", {
      token_hash: hash("existing"),
    });
    assert.equal(afterAccept.error, null);
    await rpc("switch_team", {
      expected_tenant: own.tenantId,
      expected_selection: own.selectionVersion,
      target_tenant: a.tenantId,
    });
    const shared = await repo.load();
    assert.equal(shared.role, "operator");
    assert.ok(
      (
        await rpc("manage_team", {
          expected_tenant: a.tenantId,
          expected_selection: shared.selectionVersion,
          expected_team_revision: 2,
          command: { kind: "rename", name: "Denied" },
        })
      ).error,
    );
    await login();
    c = teamContextSchema.parse((await rpc("team_context")).data);
    assert.equal(c.teamRevision, 2);
    assert.equal(
      (
        await manage({
          kind: "role",
          userId: secondActor,
          expectedRole: "operator",
          role: "owner",
          confirmed: true,
        })
      ).error,
      null,
    );
    assert.equal(
      (
        await manage({
          kind: "role",
          userId: firstActor,
          expectedRole: "owner",
          role: "operator",
          confirmed: true,
        })
      ).error,
      null,
    );
    assert.equal(c.role, "operator");
    assert.equal(c.members.length, 0);
    await login(secondActor);
    const ctx = teamContextSchema.parse((await rpc("team_context")).data);
    assert.equal(ctx.members.filter((m) => m.role === "owner").length, 1);
    assert.ok(
      (
        await rpc("manage_team", {
          expected_tenant: a.tenantId,
          expected_selection: shared.selectionVersion,
          expected_team_revision: ctx.teamRevision,
          command: {
            kind: "remove",
            userId: secondActor,
            expectedRole: "owner",
            confirmed: true,
          },
        })
      ).error,
    );
  } finally {
    await db.close();
  }
});

test("business command boundary rejects missing/foreign/stale selection before apply, passes reviewed scope to final save and denies viewers", async () => {
  const { handleDemoCommand } =
    await import("../../src/server/demo/command-handler");
  const { z } = await import("zod");
  const { createDemoState } = await import("../../src/demo/schema");
  const state = createDemoState(),
    scope = { tenantId: firstActor, selectionVersion: 3 };
  let applies = 0,
    saves = 0;
  let role: "owner" | "viewer" = "owner";
  const persistence = {
    async read() {
      return { status: 200, data: { ...scope, revision: 7, role, state } };
    },
    async save(revision: number, next: typeof state, received?: typeof scope) {
      saves++;
      assert.deepEqual(received, scope);
      assert.equal(next, state);
      return { revision: revision + 1, error: false, state: next };
    },
  };
  const call = (value: unknown) =>
    handleDemoCommand(
      new Request("http://localhost:3000/api/cases", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify(value),
      }),
      persistence,
      z.object({ kind: z.literal("test") }).strict(),
      (s) => {
        applies++;
        return s;
      },
    );
  for (const invalid of [
    undefined,
    { ...scope, tenantId: secondActor },
    { ...scope, selectionVersion: 1 },
  ])
    assert.equal(
      (await call({ revision: 7, command: { kind: "test" }, scope: invalid }))
        .status,
      409,
    );
  assert.equal(applies, 0);
  assert.equal(saves, 0);
  assert.equal(
    (await call({ revision: 7, command: { kind: "test" }, scope })).status,
    200,
  );
  assert.equal(saves, 1);
  role = "viewer";
  assert.equal(
    (await call({ revision: 7, command: { kind: "test" }, scope })).status,
    403,
  );
  assert.equal(saves, 1);
});
