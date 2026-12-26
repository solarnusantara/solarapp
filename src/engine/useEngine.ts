// Orchestration hook: link -> scene sync -> weather -> circuit/auto -> simulate -> report -> cache.
// Never throws to the UI: every failure lands in `error` (standalone dev => "Engine Helio tidak
// tersedia"). Pure data movement; all numbers come from helio.
import { useCallback, useEffect, useRef, useState } from "react";
import { designKey } from "./designKey";
import * as C from "./client";
import { buildSimulationInput, nearestRegion } from "./inputBuilder";
import { designedBattery, loadYearOf, warningTexts } from "../v2/battery";
import { layoutToScene, type AdapterWarning } from "./sceneAdapter";
import { choiceFromDataset, planWeather, weatherRefOf } from "./weather";
import { mergeConditions, shadeNote, wantedConditions, type AppliedConditions } from "./projectConditions";
import { localLosses, lossesOf } from "../v2/losses";
import { fetchStoredConditions } from "../reports/shared";
import { deriveDesign } from "../v2/design";
import { unequalMppts } from "../v2/electrical";
import { conversionOf, decidedByMlpe, type Conversion, type MicroPlant } from "../v2/mlpe";
import { microCircuit } from "./microCircuit";
import { withManualStrings } from "./manualStrings";
import { loadOf, readLoad } from "../v2/load";
import type { SavedLayout } from "./layoutStore";
import type {
  CircuitAutoRequest, CircuitAutoResult, ComponentSku, EngineInputs, EngineLink, EngineResultSummary, EngineStateResponse, WeatherChoice,
} from "./types/local";
import type { Scene } from "./types";

export type EngineStatus = "idle" | "loading" | "unavailable" | "unlinked" | "ready" | "linking" | "running" | "error";

export interface EngineHook {
  status: EngineStatus;
  step: string;
  state: EngineStateResponse | null;
  link: EngineLink | null;
  result: EngineResultSummary | null;
  warnings: string[];
  errors: string[];
  error: string | null;
  circuit: CircuitAutoResult | null;
  refresh: () => Promise<void>;
  run: () => Promise<boolean>;
  buildCircuit: () => Promise<boolean>;
  cancel: () => void;
}

export const toLink = (s: EngineStateResponse | null): EngineLink | null =>
  s?.helio_design_id && s.helio_project_id && s.helio_condition_set_id && s.helio_project_slug
    ? { helio_project_slug: s.helio_project_slug, helio_project_id: s.helio_project_id, helio_design_id: s.helio_design_id, helio_condition_set_id: s.helio_condition_set_id }
    : null;

const fmtAdapter = (w: AdapterWarning) => `[${w.code}] ${w.message}`;

const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/**
 * Body for helio `circuit/auto`, or `null` when no module/inverter is picked, or `{ error }` when
 * an input is missing. Exactly one of inverter_count / target_dc_ac; both site temperatures with
 * their source (helio returns 422 temperature_basis_missing otherwise, and we never invent one).
 */
export function circuitRequest(inputs: Partial<EngineInputs>): CircuitAutoRequest | null | { error: string } {
  if (!inputs.module_characterization_id || !inputs.inverter_characterization_id) return null;
  const count = numOrNull(inputs.inverter_count);
  const dcac = numOrNull(inputs.target_dc_ac);
  if ((count === null) === (dcac === null)) return { error: "Isi tepat satu: jumlah inverter atau target DC/AC." };
  const tMin = numOrNull(inputs.t_min_c), tMinSrc = strOrNull(inputs.t_min_source);
  const tMax = numOrNull(inputs.t_amb_max_c), tMaxSrc = strOrNull(inputs.t_amb_max_source);
  if (tMin === null || tMax === null || !tMinSrc || !tMaxSrc) {
    return { error: "Isi suhu minimum sel dan suhu ambien maksimum situs, masing-masing beserta sumbernya." };
  }
  const manual = inputs.string_length_method === "manual";
  const nMin = numOrNull(inputs.string_len_min), nMax = numOrNull(inputs.string_len_max);
  if (manual && (nMin === null || nMax === null || nMin < 1 || nMax < nMin || !strOrNull(inputs.string_len_source))) {
    return { error: "Panjang string manual: isi minimum, maksimum (min ≤ maks) dan sumbernya." };
  }
  return {
    module_characterization_id: inputs.module_characterization_id,
    inverter_characterization_id: inputs.inverter_characterization_id,
    inverter_count: count, target_dc_ac: dcac,
    string_length_method: manual ? "manual" : null,
    manual_min: manual ? nMin : null, manual_max: manual ? nMax : null, routing: null,
    t_min_c: tMin, t_min_source: tMinSrc, t_amb_max_c: tMax, t_amb_max_source: tMaxSrc,
    noct_c: numOrNull(inputs.noct_c), ac_voltage_v: numOrNull(inputs.ac_voltage_v),
  };
}

