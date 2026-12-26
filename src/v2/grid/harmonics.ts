// Harmonic currents of the inverters at the point of connection, the voltage they raise across the network's
// impedance, and the resonance of a capacitor bank with that impedance.
import { CAP_TOL, TDD_MAX_PCT, THDV_MAX_PCT, VH_MAX_PCT, currentLimitPct } from "./limits";
import type { Z } from "./short";

/** "5=2,1; 7=1,4" or pasted lines of order and percent. "14-50=0", "genap=0" and "ganjil=0" declare orders the test
 * report gives as zero or could not measure. A line it cannot read, or an order given twice, is returned. */
export function parseSpectrum(text: string): { orders: Map<number, number>; zero: Set<number>; bad: string[] } {
  const orders = new Map<number, number>(), zero = new Set<number>(), bad: string[] = [];
  for (const raw of text.split(/[;\n\r|]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const none = /^(?:(\d{1,2})\s*-\s*(\d{1,2})|(genap|ganjil))\s*[=:]\s*(?:0|tt|tidak terukur)$/i.exec(part);
    if (none) {
      for (let h = Number(none[1] ?? 2); h <= Number(none[2] ?? 50); h++) if (!none[3] || h % 2 === (none[3].toLowerCase() === "genap" ? 0 : 1)) zero.add(h);
      continue;
    }
    const m = /^(?:h\s*)?(\d{1,2})\s*(?:[=:\t]|\s)\s*(\d+(?:[.,]\d+)?)\s*%?$/i.exec(part), h = Number(m?.[1]), v = Number(m?.[2]?.replace(",", "."));
    if (!m || h < 2 || h > 50 || v > 100 || orders.has(h)) bad.push(part); else orders.set(h, v);
  }
  return { orders, zero, bad };
}

export interface HarmonicIn {
  /** Percent of the rated current of the inverter, by order. */ spectrum: Map<number, number>;
  /** Rated current of every inverter, A. They add as they are, which is the worst case. */ ratedA: number[];
  /** Other sources in A by order, such as a battery converter. */ extraA?: Array<Record<number, number>>;
  /** Largest demand current at the point of connection, A; null when the load is unknown. */ ilA: number | null;
  /** Line to line voltage at the point of connection. */ volts: number;
  /** Network seen from there at the fundamental; null when it is not known. */ z: Z | null;
  capKvar?: number;
  /** Reactances the capacitor may see beside its own network's, for the warning about resonance. */ xs?: number[];
  /** Network seen from the busbar of the capacitor, when that is not the point of connection. */ capZ?: Z | null;
}
export interface Order { h: number; amps: number; /** Percent of the demand current. */ pct: number | null; limitPct: number; /** Voltage distortion, percent. */ vPct: number | null; over: boolean; /** The capacitor cancels the network here: no figure can be given. */ resonant: boolean }
export interface Harmonics { orders: Order[]; tddPct: number | null; thdvPct: number | null; /** Order at which the capacitor and the network resonate, with all of it on; and at each of its steps. */ resonance: number | null; resonances: Array<{ kvar: number; order: number }>; /** Capacitor step at which the total current distortion is at its worst, kvar; 0: none. */ tddKvar: number; /** Which of the given networks it is on. */ tddBy: number; /** Odd orders the bank can resonate near, whether or not the inverter gives anything there. */ near: number[]; over: number; resonant: boolean }

/** Amplification past which the figure would be an accident of the data: it is called resonance. */
const RESONANT = 100;
/** How much of a harmonic current reaches the network when a capacitor stands beside it; above 1 is amplification. */
export function capShare(h: number, z: Z, volts: number, capKvar: number): number {
  const xc = -(volts ** 2) / (capKvar * 1000) / h, den = Math.hypot(z.r, z.x * h + xc);
  return Math.abs(xc) / den;
}

/** The kvar within a step's tolerance at which the order's current is amplified most: where the capacitor's reactance
 * at it is (R² + X²h²) / (X·h), held inside the band. */
const peakKvar = (h: number, z: Z, volts: number, lo: number, hi: number) => (z.x ? Math.min(hi, Math.max(lo, (volts ** 2 * z.x) / (z.r * z.r + z.x * z.x * h * h) / 1000)) : lo);
/** Where in its tolerance a step is judged: both ends, evenly between, and at the peak of each order. */
function bandKvar(z: Z | null | undefined, volts: number, kvar: number, hs: number[]): number[] {
  const lo = kvar * (1 - CAP_TOL), hi = kvar * (1 + CAP_TOL);
  return [...Array.from({ length: 9 }, (_, i) => lo + ((hi - lo) * i) / 8), ...(z ? hs.map((h) => peakKvar(h, z, volts, lo, hi)) : [])];
}
const ordersOf = (o: Pick<HarmonicIn, "spectrum" | "extraA">) => [...new Set([...o.spectrum.keys(), ...(o.extraA ?? []).flatMap((e) => Object.keys(e).map(Number))])].sort((a, b) => a - b);
const sourceOf = (o: HarmonicIn, h: number) => ((o.spectrum.get(h) ?? 0) / 100) * o.ratedA.reduce((a, b) => a + b, 0) + (o.extraA ?? []).reduce((a, e) => a + (e[h] ?? 0), 0);

/** Corner points of the smallest convex region that holds them all. */
function hull(points: Z[]): Z[] {
  const p = [...points].sort((a, b) => a.r - b.r || a.x - b.x), turn = (o: Z, a: Z, b: Z) => (a.r - o.r) * (b.x - o.x) - (a.x - o.x) * (b.r - o.r);
  const half = (list: Z[]) => list.reduce<Z[]>((h, q) => { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); return h; }, []).slice(0, -1);
  return p.length < 3 ? p : [...half(p), ...half([...p].reverse())];
}

