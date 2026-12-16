import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { Glyph } from "@/features/landing/graphics";
import "@fontsource-variable/caveat";

export const metadata = { title: "Stránka nenalezena | Untangle" };

export default function NotFound() {
  return (
    <main className="lp lp-missing">
      <Wordmark />
      <div className="lp-error-code" aria-hidden="true">
        4
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M2 16 C1 8 17 -2 19 8 C21 17 7 27 6 16 C5 5 10 1 17 11 C25 22 17 21 11 15 C3 6 10 3 22 16" />
        </svg>
        4
      </div>
      <h1>Tak tady jsme se zamotali.</h1>
      <p>Chyba 404. Tuhle stránku jsme nenašli.</p>
      <Link href="/welcome" className="lp-button">
        Zpátky na úvod <Glyph name="up" />
      </Link>
    </main>
  );
}
