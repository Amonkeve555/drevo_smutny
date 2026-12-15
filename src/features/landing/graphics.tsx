import Image from "next/image";
import team from "./art/posila.webp";

const paths = {
  account: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
  home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  knot: "M2 16C0 7 20-2 17 10S3 25 6 11s18-1 14 6S4 14 8 8s9 13 14 8",
  price: "M3 3h9l10 10-9 9L3 12zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7z",
  people:
    "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4a4 4 0 0 1 0 7.5M18 14a5 5 0 0 1 4 5v2",
  expand: "M6 18 18 6M6 6h12v12",
  down: "M12 3v18m-7-7 7 7 7-7",
  up: "M12 21V3m-7 7 7-7 7 7",
  menu: "M3 8h18M3 16h18",
  close: "M5 5l14 14m0-14L5 19",
  play: "M6 4Q6 2 8 3l13 8q1 1 0 2L8 21Q6 22 6 20z",
  pause: "M5 4h5v16H5z M14 4h5v16h-5z",
  replay: "M4 10a8.3 8.3 0 1 1 .8 7M4 4v6h6",
  plus: "M4 12h16M12 4v16",
  mail: "M2 5h20v14H2zM2 6l10 8L22 6",
  file: "M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h4",
  box: "M2 7l10-5 10 5v10l-10 5-10-5zm0 0 10 5 10-5M7 4.5l10 5M12 12v10",
  check: "m4 12 5 5L20 6",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 7v3",
};

export function Glyph({ name }: { name: keyof typeof paths }) {
  const solid = name === "play" || name === "pause";
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill={solid ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={solid ? 0 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="lp-wordmark">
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
        <path d="M2 16 C1 8 17 -2 19 8 C21 17 7 27 6 16 C5 5 10 1 17 11 C25 22 17 21 11 15 C3 6 10 3 22 16" />
      </svg>
      Untangle
    </span>
  );
}

export function Crew() {
  return (
    <div className="lp-crew">
      <Image
        src={team}
        sizes="(max-width: 900px) 100vw, 55vw"
        alt="Čtyři parťáci z Untangle běží do kanceláře."
      />
      <div>
        {["Standa", "Roman", "Lukyn", "Mára"].map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
    </div>
  );
}
