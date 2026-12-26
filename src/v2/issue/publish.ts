// Issuing: draw the sheets as they will read, freeze the ones that change, then put the record in the document.
// Kept free of React so the whole cycle can be tested with a pretend server.
import type { SavedLayout } from "../../engine/layoutStore";
import type { Frozen } from "../asBuilt";
import { frame } from "../cad/frame";
import { kopOf } from "../cad/kop";
import { Pen, wrapText } from "../cad/pen";
import type { CadSheet, DrawingSet } from "../cad/set";
import { reportMeta } from "../report";
import { changedBoxes, compareSheets } from "./marks";
import { cloudsOf, dayOf, historyOf, issuesOf, lastOf, ISSUE_STATUS, type Cloud, type Issue } from "./model";
import { packSheets, pendingIssue, planIssue, uploadIssue, type Draft, type Reader } from "./store";

export interface Appendix { title: string; rows: Array<{ subject: string; detail: string; reason: string }> }
export interface Publish {
  layout: SavedLayout; draw: (layout: SavedLayout) => DrawingSet | null; draft: Draft; frozen: Frozen; read: Reader;
  put: (file: string, body: Blob) => Promise<void>;
  /** Cloud what differs from the previous issue on every sheet that changed. */ clouds: boolean;
  /** For the as-built list of changes. */ appendix?: Appendix & { project: string; client: string; capacity: string; owner?: string };
  at?: string; id?: string;
}

/** The clouds that would mark what differs from the last issue of each sheet. */
export async function proposedClouds(sheets: CadSheet[], all: Issue[], read: Reader, by: string, at: string): Promise<Array<Cloud>> {
  const on = all.at(-1)?.id, out: Cloud[] = [];
  if (!on) return out;
  for (const s of sheets) {
    const last = lastOf(all, s.id);
    if (!last || s.id === "cover") continue;
    const was = await read.sheet(last.issue, s.id);
    if (!was) continue;
    const d = compareSheets(was, s);
    for (const box of changedBoxes([...d.removed, ...d.added])) out.push({ sheet: s.id, box, on, by, at });
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}

export async function publish(o: Publish): Promise<Issue> {
  const all = issuesOf(o.layout), at = o.at ?? new Date().toISOString(), id = o.id ?? crypto.randomUUID();
  if (all.some((i) => i.code === o.draft.code)) throw new Error(`Revisi ${o.draft.code} sudah ada. Pakai kode lain.`);
  const now = o.draw(o.layout);
  if (!now) throw new Error("Belum ada gambar untuk diterbitkan.");
  const plan = planIssue(now.sheets, all, o.draft.status);
  if (!plan.changed.length && !o.appendix) throw new Error(`Tidak ada yang berubah sejak revisi ${all.at(-1)!.code}.`);
  const have = cloudsOf(o.layout), on = all.at(-1)?.id;
  const added = !o.clouds ? [] : (await proposedClouds(plan.changed, all, o.read, o.draft.by, at)).filter((c) => !have.some((h) => h.sheet === c.sheet && h.on === on));
  const revClouds = { ...(o.layout as any).revClouds, ...Object.fromEntries(added.map((c) => [crypto.randomUUID(), c])) };
  const withIssue = (issue: Issue) => ({ ...o.layout, revClouds, issues: { ...(o.layout as any).issues, [id]: issue } }) as SavedLayout;

  let issue = pendingIssue(id, o.draft, now.sheets, plan, at);
  const drawn = o.draw(withIssue(issue))!, keep = new Set(plan.changed.map((s) => s.id));
  const sheets = drawn.sheets.filter((s) => keep.has(s.id));
  if (o.appendix) {
    const extra = appendixSheets(o.appendix, o.layout, issue, drawn.sheets.length);
    sheets.push(...extra);
    issue = { ...issue, sheets: [...issue.sheets, ...extra.map((s) => ({ id: s.id, no: s.no, title: s.title, rev: issue.code, sig: s.sig!, file: "pending", changed: true }))] };
  }
  issue = await uploadIssue(issue, await packSheets(sheets, o.frozen), o.put);
  return issue;
}
/** The patch that records a finished issue, merged into whatever the document holds by then. */
export const withPublished = (doc: any, issue: Issue, clouds: Record<string, unknown> | undefined) => {
  const { id, ...record } = issue;
  return { ...doc, issues: { ...doc.issues, [id]: record }, ...(clouds && { revClouds: { ...doc.revClouds, ...clouds } }) };
};

/** The list of what was changed on site, with its reasons, as drawing sheets. */
export function appendixSheets(a: NonNullable<Publish["appendix"]>, layout: SavedLayout, issue: Issue, count: number): CadSheet[] {
  const cols = [28, 70, 210, 388], pages: Pen[] = [];
  let p!: Pen, y = 0;
  const page = () => {
    p = new Pen(); pages.push(p);
    p.text(24, 18, a.title.toUpperCase(), { h: 3.2, b: true });
    ["Bagian", "Perubahan terpasang", "Alasan"].forEach((t, i) => p.text(cols[i] - 4, 25, t, { h: 2, b: true }));
    p.line("KOP", [24, 27], [406, 27]); y = 32;
  };
  page();
  if (!a.rows.length) p.text(24, y, "Terpasang sesuai desain, tanpa perubahan.", { h: 2 });
  for (const r of a.rows) {
    const parts = [wrapText(r.subject, cols[1] - cols[0] - 3, 1.8), wrapText(r.detail, cols[2] - cols[1] - 3, 1.8), wrapText(r.reason, cols[3] - cols[2] - 3, 1.8)];
    const h = Math.max(...parts.map((l) => l.length)) * 3 + 2;
    if (y + h > 232 && y > 32) page();
    parts.forEach((l, i) => l.forEach((t, k) => p.text(cols[i] - 4, y + k * 3, t, { h: 1.8, b: !i, w: cols[i + 1] - cols[i] - 2 })));
    y += h; p.line("KOP_TIPIS", [24, y - 2.5], [406, y - 2.5]);
  }
  const meta = reportMeta(layout), history = [...historyOf(issuesOf(layout), "asbuilt"), [issue.code, dayOf(issue.at), issue.reason, issue.by] as [string, string, string, string]];
  return pages.map((q, i) => {
    const body = q.ents.length, no = pages.length > 1 ? `AB-001-${i + 1}` : "AB-001", sig = `ab.${issue.code}.${i}`;
    frame(q, { project: a.project, address: "", client: a.client, title: a.title, type: ISSUE_STATUS[issue.status], no, sheet: count + i + 1, sheets: count + pages.length, scale: "Tanpa", capacity: a.capacity, meta: { ...meta, rev: issue.code, status: ISSUE_STATUS[issue.status] as typeof meta.status }, date: dayOf(issue.at), owner: a.owner, history, kop: kopOf(layout) });
    return { id: i ? `asbuilt-${i + 1}` : "asbuilt", no, title: a.title, ents: q.ents, view: q.view, scale: null, body, sig, missing: [] };
  });
}
