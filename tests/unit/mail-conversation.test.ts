import assert from "node:assert/strict";
import test from "node:test";
import { createDemoState } from "../../src/demo/schema";
import {
  connectMailbox,
  deleteConversation,
  deleteManyMails,
  deletedMailIds,
  deletedThreads,
  mergeFetchedMail,
} from "../../src/domain/mail-sync";
import { stableMailId } from "../../src/server/mail/imap";

const checkIn = (mailboxId: string, day: number) => ({
  id: stableMailId(mailboxId, `<c${day}@x>`, `1:${day}`),
  fromName: "Robot",
  fromAddress: "robot@example.cz",
  subject: "Check-in",
  body: `Den ${day}`,
  receivedAt: `2026-12-${String(day).padStart(2, "0")}T06:39:00.000Z`,
  attachmentCount: 0,
});

test("deleting a conversation removes every message and keeps older ones from coming back", () => {
  const { state: connected, mailboxId } = connectMailbox(
    createDemoState(),
    { address: "a@firma.cz", provider: "Gmail" },
    "mbx-1",
  );
  const loaded = mergeFetchedMail(connected, mailboxId, [
    checkIn(mailboxId, 14),
    checkIn(mailboxId, 16),
    { ...checkIn(mailboxId, 15), subject: "Jiné téma" },
  ]).state;
  const target = loaded.mails.find((m) => m.body === "Den 16")!;
  const { state, deleted } = deleteConversation(loaded, target.id);
  assert.equal(deleted.length, 2);
  assert.deepEqual(
    state.mails.filter((m) => m.mailboxId === mailboxId).map((m) => m.body),
    ["Den 15"],
  );
  assert.equal(deletedThreads(state).length, 1);
  assert.equal(deletedThreads(state)[0].until, "2026-12-16T06:39:00.000Z");
  // A later sync brings an older message of the same conversation and a new one.
  const later = mergeFetchedMail(state, mailboxId, [
    checkIn(mailboxId, 10),
    checkIn(mailboxId, 17),
  ]);
  assert.equal(later.added, 1);
  assert.equal(later.skipped, 1);
  assert.deepEqual(
    later.state.mails
      .filter((m) => m.subject === "Check-in")
      .map((m) => m.body),
    ["Den 17"],
  );
  // The skipped one is remembered, so it is not downloaded again.
  assert.ok(deletedMailIds(later.state).includes(checkIn(mailboxId, 10).id));
});

test("bulk delete removes the chosen messages only", () => {
  const { state: connected, mailboxId } = connectMailbox(
    createDemoState(),
    { address: "a@firma.cz", provider: "Gmail" },
    "mbx-1",
  );
  const loaded = mergeFetchedMail(connected, mailboxId, [
    checkIn(mailboxId, 14),
    checkIn(mailboxId, 15),
    checkIn(mailboxId, 16),
  ]).state;
  const ids = [checkIn(mailboxId, 14).id, checkIn(mailboxId, 16).id];
  const { state, deleted } = deleteManyMails(loaded, ids);
  assert.equal(deleted.length, 2);
  assert.deepEqual(
    state.mails.filter((m) => m.mailboxId === mailboxId).map((m) => m.body),
    ["Den 15"],
  );
  for (const id of ids) assert.ok(deletedMailIds(state).includes(id));
  assert.throws(() => deleteManyMails(state, ids), /nebyly nalezeny/);
});
