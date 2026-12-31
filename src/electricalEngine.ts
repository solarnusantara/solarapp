// electricalEngine.ts — Auto-Sizing Inverter, Temperature-Corrected Stringing,
// K-Means Spatial Placement, and IEC 60228 / SNI PUIL Conductor Sizing Engine.

import { cableRun } from "./pv/cableRoute";
import type { Pt } from "./v2/draft";
import { PANEL_MAX_A, groupUnits, median, type AcPanel } from "./pv/acPanels";
import { freeSpots } from "./pv/freeSpot";
import { placeEquipment } from "./pv/place";
import type { TurnedBox } from "./pv/turned";
import {
  AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, inverterDesignGaps, isDesignableInverter, isDesignableModule,
  type DesignableInverter, type DesignableModule, type InverterSpec, type PVModuleSpec,
} from "./pvDatabase";

export type CableMaterial = "Cu" | "Al";

export interface IecCableOption {
  id: string;
  sizeMm2: number;
  material: CableMaterial;
  label: string;
  /** In air: AC cables at 30 °C (IEC 60364-5-52), PV cables at 60 °C already (EN 50618). */
  ampacityA: number;
}

// Resistivity at ~70°C operating conductor temperature (Ohm·mm²/m)
const RHO_CU_70C = 0.0217;
const RHO_AL_70C = 0.0355;

export const IEC_DC_CABLES: IecCableOption[] = [
  { id: "4-Cu", sizeMm2: 4, material: "Cu", label: "PV1-F 4 mm² (Cu)", ampacityA: 55 },
  { id: "6-Cu", sizeMm2: 6, material: "Cu", label: "PV1-F 6 mm² (Cu)", ampacityA: 70 },
  { id: "10-Cu", sizeMm2: 10, material: "Cu", label: "PV1-F 10 mm² (Cu)", ampacityA: 98 },
  { id: "16-Cu", sizeMm2: 16, material: "Cu", label: "DC XLPE 16 mm² (Cu)", ampacityA: 132 },
  { id: "25-Cu", sizeMm2: 25, material: "Cu", label: "DC XLPE 25 mm² (Cu)", ampacityA: 176 },
  { id: "35-Cu", sizeMm2: 35, material: "Cu", label: "DC XLPE 35 mm² (Cu)", ampacityA: 218 },
  { id: "50-Cu", sizeMm2: 50, material: "Cu", label: "DC XLPE 50 mm² (Cu)", ampacityA: 276 },
  { id: "70-Cu", sizeMm2: 70, material: "Cu", label: "DC XLPE 70 mm² (Cu)", ampacityA: 347 },
  { id: "95-Cu", sizeMm2: 95, material: "Cu", label: "DC XLPE 95 mm² (Cu)", ampacityA: 416 },
  { id: "120-Cu", sizeMm2: 120, material: "Cu", label: "DC XLPE 120 mm² (Cu)", ampacityA: 488 },
  { id: "150-Al", sizeMm2: 150, material: "Al", label: "DC XLPE 150 mm² (Al)", ampacityA: 340 },
  { id: "240-Al", sizeMm2: 240, material: "Al", label: "DC XLPE 240 mm² (Al)", ampacityA: 465 },
];

export const IEC_AC_CABLES: IecCableOption[] = [
  { id: "4-Cu", sizeMm2: 4, material: "Cu", label: "NYY 4 mm² (Cu)", ampacityA: 34 },
  { id: "6-Cu", sizeMm2: 6, material: "Cu", label: "NYY 6 mm² (Cu)", ampacityA: 44 },
  { id: "10-Cu", sizeMm2: 10, material: "Cu", label: "NYY 10 mm² (Cu)", ampacityA: 61 },
  { id: "16-Cu", sizeMm2: 16, material: "Cu", label: "NYY 16 mm² (Cu)", ampacityA: 82 },
  { id: "25-Cu", sizeMm2: 25, material: "Cu", label: "NYY 25 mm² (Cu)", ampacityA: 108 },
  { id: "35-Cu", sizeMm2: 35, material: "Cu", label: "NYY 35 mm² (Cu)", ampacityA: 135 },
  { id: "50-Cu", sizeMm2: 50, material: "Cu", label: "NYY 50 mm² (Cu)", ampacityA: 168 },
  { id: "70-Cu", sizeMm2: 70, material: "Cu", label: "NYY 70 mm² (Cu)", ampacityA: 207 },
  { id: "95-Cu", sizeMm2: 95, material: "Cu", label: "NYY 95 mm² (Cu)", ampacityA: 250 },
  { id: "120-Cu", sizeMm2: 120, material: "Cu", label: "NYY 120 mm² (Cu)", ampacityA: 292 },
  { id: "150-Cu", sizeMm2: 150, material: "Cu", label: "NYY 150 mm² (Cu)", ampacityA: 335 },
  { id: "185-Cu", sizeMm2: 185, material: "Cu", label: "NYY 185 mm² (Cu)", ampacityA: 382 },
  { id: "240-Cu", sizeMm2: 240, material: "Cu", label: "NYY 240 mm² (Cu)", ampacityA: 453 },
  { id: "95-Al", sizeMm2: 95, material: "Al", label: "NA2XY 95 mm² (Al)", ampacityA: 195 },
  { id: "150-Al", sizeMm2: 150, material: "Al", label: "NA2XY 150 mm² (Al)", ampacityA: 255 },
  { id: "240-Al", sizeMm2: 240, material: "Al", label: "NA2XY 240 mm² (Al)", ampacityA: 345 },
];

export interface EquipmentPin {
  id: string;
  label: string;
  x: number; // mm in 2D canvas coordinates
  y: number; // mm in 2D canvas coordinates
  userDragged?: boolean;
}

/** One string somebody drew: modules by their number in the layout, inverter counted from 0, MPPT from 1. */
export interface ManualString { inverter: number; mppt: number; modules: number[]; /** The modules are in the order somebody wired them, plus end first. */ ordered?: boolean }

/**
 * What a project uses until somebody sets it. The only copy: the layout editor saves the whole setup,
 * so a second default there would change the string voltage and the cable of a project nobody touched.
 * 15 °C is the cautious side for the voltage limit of the inverter.
 */
export const ELECTRICAL_DEFAULTS = { stringCableId: "6-Cu", tMinC: 15, tMaxCellC: 65 } as const;

