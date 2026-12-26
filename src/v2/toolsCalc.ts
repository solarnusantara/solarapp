// The quick calculators: plain functions from typed numbers to results. The screen only draws them.
import { IEC_AC_CABLES, IEC_DC_CABLES } from "../electricalEngine";
import type { StudioDesign } from "./design";
import { BREAKERS_A, PV_FUSES_A, inverterRows, nextUp, peSizeMm2, type Check } from "./electrical";
import { num } from "./format";

export type Values = Record<string, number>;
export interface Field { key: string; label: string; unit?: string; digits?: number; min: number; max: number; /** A choice instead of a number. */ options?: Array<[number, string]>; show?: (v: Values) => boolean }
export interface Group { title: string; fields: Field[] }
export interface Result {
  cards: Array<{ label: string; value: string; unit?: string; note?: string }>;
  checks: Array<{ item: string; value: string; limit: string; check: Check }>;
  table?: { title: string; head: string[]; rows: string[][] };
}
export interface Tool { id: string; label: string; title: string; groups: Group[]; start: Values; run: (v: Values) => Result; note: string }

const RHO = { Cu: 0.0217, Al: 0.0355 } as const; // ohm mm2/m at 70 C, as in the project's own cable sheet
const f = (key: string, label: string, unit: string, min: number, max: number, digits = 0, extra: Partial<Field> = {}): Field => ({ key, label, unit, min, max, digits, ...extra });
const PHASES: Array<[number, string]> = [[3, "3 fasa"], [1, "1 fasa"]];
/** A limit nobody gave is reported as missing; it does not pass and it does not decide the result. */
const under = (value: number, limit: number): Check => (Number.isFinite(limit) ? verdict(value <= limit) : "need");
const amp = (limit: number) => (Number.isFinite(limit) ? `Maks ${num(limit, 1)} A` : "Belum diisi");
const verdict = (ok: boolean): Check => (ok ? "ok" : "error");

export function stringTool(v: Values): Result {
  const at = (base: number, pct: number, t: number) => base * (1 + (pct / 100) * (t - 25));
  const vocCold = at(v.voc, v.betaVoc, v.tMin), vmpCold = at(v.vmp, v.betaVmp, v.tMin), vmpHot = at(v.vmp, v.betaVmp, v.tMax);
  const longest = Math.min(Math.floor(v.maxDc / vocCold + 1e-9), Math.floor(v.mpptMax / vmpCold + 1e-9)), shortest = Math.max(1, Math.ceil(v.mpptMin / vmpHot - 1e-9));
  const parallel = Math.max(0, Math.min(Math.floor(v.maxA / v.imp + 1e-9), Number.isFinite(v.maxIsc) ? Math.floor(v.maxIsc / (v.isc * v.factor) + 1e-9) : Infinity));
  // The fewest strings that use every module.
  let strings = 0;
  if (longest >= shortest) for (let n = 1; n <= Math.min(parallel * v.mppt, v.modules); n++) if (v.modules % n === 0 && v.modules / n >= shortest && v.modules / n <= longest) { strings = n; break; }
  const per = strings ? v.modules / strings : 0;
  return {
    cards: [
      { label: "Panjang string", value: longest >= shortest ? `${num(shortest)} sampai ${num(longest)}` : "Tidak ada", unit: longest >= shortest ? "modul" : undefined, note: longest >= shortest ? "Yang masuk batas inverter" : "Modul dan inverter ini tidak cocok" },
      { label: "Pembagian", value: strings ? `${num(strings)} × ${num(per)}` : "Tidak ada", unit: strings ? "modul" : undefined, note: strings ? `Semua ${num(v.modules)} modul terpakai` : "Tidak ada pembagian rata yang lolos" },
      { label: "String per MPPT", value: num(parallel), unit: "paling banyak", note: "Dari batas arus" },
    ],
    checks: strings ? [
      { item: "Voc string, paling dingin", value: `${num(vocCold * per, 1)} V`, limit: `Maks ${num(v.maxDc)} V`, check: verdict(vocCold * per <= v.maxDc) },
      { item: "Vmp string, paling dingin", value: `${num(vmpCold * per, 1)} V`, limit: `Maks ${num(v.mpptMax)} V`, check: verdict(vmpCold * per <= v.mpptMax) },
      { item: "Vmp string, paling panas", value: `${num(vmpHot * per, 1)} V`, limit: `Min ${num(v.mpptMin)} V`, check: verdict(vmpHot * per >= v.mpptMin) },
      { item: "Arus kerja per MPPT", value: `${num(Math.ceil(strings / v.mppt) * v.imp, 1)} A`, limit: `Maks ${num(v.maxA, 1)} A`, check: verdict(Math.ceil(strings / v.mppt) * v.imp <= v.maxA) },
      { item: "Isc desain per MPPT", value: `${num(Math.ceil(strings / v.mppt) * v.isc * v.factor, 1)} A`, limit: amp(v.maxIsc), check: under(Math.ceil(strings / v.mppt) * v.isc * v.factor, v.maxIsc) },
    ] : [],
  };
}

