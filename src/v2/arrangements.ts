// The same roof laid in other ways: which way the modules and the blocks run, and how long a block is. The access rule
// stays what it is: no block gets larger than allowed and no strip narrower.
import type { FieldSegment, Panel } from "../PVLayout";
import { hasAisles, stretchable, type Aisles } from "../pv/aisles";

type Patch = Pick<FieldSegment, "orientation" | "ownRows" | "blockString"> & Partial<Aisles>;
export interface Arrangement { key: string; label: string; patch: Patch; modules: number; /** Of those, the ones in a string. */ connected: number; kwp: number; /** As the segment is set now. */ now: boolean }
/** How the strings of a layout run. */
export interface Wiring { /** Modules in one string. */ string: number; strings: number; /** Strings with modules in more than one block. */ crossing: number; /** Modules in no string. */ spare: number; /** DC cable, both conductors, m. */ cableM: number }
type Fill = (s: FieldSegment) => Panel[];
type Wire = (s: FieldSegment) => Wiring | null;
interface Way { orientation: FieldSegment["orientation"]; turned: boolean; segment: FieldSegment }

/** Wiring a layout takes time on a large plant: how many with as many modules, and how many in all. */
const TIES = 8, TRIES = 16;
const LENGTHS = Array.from({ length: 21 }, (_, i) => 20000 + i * 500);
const turnedAisles = (s: Partial<Aisles>) => ({ blockXMm: s.blockYMm, blockYMm: s.blockXMm, aisleXMm: s.aisleYMm, aisleYMm: s.aisleXMm });

/** Per direction every block length that is allowed, filled. `fixed`: the size is somebody's own, so it is the limit. */
function ways(seg: FieldSegment, fill: Fill, fixed: boolean): Way[][] {
  const divided = hasAisles(seg), out: Way[][] = [], free = divided && !fixed && stretchable(seg);
  const turnable = divided && (seg.blockXMm !== seg.blockYMm || seg.aisleXMm !== seg.aisleYMm);
  for (const orientation of [seg.orientation, seg.orientation === "portrait" ? "landscape" : "portrait"] as const) for (const turned of turnable ? [false, true] : [false]) {
    const base: FieldSegment = { ...seg, orientation, ...(turned && turnedAisles(seg)) }, long = (base.blockXMm ?? 0) >= (base.blockYMm ?? 0) ? "blockXMm" : "blockYMm";
    const tries = [base, ...(free ? LENGTHS.filter((l) => l !== base[long]).map((l) => ({ ...base, [long]: l })) : [])];
    out.push(tries.map((s) => ({ orientation, turned, segment: { ...s, panels: fill(s) } })));
  }
  return out;
}
/** Most modules that are in a string, because the others give no power; then the fewest strings that cross a strip, then the least cable. */
function best(list: Way[], fill: Fill, wire: Wire): Way & { connected: number } {
  const order = list.map((w, i) => ({ w, i })).sort((a, b) => b.w.segment.panels.length - a.w.segment.panels.length || a.i - b.i).map((x) => x.w);
  let won = order[0], score = [-1, 0, 0], left = TRIES;
  const look = (w: Way) => {
    const r = wire(w.segment), n = w.segment.panels.length, s = r ? [n - r.spare, -r.crossing, -r.cableM] : [n, 0, 0], at = s.findIndex((v, i) => v !== score[i]);
    if (at >= 0 && s[at] > score[at]) { won = w; score = s; }
    return r;
  };
  if (!hasAisles(won.segment)) return { ...won, connected: won.segment.panels.length };
  // With this many modules at most, what follows cannot win any more. Equal ones are looked at spread over their lengths.
  for (let i = 0; i < order.length && left > 0; ) {
    const n = order[i].segment.panels.length;
    if (!n || n < score[0]) break;
    const same = order.slice(i).filter((w) => w.segment.panels.length === n), step = Math.max(1, Math.ceil(same.length / Math.min(left, TIES)));
    i += same.length;
    for (const w of same.filter((_, k) => k % step === 0)) {
      left--;
      const r = look(w);
      // The same strips, with blocks of whole strings where that costs nothing.
      if (!r || r.string < 2 || r.string === w.segment.blockString) continue;
      const s = { ...w.segment, blockString: r.string }, panels = fill(s);
      if (panels.length === n) look({ ...w, segment: { ...s, panels } });
    }
  }
  return { ...won, connected: Math.max(0, score[0]) };
}

/** The segment in the arrangement with the most connected modules. */
export function bestArrangement(seg: FieldSegment, fill: Fill, wire: Wire, fixed = false): FieldSegment {
  return best(ways(seg, fill, fixed).flat(), fill, wire).segment;
}

const m = (mm = 0) => (mm / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 });
export const arrangementText = (s: FieldSegment): string => `modul ${s.orientation === "portrait" ? "tegak" : "mendatar"}${hasAisles(s) && s.blockXMm && s.blockYMm ? `, blok ${m(s.blockXMm)} × ${m(s.blockYMm)} m` : ""}`;

/** The best of each direction, most power first, with what is there now always among them. */
export function arrangements(seg: FieldSegment, fill: Fill, wire: Wire, fixed = false, most = 4): Arrangement[] {
  const row = (s: FieldSegment, now: boolean, connected: number): Arrangement => {
    const text = arrangementText(s), { orientation, ownRows, blockString, blockXMm, blockYMm, aisleXMm, aisleYMm } = s;
    return { key: now ? "now" : text, label: text[0].toUpperCase() + text.slice(1), patch: { orientation, ownRows, blockString, ...(hasAisles(s) && { blockXMm, blockYMm, aisleXMm, aisleYMm }) }, modules: s.panels.length, connected, kwp: (s.panels.length * seg.moduleWatts) / 1000, now };
  };
  const present = { ...seg, panels: fill(seg) }, now = row(present, true, present.panels.length - (wire(present)?.spare ?? 0));
  const others = ways(seg, fill, fixed).map((w) => best(w, fill, wire)).map((w) => row(w.segment, false, w.connected)).filter((a) => a.label !== now.label || a.modules !== now.modules);
  return [now, ...others.sort((a, b) => b.connected - a.connected).slice(0, most - 1)].sort((a, b) => b.connected - a.connected || Number(b.now) - Number(a.now));
}
