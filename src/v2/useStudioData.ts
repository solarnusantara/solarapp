import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../api";
import type { Project } from "../api";
import type { ElectricalDesignConfig } from "../electricalEngine";
import { getEngineState } from "../engine/client";
import { useLayoutSession, type LayoutSession } from "../collab/session";
import { loadLayout, type SavedLayout } from "../engine/layoutStore";
import type { EngineResultSummary } from "../engine/types/local";
import { CONDITION_SET_SAVED_EVENT, hasSavedConditionSet, loadProjectConditionSet } from "../gisSolarService";
import { useCatalogVersion } from "../pvDatabase";
import { buildSimRequest, deriveDesign, type StudioDesign } from "./design";
import { energyFromEngine, energyFromHourly, type Energy } from "./energy";
import { collectWarnings, type Warning } from "./warnings";
import { loadWeather, weatherOf } from "./weather";

export type Status = "idle" | "loading" | "ok" | "error";
export interface StudioData {
  project: Project | null;
  layout: SavedLayout | null;
  layoutStatus: Status;
  design: StudioDesign;
  engineResult: EngineResultSummary | null;
  energy: Energy | null;
  energyStatus: Status;
  /** The hourly simulation behind `energy`; null when the linked engine supplied it. */
  sim: api.HourlySimResponse | null;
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
  const [condTick, setCondTick] = useState(0);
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

  useEffect(() => {
    const bump = () => setCondTick((t) => t + 1);
    window.addEventListener(CONDITION_SET_SAVED_EVENT, bump);
    return () => window.removeEventListener(CONDITION_SET_SAVED_EVENT, bump);
  }, []);

  const current = layout.id === id ? layout.data : null;
  const design = useMemo(() => deriveDesign(current, project), [current, project, catalogVersion]);
  const condition = useMemo(() => loadProjectConditionSet(id ?? "default"), [id, condTick]);
  const conditionSaved = useMemo(() => hasSavedConditionSet(id ?? "default"), [id, condTick]);

  const engineReady = engine.id === id && engine.done;
  const engineResult = engineReady ? engine.data : null;
  const engineEnergy = useMemo(() => energyFromEngine(engineResult), [engineResult]);

  const req = useMemo(() => (layout.id === id && layout.status === "ok" ? buildSimRequest(design, condition) : null), [design, condition, layout.id, layout.status, id]);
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
      if (res) simCache.set(key, res);
      if (live) setSim({ key, data: res, status: res ? "ok" : "error" });
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, tick]);

  // Never show another project's numbers.
  useEffect(() => { setSim({ key: null, data: null, status: "idle" }); }, [id]);

  const energy = useMemo(
    () => engineEnergy ?? (key ? energyFromHourly(sim.data, condition, conditionSaved) : null),
    [engineEnergy, key, sim.data, condition, conditionSaved],
  );
  const energyStatus: Status = engineEnergy ? "ok" : key ? (sim.key === key ? sim.status : "loading") : id && (!engineReady || layout.status === "loading") ? "loading" : "idle";
  const settled = layout.id === id && layout.status === "ok";
  const warnings = useMemo(
    () => (id && settled ? collectWarnings({ design, energy, energyFailed: energyStatus === "error", conditionSaved }) : []),
    [id, settled, design, energy, energyStatus, conditionSaved],
  );

  const saveElectrical = useCallback(async (patch: Partial<ElectricalDesignConfig>) => {
    if (!id || !design.config) return "Gambar modul di layout lebih dulu.";
    if (!session?.doc) return "Layout belum terbaca dari server. Perubahan belum disimpan.";
    const ok = await session.patch((doc) => ({ ...doc, electricalConfig: { ...design.config, ...doc.electricalConfig, ...patch } }));
    return ok ? null : session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.";
  }, [id, session, design.config]);

  return { sim: key ? sim.data : null, engineDesignId: engineReady ? engine.designId : null, saveElectrical, session, project, layout: current, layoutStatus: layout.id === id ? layout.status : "loading", design, engineResult, energy, energyStatus, conditionSaved, warnings, retry };
}
