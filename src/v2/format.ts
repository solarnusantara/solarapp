// Indonesian number format. A missing or non-finite value is always the dash, never zero.
export const DASH = "-";
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function num(v: unknown, digits = 0): string {
  if (!isNum(v)) return DASH;
  return v.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export const signedPct = (v: unknown, digits = 1): string => {
  if (!isNum(v)) return DASH;
  const s = num(Math.abs(v), digits);
  return `${v < 0 && Number(Math.abs(v).toFixed(digits)) > 0 ? "−" : v > 0 && Number(v.toFixed(digits)) > 0 ? "+" : ""}${s} %`;
};
/** Rupiah in the unit people say out loud: ribu is written out, juta and miliar are shortened. */
export function rupiah(v: unknown): string {
  if (!isNum(v)) return DASH;
  const a = Math.abs(v), sign = v < 0 ? "−" : "";
  if (a >= 1e9) return `${sign}Rp ${num(a / 1e9, 2)} M`;
  if (a >= 1e6) return `${sign}Rp ${num(a / 1e6, 1)} jt`;
  return `${sign}Rp ${num(a)}`;
}
/** Imported segments carry their direction and count in the name; both have their own place on screen. */
export const shortName = (name: string): string => name.replace(/\s*\(.*$/, "").trim() || name;
/** Compass direction as written on the map: U, TL, T, TG, S, BD, B, BL. */
export const compass = (deg: unknown): string => (isNum(deg) ? ["U", "TL", "T", "TG", "S", "BD", "B", "BL"][Math.round((((deg % 360) + 360) % 360) / 45) % 8] : DASH);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export function dateTime(iso: unknown): string {
  const d = typeof iso === "string" && iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : DASH;
}
