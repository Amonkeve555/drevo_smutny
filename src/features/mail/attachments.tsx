"use client";
import { useState } from "react";
import { useDemoRepository } from "@/demo/repository";
import type { DemoState } from "@/demo/schema";
import {
  attachmentListSchema,
  storedAttachments,
  type MailAttachment,
} from "@/domain/mail-sync";
import { isRealMail } from "@/domain/mail-flags";

type Mail = DemoState["mails"][number];

export const fileSize = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} kB`;

/**
 * Files attached to a received message. They stay in the mailbox; each link downloads the
 * file straight from it.
 */
export function MailAttachments({ mail }: { mail: Mail }) {
  const repository = useDemoRepository();
  const stored = storedAttachments(mail);
  const count = Number(
    (mail as { attachmentCount?: unknown }).attachmentCount ?? 0,
  );
  const [loaded, setLoaded] = useState<MailAttachment[] | null>(null);
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const list = stored ?? loaded;
  if (!repository.cloud || !isRealMail(mail) || (!list?.length && !count))
    return null;
  const canOpen = repository.role !== "viewer";
  const load = async () => {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/mail/attachment?mail=${encodeURIComponent(mail.id)}`,
        { cache: "no-store" },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        setError(
          typeof data.error === "string"
            ? data.error
            : "Přílohy se nepodařilo načíst.",
        );
      else setLoaded(attachmentListSchema.parse(data.attachments));
    } catch {
      setError("Přílohy se nepodařilo načíst.");
    }
    setPending(false);
  };
  return (
    <section className="mail-attachments" aria-label="Přílohy">
      <span className="mail-sender-label">Přílohy</span>
      {list ? (
        list.length ? (
          <ul>
            {list.map((file) => (
              <li key={file.part}>
                {canOpen ? (
                  <a
                    href={`/api/mail/attachment?mail=${encodeURIComponent(mail.id)}&part=${encodeURIComponent(file.part)}`}
                    download={file.name}
                  >
                    {file.name}
                  </a>
                ) : (
                  <span>{file.name}</span>
                )}
                <small>{fileSize(file.size)}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="settings-muted">Zpráva nemá přílohy ke stažení.</p>
        )
      ) : canOpen ? (
        <button
          type="button"
          className="mail-quote-toggle"
          disabled={pending}
          onClick={() => void load()}
        >
          {pending ? "Načítám…" : `Zobrazit přílohy (${count})`}
        </button>
      ) : (
        <p className="settings-muted">Příloh: {count}</p>
      )}
      {error && <p className="inbox-feedback error">{error}</p>}
    </section>
  );
}
