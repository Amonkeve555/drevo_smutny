import { test, expect } from "@playwright/test";

test("original standalone orders baseline and creation/status behavior", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174");
  await page.locator('[data-action="tab:2"]').first().click();
  await expect(page.locator("[data-order]")).toHaveCount(3);
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("http://127.0.0.1:4174");
    await page.locator('[data-action="tab:2"]').first().click();
    if (process.env.ORIGINAL_ORDERS_CAPTURE === "1")
      await page.screenshot({
        path: `tests/baseline/original-orders/${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    else
      await expect(page).toHaveScreenshot(["original-orders", `${width}.png`], {
        fullPage: true,
      });
  }
  await page.locator("#oname").fill("Fiktivní pergola");
  await page.locator("#customer").fill("Ukázkový zákazník");
  await page.locator("#place").fill("Fiktivní místo");
  await page.locator('[data-action="addorder"]').click();
  await page.locator('[data-order="3"]').selectOption("Připraveno");
  await page.reload();
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("businessHubV07")!),
  );
  expect(state.orders[3]).toMatchObject({
    name: "Fiktivní pergola",
    customer: "Ukázkový zákazník",
    place: "Fiktivní místo",
    status: "Připraveno",
  });
});

import AxeBuilder from "@axe-core/playwright";
import { createDemoState } from "../../src/demo/schema";
import { normalizeCaseState } from "../../src/demo/case-adapter";
import { ensureDemoQuote } from "../../src/domain/inbox";
import { applyCaseCommand } from "../../src/domain/cases";
const key = "businessHubV08Demo";
async function openOrders(
  page: import("@playwright/test").Page,
  state = createDemoState(),
  url = "/orders",
) {
  await page.goto("/");
  await page.evaluate(
    ({ key, state }) => localStorage.setItem(key, JSON.stringify(state)),
    { key, state },
  );
  await page.goto(url);
  await expect(
    page.getByRole("heading", { name: "Zakázky", exact: true }),
  ).toBeVisible();
}
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
]) {
  test(`orders visual, keyboard and accessibility ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openOrders(page);
    for (const name of ["list", "detail"]) {
      if (name === "detail") {
        await page
          .getByRole("link", { name: "KVH hranoly", exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name: "KVH hranoly", exact: true }),
        ).toBeVisible();
      }
      await expect(page.locator(".orders-workspace")).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.mouse.move(0, 0);
      if (process.env.ORDERS_VISUAL_CAPTURE === "1")
        await page.screenshot({
          path: `tests/baseline/orders/${width}-${name}.png`,
          fullPage: true,
          animations: "disabled",
        });
      else
        await expect(page).toHaveScreenshot(
          ["orders", `${width}-${name}.png`],
          { fullPage: true },
        );
    }
    await page.getByLabel("Ručně jsem ověřil/a dostupnost materiálu.").focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Označit jako připravenou (demo)" }),
    ).toBeFocused();
    await page.getByRole("button", { name: "✦ AI asistent" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
}
test("standalone creation, editing, preparation, delivery and dashboard/pipeline stay consistent", async ({
  page,
}) => {
  await openOrders(page);
  await page.getByRole("button", { name: "Nová zakázka", exact: true }).click();
  await page
    .getByLabel("Název zakázky", { exact: true })
    .fill("Fiktivní pergola");
  await page.getByLabel("Zákazník", { exact: true }).fill("Ukázkový zákazník");
  await page.getByLabel("Místo dodání", { exact: true }).fill("Ukázkové místo");
  await page
    .getByRole("button", { name: "Vytvořit zakázku", exact: true })
    .click();
  await expect(page).toHaveURL(/\/orders\/manual-order-/);
  const url = page.url();
  await expect(
    page.getByRole("heading", { name: "Fiktivní pergola", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Označit jako připravenou (demo)" }),
  ).toBeDisabled();
  await page
    .getByLabel("Místo dodání", { exact: true })
    .fill("Nové ukázkové místo");
  await expect(
    page.getByRole("button", { name: "Označit jako připravenou (demo)" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Uložit údaje", exact: true }).click();
  await expect(page.locator(".order-notice")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Místo dodání", { exact: true })).toHaveValue(
    "Nové ukázkové místo",
  );
  await page.getByLabel("Ručně jsem ověřil/a dostupnost materiálu.").check();
  await page
    .getByRole("button", { name: "Označit jako připravenou (demo)" })
    .click();
  await page
    .getByRole("button", { name: "Zařadit do plánu", exact: true })
    .click();
  await expect(
    page.getByLabel("Název zakázky", { exact: true }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Otevřít plán rozvozů ↗" }).click();
  const stop = page
    .locator(".delivery-stop")
    .filter({ hasText: "Fiktivní pergola" });
  await expect(stop).toBeVisible();
  await stop
    .getByRole("link", { name: "Detail objednávky ↗", exact: true })
    .click();
  await expect(page).toHaveURL(url);
  await page
    .getByRole("button", { name: "Zahájit rozvoz (demo)", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Čeká na materiál", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Potvrdit doručení (demo)", exact: true })
    .click();
  await expect(page.locator(".order-badge")).toHaveText("Dokončeno");
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("businessHubV08Demo")!),
  );
  expect(saved.routeOrderIds).not.toContain(saved.orders.at(-1).id);
  expect(saved.stock[0].qty).toBe(12);
  expect(saved.purchases).toHaveLength(0);
  await page.goto("/?view=pipeline&stage=6");
  await page.getByRole("link", { name: /Fiktivní pergola/ }).click();
  await expect(page).toHaveURL(url);
  await page.goto("/");
  await expect(page.locator(".compact-kpis .metric")).toHaveText([
    "3",
    "6",
    "2",
    "2",
  ]);
});
test("stable links, quoted orders, filters, empty and missing records, and legacy redirects", async ({
  page,
}) => {
  let state = ensureDemoQuote(createDemoState(), "demo-mail-1").state;
  for (const kind of ["approve-quote", "confirm"] as const)
    state = applyCaseCommand(state, { kind, quoteId: "N-1001" });
  state = normalizeCaseState(state);
  state.orders.reverse();
  await openOrders(page, state);
  await page.getByLabel("Hledat zakázku", { exact: true }).fill("N-1001");
  // Search is deliberately based on explicit order identifiers and fields, including its name.
  await expect(page.locator(".order-table-scroll tbody tr")).toHaveCount(1);
  await page.locator(".order-table-scroll tbody a").first().click();
  await expect(page).toHaveURL(/\/cases\/N-1001/);
  await page.goto("/prototype?view=orders&index=3");
  await expect(page).toHaveURL(/\/orders\/demo-order-1$/);
  await expect(
    page.getByRole("heading", { name: "Terasová prkna", exact: true }),
  ).toBeVisible();
  await page.goto("/orders");
  await page
    .getByRole("combobox", { name: "Stav zakázky", exact: true })
    .selectOption("Dokončeno");
  await expect(
    page.getByRole("heading", { name: "Žádné odpovídající zakázky" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Zrušit filtry" }).click();
  await page.getByLabel("Hledat zakázku", { exact: true }).fill("nenalezeno");
  await expect(page.locator(".order-table-scroll tbody tr")).toHaveCount(0);
  await page.goto("/orders/missing");
  await expect(
    page.getByRole("heading", { name: "Zakázka není dostupná" }),
  ).toBeVisible();
  await page.goto("/orders?legacyIndex=999");
  await expect(
    page.getByText(
      "Vybraná původní zakázka není dostupná. Vyberte ji z přehledu.",
    ),
  ).toBeVisible();
  state.orders = [];
  state.route = [];
  state.routeOrderIds = [];
  await openOrders(page, state);
  await expect(
    page.getByRole("heading", { name: "Žádné odpovídající zakázky" }),
  ).toBeVisible();
});
test("failed local saves retain edited fields; stale changes reject and missing address blocks planning", async ({
  page,
}) => {
  await openOrders(page, createDemoState(), "/orders/demo-order-2");
  await page.getByLabel("Místo dodání", { exact: true }).fill("");
  await page.getByRole("button", { name: "Uložit údaje", exact: true }).click();
  await page.getByLabel("Ručně jsem ověřil/a dostupnost materiálu.").check();
  await page
    .getByRole("button", { name: "Označit jako připravenou (demo)" })
    .click();
  await expect(
    page.getByRole("button", { name: "Zařadit do plánu", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Název zakázky", { exact: true })
    .fill("<script>fiktivní text</script>");
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("businessHubV08Demo")!);
    state.orders[1].customer = "Změna v jiném okně";
    localStorage.setItem("businessHubV08Demo", JSON.stringify(state));
    window.dispatchEvent(new Event("storage"));
  });
  await page.getByRole("button", { name: "Uložit údaje", exact: true }).click();
  await expect(page.locator(".order-error")).toContainText(
    "Zakázka se změnila",
  );
  await expect(page.getByLabel("Název zakázky", { exact: true })).toHaveValue(
    "<script>fiktivní text</script>",
  );
  await page.getByRole("button", { name: "Zahodit změny" }).click();
  await page
    .getByLabel("Název zakázky", { exact: true })
    .fill("Neuložený návrh");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("full");
    };
  });
  await page.getByRole("button", { name: "Uložit údaje", exact: true }).click();
  await expect(page.locator(".order-error")).toBeVisible();
  await expect(page.getByLabel("Název zakázky", { exact: true })).toHaveValue(
    "Neuložený návrh",
  );
  await expect(page.locator(".order-notice")).toHaveCount(0);
});

test("manual readiness review expires on external edits and invalid legacy indexes never select a record", async ({
  page,
}) => {
  await openOrders(page, createDemoState(), "/orders/demo-order-2");
  await page.getByLabel("Ručně jsem ověřil/a dostupnost materiálu.").check();
  await expect(
    page.getByRole("button", { name: "Označit jako připravenou (demo)" }),
  ).toBeEnabled();
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("businessHubV08Demo")!);
    state.orders[1].place = "Jiné fiktivní místo";
    localStorage.setItem("businessHubV08Demo", JSON.stringify(state));
    window.dispatchEvent(new Event("storage"));
  });
  await expect(
    page.getByLabel("Ručně jsem ověřil/a dostupnost materiálu."),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Označit jako připravenou (demo)" }),
  ).toBeDisabled();
  await page.goto("/prototype?view=orders&index=not-an-index");
  await expect(page).toHaveURL(/\/orders\?legacyIndex=invalid$/);
  await expect(
    page.getByText(
      "Vybraná původní zakázka není dostupná. Vyberte ji z přehledu.",
    ),
  ).toBeVisible();
});
