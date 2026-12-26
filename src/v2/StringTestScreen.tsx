import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Printer, RotateCw, Send, Tags, Trash2 } from "lucide-react";
import BranchTest from "./BranchTest";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { printDocument } from "./print";
import type { ModuleId } from "./steps";
import { DEFAULT_TOL, MAX_EARTH_OHM, countStates, earthsOf, evaluate, isMeasured, orphans, projectStrings, readingsOf, testInfoOf, type Reading, type Result, type TestInfo } from "./stringTest";
import { LABEL_CSS, REPORT_CSS, documentHtml, earthReportHtml, labelsHtml, stateWord, stringReportHtml } from "./stringTestPrint";
import { getCurrentUser } from "../api";
import { DOC_STATUS, fetchTestDocs, sendTestDoc, type MdlProject, type TestDoc } from "./testDocs";
import { Cell, Empty, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const MARK = { todo: "need", ok: "ok", check: "warn", fail: "error" } as const;
const Mark = ({ s }: { s: Result["state"] }) => (s === "todo" ? <span className="s2-dim">{stateWord(s)}</span> : <CheckMark v={MARK[s]} />);
const pct = (v: number | null) => (v === null ? "-" : `${v > 0 ? "+" : ""}${num(v, 1)}%`);

type ScreenProps = { data: StudioData; go: (m: ModuleId) => void; person: string };

/** Microinverters have AC branches to test instead of DC strings. */
export default function StringTestScreen(p: ScreenProps) {
  return p.data.design.micro ? <BranchTest data={p.data} person={p.person} /> : <Strings {...p} />;
}

function Strings({ data, go, person }: ScreenProps) {
  const { design, layout, session, project } = data;
  const strings = useMemo(() => projectStrings(design, layout), [design, layout]);
  // A module that only looks like the drawn one has another voltage; its datasheet decides nothing here.
  const module = design.moduleChosen && !design.solution?.optimiser ? design.module : null;
  const info = testInfoOf(layout), readings = readingsOf(layout), earths = earthsOf(layout);
  // Behind optimisers the datasheet of the module says nothing about the voltage of a string.
  const rows = useMemo(() => evaluate(strings, readingsOf(layout), module, testInfoOf(layout)), [strings, layout, module]);
  const [pick, setPick] = useState(() => new URLSearchParams(location.search).get("s")), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  // "Berikutnya" also moves along the list, which runs sideways on a phone.
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (pick) here.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [pick]);
  if (!rows.length) return (
    <Screen label="Uji string"><Title>Uji string</Title>
      <Empty title="Belum ada string" body="Daftar uji dibuat dari string di Listrik." action={<button type="button" className="s2-btn is-primary" onClick={() => go(design.modules ? "string" : "layout")}>{design.modules ? "Buka String" : "Buka Layout"}</button>} />
    </Screen>
  );
  const at = Math.max(0, rows.findIndex((r) => r.key === pick)), row = rows[at], n = countStates(rows), left = orphans(strings, readings);
  const patch = async (f: (doc: any) => any) => {
    if (!session?.doc) return setNote({ text: "Proyek belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await session.patch(f);
    setNote(ok ? { text: "Tersimpan" } : { text: session.state === "denied" ? "Tidak punya izin menyimpan." : session.state === "signedout" ? "Tersimpan di perangkat ini. Masuk lagi untuk mengirimnya." : "Tersimpan di perangkat ini. Dikirim sendiri begitu ada sinyal.", bad: session.state === "denied" });
  };
  /** Only this string is written, so somebody filling in another one is never overwritten. */
  const save = (p: Partial<Reading>) => void patch((doc) => {
    const next: Record<string, unknown> = { ...doc.stringTests?.[row.key], ...p };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    const { [row.key]: _old, ...others } = doc.stringTests ?? {};
    return { ...doc, stringTests: isMeasured(next as Reading) || next.g !== undefined || next.t !== undefined ? { ...others, [row.key]: { ...next, n: row.modules, at: new Date().toISOString(), by: person } } : others };
  });
  const setInfo = (p: Partial<TestInfo>) => void patch((doc) => ({ ...doc, testInfo: { ...doc.testInfo, ...p } }));
  const setEarth = (id: string, p: Record<string, unknown> | null) => void patch((doc) => { const { [id]: old, ...others } = doc.earthTests ?? {}; return { ...doc, earthTests: p ? { ...others, [id]: { ...old, ...p } } : others }; });
  const field = (k: "voc" | "isc" | "g" | "t", label: string, unit: string, digits: number, min: number, max: number) =>
    <NumberField key={`${row.name}${k}`} label={label} unit={unit} digits={digits} min={min} max={max} value={row.r[k] ?? NaN} onCommit={(v) => save({ [k]: v })} onClear={() => save({ [k]: undefined })} />;
  const name = project?.name ?? "Proyek", moduleName = module ? `${module.manufacturer} ${module.model}` : null;
  const reports = {
    string: { ready: n.todo < rows.length, note: n.todo ? `${num(n.todo)} string belum diukur, dan tertulis begitu di laporan.` : null, title: `Uji string ${name}`, html: () => stringReportHtml(rows, info, project, moduleName) },
    earth: { ready: earths.some((e) => e.ohm !== null), note: null, title: `Uji pembumian ${name}`, html: () => earthReportHtml(earths, info, project) },
  };
  const side = (
    <>
      <Section title="Hasil">
        <Row label="Lolos" value={num(n.ok)} /><Row label="Perlu diperiksa" value={num(n.check)} tone={n.check ? "warn" : undefined} /><Row label="Tidak lolos" value={num(n.fail)} tone={n.fail ? "error" : undefined} /><Row label="Belum diukur" value={num(n.todo)} />
        {left.length > 0 && <p className="s2-note is-warn">Ada hasil ukur untuk string yang sudah tidak ada di desain: {left.slice(0, 6).join(", ")}{left.length > 6 ? " dan lainnya" : ""}.</p>}
      </Section>
      <Section title="Cetak">
        <button type="button" className="s2-btn is-wide" onClick={() => printDocument(`Label string ${name}`, LABEL_CSS, labelsHtml(rows, name, (s) => `${location.origin}/design/${project?.id ?? ""}/stringtest?s=${encodeURIComponent(s)}`))}><Tags size={14} aria-hidden="true" />Label string, + dan −</button>
        <p className="s2-note">Stiker 70 × 37 mm, 24 per lembar A4. Cetak di skala 100%. Pindai QR-nya dengan HP untuk langsung mengisi string itu.</p>
        <button type="button" className="s2-btn is-wide" disabled={!reports.string.ready} onClick={() => printDocument(reports.string.title, REPORT_CSS, reports.string.html())}><Printer size={14} aria-hidden="true" />Laporan uji string</button>
        <button type="button" className="s2-btn is-wide" disabled={!reports.earth.ready} onClick={() => printDocument(reports.earth.title, REPORT_CSS, reports.earth.html())}><Printer size={14} aria-hidden="true" />Laporan pembumian</button>
      </Section>
      {project && getCurrentUser().accountType !== "external" && <ErpSection key={project.id} project={project.id} saved={info as TestInfo & { mdlKey?: string }} onKey={(mdlKey) => setInfo({ mdlKey } as Partial<TestInfo>)} reports={reports} />}
      <Section title="Batas">
        <div className="s2-form-2">
          <NumberField label="Voc" unit="%" digits={1} min={0.5} max={50} value={info.vocTol ?? DEFAULT_TOL.vocTol} onCommit={(v) => setInfo({ vocTol: v })} />
          <NumberField label="Isc" unit="%" digits={1} min={0.5} max={50} value={info.iscTol ?? DEFAULT_TOL.iscTol} onCommit={(v) => setInfo({ iscTol: v })} />
        </div>
        <p className="s2-note">Angka awal dari praktik umum di lapangan. Sesuaikan dengan prosedur uji proyek.</p>
      </Section>
    </>
  );
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Daftar string">
        <h2>String</h2>
        <div className="s2-list s2-string-list">
          {rows.map((r, i) => (
            <button type="button" key={r.key} ref={i === at ? here : undefined} className={i === at ? "is-on" : undefined} aria-pressed={i === at} onClick={() => setPick(r.key)}>
              <span><b>{r.name}</b><i className={`is-${r.state}`}>{stateWord(r.state)}</i></span><small>INV-{r.inverter + 1} {r.site}, {num(r.modules)} modul</small>
            </button>
          ))}
        </div>
      </aside>
      <Screen label="Uji string" side={side}>
        <Title sub={`${num(rows.length - n.todo)} dari ${num(rows.length)} string sudah diukur. Bisa diisi dari HP di atap, juga tanpa sinyal kalau proyeknya pernah dibuka di HP itu.`}>Uji string</Title>
        <Section title={`String ${row.name}`} end={<Mark s={row.state} />}>
          <p className="s2-note">INV-{row.inverter + 1}, MPPT {row.mppt}, label {row.site}, {num(row.modules)} modul.{row.vocStc !== null ? ` Datasheet: Voc ${num(row.vocStc, 1)} V, Isc ${num(row.iscStc, 2)} A pada 1.000 W/m² dan 25 °C.` : ""}</p>
          {!module && <p className="s2-note is-warn">Tipe modul belum dipilih, jadi hasil hanya dibandingkan antar string. <button type="button" className="s2-link" onClick={() => go("layout")}>Pilih di Layout</button></p>}
          <div className="s2-form-3">
            {field("voc", "Voc terukur", "V", 1, -2000, 2000)}
            {field("isc", "Isc terukur", "A", 2, 0, 100)}
            {field("g", "Sinar di bidang modul", "W/m²", 0, 0, 1600)}
            {field("t", "Suhu modul", "°C", 1, -10, 100)}
            <div className="s2-test-ins">
              <NumberField key={`${row.name}ins`} label="Tahanan isolasi" unit="MΩ" digits={2} min={0} max={100000} value={typeof row.r.ins === "number" ? row.r.ins : NaN} onCommit={(v) => save({ ins: v })} onClear={() => save({ ins: undefined })} />
              <button type="button" className="s2-btn" aria-pressed={row.r.ins === "OL"} title="Alat menunjukkan OL: lebih besar dari yang bisa dibaca" onClick={() => save({ ins: row.r.ins === "OL" ? undefined : "OL" })}>OL</button>
            </div>
          </div>
          {(row.vocExp !== null || row.iscExp !== null) && <div className="s2-form-3">
            {row.vocExp !== null && <Row label={`Harapan Voc, ${row.vocBy === "peers" ? "dari string lain" : "datasheet"}`} value={`${num(row.vocExp, 1)} V, beda ${pct(row.vocDev)}`} />}
            {row.iscExp !== null && <Row label={`Harapan Isc, ${row.iscBy === "peers" ? "dari string lain" : "datasheet"}`} value={`${num(row.iscExp, 2)} A, beda ${pct(row.iscDev)}`} />}
          </div>}
          {row.notes.map((t) => <p key={t} className={`s2-note ${row.state === "fail" ? "is-error" : "is-warn"}`}>{t}</p>)}
          <div className="s2-test-nav">
            <button type="button" className="s2-btn" disabled={at === 0} onClick={() => setPick(rows[at - 1].key)}><ChevronLeft size={14} aria-hidden="true" />Sebelumnya</button>
            <span className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? "Tersimpan otomatis"}</span>
            <button type="button" className="s2-btn is-primary" disabled={at === rows.length - 1} onClick={() => setPick(rows[at + 1].key)}>Berikutnya<ChevronRight size={14} aria-hidden="true" /></button>
          </div>
        </Section>
        <Section title="Semua string">
          <Table label="Hasil semua string" rows={rows} rowKey={(r) => r.key} empty="" cols={[
            { head: "String", width: "11%", cell: (r) => <button type="button" className="s2-link" onClick={() => setPick(r.key)}>{r.name}</button> },
            { head: "Letak", width: "15%", cell: (r) => `INV-${r.inverter + 1} ${r.site}` },
            { head: "Voc (V)", right: true, width: "12%", cell: (r) => num(r.r.voc, 1) }, { head: "Beda Voc", right: true, width: "12%", cell: (r) => pct(r.vocDev) },
            { head: "Isc (A)", right: true, width: "11%", cell: (r) => num(r.r.isc, 2) }, { head: "Beda Isc", right: true, width: "12%", cell: (r) => pct(r.iscDev) },
            { head: "Hasil", cell: (r) => <Mark s={r.state} /> },
          ]} />
        </Section>
        <Section title="Pembumian" end={<button type="button" className="s2-btn" onClick={() => setEarth(`e-${Date.now()}`, { name: `Titik ${earths.length + 1}`, ohm: null })}><Plus size={14} aria-hidden="true" />Tambah titik</button>}>
          {!earths.length && <p className="s2-note">Belum ada titik yang diukur. Batasnya di bawah {MAX_EARTH_OHM} Ω.</p>}
          {earths.map((e) => (
            <div className="s2-earth" key={e.id}>
              <Cell label="Nama titik" value={e.name} onCommit={(v) => setEarth(e.id, { name: v.trim().slice(0, 80) })} />
              <NumberField label="Tahanan" unit="Ω" digits={2} min={0} max={10000} value={e.ohm ?? NaN} onCommit={(v) => setEarth(e.id, { ohm: v })} onClear={() => setEarth(e.id, { ohm: null })} />
              <Mark s={e.ohm === null ? "todo" : e.ohm < MAX_EARTH_OHM ? "ok" : "fail"} />
              <button type="button" className="s2-icon" aria-label={`Hapus ${e.name}`} onClick={() => setEarth(e.id, null)}><Trash2 size={14} /></button>
            </div>
          ))}
        </Section>
        <Section title="Pengujian"><div className="s2-form-3">
          <label className="s2-field">Tanggal uji<input className="s2-input" type="date" value={info.date ?? ""} onChange={(e) => setInfo({ date: e.target.value || undefined })} /></label>
          <Instrument value={info.instrument ?? ""} onCommit={(v) => setInfo({ instrument: v || undefined })} />
        </div></Section>
      </Screen>
    </div>
  );
}

