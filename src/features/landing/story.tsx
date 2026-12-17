"use client";

import Image from "next/image";
import { type CSSProperties, memo, useEffect, useRef, useState } from "react";
import chaos from "./art/chaos.webp";
import calm from "./art/klid.webp";
import { ContactLink } from "./contact";
import { Crew, Glyph } from "./graphics";
import { Wordmark } from "@/components/wordmark";

// Integer positions are resting poses. A scene takes over at the midpoint
// of its fade, or when the draft is ready for review.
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
    text: "Zjednodušíme procesy ve tvé firmě. Někdy stačí změnit postup, jindy propojit systémy. AI zapojíme tam, kde dává smysl.",
  },
  {
    start: rescueCut,
    label: "Posila",
    time: "08:45",
    title: ["Volal někdo", "posily?"],
    note: "Tak ukaž ten uzel.",
    text: "Standa, Roman, Lukyn a Mára ti kouknou přes rameno a zjistí, kde to máš zašmodrchaný. Navrhnou řešení. Když se ti bude líbit, zprovozní ho.",
  },
  {
    start: routingCut,
    label: "Zjednodušení",
    time: "08:50",
    title: ["Míň kroků.", "Víc času."],
    note: "O tabulku míň!",
    text: "Nasadíme AI agenta, který z e-mailu vyčte rozměry terasy. Nabídku propojíme se skladem a ceníkem. Ruční přepis do tabulky odpadne.",
  },
  {
    start: resultCut,
    label: "Tvá práce?",
    time: "08:54",
    title: ["Tvá", "práce?"],
    note: "Poslední slovo máš ty.",
    text: "Na skladě chybí 10 m² prken. Ověříš, kdy dorazí, upravíš termín, zkontroluješ cenu a rozhodneš, jestli nabídku pošleš.",
  },
  {
    start: calmCut,
    label: "Klid",
    time: "08:55",
    title: ["Kafe je ještě", "teplý."],
    note: "Co rozmotáme u tebe?",
    text: "Nabídka je hotová a ty máš čas zavolat zákazníkovi. Napiš nám, co tě v práci nejvíc zdržuje. Spolu najdeme jednodušší cestu.",
  },
];

const tasks = [
  ["mail", "Poptávka", "Plocha terasy", "5,5 × 4 m", "22 m²"],
  ["box", "Stav skladu", "Dostupnost", "Volných 12 m²", "Chybí 10 m²"],
  ["file", "Ceník", "Cena prken", "890 Kč/m²", "19 580 Kč"],
] as const;
const last = chapters.length - 1;
// Keep the opening and closing beats, with shorter middle transitions.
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

// Each strand shares an endpoint with its card. Interpolate the control
// points as well as the endpoints so the same knot winds back on reverse.
const strands = [
  [106, 77, -10, 455, 268, 390, -68, 155, 159, -45, 349, 428, 376],
  [300, 45, 5, 546, 305, 139, 365, 202, 129, 244, -26, 617, 211],
  [491, 74, 11, 42, 44, 119, 328, 353, 301, 607, 272, 298, -33],
  [111, 296, 8, 542, 182, 372, -62, 265, 87, 30, 412, 554, 285],
  [302, 336, -5, 24, 112, 382, 7, 449, 146, 542, 351, 78, 284],
  [486, 300, -9, 86, 440, 57, 55, 246, 139, 636, 313, 448, 1],
] as const;

function strand(index: number, position: number) {
  const column = index % 3;
  const [left, top, angle, ...loops] = strands[index];
  const endX = 100 + 200 * column;
  const isInput = index < 3;
  const endY = isInput ? 60 : 300;
  const t = smooth((position - 1.83 - column * 0.06) / 0.58);
  const x = mix(left, endX, t);
  const y = mix(top, endY, t);
  // Route the inbox through the AI step. Stock and prices go directly
  // to the quote without passing through the agent.
  const bend = isInput ? 180 : 240;
  const midX = (endX + 300) / 2;
  const straight = [endX, bend, endX, bend, midX, bend, midX, bend, 300, bend];
  const points = loops.map((p, i) => mix(p, straight[i], t));
  return {
    path: `M${x} ${y} C${points.join(" ")} 300 180`,
    style: {
      left: x / 6 + "%",
      top: y / 4 + "%",
      transform: `translate(-50%, -50%) rotate(${angle * (1 - t)}deg)`,
    },
  };
}

