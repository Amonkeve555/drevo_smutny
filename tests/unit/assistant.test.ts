import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoState, demoSchema } from "../../src/demo/schema";
import { applyAssistantCommand } from "../../src/domain/assistant";
import { handleAssistantCommand } from "../../src/server/assistant/handler";
import type { DemoCommandPersistence } from "../../src/server/demo/command-handler";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { AssistantRepository } from "../../src/server/business/assistant-repository";
import { MailRepository } from "../../src/server/business/mail-repository";
import { DeliveryRepository } from "../../src/server/business/delivery-repository";
import { SupplyRepository } from "../../src/server/business/supply-repository";
import { BusinessRepository } from "../../src/server/business/repository";
import {
  toAssistantRecords,
  fromAssistantRecords,
} from "../../src/server/business/assistant-records";
import { toMailRecords } from "../../src/server/business/mail-records";

const ask = (requestId = "question-1", question = "Kdo čeká na odpověď?") => ({
  kind: "assistant-ask" as const,
  requestId,
  question,
});
test("assistant commands use current data, bind request IDs, clear only reviewed turns and preserve legacy metadata", () => {
  const source = createDemoState();
  source.chat = [
    { q: "<script>legacy</script>", a: "Česká odpověď\nDruhý řádek", tab: 1 },
    {
      id: "demo-turn-1",
      q: "API",
      a: "Fixture response",
      tab: 0,
      source: "api",
      custom: { legacy: true },
    },
  ];
  const normalized = demoSchema.parse(source);
  assert.deepEqual(
    normalized.chat.map((t) => t.id),
    ["demo-turn-2", "demo-turn-1"],
  );
  const payload = toAssistantRecords(source);
  assert.ok(!("chat" in payload.remainder));
  assert.deepEqual(toAssistantRecords(fromAssistantRecords(payload)), payload);
  assert.equal(payload.turns[1].source, "api");
  const next = applyAssistantCommand(normalized, ask());
  assert.equal(next.chat.length, 3);
  assert.match(next.chat[2].a, /Petr Novák/);
  assert.deepEqual(applyAssistantCommand(next, ask()), next);
  assert.throws(
    () => applyAssistantCommand(next, ask("question-1", "Jiná zpráva")),
    /jiné/,
  );
  assert.throws(
    () =>
      applyAssistantCommand(next, {
        kind: "assistant-clear",
        expectedTurnIds: normalized.chat.map((t) => t.id!),
      }),
    /změnila/,
  );
  assert.equal(
    applyAssistantCommand(next, {
      kind: "assistant-clear",
      expectedTurnIds: next.chat.map((t) => t.id!),
    }).chat.length,
    0,
  );
  assert.throws(() =>
    demoSchema.parse({ ...next, chat: [next.chat[0], next.chat[0]] }),
  );
});

