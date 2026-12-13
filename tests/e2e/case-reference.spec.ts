import { test, expect } from "@playwright/test";
// Supplemental original-case references, always captured from the unchanged standalone HTML.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`original six-section case baseline ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date("2026-12-11T12:00:00Z"));
    await page.goto("http://127.0.0.1:4174");
    await page.locator('[data-action="tab:1"]').first().click();
    await page.locator('[data-action="quote"]').first().click();
    for (let section = 0; section < 6; section++) {
      await page.locator(`[data-action="section:${section}"]`).first().click();
      await page.mouse.move(0, 0);
      const path = `tests/baseline/case-reference/${width}-${section}.png`;
      if (process.env.CASE_BASELINE_CAPTURE === "1")
        await page.screenshot({ path, fullPage: true, animations: "disabled" });
      else
        await expect(page).toHaveScreenshot(
          ["case-reference", `${width}-${section}.png`],
          { fullPage: true },
        );
    }
  });
}
