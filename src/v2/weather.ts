// The weather a project runs on. Every source ends as the same 8,760 rows, stored on the server once and
// named by their fingerprint, so everybody on the project simulates with exactly the same numbers.
import type { SavedLayout } from "../engine/layoutStore";
import { fileUrl, putFile } from "./files";

export const HOURS = 8760;
const COLS = ["ghi", "dni", "dhi", "temp", "wind"] as const;
type Col = (typeof COLS)[number];
/** Rows start on 1 January 00:00 on the clock `utcOffsetH`; `instantH` is the moment in the hour the values hold for. */
export interface WeatherColumns extends Record<Col, number[]> { name: string; utcOffsetH: number; instantH: number }
export interface WeatherChoice { id: string; kind: "pvgis" | "upload"; name: string; lat: number | null; lng: number | null; ghi: number; tMin: number; tMax: number; monthly: number[] }
export interface ParsedWeather { data: WeatherColumns; lat: number | null; lng: number | null; notes: string[] }

export const weatherOf = (l: SavedLayout | null): WeatherChoice | null => ((l?.settings as any)?.weather as WeatherChoice | undefined) ?? null;

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const STARTS = DAYS.map((_, i) => DAYS.slice(0, i).reduce((a, b) => a + b, 0));
const LABEL: Record<Col, string> = { ghi: "GHI", dni: "DNI", dhi: "DHI", temp: "suhu udara", wind: "kecepatan angin" };
const RANGE: Record<Col, [number, number]> = { ghi: [0, 1600], dni: [0, 1600], dhi: [0, 1600], temp: [-60, 65], wind: [0, 90] };

/** Puts rows in calendar order and refuses gaps, repeats and impossible values: a guess here would end up in the yearly energy. */
class Year {
  readonly cols = Object.fromEntries(COLS.map((c) => [c, new Array<number>(HOURS).fill(NaN)])) as Record<Col, number[]>;
  private readonly filled = new Uint8Array(HOURS);
  private leap = 0;
  add(line: number, month: number, day: number, hour: number, values: Record<Col, number>) {
    if (month === 2 && day === 29) { this.leap++; return; }
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1] && hour >= 0 && hour <= 23)) throw new Error(`Baris ${line}: tanggal atau jam tidak dikenali.`);
    const i = (STARTS[month - 1] + day - 1) * 24 + hour;
    if (this.filled[i]) throw new Error(`Baris ${line}: jam yang sama muncul dua kali. Berkas harus satu tahun, satu baris per jam.`);
    this.filled[i] = 1;
    for (const c of COLS) {
      const v = values[c], [lo, hi] = RANGE[c];
      if (!(v >= lo && v <= hi)) throw new Error(`Baris ${line}: ${LABEL[c]} kosong atau di luar ${lo} sampai ${hi}.`);
      this.cols[c][i] = Math.round(v * 10) / 10;
    }
  }
  done(name: string, utcOffsetH: number, instantH: number): { data: WeatherColumns; notes: string[] } {
    const gap = this.filled.indexOf(0);
    if (gap >= 0) {
      const day = Math.floor(gap / 24), m = STARTS.filter((s) => s <= day).length - 1, n = this.filled.reduce((a, b) => a + b, 0);
      throw new Error(`Butuh 8.760 jam, berkas ini punya ${n.toLocaleString("id-ID")}. Yang pertama hilang: ${day - STARTS[m] + 1}/${m + 1} jam ${gap % 24}.00.`);
    }
    return { data: { name, utcOffsetH, instantH, ...this.cols }, notes: this.leap ? ["29 Februari tidak dipakai, simulasi memakai 365 hari."] : [] };
  }
}

const n = (v: string | undefined) => (v === undefined || v.trim() === "" ? NaN : Number(v));
const orNull = (v: number) => (Number.isFinite(v) ? v : null);

