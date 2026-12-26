// Sheets as they are shown and printed outside the working set: with comments, with the superseded stamp, or
// laid over another revision.
import { PAPERS, type PaperName } from "../cad/paper";
import { table, A3 } from "../cad/frame";
import { PAPER_VIEW, Pen, wrapText, type Ent, type View } from "../cad/pen";
import { isOpen, type Numbered } from "../redline";
import { statusOf } from "./register";
import { compareSheets, markEnts, onLayer, supersededEnts } from "./marks";
import { replacedBy, type Issue } from "./model";
import { diffTables, type RowChange } from "./tableDiff";

export interface Shown { paper?: PaperName; id: string; no: string; title: string; ents: Ent[]; view: View; body: number }

export const stamped = <T extends Shown>(s: T, all: Issue[], issue: Issue): T => { const by = replacedBy(all, issue, s.id); return by ? { ...s, ents: [...s.ents, ...supersededEnts(by)] } : s; };

/** Comments that belong on a sheet of an issue: those made on it, and earlier ones still open. */
export function commentsOn(all: Issue[], issue: Issue, list: Numbered[]): Numbered[] {
  const order = new Map(all.map((i, k) => [i.id, k])), here = order.get(issue.id)!;
  return list.filter((c) => c.issue !== undefined && (c.issue === issue.id || (isOpen(c) && (order.get(c.issue) ?? Infinity) < here)));
}

/** Pins and clouds on the sheets, then the numbered list on pages of its own. */
export function withComments(sheets: Shown[], list: Numbered[]): Shown[] {
  const used = list.filter((c) => sheets.some((s) => s.id === c.sheet)), out = sheets.map((s) => ({ ...s, ents: [...s.ents, ...markEnts(used.filter((c) => c.sheet === s.id).map((c) => {
    // Comments are placed in millimetres of an A3 sheet; every paper has the same shape, so they scale with it.
    const k = PAPERS[s.paper ?? "A3"].w / PAPERS.A3.w;
    return { ...c, area: c.area.map((v) => v * k) as typeof c.area, ...(c.ink && { ink: c.ink.map((v) => v * k) }), ...(c.shape && { shape: { ...c.shape, pts: c.shape.pts.map((v) => v * k) } }) };
  }))] }));
  if (!used.length) return out;
  const no = new Map(sheets.map((s) => [s.id, s.no]));
  const rows = used.flatMap((c) => {
    const said = [c.text, ...(c.replies ?? []).map((r) => `${r.by}: ${r.text}`), ...(c.answer ? [`Jawaban: ${c.answer}`] : [])].flatMap((t) => wrapText(t, 250, 1.8));
    return said.map((t, i) => (i ? ["", "", "", "", t] : [String(c.n), no.get(c.sheet)!, statusOf(c), c.by, t]));
  });
  for (let i = 0, page = 1; i < rows.length; i += 40, page++) {
    const p = new Pen();
    p.box("BINGKAI", 20, 10, A3.w - 30, A3.h - 20);
    table(p, 24, 14, 382, { title: "Daftar komentar", widths: [0.05, 0.08, 0.1, 0.11, 0.66], head: ["No", "Lembar", "Status", "Oleh", "Komentar dan balasan"], rows: rows.slice(i, i + 40) }, 6);
    out.push({ id: `comments-${page}`, no: `KOM-${page}`, title: "Daftar komentar", ents: p.ents, view: PAPER_VIEW, body: p.ents.length });
  }
  return out;
}

/** The changed rows of a compared sheet, on a page of their own. */
export function rowsPage(no: string, rows: RowChange[]): Shown[] {
  return Array.from({ length: Math.ceil(rows.length / 40) }, (_, i) => {
    const p = new Pen();
    p.box("BINGKAI", 20, 10, A3.w - 30, A3.h - 20);
    table(p, 24, 14, 382, { title: `Baris yang berubah, ${no}`, widths: [0.18, 0.41, 0.41], head: ["Tabel", "Dulu", "Sekarang"], rows: rows.slice(i * 40, i * 40 + 40).map((r) => [r.table, r.was ?? "-", r.now ?? "-"]) }, 6);
    return { id: `rows-${i + 1}`, no, title: "Baris yang berubah", ents: p.ents, view: PAPER_VIEW, body: p.ents.length };
  });
}

/** One sheet over another: what stayed in grey, what left in dashed orange, what came in blue. */
export function overlay(was: Shown | null, now: Shown | null): { same: Ent[]; removed: Ent[]; added: Ent[]; /** On a sheet of tables: what changed, row by row. */ rows?: RowChange[] } {
  const t = was && now && was.view.scale === 1 && now.view.scale === 1 ? diffTables(was.ents.slice(0, was.body), now.ents.slice(0, now.body)) : null;
  if (t) return { same: t.same, removed: [], added: onLayer(t.added, "REV_BARU"), rows: t.rows };
  const d = compareSheets(was, now);
  return { same: d.same, removed: onLayer(d.removed, "REV_LAMA"), added: onLayer(d.added, "REV_BARU") };
}
