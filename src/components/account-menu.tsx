"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAccount, useCloudStore } from "@/demo/cloud-provider";
import { Button } from "./ui";

export function AccountMenu() {
  const account = useAccount();
  const store = useCloudStore();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!pending && !root.current?.contains(event.target as Node))
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, pending]);
  if (!account) return null;
  const logout = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    const saved = await store?.flush();
    if (saved === false) {
      setSaveError(true);
      setPending(false);
      return;
    }
    form.current?.submit();
  };
  return (
    <div className="account-control" ref={root}>
      <Button
        ref={trigger}
        disabled={pending}
        className="account-trigger"
        aria-label="Účet – nabídka"
        aria-expanded={open}
        aria-controls="account-panel"
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
        </svg>
        <span>Účet</span>
      </Button>
      {open && (
        <div
          className="account-panel"
          id="account-panel"
          aria-label="Přihlášený účet"
        >
          <small>PŘIHLÁŠENÝ ÚČET</small>
          <strong>{account.email}</strong>
          <Link href="/settings/team">Firma a tým</Link>
          <Link href="/welcome">
            Úvodní stránka <span aria-hidden="true">↗</span>
          </Link>
          <form ref={form} action="/api/auth" method="post" onSubmit={logout}>
            <input type="hidden" name="action" value="logout" />
            <button type="submit" disabled={pending}>
              {pending ? "Odhlašuji…" : "Odhlásit se"}
              <span aria-hidden="true">↪</span>
            </button>
          </form>
          {saveError && (
            <div className="account-save-error">
              <p role="alert">
                Změny nejsou potvrzené. Před odhlášením si zkopírujte rozepsaný
                text.
              </p>
              <Button
                onClick={() => {
                  store?.allowDiscardAndLeave();
                  form.current?.submit();
                }}
              >
                Odhlásit bez uložení
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
