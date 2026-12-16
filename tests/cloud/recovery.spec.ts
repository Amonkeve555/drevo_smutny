import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const origin = "http://127.0.0.1:3000";
const state = "http://127.0.0.1:54329/__test/recovery";
const change = {
  action: "update",
  password: "fictional-new-password",
  confirm: "fictional-new-password",
};

test("password recovery binds the link to the browser and never starts a workspace session", async ({
  page,
  browser,
}) => {
  const data: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/workspace")) data.push(r.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("link", { name: "Zapomenuté heslo" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Zapomenuté heslo" }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel("E-mail").fill("tester@example.invalid");
  await page.getByRole("button", { name: "Poslat odkaz" }).click();
  await expect(
    page.getByRole("heading", { name: "Zkontroluj e-mail" }),
  ).toBeVisible();
  const link = (await (await page.request.get(state)).json()).link;
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:3000\/auth\/recovery\?code=/);
  const other = await browser.newPage();
  try {
    await other.goto(link);
    await expect(other.locator("p[role=alert]")).toContainText(
      "Odkaz už neplatí",
    );
  } finally {
    await other.close();
  }
  await page.goto(link);
  await expect(page).toHaveURL(origin + "/auth/password?step=new");
  await expect(page.getByRole("heading")).toContainText("Nastav si nové heslo");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const proof = (await page.context().cookies()).filter((c) =>
    c.name.startsWith("untangle-"),
  );
  expect(proof).toHaveLength(2);
  expect(proof.every((c) => c.httpOnly && c.path === "/auth")).toBe(true);
  expect((await page.request.get("/api/workspace")).status()).toBe(401);
  const save = page.getByRole("button", { name: "Uložit nové heslo" });
  await page.locator("#password").fill(change.password);
  await page.locator("#confirm").fill("incorrect-confirmation");
  await save.click();
  await expect(page.locator("p[role=alert]")).toContainText("stejné heslo");
  await page.locator("#password").fill(change.password);
  await page.locator("#confirm").fill(change.confirm);
  await save.click();
  await expect(page.getByRole("status")).toContainText("Heslo je změněné");
  expect(await (await page.request.get(state)).json()).toMatchObject({
    passwordUpdated: true,
    recoverySession: false,
  });
  expect(
    (await page.context().cookies()).filter(
      (c) => c.name.startsWith("untangle-") || c.name.startsWith("sb-"),
    ),
  ).toEqual([]);
  expect((await page.request.get("/api/workspace")).status()).toBe(401);
  expect(data).toEqual([]);
  await page.context().addCookies(proof);
  const replay = await page.request.post("/auth/recovery", {
    headers: { origin },
    form: change,
    maxRedirects: 0,
  });
  expect(replay.headers().location).toContain("error=expired");
});
test("rejects foreign origins, oversized requests and sessions without recovery proof", async ({
  page,
}) => {
  const form = { action: "request", email: "unknown@example.invalid" };
  const submit = (payload: Record<string, string>, url = origin) =>
    page.request.post("/auth/recovery", {
      headers: { origin: url },
      form: payload,
      maxRedirects: 0,
    });
  expect((await submit(form, "https://other.invalid")).status()).toBe(403);
  expect((await submit({ ...form, email: "a".repeat(4097) })).status()).toBe(
    413,
  );
  expect((await submit(form)).headers().location).toContain("step=sent");
  await page.request.post("/api/auth", {
    headers: { origin },
    form: {
      email: "tester@example.invalid",
      password: "fixture-password-only",
    },
    maxRedirects: 0,
  });
  expect((await submit(change)).headers().location).toContain("error=expired");
  expect(
    (
      await page.request.get("/auth/recovery?error=access_denied", {
        maxRedirects: 0,
      })
    ).headers().location,
  ).toContain("error=expired");
});
