"use client";

// Map both directions of the idle loop and its opening ripple to the
// equivalent pose on the uncoiling segment of untangle-thread.
function uncoilingPose(progress: number) {
  if (progress < 0.2) return 0.3 - Math.abs(progress - 0.1);
  if (progress > 0.9) return 0.2;
  return Math.min(progress, 1.1 - progress, 0.52);
}

function bindThread(path: SVGPathElement | null) {
  if (!path) return;
  const logo: HTMLElement | null =
    path.closest("a") ?? path.closest(".untangle-wordmark");
  if (!logo) return;

  let frame = 0;
  let hovered =
    logo.matches(":hover") && matchMedia("(any-hover: hover)").matches;
  let focused = logo.matches(":focus-visible");

  const move = (straighten: boolean) => {
    cancelAnimationFrame(frame);
    const motion = path.getAnimations()[0];
    const timing = motion?.effect?.getComputedTiming();
    if (timing?.progress == null) return; // Static marks and reduced motion.

    motion.pause();
    const cycle = Number(timing.duration);
    const from = uncoilingPose(timing.progress);
    const to = straighten ? 0.52 : 0.2;
    const duration = Math.max(1, (680 * Math.abs(to - from)) / 0.32);
    const start = performance.now();
    function tick(now: number) {
      if (motion.playState === "idle") return;
      const t = Math.min(1, Math.max(0, now - start) / duration);
      motion.currentTime = (from + (to - from) * t) * cycle;
      if (t < 1) frame = requestAnimationFrame(tick);
      else if (!straighten) {
        motion.currentTime = 0;
        motion.play();
      }
    }
    frame = requestAnimationFrame(tick);
  };

  if (hovered || focused) move(true);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  logo.addEventListener(
    "pointerenter",
    (event) => {
      if (event.pointerType === "touch") return;
      hovered = true;
      move(true);
    },
    options,
  );
  logo.addEventListener(
    "pointerleave",
    () => {
      if (!hovered) return;
      hovered = false;
      if (!focused) move(false);
    },
    options,
  );
  logo.addEventListener(
    "focus",
    () => {
      focused = logo.matches(":focus-visible");
      if (focused) move(true);
    },
    options,
  );
  logo.addEventListener(
    "blur",
    () => {
      if (!focused) return;
      focused = false;
      if (!hovered) move(false);
    },
    options,
  );
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
  };
}

export function Wordmark() {
  return (
    <span className="untangle-wordmark">
      <svg
        viewBox="0 0 24 24"
        width="40"
        height="40"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          ref={bindThread}
          d="M2 16 C1 8 17 -2 19 8 C21 17 7 27 6 16 C5 5 10 1 17 11 C25 22 17 21 11 15 C3 6 10 3 22 16"
        />
      </svg>
      Untangle
    </span>
  );
}
