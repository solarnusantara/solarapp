// Every limit used by the grid study, each read from the document named beside it. A limit nobody could
// read is not here: the screen then shows an empty field instead.
export interface Source { title: string; clause: string; note?: string }

export const GRID_CODE: Source = { title: "Permen ESDM 04/2009, Aturan Distribusi Tenaga Listrik", clause: "CC 3.0 huruf a", note: "Cocokkan dengan aturan yang berlaku saat diajukan." };

/** CC 3.0.a.2: normal voltage at most +5 % and at least -10 % of nominal. */
export const V_MAX_PCT = 105, V_MIN_PCT = 90;
/** CC 3.0.a.3, table 1: harmonic voltage, one order and all together. */
export const VH_MAX_PCT = 3, THDV_MAX_PCT = 5;
/** CC 3.0.a.3, table 2: harmonic current, odd orders; even orders a quarter of it. TDD over all. */
export const TDD_MAX_PCT = 5;
export const currentLimitPct = (h: number): number => (h < 11 ? 4 : h < 17 ? 2 : h < 23 ? 1.5 : h < 35 ? 0.6 : 0.3) * (h % 2 ? 1 : 0.25);

/** Cable reactance in ohm per metre, used when the maker's figure is not known. */
export const X_OHM_PER_M = 0.00008;
export const X_SOURCE: Source = { title: "Schneider Electric, Electrical Installation Guide 2018", clause: "hal. G20: tanpa data lain, X = 0,08 Ω/km" };

/** IEC 60909-0 table 1, low voltage held within +6 %. */
export const C_MAX = 1.05, C_MIN = 0.95;
/** The same table above 1 kV: the factor the utility's short circuit power goes with. */
export const C_MAX_MV = 1.1;
/** Conductor temperature while running and at the end of a fault, °C: PVC (NYY) and XLPE (NA2XY), IEC 60364-5-54 table A54.2 and 60364-4-43. */
export const CABLE_TEMP = { Cu: { run: 70, fault: 160 }, Al: { run: 90, fault: 250 } } as const;
/** Permen ESDM 04/2009 PC 3.2: the most the 20 kV system may carry in a fault. */
export const MV_CAP_MVA = 500;
// Everything below is sonus.studio's own assumption, not read from a standard, and is printed as such.
/** Load losses outside this share of the rating are taken as a typing error: [up to kVA, lowest %, highest %]. Drawn wide
 * around ordinary oil and dry units, old small ones and large power transformers; no loss table was checked. */
export const PK_BANDS: Array<[number, number, number]> = [[63, 0.8, 3.5], [200, 0.8, 3], [400, 0.7, 2], [630, 0.7, 1.5], [2500, 0.5, 1.4], [10000, 0.35, 1.1], [Infinity, 0.25, 0.7]];
export const pkBand = (kva: number) => PK_BANDS.find(([to]) => kva <= to)!;
/** X/R at a low voltage point when PLN gives the current there and no ratio: both ends are judged. */
export const LV_XR_LOW = 1, LV_XR_HIGH = 10;
/** Two statements of a load this close, kW, are the same whatever their ratio. */
export const LOAD_SLACK_KW = 2;
/** A current distortion below this is taken as a fraction typed where percent was meant. */
export const THD_LEAST_PCT = 0.3;
/** Fewest measured hours for a meter file to say anything about peak and daytime load: four weeks. */
export const MIN_METER_H = 672;
/** How far a capacitor bank may be from its rating, either way. */
export const CAP_TOL = 0.1;
export const SC_SOURCE: Source = { title: "IEC 60909-0", clause: "Tabel 1 (faktor tegangan c)" };

export const LIMIT_LIST: Array<{ what: string; value: string; source: Source }> = [
  { what: "Tegangan di setiap titik", value: "90 % sampai 105 % dari nominal", source: GRID_CODE },
  { what: "Distorsi tegangan harmonisa", value: "tiap orde 3 %, total 5 %", source: GRID_CODE },
  { what: "Arus harmonisa ganjil", value: "h<11: 4 %; 11–16: 2 %; 17–22: 1,5 %; 23–34: 0,6 %; h≥35: 0,3 %; TDD 5 %; genap 25 % darinya", source: GRID_CODE },
  { what: "Reaktansi kabel", value: "0,08 mΩ/m", source: X_SOURCE },
  { what: "Faktor tegangan hubung singkat", value: "c maks 1,05 (sumber 20 kV 1,10), c min 0,95", source: SC_SOURCE },
  { what: "Daya hubung singkat di 20 kV", value: "paling besar 500 MVA", source: { ...GRID_CODE, clause: "PC 3.2" } },
];
