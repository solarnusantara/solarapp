import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../api";
import type { Project } from "../api";
import type { ElectricalDesignConfig } from "../electricalEngine";
import { getEngineState } from "../engine/client";
import { useLayoutSession, type LayoutSession } from "../collab/session";
import { loadLayout, type SavedLayout } from "../engine/layoutStore";
import type { EngineResultSummary } from "../engine/types/local";
import { useCatalogVersion } from "../pvDatabase";
import { buildSimRequest, deriveDesign, type StudioDesign } from "./design";
import { engineNote } from "../engine/designKey";
import { energyFromEngine, energyFromHourly, reportEnergy, withOverrides, type Energy } from "./energy";
import { reportMeta } from "./report";
import { loadUsedComponents } from "../catalogSearch";
import { fetchStoredConditions, sharedOverrides } from "../reports/shared";
import type { ConditionSetSettings } from "../gisSolarService";
import { useCalc } from "./calc";
import { isHeld, onRelease } from "./hold";
import { collectWarnings, type Warning } from "./warnings";
import { ruleWarnings } from "./roof/warn";
import { LOSS_FIELDS, localLosses, lossesOf, type ProjectLosses } from "./losses";
import { weatherOf } from "./weather";
import { knownSim, simKey, simulate } from "./simulate";
import { loadOf, readLoad, selfUse, selfUseOf, totalOf, type LoadChoice, type LoadFile, type SelfUse } from "./load";
import { shadingPlan, type PlanesInput, type Shading } from "./shading";

export type Status = "idle" | "loading" | "ok" | "error";
export interface StudioData {
  project: Project | null;
  layout: SavedLayout | null;
  layoutStatus: Status;
  design: StudioDesign;
  engineResult: EngineResultSummary | null;
  energy: Energy | null;
  /** `energy` with the PR an engineer set for the report. Everything handed to the client uses this one. */
  forReport: Energy | null;
  energyStatus: Status;
  /** The hourly simulation behind `energy`; null when the linked engine supplied it. */
  sim: api.HourlySimResponse | null;
  /** What was asked of the simulation, also while the engine supplies the energy. */
  simRequest: api.HourlySimRequest | null;
  /** Measured load of the building, when somebody uploaded it. */
  load: LoadChoice | null;
  /** Production in `forReport` set against that load; null without load or without hourly production. */
  selfUse: SelfUse | null;
  losses: ProjectLosses;
  shading: Shading;
  /** Every loss assumption was set for this project. */
  conditionSaved: boolean;
  warnings: Warning[];
  /** Linked engine design, if any; the per-hour engine reports hang off it. */
  engineDesignId: string | null;
  retry: () => void;
  session: LayoutSession | null;
  /** Changes only the electrical part of the stored layout. Resolves to an error message, or null when saved. */
  saveElectrical: (patch: Partial<ElectricalDesignConfig>) => Promise<string | null>;
}

/** Production against the measured load: from the engine when it ran with this load, otherwise hour by hour here. */
export function selfUseFor(e: Energy, engine: EngineResultSummary | null, sim: api.HourlySimResponse | null, load: LoadChoice, file: LoadFile | null): SelfUse | null {
  if (engine) {
    const made = Number(engine.output.annual_p50_kwh), used = Number(engine.output.annual_self_consumed_kwh);
    if (engine.load_id !== load.id || !(made > 0) || !(used >= 0)) return null;
    // Another PR than the one Hitung ran with: more sun is partly exported, less sun is used at least in proportion.
    // Without its hours only that lower limit is certain, so that is what is counted.
    const f = e.p50Kwh / made, s = selfUseOf(load.kwh, used * Math.min(1, f), e.p50Kwh);
    return Math.abs(f - 1) > 1e-6 ? { ...s, atLeast: true } : s;
  }
  if (!sim?.hourlyAcKwh || sim.utcOffsetH === undefined || !file || !(totalOf(sim.hourlyAcKwh) > 0)) return null;
  // The hours leave 29 February out, so they are scaled to the yearly figure on screen.
  const f = e.p50Kwh / totalOf(sim.hourlyAcKwh);
  return selfUse(sim.hourlyAcKwh.map((v) => v * f), sim.utcOffsetH, file);
}

