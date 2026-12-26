// The network as a single line, left to right: a busbar is a vertical stroke, a feeder a horizontal one. Screen and
// sheet place and word it from here, so they cannot tell different stories.
import { num } from "../format";
import { MV_CAP_MVA, V_MAX_PCT, V_MIN_PCT } from "./limits";
import { MV_VOLTS, type GridNode } from "./network";
import { faultVerdict, voltVerdict, type Flow, type Range, type Study } from "./study";
import { atMost, worstOf, type Verdict } from "./verdict";

/** How full something is, for its colour; the percentage is always written beside it. */
export type Load = "low" | "mid" | "high" | "over" | "none";
export const loadBand = (pct: number | null): Load => (pct === null ? "none" : pct > 100 ? "over" : pct >= 80 ? "high" : pct >= 60 ? "mid" : "low");
export const BANDS: Array<{ id: Load; label: string }> = [{ id: "low", label: "di bawah 60 %" }, { id: "mid", label: "60 sampai 80 %" }, { id: "high", label: "80 sampai 100 %" }, { id: "over", label: "di atas 100 %" }];

export interface DNode {
  id: string; /** More than one when a row of inverters is folded into one. */ ids: string[]; kind: GridNode["kind"]; col: number; row: number; /** Last row its busbar reaches. */ to: number;
  label: string; value: string; verdict: Verdict; busbar: { text: string; band: Load } | null;
}
export interface DEdge { id: string; from: string; kind: string; col: number; row: number; name: string; value: string; band: Load; pct: number | null; /** 1: towards the load, -1: back towards the source, 0: none. */ dir: -1 | 0 | 1 }
export interface Diagram { nodes: DNode[]; edges: DEdge[]; cols: number; rows: number }

/** On the drawing; what is missing is listed once beside it. */
export const UNKNOWN = "-";
/** A name in two parts is written on two lines rather than cut. */
export const twoLines = (name: string): [string, string] => { const i = name.indexOf(", "); return i < 0 ? [name, ""] : [name.slice(0, i), name.slice(i + 2)]; };
/** `range`: the hardest each node sees in the case shown; without it the flow itself is judged. */
export type Show = { flow: Flow | null; range?: Map<string, Range> | null } | { fault: true };

export function diagram(s: Study, show: Show, maxRows = 24, open: Set<number> = new Set()): Diagram {
  const all = s.net.nodes, inv = all.filter((n) => n.kind === "inverter"), fold = inv.length > maxRows;
  const nodes: DNode[] = [], edges: DEdge[] = [];
  const flow = "flow" in show ? show.flow : null, fault = "fault" in show, range = "flow" in show ? show.range : null;
  // One more decimal where rounding would put a failing figure on the limit itself.
  const volt = (v: number) => num(v, (v > V_MAX_PCT && v < V_MAX_PCT + 0.05) || (v < V_MIN_PCT && v > V_MIN_PCT - 0.05) ? 2 : 1), pct = (v: number) => `${volt(v)} %`;
  let row = 0, cols = 1;

  /** `group`: the inverters of one panel shown as one. */
  const value = (ids: string[]): { value: string; verdict: Verdict } => {
    if (fault) {
      const n = all.find((x) => x.id === ids[0])!, b = s.sc?.get(ids[0]);
      const kv = n.kind === "mv" ? s.mvKa : b?.ik3 ?? null;
      if (n.kind === "source") return { value: "", verdict: "belum" };
      return { value: kv === null ? UNKNOWN : `${s.scComplete || n.kind === "mv" ? "" : "≥ "}${num(kv, 1)} kA`, verdict: n.kind === "mv" ? atMost(s.mvMva, MV_CAP_MVA, s.basis.fault) : faultVerdict(n, b, s.basis.fault) };
    }
    const v = ids.map((id) => flow?.buses.get(id)?.vPct).filter((x): x is number => x !== undefined);
    if (!v.length) return { value: UNKNOWN, verdict: "belum" };
    const lo = Math.min(...v), hi = Math.max(...v);
    const verdict = worstOf(ids.map((id) => { const x = flow!.buses.get(id)?.vPct; return voltVerdict(range?.get(id) ?? (x === undefined ? undefined : { vMin: x, vMax: x, loadingPct: null, busbarPct: null }), s.basis.flow); }));
    return { value: hi - lo < 0.05 ? pct(hi) : `${volt(lo)} sampai ${pct(hi)}`, verdict };
  };
  const edge = (n: GridNode, ids: string[], at: number, col: number) => {
    const f = n.feed;
    if (!f) return;
    const b = ids.map((id) => flow?.buses.get(id)).filter((x) => !!x);
    const worst = b.length ? b.reduce((a, x) => ((x!.loadingPct ?? 0) > (a!.loadingPct ?? 0) ? x : a))! : null;
    const load = worst?.loadingPct ?? null, p = b.reduce((a, x) => a + x!.p, 0);
    const amps = worst ? (f.kind === "grid" && s.net.many ? worst.amps * (s.net.volts / MV_VOLTS) : worst.amps) : null;
    edges.push({
      id: n.id, from: n.parent!, kind: f.kind, col, row: at, name: ids.length > 1 ? `${ids.length} kabel inverter` : f.kind === "link" || (f.kind === "grid" && !f.sc.r && !f.sc.x) ? f.name : f.detail || f.name,
      value: fault ? (f.sc.r || f.sc.x ? `${num(Math.hypot(f.sc.r, f.sc.x) * 1000, 1)} mΩ` : "") : amps === null ? "" : `${ids.length > 1 ? "≤ " : ""}${num(amps, 0)} A${load === null ? "" : ` · ${num(load, 0)} %`}`,
      band: fault ? "none" : loadBand(load), pct: load, dir: fault || !b.length || Math.abs(p) < 0.05 ? 0 : p > 0 ? 1 : -1,
    });
  };
  const busbar = (ids: string[]) => {
    const p = flow?.buses.get(ids[0])?.busbarPct ?? null;
    return p === null ? null : { text: `Busbar ${num(p, 0)} %`, band: loadBand(p) };
  };

  const walk = (n: GridNode, col: number) => {
    const at = row, kids = all.filter((x) => x.parent === n.id), folded = fold && kids.length > 1 && kids.every((x) => x.kind === "inverter") && !open.has(n.panel ?? 0);
    cols = Math.max(cols, col + 1);
    const node: DNode = { id: n.id, ids: [n.id], kind: n.kind, col, row: at, to: at, label: n.label, ...value([n.id]), busbar: busbar([n.id]) };
    nodes.push(node);
    edge(n, [n.id], at, col);
    if (folded) {
      const ids = kids.map((x) => x.id);
      nodes.push({ id: `fold-${n.panel ?? 0}`, ids, kind: "inverter", col: col + 1, row: at, to: at, label: `${kids[0].label} sampai ${kids.at(-1)!.label}`, ...value(ids), busbar: null });
      edge(kids[0], ids, at, col + 1);
      edges.at(-1)!.id = `fold-${n.panel ?? 0}`;
      cols = Math.max(cols, col + 2);
      row++;
      return;
    }
    if (!kids.length) { row++; return; }
    for (const k of kids) {
      // Room between one transformer and the next.
      if (k.kind === "trafo" && k !== kids[0]) row += 0.5;
      node.to = row;
      walk(k, col + 1);
    }
  };
  walk(all.find((n) => n.parent === null)!, 0);
  return { nodes, edges, cols, rows: row };
}
