/** Step-by-step help for connecting Gmail with an app password (static text + CSS animation). */
const steps = [
  {
    title: "Zapněte dvoufázové ověření",
    body: (
      <>
        Bez něj Google heslo aplikace nevytvoří. Otevřete{" "}
        <a
          href="https://myaccount.google.com/signinoptions/two-step-verification"
          target="_blank"
          rel="noreferrer"
        >
          Dvoufázové ověření v Účtu Google
        </a>{" "}
        a zapněte ho. Pokud už ho máte, tento krok přeskočte.
      </>
    ),
  },
  {
    title: "Vytvořte heslo aplikace",
    body: (
      <>
        Otevřete{" "}
        <a
          href="https://myaccount.google.com/apppasswords"
          target="_blank"
          rel="noreferrer"
        >
          Hesla aplikací
        </a>
        , napište název třeba „Business Hub“ a klikněte na Vytvořit. Google
        ukáže 16 písmen a zobrazí je jen jednou, tak si je zkopírujte.
      </>
    ),
  },
  {
    title: "Vyplňte údaje níže",
    body: (
      <>
        E-mail a uživatelské jméno: celá adresa @gmail.com. Heslo: těch 16
        písmen <strong>bez mezer</strong>. IMAP server{" "}
        <code>imap.gmail.com</code> (port 993), SMTP server{" "}
        <code>smtp.gmail.com</code> (port 465).
      </>
    ),
  },
  {
    title: "Klikněte na Připojit",
    body: (
      <>
        Aplikace se nejdřív zkusí přihlásit. Když to projde, schránku uloží a
        můžete načíst e-maily.
      </>
    ),
  },
];

export function GmailGuide() {
  return (
    <details className="card gmail-guide">
      <summary>
        <h2>Návod: připojení Gmailu</h2>
      </summary>
      <div className="gmail-guide-body">
        <div className="gmail-guide-demo" aria-hidden="true">
          <div className="gg-frame gg-f1">
            <span className="gg-label">Dvoufázové ověření</span>
            <span className="gg-switch">
              <span />
            </span>
          </div>
          <div className="gg-frame gg-f2">
            <span className="gg-label">Heslo aplikace</span>
            <span className="gg-password">abcd efgh ijkl mnop</span>
          </div>
          <div className="gg-frame gg-f3">
            <span className="gg-field">imap.gmail.com · 993</span>
            <span className="gg-field">smtp.gmail.com · 465</span>
          </div>
          <div className="gg-frame gg-f4">
            <span className="gg-button">Připojit</span>
            <span className="gg-check">✓ Připojeno</span>
          </div>
          <div className="gg-dots">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
        <ol>
          {steps.map((step) => (
            <li key={step.title}>
              <strong>{step.title}</strong>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="settings-muted">
          Když Google napíše, že hesla aplikací nejsou dostupná, chybí
          dvoufázové ověření. U firemního účtu (Google Workspace) je musí
          povolit správce.
        </p>
      </div>
    </details>
  );
}
