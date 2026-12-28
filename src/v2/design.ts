import { blockOf } from "../pv/aisles";
import { cablePath } from "../pv/cableRoute";
import { firstPin } from "./pins";
import { REPLACED, conversionOf, decidedByMlpe, isMicro, isOptimiser, microDesign, optLengths, optLimits, optimised, overall, type Micro } from "./mlpe";
import { stringOptsOf, type StringOpts } from "./stringOpts";
// One reading of a saved layout, shared by every v2 screen. It follows the same rules as the printed
// report, so the numbers on screen and in the PDF come from the same inputs.
import { trayPaths } from "./roofKit";
import type { HourlySimRequest, Project } from "../api";
import { ELECTRICAL_DEFAULTS, rankInverters, solveElectricalDesign, type ElectricalDesignConfig, type ElectricalSolution } from "../electricalEngine";
import { acVoltage, inverterRows, serviceFor, unitAt } from "./electrical";
import { num } from "./format";
import type { PlaneShade } from "./shading";
import type { SavedLayout } from "../engine/layoutStore";
import { siteOf, type SiteData } from "./siteData";
import { pinsOf, type NamedPin } from "./pins";
import { batteryOf, siteAc, type Battery } from "./battery";
import { groundingInputs, rodOhm } from "./earth";
import { mountingTypeOf, type ConditionSetSettings } from "../gisSolarService";
import { unknownSlopes } from "../pv/roofPlanes";
import { onRoof } from "../pv/slope";
import type { TurnedBox } from "../pv/turned";
import { AUTHENTIC_PV_MODULES, type PVModuleSpec } from "../pvDatabase";

export interface Plane { tilt: number | null; azimuth: number | null; modules: number; /** Modules of each segment on this plane: a micro unit never spans two. */ blocks: number[]; kwp: number; panels: Array<{ x: number; y: number; w: number; h: number; rot?: number }> }
export interface SegmentInfo { id: string; name: string; modules: number; dcKwp: number; tilt: number | null; azimuth: number | null }

export interface StudioDesign {
  modules: number;
  /** Segments on a roof whose kind nobody has said: their height is unknown. */
  slopeUnknown: string[];
  /** null while nothing is drawn: the capacity typed on the project is not a design result. */
  dcKwp: number | null;
  moduleWatts: number;
  moduleWidthMm: number;
  moduleHeightMm: number;
  module: PVModuleSpec | null;
  /** false: `module` only has the same power and size as the drawn one, nobody picked it. */
  moduleChosen: boolean;
  segments: SegmentInfo[];
  planes: Plane[];
  tilt: number;
  tiltSet: boolean;
  azimuth: number;
  coords: { lat: number; lng: number } | null;
  address: string | null;
  ground: boolean;
  solution: ElectricalSolution | null;
  /** Microinverters instead of strings; then `solution` is null. */ micro?: Micro;
  /** The settings `solution` was solved with; null while nothing is drawn. */
  config: ElectricalDesignConfig | null;
  /** As drawn on the map, seen from above. */
  panels: Array<{ id: number; x: number; y: number; w: number; h: number; rot?: number; side?: string; seg?: string; /** Block between the free strips of its roof. */ part?: number }>;
  /** The same modules at their real size on the roof, for areas, rails and clamps. */
  roofPanels: StudioDesign["panels"];
  /** false: the inverter is the automatic recommendation, nobody picked it. */
  inverterChosen: boolean;
  /** false: no inverter in the catalogue passes every string check for this layout, so the suggestion is only the closest. */
  suggestionFits: boolean;
  /** What was brought from site, the utility and the datasheets. */
  site: SiteData;
  /** Pattern and numbering of the strings, when somebody chose them. */
  stringOpts?: StringOpts;
  /** Things placed on the plan besides modules and inverters. */
  pins?: NamedPin[];
  /** The project's battery; absent for most projects. */ battery?: Battery;
  /** Resistance of one earth rod from the soil data, when all of it is given. */
  rodOhm?: number | null;
}

const fin = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
/** Old layouts stored tenths of a watt (5800 for 580 Wp). */
const watts = (v: unknown): number => { const w = fin(v) ?? 0; return w > 1000 ? w / 10 : w; };