/** The part of the inverter calculator that the string calculator already knows. */
export function toInverter(v: Values): Values | null {
  const r = stringTool(v), m = /^([\d.]+) × ([\d.]+)$/.exec(r.cards[1].value);
  if (!m) return null;
  const strings = Number(m[1].replace(/\./g, "")), per = v.modules / strings;
  return { watts: v.watts, per, strings, vocCold: Number((v.voc * (1 + (v.betaVoc / 100) * (v.tMin - 25)) * per).toFixed(1)), vmpHot: Number((v.vmp * (1 + (v.betaVmp / 100) * (v.tMax - 25)) * per).toFixed(1)), imp: v.imp, isc: v.isc, maxDc: v.maxDc, mpptMin: v.mpptMin, mpptMax: v.mpptMax, maxA: v.maxA, maxIsc: v.maxIsc, mppt: v.mppt, factor: v.factor };
}

export function inverterTool(v: Values): Result {
  const dc = (v.watts * v.per * v.strings) / 1000, ratio = dc / v.acKw, most = Math.ceil(v.strings / v.mppt), few = Math.floor(v.strings / v.mppt);
  return {
    cards: [
      { label: "Kapasitas DC", value: num(dc, 1), unit: "kWp", note: `${num(v.per * v.strings)} modul` },
      { label: "Rasio DC/AC", value: num(ratio, 2), note: `Target ${num(v.ratioMin, 2)} sampai ${num(v.ratioMax, 2)}` },
      { label: "String per MPPT", value: most === few ? num(most) : `${num(few)} atau ${num(most)}`, note: `${num(v.strings)} string di ${num(v.mppt)} MPPT` },
    ],
    checks: [
      { item: "Rasio DC/AC", value: num(ratio, 2), limit: `${num(v.ratioMin, 2)} sampai ${num(v.ratioMax, 2)}`, check: ratio >= v.ratioMin && ratio <= v.ratioMax ? "ok" : "warn" },
      { item: "Voc string, paling dingin", value: `${num(v.vocCold, 1)} V`, limit: `Maks ${num(v.maxDc)} V`, check: verdict(v.vocCold <= v.maxDc) },
      { item: "Vmp string, paling panas", value: `${num(v.vmpHot, 1)} V`, limit: `${num(v.mpptMin)} sampai ${num(v.mpptMax)} V`, check: verdict(v.vmpHot >= v.mpptMin && v.vmpHot <= v.mpptMax) },
      { item: "Arus kerja MPPT terpadat", value: `${num(most * v.imp, 1)} A`, limit: `Maks ${num(v.maxA, 1)} A`, check: verdict(most * v.imp <= v.maxA) },
      { item: "Isc desain MPPT terpadat", value: `${num(most * v.isc * v.factor, 1)} A`, limit: amp(v.maxIsc), check: under(most * v.isc * v.factor, v.maxIsc) },
    ],
  };
}

const acAmps = (kw: number, volt: number, pf: number, phases: number) => (kw * 1000) / ((phases === 3 ? Math.sqrt(3) : 1) * volt * pf);

