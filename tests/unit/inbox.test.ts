import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createDemoState,
  demoSchema,
  readDemoSnapshot,
} from "../../src/demo/schema";
import {
  approveDemoReply,
  editDemoReply,
  ensureDemoQuote,
  filterMails,
} from "../../src/domain/inbox";
import { dashboardSummary, quoteNet } from "../../src/domain/dashboard";
test("provider filtering and persisted mail IDs are independent of selection indexes", () => {
  const state = createDemoState();
  assert.equal(filterMails(state, "Outlook")[0].id, "demo-mail-2");
  const legacy = JSON.parse(JSON.stringify(state));
  for (const mail of legacy.mails) delete mail.id;
  assert.deepEqual(
    readDemoSnapshot(JSON.stringify(legacy)).state.mails.map((mail) => mail.id),
    state.mails.map((mail) => mail.id),
  );
  assert.throws(() =>
    demoSchema.parse({ ...state, mails: [state.mails[0], state.mails[0]] }),
  );
});
test("approval is explicit, local and invalidated by an edited payload", () => {
  const state = createDemoState();
  const approved = approveDemoReply(state, "demo-mail-1", "Fiktivní odpověď.");
  assert.equal(dashboardSummary(approved).pending, 2);
  assert.equal(approved.mails[0].draft, "Fiktivní odpověď.");
  assert.equal(
    editDemoReply(approved, "demo-mail-1", "Fiktivní odpověď.").mails[0].sent,
    true,
  );
  assert.equal(
    dashboardSummary(editDemoReply(approved, "demo-mail-1", "Jiný text."))
      .pending,
    3,
  );
  assert.equal(state.mails[0].sent, undefined);
  assert.throws(() => approveDemoReply(state, "demo-mail-1", "  "));
  assert.throws(() => editDemoReply(state, "unknown", "text"));
});
test("email-to-quote handoff reuses the explicit relationship and original fixture arithmetic", () => {
  const state = createDemoState();
  const result = ensureDemoQuote(state, "demo-mail-1");
  assert.equal(result.quoteIndex, 0);
  assert.equal(result.state.quotes[0].mail, 0);
  assert.equal(quoteNet(result.state.quotes[0]), "21120");
  assert.equal(
    ensureDemoQuote(result.state, "demo-mail-1").state.quotes.length,
    1,
  );
  const reordered = {
    ...state,
    mails: [state.mails[1], state.mails[0], state.mails[2]],
  };
  const quote = ensureDemoQuote(reordered, "demo-mail-1").state.quotes[0];
  assert.equal(quote.mail, 1);
  assert.equal(quote.place, "Brno");
  assert.equal(quoteNet(quote), "21120");
});
test("new quote IDs do not collide after gaps, and an empty demo inbox is valid", () => {
  const first = ensureDemoQuote(createDemoState(), "demo-mail-1").state;
  const state = { ...first, quotes: [{ ...first.quotes[0], id: "N-1002" }] };
  assert.equal(
    ensureDemoQuote(state, "demo-mail-2").state.quotes[1].id,
    "N-1001",
  );
  assert.equal(
    demoSchema.parse({ ...createDemoState(), mails: [] }).mails.length,
    0,
  );
});

test("recipient filters use explicit delivery addresses and mailbox IDs, independent of provider labels", async () => {
  const { mailRecipient, filterRecipientMails, inboxRecipients } =
    await import("../../src/domain/inbox");
  const state = createDemoState();
  state.mails[0].recipientAddress = "alias@example.invalid";
  state.mails[1].provider = "Custom provider";
  assert.equal(mailRecipient(state, state.mails[0]), "alias@example.invalid");
  assert.equal(
    filterRecipientMails(state, "alias@example.invalid")[0].id,
    state.mails[0].id,
  );
  assert.ok(inboxRecipients(state).includes("alias@example.invalid"));
  delete state.mails[1].recipientAddress;
  assert.equal(
    mailRecipient(state, state.mails[1]),
    "objednavky@example.invalid",
  );
  delete state.mails[2].recipientAddress;
  delete state.mails[2].mailboxId;
  assert.equal(
    filterRecipientMails(state, undefined, true)[0].id,
    state.mails[2].id,
  );
  assert.equal(
    filterRecipientMails(state, "missing@example.invalid").length,
    0,
  );
});
