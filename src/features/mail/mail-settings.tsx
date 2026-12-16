"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import {
  gmailPrimaryOnly,
  suggestImapHost,
  suggestSmtpHost,
} from "@/domain/mail-sync";
import { GmailGuide } from "./gmail-guide";

type Connection = {
  mailboxId: string;
  imapHost: string;
  smtpHost?: string | null;
  username: string;
  connectedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
};
const time = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("cs-CZ", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "zatím ne";

const outlookResults: Record<string, { ok: boolean; text: string }> = {
  connected: {
    ok: true,
    text: "Outlook je připojený. Nové zprávy načtete tlačítkem Načíst nové e-maily.",
  },
  "read-only": {
    ok: true,
    text: "Outlook je připojený jen pro čtení: vaše firma má vypnuté odesílání přes SMTP. Správce Microsoft 365 ho může pro schránku zapnout (Authenticated SMTP), pak schránku připojte znovu.",
  },
  cancelled: { ok: false, text: "Přihlášení přes Microsoft bylo zrušeno." },
  admin: {
    ok: false,
    text: "Vaše firma vyžaduje, aby aplikaci nejdřív schválil správce Microsoft 365. Pošlete mu odkaz níže.",
  },
  "admin-ok": {
    ok: true,
    text: "Správce aplikaci schválil. Teď se můžete přihlásit přes Microsoft.",
  },
  imap: {
    ok: false,
    text: "Přihlášení proběhlo, ale schránka nepovoluje čtení přes IMAP. Správce Microsoft 365 ho musí pro schránku zapnout.",
  },
  expired: {
    ok: false,
    text: "Přihlášení vypršelo nebo bylo zahájeno v jiném okně či firmě. Zkuste to znovu.",
  },
  owner: { ok: false, text: "Schránku může připojit jen vlastník firmy." },
  disabled: {
    ok: false,
    text: "Přihlášení přes Microsoft zatím není na serveru zapnuté.",
  },
  error: {
    ok: false,
    text: "Outlook se nepodařilo připojit. Zkuste to znovu.",
  },
};

/** Owner connects the company's existing mailbox over IMAP (read-only). */
export function MailSettings() {
  const repository = useDemoRepository();
  const [status, setStatus] = useState<{
    enabled: boolean;
    connections: Connection[];
    microsoft?: { adminConsentUrl: string } | null;
  } | null>(null);
  // Result of "Přihlásit přes Microsoft": a fixed code in the address after returning.
  const outlook = useSearchParams().get("outlook");
  const [loadError, setLoadError] = useState("");
  const [address, setAddress] = useState(""),
    [label, setLabel] = useState(""),
    [imapHost, setImapHost] = useState(""),
    [hostTouched, setHostTouched] = useState(false),
    [smtpHost, setSmtpHost] = useState(""),
    [smtpTouched, setSmtpTouched] = useState(false),
    [smtpPort, setSmtpPort] = useState<465 | 587>(465),
    [username, setUsername] = useState(""),
    [userTouched, setUserTouched] = useState(false),
    [password, setPassword] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const refresh = useCallback(
    () =>
      fetch("/api/mail", { cache: "no-store" })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          setStatus(data);
          setLoadError("");
        })
        .catch((reason) =>
          setLoadError(
            reason instanceof Error && reason.message
              ? reason.message
              : "Stav schránek nelze načíst.",
          ),
        ),
    [],
  );
  const cloud = repository.cloud;
  useEffect(() => {
    if (cloud)
      fetch("/api/mail", { cache: "no-store" })
        .then((response) => response.json())
        .then((data) =>
          data && Array.isArray(data.connections)
            ? setStatus(data)
            : setLoadError(data?.error ?? "Stav schránek nelze načíst."),
        )
        .catch(() => setLoadError("Stav schránek nelze načíst."));
  }, [cloud]);
  const run = async (
    command: Parameters<typeof repository.executeMail>[0],
    success: string,
  ) => {
    setPending(true);
    setError("");
    setNotice("");
    const result = await repository.executeMail(command);
    setPending(false);
    if (result.error) setError(result.error);
    else setNotice(success);
    await refresh();
    return !result.error;
  };
  if (!repository.cloud)
    return (
      <Card>
        <p>Připojení e-mailu je dostupné jen v přihlášené cloudové verzi.</p>
      </Card>
    );
  const owner = repository.role === "owner";
  const mailboxes = (repository.state.mailboxes ?? []).filter(
    (box) =>
      box.connection === "connected" ||
      status?.connections.some((c) => c.mailboxId === box.id),
  );
  return (
    <section className="settings-workspace mail-settings">
      <Card>
        <h2>Jak to funguje</h2>
        <ul>
          <li>
            Aplikace se ke schránce přihlásí přes standardní protokol IMAP a
            načte nové zprávy z Doručené pošty za posledních 14 dní.
          </li>
          <li>
            Poštu jen čte: na serveru nic nemaže, nepřesouvá ani neoznačuje jako
            přečtené. Odpověď odešle až poté, co ji zkontrolujete a potvrdíte.
          </li>
          <li>
            Použijte <strong>heslo pro aplikace</strong>, ne hlavní heslo k
            účtu. U Seznamu ho najdete v nastavení účtu pod Zabezpečení, u
            Gmailu v Účtu Google pod Zabezpečení. Heslo se ukládá šifrovaně a už
            se nikde nezobrazí.
          </li>
          <li>
            Outlook a Microsoft 365 heslo nepovolují. Tyto schránky připojíte
            tlačítkem <strong>Přihlásit přes Microsoft</strong> níže.
          </li>
        </ul>
      </Card>
      <GmailGuide />
      <div role="status">
        {outlook && outlookResults[outlook] && (
          <p
            className={
              outlookResults[outlook].ok ? "settings-notice" : "settings-error"
            }
          >
            {outlookResults[outlook].text}
          </p>
        )}
        {(error || loadError) && (
          <p className="settings-error">{error || loadError}</p>
        )}
        {notice && <p className="settings-notice">{notice}</p>}
      </div>
      <Card>
        <h2>Připojené schránky</h2>
        {mailboxes.length ? (
          <ul className="mail-settings-list">
            {mailboxes.map((box) => {
              const info = status?.connections.find(
                (c) => c.mailboxId === box.id,
              );
              return (
                <li key={box.id}>
                  <div>
                    <strong>{box.label}</strong> · {box.address}
                    <p className="settings-muted">
                      {box.connection === "connected"
                        ? info
                          ? `Čtení ${info.imapHost} · odesílání ${info.smtpHost ?? "nenastaveno, připojte znovu"} · poslední načtení ${time(info.lastSyncAt)}`
                          : "Chybí přihlašovací údaje, připojte schránku znovu."
                        : "Odpojeno. Stažené zprávy zůstávají v aplikaci."}
                    </p>
                    {info?.lastError && (
                      <p className="settings-error">{info.lastError}</p>
                    )}
                    {box.connection === "connected" &&
                      info &&
                      /(^|\.)(gmail|googlemail)\.com$/.test(info.imapHost) && (
                        <label className="mail-settings-option">
                          <input
                            type="checkbox"
                            role="switch"
                            className="mail-switch-input"
                            disabled={!owner || pending}
                            checked={gmailPrimaryOnly(repository.state, box.id)}
                            onChange={(event) =>
                              void run(
                                {
                                  kind: "mail-sync-settings",
                                  mailboxId: box.id,
                                  gmailPrimaryOnly: event.target.checked,
                                },
                                event.target.checked
                                  ? "Načítají se jen e-maily ze záložky Hlavní."
                                  : "Načítají se e-maily ze všech záložek.",
                              )
                            }
                          />
                          <span className="mail-switch" aria-hidden="true" />
                          <span>
                            Načítat jen záložku Hlavní
                            <small>
                              Bez Promoakcí, Sociálních sítí, Aktualizací a Fór
                            </small>
                          </span>
                        </label>
                      )}
                  </div>
                  {owner && box.connection === "connected" && (
                    <Button
                      disabled={pending}
                      onClick={() =>
                        void run(
                          { kind: "mail-disconnect", mailboxId: box.id },
                          "Schránka byla odpojena. Heslo bylo smazáno.",
                        )
                      }
                    >
                      Odpojit
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="settings-muted">Zatím není připojená žádná schránka.</p>
        )}
        {mailboxes.some((box) => box.connection === "connected") &&
          !repository.readOnly && (
            <Button
              primary
              disabled={pending}
              onClick={() =>
                void (async () => {
                  setPending(true);
                  setError("");
                  setNotice("");
                  const result = await repository.executeMail({
                    kind: "mail-sync",
                  });
                  setPending(false);
                  if (result.error) setError(result.error);
                  else
                    setNotice(
                      `Načteno nových zpráv: ${Number(result.report.added ?? 0)}.`,
                    );
                  await refresh();
                })()
              }
            >
              {pending ? "Pracuji…" : "Načíst nové e-maily"}
            </Button>
          )}
      </Card>
      {owner && (
        <Card className="mail-microsoft">
          <h2>Outlook a Microsoft 365</h2>
          <p>
            Přihlásíte se přímo u Microsoftu a potvrdíte, že aplikace smí číst a
            odesílat poštu. Heslo aplikace nevidí; uloží se jen šifrovaný
            přístupový klíč, který můžete kdykoli zrušit odpojením schránky.
          </p>
          {status?.microsoft ? (
            <>
              <a className="button primary" href="/api/mail/microsoft/start">
                Přihlásit přes Microsoft
              </a>
              <details className="mail-microsoft-admin">
                <summary>
                  Firemní účet hlásí, že je potřeba souhlas správce?
                </summary>
                <p>
                  Pošlete správci Microsoft 365 ve vaší firmě tento odkaz. Po
                  přihlášení aplikaci jednou schválí pro celou firmu a pak se
                  připojíte běžně.
                </p>
                <input
                  readOnly
                  aria-label="Odkaz pro správce"
                  value={status.microsoft.adminConsentUrl}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </details>
            </>
          ) : (
            status && (
              <p className="settings-error">
                Přihlášení přes Microsoft zatím není na serveru zapnuté.
              </p>
            )
          )}
        </Card>
      )}
      {owner ? (
        <Card className="purchase-form">
          <h2>Připojit schránku</h2>
          {status && !status.enabled && (
            <p className="settings-error">
              Připojení e-mailu zatím není na serveru zapnuté (chybí šifrovací
              klíč). Kontaktujte správce.
            </p>
          )}
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const ok = await run(
                {
                  kind: "mail-connect",
                  address: address.trim(),
                  label: label.trim() || undefined,
                  imapHost: imapHost.trim(),
                  smtpHost: smtpHost.trim(),
                  smtpPort,
                  username: username.trim(),
                  password,
                },
                "Schránka je připojená. Nové zprávy načtete tlačítkem Načíst nové e-maily.",
              );
              setPassword("");
              if (ok) {
                setAddress("");
                setLabel("");
                setImapHost("");
                setSmtpHost("");
                setUsername("");
                setHostTouched(false);
                setSmtpTouched(false);
                setUserTouched(false);
              }
            }}
          >
            <fieldset disabled={pending || status?.enabled === false}>
              <label>
                E-mailová adresa
                <input
                  type="email"
                  required
                  maxLength={320}
                  autoComplete="off"
                  value={address}
                  onChange={(event) => {
                    const value = event.target.value;
                    setAddress(value);
                    if (!hostTouched) {
                      setImapHost(suggestImapHost(value));
                      if (!smtpTouched)
                        setSmtpHost(suggestSmtpHost(suggestImapHost(value)));
                    }
                    if (!userTouched) setUsername(value.trim());
                  }}
                  placeholder="poptavky@firma.cz"
                />
              </label>
              <label>
                Název schránky (nepovinné)
                <input
                  maxLength={200}
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Například Poptávky"
                />
              </label>
              <label>
                Server IMAP
                <input
                  required
                  maxLength={253}
                  autoComplete="off"
                  value={imapHost}
                  onChange={(event) => {
                    setHostTouched(true);
                    setImapHost(event.target.value);
                    if (!smtpTouched)
                      setSmtpHost(suggestSmtpHost(event.target.value));
                  }}
                  placeholder="imap.seznam.cz"
                />
              </label>
              <label>
                Server SMTP (odesílání)
                <input
                  required
                  maxLength={253}
                  autoComplete="off"
                  value={smtpHost}
                  onChange={(event) => {
                    setSmtpTouched(true);
                    setSmtpHost(event.target.value);
                  }}
                  placeholder="smtp.seznam.cz"
                />
              </label>
              <label>
                Zabezpečení odesílání
                <select
                  value={smtpPort}
                  onChange={(event) =>
                    setSmtpPort(event.target.value === "587" ? 587 : 465)
                  }
                >
                  <option value={465}>Port 465 (SSL/TLS)</option>
                  <option value={587}>Port 587 (STARTTLS)</option>
                </select>
              </label>
              <label>
                Uživatelské jméno
                <input
                  required
                  maxLength={320}
                  autoComplete="off"
                  value={username}
                  onChange={(event) => {
                    setUserTouched(true);
                    setUsername(event.target.value);
                  }}
                />
              </label>
              <label>
                Heslo pro aplikace
                <input
                  type="password"
                  required
                  maxLength={500}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <p className="settings-muted">
                Připojení probíhá zabezpečeně (čtení port 993, TLS). Nejdřív
                ověříme čtení i odesílání, teprve potom se schránka uloží.
              </p>
              <Button primary type="submit">
                {pending ? "Ověřuji…" : "Ověřit a připojit"}
              </Button>
            </fieldset>
          </form>
        </Card>
      ) : (
        <Card>
          <p className="settings-muted">
            Schránky připojuje a odpojuje vlastník firmy.
          </p>
        </Card>
      )}
    </section>
  );
}
