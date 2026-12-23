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
import { collectWarnings, type Warning } from "./warnings";
import { LOSS_FIELDS, localLosses, lossesOf, type ProjectLosses } from "./losses";
import { loadWeather, weatherOf } from "./weather";
import { shadingOf, type Shading } from "./shading";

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

/** Same request, same answer: moving between tabs must not run the simulation again. */
const simCache = new Map<string, api.HourlySimResponse>();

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
      .then((doc) => (doc && Object.keys(doc).length ? (doc as SavedLayout) : loadLayout(id)))
      .then((data) => live && setLayout({ id, data, status: "ok" }));
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.projectId === id) setLayout({ id, data: d.layout, status: "ok" });
    };
    window.addEventListener(api.LAYOUT_SAVED_EVENT, onSaved);
    return () => { live = false; window.removeEventListener(api.LAYOUT_SAVED_EVENT, onSaved); };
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
  useEffect(() => loadUsedComponents(current), [current]);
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
  const shading = useMemo(() => shadingOf(current, design), [current, design]);
  const shade = shading.state === "ok" && !losses.own.has("shadingLossPct") ? shading.planes : null;
  const req = useMemo(() => (layout.id === id && layout.status === "ok" ? buildSimRequest(design, condition, shade) : null), [design, condition, shade, layout.id, layout.status, id]);
  const weatherId = weatherOf(current)?.id ?? null;
  const key = req && engineReady && !engineEnergy ? JSON.stringify([req, weatherId]) : null;
  const reqRef = useRef({ req, id, weatherId });
  reqRef.current = { req, id, weatherId };
  useEffect(() => {
    if (!key) return;
    const hit = simCache.get(key);
    if (hit) { setSim({ key, data: hit, status: "ok" }); return; }
    let live = true;
    // Keep the previous numbers while the new ones are computed; the footer marks them as old.
    setSim((s) => ({ key, data: s.data, status: "loading" }));
    const timer = window.setTimeout(async () => {
      const now = reqRef.current;
      const weather = now.weatherId ? await loadWeather(now.id!, now.weatherId).catch(() => null) : undefined;
      let res = weather === null ? null : await api.runHourlySimulation({ ...now.req!, weather });
      // Numbers from other weather than the project chose are worse than no numbers.
      if (weather && res && res.weatherName !== weather.name) res = null;
      if (res && res.planes !== now.req!.planes!.length) res = null;
      if (res) simCache.set(key, res);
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
  const energyStatus: Status = engineEnergy ? "ok" : key ? (sim.key === key ? sim.status : "loading") : id && (!engineReady || layout.status === "loading") ? "loading" : "idle";
  const settled = layout.id === id && layout.status === "ok";
  const warnings = useMemo(
    () => (id && settled ? collectWarnings({ design, energy, energyFailed: energyStatus === "error", losses, shading, engine: setAside }) : []),
    [id, settled, design, energy, energyStatus, losses, shading, setAside],
  );

  const saveElectrical = useCallback(async (patch: Partial<ElectricalDesignConfig>) => {
    if (!id || !design.config) return "Gambar modul di layout lebih dulu.";
    if (!session?.doc) return "Layout belum terbaca dari server. Perubahan belum disimpan.";
    // Only what was chosen is stored. Storing the suggestion along with it would freeze the inverter while the roof still changes.
    const chosen = patch.inverterId || design.inverterChosen ? { ...design.config, manualModulesPerString: null } : {};
    const ok = await session.patch((doc) => ({ ...doc, electricalConfig: { ...chosen, ...doc.electricalConfig, ...patch } }));
    return ok ? null : session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.";
  }, [id, session, design.config]);

  return { sim: key ? sim.data : null, engineDesignId: engineReady ? engine.designId : null, saveElectrical, session, project, losses, shading, layout: current, layoutStatus: layout.id === id ? layout.status : "loading", design, engineResult, energy, forReport, energyStatus, conditionSaved, warnings, retry };
}
