// Runs the heavy calculations away from the page, so drawing never waits for them however large the roof is.
// Each lane has a worker of its own and holds one job at a time: while it runs, only the newest request waits behind it.
import { useEffect, useState } from "react";
import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, CATALOG_UPDATED_EVENT } from "../pvDatabase";
import type { Answer, Ask } from "./calc.worker";
import { JOBS, type Input, type Kind, type Output } from "./calcJobs";

/** `segment` and `map` both ask for losses, of one roof and of all; they must not push each other out. */
export type Lane = "checks" | "planes" | "segment" | "map";
interface Job { kind: Kind; input: unknown; done: (v: unknown) => void; fail: (e: Error) => void }
interface Slot { worker: Worker | null; catalog: number; running: Job | null; next: Job | null }

let catalog = 1, count = 0;
if (typeof window !== "undefined") window.addEventListener(CATALOG_UPDATED_EVENT, () => { catalog++; });
const slots = new Map<Lane, Slot>();
/** A worker that could not start will not start the next time either (an old browser, a page kept offline without its file). */
let without = typeof Worker === "undefined";

/** The answer is `null` when a newer request of the same lane took its place. */
export function calc<K extends Kind>(lane: Lane, kind: K, input: Input<K>): Promise<Output<K> | null> {
  return new Promise((done, fail) => {
    let s = slots.get(lane);
    if (!s) slots.set(lane, (s = { worker: null, catalog: 0, running: null, next: null }));
    s.next?.done(null);
    s.next = { kind, input, done: done as Job["done"], fail };
    if (!s.running) start(s);
  });
}

function start(s: Slot) {
  const job = (s.running = s.next);
  s.next = null;
  if (!job) return;
  const end = (f: () => void) => { s.running = null; f(); start(s); };
  // Without a worker the page does the work itself, after it has drawn.
  const here = () => window.setTimeout(() => { let v: unknown; try { v = (JOBS[job.kind] as (i: unknown) => unknown)(job.input); } catch (e) { end(() => job.fail(e as Error)); return; } end(() => job.done(v)); }, 0);
  if (without) { here(); return; }
  const lost = () => { without = true; s.worker?.terminate(); s.worker = null; here(); };
  try {
    if (!s.worker) { s.worker = new Worker(new URL("./calc.worker.ts", import.meta.url), { type: "module" }); s.catalog = 0; }
    const n = ++count, ask: Ask = { n, kind: job.kind, input: job.input };
    if (s.catalog !== catalog) { ask.catalog = { modules: AUTHENTIC_PV_MODULES, inverters: AUTHENTIC_INVERTERS }; s.catalog = catalog; }
    s.worker.onmessage = (e: MessageEvent<Answer>) => { const a = e.data; if (a.n === n) end(() => ("error" in a ? job.fail(new Error(a.error)) : job.done(a.value))); };
    s.worker.onerror = lost;
    s.worker.postMessage(ask);
  } catch { lost(); }
}

/** The last answer and what it was asked with; `fresh` when that is the present input. Keep `input` the same object while nothing changed. */
export function useCalc<K extends Kind>(lane: Lane, kind: K, input: Input<K> | null): { value: Output<K> | null; of: Input<K> | null; fresh: boolean } {
  const [last, setLast] = useState<{ value: Output<K>; of: Input<K> } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  useEffect(() => {
    if (!input) return;
    let live = true;
    calc(lane, kind, input).then((value) => { if (live && value !== null) setLast({ value, of: input }); }, (e: Error) => live && setFailed(e));
    return () => { live = false; };
  }, [lane, kind, input]);
  // As loud as when it was worked out while drawing the screen: the screen's own error message takes over.
  if (failed) throw failed;
  return { value: last?.value ?? null, of: last?.of ?? null, fresh: !!input && last?.of === input };
}
