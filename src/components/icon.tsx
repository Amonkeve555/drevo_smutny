import fixtures from "@/demo/fixtures.json";
export function Icon({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={fixtures.paths[index] ?? fixtures.paths[0]} />
    </svg>
  );
}
