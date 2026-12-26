// The one dead load on a roof: the load summary, the wind table and ST-001 all read it, so they cannot disagree.
// A weight that was never given leaves the total unknown; what is known still counts against the roof's capacity.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { letter } from "../drawings";
import { num } from "../format";
import { takeoffOf } from "../ground";
import { mountingFor, mountingInputs } from "../mounting";
import { zoneInputs } from "../roofZones.data";
import { roofKind } from "../mountingSite";
import { moduleKg } from "../sheets";
import { G } from "../structure";
import { surveyOf } from "../survey";
import { onRoof } from "../../pv/slope";
import { ballastOf } from "./ballast";
import { roofBlocks } from "./blocks";
import { roofSlope } from "../../pv/roofPlanes";

export interface LoadPart {
  id: string; label: string; n: number; areaM2: number; railM: number; supports: number | null;
  modulesKg: number | null; railKg: number | null; /** Zero when the maker's weight was never entered. */ clampKg: number; supportKg: number;
  /** null: no ballast on this project. `kg` null: the number of blocks or their weight is missing. */
  ballast: { blocks: number | null; kg: number | null } | null;
  knownKg: number; totalKg: number | null;
  /** kN/m² of what is known, and of everything when nothing is missing. */
  knownKnM2: number; knM2: number | null;
  over: boolean;
}
export interface DeadLoad { parts: LoadPart[]; capacityKnM2: number | null; ballasted: boolean; /** Ballast on a roof that slopes or is covered in sheet or tile. */ slippery: boolean }

const kn = (kg: number) => (kg * G) / 1000;

// Several sheets ask in one go; the design is derived anew for every change, so it names the answer.
const seen = new WeakMap<StudioDesign, { layout: SavedLayout | null; load: DeadLoad }>();
export function deadLoad(d: StudioDesign, layout: SavedLayout | null): DeadLoad {
  const had = seen.get(d);
  if (had && had.layout === layout) return had.load;
  const load = weigh(d, layout);
  seen.set(d, { layout, load });
  return load;
}
function weigh(d: StudioDesign, layout: SavedLayout | null): DeadLoad {
  const i = mountingInputs(layout), kg = moduleKg(layout, d).kg, z = zoneInputs(layout), site = d.site, capacityKnM2 = surveyOf(layout).capacityKnM2 ?? null;
  const own = !Object.keys(ballastOf(layout)?.per ?? {}).length;
  const ballasted = !d.ground && (!own || !!z.ballastKg || Object.values(z.blocks).some((b) => (b ?? 0) > 0));
  const blocks = ballasted ? roofBlocks(layout, d) : null;
  const segs = (layout?.segments ?? []).filter((x) => x.visible !== false && x.panels?.length);
  const from = segs.length ? segs.map((s, k) => ({ id: s.id, label: letter(k), panels: onRoof(s.panels, s) as StudioDesign["panels"] })) : [{ id: "", label: "Semua", panels: d.roofPanels }];
  const parts = from.filter((p) => p.panels.length).map(({ id, label, panels }): LoadPart => {
    const t = takeoffOf(d.ground, panels, id && !d.ground ? mountingFor(layout!, segs.find((s) => s.id === id)) : i), areaM2 = panels.reduce((a, m) => a + m.w * m.h, 0) / 1e6;
    const modulesKg = kg === null ? null : kg * panels.length, railKg = i.railKgPerM === null ? null : i.railKgPerM * t.railM;
    const clampKg = (site.clampKg ?? 0) * (t.midClamps + t.endClamps), supportKg = (site.supportKg ?? 0) * (t.supports ?? 0);
    const count = blocks?.perSeg[id] ?? null, ballast = ballasted ? { blocks: count, kg: count === 0 ? 0 : count !== null && z.ballastKg ? count * z.ballastKg : null } : null;
    const knownKg = (modulesKg ?? 0) + (railKg ?? 0) + clampKg + supportKg + (ballast?.kg ?? 0);
    const totalKg = modulesKg === null || railKg === null || (ballast && ballast.kg === null) ? null : knownKg;
    const knownKnM2 = areaM2 ? kn(knownKg) / areaM2 : 0;
    return { id, label, n: panels.length, areaM2, railM: t.railM, supports: t.supports, modulesKg, railKg, clampKg, supportKg, ballast, knownKg, totalKg, knownKnM2, knM2: totalKg === null ? null : knownKnM2, over: capacityKnM2 !== null && knownKnM2 > capacityKnM2 };
  });
  const kind = roofKind(surveyOf(layout).roofType), pitched = segs.some((s) => (roofSlope(layout, s) ?? 0) > 3);
  return { parts, capacityKnM2, ballasted, slippery: ballasted && (pitched || (kind !== null && kind !== "concrete")) };
}

/** The heaviest roof by what is known. */
export const worstPart = (l: DeadLoad): LoadPart | null => l.parts.reduce<LoadPart | null>((a, p) => (!a || p.knownKnM2 > a.knownKnM2 ? p : a), null);

const names = (parts: LoadPart[]) => `blok ${parts.slice(0, 6).map((p) => p.label).join(", ")}${parts.length > 6 ? ` dan ${parts.length - 6} lainnya` : ""}`;
/** `todo`: it could not be computed, which is neither a pass nor a fail. */
export interface LoadFinding { status: "fail" | "warn" | "todo"; detail: string }
/** What must be said wherever the dead load is shown. Empty when nothing is wrong or nothing can be compared. */
export const loadWarnings = (l: DeadLoad): string[] => loadFindings(l).map((f) => f.detail);
/** The same for a design: a ground array has no roof to overload. */
export const roofFindings = (d: StudioDesign, layout: SavedLayout | null): LoadFinding[] => (d.ground ? [] : loadFindings(deadLoad(d, layout)));
export function loadFindings(l: DeadLoad): LoadFinding[] {
  const out: LoadFinding[] = [], over = l.parts.filter((p) => p.over);
  if (over.length) {
    const worst = over.reduce((a, p) => (p.knownKnM2 > a.knownKnM2 ? p : a));
    out.push({ status: "fail", detail: `Beban mati ${names(over)} melebihi kapasitas atap ${num(l.capacityKnM2!, 2)} kN/m²: ${worst.knM2 === null ? "sudah " : ""}${num(worst.knownKnM2, 3)} kN/m²${worst.knM2 === null ? " sebelum dihitung lengkap" : ""}. Jangan dipasang sebelum ahli struktur memutuskan.` });
  }
  const open = l.parts.filter((p) => p.ballast && p.ballast.kg === null);
  if (open.length) out.push({ status: "todo", detail: `Berat pemberat ${names(open)} belum lengkap (${open.some((p) => p.ballast!.blocks === null) ? "jumlah blok" : "berat per blok"}), jadi beban atap belum bisa dinyatakan aman.` });
  if (l.slippery) out.push({ status: "warn", detail: "Pemberat dipakai di atap miring atau beratap metal/genteng: blok bisa meluncur dan lembar atap bisa penyok. Minta ahli struktur memastikan, atau pakai dudukan yang disekrup." });
  return out;
}
