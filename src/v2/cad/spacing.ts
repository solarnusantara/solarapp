// Whether the free room the inverter maker asks for is still free where the inverters stand on the plan.
// Two pins on top of each other mean the units are stacked; then the gap between them is what counts.
import type { StudioDesign } from "../design";
import { num } from "../format";

type Placed = { x: number; y: number; label: string };

/** One line per pair that is too close, or that cannot be judged yet. */
export function spacingProblems(d: StudioDesign, pins: Placed[] = d.solution?.inverterPins ?? []): string[] {
  const s = d.site, w = s.invWmm ?? d.solution?.inverter.dimensionsMm?.[0] ?? null, side = s.invSideMm;
  if (w === null) return [];
  const out: string[] = [], vNeed = s.invTopMm !== undefined && s.invBottomMm !== undefined ? Math.max(s.invTopMm, s.invBottomMm) : null;
  pins.forEach((a, i) => pins.slice(i + 1).forEach((b) => {
    const apart = Math.hypot(a.x - b.x, a.y - b.y), pair = `${a.label} dan ${b.label}`;
    if (apart < w / 2) {
      if (vNeed === null || s.invGapVMm === undefined) out.push(`${pair} bertumpuk atas bawah: isi ruang bebas atas, bawah dan jarak tegaknya`);
      else if (s.invGapVMm < vNeed) out.push(`${pair}: jarak tegak ${num(s.invGapVMm)} mm, perlu ${num(vNeed)} mm`);
    } else if (side !== undefined && apart < w + side) out.push(`${pair}: jarak antar inverter minimal ${num(w + side)} mm`);
  }));
  if (s.acdbSameWall === "Ya" && d.solution) {
    if (s.acdbWmm === undefined || side === undefined) out.push("ACDB satu dinding: isi lebar panel dan ruang bebas samping inverter");
    else for (const a of pins) for (const [k, q] of d.solution.acPanels.entries()) {
      const need = w / 2 + side + s.acdbWmm / 2;
      if (Math.hypot(a.x - q.x, a.y - q.y) < need) out.push(`${a.label} dan ${d.solution.acPanels.length > 1 ? `ACDB-${k + 1}` : "ACDB"}: jarak tengah ke tengah minimal ${num(need)} mm`);
    }
  }
  return out;
}
/** Only the pairs known to be too close; the other lines ask for a size. */
export const tooClose = (d: StudioDesign): string[] => spacingProblems(d).filter((l) => !l.includes(": isi "));
export const spacingText = (list: string[]): string => `Ruang bebas: ${list.slice(0, 4).join("; ")}${list.length > 4 ? `; dan ${list.length - 4} lagi` : ""}`;
/** A row for the automatic checks on the cover, only when something is in the way. */
export const spacingCheck = (d: StudioDesign, pins: Placed[]) => {
  const list = spacingProblems(d, pins);
  return list.length ? [{ id: "spacing", label: "Ruang bebas inverter", status: "warn", detail: spacingText(list) }] : [];
};
