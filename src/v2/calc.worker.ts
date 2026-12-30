import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES } from "../pvDatabase";
import { JOBS, type Kind } from "./calcJobs";

/** `catalog` comes along when it changed since the last job: the worker has a copy of its own. */
export interface Ask { n: number; kind: Kind; input: unknown; catalog?: { modules: typeof AUTHENTIC_PV_MODULES; inverters: typeof AUTHENTIC_INVERTERS } }
export type Answer = { n: number; value: unknown } | { n: number; error: string };

const post = (a: Answer) => (self as unknown as Worker).postMessage(a);
self.onmessage = (e: MessageEvent<Ask>) => {
  const { n, kind, input, catalog } = e.data;
  if (catalog) { AUTHENTIC_PV_MODULES.splice(0, Infinity, ...catalog.modules); AUTHENTIC_INVERTERS.splice(0, Infinity, ...catalog.inverters); }
  try { post({ n, value: (JOBS[kind] as (i: unknown) => unknown)(input) }); } catch (err) { post({ n, error: String((err as Error)?.message ?? err) }); }
};
