import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("login gates data, cookie sessions persist drafts across browsers, bridge saves, and logout denies access", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/workspace")).status()).toBe(401);
  await expect(
    page.getByRole("heading", { name: "Vítejte zpět" }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await expect(page.locator("p[role=alert]")).toBeVisible();
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
  await expect(
    page.getByText("Soukromá ukázková firma · cloudové ukládání"),
  ).toBeVisible();
  const cookies = await page.context().cookies();
  expect(
    cookies
      .filter((cookie) => cookie.name.startsWith("sb-"))
      .every((cookie) => cookie.httpOnly),
  ).toBe(true);
  const badOrigin = await page.request.put("/api/workspace", {
    headers: { origin: "https://evil.invalid" },
    data: {},
  });
  expect(badOrigin.status()).toBe(403);
  await page.goto("/prototype?view=unknown");
  await expect(page).toHaveURL("http://127.0.0.1:3000/inbox?legacyIndex=0");
  const draft = page.getByRole("textbox", {
    name: "Návrh odpovědi",
    exact: true,
  });
  await draft.fill("Fiktivní návrh uložený v databázi.");
  await expect(page.getByText("Uloženo v pracovním prostoru.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  const second = await browser.newContext({
    storageState: { cookies, origins: [] },
  });
  try {
    const another = await second.newPage();
    await another.goto("/inbox");
    await expect(
      another.getByRole("textbox", { name: "Návrh odpovědi", exact: true }),
    ).toHaveValue("Fiktivní návrh uložený v databázi.");
  } finally {
    await second.close();
  }
  await page
    .getByRole("button", { name: /Vytvořit kalkulaci|Otevřít kalkulaci/ })
    .click();
  await expect(page).toHaveURL(/\/prototype/);
  await expect(
    page.getByText(/Uloženo v soukromé ukázkové firmě/),
  ).toBeVisible();
  await page.locator("#qplace").fill("Fiktivní místo");
  await expect(
    page.getByText(/Uloženo v soukromé ukázkové firmě/),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("#qplace")).toHaveValue("Fiktivní místo");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.goto("/");
  await page.getByRole("button", { name: "Odhlásit se" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/workspace")).status()).toBe(401);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: `test-results/cloud-login-${width}.png` });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test("failed cloud saves retain the draft and cannot approve or open a quote", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await page.goto("/inbox");
  const draft = page.getByRole("textbox", {
    name: "Návrh odpovědi",
    exact: true,
  });
  await expect(draft).toBeVisible();
  await page.route("**/api/workspace", async (route) => {
    if (route.request().method() === "PUT")
      await route.fulfill({ status: 409, json: { error: "Conflict" } });
    else await route.continue();
  });
  await draft.fill("Neuložený fiktivní návrh.");
  await expect(page.locator("p[role=alert]")).toBeVisible();
  await expect(draft).toHaveValue("Neuložený fiktivní návrh.");
  await expect(
    page.getByRole("button", { name: /Schválit odpověď|Odpověď schválena/ }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: /Vytvořit kalkulaci|Otevřít kalkulaci/ }),
  ).toBeDisabled();
});
