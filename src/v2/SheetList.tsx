// The sheets of the set, in groups. Order by dragging or by the row's menu; left out sheets stay where they were.
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Plus, Undo2 } from "lucide-react";
import type { DrawingSet, IndexRow } from "./cad/set";
import { GROUPS, NO_MAX, TITLE_MAX, defaultOffReason, groupOf, sheetSetOf, validNo } from "./cad/manage";
import { fitScale } from "./drawings";
import { ownSheetsOf, type OwnSheet } from "./cad/own";
import type { SetEdits, Write } from "./setEdits";
import type { StudioData } from "./useStudioData";

/** A new sheet starts with the roof layout on it, so there is something to move about. */
export function newSheet(data: StudioData, set: DrawingSet): { id: string; writes: Write[] } {
  const id = `own-${crypto.randomUUID()}`, seq = ownSheetsOf(data.layout).reduce((m, s) => Math.max(m, s.seq), 0) + 1;
  const area = { x: 30, y: 20, w: 260, h: 190 }, v = set.plan.view, item = `it-${crypto.randomUUID()}`;
  return { id, writes: [["ownSheets", id, { id, seq, title: "Lembar sendiri", group: "LT" } satisfies OwnSheet], ["ownItems", item, { id: item, sheet: id, z: 1, t: "view", ...area, show: "layout", scale: fitScale(v, { w: area.w - 30, h: area.h - 30 }), cx: Math.round(v.x + v.w / 2), cy: Math.round(v.y + v.h / 2) }]] };
}

