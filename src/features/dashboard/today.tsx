import Link from "next/link";
import { inboxHref } from "@/domain/inbox";
import { needsAttention } from "@/domain/mail-flags";
import type { DemoState } from "@/demo/schema";
import { dashboardSummary, stages } from "@/domain/dashboard";
import { Card, Button } from "@/components/ui";
import { Icon } from "@/components/icon";
export function Today({
  state,
  onPipeline,
}: {
  state: DemoState;
  onPipeline: (stage?: string) => void;
}) {
  const summary = dashboardSummary(state);
  const metrics = [
    {
      label: "Nevyřízené e-maily",
      count: summary.pending,
      href: inboxHref(),
      icon: 1,
      caption: "Čekají na vaši odpověď",
    },
    {
      label: "Otevřené případy",
      count: summary.active,
      href: "/?view=pipeline",
      icon: 2,
      caption: "Od poptávky po doručení",
    },
    {
      label: "Nízké zásoby",
      count: summary.lowStock,
      href: "/inventory",
      icon: 3,
      caption: "Položky pod minimem",
    },
    {
      label: "Plánované zastávky",
      count: summary.stops,
      href: "/deliveries",
      icon: 5,
      caption: "Ve vašem rozvozovém plánu",
    },
  ];
  const firstPending = state.mails.findIndex(needsAttention);
  return (
    <>
      <div className="grid compact-kpis">
        {metrics.map((metric) => (
          <Link
            key={metric.label}
            className="card metric-card"
            href={metric.href}
          >
            <div className="metric-top">
              <small>{metric.label}</small>
              <span className="metric-icon">
                <Icon index={metric.icon} />
              </span>
            </div>
            <div className="metric">{metric.count}</div>
            <div className="metric-bottom">
              <span>{metric.caption}</span>
              <span className="metric-arrow" aria-hidden="true">
                ↗
              </span>
            </div>
          </Link>
        ))}
      </div>
      <div className="today-grid">
        <Card className="attention-card">
          <div className="section-heading">
            <div>
              <div className="eyebrow attention-eyebrow">
                <span />K VYŘÍZENÍ
              </div>
              <h2 className="card-heading">Vyžaduje pozornost</h2>
              <p>Začněte tím, co čeká na vaši odpověď.</p>
            </div>
            <span
              className="attention-count"
              aria-label={`${summary.pending} nevyřízené e-maily`}
            >
              {summary.pending}
            </span>
          </div>
          <div className="attention-list">
            {state.mails.map(
              (mail) =>
                needsAttention(mail) && (
                  <Link
                    className="attention-row"
                    key={mail.id}
                    href={inboxHref(mail.id)}
                  >
                    <span className="sender-avatar" aria-hidden="true">
                      {mail.from
                        .split(" ")
                        .slice(0, 2)
                        .map((word) => word[0])
                        .join("")}
                    </span>
                    <span className="attention-content">
                      <strong>{mail.subject}</strong>
                      <small>
                        {mail.from} <span aria-hidden="true">·</span>{" "}
                        {mail.provider}
                      </small>
                    </span>
                    <span className="attention-arrow" aria-hidden="true">
                      ↗
                    </span>
                  </Link>
                ),
            )}
          </div>
          {firstPending >= 0 ? (
            <Link
              className="button primary attention-primary"
              href={inboxHref(state.mails[firstPending].id)}
            >
              Vyřídit první poptávku <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <div className="attention-empty">
              <span aria-hidden="true">✓</span>
              <p>Všechny e-maily jsou vyřízeny.</p>
            </div>
          )}
        </Card>
        <Card className="operations-card">
          <div className="eyebrow">PROVOZNÍ PŘEHLED</div>
          <h2 className="card-heading">Další na řadě</h2>
          <p>Materiál a doprava pod kontrolou.</p>
          <Link className="operation-link" href={"/inventory"}>
            <span className="operation-icon amber">
              <Icon index={3} />
            </span>
            <span>
              <strong>Zkontrolovat zásoby</strong>
              <small>Pod minimem: {summary.lowStock}</small>
            </span>
            <span aria-hidden="true">↗</span>
          </Link>
          <Link className="operation-link" href={"/deliveries"}>
            <span className="operation-icon">
              <Icon index={5} />
            </span>
            <span>
              <strong>Naplánovat rozvozy</strong>
              <small>Vybrané zastávky: {summary.stops}</small>
            </span>
            <span aria-hidden="true">↗</span>
          </Link>
          <div className="operations-note">
            <span aria-hidden="true">✦</span>
            <p>
              Potřebujete rychlý přehled? Zeptejte se asistenta v pravém horním
              rohu.
            </p>
          </div>
        </Card>
      </div>
      <Card className="journey-card">
        <div className="section-heading">
          <div>
            <div className="eyebrow">OD POPTÁVKY PO DORUČENÍ</div>
            <h2 className="card-heading">Průběh zakázek</h2>
          </div>
          <Button className="quiet-button" onClick={() => onPipeline()}>
            Zobrazit přehled <span aria-hidden="true">↗</span>
          </Button>
        </div>
        <div className="stage-mini">
          {stages.map(([label, color], i) => (
            <Button key={label} onClick={() => onPipeline(String(i))}>
              <span style={{ background: color }} />
              <strong>{summary.stages[i]}</strong>
              <small>{label}</small>
            </Button>
          ))}
        </div>
      </Card>
    </>
  );
}
