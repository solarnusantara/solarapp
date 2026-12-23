// Which inverters share an AC panel. One panel is right until its incomer would no longer be a breaker one can buy.
export interface AcPanel { x: number; y: number; units: number[]; /** Sum of the inverter currents, A. */ amps: number }
/** Current of one panel, so that 1,25 times it still fits a 4000 A incomer. */
export const PANEL_MAX_A = 3200;
/** Transformer ratings after the R10 series of IEC 60076-1, kVA. */
export const TRAFO_KVA = [100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150];

/** Neighbours together, panels about equally full: the plant is halved across its longer side until each part fits one panel. */
export function groupUnits(pins: Array<{ x: number; y: number }>, amps: number[]): number[][] {
  const sum = (l: number[]) => l.reduce((a, i) => a + amps[i], 0), all = pins.map((_, i) => i), total = sum(all);
  if (total <= PANEL_MAX_A || pins.length < 2) return [all];
  const split = (list: number[], parts: number): number[][] => {
    if (parts < 2 || list.length < 2) return [list];
    const size = (k: "x" | "y") => Math.max(...list.map((i) => pins[i][k])) - Math.min(...list.map((i) => pins[i][k])), k = size("x") > size("y") ? "x" : "y", other = k === "x" ? "y" : "x";
    const row = [...list].sort((a, b) => pins[a][k] - pins[b][k] || pins[a][other] - pins[b][other] || a - b), half = Math.floor(parts / 2), want = (sum(row) * half) / parts;
    let n = 0, got = 0;
    while (n < row.length - 1 && (n === 0 || got + amps[row[n]] / 2 <= want)) got += amps[row[n++]];
    return [...split(row.slice(0, n), half), ...split(row.slice(n), parts - half)];
  };
  // Whole inverters never divide exactly, so a part may come out too full; then one panel more.
  for (let parts = Math.ceil(total / PANEL_MAX_A); parts < pins.length; parts++) {
    const out = split(all, parts);
    if (out.every((g) => g.length === 1 || sum(g) <= PANEL_MAX_A)) return out.map((g) => g.sort((a, b) => a - b));
  }
  return all.map((i) => [i]);
}
export const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };
