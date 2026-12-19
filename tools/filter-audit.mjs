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
// Mount probes only in the isolated test page. The site's own event handlers
// decide when to retry, when to show a thumbnail and when to show the name.
async function auditPhotos(page, refs) {
  const simulate = process.argv.includes("--simulate-photos");
  assert.ok(!live || !simulate, "Las simulaciones solo se ejecutan en local");
  const paths = [...new Set(refs.map((r) => r.src))];
  const failures = new Map();
  const key = (url) => new URL(url).pathname.slice(1);
  const record = (url, reason) => {
    const path = key(url);
    failures.set(path, [...(failures.get(path) || []), reason]);
  };
  page.on("response", (r) => {
    if (r.status() >= 400) record(r.url(), "HTTP " + r.status());
  });
  page.on("requestfailed", (r) => record(r.url(), r.failure()?.errorText));
  if (simulate) {
    const [a, , c, , , d] = paths;
    await page.route("**/data/fotos/**", (r) => {
      const url = new URL(r.request().url());
      const path = key(url);
      if (
        (path === a && url.search !== "?retry=0-2") ||
        path === c ||
        path === d
      )
        return r.abort("connectionreset");
      return r.fallback();
    });
  }
  const results = await page.evaluate(
    async ({ paths, simulate }) => {
      const probe = (src) =>
        new Promise((resolve) => {
          const full = /\/fotos\/[^/]+(?<!-sm)\.webp$/.test(src);
          const box = document.createElement("div");
          if (full) box.className = "photo";
          box.style.cssText =
            "position:fixed;left:-500px;top:0;width:80px;height:80px";
          const img = new Image();
          img.alt = src;
          box.append(img);
          document.getElementById(full ? "post" : "grid").append(box);
          const errors = [];
          let done = false;
          const finish = (status) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            box.remove();
            resolve({ src, status, errors });
          };
          const timer = setTimeout(() => finish("inconclusa"), 30000);
          img.onerror = () => {
            errors.push(img.currentSrc || img.src);
            if (
              box.querySelector(".blank") &&
              img.classList.contains("photo-hidden")
            )
              finish("soloNombre");
          };
          img.onload = async () => {
            try {
              await img.decode();
            } catch {
              finish("inconclusa");
              return;
            }
            if (!img.naturalWidth || img.classList.contains("photo-retrying"))
              return finish("inconclusa");
            const fallback =
              full && new URL(img.src).pathname.endsWith("-sm.webp");
            finish(
              fallback ? "miniatura" : errors.length ? "recuperada" : "directa",
            );
          };
          // Force a fresh request for the injected thumbnail failure only.
          img.src = simulate && src === paths[5] ? src + "?simulation=1" : src;
        });
      const output = [];
      let next = 0;
      await Promise.all(
        Array.from({ length: 6 }, async () => {
          while (next < paths.length) output.push(await probe(paths[next++]));
        }),
      );
      return output;
    },
    { paths, simulate },
  );
  const byPath = new Map(results.map((r) => [r.src, r]));
  const summary = {
    directa: 0,
    recuperada: 0,
    miniatura: 0,
    soloNombre: 0,
    inconclusa: 0,
  };
  for (const { src } of refs) summary[byPath.get(src).status]++;
  for (const r of results.filter((r) => r.status !== "directa")) {
    console.log(
      r.status,
      r.src,
      "IDs",
      refs.filter((x) => x.src === r.src).map((x) => x.id),
      "errores",
      r.errors.length,
      failures.get(r.src) || [],
    );
  }
  console.log(
    "Fotos",
    refs.length,
    "referencias",
    paths.length,
    "archivos únicos",
    summary,
  );
  assert.equal(results.length, paths.length);
  if (simulate) {
    assert.equal(byPath.get(paths[0]).status, "recuperada");
    assert.equal(byPath.get(paths[2]).status, "miniatura");
    assert.equal(byPath.get(paths[5]).status, "soloNombre");
  } else if (summary.miniatura + summary.soloNombre + summary.inconclusa)
    process.exitCode = 1;
}

async function run(width) {
  const p = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(live ? 15000 : 5000);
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
  const ids = () =>
    p
      .locator("#grid button")
      .evaluateAll((ts) => ts.map((t) => t.dataset.id).sort());
  const allIds = async (total) => {
    for (let attempt = 0; (await count()) < total; attempt++) {
      assert.ok(attempt < 20, "La cuadrícula no completó sus tandas");
      const before = await count();
      await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForFunction(
        (n) => document.querySelectorAll("#grid button").length > n,
        before,
      );
    }
    assert.equal(await count(), total);
    await p.evaluate(() => scrollTo(0, 0));
    return ids();
  };
  const go = async (path = "/") => {
    await p.goto(origin + path, {
      waitUntil: live ? "domcontentloaded" : "load",
      timeout: live ? 30000 : 15000,
    });
    await p.waitForFunction(() => {
      const grid = document.querySelector("#grid");
      const empty = document.querySelector("#empty");
      return (
        grid?.getAttribute("aria-busy") === "false" &&
        (grid.querySelector("button") || (empty && !empty.hidden))
      );
    });
  };
  await go();
  assert.ok((await count()) > 0 && (await count()) < rows.length);
  if (!live) assert.equal(retry, 2);
  const expected = (rs) => rs.map((r) => r.id).sort();
  assert.deepEqual(await allIds(rows.length), expected(rows));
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
      const matches = rows.filter(
        (r) => !path || r[path].split("; ").includes(v),
      );
      assert.deepEqual(await allIds(matches.length), expected(matches));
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
  await p.waitForFunction(
    () =>
      document.querySelector("#grid")?.getAttribute("aria-busy") === "false" &&
      !!document.querySelector('#grid button[data-id="3"]'),
  );
  assert.deepEqual(await ids(), saved);
  await nav(2);
  const discounts = promos.filter((r) => r.tipo === "Descuento");
  assert.deepEqual(await allIds(discounts.length), expected(discounts));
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
    const matches = discounts.filter(
      (d) => +d.precio_rebajado >= lo && +d.precio_rebajado <= hi,
    );
    assert.deepEqual(await allIds(matches.length), expected(matches));
    checks++;
  }
  await nav(3);
  assert.deepEqual(await coords(), start);
  const prizes = promos.filter((r) => r.tipo !== "Descuento");
  assert.deepEqual(await allIds(prizes.length), expected(prizes));
  await p.evaluate(() => {
    for (let i = 0; i < 8; i++)
      for (const b of [...document.querySelectorAll("nav button")].slice(0, 3))
        b.click();
    document.querySelector("nav button").click();
  });
  assert.deepEqual(await allIds(rows.length), expected(rows));
  if (width === 390) {
    const refs = rows
      .filter((r) => r.foto)
      .flatMap((r) =>
        [r.foto + ".webp", r.foto + "-sm.webp"].map((src) => ({
          src,
          id: r.id,
        })),
      )
      .concat(promos.map((r) => ({ src: r.banner, id: "promo-" + r.id })));
    await auditPhotos(p, refs);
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
