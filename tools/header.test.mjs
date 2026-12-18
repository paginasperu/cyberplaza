import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (n) => readFileSync(new URL("../" + n, import.meta.url), "utf8");
test("V2 usa portada y metadatos de Cyber Plaza", () => {
  const h = read("index.html");
  for (const k of [
    "og:title",
    "og:image",
    "twitter:card",
    "apple-touch-icon",
    "canonical",
    "description",
    "manifest",
  ])
    assert.ok(h.includes(k));
  assert.ok(!h.includes("datos.js"));
});
test("Instalación desde raíz", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.start_url, "./");
  for (const i of m.icons) assert.ok(read(i.src).length);
});
test("Página de error vuelve a inicio", () =>
  assert.match(read("404.html"), /href="\/"/));
