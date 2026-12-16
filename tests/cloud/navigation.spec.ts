import { expect, test, type Page } from "@playwright/test";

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

test("switching pages keeps the loaded workspace without reloading it", async ({
  page,
}) => {
  await login(page);
  const reads: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname === "/api/workspace"
    )
      reads.push(request.url());
  });
  await page.evaluate(() => {
    (window as unknown as { sameDocument: boolean }).sameDocument = true;
  });
  const nav = page.getByRole("navigation", { name: "Hlavní navigace" });
  for (const [label, path, heading] of [
    ["Zakázky", "/orders", "Zakázky"],
    ["Sklad", "/inventory", "Sklad"],
    ["Nákup", "/purchases", "Nákup"],
    ["Přehled", "/", "Přehled"],
  ]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(`http://127.0.0.1:3000${path}`);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    await expect(page.getByText("Načítání pracovního prostoru…")).toHaveCount(
      0,
    );
  }
  // The same document stayed open, so nothing was downloaded again.
  expect(
    await page.evaluate(
      () => (window as unknown as { sameDocument?: boolean }).sameDocument,
    ),
  ).toBe(true);
  expect(reads).toEqual([]);
});
