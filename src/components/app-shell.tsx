"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { inboxHref } from "@/domain/inbox";
import { prototypeHref } from "@/domain/dashboard";
import { useCloudStore } from "@/demo/cloud-provider";
import { Icon } from "./icon";
import { Button } from "./ui";
import { AccountMenu } from "./account-menu";
const navigation = [
  ["Přehled", "/"],
  ["E-maily", inboxHref()],
  ["Zakázky", prototypeHref("orders")],
  ["Sklad", "/inventory"],
  ["Nákup", "/purchases"],
  ["Rozvozy", "/deliveries"],
];
export function AppShell({
  children,
  section = "overview",
  chatOpen,
  onChatToggle,
}: {
  children: ReactNode;
  section?:
    | "overview"
    | "inbox"
    | "ai-settings"
    | "case"
    | "inventory"
    | "purchasing"
    | "deliveries";
  chatOpen: boolean;
  onChatToggle: () => void;
}) {
  const cloud = useCloudStore();
  const activeNav =
    section === "deliveries"
      ? 5
      : section === "purchasing"
        ? 4
        : section === "inventory"
          ? 3
          : section === "case"
            ? 2
            : section === "inbox"
              ? 1
              : section === "overview"
                ? 0
                : -1;
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const outside = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        moreButton.current?.focus();
      }
    };
    const desktop = window.matchMedia("(min-width: 761px)");
    const resize = () => {
      if (desktop.matches) setMoreOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    desktop.addEventListener("change", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      desktop.removeEventListener("change", resize);
    };
  }, [moreOpen]);
  return (
    <>
      <a className="skip-link" href="#view">
        Přejít k obsahu
      </a>
      <aside aria-label="Pracovní prostor">
        <div className="brand">
          <div className="logo">
            <svg
              width="23"
              height="23"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="m12 3 9 5-9 5-9-5 9-5Z M3 12l9 5 9-5M3 16l9 5 9-5" />
            </svg>
          </div>
          <div>
            <h2>Business Hub</h2>
            <small>Provozní pracovní prostor</small>
          </div>
        </div>
        <nav aria-label="Hlavní navigace">
          <div className="navlabel">PRACOVNÍ PLOCHA</div>
          {navigation.map(([label, href], i) => (
            <a
              key={href}
              href={href}
              className={`${i === activeNav ? "active" : ""} ${i > 2 ? "desktop-nav" : ""}`}
              aria-current={i === activeNav ? "page" : undefined}
            >
              <Icon index={i} />
              <span>{label}</span>
            </a>
          ))}
          <div className="navlabel">SPRÁVA</div>
          <a
            className={`desktop-nav ${section === "ai-settings" ? "active" : ""}`}
            aria-current={section === "ai-settings" ? "page" : undefined}
            href={prototypeHref("settings")}
          >
            <Icon index={8} />
            <span>Nastavení</span>
          </a>
          <div className="mobile-more" ref={moreRef}>
            <Button
              ref={moreButton}
              className={moreOpen ? "active" : ""}
              aria-expanded={moreOpen}
              aria-controls="more-navigation"
              onClick={() => setMoreOpen(!moreOpen)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="5" cy="12" r="1" />
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
              </svg>
              <span>Další</span>
            </Button>
            {moreOpen && (
              <div id="more-navigation" className="more-navigation">
                {[
                  ...navigation
                    .slice(3)
                    .map(([label, href], i) => ({ label, href, icon: i + 3 })),
                  {
                    label: "Nastavení",
                    href: prototypeHref("settings"),
                    icon: 8,
                  },
                ].map((item) => (
                  <a key={item.href} href={item.href}>
                    <Icon index={item.icon} />
                    {item.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        </nav>
        <div className="workspace">
          <div className="avatar">DS</div>
          <div>
            <b>Dřevo Smutný</b>
            <small>Ukázková firma</small>
          </div>
          <span className="workspace-dot" aria-hidden="true" />
        </div>
      </aside>
      <main>
        <div className="topbar">
          <div>
            <span className="breadcrumb-prefix">Pracovní prostor / </span>
            <b>Dřevo Smutný</b>
          </div>
          <div className="top-actions">
            <span className="demo">Demo prostředí</span>
            <Button
              primary
              onClick={onChatToggle}
              aria-expanded={chatOpen}
              aria-controls="chatPanel"
            >
              ✦ AI asistent
            </Button>
            <AccountMenu />
          </div>
        </div>
        <header className="page-heading">
          <div>
            <div className="eyebrow">
              {section === "deliveries"
                ? "LOGISTIKA A DORUČENÍ"
                : section === "purchasing"
                  ? "NÁKUP A DODAVATELÉ"
                  : section === "inventory"
                    ? "SKLAD A MATERIÁL"
                    : section === "case"
                      ? "OD POPTÁVKY PO DORUČENÍ"
                      : section === "inbox"
                        ? "KOMUNIKACE SE ZÁKAZNÍKY"
                        : section === "ai-settings"
                          ? "NASTAVENÍ / INTEGRACE"
                          : "VÁŠ PRACOVNÍ DEN"}
            </div>
            <h1 id={section === "case" ? "title" : undefined}>
              {section === "deliveries"
                ? "Rozvozy"
                : section === "purchasing"
                  ? "Nákup"
                  : section === "inventory"
                    ? "Sklad"
                    : section === "case"
                      ? "Detail zakázky"
                      : section === "inbox"
                        ? "E-maily"
                        : section === "ai-settings"
                          ? "Připojení AI"
                          : "Přehled"}
            </h1>
            <p>
              {section === "deliveries"
                ? "Ruční plánování od připravené zakázky po doručení."
                : section === "purchasing"
                  ? "Návrhy, schválení a příjem přehledně na jednom místě."
                  : section === "inventory"
                    ? "Zásoby, dostupnost a potřeby zakázek na jednom místě."
                    : section === "case"
                      ? "Kalkulace, materiál a doručení v souvislostech."
                      : section === "inbox"
                        ? "Poptávky a odpovědi přehledně na jednom místě."
                        : section === "ai-settings"
                          ? "Asistent s přístupem k ukázkovým datům."
                          : "Vše důležité pro váš provoz. Na jednom místě."}
            </p>
          </div>
          <a
            className="button heading-action"
            href={section === "overview" ? inboxHref() : "/"}
          >
            {section === "overview" ? "Otevřít e-maily" : "Zpět na přehled"}{" "}
            <span aria-hidden="true">↗</span>
          </a>
        </header>
        {children}
        <footer>
          <span className="footer-dot" aria-hidden="true" />
          {cloud
            ? "Pouze fiktivní obchodní data · Ukládání v soukromé ukázkové firmě · E-maily a nákup jsou simulované."
            : "Pouze ukázková data · Žádné skutečné e-maily, objednávky ani API požadavky nejsou odesílány."}
        </footer>
      </main>
    </>
  );
}
