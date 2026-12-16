import { z } from "zod";
import type { DemoState } from "@/demo/schema";

/** A message read from a connected mailbox. All text is untrusted content. */
export type FetchedMail = {
  /** Stable Business Hub id derived from the mailbox and the message's own id. */
  id: string;
  fromName?: string;
  fromAddress?: string;
  subject: string;
  body: string;
  receivedAt?: string;
  attachmentCount: number;
};

export const MAIL_BODY_LIMIT = 8000;
export const MAIL_SUBJECT_LIMIT = 300;
/** Keep the company's saved data well under the 2 MB database payload cap. */
export const MAIL_STATE_BUDGET = 1_500_000;

export const connectMailboxSchema = z
  .object({
    kind: z.literal("mail-connect"),
    address: z.email().max(320),
    label: z.string().trim().max(200).optional(),
    imapHost: z.string().trim().min(4).max(253),
    username: z.string().trim().min(1).max(320),
    password: z.string().min(1).max(500),
  })
  .strict();
export const mailCommandSchema = z.discriminatedUnion("kind", [
  connectMailboxSchema,
  z
    .object({
      kind: z.literal("mail-disconnect"),
      mailboxId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    })
    .strict(),
  z.object({ kind: z.literal("mail-sync") }).strict(),
]);
export type MailCommand = z.infer<typeof mailCommandSchema>;

const clip = (value: string, limit: number) =>
  value.length > limit ? `${value.slice(0, limit - 1)}…` : value;

/** Friendly provider label from the server name; open text, never an allowlist. */
export function providerLabel(imapHost: string) {
  const host = imapHost.toLowerCase();
  if (host.endsWith("seznam.cz")) return "Seznam";
  if (host.endsWith("gmail.com")) return "Gmail";
  if (host.endsWith("centrum.cz")) return "Centrum";
  return host.replace(/^(imap|mail)\./, "");
}

/** Suggested IMAP server for common Czech/global providers (user can change it). */
export function suggestImapHost(address: string) {
  const domain = address.split("@")[1]?.toLowerCase() ?? "";
  if (["seznam.cz", "email.cz", "post.cz", "spoluzaci.cz"].includes(domain))
    return "imap.seznam.cz";
  if (["gmail.com", "googlemail.com"].includes(domain)) return "imap.gmail.com";
  if (["centrum.cz", "atlas.cz", "volny.cz"].includes(domain))
    return "imap.centrum.cz";
  if (["icloud.com", "me.com", "mac.com"].includes(domain))
    return "imap.mail.me.com";
  return domain ? `imap.${domain}` : "";
}

/** Adds the mailbox as connected, or reconnects an existing one with the same address. */
export function connectMailbox(
  state: DemoState,
  input: { address: string; label?: string; provider: string },
  newId: string,
) {
  const mailboxes = state.mailboxes ?? [];
  const existing = mailboxes.find(
    (box) => box.address.toLowerCase() === input.address.toLowerCase(),
  );
  const mailboxId = existing?.id ?? newId;
  const box = {
    id: mailboxId,
    label: input.label?.trim() || existing?.label || input.address,
    address: input.address,
    provider: input.provider,
    connection: "connected" as const,
  };
  return {
    mailboxId,
    state: {
      ...state,
      mailboxes: existing
        ? mailboxes.map((item) => (item.id === mailboxId ? box : item))
        : [...mailboxes, box],
    },
  };
}

/** Disconnecting keeps the mailbox and its downloaded messages. */
export function disconnectMailbox(state: DemoState, mailboxId: string) {
  if (!(state.mailboxes ?? []).some((box) => box.id === mailboxId))
    throw new Error("Schránka nebyla nalezena.");
  return {
    ...state,
    mailboxes: (state.mailboxes ?? []).map((box) =>
      box.id === mailboxId
        ? { ...box, connection: "disconnected" as const }
        : box,
    ),
  };
}

/**
 * Appends new messages at the end (positions of existing messages never change, because
 * older quotes may still refer to them by position). Known ids are skipped, so repeated
 * synchronization never duplicates a message.
 */
export function mergeFetchedMail(
  state: DemoState,
  mailboxId: string,
  fetched: FetchedMail[],
) {
  const box = (state.mailboxes ?? []).find((item) => item.id === mailboxId);
  if (!box) throw new Error("Schránka nebyla nalezena.");
  const known = new Set(state.mails.map((mail) => mail.id));
  let size = JSON.stringify(state).length;
  let added = 0,
    full = false;
  const mails = [...state.mails];
  const ordered = [...fetched].sort((a, b) =>
    (a.receivedAt ?? "").localeCompare(b.receivedAt ?? ""),
  );
  for (const item of ordered) {
    if (known.has(item.id)) continue;
    const from = item.fromAddress
      ? item.fromName && item.fromName !== item.fromAddress
        ? `${item.fromName} <${item.fromAddress}>`
        : item.fromAddress
      : item.fromName || "Neznámý odesílatel";
    const mail = {
      id: item.id,
      from: clip(from, 320),
      provider: box.provider,
      mailboxId: box.id,
      recipientAddress: box.address,
      subject: clip(
        item.subject.trim() || "(bez předmětu)",
        MAIL_SUBJECT_LIMIT,
      ),
      body: clip(item.body, MAIL_BODY_LIMIT),
      draft: "",
      ...(item.receivedAt ? { receivedAt: item.receivedAt } : {}),
      ...(item.attachmentCount
        ? { attachmentCount: item.attachmentCount }
        : {}),
    };
    const cost = JSON.stringify(mail).length * 2;
    if (size + cost > MAIL_STATE_BUDGET) {
      full = true;
      break;
    }
    size += cost;
    known.add(item.id);
    mails.push(mail);
    added++;
  }
  return { state: { ...state, mails }, added, full };
}
