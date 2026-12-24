// Voltage and current measured on every string, set against what this design should give.
// The datasheet decides where light and temperature were measured too; otherwise equal strings are compared with each other.
import type { SavedLayout } from "../engine/layoutStore";
import type { PVModuleSpec } from "../pvDatabase";
import { stringPlan, type PvString } from "./cad/strings";
import type { StudioDesign } from "./design";
import { planOf } from "./drawings";
import { inverterRows } from "./electrical";
import { num } from "./format";

/** One string as measured. Stored per string, so two people can fill in two strings at the same time. */
export interface Reading {
  voc?: number; isc?: number; /** W/m² on the plane of the modules. */ g?: number; /** °C, back of a module. */ t?: number;
  /** MΩ. "OL": more than the instrument can show, which is good. */ ins?: number | "OL";
  /** Modules in the string when it was measured. */ n?: number; at?: string; by?: string;
}
export interface Earth { name: string; ohm: number | null }
export interface TestInfo { date?: string; instrument?: string; vocTol?: number; iscTol?: number }

/** Practice on site rather than a limit of a standard, so a project can set its own. */
export const DEFAULT_TOL = { vocTol: 5, iscTol: 10 };
export const MIN_INSULATION_MOHM = 1, MAX_EARTH_OHM = 5;
/** In weaker light a module no longer follows its datasheet closely enough to judge it. */
export const MIN_LIGHT = 400;
/** A median of fewer strings says nothing about the odd one. */
const MIN_PEERS = 3;
/** Short by this much of one module is reported, even inside the tolerance: in a long string one missing module is less than 5 %. */
const MODULE_SHARE = 0.7;

const map = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
export const readingsOf = (l: SavedLayout | null): Record<string, Reading> => map((l as any)?.stringTests);
export const earthsOf = (l: SavedLayout | null): Array<Earth & { id: string }> => Object.entries(map((l as any)?.earthTests)).map(([id, e]) => ({ id, name: String(e?.name ?? ""), ohm: Number.isFinite(e?.ohm) ? e.ohm : null }));
export const testInfoOf = (l: SavedLayout | null): TestInfo => map((l as any)?.testInfo) as TestInfo;

/** "M2-S1": the name on site, MPPT and place on that MPPT. */
export function siteNames(strings: PvString[]): Map<string, string> {
  const seen = new Map<string, number>(), out = new Map<string, string>();
  for (const s of strings) { const k = `${s.inverter}/${s.mppt}`, n = (seen.get(k) ?? 0) + 1; seen.set(k, n); out.set(s.name, `M${s.mppt}-S${n}`); }
  return out;
}

/** The same strings, in the same order and with the same numbers, as on the drawings. */
export function projectStrings(d: StudioDesign, layout: SavedLayout | null): PvString[] {
  const s = d.solution, plan = s && planOf(d, layout);
  if (!s || !plan) return [];
  return stringPlan(plan.modules, (b) => `${plan.blocks[b]?.tilt}/${plan.blocks[b]?.azimuth}`, inverterRows(d), s.chosenModulesPerString, s.manualStrings, d.panels.map((p) => p.id)).strings;
}

