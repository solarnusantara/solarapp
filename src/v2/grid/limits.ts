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
/** Orders a harmonic spectrum of a three phase inverter may not leave out. */
export const HARM_NEEDED = [5, 7, 11, 13];
export const SC_SOURCE: Source = { title: "IEC 60909-0", clause: "Tabel 1 (faktor tegangan c)" };

export const LIMIT_LIST: Array<{ what: string; value: string; source: Source }> = [
  { what: "Tegangan di setiap titik", value: "90 % sampai 105 % dari nominal", source: GRID_CODE },
  { what: "Distorsi tegangan harmonisa", value: "tiap orde 3 %, total 5 %", source: GRID_CODE },
  { what: "Arus harmonisa ganjil", value: "h<11: 4 %; 11–16: 2 %; 17–22: 1,5 %; 23–34: 0,6 %; h≥35: 0,3 %; TDD 5 %; genap 25 % darinya", source: GRID_CODE },
  { what: "Reaktansi kabel", value: "0,08 mΩ/m", source: X_SOURCE },
  { what: "Faktor tegangan hubung singkat", value: "c maks 1,05 (sumber 20 kV 1,10), c min 0,95", source: SC_SOURCE },
  { what: "Daya hubung singkat di 20 kV", value: "paling besar 500 MVA", source: { ...GRID_CODE, clause: "PC 3.2" } },
];
