"use client";
import { useState } from "react";
import type { DemoState } from "@/demo/schema";
import { senderParts } from "@/domain/mail-flags";
import { splitQuoted } from "@/domain/mail-thread";

type Mail = DemoState["mails"][number];

const sentFiles = (mail: Mail) => {
  const value = (mail as { sentAttachments?: unknown }).sentAttachments;
  return Array.isArray(value)
    ? value.filter(
        (file): file is { name: string } => typeof file?.name === "string",
      )
    : [];
};

const when = (value: unknown) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(value).toLocaleString("cs-CZ", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : null;

/** Message text with the quoted history folded away (it repeats earlier messages). */
export function MailBody({ body }: { body: string }) {
  const [open, setOpen] = useState(false);
  const { text, quoted } = splitQuoted(body);
  return (
    <>
      <p className="mail-body">{text}</p>
      {quoted && (
        <>
          <button
            type="button"
            className="mail-quote-toggle"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Skrýt citovanou část" : "… zobrazit citovanou část"}
          </button>
          {open && <p className="mail-body mail-quoted">{quoted}</p>}
        </>
      )}
    </>
  );
}

type Entry =
  | { kind: "mail"; mail: Mail; at: string | null }
  | { kind: "reply"; mail: Mail; at: string | null };

/** The rest of the conversation, each message in its own clearly separated card. */
export function ThreadEntries({
  entries,
  onOpen,
}: {
  entries: Entry[];
  onOpen(mailId: string): void;
}) {
  if (!entries.length) return null;
  return (
    <ol className="mail-thread">
      {entries.map((entry) => {
        const sender = senderParts(entry.mail.from);
        return entry.kind === "reply" ? (
          <li key={`${entry.mail.id}-reply`} className="mail-thread-item reply">
            <details>
              <summary>
                <strong>Vaše odpověď</strong>
                <span>{when(entry.at)}</span>
                <small>{splitQuoted(entry.mail.draft).text.slice(0, 90)}</small>
              </summary>
              <p className="mail-body">{entry.mail.draft}</p>
              {sentFiles(entry.mail).length > 0 && (
                <p className="mail-thread-files">
                  Přílohy:{" "}
                  {sentFiles(entry.mail)
                    .map((file) => file.name)
                    .join(", ")}
                </p>
              )}
            </details>
          </li>
        ) : (
          <li key={entry.mail.id} className="mail-thread-item">
            <details>
              <summary>
                <strong>{sender.name}</strong>
                <span>{when(entry.at)}</span>
                <small>{splitQuoted(entry.mail.body).text.slice(0, 90)}</small>
              </summary>
              <MailBody body={entry.mail.body} />
              <button
                type="button"
                className="mail-quote-toggle"
                onClick={() => onOpen(entry.mail.id)}
              >
                Otevřít tuto zprávu
              </button>
            </details>
          </li>
        );
      })}
    </ol>
  );
}

/** Messages and sent replies of a conversation in time order, split around the open one. */
export function threadTimeline(thread: Mail[], openId: string) {
  const entries: Entry[] = [];
  for (const mail of thread) {
    const received = (mail as { receivedAt?: unknown }).receivedAt;
    entries.push({
      kind: "mail",
      mail,
      at: typeof received === "string" ? received : null,
    });
    const sentAt = (mail as { sentAt?: unknown }).sentAt;
    if (mail.sent && typeof sentAt === "string" && mail.draft.trim())
      entries.push({ kind: "reply", mail, at: sentAt });
  }
  entries.sort(
    (a, b) => (Date.parse(a.at ?? "") || 0) - (Date.parse(b.at ?? "") || 0),
  );
  const index = entries.findIndex(
    (entry) => entry.kind === "mail" && entry.mail.id === openId,
  );
  return {
    before: entries.slice(0, Math.max(index, 0)),
    after: entries.slice(index + 1),
  };
}
