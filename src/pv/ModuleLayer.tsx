import { memo, useMemo } from "react";

interface Panel { id: number; x: number; y: number; w: number; h: number }
interface Props {
  panels: Panel[]; color: string; selected: ReadonlySet<number>;
  scale: number; originX: number; originY: number;
  /** Must keep its identity between renders, or every pointer move redraws all modules. */
  onPick: (id: number, add: boolean) => void;
  /** Screen position to site millimetres. */
  locate: (clientX: number, clientY: number) => { x: number; y: number } | null;
}

/**
 * All modules of one segment as three shapes instead of up to five elements each. With 20,000 modules
 * the browser has a few hundred shapes to look after instead of 60,000. Which module was clicked
 * follows from the position.
 */
export const ModuleLayer = memo(function ModuleLayer({ panels, color, selected, scale, originX, originY, onPick, locate }: Props) {
  const mine = useMemo(() => panels.filter((p) => selected.has(p.id)), [panels, selected]);
  const plain = useMemo(() => shapes(panels, scale, originX, originY), [panels, scale, originX, originY]);
  const chosen = useMemo(() => shapes(mine, scale, originX, originY), [mine, scale, originX, originY]);
  return (
    <g
      onClick={(e) => {
        const at = locate(e.clientX, e.clientY);
        // The last one drawn lies on top.
        const hit = at && panels.filter((p) => at.x >= p.x && at.x <= p.x + p.w && at.y >= p.y && at.y <= p.y + p.h).pop();
        if (!hit) return;
        e.stopPropagation();
        onPick(hit.id, e.shiftKey);
      }}
    >
      <path d={plain.frame} fill="#0f172a" stroke={color} strokeWidth={0.8} />
      <path d={plain.cell} fill="#1e3a8a" opacity="0.94" />
      {plain.bars && <path d={plain.bars} fill="none" stroke="#93c5fd" strokeWidth="0.6" strokeOpacity="0.6" />}
      {mine.length > 0 && <><path d={chosen.frame} fill="#0f172a" stroke="#b8f36b" strokeWidth={2} /><path d={chosen.cell} fill="#1d4ed8" opacity="0.94" /></>}
    </g>
  );
});

const n = (v: number) => Math.round(v * 100) / 100;
function shapes(panels: Panel[], scale: number, ox: number, oy: number) {
  let frame = "", cell = "", bars = "";
  for (const p of panels) {
    const x = ox + p.x * scale, y = oy + p.y * scale, w = Math.max(1, p.w * scale), h = Math.max(1, p.h * scale);
    frame += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
    const cw = Math.max(1, w - 1.6), ch = Math.max(1, h - 1.6);
    cell += `M${n(x + 0.8)} ${n(y + 0.8)}h${n(cw)}v${n(ch)}h${n(-cw)}z`;
    if (w > 16 && h > 10) bars += `M${n(x + w / 2)} ${n(y + 1)}V${n(y + h - 1)}M${n(x + 1)} ${n(y + h / 2)}H${n(x + w - 1)}`;
  }
  return { frame, cell, bars };
}
