// Wind per roof zone, clamps and ballast, worked out by the engine. This gathers the input and adds nothing:
// a coefficient or a capacity nobody gave with its source stays out, and the engine then says what is missing.
import { namedSources } from "../source";
import { roofBlocks } from "./roof/blocks";
import { deadLoad } from "./roof/deadLoad";
import { strength } from "./roof/strength";
import { engineJson } from "../engine/client";
import { layoutToScene } from "../engine/sceneAdapter";
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { takeoffOf } from "./ground";
import { mountingFor, mountingInputs } from "./mounting";
import { moduleKg } from "./sheets";
import { onRoof } from "../pv/slope";
import { surveyOf } from "./survey";

export const ZONES = [["interior", "Tengah"], ["edge", "Tepi"], ["corner", "Sudut"]] as const;
export const FORCES = [["uplift", "Hisap"], ["down", "Tekan"], ["shear", "Geser"]] as const;
type Zone = (typeof ZONES)[number][0]; type Force = (typeof FORCES)[number][0];
export interface ZoneInputs {
  edgeM: number | null; edgeSpacingM: number | null; cornerSpacingM: number | null; spacingSource: string; coef: Partial<Record<Zone, Partial<Record<Force, number | null>>>>; coefSource: string;
  windSource: string; capacitySource: string;
  clampUpliftN: number | null; clampShearN: number | null; clampSource: string;
  ballastKg: number | null; friction: number | null; safety: number | null; ballastSource: string; blocks: Record<string, number | null>;
  sds: number | null; rp: number | null; ip: number | null; seismicSource: string;
  engineer: string; engineerNo: string;
  /** Topographic factor, confirmed by a person; 1,0 on flat ground. */
  kzt: number | null;
  /** What the clamp capacities are: an allowable load, or a strength already reduced by its factor. */
  clampBasis: "" | "izin" | "reduksi";
  /** What the roof capacity figure was given for: added dead load alone, or with wind pushing down. */
  capacityScope: "" | "mati" | "angin";
  /** Slope of the roof surface per segment, degrees; only where it cannot be told from the roof type. */
  slopeDeg?: Record<string, number | null>;
}
const EMPTY: ZoneInputs = { edgeM: null, edgeSpacingM: null, cornerSpacingM: null, spacingSource: "", coef: {}, coefSource: "", windSource: "", capacitySource: "", clampUpliftN: null, clampShearN: null, clampSource: "", ballastKg: null, friction: null, safety: null, ballastSource: "", blocks: {}, sds: null, rp: null, ip: null, seismicSource: "", engineer: "", engineerNo: "", kzt: null, clampBasis: "", capacityScope: "" };
export const zoneInputs = (l: SavedLayout | null): ZoneInputs => namedSources({ ...EMPTY, ...((l?.settings as any)?.roofZones ?? {}) });

/** Kilograms-force per square metre in a kN/m². */
const KG_PER_KN = 1000 / 9.80665;
const sourced = (value: number | null | undefined, source: string) => (typeof value === "number" && Number.isFinite(value) ? { value, source: source.trim() } : null);

