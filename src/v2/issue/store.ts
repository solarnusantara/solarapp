// The frozen sheets of an issue: gzipped, packed into JSON files under the server's limit of 4 MB, written
// once under a fresh id. An unchanged sheet keeps pointing at the file that already holds it.
import type { PaperName } from "../cad/paper";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import type { Frozen } from "../asBuilt";
import type { Dim, Ent, View } from "../cad/pen";
import type { CadSheet } from "../cad/set";
import { sigOf, lastOf, nextCode, type Issue, type IssueStatus, type Override } from "./model";

export interface FrozenSheet { paper?: PaperName; no: string; title: string; ents: Ent[]; body: number; view: View; scale: number | null }
interface Pack { v: 1; s: Record<string, string>; f?: string }
/** The server takes 4 MB a file and 150 files a project, photos included. */
export const PACK_MAX = 3_200_000;

const pause = () => new Promise<void>((r) => setTimeout(r, 0));
/** Lets the page draw and answer clicks between sheets. */
function breather() {
  let since = performance.now();
  return async () => { if (performance.now() - since > 40) { await pause(); since = performance.now(); } };
}
const squash = (v: unknown) => btoa(strFromU8(gzipSync(strToU8(JSON.stringify(v)), { level: 4 }), true));
const unsquash = <T>(s: string): T => JSON.parse(strFromU8(gunzipSync(strToU8(atob(s), true)))) as T;

/**
 * The shapes as short rows: positions in thousandths of a millimetre, each counted from the one before. A plant has half a
 * million of them; written out as objects they take five times as long to pack and to open.
 */
