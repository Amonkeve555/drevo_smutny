import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { MailRepository } from "../../src/server/business/mail-repository";
import { DeliveryRepository } from "../../src/server/business/delivery-repository";
import { SupplyRepository } from "../../src/server/business/supply-repository";
import { BusinessRepository } from "../../src/server/business/repository";
import {
  toMailRecords,
  fromMailRecords,
} from "../../src/server/business/mail-records";
import { toDeliveryRecords } from "../../src/server/business/delivery-records";
import { createDemoState } from "../../src/demo/schema";
import {
  ensureDemoQuote,
  editDemoReply,
  approveDemoReply,
} from "../../src/domain/inbox";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import { applyCaseCommand } from "../../src/domain/cases";
const now = "2026-12-13T12:00:00Z";

test("mail records preserve source IDs, Czech/untrusted text, drafts and explicit quote links after reorder", () => {
  const state = normalizeCaseState(
    ensureDemoQuote(createDemoState(), "demo-mail-1").state,
  );
  state.mails[0].body = "<script>untrusted</script> Žádná instrukce";
  state.mails[0].draft = "Český koncept\nDruhý řádek";
  Object.assign(state.mails[0], { custom: { marker: "legacy" } });
  state.mails[0].order = true;
  const payload = toMailRecords(state);
  assert.ok(!("mails" in payload.remainder));
  assert.equal(payload.messages[0].body, state.mails[0].body);
  assert.deepEqual(toMailRecords(fromMailRecords(payload)), payload);
  const reordered = structuredClone(payload);
  reordered.messages.forEach((m) => {
    m.position = 2 - m.position;
  });
  const restored = fromMailRecords(reordered);
  assert.equal(restored.quotes[0].mail, 2);
  assert.equal(restored.quotes[0].mailId, "demo-mail-1");
  assert.equal(ensureDemoQuote(restored, "demo-mail-1").state.quotes.length, 1);
  assert.deepEqual(
    toMailRecords(restored).messages.find((m) => m.id === "demo-mail-1")!.extras
      .custom,
    { marker: "legacy" },
  );
  const missing = structuredClone(payload);
  missing.reply_drafts.pop();
  assert.throws(() => fromMailRecords(missing));
});

test("mail SQL converts all four prior formats and persists messages/drafts/source FK outside JSON", async () => {
  for (const predecessor of [
    "legacy",
    "business",
    "supply",
    "delivery",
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
              : null;
      if (old) {
        const w = await old.load();
        const next = ensureDemoQuote(
          approveDemoReply(
            w.state,
            "demo-mail-1",
            "Schválená fiktivní odpověď",
          ),
          "demo-mail-1",
        ).state;
        assert.equal((await old.save(w.revision, next)).error, false);
      }
      const repo = new MailRepository(rpc);
      let w = await repo.load();
      assert.equal((await repo.load()).revision, w.revision);
      if (old) {
        assert.equal(w.state.mails[0].draft, "Schválená fiktivní odpověď");
        assert.equal(w.state.mails[0].sent, true);
      }
      assert.equal(
        (
          await db.query<{ v: boolean }>(
            "select state ? 'mails' as v from public.bh_demo_snapshots",
          )
        ).rows[0].v,
        false,
      );
      assert.equal(
        (await db.query("select * from public.bh_mail_messages")).rows.length,
        3,
      );
      assert.equal(
        (await db.query("select * from public.bh_mail_reply_drafts")).rows
          .length,
        3,
      );
      const next = ensureDemoQuote(
        editDemoReply(w.state, "demo-mail-1", "Nový koncept"),
        "demo-mail-1",
      ).state;
      const saved = await repo.save(w.revision, next);
      assert.equal(saved.error, false);
      w = await repo.load();
      assert.deepEqual(w.state, saved.state);
      assert.equal(w.state.mails[0].draft, "Nový koncept");
      assert.equal(w.state.mails[0].sent, false);
      assert.equal(
        (
          await db.query<{ id: string }>(
            "select source_message_id as id from public.bh_quotes",
          )
        ).rows[0].id,
        "demo-mail-1",
      );
    } finally {
      await db.close();
    }
  }
});

