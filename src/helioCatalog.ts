// Module / inverter catalog served by the helio engine (`components/catalog`), mapped onto the
// app's PVModuleSpec / InverterSpec. Pure mapping functions first, then the small fetch layer.
//
// Rule: no invented numbers. A field helio does not carry stays `undefined` (UI shows "—"); it is
// never replaced by a default. A SKU with `card: null` cannot be modeled by the engine, so it is
// mapped to an UnmodeledComponent (display only) and never enters the calculation stores.
import { engineJson } from "./engine/client";
import type { InverterSpec, PVModuleSpec, UnmodeledComponent } from "./pvDatabase";

// ---------------- helio wire types (only what we read) ----------------
type Num = number | null | undefined;

export interface HelioSku {
  id: string;
  kind: string;
  manufacturer: string;
  model: string;
  nameplate_w?: Num;
  nameplate_source?: string | null;
  width_m?: Num;
  height_m?: Num;
  depth_m?: Num;
  weight_kg?: Num;
  datasheet_url?: string | null;
  technology?: string | null;
  v_dc_max_v?: Num;
  nb_mppt?: Num;
  v_out_v?: Num;
  p_max_ac_w?: Num;
  spec_source?: string | null;
  favorite?: boolean;
}
export interface HelioModuleCard {
  model_type: string;
  technology?: string | null;
  p_nom_w: number; voc_v: number; isc_a: number; vmp_v: number; imp_a: number; n_cells_series: number;
  temp_coeff_pmax_pct_per_c?: Num; temp_coeff_voc_pct_per_c?: Num; temp_coeff_isc_pct_per_c?: Num;
  bifaciality?: Num; v_max_system_v?: Num; noct_c?: Num;
}
export interface HelioInverterCard {
  model_type: string;
  p_nom_ac_w: number;
  p_max_ac_w?: Num; v_dc_max_v?: Num; v_mpp_min_v?: Num; v_mpp_max_v?: Num; nb_mppt?: Num; v_out_v?: Num;
  i_max_per_mppt_a?: Num; isc_max_per_mppt_a?: Num; strings_per_mppt?: Num; i_max_dc_total_a?: Num;
  i_max_ac_a?: Num; v_dc_nom_v?: Num; efficiency_euro_pct?: Num; efficiency_max_pct?: Num;
}
export interface HelioCatalogItem {
  sku: HelioSku;
  characterization_id: string | null;
  characterization_source: string | null;
  card: HelioModuleCard | HelioInverterCard | null;
  not_modeled_reason: string | null;
}
export interface HelioCatalogPage { items: HelioCatalogItem[]; offset: number; limit: number; next_offset: number | null }

export type HelioKind = "module" | "inverter";
export const HELIO_ID_PREFIX = "helio:";
export const isHelioId = (id: string) => id.startsWith(HELIO_ID_PREFIX);

const num = (v: Num): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const mm = (m: Num): number | undefined => { const n = num(m); return n === undefined ? undefined : Math.round(n * 1000); };
const kw = (w: Num): number | undefined => { const n = num(w); return n === undefined ? undefined : n / 1000; };

function sourceRef(sku: HelioSku, charSource: string | null): string {
  const parts = [sku.spec_source, charSource ? `karakterisasi ${charSource}` : null, sku.datasheet_url].filter(Boolean);
  return parts.length ? `helio — ${parts.join(" · ")}` : "helio";
}

/** Module efficiency = Pnom / (area * 1000 W/m²). Only when both dimensions and power exist. */
export function moduleEfficiencyPct(powerWp: number | undefined, widthM: Num, heightM: Num): number | undefined {
  const w = num(widthM), h = num(heightM);
  if (powerWp === undefined || w === undefined || h === undefined || w <= 0 || h <= 0) return undefined;
  return (powerWp / (w * h * 1000)) * 100;
}

