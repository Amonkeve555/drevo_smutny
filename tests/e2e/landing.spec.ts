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
      ["Zjednodušení", "Míň kroků."],
      ["Tvá práce?", "Tvá práce?"],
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
      if (name === "Zjednodušení") {
        await expect(page.locator(".lp-reader")).toHaveText("AI agent");
        await expect(page.locator(".lp-manual path")).toHaveAttribute(
          "stroke-dashoffset",
          "0",
        );
        await expect(page.locator(".lp-field span")).toHaveText([
          "5,5 × 4 m",
          "Volných 12 m²",
          "890 Kč/m²",
        ]);
      }
      if (name === "Tvá práce?") {
        await expect(page.locator(".lp-field b")).toHaveText([
          "Plocha terasy",
          "Dostupnost",
          "Cena prken",
        ]);
        await expect(page.locator(".lp-field span")).toHaveText([
          "22 m²",
          "Chybí 10 m²",
          "19 580 Kč",
        ]);
        await expect(
          page.getByText("Chybí 10 m²", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByText("Návrh čeká na tvoji kontrolu"),
        ).toBeVisible();
        await expect(page.locator(".lp-dialogue")).toContainText(
          "rozhodneš, jestli nabídku pošleš",
        );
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
    await expect(page.getByText(/Poptávku ve společné schránce/)).toBeVisible();
    await expect(page.getByText(/Údaje z poptávky/)).toBeHidden();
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
  await expect(heading).toContainText("Volal někdo", { timeout: 15_000 });
  await page.mouse.move(660, 500);
  await page.mouse.wheel(0, 600);
  await expect(page.getByRole("button", { name: "Pozastavit" })).toHaveCount(0);
  await expect(heading).toContainText("Míň kroků.");
  const stage = page.locator(".lp-stage");
  await expect(stage).not.toHaveAttribute("data-stepping", "");
  await page.mouse.wheel(0, -1400);
  await expect(heading).toContainText("Volal někdo");
  await expect(stage).not.toHaveAttribute("data-stepping", "");
  await page.mouse.wheel(0, -60);
  await expect(heading).toContainText("Máš práce");
});

test("one timed cut per scroll gesture regardless of wheel speed or momentum", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 800 });
  const now = new Date("2026-01-01T10:00:00Z");
  await page.clock.install({ time: now });
  await page.goto("/welcome");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.pauseAt(new Date(now.getTime() + 60000));
  const stage = page.locator(".lp-stage");
  const wheel = (deltaY: number) =>
    page.evaluate(
      (deltaY) =>
        window.dispatchEvent(
          new WheelEvent("wheel", { deltaY, cancelable: true }),
        ),
      deltaY,
    );
  const sample = async (delta: number, repeat: boolean) => {
    expect(await wheel(delta)).toBe(false);
    await page.clock.runFor(480);
    if (repeat) {
      await wheel(1170);
      await wheel(850);
    }
    await page.clock.runFor(608);
    const pose = await page
      .locator(".lp-loose span")
      .first()
      .evaluate((el) => el.style.transform);
    // Sample just before and just after the 2.7-second stop.
    await page.clock.runFor(1568);
    await expect(stage).toHaveAttribute("data-stepping", "");
    await page.clock.runFor(96);
    await expect(stage).not.toHaveAttribute("data-stepping", "");
    await expect(stage).toHaveAttribute("data-chapter", "1");
    return pose;
  };
  const slow = await sample(24, false);
  expect(await wheel(-120)).toBe(false);
  await page.clock.runFor(2752);
  await expect(stage).toHaveAttribute("data-chapter", "0");
  expect(await sample(2000, true)).toBe(slow);
  await page.clock.runFor(2900);
  await expect(stage).toHaveAttribute("data-chapter", "1");
});