/** EnergyPlus weather file. Hour 1 is the hour that ends at 01.00. */
function epw(lines: string[]): ParsedWeather {
  const h = lines[0].split(","), tz = n(h[8]);
  if (!Number.isFinite(tz)) throw new Error("Zona waktu tidak ada di baris LOCATION.");
  const first = lines.findIndex((l) => /^DATA PERIODS/i.test(l)) + 1, y = new Year();
  if (!first) throw new Error("Baris DATA PERIODS tidak ada. Berkas EPW ini terpotong.");
  lines.slice(first).forEach((l, i) => {
    if (!l.trim()) return;
    const f = l.split(",");
    y.add(first + i + 1, n(f[1]), n(f[2]), n(f[3]) - 1, { temp: n(f[6]), ghi: n(f[13]), dni: n(f[14]), dhi: n(f[15]), wind: n(f[21]) });
  });
  return { ...y.done(`EPW ${h[1].trim()}`, tz, 0.5), lat: orNull(n(h[6])), lng: orNull(n(h[7])) };
}

function tmy3(lines: string[]): ParsedWeather {
  const h = lines[0].split(","), head = lines[1].split(","), y = new Year(), tz = n(h[3]);
  if (!Number.isFinite(tz)) throw new Error("Zona waktu tidak ada di baris pertama.");
  const at = (name: string) => { const i = head.findIndex((c) => c.trim().toLowerCase().startsWith(name)); if (i < 0) throw new Error(`Kolom "${name}" tidak ada.`); return i; };
  const k = { ghi: at("ghi (w"), dni: at("dni (w"), dhi: at("dhi (w"), temp: at("dry-bulb (c"), wind: at("wspd (m") };
  lines.slice(2).forEach((l, i) => {
    if (!l.trim()) return;
    const f = l.split(","), [m, d] = f[0].split("/").map(Number);
    y.add(i + 3, m, d, parseInt(f[1], 10) - 1, { ghi: n(f[k.ghi]), dni: n(f[k.dni]), dhi: n(f[k.dhi]), temp: n(f[k.temp]), wind: n(f[k.wind]) });
  });
  return { ...y.done(`TMY3 ${h[1].replace(/"/g, "").trim()}`, tz, 0.5), lat: orNull(n(h[4])), lng: orNull(n(h[5])) };
}

