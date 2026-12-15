"use client";

import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import chaos from "./art/chaos.webp";
import calm from "./art/klid.webp";
import { Crew, Glyph, Wordmark } from "./graphics";

const chapters = [
  {
    label: "Chaos",
    time: "08:42",
    title: ["Máte práce", "nad hlavu?"],
    note: "Rozmotáme to.",
    text: "Poptávky v e-mailech, ceny v tabulkách a termíny v hlavě. Ukážeme vám, jak si AI agenti můžou tuhle rutinu rozdělit.",
  },
  {
    label: "Posila",
    time: "08:45",
    title: ["Volal někdo", "posily?"],
    note: "Tak ukaž ten uzel.",
    text: "Přibíhají Roman, Mára, Lukyn a Standa. Zrovna přišla poptávka na terasu. Kdo zase bude lovit cenu v tabulce a volat do skladu?",
  },
  {
    label: "AI agenti",
    time: "08:50",
    title: ["Jeden e-mail.", "Tři agenti."],
    note: "A jede se!",
    text: "První agent z e-mailu vyčte rozměry terasy. Druhý porovná množství se skladem. Třetí najde cenu prken v ceníku.",
  },
  {
    label: "Výsledky",
    time: "08:54",
    title: ["Nabídka je", "na stole."],
    note: "Teď rozhoduješ ty.",
    text: "Zákazník chce 22 m² prken. Na skladě je jen 12 m². V návrhu hned vidíš, co chybí, a před odesláním zkontroluješ cenu i termín.",
  },
  {
    label: "Klid",
    time: "08:55",
    title: ["Kafe je ještě", "teplý."],
    note: "To už tu dlouho nebylo.",
    text: "Obchod má podklady, sklad ví, kolik prken chybí, a ty máš čas zavolat zákazníkovi. Co bys chtěl ve své firmě rozmotat jako první?",
  },
];

const tasks = [
  ["mail", "Poptávka", "AI · Obchod", "Plocha 22 m²"],
  ["box", "Stav skladu", "AI · Sklad", "Chybí 10 m²"],
  ["file", "Ceník", "AI · Kalkulace", "890 Kč/m²"],
] as const;
const last = chapters.length - 1;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const reduceMotion = "(prefers-reduced-motion: reduce)";

// The five stops, scattered tasks and staged handover adapt the webdesign prototype.
// All connectors and cards share a single coordinate system, including on mobile.
function LooseEnds({ position }: { position: number }) {
  // Incoming work piles up over the desk, then clears for the rescue panel.
  if (position <= 0 || position >= 0.65) return null;
  return (
    <div className="lp-loose" aria-hidden="true">
      {tasks.map(([icon, title], i) => {
        const arrive = smooth((position - i * 0.06) / 0.21);
        const leave = smooth((position - 0.42) / 0.23);
        return (
          <span
            key={title}
            style={{
              opacity: arrive * (1 - leave),
              transform: `translateY(${(arrive - 1) * 90 + leave * 160}%) rotate(${[-9, 8, -4][i]}deg)`,
            }}
          >
            <Glyph name={icon} />
            {title}
          </span>
        );
      })}
    </div>
  );
}

function Handover({ position }: { position: number }) {
  const routed = smooth((position - 1.53) / 0.47);
  const done = position >= 2.5;
  return (
    <div className="lp-flow">
      <svg viewBox="0 0 600 400" aria-hidden="true">
        {tasks.map(([, title], i) => {
          const x = 100 + 200 * i;
          const bend = (i === 1 ? -1 : 1) * (1 - routed);
          return (
            <g key={title}>
              <path
                d={`M${x} 60 C${x + 380 * bend} ${165 + 200 * bend} ${300 - 370 * bend} ${85 - 230 * bend} 300 180`}
              />
              <path
                className="lp-wire"
                d={`M300 180 C${300 + 400 * bend} 270 ${x - 450 * bend} 220 ${x} 302`}
              />
            </g>
          );
        })}
      </svg>
      <div className="lp-hub">
        <Wordmark />
      </div>
      {tasks.map(([icon, title, agent, output], i) => {
        const progress = smooth((position - 2.02 - i * 0.06) / 0.36);
        const x = ((1 + 2 * i) / 6) * 100;
        const gathered = smooth((position - 1.54 - i * 0.06) / 0.34);
        const tilt = [-19, 8, 15][i] * (1 - gathered);
        const scatteredY = [70, -5, 47][i];
        const scatteredX = [30, 43, 74][i];
        return (
          <div key={agent}>
            <div
              className="lp-task"
              style={{
                left: mix(scatteredX, x, gathered) + "%",
                top: mix(scatteredY, 15, gathered) + "%",
                transform: `translate(-50%,-50%) rotate(${tilt}deg)`,
                zIndex: 1,
              }}
            >
              <Glyph name={icon} />
              {title}
            </div>
            <div
              className="lp-agent"
              style={{ left: x + "%", opacity: routed }}
            >
              <b>{agent}</b>
              <span>{done ? output : "Zpracovávám…"}</span>
            </div>
            <div
              className="lp-parcel"
              style={{
                left: mix(x, 50, Math.sin(Math.PI * progress)) + "%",
                top: mix(20, 75, progress) + "%",
                opacity: smooth(progress * 7) * smooth((1 - progress) * 7),
              }}
            >
              <Glyph name={icon} />
            </div>
          </div>
        );
      })}
      <div className="lp-result" data-ready={done}>
        <Glyph name="check" />
        Návrh nabídky ke schválení
      </div>
    </div>
  );
}

