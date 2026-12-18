// Only retry images still present in the current view. Preserve native lazy loading.
export function setupPhotoRecovery() {
  const pending = new WeakMap();
  const delays = [600, 1800];
  function request(img, s) {
    if (!img.isConnected || pending.get(img) !== s) return;
    const url = new URL(s.original);
    url.searchParams.set("retry", String(s.cycle) + "-" + s.attempt);
    img.src = url.href;
  }
  function placeholder(img, s) {
    const label = document.createElement("span");
    label.className = "blank";
    label.textContent = img.alt;
    if (img.style.aspectRatio) label.style.aspectRatio = img.style.aspectRatio;
    img.classList.add("photo-hidden");
    img.after(label);
    s.label = label;
  }
  document.addEventListener(
    "error",
    ({ target: img }) => {
      if (
        !(img instanceof HTMLImageElement) ||
        !img.isConnected ||
        !img.matches("#grid img, #post .photo img")
      )
        return;
      const s = pending.get(img) || { original: img.src, attempt: 0, cycle: 0 };
      pending.set(img, s);
      img.classList.add("photo-retrying");
      if (s.preview) {
        placeholder(img, s);
        return;
      }
      if (s.attempt < delays.length) {
        const delay = delays[s.attempt++];
        if (navigator.onLine)
          s.timer = setTimeout(() => request(img, s), delay);
        return;
      }
      if (
        img.closest(".photo") &&
        /\/fotos\/[a-f0-9]+\.webp$/.test(s.original)
      ) {
        s.preview = true;
        img.src = s.original.replace(/\.webp$/, "-sm.webp");
      } else placeholder(img, s);
    },
    true,
  );
  document.addEventListener(
    "load",
    ({ target: img }) => {
      const s = pending.get(img);
      if (!s) return;
      clearTimeout(s.timer);
      img.classList.remove("photo-retrying", "photo-hidden");
      s.label?.remove();
      if (!s.preview) pending.delete(img);
    },
    true,
  );
  window.addEventListener("online", () => {
    for (const img of document.querySelectorAll("#grid img,#post .photo img")) {
      const s = pending.get(img);
      if (!s) continue;
      clearTimeout(s.timer);
      s.preview = false;
      s.cycle++;
      s.attempt = 0;
      s.label?.remove();
      img.classList.remove("photo-hidden");
      request(img, s);
    }
  });
}