export function cableTool(v: Values): Result {
  const ac = v.kind === 1, amps = ac ? acAmps(v.kw, v.acVolt, v.pf, v.phases) : v.amps, need = amps * v.factor, derate = v.kTemp * v.kGroup, volt = ac ? v.acVolt : v.dcVolt;
  const run = ac && v.phases === 3 ? Math.sqrt(3) : 2, metal = v.metal === 1 ? "Al" : "Cu";
  const rows = (ac ? IEC_AC_CABLES : IEC_DC_CABLES).filter((c) => c.material === metal).map((c) => {
    const carries = c.ampacityA * derate, drop = ((run * v.length * amps * RHO[c.material] * (ac ? v.pf : 1)) / c.sizeMm2 / volt) * 100;
    return { c, carries, drop, ok: carries >= need && drop <= v.maxDrop, amps: carries >= need };
  });
  const best = rows.find((r) => r.ok);
  return {
    cards: [
      { label: "Kabel terkecil yang lolos", value: best ? num(best.c.sizeMm2) : "Tidak ada", unit: best ? `mm² ${metal === "Cu" ? "tembaga" : "aluminium"}` : undefined, note: best ? best.c.label : "Perbesar batas atau pakai kabel paralel" },
      { label: "Arus desain", value: num(need, 1), unit: "A", note: `${num(amps, 1)} A × ${num(v.factor, 2)}` },
      { label: "Drop tegangan", value: best ? num(best.drop, 2) : "-", unit: "%", note: best ? `${num((best.drop * volt) / 100, 1)} V` : `Batas ${num(v.maxDrop, 1)} %` },
    ],
    checks: [],
    table: { title: "Semua ukuran", head: ["Kabel", "KHA terkoreksi", "Drop tegangan", "Hasil"], rows: rows.map((r) => [r.c.label, `${num(r.carries)} A`, `${num(r.drop, 2)} %`, r.ok ? "Lolos" : !r.amps ? "KHA kurang" : "Drop terlalu besar"]) },
  };
}

export function breakerTool(v: Values): Result {
  const amps = acAmps(v.kw, v.volt, v.pf, v.phases), need = amps * v.factor, pick = nextUp(BREAKERS_A, need);
  return {
    cards: [
      { label: "Breaker yang disarankan", value: pick ? num(pick) : "Tidak ada", unit: pick ? "A" : undefined, note: "Deret IEC 60898 dan IEC 60947-2" },
      { label: "Arus beban", value: num(amps, 1), unit: "A" },
      { label: "Arus desain", value: num(need, 1), unit: "A", note: `× ${num(v.factor, 2)}` },
    ],
    checks: [
      { item: "Rating breaker", value: `${num(v.rating)} A`, limit: `Min ${num(need, 1)} A`, check: verdict(v.rating >= need) },
      { item: "Rating terhadap KHA kabel", value: `${num(v.rating)} A`, limit: `Maks ${num(v.cable)} A`, check: verdict(v.rating <= v.cable) },
      { item: "Kapasitas putus", value: `${num(v.icu, 1)} kA`, limit: `Min ${num(v.fault, 1)} kA`, check: verdict(v.icu >= v.fault) },
    ],
  };
}

const TRAYS_MM = [50, 75, 100, 150, 200, 300, 450, 600, 750, 900];
export function trayTool(v: Values): Result {
  const area = [1, 2, 3].reduce((a, i) => a + v[`n${i}`] * Math.PI * (v[`d${i}`] / 2) ** 2, 0), need = area / (v.fill / 100), pick = TRAYS_MM.find((w) => w * v.height >= need) ?? null, used = (area / (v.width * v.height)) * 100;
  return {
    cards: [
      { label: "Lebar tray", value: pick ? num(pick) : "Tidak ada", unit: pick ? "mm" : undefined, note: pick ? `Tinggi ${num(v.height)} mm, isi paling banyak ${num(v.fill)} %` : "Lebih dari 900 mm, bagi ke dua tray" },
      { label: "Luas semua kabel", value: num(area), unit: "mm²" },
      { label: "Luas tray minimal", value: num(need), unit: "mm²" },
    ],
    checks: [{ item: `Isi tray ${num(v.width)} × ${num(v.height)} mm`, value: `${num(used, 1)} %`, limit: `Maks ${num(v.fill)} %`, check: verdict(used <= v.fill) }],
  };
}

