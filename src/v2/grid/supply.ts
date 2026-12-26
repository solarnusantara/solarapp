// The one reading of how strong the utility says the network is. Every figure is listed with what it may be used for:
// a breaking duty needs a maximum; voltage, load flow and harmonics need a minimum. Where no figure is stated to be
// the one a use needs, that use has a gap. No caller reads the raw fields.
import { ISC_LV, ISC_MAX, ISC_MIN, ISC_MV, type Gap, type SiteData } from "../siteData";

export const MV_VOLTS = 20000;
export const mvaOf = (ka: number) => (Math.sqrt(3) * MV_VOLTS * ka) / 1000;
export const kaOf = (mva: number) => (mva * 1000) / (Math.sqrt(3) * MV_VOLTS);

/** `value`: MVA at 20 kV, or kA on the low voltage side. `max`, `min`: stated, or usable, as that bound. A current
 * PLN did not call either is computed with, but is neither. */
export interface Candidate { value: number; from: string; max: boolean; min: boolean; unsaid: boolean }
export interface Supply {
  /** Figures on the 20 kV side, and PLN's current on the low voltage side. */ mv: Candidate[]; lv: Candidate | null;
  /** A current whose side nobody said, kA. */ unsidedKa: number;
  /** What the breaking duty lacks, and what voltage, flow and harmonics lack. */ duty: Gap | null; least: Gap | null;
}

export function readSupply(site: SiteData): Supply {
  const ka = site.iscKa, kind = site.iscKind, bounds = { max: kind === ISC_MAX, min: kind === ISC_MIN, unsaid: kind !== ISC_MAX && kind !== ISC_MIN };
  const mv: Candidate[] = [
    // The short circuit power has no such question beside it: it is PLN's figure for the connection.
    ...(site.gridSkMva !== undefined ? [{ value: site.gridSkMva, from: "daya hubung singkat PLN", max: true, min: true, unsaid: false }] : []),
    ...(ka && site.iscKaAt === ISC_MV ? [{ value: mvaOf(ka), from: "arus PLN di 20 kV", ...bounds }] : []),
  ];
  const lv = ka && site.iscKaAt === ISC_LV ? { value: ka, from: "arus PLN di tegangan rendah", ...bounds } : null;
  // The figures a calculation actually rests on: without a transformer of its own, only PLN's low voltage current.
  const used = [...(site.trafoUkPct || !lv ? mv : []), ...(lv ? [lv] : [])];
  const lack = (use: "max" | "min", text: string): Gap | null => (!used.length || used.some((c) => c[use]) ? null
    : used.some((c) => c.unsaid) ? { text: "Arus hubung singkat PLN itu nilai maksimum atau minimum", key: "iscKind" }
    : { text, key: use === "min" && (site.trafoUkPct || !lv) ? "gridSkMva" : "iscKind" });
  return {
    mv, lv, unsidedKa: ka && !site.iscKaAt ? ka : 0,
    duty: lack("max", "Arus hubung singkat maksimum dari PLN (yang diisi nilai minimum)"),
    least: lack("min", "Daya hubung singkat minimum dari PLN (yang diisi nilai maksimum)"),
  };
}