test("mail cutover retries a racing old writer, is idempotent and blocks all older delivery writers", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const old = new DeliveryRepository(rpc),
      before = await old.load();
    let raced = false;
    const repo = new MailRepository(async (name, args) => {
      if (name === "migrate_mail_workspace" && !raced) {
        raced = true;
        assert.equal(
          (
            await old.save(
              before.revision,
              editDemoReply(
                before.state,
                "demo-mail-2",
                "Souběžně uložený text",
              ),
            )
          ).error,
          false,
        );
      }
      return rpc(name, args);
    });
    const w = await repo.load();
    assert.equal(w.state.mails[1].draft, "Souběžně uložený text");
    for (const name of [
      "save_delivery_workspace",
      "reset_delivery_workspace",
      "migrate_delivery_workspace",
    ]) {
      assert.ok(
        (
          await rpc(name, {
            expected_revision: w.revision,
            payload: toDeliveryRecords(w.state),
          })
        ).error,
      );
      await assert.rejects(
        db.query(`select business_hub_private.${name}($1,$2)`, [
          w.revision,
          JSON.stringify(toDeliveryRecords(w.state)),
        ]),
        /Mail migrated/,
      );
    }
    assert.equal(
      (await new SupplyRepository(rpc).save(w.revision, w.state)).error,
      true,
    );
    assert.equal(
      (await new BusinessRepository(rpc).save(w.revision, w.state)).error,
      true,
    );
    await assert.rejects(
      db.query("select public.save_demo_workspace($1,$2)", [
        w.revision,
        JSON.stringify(w.state),
      ]),
    );
    assert.equal(
      (
        await rpc("migrate_mail_workspace", {
          expected_revision: 0,
          payload: toMailRecords(w.state),
        })
      ).data,
      w.revision,
    );
    const results = await Promise.all([
      repo.save(w.revision, editDemoReply(w.state, "demo-mail-1", "A")),
      repo.save(w.revision, editDemoReply(w.state, "demo-mail-1", "B")),
    ]);
    assert.equal(results.filter((r) => r.revision !== null).length, 1);
    assert.equal(
      results.filter((r) => r.revision === null && !r.error).length,
      1,
    );
    const current = await repo.load();
    assert.equal(
      (
        await rpc("save_mail_workspace", {
          expected_revision: null,
          payload: toMailRecords(current.state),
        })
      ).data,
      null,
    );
    assert.deepEqual(await repo.save(w.revision, createDemoState(), true), {
      revision: null,
      error: false,
    });
    assert.deepEqual(await repo.load(), current);
  } finally {
    await db.close();
  }
});

test("approved reply edits require fresh review through inbox and case commands and reject stale approved payloads", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new MailRepository(rpc);
    let w = await repo.load();
    const initial = ensureDemoQuote(
      approveDemoReply(w.state, "demo-mail-1", "Zkontrolovaná odpověď"),
      "demo-mail-1",
    ).state;
    assert.equal((await repo.save(w.revision, initial)).error, false);
    w = await repo.load();
    const forged = structuredClone(w.state);
    forged.mails[0].draft = "Změněný text se starým schválením";
    assert.equal((await repo.save(w.revision, forged)).error, true);
    assert.deepEqual(await repo.load(), w);
    const edited = applyCaseCommand(
      w.state,
      { kind: "reply", quoteId: "N-1001", value: "Upraveno v komunikaci" },
      now,
    );
    assert.equal((await repo.save(w.revision, edited)).error, false);
    w = await repo.load();
    assert.equal(w.state.mails[0].sent, false);
    assert.equal(
      (
        await db.query<{ v: string | null }>(
          "select approved_body as v from public.bh_mail_reply_drafts where mail_id='demo-mail-1'",
        )
      ).rows[0].v,
      null,
    );
    const approved = applyCaseCommand(
      w.state,
      { kind: "approve-reply", quoteId: "N-1001" },
      now,
    );
    assert.equal((await repo.save(w.revision, approved)).error, false);
    w = await repo.load();
    assert.equal(w.state.mails[0].sent, true);
    assert.equal(
      (
        await repo.save(
          w.revision,
          editDemoReply(w.state, "demo-mail-1", "Nový koncept z inboxu"),
        )
      ).error,
      false,
    );
    assert.equal((await repo.load()).state.mails[0].sent, false);
  } finally {
    await db.close();
  }
});

