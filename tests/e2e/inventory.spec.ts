import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
const key = "businessHubV08Demo";
const seed = () => ensureDemoQuote(createDemoState(), "demo-mail-1").state;
async function open(page: Page, state = seed()) {
  await page.goto("/");
  await page.evaluate(
    ({ key, state }) => localStorage.setItem(key, JSON.stringify(state)),
    { key, state },
  );
  await page.goto("/inventory?product=larch-decking");
  await expect(
    page.getByRole("heading", { name: "Zásoby v souvislostech" }),
  ).toBeVisible();
}
test("original stock replenishment baseline preserves minimum quantity and unchanged inventory", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174");
  await page.locator('[data-action="tab:3"]').first().click();
  await expect(page.locator('[data-action^="buy:"]')).toHaveCount(2);
  await page.locator('[data-action="buy:0"]').click();
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("businessHubV07")!),
  );
  expect(state.purchases[0]).toMatchObject({
    name: "Terasové prkno modřín",
    qty: "48 m²",
    approved: false,
  });
  expect(state.stock[0].qty).toBe(12);
});
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
]) {
  test(`inventory visual, accessibility and keyboard ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.mouse.move(0, 0);
    if (process.env.INVENTORY_VISUAL_CAPTURE === "1")
      await page.screenshot({
        path: `tests/baseline/inventory/${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    else
      await expect(page).toHaveScreenshot(["inventory", `${width}.png`], {
        fullPage: true,
      });
    await page.getByLabel("Hledat materiál nebo zakázku").focus();
    await page.keyboard.type("OSB");
    await expect(page.locator(".inventory-list tbody tr")).toHaveCount(1);
    await page
      .getByRole("link", { name: "Detail OSB 18 mm", exact: true })
      .focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#inventory-detail-heading")).toBeFocused();
    await page.getByRole("button", { name: "✦ AI asistent" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
}
test("stock filters, explicit case links, untracked materials and browser history", async ({
  page,
}) => {
  await open(page);
  await page
    .getByRole("group", { name: "Filtrovat sklad" })
    .getByRole("button", { name: "Pod minimem", exact: true })
    .click();
  await expect(page.locator(".inventory-list tbody tr")).toHaveCount(2);
  await page
    .getByRole("group", { name: "Filtrovat sklad" })
    .getByRole("button", { name: "Chybí pro zakázky", exact: true })
    .click();
  await expect(page.locator(".inventory-list tbody tr")).toHaveCount(2);
  await page.getByLabel("Hledat materiál nebo zakázku").fill("N-1001");
  await expect(page.locator(".inventory-list tbody tr")).toHaveCount(2);
  await page
    .getByRole("link", { name: "Detail Montážní vruty (balení)", exact: true })
    .click();
  await expect(
    page.getByText("Dostupnost ověřte u dodavatele.", { exact: false }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/product=larch-decking/);
  await page.getByRole("link", { name: "Materiál zakázky N-1001 ↗" }).click();
  await expect(page).toHaveURL(/\/cases\/N-1001\?section=purchasing/);
  await page
    .getByRole("link", { name: "Terasové prkno modřín", exact: true })
    .click();
  await expect(page).toHaveURL(/inventory\?product=larch-decking/);
  await page.getByLabel("Hledat materiál nebo zakázku").fill("nenalezeno");
  await expect(
    page.getByRole("heading", { name: "Žádné odpovídající položky" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Zrušit filtry" }).click();
  await expect(page.locator(".inventory-list tbody tr")).toHaveCount(5);
  await page.goto("/inventory?product=unknown");
  await expect(
    page.getByRole("heading", { name: "Položka není dostupná" }),
  ).toBeVisible();
});
test("replenishment persists once, stays unapproved and hands off to the existing purchase list", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Připravit doplnění (demo)" }).click();
  await expect(page.locator(".inventory-notice")).toContainText("je uložen");
  await page.reload();
  await expect(
    page.getByText("Návrh doplnění už je evidovaný.", { exact: false }),
  ).toBeVisible();
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("businessHubV08Demo")!),
  );
  expect(state.purchases).toHaveLength(1);
  expect(state.purchases[0]).toMatchObject({
    qty: "48 m²",
    approved: false,
    productId: "larch-decking",
  });
  expect(state.stock[0].qty).toBe(12);
  await page.getByRole("link", { name: "Otevřít nákup ↗" }).click();
  await expect(page.locator("#view")).toContainText("48 m²");
  await page.getByRole("link", { name: "Sklad", exact: true }).click();
  await expect(page).toHaveURL(/\/inventory$/);
  await page.goto("/prototype?view=stock");
  await expect(page).toHaveURL(/\/inventory$/);
});
test("failed storage cannot claim a replenishment and corrupt data remains untouched", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("full");
    };
  });
  await page.getByRole("button", { name: "Připravit doplnění (demo)" }).click();
  await expect(page.locator(".inventory-error")).toBeVisible();
  await expect(page.locator(".inventory-notice")).toBeEmpty();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("businessHubV08Demo")!).purchases
          .length,
    ),
  ).toBe(0);
  await page.reload();
  await page.evaluate(() => localStorage.setItem("businessHubV08Demo", "{}"));
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Připravit doplnění (demo)" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(() => localStorage.getItem("businessHubV08Demo")),
  ).toBe("{}");
});
