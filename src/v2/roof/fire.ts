// Fire risk findings from the design. No limit is made up: every number is one the user typed with its source, or a
// ready-made set copied from a document that was read, with the clause shown. The geometry is rules.ts, the same
// that placement obeys, so a map, a sheet and a drag on the plan cannot disagree.
import { sourceText } from "../../source";
import type { SavedLayout } from "../../engine/layoutStore";
import type { TurnedBox } from "../../pv/turned";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { PIN_KINDS, pinsOf } from "../pins";
import { skylightsOf } from "../roofKit";
import { inverterRows } from "../electrical";
import type { Plan } from "../drawings";
import type { ModuleId } from "../steps";
import { findings, isVent, rulesOf, type Finding, type RuleNumber, type Rules } from "./rules";

export interface Preset {
  id: string; label: string; title: string; edition: string; url: string;
  values: Partial<Record<RuleNumber, number>>;
  /** Which clause says what, in words a drafter can check. */ clauses: string[];
}
const ZAG = { title: "Fire Safety Guideline for Building Applied Photovoltaic Systems on Flat Roofs (ZAG, FRISSBE)", edition: "Mei 2024", url: "https://nbco.nbco.localgov.ie/sites/default/files/4567776/2025-03/2024%20Fire%20Safety%20Guideline%20for%20Building%20Applied%20photvoltaic%20Systems%20on%20Flat%20Roofs.pdf" };
export const PRESETS: Preset[] = [
  { id: "fm", label: "FM 1-15 (asuransi FM), April 2026", title: "FM Property Loss Prevention Data Sheet 1-15, Roof-Mounted Solar Photovoltaic Panels", edition: "April 2026", url: "https://www.fm.com/-/media/project/publicwebsites/fmglobal/documentum-new/data-sheet-individual/01-construction/fmds0115.pdf",
    values: { maxArrayM: 46, maxWidthM: 46, pathM: 1.2, wallM: 1.2, skylightM: 1.8 },
    clauses: ["2.1.1.4 B: tiap array paling besar 46 × 46 m (150 × 150 kaki)", "2.1.1.4 C: jalur ke array berikutnya paling sempit 1,2 m", "2.1.1.4 D: 1,2 m antara modul dan sambungan muai atap (di sini juga dipakai untuk dinding api yang digambar)", "2.1.1.4 E: ruang bebas 1,8 m ke semua skylight", "Bagian kebakaran tidak memberi jarak ke tepi atap: isi dari aturan lain"] },
  { id: "scdf", label: "Singapura SCDF 2023, gedung bukan hunian", title: "Singapore Civil Defence Force, Fire Code 2023, Clause 10.2.1 Roof-mounted PV", edition: "2023, dengan amandemen 3 Sep 2025", url: "https://www.scdf.gov.sg/fire-safety-services-listing/fire-code-2023/table-of-content/chapter-10-requirements-for-special-installations/clause-10.2-solar-photo-voltaic-pv-installation",
    values: { edgeM: 2.5, maxArrayM: 60, maxWidthM: 40, pathM: 1.5, reachM: 20, hatchM: 3 },
    clauses: ["10.2.1d(1) tiap array paling besar 60 × 40 m", "10.2.1d(2) ruang bebas 3 m di sekitar akses dan pintu keluar", "10.2.1d(3) lorong akses paling sempit 1,5 m, tidak ada bagian array lebih dari 20 m dari lorong", "10.2.1d(3) lorong akses 2,5 m di tepi atap yang tidak terlindung (tanpa parapet atau pagar); di sini dipakai di semua tepi", "10.2.1d(5) sistem ventilasi tidak boleh tertutup (angka 500 mm dari 2021 sudah diganti)", "10.2.1e pemutus darurat manual di sisi AC"] },
  { id: "wac", label: "Washington WAC 51-54A-1205", title: "Washington Administrative Code 51-54A-1205 (Fire Code, solar photovoltaic power systems)", edition: "berlaku 16 Mar 2024", url: "https://lawfilesext.leg.wa.gov/Law/WACArchive/2024/htm/WAC%20%2051%20-%2054A%20CHAPTER/WAC%20%2051%20-%2054A-1205.htm",
    values: { maxArrayM: 45.72, pathM: 0.914 },
    clauses: ["1205.6 butir 1: tiap array paling besar 150 × 150 kaki (45,72 m)", "1205.6 butir 1: antar array ada jalur bebas 3 kaki (0,914 m)"] },
  { id: "zag-italia", label: "Jarak ke skylight, ventilasi dan dinding api (ZAG Gambar 9)", ...ZAG,
    values: { skylightM: 1, wallM: 1 },
    clauses: ["Gambar 9, contoh Italia (Cancelliere dkk., 2016): lebih dari 1 m ke skylight, ventilasi asap dan dinding tahan api", "Pengecualian di gambar: perpotongan dengan dinding atau pelat tahan api"] },
  { id: "szpv", label: "SZPV 2016, dikutip ZAG Tabel 2", ...ZAG,
    values: { edgeM: 1, maxArrayM: 40, maxWidthM: 40, pathM: 2 },
    clauses: ["Tabel 2: array paling besar 40 × 40 m", "Catatan 2, untuk atap datar lebih besar dari 40 × 40 m: jalur tepi paling sempit 1 m, lorong antar array paling sempit 2 m"] },
];
const ARRAY_KEYS = ["edgeM", "maxArrayM", "maxWidthM", "pathM", "reachM", "hatchM"] as const;
/** Choosing a set writes its numbers into the project's own rules, each marked as copied from it. */
export function presetRules(id: string, now: Rules): Record<string, unknown> {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) return { preset: undefined };
  // The skylight and wall set adds to whichever array set is in use; the others replace one another.
  const clear = p.id === "zag-italia" ? {} : Object.fromEntries(ARRAY_KEYS.map((k) => [k, undefined]));
  const cited = { ...now.cited, ...Object.fromEntries(Object.keys(clear).map((k) => [k, undefined])), ...Object.fromEntries(Object.keys(p.values).map((k) => [k, p.id])) };
  return { ...clear, ...p.values, preset: p.id, cited };
}
/** Where one number comes from: its ready-made set while it still holds that set's value, else what the user wrote. */
export function sourceOf(r: Rules, key: RuleNumber): string | null {
  const p = PRESETS.find((x) => x.id === r.cited?.[key]);
  return p && p.values[key] === r[key] ? `${p.title}, ${p.edition}` : sourceText(r.source) || null;
}
export const RULE_NAME: Record<RuleNumber, string> = { edgeM: "tepi atap", pathM: "lebar jalur", maxArrayM: "panjang blok", maxWidthM: "lebar blok", skylightM: "skylight", hatchM: "akses naik", wallM: "dinding api", reachM: "jangkauan dari jalur", fallM: "jalan orang dari tepi", parapetSafeMm: "parapet aman", padEdgeM: "alas dari tepi" };
/** The number each finding rests on. */
const OF: Record<Finding["code"], RuleNumber | null> = { edge: "edgeM", skylight: "skylightM", hatch: "hatchM", wall: "wallM", gutter: null, array: "maxArrayM", path: "pathM", reach: "reachM", fall: "fallM", drain: "padEdgeM" };

