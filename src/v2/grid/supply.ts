// The one reading of how strong the utility says the network is. Every figure is listed with what it may be used for:
// a breaking duty needs a maximum; voltage, load flow and harmonics need a minimum. Where no figure is stated to be
// the one a use needs, that use has a gap. No caller reads the raw fields.
import { num } from "../format";
import { ISC_LV, ISC_MV, ONE, type Gap, type SiteData, type SiteKey } from "../siteData";

export const MV_VOLTS = 20000;
export const mvaOf = (ka: number) => (Math.sqrt(3) * MV_VOLTS * ka) / 1000;
export const kaOf = (mva: number) => (mva * 1000) / (Math.sqrt(3) * MV_VOLTS);

/** `value`: MVA at 20 kV, or kA on the low voltage side. `max`, `min`: stated, or usable, as that bound. A figure
 * stored from before, which nobody called either, is computed with but is neither. */
export interface Candidate { value: number; from: string; key: SiteKey; max: boolean; min: boolean; unsaid: boolean }
export interface Supply {
  /** Figures on the 20 kV side, and PLN's currents on the low voltage side. */ mv: Candidate[]; lv: Candidate[];
  /** A current whose side nobody said, kA. */ unsidedKa: number;
  /** What the breaking duty lacks, and what voltage, flow and harmonics lack. */ duty: Gap | null; least: Gap | null;
  /** What PLN gave as its only figure, in words for the sheet. */ single: string[];
}

export function readSupply(site: SiteData): Supply {
  const single: string[] = [];
  /** A maximum and a minimum; one of them stands for both only when somebody says PLN gave no other. */
  const pair = (what: string, unit: string, keys: [SiteKey, SiteKey], values: [number | undefined, number | undefined], one: string | undefined, toValue: (v: number) => number = (v) => v): Candidate[] => {
    const alone = one === ONE && (values[0] === undefined) !== (values[1] === undefined);
    if (alone) single.push(`PLN hanya memberi satu angka ${what} (${num(values[0] ?? values[1]!, 1)} ${unit}): dipakai sebagai maksimum dan minimum.`);
    return values.flatMap((v, i) => (v === undefined || !(v > 0) ? [] : [{ value: toValue(v), key: keys[i], from: `${what}${alone ? "" : i ? " minimum" : " maksimum"} PLN`, max: alone || i === 0, min: alone || i === 1, unsaid: false }]));
  };
  const old = (value: number, key: SiteKey, from: string): Candidate => ({ value, key, from, max: false, min: false, unsaid: true });
  const currents = (at: string, side: string, toValue?: (v: number) => number): Candidate[] => (site.iscKaAt !== at ? [] : [
    ...pair(`arus ${side}`, "kA", ["iscMaxKa", "iscMinKa"], [site.iscMaxKa, site.iscMinKa], site.iscOne, toValue),
    ...(site.iscKa! > 0 ? [old(toValue ? toValue(site.iscKa!) : site.iscKa!, "iscKa", `arus ${side} PLN yang belum disebut`)] : []),
  ]);
  const mv = [
    ...pair("daya hubung singkat", "MVA", ["skMaxMva", "skMinMva"], [site.skMaxMva, site.skMinMva], site.skOne),
    ...(site.gridSkMva! > 0 ? [old(site.gridSkMva!, "gridSkMva", "daya hubung singkat PLN yang belum disebut")] : []),
    ...currents(ISC_MV, "di 20 kV", mvaOf),
  ];
  const lv = currents(ISC_LV, "di tegangan rendah");
  // The figures a calculation actually rests on: without a transformer of its own, only PLN's low voltage current.
  const computed = !!site.trafoUkPct || !lv.length, used = [...(computed ? mv : []), ...lv];
  const lack = (use: "max" | "min"): Gap | null => {
    if (!used.length || used.some((c) => c[use])) return null;
    const unsaid = used.find((c) => c.unsaid), name = use === "max" ? "maksimum" : "minimum";
    if (unsaid) return { text: "Angka PLN yang tersimpan itu maksimum, minimum, atau satu-satunya", key: unsaid.key };
    return { text: `${computed ? "Daya" : "Arus"} hubung singkat ${name} dari PLN (atau nyatakan PLN hanya memberi satu angka)`, key: computed ? (use === "max" ? "skMaxMva" : "skMinMva") : use === "max" ? "iscMaxKa" : "iscMinKa" };
  };
  const unsided = site.iscKaAt ? 0 : Math.max(0, site.iscMaxKa ?? 0, site.iscMinKa ?? 0, site.iscKa ?? 0);
  return { mv, lv, unsidedKa: unsided, duty: lack("max"), least: lack("min"), single };
}
