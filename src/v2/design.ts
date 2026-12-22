// One reading of a saved layout, shared by every v2 screen. It follows the same rules as the printed
// report (EngineeringReport), so the numbers on screen and in the PDF come from the same inputs.
import type { HourlySimRequest, Project } from "../api";
import { recommendInverter, solveElectricalDesign, type ElectricalDesignConfig, type ElectricalSolution } from "../electricalEngine";
import type { SavedLayout } from "../engine/layoutStore";
import type { ConditionSetSettings } from "../gisSolarService";
import { AUTHENTIC_PV_MODULES, type PVModuleSpec } from "../pvDatabase";

export interface Plane { tilt: number | null; azimuth: number | null; modules: number }
export interface SegmentInfo { id: string; name: string; modules: number; dcKwp: number; tilt: number | null; azimuth: number | null }

export interface StudioDesign {
  modules: number;
  /** null while nothing is drawn: the capacity typed on the project is not a design result. */
  dcKwp: number | null;
  moduleWatts: number;
  moduleWidthMm: number;
  moduleHeightMm: number;
  module: PVModuleSpec | null;
  segments: SegmentInfo[];
  planes: Plane[];
  tilt: number;
  tiltSet: boolean;
  azimuth: number;
  coords: { lat: number; lng: number } | null;
  address: string | null;
  ground: boolean;
  solution: ElectricalSolution | null;
  /** The settings `solution` was solved with; null while nothing is drawn. */
  config: ElectricalDesignConfig | null;
  panels: Array<{ id: number; x: number; y: number; w: number; h: number }>;
  /** false: the inverter is the automatic recommendation, nobody picked it. */
  inverterChosen: boolean;
}

const fin = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
/** Old layouts stored tenths of a watt (5800 for 580 Wp). */
const watts = (v: unknown): number => { const w = fin(v) ?? 0; return w > 1000 ? w / 10 : w; };

/** Segments drawn on one roof differ by a fraction of a degree; that is still one direction. */
function samePlane(a: Pick<Plane, "tilt" | "azimuth">, b: Pick<Plane, "tilt" | "azimuth">): boolean {
  if (a.tilt === null || b.tilt === null || a.azimuth === null || b.azimuth === null) return a.tilt === b.tilt && a.azimuth === b.azimuth;
  const turn = Math.abs(a.azimuth - b.azimuth) % 360;
  return Math.abs(a.tilt - b.tilt) <= 1 && Math.min(turn, 360 - turn) <= 3;
}

/** What a project uses until somebody picks an inverter. The layout editor and the Listrik screens must agree on it. */
export function suggestedElectrical(dcKwp: number): ElectricalDesignConfig {
  const rec = recommendInverter(dcKwp);
  return {
    inverterId: rec.inverter.id, inverterCount: rec.count, secondaryInverterId: null, secondaryInverterCount: 0,
    stringCableId: "6-Cu", acCableId: "185-Cu", manualModulesPerString: null, tMinC: 20, tMaxCellC: 65, inverterPins: [], mdpPin: null,
  };
}

export function siteCoords(layout: SavedLayout | null, project: Project | null): { lat: number; lng: number } | null {
  const site: any = layout?.site;
  for (const c of [site?.coordinates, site, project] as any[]) {
    const lat = fin(c?.lat), lng = fin(c?.lng);
    if (lat !== null && lng !== null && (lat !== 0 || lng !== 0)) return { lat, lng };
  }
  return null;
}

