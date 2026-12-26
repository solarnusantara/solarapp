// Colours of the sun map. The classes only sort the picture; they are no standard and nothing is judged by them.
export interface ShadeClass { /** Upper end, % of the year's direct sun lost. */ to: number; color: string; label: string }
export const SHADE_CLASSES: ShadeClass[] = [
  { to: 1, color: "#2f9e44", label: "0 sampai 1 %" },
  { to: 3, color: "#94c83d", label: "1 sampai 3 %" },
  { to: 5, color: "#f2d024", label: "3 sampai 5 %" },
  { to: 10, color: "#f08c2e", label: "5 sampai 10 %" },
  { to: Infinity, color: "#d9363e", label: "di atas 10 %" },
];
/** `lost` is 0 to 1. A value on the line belongs to the better class. */
export const shadeClass = (lost: number): number => SHADE_CLASSES.findIndex((c) => lost * 100 <= c.to + 1e-9);

export interface ShadeSummary { counts: number[]; mean: number; worst: number }
export function shadeSummary(lost: ArrayLike<number>): ShadeSummary | null {
  if (!lost.length) return null;
  const counts = SHADE_CLASSES.map(() => 0);
  let sum = 0, worst = 0;
  for (let i = 0; i < lost.length; i++) { counts[shadeClass(lost[i])]++; sum += lost[i]; worst = Math.max(worst, lost[i]); }
  return { counts, mean: sum / lost.length, worst };
}
