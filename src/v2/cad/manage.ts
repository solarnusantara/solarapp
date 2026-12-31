// What the drafter changed about the set: which sheets go out, in what order, under which number and title.
// Stored per sheet (`sheetSet`) so two people arranging different sheets do not write over each other.
import type { SavedLayout } from "../../engine/layoutStore";

export const GROUPS = [["GN", "Umum"], ["PV", "Modul dan mounting"], ["EL", "Listrik"], ["TS", "Uji"], ["ST", "Struktur"], ["DOC", "Dokumen"], ["LT", "Lembar sendiri"]] as const;
export type Group = (typeof GROUPS)[number][0];
const SERIES: Record<string, Group> = { GN: "GN", PV: "PV", CV: "PV", EL: "EL", SG: "EL", TS: "TS", ST: "ST", BQ: "DOC", DOC: "DOC", AB: "DOC" };
export const groupOf = (no: string): Group => SERIES[no.split("-")[0]] ?? "LT";
const rank = (g: Group) => GROUPS.findIndex((x) => x[0] === g);

export interface Change { off?: boolean; no?: string; title?: string }
export interface SheetSet { sheets: Record<string, Change>; order: string[] }
export const NO_MAX = 16, TITLE_MAX = 60;
/** AB and KOM belong to the lists a revision adds. */
export const validNo = (t: string) => /^[A-Za-z0-9][A-Za-z0-9 ./-]{0,15}$/.test(t) && !/^(AB|KOM)-/i.test(t);

/**
 * Schematic detail and structural sheets hidden from issued sets by default until the required
 * manufacturer datasheet or licensed structural sign-off is provided.
 */
export const DEFAULT_OFF_SHEETS: Readonly<Record<string, string>> = {
  "detail-attach": "Datasheet dudukan/klem, torsi, sekrup, dan kedap air dari pabrikan",
  "roof-section": "Datasheet sistem mounting, jarak modul dari atap, dan verifikasi ahli struktur",
  "detail-inverter": "Datasheet ukuran dan ruang bebas pemasangan inverter serta jenis dinding/rangka",
  "detail-support": "Datasheet penyangga tray, grating jalur jalan, angkur K3, dan detail sipil",
  "detail-acdb": "Shop drawing dan ukuran panel ACDB dari pembuat panel",
  load: "Kapasitas atap, berat material aktual, dan tanda tangan ahli struktur berlisensi (SNI 1727:2020)",
};

export function defaultOffReason(id: string): string | null {
  if (DEFAULT_OFF_SHEETS[id]) return DEFAULT_OFF_SHEETS[id];
  if (id.startsWith("roof-section-")) return DEFAULT_OFF_SHEETS["roof-section"];
  if (id.startsWith("detail-inverter-")) return DEFAULT_OFF_SHEETS["detail-inverter"];
  if (id.startsWith("detail-support-")) return DEFAULT_OFF_SHEETS["detail-support"];
  return null;
}

const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
export function sheetSetOf(layout: SavedLayout | null | undefined): SheetSet {
  const sheets: Record<string, Change> = {};
  for (const [id, v] of Object.entries(obj((layout as any)?.sheetSet))) {
    const no = typeof v?.no === "string" && validNo(v.no.trim()) ? v.no.trim() : undefined, title = typeof v?.title === "string" ? v.title.trim().slice(0, TITLE_MAX) : "";
    const hasOff = typeof v?.off === "boolean";
    if (hasOff || no || title) sheets[id] = { ...(hasOff && { off: v.off as boolean }), ...(no && { no }), ...(title && { title }) };
  }
  const order = (layout as any)?.sheetOrder;
  return { sheets, order: Array.isArray(order) ? order.filter((x) => typeof x === "string") : [] };
}

/** By group, and inside a group in the drafter's order; a sheet the order does not know stays behind the one it follows. */
export function arrange<T extends { id: string; group: Group }>(list: T[], order: string[]): T[] {
  const known = new Map(order.map((id, i) => [id, i])), at = new Map<string, number>();
  const last = new Map<Group, number>();
  list.forEach((s, i) => {
    const mine = known.get(s.id);
    at.set(s.id, mine ?? (last.get(s.group) ?? -1) + (i + 1) * 1e-6);
    if (mine !== undefined) last.set(s.group, mine);
  });
  return [...list].sort((a, b) => rank(a.group) - rank(b.group) || at.get(a.id)! - at.get(b.id)!);
}

/** The number each sheet gets. Never the same twice: a chosen number wins, the program's own then gets a letter. */
export function numbersFor(list: Array<{ id: string; no: string }>, chosen: Record<string, Change>): Map<string, string> {
  const out = new Map<string, string>(), used = new Set<string>();
  const take = (id: string, no: string) => {
    let free = no;
    for (let i = 0; used.has(free.toUpperCase()) || used.has(free); i++) free = `${no}-${String.fromCharCode(65 + (i % 26))}${i >= 26 ? i : ""}`;
    used.add(free.toUpperCase()); out.set(id, free);
  };
  for (const s of list) { const no = chosen[s.id]?.no; if (no) take(s.id, no); }
  for (const s of list) if (!out.has(s.id)) take(s.id, s.no);
  return out;
}

const REF = "(?:GN|PV|CV|EL|SG|TS|ST|BQ|DOC)-\\d{3}(?:-[A-Z0-9]+)*";
const RUN = new RegExp(`\\b${REF}(?:, ${REF})*\\b`, "g");
const GONE = "lembar yang tidak disertakan";
/** Rewrites sheet numbers named in a text. `to` maps the program's number to the chosen one, or to null when left out. */
export function reword(to: ReadonlyMap<string, string | null>): (text: string) => string {
  if (!to.size) return (t) => t;
  return (text) => text.replace(RUN, (run) => {
    const kept = run.split(", ").flatMap((n) => { const x = to.get(n); return x === null ? [] : [x ?? n]; });
    return kept.length ? kept.join(", ") : GONE;
  });
}