/**
 * With optimisers the design strings can be longer than the module voltage allows, because optimisers hold the string
 * voltage down. The engine adds up module voltages and would clip such a string, so it gets lengths the voltage allows.
 * `vocColdV` is one module at the coldest temperature.
 */
export function stringInputs(conv: Conversion, inputs: Partial<EngineInputs>, vocColdV?: number, maxDcV?: number): Partial<EngineInputs> {
  const most = conv.kind === "optimiser" && vocColdV && maxDcV ? Math.floor(maxDcV / vocColdV) : 0, max = numOrNull(inputs.string_len_max), min = numOrNull(inputs.string_len_min);
  if (inputs.string_length_method !== "manual" || !most || max === null || min === null || max <= most) return inputs;
  return { ...inputs, string_len_max: most, string_len_min: Math.min(min, most) };
}

/**
 * The circuit with the module electronics in it. Microinverters replace it altogether. Optimisers keep the string circuit
 * and get one node for all of them, from which the engine takes their efficiency.
 */
function withMlpe(conv: Conversion, scene: Scene, moduleName: string | undefined, strings: CircuitAutoResult | null): CircuitAutoResult | null {
  if (conv.kind === "micro") return { circuit: microCircuit(scene, conv.plant, moduleName || "Modul"), stringing: [], issues: [] } as unknown as CircuitAutoResult;
  if (conv.kind !== "optimiser" || !strings) return strings;
  const node = { type: "mlpe" as const, id: "optimisers", mlpe_type: "optimizer", efficiency_pct: conv.effPct, module_ids: strings.circuit.nodes.filter((n) => n.type === "module").map((n) => n.id), verified: false, override_limits: false };
  // The engine calls a node with no path to the grid orphaned: the link has no length, so it costs nothing.
  const inverter = strings.circuit.nodes.find((n) => n.type === "inverter" || n.type === "hybrid_inverter")?.id;
  const link = { id: "optimisers-link", conductor_type: "string" as const, from_node: node.id, to_node: inverter ?? node.id, length_m: 0, material: "copper" as const, cross_section_mm2: 4, num_conductors: 2 };
  return { ...strings, circuit: { ...strings.circuit, nodes: [...strings.circuit.nodes, node], conductors: [...strings.circuit.conductors, link] } };
}

