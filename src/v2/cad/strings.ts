// Which module belongs to which string. The solver decides how many strings an inverter has; this puts them on the roof.
import { levelled, type TurnedBox } from "../../pv/turned";
import type { ManualString } from "../../electricalEngine";
import type { InverterRow } from "../electrical";

export interface PvString { name: string; inverter: number; mppt: number; /** Places in the module list, from plus to minus. */ at: number[]; /** Modules in it do not all face the same way. */ mixed: boolean; short: boolean }
export interface StringPlan { strings: PvString[]; /** Modules left over: not connected to anything. */ spare: number[] }

/** Row by row, there and back, so neighbours in the string are neighbours on the roof. */
function snake(modules: TurnedBox[], at: number[]): number[] {
  const flat = at.map((i) => ({ i, b: levelled(modules[i]) })).map(({ i, b }) => ({ i, x: b.x + b.w / 2, y: b.y + b.h / 2, h: b.h })).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: (typeof flat)[] = [];
  for (const m of flat) { const row = rows.at(-1); if (row && m.y - row[0].y < m.h / 2) row.push(m); else rows.push([m]); }
  return rows.flatMap((r, k) => { r.sort((a, b) => a.x - b.x); return (k % 2 ? r.reverse() : r).map((m) => m.i); });
}

export function stringPlan(modules: Array<TurnedBox & { inverter: number; block: number; side: number }>, rows: InverterRow[], perString: number, manual: ManualString[] | null = null, ids: number[] = []): StringPlan {
  const strings: PvString[] = [], spare: number[] = [];
  if (manual) {
    const at = new Map(ids.map((id, i) => [id, i])), used = new Set<number>(), count = new Map<number, number>();
    for (const x of [...manual].sort((a, b) => a.inverter - b.inverter || a.mppt - b.mppt)) {
      const own = x.modules.map((id) => at.get(id)).filter((i): i is number => i !== undefined), k = (count.get(x.inverter) ?? 0) + 1, blocks = [...new Set(own.map((i) => modules[i].block))];
      count.set(x.inverter, k);
      own.forEach((i) => used.add(i));
      strings.push({ name: `${x.inverter + 1}.${String(k).padStart(2, "0")}`, inverter: x.inverter, mppt: x.mppt, at: blocks.flatMap((b) => snake(modules, own.filter((i) => modules[i].block === b))), mixed: new Set(own.map((i) => modules[i].side)).size > 1, short: own.length < perString });
    }
    return { strings, spare: modules.map((_, i) => i).filter((i) => !used.has(i)) };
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
      strings.push({ name: `${r.index + 1}.${String(k + 1).padStart(2, "0")}`, inverter: r.index, mppt: slot.mppt, at, mixed: new Set(at.map((i) => modules[i].side)).size > 1, short: at.length < perString });
    });
    spare.push(...[...planes.values()].flat());
  }
  return { strings, spare };
}

/** "7 × 14 + 1 × 6": what the strings of one inverter really are. */
export function stringsText(s: PvString[]): string {
  const by = new Map<number, number>();
  for (const x of s) by.set(x.at.length, (by.get(x.at.length) ?? 0) + 1);
  return [...by].sort((a, b) => b[0] - a[0]).map(([n, c]) => `${c} × ${n}`).join(" + ");
}

/** A short string in parallel with a longer one on the same MPPT: their voltages differ, so current flows the wrong way. */
export const unequal = (s: PvString[]): PvString[] => s.filter((a) => s.some((b) => b.inverter === a.inverter && b.mppt === a.mppt && b.at.length > a.at.length));