export type State = "todo" | "ok" | "check" | "fail";
export interface Result {
  name: string; site: string; inverter: number; mppt: number; modules: number; r: Reading;
  /** null: this module is not chosen, so there is no datasheet to go by. */ vocStc: number | null; iscStc: number | null;
  vocExp: number | null; iscExp: number | null; vocDev: number | null; iscDev: number | null; /** What the two were compared with. */ vocBy: "datasheet" | "peers" | null; iscBy: "datasheet" | "peers" | null;
  state: State; notes: string[];
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const has = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isMeasured = (r: Reading) => has(r.voc) || has(r.isc) || r.ins !== undefined;

export function evaluate(strings: PvString[], readings: Record<string, Reading>, module: PVModuleSpec | null, info: TestInfo): Result[] {
  const site = siteNames(strings), tol = { ...DEFAULT_TOL, ...info };
  const measured = strings.map((s) => ({ s, r: readings[s.name] })).filter((x): x is { s: PvString; r: Reading } => !!x.r);
  const lit = (r: Reading) => has(r.g) && r.g >= MIN_LIGHT;
  // A string whose module count changed since is no peer of the others.
  const peers = (n: number, value: (r: Reading) => number | null) => {
    const v = measured.filter((x) => x.s.at.length === n && (x.r.n ?? n) === n).map((x) => value(x.r)).filter(has);
    return v.length >= MIN_PEERS ? median(v) : null;
  };
  const vocOf = (r: Reading) => (has(r.voc) && r.voc > 0 ? r.voc : null), iscOf = (r: Reading) => (has(r.isc) ? r.isc : null), perLight = (r: Reading) => (has(r.isc) && lit(r) ? (r.isc * 1000) / r.g! : null);
  return strings.map((s) => {
    const r = readings[s.name] ?? {}, n = s.at.length, notes: string[] = [];
    const vocStc = module ? n * module.voc : null, iscStc = module?.isc ?? null;
    let vocExp: number | null = null, iscExp: number | null = null, vocBy: Result["vocBy"] = null, iscBy: Result["iscBy"] = null;
    if (has(r.voc)) {
      if (module && has(r.t) && module.tempCoeffVoc !== undefined && !(has(r.g) && r.g < MIN_LIGHT)) { vocExp = n * module.voc * (1 + (module.tempCoeffVoc / 100) * (r.t - 25)); vocBy = "datasheet"; }
      else if ((vocExp = peers(n, vocOf)) !== null) vocBy = "peers";
    }
    if (has(r.isc)) {
      if (module && lit(r)) { iscExp = (module.isc * r.g! / 1000) * (1 + ((module.tempCoeffIsc ?? 0) / 100) * ((r.t ?? 25) - 25)); iscBy = "datasheet"; }
      // Strings measured under different light only compare per unit of light.
      else {
        const same = lit(r) ? peers(n, perLight) : null;
        iscExp = same !== null ? (same * r.g!) / 1000 : peers(n, iscOf);
        if (iscExp !== null) iscBy = "peers";
      }
    }
    const dev = (v: number | undefined, e: number | null) => (has(v) && e ? ((v - e) / e) * 100 : null), vocDev = dev(r.voc, vocExp), iscDev = dev(r.isc, iscExp);
    let state: State = "ok";
    const say = (to: "check" | "fail", text: string) => { notes.push(text); if (state !== "fail") state = to; };
    if (!isMeasured(r)) state = "todo";
    else {
      if (r.n !== undefined && r.n !== n) say("check", `Diukur saat isinya ${r.n} modul, sekarang ${n}. Ukur ulang.`);
      if (has(r.voc) && r.voc < 0) say("fail", "Voc negatif: plus dan minus tertukar.");
      else if (vocDev !== null) {
        const gone = Math.round((-vocDev / 100) * n), short = (-vocDev / 100) * n >= MODULE_SHARE;
        const hint = short && gone >= 1 ? ` Kira-kira setara ${gone} modul tidak terhitung.` : "";
        if (Math.abs(vocDev) > tol.vocTol) say("fail", `Voc ${vocDev < 0 ? "kurang" : "lebih"} ${num(Math.abs(vocDev), 1)}%.${hint}`);
        else if (short) say("check", `Voc kurang ${num(-vocDev, 1)}%, masih dalam batas.${hint}`);
      }
      if (iscDev !== null && Math.abs(iscDev) > tol.iscTol) say("fail", `Isc ${iscDev < 0 ? "kurang" : "lebih"} ${num(Math.abs(iscDev), 1)}%.${iscDev < 0 ? " Periksa bayangan, kotoran, atau sambungan." : ""}`);
      if (has(r.ins) && r.ins < MIN_INSULATION_MOHM) say("fail", `Tahanan isolasi ${num(r.ins, 2)} MΩ, minimal ${MIN_INSULATION_MOHM} MΩ.`);
      if (has(r.g) && r.g < MIN_LIGHT) say("check", `Sinar ${num(r.g)} W/m², terlalu lemah untuk dinilai dengan datasheet.`);
      if (!has(r.voc)) say("check", "Voc belum diisi.");
      else if (r.voc > 0 && vocBy === null) say("check", module ? "Voc belum bisa dinilai: isi suhu modul, atau ukur tiga string yang sama panjang." : "Voc belum bisa dinilai: pilih tipe modul, atau ukur tiga string yang sama panjang.");
      if (!has(r.isc)) say("check", "Isc belum diisi.");
      else if (iscBy === null) say("check", `Isc belum bisa dinilai: ${module ? "isi sinar matahari" : "pilih tipe modul"}, atau ukur tiga string yang sama panjang.`);
    }
    return { name: s.name, site: site.get(s.name)!, inverter: s.inverter, mppt: s.mppt, modules: n, r, vocStc, iscStc, vocExp, iscExp, vocDev, iscDev, vocBy, iscBy, state, notes };
  });
}

export const countStates = (r: Result[]): Record<State, number> => r.reduce((n, x) => ({ ...n, [x.state]: n[x.state] + 1 }), { todo: 0, ok: 0, check: 0, fail: 0 });
/** Readings of strings this design no longer has. */
export const orphans = (strings: PvString[], readings: Record<string, Reading>): string[] => { const now = new Set(strings.map((s) => s.name)); return Object.keys(readings).filter((k) => !now.has(k) && isMeasured(readings[k] ?? {})); };