test("assistant API denies anonymous, foreign-origin, forged answers/tenants, stale writes and final CAS conflicts", async () => {
  let state = createDemoState(),
    revision = 3,
    writes = 0,
    authenticated = true,
    race = false;
  const persistence: DemoCommandPersistence = {
    async read() {
      return {
        status: authenticated ? 200 : 401,
        data: authenticated ? { tenantId: firstActor, revision, state } : null,
      };
    },
    async save(expected, next) {
      writes++;
      if (race || expected !== revision)
        return { revision: null, error: false };
      state = next;
      return { revision: ++revision, error: false };
    },
  };
  const send = (body: unknown, origin = "http://localhost:3000") =>
    handleAssistantCommand(
      new Request("http://localhost:3000/api/assistant", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      persistence,
    );
  assert.equal(
    (await send({ revision, command: ask() }, "https://evil.invalid")).status,
    403,
  );
  authenticated = false;
  assert.equal((await send({ revision, command: ask() })).status, 401);
  authenticated = true;
  for (const command of [
    { ...ask(), answer: "Forged answer" },
    { ...ask(), tenantId: secondActor },
    { ...ask(), question: "" },
  ])
    assert.equal((await send({ revision, command })).status, 400);
  assert.equal(
    (await send({ revision, command: ask(), tenantId: secondActor })).status,
    400,
  );
  assert.equal((await send({ revision: 2, command: ask() })).status, 409);
  assert.equal(writes, 0);
  race = true;
  assert.equal((await send({ revision, command: ask() })).status, 409);
  assert.equal(state.chat.length, 0);
  race = false;
  assert.equal((await send({ revision, command: ask() })).status, 200);
  assert.equal(state.chat.length, 1);
  assert.equal((await send({ revision, command: ask() })).status, 200);
  assert.equal(state.chat.length, 1);
});

test("assistant SQL converts all five prior formats and stores ordered turns outside residual JSON", async () => {
  for (const predecessor of [
    "legacy",
    "business",
    "supply",
    "delivery",
    "mail",
  ] as const) {
    const { db, login, rpc } = await businessDb();
    try {
      await login();
      const old =
        predecessor === "business"
          ? new BusinessRepository(rpc)
          : predecessor === "supply"
            ? new SupplyRepository(rpc)
            : predecessor === "delivery"
              ? new DeliveryRepository(rpc)
              : predecessor === "mail"
                ? new MailRepository(rpc)
                : null;
      if (old) {
        const before = await old.load();
        assert.equal(
          (
            await old.save(
              before.revision,
              applyAssistantCommand(before.state, ask()),
            )
          ).error,
          false,
        );
      }
      const repo = new AssistantRepository(rpc);
      let w = await repo.load();
      assert.equal((await repo.load()).revision, w.revision);
      if (old) assert.equal(w.state.chat[0].id, "question-1");
      assert.equal(
        (
          await repo.save(
            w.revision,
            applyAssistantCommand(
              w.state,
              ask("question-2", "Jaké jsou rozvozy?"),
            ),
          )
        ).error,
        false,
      );
      w = await repo.load();
      assert.match(w.state.chat.at(-1)!.a, /Plánované zastávky/);
      const rows = await db.query<{ v: boolean }>(
        "select state ? 'chat' as v from public.bh_demo_snapshots",
      );
      assert.equal(rows.rows[0].v, false);
      assert.equal(
        (await db.query("select * from public.bh_assistant_turns")).rows.length,
        w.state.chat.length,
      );
    } finally {
      await db.close();
    }
  }
});

test("assistant cutover reconciles racing mail saves and blocks public/private older writers and stale resets", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const old = new MailRepository(rpc),
      before = await old.load();
    let raced = false;
    const repo = new AssistantRepository(async (name, args) => {
      if (name === "migrate_assistant_workspace" && !raced) {
        raced = true;
        assert.equal(
          (
            await old.save(
              before.revision,
              applyAssistantCommand(before.state, ask("racing-turn")),
            )
          ).error,
          false,
        );
      }
      return rpc(name, args);
    });
    const w = await repo.load();
    assert.equal(w.state.chat[0].id, "racing-turn");
    for (const name of [
      "save_mail_workspace",
      "migrate_mail_workspace",
      "reset_mail_workspace",
    ]) {
      assert.ok(
        (
          await rpc(name, {
            expected_revision: w.revision,
            payload: toMailRecords(w.state),
          })
        ).error,
      );
      await assert.rejects(
        db.query(`select business_hub_private.${name}($1,$2)`, [
          w.revision,
          JSON.stringify(toMailRecords(w.state)),
        ]),
        /Assistant migrated/,
      );
    }
    for (const older of [
      new DeliveryRepository(rpc),
      new SupplyRepository(rpc),
      new BusinessRepository(rpc),
    ])
      assert.equal((await older.save(w.revision, w.state)).error, true);
    await assert.rejects(
      db.query("select public.save_demo_workspace($1,$2)", [
        w.revision,
        JSON.stringify(w.state),
      ]),
    );
    const results = await Promise.all([
      repo.save(w.revision, applyAssistantCommand(w.state, ask("a"))),
      repo.save(w.revision, applyAssistantCommand(w.state, ask("b"))),
    ]);
    assert.equal(results.filter((r) => r.revision !== null).length, 1);
    assert.equal(
      results.filter((r) => r.revision === null && !r.error).length,
      1,
    );
    const current = await repo.load();
    assert.deepEqual(await repo.save(w.revision, createDemoState(), true), {
      revision: null,
      error: false,
    });
    assert.deepEqual(await repo.load(), current);
    assert.equal(
      (
        await rpc("save_assistant_workspace", {
          expected_revision: null,
          payload: toAssistantRecords(current.state),
        })
      ).data,
      null,
    );
  } finally {
    await db.close();
  }
});

test("assistant malformed turns roll back atomically; clear and full reset retain tenant conversion", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new AssistantRepository(rpc);
    let w = await repo.load();
    let next = applyAssistantCommand(w.state, ask("first"));
    next = applyAssistantCommand(next, ask("second"));
    assert.equal((await repo.save(w.revision, next)).error, false);
    w = await repo.load();
    const payload = toAssistantRecords(w.state);
    for (const change of [
      (p: typeof payload) => {
        p.turns[0].id = p.turns[1].id;
      },
      (p: typeof payload) => {
        p.turns[0].position = 9;
      },
      (p: typeof payload) => {
        p.turns[0].target_tab = 12;
      },
      (p: typeof payload) => {
        p.remainder.chat = [];
      },
      (p: typeof payload) => {
        p.turns[0].extras.q = "override";
      },
    ]) {
      const bad = structuredClone(payload);
      change(bad);
      bad.delivery_plan.manual_km = "999";
      assert.ok(
        (
          await rpc("save_assistant_workspace", {
            expected_revision: w.revision,
            payload: bad,
          })
        ).error,
      );
      assert.deepEqual(await repo.load(), w);
    }
    assert.equal(
      (
        await repo.save(
          w.revision,
          applyAssistantCommand(w.state, {
            kind: "assistant-clear",
            expectedTurnIds: w.state.chat.map((t) => t.id!),
          }),
        )
      ).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.chat.length, 0);
    assert.equal(
      (await repo.save(w.revision, createDemoState(), true)).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.chat.length, 0);
    assert.equal(
      (
        await db.query<{ v: number }>(
          "select assistant_version as v from public.bh_record_workspaces",
        )
      ).rows[0].v,
      1,
    );
  } finally {
    await db.close();
  }
});

