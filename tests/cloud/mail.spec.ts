import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function login(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
}

test("owner finds mailbox settings; without the server key nothing can be connected", async ({
  page,
}) => {
  expect((await page.request.get("/api/mail")).status()).toBe(401);
  await login(page);
  await page.goto("/inbox");
  await page.getByRole("link", { name: "Připojit schránku" }).click();
  await expect(page).toHaveURL(/\/settings\/mail$/);
  await expect(
    page.getByRole("heading", { name: "Připojit schránku" }),
  ).toBeVisible();
  await expect(page.getByText(/chybí šifrovací klíč/)).toBeVisible();
  await expect(page.getByLabel("Heslo pro aplikace")).toBeDisabled();
  await expect(
    page.getByText("Zatím není připojená žádná schránka."),
  ).toBeVisible();
  // The server refuses too, even when the form is bypassed.
  const workspace = await (await page.request.get("/api/workspace")).json();
  const response = await page.request.post("/api/mail", {
    headers: { origin: "http://127.0.0.1:3000" },
    data: {
      revision: workspace.revision,
      scope: {
        tenantId: workspace.tenantId,
        selectionVersion: workspace.selectionVersion,
      },
      command: {
        kind: "mail-connect",
        address: "poptavky@firma.cz",
        imapHost: "imap.seznam.cz",
        smtpHost: "smtp.seznam.cz",
        smtpPort: 465,
        username: "poptavky@firma.cz",
        password: "x",
      },
    },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toMatch(/není na serveru zapnuté/);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
