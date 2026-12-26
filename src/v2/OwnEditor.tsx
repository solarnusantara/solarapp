// Composing a sheet: place things on the paper, drag and resize them, and pan the roof inside a window.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowUpRight, Hand, Image as ImageIcon, MousePointer2, Ruler, Slash, Square, Stamp, StickyNote, Table2, Trash2, Type } from "lucide-react";
import Ents from "./cad/Ents";
import { PAPERS } from "./cad/paper";
import { GROUPS, TITLE_MAX } from "./cad/manage";
import { addPoint, arrowOf, promptOf, tableRows, type PointTool } from "./cad/placing";
import { CONTENTS, PHOTO_MAX, STAMPS, stampSize, heightOf, itemsOf, ownSheetsOf, type Content, type Item, type ViewItem } from "./cad/own";
import type { Ent, Pt } from "./cad/pen";
import type { CadSheet, DrawingSet } from "./cad/set";
import { SCALES, fitScale } from "./drawings";
import { num } from "./format";
import { readPicture } from "./KopForm";
import type { SetEdits, Write } from "./setEdits";
import type { StudioData } from "./useStudioData";
import { Section } from "./ui";

const TOOLS = [["select", "Pilih", MousePointer2], ["view", "Tampilan atap", Square], ["text", "Teks", Type], ["note", "Catatan", StickyNote], ["line", "Garis", Slash], ["arrow", "Penunjuk", ArrowUpRight], ["stamp", "Stempel", Stamp], ["dim", "Ukuran", Ruler], ["table", "Tabel", Table2], ["image", "Gambar", ImageIcon]] as const;
type Tool = (typeof TOOLS)[number][0];
type Box = { x0: number; y0: number; x1: number; y1: number };
/** A handle moves one corner or end; without one the whole item moves, or the roof inside a window. */
type Handle = "size" | "a" | "b" | "at" | null;
type Drag = { from: Pt; to: Pt; item?: Item; handle: Handle; pan?: boolean };

