// The circuit helio simulates for a microinverter project. helio's own `/mlpe` builder pools every unit into one collector
// inverter sized at DC × efficiency, so no unit can ever clip. Here units keep their own AC power. Units on one roof with
// the same number of modules see the same sun in this engine (shading is averaged per roof), so each such group is one
// inverter node of their summed power: clipping is the same as per unit, and hundreds of nodes, which the server does not
// finish, are avoided. The conversion efficiency is applied once, by the condition set (`inverter_efficiency_pct`), so
// there is deliberately no MLPE node, which would apply it a second time.
import type { Circuit, CircuitNode, Conductor, Scene } from "./types";
import type { MicroPlant } from "../v2/mlpe";

const STRING = 18;

export function microCircuit(scene: Scene, m: MicroPlant, moduleName: string): Circuit {
  const bySegment = new Map<string, string[]>();
  for (const x of scene.modules) { const l = bySegment.get(x.field_segment_id); if (l) l.push(x.id); else bySegment.set(x.field_segment_id, [x.id]); }
  const nodes: CircuitNode[] = [{ type: "pcc", id: "pcc-micro", grid_voltage_v: m.vac, grid_frequency_hz: 50 }], conductors: Conductor[] = [];
  let group = 0;
  // A unit never spans two roofs, the same rule as the branches on the drawings.
  for (const [segment, ids] of bySegment) {
    const full = Math.floor(ids.length / m.per) * m.per;
    for (const [mine, per] of [[ids.slice(0, full), m.per], [ids.slice(full), ids.length - full]] as const) {
      if (!mine.length) continue;
      const inv = `micro-${++group}`, units = mine.length / per;
      for (const id of mine) {
        nodes.push({ type: "module", id, model_name: moduleName, field_segment_id: segment, peak_power_wp: m.module.wp, v_mp_v: m.module.vmp, i_mp_a: m.module.imp, v_oc_v: m.module.voc, i_sc_a: m.module.isc, temp_coeff_v_oc_pct_per_c: m.module.tempCoeffVoc, temp_coeff_p_max_pct_per_c: m.module.tempCoeffPmax });
      }
      // One string per module makes the server too slow to answer. The engine averages sun over a roof and does not model
      // series mismatch, so how the modules of a group are wired inside this file does not change a figure.
      const strings: string[] = [];
      for (let i = 0; i < mine.length; i += STRING) { const id = `${inv}-s${strings.length + 1}`; strings.push(id); nodes.push({ type: "string", id, module_ids: mine.slice(i, i + STRING) }); }
      // The real voltage window of a unit is checked against its datasheet on the String screen; here it must not bite.
      nodes.push({ type: "inverter", id: inv, model_name: `${units} x ${m.model || "Mikroinverter"}`, nominal_ac_power_kw: (units * m.unitW) / 1000, v_mppt_min_v: 0, v_mppt_max_v: 1500, max_dc_voltage_v: 1500, requires_optimizer: false, // Strings on one input must be equally long: the shorter last one gets its own.
        mppt_inputs: [mine.length - (mine.length % STRING), mine.length % STRING].flatMap((n, i) => (n ? [{ mppt_id: `${inv}-in-${i + 1}`, string_ids: i ? strings.slice(-1) : strings.slice(0, Math.floor(mine.length / STRING)) }] : [])) });
      // Length 0 = not routed here, so helio takes the project's AC loss instead of inventing a cable.
      conductors.push({ id: `${inv}-ac`, conductor_type: "ac_home_run", from_node: inv, to_node: "pcc-micro", length_m: 0, material: "copper", cross_section_mm2: 4, num_conductors: 3 });
    }
  }
  return { schema_version: 2, wiring_zones: [], nodes, conductors, positions: [] };
}