export function Story() {
  const range = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playFrom = useRef(0);
  const frame = useRef(0);
  const index = Math.round(position);
  const chapter = chapters[index];

  function seek(value: number, animate = false) {
    const rail = range.current!;
    const panel = stage.current!;
    const length = rail.offsetHeight - panel.offsetHeight;
    // Very short screens use manual steps so the sticky panel never hides the controls.
    if (!length) {
      setPosition(value);
      return;
    }
    const start =
      rail.getBoundingClientRect().top +
      window.scrollY -
      parseFloat(getComputedStyle(panel).top);
    window.scrollTo({
      top: start + (length * value) / last,
      behavior:
        animate && !matchMedia(reduceMotion).matches ? "smooth" : "instant",
    });
  }

  useEffect(() => {
    const rail = range.current!;
    const panel = stage.current!;
    const reduced = matchMedia(reduceMotion);
    function draw() {
      const length = rail.offsetHeight - panel.offsetHeight;
      if (!length) {
        if (window.scrollY === 0) setPosition(0);
        return;
      }
      const offset =
        parseFloat(getComputedStyle(panel).top) -
        rail.getBoundingClientRect().top;
      const value = last * clamp(offset / length);
      setPosition(reduced.matches ? Math.round(value) : value);
      if (offset > length + 2 || offset < -2) stop();
    }
    function stop() {
      cancelAnimationFrame(frame.current);
      setPlaying(false);
    }
    function onNavigate(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("a")) stop();
    }
    function onKey(event: KeyboardEvent) {
      if (
        [
          "ArrowDown",
          "ArrowUp",
          "PageDown",
          "PageUp",
          "Home",
          "End",
          "Escape",
        ].includes(event.key) ||
        (event.key === " " && !(event.target instanceof HTMLButtonElement))
      )
        stop();
    }
    const observer = new ResizeObserver(draw);
    observer.observe(rail);
    window.addEventListener("scroll", draw, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onNavigate);
    document.addEventListener("visibilitychange", stop);
    reduced.addEventListener("change", draw);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", draw);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onNavigate);
      document.removeEventListener("visibilitychange", stop);
      reduced.removeEventListener("change", draw);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const from = playFrom.current;
    const reduced = matchMedia(reduceMotion);

    function tick(now: number) {
      const next = Math.min(last, from + (now - start) / 4800);
      seek(reduced.matches ? Math.round(next) : next);
      if (next < last) frame.current = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing]);

  function jump(step: number) {
    setPlaying(false);
    seek(step, true);
  }

  return (
    <section
      id="uvod"
      className="lp-range"
      ref={range}
      aria-label="Příběh jednoho pondělí"
    >
      <div ref={stage} className="lp-stage" data-chapter={index}>
        <div className="lp-art">
          <div className="lp-panel lp-chaos" aria-hidden={index !== 0}>
            <Image
              src={chaos}
              alt="Majitel firmy i oba kolegové se drží za hlavu. Nad stoly létají papíry a motá se oranžové klubko."
              sizes="(max-width:900px) 100vw, 64vw"
              preload
            />
          </div>
          <LooseEnds position={position} />
          <div className="lp-panel lp-rescue" aria-hidden={index !== 1}>
            <Crew />
          </div>
          <div
            className="lp-panel lp-routing"
            aria-hidden={index !== 2 && index !== 3}
          >
            <Handover position={position} />
          </div>
          <div className="lp-panel lp-calm" aria-hidden={index !== last}>
            <Image
              src={calm}
              alt="Spokojený šéf si vychutnává kávu, kolegové se usmívají."
              sizes="(max-width:900px) 100vw, 64vw"
            />
          </div>
        </div>

        <div className="lp-caption">
          <div aria-live="polite" aria-atomic="true">
            <div key={index} className="lp-dialogue">
              <div className="lp-time">
                <i />
                Pondělí, {chapter.time}
              </div>
              <h1>
                {chapter.title[0]} <br />
                {chapter.title[1]}
              </h1>
              <div className="lp-script">
                {chapter.note}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 330 20"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M3 16Q132 -1 325 7C258 6 110 9 44 17Q76 11 123 9L5 19Z"
                    fill="currentColor"
                  />
                  <path
                    d="M55 15Q171 2 294 11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                </svg>
              </div>
              <p>{chapter.text}</p>
            </div>
          </div>
          <div className="lp-actions">
            <button
              type="button"
              className="lp-button"
              onClick={() => {
                playFrom.current = index === last ? 0 : position;
                setPlaying(!playing);
              }}
            >
              <Glyph
                name={playing ? "pause" : index === last ? "replay" : "play"}
              />
              {playing
                ? "Pozastavit"
                : index === last
                  ? "Přehrát znovu"
                  : index === 0
                    ? "Přehrát příběh"
                    : "Pokračovat"}
            </button>
            <a href="#co-vas-stve" onClick={() => setPlaying(false)}>
              Co vás štve? <Glyph name="down" />
            </a>
          </div>
        </div>
        <div className="lp-controls">
          <button
            type="button"
            className="lp-scroll"
            onClick={() => jump(index === last ? 0 : index + 1)}
          >
            <Glyph name={index === last ? "replay" : "mouse"} />
            {index === last ? "Na začátek" : "Roluj dál"}
          </button>
          <div
            role="group"
            aria-label="Kapitoly příběhu"
            className="lp-chapters"
          >
            {chapters.map(({ label }, i) => (
              <button
                type="button"
                key={label}
                aria-current={index === i ? "step" : undefined}
                style={{ "--fill": clamp(position - i + 1) } as CSSProperties}
                onClick={() => jump(i)}
              >
                <span>0{i + 1}</span> {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
