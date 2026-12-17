"use client";
import { useState } from "react";
import { AddressInput } from "@/components/address-input";
import { Button } from "@/components/ui";

/**
 * Shows a departure point and lets the person change it. Saving an empty
 * value (or "Vrátit") falls back to `fallback`.
 */
export function OriginEditor({
  label,
  value,
  fallback,
  fallbackLabel,
  custom,
  blocked,
  onSave,
}: {
  label: string;
  value: string;
  /** What the point returns to when reset. */
  fallback: string;
  fallbackLabel: string;
  /** The value differs from the fallback. */
  custom: boolean;
  blocked: boolean;
  onSave(value: string): Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <div className="delivery-origin">
        <span>
          {label}: <strong>{value}</strong>
          {!custom && <small> ({fallbackLabel})</small>}
        </span>
        <span className="delivery-stop-actions">
          <Button
            disabled={blocked}
            aria-label={`Změnit: ${label}`}
            onClick={() => setDraft(custom ? value : "")}
          >
            Změnit
          </Button>
          {custom && (
            <Button disabled={blocked} onClick={() => void onSave("")}>
              Vrátit na {fallback}
            </Button>
          )}
        </span>
      </div>
    );
  return (
    <form
      className="delivery-origin delivery-origin-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave(draft)) setDraft(null);
      }}
    >
      <label>
        {label}
        <AddressInput
          value={draft}
          maxLength={200}
          placeholder={fallback}
          onValueChange={setDraft}
        />
      </label>
      <div className="delivery-form-actions">
        <Button primary type="submit" disabled={blocked}>
          Uložit výjezd
        </Button>
        <Button onClick={() => setDraft(null)}>Zrušit</Button>
      </div>
      <p className="delivery-muted">
        Prázdné pole = {fallbackLabel} ({fallback}).
      </p>
    </form>
  );
}