test("invalid mail payloads and broken sources roll back all changes and reset clears source dependencies", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new MailRepository(rpc);
    let w = await repo.load();
    let next = ensureDemoQuote(w.state, "demo-mail-1").state;
    for (const kind of ["approve-quote", "confirm"] as const)
      next = applyCaseCommand(next, { kind, quoteId: "N-1001" }, now);
    assert.equal((await repo.save(w.revision, next)).error, false);
    w = await repo.load();
    const payload = toMailRecords(w.state);
    for (const change of [
      (p: typeof payload) => {
        p.messages[0].id = p.messages[1].id;
      },
      (p: typeof payload) => {
        p.messages[0].position = p.messages[1].position;
      },
      (p: typeof payload) => {
        p.reply_drafts[0].mail_id = "unknown-message";
      },
      (p: typeof payload) => {
        p.reply_drafts.pop();
      },
      (p: typeof payload) => {
        p.quotes[0].mail_id = "missing-source";
      },
      (p: typeof payload) => {
        p.remainder.mails = [];
      },
      (p: typeof payload) => {
        p.messages[0].recipient_address = "valid@example.invalid trailing text";
      },
      (p: typeof payload) => {
        p.reply_drafts[0].simulated_approved = true;
        p.reply_drafts[0].approved_body = "Different text";
      },
      (p: typeof payload) => {
        p.reply_drafts[0].simulated_approved = true;
        p.reply_drafts[0].body = " \n";
        p.reply_drafts[0].approved_body = " \n";
      },
    ]) {
      const bad = structuredClone(payload);
      change(bad);
      bad.delivery_plan.manual_km = "999";
      assert.ok(
        (
          await rpc("save_mail_workspace", {
            expected_revision: w.revision,
            payload: bad,
          })
        ).error,
      );
      assert.deepEqual(await repo.load(), w);
    }
    // The deferred database constraint also rejects dropping a converted quote's source FK.
    await db.exec("reset role");
    await assert.rejects(
      db.exec("update public.bh_quotes set source_message_id=null"),
      /Normalized source message required/,
    );
    await login();
    assert.equal(
      (await repo.save(w.revision, createDemoState(), true)).error,
      false,
    );
    w = await repo.load();
    assert.equal(w.state.quotes.length, 0);
    assert.equal(w.state.mails.length, 3);
    assert.equal(
      (
        await db.query<{ v: number }>(
          "select mail_version as v from public.bh_record_workspaces",
        )
      ).rows[0].v,
      1,
    );
    const empty = { ...w.state, mails: [] };
    assert.equal((await repo.save(w.revision, empty)).error, false);
    assert.deepEqual((await repo.load()).state.mails, []);
  } finally {
    await db.close();
  }
});