const r1 = (v: number) => Math.round(v * 2) / 2;
const span = (pts: Pt[]): Box => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });
export function boxOf(i: Item): Box {
  if (i.t === "view" || i.t === "image") return { x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h };
  if (i.t === "note" || i.t === "table") return { x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + heightOf(i) };
  if (i.t === "stamp") { const s = stampSize(i.text); return { x0: i.x, y0: i.y, x1: i.x + s.w, y1: i.y + s.h }; }
  if (i.t === "arrow") return span([i.a, ...(i.via ?? []), i.b]);
  if (i.t === "line") return span(i.pts);
  if (i.t === "dim") return span([i.a, i.b, i.at]);
  return { x0: i.at.x, y0: i.at.y - i.h - 0.5, x1: i.at.x + Math.max(...i.text.split("\n").map((t) => t.length), 1) * i.h * 0.8, y1: i.at.y + (i.text.split("\n").length - 1) * i.h * 1.65 + 1 };
}
export function moved(i: Item, dx: number, dy: number): Item {
  const by = <T extends Pt>(p: T): T => ({ ...p, x: r1(p.x + dx), y: r1(p.y + dy) });
  if (i.t === "line") return { ...i, pts: i.pts.map(by) };
  if (i.t === "dim") return { ...i, a: by(i.a), b: by(i.b), at: by(i.at) };
  if (i.t === "arrow") return { ...i, a: by(i.a), b: by(i.b), ...(i.via && { via: i.via.map(by) }) };
  if (i.t === "text") return { ...i, at: by(i.at) };
  return by(i);
}
function dragged(d: Drag): Item {
  const i = d.item!, dx = d.to.x - d.from.x, dy = d.to.y - d.from.y;
  if (d.pan && i.t === "view") return { ...i, cx: Math.round(i.cx - dx * i.scale), cy: Math.round(i.cy - dy * i.scale) };
  if (d.handle === "size") {
    if (i.t === "view") return { ...i, w: Math.max(30, r1(i.w + dx)), h: Math.max(20, r1(i.h + dy)) };
    if (i.t === "image") { const k = Math.max(10, i.w + dx) / i.w; return { ...i, w: r1(i.w * k), h: r1(i.h * k) }; }
    if (i.t === "note" || i.t === "table") return { ...i, w: Math.max(30, r1(i.w + dx)) };
    return i;
  }
  if (d.handle && i.t === "line") return { ...i, pts: i.pts.map((p, k) => (k === (d.handle === "a" ? 0 : i.pts.length - 1) ? d.to : p)) };
  if (d.handle && (i.t === "dim" || i.t === "arrow")) return { ...i, [d.handle]: d.to };
  return moved(i, dx, dy);
}
export default function OwnEditor({ colour, data, set, sheet: shown, edits, selected, select, inside, setInside, own }: { colour?: boolean; own: boolean; data: StudioData; set: DrawingSet; sheet: CadSheet; edits: SetEdits; selected: string | null; select: (id: string | null) => void; inside: string | null; setInside: (id: string | null) => void }) {
  // Where a client's frame takes the sheet, writing is done on the layout before it was fitted into the frame.
  const sheet = shown.unfitted ? { ...shown, ...shown.unfitted } : shown;
  const page = PAPERS[sheet.paper ?? "A3"], items = itemsOf(data.layout, sheet.id, page.w), chosen = items.find((i) => i.id === selected) ?? null;
  const [tool, setTool] = useState<Tool>("select"), [drag, setDrag] = useState<Drag | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const [pts, setPts] = useState<Pt[]>([]), [hover, setHover] = useState<Pt | null>(null), [ask, setAsk] = useState<{ tool: "text" | "arrow" | "table"; typed: string } | null>(null), [grid, setGrid] = useState<string[][] | null>(null);
  const stop = () => { setPts([]); setHover(null); setAsk(null); setGrid(null); };
  const pointing = tool === "text" || tool === "arrow" || tool === "line" || tool === "dim" || tool === "table";
  const svg = useRef<SVGSVGElement>(null), paper = useRef<DOMRect | null>(null), file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (inside && inside !== selected) setInside(null); }, [selected]);
  const save = (i: Item) => edits.change([["ownItems", i.id, { ...i, pw: page.w }]]);
  // Windows on the roof belong to sheets the drafter composes; on the others one writes and marks.
  const tools = own ? TOOLS : TOOLS.filter(([k]) => k !== "view");
  const make = <T extends Item["t"]>(t: T, more: object) => {
    const id = `it-${crypto.randomUUID()}`, item = { id, sheet: sheet.id, z: items.reduce((m, i) => Math.max(m, i.z), 0) + 1, t, ...more } as unknown as Item;
    save(item); select(id); setTool("select"); stop();
  };
  const drop = () => { if (chosen) { edits.change([["ownItems", chosen.id, undefined]]); select(null); } };

  const at = (e: { clientX: number; clientY: number }): Pt => { const b = paper.current ?? svg.current!.getBoundingClientRect(); return { x: r1(((e.clientX - b.left) / b.width) * page.w), y: r1(((e.clientY - b.top) / b.height) * page.h) }; };
  /** Ends of lines and dimensions catch on the corners of what is drawn. */
  const snap = (p: Pt): Pt => {
    let best = p, near = 1.8;
    for (const e of sheet.ents) for (const q of e.k === "line" ? e.pts : e.k === "circle" ? [e] : []) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < near) { near = d; best = { x: q.x, y: q.y }; } }
    return best;
  };
  const hit = (p: Pt): Item | null => {
    const under = items.filter((i) => { const b = boxOf(i); return p.x >= b.x0 - 1.5 && p.x <= b.x1 + 1.5 && p.y >= b.y0 - 1.5 && p.y <= b.y1 + 1.5; });
    // Windows are large and lie below; anything written on one is picked first.
    return [...under].reverse().find((i) => i.t !== "view") ?? under.at(-1) ?? null;
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button || !edits.canWrite) return;
    // Where the paper is when the drag starts holds until it ends, also when the text around it changes height.
    paper.current = svg.current!.getBoundingClientRect();
    // Read the place before anything can move the paper under the pointer; focusing must not scroll it.
    const p = tool === "line" || (tool === "dim" && pts.length < 2) || tool === "arrow" ? snap(at(e)) : at(e);
    svg.current!.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId);
    const handle = (e.target as SVGElement).dataset.handle as Handle | undefined;
    if (pointing) { e.preventDefault(); click(p); return; }
    if (tool !== "select") { setDrag({ from: p, to: p, handle: null }); return; }
    if (handle && chosen) { setDrag({ from: p, to: p, item: chosen, handle }); return; }
    const i = hit(p);
    select(i?.id ?? null);
    if (i) setDrag({ from: p, to: p, item: i, handle: null, pan: inside === i.id });
  };
  const move = (e: ReactPointerEvent) => {
    if (drag) setDrag({ ...drag, to: drag.handle === "a" || drag.handle === "b" ? snap(at(e)) : at(e) });
    else if (pts.length && !ask) setHover(tool === "line" || tool === "dim" || tool === "arrow" ? snap(at(e)) : at(e));
  };
  const up = () => {
    paper.current = null;
    if (!drag) return;
    setDrag(null);
    const { from, to } = drag, w = Math.abs(to.x - from.x), h = Math.abs(to.y - from.y), x = Math.min(from.x, to.x), y = Math.min(from.y, to.y), small = w < 3 && h < 3;
    if (drag.item) { if (from.x !== to.x || from.y !== to.y) save(dragged(drag)); return; }
    if (tool === "view") {
      const box = small ? { x: from.x, y: from.y, w: 120, h: 90 } : { x, y, w: Math.max(30, w), h: Math.max(20, h) }, v = set.plan.view;
      make("view", { ...box, show: "layout", scale: fitScale(v, { w: box.w - 24, h: box.h - 24 }), cx: Math.round(v.x + v.w / 2), cy: Math.round(v.y + v.h / 2) });
    } else if (tool === "stamp") make("stamp", { x: from.x, y: from.y, text: STAMPS[0] });
    else if (tool === "note") make("note", { x: from.x, y: from.y, w: small ? 90 : Math.max(30, w), title: "Catatan", text: "1. " });
  };
  const endLine = (closed: boolean) => { if (pts.length >= (closed ? 3 : 2)) make("line", { pts, ...(closed && { closed }) }); };
  /** Enter, Spasi and the right button end what is being clicked, as on the roof. */
  const enter = () => { if (tool === "line") endLine(false); else if (tool === "arrow" && arrowOf(pts)) setAsk({ tool: "arrow", typed: "" }); };
  const click = (p: Pt) => {
    if (ask) return;
    if (tool === "text") { setPts([p]); setAsk({ tool: "text", typed: "" }); return; }
    if (tool === "table") { if (grid) make("table", { x: p.x, y: p.y, w: 120, title: "Tabel", rows: grid }); return; }
    if (tool === "dim" && pts.length === 2) { make("dim", { mode: "aligned", a: pts[0], b: pts[1], at: p }); return; }
    setPts(addPoint(pts, p));
  };
  const typedIn = () => {
    const words = ask!.typed.trim();
    if (ask!.tool === "table") { const rows = tableRows(words); if (rows) { setGrid(rows); setAsk(null); setWrong(null); } else setWrong("Tulis kolom x baris, misalnya 3x4. Paling banyak 12 x 40."); return; }
    if (!words) { stop(); return; }
    if (ask!.tool === "text") make("text", { at: pts[0], text: words, h: 2.5 });
    else make("arrow", { ...arrowOf(pts)!, text: words });
  };
  const key = (e: React.KeyboardEvent) => {
    if (pointing) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); enter(); return; }
      if (e.key === "Backspace" && pts.length) { e.preventDefault(); setPts(pts.slice(0, -1)); return; }
      if (tool === "line" && e.key.toLowerCase() === "c") { endLine(true); return; }
      if (e.key === "Escape" && (pts.length || grid)) { stop(); return; }
    }
    if (e.key === "Escape") { if (inside) setInside(null); else if (tool !== "select") { stop(); setTool("select"); } else select(null); return; }
    if (!chosen) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); drop(); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], k = e.shiftKey ? 5 : 1;
    if (d) { e.preventDefault(); save(moved(chosen, d[0] * k, d[1] * k)); }
  };
  const picture = async (f: File) => {
    try {
      const p = await readPicture(f, 1200, PHOTO_MAX, "image/jpeg"), w = Math.min(100, (80 * p.w) / p.h);
      make("image", { x: r1(150 - w / 2), y: 80, w: r1(w), h: r1((w * p.h) / p.w), data: p.data, name: f.name.slice(0, 80) });
      setWrong(null);
    } catch (e) { setWrong((e as Error).message); }
  };

  // While something is dragged only its outline follows, and the roof inside a panned window.
  const live = drag?.item ? dragged(drag) : null, pane = drag?.pan && drag.item?.t === "view" ? items.filter((i) => i.t === "view").findIndex((i) => i.id === drag.item!.id) : -1;
  const still = pane < 0 ? sheet.ents : sheet.ents.filter((e: Ent) => e.v !== pane), sliding = pane < 0 ? [] : sheet.ents.filter((e) => e.v === pane), vb = pane < 0 ? null : (drag!.item as ViewItem);
  const focus = live ?? chosen, box = focus && boxOf(focus);
  const grip = (p: Pt, handle: Exclude<Handle, null>) => <rect key={handle} data-handle={handle} className={`gb-grip is-${handle}`} x={p.x - 1.6} y={p.y - 1.6} width={3.2} height={3.2} />;
  return (
    <>
      <div className="gb-tools" role="toolbar" aria-label="Alat lembar">
        {tools.map(([k, label, Icon]) => <button type="button" key={k} className="s2-btn" disabled={!edits.canWrite} aria-pressed={tool === k} onClick={() => { stop(); setWrong(null); if (k !== "select") select(null); if (k === "image") { setTool("select"); file.current!.click(); } else { setTool(k); setInside(null); if (k === "table") setAsk({ tool: "table", typed: "" }); } }}><Icon size={14} aria-hidden="true" />{label}</button>)}
        <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/svg+xml" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void picture(f); }} />
      </div>
      <p className="s2-note" role="status">{wrong ?? (inside ? "Tarik di dalam tampilan untuk menggeser atap. Esc untuk selesai." : tool === "select" ? "Klik untuk memilih, tarik untuk memindah. Klik dua kali tampilan atap untuk menggeser isinya." : ask ? (ask.tool === "text" ? "Tulis catatan" : ask.tool === "arrow" ? "Tulis keterangan" : "Kolom x baris, misalnya 3x4, lalu Enter") : pointing ? `${promptOf(tool as PointTool, pts.length)}. Esc batal.` : tool === "view" ? "Tarik kotak, atau klik sekali." : "Klik tempatnya di kertas.")}</p>
      {shown.unfitted && <p className="s2-note">Bingkai klien tidak tampil saat menulis. Isi lembar dipasang ke dalamnya otomatis.</p>}
      {ask && <form className="gb-ask" onSubmit={(e) => { e.preventDefault(); typedIn(); }}>
        <input className="s2-input" autoFocus maxLength={500} aria-label={ask.tool === "text" ? "Tulis catatan" : ask.tool === "arrow" ? "Tulis keterangan" : "Kolom x baris"} placeholder={ask.tool === "table" ? "3x3" : ""} value={ask.typed} onChange={(e) => setAsk({ ...ask, typed: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { stop(); setTool("select"); } }} />
        <button type="submit" className="s2-btn">Pakai</button>
      </form>}
      <div className="s2-paper gb-stage">
        <svg ref={svg} className={`dw ${tool === "select" ? (inside ? "is-pan" : "") : "is-placing"}`} viewBox={`0 0 ${page.w} ${page.h}`} tabIndex={0} aria-label={`${sheet.no}, ${sheet.title}. Panah memindahkan yang dipilih, Delete menghapus.`}
          onPointerDown={down} onContextMenu={(e) => { if (pointing) { e.preventDefault(); enter(); } }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { paper.current = null; setDrag(null); }} onKeyDown={key} onDoubleClick={(e) => { const i = hit(at(e)); if (i?.t === "view") { select(i.id); setInside(i.id); } }}>
          <rect width={page.w} height={page.h} fill="#fff" /><Ents ents={still} colour={colour} />
          {vb && <><clipPath id="gb-pane"><rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} /></clipPath><g clipPath="url(#gb-pane)"><g transform={`translate(${drag!.to.x - drag!.from.x} ${drag!.to.y - drag!.from.y})`}><Ents ents={sliding} colour={colour} /></g></g></>}
          {focus && box && <g>
            {(focus.t !== "line" && focus.t !== "dim" && focus.t !== "arrow") && <rect className={`gb-sel ${inside === focus.id ? "is-pan" : ""}`} x={box.x0} y={box.y0} width={box.x1 - box.x0} height={box.y1 - box.y0} />}
            {focus.t === "line" && <><path className="gb-sel" d={`M${focus.pts.map((p) => `${p.x} ${p.y}`).join("L")}`} />{grip(focus.pts[0], "a")}{grip(focus.pts.at(-1)!, "b")}</>}
            {focus.t === "arrow" && <><path className="gb-sel" d={`M${[focus.a, ...(focus.via ?? []), focus.b].map((p) => `${p.x} ${p.y}`).join("L")}`} />{grip(focus.a, "a")}{grip(focus.b, "b")}</>}
            {focus.t === "dim" && <><path className="gb-sel" d={`M${focus.a.x} ${focus.a.y}L${focus.at.x} ${focus.at.y}L${focus.b.x} ${focus.b.y}`} />{grip(focus.a, "a")}{grip(focus.b, "b")}{grip(focus.at, "at")}</>}
            {(focus.t === "view" || focus.t === "image" || focus.t === "note" || focus.t === "table") && inside !== focus.id && grip({ x: box.x1, y: focus.t === "note" || focus.t === "table" ? box.y0 : box.y1 }, "size")}
          </g>}
          {pts.length > 0 && <path className="gb-sel" d={`M${[...pts, ...(hover && !ask ? [hover] : [])].map((p) => `${p.x} ${p.y}`).join("L")}`} />}
          {drag && !drag.item && tool === "view" && <rect className="gb-sel" x={Math.min(drag.from.x, drag.to.x)} y={Math.min(drag.from.y, drag.to.y)} width={Math.abs(drag.to.x - drag.from.x)} height={Math.abs(drag.to.y - drag.from.y)} />}
        </svg>
      </div>
    </>
  );
}

