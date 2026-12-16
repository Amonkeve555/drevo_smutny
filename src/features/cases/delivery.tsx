"use client";
import Link from "next/link";
import type { CaseViewProps } from "./types";
import { Button, Card } from "@/components/ui";
import { deliveriesHref } from "@/domain/deliveries";
export function CaseDelivery({
  quote,
  order,
  blocked,
  ready,
  planned,
  action,
}: CaseViewProps) {
  return (
    <Card>
      <div className="eyebrow">DORUČENÍ ZÁKAZNÍKOVI</div>
      <h3>{quote.place || "Místo dodání není zadané"}</h3>
      <p>
        Stav: <strong>{order?.status ?? "Čeká na potvrzení nabídky"}</strong>
      </p>
      <div className="case-delivery-track">
        {["Připraveno", "V plánu", "V rozvozu", "Dokončeno"].map(
          (label, index) => (
            <span
              key={label}
              className={
                [
                  ready,
                  planned || order?.status === "Dokončeno",
                  order?.status === "V rozvozu" ||
                    order?.status === "Dokončeno",
                  order?.status === "Dokončeno",
                ][index]
                  ? "active"
                  : ""
              }
            >
              {label}
            </span>
          ),
        )}
      </div>
      <div className="case-actions">
        {order?.status === "Připraveno" && (
          <>
            <Button
              primary
              disabled={blocked || !quote.place.trim() || planned}
              data-action="caseRoute"
              onClick={() => action("plan", "Přidáno do plánu rozvozu (demo).")}
            >
              {planned ? "V plánu rozvozu" : "Přidat do rozvozového plánu"}
            </Button>
            <Button
              disabled={blocked || !planned || !quote.place.trim()}
              data-action="caseDispatch"
              onClick={() => action("dispatch", "Rozvoz zahájen (demo).")}
            >
              Zahájit rozvoz (demo)
            </Button>
          </>
        )}
        {order?.status === "V rozvozu" && (
          <Button
            primary
            disabled={blocked}
            data-action="caseDelivered"
            onClick={() => action("deliver", "Doručení potvrzeno (demo).")}
          >
            Potvrdit doručení (demo)
          </Button>
        )}
        <Link className="button" href={deliveriesHref(order?.id)}>
          Otevřít plán rozvozů ↗
        </Link>
      </div>
      <p className="case-muted">
        Mapy.com není připojeno. Doručení je simulované. Pro zahájení rozvozu je
        potřeba připravený materiál, místo dodání a zařazení do plánu.
      </p>
    </Card>
  );
}