function Instrument({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <label className="s2-field">Alat ukur dan nomor seri<input className="s2-input" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text.trim() !== value) onCommit(text.trim()); }} /></label>;
}

type Reports = Record<"string" | "earth", { ready: boolean; note: string | null; title: string; html: () => string }>;
/** Which document in the register each report belongs in. */
const TARGET = [["string", "PRE-COMMISSIONING", "Uji string"], ["earth", "GROUNDING TEST RESULT", "Pembumian"]] as const;

function ErpSection({ project, saved, onKey, reports }: { project: string; saved: { mdlKey?: string }; onKey: (k: string) => void; reports: Reports }) {
  const key = saved.mdlKey ?? "";
  const [got, setGot] = useState<{ projects: MdlProject[]; docs: TestDoc[] } | null>(null), [failed, setFailed] = useState<string | null>(null), [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    setFailed(null);
    fetchTestDocs(project, key).then((d) => { if (live) setGot(d); }, (e) => { if (live) setFailed((e as Error).message); });
    return () => { live = false; };
  }, [project, key, tick]);
  const send = async (kind: keyof Reports, doc: TestDoc) => {
    setBusy(kind); setNote(null);
    try { const r = reports[kind]; setNote({ text: `Terkirim sebagai REV.0${await sendTestDoc(project, doc.id, documentHtml(r.title, REPORT_CSS, r.html()), r.title)}.` }); setTick((t) => t + 1); }
    catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(null);
  };
  return (
    <Section title="Kirim ke ERP" end={failed ? <button type="button" className="s2-icon" aria-label="Coba lagi" onClick={() => setTick((t) => t + 1)}><RotateCw size={14} /></button> : undefined}>
      {failed ? <p className="s2-note">{failed}</p> : !got ? <p className="s2-note">Membaca daftar dokumen.</p> : <>
        <label className="s2-field">Proyek di PMO
          <select className="s2-select" value={got.projects.some((p) => p.key === key) ? key : ""} onChange={(e) => onKey(e.target.value)}>
            <option value="">Belum dipilih</option>{got.projects.map((p) => <option key={p.key} value={p.key}>{p.name || p.key}{p.code ? `, ${p.code}` : ""}</option>)}
          </select>
        </label>
        {!got.projects.length && <p className="s2-note">Belum ada proyek dengan Master Document List di PMO.</p>}
        {key && TARGET.map(([kind, title, label]) => {
          const doc = got.docs.find((d) => d.title.toUpperCase().startsWith(title)), done = doc?.status === "A" || doc?.status === "B";
          return (
            <div key={kind} className="s2-erp-doc">
              <Row label={label} value={!doc ? "Dokumen tidak ada" : `${DOC_STATUS[doc.status] ?? doc.status}${doc.rev ? `, REV.0${doc.rev}` : ""}`} />
              {doc?.status === "C" || doc?.status === "D" ? doc.feedback && <p className="s2-note is-warn">Catatan reviewer: {doc.feedback}</p> : null}
              {doc && !done && reports[kind].ready && reports[kind].note && <p className="s2-note is-warn">{reports[kind].note}</p>}
              {doc && !done && <button type="button" className="s2-btn is-wide" disabled={!reports[kind].ready || busy !== null} onClick={() => void send(kind, doc)}><Send size={14} aria-hidden="true" />{busy === kind ? "Mengirim" : `Kirim ke ${title.toLowerCase().replace(/^./, (c) => c.toUpperCase())}`}</button>}
            </div>
          );
        })}
        {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
      </>}
    </Section>
  );
}
