// A failed check stands out above the notes of a sheet.
import { wrapText, type Pen } from "../cad/pen";
import { STRIP_X } from "../cad/frame";

export function banner(p: Pen, y: number, warnings: string[]): number {
  if (!warnings.length) return y;
  const size = 2.3, step = size * 1.55, all = warnings.flatMap((w) => wrapText(w, 92, size)), h = (all.length + 1) * step + 4.4;
  p.box("BINGKAI", STRIP_X, y, 101, h);
  p.box("BINGKAI", STRIP_X + 0.6, y + 0.6, 99.8, h - 1.2);
  p.text(STRIP_X + 3, y + step + 1.8, "PERINGATAN", { h: 3.2, b: true });
  all.forEach((s, i) => p.text(STRIP_X + 3, y + (i + 2) * step + 2, s, { h: size, b: true }));
  return y + h + 3;
}
