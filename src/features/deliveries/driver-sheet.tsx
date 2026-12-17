"use client";
import Link from "next/link";
import { Button } from "@/components/ui";
import {
  telHref,
  type DeliveryNote,
  type DriverSheet,
} from "@/domain/driver-sheet";
import { kmInput } from "@/domain/mapy";

const kg = (value: number) => `${kmInput(value)} kg`;

/** Printable and phone-friendly list of one route for the driver. */
export function DriverSheetView({ sheet }: { sheet: DriverSheet }) {
  const phone = telHref(sheet.driverPhone);
  return (
    <article className="driver-sheet" aria-labelledby="driver-sheet-title">
      <div className="driver-sheet-actions">
        <Link href="/deliveries">← Zpět na plán rozvozů</Link>
        <Button primary onClick={() => window.print()}>
          Vytisknout
        </Button>
      </div>
      <div className="driver-sheet-head">
        <div className="eyebrow">PODKLAD PRO ŘIDIČE</div>
        <h2 id="driver-sheet-title">
          {sheet.title} · {sheet.date}
        </h2>
        <dl>
          <div>
            <dt>Výjezd</dt>
            <dd>{sheet.origin}</dd>
          </div>
          <div>
            <dt>Vozidlo</dt>
            <dd>
              {sheet.vehicle
                ? `${sheet.vehicle.name}${sheet.vehicle.plate ? ` (${sheet.vehicle.plate})` : ""}`
                : "Nepřiřazeno"}
            </dd>
          </div>
          <div>
            <dt>Řidič</dt>
            <dd>
              {sheet.driver || "Nepřiřazen"}
              {sheet.driverPhone && (
                <>
                  {" · "}
                  {phone ? (
                    <a href={phone}>{sheet.driverPhone}</a>
                  ) : (
                    sheet.driverPhone
                  )}
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Zastávek</dt>
            <dd>{sheet.stops.length}</dd>
          </div>
          <div>
            <dt>Trasa</dt>
            <dd>{sheet.km > 0 ? `${kmInput(sheet.km)} km` : "Nezadáno"}</dd>
          </div>
          <div>
            <dt>Náklad</dt>
            <dd>
              {kg(sheet.kg)}
              {sheet.missingLoads > 0 &&
                ` (u ${sheet.missingLoads} zastávek chybí hmotnost)`}
            </dd>
          </div>
        </dl>
      </div>
      {sheet.stops.length ? (
        <ol className="driver-sheet-stops">
          {sheet.stops.map((stop, index) => {
            const tel = telHref(stop.phone);
            return (
              <li
                key={stop.id}
                className={stop.done ? "is-done" : ""}
                aria-label={`Zastávka ${index + 1}: ${stop.title}`}
              >
                <div className="driver-sheet-number" aria-hidden="true">
                  {index + 1}
                </div>
                <div className="driver-sheet-body">
                  <div className="driver-sheet-line">
                    <strong>{stop.title}</strong>
                    <span className="driver-sheet-kind">{stop.kind}</span>
                    {stop.done && (
                      <span className="driver-sheet-kind">Hotovo</span>
                    )}
                    {stop.window && (
                      <span className="driver-sheet-kind driver-sheet-window">
                        {stop.window}
                      </span>
                    )}
                  </div>
                  <p className="driver-sheet-place">
                    {stop.place || "Místo dodání chybí"}
                    {stop.place && (
                      <>
                        {" "}
                        <a
                          className="driver-sheet-nav"
                          href={stop.navigateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Navigovat ↗
                        </a>
                      </>
                    )}
                  </p>
                  {(stop.contact || stop.phone) && (
                    <p>
                      {stop.contact}
                      {stop.contact && stop.phone && " · "}
                      {stop.phone &&
                        (tel ? <a href={tel}>{stop.phone}</a> : stop.phone)}
                    </p>
                  )}
                  {stop.reference && (
                    <p className="driver-sheet-muted">{stop.reference}</p>
                  )}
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
                  <p className="driver-sheet-muted">
                    Hmotnost: {stop.kg === null ? "nezadáno" : kg(stop.kg)}
                  </p>
                  {stop.proof && (
                    <p>
                      Převzal(a): {stop.proof.receivedBy || "neuvedeno"} ·{" "}
                      {proofTime(stop.proof.at)}
                      {stop.proof.note && <> · {stop.proof.note}</>}
                    </p>
                  )}
                  <div className="driver-sheet-sign" aria-hidden="true">
                    <span>Převzal(a):</span>
                    <span>Podpis:</span>
                    <span>Čas:</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="delivery-muted">Trasa zatím nemá žádné zastávky.</p>
      )}
    </article>
  );
}

const proofTime = (at: string) =>
  new Date(at).toLocaleString("cs-CZ", {
    timeZone: "Europe/Prague",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Printable delivery note for one order: goods without prices and a signature box. */
export function DeliveryNoteView({
  note,
  sender,
}: {
  note: DeliveryNote;
  sender: string;
}) {
  return (
    <article className="driver-sheet" aria-labelledby="delivery-note-title">
      <div className="driver-sheet-actions">
        <Link href="/deliveries">← Zpět na plán rozvozů</Link>
        <Button primary onClick={() => window.print()}>
          Vytisknout
        </Button>
      </div>
      <div className="driver-sheet-head">
        <div className="eyebrow">DODACÍ LIST</div>
        <h2 id="delivery-note-title">
          {note.number || "Zakázka"}
          {note.quoteId && ` · ${note.quoteId}`}
        </h2>
        <dl>
          <div>
            <dt>Dodavatel</dt>
            <dd>{sender}</dd>
          </div>
          <div>
            <dt>Odběratel</dt>
            <dd>{note.customer}</dd>
          </div>
          <div>
            <dt>Místo dodání</dt>
            <dd>{note.place || "Nezadáno"}</dd>
          </div>
          <div>
            <dt>Datum rozvozu</dt>
            <dd>{note.date || "Nenaplánováno"}</dd>
          </div>
          <div>
            <dt>Předmět</dt>
            <dd>{note.name}</dd>
          </div>
          {note.kg !== null && (
            <div>
              <dt>Hmotnost</dt>
              <dd>{kg(note.kg)}</dd>
            </div>
          )}
        </dl>
      </div>
      {note.goods.length ? (
        <table className="delivery-note-goods">
          <thead>
            <tr>
              <th scope="col">Položka</th>
              <th scope="col">Množství</th>
            </tr>
          </thead>
          <tbody>
            {note.goods.map((item, index) => (
              <tr key={index}>
                <td>{item.name}</td>
                <td>
                  {kmInput(item.qty)} {item.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="delivery-muted">
          Zakázka nemá položky z nabídky. Zboží dopište ručně.
        </p>
      )}
      <div className="driver-sheet-head delivery-note-proof">
        {note.proof ? (
          <p>
            <strong>Převzal(a):</strong> {note.proof.receivedBy || "neuvedeno"}{" "}
            · {proofTime(note.proof.at)}
            {note.proof.note && <> · {note.proof.note}</>}
          </p>
        ) : (
          <p className="delivery-muted">Převzetí zatím není potvrzené.</p>
        )}
        <div className="delivery-note-sign">
          <span>Převzal(a) – jméno:</span>
          <span>Podpis:</span>
          <span>Datum a čas:</span>
        </div>
      </div>
    </article>
  );
}
