import fixtures from "@/demo/fixtures.json";
import type { DemoState } from "@/demo/schema";
export const providers = ["Vše", "Gmail", "Seznam", "Outlook"] as const;
export type InboxProvider = (typeof providers)[number];
export const inboxHref = (mailId?: string) =>
  "/inbox" + (mailId ? `?mail=${encodeURIComponent(mailId)}` : "");
export function filterMails(state: DemoState, provider: InboxProvider) {
  return state.mails.filter(
    (mail) => provider === "Vše" || mail.provider === provider,
  );
}
function mailIndex(state: DemoState, id: string) {
  const index = state.mails.findIndex((mail) => mail.id === id);
  if (index < 0)
    throw new Error("Zpráva už není dostupná. Obnovte seznam e-mailů.");
  return index;
}
export function editDemoReply(
  state: DemoState,
  id: string,
  draft: string,
): DemoState {
  const index = mailIndex(state, id);
  return {
    ...state,
    mails: state.mails.map((mail, i) =>
      i === index
        ? { ...mail, draft, sent: mail.draft === draft ? mail.sent : false }
        : mail,
    ),
  };
}
export function approveDemoReply(
  state: DemoState,
  id: string,
  draft: string,
): DemoState {
  if (!draft.trim()) throw new Error("Před schválením napište odpověď.");
  const next = editDemoReply(state, id, draft);
  return {
    ...next,
    mails: next.mails.map((mail) =>
      mail.id === id ? { ...mail, sent: true } : mail,
    ),
  };
}
export function ensureDemoQuote(state: DemoState, id: string) {
  const index = mailIndex(state, id),
    existing = state.quotes.findIndex((quote) =>
      quote.mailId ? quote.mailId === id : quote.mail === index,
    );
  if (existing >= 0) return { state, quoteIndex: existing };
  const mail = state.mails[index];
  const preset =
    id === "demo-mail-1"
      ? [
          [0, 22],
          [4, 2],
          [5, 42],
        ]
      : id === "demo-mail-2"
        ? [[1, 20]]
        : [[5, 10]];
  const used = new Set(state.quotes.map((quote) => quote.id));
  let sequence = 1001;
  while (used.has(`N-${sequence}`)) sequence++;
  const quote = {
    id: `N-${sequence}`,
    mail: index,
    customer: mail.from,
    subject: mail.subject,
    place: id === "demo-mail-1" ? "Brno" : "",
    state: "Koncept" as const,
    lines: preset.map(([pid, qty]) => ({
      pid,
      qty,
      price: fixtures.catalog[pid].price,
      cost: fixtures.catalog[pid].cost,
    })),
  };
  // Positional quote.mail is confined to this prototype compatibility boundary.
  return {
    state: { ...state, quotes: [...state.quotes, quote] },
    quoteIndex: state.quotes.length,
  };
}
