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
  "Ukaž nám, kde se ti práce zadrhává. Na jedné zakázce ti ukážeme, jak AI agenti pomůžou s poptávkou, skladem i nabídkou.";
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
    "Údaje z e-mailu putují do tabulky, z tabulky do nabídky a odtud do objednávky. Agent může připravit položky rovnou z poptávky. Stačí je porovnat s původní zprávou a potvrdit.",
  ],
  [
    "Kdo měl sakra odpovědět?",
    "Poptávka přistane ve společné schránce. Agent ji přiřadí obchodníkovi, připraví odpověď a upozorní ho, když zpráva zůstane bez reakce. Odeslání potvrdí člověk.",
  ],
  [
    "Slibujeme zboží, které nemáme.",
    "Před potvrzením termínu může agent porovnat nabídku se stavem skladu. U každé položky ukáže, co chybí, a připraví návrh nákupu pro kolegu, který o něm rozhodne.",
  ],
  [
    "Kolik bude stát doprava? Zase to počítám od nuly.",
    "Zákazník čeká na telefonu a ty hledáš ceník. Agent může podle adresy, nákladu a tvých sazeb navrhnout cenu dopravy. Než ji slíbíš, zkontroluješ výpočet.",
  ],
];

const steps = [
  [
    "Sedneme si k jedné zakázce.",
    "Spolu s kolegy projdeme cestu od prvního e-mailu až po expedici. Označíme, kde práce stojí a co se zadává dvakrát.",
  ],
  [
    "Necháme agenty zkusit rutinu.",
    "Na smyšleném příkladu ukážeme, co agent přečte, co připraví a kdy se má raději zeptat.",
  ],
  [
    "Spočítáme, co se vyplatí.",
    "Porovnáme čas a počet oprav u stejné zakázky před změnou a po ní. Teprve pak spolu vybereme další krok.",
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
              jen Jana, první schůzku chceme s Janou. Právě ona ví, proč každou
              třetí musí přepsat ručně.
            </p>
            <p>
              Postavíme ukázku podle toho, jak tvoje firma funguje. Co smí agent
              připravit a co musí vždycky schválit člověk, domluvíme spolu.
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
