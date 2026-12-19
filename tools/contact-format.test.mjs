import test from "node:test";
import assert from "node:assert/strict";
import { formatWhatsApp, formatLandline } from "../assets/js/contact-format.js";

test("muestra WhatsApp en grupos de tres sin prefijo internacional", () => {
  assert.equal(formatWhatsApp("51978529826"), "978 529 826");
  assert.equal(formatWhatsApp("+51 978-529-826"), "978 529 826");
  assert.equal(formatWhatsApp("978529826"), "978 529 826");
});

test("conserva entradas de WhatsApp que no coinciden con el patrón peruano", () => {
  assert.equal(formatWhatsApp("12345"), "12345");
});

test("oculta el prefijo fijo 01 y separa los siete dígitos", () => {
  assert.equal(formatLandline("014314655"), "431 4655");
  assert.equal(formatLandline("14314655"), "431 4655");
  assert.equal(formatLandline("+51 1 431 4655"), "431 4655");
});

test("conserva teléfonos fijos con formato no reconocido", () => {
  assert.equal(formatLandline("12345"), "12345");
});
