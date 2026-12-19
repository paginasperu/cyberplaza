import { setupPhotoRecovery } from "./assets/js/photo-recovery.js";
import { track } from "./assets/js/metrics.js";
import ratios from "./assets/js/photo-ratios.json";
import { parseCsv } from "./assets/js/csv.js";
import { fetchText } from "./assets/js/request.js";
import { money } from "./assets/js/data.js";
import { formatWhatsApp, formatLandline } from "./assets/js/contact-format.js";
let promptEvent,
  installedHere = false;
const standalone = matchMedia("(display-mode: standalone)");
function installed() {
  return installedHere || standalone.matches || navigator.standalone === true;
}
function markInstalled() {
  installedHere = true;
  promptEvent = null;
  document.querySelector("#installBanner").hidden = true;
  const button = document.querySelector("#install");
  if (button) button.hidden = true;
}
async function checkInstalled() {
  try {
    const apps = await navigator.getInstalledRelatedApps?.();
    if (
      apps?.some(
        (app) =>
          app.platform === "webapp" &&
          app.url === document.querySelector("[rel=manifest]").href,
      )
    )
      markInstalled();
  } catch {}
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptEvent = e;
  installedHere = false;
});
window.addEventListener("appinstalled", markInstalled);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkInstalled();
});
const snooze = "cyberplaza.install.snoozedUntil";
const GRID_BATCH_SIZE = 36;
function showBanner() {
  let later = false;
  try {
    later = Number(localStorage.getItem(snooze)) > Date.now();
  } catch {}
  const supported =
    /Chrome|Chromium|Edg\//.test(navigator.userAgent) ||
    (/iPhone|iPad|iPod/.test(navigator.userAgent) &&
      /Safari/.test(navigator.userAgent));
  document.querySelector("#installBanner").hidden = !!(
    installed() ||
    later ||
    (!promptEvent && !supported)
  );
}
// One seed per document. Redraws, filters and history keep the same ranking.
function pageOrder() {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  return (id) => {
    let x = Number(id) ^ seed;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) >>> 0;
  };
}
function setupHeaderScroll() {
  const header = document.querySelector("header");
  const origin = document.getElementById("headerOrigin");
  if (!header || !origin) return;

  const readStart = () => origin.getBoundingClientRect().top + window.scrollY;
  const readY = () =>
    Math.max(
      0,
      Math.min(
        window.scrollY,
        document.documentElement.scrollHeight - window.innerHeight,
      ),
    );
  let stickyStart = readStart();
  let hidden = Math.max(0, Math.min(header.offsetHeight, readY() - stickyStart));
  let lastY = readY();

  const render = () => {
    header.style.transform =
      hidden > 0.5 ? `translate3d(0, ${-hidden}px, 0)` : "";
  };

  render();
  window.addEventListener(
    "scroll",
    () => {
      const y = readY();
      const previousY = lastY;
      const delta = y - previousY;
      const height = header.offsetHeight;
      lastY = y;

      if (y <= stickyStart) {
        hidden = 0;
      } else if (delta > 0.5) {
        const distance = y - Math.max(previousY, stickyStart);
        hidden = Math.min(height, hidden + Math.max(0, distance));
      } else if (delta < -0.5) {
        hidden = Math.max(0, Math.min(height, hidden + delta));
        if (y <= stickyStart) hidden = Math.min(hidden, y - stickyStart);
      }

      render();
    },
    { passive: true },
  );

  function refreshGeometry() {
    stickyStart = readStart();
    const y = readY();
    const distance = Math.max(0, y - stickyStart);
    hidden = Math.min(header.offsetHeight, distance, Math.max(0, hidden));
    lastY = y;
    render();
  }
  window.addEventListener("resize", refreshGeometry);
  if (typeof ResizeObserver !== "undefined") {
    const geometryObserver = new ResizeObserver(refreshGeometry);
    geometryObserver.observe(header);
    const installBanner = document.getElementById("installBanner");
    if (installBanner) geometryObserver.observe(installBanner);
  }
}
export async function start() {
  checkInstalled();
  setupHeaderScroll();
  const locales = [],
    all = [],
    items = [],
    offers = [];
  const state = ["pending", "pending"],
    files = ["negocios", "promociones"];
  const random = pageOrder();
  async function load(i) {
    state[i] = "pending";
    try {
      const raw = await fetchText("data/" + files[i] + ".csv", {
        timeout: 8000,
        attempts: 3,
        onRetry() {
          if ((mode ? 1 : 0) === i)
            document.querySelector("#sectionStatus").textContent =
              "Reconectando…";
        },
      });
      const rows = parseCsv(raw);
      const keys = i
        ? ["id", "negocio_id", "titulo", "tipo", "categoria"]
        : ["id", "nombre", "tienda", "piso", "categoria"];
      if (
        !keys.every((k) =>
          raw.split(/\r?\n/, 1)[0].replaceAll('"', "").split(",").includes(k),
        ) ||
        (!i && !rows.length) ||
        rows.some((r) => !r.id || !keys.every((k) => k in r))
      )
        throw Error("Archivo inválido");
      const target = i ? all : locales;
      target.splice(0, target.length, ...rows);
      state[i] = "ready";
    } catch {
      state[i] = "failed";
    }
  }
  const tasks = [load(0), load(1)];
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Lima",
  });
  const grid = document.querySelector("#grid"),
    hint = document.querySelector("#hint"),
    filters = document.querySelector("#filters"),
    post = document.querySelector("#post"),
    panel = document.querySelector("#panel"),
    empty = document.querySelector("#empty"),
    search = document.querySelector("#search");
  const $ = (s) => document.querySelector(s),
    paths = [
      "M3 10l9-7 9 7v10h-6v-7H9v7H3Z",
      // Lucide tag, without hole. See assets/lucide-LICENSE.txt
      "M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z",
      "M2 7H22V11H20V21H4V11H2Z",
      "M3 5h18M3 12h18M3 19h18",
      "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
      "M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6",
      "M5 5l14 14M19 5L5 19",
      "M20 12H4m7-7-7 7 7 7",
      "M2 10l20-8-7 20-4-9ZM11 13 22 2",
      "M15 6l-6 6 6 6",
      "M9 6l6 6-6 6",
    ];
  const glyphs = {
    whatsapp:
      "M20.5 11.5a8.5 8.5 0 0 1-12.6 7.4L4 20l1.1-4.2A8.5 8.5 0 1 1 20.5 11.5ZM8.5 8.3c.2-.4.4-.4.7-.4h.4c.2 0 .3.1.4.3l.7 1.6c.1.2 0 .3-.1.5l-.5.5c.5.9 1.2 1.6 2.1 2l.5-.5c.2-.2.3-.2.5-.1l1.6.7c.2.1.3.2.3.4v.4c0 .3-.2.5-.5.7-.4.3-1 .3-1.6.1-1.7-.6-3.4-2.2-4-4-.2-.6-.2-1.2.1-1.6Z",
    web: "M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0ZM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
    instagram:
      "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4ZM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM17.5 6.5h.01",
    facebook:
      "M14 21v-8h3l.5-3H14V8c0-.9.4-1.5 1.5-1.5H17V4.1c-.8-.1-1.5-.1-2.2-.1C12.4 4 11 5.5 11 8v2H8v3h3v8h3Z",
    tiktok:
      "M14 4v10.2a3.4 3.4 0 1 1-3-3.37V7.3l7-1.6v7.4a3.4 3.4 0 1 1-3-3.37V4Z",
    phone:
      "M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 4.2 2 2 0 0 1 5.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L9 9.9a16 16 0 0 0 5 5l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z",
    phoneOff:
      "M10.1 13.9a14 14 0 0 0 3.732 2.668 1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2 18 18 0 0 1-12.728-5.272M22 2 2 22M4.76 13.582A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 .244.473",
  };
  const glyph = (name) =>
      '<svg class="contact-icon contact-icon-' +
      name +
      '" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      glyphs[name] +
      '"/></svg>',
    ico = (i) => {
      const iconPaths =
        i === 2
          ? '<path d="' + paths[i] + '"/><path class=icon-detail d="M4 11H20 M12 7v14"/><path class=icon-detail d="M12 7C1 8 5-4 12 7C19-4 23 8 12 7"/>'
          : '<path d="' + paths[i] + '"/>';
      return (
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        iconPaths +
        (i === 1
          ? '<text class=tag-percent x=11.5 y=15.5 text-anchor=middle>%</text>'
          : "") +
        "</svg>"
      );
    },
    esc = (x) =>
      String(x ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll('"', "&quot;"),
    norm = (x) =>
      x
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
  search.innerHTML =
    ico(5) +
    '<input id=searchInput type=search aria-label="Buscar en Cyber Plaza" placeholder="Busca">' +
    '<button id=clearSearch type=button aria-label="Borrar búsqueda" aria-controls=searchInput hidden>' +
    ico(6) +
    "</button>";
  const q = $("#searchInput"),
    clearSearch = $("#clearSearch"),
    sections = ["Inicio", "Descuentos", "Premios", "Menú"];
  $("nav").innerHTML = sections
    .map(
      (s, i) =>
        '<button title="' +
        s +
        '" aria-label="' +
        s +
        '">' +
        ico(i) +
        "</button>",
    )
    .join("");
  function indexData() {
    const promos = all.filter(
      (p) =>
        p.ejemplo !== "1" &&
        (!p.vigencia_hasta || p.vigencia_hasta >= today) &&
        (state[0] !== "ready" || locales.some((b) => b.id === p.negocio_id)),
    );
    items.splice(
      0,
      items.length,
      ...locales.map((b) => ({ b, ...b, rank: random(b.id) })),
    );
    offers.splice(
      0,
      offers.length,
      ...promos.map((p) => ({
        b: locales.find((b) => b.id === p.negocio_id) || {},
        ...p,
      })),
    );
    for (const r of items.concat(offers))
      r.index = [
        "nombre",
        "categoria",
        "tipo",
        "productos",
        "servicios",
        "marcas",
        "busqueda",
        "descripcion_corta",
        "descripcion_larga",
        "web",
        "instagram",
        "facebook",
        "tiktok",
        "whatsapp",
        "telefono_fijo",
        "tienda",
        "piso",
      ]
        .map((k) => r.b[k])
        .concat(
          r.titulo,
          r.descripcion,
          r.especificaciones,
          r.categoria,
          "piso " + (r.b.piso || ""),
          "local " + (r.b.tienda || ""),
        )
        .filter(Boolean)
        .map(norm);
    for (const r of items.concat(offers))
      r.words = [
        r.b.nombre,
        r.categoria,
        r.b.productos,
        r.b.servicios,
        r.b.marcas,
        r.titulo,
      ]
        .join(" ")
        .split(/[^\p{L}0-9]+/u)
        .map(norm)
        .filter(Boolean);
  }
  const initial = new URLSearchParams(location.search);
  let mode =
      history.state?.view ??
      (initial.get("tipo") === "premios"
        ? 2
        : initial.has("tipo") || initial.get("view") === "promos"
          ? 1
          : 0),
    f = history.state?.filters || {},
    list = [];
  q.value = history.state?.query ?? initial.get("q") ?? "";
  if (!history.state?.filters) {
    f.cat = initial.get("cat") || "";
    f.floor = initial.get("piso") || "";
  }
  const priceCodes = ["hasta50", "50-100", "100-200", "200+"];
  const orders = [
    "A–Z",
    "Z–A",
    "Piso",
    "Menor precio",
    "Mayor precio",
    "Vencimiento",
    "Con promociones",
  ];
  if (!history.state?.filters && orders.includes(initial.get("orden")))
    f.order = initial.get("orden");
  function listUrl() {
    const u = new URL(location.href);
    for (const k of [
      "q",
      "piso",
      "cat",
      "precio",
      "orden",
      "negocio",
      "promo",
      "view",
      "tipo",
    ])
      u.searchParams.delete(k);
    for (const [k, v] of Object.entries({
      q: q.value.trim(),
      piso: f.floor,
      cat: f.cat,
      precio: priceCodes[Object.keys(prices).indexOf(f.price)],
      orden: f.order,
      tipo: ["", "descuentos", "premios"][mode],
    }))
      if (v) u.searchParams.set(k, v);
    return u.pathname + u.search;
  }
  function discountPercent(r) {
    const regular = Number(r.precio_regular),
      sale = Number(r.precio_rebajado);
    if (
      r.tipo !== "Descuento" ||
      !Number.isFinite(regular) ||
      !Number.isFinite(sale) ||
      regular <= 0 ||
      sale < 0 ||
      sale >= regular
    )
      return "";
    return Math.round(((regular - sale) / regular) * 100);
  }
  function specificationsTable(value) {
    return String(value || "")
      .split("|")
      .map((entry) => {
        const separator = entry.indexOf(":");
        if (separator < 0)
          return entry.trim()
            ? "<tr><td colspan=2>" + esc(entry.trim()) + "</td></tr>"
            : "";
        const label = entry.slice(0, separator).trim();
        const detail = entry.slice(separator + 1).trim();
        return label
          ? "<tr><th scope=row>" +
              esc(label) +
              "</th><td>" +
              esc(detail) +
              "</td></tr>"
          : "";
      })
      .join("");
  }
  function picture(r, full = false) {
    const path = r.foto
      ? r.foto + (full ? "" : "-sm") + ".webp"
      : r.titulo
        ? r.banner
        : "";
    return path
      ? "<img " +
          (full ? 'style="aspect-ratio:' + (ratios[path] || 1) + '" ' : "") +
          'loading="lazy" alt="' +
          esc(r.titulo || r.nombre) +
          '" src="' +
          esc(path) +
          '">'
      : "<span class=blank>" + esc(r.nombre) + "</span>";
  }
  function near(a, b) {
    if (a.length < 4 || Math.abs(a.length - b.length) > 1 || /\d/.test(a))
      return false;
    if (a.length > b.length) [a, b] = [b, a];
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return (
      a.slice(i + Number(a.length === b.length)) === b.slice(i + 1) ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2))
    );
  }
  const prices = {
    "Hasta S/ 50": (n) => n > 0 && n <= 50,
    "S/ 50 a 100": (n) => n > 50 && n <= 100,
    "S/ 100 a 200": (n) => n > 100 && n <= 200,
    "Más de S/ 200": (n) => n > 200,
  };
  let gridObserver = null;
  let gridGeneration = 0;
  let renderedCount = 0;

  function cardMarkup(r, i) {
    return (
      '<button data-id="' +
      esc(r.id) +
      '" data-i="' +
      i +
      '" aria-label="' +
      esc((r.titulo || r.nombre) + " " + (r.b.tienda || "")) +
      '">' +
      picture(r) +
      (discountPercent(r)
        ? '<span class=discount-badge aria-hidden=true>−' +
          discountPercent(r) +
          "%</span>"
        : "") +
      "</button>"
    );
  }

  function appendGridBatch(generation) {
    if (generation !== gridGeneration) return;
    const start = renderedCount;
    const end = Math.min(start + GRID_BATCH_SIZE, list.length);
    grid.insertAdjacentHTML(
      "beforeend",
      list.slice(start, end).map((r, offset) => cardMarkup(r, start + offset)).join(""),
    );
    renderedCount = end;
    if (renderedCount >= list.length) return;

    if (typeof IntersectionObserver === "undefined") {
      appendGridBatch(generation);
      return;
    }
    gridObserver?.disconnect();
    const lastCard = grid.lastElementChild;
    gridObserver = new IntersectionObserver(
      (entries) => {
        if (
          generation !== gridGeneration ||
          !entries.some((entry) => entry.isIntersecting)
        )
          return;
        gridObserver.disconnect();
        appendGridBatch(generation);
      },
      { rootMargin: "700px 0px" },
    );
    gridObserver.observe(lastCard);
  }

  function renderGrid(sectionIndex) {
    gridGeneration++;
    gridObserver?.disconnect();
    gridObserver = null;
    renderedCount = 0;
    grid.replaceChildren();
    if (state[sectionIndex] === "pending") {
      grid.innerHTML = '<i aria-hidden="true"></i>'.repeat(12);
      return;
    }
    if (state[sectionIndex] !== "ready" || !list.length) return;
    appendGridBatch(gridGeneration);
  }

  if (!history.state?.filters && mode === 1)
    f.price =
      Object.keys(prices)[priceCodes.indexOf(initial.get("precio"))] || "";
  function draw() {
    clearSearch.hidden = !q.value;
    const detail = /[?&](promo|negocio)=/.test(location.search);
    const status = $("#sectionStatus"),
      i = mode ? 1 : 0;
    status.hidden = state[i] === "ready";
    status.classList.toggle("sr", state[i] === "pending");
    grid.setAttribute("aria-busy", String(state[i] === "pending"));
    status.textContent =
      state[i] === "pending"
        ? "Cargando…"
        : state[i] === "failed"
          ? "No se pudo cargar esta sección. "
          : "";
    if (state[i] === "failed") {
      const retry = document.createElement("button");
      retry.textContent = "Reintentar";
      retry.onclick = recover;
      status.append(retry);
    }
    history.replaceState(
      { ...history.state, view: mode, query: q.value, filters: f },
      "",
      detail ? location.href : listUrl(),
    );
    const terms = q.value.trim().split(/\s+/).map(norm).filter(Boolean);
    hint.replaceChildren();
    list = (
      mode
        ? offers.filter((r) =>
            mode === 1 ? r.tipo === "Descuento" : r.tipo !== "Descuento",
          )
        : items
    ).filter(
      (r) =>
        (!f.cat || (r.categoria || "").split("; ").includes(f.cat)) &&
        (!f.floor || r.b.piso === f.floor) &&
        (!f.price || prices[f.price]?.(Number(r.precio_rebajado))),
    );
    if (q.value.trim() && state[i] === "ready") {
      const base = list;
      list = base.filter(
        (r) =>
          terms.length &&
          terms.every((t) => r.index.some((v) => v.includes(t))),
      );
      if (!list.length && terms.length) {
        const ranked = base.map((r) => ({
          r,
          n: terms.filter(
            (t) =>
              r.index.some((v) => v.includes(t)) ||
              r.words.some((w) => near(t, w)),
          ).length,
        }));
        const best = Math.max(0, ...ranked.map((x) => x.n));
        if (
          best &&
          best >= terms.length - 1 &&
          terms.every(
            (t) =>
              t.length > 2 ||
              base.some((r) => r.index.some((v) => v.includes(t))),
          ) &&
          !terms.some(
            (t) =>
              /\d/.test(t) &&
              !base.some((r) => r.index.some((v) => v.includes(t))),
          )
        ) {
          list = ranked.filter((x) => x.n === best).map((x) => x.r);
          hint.textContent =
            best === terms.length
              ? "Resultados similares"
              : "Coincidencias parciales";
        } else hint.textContent = "Sin resultados. Prueba otra búsqueda.";
      } else if (!list.length) hint.textContent = "Sin resultados.";
      if (hint.textContent) {
        const choices = list.length
          ? []
          : [
              ...new Set(
                base
                  .flatMap((r) => (r.categoria || "").split("; "))
                  .filter(Boolean),
              ),
            ]
              .filter((c) =>
                terms.some((t) => t.length > 2 && norm(c).includes(t)),
              )
              .slice(0, 2);
        for (const s of choices) {
          const btn = document.createElement("button");
          btn.textContent = s;
          btn.onclick = () => {
            q.value = s;
            draw();
            scrollTo(0, 0);
          };
          hint.append(btn);
        }
      }
    }
    if (f.order === "Con promociones") {
      const promoted = new Set(offers.map((o) => o.negocio_id));
      list.sort(
        (a, b) =>
          Number(promoted.has(b.id)) - Number(promoted.has(a.id)) ||
          a.rank - b.rank,
      );
    } else if (f.order === "Vencimiento")
      list.sort((a, b) =>
        (a.vigencia_hasta || "9999").localeCompare(b.vigencia_hasta || "9999"),
      );
    else if (["Menor precio", "Mayor precio"].includes(f.order))
      list.sort(
        (a, b) =>
          (a.precio_rebajado - b.precio_rebajado) *
          (f.order === "Menor precio" ? 1 : -1),
      );
    else if (f.order === "Piso")
      list.sort(
        (a, b) =>
          (Number(a.b.piso) || 0) - (Number(b.b.piso) || 0) ||
          a.b.tienda.localeCompare(b.b.tienda, "es", { numeric: true }),
      );
    else if (f.order)
      list.sort(
        (a, b) =>
          (f.order === "A–Z" ? 1 : -1) *
          (a.nombre || a.titulo).localeCompare(b.nombre || b.titulo, "es"),
      );
    else
      list.sort(
        (a, b) =>
          Number(!!b.foto) - Number(!!a.foto) || (a.rank || 0) - (b.rank || 0),
      );
    const n = Object.values(f).filter(Boolean).length;
    filters.innerHTML = ico(4) + (n ? "<span id=badge>" + n + "</span>" : "");
    document
      .querySelectorAll("nav button")
      .forEach((b, i) => b.setAttribute("aria-current", i === mode));
    renderGrid(i);
    empty.hidden = state[i] !== "ready" || !!list.length || !!hint.textContent;
    empty.textContent =
      mode === 1 && !offers.some((r) => r.tipo === "Descuento")
        ? "Descuentos · Próximamente"
        : mode === 2 && !offers.some((r) => r.tipo !== "Descuento")
          ? "Premios · Próximamente"
          : "Sin resultados. Prueba otra búsqueda.";
  }
  function reset() {
    q.value = "";
    f = {};
    draw();
    scrollTo(0, 0);
  }
  let queryTimer;
  q.oninput = () => {
    clearTimeout(queryTimer);
    queryTimer = setTimeout(() => {
      if (q.value.trim())
        track(list.length ? "busqueda" : "sin-resultados", {
          resultados: list.length,
          seccion: sections[mode],
        });
    }, 750);
    draw();
    scrollTo(0, 0);
  };
  clearSearch.onclick = () => {
    q.value = "";
    q.focus();
    q.dispatchEvent(new Event("input", { bubbles: true }));
  };
  function pop(title, body) {
    panel.onchange = null;
    panel.setAttribute("aria-label", title);
    panel.innerHTML =
      (title === "Menú"
        ? '<div class="row menu-close">'
        : "<div class=row><strong>" + title + "</strong>") +
      '<button class=icon aria-label=Cerrar onclick="panel.close()">' +
      ico(6) +
      "</button></div>" +
      body;
    if (!panel.open) panel.showModal();
  }
  filters.onclick = () => {
    const field = (k, l, a) =>
      "<label>" +
      l +
      '<select id="' +
      k +
      '"><option value="">' +
      (k === "order" ? "Relevancia" : "Todos") +
      "</option>" +
      [...new Set(a.filter(Boolean))]
        .map(
          (x) =>
            "<option " +
            (x === f[k] ? "selected" : "") +
            ">" +
            esc(x) +
            "</option>",
        )
        .join("") +
      "</select></label>";
    pop(
      "Filtros",
      field(
        "cat",
        "Categoría",
        (mode ? offers : locales).flatMap((b) => b.categoria.split("; ")),
      ) +
        field(
          "floor",
          "Piso",
          locales.map((b) => b.piso),
        ) +
        (mode === 1 ? field("price", "Precio", Object.keys(prices)) : "") +
        field(
          "order",
          "Ordenar",
          orders.filter(
            (_, i) =>
              i < 3 ||
              (!mode && i === 6) ||
              (mode && i === 5) ||
              (mode === 1 && (i === 3 || i === 4)),
          ),
        ) +
        "<button id=clear>Limpiar filtros</button><button class=apply>Aplicar</button>",
    );
    const fields = [...panel.querySelectorAll("select")];
    const update = () => ($("#clear").hidden = !fields.some((s) => s.value));
    panel.onchange = update;
    update();
    $("#clear").onclick = () => {
      fields.forEach((s) => (s.selectedIndex = 0));
      update();
    };
    $(".apply").onclick = () => {
      f = Object.fromEntries(
        [...panel.querySelectorAll("select")].map((s) => [s.id, s.value]),
      );
      panel.close();
      draw();
      scrollTo(0, 0);
    };
  };
  const link = (url, label, icon) =>
    '<a' +
    (icon ? ' class="contact-link contact-link-' + icon + '"' : "") +
    ' target="_blank" rel="noopener" href="' +
    esc(url) +
    '">' +
    (icon ? glyph(icon) + "<span>" + esc(label) + "</span>" : esc(label)) +
    "</a>";
  const banner = $("#installBanner");
  $("#dismissInstall").onclick = () => {
    banner.hidden = true;
    try {
      localStorage.setItem(snooze, String(Date.now() + 7 * 86400000));
    } catch {}
  };
  $("#installApp").onclick = () => installApp();
  showBanner();
  window.addEventListener("beforeinstallprompt", showBanner);
  standalone.onchange = showBanner;
  function menu() {
    const wa = (title, msg) =>
      link(
        "https://wa.me/51950141414?text=" +
          encodeURIComponent(
            "Hola, " + msg + " en https://cyberplaza.oficial.pe",
          ),
        title,
      );
    pop(
      "Menú",
      wa("Solicitar ayuda", "necesito ayuda con el directorio") +
        wa("Registra tu negocio", "quiero registrar mi negocio") +
        "<button id=about>Acerca del directorio</button><button id=install>Instalar aplicación</button>",
    );
    $("#about").onclick = () =>
      pop(
        "Acerca del directorio",
        "<p class=about-copy>" +
          esc(
            "Este directorio web es gratuito e independiente. Usa el nombre Cyber Plaza de forma genérica sin que tenga relación con algún lugar comercial o negocio, no usa ni representa alguna marca de terceros. El objetivo de este sitio es dar publicidad gratuita a los negocios locales y permitir que las personas encuentren más rápido lo que necesitan.",
          ) +
          "</p>",
      );
    const install = $("#install");
    install.hidden = installed();
    install.onclick = installApp;
  }
  async function installApp() {
    panel.close();
    if (!promptEvent) {
      pop(
        "Instalar aplicación",
        /iPad|iPhone|iPod/.test(navigator.userAgent)
          ? "En Safari, toca Compartir y luego Añadir a pantalla de inicio."
          : "En el menú del navegador, elige Instalar aplicación o Añadir a pantalla de inicio.",
      );
      return;
    }
    const event = promptEvent;
    promptEvent = null;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") markInstalled();
    } catch {
      checkInstalled();
    }
  }
  document.querySelectorAll("nav button").forEach(
    (b, i) =>
      (b.onclick = () => {
        if (i === 3) return menu();
        if (i === 0 && mode === 0 && location.search)
          history.replaceState(null, "", "/");
        if (mode === i && !q.value && !Object.values(f).some(Boolean)) {
          scrollTo(0, 0);
          return;
        }
        mode = i;
        track("seccion", { seccion: sections[i] });
        history.pushState(
          { view: i },
          "",
          i === 0 ? "/" : "/?tipo=" + (i === 1 ? "descuentos" : "premios"),
        );
        reset();
      }),
  );
  const mobile = matchMedia("(max-width:760px)");
  let feed, active;
  function render(r) {
    const b = r.b,
      p = !!r.titulo,
      i = list.indexOf(r),
      name = b.nombre || "Cyber Plaza",
      loc = b.tienda
        ? (b.piso === "Semisótano" ? b.piso : "Piso " + b.piso) +
          " · Local " +
          b.tienda
        : "Datos del local pendientes";
    const prev = i > 0,
      next = i >= 0 && i < list.length - 1;
    const details = [
      ["Categoría", b.categoria],
      ["Productos", b.productos],
      ["Servicios", b.servicios],
      ["Marcas", b.marcas],
    ]
      .filter((a) => a[1])
      .map(
        ([k, v]) =>
          "<p><b>" + k + "</b><br>" + esc(v.replaceAll("; ", " · ")) + "</p>",
      )
      .join("");
    const links = ["web", "instagram", "facebook", "tiktok"]
      .filter((k) => /^https?:/.test(b[k]))
      .map((k) =>
        link(
          b[k],
          {
            web: "Página web",
            instagram: "Instagram",
            facebook: "Facebook",
            tiktok: "TikTok",
          }[k],
          k,
        ),
      )
      .join("");
    const contactItems = [
      b.whatsapp
        ? '<span class=contact-number><span class=sr>WhatsApp</span>' +
          glyph("whatsapp") +
          "<strong>" +
          esc(formatWhatsApp(b.whatsapp)) +
          "</strong></span>"
        : "",
      links,
      b.telefono_fijo
        ? link(
            "tel:" + b.telefono_fijo,
            formatLandline(b.telefono_fijo),
            "phone",
          )
        : "",
    ]
      .filter(Boolean)
      .join("");
    const contactBlock = contactItems
      ? '<div class=contact-links>' + contactItems + "</div>"
      : "";
    const percent = p ? discountPercent(r) : "";
    const promo =
      p && r.tipo !== "Descuento"
        ? "<h2>" +
          esc(r.titulo) +
          "</h2><p>" +
          esc(r.descripcion) +
          "</p><p>" +
          esc(r.condiciones) +
          "</p>"
        : p
          ? "<h2>" +
            esc(r.titulo) +
            "</h2><p class=promo-price><strong>" +
            money(r.precio_rebajado) +
            "</strong><s>" +
            money(r.precio_regular) +
            "</s>" +
            (percent
              ? '<span class="discount-badge detail-badge">−' +
                percent +
                "%</span>"
              : "") +
            "</p><p>Ahorras " +
            money(Number(r.precio_regular) - Number(r.precio_rebajado)) +
            "</p><p>" +
            esc(r.descripcion) +
            "</p><p>" +
            esc(r.condiciones) +
            "</p>" +
            (r.especificaciones
              ? '<details class="specifications"><summary>Especificaciones técnicas</summary><table class="specifications-table" aria-label="Especificaciones técnicas"><tbody>' +
                specificationsTable(r.especificaciones) +
                "</tbody></table></details>"
              : "")
          : offers
              .filter((o) => o.negocio_id === b.id)
              .map(
                (o) =>
                  '<button class=offer data-offer="' +
                  o.id +
                  '">' +
                  esc(o.titulo) +
                  " · " +
                  (o.tipo === "Descuento"
                    ? money(o.precio_rebajado)
                    : esc(o.tipo)) +
                  "</button>",
              )
              .join("");
    const backBar =
      '<div class=back tabindex="-1"><button class="icon close" aria-label="Volver">' +
      ico(7) +
      "</button>Explorar</div>";
    const markup =
      '<div class=sheet data-business="' +
      esc(b.id || r.negocio_id) +
      '" data-promo="' +
      esc(p ? r.id : "") +
      '"><div class=photo' +
      (r.foto && /^data\/fotos\/[a-f0-9]+$/.test(r.foto)
        ? ' style="background-image:url(' + r.foto + '-sm.webp)"'
        : "") +
      ">" +
      picture(r, true) +
      '</div><div class="identity row">' +
      (b.logo && !b.logo.includes("letra-")
        ? '<img class=avatar src="' + esc(b.logo) + '" alt="">'
        : "<span class=avatar>" + esc(name[0]) + "</span>") +
      "<div><b>" +
      esc(name) +
      "</b><small>" +
      esc(loc) +
      '</small></div><button class="icon close" aria-label="Cerrar">' +
      ico(6) +
      "</button></div><div class=copy>" +
      promo +
      esc(b.descripcion_larga || b.descripcion_corta) +
      details +
      (!details && !contactItems && !p
        ? '<p class="number">Consulta directamente en el local.</p>'
        : "") +
      contactBlock +
      '</div><div class="actions row">' +
      (b.whatsapp
        ? '<a class=cta aria-label="Contactar por WhatsApp" target=_blank rel=noopener href="https://wa.me/' +
          b.whatsapp +
          "?text=" +
          encodeURIComponent(
            "Hola, vi " +
              (r.titulo || name) +
              " en https://cyberplaza.oficial.pe y quisiera más información.",
          ) +
          '">' +
          glyph("whatsapp") +
          "<span>WhatsApp</span></a>"
        : p
          ? ""
          : '<span class=missing>' +
            glyph("phoneOff") +
            "<span>Sin WhatsApp</span></span>") +
      "</div></div>";
    const arrows =
      (prev
        ? "<button class=step aria-label=Anterior>" + ico(9) + "</button>"
        : "") +
      (next
        ? '<button class="step next" aria-label=Siguiente>' +
          ico(10) +
          "</button>"
        : "");
    return { markup, arrows, backBar };
  }
  function detailUrl(r) {
    return (
      location.pathname + "?" + (r.titulo ? "promo" : "negocio") + "=" + r.id
    );
  }
  function viewed(r) {
    track("ficha", {
      negocio: r.b.id || r.negocio_id,
      promo: r.titulo ? r.id : "",
    });
  }
  let scrollFrame;
  function openItem(r, replace = false) {
    if (!r) return;
    cancelAnimationFrame(scrollFrame);
    post.onscroll = null;
    if (!post.open || active?.id !== r.id || !!active?.titulo !== !!r.titulo)
      viewed(r);
    feed?.disconnect();
    active = r;
    const url =
      location.pathname + "?" + (r.titulo ? "promo" : "negocio") + "=" + r.id;
    if (!replace)
      history.pushState({ ...history.state, detail: true }, "", url);
    else history.replaceState(history.state, "", url);
    const { markup, arrows, backBar } = render(r);
    const i = list.indexOf(r);
    post.innerHTML = mobile.matches
      ? backBar + "<div id=stream></div>"
      : markup + arrows;
    post.setAttribute("aria-label", "Explorar");
    if (!post.open) post.showModal();
    if (mobile.matches)
      post.querySelector(".back").focus({ preventScroll: true });
    post.scrollTop = 0;
    if (mobile.matches) {
      const sequence = i < 0 ? [r] : list.slice(i);
      let cursor = 0;
      const stream = $("#stream");
      const add = () => {
        feed.disconnect();
        for (
          let count = 0;
          cursor < sequence.length && count < 5;
          count++, cursor++
        ) {
          const el = document.createElement("article");
          el.innerHTML = render(sequence[cursor]).markup;
          el.dataset.position = cursor;
          stream.append(el);
        }
        if (cursor < sequence.length) feed.observe(stream.lastElementChild);
      };
      feed = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && stream.isConnected)
            add();
        },
        { root: post, rootMargin: "500px" },
      );
      add();
      post.onscroll = () => {
        cancelAnimationFrame(scrollFrame);
        scrollFrame = requestAnimationFrame(() => {
          if (!post.open || !stream.isConnected) return;
          const rect = post.getBoundingClientRect();
          const current = document
            .elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + Math.min(190, rect.height * 0.38),
            )
            ?.closest("#stream article");
          const item = sequence[current?.dataset.position];
          if (item && active !== item) {
            active = item;
            history.replaceState(history.state, "", detailUrl(item));
            viewed(item);
          }
        });
      };
    }
    post.querySelectorAll(".close").forEach((el) => (el.onclick = back));
    post
      .querySelectorAll(".step")
      .forEach(
        (el) =>
          (el.onclick = () =>
            openItem(list[i + (el.classList.contains("next") ? 1 : -1)], true)),
      );
  }
  mobile.onchange = () => {
    if (post.open) openItem(active, true);
  };
  post.onkeydown = (e) => {
    if (!mobile.matches && ["ArrowRight", "ArrowLeft"].includes(e.key))
      $(e.key === "ArrowRight" ? ".next" : ".step:not(.next)")?.click();
  };
  let closing = false;
  function back() {
    if (history.state?.detail) {
      if (!closing) {
        closing = true;
        history.back();
      }
    } else {
      history.replaceState(
        { view: mode },
        "",
        mode ? "/?tipo=" + sections[mode].toLowerCase() : "/",
      );
      post.close();
    }
  }
  post.oncancel = (e) => {
    e.preventDefault();
    back();
  };
  post.onclick = (e) => {
    const offer = e.target.closest(".offer");
    if (offer) openItem(offers.find((o) => o.id === offer.dataset.offer));
    else if (e.target === post) back();
  };
  panel.onclick = (e) => {
    if (e.target === panel) {
      const a = panel.getBoundingClientRect();
      if (
        e.clientX < a.left ||
        e.clientX > a.right ||
        e.clientY < a.top ||
        e.clientY > a.bottom
      )
        panel.close();
    }
  };
  setupPhotoRecovery();
  grid.onclick = (e) => {
    const t = e.target.closest("button");
    if (t) openItem(list[t.dataset.i]);
  };
  function route() {
    const u = new URLSearchParams(location.search),
      r =
        offers.find((o) => o.id === u.get("promo")) ||
        items.find((o) => o.id === u.get("negocio"));
    if (r) {
      if (
        !post.open &&
        !history.state?.detail &&
        r.titulo &&
        mode !== (r.tipo === "Descuento" ? 1 : 2)
      ) {
        mode = r.tipo === "Descuento" ? 1 : 2;
        draw();
      }
      openItem(r, true);
    } else {
      feed?.disconnect();
      post.close();
      if (
        (u.has("promo") && state[1] !== "ready") ||
        (u.has("negocio") && state[0] !== "ready")
      )
        return;
      if (u.has("promo") || u.has("negocio")) {
        pop(
          "Ficha no disponible",
          '<p>Este enlace ya no está disponible.</p><button class=apply onclick="panel.close()">Volver a Explorar</button>',
        );
        history.replaceState(null, "", location.pathname);
      }
    }
  }
  window.onpopstate = () => {
    closing = false;
    if (!history.state?.detail) {
      const state = history.state || {};
      mode = state.view || 0;
      f = state.filters || {};
      q.value = state.query || "";
      if (
        !post.open ||
        document.querySelector("nav [aria-current=true]")?.title !==
          sections[mode]
      )
        draw();
    }
    route();
  };
  function refresh() {
    indexData();
    draw();
    if (!post.open) route();
    else if (active) {
      const refreshed = (active.titulo ? offers : items).find(
        (r) => r.id === active.id,
      );
      if (refreshed) {
        const y = post.scrollTop;
        openItem(refreshed, true);
        post.scrollTop = y;
      }
    }
  }
  async function recover() {
    const pending = state.flatMap((s, i) => (s === "failed" ? [load(i)] : []));
    if (!pending.length) return;
    draw();
    await Promise.all(pending);
    refresh();
  }
  window.addEventListener("online", recover);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) recover();
  });
  if (initial.has("promo") && !history.state?.detail) mode = 1;
  await Promise.race([
    Promise.all(tasks),
    new Promise((done) => setTimeout(done, 650)),
  ]);
  const waiting = state.includes("pending");
  refresh();
  if (waiting)
    tasks.forEach((task, i) => {
      if (state[i] === "pending") task.then(refresh);
    });

  document.querySelector("#resultsCount").textContent = "";
}
