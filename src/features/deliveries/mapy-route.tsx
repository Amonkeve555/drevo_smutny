"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import {
  deliveryOrigin,
  kmInput,
  maxRouteStops,
  type MapyRouteResult,
} from "@/domain/mapy";

/** Measures the planned route on Mapy.com; the person still reviews and saves the kilometers. */
export function MapyRoute({
  places,
  disabled,
  onUse,
}: {
  places: string[];
  disabled: boolean;
  onUse(km: string): void;
}) {
  const [roundTrip, setRoundTrip] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<MapyRouteResult | null>(null);
  const key = JSON.stringify([places, roundTrip]),
    [resultKey, setResultKey] = useState("");
  const current = result && resultKey === key ? result : null;
  const tooMany = places.length > maxRouteStops,
    missing = places.some((place) => !place.trim());
  const measure = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/maps/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ places, roundTrip }),
      });
      const data = (await response.json().catch(() => ({}))) as
        MapyRouteResult | { error?: string };
      if (!response.ok || !("km" in data)) {
        setResult(null);
        setError(
          ("error" in data && data.error) || "Trasu se nepodařilo spočítat.",
        );
        return;
      }
      setResult(data);
      setResultKey(key);
    } catch {
      setError("Mapy.com teď nejsou dostupné. Zkuste to za chvíli.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="delivery-mapy">
      <strong>Výpočet trasy přes Mapy.com</strong>
      <p>
        Spočítá kilometry autem od výjezdu ({deliveryOrigin}) přes zastávky v
        pořadí z plánu. Hodnotu před uložením zkontrolujte.
      </p>
      <label className="mail-settings-option">
        <input
          type="checkbox"
          role="switch"
          className="mail-switch-input"
          checked={roundTrip}
          disabled={busy}
          onChange={(event) => setRoundTrip(event.target.checked)}
        />
        <span className="mail-switch" aria-hidden="true" />
        <span>Včetně cesty zpět na výjezd</span>
      </label>
      {!places.length ? (
        <p className="delivery-muted">Nejdřív přidejte zastávky do plánu.</p>
      ) : tooMany ? (
        <p className="delivery-warning">
          Mapy.com spočítají nejvýš {maxRouteStops} zastávek najednou.
        </p>
      ) : missing ? (
        <p className="delivery-warning">Některá zastávka nemá adresu.</p>
      ) : null}
      <Button
        disabled={disabled || busy || !places.length || tooMany || missing}
        onClick={() => void measure()}
      >
        {busy ? "Počítám trasu…" : "Spočítat přes Mapy.com"}
      </Button>
      {error && (
        <p className="delivery-error" role="alert">
          {error}
        </p>
      )}
      {current && (
        <div className="delivery-mapy-result" role="status">
          <p>
            <strong>{kmInput(current.km)} km</strong>
            {current.minutes > 0 && <> · asi {current.minutes} min jízdy</>}
            {current.roundTrip ? " · s návratem" : " · bez návratu"}
          </p>
          {current.mapImage ? (
            // A data URL from our own API; next/image adds nothing here.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="delivery-mapy-map"
              src={current.mapImage}
              width={640}
              height={400}
              alt={`Mapa trasy: ${current.points.map((point) => point.label).join(" → ")}`}
            />
          ) : (
            <p className="delivery-muted">
              Mapu trasy se nepodařilo načíst, kilometry platí.
            </p>
          )}
          <ol className="delivery-mapy-points">
            {current.points.map((point, index) => (
              <li key={`${index}-${point.query}`}>
                {index === 0 || index > places.length ? (
                  <span
                    className="delivery-mapy-badge is-origin"
                    aria-hidden="true"
                  >
                    S
                  </span>
                ) : (
                  <span className="delivery-mapy-badge" aria-hidden="true">
                    {index}
                  </span>
                )}
                {point.label}
                {point.label !== point.query && (
                  <small> (zadáno: {point.query})</small>
                )}
              </li>
            ))}
          </ol>
          <div className="delivery-form-actions">
            <Button
              primary
              disabled={disabled}
              onClick={() => onUse(kmInput(current.km))}
            >
              Použít {kmInput(current.km)} km
            </Button>
            <a
              className="delivery-mapy-link"
              href={current.webUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Otevřít trasu v Mapy.com ↗
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