const Handover = memo(function Handover({ position }: { position: number }) {
  const lines = strands.map((_, i) => strand(i, position));
  const brand = smooth((position - 1.78) / 0.18);
  const strike = smooth((position - 1.86) / 0.14);
  const remove = smooth((position - 2.04) / 0.23);
  const agent = smooth((position - 1.84) / 0.16);
  const done = position >= resultCut;
  return (
    <div className="lp-flow">
      <svg viewBox="0 0 600 400" aria-hidden="true">
        {lines.map(({ path }, i) => {
          const input = i < 3;
          const progress = clamp(
            (position - (input ? 2 : 2.27) - (i % 3) * 0.055) / 0.27,
          );
          return (
            <g key={i}>
              <path d={path} className="lp-thread-edge" />
              <path d={path} />
              {progress > 0 && progress < 1 && (
                <path
                  d={path}
                  pathLength="100"
                  className="lp-pulse"
                  strokeDashoffset={-100 * (input ? progress : 1 - progress)}
                />
              )}
            </g>
          );
        })}
      </svg>
      {tasks.map(([icon, title, field, input, output], i) => (
        <div key={field}>
          <div className="lp-task" style={lines[i].style}>
            <Glyph name={icon} />
            {title}
          </div>
          <div className="lp-field" style={lines[i + 3].style}>
            <b>{field}</b>
            <span>{position >= 2.54 + i * 0.055 ? output : input}</span>
          </div>
        </div>
      ))}
      <div
        className="lp-manual"
        aria-hidden="true"
        style={{
          left: 50 + 33 * brand + "%",
          opacity: 1 - remove,
          transform: `translate(-50%, -50%) rotate(${-6 + 23 * remove}deg) scale(${1 - remove * 0.45})`,
        }}
      >
        Ruční přepis
        <svg viewBox="0 0 160 36" aria-hidden="true">
          <path
            d="M4 29 Q72 7 155 6 Q108 15 13 22"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - strike}
          />
        </svg>
      </div>
      <div
        className="lp-hub"
        style={{
          opacity: brand,
          transform: `translate(-50%,-50%) scale(${0.65 + 0.35 * brand})`,
        }}
      >
        <Wordmark />
      </div>
      <div className="lp-reader" style={{ opacity: agent }}>
        <Glyph name="bolt" /> AI agent
      </div>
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
  // Fade through the background, never stack the diagram on the crew.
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
    let target = 0;
    let pendingScroll: "return" | "pin" | null = null;
    let lastWheel = -Infinity;
    let accumulated = 0;
    let wheelDirection = 0;
    let wheelStepped = false;
    const gestureGap = 180;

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
      target = to;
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
      // Some browsers only allow cancelling the first wheel event in a
      // burst. Keep later native movement from seeking past the active cut.
      if (
        pendingScroll !== null &&
        performance.now() - lastWheel < gestureGap
      ) {
        const returning = pendingScroll === "return";
        pendingScroll = null;
        if (returning && offset < last) {
          align(last);
          paint(last);
          return;
        }
        if (!returning) {
          align(mode === "step" ? target : chapterAt(current));
          return;
        }
      }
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

    function storyEnabled() {
      return (
        stride > 0 &&
        (window.visualViewport?.scale ?? 1) === 1 &&
        !document.querySelector("dialog[open]")
      );
    }
    function canStep(direction: number) {
      return (
        storyEnabled() &&
        window.scrollY >= start - 1 &&
        window.scrollY <= start + last * stride + 1 &&
        (mode === "step" || (direction > 0 ? current < last : current > 0))
      );
    }
    function step(direction: number) {
      if (mode !== "step")
        animate(Math.max(0, Math.min(last, chapterAt(current) + direction)));
    }

    function wheel(event: WheelEvent) {
      if (
        !event.deltaY ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.shiftKey ||
        !storyEnabled() ||
        (event.target instanceof Element &&
          event.target.closest(".lp-links[data-open=true]"))
      )
        return;
      const direction = Math.sign(event.deltaY);
      const now = performance.now();
      const continuing =
        now - lastWheel < gestureGap && direction === wheelDirection;
      if (!continuing) {
        accumulated = 0;
        wheelStepped = false;
      }
      lastWheel = now;
      wheelDirection = direction;
      pendingScroll = null;
      // Let the page move naturally below the story, but stop a large
      // upward fling at the last scene instead of skipping several scenes.
      if (window.scrollY > start + last * stride + 1) {
        if (direction < 0) {
          pendingScroll = "return";
          wheelStepped = true;
        }
        return;
      }
      const delta = event.deltaMode === 0 ? Math.abs(event.deltaY) : 40;
      const tail = wheelStepped && (reduced.matches || delta < 4);
      if (!tail && !canStep(direction)) return;
      // Even a predominantly horizontal trackpad event can move the page
      // vertically. Capture it before deciding whether it warrants a step.
      if (event.cancelable) event.preventDefault();
      else pendingScroll = "pin";
      if (tail || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;

      const reversing =
        mode === "step" && Math.sign(target - current) !== direction;
      if (mode === "step" && !reversing) {
        accumulated = 0;
        wheelStepped = true;
        return;
      }
      // A held wheel can continue after each timed cut. Do not accumulate
      // requests during the cut or turn a fading inertial tail into a step.
      accumulated += delta;
      if (accumulated < (reversing ? 32 : 12)) return;
      accumulated = 0;
      wheelStepped = true;
      if (reversing) {
        animate(direction < 0 ? Math.floor(current) : Math.ceil(current));
        return;
      }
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
      pendingScroll = null;
      if (event.target instanceof Element && event.target.closest("a")) stop();
    }
    function onKey(event: KeyboardEvent) {
      pendingScroll = null;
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
