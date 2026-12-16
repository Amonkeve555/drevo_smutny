"use client";
import { useEffect, useRef } from "react";
import { useDemoRepository } from "@/demo/repository";
import type { DemoState } from "@/demo/schema";
import {
  isInquiry,
  isRealMail,
  isUnread,
  mailPriorities,
  mailPriority,
  markMailRead,
  priorityLabels,
  setMailInquiry,
  setMailPriority,
  type MailPriority,
} from "@/domain/mail-flags";
import { DeleteMail } from "./delete-mail";
import { mailIcons } from "./mail-icons";

type Mail = DemoState["mails"][number];

/** Outlook-style quick actions on a message row: read/unread, priority, delete. */
export function MailListActions({
  mail,
  onResult,
  onDeleted,
  onDeleteStart,
  conversationSize = 1,
}: {
  mail: Mail;
  /** Messages in the same conversation, offered for deleting together. */
  conversationSize?: number;
  onDeleteStart(conversation: boolean): void;
  onResult(result: { error?: string; notice?: string }): void;
  onDeleted(): void;
}) {
  const repository = useDemoRepository();
  const menu = useRef<HTMLDetailsElement>(null);
  // A click anywhere else closes the priority menu.
  useEffect(() => {
    const close = (event: PointerEvent) => {
      const details = menu.current;
      if (details?.open && !details.contains(event.target as Node))
        details.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const disabled = repository.readOnly || !!repository.error;
  const unread = isUnread(mail);
  const priority = mailPriority(mail);
  const change = async (update: (state: DemoState) => DemoState) => {
    const result = await repository.update(update);
    onResult({ error: result.error ?? "" });
  };
  const choose = (value: MailPriority | null) => {
    if (menu.current) menu.current.open = false;
    void change((state) => setMailPriority(state, mail.id, value));
  };
  return (
    <div className="mail-row-actions">
      <button
        type="button"
        className="mail-icon-button"
        disabled={disabled}
        aria-label={
          unread ? "Označit jako přečtené" : "Označit jako nepřečtené"
        }
        title={unread ? "Označit jako přečtené" : "Označit jako nepřečtené"}
        onClick={() =>
          void change((state) => markMailRead(state, mail.id, unread))
        }
      >
        {unread ? mailIcons.markRead : mailIcons.markUnread}
      </button>
      {isRealMail(mail) && (
        <button
          type="button"
          className={`mail-icon-button${isInquiry(mail) ? " flagged" : ""}`}
          disabled={disabled}
          aria-pressed={isInquiry(mail)}
          aria-label={
            isInquiry(mail)
              ? "Zrušit označení poptávky"
              : "Označit jako poptávku"
          }
          title={
            isInquiry(mail)
              ? "Poptávka (kliknutím zrušíte)"
              : "Označit jako poptávku"
          }
          onClick={() => {
            const inquiry = !isInquiry(mail);
            void change((state) => setMailInquiry(state, mail.id, inquiry));
          }}
        >
          {mailIcons.inquiry}
        </button>
      )}
      <details ref={menu} className="mail-priority-menu">
        <summary
          className={`mail-icon-button${priority ? ` flagged ${priority}` : ""}`}
          aria-label={
            priority
              ? `K vyřešení: ${priorityLabels[priority]} priorita. Změnit`
              : "Označit k vyřešení"
          }
          title={
            priority
              ? `${priorityLabels[priority]} priorita`
              : "Označit k vyřešení"
          }
          aria-disabled={disabled}
          onClick={(event) => disabled && event.preventDefault()}
        >
          {priority ? (
            <span className={`mail-priority-short ${priority}`}>
              {priorityLabels[priority].slice(0, 3)}
            </span>
          ) : (
            mailIcons.flag
          )}
        </summary>
        <div
          className="mail-priority-options"
          role="group"
          aria-label="Priorita"
        >
          {mailPriorities.map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={priority === value}
              onClick={() => choose(value)}
            >
              <span className={`mail-priority-swatch ${value}`} />
              {priorityLabels[value]}
            </button>
          ))}
          {priority && (
            <button type="button" onClick={() => choose(null)}>
              Zrušit označení
            </button>
          )}
        </div>
      </details>
      {isRealMail(mail) && (
        <DeleteMail
          mailId={mail.id}
          provider={mail.provider}
          icon
          conversationSize={conversationSize}
          onStart={onDeleteStart}
          onResult={(result) => {
            onResult(result);
            if (!result.error) onDeleted();
          }}
        />
      )}
    </div>
  );
}
