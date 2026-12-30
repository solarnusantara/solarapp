// The calculations that grow with the size of the drawing. They run in a worker (calc.ts) and, without one, right here:
// one list for both, so the two cannot give different numbers. Everything in and out is plain data.
import type { Project } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import { deriveDesign } from "./design";
import { overLimits, stillMissing } from "./overLimits";
import { moduleLoss } from "./roof/shade";
import { planesOf } from "./shading";

export const JOBS = {
  /** Every limit of every screen, the strength of the roof included. */
  checks: (i: { layout: SavedLayout | null; project: Project | null }) => { const d = deriveDesign(i.layout, i.project); return [...overLimits(d, i.layout), ...stillMissing(d, i.layout)]; },
  /** Shade per roof direction, for the hourly simulation. */
  planes: planesOf,
  /** Direct sun each module loses in a year. */
  loss: (i: { args: Parameters<typeof moduleLoss> }) => moduleLoss(...i.args),
};
export type Jobs = typeof JOBS;
export type Kind = keyof Jobs;
export type Input<K extends Kind> = Parameters<Jobs[K]>[0];
export type Output<K extends Kind> = ReturnType<Jobs[K]>;
