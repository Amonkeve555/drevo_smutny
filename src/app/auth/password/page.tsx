import Link from "next/link";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { home } from "@/features/landing/site";
import { cloudEnabled } from "@/server/supabase/config";
import {
  recoveryOrigin,
  recoveryCode,
  recoveryVerifier,
} from "@/server/supabase/recovery";

export const metadata = { title: "Obnova hesla | Untangle" };
const messages = {
  email: "Zkontroluj e-mailovou adresu.",
  expired:
    "Odkaz už neplatí nebo jsi ho otevřel v jiném prohlížeči. Vyžádej si nový.",
  password: "Zadej dvakrát stejné heslo o délce 12 až 128 znaků.",
  service: "Odeslání se nepodařilo. Zkus to za chvíli znovu.",
  update:
    "Heslo se nepodařilo změnit. Vyžádej si nový odkaz a zvol jiné heslo.",
};

export default async function PasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; error?: string }>;
}) {
  if (!cloudEnabled()) notFound();
  const host = (await headers()).get("host");
  if (!recoveryOrigin("https://" + host) && !recoveryOrigin("http://" + host))
    redirect(home + "auth/password");
  const { step, error } = await searchParams;
  const jar = await cookies();
  const ready =
    step === "new" &&
    !!jar.get(recoveryCode)?.value &&
    !!jar.get(recoveryVerifier)?.value;
  const sent = step === "sent";
  const message =
    step === "new" && !ready
      ? messages.expired
      : error && Object.hasOwn(messages, error)
        ? messages[error as keyof typeof messages]
        : null;
  return (
    <main className="login-page">
      <section className="card login-card" aria-labelledby="password-title">
        <Link
          className="login-home"
          href="/welcome"
          aria-label="Untangle – zpět na úvodní stránku"
        >
          <Wordmark />
        </Link>
        <h1 id="password-title">
          {sent
            ? "Zkontroluj e-mail"
            : ready
              ? "Nastav si nové heslo"
              : "Zapomenuté heslo"}
        </h1>
        {message && (
          <p className="inbox-feedback error" role="alert">
            {message}
          </p>
        )}
        {sent ? (
          <>
            <p role="status">
              Pokud máš účet a můžeme ti na jeho adresu poslat e-mail, přijde ti
              odkaz pro nastavení hesla. Otevři ho na tomto zařízení ve stejném
              prohlížeči.
            </p>
            <p>
              Zkontroluj i spam. Pokud e-mail nedorazí ani za pár minut, obrať
              se na správce.
            </p>
            <Link className="login-link" href="/auth/password">
              Zadat e-mail znovu
            </Link>
          </>
        ) : (
          <>
            <p>
              {ready
                ? "Vyber si heslo s alespoň 12 znaky."
                : "Zadej e-mail, kterým se přihlašuješ do Untangle. Pošleme ti odkaz pro nastavení nového hesla."}
            </p>
            <form action="/auth/recovery" method="post">
              <input
                type="hidden"
                name="action"
                value={ready ? "update" : "request"}
              />
              {ready ? (
                <>
                  <label htmlFor="password">Nové heslo</label>
                  <input
                    id="password"
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                  <label htmlFor="confirm">Nové heslo znovu</label>
                  <input
                    id="confirm"
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </>
              ) : (
                <>
                  <label htmlFor="email">E-mail</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    maxLength={254}
                    autoComplete="username"
                    required
                  />
                </>
              )}
              <button type="submit" className="primary">
                {ready ? "Uložit nové heslo" : "Poslat odkaz"}
              </button>
            </form>
          </>
        )}
        <Link className="login-link" href="/login">
          Zpět na přihlášení
        </Link>
      </section>
    </main>
  );
}
