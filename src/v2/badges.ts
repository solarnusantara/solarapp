// What a tab says about its screen. Each number comes from the function the screen itself shows it with; a screen
// without such a function has no badge, because a wrong one is worse than none.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SavedLayout } from "../engine/layoutStore";
import { boqTotals, counted, designLines, mergeBoq, type BoqItem, type BoqRow } from "./boq";
import { capacityClass } from "./cad/documents";
import type { StudioDesign } from "./design";
import { inverterRows, type InverterRow } from "./electrical";
import { filled, groupsFor, siteOf, type SiteKey } from "./siteData";
import type { ModuleId, StepId } from "./steps";
import { readBoq } from "./stored";
import { surveyOf } from "./survey";
import type { StudioData } from "./useStudioData";
import { verdictLevel } from "./warnings";

export interface Counts { limit: number; missing: number }
export interface Badge { limit?: number; missing?: number; /** What the amber number counts. */ missingText?: string; progress?: { done: number; total: number } }

/** The electrical checks String shows. */
export const checksOf = (d: StudioDesign) => d.solution?.validations ?? d.micro?.checks ?? [];
export function checkCounts(d: StudioDesign): Counts {
  const levels = checksOf(d).filter((v) => v.status !== "pass").map(verdictLevel);
  return { limit: levels.filter((l) => l === "limit").length, missing: levels.filter((l) => l === "missing").length };
}
/** The status marks of the two cable tables of Kabel: one per DC run and one per AC feeder. */
export function cableCounts(rows: InverterRow[]): Counts {
  const marks = rows.flatMap((r) => [r.dcCheck, r.acCheck]);
  return { limit: marks.filter((c) => c === "warn" || c === "error").length, missing: marks.filter((c) => c === "need").length };
}
export const countsText = ({ limit, missing }: Counts): string => [limit && `${limit} di luar batas`, missing && `${missing} perlu data`].filter(Boolean).join(", ");

/** Fields a project can do without, so they do not count as waiting. */
export const OPTIONAL_SITE: SiteKey[] = ["iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "skMaxMva", "skMinMva", "skOne"];
/** The groups Data lapangan asks, and how far they are filled in. */
export function siteProgress(d: StudioDesign, layout: SavedLayout | null) {
  const site = siteOf(layout);
  const groups = groupsFor({ ground: d.ground, many: (d.solution?.acPanels.length ?? 1) > 1, cls: capacityClass(d.dcKwp ?? 0), roofType: surveyOf(layout).roofType, mlpe: site.mlpe });
  const fields = groups.flatMap((g) => g.fields).filter((f) => !OPTIONAL_SITE.includes(f.key));
  return { groups, total: fields.length, done: fields.filter((f) => filled(site, f.key)).length };
}

/** Lines BoQ still has no price for. */
export const boqUnpriced = (rows: BoqRow[]): number => { const r = counted(rows); return r.length - boqTotals(r).priced; };

// The stored prices as last read or typed, so the BoQ tab keeps its number on the other tabs of Hasil.
let boq: { id: string; items: BoqItem[] } | null = null;
const listeners = new Set<() => void>();
export function noteBoq(id: string, items: BoqItem[]) { boq = { id, items }; listeners.forEach((f) => f()); }
const subscribe = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };

export function useTabBadges(data: StudioData, step: StepId | null, active: ModuleId): Partial<Record<ModuleId, Badge>> {
  const { design: d, layout } = data, id = data.project?.id ?? null, ready = data.layoutStatus === "ok";
  const stored = useSyncExternalStore(subscribe, () => boq), [tried, setTried] = useState(0);
  // BoQ reads for itself; elsewhere in Hasil the prices are read again on each tab, since others price too.
  useEffect(() => {
    if (!id || step !== "hasil" || active === "boq") return;
    readBoq(id).then((items) => noteBoq(id, items), () => { boq = null; setTried((n) => n + 1); });
  }, [id, step, active]);
  const items = stored && stored.id === id ? stored.items : null;
  return useMemo(() => {
    if (!id || !ready) return {};
    if (step === "lokasi") { const p = siteProgress(d, layout); return { site: { progress: { done: p.done, total: p.total } } }; }
    if (step === "listrik") return { string: checkCounts(d), cable: cableCounts(inverterRows(d)) };
    if (step === "hasil" && items && d.modules) { const n = boqUnpriced(mergeBoq(designLines(d, layout), items)); return { boq: { missing: n, missingText: "item tanpa harga" } }; }
    return {};
  }, [id, ready, step, d, layout, items, tried]);
}
