export function formatWhatsApp(value) {
  const original = String(value ?? "").trim();
  const digits = original.replace(/\D/g, "");
  const local = /^51\d{9}$/.test(digits) ? digits.slice(2) : digits;
  return /^\d{9}$/.test(local)
    ? local.slice(0, 3) + " " + local.slice(3, 6) + " " + local.slice(6)
    : original;
}

export function formatLandline(value) {
  const original = String(value ?? "").trim();
  let local = original.replace(/\D/g, "");
  if (/^51\d{8}$/.test(local)) local = local.slice(2);
  if (/^01\d{7}$/.test(local)) local = local.slice(2);
  else if (/^1\d{7}$/.test(local)) local = local.slice(1);
  return /^\d{7}$/.test(local)
    ? local.slice(0, 3) + " " + local.slice(3)
    : original;
}
