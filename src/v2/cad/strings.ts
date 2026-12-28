// Which module belongs to which string. The solver decides how many strings an inverter has; this puts them on the roof.
import { levelled, type TurnedBox } from "../../pv/turned";
import type { ManualString } from "../../electricalEngine";
import type { InverterRow } from "../electrical";
import { DEFAULT_FORMAT, arrange, stringName, type StringOpts } from "../stringOpts";

export interface PvString { /** As printed. */ name: string; /** Stays the same whatever the numbering: test readings are kept under it. */ key: string; /** Its number within the inverter. */ seq: number; inverter: number; mppt: number; /** Places in the module list, from plus to minus. */ at: number[]; /** Modules in it do not all face the same way. */ mixed: boolean; short: boolean }
export interface StringPlan { /** Modules behind one optimiser, to mark where each begins. */ per?: number; strings: PvString[]; /** Modules left over: not connected to anything. */ spare: number[] }

/** Row by row, there and back, so neighbours in the string are neighbours on the roof. */
function snake(modules: Array<TurnedBox & { part?: number }>, at: number[]): number[] {
  const parts = [...new Set(at.map((i) => modules[i].part))].sort((a, b) => (a ?? 0) - (b ?? 0));
  if (parts.length < 2) return rowByRow(modules, at);
  // One block after another, entered at the corner nearest to where the last one ended, so a string crosses a strip only when its block is full.
  const mid = (i: number) => ({ x: modules[i].x + modules[i].w / 2, y: modules[i].y + modules[i].h / 2 }), out: number[] = [];
  for (const part of parts) {
    const own = rowByRow(modules, at.filter((i) => modules[i].part === part)), last = out.length ? mid(out[out.length - 1]) : null;
    const ways = [own, [...own].reverse(), ...[rowByRow(modules, own, true)].flatMap((w) => [w, [...w].reverse()])];
    const far = (w: number[]) => (last ? Math.hypot(mid(w[0]).x - last.x, mid(w[0]).y - last.y) : 0);
    out.push(...ways.reduce((a, w) => (far(w) < far(a) - 1 ? w : a)));
  }
  return out;
}
function rowByRow(modules: TurnedBox[], at: number[], right = false): number[] {
  const flat = at.map((i) => ({ i, b: levelled(modules[i]) })).map(({ i, b }) => ({ i, x: b.x + b.w / 2, y: b.y + b.h / 2, h: b.h })).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: (typeof flat)[] = [];
  for (const m of flat) { const row = rows.at(-1); if (row && m.y - row[0].y < m.h / 2) row.push(m); else rows.push([m]); }
  return rows.flatMap((r, k) => { r.sort((a, b) => a.x - b.x); return ((k % 2 === 1) !== right ? r.reverse() : r).map((m) => m.i); });
}

export function stringPlan(modules: Array<TurnedBox & { inverter: number; block: number; part?: number; side: number }>, rows: InverterRow[], perString: number, manual: ManualString[] | null = null, ids: number[] = [], opts: StringOpts | null = null): StringPlan {
  const strings: Raw[] = [], spare: number[] = [], route = opts?.route;
  const lay = (at: number[]) => (route ? arrange(modules, at, route) : at);
  if (manual) {
    const at = new Map(ids.map((id, i) => [id, i])), used = new Set<number>(), count = new Map<number, number>();
    for (const x of [...manual].sort((a, b) => a.inverter - b.inverter || a.mppt - b.mppt)) {
      const own = x.modules.map((id) => at.get(id)).filter((i): i is number => i !== undefined), k = (count.get(x.inverter) ?? 0) + 1, blocks = [...new Set(own.map((i) => modules[i].block))];
      count.set(x.inverter, k);
      own.forEach((i) => used.add(i));
      strings.push({ key: key(x.inverter, k), inverter: x.inverter, mppt: x.mppt, at: x.ordered ? own : lay(blocks.flatMap((b) => snake(modules, own.filter((i) => modules[i].block === b)))), mixed: new Set(own.map((i) => modules[i].side)).size > 1, short: own.length < perString });
    }
    return { strings: numbered(modules, strings, opts), spare: modules.map((_, i) => i).filter((i) => !used.has(i)) };
  }
  // Which modules belong to each inverter, block by block, found in one pass over the plant.
  const owned = new Map<number, Map<number, number[]>>();
  modules.forEach((m, i) => { let own = owned.get(m.inverter); if (!own) owned.set(m.inverter, (own = new Map())); const at = own.get(m.block); if (at) at.push(i); else own.set(m.block, [i]); });
  for (const r of rows) {
    // Per roof plane the modules in the order the cable runs, one block after another.
    const planes = new Map<number, number[]>();
    for (const at of owned.get(r.index)?.values() ?? []) {
      const side = modules[at[0]].side;
      planes.set(side, [...(planes.get(side) ?? []), ...snake(modules, at)]);
    }
    r.slots.forEach((slot, k) => {
      const at = slot.side === null ? [...planes.values()].flat().slice(0, slot.modules) : (planes.get(slot.side) ?? []).splice(0, slot.modules);
      if (slot.side === null) planes.forEach((left, side) => planes.set(side, left.filter((i) => !at.includes(i))));
      strings.push({ key: key(r.index, k + 1), inverter: r.index, mppt: slot.mppt, at: lay(at), mixed: new Set(at.map((i) => modules[i].side)).size > 1, short: at.length < perString });
    });
    spare.push(...[...planes.values()].flat());
  }
  return { strings: numbered(modules, strings, opts), spare };
}

type Raw = Omit<PvString, "name" | "seq">;
const key = (inverter: number, k: number) => `${inverter + 1}.${String(k).padStart(2, "0")}`;
/** Gives every string its number, and lists them in the order of the numbers. */
function numbered(modules: TurnedBox[], raw: Raw[], opts: StringOpts | null): PvString[] {
  const format = opts?.naming?.format ?? DEFAULT_FORMAT, order = opts?.naming?.order ?? "susunan";
  const at = (x: Raw) => { const m = modules[x.at[0]]; return m ? { x: m.x, y: m.y } : { x: 0, y: 0 }; };
  const sorted = order === "susunan" ? raw : [...raw].sort((a, b) => a.inverter - b.inverter || (order === "mppt" ? a.mppt - b.mppt : order === "kiri" ? at(a).x - at(b).x || at(a).y - at(b).y : at(a).y - at(b).y || at(a).x - at(b).x));
  const seq = new Map<number, number>(), place = new Map<string, number>();
  const next = <K,>(map: Map<K, number>, k: K) => { const n = (map.get(k) ?? 0) + 1; map.set(k, n); return n; };
  return sorted.map((x, i) => {
    const s = next(seq, x.inverter), p = next(place, `${x.inverter}/${x.mppt}`);
    return { ...x, seq: s, name: stringName(format, { i: x.inverter + 1, m: x.mppt, p, s, n: i + 1 }) };
  });
}

/** "7 × 14 + 1 × 6": what the strings of one inverter really are. */
export function stringsText(s: PvString[]): string {
  const by = new Map<number, number>();
  for (const x of s) by.set(x.at.length, (by.get(x.at.length) ?? 0) + 1);
  return [...by].sort((a, b) => b[0] - a[0]).map(([n, c]) => `${c} × ${n}`).join(" + ");
}

/** A short string in parallel with a longer one on the same MPPT: their voltages differ, so current flows the wrong way. */
export const unequal = (s: PvString[]): PvString[] => s.filter((a) => s.some((b) => b.inverter === a.inverter && b.mppt === a.mppt && b.at.length > a.at.length));
