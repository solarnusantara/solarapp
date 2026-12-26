// The free drawing on its way to a sheet, with each shape told what it is, so a CAD file can keep it as one thing:
// an arc, a leader, a paragraph, a symbol. The tags hold nothing that a later move or resize of the shapes would
// make untrue; where a thing lies is read from the shapes themselves.
import { drawn, emit, prims, type Prim } from "../draw/emit";
import { blockOf } from "../draw/items";
import type { Obj, Pt, World } from "../draw/model";
import type { CadTag, Ent, Pen } from "./pen";

/** Points of shapes in the order they were made, the same way for definitions and for what is on paper. */
export const pointsIn = (list: Array<Ent | Prim>): Pt[] => list.flatMap((e): Pt[] => (e.k === "line" || e.k === "path" ? e.pts : e.k === "area" ? e.rings[0] : e.k === "circle" ? ["c" in e ? e.c : { x: e.x, y: e.y }] : []));

function insert(o: Extract<Obj, { t: "insert" }>, w: World, u: number, ents: Ent[]) {
  const block = blockOf(w, o.block);
  if (!block) return;
  // What the symbol is made of, in its own millimetres.
  const inner = block.objects.flatMap((x) => prims(x, w, u, 1).map((p) => ({ p, arc: x.t === "arc" ? x.id || "a" : undefined })));
  const own = pointsIn(inner.map((i) => i.p)), j = own.findIndex((q) => Math.hypot(q.x - own[0].x, q.y - own[0].y) > 1e-6);
  if (j < 0) return;
  const tag = (more: Partial<Extract<CadTag, { t: "insert" }>>): CadTag => ({ t: "insert", id: o.id, block: o.block, name: block.name, ...(o.flip && { flip: true }), at: [0, j], local: [own[0], own[j]], ...more });
  let at = 0, arcs = 0;
  inner.forEach(({ p, arc }) => {
    const n = p.k === "text" ? p.text.split("\n").filter(Boolean).length : 1, nth = arc !== undefined && p.k === "path" ? arcs++ : undefined;
    for (let i = 0; i < n; i++, at++) if (ents[at]) ents[at].cad = tag(nth === undefined ? {} : { arc: nth });
  });
  // The values filled into the symbol stand under it, one text each.
  const values = Object.entries(o.attrs ?? {}).filter(([, v]) => v);
  values.forEach(([k], i) => { if (ents[at + i]) ents[at + i].cad = tag({ value: k }); });
}

export function emitCad(p: Pen, w: World, list: Obj[] = drawn(w), paper = 1) {
  for (const o of list) {
    const from = p.ents.length;
    emit(p, w, [o], paper);
    for (let i = from; i < p.ents.length; i++) p.ents[i] = { ...p.ents[i] };
    const made = p.ents.slice(from);
    if (o.t === "arc") for (const e of made) e.cad = { t: "arc", id: o.id };
    else if (o.t === "leader") for (const e of made) e.cad = { t: "leader", id: o.id };
    // 1.65 letter heights from line to line, as `emit` sets them.
    else if (o.t === "text" && o.text.includes("\n")) for (const e of made) e.cad = { t: "mtext", id: o.id, step: 1.65 };
    else if (o.t === "insert") insert(o, w, paper * p.view.scale, made);
  }
}
