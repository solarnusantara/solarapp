// What somebody chooses and types for module level electronics: DC optimisers or microinverters.
import type { Group, SiteContext } from "./siteData";

export const OPT = "Optimiser", MICRO = "Mikroinverter";
export interface MlpeSite {
  mlpe?: string;
  optModel?: string; optPer?: number; optInVmax?: number; optInImax?: number; optInPmax?: number; optOutImax?: number; optMin?: number; optMax?: number; optStringPmax?: number; optStringV?: number; optEff?: number;
  microEff?: number; microModel?: string; microPer?: number; microInVmax?: number; microInImax?: number; microInPmax?: number; microW?: number; microA?: number; microVac?: number; microBranchMax?: number; microTrunkMm2?: number; microGrid?: string; /** Units per branch actually used, when fewer than the maker allows. */ microBranchUse?: number;
}

const opt = (c: SiteContext) => c.mlpe === OPT, mic = (c: SiteContext) => c.mlpe === MICRO;
const n = (when: (c: SiteContext) => boolean) => (key: keyof MlpeSite, label: string, unit: string, min: number, max: number, digits = 0) => ({ key, label, unit, min, max, digits, kind: "number" as const, when });
const o = n(opt), m = n(mic);

export const OPT_GROUP: Group = { id: "opt", title: "Optimiser", from: "datasheet optimiser", fields: [
  { key: "optModel", label: "Merek dan tipe optimiser", kind: "text", when: opt },
  o("optPer", "Modul per optimiser, dirangkai seri", "modul", 1, 4), o("optInVmax", "Tegangan masuk maks", "V", 10, 300, 1), o("optInImax", "Arus masuk maks (Isc)", "A", 1, 40, 1), o("optInPmax", "Daya masuk maks", "W", 100, 3000),
  o("optEff", "Efisiensi (CEC atau Euro)", "%", 80, 99.9, 2), o("optOutImax", "Arus keluaran maks", "A", 1, 40, 1), o("optStringV", "Tegangan kerja string dengan optimiser", "V", 50, 1500), o("optMin", "Optimiser paling sedikit per string", "unit", 1, 100), o("optMax", "Optimiser paling banyak per string", "unit", 1, 100), o("optStringPmax", "Daya maks per string", "W", 500, 100000)] };

export const MICRO_GROUP: Group = { id: "micro", title: "Mikroinverter", from: "datasheet mikroinverter", fields: [
  { key: "microModel", label: "Merek dan tipe mikroinverter", kind: "text", when: mic },
  m("microPer", "Modul per unit, satu modul satu input", "modul", 1, 6), m("microInVmax", "Tegangan masuk maks per input", "V", 10, 300, 1), m("microInImax", "Arus masuk maks per input (Isc)", "A", 1, 40, 1), m("microInPmax", "Daya modul maks per input", "W", 100, 1000),
  m("microW", "Daya AC per unit", "W", 100, 5000), m("microEff", "Efisiensi (CEC atau Euro)", "%", 80, 99.9, 2), m("microA", "Arus AC per unit", "A", 0.2, 30, 2), m("microVac", "Tegangan AC keluaran", "V", 100, 480), m("microBranchMax", "Unit paling banyak per cabang AC", "unit", 1, 60), m("microTrunkMm2", "Penampang kabel trunk dari pabrik", "mm²", 1.5, 16, 1),
  { key: "microGrid", label: "Panel AC", kind: "choice", options: ["1 fasa", "3 fasa"], when: mic }] };

export const MLPE_GROUPS: Group[] = [
  { id: "mlpe", title: "Elektronik di modul", from: "pilihan perancang", fields: [{ key: "mlpe", label: "Optimiser atau mikroinverter", kind: "choice", options: [OPT, MICRO], when: (c) => !!c.mlpe }] },
  OPT_GROUP, MICRO_GROUP];