test("assistant RLS and composite conversation FKs deny cross-tenant/direct/private/anonymous/viewer/revoked access", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new AssistantRepository(rpc);
    await login(firstActor);
    let a = await repo.load();
    assert.equal(
      (await repo.save(a.revision, applyAssistantCommand(a.state, ask())))
        .error,
      false,
    );
    a = await repo.load();
    await login(secondActor);
    const b = await repo.load();
    for (const table of ["bh_assistant_conversations", "bh_assistant_turns"]) {
      assert.equal(
        (
          await db.query(`select * from public.${table} where tenant_id=$1`, [
            a.tenantId,
          ])
        ).rows.length,
        0,
      );
      await assert.rejects(
        db.exec(`delete from public.${table}`),
        /permission denied/,
      );
    }
    await assert.rejects(
      db.query("select business_hub_private.read_assistant_records($1)", [
        a.tenantId,
      ]),
      /permission denied/,
    );
    await assert.rejects(
      db.exec(
        "select business_hub_private.write_assistant_records(1,'{}','reset')",
      ),
      /permission denied/,
    );
    await db.exec("reset role");
    await db.query(
      "delete from public.bh_assistant_conversations where tenant_id=$1",
      [b.tenantId],
    );
    await assert.rejects(
      db.query(
        "insert into public.bh_assistant_turns(tenant_id,conversation_id,id,position,question,answer,target_tab,extras) values($1,'default','forged',0,'q','a',0,'{}')",
        [b.tenantId],
      ),
      /foreign key/,
    );
    await db.query(
      "insert into public.bh_assistant_conversations(tenant_id,id) values($1,'default')",
      [b.tenantId],
    );
    await login(secondActor);
    await db.query(
      "select set_config('request.jwt.claims','{\"is_anonymous\":true}',false)",
    );
    assert.equal(
      (await db.query("select * from public.bh_assistant_turns")).rows.length,
      0,
    );
    await assert.rejects(repo.load());
    await login(secondActor);
    await db.exec("reset role");
    await db.query(
      "update public.bh_memberships set role='viewer' where user_id=$1",
      [secondActor],
    );
    await login(secondActor);
    assert.equal((await repo.load()).tenantId, b.tenantId);
    assert.equal((await repo.save(b.revision, b.state)).error, true);
    await db.exec("reset role");
    await db.query("delete from public.bh_memberships where user_id=$1", [
      secondActor,
    ]);
    await login(secondActor);
    assert.equal(
      (await db.query("select * from public.bh_assistant_turns")).rows.length,
      0,
    );
    await assert.rejects(repo.load());
    assert.equal((await repo.save(b.revision, b.state)).error, true);
    await login(firstActor, "anon");
    await assert.rejects(repo.load());
  } finally {
    await db.close();
  }
});

test("assistant repository fails closed on provider errors, malformed turns and bounded migration retries", async () => {
  const failed = new AssistantRepository(async () => ({
    data: null,
    error: new Error("Unavailable"),
  }));
  await assert.rejects(failed.load(), /unavailable/);
  assert.deepEqual(await failed.save(1, createDemoState()), {
    revision: null,
    error: true,
  });
  let reads = 0;
  const racing = new AssistantRepository(async (name) =>
    name === "get_assistant_workspace"
      ? {
          data: {
            tenantId: firstActor,
            revision: ++reads,
            legacyState: createDemoState(),
          },
          error: null,
        }
      : { data: null, error: null },
  );
  await assert.rejects(racing.load(), /changed during migration/);
  assert.equal(reads, 3);
  const bad = toAssistantRecords(
    applyAssistantCommand(createDemoState(), ask()),
  );
  bad.turns[0].position = 9;
  const invalid = new AssistantRepository(async () => ({
    data: { tenantId: firstActor, revision: 1, assistantRecords: bad },
    error: null,
  }));
  await assert.rejects(invalid.load(), /sequence/);
});
