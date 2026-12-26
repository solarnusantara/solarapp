// The one thing the person is pointing at, shared by every drawing on screen: pick it in one, the others show it too.
import { useSyncExternalStore } from "react";
import type { StudioDesign } from "./design";
import { stringRuns } from "./stringRuns";

export type Pick =
  /** As told by the roof plan, which knows modules but not strings. */
  | { kind: "module"; id: number }
  | { kind: "string"; key: string; name: string; inverter: number; ids: number[] }
  | { kind: "inverter"; index: number; ids: number[] }
  | { kind: "all"; what: string; ids: number[] };
let now: Pick | null = null;
const listeners = new Set<() => void>();
export const getPick = () => now;
export function setPick(p: Pick | null) { if (now === p) return; now = p; listeners.forEach((f) => f()); }
export const usePick = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getPick);

const ids = (d: StudioDesign, at: number[]) => at.flatMap((i) => (d.panels[i] ? [d.panels[i].id] : []));
export function stringPick(d: StudioDesign, key: string): Pick | null {
  const s = stringRuns(d).find((x) => x.key === key);
  return s ? { kind: "string", key, name: s.name, inverter: s.inverter, ids: ids(d, s.at) } : null;
}
export function inverterPick(d: StudioDesign, index: number): Pick | null {
  const s = d.solution;
  return s && index >= 0 && index < s.stringGroups.length ? { kind: "inverter", index, ids: d.panels.filter((p) => (s.panelClusterMap.get(p.id) ?? 0) === index).map((p) => p.id) } : null;
}
/** The same thing in the design as it is now: strings change when a module or an obstacle moves. Null when it is gone. */
export function fresh(d: StudioDesign, p: Pick | null): Pick | null {
  if (!p) return null;
  if (p.kind === "string") return stringPick(d, p.key);
  if (p.kind === "inverter") return inverterPick(d, p.index);
  if (p.kind === "all") return { ...p, ids: d.panels.map((x) => x.id) };
  const at = d.panels.findIndex((x) => x.id === p.id), s = at < 0 ? null : stringRuns(d).find((x) => x.at.includes(at));
  return s ? stringPick(d, s.key) : null;
}
export const inverterOf = (p: Pick | null): number | null => (p?.kind === "string" ? p.inverter : p?.kind === "inverter" ? p.index : null);
/** What a sheet writes on the shapes that stand for it. */
export const stringRef = (key: string) => `str:${key}`, inverterRef = (i: number) => `inv:${i}`;
export function pickOfRef(d: StudioDesign, ref: string): Pick | null { return ref.startsWith("str:") ? stringPick(d, ref.slice(4)) : inverterPick(d, Number(ref.slice(4))); }
export const refsOf = (d: StudioDesign, p: Pick | null): string[] => (p?.kind === "string" ? [stringRef(p.key), inverterRef(p.inverter)] : p?.kind === "inverter" ? [inverterRef(p.index), ...stringRuns(d).filter((s) => s.inverter === p.index).map((s) => stringRef(s.key))] : []);
