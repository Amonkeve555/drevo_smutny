"use client";

import Image from "next/image";
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import chaos from "./art/chaos.webp";
import calm from "./art/klid.webp";
import { ContactLink } from "./contact";
import { Crew, Glyph } from "./graphics";
import { Wordmark } from "@/components/wordmark";

const chapters = [
  {
    label: "Chaos",
    time: "08:42",
    title: ["Máš práce", "nad hlavu?"],
    note: "Rozmotáme to.",
    text: "Poptávky v e-mailech, ceny v tabulkách a termíny v hlavě. Ukážeme ti, jak si AI agenti můžou tuhle rutinu rozdělit.",
  },
  {
    label: "Posila",
    time: "08:45",
    title: ["Volal někdo", "posily?"],
    note: "Tak ukaž ten uzel.",
    text: "Přibíhají Standa, Roman, Lukyn a Mára. Zrovna přišla poptávka na terasu. Kdo zase bude lovit cenu v tabulce a volat do skladu?",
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
    note: "Co rozmotáme u tebe?",
    text: "Nabídka je hotová a ty máš čas zavolat zákazníkovi. Napiš nám, co tě v práci nejvíc štve. Spolu vymyslíme, s čím ti pomůže AI.",
  },
];

const tasks = [
  ["mail", "Poptávka", "AI · Obchod", "Plocha 22 m²"],
  ["box", "Stav skladu", "AI · Sklad", "Chybí 10 m²"],
  ["file", "Ceník", "AI · Kalkulace", "890 Kč/m²"],
] as const;
const last = chapters.length - 1;
const chapterDurationMs = 7500;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const reduceMotion = "(prefers-reduced-motion: reduce)";

