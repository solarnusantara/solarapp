// Short circuit currents of the same tree, IEC 60909: the three-phase maximum and, where the earthing lets a fault
// loop be followed, the single-phase minimum. The arithmetic is the one of the engine's short_circuit.rs.
import { ordered } from "./loadflow";
import { C_MAX, C_MIN } from "./limits";

/** IEC 60228 class 2 resistance at 20 °C, ohm per km. */
export const R20: Record<"Cu" | "Al", Record<number, number>> = {
  Cu: { 1.5: 12.1, 2.5: 7.41, 4: 4.61, 6: 3.08, 10: 1.83, 16: 1.15, 25: 0.727, 35: 0.524, 50: 0.387, 70: 0.268, 95: 0.193, 120: 0.153, 150: 0.124, 185: 0.0991, 240: 0.0754, 300: 0.0601 },
  Al: { 16: 1.91, 25: 1.2, 35: 0.868, 50: 0.641, 70: 0.443, 95: 0.32, 120: 0.253, 150: 0.206, 185: 0.164, 240: 0.125, 300: 0.1 },
};

export interface Z { r: number; x: number }
/** Grid impedance from its fault current or its short circuit power. No X/R known: all reactance. */
export function gridZ(volts: number, o: { ka?: number; mva?: number; xr?: number; c?: number }): Z | null {
  const c = o.c ?? C_MAX, z = o.ka ? (c * volts) / (Math.sqrt(3) * o.ka * 1000) : o.mva ? (c * volts * volts) / (o.mva * 1e6) : null;
  return z === null ? null : split(z, o.xr);
}
export function split(z: number, xr?: number): Z {
  if (xr === undefined) return { r: 0, x: z };
  const r = z / Math.hypot(1, xr);
  return { r, x: xr * r };
}
/** Transformer referred to `volts`. With its load losses the resistance is known and the correction K_T applies. */
export function trafoZ(o: { kva: number; ukPct: number; pkKw?: number; volts: number }, c = C_MAX): Z & { corrected: boolean; kt: number } {
  const z = ((o.ukPct / 100) * o.volts ** 2) / (o.kva * 1000);
  if (!o.pkKw) return { r: 0, x: z, corrected: false, kt: 1 };
  const r = Math.min(z, (o.pkKw * 1000 * o.volts ** 2) / (o.kva * 1000) ** 2), x = Math.sqrt(z * z - r * r), kt = (0.95 * c) / (1 + 0.6 * (x / z));
  return { r: r * kt, x: x * kt, corrected: true, kt };
}

export interface ScNode { id: string; parent: string | null; /** Phase impedance for the maximum, on this node's side. */ max?: Z; /** For the minimum: phase plus protective conductor, warm. Absent: no loop can be followed past here. */ loop?: Z }
export interface ScBus { /** Impedance up to here, maximum case. */ z: Z; /** From the grid alone, kA; null for a source without impedance. */ grid: number | null; /** From the inverters, kA. */ inverters: number; ik3: number | null; ik1: number | null }

/** `inverterA`: the most the inverters together push into a fault, added to every bus as the engine does. */
export function shortCircuits(nodes: ScNode[], volts: number, inverterA = 0): Map<string, ScBus> {
  const out = new Map<string, ScBus>(), loops = new Map<string, Z | null>();
  for (const n of ordered(nodes)) {
    const up = n.parent === null ? null : out.get(n.parent)!.z;
    const z = { r: (up?.r ?? 0) + (n.max?.r ?? 0), x: (up?.x ?? 0) + (n.max?.x ?? 0) };
    const before = n.parent === null ? { r: 0, x: 0 } : loops.get(n.parent)!;
    const loop = before && (n.parent === null || n.loop) ? { r: before.r + (n.loop?.r ?? 0), x: before.x + (n.loop?.x ?? 0) } : null;
    loops.set(n.id, loop);
    const mag = Math.hypot(z.r, z.x), grid = mag > 0 ? (C_MAX * volts) / (Math.sqrt(3) * mag) / 1000 : null, lm = loop ? Math.hypot(loop.r, loop.x) : 0;
    out.set(n.id, { z, grid, inverters: inverterA / 1000, ik3: grid === null ? null : grid + inverterA / 1000, ik1: lm > 0 ? (C_MIN * volts) / Math.sqrt(3) / lm / 1000 : null });
  }
  return out;
}
