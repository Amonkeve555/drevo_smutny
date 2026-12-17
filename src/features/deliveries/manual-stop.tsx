"use client";
import { AddressInput } from "@/components/address-input";
import { useState } from "react";
import { Button } from "@/components/ui";
import { manualStopKinds, type ManualStop } from "@/domain/delivery-runs";

type Draft = Omit<ManualStop, "done">;
export const emptyManualStop = (): Draft => ({
  id: `ms-${crypto.randomUUID()}`,
  kind: "delivery",
  title: "",
  place: "",
  contact: "",
  phone: "",
  note: "",
});

/** Add or edit a stop that has no order (drop-off, pickup, errand). */
export function ManualStopForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: Draft;
  busy: boolean;
  onSave(stop: Draft): Promise<boolean>;
  onCancel(): void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (key: keyof Draft, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const valid = draft.title.trim() && draft.place.trim();
  return (
    <form
      className="delivery-manual-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (valid && (await onSave(draft))) onCancel();
      }}
    >
      <div
        className="delivery-segmented"
        role="radiogroup"
        aria-label="Typ zastávky"
      >
        {(Object.keys(manualStopKinds) as Draft["kind"][]).map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={draft.kind === kind}
            className={draft.kind === kind ? "active" : ""}
            onClick={() => setDraft((current) => ({ ...current, kind }))}
          >
            {manualStopKinds[kind]}
          </button>
        ))}
      </div>
      <label>
        Co se veze nebo vyzvedává
        <input
          value={draft.title}
          maxLength={120}
          required
          placeholder="Např. vyzvednout OSB desky"
          onChange={(event) => set("title", event.target.value)}
        />
      </label>
      <label>
        Adresa
        <AddressInput
          value={draft.place}
          maxLength={200}
          required
          placeholder="Ulice, město"
          onValueChange={(value) => set("place", value)}
        />
      </label>
      <div className="delivery-manual-row">
        <label>
          Kontakt
          <input
            value={draft.contact}
            maxLength={120}
            onChange={(event) => set("contact", event.target.value)}
          />
        </label>
        <label>
          Telefon
          <input
            type="tel"
            value={draft.phone}
            maxLength={40}
            onChange={(event) => set("phone", event.target.value)}
          />
        </label>
      </div>
      <label>
        Poznámka pro řidiče
        <textarea
          value={draft.note}
          maxLength={500}
          rows={2}
          onChange={(event) => set("note", event.target.value)}
        />
      </label>
      <div className="delivery-form-actions">
        <Button primary type="submit" disabled={busy || !valid}>
          Uložit zastávku
        </Button>
        <Button disabled={busy} onClick={onCancel}>
          Zrušit
        </Button>
      </div>
    </form>
  );
}

export function ManualStopCard({
  stop,
  index,
  count,
  blocked,
  movingLocked,
  onMove,
  onEdit,
  onDone,
  onRemove,
  extra,
}: {
  extra?: React.ReactNode;
  stop: ManualStop;
  index: number;
  count: number;
  blocked: boolean;
  movingLocked: boolean;
  onMove(index: number, direction: number): void;
  onEdit(): void;
  onDone(done: boolean): void;
  onRemove(): void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <article
      className={`delivery-stop delivery-stop-manual ${stop.done ? "done" : ""}`}
      aria-label={`Zastávka ${index + 1}: ${stop.title}`}
    >
      <div className="delivery-stop-top">
        <span className="delivery-number">{index + 1}</span>
        <div>
          <h4>{stop.place}</h4>
          <strong>{stop.title}</strong>
          {(stop.contact || stop.phone) && (
            <p>
              {stop.contact}
              {stop.contact && stop.phone && " · "}
              {stop.phone && <a href={`tel:${stop.phone}`}>{stop.phone}</a>}
            </p>
          )}
          {stop.note && <p>{stop.note}</p>}
        </div>
        <span className={`delivery-badge ${stop.done ? "" : "manual"}`}>
          {stop.done ? "Hotovo" : manualStopKinds[stop.kind]}
        </span>
      </div>
      <div className="delivery-stop-actions">
        <div
          className="delivery-move"
          role="group"
          aria-label={`Pořadí zastávky ${index + 1}`}
        >
          <Button
            aria-label={`Posunout zastávku ${index + 1} nahoru`}
            disabled={blocked || movingLocked || index === 0}
            onClick={() => onMove(index, -1)}
          >
            ↑
          </Button>
          <Button
            aria-label={`Posunout zastávku ${index + 1} dolů`}
            disabled={blocked || movingLocked || index === count - 1}
            onClick={() => onMove(index, 1)}
          >
            ↓
          </Button>
        </div>
        {!stop.done && (
          <Button disabled={blocked} onClick={onEdit}>
            Upravit
          </Button>
        )}
        {!stop.done &&
          (confirm ? (
            <>
              <Button disabled={blocked} onClick={onRemove}>
                Opravdu smazat
              </Button>
              <Button onClick={() => setConfirm(false)}>Ponechat</Button>
            </>
          ) : (
            <Button disabled={blocked} onClick={() => setConfirm(true)}>
              Smazat
            </Button>
          ))}
        <Button
          primary={!stop.done}
          disabled={blocked}
          onClick={() => onDone(!stop.done)}
        >
          {stop.done ? "Vrátit jako nehotové" : "Označit jako hotové"}
        </Button>
        {extra}
      </div>
    </article>
  );
}
