// The second panel: another view of the same design beside the screen that is open. Optional, and off until somebody turns it on.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { outline, around } from "../pv/turned";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
import Ents from "./cad/Ents";
import { textW, type Ent } from "./cad/pen";
import { PAPERS } from "./cad/paper";
import type { CadSheet } from "./cad/set";
import { useDrawings } from "./DrawingsScreen";
import { num } from "./format";
import { fresh, inverterPick, inverterOf, pickOfRef, refsOf, setPick, stringPick, usePick, type Pick } from "./pick";
import { stringRuns } from "./stringRuns";
import { Empty } from "./ui";
import type { StudioData } from "./useStudioData";
import { useView } from "./useView";

export const VIEWS = { plan: "Denah", sld: "SLD", strings: "String", boq: "BoQ", sheet: "Lembar" } as const;
export type View = keyof typeof VIEWS;
const COLORS = ["#5eb1ff", "#7fc8a0", "#ff8a65", "#c9a7ff", "#f2b544", "#58d6c4"];
const has = (p: Pick | null, key: string, inverter: number) => !!p && (p.kind === "all" || (p.kind === "string" ? p.key === key : p.kind === "inverter" && p.index === inverter));

function PlanView({ data, picked }: { data: StudioData; picked: Pick | null }) {
  const d = data.design, runs = stringRuns(d);
  const { box, paths } = useMemo(() => {
    const a = around(d.panels), pins = d.solution?.inverterPins ?? [], x0 = Math.min(a.x, ...pins.map((p) => p.x)), y0 = Math.min(a.y, ...pins.map((p) => p.y)), x1 = Math.max(a.x + a.w, ...pins.map((p) => p.x)), y1 = Math.max(a.y + a.h, ...pins.map((p) => p.y)), pad = Math.max(x1 - x0, y1 - y0) * 0.04;
    return { box: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], paths: runs.map((s) => ({ s, d: s.at.map((i) => outline(d.panels[i])).join("") })) };
  }, [d, runs]);
  const r = Math.max(box[2], box[3]) / 60, view = useView(box[0], box[1], box[2], box[3]);
  return (
    <svg className="s2-plan" {...view.props} role="img" aria-label="Denah modul per string">
      {paths.map(({ s, d: path }) => <path key={s.key} d={path} fill={COLORS[s.inverter % COLORS.length]} fillOpacity={!picked ? 0.7 : has(picked, s.key, s.inverter) ? 1 : 0.2} stroke="#0e1311" strokeWidth={r / 14} onClick={() => setPick(stringPick(d, s.key))}><title>{`String ${s.name}`}</title></path>)}
      {d.solution?.inverterPins.map((p, i) => <g key={p.id} onClick={() => setPick(inverterPick(d, i))}><circle cx={p.x} cy={p.y} r={r} fill={inverterOf(picked) === i ? "#b8f36b" : "#0c100f"} stroke={COLORS[i % COLORS.length]} strokeWidth={r / 6} /><text x={p.x} y={p.y} dy={r * 0.38} textAnchor="middle" fontSize={r * 1.1} fontWeight={600} fill={inverterOf(picked) === i ? "#0c100f" : "#e8eee9"}>{i + 1}</text></g>)}
    </svg>
  );
}

interface Spot { ref: string; line: string; box: { x0: number; y0: number; x1: number; y1: number } }
/** Where on a sheet each string or inverter is drawn. */
export function spotsOf(ents: Ent[]): Spot[] {
  const at = new Map<string, Spot>();
  for (const e of ents) {
    if (!e.ref) continue;
    let s = at.get(e.ref);
    if (!s) at.set(e.ref, (s = { ref: e.ref, line: "", box: { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity } }));
    const pts = e.k === "line" ? e.pts : e.k === "circle" ? [{ x: e.x - e.r, y: e.y - e.r }, { x: e.x + e.r, y: e.y + e.r }] : e.k === "text" && !e.rot ? [{ x: e.x - (e.a === "e" ? 1 : e.a === "m" ? 0.5 : 0) * textW(e.t, e.h), y: e.y - e.h }, { x: e.x + (e.a === "e" ? 0 : e.a === "m" ? 0.5 : 1) * textW(e.t, e.h), y: e.y }] : [];
    for (const p of pts) { s.box.x0 = Math.min(s.box.x0, p.x); s.box.y0 = Math.min(s.box.y0, p.y); s.box.x1 = Math.max(s.box.x1, p.x); s.box.y1 = Math.max(s.box.y1, p.y); }
    if (e.k === "line") s.line += `M${e.pts.map((p) => `${p.x} ${p.y}`).join("L")}`;
  }
  return [...at.values()];
}

