// Whether the free room the inverter maker asks for is still free where the inverters stand on the plan.
import type { StudioDesign } from "../design";
import { num } from "../format";

type Placed = { x: number; y: number; label: string };
/** Width of one body plus the free room beside it; null until both are known. */
export function inverterPitchMm(d: StudioDesign): number | null {
  const w = d.site.invWmm ?? d.solution?.inverter.dimensionsMm?.[0] ?? null;
  return w !== null && d.site.invSideMm !== undefined ? w + d.site.invSideMm : null;
}
/** Pairs closer than that, so one stands inside the free room of the other. */
export function tightInverters(d: StudioDesign, pins: Placed[] = d.solution?.inverterPins ?? []): Array<[string, string]> {
  const need = inverterPitchMm(d);
  return need === null ? [] : pins.flatMap((a, i) => pins.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < need).map((b): [string, string] => [a.label, b.label]));
}
export const tightText = (d: StudioDesign, tight: Array<[string, string]>): string =>
  `Ruang bebas bertumpuk: ${tight.slice(0, 4).map((x) => x.join(" dan ")).join("; ")}${tight.length > 4 ? ` dan ${tight.length - 4} pasang lain` : ""}. Jarak antar inverter minimal ${num(inverterPitchMm(d)!)} mm`;
/** A row for the automatic checks on the cover, only when something is in the way. */
export const spacingCheck = (d: StudioDesign, pins: Placed[]) => {
  const tight = tightInverters(d, pins);
  return tight.length ? [{ id: "spacing", label: "Ruang bebas inverter", status: "warn", detail: tightText(d, tight) }] : [];
};
