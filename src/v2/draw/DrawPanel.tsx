// The side panel of the drawing tools: what is selected, the commands, the layers, the styles and the snaps.
import { useState, type ReactNode } from "react";
import { ChevronDown, Eye, EyeOff, Lock, LockOpen, Plus, Trash2 } from "lucide-react";
import { NumberField } from "../LayoutFrame";
import { Section } from "../ui";
import { download } from "../download";
import { editing, packBlocks, readBlocks } from "./blocks";
import { CadIcon } from "./icons";
import { SYMBOLS } from "./symbols";
import { COLORS, cssOf, layersOf, LINE_TYPES, newId, TICKS, type Layer, type LineType, type Pattern, type Style, type Tick, type Unit } from "./model";
import { Selection, WeightOptions } from "./Selection";
import { groups } from "./select";
import { SNAPS } from "./snap";
import type { Cmd } from "./tools";
import { NAMES, type Draw } from "./useDraw";

const DRAW: Array<[Cmd, string]> = [["line", "L"], ["pline", "PL"], ["rect", "REC"], ["circle", "C"], ["arc", "A"], ["text", "T"], ["leader", "LE"], ["dim", "DIM"], ["hatch", "H"], ["insert", "I"]];
const DRAW_MORE: Array<[Cmd, string]> = [["table", "TB"], ["schedule", "ATTEXT"], ["wipeout", "WIPEOUT"]];
const EDIT: Array<[Cmd, string]> = [["move", "M"], ["copy", "CO"], ["rotate", "RO"], ["mirror", "MI"], ["scale", "SC"], ["offset", "O"], ["trim", "TR"], ["extend", "EX"], ["erase", "E"]];
/** Used less often, one click away. */
const MORE: Array<[Cmd, string]> = [["align", "AL"], ["array", "AR"], ["fillet", "F"], ["chamfer", "CHA"], ["join", "J"], ["break", "BR"], ["lengthen", "LEN"], ["stretch", "S"], ["match", "MA"], ["explode", "X"], ["block", "B"], ["area", "AA"], ["zoom", "ZW"]];
const PICK: Array<[Cmd, string]> = [["lasso", "LASSO"], ["fence", "FENCE"]];
const PATTERNS: Array<[Pattern, string]> = [["miring", "Garis miring"], ["silang", "Garis silang"], ["penuh", "Blok penuh"]];

