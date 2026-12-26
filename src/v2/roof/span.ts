// A racking maker's span table, imported as CSV: for a wind speed and roof zone, how far apart the supports may stand.
import type { SavedLayout } from "../../engine/layoutStore";
import { ZONE_LABEL, type Zone } from "./ballast";

export interface SpanRow { windMs: number; zone: Zone; spanM: number }
export interface SpanTable { name: string; rows: SpanRow[]; /** Headers of the file as read, and those left aside. */ used?: string[]; ignored?: string[] }
export const spanTableOf = (l: SavedLayout | null | undefined): SpanTable | null => {
  const t = (l?.settings as any)?.spanTable;
  return t && typeof t.name === "string" && Array.isArray(t.rows) && t.rows.every((r: any) => r && r.windMs > 0 && r.spanM > 0 && r.zone in ZONE_LABEL) ? t : null;
};

const ZONES: Record<string, Zone> = { corner: "corner", sudut: "corner", edge: "edge", tepi: "edge", interior: "interior", tengah: "interior" };
const cells = (line: string, sep: string) => line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
export function parseSpanCsv(text: string, name: string): { table: SpanTable } | { error: string } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = lines[0]?.includes(";") ? ";" : ",", head = cells(lines[0] ?? "", sep).map((h) => h.toLowerCase());
  const at = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const wind = at("kecepatan angin (m/s)", "kecepatan angin", "wind_ms", "angin_ms"), zone = at("zona atap", "zona", "zone"), span = at("jarak antar dudukan (m)", "jarak antar dudukan", "span_m", "bentang_m");
  if (wind < 0 || zone < 0 || span < 0) return { error: "Kolomnya tidak dikenali. Unduh contoh tabel, isi, lalu impor lagi." };
  const rows: SpanRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = cells(lines[i], sep), n = (k: number) => Number(sep === ";" ? c[k]?.replace(",", ".") : c[k]), z = ZONES[c[zone]?.toLowerCase()];
    if (!(n(wind) > 0) || !(n(span) > 0) || !z) return { error: `Baris ${i + 1} tidak terbaca: isi angka angin, zona (sudut, tepi atau tengah) dan angka bentang.` };
    rows.push({ windMs: n(wind), zone: z, spanM: n(span) });
  }
  const titles = cells(lines[0], sep), read = [wind, zone, span];
  return rows.length ? { table: { name, rows, used: read.map((k) => titles[k]), ignored: titles.filter((t, k) => t && !read.includes(k)) } } : { error: "Tabelnya kosong." };
}

/** An example to fill in. The rows show the shape only: the maker's numbers replace every one. */
export const SPAN_EXAMPLE = "Kecepatan angin (m/s);Zona atap;Jarak antar dudukan (m)\r\n;tengah;\r\n;tepi;\r\n;sudut;\r\n";

/** The spans for the project wind: the table's next speed at or above it. Never read past the table. */
export function spansFor(t: SpanTable, windMs: number): { windMs: number; spans: Partial<Record<Zone, number>> } | null {
  const speed = Math.min(...t.rows.filter((r) => r.windMs >= windMs - 1e-9).map((r) => r.windMs));
  if (!Number.isFinite(speed)) return null;
  const spans: Partial<Record<Zone, number>> = {};
  for (const r of t.rows) if (r.windMs === speed) spans[r.zone] = Math.min(r.spanM, spans[r.zone] ?? Infinity);
  return { windMs: speed, spans };
}

/** Keeps the table with the project and fills the support spacings from it. */
export function applySpanTable<T extends Record<string, any>>(doc: T, t: SpanTable): { doc: T; note: string } {
  const set = doc.settings ?? {}, wind = set.mounting?.windMs, keep = { ...doc, settings: { ...set, spanTable: t } };
  if (!(wind > 0)) return { doc: keep, note: "Tabel tersimpan. Isi kecepatan angin, lalu pakai tabel lagi." };
  const got = spansFor(t, wind);
  if (!got || got.spans.interior === undefined) return { doc: keep, note: got ? "Tabel tidak punya baris zona tengah untuk angin ini." : `Tabel tidak sampai ${wind} m/s. Jarak dudukan tidak diubah.` };
  const { interior, edge, corner } = got.spans;
  const m = (v: number | undefined) => (v === undefined ? "tidak ada di tabel" : `${String(v).replace(".", ",")} m`);
  const said = [
    `Dari ${t.name}, baris angin ${got.windMs} m/s: tengah ${m(interior)}, tepi ${m(edge)}, sudut ${m(corner)}.`,
    t.used ? `Kolom yang dibaca: ${t.used.join(", ")}.${t.ignored?.length ? ` Tidak dibaca: ${t.ignored.join(", ")}.` : ""}` : "",
    (edge !== undefined || corner !== undefined) && !(set.roofZones?.edgeM > 0) ? "Jarak tepi dan sudut baru berlaku setelah lebar zona tepi diisi." : "",
  ].filter(Boolean).join(" ");
  return {
    doc: { ...keep, settings: { ...keep.settings, mounting: { ...set.mounting, supportSpacingM: interior }, roofZones: { ...set.roofZones, edgeSpacingM: edge ?? null, cornerSpacingM: corner ?? null, spacingSource: `${t.name}, angin ${got.windMs} m/s` } } },
    note: said,
  };
}
/** The line the mounting sheet prints, only while the spacings still come from the table. */
export function spanNote(l: SavedLayout | null): string | null {
  const t = spanTableOf(l), set = (l?.settings ?? {}) as any, from = String(set.roofZones?.spacingSource ?? "");
  if (!t || !from.startsWith(t.name)) return null;
  // A spacing changed by hand or by a fix is no longer the table's.
  const got = set.mounting?.windMs > 0 ? spansFor(t, set.mounting.windMs) : null;
  const same = (has: number | null | undefined, asks: number | undefined) => asks === undefined || (has ?? null) === asks;
  return got && same(set.mounting.supportSpacingM, got.spans.interior) && same(set.roofZones.edgeSpacingM, got.spans.edge) && same(set.roofZones.cornerSpacingM, got.spans.corner) ? `Jarak dudukan dari tabel bentang ${from}.` : null;
}
