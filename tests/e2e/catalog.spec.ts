import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createDemoState } from "../../src/demo/schema";
import { ensureDemoQuote } from "../../src/domain/inbox";
const key = "businessHubV08Demo";

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`add a fictional supplier and stocked goods ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(
      ({ key, state }) => localStorage.setItem(key, JSON.stringify(state)),
      {
        key,
        state: ensureDemoQuote(createDemoState(), "demo-mail-1").state,
      },
    );
    await page.goto("/settings/suppliers");
    await page.getByRole("button", { name: "+ Přidat dodavatele" }).click();
    await expect(page.getByLabel("Název dodavatele")).toBeFocused();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByLabel("Název dodavatele").fill("Pila Novák (fiktivní)");
    await page.getByLabel("Zaměření").fill("Řezivo");
    const first = page.getByRole("group", { name: "Kontakt 1" });
    await first.getByLabel("Jméno").fill("Jan Novák");
    await first.getByLabel("Telefon").fill("+420 601 000 111");
    await page.getByRole("button", { name: "+ Přidat kontakt" }).click();
    const second = page.getByRole("group", { name: "Kontakt 2" });
    await second.getByLabel("Jméno").fill("Eva Malá");
    await second.getByLabel("E-mail").fill("eva@example.test");
    await page.getByRole("button", { name: "Uložit dodavatele" }).click();
    await expect(
      page.locator(".settings-workspace > .inventory-notice"),
    ).toContainText("Dodavatel Pila Novák (fiktivní) je uložen.");
    await expect(
      page.getByRole("heading", { name: "Pila Novák (fiktivní)" }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Detail Pila Novák (fiktivní) ↗" })
      .click();
    const detail = page.locator(".settings-supplier-detail");
    await expect(
      detail.getByRole("link", { name: "+420 601 000 111" }),
    ).toHaveAttribute("href", "tel:+420601000111");
    await expect(
      detail.getByRole("link", { name: "eva@example.test" }),
    ).toHaveAttribute("href", "mailto:eva@example.test");
    await detail.getByRole("button", { name: "Upravit kontakty" }).click();
    await detail.getByRole("button", { name: "Odebrat kontakt 1" }).click();
    await detail
      .getByRole("group", { name: "Kontakt 1" })
      .getByLabel("Funkce")
      .fill("účetní");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await detail.getByRole("button", { name: "Uložit kontakty" }).click();
    await expect(detail.locator(".inventory-notice")).toContainText(
      "Kontakty jsou uložené.",
    );
    await expect(detail.locator(".catalog-contact-list li")).toHaveCount(1);
    await expect(detail.locator(".catalog-contact-list li")).toContainText(
      "Eva Malá · účetní",
    );
    // Duplicate names are rejected and the draft stays.
    await page.getByRole("button", { name: "+ Přidat dodavatele" }).click();
    await page.getByLabel("Název dodavatele").fill("pila novák (fiktivní)");
    await page.getByRole("button", { name: "Uložit dodavatele" }).click();
    await expect(page.locator(".catalog-form [role=alert]")).toContainText(
      "už existuje",
    );
    await expect(page.getByLabel("Název dodavatele")).toHaveValue(
      "pila novák (fiktivní)",
    );

    await page.goto("/inventory");
    await page.getByRole("button", { name: "+ Přidat zboží" }).click();
    await expect(page.getByLabel("Název zboží")).toBeFocused();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByLabel("Název zboží").fill("Hranol smrk 100 × 100");
    await page.getByLabel("Jednotka").selectOption("m");
    await page
      .getByLabel("Dodavatel")
      .selectOption({ label: "Pila Novák (fiktivní)" });
    await page.getByLabel("Množství skladem").fill("25,5");
    await page.getByLabel("Minimální zásoba").fill("40");
    await page.getByLabel("Nákupní cena za jednotku (Kč)").fill("89,90");
    await page.getByRole("button", { name: "Uložit zboží" }).click();
    await expect(page.locator(".inventory-notice")).toContainText(
      "Zboží Hranol smrk 100 × 100 je uloženo na skladě.",
    );
    const row = page
      .locator(".inventory-list tbody tr")
      .filter({ hasText: "Hranol smrk 100 × 100" });
    await expect(row).toContainText("25,5");
    await page.reload();
    await expect(row).toContainText("Pila Novák (fiktivní)");
    // Edit the stock and delete the item again.
    await row.getByRole("link", { name: "Detail" }).click();
    const itemDetail = page.locator(".inventory-detail");
    await itemDetail.getByRole("button", { name: "Upravit položku" }).click();
    await itemDetail.getByLabel("Množství skladem").fill("50");
    await itemDetail.getByRole("button", { name: "Uložit změny" }).click();
    await expect(
      itemDetail.locator(".catalog-actions > .inventory-notice"),
    ).toContainText("Změny jsou uložené.");
    await expect(row).toContainText("50");
    // The new good goes into a quote calculation and is then locked.
    await page.goto("/cases/N-1001?section=calculation");
    await page
      .getByRole("button", { name: "+ Přidat položku", exact: true })
      .click();
    await page
      .locator("[data-line-id]")
      .last()
      .getByRole("combobox")
      .selectOption({ label: "Hranol smrk 100 × 100" });
    const line = page
      .locator("[data-line-id]")
      .filter({ hasText: "Hranol smrk 100 × 100" });
    await expect(line.locator("td").first()).toContainText("m");
    await expect(page.locator(".case-save-state")).toContainText("Uloženo");
    await page.reload();
    await expect(
      page.getByRole("combobox", { name: "Položka Hranol smrk 100 × 100" }),
    ).toBeVisible();
    await page.goto("/inventory");
    await row.getByRole("link", { name: "Detail" }).click();
    await expect(
      itemDetail.getByRole("button", { name: "Smazat položku" }),
    ).toHaveCount(0);
    await expect(itemDetail).toContainText("Položku používají nabídky");
    await page.goto("/cases/N-1001?section=calculation");
    await page
      .getByRole("button", { name: "Odebrat položku Hranol smrk 100 × 100" })
      .click();
    await expect(page.locator(".case-save-state")).toContainText("Uloženo");
    await page.goto("/inventory");
    await row.getByRole("link", { name: "Detail" }).click();
    await itemDetail.getByRole("button", { name: "Smazat položku" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await itemDetail.getByRole("button", { name: "Opravdu smazat" }).click();
    await expect(
      page.locator(".inventory-workspace > .inventory-notice"),
    ).toContainText("Položka Hranol smrk 100 × 100 je smazaná.");
    await expect(row).toHaveCount(0);
    // Fixture items are editable but cannot be deleted.
    await page.goto("/inventory?product=osb-18");
    await page.getByRole("button", { name: "Upravit položku" }).click();
    await expect(
      page.locator(".inventory-detail").getByLabel("Název zboží"),
    ).toHaveAttribute("readonly", "");
    await expect(
      page.getByRole("button", { name: "Smazat položku" }),
    ).toHaveCount(0);

    // Rename and delete the supplier.
    await page.goto("/settings/suppliers");
    await page
      .getByRole("link", { name: "Detail Pila Novák (fiktivní) ↗" })
      .click();
    const supplier = page.locator(".settings-supplier-detail");
    await supplier.getByRole("button", { name: "Upravit údaje" }).click();
    await supplier.getByLabel("Název dodavatele").fill("Pila Nová (fiktivní)");
    await supplier.getByRole("button", { name: "Uložit údaje" }).click();
    await expect(
      supplier.getByRole("heading", { name: "Pila Nová (fiktivní)" }),
    ).toBeVisible();
    await supplier.getByRole("button", { name: "Smazat dodavatele" }).click();
    await supplier.getByRole("button", { name: "Opravdu smazat" }).click();
    await expect(
      page.locator(".settings-workspace > .inventory-notice"),
    ).toContainText("Dodavatel Pila Nová (fiktivní) je smazaný.");
    await expect(
      page.getByRole("heading", { name: "Pila Nová (fiktivní)" }),
    ).toHaveCount(0);
    if (width === 1440)
      await page.screenshot({
        path: "test-results/catalog-inventory.png",
        fullPage: true,
      });
  });
}
