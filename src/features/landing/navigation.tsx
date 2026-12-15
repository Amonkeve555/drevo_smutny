"use client";

import { useEffect, useRef, useState } from "react";
import { Glyph } from "./graphics";
import { Wordmark } from "@/components/wordmark";

const links = [
  ["uvod", "Úvod", "home"],
  ["co-vas-stve", "Co vás štve?", "knot"],
  ["jak-pomuzem", "Jak ti pomůžem", "bolt"],
  ["proc-my", "Proč my?", "people"],
  ["cena", "Kolik to stojí?", "price"],
] as const;

export function Navigation({ contact }: { contact: string }) {
  const [active, setActive] = useState<string>("uvod");
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sections = links.map(([id]) => document.getElementById(id)!);
    function followScroll() {
      const current = sections
        .filter(
          (section) => section.getBoundingClientRect().top <= innerHeight * 0.4,
        )
        .at(-1);
      setActive(current?.id ?? "uvod");
    }
    followScroll();
    window.addEventListener("scroll", followScroll, { passive: true });
    window.addEventListener("resize", followScroll);
    return () => {
      window.removeEventListener("scroll", followScroll);
      window.removeEventListener("resize", followScroll);
    };
  }, []);

  return (
    <nav
      className="lp-nav"
      aria-label="Navigace Untangle"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <a
        href="#uvod"
        className="lp-logo"
        onClick={() => setOpen(false)}
        aria-label="Untangle – na začátek"
      >
        <Wordmark />
      </a>
      <button
        ref={toggle}
        className="lp-toggle"
        aria-expanded={open}
        aria-controls="lp-links"
        aria-label="Menu"
        onClick={() => setOpen(!open)}
      >
        <Glyph name={open ? "close" : "menu"} />
      </button>
      <div id="lp-links" className="lp-links" data-open={open}>
        {links.map(([id, name, icon]) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "location" : undefined}
            onClick={() => setOpen(false)}
          >
            <Glyph name={icon} />
            {name}
          </a>
        ))}
        <a className="lp-contact" href={contact} onClick={() => setOpen(false)}>
          Napište nám <Glyph name="expand" />
        </a>
      </div>
    </nav>
  );
}
