"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import {
  accessFindings,
  accessReviewSchema,
  retentionPolicy,
  reviewIntervalDays,
  type AccessCommand,
  type AccessReview,
} from "@/domain/access-review";
import { roleLabels, workspaceScopeSchema } from "@/domain/workspace-access";

const time = (value: string) =>
  new Date(value).toLocaleString("cs-CZ", { timeZone: "Europe/Prague" });

/** Owner-only overview of who can access the company, plus the reviewed retention run. */
export function AccessReviewSettings() {
  const repo = useDemoRepository();
  const [review, setReview] = useState<AccessReview | null>(null),
    [loadedAt, setLoadedAt] = useState(0),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reviewAck, setReviewAck] = useState(false),
    [retentionAck, setRetentionAck] = useState(false);
  const scopeValue = workspaceScopeSchema.safeParse({
    tenantId: repo.tenantId,
    selectionVersion: repo.selectionVersion,
  });
  const scope = scopeValue.success ? scopeValue.data : null;
  const tenant = repo.tenantId,
    selection = repo.selectionVersion,
    owner = repo.role === "owner";

  useEffect(() => {
    if (!repo.cloud || !repo.ready || !tenant || !selection || !owner) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const r = await fetch("/api/access", {
          cache: "no-store",
          headers: {
            "x-workspace-id": tenant,
            "x-workspace-selection": String(selection),
          },
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const next = accessReviewSchema.parse(await r.json());
        if (!controller.signal.aborted) {
          setReview(next);
          setLoadedAt(Date.now());
        }
      } catch {
        if (!controller.signal.aborted)
          setError("Přehled nelze načíst. Ověřte aktuální firmu a oprávnění.");
      }
    })();
    return () => controller.abort();
  }, [repo.cloud, repo.ready, tenant, selection, owner, refresh]);

  const send = async (command: AccessCommand, done: string) => {
    if (!scope) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, command }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.error ?? "Změnu nelze potvrdit.");
      setReview(accessReviewSchema.parse(data));
      setLoadedAt(Date.now());
      setReviewAck(false);
      setRetentionAck(false);
      setNotice(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Změnu nelze potvrdit.");
      setRefresh((v) => v + 1);
    } finally {
      setBusy(false);
    }
  };

  if (!repo.cloud)
    return (
      <Card>
        <p>Revize přístupů je dostupná v přihlášeném pracovním prostoru.</p>
      </Card>
    );
  if (repo.ready && !owner)
    return (
      <Card>
        <p>Revizi přístupů a uchovávání dat spravuje vlastník firmy.</p>
        <Link href="/settings">Zpět do nastavení</Link>
      </Card>
    );

  const findings = review ? accessFindings(review, loadedAt) : [];
  const c = review?.retention.candidates;
  const total = c ? c.invitations + c.documents + c.downloadEvents : 0;
  return (
    <section
      className="settings-workspace access-workspace"
      aria-label="Revize přístupů a uchovávání dat"
    >
      <div className="settings-section-heading">
        <div>
          <h2>Kdo má přístup k firmě</h2>
          <p className="settings-muted">
            Projděte členy a pozvánky, potvrďte kontrolu a ukliďte data, která
            už není potřeba držet. Role měníte v nastavení týmu.
          </p>
        </div>
        <Link className="button" href="/settings/team">
          Firma a tým
        </Link>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <p role="status" className="document-status">
        {notice}
      </p>
      {!review ? (
        <Card role="status">Načítání přehledu…</Card>
      ) : (
        <>
          <Card>
            <h3>Zjištění</h3>
            {findings.length === 0 ? (
              <p>Bez nálezů. Přístupy odpovídají poslední kontrole.</p>
            ) : (
              <ul className="access-findings">
                {findings.map((f) => (
                  <li key={f.text} className={`access-${f.level}`}>
                    {f.text}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <h3>Členové ({review.members.length})</h3>
            <div
              className="table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Členové firmy"
            >
              <table className="table access-table">
                <thead>
                  <tr>
                    <th>Účet</th>
                    <th>Role</th>
                    <th>E-mail</th>
                    <th>Poslední změna ve firmě</th>
                  </tr>
                </thead>
                <tbody>
                  {review.members.map((m) => (
                    <tr key={m.userId}>
                      <td>
                        {m.email ?? "Neznámý účet"}
                        {m.isMe && " (vy)"}
                      </td>
                      <td>{roleLabels[m.role]}</td>
                      <td>{m.emailVerified ? "Ověřený" : "Neověřený"}</td>
                      <td>
                        {m.lastActivityAt ? time(m.lastActivityAt) : "Žádná"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h4>Čekající pozvánky ({review.invitations.length})</h4>
            {review.invitations.length === 0 ? (
              <p className="settings-muted">Žádné.</p>
            ) : (
              <ul className="access-list">
                {review.invitations.map((i) => (
                  <li key={i.id}>
                    {i.email} · {roleLabels[i.role]} ·{" "}
                    {i.expired
                      ? `vypršela ${time(i.expiresAt)}`
                      : `platí do ${time(i.expiresAt)}`}
                  </li>
                ))}
              </ul>
            )}
            <form
              className="access-confirm"
              onSubmit={(e) => {
                e.preventDefault();
                void send(
                  {
                    kind: "confirm-review",
                    teamRevision: review.teamRevision,
                    confirmed: true,
                  },
                  "Kontrola přístupů je zaznamenaná.",
                );
              }}
            >
              <label>
                <input
                  type="checkbox"
                  checked={reviewAck}
                  onChange={(e) => setReviewAck(e.target.checked)}
                />
                Prošel(a) jsem seznam a všichni uvedení mají mít přístup se svou
                rolí.
              </label>
              <Button primary type="submit" disabled={busy || !reviewAck}>
                Potvrdit kontrolu přístupů
              </Button>
              <p className="settings-muted">
                Doporučujeme alespoň jednou za {reviewIntervalDays} dní. Pokud
                se tým mezitím změní, potvrzení se nepřijme.
              </p>
            </form>
            {review.reviews.length > 0 && (
              <>
                <h4>Poslední kontroly</h4>
                <ul className="access-list">
                  {review.reviews.map((r) => (
                    <li key={r.id}>
                      {time(r.reviewedAt)} · {r.reviewerEmail ?? "Bývalý člen"}{" "}
                      · členů: {r.memberCount}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <Card>
            <h3>Uchovávání dat</h3>
            <ul className="access-list">
              <li>
                Přijaté, zrušené a vypršelé pozvánky: smazat po{" "}
                {retentionPolicy.invitationDays} dnech.
              </li>
              <li>
                Záznam o smazaném dokumentu a jeho historie: smazat{" "}
                {retentionPolicy.deletedDocumentDays} dní po smazání (obsah
                souboru mizí už při smazání).
              </li>
              <li>
                Záznamy o stažení dokumentů: smazat po{" "}
                {retentionPolicy.downloadEventDays} dnech.
              </li>
              <li>
                Obchodní data, historie změn, správy týmu a schvalování se zatím
                nemažou.
              </li>
            </ul>
            <p>
              Teď k odstranění: {c!.invitations} pozvánek, {c!.documents}{" "}
              záznamů o smazaných dokumentech, {c!.downloadEvents} záznamů o
              stažení.
            </p>
            {total > 0 && (
              <form
                className="access-confirm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(
                    { kind: "apply-retention", expected: c!, confirmed: true },
                    "Staré záznamy byly odstraněny.",
                  );
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={retentionAck}
                    onChange={(e) => setRetentionAck(e.target.checked)}
                  />
                  Rozumím, že tyto záznamy se trvale odstraní a nepůjdou
                  obnovit.
                </label>
                <Button primary type="submit" disabled={busy || !retentionAck}>
                  Trvale odstranit {total} záznamů
                </Button>
              </form>
            )}
            {review.retention.runs.length > 0 && (
              <>
                <h4>Poslední úklidy</h4>
                <ul className="access-list">
                  {review.retention.runs.map((r) => (
                    <li key={r.id}>
                      {time(r.ranAt)} · {r.actorEmail ?? "Bývalý člen"} ·
                      pozvánky {r.invitations}, dokumenty {r.documents}, stažení{" "}
                      {r.downloadEvents}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