type Row = Array<string | number | null | object>;
export function encode(ents: Ent[]): Row[] {
  let px = 0, py = 0;
  const dx = (x: number) => { const v = Math.round(x * 1000), d = v - px; px = v; return d; }, dy = (y: number) => { const v = Math.round(y * 1000), d = v - py; py = v; return d; };
  const out: Row[] = [];
  let own = "", pane: number | undefined;
  for (const e of ents) {
    if (e.v !== pane) { pane = e.v; out.push(["v", pane ?? null]); }
    // What only the CAD file needs stands in a row before the shape: the drafter's own layer, and what a dimension measures.
    const as = e.as ? `${e.as.aci}|${e.as.name}` : "";
    if (as !== own) { own = as; out.push(e.as ? ["s", e.as.name, e.as.aci] : ["s"]); }
    if (e.k === "text" && e.dim) out.push(["d", ...[e.dim.a, e.dim.b, e.dim.at].flatMap((p) => [Math.round(p.x * 1000), Math.round(p.y * 1000)]), e.dim.turn, e.dim.mm, e.dim.dp ?? null, e.dim.per ?? null, e.dim.moved ? 1 : 0]);
    // Line widths, arcs and masks of the free drawing.
    const extra = { aci: e.aci, w: e.k === "image" ? undefined : e.w, wide: e.wide, raw: e.k === "line" ? e.raw : undefined, wipe: e.k === "area" ? e.wipe : undefined, cad: e.cad };
    if (Object.values(extra).some((v) => v !== undefined)) out.push(["x", extra]);
    out.push(shape(e));
  }
  return out;
  function shape(e: Ent): Row {
    if (e.k === "text") return ["t", e.l, dx(e.x), dy(e.y), e.h, e.t, e.a ?? null, e.rot ?? null, e.b ? 1 : 0, e.clear ? 1 : 0];
    if (e.k === "circle") return ["c", e.l, dx(e.x), dy(e.y), e.r, e.fill ?? null];
    if (e.k === "image") return ["i", e.l, dx(e.x), dy(e.y), e.w, e.h, e.data, e.name ?? null, e.rings ?? null];
    const row: Row = e.k === "line" ? ["l", e.l, (e.close ? 1 : 0) + (e.part ? 2 : 0), e.fill ?? null] : ["a", e.l, e.fill];
    if (e.k === "line") for (const p of e.pts) row.push(dx(p.x), dy(p.y));
    else for (const ring of e.rings) { row.push(ring.length); for (const p of ring) row.push(dx(p.x), dy(p.y)); }
    return row;
  }
}
export function decode(rows: any[][]): Ent[] {
  let px = 0, py = 0;
  const pt = (a: number, b: number) => ({ x: (px += a) / 1000, y: (py += b) / 1000 });
  let own: Ent["as"], dim: Dim | undefined, extra: object | undefined, pane: number | undefined;
  const out: Ent[] = [];
  for (const r of rows) {
    if (r[0] === "s") { own = r.length > 1 ? { name: r[1], aci: r[2] } : undefined; continue; }
    if (r[0] === "d") { const at = (i: number) => ({ x: r[i] / 1000, y: r[i + 1] / 1000 }); dim = { a: at(1), b: at(3), at: at(5), turn: r[7], mm: r[8], ...(r[9] != null && { dp: r[9] }), ...(r[10] != null && { per: r[10] }), ...(r[11] && { moved: true as const }) }; continue; }
    if (r[0] === "v") { pane = r[1] ?? undefined; continue; }
    if (r[0] === "x") { extra = r[1]; continue; }
    out.push({ ...shape(r), ...(dim && { dim }), ...(own && { as: own }), ...(pane !== undefined && { v: pane }), ...extra } as Ent); dim = undefined; extra = undefined;
  }
  return out;
  function shape(r: any[]): Ent {
    const [k, l] = r;
    if (k === "t") { const p = pt(r[2], r[3]); return { k: "text", l, ...p, h: r[4], t: r[5], ...(r[6] && { a: r[6] }), ...(r[7] !== null && { rot: r[7] }), ...(r[8] && { b: true }), ...(r[9] && { clear: true }) }; }
    if (k === "i") { const p = pt(r[2], r[3]); return { k: "image", l, ...p, w: r[4], h: r[5], data: r[6], ...(r[7] && { name: r[7] }), ...(r[8] && { rings: r[8] }) }; }
    if (k === "c") { const p = pt(r[2], r[3]); return { k: "circle", l, ...p, r: r[4], ...(r[5] && { fill: r[5] }) }; }
    if (k === "l") { const pts = []; for (let i = 4; i < r.length; i += 2) pts.push(pt(r[i], r[i + 1])); return { k: "line", l, pts, ...(r[2] & 1 && { close: true }), ...(r[2] & 2 && { part: true as const }), ...(r[3] && { fill: r[3] }) }; }
    const rings = [];
    for (let i = 3; i < r.length; ) { const n = r[i++], ring = []; for (let j = 0; j < n; j++, i += 2) ring.push(pt(r[i], r[i + 1])); rings.push(ring); }
    return { k: "area", l, fill: r[2], rings };
  }
}
const open_ = (z: string): FrozenSheet => { const s = unsquash<Omit<FrozenSheet, "ents"> & { ents: any[][] }>(z); return { ...s, ents: decode(s.ents) }; };

export async function packSheets(sheets: CadSheet[], frozen?: Frozen): Promise<Array<{ json: string; ids: string[] }>> {
  const out: Array<{ json: string; ids: string[] }> = [], rest = breather();
  let pack: Pack = { v: 1, s: {}, ...(frozen && { f: squash(frozen) }) }, size = pack.f?.length ?? 0;
  const close = () => { out.push({ json: JSON.stringify(pack), ids: Object.keys(pack.s) }); pack = { v: 1, s: {} }; size = 0; };
  for (const s of sheets) {
    const z = squash({ no: s.no, title: s.title, ents: encode(s.ents), body: s.body, view: s.view, scale: s.scale, paper: s.paper });
    if (z.length > PACK_MAX) throw new Error(`Lembar ${s.no} terlalu besar untuk disimpan.`);
    if (size + z.length > PACK_MAX && Object.keys(pack.s).length) close();
    pack.s[s.id] = z; size += z.length + s.id.length + 8;
    await rest();
  }
  if (Object.keys(pack.s).length || pack.f) close();
  return out;
}

