import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { businessDb, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import {
  connectMailbox,
  disconnectMailbox,
  mergeFetchedMail,
  providerLabel,
  suggestImapHost,
  MAIL_BODY_LIMIT,
} from "../../src/domain/mail-sync";
import {
  openMailSecret,
  readMailKey,
  sealMailSecret,
} from "../../src/server/mail/secret";
import {
  normalizeMailHost,
  publicAddress,
  resolvePublicMailHost,
} from "../../src/server/mail/host";
import { htmlToText, stableMailId } from "../../src/server/mail/imap";
import { handleMailCommand } from "../../src/server/mail/handler";
import { createDemoState } from "../../src/demo/schema";
import type { DemoState } from "../../src/demo/schema";

const T1 = "00000000-0000-4000-8000-0000000000a1";
const secret = (key: Buffer, tenant: string, mailbox: string) =>
  sealMailSecret(key, tenant, mailbox, "heslo-pro-aplikace");

test("mailbox passwords are sealed per company and mailbox", () => {
  const key = randomBytes(32);
  const sealed = sealMailSecret(key, T1, "m1", "tajné heslo");
  assert.match(sealed, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.ok(!sealed.includes("tajné"));
  assert.equal(openMailSecret(key, T1, "m1", sealed), "tajné heslo");
  assert.throws(() => openMailSecret(key, "t2", "m1", sealed));
  assert.throws(() => openMailSecret(key, T1, "m2", sealed));
  assert.throws(() => openMailSecret(randomBytes(32), T1, "m1", sealed));
  assert.equal(readMailKey({}), null);
  assert.equal(readMailKey({ BUSINESS_HUB_MAIL_SECRET_KEY: "short" }), null);
  assert.equal(
    readMailKey({
      BUSINESS_HUB_MAIL_SECRET_KEY: key.toString("base64"),
    })?.length,
    32,
  );
});

test("mail server names must be public DNS names", async () => {
  assert.equal(normalizeMailHost(" IMAP.Seznam.cz. "), "imap.seznam.cz");
  for (const bad of [
    "localhost",
    "127.0.0.1",
    "10.0.0.5",
    "[::1]",
    "mail.internal",
    "imap",
    "a b.cz",
    "router.local",
  ])
    assert.equal(normalizeMailHost(bad), null, bad);
  for (const ip of [
    "10.1.2.3",
    "127.0.0.1",
    "169.254.169.254",
    "172.20.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress("77.75.79.39"), true);
  assert.equal(publicAddress("2a02:598:2::1"), true);
  // A public name that resolves to an internal address (rebinding) is refused.
  await assert.rejects(
    resolvePublicMailHost("imap.example.cz", async () => [
      { address: "77.75.79.39", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]),
  );
  assert.deepEqual(
    await resolvePublicMailHost("imap.example.cz", async () => [
      { address: "77.75.79.39", family: 4 },
    ]),
    { host: "imap.example.cz", address: "77.75.79.39" },
  );
});

test("synchronized mail is appended once, clipped and keeps existing positions", () => {
  const base = createDemoState();
  const first = base.mails[0].id;
  const { state, mailboxId } = connectMailbox(
    base,
    { address: "poptavky@firma.cz", provider: providerLabel("imap.seznam.cz") },
    "mbx-1",
  );
  assert.equal(suggestImapHost("a@email.cz"), "imap.seznam.cz");
  assert.equal(suggestImapHost("a@firma.cz"), "imap.firma.cz");
  const fetched = [
    {
      id: stableMailId(mailboxId, "<b@x>", "1:2"),
      fromName: "Jana",
      fromAddress: "jana@zakaznik.cz",
      subject: "Poptávka",
      body: "x".repeat(MAIL_BODY_LIMIT + 50),
      receivedAt: "2026-12-16T09:00:00.000Z",
      attachmentCount: 1,
    },
    {
      id: stableMailId(mailboxId, "<a@x>", "1:1"),
      fromAddress: "petr@zakaznik.cz",
      subject: "",
      body: "<script>alert(1)</script>",
      receivedAt: "2026-12-15T09:00:00.000Z",
      attachmentCount: 0,
    },
  ];
  const once = mergeFetchedMail(state, mailboxId, fetched);
  assert.equal(once.added, 2);
  assert.equal(once.state.mails[0].id, first, "existing order unchanged");
  const added = once.state.mails.slice(-2);
  assert.equal(added[0].from, "petr@zakaznik.cz", "oldest first");
  assert.equal(added[0].subject, "(bez předmětu)");
  assert.equal(added[0].body, "<script>alert(1)</script>", "kept as text");
  assert.equal(added[1].from, "Jana <jana@zakaznik.cz>");
  assert.equal(added[1].body.length, MAIL_BODY_LIMIT);
  assert.equal(added[1].recipientAddress, "poptavky@firma.cz");
  assert.equal(added[1].mailboxId, mailboxId);
  assert.equal(added[1].draft, "");
  const twice = mergeFetchedMail(once.state, mailboxId, fetched);
  assert.equal(twice.added, 0);
  assert.equal(twice.state.mails.length, once.state.mails.length);
  // Reconnecting the same address reuses the mailbox.
  const again = connectMailbox(
    disconnectMailbox(once.state, mailboxId),
    { address: "Poptavky@firma.cz", provider: "Seznam" },
    "mbx-2",
  );
  assert.equal(again.mailboxId, mailboxId);
  assert.equal(again.state.mailboxes?.length, state.mailboxes?.length);
  assert.equal(
    stableMailId("m", "<a@x>", "1"),
    stableMailId("m", "<a@x>", "2"),
  );
  assert.notEqual(
    stableMailId("m", "<a@x>", "1"),
    stableMailId("n", "<a@x>", "1"),
  );
  assert.equal(
    htmlToText("<p>Dobrý den,</p><p>chci <b>20 m²</b> &amp; dopravu</p>"),
    "Dobrý den,\n chci 20 m² & dopravu",
  );
});

test("credentials are owner-managed, operator-readable, secret to viewers and other companies", async () => {
  const env = await businessDb();
  const { db, login, rpc } = env;
  const key = randomBytes(32);
  try {
    await login();
    const team = new TeamRepository(rpc);
    const w = await team.load();
    const scope = {
      tenantId: w.tenantId,
      selectionVersion: w.selectionVersion,
    };
    const q = (sql: string, args: unknown[] = []) => db.query(sql, args);
    const save = (mailbox: string, s = scope) =>
      q("select public.save_mail_credential($1,$2,$3,$4)", [
        s.tenantId,
        s.selectionVersion,
        mailbox,
        JSON.stringify({
          imapHost: "imap.seznam.cz",
          imapPort: 993,
          username: "poptavky@firma.cz",
          secret: secret(key, s.tenantId, mailbox),
        }),
      ]);
    // The mailbox must be connected in the company's records first.
    await assert.rejects(save("mbx-1"));
    const connected = connectMailbox(
      w.state as DemoState,
      { address: "poptavky@firma.cz", provider: "Seznam" },
      "mbx-1",
    );
    const saved = await team.save(w.revision, connected.state, scope);
    assert.equal(saved.error, false);
    assert.equal(saved.revision, w.revision + 1);
    await save("mbx-1");
    // Extra keys and other ports are refused.
    await assert.rejects(
      q("select public.save_mail_credential($1,$2,'mbx-1',$3)", [
        scope.tenantId,
        scope.selectionVersion,
        JSON.stringify({
          imapHost: "imap.seznam.cz",
          imapPort: 143,
          username: "u",
          secret: secret(key, scope.tenantId, "mbx-1"),
        }),
      ]),
    );
    await assert.rejects(
      q("select public.save_mail_credential($1,$2,'mbx-1',$3)", [
        scope.tenantId,
        scope.selectionVersion,
        JSON.stringify({
          imapHost: "x.cz",
          imapPort: 993,
          username: "u",
          secret: "plain",
          extra: 1,
        }),
      ]),
    );
    // Stale company selection is refused.
    await assert.rejects(
      q("select public.read_mail_credentials($1,$2)", [
        scope.tenantId,
        scope.selectionVersion + 1,
      ]),
    );
    const read = async (s = scope) =>
      (
        await db.query<{ r: { secret: string }[] }>(
          "select public.read_mail_credentials($1,$2) r",
          [s.tenantId, s.selectionVersion],
        )
      ).rows[0].r;
    const [row] = await read();
    assert.equal(
      openMailSecret(key, scope.tenantId, "mbx-1", row.secret),
      "heslo-pro-aplikace",
    );
    // No direct table access for the application role.
    await assert.rejects(
      q("select * from business_hub_private.mail_credentials"),
    );
    await q("select public.record_mail_sync($1,$2,$3)", [
      scope.tenantId,
      scope.selectionVersion,
      JSON.stringify([{ mailboxId: "mbx-1", error: "Server neodpovídá." }]),
    ]);
    const status = (
      await db.query<{ r: Record<string, unknown>[] }>(
        "select public.mail_connection_status($1,$2) r",
        [scope.tenantId, scope.selectionVersion],
      )
    ).rows[0].r;
    assert.equal(status[0].lastError, "Server neodpovídá.");
    assert.ok(!("secret" in status[0]));

    // Another company's member cannot read or overwrite these credentials.
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    await assert.rejects(
      read({ tenantId: w.tenantId, selectionVersion: other.selectionVersion }),
    );
    await assert.rejects(
      save("mbx-1", {
        tenantId: w.tenantId,
        selectionVersion: other.selectionVersion,
      }),
    );
    assert.deepEqual(
      await read({
        tenantId: other.tenantId,
        selectionVersion: other.selectionVersion,
      }),
      [],
    );

    // Operator: may read for synchronization but not connect/disconnect. Viewer: status only.
    const joinAs = async (role: "operator" | "viewer") => {
      await db.exec("reset role");
      await q(
        "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,$3) on conflict (tenant_id,user_id) do update set role=excluded.role",
        [w.tenantId, secondActor, role],
      );
      await q(
        "update public.bh_workspace_selections set tenant_id=$1,selection_version=selection_version+1 where user_id=$2",
        [w.tenantId, secondActor],
      );
      const v = (
        await db.query<{ selection_version: number }>(
          "select selection_version from public.bh_workspace_selections where user_id=$1",
          [secondActor],
        )
      ).rows[0].selection_version;
      await login(secondActor);
      return { tenantId: w.tenantId, selectionVersion: v };
    };
    const operator = await joinAs("operator");
    assert.equal((await read(operator)).length, 1);
    await assert.rejects(save("mbx-1", operator));
    await assert.rejects(
      q("select public.delete_mail_credential($1,$2,'mbx-1')", [
        operator.tenantId,
        operator.selectionVersion,
      ]),
    );
    const viewer = await joinAs("viewer");
    await assert.rejects(read(viewer));
    await q("select public.mail_connection_status($1,$2)", [
      viewer.tenantId,
      viewer.selectionVersion,
    ]);

    // A disconnected mailbox is no longer offered for synchronization; removing it deletes credentials.
    await login();
    const current = await team.load();
    const scope2 = {
      tenantId: current.tenantId,
      selectionVersion: current.selectionVersion,
    };
    const off = disconnectMailbox(current.state as DemoState, "mbx-1");
    const s2 = await team.save(current.revision, off, scope2);
    assert.equal(s2.error, false);
    assert.deepEqual(await read(scope2), []);
    const later = await team.load();
    const removed = {
      ...(later.state as DemoState),
      mailboxes: (later.state as DemoState).mailboxes?.filter(
        (b) => b.id !== "mbx-1",
      ),
    };
    assert.equal(
      (await team.save(later.revision, removed, scope2)).error,
      false,
    );
    await db.exec("reset role");
    assert.equal(
      (await db.query("select * from business_hub_private.mail_credentials"))
        .rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});

test("mail commands: owner-only connect, verified login, sealed storage, deduplicated sync", async () => {
  const key = randomBytes(32);
  let state: DemoState = createDemoState();
  let revision = 4;
  let role: "owner" | "operator" | "viewer" = "owner";
  const stored = new Map<
    string,
    { secret: string; imapHost: string; username: string }
  >();
  const recorded: unknown[] = [];
  let verifyFails = false;
  let fetchCalls = 0;
  const deps = {
    key,
    persistence: {
      read: async () => ({
        status: 200,
        data: { tenantId: T1, selectionVersion: 2, role, revision, state },
      }),
      save: async (r: number, next: DemoState) => {
        if (r !== revision) return { revision: null, error: false };
        state = next;
        revision++;
        return { revision, error: false, state };
      },
    },
    credentials: {
      save: async (
        _s: unknown,
        id: string,
        settings: { secret: string; imapHost: string; username: string },
      ) => {
        stored.set(id, settings);
      },
      read: async () =>
        [...stored].map(([mailboxId, s]) => ({
          mailboxId,
          imapPort: 993,
          ...s,
        })),
      status: async () => [],
      recordSync: async (_s: unknown, results: unknown) => {
        recorded.push(results);
      },
      remove: async (_s: unknown, id: string) => {
        stored.delete(id);
      },
    },
    reader: {
      verify: async (settings: { password: string }) => {
        assert.equal(settings.password, "app-heslo");
        if (verifyFails)
          throw Object.assign(new Error("x"), { authenticationFailed: true });
      },
      fetchRecent: async (
        settings: { password: string },
        mailboxId: string,
        known: Set<string>,
      ) => {
        fetchCalls++;
        assert.equal(
          settings.password,
          "app-heslo",
          "decrypted for the reader only",
        );
        return [
          {
            id: stableMailId(mailboxId, "<1@x>", "1"),
            fromAddress: "zakaznik@example.cz",
            subject: "Poptávka modřín",
            body: "Dobrý den",
            receivedAt: "2026-12-16T08:00:00.000Z",
            attachmentCount: 0,
          },
        ].filter((m) => !known.has(m.id));
      },
    },
  };
  const send = (command: unknown, rev = revision) =>
    handleMailCommand(
      new Request("https://app.example/api/mail", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://app.example",
          host: "app.example",
        },
        body: JSON.stringify({
          revision: rev,
          command,
          scope: { tenantId: T1, selectionVersion: 2 },
        }),
      }),
      deps,
    );
  const connect = {
    kind: "mail-connect",
    address: "poptavky@firma.cz",
    imapHost: "imap.seznam.cz",
    username: "poptavky@firma.cz",
    password: "app-heslo",
  };
  // Wrong password: nothing saved.
  verifyFails = true;
  let response = await send(connect);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Přihlášení selhalo/);
  assert.equal(stored.size, 0);
  verifyFails = false;
  // Internal server names are rejected before any connection.
  response = await send({ ...connect, imapHost: "localhost" });
  assert.equal(response.status, 400);
  // Operators cannot connect.
  role = "operator";
  assert.equal((await send(connect)).status, 400);
  role = "owner";
  response = await send(connect);
  assert.equal(response.status, 200);
  const body = await response.json();
  const mailboxId = body.mailboxId as string;
  assert.ok(!JSON.stringify(body).includes("app-heslo"));
  assert.equal(
    state.mailboxes?.find((b) => b.id === mailboxId)?.connection,
    "connected",
  );
  const sealed = stored.get(mailboxId)!;
  assert.ok(!sealed.secret.includes("app-heslo"));
  assert.equal(openMailSecret(key, T1, mailboxId, sealed.secret), "app-heslo");
  // Stale revision is refused before talking to the mail server.
  assert.equal((await send({ kind: "mail-sync" }, revision - 1)).status, 409);
  assert.equal(fetchCalls, 0);
  // Operators can synchronize; second run adds nothing.
  role = "operator";
  const count = state.mails.length;
  response = await send({ kind: "mail-sync" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).added, 1);
  assert.equal(state.mails.length, count + 1);
  response = await send({ kind: "mail-sync" });
  assert.equal((await response.json()).added, 0);
  assert.equal(state.mails.length, count + 1);
  assert.equal(recorded.length, 2);
  // Viewers cannot synchronize.
  role = "viewer";
  assert.equal((await send({ kind: "mail-sync" })).status, 403);
  // Disconnect (owner) removes the stored password but keeps messages.
  role = "owner";
  response = await send({ kind: "mail-disconnect", mailboxId });
  assert.equal(response.status, 200);
  assert.equal(stored.size, 0);
  assert.equal(state.mails.length, count + 1);
  // Without the server key nothing can be connected.
  const noKey = await handleMailCommand(
    new Request("https://app.example/api/mail", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://app.example",
        host: "app.example",
      },
      body: JSON.stringify({
        revision,
        command: connect,
        scope: { tenantId: T1, selectionVersion: 2 },
      }),
    }),
    { ...deps, key: null },
  );
  assert.equal(noKey.status, 400);
});
