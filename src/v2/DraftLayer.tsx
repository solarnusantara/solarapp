// The drawing tools of the 2D canvas. It keeps the shape in progress to itself, so moving the pointer
// redraws a few lines and not the whole layout screen.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { along, areaM2, badArea, moveBy, rectOf, snap, tidy, tiltOf, typedSize, type Pt, type Snap } from "./draft";
import { polar, polarFrom } from "./commands";
import { num } from "./format";
import { LINE_KINDS, type LineKind } from "./roofKit";
import type { SnapKind, Under } from "./draw/snap";
import { snapUnder } from "./underlay/find";

export type DraftTool = "polygon" | "rectangle" | "keepout" | "walkway" | "measure" | "scale" | "place" | "skylight" | LineKind;
export const isDraftTool = (t: string): t is DraftTool => ["polygon", "rectangle", "keepout", "walkway", "measure", "scale", "place", "skylight", ...Object.keys(LINE_KINDS)].includes(t);
const COLOR: Partial<Record<DraftTool, string>> = { keepout: "#ef7b7b", walkway: "#f0a35e", measure: "#9cc3f5", scale: "#9cc3f5", skylight: "#8fc7d8", safety: LINE_KINDS.safety.color, pipe: LINE_KINDS.pipe.color, tray: LINE_KINDS.tray.color, fence: LINE_KINDS.fence.color };
const m = (mm: number) => `${num(mm / 1000, 2)} m`;
const len = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function DraftLayer({ tool, px, X, Y, locate, mmPerPx, host, targets, mids, draftTargets, under, scaleUnder, kinds, panHeld, ghost, canTurn, scaleName, onArea, onRect, onLine, onScale, onPlace, onLeave }: {
  tool: DraftTool; px: number; X: (mm: number) => number; Y: (mm: number) => number;
  locate: (clientX: number, clientY: number) => Pt | null; mmPerPx: () => number;
  /** The element the canvas fills; size boxes and prompts are placed in it. */
  host: HTMLElement | null;
  targets: Pt[]; mids: Pt[]; /** The corners of the CAD draft alone: what a known distance is measured between. */ draftTargets: Pt[]; panHeld: () => boolean;
  /** Lines of the underlays to land on; for a known distance, those of the one being scaled. */ under?: Under; scaleUnder?: Under; kinds?: ReadonlySet<SnapKind>;
  /** Outline that hangs on the pointer while pasting. */
  ghost: Pt[] | null; canTurn: boolean;
  onArea: (p: Pt[]) => void; onRect: (kind: "keepout" | "walkway" | "skylight", p: Pt[]) => void; onLine: (kind: LineKind, p: Pt[]) => void;
  /** The underlay whose scale is being set. */
  scaleName?: string;
  onScale: (a: Pt, b: Pt, lengthMm: number, straight: boolean) => void; onPlace: (dx: number, dy: number) => void; onLeave: () => void;
}) {
  const [pts, setPts] = useState<Pt[]>([]);
  const [now, setNow] = useState<{ s: Snap; x: number; y: number } | null>(null);
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [straight, setStraight] = useState(true);
  const down = useRef<{ x: number; y: number; first: boolean } | null>(null);
  const boxy = tool === "rectangle" || tool === "keepout" || tool === "walkway" || tool === "skylight", line = tool in LINE_KINDS, two = tool === "measure" || tool === "scale";
  const done = two && pts.length === 2, last = pts[pts.length - 1], color = COLOR[tool] ?? "#b8f36b", at = now?.s.at ?? null;
  const centre = ghost && { x: (Math.min(...ghost.map((p) => p.x)) + Math.max(...ghost.map((p) => p.x))) / 2, y: (Math.min(...ghost.map((p) => p.y)) + Math.max(...ghost.map((p) => p.y))) / 2 };

  const see = (e: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): Snap | null => {
    const raw = locate(e.clientX, e.clientY);
    if (!raw) return null;
    const off = e.ctrlKey || e.metaKey || tool === "place", tol = 9 * mmPerPx();
    const ortho = e.shiftKey && pts.length > 0;
    // A box has no direction to follow; its corner only lines up with other corners.
    const own = boxy ? snap(raw, { points: [], targets, mids, tol, off }) : snap(raw, { points: done ? [] : pts, targets: tool === "scale" ? draftTargets : targets, mids: tool === "scale" ? [] : mids, tol, ortho, off });
    const lines = tool === "scale" ? scaleUnder : under;
    // The corners of the roof go first, then the underlay, then merely lining up.
    if (off || ortho || !lines || own.kind === "corner" || own.kind === "close") return own;
    const hit = snapUnder(lines, raw, tol, done ? undefined : pts[pts.length - 1], kinds);
    if (!hit || (own.kind === "mid" && hit.kind !== "end" && hit.kind !== "int")) return own;
    return { at: { x: Math.round(hit.at.x), y: Math.round(hit.at.y) }, kind: hit.kind === "mid" ? "mid" : hit.kind === "near" ? "near" : "corner", with: [] };
  };
  const finish = (list: Pt[]) => {
    const p = tidy(list), why = badArea(p);
    if (why) { setBad(why); return; }
    setPts([]); setTyped(""); setBad(null);
    onArea(p);
  };
  const end = () => { setPts([]); setTyped(""); setBad(null); onLine(tool as LineKind, pts); };
  const box = (a: Pt, b: Pt) => {
    const p = rectOf(a, b), small = tool === "rectangle" ? 2000 : 200;
    if (p[2].x - p[0].x < small || p[2].y - p[0].y < small) { setBad(`Paling kecil ${num(small / 1000, 1)} m.`); return; }
    setPts([]); setTyped(""); setBad(null);
    if (tool === "rectangle") onArea(p); else onRect(tool as "keepout" | "walkway" | "skylight", p);
  };
  const add = (s: Snap) => {
    setBad(null); setTyped("");
    if (tool === "place") { if (centre) onPlace(s.at.x - centre.x, s.at.y - centre.y); return; }
    if (boxy) { if (last) box(last, s.at); else setPts([s.at]); return; }
    if (done) { if (tool === "measure") setPts([s.at]); return; }
    // The second click of a double click lands on the last point and ends the shape.
    if (tool === "polygon" && pts.length >= 3 && (s.kind === "close" || len(s.at, last) <= 6 * mmPerPx())) { finish(pts); return; }
    if (line && pts.length >= 2 && len(s.at, last) <= 6 * mmPerPx()) { end(); return; }
    if (last && len(s.at, last) < 10) return;
    setPts([...pts, s.at]);
  };
  const enter = () => {
    const aim = typed && last && !boxy && !done ? polar(typed) : null;
    if (aim) { setPts([...pts, polarFrom(last, aim)]); setTyped(""); setBad(null); return; }
    const t = typed ? typedSize(typed) : null;
    if (typed && !t) { setBad(boxy ? "Tulis seperti 12x6 atau 12,5x6." : "Tulis panjang dalam meter, misalnya 12,5, atau dengan sudut: 12,5<30."); return; }
    if (t && last && at) {
      if (boxy) { if (t.b === null) { setBad("Tulis panjang x lebar, misalnya 12x6."); return; } box(last, { x: last.x + (at.x < last.x ? -t.a : t.a), y: last.y + (at.y < last.y ? -t.b : t.b) }); }
      else if (!done) { const p = along(last, at, t.a); setPts([...pts, p]); setTyped(""); setBad(null); }
      return;
    }
    if (tool === "polygon" && pts.length >= 3) finish(pts);
    if (line && pts.length >= 2) end();
  };
  const back = () => { setBad(null); if (typed) setTyped(typed.slice(0, -1)); else setPts(pts.slice(0, -1)); };
  const cancel = () => { setBad(null); if (typed) setTyped(""); else if (pts.length) setPts([]); else onLeave(); };

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const el = document.activeElement;
    if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    let used = true;
    if (mod && k.toLowerCase() === "z" && !e.shiftKey && pts.length) back();
    else if (mod || e.altKey) used = false;
    else if (k === "Escape") cancel();
    else if (k === "Enter") enter();
    else if (k === "Backspace" || k === "Delete") { if (typed || pts.length) back(); }
    else if (last && !done && (/^[\d.,]$/.test(k) || (boxy ? typed && /^[x*×]$/i.test(k) : typed && (k === "<" ? !typed.includes("<") : k === "-" && typed.endsWith("<"))))) setTyped((typed + (/[x*×]/i.test(k) ? "x" : k)).slice(0, 14));
    else if (tool === "polygon" && k.toLowerCase() === "c" && pts.length >= 3) finish(pts);
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    // Before the shortcuts of the layout screen.
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);

  const move = (e: ReactPointerEvent) => { const s = see(e), r = host?.getBoundingClientRect(); if (s && r) setNow({ s, x: e.clientX - r.left, y: e.clientY - r.top }); };
  const P = (p: Pt) => `${X(p.x)},${Y(p.y)}`;
  const shape = tool === "place" ? (at && centre && ghost ? moveBy(ghost, at.x - centre.x, at.y - centre.y) : []) : boxy ? (last && at ? rectOf(last, at) : []) : done || !at || !last ? pts : [...pts, at];
  const label = (a: Pt, b: Pt, text: string) => {
    let deg = (Math.atan2(Y(b.y) - Y(a.y), X(b.x) - X(a.x)) * 180) / Math.PI;
    if (deg > 90 || deg <= -90) deg += 180;
    return <text transform={`translate(${(X(a.x) + X(b.x)) / 2} ${(Y(a.y) + Y(b.y)) / 2}) scale(${px}) rotate(${deg})`} y={-7} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff" stroke="#0c100f" strokeWidth={3} paintOrder="stroke">{text}</text>;
  };
  const closed = tool !== "polygon" || now?.s.kind === "close";
  const tilt = tool === "scale" && done ? tiltOf(pts[0], pts[1]) : 0;
  const prompt = bad ?? (tool === "place" ? "Klik untuk menaruh"
    : tool === "scale" ? (done ? null : pts.length ? "Klik ujung satunya" : `Klik satu ujung garis ${scaleName ? `di ${scaleName} ` : ""}yang panjangnya diketahui`)
    : tool === "measure" ? (done ? m(len(pts[0], pts[1])) : pts.length ? "Klik titik kedua, atau ketik panjang<sudut" : "Klik titik pertama")
    : boxy ? (last ? "Klik sudut seberangnya, atau ketik ukuran" : "Klik sudut pertama")
    : line ? (pts.length >= 2 ? "Klik belokan berikutnya, atau Enter untuk selesai" : pts.length ? "Klik titik berikutnya, atau ketik panjang<sudut" : "Klik ujung pertama")
    : pts.length >= 3 ? "Klik titik awal atau Enter untuk menutup" : pts.length ? "Klik sudut berikutnya, atau ketik panjang<sudut" : "Klik sudut pertama");

  return (
    <g>
      {shape.length > 1 && (closed && !line && shape.length > 2
        ? <polygon points={shape.map(P).join(" ")} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={1.5} />
        : <polyline points={shape.map(P).join(" ")} fill={tool === "polygon" ? color : "none"} fillOpacity={0.08} stroke={color} strokeWidth={1.5} />)}
      {at && !done && now!.s.with.map((t, i) => <line key={i} x1={X(t.x)} y1={Y(t.y)} x2={X(at.x)} y2={Y(at.y)} stroke="#9cc3f5" strokeWidth={0.75} strokeDasharray="4 3" />)}
      {/* The long crosshair of a drafting program, to judge what is level with what. */}
      {at && tool !== "place" && !done && <path d={`M${X(at.x) - 4000} ${Y(at.y)}H${X(at.x) + 4000}M${X(at.x)} ${Y(at.y) - 4000}V${Y(at.y) + 4000}`} stroke="#cfdad3" strokeOpacity={0.28} strokeWidth={0.75} />}
      {boxy && shape.length === 4 && <>{label(shape[0], shape[1], m(len(shape[0], shape[1])))}{label(shape[1], shape[2], m(len(shape[1], shape[2])))}</>}
      {!boxy && tool !== "place" && shape.slice(1).map((p, i) => <g key={i}>{label(shape[i], p, m(len(shape[i], p)))}</g>)}
      {pts.map((p, i) => <rect key={i} transform={`translate(${X(p.x)} ${Y(p.y)}) scale(${px})`} x={-3.5} y={-3.5} width={7} height={7} fill="#0c100f" stroke={color} strokeWidth={1.25} />)}
      {at && (now!.s.kind === "corner" || now!.s.kind === "close") && <circle cx={X(at.x)} cy={Y(at.y)} r={8 * px} fill="none" stroke="#7ee787" strokeWidth={2} />}
      {at && now!.s.kind === "mid" && <path transform={`translate(${X(at.x)} ${Y(at.y)}) scale(${px})`} d="M0-9L8 6H-8Z" fill="none" stroke="#7ee787" strokeWidth={2} />}
      {at && now!.s.kind === "near" && <path transform={`translate(${X(at.x)} ${Y(at.y)}) scale(${px})`} d="M-7-7H7L-7 7H7Z" fill="none" stroke="#7ee787" strokeWidth={2} />}
      <rect x={-20000} y={-20000} width={42000} height={42000} fill="transparent" style={{ cursor: tool === "place" ? "copy" : "crosshair" }}
        onPointerDown={(e) => {
          if (e.button === 1 || panHeld()) return; // The canvas pans.
          e.stopPropagation();
          if (e.button !== 0) return;
          (document.activeElement as HTMLElement | null)?.blur?.();
          down.current = { x: e.clientX, y: e.clientY, first: !last };
          move(e);
          // A box can also be dragged: the press is its first corner.
          if (boxy && !last && e.pointerType !== "touch") { const s = see(e); if (s) { setPts([s.at]); setBad(null); } }
        }}
        onPointerMove={move}
        onPointerLeave={() => setNow(null)}
        onPointerUp={(e) => {
          const d = down.current;
          down.current = null;
          if (!d || e.button !== 0) return;
          const s = see(e);
          if (!s) return;
          if (boxy && d.first && last && e.pointerType !== "touch") { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) box(last, s.at); return; }
          add(s);
        }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (tool === "polygon" && pts.length >= 3) finish(pts); else if (line && pts.length >= 2) end(); else cancel(); }} />
      {host && createPortal(
        <div className="s2-draft" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
          {now && last && !done && tool !== "place" && (
            <div className="s2-dyn" style={{ left: now.x + 18, top: host && now.y > host.clientHeight - 150 ? now.y - 44 : now.y + 18, zIndex: 3 }}>
              {typed ? <b className="is-typed">{typed.replace(".", ",")}<i /></b> : boxy ? <b>{num(Math.abs(at!.x - last.x) / 1000, 2)} × {num(Math.abs(at!.y - last.y) / 1000, 2)}</b> : <b>{num(len(last, at!) / 1000, 2)}</b>}
              <span>m</span>
              {!boxy && !typed && <span>{num((((Math.atan2(last.y - at!.y, at!.x - last.x) * 180) / Math.PI) + 360) % 360, 0)}°</span>}
              {tool === "polygon" && pts.length >= 3 && now.s.kind === "close" && <span>{num(areaM2(pts), 1)} m²</span>}
            </div>
          )}
          {tool === "scale" && done ? (
            <form className="s2-scale" onSubmit={(e) => { e.preventDefault(); const t = typedSize(String(new FormData(e.currentTarget).get("len"))); if (!t || t.b !== null) { setBad("Tulis jarak dalam meter, misalnya 12,5."); return; } onScale(pts[0], pts[1], t.a, straight && canTurn && Math.abs(tilt) > 0.05); }}>
              <label>Panjang aslinya <span className="s2-unit-input"><input className="s2-input" name="len" autoFocus inputMode="decimal" autoComplete="off" onChange={() => setBad(null)} /><i>m</i></span></label>
              {canTurn && Math.abs(tilt) > 0.05 && <label className="is-check"><input type="checkbox" checked={straight} onChange={(e) => setStraight(e.target.checked)} />Luruskan garis ini, sekarang miring {num(Math.abs(tilt), 1)}°</label>}
              {bad && <p className="is-error">{bad}</p>}
              <div><button type="submit" className="s2-btn is-primary">Pakai skala ini</button><button type="button" className="s2-btn" onClick={() => { setPts([]); setBad(null); }}>Ulang</button></div>
            </form>
          ) : prompt && <p className={`s2-prompt ${bad ? "is-error" : ""}`} style={host && host.clientWidth < 600 ? { bottom: 108 } : undefined} role="status">{prompt}</p>}
        </div>, host)}
    </g>
  );
}
