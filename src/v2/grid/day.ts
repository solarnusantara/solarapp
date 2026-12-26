// One day hour by hour, out of a year of load and production.
import { averageDay } from "../load";

export interface DayProfile { id: string; label: string; load: number[]; pv: number[] }
/** `gen` runs on the clock `genOffset`, the meter on `loadOffset`. `scale` brings the simulation to the yearly figure on screen. */
export function dayProfiles(load: number[], loadOffset: number, gen: number[], genOffset: number, scale = 1): DayProfile[] {
  const n = load.length, shift = Math.round(loadOffset - genOffset), pv = load.map((_, i) => gen[(i - shift + n) % n] * scale);
  const days = Math.floor(n / 24), noon = (d: number) => load.slice(d * 24 + 9, d * 24 + 15).reduce((a, b) => a + b, 0);
  let quiet = 0;
  for (let d = 1; d < days; d++) if (noon(d) < noon(quiet)) quiet = d;
  const date = new Date(Date.UTC(2025, 0, 1 + quiet)).toLocaleDateString("id-ID", { day: "numeric", month: "long", timeZone: "UTC" });
  return [
    { id: "quiet", label: `Hari beban siang terendah, ${date}`, load: load.slice(quiet * 24, quiet * 24 + 24), pv: pv.slice(quiet * 24, quiet * 24 + 24) },
    { id: "mean", label: "Hari rata-rata setahun", load: averageDay(load), pv: averageDay(pv) },
  ];
}
