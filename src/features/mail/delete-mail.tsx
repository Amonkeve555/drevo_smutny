"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import { mailIcons } from "./mail-icons";

/** Delete a synchronized message: from Business Hub only, or also to the mailbox's Trash. */
export function DeleteMail({
  mailId,
  provider,
  icon = false,
  conversationSize = 1,
  onStart,
  onResult,
}: {
  /** Called as soon as the person confirms, before the server answers. */
  onStart?(conversation: boolean): void;
  /** Messages in the same conversation (same sender and subject). */
  conversationSize?: number;
  mailId: string;
  provider: string;
  /** Compact trash icon for the message list. */
  icon?: boolean;
  onResult(result: { error?: string; notice?: string }): void;
}) {
  const repository = useDemoRepository();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [whole, setWhole] = useState(true);
  const conversation = conversationSize > 1 && whole;
  if (!repository.cloud) return null;
  const run = async (trash: boolean) => {
    dialog.current?.close();
    onStart?.(conversation);
    setPending(true);
    const result = await repository.executeMail({
      kind: "mail-delete",
      mailId,
      trash,
      ...(conversation ? { conversation: true } : {}),
    });
    setPending(false);
    if (result.error) return onResult({ error: result.error });
    const count = Number(result.report.deleted) || 1;
    if (conversation)
      return onResult({
        notice: !trash
          ? `Konverzace (${count} zpráv) je smazaná z aplikace. Ve schránce zůstala.`
          : `Konverzace (${count} zpráv) je smazaná z aplikace a přesunutá do koše (${provider}).`,
      });
    onResult({
      notice: !trash
        ? "E-mail je smazaný z aplikace. Ve schránce zůstal."
        : result.report.trash === "missing"
          ? "E-mail je smazaný z aplikace. Ve schránce už nebyl."
          : `E-mail je smazaný z aplikace a přesunutý do koše (${provider}).`,
    });
  };
  return (
    <>
      {icon ? (
        <button
          type="button"
          className="mail-icon-button"
          aria-label="Smazat e-mail"
          title="Smazat"
          disabled={pending || repository.readOnly || !!repository.error}
          onClick={() => dialog.current?.showModal()}
        >
          {mailIcons.trash}
        </button>
      ) : (
        <Button
          disabled={pending || repository.readOnly || !!repository.error}
          onClick={() => dialog.current?.showModal()}
        >
          {pending ? "Mažu…" : "Smazat"}
        </Button>
      )}
      <dialog
        ref={dialog}
        className="mail-send-dialog"
        aria-labelledby="mail-delete-title"
      >
        <h2 id="mail-delete-title">Smazat e-mail?</h2>
        <p>
          Smazaný e-mail se už znovu nenačte. Ze schránky ho můžete přesunout do
          koše, odkud ho lze ještě obnovit.
        </p>
        {conversationSize > 1 && (
          <label className="mail-settings-option mail-delete-conversation">
            <input
              type="checkbox"
              role="switch"
              className="mail-switch-input"
              checked={whole}
              onChange={(event) => setWhole(event.target.checked)}
            />
            <span className="mail-switch" aria-hidden="true" />
            <span>
              Smazat celou konverzaci ({conversationSize} zpráv)
              <small>
                Stejný odesílatel a předmět, i starší zprávy, které se ještě
                nenačetly.
              </small>
            </span>
          </label>
        )}
        <div className="actions">
          <Button onClick={() => dialog.current?.close()}>Zrušit</Button>
          <Button onClick={() => void run(false)}>Smazat jen z aplikace</Button>
          <Button primary onClick={() => void run(true)}>
            Smazat i ze schránky (do koše)
          </Button>
        </div>
      </dialog>
    </>
  );
}
