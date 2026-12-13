import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand } from "../../src/domain/cases";
import { applyInventoryCommand } from "../../src/domain/inventory";
const key = "businessHubV08Demo";
function seed() {
  let state = ensureDemoQuote(createDemoState(), "demo-mail-1").state;
  for (const kind of ["approve-quote", "confirm", "prepare-purchases"] as const)
    state = applyCaseCommand(state, { kind, quoteId: "N-1001" });
  state = applyInventoryCommand(state, {
    kind: "replenish",
    productId: "larch-decking",
  });
  state.purchases.push({
    name: "Starší ruční návrh",
    qty: "3 ks",
    supplier: "Dodavatel B – stavebniny",
    approved: false,
  });
  return state;
}
async function open(
  page: Page,
  state = seed(),
  id = "stock-minimum-larch-decking",
) {
  await page.goto("/");
  await page.evaluate(
    ({ key, state }) => localStorage.setItem(key, JSON.stringify(state)),
    { key, state },
  );
  await page.goto(`/purchases${id ? `?purchase=${id}` : ""}`);
  await expect(
    page.getByRole("heading", { name: "Nákup se všemi souvislostmi" }),
  ).toBeVisible();
}
test("original manual purchasing creates an unapproved proposal and approval is simulated", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174");
  await page.locator('[data-action="tab:4"]').first().click();
  await page.locator("#product").fill("Fiktivní materiál");
  await page.locator("#qty").fill("3");
  await page.locator('[data-action="newpurchase"]').click();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("businessHubV07")!).purchases[0]
          .approved,
    ),
  ).toBe(false);
  await page.locator('[data-action="approve:0"]').click();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("businessHubV07")!).purchases[0]
          .approved,
    ),
  ).toBe(true);
});
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
]) {
  test(`purchasing visual, keyboard and accessibility ${width}`, async ({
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
    if (process.env.PURCHASE_VISUAL_CAPTURE === "1")
      await page.screenshot({
        path: `tests/baseline/purchasing/${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    else
      await expect(page).toHaveScreenshot(["purchasing", `${width}.png`], {
        fullPage: true,
      });
    await page.getByLabel("Hledat nákup", { exact: true }).focus();
    await page.keyboard.type("vruty");
    await expect(page.locator(".purchase-list tbody tr")).toHaveCount(1);
    await page
      .getByRole("link", { name: /Detail nákupu Montážní vruty/ })
      .focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#purchase-detail-heading")).toBeFocused();
    await page.getByRole("button", { name: "+ Nový návrh" }).click();
    await expect(
      page.getByRole("combobox", { name: "Materiál", exact: true }),
    ).toBeFocused();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "✦ AI asistent" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
}
test("overlap/source filters, links and receipt update one shared snapshot", async ({
  page,
}) => {
  await open(page);
  await expect(
    page.getByRole("heading", { name: "Možný překryv nákupů" }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Stav nákupu" })
    .getByRole("button", { name: "Možné překryvy", exact: true })
    .click();
  await expect(page.locator(".purchase-list tbody tr")).toHaveCount(2);
  await page.getByLabel("Zdroj návrhu").selectOption("case");
  await expect(page.locator(".purchase-list tbody tr")).toHaveCount(1);
  await page.locator(".purchase-related").first().click();
  await expect(page).toHaveURL(/purchase=purchase-N-1001-line-1/);
  await page
    .getByRole("button", { name: "Schválit nákup (demo)", exact: true })
    .click();
  await expect(page.locator(".purchase-notice")).toContainText("schválen");
  await page
    .getByRole("button", { name: "Potvrdit příjem (demo)", exact: true })
    .click();
  await expect(
    page.locator(".purchase-detail .purchase-badge").first(),
  ).toHaveText("Přijato (demo)");
  await expect(
    page.getByRole("heading", { name: "Možný překryv nákupů" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Materiál zakázky ↗" }).click();
  await expect(page).toHaveURL(/\/cases\/N-1001\?section=purchasing/);
  await expect(page.locator("#view")).toContainText("Přijato (demo)");
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("businessHubV08Demo")!),
  );
  expect(state.stock[0].qty).toBe(12);
  expect(state.purchases).toHaveLength(4);
  await page.goto("/prototype?view=purchases");
  await expect(page).toHaveURL(/\/purchases$/);
  await page.getByLabel("Hledat nákup", { exact: true }).fill("nenalezeno");
  await expect(
    page.getByRole("heading", { name: "Žádné odpovídající nákupy" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Zrušit filtry" }).click();
  await expect(page.locator(".purchase-list tbody tr")).toHaveCount(4);
});
test("manual catalog/free-text proposals, fractional quantities, reload and unknown/empty states", async ({
  page,
}) => {
  await open(page, createDemoState(), "");
  await expect(
    page.getByRole("heading", { name: "Zatím žádné návrhy" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "+ Nový návrh" }).click();
  await page.getByLabel("Množství", { exact: true }).fill("1,25");
  await page.getByRole("button", { name: "Připravit návrh (demo)" }).click();
  await expect(page.locator(".purchase-notice")).toContainText("Návrh uložen");
  await expect(page).toHaveURL(/purchase=manual-/);
  await page.reload();
  await expect(page.locator(".purchase-detail")).toContainText("1,25 m²");
  await page.getByRole("button", { name: "+ Nový návrh" }).click();
  await page
    .getByRole("combobox", { name: "Materiál", exact: true })
    .selectOption("custom");
  await page
    .getByLabel("Název materiálu", { exact: true })
    .fill("<img src=x onerror=alert(1)>");
  await page.getByLabel("Množství", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Připravit návrh (demo)" }).click();
  await expect(page.locator(".purchase-detail h3")).toHaveText(
    "<img src=x onerror=alert(1)>",
  );
  expect(await page.locator(".purchasing-workspace img").count()).toBe(0);
  await expect(page.locator(".purchase-detail")).toContainText(
    "Bez přesné materiálové vazby",
  );
  await page.goto("/purchases?purchase=unknown");
  await expect(
    page.getByRole("heading", { name: "Nákup není dostupný" }),
  ).toBeVisible();
});
test("failed manual saves retain the draft and cannot navigate or claim success", async ({
  page,
}) => {
  await open(page, createDemoState(), "");
  await page.getByRole("button", { name: "+ Nový návrh" }).click();
  await page.getByLabel("Množství", { exact: true }).fill("-1");
  await page.getByRole("button", { name: "Připravit návrh (demo)" }).click();
  await expect(page.locator(".purchase-error")).toBeVisible();
  await expect(page.getByLabel("Množství", { exact: true })).toHaveValue("-1");
  await page.getByLabel("Množství", { exact: true }).fill("5");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("full");
    };
  });
  await page.getByRole("button", { name: "Připravit návrh (demo)" }).click();
  await expect(page.locator(".purchase-error")).toBeVisible();
  await expect(page.getByLabel("Množství", { exact: true })).toHaveValue("5");
  await expect(page.locator(".purchase-notice")).toBeEmpty();
  await expect(page).toHaveURL(/\/purchases$/);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("businessHubV08Demo")!).purchases
          .length,
    ),
  ).toBe(0);
});
