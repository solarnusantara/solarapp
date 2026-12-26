// What the capacity class has to hand in (Permen ESDM 2/2024, annex II, B.6) and how far each item is.
import { capacityClass } from "../cad/classes";
import { filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import { need as lack } from "./inputs";
import type { Check, Study } from "./study";

export type ReqState = "siap" | "batas" | "data" | "ahli";
export type ReqId = "short" | "flow" | "harm" | "load" | "freq" | "stab";
export interface Requirement { id: ReqId; label: string; /** First capacity class that is asked for it. */ from: number; asked: boolean; state: ReqState; note: string; gap?: Gap; /** Results past a limit or rating. */ fails: number; /** Everything it lacks while `state` is "data"; `gap` is the first. */ gaps: Gap[]; /** An attached study recorded for another state of the design. */ stale?: DocKey }
export const STATE_LABEL: Record<ReqState, string> = { siap: "Siap", batas: "Ditandatangani, ada yang melewati batas", data: "Data kurang", ahli: "Perlu ahli" };
export const SHEET_OF: Record<"short" | "flow" | "harm" | "stab", string> = { short: "EL-008", flow: "EL-009", harm: "EL-010", stab: "EL-011" };

export type DocKey = "docShort" | "docFlow" | "docHarmonics" | "docStability";
export const DOC: Partial<Record<ReqId, DocKey>> = { short: "docShort", flow: "docFlow", harm: "docHarmonics", stab: "docStability" };

const NO_NET: Gap = { text: "Inverter dan modul di layout", to: "layout" };
/** Everything one calculation still lacks; a panel rating belongs to the fault study. */
const calcGaps = (study: Study, kind: "flow" | "fault" | "harm"): Gap[] => [...study.basis[kind].gaps, ...(kind === "fault" ? study.open.filter((g) => /I(cu|cw|pk)Ka$/.test(g.key ?? "")) : [])];
/** What one item lacks by itself, whatever study is attached to it: the one list the rows and the missing fields read. */
export function inputGaps(id: ReqId, study: Study | null, site: SiteData, hasLoad: boolean): Gap[] {
  if (id === "load") return hasLoad ? [] : [{ text: "Data meter pelanggan", to: "energy" }];
  if (id === "freq") return lack(site, "ufHz", "ofHz");
  if (id === "stab") return [];
  return study ? calcGaps(study, id === "short" ? "fault" : id) : [NO_NET];
}

type Base = { state: ReqState; note: string; gap?: Gap; gaps?: Gap[] };
export function requirements(study: Study | null, site: SiteData, dcKwp: number, hasLoad: boolean): Requirement[] {
  const cls = capacityClass(dcKwp);
  const item = (id: ReqId, label: string, from: number, own: () => Base, fails = 0): Requirement => {
    const key = DOC[id], doc = key && filled(site, key) ? String(site[key]) : null;
    // An attached study holds for the design it was recorded for.
    const stale = doc && study && site.docFor?.[key!] !== study.key ? key : undefined;
    // An attached study does not stand over data that contradicts itself.
    const clash = doc ? study?.open.find((g) => g.clash) : undefined;
    // Without a study there is no design to hold the attached one against.
    const base = !doc ? own() : !study ? { state: "ahli" as const, note: `Lampiran ${doc} belum bisa dicocokkan: desain belum bisa dihitung.` } : clash ? need([clash]) : stale ? { state: "ahli" as const, note: `Lampiran ${doc} belum dipastikan untuk desain yang sekarang.` } : { state: "siap" as const, note: `Kajian terlampir: ${doc}` };
    // Nothing that is past a limit is ready, whoever signed it.
    return { id, label, from, asked: cls >= from, fails, stale, gaps: [], ...base, ...(fails && base.state === "siap" ? { state: "batas" as const } : {}) };
  };
  const checked = (id: "short" | "flow" | "harm") => (study?.signed ? { state: "siap" as const, note: `${SHEET_OF[id]}, diperiksa ${study.signed.name}` } : { state: "ahli" as const, note: `Sudah dihitung di ${SHEET_OF[id]}. ${study?.lapsed ? "Isinya berubah sejak diperiksa." : "Belum diperiksa ahli."}` });
  const need = (gaps: Gap[]) => ({ state: "data" as const, note: gaps[0].text, gap: gaps[0], gaps });
  const calc = (id: "short" | "flow" | "harm") => () => { const gaps = inputGaps(id, study, site, hasLoad); return gaps.length ? need(gaps) : checked(id); };
  const freqGaps = inputGaps("freq", study, site, hasLoad);
  const count = (...checks: Check[]) => study?.findings.filter((f) => checks.includes(f.check)).length ?? 0;
  return [
    item("short", "Analisis hubung singkat", 2, calc("short"), count("icu", "icw", "ipk", "cap")),
    item("flow", "Kajian aliran daya (load flow)", 2, calc("flow"), count("vHigh", "vLow", "load", "busbar", "conv", "export")),
    item("harm", "Dampak harmonisa", 2, calc("harm"), study?.harm?.over ?? 0),
    item("load", "Proyeksi beban harian", 2, () => (hasLoad ? { state: "siap", note: "Data meter pelanggan, di Energi dan Laporan" } : need(inputGaps("load", study, site, hasLoad)))),
    item("freq", "Proteksi frekuensi lebih dan kurang", 2, () => (site.ufHz && site.ofHz ? { state: "siap", note: `Putus di bawah ${site.ufHz} Hz dan di atas ${site.ofHz} Hz` } : { ...need(freqGaps.length ? freqGaps : lack({}, "ufHz", "ofHz")), note: "Batas frekuensi dari datasheet inverter" })),
    item("stab", "Kajian stabilitas", 3, () => ({ state: "ahli", note: "Tidak dihitung di sini. Kirim paket data EL-011 ke ahli." })),
  ];
}