const NAMES: Record<Col, RegExp> = {
  ghi: /^(ghi|g\(h\)|global)/, dni: /^(dni|gb\(n\)|direct)/, dhi: /^(dhi|gd\(h\)|diffuse)/, temp: /^(temp|t2m|suhu|dry.?bulb|tair)/, wind: /^(wind.?sp|ws|wspd|angin|wind$|kecepatan)/,
};
export const CSV_HELP = "Kolom CSV: waktu, ghi, dni, dhi, suhu, angin. Satu baris per jam, waktu adalah awal jam.";
function csv(lines: string[], name: string, utcOffsetH: number | null): ParsedWeather {
  const cells = (l: string, sep: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
  const h = lines.findIndex((l) => /ghi|g\(h\)|global/i.test(l) && /[,;\t]/.test(l) && !/^#/.test(l));
  if (h < 0) throw new Error(`Judul kolom tidak ditemukan. ${CSV_HELP}`);
  const sep = [";", "\t", ","].find((s) => lines[h].includes(s))!;
  const head = cells(lines[h], sep).map((c) => c.toLowerCase());
  const k = Object.fromEntries(COLS.map((c) => [c, head.findIndex((x) => NAMES[c].test(x))])) as Record<Col, number>;
  const missing = COLS.filter((c) => k[c] < 0);
  if (missing.length) throw new Error(`Kolom ${missing.map((c) => LABEL[c]).join(", ")} tidak ada. ${CSV_HELP}`);
  const t = head.findIndex((x) => /^(time|waktu|date|tanggal|timestamp)/.test(x)), md = ["month", "day", "hour"].map((x) => head.indexOf(x));
  if (t < 0 && md.some((i) => i < 0)) throw new Error(`Kolom waktu tidak ada. ${CSV_HELP}`);
  // PVGIS files count in UTC and give the value at the full hour.
  const utc = t >= 0 && /utc/.test(head[t]), pvgis = head.includes("g(h)");
  const offset = utc ? 0 : utcOffsetH;
  if (offset === null) throw new Error("Pilih zona waktu berkas lebih dulu.");
  const value = (v: string | undefined) => n(sep === ";" ? v?.replace(",", ".") : v);
  const y = new Year();
  for (let i = h + 1; i < lines.length; i++) {
    if (!lines[i].trim()) { if (pvgis) break; continue; }
    const f = cells(lines[i], sep);
    let when = md.map((c) => n(f[c]));
    if (t >= 0) {
      const m = /^\d{4}[-/]?(\d\d)[-/]?(\d\d)[T :]+(\d\d)/.exec(f[t]);
      if (!m) throw new Error(`Baris ${i + 1}: waktu "${f[t].slice(0, 30)}" tidak dikenali. Pakai 2024-01-31 13:00.`);
      when = m.slice(1).map(Number);
    }
    y.add(i + 1, when[0], when[1], when[2], Object.fromEntries(COLS.map((c) => [c, value(f[k[c]])])) as Record<Col, number>);
  }
  return { ...y.done(name, offset, pvgis ? 0 : 0.5), lat: null, lng: null };
}

export function parseWeather(text: string, fileName: string, utcOffsetH: number | null): ParsedWeather {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  if (/^LOCATION,/i.test(lines[0])) return epw(lines);
  if (/^date \(mm\/dd\/yyyy\)/i.test(lines[1] ?? "")) return tmy3(lines);
  return csv(lines, fileName.replace(/\.[^.]+$/, "").slice(0, 100) || "CSV", utcOffsetH);
}

export function summary(w: WeatherColumns) {
  const monthly = DAYS.map((d, m) => { let s = 0; for (let i = STARTS[m] * 24; i < (STARTS[m] + d) * 24; i++) s += w.ghi[i]; return s / 1000; });
  return { monthly: monthly.map((v) => Math.round(v * 10) / 10), ghi: Math.round(monthly.reduce((a, b) => a + b, 0)), tMin: Math.min(...w.temp), tMax: Math.max(...w.temp) };
}

export async function fetchPvgis(lat: number, lng: number): Promise<WeatherColumns> {
  const r = await fetch(`/api/design/sim/pvgis?lat=${lat}&lng=${lng}`, { credentials: "same-origin" }).catch(() => null);
  const b = await r?.json().catch(() => null);
  if (r?.ok && b?.ghi?.length === HOURS) return b;
  throw new Error(b?.error === "pvgis_no_data" ? "PVGIS tidak punya data untuk titik ini." : "PVGIS tidak menjawab. Cuaca yang dipakai tidak berubah. Coba lagi beberapa saat.");
}

const cache = new Map<string, Promise<WeatherColumns>>();
/** Stores the rows on the server; the result is what the project keeps to point at them. */
export async function storeWeather(project: string, kind: WeatherChoice["kind"], data: WeatherColumns, at: { lat: number | null; lng: number | null }): Promise<WeatherChoice> {
  const text = JSON.stringify(data);
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const id = `weather-${sha.slice(0, 32)}`;
  await putFile(project, id, new Blob([text], { type: "application/json" }));
  cache.set(`${project}/${id}`, Promise.resolve(data));
  return { id, kind, name: data.name, ...at, ...summary(data) };
}
export function loadWeather(project: string, id: string): Promise<WeatherColumns> {
  const key = `${project}/${id}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(fileUrl(project, id), { credentials: "same-origin" }).then((r) => r.json()).then((b) => { if (b?.ghi?.length !== HOURS) throw new Error("weather file missing"); return b as WeatherColumns; });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
