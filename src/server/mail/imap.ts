import { createHash } from "node:crypto";
import { ImapFlow } from "imapflow";
import PostalMime from "postal-mime";
import type { FetchedMail } from "@/domain/mail-sync";
import {
  MailSetupError,
  resolvePublicMailHost,
  type MailHostResolver,
} from "./host";

export type ImapSettings = {
  imapHost: string;
  username: string;
  password: string;
};
/**
 * Mailbox access. Synchronization is read-only; the only change ever made on the server is
 * moving one message to Trash after a person confirmed deleting it.
 */
export interface MailReader {
  verify(settings: ImapSettings): Promise<void>;
  fetchRecent(
    settings: ImapSettings,
    mailboxId: string,
    known: Set<string>,
  ): Promise<FetchedMail[]>;
  /** Moves the message with this Business Hub id from INBOX to the Trash folder. */
  moveToTrash(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
  ): Promise<"moved" | "missing" | "no-trash">;
  /** Best-effort copy of a sent reply into the Sent folder. */
  appendSent(settings: ImapSettings, raw: Buffer): Promise<boolean>;
}

/** How far back the first synchronization looks, and how much one run downloads. */
export const SYNC_WINDOW_DAYS = 14;
export const SYNC_CANDIDATES = 60;
export const SYNC_DOWNLOADS = 20;
const MAX_SOURCE_BYTES = 2_000_000;
/** Deleting looks a little further back than syncing, for messages kept a while. */
const TRASH_SEARCH_DAYS = 120;
const TRASH_CANDIDATES = 3000;

export function stableMailId(
  mailboxId: string,
  messageId: string | undefined,
  fallback: string,
) {
  const key = messageId?.trim() || `uid:${fallback}`;
  return `imap-${createHash("sha256")
    .update(`${mailboxId}\n${key}`)
    .digest("hex")
    .slice(0, 40)}`;
}

/** Strip markup from HTML-only messages; the result is shown as plain text only. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

export function friendlyImapError(error: unknown) {
  if (error instanceof MailSetupError) return error.message;
  const e = error as {
    authenticationFailed?: boolean;
    code?: string;
    message?: string;
  };
  if (e?.authenticationFailed)
    return "Přihlášení selhalo. Zkontrolujte uživatelské jméno a heslo pro aplikace a že má schránka povolený IMAP.";
  if (
    e?.code === "CONNECT_TIMEOUT" ||
    e?.code === "ETIMEDOUT" ||
    e?.code === "ECONNREFUSED" ||
    e?.code === "ECONNRESET"
  )
    return "Server pošty neodpovídá. Zkontrolujte název serveru.";
  if (
    typeof e?.code === "string" &&
    (e.code.startsWith("ERR_TLS") ||
      /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(e.code))
  )
    return "Zabezpečené spojení se serverem se nepodařilo ověřit.";
  return "Schránku se nepodařilo načíst. Zkuste to později.";
}

/**
 * Test-only redirect to a local IMAP server (address/port/trusted CA). The application route
 * never sets it, so production always goes through the public-address check on port 993.
 */
export type ImapTestTarget = { address: string; port: number; ca: string };

