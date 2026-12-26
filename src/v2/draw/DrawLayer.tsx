// The drawing on the canvas, in millimetres of the roof. The saved objects are a few memoised paths; the
// pointer only redraws the small part that follows it, so a large roof stays smooth.
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { snap as rays } from "../draft";
import { prims, drawn, type Prim } from "./emit";
import { onCircle, shift, type Curve } from "./geom";
import { dragGrip, gripsOf, type Grip } from "./grips";
import { curvesOf } from "./items";
import { cssOf, layerOf, refKey, type Anchor, type LineType, type Obj, type Pt, type Ref, type World } from "./model";
import { transform } from "./ops";
import { SNAPS, type Hit, type SnapKind } from "./snap";
import { textHeight } from "./looks";
import { hold, onGrid, track, type Held } from "./track";
import { spaceJoins } from "./typing";
import { preview, prompt, wants } from "./tools";
import { NAMES, type Draw } from "./useDraw";

const DASH: Record<LineType, number[]> = { solid: [], dashed: [7, 4], dashdot: [10, 3, 2, 3], dotted: [2, 3] };
const n = (v: number) => Math.round(v * 10) / 10;
const d = (pts: Pt[], closed?: boolean) => `M${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}${closed ? "z" : ""}`;
const ring = (c: Pt, r: number) => `M${n(c.x - r)} ${n(c.y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;
const curveD = (c: Curve) => {
  if (c.k === "s") return `M${n(c.a.x)} ${n(c.a.y)}L${n(c.b.x)} ${n(c.b.y)}`;
  if (c.sweep >= 360) return ring(c.c, c.r);
  const a = onCircle(c.c, c.r, c.a0), b = onCircle(c.c, c.r, c.a0 + c.sweep);
  return `M${n(a.x)} ${n(a.y)}A${n(c.r)} ${n(c.r)} 0 ${c.sweep > 180 ? 1 : 0} 1 ${n(b.x)} ${n(b.y)}`;
};
/** What changes with the zoom: writing of every kind. */
const annotation = (o: Obj) => o.t === "text" || o.t === "leader" || o.t === "dim" || o.t === "table" || (o.t === "insert" && !!o.attrs);
/** In drawing order, split where the order was set by hand and before every mask. */
function stacked(list: Obj[]): Array<{ fixed: Obj[]; notes: Obj[] }> {
  const out: Array<{ fixed: Obj[]; notes: Obj[] }> = [];
  let z: number | null = null;
  for (const o of list) {
    if (o.t === "wipe" || (o.z ?? 0) !== z) { z = o.z ?? 0; out.push({ fixed: [], notes: [] }); }
    (annotation(o) ? out[out.length - 1].notes : out[out.length - 1].fixed).push(o);
  }
  return out;
}
/** Words that ask for one kind of snap for the next point only. */
const ONCE: Record<string, SnapKind> = { end: "end", ujung: "end", int: "int", mid: "mid", tengah: "mid", cen: "centre", pusat: "centre", per: "perp", nea: "near" };

/** One path per colour and line type, and the writing on its own. `u` is millimetres per millimetre of paper. */
const Shapes = memo(function Shapes({ world, list, u, px }: { world: World; list: Obj[]; u: number; px: number }) {
  const groups = new Map<string, { color: string; line: LineType; px: number; mm?: number; lines: string; fills: string; soft: string }>(), texts: Array<{ p: Extract<Prim, { k: "text" }>; color: string; key: string }> = [];
  let masks = "";
  for (const o of list) {
    const l = layerOf(world, o.layer), line = o.t === "dim" ? "solid" : o.line ?? l.line, weight = o.weight ?? l.weight, wide = o.t === "line" ? o.width : undefined, color = o.color ?? l.color, key = `${color}|${line}|${weight}|${wide}`;
    let g = groups.get(key);
    // A quarter of a millimetre on paper is the ordinary line here.
    if (!g) groups.set(key, (g = { color: cssOf(color), line, px: weight ? Math.max(0.8, weight * 5.6) : 1.4, mm: wide || undefined, lines: "", fills: "", soft: "" }));
    prims(o, world, u).forEach((p, i) => {
      if (p.k === "text") texts.push({ p, color: g!.color, key: `${o.id}:${i}` });
      else if (p.k === "circle") { if (p.fill) g!.fills += ring(p.c, p.r); else g!.lines += ring(p.c, p.r); }
      else if (p.wipe) masks += d(p.pts, true);
      else if (!p.fill) g!.lines += d(p.pts, p.closed);
      else if (o.t === "hatch") g!.soft += d(p.pts, true);
      else g!.fills += d(p.pts, true);
    });
  }
  return <g pointerEvents="none" fill="none">
    {masks && <path d={masks} fill="var(--bg)" stroke="var(--muted)" strokeOpacity={0.5} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
    {[...groups.entries()].map(([key, g]) => <g key={key}>
      {g.soft && <path d={g.soft} fill={g.color} fillOpacity={0.3} />}
      {g.fills && <path d={g.fills} fill={g.color} />}
      {g.mm ? <path d={g.lines} stroke={g.color} strokeWidth={g.mm} strokeLinejoin="round" style={{ vectorEffect: "none" }} /> : <path d={g.lines} stroke={g.color} strokeWidth={g.px} strokeDasharray={DASH[g.line].join(" ") || undefined} vectorEffect="non-scaling-stroke" />}
    </g>)}
    {texts.map(({ p, color, key }) => {
      // Letter height is that of a capital, as on the sheet; the font size is larger by 1 in 0,7.
      const cap = p.h * u, h = cap / 0.7, lines = p.text.split("\n");
      // Too small to read: a thin stroke stands in its place, the quick text of CAD.
      if (cap < 3 * px) {
        const long = Math.max(...lines.map((l) => l.length)) * cap * 0.8, from = p.middle ? -long / 2 : 0;
        return <path key={key} transform={`translate(${n(p.at.x)} ${n(p.at.y)}) rotate(${p.rot ?? 0})`} d={`M${n(from)} ${n(-(p.up ?? 0) * cap - cap / 2)}h${n(long)}`} stroke={color} strokeOpacity={0.6} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
      }
      return <text key={key} transform={`translate(${n(p.at.x)} ${n(p.at.y)}) rotate(${p.rot ?? 0})`} y={-(p.up ?? 0) * cap} textAnchor={p.middle ? "middle" : undefined} fill={color} fontSize={n(h)}>
        {lines.map((t, i) => <tspan key={i} x={0} dy={i ? n(cap * 1.65) : 0}>{t}</tspan>)}
      </text>;
    })}
  </g>;
});

interface Props {
  draw: Draw; scale: number; originX: number; originY: number;
  /** Screen pixels in the units of the canvas. */
  px: number;
  locate: (clientX: number, clientY: number) => Pt | null;
  host: HTMLElement | null; panHeld: () => boolean;
  /** The select tool of the layout screen is on. */
  idle: boolean;
  /** Whether layout tools may be used at all right now. */
  panning: boolean;
  keepout: Ref | null;
}

export function DrawLayer({ draw, scale, originX, originY, px: unit, locate, host, panHeld, idle, panning, keepout }: Props) {
  const world = draw.world, { state, sel } = draw, mm = unit / scale;
  draw.px.current = mm;
  const list = useMemo(() => drawn(world), [world.drawObjects, world.drawLayers, world.drawBlocks]);
  const stack = useMemo(() => stacked(list), [list]);
  const cell = draw.grid.step, grid = draw.grid.show && cell / mm >= 6;
  const selected = useMemo(() => (state?.sel ?? sel).concat(state?.from ? [state.from] : []), [state, sel]);
  const marked = useMemo(() => {
    let out = "", count = 0;
    for (const r of selected) {
      // A whole array of copies is shown as far as it can be seen to be selected.
      if (++count > 3000) break;
      const o = r.k === "o" ? world.drawObjects[r.id] : null;
      if (o?.t === "text") out += d([o.at, { x: o.at.x + o.text.length * textHeight(o, world, draw.anno) * draw.anno * 0.8, y: o.at.y }]);
      else out += curvesOf(world, r).map(curveD).join("");
    }
    return out;
  }, [selected, world, draw.anno]);
  const grips = useMemo(() => {
    if (state || !idle) return [];
    const refs = sel.length ? sel : keepout ? [keepout] : [];
    return refs.length > 20 ? [] : refs.flatMap((r) => gripsOf(world, r));
  }, [state, idle, sel, keepout, world]);

  return (
    <g transform={`translate(${originX} ${originY}) scale(${scale})`}>
      {grid && <g pointerEvents="none">
        <defs><pattern id="s2-grid" width={cell} height={cell} patternUnits="userSpaceOnUse"><path d={`M${cell} 0H0V${cell}`} fill="none" stroke="var(--border-strong)" strokeOpacity={0.55} strokeWidth={mm} style={{ vectorEffect: "none" }} /></pattern></defs>
        <rect x={-originX / scale - 1e5} y={-originY / scale - 1e5} width={4e5 + 4000 * mm} height={4e5 + 4000 * mm} fill="url(#s2-grid)" />
      </g>}
      {stack.map((s, i) => <g key={i}>
        {s.fixed.length > 0 && <Shapes world={world} list={s.fixed} u={1} px={0} />}
        {s.notes.length > 0 && <Shapes world={world} list={s.notes} u={draw.anno} px={mm} />}
      </g>)}
      {marked && <path d={marked} fill="none" stroke="var(--green)" strokeWidth={2.5} strokeDasharray="6 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      {grips.map((g) => <rect key={`${refKey(g.ref)}:${g.key}`} x={g.at.x - 3.5 * mm} y={g.at.y - 3.5 * mm} width={7 * mm} height={7 * mm} fill="var(--bg)" stroke="var(--green)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: "grab" }} />)}
      <Live draw={draw} mm={mm} locate={locate} host={host} panHeld={panHeld} idle={idle} panning={panning} grips={grips} />
    </g>
  );
}

interface Now { at: Anchor; hit: Hit | null; x: number; y: number; guides?: Array<[Pt, Pt]> }
/** Everything that follows the pointer or listens to keys. */
function Live({ draw, mm, locate, host, panHeld, idle, panning, grips }: Pick<Props, "locate" | "host" | "panHeld" | "idle" | "panning"> & { draw: Draw; mm: number; grips: Grip[] }) {
  const { state } = draw;
  const [now, setNow] = useState<Now | null>(null);
  const [typed, setTyped] = useState("");
  const [corner, setCorner] = useState<Pt | null>(null);
  const [drag, setDrag] = useState<{ grip?: Grip; from: Pt; to: Pt } | null>(null);
  const lastPoint = state?.pts[state.pts.length - 1] ?? null, need = state ? wants(state) : null;
  useEffect(() => { setTyped(""); setCorner(null); }, [state?.cmd, state?.phase, state?.pts.length]);
  const [once, setOnce] = useState<SnapKind | null>(null);
  const [snapMenu, setSnapMenu] = useState<{ x: number; y: number } | null>(null);
  /** Points the pointer passed over, to follow from. */
  const held = useRef<Held[]>([]);
  useEffect(() => { held.current = []; setOnce(null); setSnapMenu(null); }, [state?.cmd]);
  /** Choosing shapes is by the pointer itself, without snapping. */
  const loose = state?.cmd === "lasso" || state?.cmd === "fence";

  /** Where the pointer lands: on an object, along a straight direction, or where it is. */
  const see = (e: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, from: Pt | null = lastPoint, skip?: string): Now | null => {
    const raw = locate(e.clientX, e.clientY), r = host?.getBoundingClientRect();
    if (!raw || !r) return null;
    const off = e.ctrlKey || e.metaKey, tol = 10 * mm, place = { x: e.clientX - r.left, y: e.clientY - r.top };
    const straight = e.shiftKey || draw.ortho;
    if (loose) return { at: { x: Math.round(raw.x), y: Math.round(raw.y) }, hit: null, ...place };
    // Asked for by name, one kind is looked for farther out.
    const hit = once ? draw.index().snap(raw, 3 * tol, new Set([once]), from ?? undefined, skip) : off || !draw.snapOn ? null : draw.index().snap(raw, tol, draw.snaps, from ?? undefined, skip);
    const step = draw.grid.snap && !off ? draw.grid.step : 0;
    // Straight mode keeps the direction and takes only the length from a snapped point.
    if (from && straight) {
      const to = hit?.at ?? (step ? onGrid(raw, step) : raw), flat = Math.abs(raw.x - from.x) >= Math.abs(raw.y - from.y);
      return { at: flat ? { x: Math.round(to.x), y: from.y } : { x: from.x, y: Math.round(to.y) }, hit: null, ...place };
    }
    if (hit) return { at: { x: hit.at.x, y: hit.at.y, ...(hit.ref && hit.i !== undefined && { ref: hit.ref, i: hit.i }) }, hit, ...place };
    const guided = draw.tracking && !off && held.current.length ? track(raw, held.current, tol) : null;
    if (guided) return { at: guided.at, guides: guided.guides, hit: null, ...place };
    if (step) return { at: onGrid(raw, step), hit: null, ...place };
    return { at: from && !off ? rays(raw, { points: [from], targets: [], tol }).at : { x: Math.round(raw.x), y: Math.round(raw.y) }, hit: null, ...place };
  };

  /** Enter, Space and the right button: send what was typed, or finish. */
  const submit = () => { const one = need === "point" ? ONCE[typed.toLowerCase()] : undefined; if (one) { setOnce(one); setTyped(""); } else if (typed) { draw.send({ type: "text", s: typed, toward: now?.at }); setTyped(""); } else draw.send({ type: "enter" }); };

  // Keys, ahead of the shortcuts of the layout screen.
  const keys = useRef<(e: KeyboardEvent, up: boolean) => void>(() => undefined);
  const space = useRef(false), tapped = useRef(0);
  keys.current = (e, up) => {
    const el = document.activeElement;
    if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (up) {
      if (e.code !== "Space") return;
      const tap = tapped.current && Date.now() - tapped.current < 300;
      tapped.current = 0;
      // The release still reaches the layout screen, or it believes Space is held and pans instead of clicking.
      if (space.current && state) { space.current = false; e.preventDefault(); if (spaceJoins(state.cmd, typed)) setTyped(`${typed} `); else submit(); }
      // A short tap with nothing running repeats the last command; held longer it was for panning.
      else if (tap && !state) { e.preventDefault(); if (!draw.repeat()) draw.repeatTool(); }
      return;
    }
    // Space also pans while the pointer drags, so it confirms only when let go without a drag.
    if (e.code === "Space") { if (!e.repeat) { if (state) space.current = true; else if (idle && !mod && !e.shiftKey && !e.altKey && (!el || el === document.body)) tapped.current = Date.now(); } return; }
    if (k === "F3") { stop(); draw.setSnapOn(!draw.snapOn); return; }
    if (k === "F8") { stop(); draw.setOrtho(!draw.ortho); return; }
    if (k === "F7" || k === "F9") { stop(); const at = k === "F7" ? "show" : "snap"; draw.setGrid({ ...draw.grid, [at]: !draw.grid[at] }); return; }
    if (!state) {
      if (!idle || mod || e.altKey) return;
      if (k === "Escape") draw.setSel([]);
      else if ((k === "Delete" || k === "Backspace") && draw.eraseSel()) stop();
      else if (k === "Enter" && (el === document.body || !el) && draw.repeat()) stop();
      return;
    }
    if (mod && k.toLowerCase() === "z" && !e.shiftKey) { if (typed) { stop(); setTyped(""); } else if (draw.undoPoint()) stop(); return; }
    if (mod || e.altKey) return;
    if (k === "Escape") { stop(); if (typed) setTyped(""); else draw.cancel(); }
    else if (k === "Enter") { stop(); submit(); }
    else if (k === "Backspace" || k === "Delete") { stop(); if (typed) setTyped(typed.slice(0, -1)); else draw.undoPoint(); }
    else if (k.length === 1) { stop(); setTyped((typed + k).slice(0, 40)); }
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current(e, false), up = (e: KeyboardEvent) => keys.current(e, true);
    window.addEventListener("keydown", down, true); window.addEventListener("keyup", up, true);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); };
  }, []);

  // With the select tool: drawn objects and grips are taken here, everything else goes to the layout screen.
  const press = useRef<(e: PointerEvent) => void>(() => undefined);
  const eat = useRef(false);
  press.current = (e) => {
    eat.current = false;
    space.current = false;
    tapped.current = 0;
    if (state || !idle || e.button !== 0 || panHeld() || !(e.target instanceof SVGElement)) return;
    const raw = locate(e.clientX, e.clientY);
    if (!raw) return;
    const grip = grips.find((g) => Math.hypot(g.at.x - raw.x, g.at.y - raw.y) <= 7 * mm);
    const hit = grip ? grip.ref : draw.index().pick(raw, mm, { only: (r) => e.shiftKey || r.k === "o" });
    // A click elsewhere lets go of the selection; the layout screen does its own picking.
    if (!hit) { if (!e.shiftKey && draw.sel.length) draw.setSel([]); return; }
    e.stopPropagation(); e.preventDefault();
    eat.current = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const has = draw.sel.some((r) => refKey(r) === refKey(hit));
    if (!grip && e.shiftKey) { draw.setSel(has ? draw.sel.filter((r) => refKey(r) !== refKey(hit)) : [...draw.sel, hit]); return; }
    const moving = grip ? [] : has ? draw.sel : [hit];
    if (!grip && !has) draw.setSel([hit]);
    const x = e.clientX, y = e.clientY, from = grip ? grip.at : raw;
    let to: Now | null = null;
    const move = (m: PointerEvent) => {
      if (!to && Math.hypot(m.clientX - x, m.clientY - y) < 4) return;
      to = see(m, grip ? null : raw, grip ? refKey(grip.ref) : refKey(hit));
      if (to) { setDrag({ grip, from, to: to.at }); setNow(to); }
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      setDrag(null); setNow(null);
      if (!to) return;
      if (grip) { const change = dragGrip(draw.world, grip, to.at); if (change) draw.apply(change); return; }
      const done = transform(draw.world, moving, shift(to.at.x - from.x, to.at.y - from.y), false, draw.ctx().generate);
      if (!("why" in done)) draw.apply(done);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  useEffect(() => {
    if (!host) return;
    const down = (e: PointerEvent) => press.current(e);
    // The click that follows belongs to us too, or the module underneath would be picked.
    const click = (e: MouseEvent) => { if (eat.current) { eat.current = false; e.stopPropagation(); } };
    host.addEventListener("pointerdown", down, true); host.addEventListener("click", click, true);
    return () => { host.removeEventListener("pointerdown", down, true); host.removeEventListener("click", click, true); };
  }, [host]);

  const pickAt = (raw: Pt): Ref | null => draw.index().pick(raw, mm);
  const down = useRef<{ x: number; y: number } | null>(null);
  const onUp = (e: ReactPointerEvent) => {
    const start = down.current;
    down.current = null;
    if (!state || !start || e.button !== 0) return;
    const raw = locate(e.clientX, e.clientY), dragged = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5;
    if (!raw) return;
    if (need === "point") {
      const s = see(e);
      if (s && once && !s.hit) draw.notify(`Tidak ada titik ${SNAPS.find((k) => k[0] === once)![1].toLowerCase()} di situ. Klik lebih dekat, atau Esc.`);
      else if (s) { setOnce(null); draw.send({ type: "point", at: s.at }); }
      return;
    }
    if (need !== "select" && need !== "object") return;
    if (corner) {
      // The second corner, by drag or by another click.
      if (dragged || Math.hypot(raw.x - corner.x, raw.y - corner.y) > 3 * mm) draw.send({ type: "box", refs: draw.index().box(corner, raw, mm), from: corner, to: raw });
      setCorner(null);
      return;
    }
    const hit = pickAt(raw);
    if (hit) draw.send({ type: "pick", ref: hit, at: raw });
    else if (need === "select") setCorner(raw);
  };

  const ghost = useMemo(() => {
    if (drag) {
      if (drag.grip) { const c = dragGrip(draw.world, drag.grip, drag.to); const o = c?.objects && Object.values(c.objects)[0]; return { curves: [] as Curve[], objs: o ? [o] : [], box: (c?.obstacles ?? c?.walkways)?.find((b) => String(b.id) === drag.grip!.ref.id), move: null }; }
      return { curves: [] as Curve[], objs: [], box: undefined, move: { x: drag.to.x - drag.from.x, y: drag.to.y - drag.from.y } };
    }
    if (!state || !now || need === "select") return null;
    const p = preview(state, now.at, draw.ctx());
    return { curves: p.curves, objs: [] as Obj[], box: undefined, move: null, text: p.text };
  }, [state, now, drag]);
  const moving = drag && !drag.grip ? draw.sel.flatMap((r) => curvesOf(draw.world, r)).slice(0, 600).map(curveD).join("") : "";
  const at = now?.at, kind = now?.hit?.kind, mark = 6 * mm;

  return <>
    {state && !panning && <rect x={-5e6} y={-5e6} width={1e7} height={1e7} fill="transparent" style={{ cursor: need === "point" ? "crosshair" : "default" }}
      onPointerDown={(e) => {
        if (e.button === 1 || panHeld()) return;
        e.stopPropagation();
        space.current = false;
        if (e.button !== 0) return;
        (document.activeElement as HTMLElement | null)?.blur?.();
        down.current = { x: e.clientX, y: e.clientY };
        const s = see(e);
        if (s) setNow(s);
        if (need === "select" && !corner) { const raw = locate(e.clientX, e.clientY); if (raw && !pickAt(raw)) setCorner(raw); }
      }}
      onPointerMove={(e) => {
        const s = see(e);
        if (!s) return;
        if (need === "point" && draw.tracking && s.hit && ["end", "int", "mid", "centre"].includes(s.hit.kind)) {
          const at = s.hit.at;
          if (!held.current.some((h) => Math.hypot(h.at.x - at.x, h.at.y - at.y) < 1)) held.current = [...held.current.slice(-2), hold(draw.index(), at)];
        }
        setNow(need === "point" ? s : { ...s, at: locate(e.clientX, e.clientY) ?? s.at, hit: null });
      }}
      onPointerLeave={() => setNow(null)}
      onPointerUp={onUp}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); const r = host?.getBoundingClientRect(); if (e.shiftKey && need === "point" && r) setSnapMenu({ x: e.clientX - r.left, y: e.clientY - r.top }); else submit(); }} />}
    {now?.guides && <path d={now.guides.map(([a, b]) => d([a, b])).join("")} pointerEvents="none" fill="none" stroke="var(--green)" strokeOpacity={0.7} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
    <g pointerEvents="none" fill="none" stroke="var(--green)" strokeWidth={1.5}>
      {state && at && need === "point" && <path d={`M${at.x - 4000 * mm} ${at.y}H${at.x + 4000 * mm}M${at.x} ${at.y - 4000 * mm}V${at.y + 4000 * mm}`} stroke="var(--muted)" strokeOpacity={0.45} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />}
      {ghost && ghost.curves.length > 0 && <path d={ghost.curves.map(curveD).join("")} strokeDasharray="6 3" vectorEffect="non-scaling-stroke" />}
      {ghost?.objs.map((o) => prims(o, draw.world, draw.anno).map((p, i) => (p.k === "text" ? null : <path key={i} d={p.k === "circle" ? ring(p.c, p.r) : d(p.pts, p.closed)} vectorEffect="non-scaling-stroke" />)))}
      {ghost?.box && <rect x={ghost.box.x} y={ghost.box.y} width={ghost.box.w} height={ghost.box.h} vectorEffect="non-scaling-stroke" />}
      {moving && ghost?.move && <path d={moving} transform={`translate(${ghost.move.x} ${ghost.move.y})`} strokeDasharray="6 3" vectorEffect="non-scaling-stroke" />}
      {corner && at && <rect x={Math.min(corner.x, at.x)} y={Math.min(corner.y, at.y)} width={Math.abs(at.x - corner.x)} height={Math.abs(at.y - corner.y)} fill="var(--green)" fillOpacity={0.08} strokeDasharray={at.x < corner.x ? "5 3" : undefined} vectorEffect="non-scaling-stroke" />}
      {at && kind && <g transform={`translate(${at.x} ${at.y})`} stroke="var(--green)" strokeWidth={2}>
        <path vectorEffect="non-scaling-stroke" d={kind === "end" ? `M${-mark} ${-mark}h${2 * mark}v${2 * mark}h${-2 * mark}z`
          : kind === "mid" ? `M0 ${-mark * 1.3}L${mark * 1.2} ${mark}H${-mark * 1.2}z`
          : kind === "centre" ? ring({ x: 0, y: 0 }, mark)
          : kind === "int" ? `M${-mark} ${-mark}L${mark} ${mark}M${mark} ${-mark}L${-mark} ${mark}`
          : kind === "perp" ? `M${-mark} ${-mark}V${mark}H${mark}M${-mark} 0H0V${mark}`
          : `M${-mark} ${-mark}H${mark}L${-mark} ${mark}H${mark}z`} />
      </g>}
    </g>
    {host && createPortal(
      <div className="s2-draft" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
        {now && (kind || typed || ghost?.text) && <div className="s2-dyn" style={{ left: now.x + 18, top: host && now.y > host.clientHeight - 150 ? now.y - 44 : now.y + 18, zIndex: 3 }}>
          {kind && <span>{SNAPS.find((s) => s[0] === kind)![1]}</span>}
          {typed ? <b className="is-typed">{typed}<i /></b> : ghost && "text" in ghost && ghost.text && <b>{ghost.text}</b>}
        </div>}
        {snapMenu && state && <div className="s2-draw-snapmenu" style={{ left: snapMenu.x, top: snapMenu.y }} role="menu" aria-label="Menempel sekali ke">
          {SNAPS.map(([k, t]) => <button type="button" key={k} role="menuitem" className="s2-btn" onClick={() => { setOnce(k); setSnapMenu(null); }}>{t}</button>)}
        </div>}
        {state && need === "string" ? <form className="s2-scale" onSubmit={(e) => { e.preventDefault(); draw.send({ type: "text", s: String(new FormData(e.currentTarget).get("text")) }); }}>
          <label>{prompt(state)}
            <textarea className="s2-input s2-draw-text" name="text" rows={state.cmd === "block" ? 1 : 3} autoFocus onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") draw.cancel(); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }} />
          </label>
          <div><button type="submit" className="s2-btn is-primary">Pakai</button><button type="button" className="s2-btn" onClick={draw.cancel}>Batal</button></div>
        </form> : state && <p className="s2-prompt" style={host && host.clientWidth < 600 ? { bottom: 108 } : undefined} role="status"><b>{NAMES[state.cmd]}.</b> {once ? `Sekali menempel: ${SNAPS.find((k) => k[0] === once)![1]}. ` : ""}{prompt(state)}{typed && <> <kbd>{typed}</kbd></>}</p>}
      </div>, host)}
  </>;
}
