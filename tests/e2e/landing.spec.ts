import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const width of [1440, 1024, 768, 390, 320]) {
  test(`landing navigation, accessibility and reduced motion at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width,
      height: width === 320 ? 568 : width === 390 ? 844 : 900,
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/welcome");
    await expect(page).toHaveTitle(/Untangle/);
    await expect(page.locator(".lp-logo path")).toHaveCSS(
      "animation-name",
      "none",
    );
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(/Máš práce\s*nad hlavu/);
    await page.evaluate(() => document.fonts.ready);
    await expect(
      page.getByRole("img", { name: /Majitel firmy/ }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page
          .getByRole("img", { name: /Majitel firmy/ })
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const capture = (name: string) =>
      page.screenshot({ path: `test-results/landing-${width}-${name}.png` });
    await capture("intro");
    const logo = page.getByRole("link", { name: "Untangle – na začátek" });
    await logo.hover();
    await expect(logo.locator("path")).toHaveCSS("animation-name", "none");
    await expect(logo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(logo.locator("svg")).toHaveCSS("color", "rgb(255, 105, 46)");
    await expect(logo.locator(".untangle-wordmark")).toHaveCSS(
      "color",
      "rgb(252, 250, 245)",
    );
    await page.mouse.move(0, 0);
    const login = page.getByRole("link", { name: "Přihlásit se", exact: true });
    await expect(login).toBeInViewport({ ratio: 1 });
    const bounds = await login.boundingBox();
    expect(bounds!.x + bounds!.width / 2).toBeGreaterThan(width / 2);
    expect(bounds!.y).toBeLessThan(80);
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Přejít k obsahu" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(login).toBeFocused();
    const chapters = page.getByRole("group", { name: "Kapitoly příběhu" });
    for (const [name, title] of [
      ["Posila", "Volal někdo"],
      ["AI agenti", "Jeden e-mail"],
      ["Výsledky", "Nabídka je"],
      ["Klid", "Kafe je"],
    ]) {
      const step = chapters.getByRole("button", { name: new RegExp(name) });
      await step.focus();
      await page.keyboard.press("Enter");
      await expect(step).toHaveAttribute("aria-current", "step");
      await expect(heading).toContainText(title);
      await expect(heading).toBeInViewport({ ratio: 1 });
      if (name === "Posila") {
        const crew = page
          .getByRole("main")
          .getByRole("img", { name: /Čtyři parťáci/ })
          .first();
        await crew.evaluate((img) => (img as HTMLImageElement).decode());
        await expect(page.locator(".lp-rescue .lp-crew span")).toHaveText([
          "Standa",
          "Roman",
          "Lukyn",
          "Mára",
        ]);
      }
      if (name === "Výsledky") {
        await expect(page.getByText("Chybí 10 m²")).toBeVisible();
        await expect(
          page.getByText("Návrh nabídky ke schválení"),
        ).toBeVisible();
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual(
          [],
        );
      }
      await capture(name);
    }
    const story = page.locator("#uvod");
    const actionLink = story.getByRole("link", { name: "Pojďme to probrat" });
    await expect(actionLink).toBeInViewport({ ratio: 1 });
    await expect(actionLink).toHaveAttribute(
      "href",
      /^mailto:marek\.sedlak555@gmail\.com\?subject=/,
    );
    const replay = story.getByRole("button", { name: "Přehrát znovu" });
    await expect(replay).toBeInViewport({ ratio: 1 });
    await actionLink.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox").fill("Test & kontrola? #1");
    const url = new URL(
      (await dialog
        .getByRole("link", { name: "Otevřít e-mail" })
        .getAttribute("href"))!,
    );
    expect(url.searchParams.get("body")).toBe("Test & kontrola? #1");
    expect(url.pathname).toBe("marek.sedlak555@gmail.com");
    await capture("contact");
    if (width === 390)
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(actionLink).toBeFocused();
    await chapters.getByRole("button", { name: /Chaos/ }).click();
    await page
      .getByRole("main")
      .getByRole("link", { name: "Co tě štve?" })
      .click();
    await expect(
      page.getByRole("heading", { name: /Co tebe a tvoje kolegy/ }),
    ).toBeInViewport();
    await page.getByText("Kdo měl sakra odpovědět?").click();
    await expect(page.getByText(/Poptávka přistane/)).toBeVisible();
    await expect(page.getByText(/Údaje z e-mailu/)).toBeHidden();
    const nav = page.getByRole("navigation");
    const menu = nav.getByRole("button", { name: "Menu" });
    if (await menu.isVisible()) {
      await menu.click();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await menu.click();
    }
    await nav.getByRole("link", { name: "Proč my?" }).click();
    await expect(
      page.getByRole("heading", { name: "Proč my?" }),
    ).toBeInViewport();
    if (await menu.isVisible()) await menu.click();
    const action = nav.getByRole("link", {
      name: "Kolik to stojí?",
      exact: true,
    });
    expect(
      await action.evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    await action.click();
    await expect(page).toHaveURL(/#cena$/);
    await expect(
      page.getByRole("heading", { name: /A kolik to jako bude stát/ }),
    ).toBeInViewport();
    await expect(login).toHaveAttribute("href", "/login");
    const contact = page
      .locator("#cena")
      .getByRole("link", { name: "Pojďme to probrat" });
    await expect(contact).toHaveAttribute(
      "href",
      /^mailto:marek\.sedlak555@gmail\.com\?subject=/,
    );
    await page
      .getByRole("img", { name: /Roman v oranžové mikině/ })
      .evaluate((img) => (img as HTMLImageElement).decode());
    await capture("cena");
    await page.getByRole("link", { name: "Zpátky na začátek" }).click();
    await login.click();
    await expect(page).toHaveURL(/\/login$/);
    await page
      .getByRole("link", { name: "Untangle – zpět na úvodní stránku" })
      .click();
    await expect(page).toHaveURL(/\/welcome$/);
    expect(errors).toEqual([]);
  });
}

test("scroll controls the story in both directions and interrupts playback", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/welcome");
  const heading = page.getByRole("heading", { level: 1 });
  await page.getByRole("button", { name: "Přehrát příběh" }).click();
  await expect(heading).toContainText("Volal někdo");
  await page.mouse.move(660, 500);
  await page.mouse.wheel(0, 600);
  await expect(page.getByRole("button", { name: "Pozastavit" })).toHaveCount(0);
  await expect(heading).toContainText("Jeden e-mail");
  await page.mouse.wheel(0, -1400);
  await expect(heading).toContainText("Máš práce");
});

test("the knot straightens and the falling tasks follow scroll progress", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/welcome");
  await page.evaluate(() => document.fonts.ready);
  const thread = page.locator(".lp-logo path");
  await expect(thread).toHaveCSS("animation-duration", "11s");
  const sample = async (fraction: number) =>
    thread.evaluate((path, fraction) => {
      const motion = path.getAnimations()[0];
      motion.pause();
      motion.currentTime =
        Number(motion.effect!.getTiming().duration) * fraction;
      const rect = path.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }, fraction);
  const knot = await sample(0);
  expect(knot.height).toBeGreaterThan(15);
  const straight = await sample(0.55);
  expect(straight.height).toBeLessThan(1);
  expect(straight.width).toBeGreaterThan(knot.width * 3);
  await page.screenshot({ path: "test-results/thread.png" });
  await sample(0);
  await page.mouse.move(450, 400);
  await page.mouse.wheel(0, 250);
  const tasks = page.locator(".lp-loose span");
  await expect(tasks).toHaveCount(3);
  await expect(tasks.last()).toHaveCSS("opacity", "1");
  await expect(tasks.first()).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "test-results/falling.png" });
  await page.mouse.wheel(0, -300);
  await expect(tasks).toHaveCount(0);
});

test("the logo uncoils on hover or keyboard focus and rewinds on exit", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/welcome");
  await page.evaluate(() => document.fonts.ready);
  const logo = page.locator(".lp-logo");
  const thread = logo.locator("path");
  const pose = () =>
    thread.evaluate((path) => {
      const { width, height } = path.getBoundingClientRect();
      return {
        straight: height < 1 && width > 100,
        state: path.getAnimations()[0]?.playState,
      };
    });
  const line = { straight: true, state: "paused" };
  const knot = { straight: false, state: "running" };
  await logo.hover();
  await expect.poll(pose).toEqual(line);
  await page.mouse.move(450, 400);
  await expect.poll(pose).toEqual({ straight: false, state: "paused" });
  // Reverse in mid-flight without waiting for the thread to coil fully.
  await logo.hover();
  await expect.poll(pose).toEqual(line);
  await page.mouse.move(450, 400);
  await expect.poll(pose).toEqual(knot);
  await page.getByRole("link", { name: "Přihlásit se", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(logo).toBeFocused();
  await expect.poll(pose).toEqual(line);
  await page.keyboard.press("Tab");
  await expect.poll(pose).toEqual(knot);
});

test("workspace and login share the animated Untangle wordmark", async ({
  page,
}) => {
  for (const [url, title, region] of [
    ["/", "Untangle | Pracovní prostor", "aside"],
    ["/login", "Přihlášení | Untangle", ".login-home"],
  ]) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(url);
    await expect(page).toHaveTitle(title);
    const wordmark = page.locator(region).locator(".untangle-wordmark");
    await expect(wordmark).toHaveText("Untangle");
    await expect(wordmark).toBeInViewport();
    const thread = wordmark.locator("path");
    await expect(thread).toHaveCSS("animation-name", "untangle-thread");
    await expect(thread).toHaveCSS("animation-duration", "11s");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(thread).toHaveCSS("animation-name", "none");
  }
});

test("mobile menu offers contact and can copy the address without opening mail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          if (value !== "marek.sedlak555@gmail.com")
            throw new Error("Unexpected address");
        },
      },
    });
  });
  await page.goto("/welcome");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await page.getByRole("link", { name: "Napiš nám" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Kopírovat adresu" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Adresa je ve schránce.");
  await dialog.getByRole("button", { name: "Zavřít" }).click();
  await expect(dialog).toBeHidden();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(/\/welcome$/);
});