/** The networks, among all between and around the given ones, at which a figure is at its worst with a capacitor: the
 * current and voltage of each order, and both totals. `corners` are impedances seen from the capacitor; the point of
 * connection sees `less` than that. With a fixed capacitor none of these figures can peak inside a region of R and X
 * (maximum principle), so only its edges are searched. */
export function worstOver(corners: Z[], less: Z, o: HarmonicIn, stepsKvar: number[]): Z[] {
  const hs = ordersOf(o).filter((h) => sourceOf(o, h) > 0), src = hs.map((h) => sourceOf(o, h)), edges = hull(corners);
  // One order alone is worst exactly at its own peak; a total is tried at the peaks of the largest orders too.
  const main = [...hs].sort((a, b) => sourceOf(o, b) - sourceOf(o, a)).slice(0, 8);
  const best: Array<{ value: number; z: Z }> = [];
  const keep = (i: number, value: number, z: Z) => { if (!best[i] || value > best[i].value) best[i] = { value, z }; };
  const at = (z: Z) => {
    const ohm = hs.map((h) => Math.hypot(z.r - less.r, (z.x - less.x) * h));
    for (const kvar of stepsKvar) {
      hs.forEach((h, i) => {
        const a = src[i] * capShare(h, z, o.volts, peakKvar(h, z, o.volts, kvar * (1 - CAP_TOL), kvar * (1 + CAP_TOL)));
        keep(2 + 2 * i, a, z); keep(3 + 2 * i, a * ohm[i], z);
      });
      for (const q of bandKvar(z, o.volts, kvar, main)) {
        let a2 = 0, v2 = 0;
        for (let i = 0; i < hs.length; i++) { const a = src[i] * capShare(hs[i], z, o.volts, q), v = a * ohm[i]; a2 += a * a; v2 += v * v; }
        keep(0, a2, z); keep(1, v2, z);
      }
    }
  };
  // Half a percent of the impedance apart along each edge, which is narrow beside a capacitor's tolerance.
  edges.forEach((a, k) => {
    const b = edges[(k + 1) % edges.length], n = Math.max(1, Math.ceil(Math.hypot(b.r - a.r, b.x - a.x) / (0.005 * (Math.min(Math.hypot(a.r, a.x), Math.hypot(b.r, b.x)) || 1))));
    for (let j = 0; j <= n; j++) at(mix(a, b, j / n));
  });
  // Points that all but coincide are one.
  return best.reduce<Z[]>((found, { z }) => (found.some((w) => Math.hypot(w.r - z.r, w.x - z.x) <= 2e-3 * Math.hypot(z.r, z.x)) ? found : [...found, z]), []);
}
const mix = (a: Z, b: Z, t: number): Z => ({ r: a.r + (b.r - a.r) * t, x: a.x + (b.x - a.x) * t });

export const rss = (l: number[]) => Math.sqrt(l.reduce((a, b) => a + b * b, 0));
/** Orders past their limit, plus the two totals. */
const overOf = (orders: Order[], tddPct: number | null, thdvPct: number | null) => orders.filter((x) => x.over).length + (tddPct !== null && tddPct > TDD_MAX_PCT ? 1 : 0) + (thdvPct !== null && thdvPct > THDV_MAX_PCT ? 1 : 0);

