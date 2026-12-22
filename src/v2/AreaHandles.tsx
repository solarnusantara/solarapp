// On the selected segment: the length of every edge, which can be typed over, and a handle halfway to add a corner.
import { useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { typedSize, type Pt } from "./draft";
import { num } from "./format";

export function AreaHandles({ polygon, px, X, Y, host, dragging, onLength, onSplit }: {
  polygon: Pt[]; px: number; X: (mm: number) => number; Y: (mm: number) => number; host: HTMLElement | null; dragging: boolean;
  onLength: (edge: number, mm: number) => void; onSplit: (e: ReactPointerEvent, edge: number, at: Pt) => void;
}) {
  const [edit, setEdit] = useState<{ i: number; left: number; top: number; bad?: boolean } | null>(null);
  const outward = Math.sign(polygon.reduce((n, a, i) => { const b = polygon[(i + 1) % polygon.length]; return n + a.x * b.y - b.x * a.y; }, 0)) || 1;
  return (
    <g>
      {polygon.map((a, i) => {
        const b = polygon[(i + 1) % polygon.length], mm = Math.hypot(b.x - a.x, b.y - a.y), long = Math.abs(X(mm) - X(0)) / px;
        if (long < 56) return null;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ox = (outward * (b.y - a.y)) / mm, oy = (-outward * (b.x - a.x)) / mm;
        // In a notch the lengths of two short edges would lie on top of each other, so those go inside.
        const notch = [i, (i + 1) % polygon.length].some((j) => { const u = polygon[(j + polygon.length - 1) % polygon.length], v = polygon[j], w = polygon[(j + 1) % polygon.length]; return outward * ((v.x - u.x) * (w.y - v.y) - (v.y - u.y) * (w.x - v.x)) < 0; });
        const out = notch && long < 110 ? -14 : 16;
        let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (deg > 90 || deg <= -90) deg += 180;
        // Outside the outline, clear of the name at the upper left corner.
        const at = `translate(${X(mid.x) + ox * out * px} ${Y(mid.y) + oy * out * px}) scale(${px})`, text = `${num(mm / 1000, 2)} m`, wide = text.length * 7 + 10;
        return (
          <g key={i}>
            {edit?.i !== i && <g transform={`${at} rotate(${deg})`} style={{ cursor: "text" }} role="button" aria-label={`Panjang sisi ${text}`}
              onPointerDown={(e) => { if (e.button === 0) e.stopPropagation(); }}
              onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(), h = host?.getBoundingClientRect(); if (h) setEdit({ i, left: r.left + r.width / 2 - h.left, top: r.top + r.height / 2 - h.top }); }}>
              <rect x={-wide / 2} y={-9} width={wide} height={18} rx={3} fill="#0c100f" fillOpacity={0.82} />
              <text y={4} textAnchor="middle" fontSize={12} fontWeight={500} fill="#e8eee9">{text}</text>
            </g>}
            {!dragging && long > 90 && <g transform={`translate(${X(mid.x)} ${Y(mid.y)}) scale(${px})`} style={{ cursor: "copy" }} onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); onSplit(e, i, { x: Math.round(mid.x), y: Math.round(mid.y) }); }}>
              <circle r={10} fill="transparent" /><circle r={3.5} fill="#0c100f" stroke="#cfdad3" strokeWidth={1.25} />
            </g>}
          </g>
        );
      })}
      {edit && host && createPortal(
        <div className="s2-draft" onPointerDown={(e) => e.stopPropagation()}>
          <span className="s2-edge" style={{ left: edit.left, top: edit.top }}>
            <input autoFocus aria-label="Panjang sisi dalam meter" aria-invalid={edit.bad} inputMode="decimal" defaultValue={String(Number((Math.hypot(polygon[(edit.i + 1) % polygon.length].x - polygon[edit.i].x, polygon[(edit.i + 1) % polygon.length].y - polygon[edit.i].y) / 1000).toFixed(2))).replace(".", ",")}
              onFocus={(e) => e.target.select()} onBlur={() => setEdit(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setEdit(null);
                if (e.key !== "Enter") return;
                const t = typedSize(e.currentTarget.value.replace(/\s*m$/i, ""));
                if (!t || t.b !== null) { setEdit({ ...edit, bad: true }); return; }
                setEdit(null); onLength(edit.i, t.a);
              }} />
          </span>
        </div>, host)}
    </g>
  );
}