/** The side panel: what is selected, or the sheet itself. */
export function OwnPanel({ data, set, id, edits, selected, select, inside, setInside }: { data: StudioData; set: DrawingSet; id: string; edits: SetEdits; selected: string | null; select: (id: string | null) => void; inside: string | null; setInside: (id: string | null) => void }) {
  const width = PAPERS[[...set.sheets, ...set.off].find((s) => s.id === id)?.paper ?? "A3"].w;
  const items = itemsOf(data.layout, id, width), i = items.find((x) => x.id === selected), own = ownSheetsOf(data.layout).find((s) => s.id === id);
  if (!own && !i) return null;
  const save = (p: object) => edits.change([["ownItems", i!.id, { ...i!, ...p, pw: width }]]);
  const text = (label: string, value: string, commit: (v: string) => void, area = false, max = 500) => (
    <label className="s2-field">{label}{area
      ? <textarea key={`${selected}${value}`} className="s2-input gb-area" rows={5} maxLength={max * 4} defaultValue={value} onBlur={(e) => e.target.value !== value && commit(e.target.value)} />
      : <input key={`${selected}${value}`} className="s2-input" maxLength={max} defaultValue={value} onBlur={(e) => e.target.value !== value && commit(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />}</label>
  );
  const size = (label: string, value: number, commit: (v: number) => void, min: number, max: number) => (
    <label className="s2-field">{label}<input key={`${selected}${value}`} className="s2-input" type="number" min={min} max={max} step="0.5" defaultValue={value} onBlur={(e) => { const v = Number(e.target.value); if (v >= min && v <= max && v !== value) commit(v); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
  );
  if (!i) {
    if (!own) return null;
    const rename = (title: string) => { const { title: _, ...rest } = (data.layout as any)?.sheetSet?.[id] ?? {}; edits.change([["ownSheets", id, { ...own, title: title.trim() || "Lembar sendiri" }], ["sheetSet", id, Object.keys(rest).length ? rest : undefined] as Write]); };
    return (
      <Section title="Lembar ini">
        {text("Judul", set.index.find((r) => r.id === id)?.title ?? own.title, rename, false, TITLE_MAX)}
        <label className="s2-field">Kelompok<select className="s2-select" value={own.group} onChange={(e) => edits.change([["ownSheets", id, { ...own, group: e.target.value }]])}>{GROUPS.map(([g, name]) => <option key={g} value={g}>{name}</option>)}</select></label>
        <p className="s2-note">{items.length ? "Pilih sesuatu di kertas untuk mengubahnya." : "Lembar masih kosong. Pilih alat di atas kertas."}</p>
      </Section>
    );
  }
  const names = { view: "Tampilan atap", note: "Catatan", table: "Tabel", image: "Gambar", text: "Teks", line: "Garis", dim: "Ukuran", arrow: "Penunjuk", stamp: "Stempel" };
  const cols = i.t === "table" ? Math.max(...i.rows.map((r) => r.length)) : 0;
  return (
    <Section title={names[i.t]}>
      {i.t === "view" && <>
        <label className="s2-field">Isi<select className="s2-select" value={i.show} onChange={(e) => save({ show: e.target.value as Content })}>{Object.entries(CONTENTS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="s2-field">Skala<select className="s2-select" value={i.scale} onChange={(e) => save({ scale: Number(e.target.value) })}>{[...new Set([...SCALES, i.scale])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{`1:${num(n)}`}</option>)}</select></label>
        <div className="gb-pair">{size("Lebar, mm", i.w, (w) => save({ w }), 30, 390)}{size("Tinggi, mm", i.h, (h) => save({ h }), 20, 270)}</div>
        <button type="button" className="s2-btn is-wide" aria-pressed={inside === i.id} onClick={() => setInside(inside === i.id ? null : i.id)}><Hand size={14} aria-hidden="true" />Geser isi</button>
        <button type="button" className="s2-btn is-wide" onClick={() => { const v = set.plan.view; save({ scale: fitScale(v, { w: i.w - 24, h: i.h - 24 }), cx: Math.round(v.x + v.w / 2), cy: Math.round(v.y + v.h / 2) }); }}>Paskan seluruh atap</button>
        {i.show === "draw" && !Object.keys((data.layout as any)?.drawObjects ?? {}).length && <p className="s2-note">Belum ada gambar bebas. Gambar dulu di Layout.</p>}
      </>}
      {i.t === "text" && <>{text("Tulisan", i.text, (v) => v.trim() && save({ text: v }), true)}{size("Tinggi huruf, mm", i.h, (h) => save({ h }), 1, 20)}</>}
      {i.t === "note" && <>{text("Judul", i.title, (title) => save({ title }), false, 60)}{text("Isi, satu butir per baris", i.text, (v) => save({ text: v }), true)}{size("Lebar, mm", i.w, (w) => save({ w }), 30, 390)}</>}
      {i.t === "table" && <>
        {text("Judul", i.title, (title) => save({ title }), false, 60)}
        <div className="gb-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{i.rows.flatMap((r, y) => Array.from({ length: cols }, (_, x) => <input key={`${i.id}-${y}-${x}-${r[x] ?? ""}`} className="s2-input" aria-label={`Baris ${y + 1}, kolom ${x + 1}`} maxLength={80} defaultValue={r[x] ?? ""} onBlur={(e) => { if (e.target.value !== (r[x] ?? "")) save({ rows: i.rows.map((q, k) => (k === y ? Array.from({ length: cols }, (_, c) => (c === x ? e.target.value : q[c] ?? "")) : q)) }); }} />))}</div>
        <div className="rl-acts">
          <button type="button" className="s2-btn" disabled={i.rows.length >= 30} onClick={() => save({ rows: [...i.rows, Array(cols).fill("")] })}>Tambah baris</button>
          <button type="button" className="s2-btn" disabled={cols >= 6} onClick={() => save({ rows: i.rows.map((r) => [...r, ""]) })}>Tambah kolom</button>
          <button type="button" className="s2-btn" disabled={i.rows.length <= 1} onClick={() => save({ rows: i.rows.slice(0, -1) })}>Buang baris</button>
          <button type="button" className="s2-btn" disabled={cols <= 1} onClick={() => save({ rows: i.rows.map((r) => r.slice(0, cols - 1)) })}>Buang kolom</button>
        </div>
      </>}
      {i.t === "image" && <><p className="s2-note">{i.name}</p>{size("Lebar, mm", i.w, (w) => save({ w, h: r1((i.h * w) / i.w) }), 10, 390)}<p className="s2-note">Di DXF dan DWG tempat gambar ini berupa kotak bernama. Gambarnya ada di layar dan PDF.</p></>}
      {i.t === "arrow" && text("Tulisan di pangkal panah", i.text, (v) => save({ text: v }), true)}
      {i.t === "stamp" && <>
        <label className="s2-field">Isi stempel<select className="s2-select" value={(STAMPS as readonly string[]).includes(i.text) ? i.text : ""} onChange={(e) => e.target.value && save({ text: e.target.value })}>{!(STAMPS as readonly string[]).includes(i.text) && <option value="">{i.text}</option>}{STAMPS.map((t) => <option key={t}>{t}</option>)}</select></label>
        {text("Atau tulis sendiri", i.text, (v) => v.trim() && save({ text: v.trim().toUpperCase() }), false, 40)}
      </>}
      {i.t === "dim" && <p className="s2-note">Di atas tampilan atap angkanya ukuran sebenarnya menurut skala tampilan, di luar itu ukuran di kertas.</p>}
      <button type="button" className="s2-btn is-wide" onClick={() => { edits.change([["ownItems", i.id, undefined]]); select(null); }}><Trash2 size={14} aria-hidden="true" />Hapus</button>
    </Section>
  );
}
