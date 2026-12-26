// Load flow of a radial three-phase network, balanced, by backward and forward sweep. Each node carries the branch
// that feeds it, so the network is a tree and nothing else.
export interface Branch { /** Ohm per phase on the node's side. */ r: number; x: number; /** Ideal ratio in front of the impedance, for a transformer tap: 1,025 raises the voltage 2,5 %. */ boost?: number }
export interface LfNode { id: string; /** Empty for the source. */ parent: string | null; feed?: Branch; /** Three-phase power taken here, kW and kvar. Negative gives. */ p?: number; q?: number; /** Shunt susceptance per phase, S: a capacitor bank. */ b?: number }
export interface LfBus { /** Line to line, volt. */ v: number; angle: number; /** Current in the feeding branch, A, and the power arriving through it (negative: it leaves towards the source). */ amps: number; p: number; q: number; lossKw: number; lossKvar: number }
export interface LfResult { buses: Map<string, LfBus>; converged: boolean; iterations: number; lossKw: number; lossKvar: number }

type C = [number, number];
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]], sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], k = (a: C, f: number): C => [a[0] * f, a[1] * f];
const conj = (a: C): C => [a[0], -a[1]], abs = (a: C) => Math.hypot(a[0], a[1]);
const div = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return k(mul(a, conj(b)), 1 / d); };

/** Parents before children, whatever order the nodes came in. */
export function ordered<T extends { id: string; parent: string | null }>(nodes: T[]): T[] {
  const kids = new Map<string | null, T[]>();
  for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const out = [...(kids.get(null) ?? [])];
  for (let i = 0; i < out.length; i++) out.push(...(kids.get(out[i].id) ?? []));
  if (out.length !== nodes.length) throw new Error("network is not one tree");
  return out;
}

/** `volts`: line to line voltage held at the source. */
export function loadFlow(nodes: LfNode[], volts: number, maxIterations = 100): LfResult {
  const list = ordered(nodes), at = new Map(list.map((n, i) => [n.id, i])), parent = list.map((n) => (n.parent === null ? -1 : at.get(n.parent)!));
  const E: C = [volts / Math.sqrt(3), 0];
  const v: C[] = [];
  list.forEach((n, i) => { v[i] = parent[i] < 0 ? E : k(v[parent[i]], n.feed?.boost ?? 1); });
  const amps: C[] = list.map(() => [0, 0]);
  let iterations = 0, converged = false;
  const currents = () => {
    list.forEach((n, i) => {
      amps[i] = n.p || n.q ? conj(div([((n.p ?? 0) * 1000) / 3, ((n.q ?? 0) * 1000) / 3], v[i])) : [0, 0];
      if (n.b) amps[i] = add(amps[i], mul([0, n.b], v[i]));
    });
    for (let i = list.length - 1; i > 0; i--) if (parent[i] >= 0) amps[parent[i]] = add(amps[parent[i]], k(amps[i], list[i].feed?.boost ?? 1));
  };
  while (iterations < maxIterations && !converged) {
    iterations++;
    currents();
    let worst = 0;
    for (let i = 0; i < list.length; i++) {
      if (parent[i] < 0) continue;
      const f = list[i].feed, next = sub(k(v[parent[i]], f?.boost ?? 1), mul([f?.r ?? 0, f?.x ?? 0], amps[i]));
      worst = Math.max(worst, abs(sub(next, v[i])));
      v[i] = next;
    }
    if (!Number.isFinite(worst)) break;
    converged = worst < abs(E) * 1e-9;
  }
  currents();
  const buses = new Map<string, LfBus>();
  let lossKw = 0, lossKvar = 0;
  list.forEach((n, i) => {
    const s = k(mul(v[i], conj(amps[i])), 3 / 1000), a = abs(amps[i]), pl = (3 * a * a * (n.feed?.r ?? 0)) / 1000, ql = (3 * a * a * (n.feed?.x ?? 0)) / 1000;
    lossKw += pl; lossKvar += ql;
    buses.set(n.id, { v: abs(v[i]) * Math.sqrt(3), angle: (Math.atan2(v[i][1], v[i][0]) * 180) / Math.PI, amps: a, p: s[0], q: s[1], lossKw: pl, lossKvar: ql });
  });
  return { buses, converged, iterations, lossKw, lossKvar };
}
