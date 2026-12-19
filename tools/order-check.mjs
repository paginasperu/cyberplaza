import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const live = process.argv.includes("--live");
const base = live ? "https://cyberplaza.oficial.pe/" : "http://127.0.0.1:8765/";
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "chrome" } : {}),
});
try {
  for (const width of [390, 1366]) {
    const p = await browser.newPage({
      viewport: { width, height: 800 },
      isMobile: width === 390,
    });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let slow = true;
    await p.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (!u.href.startsWith(base)) return r.abort();
      if (slow && u.pathname.endsWith("directory.js"))
        await new Promise((f) => setTimeout(f, 450));
      if (slow && u.pathname.endsWith("negocios.csv"))
        await new Promise((f) => setTimeout(f, 1100));
      return live
        ? r.continue()
        : r.fulfill({
            path: fileURLToPath(
              new URL(
                ".." + (u.pathname === "/" ? "/index.html" : u.pathname),
                import.meta.url,
              ),
            ),
          });
    });
    const ids = async () => {
      for (let attempt = 0; attempt < 20; attempt++) {
        const before = await p.locator("#grid button").count();
        if (before === 268) break;
        await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        await p.waitForFunction(
          (n) => document.querySelectorAll("#grid button").length > n,
          before,
        );
      }
      assert.equal(await p.locator("#grid button").count(), 268);
      await p.mouse.move(Math.min(width - 20, 300), 400);
      const maxSteps = Math.ceil((await p.evaluate(() => scrollY)) / 900) + 5;
      for (let step = 0; step < maxSteps; step++) {
        const beforeTop = await p.evaluate(() => scrollY);
        if (beforeTop === 0) break;
        await p.mouse.wheel(0, -900);
        await p.waitForFunction((top) => scrollY < top, beforeTop);
      }
      await p.waitForFunction(
        () =>
          scrollY === 0 &&
          document.querySelector("header").style.transform === "",
      );
      return p
        .locator("#grid button")
        .evaluateAll((btns) => btns.map((b) => b.dataset.id));
    };
    const pos = () =>
      p.evaluate(() =>
        ["#installBanner", "#search", "#grid"].map(
          (s) => document.querySelector(s).getBoundingClientRect().top,
        ),
      );
    await p.goto(base, { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#grid i");
    const before = await pos();
    await p.waitForSelector("#sectionStatus.sr:not([hidden])", {
      state: "attached",
    });
    assert.deepEqual(await pos(), before);
    let last = await ids();
    assert.deepEqual(await pos(), before);
    slow = false;
    for (let i = 0; i < 3; i++) {
      await p.reload({ waitUntil: "domcontentloaded" });
      const fresh = await ids();
      assert.notDeepEqual(fresh, last);
      assert.deepEqual([...fresh].sort(), [...last].sort());
      last = fresh;
      assert.deepEqual(await pos(), before);
    }
    await p.locator("#grid button").first().click();
    await p.waitForSelector("#post[open]");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#post", { state: "hidden" });
    assert.deepEqual(await ids(), last);
    await p.fill("input", "toshiba");
    await p.waitForFunction(
      () => document.querySelectorAll("#grid button").length === 1,
    );
    await p.fill("input", "");
    assert.deepEqual(await ids(), last);
    for (const n of [1, 2, 1, 3, 1]) {
      await p
        .locator("nav button")
        .nth(n - 1)
        .click();
      if (n === 1) assert.deepEqual(await ids(), last);
    }
    await p.click("#dismissInstall");
    await p.reload({ waitUntil: "domcontentloaded" });
    await ids();
    assert.equal(await p.isVisible("#installBanner"), false);
    assert.deepEqual(errors, []);
    console.log(
      "OK",
      width,
      before,
      "3 recargas distintas, navegación estable, aviso descartado",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