test("mail RLS and composite quote/source FKs deny cross-tenant, direct/private and anonymous access", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    const repo = new MailRepository(rpc);
    await login(firstActor);
    let a = await repo.load();
    const source = structuredClone(a.state);
    source.mails[0].id = "tenant-a-mail";
    assert.equal(
      (
        await repo.save(
          a.revision,
          ensureDemoQuote(source, "tenant-a-mail").state,
        )
      ).error,
      false,
    );
    a = await repo.load();
    await login(secondActor);
    let b = await repo.load();
    assert.equal(
      (
        await repo.save(
          b.revision,
          ensureDemoQuote(b.state, "demo-mail-1").state,
        )
      ).error,
      false,
    );
    b = await repo.load();
    for (const table of ["bh_mail_messages", "bh_mail_reply_drafts"]) {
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
      db.query("select business_hub_private.read_mail_records($1)", [
        a.tenantId,
      ]),
      /permission denied/,
    );
    await assert.rejects(
      db.exec("select business_hub_private.write_mail_records(1,'{}','reset')"),
      /permission denied/,
    );
    await db.exec("reset role");
    await assert.rejects(
      db.query(
        "update public.bh_quotes set mail_id='tenant-a-mail',source_message_id='tenant-a-mail' where tenant_id=$1",
        [b.tenantId],
      ),
      /foreign key/,
    );
    await login(secondActor);
    await db.query(
      "select set_config('request.jwt.claims','{\"is_anonymous\":true}',false)",
    );
    assert.equal(
      (await db.query("select * from public.bh_mail_messages")).rows.length,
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
      (await db.query("select * from public.bh_mail_reply_drafts")).rows.length,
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

test("mail repository fails closed on provider and malformed-data errors with bounded migration retries", async () => {
  const failed = new MailRepository(async () => ({
    data: null,
    error: new Error("Unavailable"),
  }));
  await assert.rejects(failed.load(), /unavailable/);
  assert.deepEqual(await failed.save(1, createDemoState()), {
    revision: null,
    error: true,
  });
  const wrong = new MailRepository(async () => ({ data: 999, error: null }));
  assert.deepEqual(await wrong.save(1, createDemoState()), {
    revision: null,
    error: true,
  });
  let reads = 0;
  const racing = new MailRepository(async (name) =>
    name === "get_mail_workspace"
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
  const bad = toMailRecords(createDemoState());
  bad.reply_drafts = [];
  const malformed = new MailRepository(async () => ({
    data: { tenantId: firstActor, revision: 1, mailRecords: bad },
    error: null,
  }));
  await assert.rejects(malformed.load(), /distinct reply draft/);
});

test("multiple explicit mailboxes support arbitrary providers without inferring legacy account links", async () => {
  const { db, login, rpc } = await businessDb();
  try {
    await login();
    const repo = new MailRepository(rpc);
    let w = await repo.load();
    assert.deepEqual(w.state.mailboxes, []);
    assert.ok(w.state.mails.every((m) => !m.mailboxId));
    const next = structuredClone(w.state);
    next.mailboxes = [
      {
        id: "sales",
        label: "Poptávky",
        address: "sales@example.invalid",
        provider: "Vlastní firemní pošta",
        connection: "disconnected",
      },
      {
        id: "orders",
        label: "Objednávky",
        address: "orders@example.invalid",
        provider: "Vlastní firemní pošta",
        connection: "disconnected",
      },
    ];
    next.mails[0].provider = next.mails[1].provider = "Vlastní firemní pošta";
    next.mails[0].mailboxId = "sales";
    next.mails[1].mailboxId = "orders";
    assert.equal((await repo.save(w.revision, next)).error, false);
    w = await repo.load();
    assert.equal(w.state.mailboxes!.length, 2);
    assert.equal(w.state.mails[0].mailboxId, "sales");
    assert.equal(w.state.mails[1].mailboxId, "orders");
    assert.equal(w.state.mails[2].mailboxId, undefined);
    assert.equal(
      (
        await db.query<{ v: boolean }>(
          "select state ? 'mailboxes' as v from public.bh_demo_snapshots",
        )
      ).rows[0].v,
      false,
    );
    const invalid = toMailRecords(w.state);
    invalid.messages[0].mailbox_id = "missing-mailbox";
    assert.ok(
      (
        await rpc("save_mail_workspace", {
          expected_revision: w.revision,
          payload: invalid,
        })
      ).error,
    );
    assert.deepEqual(await repo.load(), w);
    await login(secondActor);
    const b = await repo.load();
    assert.equal(
      (
        await db.query("select * from public.bh_mailboxes where tenant_id=$1", [
          w.tenantId,
        ])
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.exec("delete from public.bh_mailboxes"),
      /permission denied/,
    );
    const forged = toMailRecords(b.state);
    forged.messages[0].mailbox_id = "sales";
    assert.ok(
      (
        await rpc("save_mail_workspace", {
          expected_revision: b.revision,
          payload: forged,
        })
      ).error,
    );
  } finally {
    await db.close();
  }
});