/** Segments drawn on one roof differ by a fraction of a degree; that is still one direction. */
/** The modules of a segment with the block between the free strips each stands in. */
const aisled = (x: any): any[] => { const part = blockOf(x, x.panels); return part ? x.panels.map((p: any, i: number) => ({ ...p, part: part[i] })) : x.panels; };
/** For each segment the name of its roof plane; segments facing the same way share one. */
export function roofSides(segs: Array<{ tilt?: unknown; azimuth?: unknown }>): string[] {
  const seen: Array<Pick<Plane, "tilt" | "azimuth">> = [];
  return segs.map((x) => {
    const a = { tilt: fin(x.tilt), azimuth: fin(x.azimuth) }, k = seen.findIndex((b) => samePlane(a, b));
    return String(k >= 0 ? k : seen.push(a) - 1);
  });
}

function samePlane(a: Pick<Plane, "tilt" | "azimuth">, b: Pick<Plane, "tilt" | "azimuth">): boolean {
  if (a.tilt === null || b.tilt === null || a.azimuth === null || b.azimuth === null) return a.tilt === b.tilt && a.azimuth === b.azimuth;
  const turn = Math.abs(a.azimuth - b.azimuth) % 360;
  return Math.abs(a.tilt - b.tilt) <= 1 && Math.min(turn, 360 - turn) <= 3;
}

/** What a project uses until somebody picks an inverter. The layout editor and the Listrik screens must agree on it. */
const BASE_CONFIG = {
  secondaryInverterId: null, secondaryInverterCount: 0, ...ELECTRICAL_DEFAULTS, acCableId: "", manualModulesPerString: null,
  inverterPins: [], mdpPin: null, inverterId: "", inverterCount: 1,
} satisfies ElectricalDesignConfig;

export function suggestedElectrical(a: { panels: StudioDesign["panels"]; watts: number; widthMm: number; heightMm: number; areaW: number; areaH: number; moduleId: string | null; dcKwp: number; perString?: number | null; keepouts?: TurnedBox[] }): { config: ElectricalDesignConfig; fits: boolean } {
  const of = (r: { inverter: { id: string }; count: number }): ElectricalDesignConfig => ({ ...BASE_CONFIG, inverterId: r.inverter.id, inverterCount: r.count, moduleId: a.moduleId, manualModulesPerString: a.perString ?? null });
  // Low voltage PLN is 400 V; an 800 V inverter needs a transformer nobody asked for.
  const all = rankInverters(a.dcKwp, false, 2), low = all.filter((r) => (acVoltage(r.inverter.acVoltage) ?? 400) <= 415);
  const ranked = low.length ? low : all;
  // Each try places every module, so very large sites get fewer.
  for (const r of ranked.slice(0, a.panels.length > 5000 ? 8 : 40)) {
    const config = of(r), s = solveElectricalDesign(a.panels, a.watts, a.widthMm, a.heightMm, a.areaW, a.areaH, config, a.keepouts);
    if (!s.validations.some((v) => v.status === "fail")) return { config, fits: true };
  }
  return { config: of(ranked[0]), fits: false };
}

/** The first catalogue module with this power and size, in either direction. */
export const guessModule = (watt: number, widthMm: number, heightMm: number): PVModuleSpec | null =>
  AUTHENTIC_PV_MODULES.find((m) => m.powerWp === watt && ((m.widthMm === widthMm && m.heightMm === heightMm) || (m.widthMm === heightMm && m.heightMm === widthMm))) ?? null;

