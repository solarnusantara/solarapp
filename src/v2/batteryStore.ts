// Battery results are derived data: kept in memory and in the browser under the inputs that made them, never in the
// design. Every screen reads them through useBattery, which also asks the engine again when the inputs change.
import { useEffect, useState, useSyncExternalStore } from "react";
import { engineNote } from "../engine/designKey";
import { useFullEngine } from "./account";
import { batteryResult, designedBattery, siteAc, studyKey, sweepCounts, type BatteryDesign, type BatteryResult, type Study } from "./battery";
import { runStudy } from "./batteryRun";
import { assumptionsFrom, type Assumptions } from "./economics";
import { unitAt } from "./electrical";
import { readLoad } from "./load";
import { readEconomics } from "./stored";
import type { StudioData } from "./useStudioData";

interface Entry { key: string; study: Study | null; step: string; error: string }
const cache = new Map<string, Entry>(), listeners = new Set<() => void>(), running = new Map<string, AbortController>();
const slot = (project: string) => `sonus.battery.${project}`;
const emit = () => listeners.forEach((f) => f());
const read = (project: string): Entry | null => {
  let e = cache.get(project) ?? null;
  if (!e) {
    try { const s = JSON.parse(localStorage.getItem(slot(project)) ?? "null"); if (s?.key && s.study) cache.set(project, (e = { key: s.key, study: s.study, step: "", error: "" })); } catch { /* a broken copy is computed again */ }
  }
  return e;
};
const write = (project: string, e: Entry) => {
  cache.set(project, e);
  if (e.study) try { localStorage.setItem(slot(project), JSON.stringify({ key: e.key, study: e.study })); } catch { /* memory is enough */ }
  emit();
};

interface Job { data: StudioData; design: BatteryDesign; counts: number[] }
/** Computes the sizes that are not there yet. One run per project; newer inputs stop the older run. */
async function ensure({ data, design, counts }: Job): Promise<void> {
  const { project, layout, load } = data, run = data.engineResult;
  if (!project || !layout || !load || !run) return;
  const key = studyKey(design, run, load.id), had = read(project.id), study = had?.key === key ? had.study : null;
  const todo = counts.filter((n) => !study?.rows.some((r) => r.count === n));
  if (!todo.length || running.has(`${project.id}/${key}`)) return;
  for (const [k, ac] of running) if (k.startsWith(`${project.id}/`)) { ac.abort(); running.delete(k); }
  const ac = new AbortController();
  running.set(`${project.id}/${key}`, ac);
  const say = (step: string) => { if (!ac.signal.aborted) write(project.id, { key, study, step, error: "" }); };
  try {
    say("Menyiapkan");
    const next = await runStudy({ design, result: run, layout, load: await readLoad(project.id, load.id), loadId: load.id, counts: todo, prior: study, onStep: say, signal: ac.signal });
    if (!ac.signal.aborted) write(project.id, { key, study: next, step: "", error: "" });
  } catch (e) {
    if (!ac.signal.aborted) write(project.id, { key, study, step: "", error: (e as Error).message || "Hitungan gagal." });
  } finally { if (running.get(`${project.id}/${key}`) === ac) running.delete(`${project.id}/${key}`); }
}

const DEBOUNCE_MS = 1500;
export interface UseBattery { result: BatteryResult; assume: Assumptions | null; /** Also compute the other sizes. */ sweep: () => void; retry: () => void }
export function useBattery(data: StudioData): UseBattery {
  const { project, layout, load, design } = data, run = data.engineResult, full = useFullEngine();
  const d = designedBattery(layout);
  const cached = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => (project ? read(project.id) : null));
  const [assume, setAssume] = useState<Assumptions | null>(null);
  useEffect(() => {
    let live = true;
    if (project && d) readEconomics(project.id).then((e) => live && setAssume(assumptionsFrom(e)), () => {});
    return () => { live = false; };
  }, [project?.id, !!d]);
  const inverter = design.solution ? unitAt(design.solution, 0) : null;
  const result = batteryResult({
    design: d, site: siteAc(inverter), micro: !!design.micro, full, loadId: load?.id ?? null, run, assume, cached,
    staleRun: run && layout ? engineNote(run, layout)?.title ?? null : null,
  });
  const key = d && run && load ? studyKey(d, run, load.id) : "";
  // The chosen size follows the design by itself, a moment after the last change.
  useEffect(() => {
    if (result.state !== "pending" || !d) return;
    const t = setTimeout(() => void ensure({ data, design: d, counts: [Math.round(d.count)] }), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [result.state, key, d?.count]);
  return {
    result, assume,
    sweep: () => { if (d) void ensure({ data, design: d, counts: sweepCounts(d.count) }); },
    retry: () => { if (d && project) { write(project.id, { key, study: cached?.key === key ? cached.study : null, step: "", error: "" }); } },
  };
}
