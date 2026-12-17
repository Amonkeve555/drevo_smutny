import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import type { ReplyEnvelope } from "@/domain/mail-sync";
import type { MailAuth } from "./imap";
import {
  MailSetupError,
  resolvePublicMailHost,
  type MailHostResolver,
} from "./host";

export type SmtpSettings = {
  smtpHost: string;
  smtpPort: 465 | 587;
  username: string;
} & MailAuth;
/**
 * The outcome of a send attempt. "failed" means the server certainly did not accept the
 * message (it is safe to try again); "uncertain" means it may have been delivered.
 */
export class MailSendError extends Error {
  constructor(
    message: string,
    readonly outcome: "failed" | "uncertain",
  ) {
    super(message);
  }
}
export interface MailSender {
  verify(settings: SmtpSettings): Promise<void>;
  send(
    settings: SmtpSettings,
    envelope: ReplyEnvelope & { fromName?: string },
    body: string,
    files?: ReplyFile[],
  ): Promise<{ messageId: string; raw: Buffer }>;
}
/** A file attached to a reply by the person who reviewed it. */
export type ReplyFile = { name: string; content: Buffer };
export type SmtpTestTarget = { address: string; port: number; ca: string };

/** Build the exact message once, so the sent bytes and the Sent-folder copy are the same. */
export async function composeReply(
  envelope: ReplyEnvelope & { fromName?: string },
  body: string,
  files: ReplyFile[] = [],
) {
  const domain = envelope.from.split("@")[1] ?? "business-hub.invalid";
  const messageId = `<${randomUUID()}@${domain}>`;
  const raw = await new MailComposer({
    from: envelope.fromName
      ? { name: envelope.fromName, address: envelope.from }
      : envelope.from,
    to: envelope.to,
    subject: envelope.subject,
    text: body,
    ...(files.length
      ? {
          attachments: files.map((file) => ({
            filename: file.name,
            content: file.content,
          })),
        }
      : {}),
    messageId,
    date: new Date(),
    ...(envelope.inReplyTo
      ? { inReplyTo: envelope.inReplyTo, references: [envelope.inReplyTo] }
      : {}),
  })
    .compile()
    .build();
  // Canonical CRLF line endings: the bytes sent and the Sent-folder copy are identical.
  return {
    messageId,
    raw: Buffer.from(raw.toString("utf8").replace(/\r?\n/g, "\r\n")),
  };
}

const beforeData = new Set([
  "CONN",
  "EHLO",
  "HELO",
  "STARTTLS",
  "AUTH PLAIN",
  "AUTH LOGIN",
  "AUTH",
  "MAIL FROM",
  "RCPT TO",
]);
/** Classify an SMTP error as certainly-not-sent or possibly-sent. */
export function classifySmtpError(error: unknown): MailSendError {
  if (error instanceof MailSendError) return error;
  if (error instanceof MailSetupError)
    return new MailSendError(error.message, "failed");
  const e = error as {
    code?: string;
    command?: string;
    responseCode?: number;
  };
  const command = (e?.command ?? "").toUpperCase();
  if (e?.code === "EAUTH")
    return new MailSendError(
      "Server odmítl přihlášení k odesílání. Zkontrolujte heslo pro aplikace a připojte schránku znovu.",
      "failed",
    );
  if (e?.code === "EENVELOPE" || command.startsWith("RCPT"))
    return new MailSendError(
      "Server odmítl adresáta. E-mail nebyl odeslán.",
      "failed",
    );
  if (
    ["EDNS", "ECONNECTION", "ETLS"].includes(e?.code ?? "") ||
    (command && [...beforeData].some((c) => command.startsWith(c)))
  )
    return new MailSendError(
      "Server pro odesílání neodpovídá. E-mail nebyl odeslán.",
      "failed",
    );
  // A definite rejection of the message itself (4xx/5xx after DATA) means it was not accepted.
  if (typeof e?.responseCode === "number" && e.responseCode >= 400)
    return new MailSendError(
      "Server zprávu odmítl. E-mail nebyl odeslán.",
      "failed",
    );
  return new MailSendError(
    "Nevíme jistě, jestli se e-mail odeslal. Zkontrolujte složku Odeslané.",
    "uncertain",
  );
}

export class SmtpMailSender implements MailSender {
  constructor(
    private resolve?: MailHostResolver,
    private testTarget?: SmtpTestTarget,
  ) {}
  private async transport(settings: SmtpSettings) {
    const target = this.testTarget
      ? { host: settings.smtpHost, address: this.testTarget.address }
      : await resolvePublicMailHost(settings.smtpHost, this.resolve);
    return nodemailer.createTransport({
      host: target.address,
      port: this.testTarget?.port ?? settings.smtpPort,
      secure: settings.smtpPort === 465,
      requireTLS: settings.smtpPort === 587,
      name: "business-hub.local",
      tls: {
        servername: target.host,
        minVersion: "TLSv1.2",
        ...(this.testTarget ? { ca: this.testTarget.ca } : {}),
      },
      auth:
        settings.accessToken !== undefined
          ? {
              type: "OAuth2" as const,
              user: settings.username,
              accessToken: settings.accessToken,
            }
          : { user: settings.username, pass: settings.password },
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
      logger: false,
      debug: false,
    });
  }
  async verify(settings: SmtpSettings) {
    const transport = await this.transport(settings);
    try {
      await transport.verify();
    } finally {
      transport.close();
    }
  }
  async send(
    settings: SmtpSettings,
    envelope: ReplyEnvelope & { fromName?: string },
    body: string,
    files: ReplyFile[] = [],
  ) {
    const { messageId, raw } = await composeReply(envelope, body, files);
    let transport;
    try {
      transport = await this.transport(settings);
    } catch (error) {
      throw classifySmtpError(error);
    }
    try {
      await transport.sendMail({
        envelope: { from: envelope.from, to: [envelope.to] },
        raw,
      });
      return { messageId, raw };
    } catch (error) {
      throw classifySmtpError(error);
    } finally {
      transport.close();
    }
  }
}
