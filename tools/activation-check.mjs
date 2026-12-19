import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "chrome" } : {}),
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let fail = "",
    slow = false;
  const u = "http://127.0.0.1:8765/";
  await p.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (!url.href.startsWith(u)) return r.abort();
    if (fail && url.pathname.endsWith(fail))
      return r.fulfill({ status: 404, body: "" });
    if (
      slow &&
      url.pathname.includes("fotos/") &&
      !url.pathname.includes("-sm")
    )
      await new Promise((d) => setTimeout(d, 950));
    return r.fulfill({
      path: fileURLToPath(
        new URL(
          ".." + (url.pathname === "/" ? "/index.html" : url.pathname),
          import.meta.url,
        ),
      ),
    });
  });
  async function go(s = "") {
    await p.goto(u + s);
    await p.waitForFunction(() => {
      const grid = document.querySelector("#grid");
      const empty = document.querySelector("#empty");
      return (
        grid?.getAttribute("aria-busy") === "false" &&
        (grid.querySelector("button") || (empty && !empty.hidden))
      );
    });
  }
  const ids = () =>
    p.locator("#grid button").evaluateAll((a) => a.map((el) => el.dataset.id));
  const allIds = async (total) => {
    for (let attempt = 0; (await p.locator("#grid button").count()) < total; attempt++) {
      assert.ok(attempt < 20, "La cuadrícula no completó sus tandas");
      const before = await p.locator("#grid button").count();
      await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await p.waitForFunction(
        (n) => document.querySelectorAll("#grid button").length > n,
        before,
      );
    }
    await p.evaluate(() => scrollTo(0, 0));
    return ids();
  };
  await go("?utm_source=qr");
  assert.ok(await p.isVisible("#installBanner"));
  const initial = await ids();
  await p.click("#dismissInstall");
  await go();
  assert.ok(!(await p.isVisible("#installBanner")));
  assert.notDeepEqual(await ids(), initial);
  await p.fill("input", "toshbia");
  await p.waitForURL("**/?q=toshbia");
  assert.deepEqual(await ids(), ["117"]);
  await go("?tipo=descuentos&precio=hasta50");
  assert.deepEqual(await ids(), []);
  await go();
  slow = true;
  await p.locator("#grid button").first().click();
  const photo = p.locator(".photo img").first();
  const height = async () => Math.round((await photo.boundingBox()).height);
  const before = await height();
  assert.ok(before > 0);
  await photo.evaluate((i) => i.decode());
  assert.equal(before, await height());
  console.log("Foto estable", before);
  slow = false;
  const url = p.url();
  await p.evaluate(() => (post.scrollTop = post.scrollHeight));
  await p.waitForURL((s) => s.href !== url);
  await p.keyboard.press("Escape");
  await p.waitForURL(u);
  fail = "promociones.csv";
  await go();
  assert.equal((await allIds(268)).length, 268);
  await p.click("nav button:nth-child(2)");
  await p.waitForSelector("#sectionStatus button");
  fail = "";
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForSelector("#grid button");
  assert.deepEqual(await ids(), ["5"]);
  fail = "negocios.csv";
  await go("?tipo=descuentos");
  assert.deepEqual(await ids(), ["5"]);
  fail = "";
  await go("?promo=5");
  const wa = p.locator("#post .cta").first();
  assert.ok(
    decodeURIComponent(await wa.getAttribute("href")).includes(
      "https://cyberplaza.oficial.pe",
    ),
  );
  await wa.evaluate((a) => {
    a.addEventListener("click", (e) => e.preventDefault(), { once: true });
    a.click();
  });
  const events = await p.evaluate(() =>
    JSON.parse(sessionStorage.getItem("cyberplaza.audit")),
  );
  assert.equal(
    events.filter(
      (e) =>
        e.evento === "whatsapp-negocio" &&
        e.negocio === "117" &&
        e.promo === "5",
    ).length,
    1,
  );
  await p.setViewportSize({ width: 1280, height: 634 });
  await go("?negocio=48");
  await p
    .locator(".photo img")
    .first()
    .evaluate((i) => i.decode());
  const overflow = () =>
    p.evaluate(() => {
      const modal = document.querySelector("#post"),
        copy = modal.querySelector(".copy");
      return [
        getComputedStyle(modal).overflowY,
        modal.scrollTop,
        copy.scrollHeight > copy.clientHeight,
      ];
    });
  assert.deepEqual(await overflow(), ["hidden", 0, false]);
  await go("?promo=5");
  await p.click("summary");
  assert.deepEqual(await overflow(), ["hidden", 0, true]);
  assert.deepEqual(errors, []);
  console.log(
    "OK instalación, navegación, filtros, carga independiente, eventos y WhatsApp",
  );
} finally {
  await browser.close();
}