export function DrawPanel({ draw }: { draw: Draw }) {
  const { world, sel, state } = draw, layers = layersOf(world);
  const [picking, setPicking] = useState(false), [openLayer, setOpenLayer] = useState(""), [filed, setFiled] = useState("");
  const inEdit = editing(world);
  const setLayer = (l: Layer, patch: Partial<Layer>) => draw.apply({ layers: { [l.id]: { ...l, ...patch } } });
  const used = new Set(Object.values(world.drawObjects).map((o) => o.layer));
  const buttons = (list: Array<[Cmd, string]>, beside?: ReactNode) => <div className="s2-draw-grid">{list.map(([c, key]) => <button type="button" key={c} className="s2-btn" aria-pressed={state?.cmd === c} title={`${NAMES[c]}, ketik ${key}`} onClick={() => draw.run(c)}><CadIcon cmd={c} /><span>{NAMES[c]}</span><kbd>{key}</kbd></button>)}{beside}</div>;
  const more = (list: Array<[Cmd, string]>, label: string) => <details className="s2-draw-more" open={list.some(([c]) => c === state?.cmd) || undefined}><summary>{label}</summary>{buttons(list)}</details>;
  return (
    <>
      {inEdit && <div className="s2-draw-editing" role="status">
        <p>Mengubah isi simbol <b>{world.drawBlocks[inEdit.block]?.name}</b>. Semua salinannya ikut.</p>
        <div className="s2-draw-pair"><button type="button" className="s2-btn is-primary" onClick={() => draw.symbolEdit(true)}>Simpan isi</button><button type="button" className="s2-btn" onClick={() => draw.symbolEdit(false)}>Batal ubah</button></div>
      </div>}
      <Section title="Gambar">{buttons(DRAW, <label className="s2-draw-symbol">Simbol untuk disisipkan<select className="s2-select" value={draw.symbol} onChange={(e) => draw.setSymbol(e.target.value)}>
          {SYMBOLS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {Object.values(world.drawBlocks).map((b) => <option key={b.id} value={b.id}>Blok: {b.name}</option>)}
        </select></label>)}
        {more(DRAW_MORE, "Lainnya: tabel, daftar simbol, penutup")}
      </Section>
      <Section title="Ubah">{buttons(EDIT)}{more(MORE, "Lainnya: luruskan, deret, fillet, putus, dan lain-lain")}<p className="s2-note">Ketik huruf perintah di gambar, atau Ctrl+K. Enter, Spasi, atau klik kanan menyelesaikan. Esc membatalkan.</p></Section>
      <Fold title="Pilih banyak" open={PICK.some(([c]) => c === state?.cmd)}>
        {buttons(PICK)}
        <details className="s2-draw-more" onToggle={(e) => setPicking(e.currentTarget.open)}><summary>Pilih menurut jenis atau lapisan</summary>
          {picking && <div className="s2-draw-chips">{groups(world).map((g) => <button type="button" key={g.key} className="s2-btn" onClick={() => draw.setSel(g.refs)}>{g.label} ({g.refs.length.toLocaleString("id-ID")})</button>)}
            {groups(world).length === 0 && <p className="s2-note">Belum ada objek.</p>}</div>}
        </details>
      </Fold>
      <Fold title="Simbol sendiri">
        <p className="s2-note">{Object.keys(world.drawBlocks).length ? "Simbol ini tersimpan di proyek. Untuk memakainya di proyek lain, unduh berkasnya lalu masukkan di sana." : "Buat dari gambar lewat Ubah, Lainnya, Jadikan blok. Atau masukkan berkas simbol dari proyek lain."}</p>
        <div className="s2-draw-pair">
          <button type="button" className="s2-btn" disabled={!Object.keys(world.drawBlocks).length} onClick={() => download("Simbol sonus.json", packBlocks(world.drawBlocks), "application/json")}>Unduh berkas</button>
          <label className="s2-btn s2-draw-file">Masukkan berkas<input type="file" accept=".json,application/json" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const got = readBlocks(await file.text(), world.drawBlocks);
            if ("why" in got) return setFiled(got.why);
            draw.apply({ blocks: got.blocks });
            setFiled(`${got.added} simbol ditambahkan, ${got.replaced} diganti.`);
          }} /></label>
        </div>
        {filed && <p className="s2-note" role="status">{filed}</p>}
      </Fold>
      <Fold title="Lapisan">
        <ul className="s2-draw-layers">{layers.map((l) => <li key={l.id}>
          <div className="s2-draw-layer">
            <input type="radio" name="s2-layer" checked={draw.layer === l.id} onChange={() => draw.setCurrent(l.id)} aria-label={`Gambar di lapisan ${l.name}`} />
            <span className="s2-draw-dot" style={{ background: cssOf(l.color) }} />
            <input key={l.name} className="s2-input" defaultValue={l.name} aria-label="Nama lapisan" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) setLayer(l, { name: v }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            <button type="button" className="s2-icon" onClick={() => setLayer(l, { visible: !l.visible })} aria-label={l.visible ? `Sembunyikan ${l.name}` : `Tampilkan ${l.name}`}>{l.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
            <button type="button" className="s2-icon" onClick={() => setLayer(l, { locked: !l.locked })} aria-label={l.locked ? `Buka kunci ${l.name}` : `Kunci ${l.name}`}>{l.locked ? <Lock size={15} /> : <LockOpen size={15} />}</button>
            <button type="button" className="s2-icon" aria-expanded={openLayer === l.id} aria-label={`Warna dan garis ${l.name}`} onClick={() => setOpenLayer(openLayer === l.id ? "" : l.id)}><ChevronDown size={15} /></button>
          </div>
          {openLayer === l.id && <div className="s2-draw-pair">
            <select className="s2-select" value={l.color} aria-label={`Warna ${l.name}`} onChange={(e) => setLayer(l, { color: Number(e.target.value) })}>{COLORS.map(([aci, name]) => <option key={aci} value={aci}>{name}</option>)}</select>
            <select className="s2-select" value={l.line} aria-label={`Jenis garis ${l.name}`} onChange={(e) => setLayer(l, { line: e.target.value as LineType })}>{LINE_TYPES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
            <select className="s2-select" value={l.weight ?? ""} aria-label={`Tebal garis ${l.name}`} onChange={(e) => setLayer(l, { weight: Number(e.target.value) || undefined })}><WeightOptions first="Tebal biasa" /></select>
            {l.id !== "0" && !used.has(l.id) && <button type="button" className="s2-btn" onClick={() => draw.apply({ layers: { [l.id]: null } })} aria-label={`Hapus lapisan ${l.name}`}><Trash2 size={14} aria-hidden="true" />Hapus</button>}
          </div>}
        </li>)}</ul>
        <button type="button" className="s2-link" onClick={() => { const id = newId("lay"); draw.apply({ layers: { [id]: { id, name: `Lapisan ${layers.length + 1}`, color: 7, line: "solid", visible: true, locked: false } } }); draw.setCurrent(id); }}><Plus size={13} aria-hidden="true" /> Lapisan baru</button>
        <p className="s2-note">Bulatan yang terpilih adalah lapisan tempat gambar baru. Di kertas garis hitam, kecuali Pilihan cetak dibuat berwarna.</p>
      </Fold>
      <Fold title="Menempel ke titik">
        <label className="s2-field is-check"><input type="checkbox" checked={draw.snapOn} onChange={() => draw.setSnapOn(!draw.snapOn)} />Menempel otomatis (F3)</label>
        <div className="s2-draw-checks">{SNAPS.map(([k, t]) => <label key={k}><input type="checkbox" disabled={!draw.snapOn} checked={draw.snaps.has(k)} onChange={() => { const next = new Set(draw.snaps); if (!next.delete(k)) next.add(k); draw.setSnaps(next); }} />{t}</label>)}</div>
        <label className="s2-field is-check"><input type="checkbox" checked={draw.tracking} onChange={() => draw.setTracking(!draw.tracking)} />Garis pandu dari titik yang dilewati</label>
        <label className="s2-field is-check"><input type="checkbox" checked={draw.ortho} onChange={() => draw.setOrtho(!draw.ortho)} />Hanya datar dan tegak (F8)</label>
        <label className="s2-field is-check"><input type="checkbox" checked={draw.grid.show} onChange={() => draw.setGrid({ ...draw.grid, show: !draw.grid.show })} />Tampilkan kisi (F7)</label>
        <label className="s2-field is-check"><input type="checkbox" checked={draw.grid.snap} onChange={() => draw.setGrid({ ...draw.grid, snap: !draw.grid.snap })} />Menempel ke kisi (F9)</label>
        <NumberField label="Jarak kisi" unit="mm" min={10} max={100000} value={draw.grid.step} onCommit={(step) => draw.setGrid({ ...draw.grid, step })} />
        <p className="s2-note">Sekali saja: ketik ujung, tengah, pusat, int, per, atau nea saat diminta titik, atau Shift dan klik kanan.</p>
      </Fold>
      <Fold title="Pengaturan gambar baru">
        <NumberField label="Tinggi huruf di kertas" unit="mm" digits={1} min={1} max={20} value={draw.textH} onCommit={draw.setTextH} />
        <label className="s2-field">Pola arsir<select className="s2-select" value={draw.pattern} onChange={(e) => draw.setPattern(e.target.value as Pattern)}>{PATTERNS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <NumberField label="Jarak garis arsir" unit="m" digits={2} min={0.02} max={20} value={draw.spacing / 1000} onCommit={(v) => draw.setSpacing(Math.round(v * 1000))} />
      </Fold>
      <Fold title="Gaya teks dan ukuran">
        <Styles draw={draw} />
      </Fold>
      {/* Last and stuck to the bottom: what is picked shows at once and never pushes the tools away. */}
      {sel.length > 0 && <div className="s2-draw-sel"><Selection draw={draw} /></div>}
    </>
  );
}

/** A part of the panel that is used now and then: closed until asked for. */
const Fold = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => <details className="s2-group s2-draw-fold" open={open || undefined}><summary>{title}</summary><div>{children}</div></details>;

/** Named heights and number formats. Changing one changes every note or dimension that uses it. */
function Styles({ draw }: { draw: Draw }) {
  const list = Object.values(draw.world.drawStyles).sort((a, b) => a.name.localeCompare(b.name, "id"));
  const put = (s: Style) => draw.apply({ styles: { [s.id]: s } });
  const add = (kind: Style["kind"]) => {
    const id = newId("sty"), name = `${kind === "text" ? "Teks" : "Ukuran"} ${list.filter((s) => s.kind === kind).length + 1}`;
    put(kind === "text" ? { id, name, kind, h: draw.textH } : { id, name, kind, h: 2.5, dp: 0, unit: "mm", tick: "miring" });
    (kind === "text" ? draw.setTextStyle : draw.setDimStyle)(id);
  };
  const current = (kind: Style["kind"]) => {
    const own = list.filter((s) => s.kind === kind), value = kind === "text" ? draw.textStyle : draw.dimStyle;
    return own.length > 0 && <label className="s2-field">{kind === "text" ? "Catatan baru memakai" : "Ukuran baru memakai"}<select className="s2-select" value={value} onChange={(e) => (kind === "text" ? draw.setTextStyle : draw.setDimStyle)(e.target.value)}><option value="">Tanpa gaya</option>{own.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>;
  };
  return <>
    {list.length === 0 && <p className="s2-note">Belum ada gaya. Buat satu supaya tinggi huruf dan angka ukuran bisa diganti sekaligus.</p>}
    {current("text")}{current("dim")}
    {list.map((s) => <div className="s2-draw-style" key={s.id}>
      <div className="s2-draw-row">
        <input key={s.name} className="s2-input" defaultValue={s.name} aria-label="Nama gaya" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.name) put({ ...s, name: v }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <button type="button" className="s2-icon" aria-label={`Hapus gaya ${s.name}`} onClick={() => draw.apply({ styles: { [s.id]: null } })}><Trash2 size={15} /></button>
      </div>
      <NumberField label={s.kind === "text" ? "Tinggi huruf" : "Tinggi angka"} unit="mm" digits={1} min={1} max={20} value={s.h} onCommit={(h) => put({ ...s, h })} />
      {s.kind === "dim" && <div className="s2-draw-pair">
        <label className="s2-field">Satuan<select className="s2-select" value={s.unit} onChange={(e) => put({ ...s, unit: e.target.value as Unit, dp: e.target.value === "m" ? 3 : 0 })}><option value="mm">mm</option><option value="m">m</option></select></label>
        <label className="s2-field">Di belakang koma<select className="s2-select" value={s.dp} onChange={(e) => put({ ...s, dp: Number(e.target.value) })}>{[0, 1, 2, 3].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
        <label className="s2-field">Ujung garis<select className="s2-select" value={s.tick} onChange={(e) => put({ ...s, tick: e.target.value as Tick })}>{TICKS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      </div>}
    </div>)}
    <div className="s2-draw-pair">
      <button type="button" className="s2-btn" onClick={() => add("text")}><Plus size={13} aria-hidden="true" />Gaya teks</button>
      <button type="button" className="s2-btn" onClick={() => add("dim")}><Plus size={13} aria-hidden="true" />Gaya ukuran</button>
    </div>
  </>;
}
