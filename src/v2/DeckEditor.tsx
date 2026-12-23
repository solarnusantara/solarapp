// Selecting, moving, resizing and restyling elements on the proposal slides. The slides stay the real pages;
// Moveable only draws its frame over them, outside what is printed.
import { useEffect, useRef, type RefObject } from "react";
import type Moveable from "moveable";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, EyeOff, ImagePlus, Italic, RotateCcw, Trash2, Type, Undo2 } from "lucide-react";
import type { DeckEdit } from "./deckEdits";

export const elementAt = (root: HTMLElement | null, key: string | null) => (root && key ? root.querySelector<HTMLElement>(`[data-e="${CSS.escape(key)}"]`) : null);

export function Handles({ stage, sheets, selected, stamp, onPlace }: {
  stage: RefObject<HTMLDivElement | null>; sheets: RefObject<HTMLDivElement | null>; selected: string; /** Changes when the slides are drawn again. */ stamp: unknown;
  onPlace: (key: string, box: DeckEdit) => void;
}) {
  const frame = useRef<Moveable | null>(null), place = useRef(onPlace);
  place.current = onPlace;
  useEffect(() => {
    let gone = false;
    const target = elementAt(sheets.current, selected);
    if (!target || !stage.current) return;
    void import("moveable").then(({ default: M }) => {
      if (gone || !stage.current) return;
      const text = target.dataset.kind === "text", slide = target.closest<HTMLElement>(".dk")!;
      const m = frame.current = new M(stage.current, {
        target, draggable: true, resizable: true, origin: false, throttleDrag: 1, throttleResize: 1, edgeDraggable: false,
        renderDirections: text ? ["w", "e"] : ["nw", "n", "ne", "w", "e", "sw", "s", "se"],
        snappable: true, snapThreshold: 6, isDisplaySnapDigit: false,
        snapDirections: { left: true, top: true, right: true, bottom: true, center: true, middle: true },
        elementSnapDirections: { left: true, top: true, right: true, bottom: true, center: true, middle: true },
        elementGuidelines: [slide, ...slide.querySelectorAll<HTMLElement>("[data-e]")].filter((x) => x !== target),
      });
      let moved = false;
      const put = (left: number, top: number) => { target.style.left = `${left}px`; target.style.top = `${top}px`; moved = true; };
      // Only what the gesture changed is kept: a moved text keeps its automatic width and height.
      const px = (v: string) => Math.round(parseFloat(v) * 10) / 10;
      m.on("drag", (e) => put(e.left, e.top)).on("dragEnd", () => { if (moved) place.current(selected, { x: px(target.style.left), y: px(target.style.top) }); moved = false; });
      m.on("resize", (e) => { target.style.width = `${e.width}px`; if (!text) target.style.height = `${e.height}px`; put(e.drag.left, e.drag.top); })
        .on("resizeEnd", () => { if (moved) place.current(selected, { x: px(target.style.left), y: px(target.style.top), w: px(target.style.width), ...(!text && { h: px(target.style.height) }) }); moved = false; });
    });
    return () => { gone = true; frame.current?.destroy(); frame.current = null; };
  }, [selected, stage, sheets, stamp]);
  return null;
}

const hex = (rgb: string) => { const n = rgb.match(/\d+/g); return n ? `#${n.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}` : "#000000"; };
const ALIGN = [["left", AlignLeft, "Rata kiri"], ["center", AlignCenter, "Rata tengah"], ["right", AlignRight, "Rata kanan"], ["justify", AlignJustify, "Rata kiri kanan"]] as const;

export function EditBar({ target, edit, pictures, busy, canUndo, change, reset, hide, upload, add, undo, type }: {
  target: HTMLElement | null; edit: DeckEdit | undefined; pictures: Array<{ id: string; label: string }>; busy: boolean; canUndo: boolean;
  change: (e: DeckEdit) => void; reset: () => void; hide: () => void; upload: (f: File, asNew: boolean) => void; add: () => void; undo: () => void; type: () => void;
}) {
  const kind = target?.dataset.kind, css = target ? getComputedStyle(target) : null, size = css ? Math.round(parseFloat(css.fontSize) * 10) / 10 : 0;
  const tool = (label: string, Icon: typeof Bold, act: () => void, on = false, off = false) => <button type="button" className={`s2-icon ${on ? "is-on" : ""}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onClick={act}><Icon size={15} /></button>;
  const file = (label: string, asNew: boolean) => <label className="s2-btn"><ImagePlus size={14} aria-hidden="true" />{label}<input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) upload(f, asNew); }} /></label>;
  return (
    <div className="s2-deck-bar" role="toolbar" aria-label="Ubah halaman">
      {tool("Urungkan", Undo2, undo, false, !canUndo)}
      <button type="button" className="s2-btn" onClick={add}><Type size={14} aria-hidden="true" />Teks</button>{file("Gambar", true)}
      <i />
      {!target && <span>{busy ? "Mengirim gambar" : "Klik teks atau gambar di halaman. Klik dua kali untuk mengetik."}</span>}
      {css && kind === "text" && <>
        <button type="button" className="s2-btn" onClick={type}>Ubah teks</button>
        <input key={size} className="s2-input" type="number" min={6} max={200} step={1} aria-label="Ukuran huruf" defaultValue={size} onBlur={(x) => { const n = Number(x.target.value); if (n && n !== size) change({ size: n }); }} onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()} />
        {tool("Tebal", Bold, () => change({ bold: Number(css.fontWeight) < 600 }), Number(css.fontWeight) >= 600)}{tool("Miring", Italic, () => change({ italic: css.fontStyle !== "italic" }), css.fontStyle === "italic")}
        {ALIGN.map(([a, Icon, label]) => <span key={a}>{tool(label, Icon, () => change({ align: a }), css.textAlign === a || (a === "left" && css.textAlign === "start"))}</span>)}
        <input key={css.color} type="color" aria-label="Warna huruf" defaultValue={hex(css.color)} onBlur={(x) => { if (x.target.value !== hex(css.color)) change({ color: x.target.value }); }} />
      </>}
      {(kind === "pic" || kind === "box") && <>{file(busy ? "Mengirim" : "Ganti gambar", false)}
        {pictures.length > 0 && <select className="s2-select" aria-label="Pakai foto proyek" value={edit?.src ?? ""} onChange={(x) => x.target.value && change({ src: x.target.value })}><option value="">Foto proyek</option>{pictures.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}</>}
      {target && <>{edit && !edit.kind && tool("Kembalikan ke otomatis", RotateCcw, reset)}{edit?.kind ? tool("Hapus", Trash2, reset) : tool("Sembunyikan", EyeOff, hide)}</>}
    </div>
  );
}