function SheetView({ data, sheet, picked }: { data: StudioData; sheet: CadSheet; picked: Pick | null }) {
  const { w, h } = PAPERS[sheet.paper ?? "A3"], spots = useMemo(() => spotsOf(sheet.ents), [sheet.ents]), on = refsOf(data.design, picked), body = useMemo(() => <Ents ents={sheet.ents} />, [sheet.ents]), view = useView(0, 0, w, h);
  return (
    <svg className="dw" xmlns="http://www.w3.org/2000/svg" {...view.props} role="img" aria-label={`${sheet.no}, ${sheet.title}`}>
      <rect width={w} height={h} fill="#fff" />
      {spots.map((s) => {
        const lit = on.includes(s.ref), take = () => setPick(pickOfRef(data.design, s.ref)), { x0, y0, x1, y1 } = s.box;
        // A string is a line that winds past its neighbours, so it is followed; an inverter branch is a block of its own.
        return s.ref.startsWith("str:") ? <path key={s.ref} d={s.line} fill="none" stroke={lit ? "#a6e34f" : "transparent"} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" pointerEvents="stroke" className="s2-spot" onClick={take} />
          : <rect key={s.ref} x={x0 - 1.5} y={y0 - 1.5} width={x1 - x0 + 3} height={y1 - y0 + 3} fill={lit ? "#d5f7a3" : "transparent"} pointerEvents="all" className="s2-spot" onClick={take} />;
      })}
      <g pointerEvents="none">{body}</g>
    </svg>
  );
}

