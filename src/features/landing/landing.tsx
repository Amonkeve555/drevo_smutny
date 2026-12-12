import Link from "next/link";
import { Icon } from "@/components/icon";

export function Landing({
  signedIn = false,
  signedOut = false,
}: {
  signedIn?: boolean;
  signedOut?: boolean;
}) {
  const target = signedIn ? "/" : "/login";
  const action = signedIn ? "Otevřít pracovní prostor" : "Přihlásit se";
  return (
    <div className="landing-page">
      <a className="landing-skip" href="#landing-content">
        Přejít k obsahu
      </a>
      <div className="landing-wrap">
        <nav className="landing-nav" aria-label="Navigace Business Hub">
          <Link className="landing-brand" href="/welcome">
            <span aria-hidden="true">◈</span>Business Hub
            <span className="landing-beta">BETA</span>
          </Link>
          <div className="landing-nav-links">
            <a href="#moznosti">Možnosti</a>
            <Link className="landing-nav-login" href={target}>
              {action}
              <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </nav>
        {signedOut && (
          <p className="landing-signed-out" role="status">
            Jste odhlášeni.
          </p>
        )}
        <main id="landing-content" className="landing-main">
          <section className="landing-hero" aria-labelledby="landing-title">
            <div className="landing-copy">
              <div className="landing-eyebrow">
                <span />
                PRO VAŠI KAŽDODENNÍ PRÁCI
              </div>
              <h1 id="landing-title">
                Méně přepínání.
                <br />
                <span>Více přehledu.</span>
              </h1>
              <p>
                E-maily, kalkulace a zakázky v jednom pracovním prostoru. Od
                první poptávky až po poslední doručení.
              </p>
              <div className="landing-actions">
                <Link className="landing-primary" href={target}>
                  {action}
                  <span aria-hidden="true">↗</span>
                </Link>
                <a className="landing-secondary" href="#moznosti">
                  Prohlédnout možnosti<span aria-hidden="true">↓</span>
                </a>
              </div>
              <div className="landing-trust">
                <span aria-hidden="true">✦</span>Navrženo pro malé a střední
                firmy v Česku.
              </div>
            </div>
            <div
              className="landing-preview"
              role="img"
              aria-label="Fiktivní náhled: přehled poptávek, kalkulací a zakázek s ukázkovým asistentem."
            >
              <div className="preview-window" aria-hidden="true">
                <div className="preview-bar">
                  <div className="preview-dots">
                    <i />
                    <i />
                    <i />
                  </div>
                  <span>Váš pracovní den</span>
                  <span className="preview-live">Ukázka</span>
                </div>
                <div className="preview-body">
                  <div className="preview-heading">
                    <div>
                      <small>PONDĚLÍ · VŠE NA JEDNOM MÍSTĚ</small>
                      <strong>Dobrý den, co je nového?</strong>
                    </div>
                    <span className="preview-avatar">BH</span>
                  </div>
                  <div className="preview-metrics">
                    <div>
                      <span>Nové poptávky</span>
                      <strong>
                        03<small>↗ K vyřízení</small>
                      </strong>
                    </div>
                    <div>
                      <span>Aktivní zakázky</span>
                      <strong>
                        06<small>V přehledu</small>
                      </strong>
                    </div>
                    <div>
                      <span>Dnešní rozvozy</span>
                      <strong>
                        02<small>V plánu</small>
                      </strong>
                    </div>
                  </div>
                  <div className="preview-pipeline-title">
                    <strong>Každá zakázka má svůj další krok.</strong>
                    <span>Všechny zakázky ↗</span>
                  </div>
                  <div className="preview-columns">
                    {[
                      {
                        title: "Poptávky",
                        name: "Terasová prkna",
                        note: "Nová zpráva · Gmail",
                        color: "indigo",
                        detail: "Připravit kalkulaci ↗",
                      },
                      {
                        title: "Kalkulace",
                        name: "KVH hranoly",
                        note: "Návrh nabídky",
                        color: "amber",
                        detail: "Zkontrolovat položky ↗",
                      },
                      {
                        title: "Připraveno",
                        name: "OSB desky",
                        note: "Materiál ověřen",
                        color: "green",
                        detail: "Naplánovat doručení ↗",
                      },
                    ].map((item) => (
                      <div
                        className={`preview-column ${item.color}`}
                        key={item.title}
                      >
                        <div className="preview-column-label">
                          <i />
                          {item.title}
                          <span>1</span>
                        </div>
                        <div className="preview-order">
                          <small>UKÁZKOVÁ ZAKÁZKA</small>
                          <strong>{item.name}</strong>
                          <p>{item.note}</p>
                          <div>{item.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="preview-assistant">
                    <span>✦</span>
                    <div>
                      <strong>Další krok? Máte ho po ruce.</strong>
                      <small>Ukázkový asistent pro váš pracovní den.</small>
                    </div>
                    <span>↗</span>
                  </div>
                </div>
              </div>
              <div className="preview-caption">
                <span />
                Náhled prostředí · pouze fiktivní data
              </div>
            </div>
          </section>
          <section
            className="landing-features"
            id="moznosti"
            aria-labelledby="features-title"
          >
            <div className="landing-section-heading">
              <div className="landing-eyebrow">OD POPTÁVKY PO DORUČENÍ</div>
              <h2 id="features-title">
                Jeden prostor.
                <br />
                Celý pracovní den.
              </h2>
              <p>
                Důležité souvislosti po ruce. Místo hledání v několika oknech.
              </p>
            </div>
            <div className="landing-feature-grid">
              {[
                {
                  icon: 1,
                  title: "Od zprávy ke kalkulaci",
                  text: "Poptávka, návrh odpovědi a navazující kalkulace přehledně na jednom místě.",
                },
                {
                  icon: 2,
                  title: "Jasný přehled o zakázkách",
                  text: "Položky, ceny a jednotlivé kroky zakázky. Vždy víte, co potřebuje vaši pozornost.",
                },
                {
                  icon: 5,
                  title: "Provoz v souvislostech",
                  text: "Sklad, nákup i doručení propojené se zakázkou. Méně dohledávání, plynulejší práce.",
                },
              ].map((item) => (
                <article key={item.title}>
                  <span className="landing-feature-icon">
                    <Icon index={item.icon} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              ))}
            </div>
          </section>
          <section className="landing-invite" aria-labelledby="invite-title">
            <div>
              <span className="landing-eyebrow">
                VÁŠ PROSTOR PRO SOUSTŘEDĚNOU PRÁCI
              </span>
              <h2 id="invite-title">Mějte další krok vždy po ruce.</h2>
              <p>Začněte ve svém pracovním prostoru s fiktivními daty.</p>
            </div>
            <Link className="landing-primary" href={target}>
              {action}
              <span aria-hidden="true">↗</span>
            </Link>
          </section>
        </main>
        <footer className="landing-footer">
          <span>
            Business Hub<span className="landing-footer-divider"> / </span>
            Prostor pro vaši firmu.
          </span>
          <small>Fiktivní ukázka · Živé integrace připravujeme.</small>
        </footer>
      </div>
    </div>
  );
}
