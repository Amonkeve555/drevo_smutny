"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import { normalizeCaseState } from "@/demo/case-adapter";
import {
  deliveryRows,
  deliverySignature,
  type DeliveryCommand,
} from "@/domain/deliveries";
import { StopCard } from "./stop-card";
import { DistanceForm } from "./distance-form";
export function Deliveries() {
  const repository = useDemoRepository(),
    params = useSearchParams();
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all");
  const [distance, setDistance] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const state = normalizeCaseState(repository.state),
    rows = deliveryRows(state),
    route = state.routeOrderIds!;
  const stops = route.map((id) => rows.find((row) => row.id === id)!);
  const movingLocked = stops.some((row) => row.order.status === "V rozvozu");
  const blocked =
    busy || !!repository.error || repository.readOnly || distance !== null;
  useEffect(() => {
    if (distance === null) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [distance]);
  useEffect(() => {
    if (error)
      document
        .querySelector(".delivery-error")
        ?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const run = async (command: DeliveryCommand) => {
    if (busy || repository.error) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await repository.executeDelivery(command);
      if (result.error) {
        setError(result.error);
        return false;
      }
      setNotice(
        command.kind === "delivery-complete"
          ? "Doručení potvrzeno (demo). Zakázka byla odebrána z plánu."
          : command.kind === "delivery-dispatch"
            ? "Rozvoz zahájen pouze v demo režimu."
            : "Plán rozvozu uložen.",
      );
      if (command.kind === "delivery-distance") setDistance(null);
      return true;
    } finally {
      setBusy(false);
    }
  };
  const move = (index: number, direction: number) => {
    const next = [...route];
    [next[index], next[index + direction]] = [
      next[index + direction],
      next[index],
    ];
    void run({ kind: "delivery-reorder", orderIds: next, expected: route });
  };
  const needle = query.trim().toLocaleLowerCase("cs");
  const visible = rows.filter(
    (row) =>
      (filter === "all" || row.order.status === filter) &&
      (!needle ||
        [
          row.order.name,
          row.order.customer,
          row.order.place,
          row.quote?.id ?? "",
        ].some((text) => text.toLocaleLowerCase("cs").includes(needle))),
  );
  if (!repository.ready) return <Card role="status">Načítání rozvozů…</Card>;
  return (
    <section className="deliveries-workspace" aria-label="Plánování rozvozů">
      <div className="delivery-hero">
        <div>
          <div className="eyebrow">OD SKLADU K ZÁKAZNÍKOVI</div>
          <h2>Rozvozy v jasném pořadí</h2>
          <p>Připravené zakázky, ruční plán a doručení na jednom místě.</p>
        </div>
        <span className="delivery-demo">Fiktivní rozvozy · ruční plán</span>
      </div>
      <div className="delivery-metrics">
        {[
          ["V plánu", stops.length],
          [
            "K zařazení",
            rows.filter((row) => row.canPlan && !row.planned).length,
          ],
          [
            "V rozvozu",
            rows.filter((row) => row.order.status === "V rozvozu").length,
          ],
          [
            "Dokončeno",
            rows.filter((row) => row.order.status === "Dokončeno").length,
          ],
        ].map(([label, count]) => (
          <Card key={label} className="delivery-metric">
            <span>{label}</span>
            <strong>{count}</strong>
          </Card>
        ))}
      </div>
      <div className="delivery-feedback">
        {error && (
          <p className="delivery-error" role="alert">
            {error}
          </p>
        )}
        <p className="delivery-notice" role="status">
          {notice}
        </p>
      </div>
      {distance !== null && (
        <p className="delivery-warning">
          Nejdřív uložte nebo zahoďte změnu vzdálenosti, potom pokračujte v
          úpravách zastávek.
        </p>
      )}
      <div className="delivery-layout">
        <Card className="delivery-plan">
          <div className="delivery-heading">
            <div>
              <div className="eyebrow">ROZVOZOVÝ PLÁN</div>
              <h3>Zastávky a pořadí</h3>
            </div>
            <span className="delivery-muted">Výjezd: Sivice</span>
          </div>
          <p className="delivery-muted">
            Zastávky řaďte šipkami. Zahájení i doručení potvrzujete pro každou
            zakázku zvlášť.
          </p>
          {movingLocked && (
            <p className="delivery-warning">
              Probíhá rozvoz. Pořadí teď nelze měnit a rozváženou zastávku nelze
              odebrat.
            </p>
          )}
          {stops.map((row, index) => (
            <StopCard
              key={row.id}
              row={row}
              index={index}
              count={stops.length}
              blocked={blocked}
              movingLocked={movingLocked}
              selected={params.get("order") === row.id}
              onRun={run}
              onMove={move}
            />
          ))}
          {!stops.length && (
            <div className="delivery-empty">
              <h4>Plán je zatím prázdný</h4>
              <p>
                Vyberte připravenou zakázku v přehledu níže a přidejte ji do
                plánu.
              </p>
            </div>
          )}
        </Card>
        <DistanceForm
          km={state.km}
          draft={distance}
          busy={busy}
          error={!!repository.error || repository.readOnly}
          places={stops.map((row) => row.order.place)}
          onChange={setDistance}
          onSave={() =>
            run({
              kind: "delivery-distance",
              value: distance ?? String(state.km),
            })
          }
          onReset={() => {
            setDistance(null);
            setError("");
          }}
        />
      </div>
      <Card className="delivery-orders">
        <div className="delivery-heading">
          <div>
            <h3>Zakázky k rozvozu</h3>
            <p className="delivery-muted">
              Zařadit lze připravené zakázky s místem dodání. Materiál ověřte v
              detailu zakázky.
            </p>
          </div>
          <span className="delivery-muted">
            {visible.length} z {rows.length}
          </span>
        </div>
        <div className="delivery-filters">
          <label>
            Hledat zakázku
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Zákazník, místo nebo číslo zakázky…"
            />
          </label>
          <label>
            Stav zakázky
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">Všechny stavy</option>
              {[
                "Přijato",
                "Čeká na sklad",
                "Připraveno",
                "V rozvozu",
                "Dokončeno",
              ].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>
        {params.has("order") &&
          !rows.some((row) => row.id === params.get("order")) && (
            <p className="delivery-warning">
              Vybraná zakázka není v tomto pracovním prostoru dostupná.
            </p>
          )}
        <div
          className="delivery-table-scroll"
          role="region"
          tabIndex={0}
          aria-label="Zakázky k rozvozu, tabulku lze posouvat vodorovně"
        >
          <table className="table">
            <thead>
              <tr>
                <th>Zakázka</th>
                <th>Místo dodání</th>
                <th>Stav</th>
                <th>Plán</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr
                  key={row.id}
                  className={params.get("order") === row.id ? "selected" : ""}
                >
                  <td>
                    <Link href={row.href}>{row.order.customer}</Link>
                    <small>{row.order.name}</small>
                    {!row.quote && <small>Samostatná objednávka</small>}
                  </td>
                  <td>
                    {row.order.place || "Místo není zadané"}
                    {row.problem && (
                      <small className="delivery-warning-text">
                        {row.problem}
                      </small>
                    )}
                  </td>
                  <td>
                    <span className="delivery-badge">{row.order.status}</span>
                  </td>
                  <td>
                    {row.planned ? (
                      <span className="delivery-planned">
                        V plánu · {route.indexOf(row.id) + 1}.
                      </span>
                    ) : row.order.status === "Dokončeno" ? (
                      <span className="delivery-muted">Doručeno</span>
                    ) : (
                      <Button
                        disabled={blocked || !row.canPlan}
                        onClick={() =>
                          run({
                            kind: "delivery-add",
                            orderId: row.id,
                            expected: deliverySignature(row.order),
                          })
                        }
                        aria-label={`Zařadit do plánu ${row.order.customer}`}
                      >
                        Zařadit do plánu
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="delivery-empty">
            <h4>Žádné odpovídající zakázky</h4>
            <Button
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Zrušit filtry
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
