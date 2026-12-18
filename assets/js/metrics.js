// El ID público se configura en index.html. Nunca enviar búsquedas, teléfonos ni mensajes.
const id = document
  .querySelector('meta[name="umami-website-id"]')
  ?.content.trim();
const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const campaign = new URLSearchParams();
for (const [key, value] of new URLSearchParams(location.search)) {
  if (
    /^utm_(source|medium|campaign|content|term)$/.test(key) &&
    /^[a-z0-9_-]{1,64}$/i.test(value)
  )
    campaign.set(key, value);
}
let queue = [],
  ready = false;
const base = "/" + (campaign.size ? "?" + campaign : "");
function deliver(event) {
  try {
    const task = window.umami.track((props) => ({
      ...props,
      url: base,
      referrer: document.referrer ? new URL(document.referrer).origin : "",
      ...(event.name ? { name: event.name, data: event.data } : {}),
    }));
    task?.catch?.(() => {});
  } catch {}
}
export function track(name, data = {}) {
  const event = { name, data };
  if (local) {
    try {
      const events = JSON.parse(
        sessionStorage.getItem("cyberplaza.audit") || "[]",
      );
      events.push({
        evento: name || "visita",
        ...data,
        campana: String(campaign),
      });
      sessionStorage.setItem(
        "cyberplaza.audit",
        JSON.stringify(events.slice(-200)),
      );
    } catch {}
  } else if (ready) deliver(event);
  else if (id && queue.length < 100) queue.push(event);
}
if (
  location.hostname === "cyberplaza.oficial.pe" &&
  /^[a-f0-9-]{36}$/i.test(id)
) {
  const script = document.createElement("script");
  script.src = "https://cloud.umami.is/script.js";
  script.async = true;
  script.dataset.websiteId = id;
  script.dataset.autoTrack = "false";
  script.onload = () => {
    ready = true;
    queue.forEach(deliver);
    queue = [];
  };
  document.head.append(script);
}
track();
document.addEventListener(
  "click",
  (e) => {
    const a = e.target.closest('a[href^="https://wa.me/"]');
    if (!a) return;
    const sheet = a.closest(".sheet");
    track(
      sheet ? "whatsapp-negocio" : "whatsapp-directorio",
      sheet
        ? { negocio: sheet.dataset.business, promo: sheet.dataset.promo || "" }
        : { accion: a.textContent.trim() },
    );
  },
  true,
);
window.addEventListener("appinstalled", () => track("instalacion"));