export interface FireFinding {
  id: string; level: "fail" | "missing" | "info";
  what: string; rule: string; fix: string;
  /** Where on the plan, mm. */ boxes: TurnedBox[];
  go?: { to: ModuleId; at?: string; press?: string[] };
}
const kit = ["Perlengkapan"], RULES = { to: "layout" as const, press: kit, at: "Periksa jalur dan tepi" };
const TEXT: Record<Finding["code"], { rule: (r: Rules) => string; fix: string }> = {
  edge: { rule: (r) => `Modul dari tepi atap ${num(r.edgeM!, 2)} m`, fix: "Matikan atau geser modul di tepi, atau isi ulang segmennya." },
  skylight: { rule: (r) => `Ruang bebas skylight dan ventilasi asap ${num(r.skylightM!, 2)} m`, fix: "Geser atau matikan modul di sekitar bukaan." },
  hatch: { rule: (r) => `Ruang bebas akses naik ${num(r.hatchM!, 2)} m`, fix: "Kosongkan sekitar akses, atau pindahkan titik aksesnya." },
  wall: { rule: (r) => (r.wallM ? `Jalur bebas dinding api ${num(r.wallM, 2)} m` : "Modul tidak melintasi dinding api atau sambungan muai"), fix: "Putus array di garis itu." },
  gutter: { rule: () => "Talang tetap terbuka, supaya bisa dibersihkan", fix: "Isi ulang segmennya, atau matikan modul di atas talang." },
  array: { rule: (r) => `Blok paling besar ${num(r.maxArrayM!, 1)} × ${num(r.maxWidthM ?? r.maxArrayM!, 1)} m`, fix: "Beri jalur pejalan yang memotong blok." },
  path: { rule: (r) => `Jalur paling sempit ${num(r.pathM!, 2)} m`, fix: "Lebarkan jalurnya." },
  reach: { rule: (r) => `Paling jauh ${num(r.reachM!, 1)} m dari jalur`, fix: "Tambah jalur di tengah blok." },
  fall: { rule: (r) => `Jalan orang dari tepi ${num(r.fallM!, 2)} m`, fix: "Tambah tali pengaman atau geser jalur." },
  drain: { rule: (r) => `Alas dari tepi ${num(r.padEdgeM!, 2)} m`, fix: "Geser alas dari tepi." },
};

