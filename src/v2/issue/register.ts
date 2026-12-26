// The office registers beside the drawings: comments as CSV, questions to the office (RFI) and transmittals.
import { strToU8, Zip, ZipDeflate } from "fflate";
import type { SavedLayout } from "../../engine/layoutStore";
import { toDxf } from "../cad/pen";
import { OUTCOME, type Numbered } from "../redline";
import type { FrozenSheet } from "./store";

/** A cell that starts like a formula would run in a spreadsheet. */
const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** Semicolons and a byte order mark, as Excel expects it with Indonesian settings. */
export const csv = (rows: unknown[][]) => "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";

export const statusOf = (c: Numbered) => (c.outcome ? OUTCOME[c.outcome] : c.replies?.length ? "Dijawab, terbuka" : "Terbuka");
export const overdue = (c: { due?: string; outcome?: string }, today: string) => !c.outcome && !!c.due && c.due < today;
export const commentsCsv = (list: Numbered[], sheetNo: (id: string) => string) => csv([
  ["Nomor", "Lembar", "Revisi", "Status", "Komentar", "Ditulis oleh", "Waktu", "Ditugaskan ke", "Batas", "Balasan", "Jawaban", "Ditutup oleh"],
  ...list.map((c) => [c.n, sheetNo(c.sheet), c.rev || "Draf", statusOf(c), c.text, c.by, c.at, c.assignee, c.due, (c.replies ?? []).map((r) => `${r.by}: ${r.text}`).join(" | "), c.answer, c.answeredBy]),
]);

export interface Rfi {
  no: number; subject: string; question: string; sheet: string; to: string; due: string; impact: string; by: string; at: string;
  answer?: string; answeredBy?: string; answeredAt?: string; closedBy?: string; closedAt?: string;
}
export const rfiNo = (n: number) => `RFI-${String(n).padStart(3, "0")}`;
export type RfiStatus = "open" | "answered" | "closed";
export const rfiStatus = (r: Rfi): RfiStatus => (r.closedAt ? "closed" : r.answeredAt ? "answered" : "open");
export const RFI_STATUS: Record<RfiStatus, string> = { open: "Menunggu jawaban", answered: "Sudah dijawab", closed: "Ditutup" };
/** Who has to act next. */
export const rfiBall = (r: Rfi) => (r.closedAt ? "" : r.answeredAt ? r.by : r.to);
const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
export const rfisOf = (l: SavedLayout | null): Array<Rfi & { id: string }> =>
  Object.entries(obj((l as any)?.rfis)).flatMap(([id, r]) => (r && Number.isInteger(r.no) && typeof r.question === "string" ? [{ ...r, id }] : [])).sort((a, b) => a.no - b.no);
export const nextRfi = (all: Array<{ no: number }>) => all.reduce((m, r) => Math.max(m, r.no), 0) + 1;
export const rfiCsv = (list: Rfi[], sheetNo: (id: string) => string) => csv([
  ["Nomor", "Perihal", "Pertanyaan", "Lembar", "Ditujukan ke", "Batas jawab", "Dampak biaya atau jadwal", "Status", "Ditanya oleh", "Tanggal", "Jawaban", "Dijawab oleh", "Tanggal jawab", "Ditutup oleh", "Tanggal tutup"],
  ...list.map((r) => [rfiNo(r.no), r.subject, r.question, r.sheet && sheetNo(r.sheet), r.to, r.due, r.impact, RFI_STATUS[rfiStatus(r)], r.by, r.at, r.answer, r.answeredBy, r.answeredAt, r.closedBy, r.closedAt]),
]);

export interface Transmittal { no: number; to: string; attn: string; purpose: string; note: string; by: string; at: string; issue: string; code: string; sheets: Array<{ id: string; no: string; title: string; rev: string }> }
export const trNo = (n: number) => `TR-${String(n).padStart(3, "0")}`;
export const transmittalsOf = (l: SavedLayout | null): Array<Transmittal & { id: string }> =>
  Object.entries(obj((l as any)?.transmittals)).flatMap(([id, t]) => (t && Number.isInteger(t.no) && Array.isArray(t.sheets) ? [{ ...t, id }] : [])).sort((a, b) => a.no - b.no);

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
/** The cover list and the issued sheets as DXF, one file at a time so the page stays usable. */
export async function transmittalZip(t: Transmittal, sheets: Array<FrozenSheet & { id: string; rev: string }>, project: string): Promise<Blob> {
  const parts: BlobPart[] = [];
  let failed: Error | null = null;
  const zip = new Zip((e, chunk) => { if (e) failed = e; else parts.push(chunk as unknown as BlobPart); });
  const add = (name: string, text: string) => { const f = new ZipDeflate(name, { level: 6 }); zip.add(f); f.push(strToU8(text), true); };
  const files = t.sheets.map((s) => ({ ...s, file: `${safeName(`${s.no} rev ${s.rev}`)}.dxf` }));
  add("manifest.json", JSON.stringify({ transmittal: trNo(t.no), project, to: t.to, attn: t.attn, purpose: t.purpose, note: t.note, by: t.by, at: t.at, revision: t.code, sheets: files }, null, 2));
  add("daftar.csv", csv([["Nomor gambar", "Judul", "Revisi", "Berkas"], ...files.map((f) => [f.no, f.title, f.rev, f.file])]));
  for (const f of files) {
    const s = sheets.find((x) => x.id === f.id);
    if (!s) throw new Error(`Lembar ${f.no} tidak terbaca.`);
    add(f.file, toDxf(s.ents, s.view));
    await new Promise((r) => setTimeout(r, 0));
  }
  zip.end();
  if (failed) throw failed;
  return new Blob(parts, { type: "application/zip" });
}
