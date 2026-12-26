// The shape of an obstacle and the free strip around it. A free shape is edited on its own small drawing:
// drag a corner or move it with the arrows, add one in the middle of an edge, or type where it lies.
import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { outlineOf, shapeFrom, type Pt, type Shaped } from "../pv/shape";
import { NumberField, type KeepoutLike } from "./LayoutFrame";
import { Section } from "./ui";

export type ShapePatch = Partial<Pick<Shaped, "x" | "y" | "w" | "h" | "shape" | "pts" | "clearMm">>;

function Corners({ item, onChange }: { item: Shaped; onChange: (p: ShapePatch) => void }) {
  const [at, setAt] = useState(0), [live, setLive] = useState<Pt[] | null>(null), svg = useRef<SVGSVGElement>(null);
  const points = live ?? outlineOf(item), pad = Math.max(item.w, item.h) * 0.15, box = [item.x - pad, item.y - pad, item.w + 2 * pad, item.h + 2 * pad], r = Math.max(box[2], box[3]) / 40;
  const save = (next: Pt[]) => { setLive(null); onChange(shapeFrom(next)); };
  const move = (i: number, p: Pt) => points.map((q, k) => (k === i ? { x: Math.round(p.x), y: Math.round(p.y) } : q));
  const where = (e: React.PointerEvent): Pt => { const m = svg.current!.getScreenCTM()!.inverse(); return { x: m.a * e.clientX + m.c * e.clientY + m.e, y: m.b * e.clientX + m.d * e.clientY + m.f }; };
  const i = Math.min(at, points.length - 1);
  return (
    <>
      <svg ref={svg} viewBox={box.join(" ")} style={{ width: "100%", maxHeight: 220, touchAction: "none" }} role="group" aria-label="Bentuk penghalang">
        <polygon points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="currentColor" fillOpacity={0.1} stroke="currentColor" strokeWidth={r / 4} />
        {points.map((p, k) => (
          <circle key={k} cx={p.x} cy={p.y} r={r} tabIndex={0} role="button" aria-label={`Sudut ${k + 1}`} aria-pressed={k === i} fill={k === i ? "currentColor" : "var(--bg, Canvas)"} stroke="currentColor" strokeWidth={r / 4} style={{ cursor: "move" }}
            onFocus={() => setAt(k)} onPointerDown={(e) => { setAt(k); e.currentTarget.setPointerCapture(e.pointerId); setLive(points); }}
            onPointerMove={(e) => { if (live && e.buttons) setLive(move(k, where(e))); }} onPointerUp={() => { if (live) save(live); }}
            onKeyDown={(e) => {
              const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
              if (!d) return;
              e.preventDefault(); e.stopPropagation();
              const step = e.shiftKey ? 500 : 50;
              save(move(k, { x: p.x + d[0] * step, y: p.y + d[1] * step }));
            }} />
        ))}
      </svg>
      <div className="s2-form-2">
        <NumberField label={`Sudut ${i + 1}, X`} unit="m" digits={2} value={points[i].x / 1000} onCommit={(v) => save(move(i, { x: v * 1000, y: points[i].y }))} />
        <NumberField label={`Sudut ${i + 1}, Y`} unit="m" digits={2} value={points[i].y / 1000} onCommit={(v) => save(move(i, { x: points[i].x, y: v * 1000 }))} />
      </div>
      <button type="button" className="s2-btn is-wide" onClick={() => { const a = points[i], b = points[(i + 1) % points.length]; setAt(i + 1); save([...points.slice(0, i + 1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ...points.slice(i + 1)]); }}><Plus size={14} aria-hidden="true" />Tambah sudut sesudah sudut {i + 1}</button>
      <button type="button" className="s2-btn is-wide" disabled={points.length <= 3} onClick={() => save(points.filter((_, k) => k !== i))}><Trash2 size={14} aria-hidden="true" />Hapus sudut {i + 1}</button>
    </>
  );
}

export default function ObstacleShape({ item, onChange }: { item: KeepoutLike & Shaped; onChange: (p: ShapePatch) => void }) {
  const kind = item.shape ?? "rect";
  const pick = (next: string) => {
    if (next === "circle") { const d = Math.min(item.w, item.h); onChange({ shape: "circle", pts: undefined, x: Math.round(item.x + (item.w - d) / 2), y: Math.round(item.y + (item.h - d) / 2), w: d, h: d }); }
    else if (next === "polygon") onChange({ shape: "polygon", pts: [{ u: 0, v: 0 }, { u: 1, v: 0 }, { u: 1, v: 1 }, { u: 0, v: 1 }] });
    else onChange({ shape: undefined, pts: undefined });
  };
  return (
    <Section title="Bentuk dan jarak bebas">
      {item.kind === "obstacle" && <label className="s2-field">Bentuk
        <select className="s2-select" value={kind} onChange={(e) => pick(e.target.value)}><option value="rect">Persegi</option><option value="circle">Lingkaran</option><option value="polygon">Bentuk bebas</option></select>
      </label>}
      {kind === "circle" && <NumberField label="Diameter" unit="m" digits={2} min={0.05} max={100} value={Math.max(item.w, item.h) / 1000} onCommit={(v) => { const d = Math.round(v * 1000); onChange({ x: Math.round(item.x + (item.w - d) / 2), y: Math.round(item.y + (item.h - d) / 2), w: d, h: d }); }} />}
      {kind === "polygon" && <Corners item={item} onChange={onChange} />}
      <NumberField label="Jarak bebas di sekelilingnya" unit="m" digits={2} min={0} max={20} value={item.clearMm ? item.clearMm / 1000 : NaN} onCommit={(v) => onChange({ clearMm: v ? Math.round(v * 1000) : undefined })} onClear={() => onChange({ clearMm: undefined })} />
      <p className="s2-note">Modul tidak dipasang lebih dekat dari ini. Kosong berarti boleh menempel.</p>
    </Section>
  );
}
