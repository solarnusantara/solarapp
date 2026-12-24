// Edits made while the connection was gone may be hours older than what others saved since. This finds the
// objects both sides changed, so the newer work of others is kept instead of being overwritten unseen.
import { applyOps, byId, read, same, type Doc, type Op } from "./ops";

/** `mine` puts this browser's version of the objects back. */
export interface Clash { names: string[]; mine: Op[] }

/** Lists with ids count as equal in any order. */
function alike(a: unknown, b: unknown): boolean {
  const x = byId(a), y = byId(b);
  return x && y ? x.size === y.size && [...x].every(([id, v]) => same(v, y.get(id))) : same(a, b);
}

export const withWas = (doc: Doc | null, ops: Op[]): Op[] => {
  let d: Doc = doc ?? {};
  return ops.map((op) => { const old = read(d, op.p); d = applyOps(d, [op]); return { ...op, was: old === undefined ? [] : [old] }; });
};
export const bare = (ops: Op[]): Op[] => ops.map(({ was: _w, ...op }) => op);
/** The document as it was before these edits. */
const without = (doc: Doc, ops: Op[]): Doc =>
  [...ops].reverse().reduce<Doc>((d, { p, was }) => (was ? applyOps(d, [was.length ? { p, v: was[0] } : { p, d: true }]) : d), doc);

/** The object a change belongs to. An inverter and its count only make sense together. */
const objectOf = (p: string[]) => p.slice(0, p[0] === "electricalConfig" ? 1 : 2);
const touches = (a: string[], b: string[]) => a.slice(0, Math.min(a.length, b.length)).every((k, i) => k === b[i]);

function nameOf(p: string[], ...docs: Doc[]): string {
  const o = docs.map((d) => read(d, p)).find(Boolean);
  switch (p[0]) {
    case "segments": return String(o?.name ?? "segmen").replace(/^Segment\b/, "Segmen");
    case "obstacles": return o?.label || "penghalang";
    case "walkways": return o?.label || "jalur jalan";
    case "electricalConfig": return "inverter dan kabel";
    case "site": return "lokasi";
    case "stringTests": return `hasil ukur string ${p[1]}`;
    case "earthTests": return `pembumian ${o?.name ?? ""}`.trim();
    case "actualKwh": return `produksi ${p[1]}`;
    default: return "pengaturan proyek";
  }
}

/** `mine` includes the unsent `edits`; `theirs` is what the server has now. */
export function settle(mine: Doc, theirs: Doc, edits: Op[]): { doc: Doc; left: Op[]; clash: Clash | null } {
  const base = without(mine, edits), lost: string[][] = [];
  for (const { p, was } of edits) {
    if (!was || p[0] === "savedAt" || lost.some((o) => touches(o, p))) continue;
    const now = read(theirs, p);
    // Equal to one of our own values: it was stored, only the answer went missing.
    if (alike(now, read(base, p)) || alike(now, read(mine, p)) || edits.some((e) => !e.d && same(e.p, p) && alike(now, e.v))) continue;
    lost.push(objectOf(p));
  }
  if (!lost.length) return { doc: applyOps(theirs, edits), left: edits, clash: null };
  const left = edits.filter((e) => !lost.some((o) => touches(o, e.p)));
  return {
    doc: applyOps(theirs, left), left,
    clash: {
      names: [...new Set(lost.map((p) => nameOf(p, mine, theirs)))],
      mine: lost.map((p): Op => { const v = read(mine, p); return v === undefined ? { p, d: true } : { p, v }; }),
    },
  };
}
