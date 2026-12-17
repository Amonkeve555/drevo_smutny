import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import consulting from "./art/cena.webp";
import { Crew, Glyph } from "./graphics";
import { Wordmark } from "@/components/wordmark";
import { Navigation } from "./navigation";
import { Story } from "./story";
import { ContactDialog, ContactLink } from "./contact";
import { email, home, mailto } from "./site";
import "@fontsource-variable/caveat";

const title = "Untangle | Máš práce nad hlavu?";
const description =
  "V Untangle pomáháme firmám zjednodušit procesy. Najdeme, kde se práce zadrhává, upravíme postupy a propojíme systémy. AI zapojíme tam, kde dává smysl.";
const shareImage = {
  url: home + "untangle-share.jpg",
  width: 1200,
  height: 630,
  alt: "Untangle – Máš práce nad hlavu? Rozmotáme to. Komiksová kancelář zavalená úkoly.",
};

export const landingMetadata: Metadata = {
  title,
  description,
  alternates: { canonical: home },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: home,
    siteName: "Untangle",
    type: "website",
    locale: "cs_CZ",
    images: [shareImage],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [shareImage],
  },
};

const problems = [
  [
    "Pořád něco přepisujeme.",
    "Údaje z poptávky stačí zadat jednou. Propojíme formulář s nabídkou a objednávkou. Pokud ti každý zákazník píše jinak, může AI z e-mailu vyčíst položky a množství. Ty je jen zkontroluješ.",
  ],
  [
    "Kdo měl sakra odpovědět?",
    "Poptávku ve společné schránce viděli všichni. Zákazník pořád čeká. Někdy stačí domluvit, kdo si nové zprávy rozebírá, a u každé označit, kdo odpoví a do kdy.",
  ],
  [
    "Slibujeme zboží, které nemáme.",
    "Propojíme nabídky se skladem. Už při tvorbě nabídky uvidíš, kolik kusů je volných a kolik jich chybí. Termín zákazníkovi slíbíš, až ho ověříš s nákupem.",
  ],
  [
    "Kolik bude stát doprava? Zase to počítám od nuly.",
    "Zákazník čeká na telefonu a ty hledáš ceník. Přidáme do nabídky kalkulačku, která z adresy, hmotnosti nákladu a tvých sazeb spočítá cenu dopravy rovnou při hovoru.",
  ],
];

const steps = [
  [
    "Ukážeš nám, jak to děláš.",
    "S tebou a kolegy projdeme jeden běžný úkol od začátku do konce. Všimneme si, kde se čeká, co se přepisuje a který krok by šel vynechat.",
  ],
  [
    "Zkusíme to jednodušeji.",
    "Někdy pomůže jasné rozdělení práce, jindy propojení dvou programů. Když ti čas zabírá třeba čtení stovek zpráv, vyzkoušíme, kolik práce ušetří AI.",
  ],
  [
    "Spočítáme, co se vyplatí.",
    "U stejného úkolu porovnáme čas a počet oprav před změnou a po ní. Společně pak rozhodneme, co má cenu zavést do běžného provozu.",
  ],
];
export function Landing({
  signedIn = false,
  signedOut = false,
}: {
  signedIn?: boolean;
  signedOut?: boolean;
}) {
  return (
    <div className="lp">
      <a className="lp-skip" href="#uvod">
        Přejít k obsahu
      </a>
      <header>
        <Link
          className="lp-account"
          href={signedIn ? "/" : "/login"}
          prefetch={false}
          aria-label={signedIn ? "Otevřít pracovní prostor" : undefined}
        >
          <Glyph name="account" />
          {signedIn ? (
            <span>
              <span>Otevřít pracovní </span>prostor
            </span>
          ) : (
            "Přihlásit se"
          )}
        </Link>
        <Navigation />
        {signedOut && (
          <p className="lp-signed-out" role="status">
            Odhlášení proběhlo v pořádku.
          </p>
        )}
      </header>
      <main className="lp-main">
        <Story />
        <section
          className="lp-section lp-problems"
          id="co-vas-stve"
          aria-labelledby="lp-problem-title"
        >
          <div>
            <div className="lp-sketch">
              <Glyph name="knot" />
            </div>
            <h2 id="lp-problem-title">
              Co tebe a tvoje kolegy nejvíc <em>štve?</em>
            </h2>
            <p>Kterou větu slýcháš v práci nejčastěji?</p>
          </div>
          <div className="lp-faq">
            {problems.map(([summary, text], i) => (
              <details key={summary} name="problem" open={i === 0}>
                <summary>
                  {summary}
                  <Glyph name="plus" />
                </summary>
                <p>{text}</p>
              </details>
            ))}
          </div>
        </section>
        <section
          className="lp-section lp-how"
          id="jak-pomuzem"
          aria-labelledby="lp-how-title"
        >
          <div className="lp-sketch">
            <Glyph name="bolt" />
          </div>
          <h2 id="lp-how-title">
            Jak ti <em>pomůžem</em>
          </h2>
          <ol>
            {steps.map(([title, text], i) => (
              <li key={title}>
                <span>0{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="lp-section lp-why"
          id="proc-my"
          aria-labelledby="lp-why-title"
        >
          <Crew />
          <div>
            <h2 id="lp-why-title">
              Proč <em>my?</em>
            </h2>
            <p>
              Jsme Standa, Roman, Lukyn a Mára. Když nám řekneš, že faktury řeší
              jen Jana, první schůzku chceme s Janou. Právě ona ví, proč u každé
              třetí faktury hledá v e-mailech číslo zakázky.
            </p>
            <p>
              Třeba stačí přidat číslo zakázky do objednávky a domluvit se s
              dodavatelem, že ho uvede i na faktuře. Jestli tím Janě ušetříme
              celé pátrání, máme hotovo.
            </p>
          </div>
        </section>
        <section
          className="lp-section lp-price"
          id="cena"
          aria-labelledby="lp-price-title"
        >
          <div>
            <h2 id="lp-price-title">
              A kolik to jako <em>bude stát?</em>
            </h2>
            <p>
              Každá firma to má trochu jinak. Chvíli ti budeme koukat přes
              rameno, až budeš řešit běžnou zakázku. Společně najdeme, kde to
              máš zacuckaný.
            </p>
            <p>
              Možná stačí zrychlit odpovědi na poptávky. Možná bude potřeba
              propojit obchod se skladem. Dostaneš konkrétní návrh řešení i s
              cenou. Pak se rozhodneš, jestli do toho půjdeme.
            </p>
            <ContactLink />
            <a className="lp-email" href={mailto}>
              {email}
            </a>
          </div>
          <Image
            src={consulting}
            alt="Roman v oranžové mikině se dívá majiteli přes rameno, když spolu procházejí zakázku na notebooku."
            sizes="(max-width: 1100px) 90vw, 41vw"
          />
        </section>
        <footer className="lp-footer">
          <Wordmark />
          <a href="#uvod">
            Zpátky na začátek <Glyph name="up" />
          </a>
        </footer>
      </main>
      <ContactDialog />
    </div>
  );
}
