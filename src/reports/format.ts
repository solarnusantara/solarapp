// Display helpers. Rule of the reports: a missing / non-finite value is always the dash.
/** What a number prints when nothing produced it. */
export const DASH = "belum dihitung";
/** What a field a person fills in prints while empty. */
export const filled = (v: unknown): string => (v === null || v === undefined || String(v).trim() === "" ? "belum diisi" : String(v).trim());

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export interface NumOpts { group?: boolean; sign?: boolean }

/** Fixed decimals, Indonesian style, optional thousands grouping ("1.047.291,7"). */
export function n(v: unknown, digits = 0, opts: NumOpts = {}): string {
  if (!isNum(v)) return DASH;
  const group = opts.group ?? true;
  const s = v.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: group });
  return opts.sign && v > 0 ? `+${s}` : s;
}

export const pct = (v: unknown, digits = 1, opts: NumOpts = {}) => (isNum(v) ? `${n(v, digits, { group: false, ...opts })}%` : DASH);
export const withUnit = (v: unknown, unit: string, digits = 1, opts: NumOpts = {}) => (isNum(v) ? `${n(v, digits, opts)} ${unit}` : DASH);
export const text = (v: unknown): string => {
  if (v === null || v === undefined) return DASH;
  const s = String(v).trim();
  return s === "" ? DASH : s;
};

/** A number as it is stored, at most `max` decimals. */
export const dec = (v: unknown, max = 2) => (isNum(v) ? v.toLocaleString("id-ID", { maximumFractionDigits: max }) : DASH);
/** Sentences from the engine write decimals with a dot. */
export const commaDecimals = (s: string) => s.replace(/(\d)\.(\d)/g, "$1,$2");
/** A printed report names a source; it never shows a web address. */
export const noUrl = (s: string) => s.replace(/(?:https?:\/\/|www\.)[^\s),;]+/gi, (u) => (/pvgis|jrc\.ec/i.test(u) ? "PVGIS" : /nasa/i.test(u) ? "NASA POWER" : /solcast/i.test(u) ? "Solcast" : u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0]));

export const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "6 Oktober 2026" style date from an ISO string; dash when empty. */
export function dateLong(iso: unknown, locale = "id-ID"): string {
  if (typeof iso !== "string" || !iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return text(iso);
  return d.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
}
export function dateTime(iso: unknown): string {
  if (typeof iso !== "string" || !iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString("id-ID", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Value when all 12 months are equal, else a min-max range; dash for anything else. */
export function monthlyUniform(values: unknown, digits = 1, suffix = ""): string {
  if (!Array.isArray(values) || values.length === 0 || !values.every(isNum)) return DASH;
  const min = Math.min(...values), max = Math.max(...values);
  const f = (x: number) => `${n(x, digits, { group: false })}${suffix}`;
  return min === max ? f(min) : `${f(min)} – ${f(max)}`;
}

/** Safe nested read: `pick(obj, "a", "b", 0)`; undefined when any hop is missing. */
export function pick(obj: unknown, ...path: Array<string | number>): unknown {
  let cur: any = obj;
  for (const k of path) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[k as any];
  }
  return cur;
}
/** First defined value among several candidate dotted paths. */
export function firstOf(obj: unknown, ...paths: string[]): unknown {
  for (const p of paths) {
    const v = pick(obj, ...p.split("."));
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}
