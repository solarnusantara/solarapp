// A sheet composed for a larger room than it gets is cut into pages of that room. Nothing is made smaller:
// blocks that stand apart are moved to continuation pages, and blocks already inside the room stay where they are.
import { resize } from "./paper";
import { Pen, textW, type Ent, type Pt } from "./pen";
import { textBox } from "./sheetCheck";

interface Box { x0: number; y0: number; x1: number; y1: number }
interface Block { box: Box; ents: number[] }
/** Blocks closer than this are one thing. */
const GUTTER = 3, GAP = 5;
/** mm: the largest a legend sample is, also how far its words stand, and how far under a heading its text starts. */
const SAMPLE = 16, HEAD_GAP = 10;

function boxOf(e: Ent): Box | null {
  if (e.k === "text") return e.h > 0 ? textBox(e, textW) : null;
  if (e.k === "image") return { x0: e.x, y0: e.y, x1: e.x + e.w, y1: e.y + e.h };
  if (e.k === "circle") return { x0: e.x - e.r, y0: e.y - e.r, x1: e.x + e.r, y1: e.y + e.r };
  const pts: Pt[] = e.k === "line" ? e.pts : e.rings.flat();
  return pts.length ? around(pts.map((p) => ({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }))) : null;
}
const around = (b: Box[]): Box => b.reduce((a, c) => ({ x0: Math.min(a.x0, c.x0), y0: Math.min(a.y0, c.y0), x1: Math.max(a.x1, c.x1), y1: Math.max(a.y1, c.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

const within = (b: Box, page: Box) => b.x0 >= page.x0 - 0.5 && b.y0 >= page.y0 - 0.5 && b.x1 <= page.x1 + 0.5 && b.y1 <= page.y1 + 0.5;

/** Cuts at the widest empty strip, again and again, only as long as a piece does not fit. */
function cut(items: Array<{ box: Box; i: number }>, page: Box): Block[] {
  const box = around(items.map((q) => q.box)), whole = [{ box, ents: items.map((q) => q.i) }];
  // A piece that would fit is still cut while part of it stands on the page and part off it: that part may stay.
  const small = box.x1 - box.x0 <= page.x1 - page.x0 && box.y1 - box.y0 <= page.y1 - page.y0;
  if (small && (within(box, page) || !items.some((q) => within(q.box, page)))) return whole;
  let best: { size: number; at: number; lo: "x0" | "y0" } | null = null;
  for (const [lo, hi] of [["x0", "x1"], ["y0", "y1"]] as const) {
    let end = -Infinity;
    for (const q of [...items].sort((a, b) => a.box[lo] - b.box[lo])) {
      const size = q.box[lo] - end;
      if (end > -Infinity && size >= GUTTER && size > (best?.size ?? 0)) best = { size, at: q.box[lo], lo };
      end = Math.max(end, q.box[hi]);
    }
  }
  if (!best) return whole;
  const { at, lo } = best;
  return [...cut(items.filter((q) => q.box[lo] < at), page), ...cut(items.filter((q) => q.box[lo] >= at), page)];
}

/** A legend sample follows its words to the next page, the rest of the sample follows it, and a heading follows what it heads. */
function follow(blocks: Block[], moved: Set<Block>, boxes: Map<number, Box>, ents: Ent[]) {
  const home = new Map(blocks.flatMap((b) => b.ents.map((i) => [i, b] as const)));
  const small = (i: number) => { const a = boxes.get(i)!; return ents[i].k !== "text" && a.x1 - a.x0 <= SAMPLE && a.y1 - a.y0 <= SAMPLE; };
  const followed: number[] = [];
  const send = (i: number, to: Block | undefined) => {
    const block = home.get(i)!;
    if (!to || !moved.has(to) || moved.has(block)) return;
    block.ents.splice(block.ents.indexOf(i), 1);
    to.ents.push(i);
    to.box = around([to.box, boxes.get(i)!]);
    home.set(i, to);
    followed.push(i);
  };
  const all = [...boxes], texts = all.filter(([i]) => ents[i].k === "text");
  // Only what stands near a moved block can follow it; a roof sheet has thousands of things that do not.
  const near = (i: number, a: Box, reach: number) => !moved.has(home.get(i)!) && [...moved].some((m) => m.box.x0 - a.x1 <= reach && a.x0 - m.box.x1 <= reach && m.box.y0 - a.y1 <= reach && a.y0 - m.box.y1 <= reach);
  for (const [i, a] of all) if (small(i) && near(i, a, SAMPLE)) {
    const words = texts.find(([, b]) => b.x0 - a.x1 >= -0.5 && b.x0 - a.x1 <= SAMPLE && b.y0 < a.y1 && b.y1 > a.y0);
    if (words) send(i, home.get(words[0]));
  }
  // The strokes of one sample that do not stand beside the words themselves.
  for (let n = 0; n < followed.length; n++) {
    const a = boxes.get(followed[n])!;
    for (const [i, b] of all) if (small(i) && b.x0 - a.x1 < GUTTER && a.x0 - b.x1 < GUTTER && b.y0 - a.y1 < GUTTER && a.y0 - b.y1 < GUTTER) send(i, home.get(followed[n]));
  }
  for (const [i, a] of texts) {
    const e = ents[i];
    if (e.k !== "text" || !e.b || !near(i, a, HEAD_GAP)) continue;
    const under = all.filter(([j, b]) => j !== i && (ents[j].k === "text" || small(j)) && b.y0 - a.y1 >= -0.5 && b.y0 - a.y1 <= HEAD_GAP && b.x0 < a.x1 && b.x1 > a.x0).sort((p, q) => p[1].y0 - q[1].y0)[0];
    if (under) send(i, home.get(under[0]));
  }
}

/** The pages of one composed sheet, each inside `page`. The first keeps the window on the roof. */
export function paginate(pen: Pen, page: Box): Pen[] {
  const items = pen.ents.flatMap((e, i) => { const box = e.k === "line" && e.divider ? null : boxOf(e); return box ? [{ box, i }] : []; });
  const inside = (b: Box) => within(b, page);
  if (items.every((q) => inside(q.box))) return [pen];
  const blocks = cut(items, page), stay = blocks.filter((b) => inside(b.box)), rest = blocks.filter((b) => !inside(b.box));
  follow(blocks, new Set(rest), new Map(items.map((q) => [q.i, q.box])), pen.ents);
  // The rest is packed in reading order, column by column.
  const moved = rest.sort((a, b) => a.box.x0 - b.box.x0 || a.box.y0 - b.box.y0);
  const pages: Array<Array<{ ents: number[]; dx: number; dy: number }>> = [stay.map((b) => ({ ents: b.ents, dx: 0, dy: 0 }))];
  let x = page.x0, y = page.y0, wide = 0, fresh = true;
  for (const b of moved) {
    const w = b.box.x1 - b.box.x0, h = b.box.y1 - b.box.y0;
    if (!fresh && y + h > page.y1) { x += wide + GAP; y = page.y0; wide = 0; }
    if (fresh || x + w > page.x1) { pages.push([]); x = page.x0; y = page.y0; wide = 0; fresh = false; }
    pages[pages.length - 1].push({ ents: b.ents, dx: x - b.box.x0, dy: y - b.box.y0 });
    y += h + GAP; wide = Math.max(wide, w);
  }
  return pages.filter((p) => p.length).map((blocksOf, n) => {
    const at = new Map<number, Ent>();
    for (const b of blocksOf) resize(b.ents.map((i) => pen.ents[i]), { scale: 1, px: 0, py: 0, mx: 0, my: 0 }, 1, { x: 0, y: 0 }, { x: b.dx, y: b.dy }).ents.forEach((e, j) => at.set(b.ents[j], e));
    const q = new Pen(n ? undefined : pen.view);
    // The order things were drawn in decides what lies over what.
    for (const i of [...at.keys()].sort((a, c) => a - c)) q.ents.push(at.get(i)!);
    return q;
  });
}
