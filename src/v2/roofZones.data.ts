// Wind per roof zone, clamps and ballast, worked out by the engine. This gathers the input and adds nothing:
// a coefficient or a capacity nobody gave with its source stays out, and the engine then says what is missing.
import { roofBlocks } from "./roof/blocks";
import { deadLoad } from "./roof/deadLoad";
import { layoutToScene } from "../engine/sceneAdapter";
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { takeoffOf } from "./ground";
import { mountingInputs } from "./mounting";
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
}
const EMPTY: ZoneInputs = { edgeM: null, edgeSpacingM: null, cornerSpacingM: null, spacingSource: "", coef: {}, coefSource: "", windSource: "", capacitySource: "", clampUpliftN: null, clampShearN: null, clampSource: "", ballastKg: null, friction: null, safety: null, ballastSource: "", blocks: {}, sds: null, rp: null, ip: null, seismicSource: "", engineer: "", engineerNo: "" };
export const zoneInputs = (l: SavedLayout | null): ZoneInputs => ({ ...EMPTY, ...((l?.settings as any)?.roofZones ?? {}) });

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
  const ballasted = roofBlocks(layout, d), load = new Map(deadLoad(d, layout).parts.map((p) => [p.id, p]));
  const segments = scene.field_segments.filter((f) => used.has(f.id)).map((f) => {
    const s = segs.get(f.id)!, panels = onRoof(s.panels, s), t = takeoffOf(false, panels, m), area = panels.reduce((n, p) => n + p.w * p.h, 0) / 1e6, blocks = ballasted?.perSeg[f.id];
    const held = friction && safety && blocks ? { block_count: blocks, tributary_area_m2: area / blocks, provided_mass_per_block_kg: z.ballastKg, friction_coefficient: friction, safety_factor: safety } : null;
    // The blocks load the roof whether or not their sliding can be checked. Without that check their weight goes in with the rails;
    // with blocks of unknown number or weight the dead load is left uncomputed rather than too low.
    const part = load.get(f.id), rails = part?.railKg ?? null, hardware = (part?.clampKg ?? 0) + (part?.supportKg ?? 0);
    const loose = held || !part?.ballast ? 0 : part.ballast.kg;
    return {
      field_segment_id: f.id, module_area_m2: area, purlin_spacing_m: null, building_height_m: m.heightM, exposure: m.exposure ? m.exposure.toLowerCase() : null,
      allowable_added_load_kg_m2: sourced(surveyOf(layout).capacityKnM2 === undefined ? null : surveyOf(layout).capacityKnM2! * KG_PER_KN, z.capacitySource),
      module_mass_kg: null, racking_mass_kg: rails === null || loose === null ? null : { value: rails + hardware + loose, source: `Rel ${t.railM.toFixed(1)} m x ${m.railKgPerM} kg/m${hardware ? ` ditambah clamp dan dudukan ${hardware.toFixed(1)} kg` : ""}${loose ? ` ditambah ${blocks} blok x ${z.ballastKg} kg` : ""}` },
      wind_pressure: interior && edge && corner && z.edgeM ? { edge_width_m: z.edgeM, interior, edge, corner, source: z.coefSource.trim() } : null,
      attachments: up && side ? { count: t.supports, uplift_capacity_n: up, shear_capacity_n: side } : null,
      ballast: held,
    };
  });
  const sds = sourced(z.sds, z.seismicSource), rp = sourced(z.rp, z.seismicSource), ip = sourced(z.ip, z.seismicSource);
  const structural = {
    schema_version: 1, basic_wind_speed: sourced(m.windMs, z.windSource), kz: null, kzt: null, kd: null, ke: null,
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

const WARN: Record<string, string> = {
  BASIC_WIND_SPEED_MISSING: "Isi kecepatan angin dasar di Struktur dan mounting.", WIND_SPEED_SOURCE_MISSING: "Isi sumber kecepatan angin.",
  WIND_COEFFICIENT_SOURCE_MISSING: "Faktor angin belum punya sumber.", MODULE_MASS_MISSING: "Berat modul tidak ada di katalog.", RACKING_MASS_MISSING: "Isi berat rel.",
  EXPOSURE_CATEGORY_MISSING: "Pilih kategori eksposur di Struktur dan mounting.", BUILDING_HEIGHT_MISSING: "Isi tinggi atap di Struktur dan mounting.",
  WIND_PRESSURE_COEFFICIENT_MISSING: "Isi lebar tepi, sembilan koefisien angin dan sumbernya.", BALLAST_MASS_MISSING: "Isi berat per blok ballast.", KZ_OUT_OF_TABLE: "Tinggi bangunan di luar tabel, angin belum bisa dihitung.",
  ROOF_CAPACITY_SOURCE_MISSING: "Isi kapasitas atap di Survey dan sumbernya di sini.", ATTACHMENT_CAPACITY_SOURCE_MISSING: "Isi kapasitas klem dan sumbernya.", ATTACHMENT_COUNT_MISSING: "Isi jarak dudukan, supaya jumlah klem diketahui.",
  BALLAST_SOURCE_MISSING: "Isi sumber data ballast.", BALLAST_SEISMIC_INFEASIBLE: "Gesekan ballast tidak cukup menahan gempa.", SEISMIC_INPUT_MISSING: "Data gempa belum diisi, jadi gempa belum dihitung.", SEISMIC_SOURCE_MISSING: "Isi sumber data gempa.",
  STRUCTURAL_ENGINEER_NOT_SET: "Nama dan nomor registrasi ahli struktur belum diisi.", STRUCTURAL_ENGINEER_REVIEW_REQUIRED: "Hasil ini harus diperiksa dan ditandatangani ahli struktur.",
  ROOF_CAPACITY_EXCEEDED: "Beban melebihi kapasitas atap.", ATTACHMENT_UPLIFT_EXCEEDED: "Hisap angin melebihi kapasitas klem.", ATTACHMENT_SHEAR_EXCEEDED: "Gaya geser melebihi kapasitas klem.",
  BALLAST_UPLIFT_EXCEEDED: "Berat ballast kurang untuk hisap angin.", BALLAST_SHEAR_EXCEEDED: "Berat ballast kurang untuk gaya geser.",
};
/** The engine gives clamps one verdict for both forces; each line here says its own. */
export const clampMark = (got: number | null, limit: number | null): Status => (got === null || limit === null ? "not_computed" : got > limit ? "fail" : "pass");
/** Codes may carry a segment id behind a colon; each sentence is said once. */
export const zoneNotes = (r: ZonesReport): string[] => [...new Set([...r.warnings, ...r.segments.flatMap((s) => [...(s.allowable_added_load_kg_m2 === null ? ["ROOF_CAPACITY_SOURCE_MISSING"] : []), ...s.warnings])].map((w) => { const code = w.split(":")[0]; return WARN[code] ?? code; }))];
