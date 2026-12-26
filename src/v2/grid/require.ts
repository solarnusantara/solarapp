// What the capacity class has to hand in (Permen ESDM 2/2024, annex II, B.6) and how far each item is.
import { capacityClass } from "../cad/classes";
import { filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import type { Study } from "./study";

export type ReqState = "siap" | "data" | "ahli";
export type ReqId = "short" | "flow" | "harm" | "load" | "freq" | "stab";
export interface Requirement { id: ReqId; label: string; /** First capacity class that is asked for it. */ from: number; asked: boolean; state: ReqState; note: string; gap?: Gap; /** Results past a limit or rating. */ fails: number }
export const STATE_LABEL: Record<ReqState, string> = { siap: "Siap", data: "Data kurang", ahli: "Perlu ahli" };
export const SHEET_OF: Record<"short" | "flow" | "harm" | "stab", string> = { short: "EL-008", flow: "EL-009", harm: "EL-010", stab: "EL-011" };

const DOC: Partial<Record<ReqId, SiteKey>> = { short: "docShort", flow: "docFlow", harm: "docHarmonics", stab: "docStability" };

export function requirements(study: Study | null, site: SiteData, dcKwp: number, hasLoad: boolean): Requirement[] {
  const cls = capacityClass(dcKwp);
  const item = (id: ReqId, label: string, from: number, own: () => { state: ReqState; note: string; gap?: Gap }, fails = 0): Requirement => {
    const doc = DOC[id] && filled(site, DOC[id]!) ? String(site[DOC[id]!]) : null;
    return { id, label, from, asked: cls >= from, fails, ...(doc ? { state: "siap" as const, note: `Kajian terlampir: ${doc}` } : own()) };
  };
  const checked = (id: "short" | "flow" | "harm") => (study?.signed ? { state: "siap" as const, note: `${SHEET_OF[id]}, diperiksa ${study.signed.name}` } : { state: "ahli" as const, note: `Sudah dihitung di ${SHEET_OF[id]}. ${study?.lapsed ? "Isinya berubah sejak diperiksa." : "Belum diperiksa ahli."}` });
  const need = (gap: Gap) => ({ state: "data" as const, note: gap.text, gap });
  const noNet = { text: "Inverter dan modul di layout", to: "layout" as const };
  const count = (words: string[]) => study?.findings.filter((f) => words.some((w) => f.text.includes(w))).length ?? 0;
  return [
    item("short", "Analisis hubung singkat", 2, () => (!study ? need(noNet) : !study.sc ? need(study.scMissing[0]) : !site.invFaultA ? need({ text: "Arus hubung singkat maksimum inverter", key: "invFaultA" }) : checked("short")), count(["hubung singkat"])),
    item("flow", "Kajian aliran daya (load flow)", 2, () => {
      if (!study) return need(noNet);
      const gap = study.cases.find((c) => !c.flow)?.missing[0];
      return gap ? need(gap) : checked("flow");
    }, count(["Tegangan", "terbebani", "konvergen"])),
    item("harm", "Dampak harmonisa", 2, () => (!study ? need(noNet) : study.harmMissing.length ? need(study.harmMissing[0]) : checked("harm")), study?.harm?.over ?? 0),
    item("load", "Proyeksi beban harian", 2, () => (hasLoad ? { state: "siap", note: "Data meter pelanggan, di Energi dan Laporan" } : need({ text: "Data meter pelanggan", to: "energy" }))),
    item("freq", "Proteksi frekuensi lebih dan kurang", 2, () => (site.ufHz && site.ofHz ? { state: "siap", note: `Putus di bawah ${site.ufHz} Hz dan di atas ${site.ofHz} Hz` } : need({ text: "Batas frekuensi dari datasheet inverter", key: site.ufHz ? "ofHz" : "ufHz" }))),
    item("stab", "Kajian stabilitas", 3, () => ({ state: "ahli", note: "Tidak dihitung di sini. Kirim paket data EL-011 ke ahli." })),
  ];
}