export function SheetList({ data, set, edits, pick, open, comments }: { data: StudioData; set: DrawingSet; edits: SetEdits; pick: string; open: (id: string) => void; comments: ReadonlyMap<string, number> }) {
  const sheets = new Map([...set.sheets, ...set.off].map((s) => [s.id, s])), cfg = sheetSetOf(data.layout);
  const current = set.index.find((r) => r.id === pick)?.group ?? "GN";
  const [shown, setShown] = useState<Record<string, boolean>>({ GN: true }), [menu, setMenu] = useState<string | null>(null), [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  useEffect(() => { setShown((s) => ({ ...s, [current]: true })); }, [current, pick]);
  useEffect(() => {
    if (!menu) return;
    const shut = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as HTMLElement).closest(".gb-menu")) setMenu(null); };
    window.addEventListener("pointerdown", shut); window.addEventListener("keydown", shut);
    return () => { window.removeEventListener("pointerdown", shut); window.removeEventListener("keydown", shut); };
  }, [menu]);

  const ids = set.index.slice(1).map((r) => r.id);
  /** Puts `id` just before or after `to`, both of one group. */
  const move = (id: string, to: string, after: boolean) => {
    const next = ids.filter((x) => x !== id);
    next.splice(next.indexOf(to) + (after ? 1 : 0), 0, id);
    edits.change([["sheetOrder", "", next]]);
  };
  const entry = (id: string, p: { off?: boolean; no?: string; title?: string }): Write => {
    const next = { ...cfg.sheets[id], ...p };
    for (const k of Object.keys(next) as Array<keyof typeof next>) if (next[k] === undefined || next[k] === "") delete next[k];
    return ["sheetSet", id, Object.keys(next).length ? next : undefined];
  };
  const remove = (r: IndexRow) => {
    const items = Object.values<any>((data.layout as any)?.ownItems ?? {}).filter((i) => i?.sheet === r.id);
    edits.change([["ownSheets", r.id, undefined], ["sheetSet", r.id, undefined], ...items.map((i): Write => ["ownItems", i.id, undefined])]);
    open("cover");
  };
  const add = () => { const n = newSheet(data, set); edits.change(n.writes); open(n.id); };

  const row = (r: IndexRow, mates: IndexRow[]) => {
    const s = sheets.get(r.id), i = mates.indexOf(r), fixed = r.id === "cover", n = comments.get(r.id);
    const todo = s?.missing.some((m) => m.to), waits = !todo && !!s?.missing.length;
    if (renaming === r.id) return <Rename key={r.id} row={r} taken={set.index.filter((x) => x.id !== r.id).flatMap((x) => [x.no, x.def.no])} done={(v) => { setRenaming(null); if (v) edits.change([entry(r.id, { no: v.no === r.def.no ? undefined : v.no, title: v.title === r.def.title ? undefined : v.title })]); }} />;
    return (
      <li key={r.id} className={[r.id === pick && "is-on", r.off && "is-off", over === r.id && "is-over"].filter(Boolean).join(" ") || undefined}
        draggable={edits.canWrite && !fixed} onDragStart={(e) => { setDrag(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
        onDragOver={(e) => { if (drag && drag !== r.id && !fixed && mates.some((m) => m.id === drag)) { e.preventDefault(); setOver(r.id); } }}
        onDrop={(e) => { e.preventDefault(); if (drag) move(drag, r.id, mates.findIndex((m) => m.id === drag) < i); setDrag(null); setOver(null); }}>
        <button type="button" className="gb-row" aria-current={r.id === pick || undefined} title={r.off && !r.own && defaultOffReason(r.id) ? `Disembunyikan secara bawaan. Butuh: ${defaultOffReason(r.id)}` : undefined} onClick={() => open(r.id)}>
          <span><b>{r.no}</b>{todo ? <i className="gb-dot" aria-label="Ada data yang bisa dilengkapi" title="Ada data yang bisa dilengkapi" /> : waits ? <i className="gb-dot is-wait" aria-label="Menunggu data lapangan" title="Menunggu data lapangan" /> : null}</span>
          <small>{r.title}{r.off ? (defaultOffReason(r.id) && !r.own ? ", perlu datasheet" : ", disembunyikan") : ""}{n ? `, ${n} komentar` : ""}</small>
        </button>
        {edits.canWrite && <div className="gb-menu">
          <button type="button" className="s2-icon" aria-haspopup="menu" aria-expanded={menu === r.id} aria-label={`Menu lembar ${r.no}`} onClick={() => setMenu(menu === r.id ? null : r.id)}><MoreHorizontal size={15} aria-hidden="true" /></button>
          {menu === r.id && <div role="menu" onClick={() => setMenu(null)}>
            {!fixed && <button type="button" role="menuitem" disabled={i <= 0 || mates[i - 1].id === "cover"} onClick={() => move(r.id, mates[i - 1].id, false)}>Naikkan</button>}
            {!fixed && <button type="button" role="menuitem" disabled={i >= mates.length - 1} onClick={() => move(r.id, mates[i + 1].id, true)}>Turunkan</button>}
            <button type="button" role="menuitem" onClick={() => setRenaming(r.id)}>Ganti nomor dan judul</button>
            {!fixed && <button type="button" role="menuitem" onClick={() => {
              const isDefOff = !r.own && defaultOffReason(r.id) !== null;
              const nextOff = r.off ? (isDefOff ? false : undefined) : (isDefOff ? undefined : true);
              edits.change([entry(r.id, { off: nextOff })]);
            }}>{r.off ? "Tampilkan lagi" : "Sembunyikan dari set"}</button>}
            {r.own && <button type="button" role="menuitem" onClick={() => remove(r)}>Hapus lembar</button>}
          </div>}
        </div>}
      </li>
    );
  };
  const custom = cfg.order.length > 0 || Object.keys(cfg.sheets).length > 0;
  return (
    <>
      <div className="gb-head">
        <h2>{set.sheets.length} lembar</h2>
        {edits.canWrite && <button type="button" className="s2-icon" disabled={!edits.canUndo} onClick={edits.undo} aria-label="Urungkan" title="Urungkan (Ctrl+Z)"><Undo2 size={15} aria-hidden="true" /></button>}
      </div>
      <div className="gb-groups">
        {GROUPS.map(([g, label]) => {
          const mine = set.index.filter((r) => r.group === g), blocked = set.blocked.filter((b) => groupOf(b.no) === g), hidden = mine.filter((r) => r.off).length;
          if (!mine.length && !blocked.length) return null;
          return (
            <section key={g}>
              <button type="button" className="gb-group" aria-expanded={!!shown[g]} onClick={() => setShown((s) => ({ ...s, [g]: !s[g] }))}>
                {shown[g] ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}<b>{label}</b><small>{hidden ? `${mine.length - hidden} dari ${mine.length}` : mine.length}</small>
              </button>
              {shown[g] && <ul>{mine.map((r) => row(r, mine))}{blocked.map((b) => <li key={b.no} className="is-off"><div className="gb-row"><span><b>{b.no}</b></span><small>{b.title}. {b.why}</small></div></li>)}</ul>}
            </section>
          );
        })}
      </div>
      {edits.canWrite && <button type="button" className="s2-btn" onClick={add}><Plus size={14} aria-hidden="true" />Lembar sendiri</button>}
      {edits.canWrite && custom && <button type="button" className="s2-link gb-pad" onClick={() => edits.change([...Object.keys(cfg.sheets).map((id): Write => ["sheetSet", id, undefined]), ["sheetOrder", "", []]])}>Kembalikan susunan program</button>}
      {edits.failed && <p className="s2-note is-error" role="alert">Belum tersimpan. Periksa koneksi atau izin akun ini.</p>}
    </>
  );
}

function Rename({ row, taken, done }: { row: IndexRow; taken: string[]; done: (v: { no: string; title: string } | null) => void }) {
  const [no, setNo] = useState(row.no), [title, setTitle] = useState(row.title);
  const n = no.trim() || row.def.no, t = title.trim() || row.def.title;
  const wrong = n !== row.no && !validNo(n) ? "Nomor hanya huruf, angka, spasi, titik, garis miring dan tanda hubung. AB dan KOM dipakai revisi." : taken.some((x) => x.toUpperCase() === n.toUpperCase()) ? `Nomor ${n} sudah dipakai lembar lain.` : null;
  return (
    <li className="is-on">
      <form className="gb-rename" onSubmit={(e) => { e.preventDefault(); if (!wrong) done({ no: n, title: t }); }} onKeyDown={(e) => { if (e.key === "Escape") done(null); }}>
        <label className="s2-field">Nomor<input className="s2-input" autoFocus maxLength={NO_MAX} value={no} onChange={(e) => setNo(e.target.value)} /></label>
        <label className="s2-field">Judul<input className="s2-input" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        {wrong && <p className="s2-note is-error" role="alert">{wrong}</p>}
        <div className="rl-acts"><button type="submit" className="s2-btn is-primary" disabled={!!wrong}>Simpan</button><button type="button" className="s2-btn" onClick={() => done(null)}>Batal</button></div>
        {!row.own && (row.no !== row.def.no || row.title !== row.def.title) && <button type="button" className="s2-link" onClick={() => done(row.def)}>Pakai nama program: {row.def.no}</button>}
      </form>
    </li>
  );
}