export function protectionTool(v: Values): Result {
  const dc = v.isc * v.parallel * v.factor, amps = acAmps(v.kw, v.volt, v.pf, v.phases), need = amps * v.factor, breaker = nextUp(BREAKERS_A, need);
  const reverse = (v.parallel - 1) * 1.25 * v.isc, fuse = nextUp(PV_FUSES_A, 1.5 * v.isc), wants = reverse > v.maxFuse, u0 = v.phases === 3 ? v.volt / Math.sqrt(3) : v.volt, spd = nextUp([275, 320, 385, 440, 480, 600], 1.1 * u0);
  const fuseFits = fuse !== null && fuse <= Math.min(v.maxFuse, 2.4 * v.isc);
  return {
    cards: [
      { label: "Fuse string", value: !wants ? "Tidak perlu" : fuseFits ? num(fuse) : "Tidak ada", unit: wants && fuseFits ? "A gPV" : undefined, note: `Arus balik ${num(reverse, 1)} A, batas modul ${num(v.maxFuse)} A` },
      { label: "Breaker AC", value: breaker ? num(breaker) : "Tidak ada", unit: breaker ? "A" : undefined, note: `Arus desain ${num(need, 1)} A` },
      { label: "Kabel PE", value: num(peSizeMm2(v.phase), peSizeMm2(v.phase) % 1 ? 1 : 0), unit: "mm²", note: "IEC 60364-5-54" },
    ],
    checks: [
      { item: "Tegangan isolator DC", value: `${num(v.isoV)} V`, limit: `Min ${num(v.voc, 1)} V`, check: verdict(v.isoV >= v.voc) },
      { item: "Arus isolator DC", value: `${num(v.isoA)} A`, limit: `Min ${num(dc, 1)} A`, check: verdict(v.isoA >= dc) },
      { item: "SPD DC, Ucpv", value: `${num(v.voc, 1)} V`, limit: "Pilih yang lebih tinggi", check: "need" },
      { item: "SPD AC, Uc", value: spd ? `${num(spd)} V` : "-", limit: `Min ${num(1.1 * u0)} V`, check: verdict(spd !== null) },
      { item: "Tahanan bumi", value: `${num(v.earth, 1)} Ω`, limit: "Maks 5 Ω", check: verdict(v.earth <= 5) },
    ],
  };
}

