// Several layouts inside one project, switched like tabs. The one on screen lives in the usual places of the document, so every
// screen, sheet and count works on it unchanged; the others wait under `variants`. A project without variants is untouched.
import type { Doc } from "../../collab/ops";

/** What differs from one variant to another. Obstacles, site, survey, prices and maker data are facts about the building and stay shared. */
export interface VariantData { segments: any[]; walkways: any[]; roofLines: Record<string, any>; electricalConfig: Record<string, any> }
export interface Variant { id: string; name: string; active: boolean; chosen: boolean }

const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const stored = (doc: Doc | null | undefined): Array<[string, { name: string; data?: VariantData }]> =>
  Object.entries(obj(doc?.variants)).filter(([, v]) => v && typeof v.name === "string").sort(([a], [b]) => a.localeCompare(b));
const current = (doc: Doc): VariantData => ({ segments: list(doc.segments), walkways: list(doc.walkways), roofLines: obj(doc.roofLines), electricalConfig: obj(doc.electricalConfig) });

/** Empty for a project that never had a second variant. */
export function variantsOf(doc: Doc | null | undefined): Variant[] {
  const all = stored(doc), active = doc?.variantId, chosen = all.some(([id]) => id === doc?.variantChosen) ? doc!.variantChosen : null;
  return all.map(([id, v]) => ({ id, name: v.name, active: id === active, chosen: id === chosen }));
}

/** The document as it would be with that variant on screen. Nothing is stored. */
export function layoutOf<T extends Doc>(doc: T, id: string): T {
  const v = obj(doc.variants)[id];
  if (!v?.data || id === doc.variantId) return doc;
  const { panels: _derived, ...rest } = doc;
  return { ...rest, ...v.data } as unknown as T;
}

export function switchVariant<T extends Doc>(doc: T, id: string): T {
  const all = obj(doc.variants), from = doc.variantId, to = all[id];
  if (!to?.data || id === from || !all[from]) return doc;
  return { ...doc, ...to.data, variantId: id, variants: { ...all, [from]: { name: all[from].name, data: current(doc) }, [id]: { name: to.name } } };
}

const nextName = (names: string[]) => { for (let i = 0; ; i++) { const n = `Varian ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ""}`; if (!names.includes(n)) return n; } };

/**
 * A copy of what is on screen becomes a new variant and takes its place. Segments and walkways get new ids, so an edit somebody
 * else is still making on the old variant can never land on the copy. Ballast counts typed per roof follow to the new ids.
 */
export function addVariant<T extends Doc>(doc: T, now = Date.now()): T {
  const had = stored(doc).length > 0, first = had ? doc.variantId : "v0";
  const all: Record<string, any> = had ? obj(doc.variants) : { v0: { name: "Varian A" } };
  const id = `v${now}`, tag = `-${now.toString(36)}`, data = current(doc), blocks = obj((doc as any).settings?.roofZones?.blocks);
  const rename = (s: any) => ({ ...s, id: `${String(s.id).split("~")[0]}~${tag}` });
  const copy: VariantData = { ...data, segments: data.segments.map(rename), walkways: data.walkways.map(rename) };
  const moved = Object.fromEntries(data.segments.flatMap((s, i) => (blocks[s.id] == null ? [] : [[copy.segments[i].id, blocks[s.id]]])));
  const settings = Object.keys(moved).length ? { settings: { ...(doc as any).settings, roofZones: { ...(doc as any).settings.roofZones, blocks: { ...blocks, ...moved } } } } : {};
  return {
    ...doc, ...copy, ...settings, variantId: id,
    variants: { ...all, [first]: { name: all[first].name, data }, [id]: { name: nextName(Object.values(all).map((v: any) => v.name)) } },
  };
}

export function renameVariant<T extends Doc>(doc: T, id: string, name: string): T {
  const all = obj(doc.variants), clean = name.trim().slice(0, 40);
  return all[id] && clean ? { ...doc, variants: { ...all, [id]: { ...all[id], name: clean } } } : doc;
}
/** The variant on screen cannot be removed; switch away first. */
export function removeVariant<T extends Doc>(doc: T, id: string): T {
  const { [id]: gone, ...left } = obj(doc.variants);
  if (!gone || id === doc.variantId) return doc;
  return { ...doc, variants: left, ...(doc.variantChosen === id ? { variantChosen: "" } : {}) };
}
export const restoreVariant = <T extends Doc>(doc: T, id: string, entry: unknown): T => ({ ...doc, variants: { ...obj(doc.variants), [id]: entry } });
export const chooseVariant = <T extends Doc>(doc: T, id: string): T => (obj(doc.variants)[id] ? { ...doc, variantChosen: id } : doc);
/** The one picked for the drawings, when another one is on screen. */
export function otherChosen(doc: Doc | null | undefined): { chosen: Variant; active: Variant } | null {
  const all = variantsOf(doc), chosen = all.find((v) => v.chosen), active = all.find((v) => v.active);
  return chosen && active && !chosen.active ? { chosen, active } : null;
}

// ---- one step of undo for switching and removing ----------------------------------------------
type Step = (doc: Doc) => Doc;
const steps = new WeakMap<object, Step[]>();
interface Patcher { patch: (fn: Step) => Promise<boolean> }
/** Applies a change to the variants and remembers how to take it back. */
export function doVariant(session: Patcher, change: Step, back: Step): Promise<boolean> {
  steps.set(session, [...(steps.get(session) ?? []).slice(-19), back]);
  return session.patch(change);
}
/** false when there is nothing to take back. */
export function undoVariant(session: Patcher | null): boolean {
  const all = session && steps.get(session), back = all?.pop();
  if (!back) return false;
  void session!.patch(back);
  return true;
}
