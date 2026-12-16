"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import { replyEnvelope } from "@/domain/mail-sync";

type SendRecord = { mailId: string; status: string; error: string | null };

/**
 * Real reply: the person reviews the exact recipient, subject and text in a dialog and
 * confirms. The server re-checks the same content, records the send before talking to the
 * mail server and never sends one message twice.
 */
export function SendReply({
  mailId,
  draft,
  dirty,
  onResult,
}: {
  mailId: string;
  draft: string;
  /** Unsaved draft edits block sending: only saved text can be approved. */
  dirty: boolean;
  onResult(result: { error?: string; notice?: string }): void;
}) {
  const repository = useDemoRepository();
  const dialog = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState(false),
    [pending, setPending] = useState(false),
    [record, setRecord] = useState<SendRecord | null>(null),
    [refresh, setRefresh] = useState(0);
  const envelope = replyEnvelope(repository.state, mailId);
  const mail = repository.state.mails.find((item) => item.id === mailId);
  useEffect(() => {
    let live = true;
    fetch("/api/mail", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (!live || !Array.isArray(data?.sends)) return;
        setRecord(
          (data.sends as SendRecord[]).find((item) => item.mailId === mailId) ??
            null,
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [mailId, refresh]);
  if (!envelope || !mail) return null;
  const sentAt = (mail as { sentAt?: unknown }).sentAt;
  const uncertain =
    record && (record.status === "uncertain" || record.status === "sending");
  const run = async (
    command: Parameters<typeof repository.executeMail>[0],
    success: string,
  ) => {
    setPending(true);
    const result = await repository.executeMail(command);
    setPending(false);
    setRefresh((value) => value + 1);
    if (result.error) onResult({ error: result.error });
    else onResult({ notice: success });
    return !result.error;
  };
  if (mail.sent && typeof sentAt === "string")
    return (
      <span className="mail-state approved">
        Odesláno{" "}
        {new Date(sentAt).toLocaleString("cs-CZ", {
          dateStyle: "short",
          timeStyle: "short",
        })}
      </span>
    );
  if (uncertain && !mail.sent)
    return (
      <div className="mail-send-uncertain">
        <p>
          Nevíme jistě, jestli předchozí odeslání proběhlo. Podívejte se do
          složky Odeslané ve své schránce.
        </p>
        {repository.role === "owner" ? (
          <>
            <Button
              disabled={pending}
              onClick={() =>
                void run(
                  { kind: "mail-send-resolve", mailId, outcome: "sent" },
                  "Zaznamenáno jako odeslané.",
                )
              }
            >
              Ano, e-mail odešel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                void run(
                  { kind: "mail-send-resolve", mailId, outcome: "failed" },
                  "Zaznamenáno jako neodeslané. Můžete odeslat znovu.",
                )
              }
            >
              Ne, neodešel
            </Button>
          </>
        ) : (
          <p>Výsledek potvrdí vlastník firmy.</p>
        )}
      </div>
    );
  return (
    <>
      <Button
        primary
        disabled={
          pending ||
          dirty ||
          !draft.trim() ||
          repository.readOnly ||
          !!repository.error
        }
        onClick={() => {
          setChecked(false);
          dialog.current?.showModal();
        }}
      >
        {pending ? "Odesílám…" : dirty ? "Ukládám text…" : "Odeslat odpověď…"}
      </Button>
      <dialog
        ref={dialog}
        className="mail-send-dialog"
        aria-labelledby="mail-send-title"
      >
        <h2 id="mail-send-title">Odeslat skutečný e-mail</h2>
        <dl>
          <dt>Od</dt>
          <dd>{envelope.from}</dd>
          <dt>Komu</dt>
          <dd>{envelope.to}</dd>
          <dt>Předmět</dt>
          <dd>{envelope.subject}</dd>
        </dl>
        <pre className="mail-send-body">{draft}</pre>
        <label>
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />{" "}
          Zkontroloval(a) jsem adresáta i text a chci e-mail odeslat.
        </label>
        <div className="actions">
          <Button onClick={() => dialog.current?.close()}>Zrušit</Button>
          <Button
            primary
            disabled={!checked || pending}
            onClick={async () => {
              dialog.current?.close();
              await run(
                {
                  kind: "mail-send",
                  mailId,
                  to: envelope.to,
                  subject: envelope.subject,
                  body: draft,
                },
                "E-mail byl odeslán.",
              );
            }}
          >
            Odeslat
          </Button>
        </div>
      </dialog>
    </>
  );
}
