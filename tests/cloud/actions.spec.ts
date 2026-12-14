import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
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
async function confirm(page: Page, button: string) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await expect(dialog).not.toBeVisible();
}
async function saveNew(page: Page, subject: string) {
  await page
    .getByRole("button", { name: "Nový ukázkový e-mail", exact: true })
    .click();
  await page.getByLabel("Předmět", { exact: true }).fill(subject);
  await page
    .getByLabel("Text e-mailu", { exact: true })
    .fill("Fiktivní zpráva, nikdy se neposílá.");
  await page.getByRole("button", { name: "Uložit návrh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: subject, exact: true }),
  ).toBeVisible();
}

test("durable review, cancellation by edit and one simulated execution persist through reload without browser business storage", async ({
  page,
}) => {
  expect((await page.request.get("/api/actions")).status()).toBe(401);
  await login(page);
  await page.goto("/settings/actions");
  await saveNew(page, "Ukázka fronty");
  await page
    .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("zakaznik@example.test");
  await expect(
    page.getByRole("button", {
      name: "Schválit a zařadit (demo)",
      exact: true,
    }),
  ).toBeDisabled();
  await confirm(page, "Schválit a zařadit (demo)");
  await expect(
    page.getByRole("button", { name: "Spustit simulaci", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Upravit jako novou verzi", exact: true })
    .click();
  await page
    .getByLabel("Text e-mailu", { exact: true })
    .fill("Opravený fiktivní text");
  await page
    .getByRole("button", { name: "Uložit novou verzi", exact: true })
    .click();
  await expect(
    page.getByText("Koncept · verze 2", { exact: true }),
  ).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "Spustit simulaci", exact: true })
      .count(),
  ).toBe(0);
  await page
    .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "Opravený fiktivní text",
  );
  await confirm(page, "Schválit a zařadit (demo)");
  await page
    .getByRole("button", { name: "Spustit simulaci", exact: true })
    .click();
  await confirm(page, "Potvrdit simulaci");
  await expect(
    page.getByText(/Potvrzených simulovaných provedení: 1/),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Ukázka fronty", exact: true })
    .click();
  await expect(
    page.getByText(/Potvrzených simulovaných provedení: 1/),
  ).toBeVisible();
  await page.getByText("Verze a historie", { exact: true }).click();
  await expect(page.getByText(/Verze 1 · Zrušeno/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("lost create response retains exact draft/request for safe retry; stale reviewed payload is rejected visibly", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings/actions");
  await page
    .getByRole("button", { name: "Nový ukázkový e-mail", exact: true })
    .click();
  await page.getByLabel("Předmět", { exact: true }).fill("Ztracené potvrzení");
  let sent:
    | {
        scope: { tenantId: string; selectionVersion: number };
        command: { id: string; payload: unknown };
      }
    | undefined;
  await page.route("**/api/actions", async (route) => {
    if (route.request().method() === "POST") {
      sent = route.request().postDataJSON();
      await route.fetch();
      await route.fulfill({
        status: 503,
        json: { error: "Potvrzení není dostupné." },
      });
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Uložit návrh", exact: true }).click();
  await expect(page.getByLabel("Předmět", { exact: true })).toHaveValue(
    "Ztracené potvrzení",
  );
  await expect(page.locator(".action-workspace > p[role=alert]")).toBeVisible();
  await page.unroute("**/api/actions");
  await page.getByRole("button", { name: "Uložit návrh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ztracené potvrzení", exact: true }),
  ).toBeVisible();
  const headers = {
    "x-workspace-id": sent!.scope.tenantId,
    "x-workspace-selection": String(sent!.scope.selectionVersion),
  };
  const list = await (
    await page.request.get("/api/actions", { headers })
  ).json();
  expect(
    list.items.filter((i: { id: string }) => i.id === sent!.command.id),
  ).toHaveLength(1);
  await page
    .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
    .click();
  const changed = await page.request.post("/api/actions", {
    headers: { origin: "http://127.0.0.1:3000" },
    data: {
      scope: sent!.scope,
      command: {
        kind: "edit",
        id: sent!.command.id,
        expectedVersion: 1,
        payload: {
          sender: "obchod@example.test",
          recipient: "zakaznik@example.test",
          subject: "Novější verze",
          body: "Změna v jiném okně",
        },
      },
    },
  });
  expect(changed.ok()).toBe(true);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog
    .getByRole("button", { name: "Schválit a zařadit (demo)", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog).toBeVisible();
  const data = await (
    await page.request.get(`/api/actions?id=${sent!.command.id}`, { headers })
  ).json();
  expect(data.revisions[0].approval).toBeNull();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Zkontrolovat a schválit", exact: true }),
  ).toBeFocused();
});
for (const width of [1440, 390])
  test(`review dialog is accessible keyboard-contained and readable with reduced motion ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    const id = "10000000-0000-4000-8000-000000000001",
      payload = {
        sender: "obchod@example.test",
        recipient: "zakaznik@example.test",
        subject: "Kontrola ukázkové odpovědi",
        body: "Dobrý den,\n\nděkujeme za fiktivní poptávku. Zkontrolujte adresy a celý text před schválením.\n\nTato zpráva se skutečně neodesílá.",
      };
    const fixture = {
      id,
      version: 1,
      createdAt: "2026-12-14T08:00:00Z",
      revisions: [
        {
          version: 1,
          connector: "simulation-mail",
          payload,
          hash: "a".repeat(64),
          createdAt: "2026-12-14T08:00:00Z",
          approval: null,
          job: null,
        },
      ],
      events: [],
    };
    await page.route("**/api/actions**", (route) =>
      route.fulfill({
        json: route.request().url().includes("?id=")
          ? fixture
          : {
              items: [
                {
                  id,
                  version: 1,
                  subject: payload.subject,
                  recipient: payload.recipient,
                  status: "draft",
                  createdAt: fixture.createdAt,
                },
              ],
              nextBeforeId: null,
            },
      }),
    );
    await page.goto("/settings/actions");
    await page
      .getByRole("button", { name: payload.subject, exact: true })
      .click();
    await page
      .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(page).toHaveTitle("Business Hub v0.8 | Dřevo Smutný");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await dialog
      .getByRole("button", { name: "Zpět bez změny", exact: true })
      .focus();
    await page.keyboard.press("Tab");
    expect(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await dialog.locator(".action-body").focus();
    await page.evaluate(() => window.scrollTo(0, 0));
    await mkdir("tests/baseline/actions", { recursive: true });
    if (process.env.ACTION_VISUAL_CAPTURE === "1")
      await page.screenshot({ path: `tests/baseline/actions/${width}.png` });
    else
      await expect(page).toHaveScreenshot(["actions", `${width}.png`], {
        maxDiffPixelRatio: 0.005,
      });
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Zkontrolovat a schválit",
        exact: true,
      }),
    ).toBeFocused();
  });

test("interrupted completion is reconciled from a durable receipt without another simulated effect", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings/actions");
  await saveNew(page, "Přerušené zpracování");
  await page
    .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
    .click();
  await confirm(page, "Schválit a zařadit (demo)");
  const workspace = await (await page.request.get("/api/workspace")).json();
  const headers = {
    "x-workspace-id": workspace.tenantId,
    "x-workspace-selection": String(workspace.selectionVersion),
  };
  const list = await (
    await page.request.get("/api/actions", { headers })
  ).json();
  const id = list.items.find(
    (i: { subject: string }) => i.subject === "Přerušené zpracování",
  ).id;
  await page.request.post("http://127.0.0.1:54329/__test/outbox", {
    data: { failCompletionOnce: true },
  });
  await page
    .getByRole("button", { name: "Spustit simulaci", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog
    .getByRole("button", { name: "Potvrdit simulaci", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Načíst stav návrhu", exact: true })
    .click();
  await expect(
    page.getByText("Probíhá simulace · verze 1", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Upravit jako novou verzi", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Ověřit výsledek", exact: true }),
  ).toBeDisabled();
  await page.request.post("http://127.0.0.1:54329/__test/outbox", {
    data: { proposalId: id, expireLease: true },
  });
  await page
    .getByRole("button", { name: "Načíst stav návrhu", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Ověřit výsledek", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Ověřit výsledek", exact: true })
    .click();
  await confirm(page, "Potvrdit ověření výsledku");
  await expect(
    page.getByText(/Potvrzených simulovaných provedení: 1/),
  ).toBeVisible();
  const stored = await (
    await page.request.get(`/api/actions?id=${id}`, { headers })
  ).json();
  expect(stored.revisions[0].job.attempts).toBe(1);
  expect(stored.attemptHistory).toHaveLength(1);
  expect(stored.attemptHistory[0].outcome).toBe("simulated");
  expect(JSON.stringify(stored)).not.toContain('"token"');
});

test("uncertain no-effect result is checked before a timed retry and records two attempts but one effect", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings/actions");
  await saveNew(page, "Kontrolované opakování");
  await page
    .getByRole("button", { name: "Zkontrolovat a schválit", exact: true })
    .click();
  await confirm(page, "Schválit a zařadit (demo)");
  await page.request.post("http://127.0.0.1:54329/__test/outbox", {
    data: { failReceiptOnce: true },
  });
  await page
    .getByRole("button", { name: "Spustit simulaci", exact: true })
    .click();
  await confirm(page, "Potvrdit simulaci");
  await expect(
    page.getByText("Výsledek je potřeba ověřit · verze 1", { exact: true }),
  ).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "Opakovat simulaci", exact: true })
      .count(),
  ).toBe(0);
  await page
    .getByRole("button", { name: "Ověřit výsledek", exact: true })
    .click();
  await confirm(page, "Potvrdit ověření výsledku");
  const retry = page.getByRole("button", {
    name: "Opakovat simulaci",
    exact: true,
  });
  await expect(retry).toBeDisabled();
  await expect(retry).toBeEnabled({ timeout: 8000 });
  await retry.click();
  await confirm(page, "Potvrdit simulaci");
  await expect(page.getByText(/Počet pokusů: 2/)).toBeVisible();
  await expect(
    page.getByText(/Potvrzených simulovaných provedení: 1/),
  ).toBeVisible();
  await page.getByText("Verze a historie", { exact: true }).click();
  const history = page.getByRole("list", { name: "Pokusy o zpracování" });
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history).toContainText("Neúspěšný pokus");
  await expect(history).toContainText("Simulace potvrzena");
});
