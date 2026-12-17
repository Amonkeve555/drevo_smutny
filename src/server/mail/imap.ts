import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { ImapFlow, type MessageStructureObject } from "imapflow";
import PostalMime from "postal-mime";
import type { FetchedMail, MailAttachment } from "@/domain/mail-sync";
import {
  MailSetupError,
  resolvePublicMailHost,
  type MailHostResolver,
} from "./host";
import { isMicrosoftHost } from "./microsoft";

/** Password login, or an OAuth access token (SASL XOAUTH2) for Microsoft mailboxes. */
export type MailAuth =
  | { password: string; accessToken?: undefined }
  | { accessToken: string; password?: undefined };
export type ImapSettings = {
  imapHost: string;
  username: string;
} & MailAuth;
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
    options?: SyncOptions,
  ): Promise<FetchedMail[]>;
  /** Moves the message with this Business Hub id from INBOX to the Trash folder. */
  moveToTrash(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    hint?: LocateHint,
  ): Promise<"moved" | "missing" | "no-trash">;
  /**
   * Moves several messages of one conversation to Trash over one connection.
   * On Gmail the whole Gmail conversation in INBOX goes too, including older
   * messages Business Hub has not loaded yet.
   */
  moveConversationToTrash(
    settings: ImapSettings,
    mailboxId: string,
    targets: { mailId: string; hint?: LocateHint }[],
    options?: { gmailThread?: boolean },
  ): Promise<{ moved: number; missing: number } | "no-trash">;
  /** Attachments of a message, from its structure (nothing is downloaded). */
  listAttachments(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    hint?: LocateHint,
  ): Promise<MailAttachment[] | null>;
  /** One attachment as a stream; the connection closes when the stream ends. */
  downloadAttachment(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    part: string,
    hint?: LocateHint,
  ): Promise<AttachmentDownload | null>;
  /** Best-effort copy of a sent reply into the Sent folder. */
  appendSent(settings: ImapSettings, raw: Buffer): Promise<boolean>;
}

/** What Business Hub knows about a stored message, to find it fast on the server. */
export type LocateHint = { messageId?: string; receivedAt?: string };

export type SyncOptions = {
  /** Gmail only: skip the Promotions, Social, Updates and Forums tabs. */
  gmailPrimaryOnly?: boolean;
};
export const isGmailHost = (host: string) =>
  /(^|\.)(gmail|googlemail)\.com$/.test(host);

export type AttachmentDownload = {
  name: string;
  size: number;
  stream: ReadableStream<Uint8Array>;
};
/** Largest attachment served for download. */
export const MAX_ATTACHMENT_BYTES = 25_000_000;

const partName = (node: MessageStructureObject) =>
  node.dispositionParameters?.filename ||
  node.parameters?.name ||
  (node.type === "message/rfc822"
    ? `${node.envelope?.subject?.trim() || "zprava"}.eml`
    : "");

/**
 * Files attached to a message, in structure order. Body text and inline images that belong to
 * the HTML body are left out.
 */
export function attachmentParts(
  node: MessageStructureObject | undefined,
): MailAttachment[] {
  if (!node) return [];
  if (node.childNodes?.length && node.type !== "message/rfc822")
    return node.childNodes.flatMap((child) => attachmentParts(child));
  const name = partName(node);
  const disposition = node.disposition?.toLowerCase();
  if (!node.part || (!name && disposition !== "attachment")) return [];
  if (disposition !== "attachment" && node.id && node.type.startsWith("image/"))
    return [];
  if (disposition !== "attachment" && !name && node.type.startsWith("text/"))
    return [];
  const raw = node.size ?? 0;
  return [
    {
      part: node.part,
      name: (name || "příloha")
        .replace(/[\u0000-\u001f\u007f/\\]/g, "_")
        .slice(0, 150),
      size:
        node.encoding?.toLowerCase() === "base64"
          ? Math.round(raw * 0.75)
          : raw,
      type: node.type.slice(0, 100),
    },
  ];
}