export interface ElectricalDesignConfig {
  inverterId: string;
  inverterCount: number;
  secondaryInverterId?: string | null;
  secondaryInverterCount?: number;
  /** MPPTs whose strings are joined before the inverter, keyed "inverter/mppt" with the inverter counted from 0. */
  stringJoins?: Record<string, "y" | "box">;
  /** Length of each join's output cable to the inverter, m, same keys. */
  joinOutM?: Record<string, number>;
  /** Third and further types. Absent for one or two. */
  otherInverters?: Array<{ id: string; count: number }>;
  moduleId?: string | null;
  stringCableId: string;
  acCableId: string;
  manualModulesPerString?: number | null;
  /** Strings drawn by hand. Absent or empty: divided automatically. */
  manualStrings?: ManualString[] | null;
  tMinC: number; // Coldest ambient temp (°C) for Voc_max check
  tMaxCellC: number; // Hottest cell temp (°C) for Vmp_min check
  inverterPins: EquipmentPin[];
  mdpPin?: EquipmentPin | null;
  /** Where the equipment stood before a setback changed; used while the place is still free. */
  heldPins?: { inverters: Array<{ x: number; y: number }>; panel: { x: number; y: number } } | null;
  /** Hottest air around the AC cables, and how they lie on the tray. Absent: the design rule. */
  cableAirC?: number | null;
  acLaying?: AcLaying | null;
}

/** "apart": at least two diameters of air between neighbours, where the standard asks for no reduction. */
export type AcLaying = "apart" | "touching";
/** The air temperature low-voltage switchgear is rated for (IEC 61439-1), used until somebody gives the site's own. */
export const CABLE_AIR_C = 40;
/** IEC 60364-5-52 table B.52.17: one layer of touching multi-core cables on a perforated tray. From nine on it stays the same. */
const TOUCHING = [1, 0.88, 0.82, 0.77, 0.75, 0.73, 0.73, 0.72, 0.72];
export interface AcFactors { airC: number; laying: AcLaying; circuits: number; group: number; temp: number; total: number }
/** What is left of the table current of a cable where it lies. The temperature part is the rule behind table B.52.14. */
export function acFactors(c: IecCableOption, config: Pick<ElectricalDesignConfig, "cableAirC" | "acLaying">, circuits: number): AcFactors {
  const airC = Number(config.cableAirC) || CABLE_AIR_C, laying = config.acLaying ?? "apart", hot = c.label.startsWith("NYY") ? 70 : 90;
  const temp = Math.sqrt(Math.max(0, hot - airC) / (hot - 30)), group = laying === "touching" ? TOUCHING[Math.min(Math.max(1, circuits), 9) - 1] : 1;
  return { airC, laying, circuits, group, temp, total: temp * group };
}

export interface ValidationItem {
  id: string;
  status: "pass" | "warn" | "fail";
  label: string;
  detail: string;
}

export interface StringGroup {
  inverterIndex: number;
  inverterLabel: string;
  stringCount: number;
  modulesPerString: number;
  /** Modules in no string. */
  remainderModules: number;
  /** Modules per roof plane, to say which plane could not be divided; absent for strings somebody drew. */
  sides?: number[];
  slots: StringSlot[];
  totalModules: number;
  dcKwp: number;
  useCombiner: boolean;
  combinerPos?: { x: number; y: number };
}

export interface WireScheduleRow {
  tier: "DC String" | "DC Home Run" | "AC Feeder";
  wireLabel: string;
  runs: number;
  avgLengthM: number;
  totalLengthM: number;
  currentA: number;
  /** null while the AC panel has no place, so the length is unknown. */
  voltageDropPct: number | null;
  status: "pass" | "warn" | "fail" | "need";
}

export interface ElectricalSolution {
  moduleSpec: DesignableModule;
  inverter: DesignableInverter;
  inverterCount: number;
  secondaryInverter: DesignableInverter | null;
  secondaryInverterCount: number;
  /** Third and further types, in the order of the units. */
  others?: Array<{ inverter: DesignableInverter; count: number }>;
  joins?: ElectricalDesignConfig["stringJoins"];
  joinOutM?: ElectricalDesignConfig["joinOutM"];
  /** Set when every string has optimisers: their figures replace the module sum. Null values are not typed yet. */
  optimiser?: { model: string | null; per: number | null; units: number | null; iOut: number | null; vString: number | null };
  /** The type of every unit, by number. */
  units?: DesignableInverter[];
  inverterSummaryLabel: string;
  totalMpptCount: number;
  totalDcInputsCount: number;
  totalModules: number;
  dcNameplateKwp: number;
  acNameplateKw: number;
  dcAcRatio: number;
  // Temperature-corrected string limits
  tMinC: number;
  tMaxCellC: number;
  vocColdPerMod: number;
  vmpHotPerMod: number;
  minModulesPerString: number;
  maxModulesPerString: number;
  chosenModulesPerString: number;
  totalStrings: number;
  stringVocColdV: number;
  stringVmpNomV: number;
  stringVmpHotV: number;
  // Spatial layout & routing
  inverterPins: EquipmentPin[];
  /** Where the plant meets the site: the only AC panel, or the connection point of several. */
  mdpPin: EquipmentPin;
  /** Equipment that could not stay where it was held. */
  movedPins?: string[];
  acPanels: AcPanel[];
  /** false: some inverter or the AC panel stands where the program proposed it. */
  placed: boolean;
  stringGroups: StringGroup[];
  panelClusterMap: Map<number, number>; // panel.id -> inverterIndex
  panelSideMap: Map<number, number>; // panel.id -> roof plane, as in StringSlot
  /** The strings drawn by hand that still fit this layout; null when they are divided automatically. */
  manualStrings: ManualString[] | null;
  // Conductor & voltage drop
  stringCable: IecCableOption;
  /** The trays its string cables were measured along. */
  trays: Pt[][];
  acCable: IecCableOption;
  /** What its breaker and the voltage drop ask for; differs from `acCable` when another size is stored. */
  acCableAuto: IecCableOption;
  /** What `acCable` carries where it lies, and why. */
  acIzA: number;
  acFactors: AcFactors;
  dcVoltageDropPct: number;
  /** null until the AC panel is placed in the layout. */
  acVoltageDropPct: number | null;
  wireSchedule: WireScheduleRow[];
  validations: ValidationItem[];
  overallStatus: "pass" | "warn" | "fail";
}

export function resolveModuleSpec(watts: number, widthMm: number, heightMm: number, preferredModuleId?: string | null): DesignableModule {
  // Only modules with the temperature coefficients this design needs; a module without
  // them is skipped here rather than given default coefficients.
  const pool = AUTHENTIC_PV_MODULES.filter(isDesignableModule);
  if (preferredModuleId) {
    const byId = pool.find((m) => m.id === preferredModuleId);
    if (byId) return byId;
  }
  const exact = pool.find(
    (m) => m.powerWp === watts && (m.heightMm === widthMm || m.widthMm === widthMm || m.heightMm === heightMm)
  );
  if (exact) return exact;
  const byWatts = pool.find((m) => Math.abs(m.powerWp - watts) <= 10);
  if (byWatts) {
    return { ...byWatts, powerWp: watts };
  }
  const base = pool[1]; // Longi 580 fallback
  const scale = watts / base.powerWp;
  return {
    ...base,
    id: `custom-${watts}w`,
    manufacturer: "Custom PV",
    model: `Module ${watts} Wp`,
    powerWp: watts,
    imp: Number((base.imp * scale).toFixed(2)),
    isc: Number((base.isc * scale).toFixed(2)),
  };
}