export function mapHelioModule(item: HelioCatalogItem): PVModuleSpec | null {
  const card = item.card as HelioModuleCard | null;
  if (!card) return null;
  const sku = item.sku;
  const powerWp = num(card.p_nom_w) ?? num(sku.nameplate_w);
  if (powerWp === undefined) return null;
  const bf = num(card.bifaciality);
  return {
    id: HELIO_ID_PREFIX + sku.id,
    manufacturer: sku.manufacturer,
    model: sku.model,
    powerWp,
    cellType: card.technology ?? sku.technology ?? undefined,
    bifacial: bf !== undefined ? true : undefined,
    bifacialityFactor: bf,
    widthMm: mm(sku.width_m),
    heightMm: mm(sku.height_m),
    depthMm: mm(sku.depth_m),
    weightKg: num(sku.weight_kg),
    vmp: card.vmp_v,
    imp: card.imp_a,
    voc: card.voc_v,
    isc: card.isc_a,
    efficiencyPct: moduleEfficiencyPct(powerWp, sku.width_m, sku.height_m),
    tempCoeffPmax: num(card.temp_coeff_pmax_pct_per_c),
    tempCoeffVoc: num(card.temp_coeff_voc_pct_per_c),
    tempCoeffIsc: num(card.temp_coeff_isc_pct_per_c),
    maxSystemVoltage: num(card.v_max_system_v),
    sourceRef: sourceRef(sku, item.characterization_source),
  };
}

/**
 * Fasa dari tegangan keluaran nominal. Keluaran fasa-netral inverter 1 fasa paling tinggi 277 V;
 * tegangan fasa-fasa 3 fasa jaringan tegangan rendah 380–480 V (PLN 400 V, SNI 04-0227-2003).
 * Di antara keduanya tidak ditebak, jadi inverter itu tetap tanpa fasa.
 */
export function acVoltageLabel(vOut: number | undefined): string | undefined {
  if (vOut === undefined) return undefined;
  if (vOut >= 380) return `${vOut} V 3-Ph`;
  if (vOut <= 277) return `${vOut} V 1-Ph`;
  return `${vOut} V`;
}

export function mapHelioInverter(item: HelioCatalogItem): InverterSpec | null {
  const card = item.card as HelioInverterCard | null;
  if (!card) return null;
  const sku = item.sku;
  const ratedPowerKw = kw(card.p_nom_ac_w);
  if (ratedPowerKw === undefined) return null;
  const vMin = num(card.v_mpp_min_v), vMax = num(card.v_mpp_max_v);
  const nbMppt = num(card.nb_mppt) ?? num(sku.nb_mppt);
  const perMppt = num(card.strings_per_mppt);
  const vOut = num(card.v_out_v) ?? num(sku.v_out_v);
  const w = mm(sku.width_m), h = mm(sku.height_m), d = mm(sku.depth_m);
  return {
    id: HELIO_ID_PREFIX + sku.id,
    manufacturer: sku.manufacturer,
    model: sku.model,
    ratedPowerKw,
    maxPowerKw: kw(card.p_max_ac_w) ?? kw(sku.p_max_ac_w),
    acVoltage: acVoltageLabel(vOut),
    maxAcCurrentA: num(card.i_max_ac_a),
    maxDcVoltageV: num(card.v_dc_max_v) ?? num(sku.v_dc_max_v),
    mpptVoltageRangeV: vMin !== undefined && vMax !== undefined ? [vMin, vMax] : undefined,
    nominalDcVoltageV: num(card.v_dc_nom_v),
    mpptCount: nbMppt,
    inputsPerMppt: perMppt,
    totalDcInputs: nbMppt !== undefined && perMppt !== undefined ? nbMppt * perMppt : undefined,
    // Datasheet memberi arus per MPPT; total = jumlah batas tiap MPPT (dihitung, bukan ditebak).
    maxDcCurrentA:
      num(card.i_max_dc_total_a) ??
      (num(card.i_max_per_mppt_a) !== undefined && nbMppt !== undefined
        ? num(card.i_max_per_mppt_a)! * nbMppt
        : undefined),
    maxEfficiencyPct: num(card.efficiency_max_pct),
    euroEfficiencyPct: num(card.efficiency_euro_pct),
    dimensionsMm: w !== undefined && h !== undefined && d !== undefined ? [w, h, d] : undefined,
    weightKg: num(sku.weight_kg),
    sourceRef: sourceRef(sku, item.characterization_source),
  };
}

