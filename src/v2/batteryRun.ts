// Runs the sizes through the engine: the last "Hitung" input again, once without a battery and once per size.
import * as C from "../engine/client";
import { layoutToScene } from "../engine/sceneAdapter";
import type { SimulationInput } from "../engine/types/SimulationInput";
import type { SavedLayout } from "../engine/layoutStore";
import type { EngineResultSummary } from "../engine/types/local";
import { DEFAULTS, rowOf, studyKey, toSystem, type BatteryDesign, type Study, type StudyRow } from "./battery";
import type { LoadFile } from "./load";

export interface StudyJob {
  design: BatteryDesign; result: EngineResultSummary; layout: SavedLayout; load: LoadFile; loadId: string;
  /** Sizes to compute now; `prior` holds those already computed from the same inputs. */ counts: number[]; prior: Study | null;
  onStep: (text: string) => void; signal: AbortSignal;
}
export async function runStudy({ design: d, result, layout, load, loadId, counts, prior, onStep, signal }: StudyJob): Promise<Study> {
  const per = load.fine ? load.fine.length / load.hourly.length : 1;
  const input = {
    ...result.input, obstacles: [], bom_items: [], scene: layoutToScene(layout).scene,
    ...(result.circuit_auto?.circuit ? { circuit: result.circuit_auto.circuit } : {}),
    // Both runs get the same load at the same resolution, so their difference is the battery alone.
    consumption: { hourly_kwh: load.hourly, steps_per_hour: per, source: `Data meter ${load.name}`, ...(load.fine ? { subhourly_kwh: load.fine } : {}) },
  } as unknown as SimulationInput;
  const query = { condition_set_id: result.condition_set_id }, total = counts.length + (prior ? 0 : 1);
  const offsetH = (result.output as any)?.weather?.utc_offset_h ?? load.utcOffsetH;
  const run = async (battery: ReturnType<typeof toSystem> | null) => (await C.simulate({ ...input, battery }, query, { signal })).output as any;
  let base = prior?.base, engine = prior?.engine ?? "", done = 0;
  if (!base) {
    onStep(`Hitung tanpa baterai (1 dari ${total})`);
    const out = await run(null);
    engine = out.engine_version;
    base = { simId: out.simulation_id, billIdr: out.post_solar_annual_pln_bill_idr, selfKwh: out.annual_self_consumed_kwh, exportKwh: out.annual_grid_export_kwh, savingIdr: out.annual_savings_idr, pvKwh: out.annual_p50_kwh };
    done = 1;
  }
  const rows: StudyRow[] = [...(prior?.rows ?? [])], warnings = new Set(prior?.warnings);
  let minutes = prior?.minutes ?? null;
  // One at a time: the server is shared.
  for (const [i, n] of counts.entries()) {
    onStep(`${n} unit (${i + done + 1} dari ${total})`);
    const out = await run(toSystem(d, n, offsetH));
    rows.push(rowOf(n, out, d.unit.rtePct ?? DEFAULTS.rtePct));
    for (const w of out.warnings ?? []) warnings.add(w);
    minutes = (out.peak_shaving ?? out.battery?.peak_shaving)?.resolution_minutes ?? minutes;
  }
  return { key: studyKey(d, result, loadId), ranAt: new Date().toISOString(), engine, minutes, warnings: [...warnings], base, rows: rows.sort((a, b) => a.count - b.count) };
}
