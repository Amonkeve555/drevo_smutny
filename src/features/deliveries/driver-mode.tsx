"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { DemoState } from "@/demo/schema";
import {
  deliverySignature,
  type DeliveryCommand,
  type DeliveryRow,
} from "@/domain/deliveries";
import { runStops } from "@/domain/delivery-runs";
import { telHref, type DriverSheet } from "@/domain/driver-sheet";
import { kmInput } from "@/domain/mapy";
import { ProofPanel } from "./proof-panel";

/**
 * Phone view of one route for the driver: next stop first, big buttons for
 * navigation, calling, departure and delivery, then the proof of delivery.
 * Uses the same delivery commands as the planner.
 */
export function DriverMode({
  sheet,
  state,
  rows,
  blocked,
  readOnly,
  error,
  notice,
  onRun,
}: {
  sheet: DriverSheet;
  state: DemoState;
  rows: DeliveryRow[];
  blocked: boolean;
  readOnly: boolean;
  error: string;
  notice: string;
  onRun(command: DeliveryCommand): Promise<boolean>;
}) {
  const stops = runStops(state, sheet.run);
  // The stop just finished here opens its proof form right away.
  const [justDone, setJustDone] = useState("");
  const finish = async (command: DeliveryCommand, stopId: string) => {
    // Set first: the stop re-renders as done before the command resolves.
    setJustDone(stopId);
    if (!(await onRun(command))) setJustDone("");
  };
  const done = sheet.stops.filter((stop) => stop.done).length;
  const nextIndex = sheet.stops.findIndex((stop) => !stop.done);
  const ready = stops.flatMap((stop) =>
    stop.kind === "order" && stop.order.status === "Připraveno"
      ? [rows.find((row) => row.id === stop.id)!]
      : [],
  );
  const departAll = async () => {
    for (const row of ready)
      if (
        row.problem ||
        !(await onRun({
          kind: "delivery-dispatch",
          orderId: row.id,
          expected: deliverySignature(row.order),
        }))
      )
        return;
  };
  return (
    <article className="driver-mode" aria-labelledby="driver-mode-title">
      <div className="driver-mode-top">
        <Link href="/deliveries">← Plán rozvozů</Link>
        <Link href={`/deliveries?sheet=${encodeURIComponent(sheet.run.id)}`}>
          Tisk podkladu
        </Link>
      </div>
      <div className="driver-mode-head">
        <div className="eyebrow">REŽIM ŘIDIČE</div>
        <h2 id="driver-mode-title">
          {sheet.title} · {sheet.date}
        </h2>
        <p>
          Výjezd: {sheet.origin}
          {sheet.vehicle && ` · ${sheet.vehicle.name}`}
          {sheet.km > 0 && ` · ${kmInput(sheet.km)} km`}
        </p>
        <div
          className="driver-mode-progress"
          role="progressbar"
          aria-label="Hotové zastávky"
          aria-valuemin={0}
          aria-valuemax={sheet.stops.length}
          aria-valuenow={done}
          aria-valuetext={`${done} z ${sheet.stops.length} hotovo`}
        >
          <span
            style={{
              width: `${sheet.stops.length ? (done / sheet.stops.length) * 100 : 0}%`,
            }}
          />
        </div>
        <p className="driver-mode-count">
          Hotovo {done} z {sheet.stops.length}
        </p>
        {readOnly && (
          <p className="delivery-warning">
            Máte jen čtení. Doručení může potvrdit vlastník nebo pracovník.
          </p>
        )}
        {ready.length > 0 && !readOnly && (
          <Button
            primary
            className="driver-mode-big"
            disabled={blocked}
            onClick={() => void departAll()}
          >
            Naloženo, vyrážím ({ready.length}{" "}
            {ready.length === 1 ? "zakázka" : "zakázky"})
          </Button>
        )}
      </div>
      {error && (
        <p className="delivery-error" role="alert">
          {error}
        </p>
      )}
      {notice && !error && (
        <p className="delivery-notice" role="status">
          {notice}
        </p>
      )}
      {!sheet.stops.length && (
        <p className="delivery-muted">Trasa zatím nemá žádné zastávky.</p>
      )}
      <ol className="driver-mode-stops">
        {sheet.stops.map((stop, index) => {
          const source = stops[index];
          const order = source?.kind === "order" ? source.order : null;
          const row = order ? rows.find((item) => item.id === stop.id) : null;
          const tel = telHref(stop.phone);
          const next = index === nextIndex;
          return (
            <li
              key={stop.id}
              className={`driver-mode-stop${stop.done ? " is-done" : ""}${next ? " is-next" : ""}`}
              aria-label={`Zastávka ${index + 1}: ${stop.title}`}
              aria-current={next ? "step" : undefined}
            >
              <div className="driver-mode-stop-head">
                <span className="driver-sheet-number" aria-hidden="true">
                  {stop.done ? "✓" : index + 1}
                </span>
                <div>
                  {next && <div className="eyebrow">DALŠÍ ZASTÁVKA</div>}
                  <strong>{stop.title}</strong>
                  <p>{stop.place || "Místo dodání chybí"}</p>
                  <p className="driver-sheet-muted">
                    {[
                      stop.kind,
                      stop.window && `okno ${stop.window}`,
                      stop.kg !== null && `${kmInput(stop.kg)} kg`,
                      order?.status,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              {(!stop.done || next) && (
                <div className="driver-mode-details">
                  {stop.contact && <p>Kontakt: {stop.contact}</p>}
                  {stop.note && <p>{stop.note}</p>}
                  {stop.goods.length > 0 && (
                    <ul className="driver-sheet-goods">
                      {stop.goods.map((item, goodsIndex) => (
                        <li key={goodsIndex}>
                          {kmInput(item.qty)} {item.unit} · {item.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {!stop.done && (
                <div className="driver-mode-actions">
                  {stop.place && (
                    <a
                      className="button driver-mode-big"
                      href={stop.navigateUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Navigovat ↗
                    </a>
                  )}
                  {tel && (
                    <a className="button driver-mode-big" href={tel}>
                      Zavolat {stop.phone}
                    </a>
                  )}
                  {!readOnly && order?.status === "Připraveno" && (
                    <Button
                      className="driver-mode-big"
                      disabled={blocked || !!row?.problem}
                      onClick={() =>
                        void onRun({
                          kind: "delivery-dispatch",
                          orderId: stop.id,
                          expected: deliverySignature(order),
                        })
                      }
                    >
                      Naloženo, vyrážím
                    </Button>
                  )}
                  {!readOnly && order?.status === "V rozvozu" && (
                    <Button
                      primary
                      className="driver-mode-big"
                      disabled={blocked}
                      onClick={() =>
                        void finish(
                          {
                            kind: "delivery-complete",
                            orderId: stop.id,
                            expected: deliverySignature(order),
                          },
                          stop.id,
                        )
                      }
                    >
                      Doručeno
                    </Button>
                  )}
                  {!readOnly && source?.kind === "manual" && (
                    <Button
                      primary
                      className="driver-mode-big"
                      disabled={blocked}
                      onClick={() =>
                        void finish(
                          { kind: "stop-done", stopId: stop.id, done: true },
                          stop.id,
                        )
                      }
                    >
                      Hotovo
                    </Button>
                  )}
                </div>
              )}
              {stop.done && !readOnly && (
                <ProofPanel
                  key={`proof-${stop.id}`}
                  stopId={stop.id}
                  orderId={order ? stop.id : null}
                  proof={stop.proof ?? undefined}
                  blocked={blocked}
                  autoOpen={justDone === stop.id}
                  onRun={onRun}
                />
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