export class ImapMailReader implements MailReader {
  constructor(
    private resolve?: MailHostResolver,
    private testTarget?: ImapTestTarget,
  ) {}
  private async open(settings: ImapSettings) {
    const target = this.testTarget
      ? { host: settings.imapHost, address: this.testTarget.address }
      : await resolvePublicMailHost(settings.imapHost, this.resolve);
    const client = new ImapFlow({
      host: target.address,
      servername: target.host,
      port: this.testTarget?.port ?? 993,
      secure: true,
      tls: {
        servername: target.host,
        minVersion: "TLSv1.2",
        ...(this.testTarget ? { ca: this.testTarget.ca } : {}),
      },
      auth: { user: settings.username, pass: settings.password },
      logger: false,
      disableAutoIdle: true,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
    });
    // Without a listener a late socket error would crash the serverless function.
    client.on("error", () => {});
    await client.connect();
    return client;
  }
  async verify(settings: ImapSettings) {
    const client = await this.open(settings);
    try {
      await client.mailboxOpen("INBOX", { readOnly: true });
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async appendSent(settings: ImapSettings, raw: Buffer) {
    // Gmail stores messages sent over its SMTP server by itself.
    if (/(^|\.)(gmail|googlemail)\.com$/.test(settings.imapHost)) return false;
    const client = await this.open(settings);
    try {
      const sent = (await client.list()).find(
        (box) => box.specialUse === "\\Sent",
      );
      if (!sent) return false;
      await client.append(sent.path, raw, ["\\Seen"]);
      return true;
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async moveToTrash(settings: ImapSettings, mailboxId: string, mailId: string) {
    const client = await this.open(settings);
    try {
      const trash = (await client.list()).find(
        (box) => box.specialUse === "\\Trash",
      );
      if (!trash) return "no-trash" as const;
      const box = await client.mailboxOpen("INBOX");
      const since = new Date(Date.now() - TRASH_SEARCH_DAYS * 86400000);
      const found = (await client.search({ since }, { uid: true })) || [];
      const candidates = found.slice(-TRASH_CANDIDATES);
      if (!candidates.length) return "missing" as const;
      const envelopes = await client.fetchAll(
        candidates,
        { uid: true, envelope: true },
        { uid: true },
      );
      const match = envelopes.find(
        (message) =>
          stableMailId(
            mailboxId,
            message.envelope?.messageId,
            `${box.uidValidity}:${message.uid}`,
          ) === mailId,
      );
      if (!match) return "missing" as const;
      await client.messageMove(String(match.uid), trash.path, { uid: true });
      return "moved" as const;
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async fetchRecent(
    settings: ImapSettings,
    mailboxId: string,
    known: Set<string>,
  ) {
    const client = await this.open(settings);
    try {
      const box = await client.mailboxOpen("INBOX", { readOnly: true });
      const since = new Date(Date.now() - SYNC_WINDOW_DAYS * 86400000);
      const found = (await client.search({ since }, { uid: true })) || [];
      const candidates = found.slice(-SYNC_CANDIDATES);
      if (!candidates.length) return [];
      const envelopes = await client.fetchAll(
        candidates,
        { uid: true, envelope: true, size: true },
        { uid: true },
      );
      const fresh = envelopes
        .map((message) => ({
          uid: message.uid,
          size: message.size ?? 0,
          id: stableMailId(
            mailboxId,
            message.envelope?.messageId,
            `${box.uidValidity}:${message.uid}`,
          ),
        }))
        .filter((message) => !known.has(message.id))
        .slice(-SYNC_DOWNLOADS);
      const result: FetchedMail[] = [];
      for (const item of fresh) {
        const message = await client.fetchOne(
          String(item.uid),
          { source: { maxLength: MAX_SOURCE_BYTES } },
          { uid: true },
        );
        if (!message || !message.source) continue;
        const email = await PostalMime.parse(message.source, {
          maxNestingDepth: 20,
        });
        const from =
          email.from && "address" in email.from && email.from.address
            ? email.from
            : undefined;
        const date = email.date ? new Date(email.date) : undefined;
        result.push({
          id: item.id,
          fromName: from?.name || undefined,
          fromAddress: from?.address,
          subject: email.subject ?? "",
          body:
            email.text?.trim() ||
            (email.html ? htmlToText(email.html) : "") ||
            "(Zpráva neobsahuje text.)",
          receivedAt:
            date && !Number.isNaN(date.getTime())
              ? date.toISOString()
              : undefined,
          attachmentCount: email.attachments.length,
          messageId: email.messageId?.trim() || undefined,
          replyTo: email.replyTo?.find(
            (item): item is { name: string; address: string } =>
              "address" in item && !!item.address,
          )?.address,
        });
      }
      return result;
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
}
