// A step can be filled in without anybody having looked at it. Approval is a person's decision about the data as it was.
import type { SavedLayout } from "../engine/layoutStore";
import { STEPS, stepOf, type StepId } from "./steps";
import type { StudioData } from "./useStudioData";
import { LEVELS, ofLevel, tally, type Warning } from "./warnings";

export interface Approval { by: string; at: string; key: string }
export type StepState = "empty" | "filled" | "approved" | "changed";
export interface StepInfo { state: StepState; /** Open warnings that are solved in this step. */ open: Warning[]; approval: Approval | null; key: string }

function hash(v: unknown): string {
  const s = JSON.stringify(v) ?? "";
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + s.length.toString(36);
}

/** What the approval of a step covers. A change in any of it needs a new look. */
function contents(step: StepId, d: StudioData): unknown {
  const l = d.layout as any, s = l?.settings ?? {};
  switch (step) {
    case "lokasi": return [d.design.coords, d.design.address, s.weather, s.survey];
    case "layout": return [(l?.segments ?? []).map((x: any) => [x.visible, x.polygon, x.tilt, x.azimuth, x.moduleId, x.moduleWatts, (x.panels ?? []).map((p: any) => (p.rot ? [p.x, p.y, p.w, p.h, p.rot] : [p.x, p.y, p.w, p.h]))]), l?.obstacles, l?.walkways, s.mounting, s.member];
    case "listrik": return [l?.electricalConfig, d.design.modules, d.design.solution?.inverterSummaryLabel, s.grounding];
    case "hasil": return [d.energy && [d.energy.source, Math.round(d.energy.p50Kwh)], s.losses, s.economics];
  }
}
const cache = new WeakMap<object, Partial<Record<StepId, string>>>();

/** What is open, counted per level, the dangerous one first: "1 di luar batas, 3 isian kurang". */
export const openLabel = (list: Warning[]): string => LEVELS.flatMap(({ id, one }) => { const n = tally(ofLevel(list, id)); return n ? [`${n} ${one}`] : []; }).join(", ");

export function stepInfo(d: StudioData): Record<StepId, StepInfo> {
  const filled: Record<StepId, boolean> = {
    lokasi: !!d.design.coords,
    layout: d.design.modules > 0,
    listrik: !!d.design.solution && d.design.inverterChosen && d.design.solution.overallStatus !== "fail",
    hasil: !!d.energy,
  };
  const stored = ((d.layout?.settings as any)?.approvals ?? {}) as Partial<Record<StepId, Approval>>;
  let keys = cache.get(d.design);
  if (!keys) cache.set(d.design, (keys = {}));
  return Object.fromEntries(STEPS.map(({ id }) => {
    // The drawing is the only large part, and `design` is new whenever it changes.
    const key = id === "layout" ? (keys![id] ??= hash(contents(id, d))) : hash(contents(id, d));
    const approval = stored[id] ?? null;
    const state: StepState = !filled[id] ? "empty" : !approval ? "filled" : approval.key === key ? "approved" : "changed";
    return [id, { state, approval, key, open: d.warnings.filter((w) => w.action && stepOf(w.action.to)?.id === id) }];
  })) as Record<StepId, StepInfo>;
}

export const withApproval = (doc: SavedLayout, step: StepId, a: Approval | null): SavedLayout => {
  const { [step]: _old, ...rest } = ((doc.settings as any)?.approvals ?? {}) as Partial<Record<StepId, Approval>>;
  return { ...doc, settings: { ...doc.settings, approvals: a ? { ...rest, [step]: a } : rest } as any };
};
