"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
import { useAccount } from "@/demo/cloud-provider";
import { useDemoRepository } from "@/demo/repository";
import { auditPageSchema, type AuditPage } from "@/server/audit/schema";
export function WorkspaceHistory() {
  const repository = useDemoRepository(),
    account = useAccount();
  const [result, setResult] = useState<{
    key: string;
    page: AuditPage | null;
    error: string;
  } | null>(null);
  const [cursors, setCursors] = useState<(number | null)[]>([null]),
    [refresh, setRefresh] = useState(0);
  const before = cursors.at(-1) ?? null;
  const requestKey = `${before}:${refresh}`;
  const page = result?.page ?? null;
  const error = result?.key === requestKey ? result.error : "";
  const loading =
    repository.cloud && repository.ready && result?.key !== requestKey;
  useEffect(() => {
    if (!repository.cloud || !repository.ready) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/audit${before === null ? "" : `?before=${before}`}`,
          {
            cache: "no-store",
            headers: {
              "x-workspace-id": repository.tenantId ?? "",
              "x-workspace-selection": String(repository.selectionVersion ?? 0),
            },
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          },
        );
        if (!response.ok)
          throw new Error("Historii nelze načíst. Zkuste to znovu.");
        const result = auditPageSchema.parse(await response.json());
        if (!controller.signal.aborted)
          setResult({ key: requestKey, page: result, error: "" });
      } catch {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key: requestKey,
            page: previous?.page ?? null,
            error: "Historii nelze načíst. Zkuste to znovu.",
          }));
      }
    })();
    return () => controller.abort();
  }, [
    repository.cloud,
    repository.ready,
    repository.tenantId,
    repository.selectionVersion,
    before,
    requestKey,
  ]);
  return (
    <section
      className="settings-workspace history-workspace"
      aria-label="Historie změn"
    >
      <div className="settings-section-heading">
        <div>
          <h2>Potvrzená uložení</h2>
          <p className="settings-muted">
            Přehled potvrzených uložení a účtů, které změny provedly. Historie
            začíná od zapnutí této funkce.
          </p>
        </div>
        <Link className="button" href="/settings">
          Zpět do nastavení
        </Link>
      </div>
      {!repository.cloud ? (
        <Card>
          <p>Historie změn je dostupná v přihlášeném pracovním prostoru.</p>
        </Card>
      ) : (
        <Card>
          {error && (
            <p role="alert" className="settings-muted">
              {error}
            </p>
          )}
          {error && page && (
            <p className="settings-muted">
              Zobrazen je naposledy načtený přehled.
            </p>
          )}
          {loading && <p role="status">Načítání historie…</p>}
          {!loading && !error && page?.items.length === 0 && (
            <p>Zatím nejsou zaznamenané žádné změny.</p>
          )}
          {!!page?.items.length && (
            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Potvrzená uložení"
            >
              <table className="table">
                <thead>
                  <tr>
                    <th>Čas</th>
                    <th>Provedl</th>
                    <th>Událost</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((item) => (
                    <tr key={item.revision}>
                      <td>
                        {new Date(item.recorded_at).toLocaleString("cs-CZ", {
                          timeZone: "Europe/Prague",
                        })}
                      </td>
                      <td>
                        {item.actor_id === account?.id
                          ? "Můj účet"
                          : item.actor_id
                            ? "Člen pracovního prostoru"
                            : "Systém"}
                      </td>
                      <td>Uložení č. {item.revision}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="actions">
            <Button
              disabled={loading}
              onClick={() => {
                setCursors([null]);
                setRefresh((value) => value + 1);
              }}
            >
              Načíst znovu
            </Button>
            <Button
              disabled={loading || cursors.length < 2}
              onClick={() => setCursors((previous) => previous.slice(0, -1))}
            >
              Novější změny
            </Button>
            <Button
              disabled={loading || !!error || !page?.nextBeforeRevision}
              onClick={() =>
                setCursors((previous) => [
                  ...previous,
                  page!.nextBeforeRevision,
                ])
              }
            >
              Starší změny
            </Button>
          </div>
        </Card>
      )}
    </section>
  );
}
