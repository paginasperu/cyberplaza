import { track } from "./assets/js/metrics.js";
import ratios from "./assets/js/photo-ratios.json";
import { parseCsv } from "./assets/js/csv.js";
import { fetchText } from "./assets/js/request.js";
import { money } from "./assets/js/data.js";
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
function sessionOrder() {
  let seed = crypto.getRandomValues(new Uint32Array(1))[0];
  try {
    seed = Number(sessionStorage.getItem("cp.seed")) || seed;
    sessionStorage.setItem("cp.seed", seed);
  } catch {}
  return (id) => {
    let x = Number(id) ^ seed;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) >>> 0;
  };
}
export async function start() {
  checkInstalled();
  const locales = [],
    all = [],
    items = [],
    offers = [];
  const state = ["pending", "pending"],
    files = ["negocios", "promociones"];
  const random = sessionOrder();
  async function load(i) {
    state[i] = "pending";
    try {
      const raw = await fetchText("data/" + files[i] + ".csv", {
        timeout: 4500,
        attempts: 2,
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
      "M3 3h9l10 10-9 9L3 12Z M8 8h.1",
      "M2 7h20v4H2Z M4 11v10h16V11M12 7v14M12 7C1 8 5-4 12 7C19-4 23 8 12 7",
      "M3 5h18M3 12h18M3 19h18",
      "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
      "M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6",
      "M5 5l14 14M19 5L5 19",
      "M20 12H4m7-7-7 7 7 7",
      "M2 10l20-8-7 20-4-9ZM11 13 22 2",
      "M15 6l-6 6 6 6",
      "M9 6l6 6-6 6",
    ];
  const ico = (i) =>
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      paths[i] +
      '"/></svg>',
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
    '<input type=search aria-label="Buscar en Cyber Plaza" placeholder="Busca">';
  const q = $("input"),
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
  function picture(r, full = false) {
    const path = r.foto
      ? r.foto + (full ? "" : "-sm") + ".webp"
      : r.titulo
        ? r.banner
        : "";
    return path
      ? "<img " +
          (full
            ? 'style="aspect-ratio:' +
              (ratios[path] || 1) +
              (r.foto && /^data\/fotos\/[a-f0-9]+$/.test(r.foto)
                ? ";background-image:url(" +
                  r.foto +
                  "-sm.webp);background-repeat:no-repeat;background-position:center;background-size:contain"
                : "") +
              '" '
            : "") +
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
  if (!history.state?.filters && mode === 1)
    f.price =
      Object.keys(prices)[priceCodes.indexOf(initial.get("precio"))] || "";
  function draw() {
    const detail = /[?&](promo|negocio)=/.test(location.search);
    const status = $("#sectionStatus"),
      i = mode ? 1 : 0;
    status.hidden = state[i] === "ready";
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
        for (const s of [...choices, "Borrar búsqueda"]) {
          const btn = document.createElement("button");
          btn.textContent = s;
          btn.onclick = () => {
            q.value = s === "Borrar búsqueda" ? "" : s;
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
    grid.innerHTML = list
      .map(
        (r, i) =>
          '<button data-id="' +
          esc(r.id) +
          '" data-i="' +
          i +
          '" aria-label="' +
          esc((r.titulo || r.nombre) + " " + (r.b.tienda || "")) +
          '">' +
          picture(r) +
          "</button>",
      )
      .join("");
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
    panel.showModal();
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
  const link = (url, label) =>
    '<a target="_blank" rel="noopener" href="' +
    esc(url) +
    '">' +
    esc(label) +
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
      wa("Suscríbete", "quiero suscribirme al directorio de OFICIAL") +
        wa("Registra tu negocio", "quiero registrar mi negocio") +
        wa("Anuncia aquí", "quiero anunciar mi negocio") +
        wa("WhatsApp", "quiero información del directorio") +
        link("https://www.instagram.com/oficial.pe_/", "Instagram") +
        link("mailto:rrhh@oficial.pe", "Correo") +
        "<button id=about>Acerca del directorio</button><button id=install>Instalar aplicación</button>",
    );
    $("#about").onclick = () =>
      pop(
        "Acerca del directorio",
        "Directorio independiente de negocios y promociones. Sin vínculo con la administración de Cyber Plaza.",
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
            web: "Sitio web",
            instagram: "Instagram",
            facebook: "Facebook",
            tiktok: "TikTok",
          }[k],
        ),
      )
      .join("");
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
            "</h2><strong>" +
            money(r.precio_rebajado) +
            "</strong> <s>" +
            money(r.precio_regular) +
            "</s><p>Ahorras " +
            money(Number(r.precio_regular) - Number(r.precio_rebajado)) +
            "</p><p>" +
            esc(r.descripcion) +
            "</p><p>" +
            esc(r.condiciones) +
            "</p>" +
            (r.especificaciones
              ? "<details><summary>Especificaciones</summary>" +
                esc(r.especificaciones).replaceAll("|", "<br>") +
                "</details>"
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
      '"><div class=photo>' +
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
      (b.whatsapp
        ? '<p class="number">WhatsApp · ' +
          esc(b.whatsapp.replace(/^51(\d{3})(\d{3})(\d{3})$/, "+51 $1 $2 $3")) +
          "</p>"
        : "") +
      (!details && !links && !p && !b.whatsapp && !b.telefono_fijo
        ? '<p class="number">Consulta directamente en el local.</p>'
        : "") +
      links +
      (b.telefono_fijo ? link("tel:" + b.telefono_fijo, b.telefono_fijo) : "") +
      '</div><div class="actions row">' +
      (b.whatsapp
        ? '<a class=cta target=_blank rel=noopener href="https://wa.me/' +
          b.whatsapp +
          "?text=" +
          encodeURIComponent(
            "Hola, vi " +
              (r.titulo || name) +
              " en https://cyberplaza.oficial.pe y quisiera más información.",
          ) +
          '">WhatsApp</a>'
        : p
          ? ""
          : "<span class=missing>Sin WhatsApp</span>") +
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
  document.addEventListener(
    "error",
    (e) => {
      if (e.target.tagName === "IMG") {
        const d = document.createElement("span");
        d.className = "blank";
        d.textContent = e.target.alt;
        e.target.replaceWith(d);
      }
    },
    true,
  );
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
  grid.setAttribute("aria-busy", "false");
  document.querySelector("#resultsCount").textContent = "";
}
