// Issued revisions of the drawings. The record lives in the shared layout document; the frozen sheets
// themselves are project files that are written once (see store.ts). Nothing here is ever edited after issue.
import type { SavedLayout } from "../../engine/layoutStore";
import type { Ent } from "../cad/pen";

export const ISSUE_STATUS = { review: "Untuk ditinjau", approval: "Untuk persetujuan", construction: "Untuk konstruksi", asbuilt: "As-built" } as const;
export type IssueStatus = keyof typeof ISSUE_STATUS;
/** `rev` is the letter or number this sheet carries in the issue; an unchanged sheet keeps the earlier one and its file. */
export interface SheetRev { id: string; no: string; title: string; rev: string; sig: string; file: string; changed: boolean }
export interface Override { by: string; at: string; reason: string; blockers: string[] }
export interface Issue { id: string; code: string; status: IssueStatus; at: string; by: string; reason: string; sheets: SheetRev[]; override?: Override }
export interface Cloud { sheet: string; box: [number, number, number, number]; /** The issue the change is measured against. */ on: string; by: string; at: string }
export type HistoryRow = [rev: string, date: string, reason: string, by: string];

const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

/** Oldest first. The stored value is shared, so only complete records are used. */
export function issuesOf(layout: SavedLayout | null | undefined): Issue[] {
  return Object.entries(obj((layout as any)?.issues)).flatMap(([id, v]): Issue[] => {
    if (!v || !(v.status in ISSUE_STATUS) || !str(v.code) || !Array.isArray(v.sheets)) return [];
    const sheets = v.sheets.filter((s: any) => s && str(s.id) && str(s.file) && str(s.rev));
    return sheets.length ? [{ ...v, id, code: str(v.code, 8), at: str(v.at, 40), by: str(v.by, 120), reason: str(v.reason, 500), sheets }] : [];
  }).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

export function cloudsOf(layout: SavedLayout | null | undefined): Array<Cloud & { id: string }> {
  return Object.entries(obj((layout as any)?.revClouds)).flatMap(([id, c]) =>
    c && str(c.sheet) && str(c.on) && Array.isArray(c.box) && c.box.length === 4 && c.box.every((n: unknown) => Number.isFinite(n)) ? [{ ...(c as Cloud), id }] : []);
}

/** Letters while the drawings are being reviewed, numbers from the first issue for construction. */
export function nextCode(all: Issue[], status: IssueStatus): string {
  const used = all.map((i) => i.code);
  if (status === "review" || status === "approval") {
    const last = used.filter((c) => /^[A-Z]$/.test(c)).sort().at(-1);
    return last ? String.fromCharCode(Math.min(90, last.charCodeAt(0) + 1)) : "A";
  }
  const nums = used.filter((c) => /^\d+$/.test(c)).map(Number);
  return String(nums.length ? Math.max(...nums) + 1 : 0);
}

export const dayOf = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }); };

/** The last time a sheet was issued, and the issue that carried it. */
export function lastOf(all: Issue[], sheet: string): { issue: Issue; entry: SheetRev } | null {
  for (let i = all.length - 1; i >= 0; i--) { const entry = all[i].sheets.find((s) => s.id === sheet); if (entry) return { issue: all[i], entry }; }
  return null;
}
/** The revision that replaced this sheet of this issue, if any. */
export function replacedBy(all: Issue[], issue: Issue, sheet: string): string | null {
  const mine = issue.sheets.find((s) => s.id === sheet), from = all.findIndex((i) => i.id === issue.id);
  if (!mine || from < 0) return null;
  return all.slice(from + 1).map((i) => i.sheets.find((s) => s.id === sheet)).find((s) => s && s.rev !== mine.rev)?.rev ?? null;
}
/** "berlaku", "sebagian" (some sheets have a newer revision) or "digantikan". */
export function standing(all: Issue[], issue: Issue): "berlaku" | "sebagian" | "digantikan" {
  const n = issue.sheets.filter((s) => replacedBy(all, issue, s.id)).length;
  return !n ? "berlaku" : n === issue.sheets.length ? "digantikan" : "sebagian";
}

export const historyOf = (all: Issue[], sheet: string): HistoryRow[] =>
  all.flatMap((i): HistoryRow[] => { const s = i.sheets.find((x) => x.id === sheet); return s?.changed ? [[s.rev, dayOf(i.at), i.reason, i.by]] : []; });

const r2 = (v: number) => Math.round(v * 100);
/** A short fingerprint of what is drawn. Positions to a hundredth of a millimetre, so rounding noise is no change. */
export function sigOf(ents: Ent[]): string {
  let a = 2166136261, b = 5381, n = 0;
  const num = (v: number) => { a = Math.imul(a ^ v, 16777619); b = (Math.imul(b, 33) + v) | 0; n++; };
  const text = (t: string) => { for (let i = 0; i < t.length; i++) num(t.charCodeAt(i)); num(-1); };
  // Layer names are few, so each is hashed once.
  const layers = new Map<string, number>();
  for (const e of ents) {
    let layer = layers.get(e.l);
    if (layer === undefined) { let h = 0; for (let i = 0; i < e.l.length; i++) h = (Math.imul(h, 31) + e.l.charCodeAt(i)) | 0; layers.set(e.l, (layer = h)); }
    num(layer); num(e.k.charCodeAt(0));
    if (e.k === "text") { num(r2(e.x)); num(r2(e.y)); num(r2(e.h)); text(e.t); }
    else if (e.k === "circle") { num(r2(e.x)); num(r2(e.y)); num(r2(e.r)); }
    else if (e.k === "image") { num(r2(e.x)); num(r2(e.y)); num(r2(e.w)); num(r2(e.h)); text(e.data); }
    else for (const p of e.k === "line" ? e.pts : e.rings.flat()) { num(r2(p.x)); num(r2(p.y)); }
    if (e.k !== "text" && e.k !== "image" && e.fill) text(e.fill);
  }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}.${n.toString(36)}`;
}

/** What the title block of a sheet in the working set says once drawings have been issued. */
export interface SheetState { rev: string; status: string; date: string; history: HistoryRow[]; /** Changed since it was last issued, or never issued. */ changed: boolean; /** Clouds that belong on it. */ clouds: Array<{ box: Cloud["box"]; label: string }> }
export function bookOf(layout: SavedLayout | null | undefined, today: string) {
  const all = issuesOf(layout);
  if (!all.length) return null;
  const clouds = cloudsOf(layout), latest = all[all.length - 1];
  return (sheet: string, sig: string): SheetState => {
    const last = lastOf(all, sheet), history = historyOf(all, sheet);
    const mine = (on: string | undefined, label: string) => clouds.filter((c) => c.sheet === sheet && c.on === on).map((c) => ({ box: c.box, label }));
    if (!last) return { rev: "-", status: "Draf", date: today, history, changed: true, clouds: [] };
    if (last.entry.sig !== sig) return { rev: last.entry.rev, status: "Draf, berubah", date: today, history, changed: true, clouds: mine(latest.id, nextCode(all, last.issue.status)) };
    const at = all.findIndex((i) => i.sheets.some((s) => s.id === sheet && s.changed && s.rev === last.entry.rev));
    return { rev: last.entry.rev, status: ISSUE_STATUS[last.issue.status], date: dayOf(last.issue.at), history, changed: false, clouds: mine(all[at - 1]?.id, last.entry.rev) };
  };
}