export function mapHelioUnmodeled(item: HelioCatalogItem): UnmodeledComponent {
  const sku = item.sku;
  return {
    id: HELIO_ID_PREFIX + sku.id,
    kind: sku.kind === "inverter" ? "inverter" : "module",
    manufacturer: sku.manufacturer,
    model: sku.model,
    nameplateW: num(sku.nameplate_w) ?? null,
    reason: item.not_modeled_reason ?? "Belum dapat dimodelkan oleh engine.",
    sourceRef: sourceRef(sku, item.characterization_source),
  };
}

export interface MappedPage { modules: PVModuleSpec[]; inverters: InverterSpec[]; unmodeled: UnmodeledComponent[] }

export function mapHelioItems(kind: HelioKind, items: HelioCatalogItem[]): MappedPage {
  const out: MappedPage = { modules: [], inverters: [], unmodeled: [] };
  for (const it of items) {
    if (kind === "module") {
      const m = mapHelioModule(it);
      if (m) out.modules.push(m); else out.unmodeled.push(mapHelioUnmodeled(it));
    } else {
      const i = mapHelioInverter(it);
      if (i) out.inverters.push(i); else out.unmodeled.push(mapHelioUnmodeled(it));
    }
  }
  return out;
}

// ---------------- fetch layer ----------------
const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "") p.set(k, String(v));
  return `?${p.toString()}`;
};

export function fetchHelioPage(
  kind: HelioKind,
  o: { q?: string; offset?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<HelioCatalogPage> {
  return engineJson<HelioCatalogPage>(
    `components/catalog${qs({ kind, q: o.q?.trim() || undefined, offset: o.offset, limit: o.limit ?? 50 })}`,
    { signal },
  );
}

export interface HelioSaveResult { skuId: string; warnings: string[] }

function readSaveResult(r: { sku?: { id?: string }; characterization?: { warnings?: unknown } }): HelioSaveResult {
  const w = r.characterization?.warnings;
  const warnings = Array.isArray(w)
    ? w.map((x) => (typeof x === "string" ? x : (x as { message?: string })?.message ?? JSON.stringify(x)))
    : [];
  return { skuId: r.sku?.id ?? "", warnings };
}

export interface DatasheetPayload {
  kind: HelioKind;
  manufacturer: string;
  model: string;
  nameplate_w: number;
  technology?: string;
  v_dc_max_v?: number;
  nb_mppt?: number;
  v_out_v?: number;
  p_max_ac_w?: number;
  datasheet_url?: string;
  width_m?: number;
  height_m?: number;
  depth_m?: number;
  weight_kg?: number;
  // inverter only
  mppt_v_min_v?: number;
  mppt_v_max_v?: number;
  i_max_per_mppt_a?: number;
  isc_max_per_mppt_a?: number;
  strings_per_mppt?: number;
  v_dc_nom_v?: number;
  efficiency_euro_pct?: number;
  efficiency_max_pct?: number;
}

export async function saveHelioDatasheet(body: DatasheetPayload): Promise<HelioSaveResult> {
  return readSaveResult(await engineJson("components/characterizations/datasheet", { method: "POST", json: body }));
}

export async function uploadHelioCharacterization(file: File, format: "pan" | "ond"): Promise<HelioSaveResult> {
  return readSaveResult(await engineJson(
    `components/characterizations${qs({ format, filename: file.name })}`,
    { method: "POST", raw: await file.arrayBuffer(), headers: { "Content-Type": "application/octet-stream" } },
  ));
}
