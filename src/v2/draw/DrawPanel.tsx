// The side panel of the drawing tools: the commands, the layers, the snaps and what is selected.
import { Eye, EyeOff, Lock, LockOpen, Plus, Trash2 } from "lucide-react";
import { NumberField } from "../LayoutFrame";
import { Section } from "../ui";
import { CadIcon } from "./icons";
import { SYMBOLS } from "./symbols";
import { COLORS, cssOf, layersOf, LINE_TYPES, newId, type Layer, type LineType, type Obj, type Pattern } from "./model";
import { SNAPS } from "./snap";
import type { Cmd } from "./tools";
import { NAMES, type Draw } from "./useDraw";

const DRAW: Array<[Cmd, string]> = [["line", "L"], ["pline", "PL"], ["rect", "REC"], ["circle", "C"], ["arc", "A"], ["text", "T"], ["leader", "LE"], ["dim", "DIM"], ["hatch", "H"], ["insert", "I"]];
const EDIT: Array<[Cmd, string]> = [["move", "M"], ["copy", "CO"], ["rotate", "RO"], ["mirror", "MI"], ["offset", "O"], ["trim", "TR"], ["extend", "EX"], ["erase", "E"]];
/** Used less often, one click away. */
const MORE: Array<[Cmd, string]> = [["array", "AR"], ["fillet", "F"], ["join", "J"], ["stretch", "S"], ["match", "MA"], ["explode", "X"], ["block", "B"], ["area", "AA"], ["zoom", "ZW"]];
const PATTERNS: Array<[Pattern, string]> = [["miring", "Garis miring"], ["silang", "Garis silang"], ["penuh", "Blok penuh"]];