test("sustained scrolling advances at the story pace and ignores diagonal drift and inertia", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const now = new Date("2026-01-01T10:00:00Z");
  await page.clock.install({ time: now });
  await page.goto("/welcome");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.pauseAt(new Date(now.getTime() + 60_000));
  const stage = page.locator(".lp-stage");
  const roll = async (deltaY: number, deltaX = 0) => {
    const prevented = await page.evaluate(
      (init) =>
        !window.dispatchEvent(
          new WheelEvent("wheel", { ...init, cancelable: true }),
        ),
      { deltaY, deltaX },
    );
    expect(prevented).toBe(true);
    await page.clock.runFor(100);
  };
  await roll(40);
  await roll(32, 60);
  // Hold the wheel without a pause between the first and second cuts.
  for (let i = 0; i < 24; i++) await roll(60);
  await expect(stage).toHaveAttribute("data-chapter", "1");
  await expect(stage).toHaveAttribute("data-stepping", "");
  for (let i = 0; i < 18; i++) await roll(60);
  for (let i = 0; i < 10; i++) await roll(2);
  await expect(stage).toHaveAttribute("data-chapter", "2");
  await expect(stage).not.toHaveAttribute("data-stepping", "");
  // Reverse from a partially played cut without jumping to the next chapter.
  await roll(80);
  await page.clock.runFor(650);
  await roll(-100);
  await page.clock.runFor(900);
  await expect(stage).not.toHaveAttribute("data-stepping", "");
  await expect(stage).toHaveAttribute("data-chapter", "2");
});

test("an upward wheel can interrupt the opening and re-enter from below without skipping chapters", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/welcome");
  const stage = page.locator(".lp-stage");
  await page.getByRole("button", { name: "Přehrát příběh" }).click();
  await expect(page.locator(".lp-loose span")).toHaveCount(7);
  await page.mouse.wheel(0, -100);
  await expect(
    page.getByRole("button", { name: "Přehrát příběh" }),
  ).toBeVisible();
  await expect(stage).not.toHaveAttribute("data-stepping", "");
  await expect(stage).toHaveAttribute("data-chapter", "0");

  const bottom = await page
    .locator(".lp-range")
    .evaluate(
      (rail) =>
        rail.getBoundingClientRect().height -
        rail.querySelector(".lp-stage")!.getBoundingClientRect().height,
    );
  await page.evaluate((y) => window.scrollTo(0, y + 170), bottom);
  await expect(stage).toHaveAttribute("data-chapter", "4");
  await page.mouse.wheel(0, -1180);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeCloseTo(bottom, 0);
  await expect(stage).toHaveAttribute("data-chapter", "4");
  await page.mouse.wheel(0, -100);
  await expect(stage).toHaveAttribute("data-chapter", "3");
});

