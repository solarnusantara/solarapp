import { useMemo, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { ManualString } from "../electricalEngine";
import { around, covers, outline } from "../pv/turned";
import { unitAt } from "./electrical";
import { num } from "./format";
import { currentStrings, freeMppt, give, take } from "./stringEdit";
import { DEFAULT_FORMAT, stringName } from "./stringOpts";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

const COLORS = ["#5eb1ff", "#7fc8a0", "#ff8a65", "#c9a7ff", "#f2b544", "#58d6c4", "#e88fb4", "#a8c256"];

/** Which module is in which string, changed by clicking or dragging over modules. Saved only on request. */
export default function StringEditor({ data, at, pick, draft, setDraft }: { data: StudioData; at: number; pick: (i: number) => void; draft: ManualString[]; setDraft: (d: ManualString[] | null) => void }) {
  const d = data.design, s = d.solution!, [sel, setSel] = useState<number | null>(() => { const i = draft.findIndex((x) => x.inverter === at); return i < 0 ? null : i; });
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const svg = useRef<SVGSVGElement>(null), stroke = useRef<"give" | "take" | null>(null), live = useRef(draft);
  // A fast drag passes several modules before the next drawing; each has to build on the one before.
  live.current = draft;
  const owner = useMemo(() => new Map(draft.flatMap((x, i) => x.modules.map((id) => [id, i] as const))), [draft]);
  const box = useMemo(() => {
    const mine = d.panels.filter((p) => s.panelClusterMap.get(p.id) === at), b = around(mine.length ? mine : d.panels), pad = Math.max(b.w, b.h) * 0.06;
    return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  }, [d.panels, s, at]);
  const mine = draft.map((x, i) => ({ x, i })).filter(({ x }) => x.inverter === at), current = sel === null ? null : draft[sel] ?? null, unit = unitAt(s, at);
  const nameOf = (i: number) => {
    const x = draft[i], before = draft.slice(0, i + 1).filter((y) => y.inverter === x.inverter);
    return stringName(d.stringOpts?.naming?.format ?? DEFAULT_FORMAT, { i: x.inverter + 1, m: x.mppt, p: before.filter((y) => y.mppt === x.mppt).length, s: before.length, n: i + 1 });
  };
  const paths = useMemo(() => {
    const each = draft.map(() => ""); let loose = "";
    for (const p of d.panels) { const i = owner.get(p.id); if (i === undefined) loose += outline(p); else each[i] += outline(p); }
    return { each, loose };
  }, [draft, d.panels, owner]);
  const hit = (e: { clientX: number; clientY: number }) => {
    const m = svg.current?.getScreenCTM()?.inverse();
    if (!m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return d.panels.find((p) => covers(p, q)) ?? null;
  };
  const paint = (id: number) => { if (sel !== null) setDraft(live.current = stroke.current === "take" ? take(live.current, [id]) : give(live.current, sel, [id])); };
  const change = (p: Partial<ManualString>) => sel !== null && setDraft(draft.map((x, i) => (i === sel ? { ...x, ...p } : x)));
  const add = () => { setDraft([...draft, { inverter: at, mppt: freeMppt(draft, at, unit.mpptCount), modules: [] }]); setSel(draft.length); };
  const remove = () => { if (sel === null) return; setDraft(draft.filter((_, i) => i !== sel)); setSel(null); };
  const save = async (list: ManualString[] | null) => {
    setState({ busy: true, error: null });
    // The strings belong to these inverters, so the choice of inverter is kept with them.
    const error = await data.saveElectrical(list ? { inverterId: s.inverter.id, inverterCount: s.inverterCount, manualStrings: list.filter((x) => x.modules.length) } : { manualStrings: null });
    setState({ busy: false, error });
    if (!error) setDraft(null);
  };
  const volts = (n: number) => ({ cold: n * s.vocColdPerMod, hot: n * s.vmpHotPerMod });
  const bad = (n: number) => n > 0 && (volts(n).cold > unit.maxDcVoltageV || volts(n).hot < unit.mpptVoltageRangeV[0]);
  const mixed = [...new Set(draft.filter((x) => x.inverter === at && x.modules.length && draft.some((y) => y.inverter === at && y.mppt === x.mppt && y.modules.length && y.modules.length !== x.modules.length)).map((x) => x.mppt))].sort((a, b) => a - b);
  const loose = d.modules - owner.size, line = Math.max(box.w, box.h) / 900;
  return (
    <>
      <svg ref={svg} className="s2-plan is-editing" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label="Denah modul per string"
        onPointerDown={(e) => {
          const p = hit(e);
          if (!p || e.button !== 0) return;
          const i = owner.get(p.id);
          if (sel === null) { if (i !== undefined) { setSel(i); pick(draft[i].inverter); } return; }
          stroke.current = i === sel ? "take" : "give";
          e.currentTarget.setPointerCapture(e.pointerId);
          paint(p.id);
        }}
        onPointerMove={(e) => { if (!stroke.current) return; const p = hit(e); if (p && (stroke.current === "take" ? owner.get(p.id) === sel : owner.get(p.id) !== sel)) paint(p.id); }}
        onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }}>
        <path d={paths.loose} fill="#8a938e" fillOpacity={0.18} stroke="#f2b544" strokeWidth={line} strokeDasharray={`${line * 4} ${line * 3}`} />
        {paths.each.map((p, i) => p && <path key={i} d={p} fill={COLORS[i % COLORS.length]} fillOpacity={i === sel ? 0.95 : draft[i].inverter === at ? 0.45 : 0.12} stroke={i === sel ? "#ffffff" : "#0e1311"} strokeWidth={i === sel ? line * 1.6 : line} />)}
      </svg>
      <Section title={`String ${`INV-${at + 1}`}`} end={<button type="button" className="s2-link" onClick={add}><Plus size={13} aria-hidden="true" /> String baru</button>}>
        <div className="s2-chips" role="radiogroup" aria-label="String">
          {mine.map(({ x, i }) => <button key={i} type="button" role="radio" aria-checked={i === sel} className={`${i === sel ? "is-on" : ""} ${bad(x.modules.length) ? "is-bad" : ""}`} onClick={() => setSel(i === sel ? null : i)}><i style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />{nameOf(i)}<small>MPPT {x.mppt}, {num(x.modules.length)} modul</small></button>)}
          {!mine.length && <p className="s2-note">Belum ada string di inverter ini.</p>}
        </div>
        {current && sel !== null && <div className="s2-form-3">
          <label className="s2-field"><span>Inverter</span><select className="s2-select" value={current.inverter} onChange={(e) => { const inverter = Number(e.target.value); change({ inverter, mppt: freeMppt(draft, inverter, unitAt(s, inverter).mpptCount) }); pick(inverter); }}>{s.inverterPins.map((p, i) => <option key={p.id} value={i}>{p.label}</option>)}</select></label>
          <label className="s2-field"><span>MPPT</span><select className="s2-select" value={current.mppt} onChange={(e) => change({ mppt: Number(e.target.value) })}>{Array.from({ length: unitAt(s, current.inverter).mpptCount }, (_, k) => <option key={k} value={k + 1}>MPPT {k + 1}</option>)}</select></label>
          <button type="button" className="s2-btn" onClick={remove}><Trash2 size={14} aria-hidden="true" />Hapus string</button>
        </div>}
        {current && <label className="s2-check-line"><input type="checkbox" checked={!!current.ordered} onChange={(e) => change({ ordered: e.target.checked })} /> Urutan kabel mengikuti urutan klik saya, klik pertama ujung plus</label>}
        <p className={`s2-note ${current && bad(current.modules.length) ? "is-error" : ""}`} role="status">{current
          ? `${num(current.modules.length)} modul: Voc ${num(volts(current.modules.length).cold, 1)} V dari batas ${num(unit.maxDcVoltageV)} V, Vmp ${num(volts(current.modules.length).hot, 1)} V dari minimum ${num(unit.mpptVoltageRangeV[0])} V. Klik atau seret di denah untuk memasukkan modul, klik modul string ini untuk melepasnya.`
          : "Pilih string di daftar atau klik modulnya di denah."}</p>
        {mixed.length > 0 && <p className="s2-note is-warn">MPPT {mixed.join(", ")} berisi string yang beda panjang. Samakan jumlah modulnya, atau pindahkan salah satu ke MPPT lain, supaya bisa dihitung.</p>}
        {loose > 0 && <p className="s2-note is-warn">{num(loose)} modul belum masuk string, ditandai garis putus.</p>}
        <div className="s2-actions">
          <button type="button" className="s2-btn is-primary" disabled={state.busy || !draft.some((x) => x.modules.length)} onClick={() => void save(draft)}>{state.busy ? "Menyimpan" : "Simpan string"}</button>
          <button type="button" className="s2-btn" disabled={state.busy} onClick={() => setDraft(null)}>Batal</button>
          {s.manualStrings && <button type="button" className="s2-link" disabled={state.busy} onClick={() => void save(null)}>Kembali ke otomatis</button>}
        </div>
        {state.error && <p className="s2-note is-error" role="alert">{state.error}</p>}
      </Section>
    </>
  );
}

export const EditStrings = ({ data, start }: { data: StudioData; start: (d: ManualString[]) => void }) => (
  <button type="button" className="s2-link" disabled={!data.session?.doc} onClick={() => start(currentStrings(data.design, data.layout))}><Pencil size={13} aria-hidden="true" /> {data.design.solution?.manualStrings ? "Ubah string" : "Susun sendiri"}</button>
);