/** Orders a plant's own loads usually add, which is why a resonance near one matters even without inverter current. */
const LOAD_ORDERS = [3, 5, 7, 11, 13, 17, 19, 23, 25];
/** Kvar at which the capacitor resonates with a reactance at order h. */
const tuned = (h: number, volts: number, x: number) => volts ** 2 / (h * h * x) / 1000;

/** Over every given network, and a switched capacitor bank off and at every step, each step anywhere within its
 * tolerance: the worst of each figure, and where the steps resonate. */
export function stepped(nets: HarmonicIn[], stepsKvar: number[]): Harmonics {
  const near = new Set<number>(), tags: Array<{ net: number; kvar: number }> = [];
  const all = nets.flatMap((o, net) => [0, ...stepsKvar].flatMap((kvar) => {
    const z = o.capZ ?? o.z, lo = kvar * (1 - CAP_TOL), hi = kvar * (1 + CAP_TOL), xs = [...(z ? [z.x] : []), ...(o.xs ?? [])].filter((x) => x > 0);
    if (kvar && xs.length) for (const h of LOAD_ORDERS) if (tuned(h, o.volts, Math.max(...xs)) <= hi * 1.1 && tuned(h, o.volts, Math.min(...xs)) >= lo / 1.1) near.add(h);
    const at = !kvar ? [0] : [kvar, ...bandKvar(z, o.volts, kvar, ordersOf(o))];
    return at.map((q) => { tags.push({ net, kvar }); return harmonics({ ...o, capKvar: q || undefined }); });
  }));
  const top = (v: Array<number | null>) => (v.some((x) => x === null) ? null : Math.max(...(v as number[])));
  const orders: Order[] = all[0].orders.map((x, i) => {
    const each = all.map((a) => a.orders[i]);
    return { ...x, amps: Math.max(...each.map((e) => e.amps)), pct: top(each.map((e) => e.pct)), vPct: top(each.map((e) => e.vPct)), over: each.some((e) => e.over), resonant: each.some((e) => e.resonant) };
  });
  const tddPct = top(all.map((a) => a.tddPct)), thdvPct = top(all.map((a) => a.thdvPct));
  const worst = tddPct === null ? { net: 0, kvar: 0 } : tags[all.findIndex((a) => a.tddPct === tddPct)];
  const nominal = stepsKvar.flatMap((kvar) => { const r = harmonics({ ...nets[0], capKvar: kvar }).resonance; return r === null ? [] : [{ kvar, order: r }]; });
  return { orders, tddPct, thdvPct, tddKvar: worst.kvar, tddBy: worst.net, near: [...near].sort((a, b) => a - b), resonant: orders.some((o) => o.resonant), resonance: nominal.at(-1)?.order ?? null, resonances: nominal, over: overOf(orders, tddPct, thdvPct) };
}

export function harmonics(o: HarmonicIn): Harmonics {
  const orders: Order[] = ordersOf(o).map((h) => {
    const source = sourceOf(o, h);
    const at = o.capZ ?? o.z, share = o.capKvar && at ? capShare(h, at, o.volts, o.capKvar) : 1, resonant = share > RESONANT && source > 0, amps = resonant ? source : source * share;
    const pct = o.ilA && !resonant ? (amps / o.ilA) * 100 : null, limitPct = currentLimitPct(h), vPct = o.z && !resonant ? ((amps * Math.hypot(o.z.r, o.z.x * h)) / (o.volts / Math.sqrt(3))) * 100 : null;
    return { h, amps, pct, limitPct, vPct, resonant, over: resonant || (pct !== null && pct > limitPct + 1e-9) || (vPct !== null && vPct > VH_MAX_PCT + 1e-9) };
  });
  const resonant = orders.some((x) => x.resonant), tddPct = o.ilA && orders.length && !resonant ? rss(orders.map((x) => x.pct!)) : null, thdvPct = o.z && orders.length && !resonant ? rss(orders.map((x) => x.vPct!)) : null;
  // Where the capacitor cancels the network's reactance.
  const res = o.capZ ?? o.z, resonance = o.capKvar && res && res.x > 0 ? Math.sqrt(o.volts ** 2 / (o.capKvar * 1000) / res.x) : null;
  return { orders, tddPct, thdvPct, resonance, resonances: resonance === null ? [] : [{ kvar: o.capKvar!, order: resonance }], tddKvar: o.capKvar ?? 0, tddBy: 0, near: [], resonant, over: overOf(orders, tddPct, thdvPct) };
}
