"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import type { DemoState } from "@/demo/schema";
import {
  isRealMail,
  markMailRead,
  mailPriorities,
  priorityLabels,
  setMailInquiry,
  setMailPriority,
  type MailFilters,
  type MailPriority,
} from "@/domain/mail-flags";

type Mail = DemoState["mails"][number];

const filterOptions = {
  priority: [
    ["all", "Priorita: vše"],
    ...mailPriorities.map((value) => [value, priorityLabels[value]]),
    ["none", "Bez priority"],
  ],
  read: [
    ["all", "Přečtení: vše"],
    ["unread", "Nepřečtené"],
    ["read", "Přečtené"],
  ],
  handled: [
    ["all", "Vyřízení: vše"],
    ["open", "Nevyřízené"],
    ["done", "Vyřízené (odpovězeno)"],
  ],
  inquiry: [
    ["all", "Poptávka: vše"],
    ["yes", "Poptávky"],
    ["no", "Bez poptávek"],
  ],
} as const;

/** Filters over the message list: priority, read, handled (replied) and inquiry. */
export function MailFiltersBar({
  filters,
  onChange,
}: {
  filters: MailFilters;
  onChange(filters: MailFilters): void;
}) {
  const active = Object.values(filters).some(
    (value) => value && value !== "all",
  );
  return (
    <div className="mail-filters" role="group" aria-label="Filtry zpráv">
      <input
        type="search"
        className="mail-search"
        aria-label="Hledat podle předmětu nebo odesílatele"
        placeholder="Hledat předmět nebo odesílatele…"
        value={filters.search ?? ""}
        onChange={(event) =>
          onChange({ ...filters, search: event.target.value })
        }
      />
      {(Object.keys(filterOptions) as (keyof typeof filterOptions)[]).map(
        (key) => (
          <select
            key={key}
            aria-label={`Filtr: ${filterOptions[key][0][1].split(":")[0]}`}
            className={`mail-filter${filters[key] && filters[key] !== "all" ? " active" : ""}`}
            value={filters[key] ?? "all"}
            onChange={(event) =>
              onChange({ ...filters, [key]: event.target.value })
            }
          >
            {filterOptions[key].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ),
      )}
      {active && (
        <button
          type="button"
          className="mail-filter-reset"
          onClick={() =>
            onChange({
              priority: "all",
              read: "all",
              handled: "all",
              inquiry: "all",
              search: "",
            })
          }
        >
          Zrušit filtry
        </button>
      )}
    </div>
  );
}

/** Actions for every selected message at once. Marks are one save; delete is one request. */
export function MailBulkBar({
  selected,
  onClear,
  onDeleteStart,
  onResult,
}: {
  selected: Mail[];
  onClear(): void;
  onDeleteStart(ids: string[]): void;
  onResult(result: { error?: string; notice?: string }): void;
}) {
  const repository = useDemoRepository();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const ids = selected.map((mail) => mail.id);
  const disabled = pending || repository.readOnly || !!repository.error;
  const realOnly = selected.length > 0 && selected.every(isRealMail);
  const mark = async (change: (state: DemoState, id: string) => DemoState) => {
    setPending(true);
    const result = await repository.update((state) =>
      ids
        .filter((id) => state.mails.some((mail) => mail.id === id))
        .reduce(change, state),
    );
    setPending(false);
    onResult({ error: result.error ?? "" });
  };
  const remove = async (trash: boolean) => {
    dialog.current?.close();
    onDeleteStart(ids);
    setPending(true);
    const result = await repository.executeMail({
      kind: "mail-delete-many",
      mailIds: ids,
      trash,
    });
    setPending(false);
    if (result.error) return onResult({ error: result.error });
    onClear();
    onResult({
      notice: trash
        ? `Smazáno ${ids.length} zpráv z aplikace a přesunuto do koše.`
        : `Smazáno ${ids.length} zpráv z aplikace. Ve schránce zůstaly.`,
    });
  };
  return (
    <div className="mail-bulk-bar" role="toolbar" aria-label="Hromadné akce">
      <strong>Vybráno {selected.length}</strong>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void mark((state, id) => markMailRead(state, id, true))}
      >
        Přečteno
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void mark((state, id) => markMailRead(state, id, false))}
      >
        Nepřečteno
      </button>
      <select
        aria-label="Nastavit prioritu"
        disabled={disabled}
        value=""
        onChange={(event) => {
          const value = event.target.value as MailPriority | "none";
          void mark((state, id) =>
            setMailPriority(state, id, value === "none" ? null : value),
          );
        }}
      >
        <option value="" disabled>
          Priorita…
        </option>
        {mailPriorities.map((value) => (
          <option key={value} value={value}>
            {priorityLabels[value]}
          </option>
        ))}
        <option value="none">Zrušit prioritu</option>
      </select>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          void mark((state, id) => setMailInquiry(state, id, true))
        }
      >
        Je poptávka
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          void mark((state, id) => setMailInquiry(state, id, false))
        }
      >
        Není poptávka
      </button>
      {repository.cloud && (
        <button
          type="button"
          className="danger"
          disabled={disabled || !realOnly}
          title={realOnly ? undefined : "Smazat lze jen e-maily ze schránky."}
          onClick={() => dialog.current?.showModal()}
        >
          Smazat…
        </button>
      )}
      <button type="button" className="mail-bulk-clear" onClick={onClear}>
        Zrušit výběr
      </button>
      <dialog
        ref={dialog}
        className="mail-send-dialog"
        aria-labelledby="mail-bulk-delete-title"
      >
        <h2 id="mail-bulk-delete-title">Smazat {selected.length} zpráv?</h2>
        <p>
          Smazané e-maily se už znovu nenačtou. Ze schránky je můžete přesunout
          do koše, odkud je lze ještě obnovit.
        </p>
        <div className="actions">
          <Button onClick={() => dialog.current?.close()}>Zrušit</Button>
          <Button onClick={() => void remove(false)}>
            Smazat jen z aplikace
          </Button>
          <Button primary onClick={() => void remove(true)}>
            Smazat i ze schránky (do koše)
          </Button>
        </div>
      </dialog>
    </div>
  );
}