// The five stops, scattered tasks and staged handover adapt the webdesign prototype.
// All connectors and cards share a single coordinate system, including on mobile.
function LooseEnds({ position }: { position: number }) {
  if (position <= 0 || position >= 0.7) return null;
  const clear = smooth((position - 0.51) / 0.17);
  return (
    <div className="lp-loose" aria-hidden="true">
      {[-1, 1, -1, 1, 1, -1, 1, -1].map((side, i) => {
        const t = clamp((position - i * 0.045) / 0.35);
        const x = side * (18 + (i % 3) * 9 + 6 * Math.sin(t * 7 + i));
        const y = -8 + 110 * t ** 1.45;
        return (
          <i
            key={i}
            style={{
              opacity: (1 - clear) * smooth(t * 6) * smooth((1 - t) * 4),
              transform: `translate3d(${x}cqw,${y}cqh,0) rotate(${side * (200 * t + 21 * i)}deg) rotateY(${t * 440}deg)`,
            }}
          />
        );
      })}
      {tasks.map(([icon, title], i) => {
        // Each card accelerates into the boss's hair, rebounds, then slips to one side.
        const time = position - i * 0.125;
        const fall = clamp(time / 0.16);
        const rebound = clamp((time - 0.16) / (i === 2 ? 0.36 : 0.22));
        const side = i === 1 ? 1 : -1;
        const impact = [-7, 9, 0][i];
        const x = impact + side * (13 * (1 - fall) + 23 * rebound);
        const y = -9 + 35 * fall ** 2 + rebound * (80 * rebound - 42);
        const angle = side * (22 - 30 * fall + 21 * rebound);
        return (
          <span
            key={title}
            style={{
              opacity: smooth(fall * 2) * (1 - clear),
              transform: `translate3d(calc(${x}cqw - 50%),calc(${y + 22 * clear}cqh - 50%),0) rotate(${angle}deg)`,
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

const Handover = memo(function Handover({ position }: { position: number }) {
  const routed = smooth((position - 1.53) / 0.47);
  const done = position >= 2.68;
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
        const progress = smooth((position - 2.01 - i * 0.115) / 0.38);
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
              <span>{progress === 1 ? output : "Zpracovávám…"}</span>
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
});

export function Story() {
  const range = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playFrom = useRef(0);
  const frame = useRef(0);
  const progress = useRef(0);
  const metrics = useRef({ start: 0, length: 0 });
  const index = position < 0.6 ? 0 : Math.round(position);
  const rescue = smooth((position - 0.49) / 0.22);
  const routing = smooth((position - 1.39) / 0.22);
  const calmOffice = smooth((position - 3.39) / 0.22);
  const chapter = chapters[index];

  const paint = useCallback((value: number) => {
    progress.current = value;
    setPosition(value);
  }, []);

  const seek = useCallback(
    (value: number, animate = false) => {
      const { start, length } = metrics.current;
      // Drive playback with fractional time, independent of browser scroll rounding.
      if (!animate || !length) paint(value);
      if (!length) return;
      window.scrollTo({
        top: start + (length * value) / last,
        behavior:
          animate && !matchMedia(reduceMotion).matches ? "smooth" : "instant",
      });
    },
    [paint],
  );

  useEffect(() => {
    const rail = range.current!;
    const panel = stage.current!;
    const reduced = matchMedia(reduceMotion);
    let glide = 0;
    let previous = 0;
    let target = 0;

    // Interpolate coarse wheel deltas without intercepting native scroll or touch.
    function follow(now: number) {
      glide = 0;
      if (frame.current) return;
      const gap = target - progress.current;
      if (Math.abs(gap) < 0.001) {
        paint(target);
        return;
      }
      const elapsed = Math.min(50, Math.max(1, now - previous));
      previous = now;
      paint(progress.current + gap * (1 - Math.exp(-elapsed / 110)));
      glide = requestAnimationFrame(follow);
    }

    function draw() {
      const { start, length } = metrics.current;
      if (frame.current) return;
      if (!length) {
        if (window.scrollY === 0) paint(0);
        return;
      }
      const offset = window.scrollY - start;
      // Fractional sticky offsets can differ from scrollY by a subpixel at rest.
      target =
        offset < 1 ? 0 : offset > length - 1 ? last : last * (offset / length);
      if (reduced.matches || offset > length + 2 || offset < -2) {
        cancelAnimationFrame(glide);
        glide = 0;
        paint(reduced.matches ? Math.round(target) : target);
      } else if (!glide && target !== progress.current) {
        previous = performance.now() - 10;
        glide = requestAnimationFrame(follow);
      }
    }

    function measure() {
      metrics.current = {
        length: rail.offsetHeight - panel.offsetHeight,
        start:
          rail.getBoundingClientRect().top +
          window.scrollY -
          parseFloat(getComputedStyle(panel).top),
      };
      draw();
    }

    function stop() {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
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
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    observer.observe(panel);
    window.addEventListener("scroll", draw, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onNavigate);
    document.addEventListener("visibilitychange", stop);
    reduced.addEventListener("change", draw);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(glide);
      window.removeEventListener("scroll", draw);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onNavigate);
      document.removeEventListener("visibilitychange", stop);
      reduced.removeEventListener("change", draw);
    };
  }, [paint]);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const from = playFrom.current;
    const reduced = matchMedia(reduceMotion);

    function tick(now: number) {
      const next = Math.min(
        last,
        from + Math.max(0, now - start) / chapterDurationMs,
      );
      seek(reduced.matches ? Math.round(next) : next);
      if (next < last) frame.current = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [playing, seek]);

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
          <div
            className="lp-panel lp-chaos"
            style={{ opacity: 1 - rescue }}
            aria-hidden={index !== 0}
          >
            <Image
              src={chaos}
              alt="Majitel firmy i oba kolegové se drží za hlavu. Nad stoly létají papíry a motá se oranžové klubko."
              sizes="(max-width:900px) 100vw, 64vw"
              preload
            />
          </div>
          <LooseEnds position={position} />
          <div
            className="lp-panel lp-rescue"
            style={{ opacity: rescue - routing }}
            aria-hidden={index !== 1}
          >
            <Crew />
          </div>
          <div
            className="lp-panel lp-routing"
            style={{ opacity: routing - calmOffice }}
            aria-hidden={index !== 2 && index !== 3}
          >
            <Handover position={Math.max(1.5, Math.min(2.7, position))} />
          </div>
          <div
            className="lp-panel lp-calm"
            style={{ opacity: calmOffice }}
            aria-hidden={index !== last}
          >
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
            {index === last && <ContactLink />}
            <button
              type="button"
              className={index === last ? "lp-replay" : "lp-button"}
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
            {index !== last && (
              <a href="#co-vas-stve" onClick={() => setPlaying(false)}>
                Co tě štve? <Glyph name="down" />
              </a>
            )}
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
