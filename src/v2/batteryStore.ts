// Battery results are derived data: kept in memory and in the browser under the inputs that made them, never in the
// design. Every screen reads them through useBattery, which also asks the engine again when the inputs change.
import { useEffect, useState, useSyncExternalStore } from "react";
import { engineNote } from "../engine/designKey";
import { useFullEngine } from "./account";
import { batteryResult, billNow, designedBattery, loadYearOf, needsEol, siteAc, studyKey, sweepCounts, type BatteryDesign, type BatteryResult, type Bill, type Study } from "./battery";
import { runStudy } from "./batteryRun";
import { assumptionsFrom, type Assumptions } from "./economics";
import { unitAt } from "./electrical";
import { readLoad } from "./load";
import type { PowerCalculatorData } from "../api";
import { readCalculator, readEconomics } from "./stored";
import type { StudioData } from "./useStudioData";

interface Entry { key: string; study: Study | null; step: string; error: string }
interface Active { key: string; ac: AbortController; done: Promise<void> }
const cache = new Map<string, Entry>(), listeners = new Set<() => void>(), running = new Map<string, Active>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** The Ekonomi assumptions as last typed or read, so an edit shows everywhere at once. */
const assumed = new Map<string, Assumptions>(), edited = new Set<string>();
// A read can answer with what was there before the save queued behind it, so it never replaces an edit.
const seeAssumptions = (project: string, a: Assumptions) => { if (!edited.has(project)) { assumed.set(project, a); emit(); } };
export const noteAssumptions = (project: string, a: Assumptions) => { edited.add(project); assumed.set(project, a); emit(); };
export const assumptionsNow = (project: string): Assumptions | null => assumed.get(project) ?? null;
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

interface Job { data: StudioData; design: BatteryDesign; bill: Bill; counts: number[] }
/** Computes what is not there yet. One run per project: newer inputs stop it, the same inputs wait for it. */
export async function ensure(job: Job): Promise<void> {
  const { data, design, bill, counts } = job, { project, layout, load } = data, run = data.engineResult;
  if (!project || !layout || !load || !run) return;
  const year = loadYearOf(load.calendarYear, design), key = studyKey(design, run, load.id, bill, year);
  const active = running.get(project.id);
  if (active?.key === key) {
    // Another size asked while this one runs: without the wait nothing would ever compute it.
    await active.done;
    return active.ac.signal.aborted || read(project.id)?.error ? undefined : ensure(job);
  }
  const had = read(project.id), study = had?.key === key ? had.study : null, chosen = Math.round(design.count);
  const todo = counts.filter((n) => !study?.rows.some((r) => r.count === n && (n !== chosen || !needsEol(design) || r.eol)));
  if (!todo.length) return;
  active?.ac.abort();
  const ac = new AbortController();
  const say = (step: string) => { if (!ac.signal.aborted) write(project.id, { key, study, step, error: "" }); };
  const done = (async () => {
    try {
      say("Menyiapkan");
      const next = await runStudy({ design, result: run, layout, load: await readLoad(project.id, load.id), loadId: load.id, bill, year, counts: todo, prior: study, onStep: say, signal: ac.signal });
      if (!ac.signal.aborted) write(project.id, { key, study: next, step: "", error: "" });
    } catch (e) {
      if (!ac.signal.aborted) write(project.id, { key, study, step: "", error: (e as Error).message || "Hitungan gagal." });
    } finally { if (running.get(project.id)?.ac === ac) running.delete(project.id); }
  })();
  running.set(project.id, { key, ac, done });
  return done;
}

const DEBOUNCE_MS = 1500;
export interface UseBattery { result: BatteryResult; assume: Assumptions | null; /** Also compute the other sizes. */ sweep: () => void; retry: () => void }
export function useBattery(data: StudioData): UseBattery {
  const { project, layout, load, design } = data, run = data.engineResult, full = useFullEngine();
  const d = designedBattery(layout), id = project?.id;
  const cached = useSyncExternalStore(subscribe, () => (id ? read(id) : null));
  const assume = useSyncExternalStore(subscribe, () => (id ? assumptionsNow(id) : null));
  const [calc, setCalc] = useState<{ id: string; data: PowerCalculatorData | null } | "failed" | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    if (!id || !d) return;
    readEconomics(id).then((e) => live && seeAssumptions(id, assumptionsFrom(e)), () => {});
    readCalculator(id).then((c) => live && setCalc({ id, data: c }), () => live && setCalc("failed"));
    return () => { live = false; };
  }, [id, !!d, tick]);
  const bill = calc === "failed" ? "failed" : calc && calc.id === id ? billNow(layout?.engine_inputs as Record<string, unknown> | undefined, calc.data, run ?? null) : null;
  const inverter = design.solution ? unitAt(design.solution, 0) : null;
  const result = batteryResult({
    design: d, site: siteAc(inverter), micro: !!design.micro, full, loadId: load?.id ?? null, measured: load?.measured ?? 0, fileYear: load?.calendarYear ?? null, run, bill, assume, cached,
    staleRun: run && layout ? engineNote(run, layout)?.title ?? null : null,
  });
  const key = d && run && load && bill && bill !== "failed" ? studyKey(d, run, load.id, bill, loadYearOf(load.calendarYear, d)) : "";
  const go = (counts: (b: BatteryDesign) => number[]) => { if (d && bill && bill !== "failed") void ensure({ data, design: d, bill, counts: counts(d) }); };
  // The chosen size follows the design by itself, a moment after the last change.
  useEffect(() => {
    if (result.state !== "pending" || !key) return;
    const t = setTimeout(() => go((b) => [Math.round(b.count)]), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [result.state, key, d?.count, !!d && needsEol(d)]);
  return {
    result, assume,
    sweep: () => go((b) => sweepCounts(b.count)),
    retry: () => {
      if (calc === "failed") { setCalc(null); setTick((n) => n + 1); }
      if (id && key) write(id, { key, study: cached?.key === key ? cached.study : null, step: "", error: "" });
    },
  };
}
