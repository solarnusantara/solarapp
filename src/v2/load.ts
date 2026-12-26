// Measured load of the building. Whatever the meter exports (15, 30 or 60 minutes, kWh or kW) ends as the same
// 8,760 hours, stored once per project, so solar production can be set against it hour by hour.
import type { SavedLayout } from "../engine/layoutStore";
import { fileUrl, putFile } from "./files";

const HOURS = 8760, DAY = 86400000, WEEK = 7 * 24;
export type LoadUnit = "kwh" | "kw";
export interface LoadFile { name: string; stepMin: number; /** Year the data was measured in; absent when the file spans two. */ calendarYear?: number; twoYears?: true; /** Clock of the meter, hours ahead of UTC. */ utcOffsetH: number; hourly: number[]; /** kWh per interval, kept when the meter reads finer than an hour: peaks hide inside an hourly average. */ fine?: number[] }
export interface LoadChoice { twoYears?: true; id: string; name: string; stepMin: number; utcOffsetH: number; kwh: number; /** Highest average over one interval. */ peakKw: number; /** Hours the meter really measured; the others repeat the same hour of the same weekday. */ measured: number; calendarYear?: number; /** Lowest and average hour between 08.00 and 16.00. */ dayMinKw?: number; dayKw?: number }
export interface ParsedLoad { file: LoadFile; peakKw: number; measured: number; unit: LoadUnit; notes: string[] }

export const loadOf = (l: SavedLayout | null): LoadChoice | null => ((l?.settings as any)?.load as LoadChoice | undefined) ?? null;
/** The one clock in use around a place in Indonesia, by longitude. Only a starting value; the person confirms it. */
export const clockAt = (lng: number | null | undefined): number => (lng == null ? 7 : lng < 114.6 ? 7 : lng < 125 ? 8 : 9);
export const LOAD_HELP = "Kolom: waktu, lalu kWh per interval atau kW rata-rata. Satu baris per 15, 30 atau 60 menit, waktu adalah awal interval. Contoh: 2025-01-31 13:15; 42,5";

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], STARTS = DAYS.map((_, i) => DAYS.slice(0, i).reduce((a, b) => a + b, 0));
/** Hour of a 365-day year, or null on 29 February. Times are read as if in UTC, so no browser clock interferes. */
const hourOf = (t: number): number | null => { const d = new Date(t), m = d.getUTCMonth(), day = d.getUTCDate(); return m === 1 && day === 29 ? null : (STARTS[m] + day - 1) * 24 + d.getUTCHours(); };
const TIME = /^(time|waktu|date|datetime|tanggal|timestamp|tgl|jam)/i, HOUR = /^(jam|time|pukul|hour)/i, VALUE = /kwh|kw\b|kw[\s)(]|energi|energy|beban|load|daya|power|pemakaian|konsumsi|consumption|demand/i;
const n0 = (v: number) => v.toLocaleString("id-ID");

/** Day first unless some line proves the month comes first. */
function dates(cells: string[]): (s: string) => number | null {
  const monthFirst = cells.some((c) => { const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(c); return !!m && Number(m[2]) > 12; });
  return (s) => {
    const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2})[:.](\d{2}))?/.exec(s), local = iso ? null : /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[T\s]+(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]m)?)?/i.exec(s);
    if (!iso && !local) return null;
    const m = (iso ?? local)!, year = Number(iso ? m[1] : m[3]), a = Number(iso ? m[2] : m[monthFirst ? 1 : 2]), d = Number(iso ? m[3] : m[monthFirst ? 2 : 1]);
    let h = Number(m[4] ?? 0); const min = Number(m[5] ?? 0), half = local?.[6]?.toLowerCase();
    if (half) h = (h % 12) + (half === "pm" ? 12 : 0);
    if (a < 1 || a > 12 || d < 1 || d > new Date(Date.UTC(2024, a, 0)).getUTCDate() || h > 24 || min > 59) return null;
    return Date.UTC(year < 100 ? 2000 + year : year, a - 1, d, h, min);
  };
}

