"use client";

import { useState } from "react";
import { Glyph } from "./graphics";
import { email, mailto } from "./site";

export function ContactLink({ navigation = false }: { navigation?: boolean }) {
  return (
    <a
      href={mailto}
      aria-haspopup="dialog"
      className={navigation ? "lp-contact" : "lp-button"}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        const dialog = document.getElementById("lp-message");
        if (!(dialog instanceof HTMLDialogElement)) return;
        event.preventDefault();
        dialog.showModal();
      }}
    >
      {navigation ? "Napiš nám" : "Pojďme to probrat"} <Glyph name="expand" />
    </a>
  );
}

export function ContactDialog() {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const draft = message.trim();

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(email);
      setStatus("Adresa je ve schránce.");
    } catch {
      setStatus("Označ adresu a zkopíruj ji ručně.");
    }
  }

  return (
    <dialog
      id="lp-message"
      aria-labelledby="lp-message-title"
      className="lp-message"
      onClose={() => setStatus("")}
    >
      <button
        type="button"
        className="lp-close"
        aria-label="Zavřít"
        onClick={(event) => event.currentTarget.closest("dialog")?.close()}
      >
        <Glyph name="close" />
      </button>
      <h2 id="lp-message-title">Pojďme to probrat</h2>
      <label htmlFor="lp-draft">Co ti v práci bere nejvíc času?</label>
      <textarea
        id="lp-draft"
        rows={4}
        maxLength={700}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Třeba každý den přepisuju objednávky z e-mailů do tabulky…"
      />
      <p>Zprávu si můžeš upravit a odeslat ve své poště.</p>
      <a
        className="lp-button"
        href={draft ? mailto + "&body=" + encodeURIComponent(draft) : mailto}
      >
        Otevřít e-mail <Glyph name="expand" />
      </a>
      <div className="lp-address">
        <span>{email}</span>
        <button type="button" onClick={copyAddress}>
          Kopírovat adresu
        </button>
      </div>
      <p role="status">{status}</p>
    </dialog>
  );
}
