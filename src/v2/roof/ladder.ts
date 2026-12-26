// The ladder up to the roof. Its place is a pin on the plan; its sizes are what somebody entered.
import type { SavedLayout } from "../../engine/layoutStore";
import { pinsOf } from "../pins";
import { buildingOf } from "./building";

export const LADDER_TYPES = { cage: "Tetap, dengan sangkar pengaman", rail: "Tetap, dengan rel penahan jatuh", portable: "Tidak tetap" } as const;
export interface Ladder { type?: keyof typeof LADDER_TYPES; heightM?: number; widthMm?: number; rungMm?: number; topMm?: number }
export const ladderOf = (l: SavedLayout | null | undefined): Ladder => {
  const v = (l?.settings as any)?.ladder ?? {}, out: Ladder = {};
  if (Object.prototype.hasOwnProperty.call(LADDER_TYPES, v.type)) out.type = v.type;
  for (const k of ["heightM", "widthMm", "rungMm", "topMm"] as const) if (typeof v[k] === "number" && v[k] > 0) out[k] = v[k];
  return out;
};
export const laddersOf = (l: SavedLayout | null | undefined) => pinsOf(l).filter((p) => p.kind === "ladder");
/** The height it climbs: entered for the ladder, or the eave height of the building. */
export const climbM = (l: SavedLayout | null) => ladderOf(l).heightM ?? buildingOf(l).eaveM;

/** The point on a roof edge nearest to where somebody clicked: a ladder stands against the building. */
export function onEdge(layout: SavedLayout | null, at: { x: number; y: number }): { x: number; y: number } {
  let best = at, far = Infinity;
  for (const s of (layout?.segments ?? []) as any[]) if (s.visible !== false) s.polygon.forEach((a: any, i: number) => {
    const b = s.polygon[(i + 1) % s.polygon.length], dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / len)) : 0;
    const q = { x: a.x + t * dx, y: a.y + t * dy }, d = Math.hypot(at.x - q.x, at.y - q.y);
    if (d < far) { far = d; best = { x: Math.round(q.x), y: Math.round(q.y) }; }
  });
  return best;
}
/** Two ladders closer than this stand in each other. */
const APART_MM = 1000;
export const ladderNear = (l: SavedLayout | null | undefined, at: { x: number; y: number }): boolean => {
  const q = onEdge((l ?? null) as SavedLayout | null, at), apart = Math.max(APART_MM, ladderOf(l).widthMm ?? 0);
  return laddersOf(l).some((p) => Math.hypot(p.x - q.x, p.y - q.y) < apart);
};
/** One ladder per click, never on top of another; the pin moves like the others on the drawings screen. */
export const putLadder = <T extends Record<string, any>>(doc: T, at: { x: number; y: number }, id: string): T =>
  (ladderNear(doc as any, at) ? doc : { ...doc, sitePins: { ...doc.sitePins, [id]: { kind: "ladder", ...onEdge(doc as any, at) } } });

/** The middle of every roof edge, named as it lies on the screen. */
export function ladderSpots(layout: SavedLayout | null): Array<{ label: string; x: number; y: number }> {
  return ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length > 2).flatMap((s) => {
    const c = s.polygon.reduce((a: any, p: any) => ({ x: a.x + p.x / s.polygon.length, y: a.y + p.y / s.polygon.length }), { x: 0, y: 0 });
    return s.polygon.map((a: any, i: number) => {
      const b = s.polygon[(i + 1) % s.polygon.length], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, side = Math.abs(x - c.x) > Math.abs(y - c.y) ? (x < c.x ? "kiri" : "kanan") : y < c.y ? "atas" : "bawah";
      return { label: `${s.name ?? "Atap"}, sisi ${side}, ${(Math.hypot(b.x - a.x, b.y - a.y) / 1000).toFixed(1).replace(".", ",")} m`, x, y };
    });
  });
}
