// Modules and inverters a person marked, and the ones picked last, kept on this computer.
import type { HelioKind } from "../helioCatalog";

/** The model is kept too: a component from the big catalogue has to be looked up again after a reload. */
export interface Kept { id: string; model: string }
export interface Shelf { star: Kept[]; recent: Kept[] }
const RECENT = 5, STARS = 40, key = (k: HelioKind) => `sonus-pilihan-${k}`;
const list = (v: unknown): Kept[] => (Array.isArray(v) ? v.filter((x) => typeof x?.id === "string" && typeof x?.model === "string") : []);

export function readShelf(kind: HelioKind): Shelf {
  try { const v = JSON.parse(localStorage.getItem(key(kind)) ?? "null"); return { star: list(v?.star), recent: list(v?.recent) }; } catch { return { star: [], recent: [] }; }
}
const write = (kind: HelioKind, s: Shelf) => { try { localStorage.setItem(key(kind), JSON.stringify(s)); } catch { /* not kept, still usable */ } return s; };
export const used = (kind: HelioKind, c: Kept): Shelf => { const s = readShelf(kind); return write(kind, { ...s, recent: [{ id: c.id, model: c.model }, ...s.recent.filter((x) => x.id !== c.id)].slice(0, RECENT) }); };
export const toggleStar = (kind: HelioKind, c: Kept): Shelf => { const s = readShelf(kind), on = s.star.some((x) => x.id === c.id); return write(kind, { ...s, star: on ? s.star.filter((x) => x.id !== c.id) : [...s.star, { id: c.id, model: c.model }].slice(-STARS) }); };
/** Marked ones first, then the last picked, then the rest in the order it had. */
export function shelved<T extends { id: string }>(rows: T[], s: Shelf): T[] {
  const place = new Map([...s.star, ...s.recent].map((x, i) => [x.id, i] as const).reverse());
  return [...rows.filter((r) => place.has(r.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!), ...rows.filter((r) => !place.has(r.id))];
}
