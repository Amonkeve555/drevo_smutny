import { test, expect } from "@playwright/test";
test("a reply from a connected mailbox needs the exact reviewed content and a server key", async ({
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
      id: "mbx-1",
      label: "Poptávky",
      address: "poptavky@firma.cz",
      provider: "Seznam",
      connection: "connected",
    },
  ];
  state.mails.push({
    id: "imap-abc",
    from: "Jana Dvořáková <jana@zakaznik.cz>",
    provider: "Seznam",
    mailboxId: "mbx-1",
    recipientAddress: "poptavky@firma.cz",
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
  await page.goto("/inbox?mail=imap-abc");
  await expect(
    page.getByRole("button", { name: "Odeslat odpověď…" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Odeslat odpověď…" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Odeslat", exact: true }),
  ).toBeDisabled();

  await page.getByLabel(/Zkontroloval/).check();
  await page.getByRole("button", { name: "Odeslat", exact: true }).click();
  // No server key in the fake environment: the server refuses and nothing is sent.
  await expect(page.locator(".inbox-feedback.error")).toContainText(
    /není na serveru zapnuté/,
  );
});