test("the progress bar follows the cards, handoff and completed offer during playback", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const now = new Date("2026-01-01T10:00:00Z");
  await page.clock.install({ time: now });
  await page.goto("/welcome");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.pauseAt(new Date(now.getTime() + 60_000));
  await page.getByRole("button", { name: "Přehrát příběh" }).click();
  const buttons = page.locator(".lp-chapters button");
  let elapsed = 0;
  const checkAt = async (ms: number, active: number) => {
    await page.clock.fastForward(ms - elapsed);
    elapsed = ms;
    await expect(buttons.nth(active)).toHaveAttribute("aria-current", "step");
    const fills = await buttons.evaluateAll((items) =>
      items.map((item) =>
        Number(getComputedStyle(item).getPropertyValue("--fill")),
      ),
    );
    expect(fills.slice(0, active)).toEqual(Array(active).fill(1));
    expect(fills.slice(active + 1)).toEqual(Array(4 - active).fill(0));
    expect(fills[active]).toBeGreaterThan(0);
    if (ms < 38_000) expect(fills[active]).toBeLessThan(1);
    else expect(fills[active]).toBe(1);
  };
  const cards = page.locator(".lp-loose span");
  await checkAt(4_500, 0);
  await expect(cards).toHaveCount(7);
  const poses = () =>
    cards.evaluateAll((items) =>
      items.map((item) => getComputedStyle(item).transform),
    );
  const landed = await poses();
  await checkAt(6_750, 0);
  expect(await poses()).toEqual(landed);
  const nameOpacities = () =>
    page
      .locator(".lp-rescue .lp-crew span")
      .evaluateAll((names) =>
        names.map((name) => Number(getComputedStyle(name).opacity)),
      );
  await checkAt(8_250, 0);
  await expect.poll(nameOpacities).toEqual([0, 0, 0, 0]);
  for (const scene of [".lp-chaos", ".lp-rescue"]) {
    const opacity = await page
      .locator(scene)
      .evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
  }
  await checkAt(8_625, 1);
  await expect(cards).toHaveCount(0);
  let previous = await nameOpacities();
  expect(previous[0]).toBeGreaterThan(0);
  expect(previous[3]).toBe(0);
  for (const ms of [9_000, 9_750, 10_500, 11_250]) {
    await checkAt(ms, 1);
    const names = await nameOpacities();
    names.forEach((value, i) =>
      expect(value).toBeGreaterThanOrEqual(previous[i]),
    );
    previous = names;
  }
  expect(previous).toEqual([1, 1, 1, 1]);
  // The crew must be gone before the diagram starts fading in.
  await checkAt(14_330, 1);
  await expect(page.locator(".lp-routing")).toHaveCSS("opacity", "0");
  await checkAt(15_170, 2);
  await expect(page.locator(".lp-rescue")).toHaveCSS("opacity", "0");
  const thread = page.locator(".lp-thread-edge").first();
  const knot = await thread.getAttribute("d");
  await expect(page.locator(".lp-hub")).toHaveCSS("opacity", "0");
  await expect(page.locator(".lp-manual")).toHaveCSS("opacity", "1");
  await checkAt(18_250, 2);
  await expect(page.locator(".lp-hub")).toHaveCSS("opacity", "1");
  await expect(page.locator(".lp-reader")).toHaveCSS("opacity", "1");
  await checkAt(23_900, 2);
  await expect(page.locator(".lp-manual")).toHaveCSS("opacity", "0");
  expect(await thread.getAttribute("d")).not.toBe(knot);
  await expect(page.locator(".lp-result")).toBeHidden();
  await checkAt(24_150, 3);
  await expect(page.locator(".lp-result")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Tvá práce?",
  );
  await checkAt(35_000, 4);
  await checkAt(38_064, 4);
  await expect(
    page.getByRole("button", { name: "Přehrát znovu" }),
  ).toBeVisible();
});

test.describe("touch story", () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });
  test("short swipes and flings turn one page, preserve rotation and release the document at the end", async ({
    page,
  }) => {
    await page.goto("/welcome");
    await page.evaluate(() => document.fonts.ready);
    const client = await page.context().newCDPSession(page);
    const swipe = async (distance: number, steps = 6) => {
      const start = distance > 0 ? 680 : 110;
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", y = 0) =>
        client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x: 170, y }],
        });
      await touch("touchStart", start);
      for (let i = 1; i <= steps; i++)
        await touch("touchMove", start - (distance * i) / steps);
      await touch("touchEnd");
    };
    const settled = async (i: number) => {
      await expect(page.locator(".lp-stage")).toHaveAttribute(
        "data-chapter",
        String(i),
      );
      await expect(page.locator(".lp-stage")).not.toHaveAttribute(
        "data-stepping",
        "",
      );
      await expect(page.locator(".lp-chapters")).toBeInViewport({ ratio: 1 });
    };
    await swipe(550);
    await swipe(260);
    await settled(1);
    await swipe(230, 18);
    await settled(2);
    await page.setViewportSize({ width: 844, height: 390 });
    await settled(2);
    await expect(page.locator(".lp-actions")).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 844 });
    await settled(2);
    await swipe(-500);
    await settled(1);
    await page.getByRole("button", { name: /Klid/ }).tap();
    await settled(4);
    await swipe(480);
    await expect(page.locator("#co-vas-stve")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(page.locator("#co-vas-stve")).toBeInViewport();
  });
});

test("the knot straightens and one wheel step plays the falling tasks", async ({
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
  await expect(tasks).toHaveCount(7);
  await page.waitForFunction(
    () => {
      const card = document.querySelector(".lp-loose span:last-child");
      return card && getComputedStyle(card).opacity === "1";
    },
    undefined,
    { timeout: 3600 },
  );
  await expect(tasks.first()).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "test-results/falling.png" });
  await expect(tasks).toHaveCount(0);
  await expect(page.locator(".lp-rescue")).toHaveCSS("opacity", "1");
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