/** Obstacles and walkways that equipment has to stand clear of. */
export const keepoutsOf = (l: { obstacles?: any[]; walkways?: any[] } | null | undefined): TurnedBox[] => [...(l?.obstacles ?? []), ...(l?.walkways ?? [])].filter((o) => o.visible !== false && Number.isFinite(o.x) && Number.isFinite(o.y) && o.w > 0 && o.h > 0);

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

  const sides = roofSides(segs), segPanels = segs.flatMap((x, i) => (Array.isArray(x.panels) ? aisled(x).map((p) => ({ ...p, side: sides[i], seg: x.id })) : []));
  // `panels` at the top is for old layouts without segments; beside segments it can be a variant or a moment behind.
  const raw: any[] = segPanels.length || layout?.segments?.length ? segPanels : layout?.panels ?? [];
  const clean = (list: any[]) => list.map((p, i) => ({
    id: fin(p.id) ?? i + 1, x: fin(p.x) ?? 0, y: fin(p.y) ?? 0, w: fin(p.w) || moduleWidthMm, h: fin(p.h) || moduleHeightMm, rot: fin(p.rot) ?? undefined, side: p.side as string | undefined, seg: p.seg as string | undefined, ...(p.part !== undefined && { part: p.part as number }),
  }));
  const panels = clean(raw), roofPanels = segs.some((x) => (x as any).slopeNorth !== undefined) ? segs.flatMap((x) => onRoof(clean((x.panels ?? []).map((p) => ({ ...p, seg: x.id }))), x as any)) : panels;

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
    const at = (segs.find((s) => s.id === x.id)?.panels ?? []).map((p: any) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0, w: fin(p.w) || moduleWidthMm, h: fin(p.h) || moduleHeightMm, rot: fin(p.rot) ?? undefined }));
    if (hit) { hit.modules += x.modules; hit.kwp += x.dcKwp; hit.panels.push(...at); hit.blocks.push(x.modules); }
    else planes.push({ tilt: x.tilt, azimuth: x.azimuth, modules: x.modules, blocks: [x.modules], kwp: x.dcKwp, panels: at });
  }

  const moduleId = first?.moduleId || s.moduleId || cfg?.moduleId || null;
  const picked = AUTHENTIC_PV_MODULES.find((m) => m.id === moduleId) ?? null;
  const module = picked ?? guessModule(moduleWatts, moduleWidthMm, moduleHeightMm);

  let solution: ElectricalSolution | null = null;
  let config: ElectricalDesignConfig | null = null;
  let suggestionFits = true;
  if (panels.length && dcKwp) {
    const areaW = fin(s.areaWidth) || 220000, areaH = fin(s.areaHeight) || 120000, keepouts = keepoutsOf(layout);
    const suggestion = cfg?.inverterId ? null : suggestedElectrical({ panels, watts: moduleWatts, widthMm: moduleWidthMm, heightMm: moduleHeightMm, areaW, areaH, moduleId, dcKwp, perString: cfg?.manualModulesPerString ?? cfg?.modulesPerString ?? null, keepouts });
    const rec = suggestion?.config ?? BASE_CONFIG;
    suggestionFits = suggestion?.fits ?? true;
    config = {
      ...rec,
      inverterId: cfg?.inverterId || rec.inverterId,
      inverterCount: (cfg?.inverterId && fin(cfg.inverterCount)) || rec.inverterCount,
      secondaryInverterId: cfg?.secondaryInverterId ?? null,
      secondaryInverterCount: fin(cfg?.secondaryInverterCount) || 0,
      ...(cfg?.stringJoins && typeof cfg.stringJoins === "object" ? { stringJoins: cfg.stringJoins } : {}),
      ...(cfg?.joinOutM && typeof cfg.joinOutM === "object" ? { joinOutM: cfg.joinOutM } : {}),
      ...(Array.isArray(cfg?.otherInverters) && cfg.otherInverters.length ? { otherInverters: cfg.otherInverters } : {}),
      moduleId,
      stringCableId: cfg?.stringCableId || rec.stringCableId,
      acCableId: cfg?.acCableId || rec.acCableId,
      manualModulesPerString: cfg?.manualModulesPerString ?? cfg?.modulesPerString ?? null,
      manualStrings: Array.isArray(cfg?.manualStrings) && cfg.manualStrings.length ? cfg.manualStrings : null,
      tMinC: fin(cfg?.tMinC) ?? rec.tMinC,
      tMaxCellC: fin(cfg?.tMaxCellC) ?? rec.tMaxCellC,
      inverterPins: Array.isArray(cfg?.inverterPins) ? cfg.inverterPins : [],
      mdpPin: cfg?.mdpPin ?? null,
      ...(cfg?.heldPins?.inverters ? { heldPins: cfg.heldPins } : {}),
      cableAirC: fin(cfg?.cableAirC) || null,
      acLaying: cfg?.acLaying ?? null,
    };
    const site = siteOf(layout);
    solution = solveElectricalDesign(panels, moduleWatts, moduleWidthMm, moduleHeightMm, areaW, areaH, config, keepouts, trayPaths(layout), isOptimiser(site) ? optLengths(site) : null);
  }

  const design: StudioDesign = {
    modules: panels.length, dcKwp, moduleWatts, moduleWidthMm, moduleHeightMm, module, moduleChosen: !!picked, segments, planes,
    tilt: planes[0]?.tilt ?? (fin(s.tilt) || 10), tiltSet: planes.length ? planes.every((p) => p.tilt !== null) : !!fin(s.tilt), azimuth: planes[0]?.azimuth ?? fin(first?.azimuth ?? s.azimuth) ?? 0,
    coords: siteCoords(layout, project), address: (layout?.site?.address || project?.address || project?.city || "").trim() || null,
    ground: s.system === "Ground-mounted" || project?.type === "Ground-mounted",
    slopeUnknown: unknownSlopes(layout, s.system === "Ground-mounted" || project?.type === "Ground-mounted"),
    solution, config, panels, roofPanels, inverterChosen: !!cfg?.inverterId, suggestionFits, site: siteOf(layout), stringOpts: stringOptsOf(layout), pins: pinsOf(layout), rodOhm: rodOhm(groundingInputs(layout)),
  };
  const battery = batteryOf(layout, siteAc(solution ? unitAt(solution, 0) : null));
  if (battery) design.battery = battery;
  if (design.solution && isMicro(design.site)) {
    const s = design.solution, c = design.config!, mdp = c.mdpPin ?? s.mdpPin;
    design.micro = microDesign({ panels, blocks: segments.map((g) => g.modules), site: design.site, config: c, vocColdV: s.vocColdPerMod, module: { wp: s.moduleSpec.powerWp, voc: s.moduleSpec.voc, vmp: s.moduleSpec.vmp, imp: s.moduleSpec.imp, isc: s.moduleSpec.isc, tempCoeffVoc: s.moduleSpec.tempCoeffVoc, tempCoeffPmax: s.moduleSpec.tempCoeffPmax }, panel: { x: mdp.x, y: mdp.y }, trays: trayPaths(layout) });
    design.solution = null;
    // Onward to the main panel: a typed length, or the run from the AC panel to its mark along the tray.
    const u = design.micro, to = design.pins && firstPin(design.pins, "lvmdp");
    u.mainRoute = to && u.panel ? cablePath(u.panel, to, trayPaths(layout)) : null;
    const m = design.site.lvmdpM ?? (u.mainRoute ? Math.max(5, u.mainRoute.mm / 1000 + 5) : null);
    if (u.vac && u.threePhase !== null) u.service = serviceFor(design, { m, amps: u.busyA, threePhase: u.threePhase, vac: u.threePhase && u.vac < 300 ? Math.round(u.vac * Math.sqrt(3)) : u.vac, incomerA: u.incomerA });
    return design;
  }
  if (design.solution && isOptimiser(design.site)) {
    const s = design.solution, o = optimised(s, design.site);
    s.optimiser = { model: o.model, per: o.per, units: o.units, iOut: o.iOut, vString: o.vString };
    s.validations = [...s.validations.filter((v) => !REPLACED.includes(v.id)), ...o.checks];
    const rows = inverterRows(design), pct = Math.max(0, ...rows.map((r) => r.dcDropPct));
    s.validations.push(...optLimits(rows, rows.map((r) => r.inverter), design.site));
    s.validations.push(Number.isFinite(pct) && rows.length ? { id: "opt-drop", status: pct > 1.5 || (s.acVoltageDropPct ?? 0) > 2 ? "warn" : "pass", label: "Drop tegangan kabel dengan optimiser", detail: `DC ${num(pct, 2)} % paling besar, batas 1,5 %. AC ${num(s.acVoltageDropPct ?? null, 2)} %, batas 2 %` }
      : { id: "opt-drop", status: "warn", label: "Drop tegangan DC belum bisa dihitung", detail: "Isi arus keluaran dan tegangan kerja string, dari datasheet optimiser." });
    s.overallStatus = overall(s.validations);
    return design;
  }
  // The solver judges the drop from an average string. Here every string is routed, so the check names the worst one,
  // with the same number as the cable schedule.
  const worst = inverterRows(design).reduce<{ pct: number; name: string } | null>((a, r) => (r.dcWorst && r.dcDropPct > (a?.pct ?? 0) ? { pct: r.dcDropPct, name: r.dcWorst.name } : a), null);
  const open = !!design.solution?.joins && inverterRows(design).some((r) => r.dcOpen);
  if (design.solution && open) design.solution.validations = design.solution.validations.map((v) => (v.id === "vdrop" && v.status === "pass" ? { ...v, status: "warn" } : v));
  if (design.solution && worst) {
    const ac = design.solution.acVoltageDropPct, over = worst.pct > 1.5 || (ac ?? 0) > 2;
    design.solution.validations = design.solution.validations.map((v) => (v.id === "vdrop" ? { ...v, status: over ? "warn" : "pass", label: over ? "Drop tegangan di atas batas" : ac === null ? "Drop tegangan kabel DC" : "Drop tegangan kabel", detail: `${v.detail.replace(/^DC [\d.,]+ %/, `DC ${num(worst.pct, 2)} % di string ${worst.name}`).replace(/ Perbesar kabel\.$/, "").replace(/\.$/, "")}${over ? ". Perbesar kabel." : ""}${open ? " Belum termasuk kabel keluaran combiner: isi panjangnya di layar String." : ""}`, ...(open && !over ? { status: "warn" as const } : {}) } : v));
  }
  return design;
}

