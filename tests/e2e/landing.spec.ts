import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const width of [1440, 768, 390]) {
  test(`landing navigation, accessibility and reduced motion at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/welcome");
    await expect(
      page.getByRole("heading", { name: /Méně přepínání/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: `test-results/landing-${width}.png`,
      fullPage: true,
    });
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Přejít k obsahu" }),
    ).toBeFocused();
    const action = page
      .getByRole("link", { name: "Přihlásit se", exact: true })
      .first();
    await action.click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole("link", { name: "← Business Hub" }).click();
    await expect(page).toHaveURL(/\/welcome$/);
    expect(errors).toEqual([]);
    expect(
      await page
        .getByRole("link", { name: "Přihlásit se", exact: true })
        .first()
        .evaluate((element) => getComputedStyle(element).transitionDuration),
    ).toBe("0s");
  });
}