export function useEngine(args: {
  projectId: string | null;
  projectName: string;
  getLayout: () => SavedLayout | null;
}): EngineHook {
  const { projectId, projectName, getLayout } = args;
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [step, setStep] = useState("");
  const [state, setState] = useState<EngineStateResponse | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [circuit, setCircuit] = useState<CircuitAutoResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Named in the engine's refusals, which only say "Inverter".
  const inverterName = useRef<string | undefined>(undefined);

  const fail = useCallback((e: unknown) => {
    setError(C.engineErrorMessage(e, inverterName.current));
    setStep("");
    setStatus(C.isUnavailable(e) ? "unavailable" : "error");
  }, []);

  const refresh = useCallback(async () => {
    if (!projectId) { setStatus("idle"); return; }
    setStatus("loading"); setError(null);
    try {
      const s = await C.getEngineState(projectId);
      setState(s);
      setStatus(toLink(s) ? "ready" : "unlinked");
    } catch (e) {
      // 404 from the server (not the vite fallback) = project unknown to erpsonus or never linked.
      if (e instanceof C.EngineError && e.status === 404 && e.code !== "engine_unavailable") { setState(null); setStatus("unlinked"); return; }
      fail(e);
    }
  }, [projectId, fail]);

  useEffect(() => { void refresh(); return () => abortRef.current?.abort(); }, [refresh]);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  /** link (idempotent) + scene sync. Returns what later steps need, or null after setting an error. */
  const prepare = useCallback(async (signal: AbortSignal) => {
    if (!projectId) { setError("Proyek belum tersimpan di server."); setStatus("error"); return null; }
    const layout = getLayout();
    if (!layout) { setErrors(["Layout belum dimuat."]); setStatus("error"); return null; }
    // Busy from the first step, so a second click cannot start a second run.
    setStatus("linking");
    const adapter = layoutToScene(layout);
    setWarnings(adapter.warnings.map(fmtAdapter));
    setStep("Memeriksa site referensi");
    const sites = await C.getSites(signal);
    const regionId = adapter.latitude !== null && adapter.longitude !== null
      ? nearestRegion(adapter.latitude, adapter.longitude, sites) : null;
    const design = deriveDesign(layout, null), conv = conversionOf(design);
    if (conv.kind === "unknown") { setErrors([`Isi ${conv.missing.map((m) => m.text).join(", ")}.`]); setStatus("error"); setStep(""); return null; }
    let inputs = (layout.engine_inputs ?? {}) as Partial<EngineInputs>;
    // The microinverters are the inverter: a string inverter picked earlier must not lend them its curve.
    if (conv.kind === "micro") inputs = { ...inputs, inverter_ac_kw: (conv.plant.units * conv.plant.unitW) / 1000, inverter_sku_id: undefined, inverter_characterization_id: undefined };
    // An unreadable library entry leaves the check to the engine.
    const part = (id?: string) => (id ? C.getSku(id, signal).catch(() => null) : Promise.resolve(null));
    const [mod, invSku] = await Promise.all([part(inputs.module_characterization_id ? inputs.module_sku_id : undefined), part(inputs.inverter_sku_id)]);
    inverterName.current = invSku ? `${invSku.manufacturer} ${invSku.model}` : undefined;
    const built = buildSimulationInput({ projectName, adapter, inputs, regionId, nameplateW: mod?.nameplate_w });
    if (!built.input) { setErrors(built.errors); setStatus("error"); setStep(""); setError(null); return null; }
    setErrors([]);

    setStep("Menghubungkan ke SolarApp Engine Studio");
    let link = toLink(state);
    if (!link) {
      link = await C.linkProject(projectId, { project_name: projectName, client_name: inputs.client_name?.trim() || null, sim_input: built.input });
      await refresh();
    }
    setStep("Menyinkronkan geometri (scene)");
    await C.saveSceneWithRetry(link.helio_design_id, adapter.scene, signal);
    return { layout, link, input: built.input, adapter, inputs, design, conv, sites, regionId: regionId as string, key: designKey(layout) };
  }, [projectId, projectName, getLayout, state, refresh]);

  const buildCircuit = useCallback(async () => {
    const ac = new AbortController(); abortRef.current = ac;
    setError(null);
    try {
      const p = await prepare(ac.signal);
      if (!p) return false;
      if (p.conv.kind === "micro") {
        setCircuit(withMlpe(p.conv, p.adapter.scene, p.design.module?.model, null)); setStatus("ready"); setStep("");
        return true;
      }
      const req = circuitRequest(p.inputs);
      if (!req || "error" in req) {
        setErrors([req ? req.error : "Pilih modul dan inverter (beserta karakterisasinya) dulu."]);
        setStatus("error"); setStep(""); return false;
      }
      setStep("Membuat sirkuit (SolarApp Engine)");
      const res = await C.autoCircuit(p.link.helio_design_id, req, ac.signal);
      setCircuit(res);
      setStatus("ready"); setStep("");
      return true;
    } catch (e) { fail(e); return false; }
  }, [prepare, fail]);

  const run = useCallback(async () => {
    const ac = new AbortController(); abortRef.current = ac;
    setError(null); setCircuit(null);
    try {
      const now = getLayout(), uneven = now ? unequalMppts(deriveDesign(now, null)) : [];
      if (uneven.length) {
        setErrors([`String di MPPT yang sama harus sama panjang. Perbaiki di menu String: ${uneven.slice(0, 4).join(", ")}${uneven.length > 4 ? `, dan ${uneven.length - 4} MPPT lain` : ""}.`]);
        setStatus("error"); return false;
      }
      const p = await prepare(ac.signal);
      if (!p) return false;
      const micro: MicroPlant | null = p.conv.kind === "micro" ? p.conv.plant : null;
      const req = micro ? null : circuitRequest(stringInputs(p.conv, p.inputs, p.design.solution?.vocColdPerMod, p.design.solution?.inverter.maxDcVoltageV));
      if (req && "error" in req) { setErrors([req.error]); setStatus("error"); setStep(""); return false; }
      const all = [...p.adapter.warnings.map(fmtAdapter)];
      if (p.conv.kind === "optimiser") all.push("[OPTIMISER] Mesin hitung tidak memodelkan pengaturan tegangan oleh optimiser. Energi dihitung dengan string yang tidak melebihi batas tegangan modul, ditambah efisiensi optimiser. Susunan string di gambar tetap mengikuti optimiser.");

      // Weather: the source picked in the weather panel wins (series -> multi-year IAV/P90). Only when
      // nothing is picked does the run fetch a PVGIS TMY at the project point, or NASA POWER at the same
      // point when PVGIS does not answer; if both fail, the condition set keeps helio's labelled reference site.
      const choice = p.inputs.weather_choice ?? null;
      let auto: WeatherChoice | null = null;
      if (!weatherRefOf(choice)) {
        setStep("Mengambil cuaca PVGIS");
        try {
          const site = p.sites.find((s) => s.id === p.regionId);
          if (site) {
            const at = { lat: p.input.latitude, lon: p.input.longitude, utc_offset_h: site.utc_offset_h };
            try { auto = choiceFromDataset((await C.createPvgisWeather({ ...at, name: projectName }, ac.signal)).dataset); }
            catch (e) {
              if (e instanceof C.EngineError && e.code === "aborted") throw e;
              setStep("PVGIS tidak menjawab, mengambil cuaca NASA POWER");
              auto = choiceFromDataset((await C.createNasaPowerWeather(at, ac.signal)).dataset);
              all.push(`[WEATHER_NASA] PVGIS tidak menjawab. Dipakai ${auto.label} di titik proyek.`);
            }
          }
        } catch (e) {
          if (e instanceof C.EngineError && e.code === "aborted") throw e;
          all.push(`[WEATHER_FALLBACK] PVGIS dan NASA POWER tidak menjawab (${C.engineErrorMessage(e)}). Simulasi memakai cuaca kota acuan ${p.regionId}.`);
        }
      }
      const plan = planWeather(choice, auto);
      // helio rejects weather_*_id together with condition_set_id, so the weather goes into the set.
      if (plan.ref) {
        setStep("Menerapkan sumber cuaca");
        try { await C.setConditionSetWeather(p.link.helio_condition_set_id, plan.ref, ac.signal); }
        catch (e) {
          if (plan.mode === "auto" && !(e instanceof C.EngineError && e.code === "aborted")) {
            all.push(`[WEATHER_FALLBACK] Cuaca titik proyek tidak bisa diterapkan (${C.verbatimError(e)}); simulasi memakai cuaca tersimpan di condition set.`);
            plan.used = null;
          } else throw e; // a source the engineer picked is never swapped silently
        }
      }

      setStep("Menerapkan rugi-rugi proyek");
      const losses = lossesOf(p.layout, localLosses(projectId as string) ?? await fetchStoredConditions(projectId as string));
      const [stored, builtIn] = await Promise.all([C.getConditionSet(p.link.helio_condition_set_id, ac.signal), C.getConditionDefaults(p.link.helio_project_id, ac.signal)]);
      const merged = mergeConditions(stored.params, wantedConditions(losses.condition, p.inputs.racking, builtIn.params, p.conv, state?.helio_last_result?.conditions_applied), builtIn.params, state?.helio_last_result?.conditions_applied,
        [...(micro ? ["inverter_efficiency_pct"] : []), ...decidedByMlpe(p.conv).map((k) => (k === "mismatchLossPct" ? "mismatch" : "dc_wiring"))]);
      if (merged.changed) await C.putConditionSet(p.link.helio_condition_set_id, merged.params, undefined, ac.signal);
      const applied: AppliedConditions = merged.applied;
      if (merged.kept.length) all.push(`[LOSSES_BY_HAND] Diisi sendiri di Asumsi simulasi, jadi tidak mengikuti proyek: ${merged.kept.join(", ")}.`);
      const shade = shadeNote(losses.own.has("shadingLossPct") ? losses.condition.shadingLossPct ?? null : null);
      if (shade) all.push(shade);

      let circuitRes: CircuitAutoResult | null = null;
      // Strings drawn for optimisers are as long as the optimisers allow, which the engine cannot model (stringInputs).
      const drawn = p.conv.kind === "optimiser" ? undefined : p.design.solution?.manualStrings;
      if (!req && drawn) all.push("[MANUAL_STRINGS_SKIPPED] String yang disusun sendiri tidak ikut dihitung, karena modul atau inverter proyek ini belum ada di perpustakaan perhitungan. Pilih tipe yang ada di sana, atau unggah berkasnya.");
      if (req) {
        setStep("Membuat sirkuit (SolarApp Engine)");
        circuitRes = await C.autoCircuit(p.link.helio_design_id, req, ac.signal);
        if (drawn) {
          const own = withManualStrings(circuitRes, drawn);
          if (own) { await C.putCircuit(p.link.helio_design_id, own.circuit, ac.signal); circuitRes = own; all.push(`[MANUAL_STRINGS] Memakai ${drawn.length} string yang disusun sendiri di menu String.`); }
          else all.push("[MANUAL_STRINGS_SKIPPED] Susunan string manual tidak cocok dengan jumlah inverter atau MPPT di perhitungan ini, jadi string dibagi otomatis.");
        }
        if (p.conv.kind === "optimiser") circuitRes = withMlpe(p.conv, p.adapter.scene, p.design.module?.model, circuitRes);
        setCircuit(circuitRes);
        for (const i of circuitRes!.issues ?? []) all.push(`[${i.code}] ${i.message}`);
      }
      if (micro) {
        circuitRes = withMlpe(p.conv, p.adapter.scene, p.design.module?.model, null);
        setCircuit(circuitRes);
        all.push("[MICRO] Tiap mikroinverter dihitung sebagai inverter sendiri: dipotong per unit, efisiensi datasheet dipakai satu kali. Siaga malam dan bayangan antar modul seri tidak dimodelkan.");
      }

      setStep("Menjalankan simulasi 8760 jam");
      setStatus("running");
      // helio's simulate only uses the circuit carried in the input; circuit/auto stores it on the
      // design but does not inject it. Without this the run falls back to the lump plant (one
      // inverter per plane, AC = inverter_ac_kw per plane) and gives badly wrong clipping/AC.
      const measured = loadOf(p.layout), load = measured && await readLoad(projectId as string, measured.id).catch(() => { throw new Error("Data beban proyek tidak terbaca dari server. Coba lagi, atau lepas datanya di Kalkulator daya."); });
      const year = load ? loadYearOf(load.calendarYear, designedBattery(p.layout)) : null;
      const simInput = {
        ...p.input, ...(circuitRes?.circuit ? { circuit: circuitRes.circuit as typeof p.input.circuit } : {}),
        ...(load ? { consumption: { hourly_kwh: load.hourly, steps_per_hour: 1, source: `Data meter ${load.name}`, ...(year ? { calendar_year: year } : {}) } } : {}),
      };
      const sim = await C.simulate(simInput, { condition_set_id: p.link.helio_condition_set_id }, { signal: ac.signal, onStatus: (s) => setStep(`Simulasi: ${s}`) });
      for (const w of sim.warnings) all.push(w === "LOAD_CALENDAR_YEAR_MISSING" ? `[${w}] ${warningTexts([w])[0]} Unggah ulang data beban satu tahun kalender, atau isi tahunnya di Baterai.` : w);

      let report: Awaited<ReturnType<typeof C.createReport>> | null = null;
      setStep("Membuat laporan");
      try { report = await C.createReport(sim.output.simulation_id, { design_id: p.link.helio_design_id }, ac.signal); }
      catch (e) {
        if (e instanceof C.EngineError && e.code === "aborted") throw e;
        all.push(`[REPORT_FAILED] ${C.verbatimError(e)}`);
      }

      const sku = async (id?: string): Promise<ComponentSku | null> => { if (!id) return null; try { return await C.getSku(id, ac.signal); } catch { return null; } };
      const { scene, obstacles, bom_items, ...inputNoScene } = p.input; void scene; void obstacles; void bom_items;
      const summary: EngineResultSummary = {
        engine_version: sim.output.engine_version,
        ran_at: new Date().toISOString(),
        simulation_id: sim.output.simulation_id,
        report_id: (report?.report?.id as string | undefined) ?? null,
        design_id: p.link.helio_design_id,
        condition_set_id: p.link.helio_condition_set_id,
        output: C.slimOutput(sim.output),
        production: (report?.production as EngineResultSummary["production"]) ?? null,
        input: inputNoScene,
        warnings: all,
        weather_used: plan.used,
        circuit_auto: circuitRes,
        design_key: p.key,
        conditions_applied: applied,
        load_id: measured?.id ?? null,
        ...(p.conv.kind !== "string" && { mlpe: p.conv.kind as "micro" | "optimiser", set_by_mlpe: decidedByMlpe(p.conv) }),
        components: { module: await sku(p.inputs.module_sku_id), inverter: await sku(p.inputs.inverter_sku_id) },
      };
      setStep("Menyimpan hasil");
      await C.saveEngineResult(projectId as string, summary, summary.engine_version);
      setWarnings(all);
      await refresh();
      setStep("");
      return true;
    } catch (e) { fail(e); return false; }
  }, [prepare, getLayout, fail, refresh, projectId, projectName, state]);

  return {
    status, step, state, link: toLink(state), result: state?.helio_last_result ?? null,
    warnings, errors, error, circuit, refresh, run, buildCircuit, cancel,
  };
}
