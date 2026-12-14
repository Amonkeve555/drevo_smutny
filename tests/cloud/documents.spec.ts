import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
async function login(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
  await expect(page.locator(".cloud-session")).toContainText("Vlastník");
}
const pdf = Buffer.from("%PDF-1.4\nFiktivní dodací list\n%%EOF");

test("private documents upload with an order link, download as attachment, show on the order and delete with confirmation", async ({
  page,
}) => {
  expect((await page.request.get("/api/documents")).status()).toBe(401);
  await login(page);
  await page.goto("/settings/documents");
  await expect(
    page.getByRole("heading", { name: "Soukromé dokumenty", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Firma zatím nemá žádné dokumenty."),
  ).toBeVisible();

  // Mismatched content is refused by the server, the form keeps the choice.
  await page.getByLabel(/^Soubor/).setInputFiles({
    name: "falesny.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await page
    .getByRole("button", { name: "Nahrát soubor", exact: true })
    .click();
  await expect(page.locator(".document-workspace [role=alert]")).toContainText(
    "Povolené jsou PDF",
  );

  await page.getByLabel(/^Soubor/).setInputFiles({
    name: "Dodací list.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  const order = page.getByRole("combobox", { name: "Příloha zakázky" });
  await order.selectOption({ index: 1 });
  await page
    .getByRole("button", { name: "Nahrát soubor", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Soubor je uložený" }),
  ).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Dodací list.pdf" });
  await expect(row).toContainText("Celý tým firmy");
  await expect(page.getByText(/kdo s dokumenty/i)).toBeVisible();

  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: "Stáhnout Dodací list.pdf" }).click();
  // Headless Chrome reports blob downloads under a generic name; verify the bytes instead.
  const saved = await (await download).path();
  expect(await readFile(saved)).toEqual(pdf);
  await expect(page.locator(".document-activity")).toContainText("stáhl(a)");

  const a11y = await new AxeBuilder({ page })
    .include(".document-workspace")
    .analyze();
  expect(a11y.violations).toEqual([]);

  await page.screenshot({
    path: "test-results/documents-1440.png",
    fullPage: true,
  });
  await row.getByRole("link").click();
  await expect(page).toHaveURL(/\/orders\//);
  const panel = page.locator(".document-panel");
  await expect(panel).toContainText("Dodací list.pdf");
  await panel.screenshot({ path: "test-results/documents-order.png" });

  await page.goto("/settings/documents");
  await page
    .getByRole("button", { name: "Smazat Dodací list.pdf", exact: true })
    .click();
  const remove = page.getByRole("button", {
    name: "Smazat soubor",
    exact: true,
  });
  await expect(remove).toBeDisabled();
  await page.getByLabel("Rozumím, soubor nepůjde obnovit.").check();
  await remove.click();
  await expect(
    page.getByText("Firma zatím nemá žádné dokumenty."),
  ).toBeVisible();
  await expect(page.locator(".document-activity")).toContainText("smazal(a)");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/documents-390.png",
    fullPage: true,
  });
});