/** How far back the first synchronization looks, and how much one run downloads. */
export const SYNC_WINDOW_DAYS = 14;
export const SYNC_CANDIDATES = 60;
export const SYNC_DOWNLOADS = 20;
const MAX_SOURCE_BYTES = 2_000_000;
/** Deleting looks a little further back than syncing, for messages kept a while. */
const TRASH_SEARCH_DAYS = 120;
const TRASH_CANDIDATES = 3000;
/** Most messages moved for one conversation delete. */
export const MAX_CONVERSATION = 50;
/** Most messages moved in one bulk delete. */
export const MAX_BULK = 100;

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
      auth:
        settings.accessToken !== undefined
          ? { user: settings.username, accessToken: settings.accessToken }
          : { user: settings.username, pass: settings.password },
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
    // Gmail and Microsoft store messages sent over their SMTP servers by themselves.
    if (isGmailHost(settings.imapHost) || isMicrosoftHost(settings.imapHost))
      return false;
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
  /**
   * Finds a message in INBOX by its Business Hub id. Searches by Message-ID or
   * around the received date first (fast on large mailboxes), then a bounded
   * recent window.
   */
  private async locate(
    client: ImapFlow,
    mailboxId: string,
    mailId: string,
    readOnly: boolean,
    hint: LocateHint = {},
  ) {
    const box = await client.mailboxOpen("INBOX", { readOnly });
    const match = async (uids: number[]) => {
      if (!uids.length) return null;
      const envelopes = await client.fetchAll(
        uids,
        { uid: true, envelope: true },
        { uid: true },
      );
      return (
        envelopes.find(
          (message) =>
            stableMailId(
              mailboxId,
              message.envelope?.messageId,
              `${box.uidValidity}:${message.uid}`,
            ) === mailId,
        ) ?? null
      );
    };
    const messageId = hint.messageId?.trim();
    if (messageId && /^[^\s"\\]{1,300}$/.test(messageId)) {
      const found = await match(
        (
          (await client.search(
            { header: { "message-id": messageId } },
            { uid: true },
          )) || []
        ).slice(-20),
      );
      if (found) return found;
    }
    const received = hint.receivedAt ? Date.parse(hint.receivedAt) : NaN;
    if (Number.isFinite(received)) {
      const found = await match(
        (
          (await client.search(
            {
              since: new Date(received - 2 * 86400000),
              before: new Date(received + 2 * 86400000),
            },
            { uid: true },
          )) || []
        ).slice(-TRASH_CANDIDATES),
      );
      if (found) return found;
    }
    const since = new Date(Date.now() - TRASH_SEARCH_DAYS * 86400000);
    const found = (await client.search({ since }, { uid: true })) || [];
    return match(found.slice(-TRASH_CANDIDATES));
  }
  async moveToTrash(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    hint?: LocateHint,
  ) {
    const client = await this.open(settings);
    try {
      const trash = (await client.list()).find(
        (box) => box.specialUse === "\\Trash",
      );
      if (!trash) return "no-trash" as const;
      const match = await this.locate(client, mailboxId, mailId, false, hint);
      if (!match) return "missing" as const;
      await client.messageMove(String(match.uid), trash.path, { uid: true });
      return "moved" as const;
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async moveConversationToTrash(
    settings: ImapSettings,
    mailboxId: string,
    targets: { mailId: string; hint?: LocateHint }[],
    options: { gmailThread?: boolean } = { gmailThread: true },
  ) {
    const client = await this.open(settings);
    try {
      const trash = (await client.list()).find(
        (box) => box.specialUse === "\\Trash",
      );
      if (!trash) return "no-trash" as const;
      const uids = new Set<number>();
      let missing = 0;
      for (const target of targets.slice(0, MAX_BULK)) {
        const match = await this.locate(
          client,
          mailboxId,
          target.mailId,
          false,
          target.hint,
        );
        if (match) uids.add(match.uid);
        else missing++;
      }
      const first = [...uids][0];
      if (
        options.gmailThread &&
        first !== undefined &&
        client.capabilities.has("X-GM-EXT-1")
      ) {
        const message = await client.fetchOne(
          String(first),
          { uid: true, threadId: true },
          { uid: true },
        );
        const threadId = message ? message.threadId : undefined;
        if (threadId) {
          const thread =
            (await client.search({ threadId }, { uid: true })) || [];
          for (const uid of thread.slice(-MAX_CONVERSATION)) uids.add(uid);
        }
      }
      if (uids.size)
        await client.messageMove([...uids].join(","), trash.path, {
          uid: true,
        });
      return { moved: uids.size, missing };
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async listAttachments(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    hint?: LocateHint,
  ) {
    const client = await this.open(settings);
    try {
      const match = await this.locate(client, mailboxId, mailId, true, hint);
      if (!match) return null;
      const message = await client.fetchOne(
        String(match.uid),
        { bodyStructure: true },
        { uid: true },
      );
      return message
        ? attachmentParts(message.bodyStructure).slice(0, 20)
        : null;
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
  async downloadAttachment(
    settings: ImapSettings,
    mailboxId: string,
    mailId: string,
    part: string,
    hint?: LocateHint,
  ): Promise<AttachmentDownload | null> {
    const client = await this.open(settings);
    let streaming = false;
    try {
      const match = await this.locate(client, mailboxId, mailId, true, hint);
      if (!match) return null;
      const message = await client.fetchOne(
        String(match.uid),
        { bodyStructure: true },
        { uid: true },
      );
      // Only a part that the message lists as an attachment can be downloaded.
      const attachment = message
        ? attachmentParts(message.bodyStructure).find(
            (item) => item.part === part,
          )
        : undefined;
      if (!attachment) return null;
      if (attachment.size > MAX_ATTACHMENT_BYTES)
        throw new MailSetupError(
          "Příloha je příliš velká ke stažení přes aplikaci.",
        );
      const download = await client.download(String(match.uid), part, {
        uid: true,
        maxBytes: MAX_ATTACHMENT_BYTES,
        decodeText: false,
      });
      if (!download.content) return null;
      const close = () => void client.logout().catch(() => client.close());
      download.content.once("end", close);
      download.content.once("error", close);
      download.content.once("close", close);
      streaming = true;
      return {
        name: attachment.name,
        size: attachment.size,
        stream: Readable.toWeb(download.content) as ReadableStream<Uint8Array>,
      };
    } finally {
      if (!streaming) await client.logout().catch(() => client.close());
    }
  }
  async fetchRecent(
    settings: ImapSettings,
    mailboxId: string,
    known: Set<string>,
    options: SyncOptions = {},
  ) {
    const client = await this.open(settings);
    try {
      const box = await client.mailboxOpen("INBOX", { readOnly: true });
      const since = new Date(Date.now() - SYNC_WINDOW_DAYS * 86400000);
      const primaryOnly =
        options.gmailPrimaryOnly &&
        isGmailHost(settings.imapHost) &&
        client.capabilities.has("X-GM-EXT-1");
      const found =
        (await client.search(
          primaryOnly ? { since, gmraw: "category:primary" } : { since },
          { uid: true },
        )) || [];
      const candidates = found.slice(-SYNC_CANDIDATES);
      if (!candidates.length) return [];
      const envelopes = await client.fetchAll(
        candidates,
        { uid: true, envelope: true, size: true, bodyStructure: true },
        { uid: true },
      );
      const fresh = envelopes
        .map((message) => ({
          uid: message.uid,
          size: message.size ?? 0,
          attachments: attachmentParts(message.bodyStructure).slice(0, 20),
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
          ...(item.attachments.length ? { attachments: item.attachments } : {}),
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
          attachmentCount: Math.max(
            email.attachments.length,
            item.attachments.length,
          ),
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
