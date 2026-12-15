import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";

test("AI quota is durable per member and company, scope-checked and metadata-only", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const w = await new TeamRepository(rpc).load();
    const take = async (tenant = w.tenantId, selection = w.selectionVersion) =>
      (
        await db.query<{ r: { allowed: boolean; reason?: string } }>(
          "select public.take_ai_quota($1,$2,'chat') r",
          [tenant, selection],
        )
      ).rows[0].r;
    for (let i = 0; i < 10; i++) assert.equal((await take()).allowed, true);
    assert.deepEqual(await take(), { allowed: false, reason: "minute" });
    await assert.rejects(take(w.tenantId, w.selectionVersion + 1));
    await assert.rejects(
      db.query("select public.take_ai_quota($1,$2,'tools')", [
        w.tenantId,
        w.selectionVersion,
      ]),
    );
    // Another company's member cannot spend or read this company's quota.
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    await assert.rejects(take(w.tenantId, other.selectionVersion));
    assert.equal(
      (await db.query("select * from public.bh_ai_requests")).rows.length,
      0,
    );
    assert.equal(
      (await take(other.tenantId, other.selectionVersion)).allowed,
      true,
    );
    // Daily company cap.
    await db.exec("reset role");
    await db.query(
      "insert into public.bh_ai_requests(tenant_id,actor_id,task,requested_at) select $1,$2,'chat',clock_timestamp()-interval '2 minutes' from generate_series(1,300)",
      [other.tenantId, secondActor],
    );
    await login(secondActor);
    assert.deepEqual(await take(other.tenantId, other.selectionVersion), {
      allowed: false,
      reason: "day",
    });
    // Owners see metadata rows of their own company only; no content columns exist.
    const cols = (
      await db.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name='bh_ai_requests' order by 1",
      )
    ).rows.map((r) => r.column_name);
    assert.deepEqual(cols, [
      "actor_id",
      "id",
      "requested_at",
      "task",
      "tenant_id",
    ]);
    await login();
    assert.equal(
      (await db.query("select * from public.bh_ai_requests")).rows.length,
      10,
    );
  } finally {
    await db.close();
  }
});
