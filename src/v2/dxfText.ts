// The parts of a DXF that are not lines: text codes, smooth curves, and the binary form of the file.
export interface DxfText { layer: string; x: number; y: number; /** Capital height, drawing units. */ h: number; /** Degrees, counter-clockwise. */ rot: number; /** Which point of the text sits at x, y: 0 left, 0.5 middle, 1 right; and from the baseline up, 0 to 1. */ ax: number; ay: number; t: string }

/** Codes both kinds of text share: %%d and \U+00B0 are both a degree sign. */
const plain = (s: string) => s.replace(/%%([dpc])/gi, (_, c) => ({ d: "°", p: "±", c: "Ø" })[c.toLowerCase() as "d"]!).replace(/%%[uok]/gi, "").replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
export const singleLine = (s: string): string => plain(s).trim();
/** Multi-line text carries its own layout commands; what is left are the words, one entry per line. */
export function paragraph(s: string): string[] {
  const t = plain(s.replace(/\\\\/g, "\u0001").replace(/\\\{/g, "\u0002").replace(/\\\}/g, "\u0003"))
    .replace(/\\S([^;]*?)[\^/#]([^;]*);/g, (_, a, b) => (b ? `${a}/${b}` : a)).replace(/\\[ACcFfHhQTWp][^;]*;/g, "").replace(/\\[LlOoKk]/g, "").replace(/\\~/g, " ").replace(/[{}]/g, "").replace(/\\P/g, "\n")
    .replace(/\u0001/g, "\\").replace(/\u0002/g, "{").replace(/\u0003/g, "}");
  return t.split("\n").map((l) => l.trim());
}

/** Points on a spline from its control points, by de Boor's rule. */
export function splinePoints(degree: number, knots: number[], ctrl: Array<[number, number]>, weights: number[]): Array<[number, number]> {
  const n = ctrl.length;
  if (degree < 1 || n <= degree || knots.length < n + degree + 1) return ctrl;
  const w = (i: number) => weights[i] || 1, from = knots[degree], to = knots[n], steps = Math.min(2000, Math.max(16, (n - degree) * 40)), out: Array<[number, number]> = [];
  let k = degree;
  for (let s = 0; s <= steps; s++) {
    const u = from + ((to - from) * s) / steps;
    while (k < n - 1 && u >= knots[k + 1]) k++;
    const d = Array.from({ length: degree + 1 }, (_, j) => { const i = j + k - degree; return [ctrl[i][0] * w(i), ctrl[i][1] * w(i), w(i)]; });
    for (let r = 1; r <= degree; r++) for (let j = degree; j >= r; j--) {
      const i = j + k - degree, span = knots[i + degree - r + 1] - knots[i], a = span ? (u - knots[i]) / span : 0;
      for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
    }
    out.push([d[degree][0] / d[degree][2], d[degree][1] / d[degree][2]]);
  }
  return out;
}

const SENTINEL = "AutoCAD Binary DXF";
/** Old files are written in the code page of the maker's Windows, not in UTF-8. */
const words = (b: Uint8Array): string => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } };
/** The text of a DXF file, whichever of the two forms it was saved in. */
export function dxfFrom(data: ArrayBuffer): string {
  const b = new Uint8Array(data);
  if (words(b.subarray(0, SENTINEL.length)) !== SENTINEL) return words(b);
  const v = new DataView(data), out: string[] = [];
  // Before release 13 a group code took one byte; the file starts with code 0, so a second zero byte tells them apart.
  const wide = b[23] === 0;
  for (let i = 22; i < b.length; ) {
    let c = b[i];
    if (wide) { if (i + 2 > b.length) break; c = v.getInt16(i, true); i += 2; } else if (c === 255) { c = v.getInt16(i + 1, true); i += 3; } else i += 1;
    let s: string;
    const real = (c >= 10 && c < 60) || (c >= 110 && c < 150) || (c >= 210 && c < 240) || (c >= 460 && c < 470) || (c >= 1010 && c < 1060), long = (c >= 90 && c < 100) || (c >= 420 && c < 430) || (c >= 440 && c < 460) || c === 1071;
    const short = (c >= 60 && c < 80) || (c >= 170 && c < 180) || (c >= 270 && c < 290) || (c >= 370 && c < 390) || (c >= 400 && c < 410) || (c >= 1060 && c < 1071), raw = (c >= 310 && c < 320) || c === 1004;
    if (i + (real ? 8 : long ? 4 : short ? 2 : 1) > b.length) break;
    if (real) { s = String(v.getFloat64(i, true)); i += 8; } else if (long) { s = String(v.getInt32(i, true)); i += 4; } else if (c >= 160 && c < 170) { s = String(v.getBigInt64(i, true)); i += 8; }
    else if (short) { s = String(v.getInt16(i, true)); i += 2; } else if (c >= 290 && c < 300) { s = String(b[i]); i += 1; } else if (raw) { s = ""; i += 1 + b[i]; }
    else { let e = i; while (e < b.length && b[e]) e++; s = words(b.subarray(i, e)).replace(/[\r\n]/g, " "); i = e + 1; }
    out.push(String(c), s);
  }
  return out.join("\n");
}
