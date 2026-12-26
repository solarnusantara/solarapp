// Harmonic currents of the inverters at the point of connection, the voltage they raise across the network's
// impedance, and the resonance of a capacitor bank with that impedance.
import { TDD_MAX_PCT, THDV_MAX_PCT, VH_MAX_PCT, currentLimitPct } from "./limits";
import type { Z } from "./short";

/** "5=2,1; 7=1,4" or pasted lines of order and percent. A line it cannot read is returned, never dropped. */
export function parseSpectrum(text: string): { orders: Map<number, number>; bad: string[] } {
  const orders = new Map<number, number>(), bad: string[] = [];
  for (const raw of text.split(/[;\n\r|]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(?:h\s*)?(\d{1,2})\s*(?:[=:\t]|\s)\s*(\d+(?:[.,]\d+)?)\s*%?$/i.exec(part), h = Number(m?.[1]), v = Number(m?.[2]?.replace(",", "."));
    if (!m || h < 2 || h > 50 || v > 100) bad.push(part); else orders.set(h, v);
  }
  return { orders, bad };
}

export interface HarmonicIn {
  /** Percent of the rated current of the inverter, by order. */ spectrum: Map<number, number>;
  /** Rated current of every inverter, A. They add as they are, which is the worst case. */ ratedA: number[];
  /** Other sources in A by order, such as a battery converter. */ extraA?: Array<Record<number, number>>;
  /** Largest demand current at the point of connection, A; null when the load is unknown. */ ilA: number | null;
  /** Line to line voltage at the point of connection. */ volts: number;
  /** Network seen from there at the fundamental; null when it is not known. */ z: Z | null;
  capKvar?: number;
  /** Network seen from the busbar of the capacitor, when that is not the point of connection. */ capZ?: Z | null;
}
export interface Order { h: number; amps: number; /** Percent of the demand current. */ pct: number | null; limitPct: number; /** Voltage distortion, percent. */ vPct: number | null; over: boolean }
export interface Harmonics { orders: Order[]; tddPct: number | null; thdvPct: number | null; /** Order at which the capacitor and the network resonate, with all of it on; and at each of its steps. */ resonance: number | null; resonances: Array<{ kvar: number; order: number }>; over: number }

/** How much of a harmonic current reaches the network when a capacitor stands beside it; above 1 is amplification. */
export function capShare(h: number, z: Z, volts: number, capKvar: number): number {
  const xc = -(volts ** 2) / (capKvar * 1000) / h, den = Math.hypot(z.r, z.x * h + xc);
  // A trace of resistance, or a lossless network would resonate without bound.
  return Math.abs(xc) / Math.max(den, Math.abs(xc) * 0.01);
}

export const rss = (l: number[]) => Math.sqrt(l.reduce((a, b) => a + b * b, 0));
/** Orders past their limit, plus the two totals. */
const overOf = (orders: Order[], tddPct: number | null, thdvPct: number | null) => orders.filter((x) => x.over).length + (tddPct !== null && tddPct > TDD_MAX_PCT ? 1 : 0) + (thdvPct !== null && thdvPct > THDV_MAX_PCT ? 1 : 0);

/** A switched capacitor bank: off and every step, the worst of each figure, and where each step resonates. */
export function stepped(o: HarmonicIn, stepsKvar: number[]): Harmonics {
  const all = [undefined, ...stepsKvar].map((capKvar) => harmonics({ ...o, capKvar }));
  const top = (v: Array<number | null>) => (v.some((x) => x === null) ? null : Math.max(...(v as number[])));
  const orders: Order[] = all[0].orders.map((x, i) => {
    const each = all.map((a) => a.orders[i]);
    return { ...x, amps: Math.max(...each.map((e) => e.amps)), pct: top(each.map((e) => e.pct)), vPct: top(each.map((e) => e.vPct)), over: each.some((e) => e.over) };
  });
  const tddPct = top(all.map((a) => a.tddPct)), thdvPct = top(all.map((a) => a.thdvPct));
  return { orders, tddPct, thdvPct, resonance: all.at(-1)!.resonance, resonances: stepsKvar.flatMap((kvar, i) => (all[i + 1].resonance === null ? [] : [{ kvar, order: all[i + 1].resonance! }])), over: overOf(orders, tddPct, thdvPct) };
}

export function harmonics(o: HarmonicIn): Harmonics {
  const sum = o.ratedA.reduce((a, b) => a + b, 0), hs = [...new Set([...o.spectrum.keys(), ...(o.extraA ?? []).flatMap((e) => Object.keys(e).map(Number))])].sort((a, b) => a - b);
  const orders: Order[] = hs.map((h) => {
    const source = ((o.spectrum.get(h) ?? 0) / 100) * sum + (o.extraA ?? []).reduce((a, e) => a + (e[h] ?? 0), 0);
    const at = o.capZ ?? o.z, amps = source * (o.capKvar && at ? capShare(h, at, o.volts, o.capKvar) : 1);
    const pct = o.ilA ? (amps / o.ilA) * 100 : null, limitPct = currentLimitPct(h), vPct = o.z ? ((amps * Math.hypot(o.z.r, o.z.x * h)) / (o.volts / Math.sqrt(3))) * 100 : null;
    return { h, amps, pct, limitPct, vPct, over: (pct !== null && pct > limitPct + 1e-9) || (vPct !== null && vPct > VH_MAX_PCT + 1e-9) };
  });
  const tddPct = o.ilA && orders.length ? rss(orders.map((x) => x.pct!)) : null, thdvPct = o.z && orders.length ? rss(orders.map((x) => x.vPct!)) : null;
  // Where the capacitor cancels the network's reactance.
  const res = o.capZ ?? o.z, resonance = o.capKvar && res && res.x > 0 ? Math.sqrt(o.volts ** 2 / (o.capKvar * 1000) / res.x) : null;
  return { orders, tddPct, thdvPct, resonance, resonances: resonance === null ? [] : [{ kvar: o.capKvar!, order: resonance }], over: overOf(orders, tddPct, thdvPct) };
}