function Sheets({ data, picked, only }: { data: StudioData; picked: Pick | null; only?: string }) {
  const set = useDrawings(data), list = (set?.sheets ?? []).filter((s) => !only || s.id.startsWith(only)), [id, setId] = useState<string | null>(null);
  const first = list.find((s) => s.id.startsWith("string")) ?? list[0], sheet = list.find((s) => s.id === id) ?? first, refs = refsOf(data.design, picked).join();
  // The thing picked may be on another page than the one shown.
  useEffect(() => {
    if (!refs || !sheet) return;
    const want = refs.split(","), shows = (s: CadSheet) => s.ents.some((e) => e.ref && want.includes(e.ref));
    if (!shows(sheet)) { const other = list.find(shows); if (other) setId(other.id); }
  }, [refs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!sheet) return <Empty title="Belum ada gambar" body="Gambar muncul setelah ada modul di layout." />;
  return <>{list.length > 1 && <select className="s2-input s2-dual-pick" aria-label="Pilih lembar" value={sheet.id} onChange={(e) => setId(e.target.value)}>{list.map((s) => <option key={s.id} value={s.id}>{s.no}, {s.title}</option>)}</select>}<SheetView data={data} sheet={sheet} picked={picked} /></>;
}

function StringsView({ data, picked }: { data: StudioData; picked: Pick | null }) {
  const d = data.design, body = useRef<HTMLTableSectionElement>(null), key = picked?.kind === "string" ? picked.key : null;
  const rows = useMemo(() => {
    const { cables, strings } = cableList(d), drop = new Map(cables.filter((c) => c.kind === "dc" && c.from.startsWith("String ")).map((c) => [c.from.slice(7, -4), c.dropPct]));
    return strings.map((s) => ({ s, m: s.plus.m + s.minus.m, drop: drop.get(s.name) ?? null }));
  }, [d]);
  const worst = Math.max(...rows.map((r) => r.drop ?? 0));
  useEffect(() => { if (key) body.current?.querySelector(".is-picked")?.scrollIntoView({ block: "nearest" }); }, [key]);
  if (!rows.length) return <Empty title="Belum ada string" body="String muncul setelah ada modul di layout." />;
  return (
    <table className="s2-table s2-dual-table" aria-label="String"><thead><tr><th>String</th><th>Masuk ke</th><th className="r">Modul</th><th className="r">Kabel</th><th className="r">Drop</th></tr></thead>
      <tbody ref={body}>{rows.map(({ s, m, drop }) => (
        <tr key={s.key} className={has(picked, s.key, s.inverter) ? "is-picked" : undefined} onClick={() => setPick(stringPick(d, s.key))}>
          <td><button type="button" className="s2-link">{s.name}</button></td><td>INV-{s.inverter + 1} MPPT {s.mppt}</td><td className="r">{num(s.at.length)}</td><td className="r">{num(m, 1)} m</td><td className="r">{drop === null ? "-" : `${num(drop, 2)} %`}{drop !== null && drop === worst && <small>terbesar</small>}</td>
        </tr>))}</tbody></table>
  );
}

/** Which material belongs to things that can be pointed at on the roof. */
function BoqView({ data, picked }: { data: StudioData; picked: Pick | null }) {
  const d = data.design, rows = useMemo(() => designLines(d, data.layout), [d, data.layout]);
  if (!rows.length) return <Empty title="Belum ada material" body="Material muncul setelah ada modul di layout." />;
  const whole = (id: string): Pick => ({ kind: "all", what: id, ids: d.panels.map((p) => p.id) });
  return (
    <table className="s2-table s2-dual-table" aria-label="Material"><thead><tr><th>Uraian</th><th className="r">Jumlah</th><th>Asal</th></tr></thead>
      <tbody>{rows.map((r) => {
        const linked = r.category === "PV Module", on = picked?.kind === "all" && picked.what === r.id;
        return <tr key={r.id} className={on ? "is-picked" : linked ? undefined : "is-plain"} onClick={linked ? () => setPick(whole(r.id)) : undefined}>
          <td>{linked ? <button type="button" className="s2-link">{r.description}</button> : r.description}</td><td className="r">{r.quantity === null ? "belum ada" : num(r.quantity)} {r.unit}</td><td className="is-soft">{r.from}</td></tr>;
      })}</tbody></table>
  );
}

const say = (p: Pick | null) => (!p ? "Klik string atau inverter untuk menyorotnya di semua panel. Roda mouse memperbesar." : p.kind === "string" ? `String ${p.name}, ${num(p.ids.length)} modul, INV-${p.inverter + 1}` : p.kind === "inverter" ? `INV-${p.index + 1}, ${num(p.ids.length)} modul` : p.kind === "all" ? `Semua ${num(p.ids.length)} modul` : "");

export default function Companion({ data, view, onView, onClose }: { data: StudioData; view: View; onView: (v: View) => void; onClose: () => void }) {
  const d = data.design, raw = usePick(), picked = useMemo(() => fresh(d, raw), [d, raw]);
  // Keeps the shared choice true to the design: a module becomes its string, and a string that is gone is let go.
  useEffect(() => { if (raw && JSON.stringify(raw) !== JSON.stringify(picked)) setPick(picked); }, [raw, picked]);
  let body: ReactNode;
  if (!d.modules) body = <Empty title="Belum ada modul" body="Panel ini terisi begitu ada modul di layout." />;
  else if (view === "plan") body = <PlanView data={data} picked={picked} />;
  else if (view === "sld") body = <Sheets key="sld" data={data} picked={picked} only="sld" />;
  else if (view === "strings") body = <StringsView data={data} picked={picked} />;
  else if (view === "boq") body = <BoqView data={data} picked={picked} />;
  else body = <Sheets key="all" data={data} picked={picked} />;
  return (
    <aside className="s2-dual-side" aria-label="Panel kedua">
      <header><div className="gb-tabs s2-dual-tabs" role="group" aria-label="Isi panel kedua">{(Object.keys(VIEWS) as View[]).map((v, i) => <button type="button" key={v} className={view === v ? "is-on" : undefined} aria-pressed={view === v} title={`Alt+${i + 1}`} onClick={() => onView(v)}>{VIEWS[v]}</button>)}</div>
        <button type="button" className="s2-icon" aria-label="Tutup panel kedua" onClick={onClose}><X size={16} /></button></header>
      <div className="s2-dual-body">{body}</div>
      <p className="s2-dual-say" role="status"><span>{say(picked)}</span>{picked && <button type="button" className="s2-link" onClick={() => setPick(null)}>Lepas</button>}</p>
    </aside>
  );
}
