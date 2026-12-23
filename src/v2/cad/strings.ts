// Which module belongs to which string. The solver decides how many strings an inverter has; this puts them on the roof.
import { levelled, type TurnedBox } from "../../pv/turned";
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

export function stringPlan(modules: Array<TurnedBox & { inverter: number; block: number }>, planeOf: (block: number) => string, rows: InverterRow[], perString: number): StringPlan {
  const strings: PvString[] = [], spare: number[] = [];
  for (const r of rows) {
    const planes = new Map<string, Map<number, number[]>>();
    modules.forEach((m, i) => {
      if (m.inverter !== r.index) return;
      const blocks = planes.get(planeOf(m.block)) ?? new Map<number, number[]>();
      planes.set(planeOf(m.block), blocks);
      blocks.set(m.block, [...(blocks.get(m.block) ?? []), i]);
    });
    // Whole strings stay on one roof plane; only what is left over on each may have to share a string.
    const whole: number[][] = [], rest: number[] = [];
    for (const blocks of planes.values()) {
      const order = [...blocks.values()].flatMap((at) => snake(modules, at)), n = Math.floor(order.length / perString) * perString;
      for (let i = 0; i < n; i += perString) whole.push(order.slice(i, i + perString));
      rest.push(...order.slice(n));
    }
    for (let i = 0; i < rest.length; i += perString) whole.push(rest.slice(i, i + perString));
    const mppts = r.mppt.flatMap((m) => Array.from({ length: m.strings }, () => m.mppt));
    whole.forEach((at, k) => {
      if (k >= r.strings) { spare.push(...at); return; }
      strings.push({ name: `${r.index + 1}.${String(k + 1).padStart(2, "0")}`, inverter: r.index, mppt: mppts[k] ?? 1, at, mixed: new Set(at.map((i) => planeOf(modules[i].block))).size > 1, short: at.length < perString });
    });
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
