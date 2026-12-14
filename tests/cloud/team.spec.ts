import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
async function login(
  page: import("@playwright/test").Page,
  email = "tester@example.invalid",
) {
  await page.goto("/login");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
  await expect(page.locator(".cloud-session")).toContainText("Vlastník");
}
test("owner shares fictional data by reviewed code; viewer isolation, switching and revocation survive real SQL", async ({
  page,
  browser,
}) => {
  await login(page);
  const a = await (await page.request.get("/api/workspace")).json();
  const bad = await page.request.post("/api/team", {
    headers: { origin: "https://foreign.invalid" },
    data: { action: "accept", code: "x".repeat(43) },
  });
  expect(bad.status()).toBe(403);
  await page.goto("/settings/team");
  await expect(
    page.getByRole("heading", { name: "Členové", exact: true }),
  ).toBeVisible();
  await page.getByLabel("E-mail pozvaného").fill("member@example.invalid");
  await page
    .getByRole("button", { name: "Vytvořit pozvánku", exact: true })
    .click();
  await expect(page.getByText(/Kód pro member@example.invalid/)).toBeVisible();
  const code = await page.getByLabel("Kód k předání").inputValue();
  expect(code).toHaveLength(43);
  const memberContext = await browser.newContext({
    baseURL: "http://127.0.0.1:3000",
    locale: "cs-CZ",
    reducedMotion: "reduce",
  });
  const member = await memberContext.newPage();
  await login(member, "member@example.invalid");
  const b = await (await member.request.get("/api/workspace")).json();
  expect(b.tenantId).not.toBe(a.tenantId);
  await member.goto("/settings/team");
  await member.getByLabel("Kód pozvánky", { exact: true }).fill(code);
  await member
    .getByRole("button", { name: "Přijmout pozvánku", exact: true })
    .click();
  await expect(member.locator(".team-workspace p[role=status]")).toContainText(
    "Byli jste úspěšně přidáni do firmy",
  );
  await expect(member.locator(".team-joined")).toContainText(
    "Úspěšně přidáno do firmy",
  );
  await expect(member.locator(".team-joined")).toContainText(
    "Vaše role: Pouze čtení",
  );
  await expect(member.getByLabel("Dostupná firma")).toHaveValue(a.tenantId);
  await member.getByRole("checkbox").check();
  await member
    .getByRole("button", { name: "Přepnout firmu", exact: true })
    .click();
  await expect(member).toHaveURL("http://127.0.0.1:3000/");
  await expect(member.locator(".cloud-session")).toContainText("Pouze čtení");
  const shared = await (await member.request.get("/api/workspace")).json();
  expect(shared.tenantId).toBe(a.tenantId);
  expect(shared.state).toEqual(a.state);
  const denied = await member.request.put("/api/workspace", {
    headers: { origin: "http://127.0.0.1:3000" },
    data: {
      revision: shared.revision,
      scope: {
        tenantId: shared.tenantId,
        selectionVersion: shared.selectionVersion,
      },
      state: { ...shared.state, km: 999 },
    },
  });
  expect(denied.status()).toBe(503);
  await member.goto("/inventory?product=kvh-120-160");
  await expect(
    member.getByRole("button", { name: "Připravit doplnění (demo)" }).first(),
  ).toBeDisabled();
  await member.goto("/settings/actions");
  await expect(
    member.getByText("Máte přístup pouze pro čtení.", { exact: true }),
  ).toBeVisible();
  await expect(
    member.getByRole("button", { name: "Nový ukázkový e-mail", exact: true }),
  ).toBeDisabled();
  await member.goto("/settings/team");
  await expect(
    member.getByText("Členy a pozvánky spravuje vlastník firmy."),
  ).toBeVisible();
  expect(
    await member.getByRole("heading", { name: "Členové", exact: true }).count(),
  ).toBe(0);
  await page.getByRole("button", { name: "Načíst tým znovu" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "member@example.invalid" }),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "member@example.invalid" })
    .getByRole("button", { name: "Odebrat", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Potvrdit změnu", exact: true })
    .click();
  await expect(page.locator(".team-workspace p[role=status]")).toContainText(
    "Změna týmu byla potvrzena",
  );
  expect((await member.request.get("/api/workspace")).status()).toBe(503);
  await member.reload();
  await expect(
    member.getByText("Přístup byl odebrán", { exact: true }),
  ).toBeVisible();
  await member.getByLabel("Dostupná firma").selectOption(b.tenantId);
  await member.getByRole("checkbox").check();
  await member
    .getByRole("button", { name: "Přepnout firmu", exact: true })
    .click();
  await expect(member.locator(".cloud-session")).toContainText("Vlastník");
  await memberContext.close();
});
for (const width of [1440, 390])
  test(`team settings accessibility keyboard and reduced motion ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    const c = await (await page.request.get("/api/team")).json();
    await page.route("**/api/team", (route) =>
      route.fulfill({
        json: {
          ...c,
          members: c.members.filter(
            (m: { email: string }) => m.email === "tester@example.invalid",
          ),
          invitations: [],
          events: [],
        },
      }),
    );
    await page.goto("/settings/team");
    await expect(
      page.getByRole("heading", { name: "Členové", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveTitle("Business Hub v0.8 | Dřevo Smutný");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByLabel("Název", { exact: true }).focus();
    await expect(page.getByLabel("Název", { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Uložit název", exact: true }),
    ).toBeFocused();
    await page
      .getByRole("button", { name: "Uložit název", exact: true })
      .blur();
    await page.evaluate(() => window.scrollTo(0, 0));
    await mkdir("tests/baseline/team", { recursive: true });
    if (process.env.TEAM_VISUAL_CAPTURE === "1")
      await page.screenshot({
        path: `tests/baseline/team/${width}.png`,
        fullPage: true,
      });
    else
      await expect(page).toHaveScreenshot(["team", `${width}.png`], {
        fullPage: true,
        maxDiffPixelRatio: 0.005,
      });
  });
