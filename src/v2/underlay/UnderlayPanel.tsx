// The list of underlays, the way layer lists work elsewhere: name, eye, lock, drag to order, the rest in a menu.
import { useState, type DragEvent } from "react";
import { Eye, EyeOff, GripVertical, Lock, LockOpen, MoreHorizontal, Upload } from "lucide-react";
import type { Overlay } from "../../pv/overlayModel";
import { NumberField } from "../LayoutFrame";
import { Menu } from "../ui";
import type { Geom } from "./geom";
import { TINTS } from "./UnderlayCanvas";

const ACCEPT = "image/*,application/pdf,.pdf,.dxf,.dwg";
/** A file from CAD can carry thousands of layers; the list shows this many. */
const MAX_LAYERS = 300;

export function UnderlayPanel({ list, geoms, loading, failed, active, busy, pages, onPick, onFile, onChange, onDraftChange, onSettle, onRemove, onMove, onScale, onTake, onPage, onReload, onRefs, onAlign, seeThrough, onSeeThrough }: {
  /** In drawing order: the last one lies on top. */
  list: Overlay[]; geoms: Map<string, Geom>; loading: Set<string>; failed: Set<string>;
  active: string | null;
  /** What is being done with a new file, while it is. */
  busy: string;
  pages: { page: number; pages: number } | null;
  onPick: (id: string) => void; onFile: (file: File) => void;
  /** A finished change, one step of undo. */
  onChange: (next: Overlay[]) => void;
  /** A change still being made, as a slider is dragged; `onSettle` ends it. */
  onDraftChange: (next: Overlay[]) => void; onSettle: () => void;
  onRemove: (o: Overlay) => void; onMove: (id: string) => void; onScale: (id: string) => void; onTake: (id: string) => void; onPage: (page: number) => void; onReload: (id: string) => void; onAlign: (id: string) => void;
  /** Files an underlay refers to, picked by the user. */
  onRefs: (id: string, files: File[]) => void;
  seeThrough: boolean; onSeeThrough: (on: boolean) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [turning, setTurning] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const set = (id: string, patch: Partial<Overlay>) => onChange(list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  const place = (id: string, at: number) => {
    const from = list.findIndex((o) => o.id === id);
    if (from < 0 || at < 0 || at >= list.length || at === from) return;
    const next = [...list];
    next.splice(at, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const file = (files: FileList | null) => { if (files?.[0]) onFile(files[0]); };
  const drop = (e: DragEvent) => { setOver(false); if (!e.dataTransfer.files.length) return; e.preventDefault(); file(e.dataTransfer.files); };
  const picker = (
    <label className={`s2-under-drop ${list.length ? "is-small" : ""} ${over ? "is-over" : ""}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <Upload size={list.length ? 14 : 20} aria-hidden="true" />
      <b>{list.length ? "Tambah berkas" : "Pilih berkas"}</b>
      {!list.length && <small>atau jatuhkan di sini<br />PDF, DWG, DXF, JPG, atau PNG</small>}
      <input type="file" accept={ACCEPT} className="s2-sr" onChange={(e) => { file(e.target.files); e.target.value = ""; }} />
    </label>
  );
  return (
    <div className="s2-under">
      {busy && <div className="s2-under-busy" role="status">{busy}<progress /></div>}
      {list.length > 0 && <ul className="s2-under-list">
        {[...list].reverse().map((o) => {
          const at = list.indexOf(o), g = geoms.get(o.id), on = o.id === active, off = new Set(o.off);
          return (
            <li key={o.id} className={`${on ? "is-on" : ""} ${o.visible ? "" : "is-off"}`}
              onDragOver={(e) => { if (held && held !== o.id) e.preventDefault(); }} onDrop={(e) => { if (held) { e.preventDefault(); place(held, at); setHeld(null); } }}>
              <div className="s2-under-row" draggable={renaming !== o.id} onDragStart={(e) => { e.dataTransfer.setData("text/plain", o.id); setHeld(o.id); }} onDragEnd={() => setHeld(null)}>
                <GripVertical size={14} aria-hidden="true" className="s2-under-grip" />
                <button type="button" className="s2-under-icon" aria-label={o.visible ? `Sembunyikan ${o.name}` : `Tampilkan ${o.name}`} title={o.visible ? "Sembunyikan" : "Tampilkan"} onClick={() => set(o.id, { visible: !o.visible })}>{o.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                {g?.drawn && <i className="s2-under-tint" style={{ background: TINTS[(o.tint ?? 0) % TINTS.length] }} aria-hidden="true" />}
                {renaming === o.id
                  ? <input className="s2-input" autoFocus onFocus={(e) => e.target.select()} defaultValue={o.name} aria-label="Nama" maxLength={80}
                      onBlur={(e) => { setRenaming(null); const name = e.target.value.trim(); if (name && name !== o.name) set(o.id, { name }); }}
                      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = o.name; e.currentTarget.blur(); } }} />
                  : <button type="button" className="s2-under-name" title={o.name} aria-pressed={on} onClick={() => onPick(o.id)} onDoubleClick={() => setRenaming(o.id)}>{o.name}</button>}
                <button type="button" className={`s2-under-icon ${o.locked ? "is-set" : ""}`} aria-label={o.locked ? `Buka kunci ${o.name}` : `Kunci ${o.name}`} title={o.locked ? "Buka kunci" : "Kunci"} onClick={() => set(o.id, { locked: !o.locked || undefined })}>{o.locked ? <Lock size={14} /> : <LockOpen size={14} />}</button>
                <Menu label={`Lainnya untuk ${o.name}`} button={<MoreHorizontal size={15} aria-hidden="true" />} align="right">
                  <button type="button" onClick={() => { onPick(o.id); setRenaming(o.id); }}>Ganti nama</button>
                  <button type="button" disabled={o.locked} onClick={() => onMove(o.id)}>Pindahkan</button>
                  <button type="button" disabled={o.locked} onClick={() => onAlign(o.id)}>Luruskan 2 titik</button>
                  <button type="button" disabled={o.locked} onClick={() => onScale(o.id)}>Atur skala</button>
                  <button type="button" disabled={o.locked} onClick={() => { onPick(o.id); setTurning(o.id); }}>Putar</button>
                  <button type="button" disabled={!g} title={g ? undefined : "Gambar ini tidak punya garis untuk diambil"} onClick={() => onTake(o.id)}>Ambil garis ke gambar</button>
                  <hr />
                  <button type="button" onClick={() => onReload(o.id)}>Muat ulang dari berkas</button>
                  <button type="button" disabled={at === list.length - 1} onClick={() => place(o.id, at + 1)}>Naikkan</button>
                  <button type="button" disabled={at === 0} onClick={() => place(o.id, at - 1)}>Turunkan</button>
                  <button type="button" disabled={o.locked} onClick={() => onRemove(o)}>Lepas (hapus)</button>
                </Menu>
              </div>
              {o.absent && <div className="s2-note s2-under-changed">Belum ikut: {o.absent.join(", ")}
                <label className="s2-btn is-wide">Pilih berkasnya<input type="file" accept=".dwg,.dxf" multiple className="s2-sr" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) onRefs(o.id, files); }} /></label>
              </div>}
              {o.changed && <p className="s2-note s2-under-changed">{o.changed} <button type="button" className="s2-link" onClick={() => set(o.id, { changed: undefined })}>Mengerti</button></p>}
              {loading.has(o.id) && <div className="s2-under-busy" role="status">Memuat garis<progress /></div>}
              {failed.has(o.id) && <p className="s2-note">Garisnya tidak termuat, jadi yang tampil gambarnya saja. Muat ulang halaman untuk mencoba lagi.</p>}
              {on && <div className="s2-under-more">
                <label className="s2-field">Terang {Math.round(o.opacity * 100)}%
                  <input type="range" min="0.1" max="1" step="0.05" value={o.opacity} onChange={(e) => onDraftChange(list.map((x) => (x.id === o.id ? { ...x, opacity: Number(e.target.value) } : x)))} onPointerUp={onSettle} onKeyUp={onSettle} />
                </label>
                {turning === o.id && !o.locked && <NumberField label="Putar" unit="°" digits={2} min={-360} max={360} value={o.rot ?? 0} onCommit={(v) => set(o.id, { rot: v % 360 || undefined })} />}
                {pages && pages.pages > 1 && <NumberField label={`Halaman, dari ${pages.pages}`} min={1} max={pages.pages} value={pages.page} onCommit={(v) => onPage(Math.round(v))} />}
                {g?.drawn && g.layers.length > 0 && <details className="s2-under-layers">
                  <summary>Layer ({g.layers.length - g.layers.filter((l) => off.has(l)).length} dari {g.layers.length})</summary>
                  <div>
                    <button type="button" className="s2-link" onClick={() => set(o.id, { off: undefined })}>Tampilkan semua</button>
                    <button type="button" className="s2-link" onClick={() => set(o.id, { off: [...g.layers] })}>Sembunyikan semua</button>
                  </div>
                  <ul>
                    {g.layers.map((name, i) => [name, i] as const).sort((a, b) => a[0].localeCompare(b[0], "id")).slice(0, MAX_LAYERS).map(([name, i]) => (
                      <li key={i}><button type="button" aria-pressed={!off.has(name)} className={off.has(name) ? "is-off" : ""} onClick={() => { const next = off.has(name) ? (o.off ?? []).filter((l) => l !== name) : [...(o.off ?? []), name]; set(o.id, { off: next.length ? next : undefined }); }}>
                        {off.has(name) ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}<span>{name}</span>
                      </button></li>
                    ))}
                  </ul>
                  {g.layers.length > MAX_LAYERS && <p className="s2-note">{g.layers.length - MAX_LAYERS} layer lagi tidak ditampilkan di daftar.</p>}
                </details>}
              </div>}
            </li>
          );
        })}
      </ul>}
      {picker}
      {list.length > 0 && <label className="s2-check"><input type="checkbox" checked={seeThrough} onChange={(e) => onSeeThrough(e.target.checked)} />Modul tembus pandang saat menjiplak</label>}
    </div>
  );
}
