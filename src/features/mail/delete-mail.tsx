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
  onStart,
  onResult,
}: {
  /** Called as soon as the person confirms, before the server answers. */
  onStart?(): void;
  mailId: string;
  provider: string;
  /** Compact trash icon for the message list. */
  icon?: boolean;
  onResult(result: { error?: string; notice?: string }): void;
}) {
  const repository = useDemoRepository();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  if (!repository.cloud) return null;
  const run = async (trash: boolean) => {
    dialog.current?.close();
    onStart?.();
    setPending(true);
    const result = await repository.executeMail({
      kind: "mail-delete",
      mailId,
      trash,
    });
    setPending(false);
    if (result.error) return onResult({ error: result.error });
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
