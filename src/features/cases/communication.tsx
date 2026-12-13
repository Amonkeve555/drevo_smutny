"use client";
import type { CaseViewProps } from "./types";
import { Button, Card } from "@/components/ui";
export function CaseCommunication({
  quoteId,
  mail,
  blocked,
  drafts,
  field,
  action,
  sourceLink,
}: CaseViewProps) {
  return (
    <>
      <Card>
        <div className="case-card-heading">
          <div>
            <div className="eyebrow">ZDROJOVÁ POPTÁVKA</div>
            <h3>{mail.subject}</h3>
            <small>
              {mail.from} / {mail.provider}
            </small>
          </div>
          {sourceLink}
        </div>
        <p className="case-message">{mail.body}</p>
      </Card>
      <Card>
        <h3>Návrh odpovědi</h3>
        <p className="case-muted">
          Odpověď je ukázková. Žádný skutečný e-mail nebude odeslán.
        </p>
        <label className="sr-only" htmlFor="caseDraft">
          Návrh odpovědi zákazníkovi
        </label>
        <textarea
          id="caseDraft"
          rows={6}
          maxLength={10000}
          value={drafts.reply ?? mail.draft}
          onChange={(event) =>
            field("reply", event.target.value, {
              kind: "reply",
              quoteId,
              value: event.target.value,
            })
          }
        />
        <div className="case-actions">
          <Button
            primary
            data-action="caseSend"
            disabled={blocked || !!mail.sent || !mail.draft.trim()}
            onClick={() =>
              action(
                "approve-reply",
                "Odpověď schválena. Odeslání pouze simulováno.",
              )
            }
          >
            {mail.sent ? "Odpověď schválena (demo)" : "Schválit odpověď (demo)"}
          </Button>
          <span className="case-muted">
            {mail.sent ? "Vyřízeno v ukázce" : "Čeká na odpověď"}
          </span>
        </div>
      </Card>
    </>
  );
}