/** Inverters for a DC size, best DC/AC ratio with fewest units first. `extraUnits` also offers the same type with more units. */
export function rankInverters(
  totalDcKwp: number,
  preferHybrid: boolean = false,
  extraUnits: number = 0
): Array<{ inverter: DesignableInverter; count: number }> {
  const dc = Math.max(0.5, totalDcKwp);
  const targetAc = dc / 1.15; // Optimal EPC DC/AC ratio ~1.15

  // Only inverters with every datasheet value this design needs (helio items can lack some).
  const designable = AUTHENTIC_INVERTERS.filter(isDesignableInverter);
  const pool = preferHybrid
    ? designable.filter((inv) => inv.type?.toLowerCase().includes("hybrid"))
    : designable;
  const candidates = pool.length > 0 ? pool : designable;

  // 24 units keeps small sites tidy; a site too large for 24 of the biggest type gets as many as it needs.
  const maxUnits = Math.max(24, Math.ceil(targetAc / Math.max(...candidates.map((c) => c.ratedPowerKw))) + extraUnits);
  const ranked: Array<{ inverter: DesignableInverter; count: number; score: number }> = [];

  for (const inv of candidates) {
    // Avoid 1-phase inverter for > 12 kWp systems unless no alternative
    const is1Ph = inv.acVoltage.includes("1-Ph");
    if (dc > 12 && is1Ph) continue;
    if (dc <= 6 && !is1Ph && candidates.some((c) => c.acVoltage.includes("1-Ph"))) continue;

    const fewest = Math.max(1, Math.round(targetAc / inv.ratedPowerKw));
    for (let count = fewest; count <= fewest + extraUnits; count++) {
      if (count > maxUnits) continue;
      const totalAc = inv.ratedPowerKw * count;
      const ratio = dc / totalAc;
      // Penalize out-of-band DC/AC ratio and high unit counts
      const ratioPenalty = Math.abs(ratio - 1.15) * 10 + (ratio > 1.35 || ratio < 0.85 ? 5 : 0);
      const countPenalty = (count - 1) * 0.45;
      if (count > fewest && ratio < 0.95) continue;
      ranked.push({ inverter: inv, count, score: ratioPenalty + countPenalty });
    }
  }
  if (!ranked.length) return [{ inverter: candidates[0], count: 1 }];
  return ranked.sort((a, b) => a.score - b.score);
}

/** Low voltage PLN is 400 V; an 800 V inverter needs a transformer nobody asked for. No voltage in the label counts as low. */
export const isLowVoltage = (inv: { acVoltage: string }): boolean => Number(/(\d{3,4})\s*V/i.exec(inv.acVoltage)?.[1] ?? 400) <= 415;

export function recommendInverter(totalDcKwp: number, preferHybrid: boolean = false): { inverter: DesignableInverter; count: number } {
  const ranked = rankInverters(totalDcKwp, preferHybrid);
  const { inverter, count } = ranked.find((r) => isLowVoltage(r.inverter)) ?? ranked[0];
  return { inverter, count };
}

/**
 * Longest-needed string: starts at the length near the inverter's nominal voltage and grows, within its voltage
 * limits, only when an inverter would otherwise get more strings than it has inputs, or modules would stay unconnected.
 */
export function fitStringLength(auto: number, longest: number, shortest: number, modules: number[][], inputs: number[], mppts: number[] = inputs, /** Also try shorter than `auto`: where the string voltage does not depend on the length. */ shorter = false): number {
  let best = auto, bestOver = Infinity, bestLoose = Infinity;
  const up = Array.from({ length: Math.max(auto, longest) - auto + 1 }, (_, i) => auto + i), down = shorter ? Array.from({ length: Math.max(0, auto - shortest) }, (_, i) => auto - 1 - i) : [];
  for (const n of [...up, ...down]) {
    let over = 0, loose = 0;
    modules.forEach((sides, i) => {
      const slots = stringSlots(sides, n, shortest, inputs[i], mppts[i]);
      over += Math.max(0, slots.length - inputs[i]);
      loose += sides.reduce((a, b) => a + b, 0) - slots.reduce((a, s) => a + s.modules, 0);
    });
    if (over === 0 && loose === 0) return n;
    if (over < bestOver || (over === bestOver && loose < bestLoose)) { best = n; bestOver = over; bestLoose = loose; }
  }
  return best;
}

/** One string: its MPPT, the roof plane its modules come from (null: too few modules for a string on any one plane), and its length. */
export interface StringSlot { mppt: number; side: number | null; modules: number }

/**
 * The strings of one inverter, given its modules per roof plane. A string stays on one plane, and planes share no MPPT
 * while there are enough. A shorter last string, when it still reaches the inverter's lowest voltage, needs an MPPT of
 * its own: in parallel with longer ones it would hold them back.
 */
export function stringSlots(sides: number[], perString: number, shortest: number, inputs: number, mppts: number): StringSlot[] {
  const total = sides.reduce((a, b) => a + b, 0), each = Math.max(1, Math.round(inputs / Math.max(1, mppts)));
  if (!total) return [];
  const whole = sides.map((n, side) => ({ side, full: Math.floor(n / perString), on: 0 })).filter((g) => g.full);
  const short = sides.map((n, side) => ({ side, modules: n % perString })).filter((g) => g.modules && g.modules >= shortest).sort((a, b) => b.modules - a.modules);
  if (!whole.length && !short.length) return [{ mppt: 1, side: null, modules: Math.min(total, perString) }];
  whole.forEach((g) => { g.on = Math.ceil(g.full / each); });
  let free = mppts - whole.reduce((a, g) => a + g.on, 0);
  if (free < 0) {
    const all = whole.flatMap((g) => Array.from({ length: g.full }, () => g.side)), few = Math.floor(all.length / mppts), more = all.length % mppts;
    return all.map((side, k) => ({ mppt: (k < more * (few + 1) ? Math.floor(k / (few + 1)) : more + Math.floor((k - more * (few + 1)) / few)) + 1, side, modules: perString }));
  }
  const alone = short.slice(0, free);
  free -= alone.length;
  for (; free > 0; free--) {
    const g = whole.filter((x) => x.full > x.on).sort((a, b) => b.full / b.on - a.full / a.on)[0];
    if (!g) break;
    g.on += 1;
  }
  let mppt = 0;
  const slots: StringSlot[] = [];
  for (const g of whole) for (let k = 0; k < g.on; k++) {
    mppt += 1;
    for (let i = Math.floor(g.full / g.on) + (k < g.full % g.on ? 1 : 0); i > 0; i--) slots.push({ mppt, side: g.side, modules: perString });
  }
  for (const s of alone) slots.push({ mppt: (mppt += 1), side: s.side, modules: s.modules });
  return slots;
}