export function deriveDesign(layout: SavedLayout | null, project: Project | null): StudioDesign {
  const s: Record<string, any> = layout?.settings ?? {};
  const cfg = ((layout as any)?.electricalConfig ?? null) as (Partial<ElectricalDesignConfig> & { modulesPerString?: number }) | null;
  const segs = (layout?.segments ?? []).filter((x) => x.visible !== false);
  const first: any = segs[0];
  const moduleWatts = watts(first?.moduleWatts) || watts(s.panelWatts) || watts(s.watts) || 580;
  const moduleWidthMm = fin(first?.moduleWidth) || fin(s.moduleWidth) || fin(s.panelWidth) || 2278;
  const moduleHeightMm = fin(first?.moduleHeight) || fin(s.moduleHeight) || fin(s.panelHeight) || 1134;

  const segPanels = segs.flatMap((x) => (Array.isArray(x.panels) ? x.panels : []));
  const raw: any[] = segPanels.length ? segPanels : layout?.panels ?? [];
  const panels = raw.map((p, i) => ({
    id: fin(p.id) ?? i + 1, x: fin(p.x) ?? 0, y: fin(p.y) ?? 0, w: fin(p.w) || moduleWidthMm, h: fin(p.h) || moduleHeightMm,
  }));

  const segments: SegmentInfo[] = segs.map((x) => ({
    id: x.id, name: x.name, modules: x.panels?.length ?? 0,
    dcKwp: ((x.panels?.length ?? 0) * (watts(x.moduleWatts) || moduleWatts)) / 1000,
    tilt: fin(x.tilt), azimuth: fin(x.azimuth),
  }));
  const segKwp = segments.reduce((a, x) => a + x.dcKwp, 0);
  const dcKwp = segKwp > 0 ? segKwp : panels.length ? (panels.length * moduleWatts) / 1000 : null;

  const planes: Plane[] = [];
  for (const x of segments) {
    if (!x.modules) continue;
    const hit = planes.find((p) => samePlane(p, x));
    if (hit) hit.modules += x.modules;
    else planes.push({ tilt: x.tilt, azimuth: x.azimuth, modules: x.modules });
  }

  const moduleId = first?.moduleId || s.moduleId || cfg?.moduleId || null;
  const module = AUTHENTIC_PV_MODULES.find((m) => m.id === moduleId)
    ?? AUTHENTIC_PV_MODULES.find((m) => m.powerWp === moduleWatts
      && ((m.widthMm === moduleWidthMm && m.heightMm === moduleHeightMm) || (m.widthMm === moduleHeightMm && m.heightMm === moduleWidthMm)))
    ?? null;

  let solution: ElectricalSolution | null = null;
  let config: ElectricalDesignConfig | null = null;
  if (panels.length && dcKwp) {
    const rec = suggestedElectrical(dcKwp);
    config = {
      ...rec,
      inverterId: cfg?.inverterId || rec.inverterId,
      inverterCount: fin(cfg?.inverterCount) || rec.inverterCount,
      secondaryInverterId: cfg?.secondaryInverterId ?? null,
      secondaryInverterCount: fin(cfg?.secondaryInverterCount) || 0,
      moduleId,
      stringCableId: cfg?.stringCableId || rec.stringCableId,
      acCableId: cfg?.acCableId || rec.acCableId,
      manualModulesPerString: cfg?.manualModulesPerString ?? cfg?.modulesPerString ?? null,
      tMinC: fin(cfg?.tMinC) ?? rec.tMinC,
      tMaxCellC: fin(cfg?.tMaxCellC) ?? rec.tMaxCellC,
      inverterPins: Array.isArray(cfg?.inverterPins) ? cfg.inverterPins : [],
      mdpPin: cfg?.mdpPin ?? null,
    };
    solution = solveElectricalDesign(panels, moduleWatts, moduleWidthMm, moduleHeightMm, fin(s.areaWidth) || 220000, fin(s.areaHeight) || 120000, config);
  }

  return {
    modules: panels.length, dcKwp, moduleWatts, moduleWidthMm, moduleHeightMm, module, segments, planes,
    tilt: fin(s.tilt) || 10, tiltSet: !!fin(s.tilt), azimuth: fin(first?.azimuth ?? s.azimuth) ?? 0,
    coords: siteCoords(layout, project), address: (layout?.site?.address || project?.address || project?.city || "").trim() || null,
    ground: s.system === "Ground-mounted" || project?.type === "Ground-mounted",
    solution, config, panels, inverterChosen: !!cfg?.inverterId,
  };
}

/** The 8,760-hour request, built with the report's rules. null when location or layout is missing. */
export function buildSimRequest(d: StudioDesign, c: ConditionSetSettings): HourlySimRequest | null {
  if (!d.coords || !d.dcKwp || !d.solution) return null;
  const known = c.rackingType === "flush" || c.rackingType === "tilted" || c.rackingType === "ground";
  return {
    lat: d.coords.lat, lng: d.coords.lng,
    capacityKwp: Number(d.dcKwp.toFixed(2)),
    inverterAcKw: d.solution.acNameplateKw || d.dcKwp,
    tiltDeg: d.tilt, azimuthDeg: d.azimuth,
    tempCoeffPmaxPctPerC: d.module?.tempCoeffPmax ?? c.cellTempCoeffPctPerC ?? -0.35,
    inverterEffPct: d.solution.inverter.euroEfficiencyPct || c.inverterEfficiencyPct || 98.4,
    mountingType: known ? c.rackingType : d.ground ? "ground" : d.tilt >= 10 ? "tilted" : "flush",
    albedo: 0.2,
    soilingPct: c.soilingFlatPct ?? 4.5, shadingPct: c.shadingLossPct ?? 2.0, mismatchPct: c.mismatchLossPct ?? 1.5,
    lidPct: c.lidLossPct ?? 1.0, dcLossPct: c.dcWiringLossPct ?? 1.5, acLossPct: c.acWiringLossPct ?? 1.0,
    availabilityPct: c.availabilityPct ?? 98.8, weatherYear: 2024,
  };
}
