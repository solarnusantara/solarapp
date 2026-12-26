// What can be changed about what is selected, the way the properties panel of common design tools does it.
import { useState } from "react";
import { BringToFront, Pencil, Plus, SendToBack, Trash2, X } from "lucide-react";
import { NumberField } from "../LayoutFrame";
import { Section } from "../ui";
import { curved } from "./arcs";
import { dimLook, tableRows, textHeight } from "./looks";
import { editing } from "./blocks";
import { COLORS, layersOf, LINE_TYPES, TICKS, WEIGHTS, type Obj, type Style } from "./model";
import { groups, similar } from "./select";
import type { Draw } from "./useDraw";

const PATTERNS = [["miring", "Garis miring"], ["silang", "Garis silang"], ["penuh", "Blok penuh"]];
const one = <T,>(list: T[]): T | undefined => (list.every((x) => x === list[0]) ? list[0] : undefined);
export const WeightOptions = ({ first }: { first: string }) => <><option value="">{first}</option>{WEIGHTS.map((w) => <option key={w} value={w}>{String(w).replace(".", ",")} mm</option>)}</>;

export function Selection({ draw }: { draw: Draw }) {
  const { world, sel } = draw, layers = layersOf(world);
  const objs = sel.flatMap((r) => (r.k === "o" && world.drawObjects[r.id] ? [world.drawObjects[r.id]] : []));
  const single = sel.length === 1, o = single ? objs[0] : undefined;
  const all = <T extends Obj["t"]>(...types: T[]) => (objs.length === sel.length && objs.every((x) => (types as string[]).includes(x.t)) ? (objs as Array<Extract<Obj, { t: T }>>) : null);
  const change = (patch: Record<string, unknown>, list: Obj[] = objs) => draw.apply({ objects: Object.fromEntries(list.map((x) => [x.id, { ...x, ...patch } as Obj])) });
  const writing = all("text", "leader"), dims = all("dim"), inserts = all("insert");
  const boxes = sel.every((r) => r.k === "b") ? world.obstacles.filter((b) => sel.some((r) => r.id === String(b.id))) : [];
  const styles = (kind: Style["kind"]) => Object.values(world.drawStyles).filter((s) => s.kind === kind);
  const kinds = sel.length > 1 ? groups(world, sel).filter((g) => g.refs.length < sel.length) : [];
  const z = Object.values(world.drawObjects).map((x) => x.z ?? 0);
  return (
    <Section title={`Terpilih: ${sel.length.toLocaleString("id-ID")}`}>
      {single && <p className="s2-note">{draw.measure(sel[0])}</p>}
      {kinds.length > 0 && <div className="s2-draw-chips" role="group" aria-label="Sisakan satu jenis saja">{kinds.map((g) => <button type="button" key={g.key} className="s2-btn" onClick={() => draw.setSel(g.refs)}>Hanya {g.label.toLowerCase()} ({g.refs.length.toLocaleString("id-ID")})</button>)}</div>}
      <button type="button" className="s2-btn is-wide" onClick={() => draw.setSel(similar(world, sel))}>Pilih semua yang serupa</button>

      {boxes.length > 0 && <Height key={boxes.map((b) => `${b.id}:${b.heightM}`).join()} values={boxes.map((b) => b.heightM)} onCommit={(heightM) => draw.apply({ obstacles: world.obstacles.map((b) => (boxes.includes(b) ? { ...b, heightM } : b)) })} />}

      {objs.length > 0 && <>
        <label className="s2-field">Lapisan
          <select className="s2-select" value={one(objs.map((x) => x.layer)) ?? "?"} onChange={(e) => change({ layer: e.target.value })}>
            <option value="?" disabled>Beberapa lapisan</option>
            {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="s2-field">Warna<select className="s2-select" value={one(objs.map((x) => String(x.color ?? ""))) ?? "?"} onChange={(e) => change({ color: Number(e.target.value) || undefined })}>
          <option value="?" disabled>Beberapa</option><option value="">Ikut lapisan</option>{COLORS.map(([aci, name]) => <option key={aci} value={aci}>{name}</option>)}
        </select></label>
        <div className="s2-draw-pair">
          <label className="s2-field">Jenis garis<select className="s2-select" value={one(objs.map((x) => x.line ?? "")) ?? "?"} onChange={(e) => change({ line: e.target.value || undefined })}>
            <option value="?" disabled>Beberapa</option><option value="">Ikut lapisan</option>{LINE_TYPES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select></label>
          <label className="s2-field">Tebal garis<select className="s2-select" value={one(objs.map((x) => String(x.weight ?? ""))) ?? "?"} onChange={(e) => change({ weight: Number(e.target.value) || undefined })}>
            <option value="?" disabled>Beberapa</option><WeightOptions first="Ikut lapisan" />
          </select></label>
        </div>
        <div className="s2-draw-pair">
          <button type="button" className="s2-btn" onClick={() => change({ z: Math.max(0, ...z) + 1 })}><BringToFront size={14} aria-hidden="true" />Paling depan</button>
          <button type="button" className="s2-btn" onClick={() => change({ z: Math.min(0, ...z) - 1 })}><SendToBack size={14} aria-hidden="true" />Paling belakang</button>
        </div>
      </>}

      {(o?.t === "text" || o?.t === "leader") && <label className="s2-field">Tulisan<textarea key={o.id + o.text} className="s2-input s2-draw-text" rows={3} defaultValue={o.text} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== o.text) change({ text: v }); }} /></label>}
      {writing && <>
        {styles("text").length > 0 && <label className="s2-field">Gaya teks<select className="s2-select" value={one(writing.map((x) => x.style ?? "")) ?? "?"} onChange={(e) => change({ style: e.target.value || undefined })}>
          <option value="?" disabled>Beberapa</option><option value="">Tanpa gaya</option>{styles("text").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
        {writing[0].t === "text" && writing[0].rh && !writing[0].style
          ? <NumberField label="Tinggi huruf di atap" unit="mm" digits={0} min={1} max={100000} value={writing[0].rh} onCommit={(rh) => change({ rh, style: undefined })} />
          : <NumberField label="Tinggi huruf di kertas" unit="mm" digits={1} min={1} max={20} value={textHeight(writing[0], world, draw.anno)} onCommit={(h) => change({ h, rh: undefined, style: undefined })} />}
      </>}

      {dims && <>
        {styles("dim").length > 0 && <label className="s2-field">Gaya ukuran<select className="s2-select" value={one(dims.map((x) => x.style ?? "")) ?? "?"} onChange={(e) => change({ style: e.target.value || undefined, h: undefined, dp: undefined, unit: undefined, tick: undefined })}>
          <option value="?" disabled>Beberapa</option><option value="">Tanpa gaya</option>{styles("dim").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
        <div className="s2-draw-pair">
          <label className="s2-field">Satuan<select className="s2-select" value={dimLook(dims[0], world).unit} onChange={(e) => change({ unit: e.target.value, dp: undefined })}><option value="mm">mm</option><option value="m">m</option></select></label>
          <label className="s2-field">Angka di belakang koma<select className="s2-select" value={dimLook(dims[0], world).dp ?? 0} onChange={(e) => change({ dp: Number(e.target.value) })}>{[0, 1, 2, 3].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
        </div>
        <label className="s2-field">Ujung garis ukuran<select className="s2-select" value={dimLook(dims[0], world).tick} onChange={(e) => change({ tick: e.target.value })}>{TICKS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <NumberField label="Tinggi angka di kertas" unit="mm" digits={1} min={1} max={20} value={dimLook(dims[0], world).h} onCommit={(h) => change({ h })} />
        {dims.some((x) => x.textAt) && <button type="button" className="s2-link" onClick={() => change({ textAt: undefined })}>Kembalikan angka ke tengah garis</button>}
        <p className="s2-note">Seret kotak di garis ukuran untuk menggeser garisnya, kotak di angka untuk menggeser angkanya.</p>
      </>}

      {o?.t === "line" && <>
        <NumberField label="Lebar garis sebenarnya" unit="mm" digits={0} min={0} max={5000} value={o.width ?? 0} onCommit={(w) => change({ width: w || undefined })} />
        {curved(o.bulge) && <p className="s2-note">Seret kotak di tengah busur untuk mengubah lengkungnya.</p>}
      </>}
      {o?.t === "circle" && <NumberField label="Jari-jari" unit="m" digits={3} min={0.001} value={o.r / 1000} onCommit={(v) => change({ r: Math.round(v * 1000) })} />}
      {o?.t === "hatch" && <>
        <label className="s2-field">Pola<select className="s2-select" value={o.pattern} onChange={(e) => change({ pattern: e.target.value })}>{PATTERNS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <NumberField label="Jarak garis" unit="m" digits={2} min={0.02} max={20} value={o.spacing / 1000} onCommit={(v) => change({ spacing: Math.round(v * 1000) })} />
      </>}
      {o?.t === "table" && <TableCells draw={draw} table={o} />}
      {o?.t === "insert" && world.drawBlocks[o.block] && !editing(world) && <button type="button" className="s2-btn is-wide" onClick={() => draw.symbolEdit(null)}><Pencil size={14} aria-hidden="true" />Ubah isi simbol</button>}
      {inserts && <Tags draw={draw} inserts={inserts} />}
      <button type="button" className="s2-btn is-wide" onClick={draw.eraseSel}><Trash2 size={14} aria-hidden="true" />Hapus</button>
    </Section>
  );
}

/** One height for every chosen obstacle; empty while they differ. */
function Height({ values, onCommit }: { values: Array<number | undefined>; onCommit: (v: number | undefined) => void }) {
  const same = one(values), [text, setText] = useState(same === undefined ? "" : String(same).replace(".", ",")), [bad, setBad] = useState(false);
  const commit = () => {
    const t = text.trim(), v = Number(t.replace(",", "."));
    if (!t) { if (same !== undefined) onCommit(undefined); return; }
    if (!(v > 0 && v <= 100)) { setBad(true); return; }
    if (v !== same) onCommit(v);
  };
  return <label className="s2-field">Tinggi {values.length > 1 ? `${values.length.toLocaleString("id-ID")} penghalang` : "penghalang"} (m)
    <input className="s2-input" inputMode="decimal" value={text} placeholder={new Set(values).size > 1 ? "Tingginya berbeda-beda" : "Belum diisi, dari survei"} aria-invalid={bad} onChange={(e) => { setText(e.target.value); setBad(false); }} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
    {bad && <span className="s2-note" role="alert">Isi angka di atas 0 sampai 100 m.</span>}
  </label>;
}

function TableCells({ draw, table }: { draw: Draw; table: Extract<Obj, { t: "table" }> }) {
  const rows = tableRows(table, draw.world), cols = Math.max(1, ...rows.map((r) => r.length));
  const put = (next: string[][]) => draw.apply({ objects: { [table.id]: { ...table, rows: next } } });
  if (table.auto) return <><p className="s2-note">Tabel ini dihitung dari isian simbol di gambar dan ikut berubah sendiri.</p>
    <button type="button" className="s2-link" onClick={() => draw.apply({ objects: { [table.id]: { ...table, rows, auto: undefined } } })}>Jadikan tabel biasa untuk diketik</button></>;
  return <>
    <div className="s2-draw-cells" style={{ gridTemplateColumns: `repeat(${cols}, minmax(72px, 1fr))` }}>
      {rows.flatMap((r, j) => Array.from({ length: cols }, (_, i) => <input key={`${j}:${i}:${r[i] ?? ""}`} className="s2-input" defaultValue={r[i] ?? ""} aria-label={`Baris ${j + 1}, kolom ${i + 1}`}
        onBlur={(e) => { const v = e.target.value; if (v !== (r[i] ?? "")) put(rows.map((x, b) => (b === j ? Array.from({ length: cols }, (_, a) => (a === i ? v : x[a] ?? "")) : x))); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />))}
    </div>
    <div className="s2-draw-pair">
      <button type="button" className="s2-btn" onClick={() => put([...rows, Array.from({ length: cols }, () => "")])}><Plus size={13} aria-hidden="true" />Baris</button>
      <button type="button" className="s2-btn" onClick={() => put(rows.map((r) => [...Array.from({ length: cols }, (_, i) => r[i] ?? ""), ""]))}><Plus size={13} aria-hidden="true" />Kolom</button>
      <button type="button" className="s2-btn" disabled={rows.length < 2} onClick={() => put(rows.slice(0, -1))}><X size={13} aria-hidden="true" />Hapus baris</button>
      <button type="button" className="s2-btn" disabled={cols < 2} onClick={() => put(rows.map((r) => r.slice(0, cols - 1)))}><X size={13} aria-hidden="true" />Hapus kolom</button>
    </div>
    <NumberField label="Tinggi huruf di kertas" unit="mm" digits={1} min={1} max={20} value={table.h} onCommit={(h) => draw.apply({ objects: { [table.id]: { ...table, h } } })} />
  </>;
}

/** Named values on symbols, the block attributes of CAD: written under the symbol and counted in the list. */
function Tags({ draw, inserts }: { draw: Draw; inserts: Array<Extract<Obj, { t: "insert" }>> }) {
  const [name, setName] = useState("");
  const tags = [...new Set(inserts.flatMap((x) => Object.keys(x.attrs ?? {})))];
  const set = (by: (attrs: Record<string, string>) => Record<string, string>) => draw.apply({ objects: Object.fromEntries(inserts.map((x) => { const attrs = by(x.attrs ?? {}); return [x.id, { ...x, attrs: Object.keys(attrs).length ? attrs : undefined }]; })) });
  const add = () => { const t = name.trim().toUpperCase().slice(0, 24); if (t) { set((a) => ({ ...a, [t]: a[t] ?? "" })); setName(""); } };
  return <>
    {tags.map((t) => { const v = one(inserts.map((x) => x.attrs?.[t] ?? "")); return <label className="s2-field" key={t}>{t}
      <span className="s2-draw-row">
        <input key={`${t}:${v ?? "?"}:${inserts.length}`} className="s2-input" defaultValue={v ?? ""} placeholder={v === undefined ? "Berbeda-beda" : "Isi nilainya"} onBlur={(e) => { const next = e.target.value.trim(); if (next !== (v ?? "")) set((a) => ({ ...a, [t]: next })); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <button type="button" className="s2-icon" aria-label={`Hapus isian ${t}`} onClick={() => set(({ [t]: _, ...rest }) => rest)}><Trash2 size={14} /></button>
      </span>
    </label>; })}
    <form className="s2-draw-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <input className="s2-input" value={name} placeholder="Nama isian, misalnya TAG" aria-label="Nama isian baru" onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="s2-btn" disabled={!name.trim()}><Plus size={13} aria-hidden="true" />Isian</button>
    </form>
    {tags.length > 0 && <button type="button" className="s2-btn is-wide" onClick={() => draw.run("schedule")}>Buat tabel daftar simbol</button>}
  </>;
}
