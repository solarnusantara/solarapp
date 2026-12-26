// Classes of the strength map. Each has a colour and, for black and white, a mark of its own.
import type { Verdict } from "./strength";

export interface MapClass { color: string; label: string; /** For the one-line key on the canvas. */ short: string; /** Pattern over the colour. */ hatch?: "cross" | "dot" }
export const STRENGTH_CLASSES: MapClass[] = [
  { color: "#2f9e44", label: "sampai 50 %", short: "0-50 %" }, { color: "#f2d024", label: "50 sampai 80 %", short: "50-80" }, { color: "#f08c2e", label: "80 sampai 100 %", short: "80-100" },
  { color: "#d9363e", label: "lewat kapasitas", short: "lewat", hatch: "cross" }, { color: "#8b9196", label: "data kurang", short: "kurang", hatch: "dot" },
];
/** A module that is not proven to pass is never green, whatever its known checks say. */
export const strengthClass = (v: Verdict): number => (v.state === "over" ? 3 : v.state === "missing" ? 4 : v.ratio <= 0.5 ? 0 : v.ratio <= 0.8 ? 1 : 2);