export function parseLoad(text: string, fileName: string, o: { unit: LoadUnit | null; utcOffsetH: number }): ParsedLoad {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter((l) => l.trim());
  const h = lines.findIndex((l) => { const c = l.split(/[;\t,]/).map((x) => x.trim().replace(/^"|"$/g, "")); return c.length > 1 && c.some((x) => TIME.test(x)) && c.some((x) => VALUE.test(x) && !TIME.test(x)); });
  if (h < 0) throw new Error(`Judul kolom tidak ditemukan. ${LOAD_HELP}`);
  const sep = [";", "\t", ","].find((s) => lines[h].includes(s))!, cells = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
  const head = cells(lines[h]), t = head.findIndex((c) => TIME.test(c)), v = head.findIndex((c, i) => i !== t && VALUE.test(c) && !TIME.test(c)), hour = head.findIndex((c, i) => i !== t && HOUR.test(c));
  if (v < 0) throw new Error(`Kolom kWh atau kW tidak ditemukan. ${LOAD_HELP}`);
  const unit = o.unit ?? (/kwh|energi|energy|pemakaian|konsumsi|consumption/i.test(head[v]) ? "kwh" : /kw\b|kw[\s)(]|daya|power|demand/i.test(head[v]) ? "kw" : null);
  if (!unit) throw new Error(`Judul "${head[v]}" tidak menyebut satuan. Pilih kWh atau kW, lalu unggah lagi.`);
  const body = lines.slice(h + 1).map((l, i) => ({ line: h + i + 2, c: cells(l) }));
  const when = (c: string[]) => (hour >= 0 && !/[T\s]\d{1,2}[:.]\d{2}/.test(c[t] ?? "") ? `${c[t]} ${c[hour]}` : c[t] ?? "");
  // With commas between the columns a comma cannot be a decimal; otherwise one comma anywhere shows how the file writes them.
  const commas = sep !== "," && body.some((r) => (r.c[v] ?? "").includes(",")), read = dates(body.map((r) => when(r.c)));
  const value = (s: string | undefined) => { const x = (s ?? "").replace(/\s/g, ""); return x === "" ? NaN : Number(commas ? x.replace(/\./g, "").replace(",", ".") : x); };
  const rows: Array<{ t: number; v: number }> = [];
  let empty = 0;
  for (const { line, c } of body) {
    if (!c.some(Boolean)) continue;
    const at = read(when(c)), x = value(c[v]);
    if (at === null) throw new Error(`Baris ${line}: waktu "${when(c).slice(0, 30)}" tidak dikenali. ${LOAD_HELP}`);
    if ((c[v] ?? "") === "" || c[v] === "-") { empty++; continue; }
    if (!Number.isFinite(x)) throw new Error(`Baris ${line}: angka "${(c[v] ?? "").slice(0, 20)}" tidak dikenali.`);
    if (x < 0) throw new Error(`Baris ${line}: beban negatif. Pakai data pemakaian, bukan selisih dengan ekspor.`);
    rows.push({ t: at, v: x });
  }
  rows.sort((a, b) => a.t - b.t);
  // An export often repeats a row at one end, or runs one row into the next year. Both are dropped, and said.
  let trimmed = 0;
  for (const end of [0, -1]) {
    if (rows.length < 3) break;
    const [edge, next] = end === 0 ? [rows[0], rows[1]] : [rows[rows.length - 1], rows[rows.length - 2]];
    const yearOf = (t: number) => new Date(t).getUTCFullYear();
    if (edge.t === next.t || (yearOf(edge.t) !== yearOf(next.t) && rows.length > 8000)) { rows.splice(end, 1); trimmed++; }
  }
  if (rows.length < 2) throw new Error("Berkas ini tidak punya baris data yang cukup.");
  let step = Infinity;
  for (let i = 1; i < rows.length; i++) {
    const d = (rows[i].t - rows[i - 1].t) / 60000;
    if (d === 0) throw new Error(`Waktu ${new Date(rows[i].t).toISOString().slice(0, 16).replace("T", " ")} muncul dua kali. Pakai data satu meter.`);
    step = Math.min(step, d);
  }
  if (step !== 15 && step !== 30 && step !== 60) throw new Error(`Jarak antar baris ${n0(step)} menit. Yang bisa dibaca 15, 30 atau 60 menit.`);
  if (rows[rows.length - 1].t - rows[0].t >= 366 * DAY) throw new Error("Berkas memuat lebih dari satu tahun. Sisakan 12 bulan terakhir.");
  if (rows.length > 100 && rows[rows.length - 1].v > rows[0].v * 1.02 && rows.every((r, i) => !i || r.v >= rows[i - 1].v)) throw new Error("Angkanya terus naik, jadi ini angka berdiri meter. Pakai pemakaian per interval.");
  const per = 60 / step, sum = new Float64Array(HOURS), count = new Uint8Array(HOURS), hourly = new Array<number>(HOURS).fill(NaN);
  const parts = per > 1 ? new Float64Array(HOURS * per) : null;
  // Weekday and hour of what was really measured, from its own date: a file can span two years.
  const real = new Uint16Array(HOURS), years = new Set(rows.map((r) => new Date(r.t).getUTCFullYear()));
  let peakKw = 0;
  for (const r of rows) {
    const i = hourOf(r.t), kwh = unit === "kwh" ? r.v : r.v / per;
    peakKw = Math.max(peakKw, kwh * per);
    if (i !== null) { const at = new Date(r.t); real[i] = at.getUTCDay() * 24 + at.getUTCHours(); sum[i] += kwh; count[i]++; if (parts) parts[i * per + Math.floor(new Date(r.t).getUTCMinutes() / step)] += kwh; }
  }
  let measured = 0;
  for (let i = 0; i < HOURS; i++) if (count[i] === per) { hourly[i] = sum[i]; measured++; }
  // Dates outside the measured part keep the weekdays of the year most of the data is from.
  const year = new Date(rows[rows.length >> 1].t).getUTCFullYear(), first = new Date(Date.UTC(year, 0, 1)).getUTCDay(), slot = (i: number) => (i + first * 24) % WEEK;
  const total = new Float64Array(WEEK), seen = new Uint16Array(WEEK), leap = year % 4 === 0;
  const slots = Array.from({ length: HOURS }, (_, i) => slot(i + (leap && i >= STARTS[2] * 24 ? 24 : 0)));
  for (let i = 0; i < HOURS; i++) if (!Number.isNaN(hourly[i])) { total[real[i]] += hourly[i]; seen[real[i]]++; }
  if (measured < HOURS && seen.some((x) => !x)) throw new Error(`Hanya ${n0(measured)} jam yang lengkap. Butuh paling sedikit satu minggu penuh supaya setiap hari dan jam terwakili.`);
  for (let i = 0; i < HOURS; i++) if (Number.isNaN(hourly[i])) hourly[i] = total[slots[i]] / seen[slots[i]];
  const rounded = hourly.map((x) => Math.round(x * 1000) / 1000);
  if (!rounded.some((x) => x > 0)) throw new Error("Semua beban nol.");
  // Hours the meter did not fully measure are split evenly over their intervals.
  const fine = parts ? Array.from({ length: HOURS * per }, (_, j) => { const i = Math.floor(j / per); return Math.round((count[i] === per ? parts[j] : rounded[i] / per) * 1000) / 1000; }) : null;
  const notes = [
    ...(measured < HOURS ? [`${n0(measured)} jam terukur. ${n0(HOURS - measured)} jam lain diisi rata-rata hari dan jam yang sama.`] : []),
    ...(empty ? [`${n0(empty)} baris kosong dilewati.`] : []),
    ...(trimmed ? [`${n0(trimmed)} baris di ujung berkas (ganda, atau sudah masuk tahun lain) tidak dipakai.`] : []),
  ];
  return { file: { name: fileName.replace(/\.[^.]+$/, "").slice(0, 100) || "Beban", stepMin: step, utcOffsetH: o.utcOffsetH, ...(years.size === 1 ? { calendarYear: year } : { twoYears: true as const }), hourly: rounded, ...(fine ? { fine } : {}) }, peakKw, measured, unit, notes };
}