export function calcDcVoltageDropPct(
  lengthM: number,
  currentA: number,
  stringVoltageV: number,
  cable: IecCableOption
): number {
  if (stringVoltageV <= 0 || lengthM <= 0 || currentA <= 0) return 0;
  const rho = cable.material === "Cu" ? RHO_CU_70C : RHO_AL_70C;
  const vDrop = (2 * lengthM * currentA * rho) / cable.sizeMm2;
  return Number(((vDrop / stringVoltageV) * 100).toFixed(2));
}

export function calcAcVoltageDropPct(
  lengthM: number,
  currentA: number,
  isThreePhase: boolean,
  cable: IecCableOption
): number {
  if (lengthM <= 0 || currentA <= 0) return 0;
  const rho = cable.material === "Cu" ? RHO_CU_70C : RHO_AL_70C;
  const factor = isThreePhase ? Math.sqrt(3) : 2;
  const vNom = isThreePhase ? 400 : 230;
  const vDrop = (factor * lengthM * currentA * rho) / cable.sizeMm2;
  return Number(((vDrop / vNom) * 100).toFixed(2));
}

/** Standard rated currents, IEC 60898 / IEC 60947-2. */
export const BREAKERS_A = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6300];

/** The smallest cable that its breaker protects and that keeps the drop within 2%. */
export function recommendAcCable(currentA: number, lengthM: number, isThreePhase: boolean, factor: (c: IecCableOption) => number = () => 1): IecCableOption {
  const minAmp = BREAKERS_A.find((a) => a >= currentA * 1.25 - 1e-9) ?? currentA * 1.25;
  for (const c of IEC_AC_CABLES) {
    if (c.material !== "Cu") continue;
    if (c.ampacityA * factor(c) < minAmp) continue;
    const vd = calcAcVoltageDropPct(lengthM, currentA, isThreePhase, c);
    if (vd <= 2.0) return c;
  }
  return IEC_AC_CABLES.find((c) => c.id === "240-Cu") || IEC_AC_CABLES[IEC_AC_CABLES.length - 1];
}

export function recommendDcCable(currentA: number, lengthM: number, stringVoltageV: number): IecCableOption {
  const minAmp = currentA * 1.25;
  for (const c of IEC_DC_CABLES) {
    if (c.ampacityA < minAmp) continue;
    const vd = calcDcVoltageDropPct(lengthM, currentA, stringVoltageV, c);
    if (vd <= 1.5) return c;
  }
  return IEC_DC_CABLES.find((c) => c.id === "10-Cu") || IEC_DC_CABLES[2];
}

interface SimplePanel {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Which roof plane it lies on; modules of one string all lie on the same. */
  side?: string;
}

/** Counts that differ this much more than an even share would overload one inverter while another idles. */
const MAX_UNEVEN = 1.1;
/** Inverters per roof plane in whole numbers, when that shares the modules about evenly; else null. */
export function unitsPerSide(counts: number[], units: number): number[] | null {
  if (counts.length < 2 || units < counts.length) return null;
  const n = counts.map(() => 1), load = (i: number) => counts[i] / n[i];
  for (let k = counts.length; k < units; k++) n[counts.reduce((a, _, i) => (load(i) > load(a) ? i : a), 0)] += 1;
  const even = counts.reduce((a, b) => a + b, 0) / units;
  return counts.every((_, i) => load(i) <= even * MAX_UNEVEN) ? n : null;
}

/** One roof plane per inverter where the numbers allow it, by place on the roof otherwise. */
function sharePanels(panels: SimplePanel[], units: number, alike: boolean, areaW: number, areaH: number): ReturnType<typeof clusterPanels> {
  const sides = [...new Set(panels.map((p) => p.side ?? ""))].map((s) => panels.filter((p) => (p.side ?? "") === s));
  const n = alike ? unitsPerSide(sides.map((s) => s.length), units) : null;
  if (!n) return clusterPanels(panels, units, areaW, areaH);
  const centroids: Array<{ x: number; y: number }> = [], assignments = new Map<number, number>();
  sides.forEach((s, i) => {
    const part = clusterPanels(s, n[i], areaW, areaH), from = centroids.length;
    part.assignments.forEach((unit, id) => assignments.set(id, from + unit));
    centroids.push(...part.centroids);
  });
  return { centroids, assignments };
}

/**
 * Deterministic K-Means spatial clustering (seeded along the longest axis of the array)
 * to place N Inverter centroids cleanly over the 2D panel array.
 */
function clusterPanels(
  panels: SimplePanel[],
  k: number,
  areaW: number,
  areaH: number
): { centroids: Array<{ x: number; y: number }>; assignments: Map<number, number> } {
  const assignments = new Map<number, number>();
  if (panels.length === 0 || k <= 0) {
    const fallback: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < Math.max(1, k); i++) {
      fallback.push({
        x: Math.round(((i + 1) / (Math.max(1, k) + 1)) * areaW),
        y: Math.round(areaH * 0.5),
      });
    }
    return { centroids: fallback, assignments };
  }

  const pts = panels.map((p) => ({ id: p.id, x: p.x + p.w / 2, y: p.y + p.h / 2 }));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);

  // Sort along principal axis for deterministic initial centroids
  const sorted = [...pts].sort((a, b) => (spanX >= spanY ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
  const clampedK = Math.min(k, pts.length);
  const centroids: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < clampedK; i++) {
    const idx = Math.min(sorted.length - 1, Math.floor(((i + 0.5) / clampedK) * sorted.length));
    centroids.push({ x: sorted[idx].x, y: sorted[idx].y });
  }

  // Run 8 K-Means iterations
  for (let iter = 0; iter < 8; iter++) {
    const sums = Array.from({ length: clampedK }, () => ({ x: 0, y: 0, n: 0 }));
    for (const p of pts) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < clampedK; c++) {
        const d = (p.x - centroids[c].x) ** 2 + (p.y - centroids[c].y) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments.set(p.id, bestC);
      sums[bestC].x += p.x;
      sums[bestC].y += p.y;
      sums[bestC].n += 1;
    }
    for (let c = 0; c < clampedK; c++) {
      if (sums[c].n > 0) {
        centroids[c] = { x: Math.round(sums[c].x / sums[c].n), y: Math.round(sums[c].y / sums[c].n) };
      }
    }
  }

  // If user requested more inverters than panels, pad extra centroids neatly
  while (centroids.length < k) {
    const last = centroids[centroids.length - 1] || { x: areaW / 2, y: areaH / 2 };
    centroids.push({ x: last.x + 1500, y: last.y });
  }

  return { centroids, assignments };
}

