// The layout variants of a project as tabs over the drawing, and the table that sets them side by side.
import { useEffect, useState } from "react";
import { Columns3, MoreHorizontal, Plus, Star, X } from "lucide-react";
import type { Project } from "../../api";
import type { LayoutSession } from "../../collab/session";
import type { SavedLayout } from "../../engine/layoutStore";
import { counted, designLines, type BoqRow } from "../boq";
import { evaluate, type Evaluation } from "../evaluate";
import { num } from "../format";
import { Menu, Table } from "../ui";
import { addVariant, chooseVariant, layoutOf, removeVariant, renameVariant, restoreVariant, switchVariant, variantsOf } from "./variants";
import "./roof.css";

type Step = (doc: any) => any;
export default function VariantTabs({ session, doc, project, onStep, onUndo }: { session: LayoutSession | null; doc: Record<string, any> | null; project: Project | null; onStep: (change: Step, back: Step) => void; onUndo: () => void }) {
  const all = variantsOf(doc), active = all.find((v) => v.active);
  const [note, setNote] = useState<string | null>(null), [compare, setCompare] = useState(false);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), 6000); return () => window.clearTimeout(t); }, [note]);
  if (!session || !doc) return null;
  const go = (id: string) => {
    const from = active?.id;
    if (!from || from === id) return;
    onStep((d) => switchVariant(d, id), (d) => switchVariant(d, from));
    setNote(`Pindah ke ${all.find((v) => v.id === id)?.name}. Semua layar dan gambar mengikuti.`);
  };
  const add = () => {
    const from = active?.id ?? "v0", id = Date.now();
    onStep((d) => addVariant(d, id), (d) => removeVariant(switchVariant(d, from), `v${id}`));
    setNote("Varian baru dibuat dari yang tadi terbuka. Ubah sesukanya, yang lama tetap tersimpan.");
  };
  const remove = (id: string, name: string) => {
    const entry = session.doc?.variants?.[id];
    onStep((d) => removeVariant(d, id), (d) => restoreVariant(d, id, entry));
    setNote(`${name} dihapus.`);
  };
  return (
    <div onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <div className="rv-bar" role="tablist" aria-label="Varian layout">
        {all.map((v) => (
          <button type="button" role="tab" key={v.id} aria-selected={v.active} onClick={() => go(v.id)} title={v.chosen ? "Dipilih untuk gambar" : undefined}>
            {v.chosen && <Star size={13} aria-label="Dipilih untuk gambar" />}{v.name}
          </button>
        ))}
        <button type="button" onClick={add} title="Salin layout ini menjadi varian lain"><Plus size={14} aria-hidden="true" />Varian</button>
        {all.length > 1 && <button type="button" aria-pressed={compare} onClick={() => setCompare((c) => !c)}><Columns3 size={14} aria-hidden="true" />Bandingkan</button>}
        {active && all.length > 0 && (
          <Menu label={`Pilihan ${active.name}`} button={<MoreHorizontal size={16} aria-hidden="true" />}>
            <form className="rv-rename" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("name")); void session.patch((d) => renameVariant(d, active.id, v)); }}>
              <input key={active.id + active.name} name="name" className="s2-input" aria-label="Nama varian" defaultValue={active.name} maxLength={40} /><button type="submit">Ganti nama</button>
            </form>
            <button type="button" onClick={() => { void session.patch((d) => chooseVariant(d, active.id)); setNote(`${active.name} dipilih untuk gambar.`); }}>Pakai untuk gambar</button>
            {all.filter((v) => !v.active).map((v) => <button type="button" key={v.id} onClick={() => remove(v.id, v.name)}>Hapus {v.name}</button>)}
          </Menu>
        )}
      </div>
      {note && !compare && <p className="rv-note" role="status">{note}<button type="button" className="s2-link" onClick={() => { onUndo(); setNote(null); }}>Urungkan</button></p>}
      {compare && project && <VariantCompare doc={doc} project={project} close={() => setCompare(false)} />}
    </div>
  );
}

interface Side { e: Evaluation; boq: BoqRow[] }
type Line = { label: string; values: string[]; differs: boolean };

export function compareRows(sides: Array<Side | undefined>): Line[] {
  const line = (label: string, f: (s: Side) => string | null): Line => {
    const values = sides.map((s) => (s ? f(s) ?? "belum ada" : "..."));
    return { label, values, differs: new Set(values).size > 1 };
  };
  const boq = new Map<string, string>();
  for (const s of sides) for (const r of s?.boq ?? []) boq.set(`${r.description}|${r.unit}`, r.description);
  return [
    line("Kapasitas DC", (s) => (s.e.design.dcKwp ? `${num(s.e.design.dcKwp, 2)} kWp` : null)),
    line("Modul", (s) => num(s.e.design.modules)),
    line("Energi P50 per tahun", (s) => (s.e.energy ? `${num(s.e.energy.p50Kwh / 1000, 1)} MWh` : null)),
    line("Hasil spesifik", (s) => (s.e.energy ? `${num(s.e.energy.specificYield)} kWh/kWp` : null)),
    line("Inverter", (s) => s.e.design.solution?.inverterSummaryLabel ?? null),
    ...[...boq].map(([key, label]) => line(label, (s) => { const r = s.boq.find((x) => `${x.description}|${x.unit}` === key); return r ? (r.quantity === null ? null : `${num(r.quantity)} ${r.unit}`) : "tidak ada"; })),
  ];
}

function VariantCompare({ doc, project, close }: { doc: Record<string, any>; project: Project; close: () => void }) {
  const all = variantsOf(doc), [sides, setSides] = useState<Record<string, Side | string>>({});
  const key = JSON.stringify([all.map((v) => v.id), doc.variantId]);
  useEffect(() => {
    let live = true;
    setSides({});
    void (async () => {
      for (const v of all) {
        const layout = layoutOf(doc, v.id) as SavedLayout;
        const got = await evaluate(project, layout).then((e) => ({ e, boq: counted(designLines(e.design, layout)).map((l) => ({ ...l, unitPrice: 0, auto: true })) }), (err: Error) => err.message);
        if (!live) return;
        setSides((s) => ({ ...s, [v.id]: got }));
      }
    })();
    return () => { live = false; };
  }, [key]);
  const read = all.map((v) => (typeof sides[v.id] === "object" ? (sides[v.id] as Side) : undefined)), done = Object.keys(sides).length;
  return (
    <section className="rv-compare" aria-label="Perbandingan varian" onWheel={(e) => e.stopPropagation()}>
      <div className="s2-toolbar"><b>Perbandingan varian</b><span role="status">{done < all.length ? `Menghitung ${done + 1} dari ${all.length}` : "Baris tebal berbeda antar varian"}</span>
        <button type="button" className="s2-icon" aria-label="Tutup perbandingan" onClick={close}><X size={16} /></button></div>
      <Table label="Perbandingan varian" empty="" rows={compareRows(read)} rowKey={(r, i) => `${i}${r.label}`}
        cols={[{ head: "Hasil", width: "34%", cell: (r) => (r.differs ? <b>{r.label}</b> : r.label) }, ...all.map((v, i) => ({ head: v.name, right: true, cell: (r: Line) => (r.differs ? <b>{r.values[i]}</b> : r.values[i]) }))]} />
      {all.map((v) => (typeof sides[v.id] === "string" ? <p key={v.id} className="s2-note is-error" role="alert">{v.name}: {sides[v.id] as string}</p> : null))}
      <p className="s2-note">Energi dari simulasi per jam, atau dari Hitung kalau hasilnya milik varian itu. Kapasitas dan BoQ dari modul tiap varian.</p>
    </section>
  );
}
