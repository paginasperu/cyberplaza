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
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(12000);
  let errors = [],
    fails = new Map(),
    hits = new Map(),
    targets = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url()),
      path = u.pathname;
    if (!u.href.startsWith(base)) return r.abort();
    if (
      path.endsWith("-sm.webp") &&
      !targets.includes(path) &&
      targets.length < 2
    ) {
      fails.set(path, targets.length === 0 ? 2 : 3);
      targets.push(path);
    }
    if (fails.has(path)) {
      hits.set(path, (hits.get(path) || 0) + 1);
      if (hits.get(path) <= fails.get(path)) return r.abort("connectionreset");
    }
    return live
      ? r.continue()
      : r.fulfill({
          path: fileURLToPath(
            new URL(
              ".." + (path === "/" ? "/index.html" : path),
              import.meta.url,
            ),
          ),
        });
  });
  await p.goto(base);
  await p.waitForSelector("#grid button");
  await p.waitForSelector("#grid img.photo-hidden", { state: "attached" });
  const retry = (path) => p.locator('#grid img[src*="' + path.slice(1) + '"]');
  await retry(targets[0]).evaluate((i) => i.decode());
  assert.equal(await retry(targets[0]).isVisible(), true);
  for (const target of targets) assert.equal(hits.get(target), 3);
  for (let attempt = 0; attempt < 20; attempt++) {
    const count = await p.locator("#grid button").count();
    if (count === 268) break;
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForFunction(
      (n) => document.querySelectorAll("#grid button").length > n,
      count,
    );
  }
  assert.equal(await p.locator("#grid button").count(), 268);
  assert.equal(await p.locator("#grid .blank").count(), 15);
  await p.evaluate(() => dispatchEvent(new Event("online")));
  await retry(targets[1]).evaluate((i) => i.decode());
  assert.equal(await p.locator("#grid .blank").count(), 14);
  assert.equal(hits.get(targets[1]), 4);
  for (const width of [320, 350, 360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: 800 });
    const [center, gap] = await p.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      const a = rect("#installBanner");
      const first = rect("#installBanner strong");
      const last = rect("#dismissInstall");
      return [
        (first.left + last.right - a.left - a.right) / 2,
        rect("#installApp").left - first.right,
      ];
    });
    assert.ok(Math.abs(center) < 1 && gap <= 12 && gap >= 6);
    console.log("Aviso", width, center, gap);
  }
  const large = targets[0].replace("-sm.webp", ".webp");
  fails.set(large, 3);
  await retry(targets[0]).evaluate((i) => i.parentElement.click());
  const full = p.locator("#post .photo img").first();
  await p.waitForSelector('#post .photo img[src$="-sm.webp"]');
  await full.evaluate((i) => i.decode());
  assert.equal(hits.get(large), 3);
  assert.equal(await full.isVisible(), true);
  await p.evaluate(() => dispatchEvent(new Event("online")));
  await full.evaluate((i) => i.decode());
  assert.equal(hits.get(large), 4);
  assert.deepEqual(errors, []);
  console.log("OK reintentos, nombre, miniatura, reconexión y foto completa");
} finally {
  await browser.close();
}
