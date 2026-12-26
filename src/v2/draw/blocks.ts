// Own blocks: editing a definition where it stands, and carrying blocks to another project as a file.
import { apply, type Move } from "./geom";
import { insertMove } from "./items";
import { newId, validObj, type Block, type Obj, type World } from "./model";
import { moveObj, type Change } from "./ops";

type Insert = Extract<Obj, { t: "insert" }>;

/** The symbol being edited: its pieces lie on the canvas and each remembers the symbol they came out of. */
export const editing = (w: World): Insert | null => Object.values(w.drawObjects).find((o) => o.part)?.part ?? null;
const partsOf = (w: World, insert: Insert) => Object.values(w.drawObjects).filter((o) => o.part?.id === insert.id);

/** A shape under a move that also resizes: the points move, the lengths of their own grow with it. */
function carry(o: Obj, m: Move, k: number): Obj {
  const out = moveObj(o, m);
  if (out.t === "circle" || out.t === "arc") return { ...out, r: Math.round(out.r * k) };
  if (out.t === "insert") return { ...out, scale: out.scale * k };
  if (out.t === "line" && out.width) return { ...out, width: Math.round(out.width * k) };
  if (out.t === "hatch") return { ...out, spacing: Math.round(out.spacing * k) };
  return out;
}
const inverse = ({ a, b, c, d, e, f }: Move): Move => {
  const det = a * d - b * c, ia = d / det, ib = -b / det, ic = -c / det, id = a / det;
  return { a: ia, b: ib, c: ic, d: id, e: -(ia * e + ic * f), f: -(ib * e + id * f) };
};

export function startEdit(w: World, insert: Insert): Change | null {
  const block = w.drawBlocks[insert.block];
  if (!block || editing(w)) return null;
  const m = insertMove(insert), parts = block.objects.map((o): Obj => ({ ...carry(o, m, insert.scale), id: newId(), part: insert }));
  return { objects: { [insert.id]: null, ...Object.fromEntries(parts.map((p) => [p.id, p])) }, select: parts.map((p) => ({ k: "o" as const, id: p.id })) };
}

/** Ends the edit: with `keep` the pieces become the symbol, and every place it is used follows. */
export function endEdit(w: World, keep: boolean): Change | { why: string } | null {
  const insert = editing(w);
  if (!insert) return null;
  const parts = partsOf(w, insert), block = w.drawBlocks[insert.block];
  if (keep && !parts.length) return { why: "Simbol tidak boleh kosong. Gambar isinya, atau batalkan." };
  const back = inverse(insertMove(insert));
  return {
    objects: { ...Object.fromEntries(parts.map((p) => [p.id, null])), [insert.id]: insert },
    ...(keep && block && { blocks: { [block.id]: { ...block, objects: parts.map(({ part: _, ...p }) => carry(p as Obj, back, 1 / insert.scale)) } } }),
    select: [{ k: "o", id: insert.id }],
  };
}

/** What a line drawn while a symbol is open belongs to. */
export function stamp(w: World, change: Change): Change {
  const insert = editing(w);
  if (!insert || !change.objects) return change;
  const objects = Object.fromEntries(Object.entries(change.objects).map(([id, o]) => [id, o && !o.part && !w.drawObjects[id] && id !== insert.id ? { ...o, part: insert } : o]));
  return { ...change, objects };
}

const KIND = "sonus-simbol";
export const packBlocks = (blocks: Record<string, Block>): string => JSON.stringify({ kind: KIND, version: 1, blocks: Object.values(blocks) });

/** The blocks in a file made here. One with the name of a block already in the project replaces its contents. */
export function readBlocks(text: string, have: Record<string, Block>): { blocks: Record<string, Block>; added: number; replaced: number } | { why: string } {
  let raw: any;
  try { raw = JSON.parse(text); } catch { raw = null; }
  if (raw?.kind !== KIND || !Array.isArray(raw.blocks)) return { why: "Ini bukan berkas simbol dari sonus.studio." };
  const good: Block[] = raw.blocks.filter((b: any) => b && typeof b.id === "string" && typeof b.name === "string" && Array.isArray(b.objects) && b.objects.length && b.objects.every(validObj));
  if (!good.length) return { why: "Tidak ada simbol yang bisa dibaca di berkas ini." };
  const named = new Map(Object.values(have).map((b) => [b.name.toLowerCase(), b.id])), ids = new Map(good.map((b) => [b.id, named.get(b.name.toLowerCase()) ?? (have[b.id] ? newId("blk") : b.id)]));
  // Symbols inside symbols follow the new numbers.
  const blocks = Object.fromEntries(good.map((b) => [ids.get(b.id)!, { id: ids.get(b.id)!, name: b.name, objects: b.objects.map((o) => (o.t === "insert" && ids.has(o.block) ? { ...o, block: ids.get(o.block)! } : o)) }]));
  const replaced = good.filter((b) => named.has(b.name.toLowerCase())).length;
  return { blocks, added: good.length - replaced, replaced };
}
