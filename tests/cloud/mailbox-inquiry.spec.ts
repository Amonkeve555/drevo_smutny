import { test, expect } from "@playwright/test";
test("marking real mail as an inquiry saves, also after another window saved", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("tester@example.invalid");
  await page.getByLabel("Heslo", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
  const w = await (await page.request.get("/api/workspace")).json();
  const state = w.state;
  state.mailboxes = [
    ...(state.mailboxes ?? []),
    {
      id: "mbx-inq",
      label: "Poptávky",
      address: "info@firma.cz",
      provider: "Seznam",
      connection: "connected",
    },
  ];
  state.mails.push({
    id: "imap-inq",
    from: "Jana Dvořáková <jana@zakaznik.cz>",
    provider: "Seznam",
    mailboxId: "mbx-inq",
    recipientAddress: "info@firma.cz",
    subject: "Poptávka modřín 22 m²",
    body: "Dobrý den,\npoptávám 22 m² modřínových prken.",
    draft: "Dobrý den,\nposíláme nabídku.\nS pozdravem",
    replyTo: "jana@zakaznik.cz",
    messageId: "<p1@zakaznik.cz>",
  });
  const r = await page.request.put("/api/workspace", {
    headers: { origin: "http://127.0.0.1:3000" },
    data: {
      revision: w.revision,
      state,
      scope: { tenantId: w.tenantId, selectionVersion: w.selectionVersion },
    },
  });
  expect(r.status()).toBe(200);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/inbox?mail=imap-inq");
  await expect(
    page.getByRole("button", { name: "Odeslat odpověď…" }),
  ).toBeVisible();

  const toggle = page.getByLabel("Je to poptávka");
  await expect(toggle).not.toBeChecked();
  // The switch is drawn over the real checkbox, so click it like a person would.
  const switchLabel = page.locator(".mail-triage label");
  await switchLabel.click();
  await expect(toggle).toBeChecked();
  await page.reload();
  await expect(page.getByLabel("Je to poptávka")).toBeChecked();
  // Another window saves; this one still has the older data.
  const fresh = await (await page.request.get("/api/workspace")).json();
  const other = await page.request.put("/api/workspace", {
    headers: { origin: "http://127.0.0.1:3000" },
    data: {
      revision: fresh.revision,
      state: { ...fresh.state, km: (fresh.state.km ?? 0) + 1 },
      scope: {
        tenantId: fresh.tenantId,
        selectionVersion: fresh.selectionVersion,
      },
    },
  });
  expect(other.status()).toBe(200);
  await switchLabel.click();
  await expect(page.getByLabel("Je to poptávka")).not.toBeChecked();
  await expect(page.locator(".inbox-feedback.error")).toHaveCount(0);
  const after = await (await page.request.get("/api/workspace")).json();
  expect(after.state.km).toBe((fresh.state.km ?? 0) + 1);
  expect(
    after.state.mails.find((m: { id: string }) => m.id === "imap-inq").inquiry,
  ).toBe(false);
});
