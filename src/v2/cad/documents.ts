// The written sheets: design basis, documents the utility asks for, calculations, and the form for tests on site.
import type { ElectricalSolution } from "../../electricalEngine";
import type { StudioDesign } from "../design";
import { SHEET_OF, type ReqState } from "../grid/require";
import { capacityClass } from "./classes";
import { filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import type { Duty } from "../grid/fault";
import { layingText, peSizeMm2, serviceText, type InverterRow, type Protection, type ServiceCable } from "../electrical";
import { num } from "../format";
import type { SheetTable } from "../sheets";
import type { StringPlan } from "./strings";

type T = Pick<SheetTable, "title" | "head" | "widths" | "rows">;
/** Permen ESDM 2/2024 annex II, B.6: from which class on a document is asked for. Classes: <10, 10-100, 100-500, 500-3000, >3000 kWp. */
interface Known { energy: boolean; load: boolean; site: SiteData; /** Where the own calculation of a study stands. */ grid?: Partial<Record<"short" | "flow" | "harm", ReqState>> }
type State = [string, string, Omit<Gap, "text">?];
/** A document somebody else writes: done once its name or number is on record. */
const filed = (key: SiteKey, needs: string) => ({ site }: Known): State => (filled(site, key) ? ["Ada", String(site[key])] : ["Belum", needs, { key }]);
/** A study the program computes too: an attached one counts first, its own only counts once an engineer is named. */
const studied = (id: "short" | "flow" | "harm", key: SiteKey, needs: string) => ({ site, grid }: Known): State => {
  if (grid?.[id] === "batas") return ["Sebagian", `${filled(site, key) ? String(site[key]) : SHEET_OF[id]}, ada hasil yang melewati batas`, { to: "kajian" }];
  if (filled(site, key) && (!grid || grid[id] === "siap")) return ["Ada", String(site[key])];
  if (filled(site, key)) return ["Sebagian", `${String(site[key])}, belum dipastikan untuk desain ini`, { to: "kajian" }];
  if (grid?.[id] === "siap") return ["Ada", `${SHEET_OF[id]}, hasil hitung sonus.studio diperiksa ${site.engSign!.name}`];
  return grid?.[id] === "ahli" ? ["Sebagian", `${SHEET_OF[id]}, hasil hitung sonus.studio, belum diperiksa ahli`, { to: "kajian" }] : ["Belum", needs, { key }];
};
const volts = (v: number) => num(v, v % 1 ? 1 : 0);
const ASKED: Array<{ from: number; what: string; here: (a: Known) => State }> = [
  { from: 1, what: "Pembumian, proteksi arus lebih, surja, tegangan lebih dan kurang", here: ({ site: s }) => (s.uvV && s.ovV && s.earthing ? ["Ada", `EL-001, EL-003, EL-004. Sistem ${s.earthing}, putus di bawah ${volts(s.uvV)} V dan di atas ${volts(s.ovV)} V`] : ["Sebagian", "EL-001, EL-003, EL-004. Setelan tegangan dari datasheet inverter", { key: !s.uvV ? "uvV" : !s.ovV ? "ovV" : "earthing" }]) },
  { from: 0, what: "Datasheet proteksi inverter dan anti-islanding", here: filed("docInverter", "Lampirkan datasheet dan sertifikat inverter") },
  { from: 2, what: "Proteksi frekuensi lebih dan kurang", here: ({ site: s }) => (s.ufHz && s.ofHz ? ["Ada", `Putus di bawah ${num(s.ufHz, 2)} Hz dan di atas ${num(s.ofHz, 2)} Hz`] : ["Belum", "Setelan dari datasheet inverter dan syarat PLN", { key: s.ufHz ? "ofHz" : "ufHz" }]) },
  { from: 1, what: "Proyeksi produksi kWh", here: ({ energy }) => (energy ? ["Ada", "Laporan, bagian Energi"] : ["Belum", "Jalankan simulasi energi", { to: "energy" }]) },
  { from: 2, what: "Proyeksi beban harian", here: ({ load }) => (load ? ["Ada", "Data meter pelanggan, di Laporan bagian Energi"] : ["Belum", "Profil beban pelanggan, dari meter atau PLN", { to: "energy" }]) },
  { from: 2, what: "Analisis hubung singkat", here: studied("short", "docShort", "Butuh data trafo di Kajian PLN, atau lampirkan kajian") },
  { from: 2, what: "Kajian aliran daya (loadflow)", here: studied("flow", "docFlow", "Butuh data beban dan jaringan di Kajian PLN, atau lampirkan kajian") },
  { from: 2, what: "Dampak harmonisa", here: studied("harm", "docHarmonics", "Butuh spektrum arus inverter di Kajian PLN, atau lampirkan kajian") },
  { from: 3, what: "Kajian stabilitas", here: filed("docStability", "Butuh model jaringan PLN") },
  { from: 4, what: "Basis data prakiraan cuaca", here: filed("docForecast", "Layanan prakiraan cuaca") },
];
const neg = (v: number, k: number) => (v < 0 ? `(−${num(-v, k)})` : num(v, k));
export { capacityClass };
const CLASS = ["di bawah 10", "10 sampai 100", "100 sampai 500", "500 sampai 3.000", "di atas 3.000"];
export function utilityDocuments(kwp: number, known: Known): T & { gaps: Gap[] } {
  const k = capacityClass(kwp), asked = ASKED.filter((x) => k >= x.from).map((x) => ({ what: x.what, state: x.here(known) }));
  return { gaps: asked.flatMap(({ what, state: [is, , at] }) => (is === "Ada" ? [] : [{ text: what, ...at }])), title: `Dokumen permohonan ke PLN, kelas ${CLASS[k]} kWp`, widths: [0.4, 0.12, 0.48], head: ["Dokumen", "Keadaan", "Letak, atau yang dibutuhkan"], rows: asked.map(({ what, state: [is, where] }) => [what, is, where]) };
}

export const STANDARDS: T = {
  title: "Standar acuan", widths: [0.34, 0.66], head: ["Standar", "Dipakai untuk"], rows: [
    ["SNI 0225:2020 (PUIL)", "Penghantar, proteksi, sakelar dan pembumian"],
    ["IEC 62548-1:2023", "Rancangan array: kabel DC, proteksi, sakelar, pembumian"],
    ["IEC 60364-7-712:2017", "Instalasi listrik sistem surya"],
    ["IEC 60364-5-54", "Ukuran konduktor pelindung"],
    ["IEC 62446-1:2016 + A1:2018", "Isi dokumen, uji dan pemeriksaan"],
    ["SNI IEC 61215", "Kualifikasi modul surya"],
    ["SNI 1727:2020", "Beban minimum pada bangunan"],
    ["ISO 5457, ISO 7200, ISO 128", "Lembar, kop dan garis gambar"]],
};

export function designBasis(d: StudioDesign, s: Pick<ElectricalSolution, "tMinC" | "tMaxCellC" | "acFactors" | "inverter">): T {
  return { title: "Dasar desain", widths: [0.46, 0.54], head: ["Hal", "Nilai"], rows: [
    ["Suhu terendah untuk Voc", `${num(s.tMinC)} °C`], ["Suhu sel tertinggi untuk Vmp", `${num(s.tMaxCellC)} °C`],
    ["Batas drop tegangan DC, AC", "1,5 %, 2 %"], ["Arus rencana pengaman AC", "1,25 × arus maksimum inverter"], ["Koreksi kabel AC", layingText(s as ElectricalSolution)],
    ["Tegangan AC", s.inverter.acVoltage || "belum ada"], ["Koordinat", d.coords ? `${num(d.coords.lat, 6)}, ${num(d.coords.lng, 6)} (WGS 84)` : "belum diisi"]] };
}

/** Every electrical result with its rule and the numbers that went in, so a reviewer can redo it by hand. */
export function calculations(s: ElectricalSolution, rows: InverterRow[], prot: Protection[], site: SiteData, service: ServiceCable | null, duty: Duty | null): T {
  const m = s.moduleSpec, n = s.chosenModulesPerString, inv = s.inverter, v = (x: number | null, k: number, u: string) => (x === null ? "belum ada" : `${num(x, k)} ${u}`);
  const worst = <K extends "ibA" | "dcDropPct" | "acDropPct">(k: K) => rows.reduce((a, r) => ((r[k] ?? -1) > (a[k] ?? -1) ? r : a), rows[0]);
  const ib = worst("ibA"), dc = worst("dcDropPct"), ac = worst("acDropPct"), p = prot[ib.index], ok = (b: boolean | null) => (b === null ? "Data kurang" : b ? "Lolos" : "Tidak lolos"), input = inv.maxDcCurrentA / Math.max(1, inv.totalDcInputs), pe = peSizeMm2(s.acCable.sizeMm2), k = ac.threePhase ? "√3" : "2";
  const fuse = p.dc[0], sums = s.acPanels.map((_, i) => rows.filter((r) => r.panel === i).reduce((a, r) => a + r.ibA, 0)), full = sums.indexOf(Math.max(...sums)), total = sums[full], pf = prot[rows.find((r) => r.panel === full)?.index ?? 0];
  const sheet: T = { title: "Hitungan listrik, keadaan terberat", widths: [0.17, 0.23, 0.29, 0.1, 0.13, 0.08], head: ["Hal", "Rumus", "Angka masuk", "Hasil", "Batas", "Hasil cek"], rows: [
    ["Voc string, dingin", "n × Voc × (1 + βVoc × (Tmin − 25))", `${n} × ${num(m.voc, 2)} V × (1 + ${neg(m.tempCoeffVoc, 3)} % × ${neg(s.tMinC - 25, 0)})`, v(s.stringVocColdV, 1, "V"), `≤ ${num(inv.maxDcVoltageV)} V`, ok(s.stringVocColdV <= inv.maxDcVoltageV)],
    ["Vmp string, panas", "n × Vmp × (1 + γPmax × (Tsel − 25))", `${n} × ${num(m.vmp, 2)} V × (1 + ${neg(m.tempCoeffPmax, 3)} % × ${neg(s.tMaxCellC - 25, 0)})`, v(s.stringVmpHotV, 1, "V"), `≥ ${num(inv.mpptVoltageRangeV[0])} V`, ok(s.stringVmpHotV >= inv.mpptVoltageRangeV[0])],
    ["Arus string", "Isc modul", `${num(m.isc, 2)} A, STC`, v(m.isc, 2, "A"), `≤ ${num(input, 1)} A per input`, m.isc <= input ? "Lolos" : "Perlu dicek"],
    ["Arus balik string", "(Np − 1) × 1,25 × Isc", `Np ${num(Math.max(...rows[p === prot[0] ? 0 : ib.index].mppt.map((q) => q.strings)))}, Isc ${num(m.isc, 2)} A`, v(fuse.value, 1, "A"), m.maxSeriesFuse ? `≤ ${num(m.maxSeriesFuse)} A, atau fuse` : "fuse maks modul belum ada", fuse.check === "need" ? "Data kurang" : fuse.picked === "Tidak perlu" ? "Lolos" : fuse.picked ? "Pakai fuse" : "Tidak lolos"],
    ["KHA kabel string", "Iz ≥ 1,25 × Imp", `1,25 × ${num(m.imp, 2)} A`, v(1.25 * m.imp, 1, "A"), `≤ ${num(s.stringCable.ampacityA)} A`, ok(1.25 * m.imp <= s.stringCable.ampacityA)],
    [`Drop tegangan DC, string ${dc.dcWorst?.name ?? "-"}`, "2 × L × I × ρ / S / V", `L ${num(dc.dcWorst?.m, 1)} m, I ${num(m.imp, 2)} A, S ${num(s.stringCable.sizeMm2)} mm², V ${num(dc.dcWorst?.volts, 0)} V`, v(dc.dcDropPct, 2, "%"), "≤ 1,5 %", ok(dc.dcDropPct <= 1.5)],
    ["Arus AC inverter", ib.ibFromDatasheet ? "Datasheet" : "P / (√3 × V × cos φ)", ib.ibFromDatasheet ? ib.inverter.model : `${num(ib.inverter.ratedPowerKw, 1)} kW, ${num(ib.vac)} V, cos φ 0,98`, v(ib.ibA, 1, "A"), "", ""],
    ["MCCB inverter", "In ≥ 1,25 × Ib", `1,25 × ${num(ib.ibA, 1)} A = ${num(1.25 * ib.ibA, 1)} A`, v(p.mccbA, 0, "A"), "deret IEC 60947", ok(p.mccbA !== null)],
    ["KHA kabel AC", "Iz = KHA × ksuhu × kkelompok ≥ In", `${num(s.acCable.ampacityA)} A × ${num(s.acFactors.temp, 2)} × ${num(s.acFactors.group, 2)}`, v(s.acIzA, 0, "A"), `≥ ${v(p.mccbA, 0, "A")}`, ok(p.mccbA !== null && s.acIzA >= p.mccbA)],
    [`Drop tegangan AC, ${ac.label}`, `${k} × L × I × ρ / S / V`, `L ${v(ac.acLengthM, 1, "m")}, I ${num(ac.ibA, 1)} A, S ${num(s.acCable.sizeMm2)} mm², V ${num(ac.vac)} V`, v(ac.acDropPct, 2, "%"), "≤ 2 %", ok(ac.acDropPct === null ? null : ac.acDropPct <= 2)],
    ["Konduktor PE", "S ≤ 16: S; sampai 35: 16; di atasnya S / 2", `S ${num(s.acCable.sizeMm2)} mm²`, v(pe, pe % 1 ? 1 : 0, "mm²"), "IEC 60364-5-54", "Lolos"],
    [sums.length > 1 ? `Incomer ACDB-${full + 1}, terberat` : "Incomer ACDB", "In ≥ 1,25 × ΣIb", `1,25 × ${num(total, 1)} A = ${num(1.25 * total, 1)} A`, v(pf.incomerA, 0, "A"), "deret IEC 60947", ok(pf.incomerA !== null)],
    ["SPD AC", "Uc ≥ 1,1 × U0", `U0 ${num(ib.threePhase ? ib.vac / Math.sqrt(3) : ib.vac, 0)} V`, v(prot[0].spdUc, 0, "V"), "", ok(prot[0].spdUc !== null)],
    ...(service ? [["Kabel ACDB ke LVMDP", "Σ KHA ≥ In incomer; drop ≤ 2 %", `L ${num(service.lengthM, 1)} m, ${serviceText(service)}`, `${num(service.izA)} A, ${num(service.dropPct, 2)} %`, `≥ ${v(prot[0].incomerA, 0, "A")}`, "Lolos"]] : []),
    duty ? ["Arus hubung singkat", "IEC 60909", duty.from, `${num(duty.ka, 1)} kA`, "Icu pemutus tidak boleh di bawahnya", duty.firm ? "Syarat beli" : "Perkiraan"]
      : ["Kapasitas putus", "Icu ≥ arus hubung singkat", "Belum ada data PLN atau trafo", "belum ada", "", "Data kurang"]] };
  const o = s.optimiser;
  if (!o) return sheet;
  // The module sums say nothing behind optimisers.
  const own = (r: string[]) => /^(Voc string|Vmp string|Arus string|Arus balik|KHA kabel string|Drop tegangan DC)/.test(r[0]);
  return { ...sheet, rows: [
    ["Tegangan string", "Diatur optimiser", "Cek dengan alat pembuat optimiser", "tidak dihitung", `≤ ${num(inv.maxDcVoltageV)} V`, "Data kurang"],
    ["KHA kabel string", "Iz ≥ 1,25 × I keluaran", o.iOut === null ? "arus keluaran belum ada" : `1,25 × ${num(o.iOut, 2)} A`, v(o.iOut === null ? null : 1.25 * o.iOut, 1, "A"), `≤ ${num(s.stringCable.ampacityA)} A`, ok(o.iOut === null ? null : 1.25 * o.iOut <= s.stringCable.ampacityA)],
    [`Drop tegangan DC, string ${dc.dcWorst?.name ?? "-"}`, "2 × L × I × ρ / S / V", `L ${num(dc.dcWorst?.m, 1)} m, I ${num(o.iOut, 2)} A, V ${num(o.vString)} V`, v(Number.isFinite(dc.dcDropPct) ? dc.dcDropPct : null, 2, "%"), "≤ 1,5 %", ok(Number.isFinite(dc.dcDropPct) ? dc.dcDropPct <= 1.5 : null)],
    ...sheet.rows.filter((r) => !own(r))] };
}

/** What each string should show, and room to write what it does show. */
export function stringTests(s: ElectricalSolution, plan: StringPlan): T {
  const m = s.moduleSpec;
  return { title: s.optimiser ? "Uji string DC (dengan optimiser: acuan tegangan dari pembuat optimiser)" : "Uji string DC", widths: [0.07, 0.07, 0.07, 0.07, 0.09, 0.09, 0.09, 0.09, 0.09, 0.09, 0.09, 0.09], head: ["String", "Inverter", "MPPT", "Modul", "Voc STC (V)", "Isc STC (A)", "Voc ukur (V)", "Isc ukur (A)", "Iradiasi (W/m²)", "Suhu modul (°C)", "Isolasi (MΩ)", "Polaritas"],
    rows: plan.strings.map((x) => [x.name, `INV-${x.inverter + 1}`, String(x.mppt), String(x.at.length), s.optimiser ? "-" : num(x.at.length * m.voc, 1), s.optimiser ? "-" : num(m.isc, 2), "", "", "", "", "", ""]) };
}
export const SYSTEM_TESTS: T = { title: "Uji sistem", widths: [0.36, 0.3, 0.18, 0.16], head: ["Pemeriksaan", "Acuan", "Hasil", "Tanggal, paraf"], rows: [
  ["Fungsi sakelar dan proteksi arus lebih", "Permen ESDM 2/2024, Lampiran V", "", ""], ["Anti-islanding dan sinkron dengan jaringan", "Permen ESDM 2/2024, Lampiran V", "", ""],
  ["Tahanan pembumian", "Permen ESDM 2/2024, Lampiran V", "", ""], ["Tahanan isolasi sistem", "Permen ESDM 2/2024, Lampiran V", "", ""],
  ["Kontinuitas PE dan bonding rangka", "IEC 62446-1", "", ""], ["Kesesuaian dengan gambar dan pemeriksaan visual", "IEC 62446-1", "", ""]] };
