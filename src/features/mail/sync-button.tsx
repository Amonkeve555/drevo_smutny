"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";

/** Inbox toolbar control: reads new mail from connected mailboxes (read-only). */
export function MailSyncButton() {
  const repository = useDemoRepository();
  const [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  const connected = (repository.state.mailboxes ?? []).some(
    (box) => box.connection === "connected",
  );
  if (!repository.cloud) return null;
  if (!connected)
    return repository.role === "owner" ? (
      <Link className="button" href="/settings/mail">
        Připojit schránku
      </Link>
    ) : null;
  return (
    <span className="mail-sync">
      <Button
        disabled={pending || repository.readOnly}
        onClick={async () => {
          setPending(true);
          setMessage("");
          const result = await repository.executeMail({ kind: "mail-sync" });
          setPending(false);
          const failed = Array.isArray(result.report.results)
            ? (result.report.results as { error: string | null }[]).find(
                (item) => item.error,
              )
            : undefined;
          setMessage(
            result.error ??
              failed?.error ??
              (result.report.full
                ? "Úložiště zpráv je plné, některé zprávy se nenačetly."
                : `Nové zprávy: ${Number(result.report.added ?? 0)}`),
          );
        }}
      >
        {pending ? "Načítám…" : "Načíst nové e-maily"}
      </Button>
      <span role="status">{message}</span>
    </span>
  );
}
