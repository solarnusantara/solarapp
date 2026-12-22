// What engineers decide for a project's report, kept in the shared project document so every browser and both
// interfaces print the same numbers. The browser copies the older report screen reads are filled from here.
import { DEFAULT_CONDITION_PRESETS, type ConditionSetSettings } from "../gisSolarService";
import type { Doc } from "../collab/ops";
import { LOSS_FIELDS } from "../v2/losses";
import type { LossOverrides } from "./reportYield";

const LOSS_KEYS = new Set<string>(LOSS_FIELDS.map((f) => f.key));
const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

/** Conditions stored for the project; null when nobody set any. */
export function sharedConditions(doc: unknown): ConditionSetSettings | null {
  const s = (doc as any)?.settings;
  if (!isObject(s?.conditions) && !isObject(s?.losses)) return null;
  return { ...DEFAULT_CONDITION_PRESETS.tropical_flush, ...s.conditions, ...s.losses };
}

/** Losses entered by hand with their evidence. */
export function sharedOverrides(doc: unknown): LossOverrides | null {
  const o = (doc as any)?.settings?.lossOverrides;
  return isObject(o) ? o : null;
}

/** Each number has one home: the loss fields the energy screen edits in `losses`, everything else in `conditions`. */
export function withConditions(doc: Doc, c: ConditionSetSettings, overrides: LossOverrides): Doc {
  const all = Object.entries(c).filter(([, v]) => v !== undefined);
  return {
    ...doc,
    settings: {
      ...doc.settings,
      conditions: Object.fromEntries(all.filter(([k]) => !LOSS_KEYS.has(k))),
      losses: { ...doc.settings?.losses, ...Object.fromEntries(all.filter(([k]) => LOSS_KEYS.has(k))) },
      lossOverrides: overrides,
    },
  };
}

export function withReport(doc: Doc, report: Record<string, unknown>): Doc {
  return { ...doc, settings: { ...doc.settings, report: { ...doc.settings?.report, ...report } } };
}

/** Conditions stored on the server before they became part of the project document. */
export async function fetchStoredConditions(projectId: string): Promise<ConditionSetSettings | null> {
  try {
    const r = await fetch(`/api/design/conditions/${encodeURIComponent(projectId)}`, { credentials: "same-origin" });
    if (!r.ok || r.redirected) return null;
    const c = (await r.json())?.conditions;
    return isObject(c) ? c : null;
  } catch { return null; }
}

/** Refreshes this browser's copy. Returns whether anything changed. */
export function cacheShared(projectId: string, doc: unknown, stored: ConditionSetSettings | null = null): boolean {
  let changed = false;
  const put = (key: string, value: unknown) => {
    const next = JSON.stringify(value);
    if (value === null || localStorage.getItem(key) === next) return;
    localStorage.setItem(key, next);
    changed = true;
  };
  try {
    put(`solarapp_condition_set_${projectId}`, sharedConditions(doc) ?? stored);
    put(`sonus-loss-overrides:${projectId}`, sharedOverrides(doc));
  } catch { /* storage full or blocked: the document still has the values */ }
  return changed;
}