const LIMITS = [f("maxDc", "Tegangan DC maks", "V", 50, 2000), f("mpptMin", "MPPT terendah", "V", 0, 1500), f("mpptMax", "MPPT tertinggi", "V", 50, 2000), f("maxA", "Arus kerja per MPPT", "A", 1, 500, 1), f("maxIsc", "Arus hubung singkat per MPPT", "A", 1, 600, 1), f("mppt", "Jumlah MPPT", "", 1, 40), f("factor", "Faktor Isc", "", 1, 2, 2)];
const isAc = (v: Values) => v.kind === 1;
export const TOOLS: Tool[] = [
  { id: "string", label: "String", title: "Panjang dan jumlah string", run: stringTool, note: "Koefisien suhu dan batas arus dari datasheet modul dan inverter.",
    start: { watts: 580, vmp: 42.1, voc: 50.2, imp: 13.78, isc: 14.3, betaVoc: -0.25, betaVmp: -0.3, modules: 32, maxDc: 1100, mpptMin: 200, mpptMax: 1000, maxA: 30, maxIsc: 40, mppt: 2, factor: 1.25, tMin: 20, tMax: 65 },
    groups: [
      { title: "Modul", fields: [f("modules", "Jumlah modul", "", 1, 5000), f("watts", "Daya", "Wp", 50, 1000), f("voc", "Voc", "V", 1, 200, 2), f("vmp", "Vmp", "V", 1, 200, 2), f("isc", "Isc", "A", 0.1, 50, 2), f("imp", "Imp", "A", 0.1, 50, 2), f("betaVoc", "Koef. suhu Voc", "%/°C", -1, 0, 3), f("betaVmp", "Koef. suhu Vmp", "%/°C", -1, 0, 3)] },
      { title: "Inverter", fields: LIMITS }, { title: "Suhu", fields: [f("tMin", "Udara paling dingin", "°C", -40, 24, 1), f("tMax", "Sel paling panas", "°C", 26, 100, 1)] }] },
  { id: "inverter", label: "Inverter", title: "Kecocokan inverter", run: inverterTool, note: "String dianggap dibagi serata mungkin ke semua MPPT.",
    start: { watts: 580, per: 16, strings: 2, vocCold: 813.2, vmpHot: 592.8, imp: 13.78, isc: 14.3, acKw: 15, maxDc: 1100, mpptMin: 200, mpptMax: 1000, maxA: 30, maxIsc: 40, mppt: 2, factor: 1.25, ratioMin: 0.8, ratioMax: 1.5 },
    groups: [
      { title: "String", fields: [f("strings", "Jumlah string", "", 1, 500), f("per", "Modul per string", "", 1, 60), f("watts", "Daya modul", "Wp", 50, 1000), f("vocCold", "Voc string, dingin", "V", 1, 2000, 1), f("vmpHot", "Vmp string, panas", "V", 1, 2000, 1), f("imp", "Imp", "A", 0.1, 50, 2), f("isc", "Isc", "A", 0.1, 50, 2)] },
      { title: "Inverter", fields: [f("acKw", "Daya AC", "kW", 0.5, 5000, 1), ...LIMITS] }, { title: "Target DC/AC", fields: [f("ratioMin", "Paling rendah", "", 0.1, 3, 2), f("ratioMax", "Paling tinggi", "", 0.1, 3, 2)] }] },
  { id: "cable", label: "Kabel", title: "Ukuran kabel", run: cableTool, note: "KHA dari tabel yang sama dengan layar Kabel di proyek. Drop dihitung pada konduktor 70 °C tanpa reaktansi, jadi untuk kabel besar hasilnya perlu dicek lagi.",
    start: { kind: 0, dcVolt: 800, amps: 13.78, kw: 15, acVolt: 400, phases: 3, pf: 0.98, length: 30, metal: 0, factor: 1.25, kTemp: 1, kGroup: 1, maxDrop: 1.5 },
    groups: [
      { title: "Rangkaian", fields: [f("kind", "Jenis", "", 0, 1, 0, { options: [[0, "DC, string ke inverter"], [1, "AC, inverter ke panel"]] }), f("dcVolt", "Tegangan string", "V", 10, 2000, 0, { show: (v) => !isAc(v) }), f("amps", "Arus", "A", 0.1, 2000, 2, { show: (v) => !isAc(v) }), f("kw", "Daya", "kW", 0.1, 5000, 1, { show: isAc }), f("acVolt", "Tegangan", "V", 100, 1000, 0, { show: isAc }), f("phases", "Fasa", "", 1, 3, 0, { options: PHASES, show: isAc }), f("pf", "Faktor daya", "", 0.1, 1, 2, { show: isAc }), f("length", "Panjang satu arah", "m", 0.5, 5000, 1)] },
      { title: "Pemasangan", fields: [f("metal", "Konduktor", "", 0, 1, 0, { options: [[0, "Tembaga"], [1, "Aluminium"]] }), f("maxDrop", "Batas drop", "%", 0.1, 10, 1), f("factor", "Faktor arus", "", 1, 2, 2), f("kTemp", "Koreksi suhu", "", 0.1, 1.3, 2), f("kGroup", "Koreksi kelompok", "", 0.1, 1, 2)] }] },
  { id: "breaker", label: "Breaker", title: "Rating breaker AC", run: breakerTool, note: "Arus hubung singkat dari data trafo atau PLN.",
    start: { kw: 100, volt: 400, phases: 3, pf: 0.98, factor: 1.25, rating: 200, cable: 250, fault: 10, icu: 25 },
    groups: [
      { title: "Beban", fields: [f("kw", "Daya", "kW", 0.1, 5000, 1), f("volt", "Tegangan", "V", 100, 1000), f("phases", "Fasa", "", 1, 3, 0, { options: PHASES }), f("pf", "Faktor daya", "", 0.1, 1, 2), f("factor", "Faktor arus", "", 1, 2, 2)] },
      { title: "Breaker yang diperiksa", fields: [f("rating", "Rating", "A", 1, 6300), f("cable", "KHA kabel", "A", 1, 6300), f("icu", "Kapasitas putus", "kA", 0.1, 200, 1), f("fault", "Arus hubung singkat", "kA", 0, 200, 1)] }] },
  { id: "tray", label: "Cable tray", title: "Ukuran cable tray", run: trayTool, note: "Diameter luar dari datasheet kabel. Berat kabel dan jarak penyangga belum diperiksa.",
    start: { n1: 12, d1: 6, n2: 4, d2: 22, n3: 2, d3: 10, fill: 40, height: 50, width: 100 },
    groups: [
      { title: "Kabel DC", fields: [f("n1", "Jumlah", "", 0, 2000), f("d1", "Diameter luar", "mm", 0, 200, 1)] }, { title: "Kabel AC", fields: [f("n2", "Jumlah", "", 0, 2000), f("d2", "Diameter luar", "mm", 0, 200, 1)] }, { title: "Kabel PE", fields: [f("n3", "Jumlah", "", 0, 2000), f("d3", "Diameter luar", "mm", 0, 200, 1)] },
      { title: "Tray", fields: [f("height", "Tinggi sisi", "mm", 10, 300), f("width", "Lebar yang diperiksa", "mm", 25, 1200), f("fill", "Isi paling banyak", "%", 5, 100)] }] },
  { id: "protection", label: "Proteksi dan grounding", title: "Proteksi dan grounding", run: protectionTool, note: "IEC 62548 untuk sisi DC. Kebutuhan penangkal petir memakai kajian risiko sendiri.",
    start: { voc: 813.2, isc: 14.3, parallel: 1, maxFuse: 25, isoV: 1000, isoA: 32, kw: 15, volt: 400, phases: 3, pf: 0.98, factor: 1.25, phase: 6, earth: 5 },
    groups: [
      { title: "Sisi DC", fields: [f("voc", "Voc string, dingin", "V", 1, 2000, 1), f("isc", "Isc modul", "A", 0.1, 50, 2), f("parallel", "String paralel", "", 1, 100), f("maxFuse", "Fuse maks modul", "A", 1, 100), f("isoV", "Tegangan isolator", "V", 1, 2000), f("isoA", "Arus isolator", "A", 1, 1000)] },
      { title: "Sisi AC", fields: [f("kw", "Daya inverter", "kW", 0.1, 5000, 1), f("volt", "Tegangan", "V", 100, 1000), f("phases", "Fasa", "", 1, 3, 0, { options: PHASES }), f("pf", "Faktor daya", "", 0.1, 1, 2), f("factor", "Faktor arus", "", 1, 2, 2)] },
      { title: "Grounding", fields: [f("phase", "Kabel fasa", "mm²", 1, 1000, 1), f("earth", "Tahanan bumi terukur", "Ω", 0, 1000, 1)] }] },
];

