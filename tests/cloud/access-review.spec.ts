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
  await expect(page.locator(".cloud-session")).toContainText("Vlastník");
}

test("owner reviews access with explicit confirmation and sees the retention policy", async ({
  page,
}) => {
  expect((await page.request.get("/api/access")).status()).toBe(401);
  await login(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: /Přístupy a uchovávání dat/ }).click();
  await expect(
    page.getByRole("heading", { name: "Kdo má přístup k firmě" }),
  ).toBeVisible();
  await expect(page.locator(".access-findings")).toContainText(
    "Přístupy zatím nikdo nepotvrdil.",
  );
  await expect(page.locator(".access-table")).toContainText(
    "tester@example.invalid (vy)",
  );
  await expect(page.getByText(/Teď k odstranění: 0 pozvánek/)).toBeVisible();
  const confirm = page.getByRole("button", {
    name: "Potvrdit kontrolu přístupů",
  });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/Prošel\(a\) jsem seznam/).check();
  await confirm.click();
  await expect(
    page.getByText("Kontrola přístupů je zaznamenaná."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Poslední kontroly" }),
  ).toBeVisible();
  await expect(page.locator(".access-findings")).toHaveCount(0);
  const a11y = await new AxeBuilder({ page })
    .include(".access-workspace")
    .analyze();
  expect(a11y.violations).toEqual([]);
  await page.screenshot({
    path: "test-results/access-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/access-390.png",
    fullPage: true,
  });
});
