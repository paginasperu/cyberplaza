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

  let checks = 0;
  for (const [field, path] of [
    ["cat", "categoria"],
    ["floor", "piso"],
    ["order", null],
  ]) {
    await click("#filters");
    const options = await p.locator("#" + field + " option").allTextContents();
    await p.keyboard.press("Escape");
    for (const v of options.slice(1)) {
      await click("#filters");
      await p.selectOption("#" + field, { label: v });
      await click(".apply");
      assert.deepEqual(
        await ids(),
        expected(rows.filter((r) => !path || r[path].split("; ").includes(v))),
      );
      assert.equal(await p.innerText("#badge"), "1");
      await checkLayout();
      await click("#filters");
      await click("#clear");
      assert.ok(await p.isVisible("#panel"));
      assert.ok(!(await p.isVisible("#clear")));
      await click(".apply");
      checks++;
    }
  }
  await p.fill("input", "apple");
  await click("#filters");
  await p.selectOption("#floor", "Semisótano");
  await click(".apply");
  const saved = await ids();
  assert.ok(saved.includes("3"));
  await p.reload();
  await p.waitForSelector("#grid[aria-busy=false]");
  assert.deepEqual(await ids(), saved);
  await nav(2);
  const discounts = promos.filter((r) => r.tipo === "Descuento");
  assert.deepEqual(await ids(), expected(discounts));
  assert.deepEqual(await coords(), start);
  for (const [i, lo, hi] of [
    [1, 0, 50],
    [2, 50, 100],
    [3, 100, 200],
    [4, 200, Infinity],
  ]) {
    await click("#filters");
    await p.selectOption("#price", { index: i });
    await click(".apply");
    assert.deepEqual(
      await ids(),
      expected(
        discounts.filter(
          (d) => +d.precio_rebajado >= lo && +d.precio_rebajado <= hi,
        ),
      ),
    );
    checks++;
  }
  await nav(3);
  assert.deepEqual(await coords(), start);
  assert.deepEqual(
    await ids(),
    expected(promos.filter((r) => r.tipo !== "Descuento")),
  );
  await p.evaluate(() => {
    for (let i = 0; i < 8; i++)
      for (const b of [...document.querySelectorAll("nav button")].slice(0, 3))
        b.click();
    document.querySelector("nav button").click();
  });
  assert.deepEqual(await ids(), expected(rows));
  if (width === 390) {
    const urls = rows
      .filter((r) => r.foto)
      .flatMap((r) => [r.foto + ".webp", r.foto + "-sm.webp"])
      .concat(promos.map((r) => r.banner));
    await p.evaluate(async (urls) => {
      while (urls.length)
        await Promise.all(
          urls.splice(0, 8).map(async (src) => {
            const img = new Image();
            img.src = src;
            try {
              await img.decode();
            } catch (error) {
              throw new Error(src + " · " + error.message);
            }
          }),
        );
    }, urls);
    console.log("Imágenes decodificadas", urls.length);
  }
  assert.deepEqual(errors, []);
  console.log("OK filtros", width, checks);
  await p.close();
}
try {
  for (const width of [390, 1366]) await run(width);
} finally {
  await browser.close();
}
