import assert from "node:assert/strict";
import test from "node:test";
import { createDemoState } from "../../src/demo/schema";
import {
  mailThread,
  normalizeSubject,
  splitQuoted,
  threadSizes,
} from "../../src/domain/mail-thread";

test("subjects lose reply and forward prefixes", () => {
  assert.equal(
    normalizeSubject("Re: RE: Odp: Fwd:  Poptávka  prken"),
    "poptávka prken",
  );
  assert.equal(normalizeSubject("Re[2]: Dotaz"), "dotaz");
  assert.equal(normalizeSubject("Reklamace"), "reklamace");
});

test("a conversation groups by mailbox, counterpart and subject, oldest first", () => {
  const base = createDemoState();
  const mail = (
    id: string,
    from: string,
    subject: string,
    receivedAt: string,
  ) => ({
    ...base.mails[0],
    id,
    from,
    subject,
    mailboxId: "mbx-1",
    draft: "",
    receivedAt,
  });
  const state = {
    ...base,
    mails: [
      ...base.mails,
      mail(
        "imap-2",
        "Jana <jana@z.cz>",
        "Re: Poptávka",
        "2026-12-16T10:00:00Z",
      ),
      mail("imap-1", "Jana <jana@z.cz>", "Poptávka", "2026-12-15T10:00:00Z"),
      mail("imap-3", "Petr <petr@z.cz>", "Poptávka", "2026-12-16T11:00:00Z"),
    ],
  };
  assert.deepEqual(
    mailThread(state, "imap-2").map((m) => m.id),
    ["imap-1", "imap-2"],
  );
  assert.deepEqual(
    mailThread(state, "imap-3").map((m) => m.id),
    ["imap-3"],
  );
  const size = threadSizes(state);
  assert.equal(size(state.mails.at(-1)!), 1);
  assert.equal(size(state.mails.at(-2)!), 2);
});

test("quoted history is split from the new text", () => {
  assert.deepEqual(
    splitQuoted(
      "Díky, beru.\n\nDne 15. 12. 2026 v 10:00 Jana napsal(a):\n> Posílám nabídku",
    ),
    {
      text: "Díky, beru.",
      quoted: "Dne 15. 12. 2026 v 10:00 Jana napsal(a):\n> Posílám nabídku",
    },
  );
  assert.deepEqual(
    splitQuoted("Hi\nOn Mon, Dec 15, 2026 at 10:00 Jana <j@z.cz> wrote:\n> x"),
    {
      text: "Hi",
      quoted: "On Mon, Dec 15, 2026 at 10:00 Jana <j@z.cz> wrote:\n> x",
    },
  );
  assert.deepEqual(splitQuoted("Jen text"), { text: "Jen text", quoted: "" });
  assert.deepEqual(splitQuoted("> celé citace"), {
    text: "> celé citace",
    quoted: "",
  });
});
