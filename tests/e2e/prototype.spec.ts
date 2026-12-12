import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const referenceHash =
  "7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6";
const capture = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  if (process.env.BASELINE_CAPTURE === "1") {
    await page.screenshot({
      path: `tests/baseline/reference/${name}.png`,
      fullPage: true,
      animations: "disabled",
    });
  } else {
    await expect(page).toHaveScreenshot(["reference", `${name}.png`], {
      fullPage: true,
    });
  }
};
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
]) {
  test(`v0.7 visual and workflow baseline ${width}`, async ({ page }) => {
    expect(
      createHash("sha256").update(readFileSync("index.html")).digest("hex"),
    ).toBe(referenceHash);
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date("2026-12-11T12:00:00Z"));
    await page.goto("http://127.0.0.1:4174");
    const action = (name: string) =>
      page.locator(`[data-action="${name}"]`).first().click();
    await expect(page.locator(".compact-kpis .metric")).toHaveText([
      "3",
      "6",
      "2",
      "2",
    ]);
    await capture(page, `${width}-overview`);
    await action("chatToggle");
    await capture(page, `${width}-chat`);
    await page.keyboard.press("Escape");
    await action("tab:11");
    await capture(page, `${width}-pipeline`);
    await action("pipeMode:list");
    await capture(page, `${width}-pipeline-list`);
    await action("tab:1");
    await capture(page, `${width}-inbox`);
    await page.locator("#draft").fill("Fiktivní odpověď pro regresní test.");
    await action("send");
    await action("quote");
    await expect(page.locator(".summary")).toContainText("21 120");
    await capture(page, `${width}-quotation`);
    await action("qsend");
    await action("qconfirm");
    await action("section:3");
    await action("qbuy");
    await capture(page, `${width}-purchase-proposals`);
    await action("approve:0");
    await action("receive:0");
    await action("approve:1");
    await action("receive:1");
    await action("caseReady");
    await action("section:4");
    await action("caseRoute");
    await capture(page, `${width}-case-delivery`);
    await action("caseDispatch");
    await action("caseDelivered");
    await action("section:5");
    const download = page.waitForEvent("download");
    await action("caseDownload");
    expect((await download).suggestedFilename()).toBe("N-1001-demo.html");
    await capture(page, `${width}-documents`);
    await action("tab:3");
    await capture(page, `${width}-stock`);
    await action("tab:5");
    await capture(page, `${width}-deliveries`);
    await action("tab:8");
    await capture(page, `${width}-settings`);
    await page.reload();
    await expect(page.locator(".compact-kpis .metric")).toHaveText([
      "2",
      "5",
      "2",
      "2",
    ]);
    const state = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("businessHubV07")!),
    );
    expect(state.orders.at(-1).status).toBe("Dokončeno");
    expect(state.stock[0].qty).toBe(12);
    expect(state.purchases).toHaveLength(2);
    expect(
      state.purchases.every(
        (p: { approved: boolean; received: boolean }) =>
          p.approved && p.received,
      ),
    ).toBe(true);
    if (width === 1440) {
      if (process.env.BASELINE_CAPTURE === "1")
        writeFileSync(
          "tests/baseline/completed-workflow.json",
          JSON.stringify(state, null, 2) + "\n",
        );
      else
        expect(state).toEqual(
          JSON.parse(
            readFileSync("tests/baseline/completed-workflow.json", "utf8"),
          ),
        );
    }
  });
}
