// What the capacity class has to hand in (Permen ESDM 2/2024, annex II, B.6) and how far each item is.
import { capacityClass } from "../cad/classes";
import { filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import type { Check, Study } from "./study";

export type ReqState = "siap" | "batas" | "data" | "ahli";
export type ReqId = "short" | "flow" | "harm" | "load" | "freq" | "stab";
export interface Requirement { id: ReqId; label: string; /** First capacity class that is asked for it. */ from: number; asked: boolean; state: ReqState; note: string; gap?: Gap; /** Results past a limit or rating. */ fails: number; /** An attached study recorded for another state of the design. */ stale?: DocKey }
export const STATE_LABEL: Record<ReqState, string> = { siap: "Siap", batas: "Ditandatangani, ada yang melewati batas", data: "Data kurang", ahli: "Perlu ahli" };
export const SHEET_OF: Record<"short" | "flow" | "harm" | "stab", string> = { short: "EL-008", flow: "EL-009", harm: "EL-010", stab: "EL-011" };

export type DocKey = "docShort" | "docFlow" | "docHarmonics" | "docStability";
export const DOC: Partial<Record<ReqId, DocKey>> = { short: "docShort", flow: "docFlow", harm: "docHarmonics", stab: "docStability" };

export function requirements(study: Study | null, site: SiteData, dcKwp: number, hasLoad: boolean): Requirement[] {
  const cls = capacityClass(dcKwp);
  const item = (id: ReqId, label: string, from: number, own: () => { state: ReqState; note: string; gap?: Gap }, fails = 0): Requirement => {
    const key = DOC[id], doc = key && filled(site, key) ? String(site[key]) : null;
    // An attached study holds for the design it was recorded for.
    const stale = doc && study && site.docFor?.[key!] !== study.key ? key : undefined;
    // An attached study does not stand over data that contradicts itself.
    const clash = doc ? study?.open.find((g) => g.clash) : undefined;
    // Without a study there is no design to hold the attached one against.
    const base = !doc ? own() : !study ? { state: "ahli" as const, note: `Lampiran ${doc} belum bisa dicocokkan: desain belum bisa dihitung.` } : clash ? need(clash) : stale ? { state: "ahli" as const, note: `Lampiran ${doc} belum dipastikan untuk desain yang sekarang.` } : { state: "siap" as const, note: `Kajian terlampir: ${doc}` };
    // Nothing that is past a limit is ready, whoever signed it.
    return { id, label, from, asked: cls >= from, fails, stale, ...base, ...(fails && base.state === "siap" ? { state: "batas" as const } : {}) };
  };
  const checked = (id: "short" | "flow" | "harm") => (study?.signed ? { state: "siap" as const, note: `${SHEET_OF[id]}, diperiksa ${study.signed.name}` } : { state: "ahli" as const, note: `Sudah dihitung di ${SHEET_OF[id]}. ${study?.lapsed ? "Isinya berubah sejak diperiksa." : "Belum diperiksa ahli."}` });
  /** The first thing a kind still lacks; a panel rating belongs to the fault study. */
  const gapsOf = (kind: "flow" | "fault" | "harm") => study!.basis[kind].gaps[0] ?? (kind === "fault" ? study!.open.find((g) => /I(cu|cw|pk)Ka$/.test(g.key ?? "")) : undefined);
  const need = (gap: Gap) => ({ state: "data" as const, note: gap.text, gap });
  const noNet = { text: "Inverter dan modul di layout", to: "layout" as const };
  const count = (...checks: Check[]) => study?.findings.filter((f) => checks.includes(f.check)).length ?? 0;
  return [
    item("short", "Analisis hubung singkat", 2, () => (!study ? need(noNet) : gapsOf("fault") ? need(gapsOf("fault")!) : checked("short")), count("icu", "icw", "ipk", "cap")),
    item("flow", "Kajian aliran daya (load flow)", 2, () => {
      if (!study) return need(noNet);
      const gap = gapsOf("flow");
      return gap ? need(gap) : checked("flow");
    }, count("vHigh", "vLow", "load", "busbar", "conv", "export")),
    item("harm", "Dampak harmonisa", 2, () => (!study ? need(noNet) : gapsOf("harm") ? need(gapsOf("harm")!) : checked("harm")), study?.harm?.over ?? 0),
    item("load", "Proyeksi beban harian", 2, () => (hasLoad ? { state: "siap", note: "Data meter pelanggan, di Energi dan Laporan" } : need({ text: "Data meter pelanggan", to: "energy" }))),
    item("freq", "Proteksi frekuensi lebih dan kurang", 2, () => (site.ufHz && site.ofHz ? { state: "siap", note: `Putus di bawah ${site.ufHz} Hz dan di atas ${site.ofHz} Hz` } : need({ text: "Batas frekuensi dari datasheet inverter", key: site.ufHz ? "ofHz" : "ufHz" }))),
    item("stab", "Kajian stabilitas", 3, () => ({ state: "ahli", note: "Tidak dihitung di sini. Kirim paket data EL-011 ke ahli." })),
  ];
}