export function DrawPanel({ draw }: { draw: Draw }) {
  const { world, sel, state } = draw, layers = layersOf(world);
  const setLayer = (l: Layer, patch: Partial<Layer>) => draw.apply({ layers: { [l.id]: { ...l, ...patch } } });
  const used = new Set(Object.values(world.drawObjects).map((o) => o.layer));
  const one = sel.length === 1 ? sel[0] : null, o = one?.k === "o" ? world.drawObjects[one.id] : null;
  const objs = sel.filter((r) => r.k === "o").map((r) => world.drawObjects[r.id]).filter(Boolean);
  const change = (patch: Record<string, unknown>) => draw.apply({ objects: Object.fromEntries(objs.map((x) => [x.id, { ...x, ...patch } as Obj])) });
  const buttons = (list: Array<[Cmd, string]>) => <div className="s2-draw-grid">{list.map(([c, key]) => <button type="button" key={c} className="s2-btn" aria-pressed={state?.cmd === c} title={`${NAMES[c]}, ketik ${key}`} onClick={() => draw.run(c)}><CadIcon cmd={c} /><span>{NAMES[c]}</span><kbd>{key}</kbd></button>)}</div>;
  return (
    <>
      <Section title="Gambar">{buttons(DRAW)}</Section>
      <Section title="Ubah">{buttons(EDIT)}<details className="s2-draw-more" open={MORE.some(([c]) => c === state?.cmd) || undefined}><summary>Lainnya</summary>{buttons(MORE)}</details><p className="s2-note">Ctrl+K untuk mengetik perintah. Enter, Spasi, atau klik kanan menyelesaikan. Esc membatalkan.</p></Section>
      {sel.length > 0 && <Section title={`Terpilih: ${sel.length}`}>
        {one && <p className="s2-note">{draw.measure(one)}</p>}
        {objs.length > 0 && <label className="s2-field">Lapisan
          <select className="s2-select" value={objs.every((x) => x.layer === objs[0].layer) ? objs[0].layer : ""} onChange={(e) => change({ layer: e.target.value })}>
            <option value="" disabled>Beberapa lapisan</option>
            {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>}
        {(o?.t === "text" || o?.t === "leader") && <>
          <label className="s2-field">Tulisan<textarea key={o.id + o.text} className="s2-input s2-draw-text" rows={3} defaultValue={o.text} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== o.text) change({ text: v }); }} /></label>
          <NumberField label="Tinggi huruf di kertas" unit="mm" digits={1} min={1} max={20} value={o.h} onCommit={(h) => change({ h })} />
        </>}
        {o?.t === "circle" && <NumberField label="Jari-jari" unit="m" digits={3} min={0.001} value={o.r / 1000} onCommit={(v) => change({ r: Math.round(v * 1000) })} />}
        {o?.t === "hatch" && <>
          <label className="s2-field">Pola<select className="s2-select" value={o.pattern} onChange={(e) => change({ pattern: e.target.value })}>{PATTERNS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <NumberField label="Jarak garis" unit="m" digits={2} min={0.02} max={20} value={o.spacing / 1000} onCommit={(v) => change({ spacing: Math.round(v * 1000) })} />
        </>}
        <button type="button" className="s2-btn is-wide" onClick={draw.eraseSel}><Trash2 size={14} aria-hidden="true" />Hapus</button>
      </Section>}
      <Section title="Lapisan">
        <ul className="s2-draw-layers">{layers.map((l) => <li key={l.id}>
          <input type="radio" name="s2-layer" checked={draw.layer === l.id} onChange={() => draw.setCurrent(l.id)} aria-label={`Gambar di lapisan ${l.name}`} />
          <input key={l.name} className="s2-input" defaultValue={l.name} aria-label="Nama lapisan" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) setLayer(l, { name: v }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          <button type="button" className="s2-icon" onClick={() => setLayer(l, { visible: !l.visible })} aria-label={l.visible ? `Sembunyikan ${l.name}` : `Tampilkan ${l.name}`}>{l.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
          <button type="button" className="s2-icon" onClick={() => setLayer(l, { locked: !l.locked })} aria-label={l.locked ? `Buka kunci ${l.name}` : `Kunci ${l.name}`}>{l.locked ? <Lock size={15} /> : <LockOpen size={15} />}</button>
          <span className="s2-draw-dot" style={{ background: cssOf(l.color) }} />
          <select className="s2-select" value={l.color} aria-label={`Warna ${l.name}`} onChange={(e) => setLayer(l, { color: Number(e.target.value) })}>{COLORS.map(([aci, name]) => <option key={aci} value={aci}>{name}</option>)}</select>
          <select className="s2-select" value={l.line} aria-label={`Jenis garis ${l.name}`} onChange={(e) => setLayer(l, { line: e.target.value as LineType })}>{LINE_TYPES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          {l.id !== "0" && !used.has(l.id) && <button type="button" className="s2-icon" onClick={() => draw.apply({ layers: { [l.id]: null } })} aria-label={`Hapus lapisan ${l.name}`}><Trash2 size={15} /></button>}
        </li>)}</ul>
        <button type="button" className="s2-link" onClick={() => { const id = newId("lay"); draw.apply({ layers: { [id]: { id, name: `Lapisan ${layers.length + 1}`, color: 7, line: "solid", visible: true, locked: false } } }); draw.setCurrent(id); }}><Plus size={13} aria-hidden="true" /> Lapisan baru</button>
        <p className="s2-note">Titik bulat menandai lapisan tempat gambar baru. Di kertas semua garis hitam, jenis garisnya tetap.</p>
      </Section>
      <Section title="Menempel ke titik">
        <label className="s2-field is-check"><input type="checkbox" checked={draw.snapOn} onChange={() => draw.setSnapOn(!draw.snapOn)} />Menempel otomatis (F3)</label>
        <div className="s2-draw-checks">{SNAPS.map(([k, t]) => <label key={k}><input type="checkbox" disabled={!draw.snapOn} checked={draw.snaps.has(k)} onChange={() => { const next = new Set(draw.snaps); if (!next.delete(k)) next.add(k); draw.setSnaps(next); }} />{t}</label>)}</div>
        <label className="s2-field is-check"><input type="checkbox" checked={draw.ortho} onChange={() => draw.setOrtho(!draw.ortho)} />Hanya datar dan tegak (F8)</label>
      </Section>
      <Section title="Pengaturan gambar baru">
        <NumberField label="Tinggi huruf di kertas" unit="mm" digits={1} min={1} max={20} value={draw.textH} onCommit={draw.setTextH} />
        <label className="s2-field">Pola arsir<select className="s2-select" value={draw.pattern} onChange={(e) => draw.setPattern(e.target.value as Pattern)}>{PATTERNS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <NumberField label="Jarak garis arsir" unit="m" digits={2} min={0.02} max={20} value={draw.spacing / 1000} onCommit={(v) => draw.setSpacing(Math.round(v * 1000))} />
        <label className="s2-field">Simbol untuk disisipkan<select className="s2-select" value={draw.symbol} onChange={(e) => draw.setSymbol(e.target.value)}>
          {SYMBOLS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {Object.values(world.drawBlocks).map((b) => <option key={b.id} value={b.id}>Blok: {b.name}</option>)}
        </select></label>
      </Section>
    </>
  );
}
