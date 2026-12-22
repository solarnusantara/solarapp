import { useMemo } from "react";
import { sectionShapes, type TableSection } from "./ground";

const STYLE = { TANAH: { stroke: "#7a5a2f", strokeWidth: 0.5 }, MODUL: { stroke: "#1d4ed8", strokeWidth: 0.35, fill: "#dbeafe" }, RANGKA: { stroke: "#111", strokeWidth: 0.3 }, FONDASI: { stroke: "#555", strokeWidth: 0.3, strokeDasharray: "1.2 .8" }, UKURAN: { stroke: "#111", strokeWidth: 0.15 } } as const;

/** Paper metres of the side view, so a caller can pick a scale. */
export function sectionSize(s: TableSection) { const { box: b } = sectionShapes(s); return { x: 0, y: 0, w: (b.x1 - b.x0) * 1000, h: (b.y1 - b.y0) * 1000 }; }

/** Side view of one table and the next, inside an svg measured in millimetres of paper. */
export default function SectionDrawing({ section, scale, area }: { section: TableSection; scale: number; area: { x: number; y: number; w: number; h: number } }) {
  const { shapes, labels, box: b } = useMemo(() => sectionShapes(section), [section]);
  const k = 1000 / scale, x0 = area.x + (area.w - (b.x1 - b.x0) * k) / 2, y0 = area.y + (area.h - (b.y1 - b.y0) * k) / 2;
  const X = (x: number) => Number((x0 + (x - b.x0) * k).toFixed(2)), Y = (y: number) => Number((y0 + (b.y1 - y) * k).toFixed(2));
  return (
    <g>
      {shapes.map((s, i) => <polyline key={i} points={s.points.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ")} style={{ fill: "none", ...STYLE[s.layer] }} />)}
      {labels.map((l, i) => <text key={i} textAnchor={l.side ? (l.side < 0 ? "end" : "start") : "middle"} x={X(l.x) + (l.side ?? 0) * 1.2} y={Y(l.y) + 1}>{l.text}</text>)}
    </g>
  );
}
