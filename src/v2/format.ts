// Indonesian number format. A missing or non-finite value is always the dash, never zero.
export const DASH = "-";
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// One formatter per number of digits: making one takes far longer than using it, and a big set prints a hundred thousand numbers.
const formats = new Map<number, Intl.NumberFormat>();
export function num(v: unknown, digits = 0): string {
  if (!isNum(v)) return DASH;
  let f = formats.get(digits);
  if (!f) formats.set(digits, (f = new Intl.NumberFormat("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f.format(v);
}
/** A figure read against limits: where rounding would put it on a limit it is not on, one more decimal is shown. */
export function beside(v: number, digits: number, ...limits: Array<number | undefined>): string {
  let d = digits;
  while (d < digits + 4 && limits.some((l) => l !== undefined && Math.abs(v - l) > 1e-9 && num(v, d) === num(l, d))) d++;
  return num(v, d);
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
/** Names given automatically before the interface was all Indonesian; names people typed stay as they are. */
export const localName = (name: string): string =>
  name.replace(/^Segment(?= [A-Z]{1,2}\b| \d|$)/, "Segmen").replace(/^walkway(?= ?\d|$)/i, "Jalur jalan").replace(/^keepout(?= ?\d|$)/i, "Penghalang");
/** Imported segments carry their direction and count in the name; both have their own place on screen. */
export const shortName = (name: string): string => localName(name.replace(/\s*\(.*$/, "").trim() || name);
/** Compass direction as written on the map: U, TL, T, TG, S, BD, B, BL. */
export const compass = (deg: unknown): string => (isNum(deg) ? ["U", "TL", "T", "TG", "S", "BD", "B", "BL"][Math.round((((deg % 360) + 360) % 360) / 45) % 8] : DASH);
/** Project types as stored, in words. */
export const PROJECT_TYPE = { Rooftop: "Atap", "Ground-mounted": "Di atas tanah", Carport: "Kanopi parkir (carport)" } as const;
/** Dates the server wrote in English; anything else is shown as it is. */
export function localDate(text: string): string {
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? text : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export function dateTime(iso: unknown): string {
  const d = typeof iso === "string" && iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : DASH;
}