export const totalOf = (hourly: number[]) => hourly.reduce((a, b) => a + b, 0);
/** The hours the sun carries the plant: what the building takes then decides how much leaves it. */
export function dayStats(hourly: number[]): { dayMinKw: number; dayKw: number } {
  const day = hourly.filter((_, i) => i % 24 >= 8 && i % 24 < 16);
  return { dayMinKw: Math.round(day.reduce((a, b) => Math.min(a, b), Infinity) * 10) / 10, dayKw: Math.round((totalOf(day) / day.length) * 10) / 10 };
}
/** Average kW for each hour of the day. */
export const averageDay = (hourly: number[]): number[] => Array.from({ length: 24 }, (_, h) => { let s = 0; for (let i = h; i < hourly.length; i += 24) s += hourly[i]; return (s * 24) / hourly.length; });

export interface SelfUse { loadKwh: number; usedKwh: number; exportKwh: number; /** Part of the production used on site, 0..1. */ share: number; /** Part of the load the sun covers, 0..1. */ covered: number; /** Not matched hour by hour: the real use on site is at least this. */ atLeast?: boolean }
/** Hour by hour the building uses what the sun gives, up to its own load. `generation` runs on the clock `offsetH`. */
export function selfUse(generation: number[], offsetH: number, load: LoadFile): SelfUse {
  const shift = Math.round(load.utcOffsetH - offsetH);
  let used = 0, made = 0, need = 0;
  for (let i = 0; i < HOURS; i++) {
    const g = generation[(i - shift + HOURS) % HOURS], l = load.hourly[i];
    used += Math.min(g, l); made += g; need += l;
  }
  return result(need, used, made);
}
const result = (loadKwh: number, usedKwh: number, made: number): SelfUse => ({ loadKwh, usedKwh, exportKwh: Math.max(0, made - usedKwh), share: made > 0 ? Math.min(1, usedKwh / made) : 0, covered: loadKwh > 0 ? Math.min(1, usedKwh / loadKwh) : 0 });
/** The same from an engine run that was given this load. */
export const selfUseOf = (loadKwh: number, usedKwh: number, made: number) => result(loadKwh, Math.min(usedKwh, made), made);

const cache = new Map<string, Promise<LoadFile>>();
export async function storeLoad(project: string, p: ParsedLoad): Promise<LoadChoice> {
  const text = JSON.stringify(p.file);
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const id = `load-${sha.slice(0, 32)}`;
  await putFile(project, id, new Blob([text], { type: "application/json" }));
  cache.set(`${project}/${id}`, Promise.resolve(p.file));
  return { id, name: p.file.name, stepMin: p.file.stepMin, utcOffsetH: p.file.utcOffsetH, kwh: Math.round(totalOf(p.file.hourly)), peakKw: Math.round(p.peakKw * 10) / 10, measured: p.measured, ...(p.file.twoYears ? { twoYears: true as const } : {}), ...(p.file.calendarYear ? { calendarYear: p.file.calendarYear } : {}), ...dayStats(p.file.hourly) };
}
export function readLoad(project: string, id: string): Promise<LoadFile> {
  const key = `${project}/${id}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(fileUrl(project, id), { credentials: "same-origin" }).then((r) => r.json()).then((b) => { if (b?.hourly?.length !== HOURS) throw new Error("load file missing"); return b as LoadFile; });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