/** `cableM` is the DC run per inverter as the string screen works it out; null while unknown. */
export function fireReport(layout: SavedLayout | null, d: StudioDesign, extra: { cableM?: number | null; inverters?: Array<{ x: number; y: number; label: string }>; bases?: Array<{ x: number; y: number }> } = {}): FireFinding[] {
  if (!layout || d.ground) return [];
  const r = rulesOf(layout), out: FireFinding[] = [], pins = pinsOf(layout);
  const missing = (id: string, what: string, fix: string, go: FireFinding["go"]) => out.push({ id, level: "missing", what, rule: "Data belum ada, jadi belum diperiksa", fix, boxes: [], go });
  for (const f of findings(layout, extra.bases ?? [])) if (f.code !== "drain") out.push({ id: f.code, level: "fail", what: f.text, rule: `${TEXT[f.code].rule(r)}${OF[f.code] ? ` (${sourceOf(r, OF[f.code]!) ?? "sumber belum ditulis"})` : ""}`, fix: TEXT[f.code].fix, boxes: f.boxes });

  if (!r.edgeM) missing("edge", "Jarak modul dari tepi atap belum ditentukan", "Pilih aturan atau isi jaraknya.", RULES);
  if (!r.maxArrayM || !r.pathM) missing("array", "Ukuran blok dan lebar jalur belum ditentukan", "Pilih aturan atau isi angkanya.", RULES);
  const unsourced = (Object.keys(RULE_NAME) as RuleNumber[]).filter((k) => r[k] !== undefined && !sourceOf(r, k));
  if (unsourced.length) missing("source", `Sumber angka belum ditulis: ${unsourced.map((k) => RULE_NAME[k]).join(", ")}`, "Tulis dari mana angkanya.", { ...RULES, at: "Sumber aturan" });
  const vents = skylightsOf(layout).length || ((layout.obstacles ?? []) as any[]).some(isVent);
  if (!vents) missing("vents", "Skylight dan ventilasi asap belum digambar", "Gambar di Layout, atau pastikan memang tidak ada.", { to: "layout" });
  if (vents && !r.skylightM) missing("skylight", "Jarak ke skylight dan ventilasi asap belum ditentukan", "Isi ruang bebas skylight.", RULES);
  if (!pins.some((p) => p.kind === "access")) missing("access", "Letak akses naik ke atap belum ditandai", "Tandai di denah.", { to: "cad" });
  else if (!r.hatchM) missing("hatch", "Ruang bebas di akses naik belum ditentukan", "Isi ruang bebas akses.", RULES);
  if (!roofLinesHas(layout, "firewall")) missing("wall", "Dinding api dan sambungan muai belum digambar", "Gambar garisnya di Layout, atau pastikan memang tidak ada.", { to: "layout", press: kit, at: "Dinding api" });
  if (!r.combust) missing("combust", "Penutup atap dan insulasi: bisa terbakar atau tidak belum diketahui", "Tanyakan ke pemilik gedung, lalu isi.", { ...RULES, at: "Penutup dan insulasi" });
  else if (r.combust === "ya") out.push({ id: "combust", level: "fail", what: "Penutup atau insulasi atap bisa terbakar", rule: `Disarankan bahan tidak terbakar di bawah modul (${ZAG.title}, ${ZAG.edition})${sourceText(r.combustSource) ? `. Data: ${r.combustSource}` : ""}`, fix: "Minta ahli kebakaran menentukan lapisan pelindung atau bahan lain.", boxes: [] });
  if (!pins.some((p) => p.kind === "isolator")) missing("isolator", "Pemutus darurat belum ditandai di denah", "Tandai pemutus yang bisa dijangkau petugas.", { to: "cad" });

  for (const [id, why] of Object.entries(r.waived ?? {})) {
    const s = layout.segments?.find((x) => x.id === id);
    if (s) out.push({ id: `waived-${id}`, level: "info", what: `${s.name} dikecualikan dari aturan: ${why}`, rule: "Modul di atap ini tidak diperiksa", fix: "Pastikan pengecualiannya disetujui.", boxes: (s.panels ?? []) as TurnedBox[] });
  }

  // Everything placed is listed by its kind, so a new kind of equipment shows up here without a change.
  for (const p of pins) if (p.kind !== "access") {
    const exit = pins.filter((q) => q.kind === "access").reduce<number | null>((a, q) => Math.min(a ?? Infinity, Math.hypot(q.x - p.x, q.y - p.y)), null);
    out.push({ id: `kind-${p.id}`, level: "info", what: `${PIN_KINDS[p.kind]?.label ?? p.kind}${p.tag ? ` ${p.tag}` : ""}${exit === null ? "" : `, ${num(exit / 1000, 1)} m dari akses naik`}`, rule: "Tidak ada batas jarak yang dipakai", fix: "Catat di rencana tanggap darurat.", boxes: [{ x: p.x - 300, y: p.y - 300, w: 600, h: 600 }] });
  }
  for (const q of extra.inverters ?? []) {
    const exit = pins.filter((p) => p.kind === "access").reduce<number | null>((a, p) => Math.min(a ?? Infinity, Math.hypot(p.x - q.x, p.y - q.y)), null);
    out.push({ id: `inv-${q.label}`, level: "info", what: `${q.label}${exit === null ? "" : `, ${num(exit / 1000, 1)} m dari akses naik`}`, rule: "Tidak ada batas jarak yang dipakai", fix: "Pastikan tidak di dekat bahan yang mudah terbakar.", boxes: [{ x: q.x - 400, y: q.y - 400, w: 800, h: 800 }] });
  }
  if (extra.cableM == null) missing("cable", "Panjang kabel DC di atap belum terhitung", "Lengkapi string dan inverter.", { to: "string" });
  else out.push({ id: "cable", level: "info", what: `Kabel DC terpanjang ${num(extra.cableM, 1)} m, bertegangan selama ada cahaya`, rule: "Tidak ada batas panjang yang dipakai", fix: "Tandai jalur dan titik masuk gedung di gambar.", boxes: [] });
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}
const ORDER = { fail: 0, missing: 1, info: 2 };
const roofLinesHas = (layout: SavedLayout, kind: string) => Object.values(((layout as any).roofLines ?? {}) as Record<string, { kind?: string }>).some((l) => l?.kind === kind);
/** What the report takes from the plan and the strings: the screen and the sheet hand over the same. */
export function fireExtra(d: StudioDesign, plan: Plan | null | undefined) {
  const rows = d.solution && !d.micro ? inverterRows(d) : [], runs = rows.map((r) => r.dcWorst?.m ?? r.dcLengthM).filter((m) => m > 0);
  return { cableM: runs.length ? Math.max(...runs) : null, inverters: plan?.inverters, bases: plan?.supports };
}
export const NOT_APPROVAL = "Ini bukan persetujuan dinas pemadam kebakaran atau asuransi.";
