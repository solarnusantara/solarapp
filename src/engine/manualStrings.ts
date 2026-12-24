// The engine divides modules into strings by itself. When somebody has drawn the strings, its circuit is rewritten to those
// before the simulation, so the energy, the reports and the drawings talk about the same strings.
import type { ManualString } from "../electricalEngine";
import type { CircuitAutoResult } from "./types/local";

type Node = CircuitAutoResult["circuit"]["nodes"][number];
const ofType = <T extends Node["type"]>(nodes: Node[], type: T) => nodes.filter((n): n is Extract<Node, { type: T }> => n.type === type);

/** Null when the engine's plant has no place for one of the strings; the caller must say so. */
export function withManualStrings(r: CircuitAutoResult, strings: ManualString[]): CircuitAutoResult | null {
  const { nodes, conductors } = r.circuit, inverters = ofType(nodes, "inverter"), old = new Set(ofType(nodes, "string").map((n) => n.id));
  const module = new Map(ofType(nodes, "module").map((n) => [Number(/-m(\d+)$/.exec(n.id)?.[1]), n.id])), wire = conductors.find((c) => old.has(c.from_node));
  if (!wire) return null;
  const made: Array<{ id: string; inverter: string; mppt: string; modules: string[] }> = [];
  for (const [i, s] of strings.entries()) {
    const inv = inverters.find((n) => n.id === `inv-${s.inverter + 1}`), mppt = inv?.mppt_inputs[s.mppt - 1], modules = s.modules.map((id) => module.get(id));
    if (!inv || !mppt || modules.some((m) => !m)) return null;
    made.push({ id: `str-manual-${i + 1}`, inverter: inv.id, mppt: mppt.mppt_id, modules: modules as string[] });
  }
  const wired = new Set(made.flatMap((s) => s.modules)), loose = [...module.values()].filter((id) => !wired.has(id));
  const circuit = {
    ...r.circuit,
    nodes: [
      ...nodes.filter((n) => n.type !== "string").map((n) => (n.type === "inverter" ? { ...n, mppt_inputs: n.mppt_inputs.map((m) => ({ ...m, string_ids: made.filter((s) => s.inverter === n.id && s.mppt === m.mppt_id).map((s) => s.id) })) } : n)),
      ...made.map((s): Node => ({ type: "string", id: s.id, module_ids: s.modules })),
    ],
    conductors: [...conductors.filter((c) => !old.has(c.from_node)), ...made.map((s) => ({ ...wire, id: `cond-${s.id}`, from_node: s.id, to_node: s.inverter }))],
    positions: r.circuit.positions.filter((p) => !old.has(p.node_id)),
  };
  const stringing = r.stringing.map((rep, i) => {
    const mine = made.filter((s) => s.inverter === rep.inverter_id), strung = mine.reduce((a, s) => a + s.modules.length, 0), per = rep.total_module_count ? rep.total_dc_kwp / rep.total_module_count : 0;
    // Modules without a string belong to no inverter; they are listed once so the total still matches the layout.
    const left = i === r.stringing.length - 1 ? loose : [];
    return {
      ...rep, string_count: mine.length, strung_module_count: strung, total_module_count: strung + left.length, strung_dc_kwp: strung * per, total_dc_kwp: (strung + left.length) * per, unstrung_module_ids: left, issues: [],
      mppt_string_counts: (inverters.find((n) => n.id === rep.inverter_id)?.mppt_inputs ?? []).map((m) => mine.filter((s) => s.mppt === m.mppt_id).length),
      strings: mine.map((s) => ({ string_id: s.id, mppt_id: s.mppt, module_count: s.modules.length, module_ids: s.modules })),
    };
  });
  return { ...r, circuit, stringing, issues: [] };
}