/** The 8,760-hour request, built with the report's rules. null when location, layout or a datasheet figure of the module electronics is missing. */
export function buildSimRequest(d: StudioDesign, c: ConditionSetSettings, shade: PlaneShade[] | null = null): HourlySimRequest | null {
  const conv = conversionOf(d);
  if (!d.coords || !d.dcKwp || conv.kind === "unknown") return null;
  const micro = conv.kind === "micro" ? conv.plant : null, s = d.solution;
  if (!micro && !s) return null;
  const stringEff = s ? s.inverter.euroEfficiencyPct || c.inverterEfficiencyPct || 98.4 : 0;
  /** AC power of the units on one roof direction, kW: each direction clips on its own. */
  const unitsKw = (blocks: number[]) => (micro ? (blocks.reduce((a, n) => a + Math.ceil(n / micro.per), 0) * micro.unitW) / 1000 : undefined);
  return {
    lat: d.coords.lat, lng: d.coords.lng,
    capacityKwp: Number(d.dcKwp.toFixed(2)),
    inverterAcKw: micro ? (micro.units * micro.unitW) / 1000 : s!.acNameplateKw || d.dcKwp,
    tiltDeg: d.tilt, azimuthDeg: d.azimuth,
    tempCoeffPmaxPctPerC: d.module?.tempCoeffPmax ?? c.cellTempCoeffPctPerC ?? -0.35,
    inverterEffPct: micro ? micro.effPct : conv.kind === "optimiser" ? (stringEff * conv.effPct) / 100 : stringEff,
    ...(conv.kind !== "string" && { mlpe: { kind: conv.kind, effPct: micro ? micro.effPct : (conv as { effPct: number }).effPct, stringEffPct: micro ? null : stringEff } }),
    mountingType: mountingTypeOf(c, d.ground, d.tilt),
    albedo: 0.2,
    soilingPct: c.soilingFlatPct ?? 4.5, shadingPct: shade ? 0 : c.shadingLossPct ?? 2.0, mismatchPct: decidedByMlpe(conv).includes("mismatchLossPct") ? 0 : c.mismatchLossPct ?? 1.5,
    lidPct: c.lidLossPct ?? 1.0, dcLossPct: decidedByMlpe(conv).includes("dcWiringLossPct") ? 0 : c.dcWiringLossPct ?? 1.5, acLossPct: c.acWiringLossPct ?? 1.0,
    availabilityPct: c.availabilityPct ?? 98.8, weatherYear: 2024,
    planes: d.planes.length
      ? d.planes.map((p, i) => ({ tiltDeg: p.tilt ?? d.tilt, azimuthDeg: p.azimuth ?? d.azimuth, kwp: p.kwp, ...(micro && { acKw: unitsKw(p.blocks) }), ...(shade && { beamShade: shade[i].beam, diffuseShade: shade[i].diffuse }) }))
      : [{ tiltDeg: d.tilt, azimuthDeg: d.azimuth, kwp: d.dcKwp, ...(micro && { acKw: unitsKw([d.modules]) }) }],
  };
}
