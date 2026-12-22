import type { DatasheetPayload } from "./helioCatalog";

// Manual datasheet forms. Only what helio's datasheet route accepts; nothing is pre-filled.
export interface ModuleFormState {
  manufacturer: string;
  model: string;
  powerWp: string;
  technology: string;
  widthMm: string;
  heightMm: string;
  depthMm: string;
  weightKg: string;
  maxSystemVoltage: string;
  datasheetUrl: string;
}

export interface InverterFormState {
  manufacturer: string;
  model: string;
  ratedPowerKw: string;
  maxPowerKw: string;
  vOutV: string;
  maxDcVoltageV: string;
  mpptMinV: string;
  mpptMaxV: string;
  mpptCount: string;
  inputsPerMppt: string;
  iMaxPerMpptA: string;
  iscMaxPerMpptA: string;
  nominalDcVoltageV: string;
  maxEfficiencyPct: string;
  euroEfficiencyPct: string;
  weightKg: string;
  datasheetUrl: string;
}

export type EditorState =
  | { kind: "module"; form: ModuleFormState }
  | { kind: "inverter"; form: InverterFormState };

export function emptyModuleForm(): ModuleFormState {
  return {
    manufacturer: "", model: "", powerWp: "", technology: "", widthMm: "", heightMm: "", depthMm: "",
    weightKg: "", maxSystemVoltage: "", datasheetUrl: "",
  };
}

export function emptyInverterForm(): InverterFormState {
  return {
    manufacturer: "", model: "", ratedPowerKw: "", maxPowerKw: "", vOutV: "", maxDcVoltageV: "",
    mpptMinV: "", mpptMaxV: "", mpptCount: "", inputsPerMppt: "", iMaxPerMpptA: "", iscMaxPerMpptA: "",
    nominalDcVoltageV: "", maxEfficiencyPct: "", euroEfficiencyPct: "", weightKg: "", datasheetUrl: "",
  };
}

/** Blank or non-numeric -> undefined (the field is simply not sent). Never a default. */
function numOrUndef(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
const mmToM = (v: string): number | undefined => { const n = numOrUndef(v); return n === undefined ? undefined : n / 1000; };

export function moduleFormToPayload(f: ModuleFormState): DatasheetPayload | string {
  const p = numOrUndef(f.powerWp);
  if (p === undefined || p <= 0) return "Daya (Wp) wajib diisi dengan angka positif.";
  return {
    kind: "module", manufacturer: f.manufacturer.trim(), model: f.model.trim(), nameplate_w: p,
    technology: f.technology.trim() || undefined,
    v_dc_max_v: numOrUndef(f.maxSystemVoltage),
    datasheet_url: f.datasheetUrl.trim() || undefined,
    width_m: mmToM(f.widthMm), height_m: mmToM(f.heightMm), depth_m: mmToM(f.depthMm),
    weight_kg: numOrUndef(f.weightKg),
  };
}

export function inverterFormToPayload(f: InverterFormState): DatasheetPayload | string {
  const kw = numOrUndef(f.ratedPowerKw);
  const vMin = numOrUndef(f.mpptMinV), vMax = numOrUndef(f.mpptMaxV), iMax = numOrUndef(f.iMaxPerMpptA);
  if (kw === undefined || kw <= 0) return "Daya nominal (kWac) wajib diisi dengan angka positif.";
  if (vMin === undefined || vMax === undefined) return "MPPT Min dan MPPT Max (V) wajib diisi.";
  if (iMax === undefined) return "Arus DC maks per MPPT (A) wajib diisi.";
  const pMaxKw = numOrUndef(f.maxPowerKw);
  return {
    kind: "inverter", manufacturer: f.manufacturer.trim(), model: f.model.trim(), nameplate_w: kw * 1000,
    p_max_ac_w: pMaxKw === undefined ? undefined : pMaxKw * 1000,
    v_out_v: numOrUndef(f.vOutV), v_dc_max_v: numOrUndef(f.maxDcVoltageV),
    mppt_v_min_v: vMin, mppt_v_max_v: vMax, nb_mppt: numOrUndef(f.mpptCount),
    strings_per_mppt: numOrUndef(f.inputsPerMppt),
    i_max_per_mppt_a: iMax, isc_max_per_mppt_a: numOrUndef(f.iscMaxPerMpptA),
    v_dc_nom_v: numOrUndef(f.nominalDcVoltageV),
    efficiency_max_pct: numOrUndef(f.maxEfficiencyPct), efficiency_euro_pct: numOrUndef(f.euroEfficiencyPct),
    weight_kg: numOrUndef(f.weightKg),
    datasheet_url: f.datasheetUrl.trim() || undefined,
  };
}

const DATASHEET_PDF_BASE = "/static/apps/solar-studio/datasheets";
export function getDatasheetPdfUrl(idOrModel: string): string | null {
  const s = (idOrModel || "").toLowerCase();
  // One LONGi datasheet covers the whole 595 to 625M range.
  if (/lr8-66hgd-(595|600|605|610|615|620|625)/.test(s)) return `${DATASHEET_PDF_BASE}/longi-lr8-66hgd-625m.pdf`;
  if (s.includes("jkm650") || (s.includes("jinko") && s.includes("650"))) return `${DATASHEET_PDF_BASE}/jinko-jkm650n-66ql6-bdv.pdf`;
  if (s.includes("hsnv125") || s.includes("hsnv150")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-125-150-g01.pdf`;
  if (s.includes("hsnv60") || s.includes("hsnv75")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-60-75.pdf`;
  if (s.includes("hsnv25") || s.includes("hsnv30") || s.includes("hsnv36") || s.includes("hsnv40") || s.includes("hsnv50")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-25-50k-g01.pdf`;
  if (s.includes("hopesun")) return `${DATASHEET_PDF_BASE}/hopewind-hopesun-8-33ktl.pdf`;
  if (s.includes("sg50cx")) return `${DATASHEET_PDF_BASE}/sungrow-sg50cx.pdf`;
  if (s.includes("sg20cx")) return `${DATASHEET_PDF_BASE}/sungrow-sg20cx.pdf`;
  return null;
}
