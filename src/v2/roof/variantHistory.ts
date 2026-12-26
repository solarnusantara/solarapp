// One list of undo steps that runs across variants. A switch, a new variant or a removal is a step of its own, undone by
// its counter change; ordinary steps are snapshots of the variant they were made in.
import type { Doc } from "../../collab/ops";

type Step = (doc: Doc) => Doc;
export interface Stepped { variant?: string; step?: { back: Step; forth: Step } }
export const variantKey = (doc: { variantId?: unknown } | null | undefined): string => (typeof doc?.variantId === "string" ? doc.variantId : "v0");

/** What undo does from `index`: a change to send, or the snapshot to put back. null when there is nothing. */
export function undoAt<E extends Stepped>(history: E[], index: number): { index: number; change?: Step; restore?: E } | null {
  if (index <= 0 || index >= history.length) return null;
  const step = history[index].step;
  return step ? { index: index - 1, change: step.back } : { index: index - 1, restore: history[index - 1] };
}
export function redoAt<E extends Stepped>(history: E[], index: number): { index: number; change?: Step; restore?: E } | null {
  if (index < 0 || index >= history.length - 1) return null;
  const next = history[index + 1];
  return next.step ? { index: index + 1, change: next.step.forth } : { index: index + 1, restore: next };
}
