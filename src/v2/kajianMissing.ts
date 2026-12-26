// The study's missing inputs as the screen shows them: each once, by who has the data. The list on screen only ever
// grows while it is open, so the field somebody is typing in never moves or goes away.
import { inputGaps, type ReqId, type Requirement } from "./grid/require";
import type { Study } from "./grid/study";
import { filled, type Gap, type SiteData, type SiteKey } from "./siteData";

export const SOURCES = {
  pln: "Surat PLN dan pelat nama trafo",
  survey: "Survey panel dan kabel",
  bill: "Tagihan atau data meter",
  sheet: "Datasheet inverter",
  design: "Di desain",
} as const;
export type Source = keyof typeof SOURCES;
const KEYS: Partial<Record<Source, SiteKey[]>> = {
  pln: ["skMaxMva", "skMinMva", "skOne", "gridXr", "iscPoint", "lvXr", "sourcePct", "sourceMinPct", "trafoKva", "trafoUkPct", "trafoPkKw", "trafoTapPct", "iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "iscKa", "gridSkMva", "exportKw"],
  bill: ["loadPeakKw", "loadNormalKw", "loadDayMinKw", "loadPf"],
  sheet: ["invFaultA", "invPf", "invPfMode", "harmSpectrum", "harmSource", "invThdPct", "harmUnit", "uvV", "ovV", "ufHz", "ofHz", "rideThrough"],
};
/** Panels, cables, capacitor bank, meter and earthing are what a site visit finds. */
export const sourceOf = (g: Gap): Source => (g.to === "energy" ? "bill" : g.to ? "design" : (Object.keys(KEYS) as Source[]).find((s) => KEYS[s]!.includes(g.key!)) ?? (g.key ? "survey" : "design"));
const idOf = (g: Gap) => (g.clash ? g.text : g.key ?? g.text);

export interface Missing { id: string; gap: Gap; source: Source; /** How many of the analyses on screen wait for it. */ opens: number }
export function missingOf(reqs: Requirement[], study: Study | null, site: SiteData, hasLoad: boolean): Missing[] {
  const out = new Map<string, Missing>();
  for (const r of reqs) for (const gap of inputGaps(r.id as ReqId, study, site, hasLoad)) {
    const id = idOf(gap), was = out.get(id);
    if (was) was.opens++; else out.set(id, { id, gap, source: sourceOf(gap), opens: 1 });
  }
  return [...out.values()];
}

/** What the screen holds since it opened. */
export interface Held { /** Missing when it opened. */ first: Missing[]; /** Turned up since: below everything, so nothing above moves. */ later: Missing[]; /** Fields that had a value when it opened. */ had: Set<SiteKey> }
export const hold = (now: Missing[], site: SiteData): Held => ({ first: now, later: [], had: new Set((Object.keys(site) as SiteKey[]).filter((k) => filled(site, k))) });
/** Nothing is taken out or reordered; asking twice with the same list changes nothing. */
export function grow(held: Held, now: Missing[]): Held {
  const known = new Set([...held.first, ...held.later].map((m) => m.id)), more = now.filter((m) => !known.has(m.id));
  return more.length ? { ...held, later: [...held.later, ...more] } : held;
}
/** The sources in the order that unblocks the most first, and inside each the same. */
export function bySource(list: Missing[]): Array<{ source: Source; items: Missing[] }> {
  const weight = (items: Missing[]) => items.reduce((a, m) => a + m.opens, 0);
  return (Object.keys(SOURCES) as Source[]).map((source) => ({ source, items: list.filter((m) => m.source === source).sort((a, b) => b.opens - a.opens) }))
    .filter((g) => g.items.length).sort((a, b) => weight(b.items) - weight(a.items));
}
/** The inputs shown with the missing ones: those held at opening, and new ones for fields that were empty then. */
export function fieldKeys(held: Held): { first: Set<SiteKey>; later: Set<SiteKey> } {
  const first = new Set(held.first.flatMap((m) => (m.gap.key ? [m.gap.key] : [])));
  return { first, later: new Set(held.later.flatMap((m) => (m.gap.key && !first.has(m.gap.key) && !held.had.has(m.gap.key) ? [m.gap.key] : []))) };
}
