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
/** mm: indents and a second column of samples start this close to the column they belong to. */
const COLUMN = 60;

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
  const send = (i: number, to: Block | undefined) => {
    const block = home.get(i)!;
    if (!to || !moved.has(to) || moved.has(block)) return;
    block.ents.splice(block.ents.indexOf(i), 1);
    to.ents.push(i);
    to.box = around([to.box, boxes.get(i)!]);
    home.set(i, to);
  };
  const all = [...boxes], texts = all.filter(([i]) => ents[i].k === "text");
  // Only what stands near a moved block can follow it; a roof sheet has thousands of things that do not.
  const near = (i: number, a: Box, reach: number) => !moved.has(home.get(i)!) && [...moved].some((m) => m.box.x0 - a.x1 <= reach && a.x0 - m.box.x1 <= reach && m.box.y0 - a.y1 <= reach && a.y0 - m.box.y1 <= reach);
  const smalls = all.filter(([i]) => small(i)), fits = (b: Box) => b.x1 - b.x0 <= SAMPLE && b.y1 - b.y0 <= SAMPLE;
  for (const [i, a] of smalls) if (near(i, a, SAMPLE)) {
    const words = texts.find(([, b]) => b.x0 - a.x1 >= -0.5 && b.x0 - a.x1 <= SAMPLE && b.y0 < a.y1 && b.y1 > a.y0);
    if (!words || !moved.has(home.get(words[0])!)) continue;
    // All strokes of the sample or none: small strokes that run on for longer than a sample are part of a drawing.
    const group = new Map([[i, a]]);
    let box = a;
    for (const [, g] of group) {
      for (const [k, b] of smalls) if (!group.has(k) && home.get(k) === home.get(i) && b.x0 - g.x1 < GUTTER && g.x0 - b.x1 < GUTTER && b.y0 - g.y1 < GUTTER && g.y0 - b.y1 < GUTTER) { group.set(k, b); box = around([box, b]); }
      if (!fits(box)) break;
    }
    const to = home.get(words[0]);
    if (fits(box)) for (const k of group.keys()) send(k, to);
  }
  for (const [i, a] of texts) {
    const e = ents[i];
    if (e.k !== "text" || !e.b || !near(i, a, HEAD_GAP)) continue;
    const under = all.filter(([j, b]) => j !== i && (ents[j].k === "text" || small(j)) && b.y0 - a.y1 >= -0.5 && b.y0 - a.y1 <= HEAD_GAP && b.x0 < a.x1 && b.x1 > a.x0).sort((p, q) => p[1].y0 - q[1].y0)[0];
    if (under) send(i, home.get(under[0]));
  }
}

interface Put { ents: number[]; dx: number; dy: number; box: Box }
/** Stacks the blocks column by column inside `room`; stops where the width runs out. */
function column(blocks: Block[], room: Box): Put[] {
  const out: Put[] = [];
  let x = room.x0, y = room.y0, wide = 0;
  for (const b of blocks) {
    const w = b.box.x1 - b.box.x0, h = b.box.y1 - b.box.y0;
    if (out.length && y + h > room.y1) { x += wide + GAP; y = room.y0; wide = 0; }
    // A block larger than a whole page still gets one.
    if (out.length && x + w > room.x1) break;
    out.push({ ents: b.ents, dx: x - b.box.x0, dy: y - b.box.y0, box: { x0: x, y0: y, x1: x + w, y1: y + h } });
    y += h + GAP; wide = Math.max(wide, w);
  }
  return out;
}

/** A free place on the first page that takes all of `blocks` together, so that no page has to be added. */
function spare(blocks: Block[], stay: Block[], taken: Box[], page: Box): Put[] | null {
  const xs = [page.x0, ...stay.map((b) => b.box.x1 + GAP)], ys = [page.y0, ...stay.map((b) => b.box.y1 + GAP)].sort((a, b) => a - b);
  const clear = (a: Box) => within(a, page) && !taken.some((b) => a.x0 < b.x1 + GUTTER && b.x0 < a.x1 + GUTTER && a.y0 < b.y1 + GUTTER && b.y0 < a.y1 + GUTTER);
  for (const y0 of ys) for (const x0 of xs.sort((a, b) => a - b)) {
    const put = column(blocks, { x0, y0, x1: page.x1, y1: page.y1 });
    if (put.length === blocks.length && put.every((q) => clear(q.box))) return put;
  }
  return null;
}

/** The pages of one composed sheet, each inside `page`. The first keeps the window on the roof. */
export function paginate(pen: Pen, page: Box): Pen[] {
  const items = pen.ents.flatMap((e, i) => { const box = e.k === "line" && e.divider ? null : boxOf(e); return box ? [{ box, i }] : []; });
  const inside = (b: Box) => within(b, page);
  if (items.every((q) => inside(q.box))) return [pen];
  const blocks = cut(items, page), stay = blocks.filter((b) => inside(b.box)), rest = blocks.filter((b) => !inside(b.box));
  follow(blocks, new Set(rest), new Map(items.map((q) => [q.i, q.box])), pen.ents);
  // The rest is packed in reading order, column by column: what starts near the same left edge is one column.
  let left = -Infinity;
  const col = new Map(rest.sort((a, b) => a.box.x0 - b.box.x0).map((b) => [b, (left = b.box.x0 - left > COLUMN ? b.box.x0 : left)] as const));
  const moved = rest.sort((a, b) => col.get(a)! - col.get(b)! || a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0);
  const pages: Array<Array<{ ents: number[]; dx: number; dy: number }>> = [stay.map((b) => ({ ents: b.ents, dx: 0, dy: 0 }))];
  const held = new Set(stay.flatMap((b) => b.ents)), room = spare(moved, stay, items.filter((q) => held.has(q.i)).map((q) => q.box), page);
  if (room) pages[0].push(...room);
  else for (let n = 0; n < moved.length;) { const put = column(moved.slice(n), page); pages.push(put); n += put.length; }
  return pages.filter((p) => p.length).map((blocksOf, n) => {
    const at = new Map<number, Ent>();
    for (const b of blocksOf) resize(b.ents.map((i) => pen.ents[i]), { scale: 1, px: 0, py: 0, mx: 0, my: 0 }, 1, { x: 0, y: 0 }, { x: b.dx, y: b.dy }).ents.forEach((e, j) => at.set(b.ents[j], e));
    const q = new Pen(n ? undefined : pen.view);
    // The order things were drawn in decides what lies over what.
    for (const i of [...at.keys()].sort((a, c) => a - c)) q.ents.push(at.get(i)!);
    return q;
  });
}
