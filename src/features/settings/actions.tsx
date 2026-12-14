"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import {
  actionListSchema,
  actionProposalSchema,
  actionPayloadSchema,
  actionStatusLabels,
  type ActionPayload,
  type ActionList,
  type ActionProposal,
  type ActionCommand,
} from "@/domain/action-approvals";
import {
  workspaceScopeSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
const initialPayload: ActionPayload = {
  sender: "obchod@example.test",
  recipient: "zakaznik@example.test",
  subject: "Ukázková odpověď",
  body: "Dobrý den, děkujeme za ukázkovou poptávku.",
};
const time = (value: string) =>
  new Date(value).toLocaleString("cs-CZ", { timeZone: "Europe/Prague" });
type Review = {
  kind: "approve" | "simulate" | "cancel" | "reconcile";
  id: string;
  version: number;
  hash: string;
  payload: ActionPayload;
  scope: WorkspaceScope;
};
export function ActionSettings() {
  const repo = useDemoRepository();
  const [list, setList] = useState<ActionList | null>(null),
    [detail, setDetail] = useState<ActionProposal | null>(null),
    [draft, setDraft] = useState<ActionPayload | null>(null),
    [baseVersion, setBaseVersion] = useState(0),
    [newId, setNewId] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [cursor, setCursor] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0),
    [review, setReview] = useState<Review | null>(null);
  const scopeValue = workspaceScopeSchema.safeParse({
    tenantId: repo.tenantId,
    selectionVersion: repo.selectionVersion,
  });
  const scope = scopeValue.success ? scopeValue.data : null;
  const tenant = repo.tenantId,
    selection = repo.selectionVersion;
  const headers = {
    "x-workspace-id": tenant ?? "",
    "x-workspace-selection": String(selection ?? 0),
  };
  const current = detail?.revisions[0];
  const [clockNow, setClockNow] = useState(0);
  const deadline =
    current?.job?.status === "running"
      ? current.job.leaseExpiresAt
      : current?.job?.nextAttemptAt;
  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(
      () => setClockNow(Date.now()),
      Math.max(0, Date.parse(deadline) - Date.now() + 20),
    );
    return () => clearTimeout(timer);
  }, [deadline]);
  const retryReady =
    !current?.job?.nextAttemptAt ||
    clockNow >= Date.parse(current.job.nextAttemptAt);
  const reconcileReady =
    current?.job?.status !== "running" ||
    (!!current.job.leaseExpiresAt &&
      clockNow >= Date.parse(current.job.leaseExpiresAt));
  const dirty =
    !!draft &&
    (!detail || JSON.stringify(draft) !== JSON.stringify(current?.payload));
  useEffect(() => {
    if (!repo.cloud || !repo.ready || !tenant || !selection) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const r = await fetch(
          `/api/actions${cursor ? `?before=${cursor}` : ""}`,
          {
            cache: "no-store",
            headers: {
              "x-workspace-id": tenant,
              "x-workspace-selection": String(selection),
            },
            signal: controller.signal,
          },
        );
        if (!r.ok) throw Error();
        const next = actionListSchema.parse(await r.json());
        if (!controller.signal.aborted) setList(next);
      } catch {
        if (!controller.signal.aborted)
          setError("Přehled nelze načíst. Ověřte aktuální firmu a oprávnění.");
      }
    })();
    return () => controller.abort();
  }, [repo.cloud, repo.ready, tenant, selection, cursor, refresh]);
  const open = async (id: string, discard = false) => {
    if (dirty && !discard) {
      setError(
        "Máte rozepsané změny. Před otevřením jiného návrhu si text zkopírujte nebo ho uložte.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(`/api/actions?id=${id}`, {
        cache: "no-store",
        headers,
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      const p = actionProposalSchema.parse(await r.json());
      setDetail(p);
      setDraft(null);
      setBaseVersion(p.version);
      setNewId("");
    } catch {
      setError("Návrh nelze načíst. Rozepsané změny zůstávají na obrazovce.");
    } finally {
      setBusy(false);
    }
  };
  const mutate = async (command: ActionCommand, reviewedScope = scope) => {
    if (!reviewedScope) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: reviewedScope, command }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error ?? "Změnu nelze potvrdit.");
      const p = actionProposalSchema.parse(data);
      setDetail(p);
      setDraft(null);
      setBaseVersion(p.version);
      setNewId("");
      setReview(null);
      setRefresh((v) => v + 1);
      setNotice("Stav byl potvrzen. Žádný skutečný e-mail nebyl odeslán.");
      return true;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Změnu nelze potvrdit. Rozepsané změny zůstávají na obrazovce.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const beginNew = () => {
    if (dirty) {
      setError(
        "Nejprve uložte rozepsaný návrh nebo jeho změny výslovně zahoďte.",
      );
      return;
    }
    setDetail(null);
    setBaseVersion(0);
    setNewId(crypto.randomUUID());
    setDraft({ ...initialPayload });
    setError("");
    setNotice("");
  };
  const requestReview = (kind: Review["kind"]) => {
    if (!detail || !current || !scope) return;
    setReview({
      kind,
      id: detail.id,
      version: detail.version,
      hash: current.hash,
      payload: current.payload,
      scope,
    });
  };
  if (!repo.cloud)
    return (
      <Card>
        <p>
          Schvalování a fronta jsou dostupné v přihlášeném pracovním prostoru.
        </p>
      </Card>
    );
  const blocked = busy || repo.readOnly || !!repo.error;
  const status = current?.job?.status ?? "draft";
  return (
    <section
      className="settings-workspace action-workspace"
      aria-label="Schvalování a fronta"
    >
      <div className="settings-section-heading">
        <div>
          <h2>Kontrola před provedením</h2>
          <p className="settings-muted">
            Připravte fiktivní e-mail, schvalte jeho přesný obsah a ověřte
            průchod frontou. Zatím jde pouze o simulaci.
          </p>
        </div>
        <Link className="button" href="/settings">
          Zpět do nastavení
        </Link>
      </div>
      {repo.readOnly && <p>Máte přístup pouze pro čtení.</p>}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="actions">
        <Button primary disabled={blocked || dirty} onClick={beginNew}>
          Nový ukázkový e-mail
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setError("");
            setCursor(null);
            setRefresh((v) => v + 1);
          }}
        >
          Načíst přehled
        </Button>
      </div>
      <Card>
        <h3>Návrhy a fronta</h3>
        {!list ? (
          <p role="status">Načítání přehledu…</p>
        ) : list.items.length === 0 ? (
          <p>Zatím tu nejsou žádné návrhy.</p>
        ) : (
          <div
            className="table-wrap"
            role="region"
            tabIndex={0}
            aria-label="Návrhy akcí"
          >
            <table className="table">
              <thead>
                <tr>
                  <th>Předmět</th>
                  <th>Příjemce</th>
                  <th>Stav</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Button
                        disabled={busy}
                        onClick={() => void open(item.id)}
                      >
                        {item.subject}
                      </Button>
                    </td>
                    <td>{item.recipient}</td>
                    <td>{actionStatusLabels[item.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="actions">
          <Button disabled={busy || !cursor} onClick={() => setCursor(null)}>
            Nejnovější návrhy
          </Button>
          <Button
            disabled={busy || !list?.nextBeforeId}
            onClick={() => setCursor(list!.nextBeforeId)}
          >
            Starší návrhy
          </Button>
        </div>
      </Card>
      {detail && current && (
        <Card>
          <div className="settings-section-heading">
            <h3>{current.payload.subject}</h3>
            <span>
              {actionStatusLabels[status]} · verze {detail.version}
            </span>
          </div>
          <dl className="action-addresses">
            <dt>Odesílatel</dt>
            <dd>{current.payload.sender}</dd>
            <dt>Příjemce</dt>
            <dd>{current.payload.recipient}</dd>
          </dl>
          <p className="action-body" tabIndex={0}>
            {current.payload.body}
          </p>
          {current.approval && (
            <p className="settings-muted">
              Schváleno {time(current.approval.approvedAt)} · platnost do{" "}
              {time(current.approval.expiresAt)}. Před provedením se oprávnění i
              platnost ověří znovu.
            </p>
          )}
          {status === "simulated" && (
            <p>
              Simulace byla dokončena. Počet pokusů: {current.job!.attempts}.
              Potvrzených simulovaných provedení: 1. Skutečné odeslání není
              zapnuté.
            </p>
          )}
          {status === "running" && (
            <p>
              Probíhá zpracování. Načtěte stav návrhu; po přerušení nejprve
              ověřte výsledek, než akci zopakujete.
            </p>
          )}
          {status === "uncertain" && (
            <p>
              Výsledek není potvrzený. Nejprve ověřte, zda se simulace provedla.
              Další pokus se sám nespustí.
            </p>
          )}
          {status === "failed" && (
            <p>
              {current.job?.nextAttemptAt
                ? `Další pokus je možný nejdříve ${time(current.job.nextAttemptAt)}. Celkem nejvýše tři pokusy.`
                : "Byl vyčerpán limit tří pokusů. Pro další zpracování připravte novou verzi k novému schválení."}
            </p>
          )}
          {status === "expired" && (
            <p>
              Platnost schválení vypršela. Pro další simulaci připravte a znovu
              schvalte novou verzi.
            </p>
          )}
          {status === "blocked" && (
            <p>
              Schvalující účet už nemá oprávnění. Připravte novou verzi k novému
              schválení.
            </p>
          )}
          <div className="actions">
            <Button
              disabled={
                blocked ||
                !!draft ||
                status === "running" ||
                status === "uncertain"
              }
              onClick={() => {
                setDraft({ ...current.payload });
                setBaseVersion(detail.version);
              }}
            >
              Upravit jako novou verzi
            </Button>
            {!current.approval && (
              <Button
                primary
                disabled={blocked || !!draft}
                onClick={() => requestReview("approve")}
              >
                Zkontrolovat a schválit
              </Button>
            )}
            {(status === "queued" ||
              (status === "failed" && !!current.job?.nextAttemptAt)) && (
              <>
                <Button
                  primary
                  disabled={
                    blocked || !!draft || (status === "failed" && !retryReady)
                  }
                  onClick={() => requestReview("simulate")}
                >
                  {status === "failed"
                    ? "Opakovat simulaci"
                    : "Spustit simulaci"}
                </Button>
                <Button
                  disabled={blocked || !!draft}
                  onClick={() => requestReview("cancel")}
                >
                  Zrušit čekající akci
                </Button>
              </>
            )}
            {(status === "uncertain" || status === "running") && (
              <Button
                disabled={blocked || !!draft || !reconcileReady}
                onClick={() => requestReview("reconcile")}
              >
                Ověřit výsledek
              </Button>
            )}
            <Button
              disabled={busy || !!draft}
              onClick={() => void open(detail.id)}
            >
              Načíst stav návrhu
            </Button>
          </div>
          <details>
            <summary>Verze a historie</summary>
            {!!detail.attemptHistory.length && (
              <ul aria-label="Pokusy o zpracování">
                {detail.attemptHistory.map((h) => (
                  <li key={`${h.version}:${h.attempt}`}>
                    Verze {h.version} · pokus {h.attempt} ·{" "}
                    {
                      {
                        running: "Probíhá",
                        simulated: "Simulace potvrzena",
                        failed: "Neúspěšný pokus",
                        uncertain: "Nejistý výsledek",
                        stopped: "Zastaveno",
                      }[h.outcome]
                    }{" "}
                    · {time(h.startedAt)}
                  </li>
                ))}
              </ul>
            )}
            <ul>
              {detail.revisions.map((v) => (
                <li key={v.version}>
                  Verze {v.version} ·{" "}
                  {actionStatusLabels[v.job?.status ?? "draft"]} ·{" "}
                  {time(v.createdAt)}
                </li>
              ))}
            </ul>
            <ul>
              {detail.events.map((e) => (
                <li key={e.id}>
                  {time(e.recordedAt)} ·{" "}
                  {
                    {
                      created: "Vytvoření návrhu",
                      edited: "Nová verze",
                      "approved-queued": "Schválení a zařazení do fronty",
                      simulated: "Dokončení simulace",
                      cancelled: "Zrušení čekající verze",
                      expired: "Vypršení schválení",
                      blocked: "Odebrané oprávnění",
                      started: "Zahájení pokusu",
                      "retry-scheduled": "Naplánování dalšího pokusu",
                      "retry-exhausted": "Vyčerpání limitu pokusů",
                      uncertain: "Nepotvrzený výsledek",
                      reconciled: "Ověření dřívějšího provedení",
                    }[e.kind]
                  }{" "}
                  · verze {e.version}
                </li>
              ))}
            </ul>
          </details>
        </Card>
      )}
      {draft && (
        <Card>
          <h3>
            {detail ? `Úprava verze ${baseVersion}` : "Nový ukázkový e-mail"}
          </h3>
          <p className="settings-muted">
            Používejte pouze fiktivní údaje. Změna obsahu vytvoří novou verzi
            bez schválení. Dříve schválený čekající návrh se zruší.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const p = actionPayloadSchema.safeParse(draft);
              if (!p.success) {
                setError("Vyplňte platné adresy, předmět a text.");
                return;
              }
              void mutate(
                detail
                  ? {
                      kind: "edit",
                      id: detail.id,
                      expectedVersion: baseVersion,
                      payload: p.data,
                    }
                  : { kind: "create", id: newId, payload: p.data },
              );
            }}
          >
            <label>
              Odesílatel
              <input
                type="email"
                value={draft.sender}
                onChange={(e) => setDraft({ ...draft, sender: e.target.value })}
                required
                maxLength={320}
                disabled={blocked}
              />
            </label>
            <label>
              Příjemce
              <input
                type="email"
                value={draft.recipient}
                onChange={(e) =>
                  setDraft({ ...draft, recipient: e.target.value })
                }
                required
                maxLength={320}
                disabled={blocked}
              />
            </label>
            <label>
              Předmět
              <input
                value={draft.subject}
                onChange={(e) =>
                  setDraft({ ...draft, subject: e.target.value })
                }
                required
                maxLength={200}
                disabled={blocked}
              />
            </label>
            <div className="action-field">
              <label htmlFor="action-body-draft">Text e-mailu</label>
              <textarea
                id="action-body-draft"
                rows={8}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                required
                maxLength={10000}
                disabled={blocked}
              />
            </div>
            <div className="actions">
              <Button primary type="submit" disabled={blocked}>
                {busy
                  ? "Ukládání…"
                  : detail
                    ? "Uložit novou verzi"
                    : "Uložit návrh"}
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  if (detail) void open(detail.id, true);
                  else {
                    setDraft(null);
                    setNewId("");
                    setError("");
                  }
                }}
              >
                Zahodit rozepsané změny
              </Button>
            </div>
          </form>
        </Card>
      )}
      {review && (
        <ActionReview
          review={review}
          busy={busy}
          error={error}
          onClose={() => setReview(null)}
          onConfirm={() =>
            void mutate(
              {
                kind: review.kind,
                id: review.id,
                expectedVersion: review.version,
                expectedHash: review.hash,
                confirmed: true,
              },
              review.scope,
            )
          }
        />
      )}
    </section>
  );
}
function ActionReview({
  review,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  review: Review;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  const title =
    review.kind === "approve"
      ? "Schválit přesný obsah"
      : review.kind === "reconcile"
        ? "Ověřit výsledek této verze"
        : review.kind === "simulate"
          ? "Provést simulaci schválené verze"
          : "Zrušit čekající verzi";
  return (
    <dialog
      ref={dialog}
      className="action-review"
      aria-labelledby="action-review-title"
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex="0"]',
          ),
        );
        const first = controls[0],
          last = controls.at(-1);
        if (!first) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="action-review-title">{title}</h2>
      <p>Verze {review.version} · pouze simulace, bez skutečného odeslání.</p>
      <dl className="action-addresses">
        <dt>Odesílatel</dt>
        <dd>{review.payload.sender}</dd>
        <dt>Příjemce</dt>
        <dd>{review.payload.recipient}</dd>
        <dt>Předmět</dt>
        <dd>{review.payload.subject}</dd>
      </dl>
      <p className="action-body" tabIndex={0}>
        {review.payload.body}
      </p>
      {review.kind === "approve" && (
        <p>
          Schválení platí 15 minut. Uloží se pouze pro tento obsah a firmu.
          Úprava vyžaduje nové schválení.
        </p>
      )}
      <label className="action-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />{" "}
        Zkontroloval(a) jsem adresy a celý text a potvrzuji tuto akci.
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button primary disabled={busy || !confirmed} onClick={onConfirm}>
          {review.kind === "approve"
            ? "Schválit a zařadit (demo)"
            : review.kind === "reconcile"
              ? "Potvrdit ověření výsledku"
              : review.kind === "simulate"
                ? "Potvrdit simulaci"
                : "Potvrdit zrušení"}
        </Button>
        <Button disabled={busy} onClick={onClose}>
          Zpět bez změny
        </Button>
      </div>
    </dialog>
  );
}
