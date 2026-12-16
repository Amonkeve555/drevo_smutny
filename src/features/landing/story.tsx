"use client";

import Image from "next/image";
import { type CSSProperties, memo, useEffect, useRef, useState } from "react";
import chaos from "./art/chaos.webp";
import calm from "./art/klid.webp";
import { ContactLink } from "./contact";
import { Crew, Glyph } from "./graphics";
import { Wordmark } from "@/components/wordmark";

// Integer positions are resting poses. A scene takes over at the midpoint
// of its fade, or when the agents hand the draft over for review.
const rescueCut = 0.75;
const routingCut = 1.5;
const resultCut = 2.68;
const calmCut = 3.5;
const chapters = [
  {
    start: 0,
    label: "Chaos",
    time: "08:42",
    title: ["Máš práce", "nad hlavu?"],
    note: "Rozmotáme to.",
    text: "Poptávky v e-mailech, ceny v tabulkách a termíny v hlavě. Ukážeme ti, jak si AI agenti můžou tuhle rutinu rozdělit.",
  },
  {
    start: rescueCut,
    label: "Posila",
    time: "08:45",
    title: ["Volal někdo", "posily?"],
    note: "Tak ukaž ten uzel.",
    text: "Přibíhají Standa, Roman, Lukyn a Mára. Poptávku na terasu rozdělí mezi tři AI agenty.",
  },
  {
    start: routingCut,
    label: "AI agenti",
    time: "08:50",
    title: ["Jeden e-mail.", "Tři agenti."],
    note: "A jede se!",
    text: "První agent z e-mailu vyčte rozměry terasy. Druhý porovná množství se skladem. Třetí najde cenu prken v ceníku.",
  },
  {
    start: resultCut,
    label: "Tvá práce?",
    time: "08:54",
    title: ["Tvá", "práce?"],
    note: "Poslední slovo máš ty.",
    text: "Agenti připravili návrh nabídky. Na skladě chybí 10 m² prken. Ty ověříš cenu, upravíš termín a rozhodneš, jestli nabídku pošleš.",
  },
  {
    start: calmCut,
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
// Keep the opening and closing beats, with shorter crew and agent transitions.
// Both playback modes follow this clock, including when resuming mid-scene.
const stopTimes = [0];
for (const duration of [2700, 1680, 2040, 2700]) {
  stopTimes.push(stopTimes[stopTimes.length - 1] + duration);
}
const playbackRate = 0.24;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const reduceMotion = "(prefers-reduced-motion: reduce)";

const chapterAt = (value: number) =>
  chapters.findLastIndex(({ start }) => value >= start);

function timeAt(position: number) {
  const i = Math.min(Math.floor(position), last - 1);
  return mix(stopTimes[i], stopTimes[i + 1], position - i);
}

function positionAt(time: number) {
  const i = Math.min(
    stopTimes.findLastIndex((stop) => stop <= time),
    last - 1,
  );
  return i + (time - stopTimes[i]) / (stopTimes[i + 1] - stopTimes[i]);
}

// Land the longest drops first. The space in the middle stays clear for the face.
const problems = [
  // icon, label, horizontal offset from center, height, tilt
  ["mail", "Poptávka", -28, 77, -8],
  ["box", "Stav skladu", 30, 76, 6],
  ["file", "Reklamace", -30, 48, 5],
  ["phone", "Volá klient", 30, 47, -6],
  ["file", "Ceník", -31, 17, -8],
  ["file", "Faktura", 30, 16, 7],
  ["bolt", "Hoří termín!", 0, 23, -4],
] as const;

function LooseEnds({ position }: { position: number }) {
  if (position <= 0 || position >= rescueCut) return null;
  const clear = smooth((position - 0.63) / (rescueCut - 0.63));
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
      {problems.map(([icon, title, left, top, tilt], i) => {
        const time = position - i * 0.027;
        const duration = 0.1 + top * 0.0015;
        const fall = clamp(time / duration);
        const rebound = clamp((time - duration) / 0.085);
        const bounce = 4 * rebound * (1 - rebound);
        const x = left * (0.45 + 0.55 * smooth(fall));
        const y = mix(-3, top, fall ** 2) - bounce * 4;
        const angle = tilt * (2 - fall - 0.45 * bounce);
        return (
          <span
            key={title}
            style={{
              opacity: smooth(fall * 3) * (1 - clear),
              transform: `translate3d(calc(${x}cqw - 50%),calc(${y}cqh - 50%),0) rotate(${angle}deg)`,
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
  const done = position >= resultCut;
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
        <Glyph name="review" />
        Návrh čeká na tvoji kontrolu
      </div>
    </div>
  );
});

export function Story() {
  const range = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const controls = useRef<{
    jump: (step: number) => void;
    toggle: () => void;
  } | null>(null);
  const index = chapterAt(position);
  // A short dip towards the dark background keeps the two groups
  // of faces from competing during the handoff.
  const chaosOut = smooth((position - (rescueCut - 0.18)) / 0.26);
  const rescue = smooth((position - (rescueCut - 0.08)) / 0.26);
  // Fade through the background, never stack the agents on the crew.
  const crewOut = smooth(1 + (position - routingCut) / 0.12);
  const routing = smooth((position - routingCut) / 0.12);
  const calmOffice = smooth((position - calmCut) / 0.3 + 0.5);
  const chapter = chapters[index];

  useEffect(() => {
    const rail = range.current!;
    const panel = stage.current!;
    const reduced = matchMedia(reduceMotion);
    let start = 0,
      stride = 0,
      current = 0;
    let frame = 0;
    let mode: "idle" | "step" | "auto" = "idle";

    function paint(value: number) {
      current = value;
      setPosition(value);
    }

    function stop() {
      cancelAnimationFrame(frame);
      mode = "idle";
      setPlaying(false);
      panel.removeAttribute("data-stepping");
    }

    // Keep a real document position for each chapter so anchors, scrollbars
    // and browser history keep working. It never sets the speed of a cut.
    function align(step: number) {
      if (stride)
        window.scrollTo({ top: start + step * stride, behavior: "instant" });
    }

    function animate(to: number, auto = false) {
      stop();
      const from = current;
      if (!auto) align(to);
      if (
        from === to ||
        (!auto && (reduced.matches || Math.abs(chapterAt(from) - to) > 1))
      ) {
        paint(to);
        return;
      }
      mode = auto ? "auto" : "step";
      if (auto) setPlaying(true);
      else panel.setAttribute("data-stepping", "");
      const began = performance.now();
      const startTime = timeAt(from);
      const endTime = timeAt(to);
      const duration =
        Math.abs(endTime - startTime) / (auto ? playbackRate : 1);
      function tick(now: number) {
        const progress = clamp((now - began) / duration);
        const value =
          progress === 1 ? to : positionAt(mix(startTime, endTime, progress));
        if (auto && chapterAt(current) !== chapterAt(value))
          align(chapterAt(value));
        paint(reduced.matches ? chapterAt(value) : value);
        if (progress < 1) frame = requestAnimationFrame(tick);
        else stop();
      }
      frame = requestAnimationFrame(tick);
    }

    controls.current = {
      jump: (step) => animate(step),
      toggle() {
        if (mode === "auto") return stop();
        if (chapterAt(current) === last) {
          paint(0);
          align(0);
        }
        animate(last, true);
      },
    };

    function syncScroll() {
      if (!stride) return;
      const offset = (window.scrollY - start) / stride;
      if (mode !== "idle" && offset >= -0.01 && offset <= last + 0.01) return;
      if (mode !== "idle") stop();
      paint(Math.round(clamp(offset / last) * last));
    }
    function measure() {
      stride = (rail.offsetHeight - panel.offsetHeight) / last;
      start =
        rail.getBoundingClientRect().top +
        window.scrollY -
        parseFloat(getComputedStyle(panel).top);
      syncScroll();
    }

    function canStep(direction: number) {
      if (
        !stride ||
        window.scrollY < start - 1 ||
        window.scrollY > start + last * stride + 1 ||
        (window.visualViewport?.scale ?? 1) !== 1 ||
        document.querySelector("dialog[open]")
      )
        return false;
      const next = chapterAt(current) + direction;
      return mode === "step" || (next >= 0 && next <= last);
    }
    function step(direction: number) {
      if (mode !== "step") animate(chapterAt(current) + direction);
    }

    // A trackpad can send a long tail of wheel events for one gesture.
    let lastWheel = -Infinity,
      accumulated = 0,
      consumed = false;
    function wheel(event: WheelEvent) {
      if (
        !event.cancelable ||
        event.ctrlKey ||
        event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        (event.target instanceof Element &&
          event.target.closest(".lp-links[data-open=true]"))
      )
        return;
      const direction = Math.sign(event.deltaY);
      if (!canStep(direction)) return;
      event.preventDefault();
      if (
        event.timeStamp - lastWheel > 180 ||
        Math.sign(accumulated) !== direction
      ) {
        accumulated = 0;
        consumed = false;
      }
      lastWheel = event.timeStamp;
      accumulated += event.deltaY;
      if (consumed || (event.deltaMode === 0 && Math.abs(accumulated) < 12))
        return;
      consumed = true;
      step(direction);
    }

    let finger: Touch | null = null;
    let handled = false;
    function touchStart(event: TouchEvent) {
      finger = event.touches.length === 1 ? event.touches[0] : null;
      handled = false;
    }
    function touchMove(event: TouchEvent) {
      if (!finger || !event.cancelable || event.touches.length !== 1) return;
      const point = event.touches[0];
      const delta = finger.clientY - point.clientY;
      const direction = Math.sign(delta);
      if (
        !handled &&
        (Math.abs(delta) <= Math.abs(point.clientX - finger.clientX) ||
          !canStep(direction))
      ) {
        finger = null;
        return;
      }
      event.preventDefault();
      if (!handled && Math.abs(delta) >= 32) {
        handled = true;
        step(direction);
      }
    }

    function onNavigate(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("a")) stop();
    }
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest(
            "textarea, input, select, [contenteditable], dialog, .lp-links[data-open=true]",
          ))
      )
        return;
      if (event.key === "Escape") {
        if (mode === "step") finish();
        else if (mode === "auto") stop();
        return;
      }
      if (["Home", "End"].includes(event.key)) {
        stop();
        return;
      }
      const space =
        event.key === " " && !(event.target instanceof HTMLButtonElement);
      const direction = space
        ? event.shiftKey
          ? -1
          : 1
        : ["ArrowDown", "PageDown"].includes(event.key)
          ? 1
          : ["ArrowUp", "PageUp"].includes(event.key)
            ? -1
            : 0;
      if (direction && canStep(direction)) {
        event.preventDefault();
        if (!event.repeat) step(direction);
      }
    }
    function finish() {
      stop();
      syncScroll();
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    observer.observe(panel);
    const events = new AbortController();
    const { signal } = events;
    window.addEventListener("scroll", syncScroll, { passive: true, signal });
    window.addEventListener("wheel", wheel, { passive: false, signal });
    rail.addEventListener("touchstart", touchStart, { passive: true, signal });
    rail.addEventListener("touchmove", touchMove, { passive: false, signal });
    window.addEventListener("keydown", onKey, { signal });
    document.addEventListener("click", onNavigate, { signal });
    document.addEventListener("visibilitychange", finish, { signal });
    reduced.addEventListener("change", finish, { signal });
    return () => {
      events.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      controls.current = null;
    };
  }, []);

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
            style={{ opacity: 1 - chaosOut }}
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
            style={{ opacity: rescue - crewOut }}
            aria-hidden={index !== 1}
          >
            <Crew
              nameReveal={(i) =>
                smooth((position - rescueCut - i * 0.04) / 0.12)
              }
            />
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
              onClick={() => controls.current?.toggle()}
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
              <a href="#co-vas-stve">
                Co tě štve? <Glyph name="down" />
              </a>
            )}
          </div>
        </div>
        <div className="lp-controls">
          <button
            type="button"
            className="lp-scroll"
            onClick={() =>
              controls.current?.jump(index === last ? 0 : index + 1)
            }
          >
            <Glyph name={index === last ? "replay" : "mouse"} />
            {index === last ? "Na začátek" : "Roluj dál"}
          </button>
          <div
            role="group"
            aria-label="Kapitoly příběhu"
            className="lp-chapters"
          >
            {chapters.map(({ label, start }, i) => (
              <button
                type="button"
                key={label}
                aria-current={index === i ? "step" : undefined}
                style={
                  {
                    "--fill": clamp(
                      (position - start) /
                        ((chapters[i + 1]?.start ?? last) - start),
                    ),
                  } as CSSProperties
                }
                onClick={() => controls.current?.jump(i)}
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
