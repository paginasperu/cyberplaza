import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv } from "../assets/js/csv.js";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const read = (n) => readFileSync(new URL(n, root), "utf8");
const origin = "https://" + read("CNAME").trim();
const live = process.argv.includes("--live");
const rows = parseCsv(read("data/negocios.csv"));
const promos = parseCsv(read("data/promociones.csv")).filter(
  (p) =>
    p.ejemplo !== "1" &&
    (!p.vigencia_hasta ||
      p.vigencia_hasta >=
        new Date().toLocaleDateString("sv-SE", { timeZone: "America/Lima" })),
);
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "chrome" } : {}),
  ignoreDefaultArgs: ["--hide-scrollbars"],
});
async function run(width) {
  const p = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5000);
  let retry = 0;
  // No contar sesiones automatizadas en Umami.
  await p.route("https://cloud.umami.is/**", (r) => r.abort());
  if (!live)
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      if (u.pathname === "/data/negocios.csv" && retry++ === 0)
        return route.fulfill({ status: 503, body: "" });
      const file = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
      return route.fulfill({ path: fileURLToPath(new URL(file, root)) });
    });
  const click = (s) => p.locator(s).first().click(),
    nav = (i) => click("nav button:nth-child(" + i + ")");
  const count = () => p.locator("#grid button").count();
  const go = async (path = "/") => {
    await p.goto(origin + path);
    await p.waitForSelector("#grid[aria-busy=false]");
  };
  await go();
  assert.equal(await count(), rows.length);
  if (!live) assert.equal(retry, 2);
  const ids = () =>
    p
      .locator("#grid button")
      .evaluateAll((ts) => ts.map((t) => t.dataset.id).sort());
  const expected = (rs) => rs.map((r) => r.id).sort();
  assert.deepEqual(await ids(), expected(rows));
  const coords = () =>
    p
      .locator("nav svg")
      .evaluateAll((ts) => ts.map((t) => t.getBoundingClientRect().x));
  const start = await coords();
  const checkLayout = async () =>
    assert.equal(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          (!post.open || post.scrollWidth <= post.clientWidth),
      ),
      true,
    );
  await checkLayout();

  assert.ok(
    await p.locator('meta[property="og:image"]').getAttribute("content"),
  );
  assert.ok(await p.locator("link[rel=canonical]").count());
  assert.equal(
    await p.locator("#grid img[loading=lazy]").count(),
    rows.filter((r) => r.foto).length,
  );
  await nav(4);
  assert.equal(await p.locator("#panel strong").count(), 0);
  assert.match(
    await p.locator("#panel a").first().getAttribute("href"),
    /51950141414/,
  );
  await click("#install");
  assert.match(await p.innerText("#panel"), /Instalar/);
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {};
    e.userChoice = Promise.resolve({ outcome: "dismissed" });
    dispatchEvent(e);
  });
  await nav(4);
  await click("#install");
  await nav(4);
  assert.ok(await p.isVisible("#install"));
  await p.keyboard.press("Escape");
  await p.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await nav(4);
  assert.ok(!(await p.isVisible("#install")));
  await p.keyboard.press("Escape");
  for (const [s, h] of [
    ["toshib nhddgghgfg", "parciales"],
    ["toshbia", "similares"],
    ["laptop toshiba djfj", "parciales"],
    ["zzzzzzzz", "Sin resultados"],
    ["SSA-102", ""],
  ]) {
    await p.fill("input", s);
    assert.ok((await p.innerText("#hint")).includes(h));
    if (h === "Sin resultados") assert.equal(await count(), 0);
    else assert.ok((await ids()).includes(h ? "117" : "3"));
  }
  await nav(1);
  await p.evaluate(() => scrollTo(0, 900));
  const y = await p.evaluate(() => scrollY);
  await p.evaluate(() =>
    document.elementFromPoint(innerWidth / 2, 300).click(),
  );
  await p.waitForSelector("#post[open]");
  await checkLayout();
  if (width <= 760) {
    await p.evaluate(() => (post.scrollTop = post.scrollHeight));
    await p.waitForSelector("article:nth-child(6)");
  } else {
    const url = p.url();
    await p.keyboard.press("ArrowRight");
    assert.notEqual(p.url(), url);
  }
  await p.keyboard.press("Escape");
  await p.waitForSelector("#post", { state: "hidden" });
  assert.equal(await p.evaluate(() => scrollY), y);
  await go("/?negocio=117");
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  await click(".offer");
  await p.waitForURL("**/?promo=5");
  assert.match(await p.innerText("#post"), /1,449.00/);
  assert.match(await p.innerText("#post"), /362.25/);
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  await click("summary");
  assert.match(await p.innerText("details"), /10210U/);
  await p.goBack();
  await p.waitForURL("**/?negocio=117");
  await p.goForward();
  await p.waitForURL("**/?promo=5");
  await go("/?negocio=999999");
  await p.waitForSelector("#panel[open]");
  assert.deepEqual(errors, []);
  console.log("OK interfaz", width);
  await p.close();
}
try {
  for (const width of [320, 390, 760, 768, 1366]) await run(width);
} finally {
  await browser.close();
}
