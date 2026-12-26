import { GapList } from "./SiteDataScreen";
import { around, outline } from "../pv/turned";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Download, TriangleAlert } from "lucide-react";
import { ProtectionPanel, StringingPanel, WireSchedulePanel } from "../engine/EngineElectrical";
import { CABLE_AIR_C } from "../electricalEngine";
import { AUTHENTIC_INVERTERS } from "../pvDatabase";
import type { ManualString } from "../electricalEngine";
import CatalogPicker from "./CatalogPicker";
import StringEditor, { EditStrings } from "./StringEditor";
import { cableCounts, checkCounts, checksOf, countsText } from "./badges";
import { verdictLevel, type Level } from "./warnings";
import { batteryFeeder, inverterRows, peSizeMm2, protection, type Check, type InverterRow, type ProtectionRow } from "./electrical";
import { cableList, scheduleCsv, trayLegs } from "./cad/cables";
import { IEC_DC_CABLES } from "../electricalEngine";
import { DC_EXTRA_M } from "./stringRuns";
import { num } from "./format";
import { CableSize, PAPER_CSS, SheetSvg, saveDxf, useDrawings } from "./DrawingsScreen";
import type { ModuleId } from "./steps";
import GridLink from "./GridLink";
import { Empty, Fold, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import StringRoutePanel, { StringPaths } from "./StringRoutePanel";
import "./electrical.css";
import TagLabels from "./TagLabels";
import MlpePanel from "./MlpePanel";
import RacewayRows from "./RacewayRows";
import MicroScreen from "./MicroScreen";
import JoinPanel from "./JoinPanel";
import OptimiserLimits from "./OptimiserLimits";
import MoreInverters from "./MoreInverters";
import LightningPanel from "./LightningPanel";
import { lightning } from "./lightning";
import InverterSpacing from "./InverterSpacing";
import { inverterOf, inverterPick, setPick, usePick } from "./pick";

interface Props { data: StudioData; go: (m: ModuleId) => void }

const LABEL: Record<Check, string> = { ok: "Lolos", warn: "Periksa", error: "Tidak lolos", need: "Perlu data" };
export const CheckMark = ({ v }: { v: Check }) => (
  <span className={`s2-check is-${v}`}>{v === "ok" ? <CircleCheck size={14} aria-hidden="true" /> : v === "need" ? <CircleAlert size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}{LABEL[v]}</span>
);

const NoLayout = ({ go, title, data }: { go: Props["go"]; title: string; data: Props["data"] }) => (data.design.micro ? <MicroScreen data={data} go={go} title={title} /> : (
  <Screen label={title}><Title>{title}</Title>
    <Empty title="Belum ada modul" body="String, kabel dan proteksi dihitung dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />
  </Screen>
));

function InverterList({ rows, at, pick, children }: { rows: InverterRow[]; at: number; pick: (i: number) => void; children?: ReactNode }) {
  return (
    <aside className="s2-left" aria-label="Inverter">
      <h2>Inverter</h2>
      <div className="s2-list">
        {rows.map((r) => (
          <button type="button" key={r.index} className={r.index === at ? "is-on" : undefined} aria-pressed={r.index === at} onClick={() => pick(r.index)}>
            <span><b>{r.label}</b><i>DC/AC {num(r.dcAc, 2)}</i></span><small>{num(r.strings)} string, {num(r.dcKwp, 1)} kWp</small>
          </button>
        ))}
      </div>
      {children}
    </aside>
  );
}

/** Engine tables for a linked project, opened on request so they cost nothing until then. */
function EngineReport({ id, render }: { id: string | null; render: (designId: string) => ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!id) return null;
  return <Section title="Hasil engine" end={<button type="button" className="s2-link" onClick={() => setOpen((v) => !v)}>{open ? "Tutup" : "Buka"}</button>}>{open && render(id)}</Section>;
}

function useInverter(data: StudioData) {
  const rows = useMemo(() => inverterRows(data.design), [data.design]);
  const [at, setAt] = useState(0), chosen = inverterOf(usePick());
  // What was pointed at in the other panel, or on the screen before this one, is shown here too.
  const i = Math.min(chosen ?? at, Math.max(0, rows.length - 1));
  return { rows, at: i, pick: (n: number) => { setAt(n); setPick(inverterPick(data.design, n)); }, row: rows[i] as InverterRow | undefined };
}

const COLORS = ["#5eb1ff", "#7fc8a0", "#ff8a65", "#c9a7ff", "#f2b544", "#58d6c4"];

/** Module plan coloured by inverter. One path per inverter keeps 1,200 modules cheap to draw. */
function Plan({ data, at, pick }: { data: StudioData; at: number; pick: (i: number) => void }) {
  const s = data.design.solution!, panels = data.design.panels;
  const { paths, box } = useMemo(() => {
    const paths = s.stringGroups.map(() => "");
    const all = around(panels);
    let x0 = all.x, y0 = all.y, x1 = all.x + all.w, y1 = all.y + all.h;
    for (const p of panels) {
      const i = s.panelClusterMap.get(p.id) ?? 0;
      if (paths[i] !== undefined) paths[i] += outline(p);
    }
    for (const p of s.inverterPins) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.04;
    return { paths, box: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad] };
  }, [s, panels]);
  const r = Math.max(box[2], box[3]) / 70;
  return (
    <svg className="s2-plan" viewBox={box.join(" ")} role="img" aria-label="Denah modul per inverter">
      {paths.map((d, i) => <path key={i} d={d} fill={COLORS[i % COLORS.length]} fillOpacity={i === at ? 0.85 : 0.25} stroke="#0e1311" strokeWidth={r / 14} onClick={() => pick(i)} />)}
      <StringPaths data={data} at={at} unit={r / 5} />
      {s.inverterPins.map((p, i) => (
        <g key={p.id} onClick={() => pick(i)}>
          <circle cx={p.x} cy={p.y} r={r} fill="#0c100f" stroke={COLORS[i % COLORS.length]} strokeWidth={r / 6} />
          <text x={p.x} y={p.y} dy={r * 0.38} textAnchor="middle" fontSize={r * 1.1} fontWeight={600} fill="#e8eee9">{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

function InverterForm({ data }: { data: StudioData }) {
  const cfg = data.design.config!, s = data.design.solution!;
  const start = { inverterId: s.inverter.id, count: String(s.inverterCount), perString: cfg.manualModulesPerString ? String(cfg.manualModulesPerString) : "" };
  const [form, setForm] = useState(start);
  const [state, setState] = useState<{ busy: boolean; error: string | null; done: boolean }>({ busy: false, error: null, done: false });
  const key = JSON.stringify(start);
  const shown = useRef({ base: start, sent: start });
  // A stored answer replaces the fields it is about, not one that is being typed in.
  useEffect(() => {
    const { base, sent } = shown.current, next: typeof start = JSON.parse(key);
    setForm((now) => Object.fromEntries((Object.keys(next) as Array<keyof typeof start>).map((k) => [k, now[k] === base[k] || now[k] === sent[k] ? next[k] : now[k]])) as typeof start);
    shown.current = { base: next, sent: next };
  }, [key]);
  const picked = AUTHENTIC_INVERTERS.find((i) => i.id === form.inverterId);
  const read = (f: typeof start) => {
    const count = Number(f.count), per = f.perString === "" ? null : Number(f.perString);
    return { count, per, valid: Number.isInteger(count) && count >= 1 && count <= 500 && (per === null || (Number.isInteger(per) && per >= 1 && per <= 60)) };
  };
  const { valid } = read(form);
  /** `take`: the person asked for exactly this inverter. Typing a string length alone does not choose one. */
  const save = async (form: typeof start, take = false) => {
    const { count, per, valid } = read(form);
    if (!valid) return;
    shown.current.sent = form;
    setState({ busy: true, error: null, done: false });
    const picks = take || data.design.inverterChosen || form.inverterId !== start.inverterId || form.count !== start.count;
    const error = await data.saveElectrical({ ...(picks && { inverterId: form.inverterId, inverterCount: count }), manualModulesPerString: per });
    if (error) shown.current.sent = shown.current.base;
    setState({ busy: false, error, done: !error });
  };
  /** Forgets the chosen inverter, so the suggestion follows the modules again. */
  const follow = async () => {
    setState({ busy: true, error: null, done: false });
    const error = await data.saveElectrical({ inverterId: "", inverterCount: 0, secondaryInverterId: null, secondaryInverterCount: 0, inverterPins: [], manualStrings: null, otherInverters: [] });
    setState({ busy: false, error, done: false });
  };
  const drop = async () => {
    setState({ busy: true, error: null, done: false });
    const error = await data.saveElectrical({ secondaryInverterId: null, secondaryInverterCount: 0 });
    setState({ busy: false, error, done: !error });
  };
  const saveIfChanged = () => { if (JSON.stringify(form) !== JSON.stringify(shown.current.sent)) void save(form); };
  return (
    <Section title="Pilihan inverter">
      <form className="s2-form" onSubmit={(e) => { e.preventDefault(); saveIfChanged(); }}>
        <div className="s2-field"><span>Tipe</span>
          <CatalogPicker kind="inverter" label="Tipe inverter" value={picked ? `${picked.model}, ${num(picked.ratedPowerKw)} kW` : ""} onPick={(inverterId) => { const next = { ...form, inverterId }; setForm(next); void save(next); }} /></div>
        {s.secondaryInverter && <p className="s2-note">Ditambah {num(s.secondaryInverterCount)} unit {s.secondaryInverter.manufacturer} {s.secondaryInverter.model}. <button type="button" className="s2-link" disabled={state.busy} onClick={() => void drop()}>Lepas inverter kedua</button></p>}
        <MoreInverters data={data} />
        <div className="s2-form-2">
          <label className="s2-field">Jumlah unit<input className="s2-input" inputMode="numeric" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} onBlur={saveIfChanged} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
          <label className="s2-field">Modul per string<input className="s2-input" inputMode="numeric" disabled={!!s.manualStrings} placeholder={s.manualStrings ? "Disusun sendiri" : `Otomatis, ${s.chosenModulesPerString}`} value={form.perString} onChange={(e) => setForm({ ...form, perString: e.target.value })} onBlur={saveIfChanged} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
        </div>
        {!data.design.inverterChosen && <button type="button" className="s2-btn is-wide" disabled={!valid || state.busy} onClick={() => void save(form, true)}>{state.busy ? "Menyimpan" : "Kunci pilihan ini"}</button>}
        {data.design.inverterChosen && <button type="button" className="s2-link" disabled={state.busy} onClick={() => void follow()}>Ikuti saran otomatis lagi</button>}
        <p className={`s2-note ${state.error || !valid ? "is-error" : ""}`} role="status">{!valid ? "Isi jumlah unit dan modul per string dengan angka bulat." : state.error ?? (state.done ? "Tersimpan di layout proyek." : data.design.inverterChosen ? "" : "Memakai saran otomatis, ikut berubah dengan jumlah modul.")}</p>
      </form>
    </Section>
  );
}

/** Worst first. A check that is over a limit reads as not passing, one that lacks a figure as such. */
const MARK: Record<Level, Check> = { limit: "error", missing: "need", note: "warn" };
const RANK: Record<Check, number> = { error: 0, need: 1, warn: 2, ok: 3 };

function StringChecks({ list }: { list: ReturnType<typeof checksOf> }) {
  const marked = list.map((v) => ({ ...v, mark: v.status === "pass" ? "ok" as const : MARK[verdictLevel(v)] })).sort((a, b) => RANK[a.mark] - RANK[b.mark]);
  const passed = marked.filter((v) => v.mark === "ok"), open = marked.filter((v) => v.mark !== "ok");
  const lines = (l: typeof marked) => <ul className="s2-checks">{l.map((v) => <li key={v.id}><CheckMark v={v.mark} /><b>{v.label}</b><small>{v.detail}</small></li>)}</ul>;
  return <>
    {open.length > 0 && lines(open)}
    {passed.length > 0 && <Fold title="Lolos" state={`${passed.length} pemeriksaan`}>{lines(passed)}</Fold>}
  </>;
}

export function StringScreen({ data, go }: Props) {
  const { rows, at, pick, row } = useInverter(data);
  const s = data.design.solution;
  const [editing, setEditing] = useState<{ project: string | undefined; list: ManualString[] } | null>(null);
  const draft = editing && editing.project === data.project?.id ? editing.list : null;
  const setDraft = (list: ManualString[] | null) => setEditing(list && { project: data.project?.id, list });
  if (!s || !row) return <NoLayout data={data} go={go} title="String" />;
  const inv = row.inverter;
  const spare = rows.reduce((a, r) => a + r.unassigned, 0);
  return (
    <div className="s2-with-left">
      <InverterList rows={rows} at={at} pick={pick}>
        <p className="s2-note">{num(s.totalStrings)} string, {num(s.totalModules - spare)} dari {num(s.totalModules)} modul terhubung.</p>
        {spare > 0 && <p className="s2-note is-warn">{num(spare)} modul belum masuk string. {s.manualStrings ? "Masukkan lewat Ubah string." : "Ubah modul per string atau jumlah modul, atau susun sendiri."}</p>}
      </InverterList>
      <Screen label="String" side={<>
        <InverterForm data={data} />
        <Section title={`${inv.manufacturer} ${inv.model}`}>
          <Row label="Daya AC" value={`${num(inv.ratedPowerKw)} kW`} />
          <Row label="Jendela MPPT" value={`${num(inv.mpptVoltageRangeV[0])} sampai ${num(inv.mpptVoltageRangeV[1])} V`} />
          <Row label="Tegangan DC maks" value={`${num(inv.maxDcVoltageV)} V`} />
          <Row label="Arus DC maks" value={`${num(inv.maxDcCurrentA)} A`} />
          <Row label="MPPT, input DC" value={`${num(inv.mpptCount)}, ${num(inv.totalDcInputs)}`} />
        </Section>
        <Section title={`Pemeriksaan string, ${s.chosenModulesPerString} modul seri`}>
          {countsText(checkCounts(data.design)) && <p className={`s2-note ${checkCounts(data.design).limit ? "is-error" : "is-warn"}`}>{countsText(checkCounts(data.design))}</p>}
          <StringChecks list={s.validations} />
        </Section>
        <StringRoutePanel data={data} />
        <MlpePanel data={data} fold />
        <InverterSpacing data={data} go={go} />
      </>}>
        {draft ? <StringEditor data={data} at={at} pick={pick} draft={draft} setDraft={setDraft} /> : <><Plan data={data} at={at} pick={pick} /><p className="s2-legend"><span>■ ujung plus</span><span>○ ujung minus</span><span>Garis: urutan modul dalam string</span></p></>}
        <Section title={`${row.label}, ${row.mppt.length} MPPT terpakai`} end={<span className="s2-unit">{s.optimiser ? "Menurut datasheet optimiser" : `Voc pada ${num(s.tMinC)} °C, Vmp pada sel ${num(s.tMaxCellC)} °C`}</span>}>
          {s.optimiser ? <OptimiserLimits data={data} row={row} /> : <Table label={`MPPT ${row.label}`} rows={row.mppt} rowKey={(r) => String(r.mppt)} empty="Tidak ada string di inverter ini."
            cols={[
              { head: "MPPT", cell: (r) => `MPPT ${r.mppt}` },
              { head: "String", right: true, cell: (r) => num(r.strings) },
              { head: "Modul", right: true, cell: (r) => num(r.modules) },
              { head: "Voc maks", right: true, cell: (r) => `${num(r.longest * s.vocColdPerMod, 1)} V` },
              { head: "Vmp min", right: true, cell: (r) => `${num(r.shortest * s.vmpHotPerMod, 1)} V` },
              { head: "Imp", right: true, cell: (r) => `${num(r.impA, 1)} A` },
              { head: "Input", cell: (r) => <CheckMark v={r.check} /> },
            ]} />}
          <p className="s2-note">{s.manualStrings ? "String disusun sendiri untuk proyek ini." : "String dibagi rata ke semua MPPT."} {!draft && <EditStrings data={data} start={setDraft} />}</p>
        </Section>
        <JoinPanel data={data} row={row} rows={rows} />
        <EngineReport id={s.manualStrings || s.optimiser ? null : data.engineDesignId} render={(id) => <StringingPanel designId={id} />} />
      </Screen>
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/** Two facts about the site decide what a cable carries. Both start from the design rule and can be given back to it. */
function Laying({ data }: { data: StudioData }) {
  const s = data.design.solution!, c = data.design.config!, f = s.acFactors, [error, setError] = useState<string | null>(null);
  const save = (p: Parameters<StudioData["saveElectrical"]>[0]) => void data.saveElectrical(p).then(setError);
  return (
    <Section title="Pemasangan kabel AC">
      <label className="s2-field"><span>Jarak di tray</span><select className="s2-input" value={f.laying} onChange={(e) => save({ acLaying: e.target.value === "touching" ? "touching" : null })}><option value="apart">Berjarak 2 × diameter</option><option value="touching">Rapat</option></select></label>
      <label className="s2-field"><span>Suhu udara tertinggi</span><select className="s2-input" value={f.airC} onChange={(e) => save({ cableAirC: Number(e.target.value) === CABLE_AIR_C ? null : Number(e.target.value) })}>{[...new Set([30, 35, 40, 45, 50, 55, f.airC])].sort((a, b) => a - b).map((t) => <option key={t} value={t}>{t} °C{t === CABLE_AIR_C ? ", bawaan" : ""}</option>)}</select></label>
      <Row label="Faktor suhu" value={num(f.temp, 2)} /><Row label={`Faktor kelompok, ${num(f.circuits)} kabel`} value={num(f.group, 2)} />
      <p className="s2-note">{s.acCable.label} dari {num(s.acCable.ampacityA)} A menjadi {num(s.acIzA)} A. IEC 60364-5-52, Tabel B.52.14 dan B.52.17. {c.cableAirC ? "" : "Suhu 40 °C adalah batas udara panel di IEC 61439. "}Kabel string sudah dinilai pada udara 60 °C.</p>
      {error && <p className="s2-note is-warn" role="alert">{error}</p>}
    </Section>
  );
}

export function CableScreen({ data, go }: Props) {
  const { rows } = useInverter(data);
  const s = data.design.solution;
  if (!s || !rows.length) return <NoLayout data={data} go={go} title="Kabel" />;
  const dcTotal = rows.reduce((a, r) => a + r.strings * r.dcLengthM * 2, 0);
  const list = cableList(data.design, rows), legs = trayLegs(data.design, data.layout ?? null, list).filter((t) => t.dc + t.ac + t.pe > 0);
  const safe = (data.project?.name ?? "proyek").replace(/[^\w-]+/g, "-");
  return (
    <Screen label="Kabel" side={<>
      <Section title="Parameter">
        <Row label="ρ tembaga 70 °C" value="0,0217 Ω·mm²/m" />
        <Row label="Batas drop DC" value="1,5 %" />
        <Row label="Batas drop AC" value="2,0 %" />
        <label className="s2-field"><span>Penampang kabel string</span><select className="s2-input" value={s.stringCable.id} onChange={(e) => void data.saveElectrical({ stringCableId: e.target.value })}>{IEC_DC_CABLES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <Row label="KHA per ukuran" value="IEC 60364-5-52" />
        <Row label="Panjang DC" value={`${rows.some((r) => r.dcTray) ? "Lewat tray" : "Siku"}, ditambah ${num(data.design.site.dcExtraM ?? DC_EXTRA_M)} m`} />
      </Section>
      <Section title="Total DC"><Row label={s.stringCable.label} value={`${num(dcTotal)} m`} /><p className="s2-note">Kutub plus dan minus, belum termasuk sisa potong.</p></Section>
      <Laying data={data} />
      <GridLink data={data} go={go} about="flow" />
      <Section title="Tray">
        {!legs.length ? <p className="s2-note">Belum ada kabel yang lewat tray. Gambar tray di Layout.</p>
          : legs.map((t) => <Row key={t.name} label={`${t.name}, ${num(t.lengthM, 1)} m, ${num(t.dc + t.ac + t.pe)} kabel`} tone={t.check === "ok" ? undefined : "warn"}
            value={t.fillPct === null ? "Perlu data" : `${num(t.fillPct)} %${t.check === "warn" ? ", lewat batas" : t.check === "error" ? ", tidak muat" : ""}`} />)}
        <RacewayRows data={data} list={list} />
        {legs.some((t) => t.check === "need") && <button type="button" className="s2-link" onClick={() => go("site")}>Isi ukuran tray dan batas isinya</button>}
      </Section>
    </>}>
      <Title sub="Panjang DC dari posisi modul dan inverter di layout." end={<button type="button" className="s2-btn" onClick={() => download(`Jadwal-kabel-${safe}.csv`, scheduleCsv(list), "text/csv;charset=utf-8")}><Download size={14} aria-hidden="true" />Unduh jadwal kabel</button>}>Kabel DC dan AC</Title>
      {countsText(cableCounts(rows)) && <p className={`s2-note ${cableCounts(rows).limit ? "is-error" : "is-warn"}`} role="status">Status di tabel kabel: {countsText(cableCounts(rows))}.</p>}
      <Section title="String DC" end={<span className="s2-unit">{num(s.totalStrings)} string</span>}>
        <Table label="Kabel string DC" rows={rows} rowKey={(r) => r.label} empty="" cols={[
          { head: "Tujuan", cell: (r) => r.label }, { head: "String", right: true, cell: (r) => num(r.strings) },
          { head: "Panjang satu arah", right: true, cell: (r) => `${num(r.dcLengthM, 1)} m` }, { head: "Imp", right: true, cell: () => `${num(s.moduleSpec.imp, 2)} A` },
          { head: "Kabel", cell: () => s.stringCable.label }, { head: "KHA", right: true, cell: () => `${num(s.stringCable.ampacityA)} A` },
          { head: "Drop", right: true, cell: (r) => `${num(r.dcDropPct, 2)} %` }, { head: "Status", cell: (r) => <CheckMark v={r.dcCheck} /> },
        ]} />
        <p className="s2-note">Panjang adalah rata-rata semua kabel ke inverter itu. Drop adalah yang terbesar di antara string-nya, dihitung dari tegangan string itu sendiri. Panjang tiap kabel ada di jadwal kabel.</p>
      </Section>
      <Section title="Feeder AC">
        <Table label="Feeder AC" rows={rows} rowKey={(r) => r.label} empty="" cols={[
          { head: "Ruas", cell: (r) => `${r.label} ke ACDB` }, { head: "Ib", right: true, cell: (r) => `${num(r.ibA, 1)} A` }, { head: "1,25 × Ib", right: true, cell: (r) => `${num(r.ibA * 1.25, 1)} A` },
          { head: "Kabel", cell: () => s.acCable.label }, { head: "KHA", right: true, cell: () => `${num(s.acIzA)} A` },
          { head: "Panjang", right: true, cell: (r) => `${num(r.acLengthM, 1)} m` }, { head: "Drop", right: true, cell: (r) => `${num(r.acDropPct, 2)} %` },
          { head: "Status", cell: (r) => <CheckMark v={r.acCheck} /> },
        ]} />
        {(() => { const b = batteryFeeder(data.design, rows); return b && <Row label="Baterai ke ACDB" value={b.cable ? `${num(b.currentA, 1)} A, ${b.cable.label}${b.lengthM === null ? ", panjang belum ada: taruh di denah" : `, ${num(b.lengthM, 1)} m, drop ${num(b.dropPct!, 2)} %`}` : "belum ada kabel yang cukup"} />; })()}
        {!s.placed && <div className="s2-next"><CircleAlert size={16} aria-hidden="true" /><span>Panjang AC memakai posisi inverter dan panel AC yang ditempatkan otomatis. Geser di Layout kalau di lapangan berbeda.</span><button type="button" className="s2-btn" onClick={() => go("layout")}>Buka Layout</button></div>}
      </Section>
      <EngineReport id={s.optimiser ? null : data.engineDesignId} render={(id) => <WireSchedulePanel designId={id} />} />
    </Screen>
  );
}

const ProtectionTable = ({ title, rows }: { title: string; rows: ProtectionRow[] }) => (
  <Section title={title}>
    <Table label={title} rows={rows} rowKey={(r) => r.item} empty="" cols={[
      { head: "Komponen", width: "18%", cell: (r) => r.item }, { head: "Syarat", width: "24%", cell: (r) => <span className="s2-dim">{r.rule}</span> },
      { head: "Hitungan", width: "12%", right: true, cell: (r) => (r.value === null ? "-" : `${num(r.value, r.digits)} ${r.unit}`) },
      { head: "Dipilih", width: "14%", cell: (r) => r.picked ?? "-" }, { head: "Status", width: "13%", cell: (r) => <CheckMark v={r.check} /> },
      { head: "Sumber", width: "30%", cell: (r) => <small className="s2-dim is-wrap">{r.source}</small> },
    ]} />
  </Section>
);

export function ProtectionScreen({ data, go }: Props) {
  const { rows, at, pick } = useInverter(data);
  const p = useMemo(() => protection(data.design, rows, at), [data.design, rows, at]);
  if (!p) return <NoLayout data={data} go={go} title="Proteksi dan grounding" />;
  const need = [...p.dc, ...p.ac, ...p.earth].filter((r) => r.check === "need").length;
  return (
    <div className="s2-with-left">
      <InverterList rows={rows} at={at} pick={pick} />
      <Screen label="Proteksi dan grounding" side={<>
        <Section title="Ambang commissioning">
          <Row label={<>Tahanan isolasi DC<small className="s2-sub">IEC 62446-1</small></>} value="≥ 1,0 MΩ" />
          <Row label={<>Tahanan elektroda bumi<small className="s2-sub">PUIL</small></>} value="< 5,0 Ω" />
          <Row label={<>Pemutusan anti-islanding<small className="s2-sub">IEC 62116</small></>} value="< 2,0 s" />
        </Section>
        <GridLink data={data} go={go} about="short" />
        {need > 0 && <p className="s2-note">{need} baris &quot;Perlu data&quot; belum punya sumber. Isinya tidak ditebak.</p>}
      </>}>
        <Title sub="Per inverter. Arus dan tegangan dari datasheet, string dan kabel proyek ini.">Proteksi, breaker dan grounding</Title>
        <ProtectionTable title="Sisi DC" rows={p.dc} />
        <ProtectionTable title="Sisi AC" rows={p.ac} />
        <ProtectionTable title="Grounding" rows={p.earth} />
        <LightningPanel data={data} />
        <EngineReport id={data.engineDesignId} render={(id) => <ProtectionPanel designId={id} />} />
      </Screen>
    </div>
  );
}

export function SldScreen({ data, go }: Props) {
  const { rows } = useInverter(data), set = useDrawings(data);
  const p = useMemo(() => protection(data.design, rows, 0), [data.design, rows]);
  const s = data.design.solution, sheets = [...(set?.sheets ?? []), ...(set?.off ?? [])].filter((x) => x.id.startsWith("sld"));
  if (!s || !p || !sheets.length) return <NoLayout data={data} go={go} title="SLD" />;
  const name = data.project?.name ?? "Proyek";
  return (
    <Screen label="SLD" side={<>
      <Section title="Komponen">
        <Row label="Array PV" value={num(rows.length)} /><Row label="Inverter" value={num(rows.length)} />
        <Row label="MCCB inverter" value={p.mccbA ? `${rows.length} × ${num(p.mccbA)} A` : "-"} /><Row label="Incomer ACDB" value={p.incomerA ? `${num(p.incomerA)} A` : "-"} />
        <Row label="Feeder AC" value={s.acCable.label} /><Row label="PE feeder" value={`${peSizeMm2(s.acCable.sizeMm2)} mm²`} />
      </Section>
      <CableSize data={data} />
      <GridLink data={data} go={go} about="short" />
      <GapList gaps={sheets[0].missing} go={go} />
      <TagLabels data={data} rows={rows} />
      <Section title="Ekspor">
        {sheets.map((x) => <button key={x.id} type="button" className="s2-btn is-wide" onClick={() => saveDxf(x, name)}><Download size={14} aria-hidden="true" />{x.no}, DXF</button>)}
        <button type="button" className="s2-btn is-wide" onClick={() => go("cad")}>Semua gambar dan PDF</button>
        <p className="s2-note">Lengkapi garis putus-putus sebelum dipakai untuk SLO.</p>
      </Section>
    </>}>
      <style>{PAPER_CSS}</style>
      {sheets.map((x) => <div key={x.id} className="s2-paper" style={{ marginBottom: 16 }}><SheetSvg sheet={x} /></div>)}
    </Screen>
  );
}