export interface Draft { status: IssueStatus; code: string; by: string; reason: string; override?: Override }
export interface IssuePlan { changed: CadSheet[]; kept: Map<string, { rev: string; file: string; sig: string }> }
export const sheetSig = (s: CadSheet) => s.sig ?? sigOf(s.ents.slice(0, s.body));

/** Which sheets get the new revision: those drawn differently, or issued for another purpose than last time. */
export function planIssue(sheets: CadSheet[], all: Issue[], status: IssueStatus): IssuePlan {
  const changed: CadSheet[] = [], kept: IssuePlan["kept"] = new Map();
  for (const s of sheets) {
    const last = lastOf(all, s.id), sig = sheetSig(s);
    if (last && last.entry.sig === sig && last.issue.status === status) kept.set(s.id, { rev: last.entry.rev, file: last.entry.file, sig }); else changed.push(s);
  }
  // The list of drawings names every revision, so it follows whenever another sheet moves on.
  const cover = sheets.find((s) => s.id === "cover");
  if (cover && changed.length && kept.delete("cover")) changed.unshift(cover);
  return { changed, kept };
}

/** The record as it will read, before the files exist; the title blocks are drawn from it. */
export function pendingIssue(id: string, draft: Draft, sheets: CadSheet[], plan: IssuePlan, at: string): Issue {
  return { id, code: draft.code, status: draft.status, at, by: draft.by, reason: draft.reason, ...(draft.override && { override: draft.override }),
    sheets: sheets.map((s) => { const k = plan.kept.get(s.id); return { id: s.id, no: s.no, title: s.title, rev: k?.rev ?? draft.code, sig: k?.sig ?? sheetSig(s), file: k?.file ?? "pending", changed: !k }; }) };
}
export const codeFor = (all: Issue[], status: IssueStatus, typed: string) => typed.trim().toUpperCase().slice(0, 4) || nextCode(all, status);

export const newFileId = () => `load-rev-${crypto.randomUUID()}`;

/** Sends the packs, then fills in where each new sheet ended up. */
export async function uploadIssue(issue: Issue, packs: Array<{ json: string; ids: string[] }>, put: (id: string, body: Blob) => Promise<void>): Promise<Issue> {
  const where = new Map<string, string>();
  for (const p of packs) {
    const file = newFileId();
    await put(file, new Blob([p.json], { type: "application/json" }));
    for (const id of p.ids) where.set(id, file);
  }
  return { ...issue, sheets: issue.sheets.map((s) => (s.file === "pending" ? { ...s, file: where.get(s.id)! } : s)) };
}

export type Fetch = (file: string) => Promise<string>;
/** Files never change, so what was read once is kept. */
export function reader(get: Fetch) {
  const files = new Map<string, Promise<Pack>>();
  const pack = (id: string) => files.get(id) ?? files.set(id, get(id).then((t) => JSON.parse(t) as Pack).catch((e) => { files.delete(id); throw e; })).get(id)!;
  return {
    async sheet(issue: Issue, id: string): Promise<FrozenSheet | null> {
      const at = issue.sheets.find((s) => s.id === id);
      const z = at && (await pack(at.file)).s[id];
      return z ? open_(z) : null;
    },
    /** The design summary stored with an issue, for the list of changes in words. */
    async frozen(issue: Issue): Promise<Frozen | null> {
      // It sits in the first file written for that issue.
      for (const id of new Set(issue.sheets.filter((s) => s.changed).map((s) => s.file))) { const f = (await pack(id)).f; if (f) return unsquash<Frozen>(f); }
      return null;
    },
    async all(issue: Issue): Promise<Array<FrozenSheet & { id: string; rev: string }>> {
      const rest = breather(), out: Array<FrozenSheet & { id: string; rev: string }> = [];
      for (const s of issue.sheets) { const f = await this.sheet(issue, s.id); if (!f) throw new Error(`Lembar ${s.no} revisi ${s.rev} tidak terbaca.`); out.push({ ...f, id: s.id, rev: s.rev }); await rest(); }
      return out;
    },
  };
}
export type Reader = ReturnType<typeof reader>;
