// Runs the sizes through the engine: the last "Hitung" input again, once without a battery and once per size.
import * as C from "../engine/client";
import { K_RANGE, tariffRow } from "../tariff";
import type { TariffSchedule } from "../engine/types/TariffSchedule";
import { layoutToScene } from "../engine/sceneAdapter";
import type { SimulationInput } from "../engine/types/SimulationInput";
import type { SavedLayout } from "../engine/layoutStore";
import type { EngineResultSummary } from "../engine/types/local";
import { DEFAULTS, needsEol, needsK, onK, typedK, requestInput, rowOf, studyKey, toSystem, usableOf, type BatteryDesign, type Bill, type Study, type StudyRow } from "./battery";
import type { LoadFile } from "./load";

export interface StudyJob {
  design: BatteryDesign; result: EngineResultSummary; layout: SavedLayout; load: LoadFile; loadId: string; bill: Bill; year: number | null;
  /** Sizes to compute now; `prior` holds those already computed from the same inputs. */ counts: number[]; prior: Study | null;
  onStep: (text: string) => void; signal: AbortSignal;
}
/** Highest kW of each month of a 365-day load, at the finest resolution the file has. */
export function monthPeaks(load: LoadFile): number[] {
  const series = load.fine ?? load.hourly, per = series.length / load.hourly.length;
  let at = 0;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].map((days) => {
    let top = 0;
    for (const end = at + days * 24 * per; at < end; at++) top = Math.max(top, (series[at] ?? 0) * per);
    return top;
  });
}

export async function runStudy({ design: d, result, layout, load, loadId, bill, year, counts, prior, onStep, signal }: StudyJob): Promise<Study> {
  const per = load.fine ? load.fine.length / load.hourly.length : 1;
  // The schedules the engine holds: to send it the customer's own K, and to check what it priced with.
  const all = (await (await C.engineFetch("tariffs", { signal })).json()) as TariffSchedule[];
  const withK = (k: number) => ({ schedules: all.filter((s) => s.golongan === tariffRow(bill.tariff, bill.kva)?.group)
    .map((s) => ({ ...s, k_factor_wbp: k, wbp_rate_idr_per_kwh: k * (s.lwbp_rate_idr_per_kwh ?? 0), components: s.components.filter((c) => c.field !== "k_factor_wbp") })) });
  const k = onK(bill) ? typedK(d) : null, own = k === null ? null : withK(k);
  const input = {
    ...requestInput(result, bill), ...(own ? { tariff: own } : {}), obstacles: [], bom_items: [], scene: layoutToScene(layout).scene,
    // Both runs get the same load at the same resolution, so their difference is the battery alone.
    consumption: { hourly_kwh: load.hourly, steps_per_hour: per, source: `Data meter ${load.name}`, ...(year ? { calendar_year: year } : {}), ...(load.fine ? { subhourly_kwh: load.fine } : {}) },
  } as unknown as SimulationInput;
  const query = { condition_set_id: result.condition_set_id };
  const offsetH = (result.output as any)?.weather?.utc_offset_h ?? load.utcOffsetH;
  const used = new Map<string, TariffSchedule>();
  let kvarh = !!prior?.kvarh;
  const run = async (battery: ReturnType<typeof toSystem> | null, tariff?: ReturnType<typeof withK>) => {
    const out = (await C.simulate({ ...input, ...(tariff ? { tariff } : {}), battery } as SimulationInput, query, { signal })).output as any;
    // A run at an end of the K range only answers the range; its schedules are not the ones being checked.
    if (!tariff) for (const v of out.tariff_versions ?? []) { const s = (own?.schedules ?? all).find((x) => x.id === v.tariff_id); if (s) used.set(s.id, s); }
    kvarh ||= (out.monthly_bills ?? []).some((m: any) => m.kvarh_charge_idr > 0);
    return out;
  };
  const chosen = Math.round(d.count), blackout = d.goal === "backup" && !!d.outage;
  let base = prior?.base, engine = prior?.engine ?? "", minutes = prior?.minutes ?? null;
  const rows: StudyRow[] = [...(prior?.rows ?? [])], warnings = new Set(prior?.warnings);
  const total = counts.length;
  // One at a time: the server is shared.
  // The engine was replaced since the kept answers: none of them may stand beside a new one.
  const stale = (out: any) => (out.engine_build ?? out.engine_version) !== engine;
  const again = () => runStudy({ design: d, result, layout, load, loadId, bill, year, counts: [...new Set([...rows.map((r) => r.count), ...counts])], prior: null, onStep, signal });
  const bare = async () => {
    onStep("Hitung tanpa baterai");
    const out = await run(null);
    engine = out.engine_build ?? out.engine_version;
    base = { simId: out.simulation_id, billIdr: out.post_solar_annual_pln_bill_idr, selfKwh: out.annual_self_consumed_kwh, exportKwh: out.annual_grid_export_kwh, savingIdr: out.annual_savings_idr, pvKwh: out.annual_p50_kwh, warnings: out.warnings ?? [] };
  };
  if (!base) await bare();
  for (const [i, n] of counts.entries()) {
    onStep(`${n} unit (${i + 1} dari ${total})`);
    let row = rows.find((r) => r.count === n);
    if (!row) {
      const out = await run(toSystem(d, n, offsetH));
      if (stale(out)) return again();
      row = { ...rowOf(n, out), usableKwh: usableOf(d, n) };
      for (const w of out.warnings ?? []) warnings.add(w);
      minutes = (out.peak_shaving ?? out.battery?.peak_shaving)?.resolution_minutes ?? minutes;
      if (blackout) {
        // A blackout is never a saving: this run only answers what was served and what was not.
        onStep(`${n} unit, saat padam`);
        const dark = await run(toSystem(d, n, offsetH, true));
        if (stale(dark)) return again();
        const seen = rowOf(n, dark);
        row = { ...row, unservedKwh: seen.unservedKwh, backedKwh: seen.backedKwh };
        for (const w of dark.warnings ?? []) warnings.add(w);
      }
    }
    if (needsK(d, bill) && n === chosen && !row.kEnds) {
      const ends: NonNullable<StudyRow["kEnds"]> = [];
      for (const at of K_RANGE) {
        onStep(`${n} unit pada K ${at}`);
        const bare = await run(null, withK(at)), with_ = await run(toSystem(d, n, offsetH), withK(at));
        if (stale(bare) || stale(with_)) return again();
        ends.push({ k: at, battery: bare.post_solar_annual_pln_bill_idr - with_.post_solar_annual_pln_bill_idr, pv: bare.annual_savings_idr });
      }
      row = { ...row, kEnds: ends };
    }
    if (needsEol(d) && n === chosen && !row.eol) {
      onStep(`${n} unit pada kapasitas akhir umur`);
      const worn = toSystem(d, n, offsetH);
      const old = await run({ ...worn, capacity_kwh: (worn.capacity_kwh * worn.eol_capacity_pct!) / 100 });
      if (stale(old)) return again();
      row = { ...row, eol: rowOf(n, old).months };
    }
    const at = rows.findIndex((r) => r.count === n);
    if (at < 0) rows.push(row); else rows[at] = row;
  }
  return { key: studyKey(d, result, loadId, bill, year), ranAt: new Date().toISOString(), engine, minutes, warnings: [...warnings], base: base!, loadPeakKw: monthPeaks(load), kvarh, rates: used.size ? [...used.values()] : (prior?.rates ?? []), rows: rows.sort((a, b) => a.count - b.count) };
}
