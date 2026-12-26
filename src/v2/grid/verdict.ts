import type { Gap } from "../siteData";

// The only way a result of the study gets a word. An unknown is a value of its own, so nothing that is missing or
// only partly computed can print as a pass: a limit already passed is a failure even on part of the sum.
export type Verdict = "lolos" | "gagal" | "belum";
export const VERDICT: Record<Verdict, string> = { lolos: "Lolos", gagal: "Tidak lolos", belum: "Belum bisa dihitung" };

type N = number | null | undefined;
declare const sealed: unique symbol;
/** What a verdict stands on: everything still missing or only assumed. Only `basisOf` makes one, so no result can be
 * called a pass without saying what it rests on. A limit already passed stays a failure. */
export interface Basis { readonly gaps: readonly Gap[]; readonly [sealed]: true }
const same = (g: Gap) => (g.clash ? g.text : g.key ?? g.text);
/** Only `checkInputs` calls this for a study. */
export const basisOf = (gaps: Gap[]): Basis => ({ gaps: gaps.filter((g, i) => gaps.findIndex((x) => same(x) === same(g)) === i) }) as unknown as Basis;

export const atMost = (value: N, limit: N, basis: Basis): Verdict => (value == null || limit == null || !Number.isFinite(value) ? "belum" : value > limit + 1e-9 ? "gagal" : basis.gaps.length ? "belum" : "lolos");
export const within = (value: N, low: number, high: number, basis: Basis): Verdict => (value == null || !Number.isFinite(value) ? "belum" : value < low - 1e-9 || value > high + 1e-9 ? "gagal" : basis.gaps.length ? "belum" : "lolos");
export const worstOf = (all: Verdict[]): Verdict => (all.includes("gagal") ? "gagal" : all.includes("belum") || !all.length ? "belum" : "lolos");

/** Short text fingerprint of anything that can be written as JSON; the sign-off of an engineer holds for one of these. */
export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v, (_, x) => (typeof x === "number" ? Number(x.toPrecision(7)) : x instanceof Map ? [...x] : x)) ?? "";
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + s.length.toString(36);
}
