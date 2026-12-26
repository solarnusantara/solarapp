// Two pages of black on white laid over each other: what only one of them has is what changed.
export interface Diff { out: ImageData["data"]; onlyA: number; onlyB: number }

const RED: [number, number, number] = [214, 40, 40], BLUE: [number, number, number] = [23, 92, 211], SAME: [number, number, number] = [150, 150, 150];

/** Pixels darker than the paper. */
function inkOf(rgba: Uint8ClampedArray, n: number): Uint8Array {
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = rgba[i * 4 + 3] > 40 && rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11 < 205 ? 1 : 0;
  return ink;
}
/** Ink spread by `r` pixels, so two renderings of one line that sit a pixel apart count as the same. */
function spread(ink: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (from: Uint8Array, step: number, len: number, lines: number, next: number) => {
    const to = new Uint8Array(from.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) {
      const at = l * next + i * step;
      if (from[at]) for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k++) to[l * next + k * step] = 1;
    }
    return to;
  };
  return pass(pass(ink, 1, w, h, w), w, h, w, 1);
}

export function diffInk(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number, r = 2): Diff {
  const n = w * h, ia = inkOf(a, n), ib = inkOf(b, n), sa = spread(ia, w, h, r), sb = spread(ib, w, h, r), out = new Uint8ClampedArray(n * 4).fill(255);
  let onlyA = 0, onlyB = 0;
  for (let i = 0; i < n; i++) {
    const alone = ia[i] && !sb[i] ? RED : ib[i] && !sa[i] ? BLUE : null;
    if (alone === RED) onlyA++; else if (alone) onlyB++;
    const c = alone ?? (ia[i] || ib[i] ? SAME : null);
    if (c) { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; }
  }
  return { out, onlyA, onlyB };
}