/** null while the location is unknown or nothing is drawn. */
export function zonesRequest(layout: SavedLayout | null, d: StudioDesign) {
  if (!layout || !d.coords || d.ground) return null;
  const { scene } = layoutToScene(layout), m = mountingInputs(layout), z = zoneInputs(layout), segs = new Map((layout.segments ?? []).map((s) => [s.id, s]));
  if (!scene.modules.length) return null;
  const used = new Set(scene.modules.map((x) => x.field_segment_id)), zone = (k: Zone) => { const c = z.coef[k]; return typeof c?.uplift === "number" && typeof c.down === "number" && typeof c.shear === "number" ? { uplift: c.uplift, down: c.down, shear: c.shear } : null; };
  const [interior, edge, corner] = [zone("interior"), zone("edge"), zone("corner")], up = sourced(z.clampUpliftN, z.clampSource), side = sourced(z.clampShearN, z.clampSource);
  const friction = sourced(z.friction, z.ballastSource), safety = sourced(z.safety, z.ballastSource);
  const ballasted = roofBlocks(layout, d), load = new Map(deadLoad(d, layout).parts.map((p) => [p.id, p])), { feet } = strength(d, layout);
  const segments = scene.field_segments.filter((f) => used.has(f.id)).map((f) => {
    const s = segs.get(f.id)!, panels = onRoof(s.panels, s), t = takeoffOf(false, panels, mountingFor(layout, s)), area = panels.reduce((n, p) => n + p.w * p.h, 0) / 1e6, blocks = ballasted?.perSeg[f.id];
    // The most heavily loaded support, not the average: its share of roof for the clamps, per block for the ballast.
    const mine = feet.filter((x) => x.seg === f.id), worst = mine.reduce((a, x) => Math.max(a, x.share), 0);
    const perBlock = ballasted?.fromPlan ? mine.reduce((a, x) => (x.blocks ? Math.max(a, x.share / x.blocks) : a), 0) : 0;
    const held = friction && safety && blocks ? { block_count: blocks, tributary_area_m2: perBlock || area / blocks, provided_mass_per_block_kg: z.ballastKg, friction_coefficient: friction, safety_factor: safety } : null;
    // The blocks load the roof whether or not their sliding can be checked. Without that check their weight goes in with the rails;
    // with blocks of unknown number or weight the dead load is left uncomputed rather than too low.
    const part = load.get(f.id), rails = part?.railKg ?? null, hardware = (part?.clampKg ?? 0) + (part?.supportKg ?? 0);
    const loose = held || !part?.ballast ? 0 : part.ballast.kg;
    return {
      field_segment_id: f.id, module_area_m2: area, purlin_spacing_m: null, building_height_m: m.heightM, exposure: m.exposure ? m.exposure.toLowerCase() : null,
      allowable_added_load_kg_m2: sourced(surveyOf(layout).capacityKnM2 === undefined ? null : surveyOf(layout).capacityKnM2! * KG_PER_KN, z.capacitySource),
      module_mass_kg: null, racking_mass_kg: rails === null || loose === null ? null : { value: rails + hardware + loose, source: `Rel ${t.railM.toFixed(1)} m x ${m.railKgPerM} kg/m${hardware ? ` ditambah clamp dan dudukan ${hardware.toFixed(1)} kg` : ""}${loose ? ` ditambah ${blocks} blok x ${z.ballastKg} kg` : ""}` },
      wind_pressure: interior && edge && corner && z.edgeM ? { edge_width_m: z.edgeM, interior, edge, corner, source: z.coefSource.trim() } : null,
      attachments: up && side ? { count: t.supports, ...(worst > 0 && { max_tributary_area_m2: worst }), uplift_capacity_n: up, shear_capacity_n: side } : null,
      ballast: held,
    };
  });
  const sds = sourced(z.sds, z.seismicSource), rp = sourced(z.rp, z.seismicSource), ip = sourced(z.ip, z.seismicSource);
  const structural = {
    schema_version: 1, basic_wind_speed: sourced(m.windMs, z.windSource), kz: null, kzt: sourced(z.kzt, z.windSource), kd: null, ke: null,
    seismic: sds && rp && ip && m.heightM ? { sds, rp, ip, z_m: m.heightM, h_m: m.heightM } : null,
    engineer: z.engineer.trim() && z.engineerNo.trim() ? { name: z.engineer.trim(), reg_number: z.engineerNo.trim() } : null, segments,
  };
  return { scene: { ...scene, field_segments: scene.field_segments.filter((f) => used.has(f.id)), structural }, latitude: d.coords.lat, longitude: d.coords.lng, module_mass_kg: moduleKg(layout, d).kg };
}

type Status = "pass" | "fail" | "not_computed";
export interface ZonesReport {
  velocity_pressure_n_m2: number | null; warnings: string[];
  segments: Array<{
    field_segment_id: string; dead_load_kg_m2: number | null; allowable_added_load_kg_m2: number | null; roof_capacity: { status: Status; total_load_kg_m2: number | null };
    wind: { q_z_n_m2: number; zones: Array<{ zone: Zone; module_count: number; uplift_pa: number; down_pa: number; shear_pa: number }> } | null;
    ballast: { block_count: number; required_kg_per_block: number | null; provided_kg_per_block: number | null; status: Status } | null;
    attachment: { count: number; uplift_n_per_attachment: number | null; uplift_capacity_n: number | null; shear_n_per_attachment: number | null; shear_capacity_n: number | null; status: Status } | null;
    warnings: string[];
  }>;
}
export interface ZonesAnswer { report: ZonesReport; load_cases_csv: string }

const post = (request: unknown) => engineJson<ZonesAnswer>("roof/structural", { method: "POST", raw: JSON.stringify(request), headers: { "Content-Type": "application/json" } });
/** A server from before `max_tributary_area_m2` refuses the whole request, so it is asked again without, and `average` says so. */
export async function askZones(request: NonNullable<ReturnType<typeof zonesRequest>>): Promise<ZonesAnswer & { average?: boolean }> {
  try { return await post(request); }
  catch (e: any) {
    if (!`${e?.message} ${JSON.stringify(e?.detail ?? "")}`.includes("max_tributary_area_m2")) throw e;
    const old = structuredClone(request);
    for (const s of old.scene.structural.segments) if (s.attachments) delete (s.attachments as { max_tributary_area_m2?: number }).max_tributary_area_m2;
    return { ...(await post(old)), average: true };
  }
}
