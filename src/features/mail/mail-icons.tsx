const svg = (path: string) => (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);
export const mailIcons = {
  envelope: svg("M3 6h18v12H3z M3 7l9 6 9-6"),
  envelopeOpen: svg("M3 10l9-6 9 6v9H3z M3 10l9 6 9-6"),
  flag: svg("M5 21V4 M5 4h11l-2 4 2 4H5"),
  trash: svg("M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6"),
};
