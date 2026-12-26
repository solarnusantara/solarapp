// Two things done with the pointer on an underlay: moving it from one point onto another, and picking the
// lines and texts to take over into the drawing.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Under } from "../draw/snap";
import type { Pt } from "../draw/model";
import { num } from "../format";
import { MAX_TAKE, outlineD, pickAt, pickBox, placeOf, snapUnder, toCanvas, underOf, type Key, type Placed } from "./find";
import type { Item } from "./UnderlayCanvas";

export function UnderlayTool({ mode, target, others, targets, X, Y, px, locate, mmPerPx, host, panHeld, onMove, onTake, onLeave }: {
  mode: "move" | "take";
  target: Item;
  /** The other underlays with lines, and the corners of the drawing, to land on. */
  others: Placed[]; targets: Pt[];
  X: (mm: number) => number; Y: (mm: number) => number; px: number;
  locate: (clientX: number, clientY: number) => Pt | null; mmPerPx: () => number;
  host: HTMLElement | null; panHeld: () => boolean;
  onMove: (dx: number, dy: number) => void; onTake: (keys: Key[]) => void; onLeave: () => void;
}) {
  const own = useMemo(() => (target.g ? { o: target.o, g: target.g } : null), [target.o, target.g]);
  const [base, setBase] = useState<Pt | null>(null);
  const [now, setNow] = useState<{ at: Pt; snapped: boolean } | null>(null);
  const [keys, setKeys] = useState<ReadonlySet<Key>>(() => new Set());
  const [drag, setDrag] = useState<{ from: Pt; to: Pt } | null>(null);
  const down = useRef<{ x: number; y: number; at: Pt; first: boolean } | null>(null);

  /** Where a move point lands: first on the underlay itself, then on everything else. */
  const land = (raw: Pt, first: boolean, off: boolean): { at: Pt; snapped: boolean } => {
    const tol = 10 * mmPerPx();
    if (off) return { at: raw, snapped: false };
    const under: Under | null = first ? (own ? underOf([own]) : null) : underOf(others);
    const corners = first ? (own ? [] : [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => toCanvas(placeOf(target.o, { w: 1, h: 1 }), u, v))) : targets;
    const c = corners.find((t) => Math.hypot(t.x - raw.x, t.y - raw.y) <= tol);
    if (c) return { at: c, snapped: true };
    const hit = under && snapUnder(under, raw, tol);
    return hit ? { at: hit.at, snapped: true } : { at: raw, snapped: false };
  };

  const take = () => { if (keys.size) { onTake([...keys]); setKeys(new Set()); } };
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined);
  onKey.current = (e) => {
    const el = document.activeElement;
    if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    if (e.key === "Escape") { if (base) setBase(null); else if (keys.size) setKeys(new Set()); else onLeave(); }
    else if (e.key === "Enter" && mode === "take") take();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);

  const press = (e: ReactPointerEvent) => {
    if (e.button === 1 || panHeld()) return;
    e.stopPropagation();
    const raw = locate(e.clientX, e.clientY);
    if (e.button !== 0 || !raw) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    down.current = { x: e.clientX, y: e.clientY, at: raw, first: !base };
    if (mode === "move" && !base) setBase(land(raw, true, e.ctrlKey).at);
  };
  const move = (e: ReactPointerEvent) => {
    const raw = locate(e.clientX, e.clientY);
    if (!raw) return;
    if (mode === "move") setNow(land(raw, !base, e.ctrlKey));
    else if (down.current && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 4) setDrag({ from: down.current.at, to: raw });
  };
  const release = (e: ReactPointerEvent) => {
    const d = down.current, raw = locate(e.clientX, e.clientY);
    down.current = null;
    setDrag(null);
    if (!d || !raw || e.button !== 0) return;
    const dragged = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4;
    if (mode === "move") {
      if (d.first && !dragged) return;
      if (base) { const to = land(raw, false, e.ctrlKey).at; setBase(null); onMove(to.x - base.x, to.y - base.y); }
      return;
    }
    if (!own) return;
    if (dragged) { const found = pickBox(own, d.at, raw); setKeys((was) => new Set([...was, ...found])); return; }
    const hit = pickAt(own, raw, 8 * mmPerPx());
    if (hit) setKeys((was) => { const next = new Set(was); if (!next.delete(hit)) next.add(hit); return next; });
  };

  const marked = useMemo(() => (own ? outlineD(own, keys) : ""), [own, keys]);
  const frame = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => toCanvas(placeOf(target.o, { w: 1, h: 1 }), u, v));
  const shift = base && now ? { x: now.at.x - base.x, y: now.at.y - base.y } : { x: 0, y: 0 };
  const prompt = mode === "move" ? (base ? "Klik tempat tujuannya" : "Klik satu titik pada gambar acuan")
    : keys.size > MAX_TAKE ? `${num(keys.size)} dipilih, paling banyak ${num(MAX_TAKE)} sekali ambil` : keys.size ? `${num(keys.size)} dipilih` : "Klik garis atau teks, atau seret kotak";
  return (
    <g>
      <rect x={-200000} y={-200000} width={400000} height={400000} fill="transparent" style={{ cursor: "crosshair" }}
        onPointerDown={press} onPointerMove={move} onPointerUp={release} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (mode === "take") take(); else setBase(null); }} />
      <g pointerEvents="none">
        <polygon points={frame.map((p) => `${X(p.x + shift.x)},${Y(p.y + shift.y)}`).join(" ")} fill="none" stroke="var(--green)" strokeWidth={1.25 * px} strokeDasharray={`${6 * px} ${4 * px}`} />
        {marked && <g transform={`translate(${X(0)} ${Y(0)}) scale(${X(1) - X(0)})`}><path d={marked} fill="none" stroke="var(--green)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" /></g>}
        {drag && <rect x={X(Math.min(drag.from.x, drag.to.x))} y={Y(Math.min(drag.from.y, drag.to.y))} width={Math.abs(X(drag.to.x) - X(drag.from.x))} height={Math.abs(Y(drag.to.y) - Y(drag.from.y))}
          fill="var(--green)" fillOpacity={0.08} stroke="var(--green)" strokeWidth={px} strokeDasharray={drag.to.x < drag.from.x ? `${4 * px} ${3 * px}` : undefined} />}
        {base && now && <line x1={X(base.x)} y1={Y(base.y)} x2={X(now.at.x)} y2={Y(now.at.y)} stroke="var(--green)" strokeWidth={px} />}
        {now?.snapped && <circle cx={X(now.at.x)} cy={Y(now.at.y)} r={7 * px} fill="none" stroke="var(--green)" strokeWidth={2 * px} />}
      </g>
      {host && createPortal(
        <div className="s2-draft" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          <div className="s2-prompt s2-under-bar" role="status">
            <span>{prompt}</span>
            {mode === "take" && own && <button type="button" className="s2-btn" onClick={() => setKeys(new Set(pickBox(own, { x: -1e9, y: -1e9 }, { x: 1e9, y: 1e9 })))}>Pilih semua</button>}
            {mode === "take" && <button type="button" className="s2-btn is-primary" disabled={!keys.size || keys.size > MAX_TAKE} onClick={take}>Ambil ke gambar</button>}
            <button type="button" className="s2-btn" onClick={onLeave}>Selesai</button>
          </div>
        </div>, host)}
    </g>
  );
}