/** What is left of hand-drawn strings after the layout or the inverters changed. `lost`: places in a string that no longer exist. */
export function usableStrings(list: ManualString[] | null | undefined, ids: ReadonlySet<number>, mppts: number[]): { strings: ManualString[]; lost: number } {
  const seen = new Set<number>(), strings: ManualString[] = [];
  let lost = 0;
  for (const s of Array.isArray(list) ? list : []) {
    const all = Array.isArray(s?.modules) ? s.modules : [], fits = Number.isInteger(s?.inverter) && s.mppt >= 1 && s.mppt <= (mppts[s.inverter] ?? 0);
    const modules = fits ? all.filter((id) => ids.has(id) && !seen.has(id) && !!seen.add(id)) : [];
    lost += all.length - modules.length;
    if (modules.length) strings.push({ inverter: s.inverter, mppt: s.mppt, modules, ...(s.ordered ? { ordered: true } : {}) });
  }
  return { strings, lost };
}

export function solveElectricalDesign(
  panels: SimplePanel[],
  moduleWatts: number,
  moduleWidthMm: number,
  moduleHeightMm: number,
  areaW: number,
  areaH: number,
  config: ElectricalDesignConfig,
  /** What equipment may not stand on, besides the modules. */
  keepouts: TurnedBox[] = [],
  /** Cable trays on the roof: string cables lie in them where they are of use. */
  trays: Pt[][] = [],
  /** Modules a string may hold when electronics on the modules decide it (optimisers), not the module voltage. */
  limits: { min: number; max: number } | null = null
): ElectricalSolution {
  const moduleSpec = resolveModuleSpec(moduleWatts, moduleWidthMm, moduleHeightMm, config.moduleId);
  const requestedPrimary = AUTHENTIC_INVERTERS.find((inv) => inv.id === config.inverterId);
  const requestedSecondary = config.secondaryInverterId
    ? AUTHENTIC_INVERTERS.find((inv) => inv.id === config.secondaryInverterId)
    : undefined;
  const gapNotes: ValidationItem[] = [];
  if (config.inverterId && !requestedPrimary) {
    gapNotes.push({
      id: "inverter-missing-utama",
      status: "warn",
      label: "Inverter tersimpan belum termuat",
      detail: `Inverter ${config.inverterId} tidak ditemukan di katalog yang termuat; sementara memakai saran otomatis. Muat ulang halaman jika katalog baru diperbarui.`,
    });
  }
  for (const [role, inv] of [["utama", requestedPrimary], ["sekunder", requestedSecondary]] as const) {
    if (inv && !isDesignableInverter(inv)) {
      gapNotes.push({
        id: `inverter-gap-${role}`,
        status: "warn",
        label: `Inverter ${role} tidak dipakai`,
        detail: `${inv.manufacturer} ${inv.model}: ${inverterDesignGaps(inv).join(", ")} tidak ada di datasheet. Periksa sendiri.`,
      });
    }
  }
  const inverter: DesignableInverter =
    (requestedPrimary && isDesignableInverter(requestedPrimary) ? requestedPrimary : undefined) ||
    recommendInverter((panels.length * moduleSpec.powerWp) / 1000).inverter;

  const inverterCount = Math.max(1, Math.round(config.inverterCount || 1));
  const requestedSecondaryCount = Math.max(0, Math.round(config.secondaryInverterCount ?? 0));
  const secondaryInverter: DesignableInverter | null =
    requestedSecondary && requestedSecondaryCount > 0 && isDesignableInverter(requestedSecondary)
      ? requestedSecondary
      : null;
  const secondaryInverterCount = secondaryInverter ? requestedSecondaryCount : 0;
  const others = (config.otherInverters ?? []).flatMap((o) => {
    const inv = AUTHENTIC_INVERTERS.find((x) => x.id === o.id), count = Math.max(0, Math.round(o.count || 0));
    return inv && count && isDesignableInverter(inv) ? [{ inverter: inv, count }] : [];
  });
  const kinds = [{ inverter, count: inverterCount }, ...(secondaryInverter ? [{ inverter: secondaryInverter, count: secondaryInverterCount }] : []), ...others];
  const units = kinds.flatMap((k) => Array.from({ length: k.count }, () => k.inverter));
  const totalUnits = units.length;
  const totalMpptCount = units.reduce((a, u) => a + u.mpptCount, 0);
  const totalDcInputsCount = units.reduce((a, u) => a + u.totalDcInputs, 0);
  const inverterSummaryLabel = kinds.map((k) => `${k.count}× ${k.inverter.manufacturer} ${k.inverter.model}`).join(" + ");

  const totalModules = panels.length;
  const dcNameplateKwp = Number(((totalModules * moduleSpec.powerWp) / 1000).toFixed(2));
  const acNameplateKw = Number(units.reduce((a, u) => a + u.ratedPowerKw, 0).toFixed(2));
  const dcAcRatio = acNameplateKw > 0 ? Number((dcNameplateKwp / acNameplateKw).toFixed(2)) : 0;

  const maxDcVoltageV = Math.min(...units.map((u) => u.maxDcVoltageV));
  const mpptMin = Math.max(...units.map((u) => u.mpptVoltageRangeV[0]));
  const mpptMax = Math.min(...units.map((u) => u.mpptVoltageRangeV[1]));

  // Temperature-corrected voltages
  const tMinC = Number.isFinite(config.tMinC) ? config.tMinC : ELECTRICAL_DEFAULTS.tMinC;
  const tMaxCellC = Number.isFinite(config.tMaxCellC) ? config.tMaxCellC : ELECTRICAL_DEFAULTS.tMaxCellC;
  const vocColdPerMod = moduleSpec.voc * (1 + (moduleSpec.tempCoeffVoc / 100) * (tMinC - 25));
  const vmpHotPerMod = moduleSpec.vmp * (1 + (moduleSpec.tempCoeffPmax / 100) * (tMaxCellC - 25));

  const maxModulesPerString = Math.max(1, Math.floor(maxDcVoltageV / vocColdPerMod));
  const minModulesPerString = Math.max(1, Math.ceil(mpptMin / Math.max(1, vmpHotPerMod)));

  // Spatial clustering for inverter pins
  const { centroids, assignments } = sharePanels(panels, totalUnits, units.every((u) => u === inverter), areaW, areaH);
  const unitOf = (i: number) => units[i] ?? inverter;
  const drawn = config.manualStrings?.length ? usableStrings(config.manualStrings, new Set(panels.map((p) => p.id)), Array.from({ length: totalUnits }, (_, i) => unitOf(i).mpptCount)) : null;
  const manual = drawn?.strings.length ? drawn.strings : null, lengths = manual?.map((x) => x.modules.length) ?? [];
  for (const x of manual ?? []) for (const id of x.modules) assignments.set(id, x.inverter);
  const clusterCounts = Array.from({ length: totalUnits }, () => 0);
  const sideNames = [...new Set(panels.map((p) => p.side ?? ""))], sideCounts = Array.from({ length: totalUnits }, () => sideNames.map(() => 0));
  const panelSideMap = new Map(panels.map((p) => [p.id, sideNames.indexOf(p.side ?? "")]));
  const clusterPts = Array.from({ length: totalUnits }, () => ({ x: 0, y: 0, n: 0 }));
  for (const p of panels) {
    const cIdx = assignments.get(p.id) ?? 0;
    if (cIdx < totalUnits) {
      clusterCounts[cIdx] += 1;
      sideCounts[cIdx][panelSideMap.get(p.id)!] += 1;
      clusterPts[cIdx].x += p.x + p.w / 2;
      clusterPts[cIdx].y += p.y + p.h / 2;
      clusterPts[cIdx].n += 1;
    }
  }

  const inputsAt = (i: number) => unitOf(i).totalDcInputs;

  // Pick optimal modules/string near inverter nominal DC voltage
  const idealForNominal = Math.round(inverter.nominalDcVoltageV / Math.max(1, moduleSpec.vmp));
  const shortest = limits?.min ?? minModulesPerString;
  const autoModulesPerString = Math.max(
    shortest,
    Math.min(limits?.max ?? maxModulesPerString, maxModulesPerString, totalModules > 0 ? Math.min(idealForNominal, totalModules) : idealForNominal)
  );
  const chosenModulesPerString =
    manual ? Math.max(...lengths) : config.manualModulesPerString && config.manualModulesPerString > 0
      ? Math.round(config.manualModulesPerString)
      : fitStringLength(autoModulesPerString, limits?.max ?? Math.min(maxModulesPerString, Math.floor(mpptMax / Math.max(1, moduleSpec.vmp))), shortest, sideCounts, clusterCounts.map((_, i) => inputsAt(i)), clusterCounts.map((_, i) => unitOf(i).mpptCount), !!limits);

  const stringVocColdV = Number((chosenModulesPerString * vocColdPerMod).toFixed(1));
  const stringVmpNomV = Number((chosenModulesPerString * moduleSpec.vmp).toFixed(1));
  // The longest string sets the highest voltage, the shortest the lowest.
  const stringVmpHotV = Number(((manual ? Math.min(...lengths) : chosenModulesPerString) * vmpHotPerMod).toFixed(1));

  const ampsOf = (i: number) => { const u = unitOf(i); return u.maxAcCurrentA || (u.ratedPowerKw * 1000) / (u.acVoltage.includes("1-Ph") ? 230 * 0.98 : Math.sqrt(3) * 400 * 0.98); };
  const unitAmps = centroids.map((_, i) => ampsOf(i));
  const proposal = placeEquipment(panels, assignments, totalUnits, keepouts, totalUnits > 1 && unitAmps.reduce((a, b) => a + b, 0) > PANEL_MAX_A);
  const movedPins: string[] = [], held = config.heldPins;
  const stays = (at: { x: number; y: number } | undefined, label: string) => {
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
    const free = ![...panels, ...keepouts].some((b) => at.x + 500 > b.x && at.x - 500 < b.x + b.w && at.y + 350 > b.y && at.y - 350 < b.y + b.h);
    if (!free) movedPins.push(label);
    return free ? { x: at.x, y: at.y } : null;
  };
  const inverterPins: EquipmentPin[] = centroids.map((c, idx) => {
    // Places are kept by number. With another number of inverters each one serves other modules, so the old places mean nothing.
    const existing = config.inverterPins?.length === totalUnits ? config.inverterPins[idx] : undefined;
    if (existing?.userDragged && Number.isFinite(existing.x) && Number.isFinite(existing.y)) {
      return { ...existing, id: `inv-${idx + 1}`, label: `INV-${idx + 1}` };
    }
    return {
      id: `inv-${idx + 1}`,
      label: `INV-${idx + 1}`,
      ...((held?.inverters.length === totalUnits ? stays(held.inverters[idx], `INV-${idx + 1}`) : null) ?? proposal?.units[idx] ?? { x: c.x, y: c.y }),
      userDragged: false,
    };
  });

  const mdpPin: EquipmentPin =
    config.mdpPin && Number.isFinite(config.mdpPin.x) && Number.isFinite(config.mdpPin.y)
      ? { ...config.mdpPin, id: "mdp-main", label: "MDP / PLN" }
      : { id: "mdp-main", label: "MDP / PLN", ...(stays(held?.panel, "ACDB") ?? proposal?.panel ?? { x: Math.max(1500, Math.round(areaW * 0.92)), y: Math.max(1500, Math.round(areaH * 0.85)) }), userDragged: false };
  const placed = !!config.mdpPin && inverterPins.every((p) => p.userDragged);

  // Build per-inverter string groups
  let totalStrings = 0;
  const stringGroups: StringGroup[] = inverterPins.map((pin, idx) => {
    const mods = clusterCounts[idx] || 0;
    const own = manual?.filter((x) => x.inverter === idx);
    const slots = own ? own.map((x) => ({ mppt: x.mppt, side: null, modules: x.modules.length })) : stringSlots(sideCounts[idx], chosenModulesPerString, shortest, inputsAt(idx), unitOf(idx).mpptCount);
    const stringCount = slots.length;
    totalStrings += stringCount;
    const unitInverter = unitOf(idx);
    const useCombiner = stringCount >= 6 && unitInverter.mpptCount <= 2;
    const cx = clusterPts[idx].n > 0 ? Math.round(clusterPts[idx].x / clusterPts[idx].n) : pin.x;
    const cy = clusterPts[idx].n > 0 ? Math.round(clusterPts[idx].y / clusterPts[idx].n) : pin.y;
    return {
      inverterIndex: idx,
      inverterLabel: pin.label,
      stringCount,
      modulesPerString: chosenModulesPerString,
      remainderModules: mods - slots.reduce((a, s) => a + s.modules, 0),
      ...(own ? {} : { sides: sideCounts[idx] }),
      slots,
      totalModules: mods,
      dcKwp: Number(((mods * moduleSpec.powerWp) / 1000).toFixed(2)),
      useCombiner,
      combinerPos: useCombiner ? { x: Math.round((cx + pin.x) / 2), y: Math.round((cy + pin.y) / 2) } : undefined,
    };
  });

  // Joined strings reach the inverter on one input.
  const joined = (i: number, mppt: number) => !!config.stringJoins?.[`${i}/${mppt}`];
  const inputsUsed = stringGroups.map((g, i) => g.slots.filter((x) => !joined(i, x.mppt)).length + new Set(g.slots.filter((x) => joined(i, x.mppt)).map((x) => x.mppt)).size);
  const overfull = stringGroups.filter((_, i) => inputsUsed[i] > inputsAt(i));

  // Compute Manhattan routing distances (mm -> m + vertical allowance)
  let totalDcDistM = 0;
  let dcRuns = 0;
  for (const p of panels) {
    const cIdx = assignments.get(p.id) ?? 0;
    const pin = inverterPins[cIdx] || inverterPins[0];
    if (!pin) continue;
    totalDcDistM += cableRun({ x: p.x + p.w / 2, y: p.y + p.h / 2 }, pin, trays).mm / 1000;
    dcRuns += 1;
  }
  const avgPanelToInvM = dcRuns > 0 ? totalDcDistM / dcRuns : 12;
  // Each string run = avg panel->inverter distance + 4m vertical/conduit allowance (one-way)
  const avgStringLengthM = Number(Math.max(5, avgPanelToInvM + 4).toFixed(1));
  const totalStringCableM = Number((Math.max(1, totalStrings) * avgStringLengthM * 2).toFixed(1)); // + and - conductors

  const isThreePhase = !inverter.acVoltage.includes("1-Ph");
  const maxUnitRatedKw = Math.max(...units.map((u) => u.ratedPowerKw));
  const acCurrentPerInverter = Number(
    (
      (maxUnitRatedKw * 1000) /
      (isThreePhase ? Math.sqrt(3) * 400 * 0.98 : 230 * 0.98)
    ).toFixed(1)
  );

  // One AC panel stands where it was put. A plant too large for one gets several, each beside its own inverters.
  const groups = groupUnits(inverterPins, unitAmps);
  const spot = groups.length > 1 ? freeSpots([...panels, ...keepouts, ...inverterPins.map((p) => ({ x: p.x - 500, y: p.y - 350, w: 1000, h: 700 }))]) : null;
  const acPanels: AcPanel[] = groups.map((units) => ({
    ...(spot ? spot(median(units.map((i) => inverterPins[i].x)), median(units.map((i) => inverterPins[i].y)), 2500, 1500) : { x: mdpPin.x, y: mdpPin.y }),
    units, amps: units.reduce((a, i) => a + unitAmps[i], 0),
  }));
  let totalAcDistM = 0, longestAcM = 0;
  for (const q of acPanels) for (const i of q.units) {
    const pin = inverterPins[i], distM = (Math.abs(pin.x - q.x) + Math.abs(pin.y - q.y)) / 1000 + 5; // +5m vertical drop to MDP
    totalAcDistM += Math.max(5, distM);
    longestAcM = Math.max(longestAcM, distM);
  }
  const avgAcLengthM = Number((totalAcDistM / inverterPins.length).toFixed(1));
  const totalAcCableM = Number(totalAcDistM.toFixed(1));

  const stringCable =
    IEC_DC_CABLES.find((c) => c.id === config.stringCableId) ||
    recommendDcCable(moduleSpec.imp, avgStringLengthM, stringVmpNomV);

  const acMaxA = Math.max(inverter.maxAcCurrentA || acCurrentPerInverter, ...units.map((u) => u.maxAcCurrentA || 0));
  // The feeders of one AC panel share its tray.
  const feeders = Math.max(1, ...acPanels.map((q) => q.units.length)), factorsOf = (c: IecCableOption) => acFactors(c, config, feeders);
  const acCableAuto = recommendAcCable(acMaxA, totalModules ? longestAcM : 0, isThreePhase, (c) => factorsOf(c).total);
  const acCable = IEC_AC_CABLES.find((c) => c.id === config.acCableId) || acCableAuto;
  const cableFactors = factorsOf(acCable), acIzA = acCable.ampacityA * cableFactors.total, autoIzA = acCableAuto.ampacityA * factorsOf(acCableAuto).total;

  const dcVoltageDropPct = calcDcVoltageDropPct(avgStringLengthM, moduleSpec.imp, stringVmpNomV, stringCable);
  // The longest feeder decides: an average would pass while the farthest inverter does not.
  // Without modules there is no array to stand beside, so no length either.
  const acVoltageDropPct = totalModules ? calcAcVoltageDropPct(longestAcM, acMaxA, isThreePhase, acCable) : null;

  const wireSchedule: WireScheduleRow[] = [
    {
      tier: "DC String",
      wireLabel: stringCable.label,
      runs: Math.max(1, totalStrings) * 2, // Pos + Neg
      avgLengthM: avgStringLengthM,
      totalLengthM: totalStringCableM,
      currentA: moduleSpec.imp,
      voltageDropPct: dcVoltageDropPct,
      status: dcVoltageDropPct <= 1.5 ? "pass" : dcVoltageDropPct <= 2.5 ? "warn" : "fail",
    },
    {
      tier: "AC Feeder",
      wireLabel: `${isThreePhase ? "4×" : "3×"} ${acCable.label}`,
      runs: totalUnits,
      avgLengthM: avgAcLengthM,
      totalLengthM: totalAcCableM,
      currentA: acCurrentPerInverter,
      voltageDropPct: acVoltageDropPct,
      status: acVoltageDropPct === null ? "need" : acVoltageDropPct <= 2.0 ? "pass" : acVoltageDropPct <= 3.0 ? "warn" : "fail",
    },
  ];

  // Electrical Validation Gate
  const validations: ValidationItem[] = [...gapNotes];
  const n = (v: number, digits = 0) => v.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });

  if (drawn?.lost) validations.push({
    id: "manual-strings", status: "warn", label: manual ? "String manual tidak lengkap lagi" : "String manual tidak dipakai",
    detail: manual ? `${n(drawn.lost)} modul di string manual sudah tidak ada di layout, atau inverternya sudah diganti. Lengkapi di denah String.` : "Semua modulnya sudah diganti di layout, atau inverternya sudah diganti. String dibagi otomatis lagi.",
  });
  // Drawn by hand, one MPPT can get more strings than it has inputs while the inverter as a whole still has room.
  const crowded = [...new Set((manual ?? []).filter((x) => !joined(x.inverter, x.mppt) && manual!.filter((y) => y.inverter === x.inverter && y.mppt === x.mppt).length > Math.max(1, Math.round(unitOf(x.inverter).totalDcInputs / unitOf(x.inverter).mpptCount))).map((x) => `INV-${x.inverter + 1} MPPT ${x.mppt}`))];

  // 1. Voc Cold check
  if (stringVocColdV <= maxDcVoltageV) {
    validations.push({
      id: "voc-cold",
      status: "pass",
      label: `Voc string pada ${n(tMinC)} °C`,
      detail: `${n(stringVocColdV, 1)} V, batas inverter ${n(maxDcVoltageV)} V`,
    });
  } else {
    validations.push({
      id: "voc-cold",
      status: "fail",
      label: `Voc string pada ${n(tMinC)} °C melebihi batas inverter`,
      detail: `${n(stringVocColdV, 1)} V, batas inverter ${n(maxDcVoltageV)} V. Kurangi modul per string.`,
    });
  }

  // 2. Vmp Hot within MPPT window
  if (stringVmpHotV >= mpptMin && stringVmpNomV <= mpptMax) {
    validations.push({
      id: "vmp-mppt",
      status: "pass",
      label: "Tegangan string di rentang MPPT",
      detail: `Vmp ${n(stringVmpHotV, 1)} V saat panas, ${n(stringVmpNomV, 1)} V nominal, rentang ${n(mpptMin)} sampai ${n(mpptMax)} V`,
    });
  } else {
    validations.push({
      id: "vmp-mppt",
      status: "fail",
      label: "Tegangan string di luar rentang MPPT",
      detail: `Vmp ${n(stringVmpHotV, 1)} V saat panas, ${n(stringVmpNomV, 1)} V nominal, rentang ${n(mpptMin)} sampai ${n(mpptMax)} V`,
    });
  }

  // 3. String count vs Inverter DC Inputs
  const maxTotalInputs = totalDcInputsCount;
  const usedInputs = inputsUsed.reduce((a, b) => a + b, 0);
  if (usedInputs <= maxTotalInputs && !overfull.length && !crowded.length) {
    validations.push({
      id: "mppt-inputs",
      status: "pass",
      label: "Jumlah input inverter",
      detail: `${n(totalStrings)} string, tersedia ${n(maxTotalInputs)} input di ${n(totalMpptCount)} MPPT`,
    });
  } else {
    validations.push({
      id: "mppt-inputs",
      status: "fail",
      label: "Jumlah string melebihi input inverter",
      detail: crowded.length && usedInputs <= maxTotalInputs && !overfull.length
        ? `${crowded.slice(0, 4).join(", ")} mendapat lebih banyak string daripada inputnya. Pindahkan ke MPPT lain.`
        : usedInputs > maxTotalInputs
        ? `${totalStrings} string, tersedia ${maxTotalInputs} input. Tambah unit inverter atau panjangkan string.`
        : `${overfull.map((g) => `${g.inverterLabel} ${g.stringCount} string`).join(", ")}, melebihi ${inputsAt(overfull[0].inverterIndex)} input per unit. Tambah unit inverter atau panjangkan string.`,
    });
  }

  // 4. Current per MPPT check
  const maxIscPerInput = inverter.maxDcCurrentA / Math.max(1, inverter.totalDcInputs);
  if (moduleSpec.isc <= maxIscPerInput) {
    validations.push({
      id: "isc-mppt",
      status: "pass",
      label: "Arus string (Isc)",
      detail: `${n(moduleSpec.isc, 2)} A per string, input inverter ${n(maxIscPerInput, 1)} A`,
    });
  } else {
    validations.push({
      id: "isc-mppt",
      status: "warn",
      label: "Arus string melebihi arus input",
      detail: `${n(moduleSpec.isc, 2)} A per string, input inverter ${n(maxIscPerInput, 1)} A`,
    });
  }

  // 5. DC/AC Ratio
  if (totalModules === 0) {
    validations.push({
      id: "dc-ac",
      status: "warn",
      label: "Belum ada modul di layout",
      detail: "Isi modul di layout lebih dulu.",
    });
  } else if (dcAcRatio >= 0.95 && dcAcRatio <= 1.35) {
    validations.push({
      id: "dc-ac",
      status: "pass",
      label: "Rasio DC/AC",
      detail: `${n(dcAcRatio, 2)}, dari ${n(dcNameplateKwp, 1)} kWp dan ${n(acNameplateKw, 1)} kW AC`,
    });
  } else if (dcAcRatio > 1.35) {
    validations.push({
      id: "dc-ac",
      status: "warn",
      label: "Rasio DC/AC tinggi",
      detail: `${n(dcAcRatio, 2)}, sebaiknya paling tinggi 1,35. Sebagian energi siang terpotong.`,
    });
  } else {
    validations.push({
      id: "dc-ac",
      status: "warn",
      label: "Inverter terlalu besar",
      detail: `Rasio DC/AC ${n(dcAcRatio, 2)}, sebaiknya paling rendah 0,95.`,
    });
  }

  // 6. Voltage Drop check
  const dropText = `DC ${n(dcVoltageDropPct, 2)} % dari batas 1,5 %, ${acVoltageDropPct === null ? "AC menunggu modul di layout" : `AC ${n(acVoltageDropPct, 2)} % dari batas 2 %${placed ? "" : ", posisi otomatis"}`}`;
  if (dcVoltageDropPct <= 1.5 && (acVoltageDropPct ?? 0) <= 2.0) {
    validations.push({
      id: "vdrop",
      status: "pass",
      label: acVoltageDropPct === null ? "Drop tegangan kabel DC" : "Drop tegangan kabel",
      detail: dropText,
    });
  } else {
    validations.push({
      id: "vdrop",
      status: "warn",
      label: "Drop tegangan di atas batas",
      detail: `${dropText}. Perbesar kabel.`,
    });
  }

  // 7. The feeder must carry whatever its breaker lets through.
  const breakerA = BREAKERS_A.find((a) => a >= acMaxA * 1.25 - 1e-9);
  if (breakerA && acIzA < breakerA) validations.push({
    id: "ac-cable", status: "warn", label: "Kabel AC lebih lemah dari MCCB",
    detail: `${acCable.label} mampu ${n(acIzA)} A pada udara ${n(cableFactors.airC)} °C${cableFactors.group < 1 ? ", rapat di tray" : ""}, MCCB ${n(breakerA)} A. ${autoIzA >= breakerA ? `Pakai ${n(acCableAuto.sizeMm2)} mm².` : cableFactors.group < 1 ? "Beri jarak antar kabel, atau pakai kabel paralel." : "Butuh kabel paralel."}`,
  });

  const overallStatus = validations.some((v) => v.status === "fail")
    ? "fail"
    : validations.some((v) => v.status === "warn")
      ? "warn"
      : "pass";

  return {
    moduleSpec,
    inverter,
    inverterCount,
    secondaryInverter,
    secondaryInverterCount,
    others,
    units,
    joins: config.stringJoins,
    joinOutM: config.joinOutM,
    inverterSummaryLabel,
    totalMpptCount,
    totalDcInputsCount,
    totalModules,
    dcNameplateKwp,
    acNameplateKw,
    dcAcRatio,
    tMinC,
    tMaxCellC,
    vocColdPerMod,
    vmpHotPerMod,
    minModulesPerString,
    maxModulesPerString,
    chosenModulesPerString,
    totalStrings,
    stringVocColdV,
    stringVmpNomV,
    stringVmpHotV,
    inverterPins,
    mdpPin,
    ...(movedPins.length ? { movedPins } : {}),
    acPanels,
    placed,
    stringGroups,
    panelClusterMap: assignments,
    panelSideMap,
    manualStrings: manual,
    stringCable,
    trays,
    acCable,
    acCableAuto,
    acIzA,
    acFactors: cableFactors,
    dcVoltageDropPct,
    acVoltageDropPct,
    wireSchedule,
    validations,
    overallStatus,
  };
}
