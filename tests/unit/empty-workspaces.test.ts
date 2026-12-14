import { readFile } from "node:fs/promises";
import { applyOrderCommand } from "../../src/domain/orders";
import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { createEmptyState, demoSchema } from "../../src/demo/schema";
import { getProducts } from "../../src/demo/case-adapter";
import { supplierRows } from "../../src/domain/suppliers";
import {
  applySettingsCommand,
  settingsSnapshotHash,
} from "../../src/domain/settings";
import { teamContextSchema } from "../../src/domain/workspace-access";

test("account retains its demo home alongside multiple empty companies, with exact request retries and scoped writes/reset", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new TeamRepository(rpc);
    const demo = await repo.load();
    const id = crypto.randomUUID();
    const args = {
      expected_tenant: demo.tenantId,
      expected_selection: demo.selectionVersion,
      request_id: id,
      workspace_name: "Moje firma",
      confirmed: true,
    };
    const r = await rpc("create_empty_workspace", args);
    assert.equal(r.error, null);
    let context = teamContextSchema.parse(r.data);
    assert.equal(context.scope.tenantId, demo.tenantId);
    assert.equal(context.workspaces.length, 2);
    assert.equal(context.workspaces.find((w) => w.id === id)?.kind, "empty");
    assert.equal((await rpc("create_empty_workspace", args)).error, null);
    assert.equal(
      teamContextSchema.parse((await rpc("team_context")).data).workspaces
        .length,
      2,
    );
    assert.ok(
      (
        await rpc("create_empty_workspace", {
          ...args,
          workspace_name: "Different payload",
        })
      ).error,
    );
    assert.ok(
      (
        await rpc("create_empty_workspace", {
          ...args,
          request_id: crypto.randomUUID(),
          confirmed: false,
        })
      ).error,
    );
    assert.equal(
      (
        await rpc("create_empty_workspace", {
          ...args,
          request_id: crypto.randomUUID(),
          workspace_name: "Druhá firma",
        })
      ).error,
      null,
    );
    await rpc("switch_team", {
      expected_tenant: demo.tenantId,
      expected_selection: demo.selectionVersion,
      target_tenant: id,
    });
    let empty = await repo.load();
    assert.equal(empty.workspaceKind, "empty");
    assert.deepEqual(empty.state, createEmptyState());
    assert.equal(getProducts(empty.state).length, 0);
    assert.equal(supplierRows(empty.state).length, 0);
    const reset = await applySettingsCommand(empty.state, {
      kind: "demo-reset",
      acknowledged: true,
      expected: await settingsSnapshotHash(empty.state),
    });
    assert.deepEqual(reset, createEmptyState());
    assert.equal(
      (await repo.save(empty.revision, reset, empty, true)).error,
      false,
    );
    empty = await repo.load();
    assert.equal(
      (await repo.save(empty.revision, { ...empty.state, km: 10 }, empty))
        .error,
      false,
    );
    empty = await repo.load();
    const withOrder = applyOrderCommand(empty.state, {
      kind: "order-create",
      requestId: crypto.randomUUID(),
      fields: {
        name: "Fiktivní vlastní zakázka",
        customer: "Ukázkový odběratel",
        place: "",
      },
    });
    assert.equal(
      (await repo.save(empty.revision, withOrder, empty)).error,
      false,
    );
    assert.equal((await repo.load()).state.orders.length, 1);
    await rpc("switch_team", {
      expected_tenant: id,
      expected_selection: empty.selectionVersion,
      target_tenant: demo.tenantId,
    });
    const retained = await repo.load();
    assert.deepEqual(retained.state, demo.state);
    assert.equal(retained.workspaceKind, "demo");
    // The unique personal home survives additional owned companies, including selection re-enrollment.
    await db.exec("reset role");
    await db.query(
      "delete from public.bh_workspace_selections where user_id=$1",
      [firstActor],
    );
    await login();
    assert.equal((await repo.load()).tenantId, demo.tenantId);
    context = teamContextSchema.parse((await rpc("team_context")).data);
    assert.equal(context.workspaces.length, 3);
  } finally {
    await db.close();
  }
});

test("empty company creation cannot forge another owner, select a foreign scope, bypass RLS or restore revoked memberships", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new TeamRepository(rpc);
    await login();
    const own = await repo.load();
    const args = {
      expected_tenant: own.tenantId,
      expected_selection: own.selectionVersion,
      request_id: crypto.randomUUID(),
      workspace_name: "Čistá",
      confirmed: true,
    };
    assert.equal((await rpc("create_empty_workspace", args)).error, null);
    await login(secondActor);
    const other = await repo.load();
    assert.ok((await rpc("create_empty_workspace", args)).error);
    assert.ok(
      (
        await rpc("create_empty_workspace", {
          ...args,
          expected_tenant: other.tenantId,
          expected_selection: other.selectionVersion,
        })
      ).error,
    );
    assert.equal(
      (
        await db.query("select * from public.bh_tenants where id=$1", [
          args.request_id,
        ])
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.exec(
        "insert into public.bh_tenants(name,created_by) values('forged',auth.uid())",
      ),
      /permission denied/,
    );
    await db.exec("reset role");
    await db.query(
      "delete from public.bh_memberships where user_id=$1 and tenant_id=$2",
      [firstActor, args.request_id],
    );
    await login();
    assert.ok((await rpc("create_empty_workspace", args)).error);
    await login(firstActor, "anon");
    assert.ok((await rpc("create_empty_workspace", args)).error);
    assert.equal(
      demoSchema.safeParse({ ...createEmptyState(), products: undefined })
        .success,
      false,
    );
  } finally {
    await db.close();
  }
});

test("empty-workspace migration preserves existing personal homes, selections and records and keeps legacy first-login compatible", async () => {
  const { db, login, rpc } = await businessDb({ emptyWorkspaces: false });
  try {
    const repo = new TeamRepository(rpc);
    await login();
    const first = await repo.load();
    await login(secondActor);
    const second = await repo.load();
    await db.exec("reset role");
    await db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/20261214125800_empty_workspaces.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await login();
    assert.deepEqual((await repo.load()).state, first.state);
    assert.equal((await repo.load()).tenantId, first.tenantId);
    await login(secondActor);
    assert.deepEqual((await repo.load()).state, second.state);
    assert.equal((await repo.load()).tenantId, second.tenantId);
    const third = "00000000-0000-4000-8000-000000000003";
    await db.exec("reset role");
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'third@example.test',now())",
      [third],
    );
    await login(third);
    const legacy = await db.query<{ data: { tenantId: string } }>(
      "select public.get_demo_workspace() as data",
    );
    const again = await db.query<{ data: { tenantId: string } }>(
      "select public.get_demo_workspace() as data",
    );
    assert.equal(legacy.rows[0].data.tenantId, again.rows[0].data.tenantId);
    assert.equal((await repo.load()).tenantId, legacy.rows[0].data.tenantId);
  } finally {
    await db.close();
  }
});