const NONE: Warning[] = [];
export function useStudioData(project: Project | null, active: string): StudioData {
  const id = project?.id ?? null;
  const catalogVersion = useCatalogVersion();
  const session = useLayoutSession(id);
  useEffect(() => session?.presence({ at: active }), [session, active]);
  const [layout, setLayout] = useState<{ id: string | null; data: SavedLayout | null; status: Status }>({ id: null, data: null, status: "idle" });
  const [engine, setEngine] = useState<{ id: string | null; data: EngineResultSummary | null; designId: string | null; done: boolean }>({ id: null, data: null, designId: null, done: false });
  const [sim, setSim] = useState<{ key: string | null; data: api.HourlySimResponse | null; status: Status }>({ key: null, data: null, status: "idle" });
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!id || !session) return;
    let live = true;
    setLayout((s) => (s.id === id ? { ...s, status: "loading" } : { id, data: null, status: "loading" }));
    // An empty server document can still have a local draft from before the project was synced.
    session.open()
      // open() keeps answering with the first document it read; edits made since are in session.doc.
      .then((first) => session.doc ?? first)
      .then((doc) => (doc && Object.keys(doc).length ? (doc as SavedLayout) : loadLayout(id)))
      .then((data) => live && setLayout({ id, data, status: "ok" }));
    // During a drag only the newest document is kept; it is taken up just after the release, together with the final save.
    let waiting: SavedLayout | null = null, timer = 0;
    const release = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { if (waiting && !isHeld()) { const data = waiting; waiting = null; setLayout({ id, data, status: "ok" }); } }, 60); };
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.projectId !== id) return;
      if (isHeld() || waiting) { waiting = d.layout; if (!isHeld()) release(); } else setLayout({ id, data: d.layout, status: "ok" });
    };
    window.addEventListener(api.LAYOUT_SAVED_EVENT, onSaved);
    const stop = onRelease(release);
    return () => { live = false; stop(); window.clearTimeout(timer); window.removeEventListener(api.LAYOUT_SAVED_EVENT, onSaved); };
  }, [id, session, tick]);

  // The engine is run from the layout screen, so look again whenever the tab changes.
  useEffect(() => {
    if (!id) return;
    const ac = new AbortController();
    getEngineState(id, ac.signal)
      .then((s) => !ac.signal.aborted && setEngine({ id, data: s.helio_last_result ?? null, designId: s.helio_design_id ?? null, done: true }))
      .catch(() => !ac.signal.aborted && setEngine((s) => (s.id === id && s.done ? s : { id, data: null, designId: null, done: true })));
    return () => ac.abort();
  }, [id, active, tick]);

  const current = layout.id === id ? layout.data : null;
  useEffect(() => { void loadUsedComponents(current); }, [current]);
  const design = useMemo(() => deriveDesign(current, project), [current, project, catalogVersion]);
  const [stored, setStored] = useState<{ id: string; data: ConditionSetSettings | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void fetchStoredConditions(id).then((data) => live && setStored({ id, data }));
    return () => { live = false; };
  }, [id]);
  const losses = useMemo(() => lossesOf(current, id ? localLosses(id) ?? (stored?.id === id ? stored.data : null) : null), [current, id, stored]);
  const condition = losses.condition, conditionSaved = losses.own.size === LOSS_FIELDS.length;

  const engineReady = engine.id === id && engine.done;
  const engineResult = engineReady ? engine.data : null;
  // A run of another design, or one without its inputs, must not stand as this project's energy.
  const setAside = useMemo(() => engineNote(engineResult, current), [engineResult, current]);
  const engineEnergy = useMemo(() => (setAside ? null : energyFromEngine(engineResult, condition, losses.own)), [engineResult, setAside, condition, losses]);

  // A percentage somebody typed for this project goes before the calculation.
  const plan = useMemo(() => shadingPlan(current, design), [current, design]);
  // Every save makes a new document; the same key means the same answer.
  const asked = useRef<PlanesInput | null>(null);
  if (plan.state !== "ready") asked.current = null; else if (asked.current?.key !== plan.input.key) asked.current = plan.input;
  const planes = useCalc("planes", "planes", asked.current), shadePending = plan.state === "ready" && !planes.fresh;
  const shading = useMemo<Shading>(() => (plan.state !== "ready" ? plan : { state: "ok", planes: planes.fresh ? planes.value! : [] }), [plan.state === "ready" ? null : plan, planes.fresh, planes.value]);
  const shade = shading.state === "ok" && !losses.own.has("shadingLossPct") ? shading.planes : null;
  const load = loadOf(current), loadId = load?.id ?? null;
  const [loadFile, setLoadFile] = useState<{ id: string; data: LoadFile } | null>(null);
  useEffect(() => {
    if (!id || !loadId) return;
    let live = true;
    readLoad(id, loadId).then((data) => live && setLoadFile({ id: loadId, data }), () => {});
    return () => { live = false; };
  }, [id, loadId, tick]);
  const lastReq = useRef<{ id: string | null; req: api.HourlySimRequest | null }>({ id: null, req: null });
  const req = useMemo(() => {
    // Until the shade is known the previous numbers stay, marked as old: a request without it would give too much energy.
    if (shadePending) return lastReq.current.id === id ? lastReq.current.req : null;
    const r = layout.id === id && layout.status === "ok" ? buildSimRequest(design, condition, shade) : null;
    return r && loadId ? { ...r, includeHourly: true } : r;
  }, [design, condition, shade, shadePending, layout.id, layout.status, id, loadId]);
  lastReq.current = { id, req };
  const weatherId = weatherOf(current)?.id ?? null;
  const key = req && engineReady && !engineEnergy ? simKey(req, weatherId) : null;
  const reqRef = useRef({ req, id, weatherId });
  reqRef.current = { req, id, weatherId };
  useEffect(() => {
    if (!key) return;
    const hit = knownSim(key);
    if (hit) { setSim({ key, data: hit, status: "ok" }); return; }
    let live = true;
    // Keep the previous numbers while the new ones are computed; the footer marks them as old.
    setSim((s) => ({ key, data: s.data, status: "loading" }));
    const timer = window.setTimeout(async () => {
      const now = reqRef.current;
      const res = await simulate(now.id!, now.req!, now.weatherId);
      if (live) setSim({ key, data: res, status: res ? "ok" : "error" });
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, tick]);

  // Never show another project's numbers.
  useEffect(() => { setSim({ key: null, data: null, status: "idle" }); }, [id]);

  const energy = useMemo(
    () => {
      if (engineEnergy) return engineEnergy;
      const hourly = key ? energyFromHourly(sim.data, condition, losses.own, !!shade) : null;
      return hourly && withOverrides(hourly, sharedOverrides(current));
    },
    [engineEnergy, key, sim.data, losses, shade, current],
  );
  const forReport = useMemo(() => energy && reportEnergy(energy, reportMeta(current).pr), [energy, current]);
  const use = useMemo(() => {
    if (!forReport || !load) return null;
    return selfUseFor(forReport, engineEnergy ? engineResult : null, sim.key === key ? sim.data : null, load, loadFile?.id === load.id ? loadFile.data : null);
  }, [forReport, load?.id, loadFile, engineEnergy, engineResult, sim, key]);
  const energyStatus: Status = engineEnergy ? "ok" : shadePending ? "loading" : key ? (sim.key === key ? sim.status : "loading") : id && (!engineReady || layout.status === "loading") ? "loading" : "idle";
  const settled = layout.id === id && layout.status === "ok";
  // The full look at every limit grows with the roof, so it is done beside the page; the previous list stays until then.
  const look = useMemo(() => (id && settled ? { id, layout: current, project, catalogVersion } : null), [id, settled, current, project, catalogVersion]);
  const checks = useCalc("checks", "checks", look), overHere = checks.value && (checks.of as typeof look)?.id === id ? checks.value : NONE;
  const warnings = useMemo(
    () => (id && settled ? [...collectWarnings({ design, energy, energyFailed: energyStatus === "error", losses, shading, engine: setAside, projectId: id }), ...ruleWarnings(layout.data, design), ...overHere] : []),
    [overHere, id, settled, design, energy, energyStatus, losses, shading, setAside, layout.data],
  );

  const saveElectrical = useCallback(async (patch: Partial<ElectricalDesignConfig>) => {
    if (!id || !design.config) return "Gambar modul di layout lebih dulu.";
    if (!session?.doc) return "Layout belum terbaca dari server. Perubahan belum disimpan.";
    // Only what was chosen is stored. Storing the suggestion along with it would freeze the inverter while the roof still changes.
    const chosen = patch.inverterId || design.inverterChosen ? { ...design.config, manualModulesPerString: null } : {};
    const ok = await session.patch((doc) => ({ ...doc, electricalConfig: { ...chosen, ...doc.electricalConfig, ...patch } }));
    return ok ? null : session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.";
  }, [id, session, design.config]);

  return { simRequest: req, load, selfUse: use, sim: key ? sim.data : null, engineDesignId: engineReady ? engine.designId : null, saveElectrical, session, project, losses, shading, layout: current, layoutStatus: layout.id === id ? layout.status : "loading", design, engineResult, energy, forReport, energyStatus, conditionSaved, warnings, retry };
}