/** What a project's own design says for each calculator; a value it does not have is left out. */
export function fromProject(d: StudioDesign): Record<string, Values> | null {
  const s = d.solution, rows = inverterRows(d), r = rows[0];
  if (!s || !r) return null;
  const m = s.moduleSpec as any, i = s.inverter as any, keep = (o: Record<string, unknown>): Values => Object.fromEntries(Object.entries(o).filter(([, x]) => typeof x === "number" && Number.isFinite(x))) as Values;
  const limits = { maxDc: i.maxDcVoltageV, mpptMin: i.mpptVoltageRangeV[0], mpptMax: i.mpptVoltageRangeV[1], maxA: i.maxDcCurrentA / i.mpptCount, mppt: i.mpptCount };
  const ac = { volt: r.vac, phases: r.threePhase ? 3 : 1, kw: i.ratedPowerKw }, most = Math.max(1, ...r.mppt.map((x) => x.strings));
  const o = s.optimiser;
  // Behind optimisers the module sums say nothing: no string or inverter fill, and what is not known is emptied so no example value stands in.
  if (o) return {
    cable: { ...keep({ kw: i.ratedPowerKw, acVolt: r.vac, phases: ac.phases, length: r.dcLengthM }), dcVolt: o.vString ?? NaN, amps: o.iOut ?? NaN },
    breaker: keep({ ...ac, cable: s.acCable.ampacityA }),
    protection: { ...keep({ ...ac, parallel: most, phase: s.acCable.sizeMm2 }), voc: NaN, isc: NaN, maxFuse: NaN },
  };
  return {
    // The catalogue has no short-circuit limit per MPPT; the example's value must not stand in for it.
    string: { maxIsc: NaN, ...keep({ watts: m.powerWp, vmp: m.vmp, voc: m.voc, imp: m.imp, isc: m.isc, betaVoc: m.tempCoeffVoc, betaVmp: m.tempCoeffVmp ?? m.tempCoeffPmax, modules: r.modules, ...limits, tMin: d.config?.tMinC, tMax: d.config?.tMaxCellC }) },
    inverter: { maxIsc: NaN, ...keep({ watts: d.moduleWatts, per: s.chosenModulesPerString, strings: r.strings, vocCold: s.stringVocColdV, vmpHot: s.stringVmpHotV, imp: m.imp, isc: m.isc, acKw: i.ratedPowerKw, ...limits }) },
    cable: keep({ dcVolt: s.stringVmpNomV, amps: m.imp, kw: i.ratedPowerKw, acVolt: r.vac, phases: ac.phases, length: r.dcLengthM }),
    breaker: keep({ ...ac, cable: s.acCable.ampacityA }),
    protection: keep({ ...ac, voc: s.stringVocColdV, isc: m.isc, parallel: most, maxFuse: m.maxSeriesFuse, phase: s.acCable.sizeMm2 }),
  };
}
