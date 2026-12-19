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
  const loadAll = async (total) => {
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
  };
  const go = async (path = "/") => {
    await p.goto(origin + path);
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
  const firstBatch = await count();
  assert.ok(firstBatch > 0 && firstBatch < rows.length);
  assert.ok(
    (await p.locator("#grid img[loading=lazy]").count()) <
      rows.filter((r) => r.foto).length,
  );
  await loadAll(rows.length);
  assert.equal(await count(), rows.length);
  if (!live) assert.equal(retry, 2);
  const ids = () =>
    p
      .locator("#grid button")
      .evaluateAll((ts) => ts.map((t) => t.dataset.id).sort());
  const expected = (rs) => rs.map((r) => r.id).sort();
  assert.deepEqual(await ids(), expected(rows));
  await p.mouse.move(Math.min(width - 20, 300), 400);
  await p.mouse.wheel(0, 800);
  await p.waitForFunction(
    () => document.querySelector("header").getBoundingClientRect().bottom <= 1,
  );
  await p.mouse.wheel(0, -24);
  await p.waitForFunction(
    () => document.querySelector("header").getBoundingClientRect().bottom > 1,
  );
  await p.mouse.wheel(0, -1000);
  await p.waitForFunction(
    () => scrollY === 0 && document.querySelector("header").style.transform === "",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .tag-percent').textContent(),
    "%",
  );
  assert.doesNotMatch(
    await p.locator('nav button[aria-label="Descuentos"] svg path').getAttribute("d"),
    /M8 8h\.1/,
  );
  assert.ok(
    await p.locator('nav button[aria-label="Descuentos"] svg path').evaluate((el) => el.getBBox().width >= 19.9),
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg').getAttribute("viewBox"),
    "0 0 24 24",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] svg').evaluate((el) => getComputedStyle(el).width),
    "24px",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .tag-percent').getAttribute("x"),
    "11.5",
  );
  assert.equal(
    await p.locator('nav button[aria-label="Descuentos"] .tag-percent').evaluate((el) => getComputedStyle(el).fontSize),
    "11px",
  );
  assert.equal(await p.locator("#installBanner img").count(), 0);
  assert.equal(await p.locator("#installBanner strong").innerText(), "Aplicación Cyber Plaza");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).borderTopWidth), "2px");
  assert.equal(await p.locator("#installApp").evaluate((el) => getComputedStyle(el).minHeight), "34px");
  assert.equal(await p.locator("#clearSearch").isHidden(), true);
  await nav(3);
  assert.equal(
    await p.locator('nav button[aria-label="Premios"] svg > path:not(.icon-detail)').first().evaluate((el) => getComputedStyle(el).strokeWidth),
    "2.3px",
  );
  assert.deepEqual(
    await p.locator('nav button[aria-label="Premios"] svg .icon-detail').evaluateAll(els => els.map(el => getComputedStyle(el).strokeWidth)),
    ["2.05px", "2.05px"],
  );
  await nav(1);
  await click("#filters");
  await p.locator("#cat").focus();
  assert.equal(
    await p.locator("#cat").evaluate((el) => getComputedStyle(el).outlineWidth),
    "2px",
  );
  assert.equal(
    await p.locator("#cat").evaluate((el) =>
      getComputedStyle(el.closest("label")).outlineStyle,
    ),
    "none",
  );
  await p.keyboard.press("Escape");
  await nav(2);
  assert.equal(await p.locator("#grid .discount-badge").innerText(), "−20%");
  await nav(1);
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
  assert.ok(
    (await p.locator("#grid img[loading=lazy]").count()) <
      rows.filter((r) => r.foto).length,
  );
  await nav(4);
  assert.deepEqual(
    (await p.locator("#panel a, #panel > button").allTextContents()).map((x) =>
      x.trim(),
    ),
    [
      "Solicitar ayuda",
      "Registra tu negocio",
      "Acerca del directorio",
      "Instalar aplicación",
    ],
  );
  await click("#about");
  assert.equal(
    await p.locator("#panel .about-copy").innerText(),
    "Este directorio web es gratuito e independiente. Usa el nombre Cyber Plaza de forma genérica sin que tenga relación con algún lugar comercial o negocio, no usa ni representa alguna marca de terceros. El objetivo de este sitio es dar publicidad gratuita a los negocios locales y permitir que las personas encuentren más rápido lo que necesitan.",
  );
  await p.keyboard.press("Escape");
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
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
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
    if (h === "Sin resultados") {
      assert.equal(await count(), 0);
      assert.equal(await p.locator('#hint button:has-text("Borrar búsqueda")').count(), 0);
    }
    else assert.ok((await ids()).includes(h ? "117" : "3"));
  }
  assert.equal(await p.locator("#clearSearch").isVisible(), true);
  assert.equal(
    await p.locator("#clearSearch").evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(194, 197, 202)",
  );
  await click("#clearSearch");
  assert.equal(await p.locator("#searchInput").inputValue(), "");
  assert.equal(await p.locator("#clearSearch").isHidden(), true);
  assert.equal(
    await p.locator("#searchInput").evaluate((el) => document.activeElement === el),
    true,
  );
  await nav(1);
  await p.evaluate(() => scrollTo(0, 900));
  const y = await p.evaluate(() => scrollY);
  await p.evaluate(() =>
    document.elementFromPoint(innerWidth / 2, 300).click(),
  );
  await p.waitForSelector("#post[open]");
  await checkLayout();
  if (width <= 760) {
    await p.mouse.move(Math.floor(width / 2), 400);
    for (let i = 0; i < 12; i++) {
      if ((await p.locator("#post article").count()) >= 6) break;
      const before = await p.locator("#post").evaluate((el) => el.scrollTop);
      await p.mouse.wheel(0, 700);
      await p.waitForFunction(
        (top) => document.querySelector("#post").scrollTop > top,
        before,
      );
    }
    await p.waitForSelector("#post article:nth-child(6)");
  } else {
    const url = p.url();
    await p.keyboard.press("ArrowRight");
    assert.notEqual(p.url(), url);
  }
  await p.keyboard.press("Escape");
  await p.waitForSelector("#post", { state: "hidden" });
  assert.equal(await p.evaluate(() => scrollY), y);
  await go("/?negocio=1");
  assert.equal(await p.locator('#post .sheet[data-business="1"] .missing').innerText(), "Sin WhatsApp");
  assert.equal(await p.locator('#post .sheet[data-business="1"] .missing svg').count(), 1);
  await go("/?negocio=265");
  assert.deepEqual(
    (await p.locator('#post .sheet[data-business="265"] .contact-link span').allTextContents()).map((x) =>
      x.trim(),
    ),
    ["Página web", "Instagram", "Facebook"],
  );
  assert.equal(await p.locator('#post .sheet[data-business="265"] .contact-link svg').count(), 3);
  assert.equal(
    await p.locator('#post .sheet[data-business="265"] .contact-links').evaluate((el) => getComputedStyle(el).gap),
    "8px",
  );
  await go("/?negocio=117");
  assert.equal(await p.locator('#post .sheet[data-business="117"] .cta svg').count(), 1);
  assert.equal(
    await p.locator('#post .sheet[data-business="117"] .cta svg').evaluate((el) => getComputedStyle(el).color),
    "rgb(255, 255, 255)",
  );
  assert.equal(await p.locator('#post .sheet[data-business="117"] .contact-number svg').count(), 1);
  assert.equal(
    await p.locator("#post .contact-number strong").first().innerText(),
    "978 529 826",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().innerText(),
    "431 4655",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().getAttribute("href"),
    "tel:014314655",
  );
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  await click(".offer");
  await p.waitForURL("**/?promo=5");
  assert.equal(
    await p.locator("#post .contact-number strong").first().innerText(),
    "978 529 826",
  );
  assert.equal(
    await p.locator('#post a[href^="tel:"]').first().innerText(),
    "431 4655",
  );
  assert.match(await p.innerText("#post"), /1,449.00/);
  assert.match(await p.innerText("#post"), /362.25/);
  assert.equal(await p.locator('#post .sheet[data-promo="5"] .detail-badge').innerText(), "−20%");
  const discountStyle = await p.locator("#post .detail-badge").evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, padding: style.padding };
  });
  assert.notEqual(discountStyle.background, "rgba(0, 0, 0, 0)");
  assert.notEqual(discountStyle.padding, "0px");
  assert.match(
    await p.locator(".cta").first().getAttribute("href"),
    /51978529826/,
  );
  if (width <= 760) {
    const before = await p.locator("#post").evaluate((el) => el.scrollTop);
    await p.mouse.move(Math.floor(width / 2), 400);
    await p.mouse.wheel(0, 500);
    await p.waitForFunction(
      (top) => document.querySelector("#post").scrollTop > top,
      before,
    );
  }
  await click("summary");
  assert.match(await p.innerText("details"), /10210U/);
  assert.equal(await p.locator(".specifications-table tbody tr").count(), 18);
  assert.deepEqual(
    await p.locator(".specifications-table tbody tr").evaluateAll((rows) => {
      const color = (row) => getComputedStyle(row).backgroundColor;
      return [color(rows[0]), color(rows[1])];
    }),
    ["rgb(244, 245, 247)", "rgb(255, 255, 255)"],
  );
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
