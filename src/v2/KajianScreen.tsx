// Kajian PLN: what the grid connection of this capacity asks for, computed from the design and drawn live.
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, CircleDashed, TriangleAlert, UserCheck } from "lucide-react";
import GridDiagram, { bandColour } from "./GridDiagram";
import HarmonicsChart from "./GridHarmonics";
import SiteFields, { PlnAsk } from "./SiteFields";
import { capacityClass } from "./cad/classes";
import { beside, num } from "./format";
import { dayProfiles, type DayProfile } from "./grid/day";
import { BANDS, diagram } from "./grid/diagram";
import { LIMIT_LIST, TDD_MAX_PCT, THDV_MAX_PCT, V_MAX_PCT, V_MIN_PCT } from "./grid/limits";
import { MV_VOLTS } from "./grid/network";
import { SHEET_OF, STATE_LABEL, inputGaps, requirements, type Requirement } from "./grid/require";
import { CASES, caseVerdict, day, faultVerdict, studyOf, totalVerdicts, voltVerdict, type CaseId, type CaseResult, type Flow, type Study } from "./grid/study";
import { suggestions, type Suggestion } from "./grid/suggest";
import { VERDICT, atMost, type Basis, type Verdict } from "./grid/verdict";
import { SOURCES, bySource, fieldKeys, grow, hold, missingOf, type Held, type Missing } from "./kajianMissing";
import { readLoad, type LoadFile } from "./load";
import { GROUPS, STUDY_GROUPS, filled, groupsFor, lapse, migrateSite, type Field, type Gap, type SiteData, type SiteKey } from "./siteData";
import { useHourlyPv } from "./gridHours";
import type { ModuleId } from "./steps";
import { surveyOf } from "./survey";
import { Empty, Fold, NotSigned, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import "./kajian.css";

type Mode = CaseId | "jam" | "fault";
const SHEETS = [["short", "Hubung singkat"], ["flow", "Aliran daya"], ["harm", "Harmonisa"], ["stab", "Paket data stabilitas"]] as const;
/** Fields typed on other pages too: shown here because the study needs them, stored in the same place. */
const SHARED: SiteKey[] = ["trafoKva", "trafoUkPct", "iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "meter", "lvmdpM", "lvmdpBusA", "earthing", "exportKw", "uvV", "ovV", "ufHz", "ofHz", "docShort", "docFlow", "docHarmonics", "docStability"];
const ICON = { siap: CircleCheck, batas: TriangleAlert, data: CircleDashed, ahli: UserCheck };
const tone = (v: Verdict) => (v === "gagal" ? "error" as const : v === "belum" ? "muted" as const : "ok" as const);
const openFolds = (e: Element) => { for (let d = e.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true; };
const focusField = (label: string) => {
  // By the words of the whole field: a number field has its label as bare text, and its only span holds the unit.
  const box = [...document.querySelectorAll(".kj-inputs .s2-field")].find((x) => x.textContent?.startsWith(label));
  if (!box) return false;
  openFolds(box);
  const input = box.querySelector<HTMLElement>("input,select");
  input?.scrollIntoView({ block: "center" }); input?.focus();
  return !!input;
};
const count = (n: number) => `${n} isian kurang`;

export default function KajianScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design, layout } = data, site = design.site;
  const study = useMemo(() => studyOf(design, layout), [design, layout]);
  const groups = useMemo(() => {
    // Somebody who opened the study of a small plant still gets every field it needs.
    const ctx = { ground: false, many: (design.solution?.acPanels.length ?? 1) > 1, cls: Math.max(3, capacityClass(design.dcKwp ?? 0)), roofType: surveyOf(layout).roofType, mlpe: site.mlpe };
    const shared = groupsFor(ctx).flatMap((g) => g.fields).filter((f) => SHARED.includes(f.key));
    const own = STUDY_GROUPS.map((g) => ({ ...g, fields: g.fields.filter((f) => !f.when || f.when(ctx)) })).filter((g) => g.fields.length);
    return [{ id: "data", title: "Trafo, panel dan proteksi", from: GROUPS[0].from, fields: shared }, ...own];
  }, [design, layout, site.mlpe]);
  const fields = groups.flatMap((g) => g.fields);
  const [chosen, setMode] = useState<Mode | null>(null), [picked, setPicked] = useState<string | null>(null), [opened, setOpened] = useState<Set<number>>(new Set());

  // The meter file, only for the hour by hour view.
  const loadId = data.load?.id, projectId = data.project?.id;
  const [file, setFile] = useState<{ id: string; file: LoadFile } | null>(null);
  useEffect(() => {
    let live = true;
    if (projectId && loadId) readLoad(projectId, loadId).then((f) => live && setFile({ id: loadId, file: f }), () => {});
    return () => { live = false; };
  }, [projectId, loadId]);
  const { pv, why } = useHourlyPv(data), year = data.forReport?.p50Kwh;
  const days: DayProfile[] = useMemo(() => {
    if (!file || file.id !== loadId || !pv) return [];
    const made = pv.kwh.reduce((a, b) => a + b, 0);
    return made > 0 ? dayProfiles(file.file.hourly, file.file.utcOffsetH, pv.kwh, pv.utcOffsetH, year ? year / made : 1) : [];
  }, [file, loadId, pv, year]);
  const [dayId, setDayId] = useState("quiet"), [hour, setHour] = useState(12);
  const profile = days.find((d) => d.id === dayId) ?? days[0];
  const hours = useMemo(() => (study && profile ? day(study, study.site, profile.load, profile.pv) : null), [study, profile]);

  const fixes = useMemo(() => (study ? suggestions({ design, load: data.load }, study) : []), [study, design, data.load]);
  const [undo, setUndo] = useState<{ label: string; run: () => Promise<unknown> } | null>(null), [error, setError] = useState<string | null>(null);
  // What was missing, and whether there was a result, when this project's study opened: the page keeps that shape.
  const seen = useRef<{ project?: string; held: Held; solved: boolean } | null>(null);

  if (!study) return <Screen label="Kajian PLN"><Title>Kajian PLN</Title><Empty title={design.micro ? "Belum dihitung untuk mikroinverter" : "Belum ada inverter di desain"} body={design.micro ? "Kajian di sini memakai data inverter string. Untuk mikroinverter, minta kajian ke ahli dan lampirkan di Data lapangan." : "Gambar modul di layout lebih dulu. Kajian dihitung dari desain itu, tanpa diketik ulang."} action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka layout</button>} /></Screen>;

  const reqs = requirements(study, site, design.dcKwp ?? 0, !!data.load), asked = reqs.filter((r) => r.asked), shown = asked.length ? asked : reqs.filter((r) => r.id !== "stab");
  const missing = missingOf(shown, study, site, !!data.load);
  const hasFlow = study.cases.some((c) => c.flow), hasFault = [...(study.sc?.values() ?? [])].some((b) => b.ik3), solvedNow = hasFlow || hasFault;
  if (!seen.current || seen.current.project !== projectId) seen.current = { project: projectId, held: hold(missing, site), solved: solvedNow };
  else seen.current.held = grow(seen.current.held, missing);
  const { held, solved: solvedAtOpen } = seen.current, keys = fieldKeys(held);
  const mode: Mode = chosen ?? (!hasFlow && hasFault ? "fault" : "siang");
  const act = (gap: Gap) => {
    if (gap.to) return go(gap.to);
    // A stored figure nobody sorted is answered where it is asked, not in a field.
    const ask = (gap.key === "iscKa" || gap.key === "gridSkMva") && document.querySelector(".kj-ask");
    if (ask) return ask.scrollIntoView({ block: "center" });
    const f = fields.find((x) => x.key === gap.key);
    if (!f || !focusField(f.label)) go("site");
  };
  const toMissing = () => document.getElementById("kj-missing")?.scrollIntoView({ block: "start" });
  const see = (r: Requirement) => {
    if (r.id === "short") setMode("fault");
    if (r.id === "flow") setMode("siang");
    const at = document.getElementById(r.id === "harm" ? "kj-harm" : "kj-net"), fold = at?.querySelector("details");
    if (r.id !== "harm" && fold) fold.open = true;
    at?.scrollIntoView({ block: "start" });
  };

  const current = study.cases.find((c) => c.id === mode);
  const flow: Flow | null = mode === "jam" ? hours?.[hour] ?? null : current?.flow ?? null;
  // An hour that did not settle has no numbers to read.
  const solved = flow && flow.converged ? flow : null;
  const view = diagram(study, mode === "fault" ? { fault: true } : { flow, range: mode === "jam" ? hours?.[hour]?.range : current?.range }, 24, opened);
  const lacking = inputGaps(mode === "fault" ? "short" : "flow", study, site, !!data.load), computed = mode === "fault" ? !!study.sc : !!flow;

  const save = async (patch: Partial<SiteData>) => {
    if (!data.session?.doc) return "Proyek belum terbaca dari server. Coba lagi sebentar.";
    const ok = await data.session.patch((doc) => {
      const next: Record<string, unknown> = { ...migrateSite(doc.settings?.siteData ?? {}), ...patch };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      return { ...doc, settings: { ...doc.settings, siteData: lapse(doc.settings?.siteData, next) as SiteData } };
    });
    return ok ? null : "Belum tersimpan. Dikirim lagi otomatis.";
  };
  const none = () => void save({ capKvar: 0 }).then(setError);
  const apply = async (f: Suggestion) => {
    setError(null); setUndo(null);
    if (f.apply?.electrical) {
      const before = (layout as any)?.electricalConfig?.acCableId;
      const e = await data.saveElectrical(f.apply.electrical);
      if (e) return setError(e);
      setUndo({ label: f.fix, run: () => data.saveElectrical({ acCableId: before }) });
    } else if (f.apply?.site) {
      const before = Object.fromEntries(Object.keys(f.apply.site).map((k) => [k, site[k as SiteKey]]));
      const e = await save(f.apply.site);
      if (e) return setError(e);
      setUndo({ label: f.fix, run: () => save(before as Partial<SiteData>) });
    }
  };

  const tabs: Array<{ id: Mode; label: string; off?: string }> = [
    ...CASES.filter((c) => study.cases.some((x) => x.id === c.id)).map((c) => ({ id: c.id as Mode, label: c.short })),
    { id: "jam", label: "Per jam", off: hours ? undefined : !data.load ? "Perlu data meter pelanggan (di Energi)" : !pv ? why : !days.length ? "Mengambil data meter" : `Perlu ${(study.net.flowGaps[0]?.text ?? "faktor daya beban").toLowerCase()}` },
    { id: "fault", label: "Hubung singkat" },
  ];

  const diagramBlock = (
    <div id="kj-net">
    <Fold title="Diagram dan tabel aliran daya" state={hasFlow ? `${study.net.nodes.length} titik` : hasFault ? "arus hubung singkat saja" : `${VERDICT.belum}, menunggu isian`} alert={solvedNow} warn={!solvedNow}>
        <div className="kj-bar">
          <div className="gb-tabs" role="group" aria-label="Keadaan yang dihitung">
            {tabs.map((t) => <button key={t.id} type="button" className={mode === t.id ? "is-on" : ""} aria-pressed={mode === t.id} disabled={!!t.off} title={t.off} onClick={() => { setMode(t.id); setPicked(null); }}>{t.label}</button>)}
          </div>
          {tabs.find((t) => t.id === "jam")?.off && <span className="s2-note">Per jam: {tabs.find((t) => t.id === "jam")!.off}.</span>}
        </div>
        {mode === "jam" && profile && <div className="kj-hour">
          <select className="s2-select" aria-label="Hari" value={profile.id} onChange={(e) => setDayId(e.target.value)}>{days.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
          <b>{String(hour).padStart(2, "0")}.00</b>
          <input type="range" min={0} max={23} step={1} value={hour} aria-label="Jam" onChange={(e) => setHour(Number(e.target.value))} />
          <span>Beban {num(profile.load[hour], 0)} kW · PLTS {num(flow?.invKw ?? 0, 0)} kW</span>
        </div>}
        {current && <p className="s2-note">{current.label}{flow ? `: beban ${num(flow.loadKw, 0)} kW, PLTS ${num(flow.invKw, 0)} kW, ${flow.exchangeKw < -0.05 ? `dikirim ke PLN ${num(-flow.exchangeKw, 0)} kW (daya balik)` : `diambil dari PLN ${num(Math.max(0, flow.exchangeKw), 0)} kW`}, rugi ${num(flow.lossKw, 1)} kW. Hasil kasus ini di semua tegangan sumber: ${VERDICT[caseVerdict(current, study.basis.flow)]}.` : ""}</p>}
        {mode === "jam" && flow && !flow.converged && <p className="s2-note is-error" role="alert">Jam {String(hour).padStart(2, "0")}.00 tidak konvergen: beban terlalu berat untuk kabel atau trafo ini. Tidak ada angka yang bisa dipakai.</p>}
        {mode === "jam" && solved && <p className="s2-note">{solved.overKw > 0 && "Melewati batas ekspor. "}{solved.exchangeKw < -0.05 ? `Dikirim ke PLN ${num(-solved.exchangeKw, 0)} kW (daya balik).` : `Diambil dari PLN ${num(Math.max(0, solved.exchangeKw), 0)} kW.`}{site.capKvar ? " Dengan kapasitor bank hidup." : ""}</p>}
        {lacking.length > 0 && <p className="s2-note is-warn" role="status">{computed ? "Belum bisa dinyatakan lolos, angka di bawah masih memakai anggapan" : VERDICT.belum}: <button type="button" className="s2-link" onClick={toMissing}>{count(lacking.length)}</button>.</p>}
        <Fixes list={fixes.filter((f) => !f.id.startsWith("resonance") && /^ic[uw]-/.test(f.id) === (mode === "fault"))} />
        <GridDiagram view={view} picked={picked} pick={(id) => setPicked(id === picked ? null : id)} open={(panel) => setOpened(new Set([...opened, panel]))} />
        <div className="kj-legend">
          {mode !== "fault" ? <>{BANDS.map((b) => <span key={b.id}><i style={{ background: bandColour[b.id] }} />{b.label}</span>)}<span>Garis bergerak searah daya aktif. Tegangan batas {V_MIN_PCT} sampai {V_MAX_PCT} %.</span></>
            : <span>Arus hubung singkat tiga fase maksimum di tiap titik.{study.scComplete ? "" : " Tanda ≥: kontribusi inverter belum diketahui."}</span>}
        </div>
        {picked && <Picked study={study} id={picked} flow={mode === "fault" ? null : solved} current={current} fault={mode === "fault"} go={go} />}

        <Results study={study} flow={mode === "fault" ? null : solved} fault={mode === "fault"} />
    </Fold>
    </div>
  );

  return (
    <Screen label="Kajian PLN" side={<>
      {fixes.length > 0 && <div id="kj-fixes"><Section title="Saran perbaikan">{fixes.map((f) => (
        <div key={f.id} className="kj-fix"><p className="kj-line" title={f.problem}>{f.problem}</p><b className="kj-line" title={f.fix}>{f.fix}</b>
          <details><summary>{f.proof.includes("Tapi") || f.proof.includes("Yang ikut") ? "Rincian: ada akibat lain" : "Rincian"}</summary><p>{f.problem}. {f.proof}</p></details>
          {f.apply && <button type="button" className="s2-btn" onClick={() => void apply(f)}>Terapkan</button>}</div>
      ))}</Section></div>}
      {undo && <p className="s2-note" role="status">Diterapkan: {undo.label}. <button type="button" className="s2-link" onClick={() => { void undo.run(); setUndo(null); }}>Urungkan</button></p>}
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
      <SignOff study={study} save={save} />
      {!design.ground && capacityClass(design.dcKwp ?? 0) >= 2 && <Section title="Lembar gambar">
        {SHEETS.filter((x) => x[0] !== "stab" || capacityClass(design.dcKwp ?? 0) >= 3).map(([k, label]) => <Row key={k} label={label} value={SHEET_OF[k]} />)}
        <button type="button" className="s2-btn is-wide" onClick={() => go("cad")}>Buka gambar dan PDF</button>
      </Section>}
      <Section title="Terkait">
        <button type="button" className="s2-link" onClick={() => go("sld")}>Diagram SLD</button>
        <button type="button" className="s2-link" onClick={() => go("cable")}>Ukuran dan panjang kabel</button>
        <button type="button" className="s2-link" onClick={() => go("protection")}>Proteksi dan pembumian</button>
      </Section>
      <Fold title="Batas yang dipakai">
        <ul className="kj-sources">{LIMIT_LIST.map((l) => <li key={l.what}>{l.what}: <b>{l.value}</b><small>{l.source.title}, {l.source.clause}</small></li>)}</ul>
      </Fold>
      <Fold title="Tidak dihitung di sini" state={`${study.notCovered.length} hal`}><ul className="kj-sources">{study.notCovered.map((a) => <li key={a}>{a}</li>)}</ul></Fold>
      <Fold title="Anggapan" state={`${study.assumed.length} hal`}><ul className="kj-sources">{study.assumed.map((a) => <li key={a}>{a}</li>)}</ul></Fold>
    </>}>
      <Title end={!study.signed && <NotSigned>Belum diperiksa ahli</NotSigned>} sub={asked.length ? `PLTS ${num(design.dcKwp ?? 0, 1)} kWp: yang diminta Permen ESDM 2/2024 untuk kapasitas ini.` : `PLTS ${num(design.dcKwp ?? 0, 1)} kWp: di bawah 100 kWp, Permen ESDM 2/2024 tidak meminta kajian ini.`}>Kajian PLN</Title>
      <div>{shown.map((r) => {
        const Icon = ICON[r.state];
        return (
          <div key={r.id} className="kj-req">
            <b>{r.label}</b>
            <span className={`kj-state is-${r.state}`}><Icon size={14} aria-hidden="true" />{STATE_LABEL[r.state]}</span>
            <div className="kj-why">
              {r.state !== "data" ? <p>{r.note}</p>
                : r.gaps.length === 1 ? <p><Gaps list={r.gaps} act={act} none={none} /></p>
                  : <Fold title={count(r.gaps.length)} state={`${r.gaps[0].text}, …`}><p><Gaps list={r.gaps} act={act} none={none} /></p></Fold>}
              {r.fails > 0 && <em>{r.fails} hasil melewati batas</em>}
            </div>
            {r.state === "data" && r.gap ? <button type="button" className="s2-btn" onClick={() => act(r.gap!)}>{r.gap.to ? "Buka" : "Isi"}</button>
              : r.stale ? <button type="button" className="s2-btn" onClick={() => void save({ docFor: { ...site.docFor, [r.stale!]: study.key } }).then(setError)}>Masih berlaku</button>
              : (r.state === "ahli" || r.state === "batas") && r.id !== "stab" ? <button type="button" className="s2-btn" onClick={() => see(r)}>Lihat hasil</button>
                : r.id === "stab" && r.state === "ahli" ? <button type="button" className="s2-btn" onClick={() => go("cad")}>Buka paket</button> : <span />}
          </div>
        );
      })}</div>

      <PlnAsk data={data} />
      {solvedAtOpen && diagramBlock}
      <MissingFields data={data} held={held} now={missing} keys={keys} fields={fields} act={act} none={none} />
      {!solvedAtOpen && diagramBlock}
      <Harm study={study} toMissing={toMissing} />

      <div className="kj-inputs">
        <Fold title={`Semua isian (${fields.length})`} state={`${fields.filter((f) => filled(site, f.key)).length} dari ${fields.length} terisi`}>
          {groups.map((g) => {
            const rest = (g.fields as Field[]).filter((f) => !keys.first.has(f.key) && !keys.later.has(f.key));
            return rest.length ? <div key={g.id} className="kj-group"><h3>{g.title}</h3><SiteFields data={data} fields={rest} />{g.id === "beban" && <MeterNote load={data.load} />}</div> : null;
          })}
        </Fold>
      </div>
    </Screen>
  );
}

/** What is missing, each a way to its field. */
function Gaps({ list, act, none }: { list: readonly Gap[]; act: (g: Gap) => void; none: () => void }) {
  return <>{list.map((m, i) => <span key={m.text}>{i > 0 && ", "}<button type="button" className="s2-link" onClick={() => act(m)}>{m.text}</button>
    {m.key === "capKvar" && !m.clash && <> (<button type="button" className="s2-link" onClick={none}>Tidak ada kapasitor bank</button>)</>}</span>)}</>;
}

const MeterNote = ({ load }: { load: StudioData["load"] }) => (load ? <p className="s2-note">Kosong berarti dari data meter: puncak {num(load.peakKw, 0)} kW{load.dayKw !== undefined ? `, siang ${num(load.dayKw, 0)} kW, siang terendah ${num(load.dayMinKw ?? NaN, 0)} kW` : ""}.</p> : null);

/** Only what the study lacks, by who has it. What gets filled stays where it is until the screen is opened again. */
function MissingFields({ data, held, now, keys, fields, act, none }: { data: StudioData; held: Held; now: Missing[]; keys: ReturnType<typeof fieldKeys>; fields: Field[]; act: (g: Gap) => void; none: () => void }) {
  if (!held.first.length && !held.later.length) return null;
  const open = new Set(now.map((m) => m.id));
  const part = (title: string, items: Missing[], own: Set<SiteKey>, id: string) => {
    const inputs = [...new Set(items.flatMap((m) => (m.gap.key && own.has(m.gap.key) ? [m.gap.key] : [])))].flatMap((k) => fields.filter((f) => f.key === k));
    // Said beside the fields: what has no field here, and what a field's name alone does not say.
    const notes = items.filter((m) => !inputs.some((f) => f.key === m.gap.key && m.gap.text.startsWith(f.label)));
    const left = items.filter((m) => open.has(m.id)).length;
    return (
      <div key={id} className="kj-group">
        <h3>{title}<span className={left ? "is-warn" : undefined}>{left ? `${left} kurang` : "sudah diisi"}</span></h3>
        {inputs.length > 0 && <SiteFields data={data} fields={inputs} />}
        {inputs.some((f) => f.key === "capKvar") && data.design.site.capKvar === undefined && <p className="s2-note"><button type="button" className="s2-link" onClick={none}>Tidak ada kapasitor bank</button></p>}
        {inputs.some((f) => f.key.startsWith("load")) && <MeterNote load={data.load} />}
        {notes.length > 0 && <ul className="kj-notes">{notes.map((m) => <li key={m.id} className={open.has(m.id) ? undefined : "is-done"}><button type="button" className="s2-link" onClick={() => act(m.gap)}>{m.gap.text}</button></li>)}</ul>}
      </div>
    );
  };
  return (
    <div id="kj-missing" className="kj-inputs kj-missing">
      <Section title={now.length ? `Yang masih kurang (${now.length})` : "Isian sudah lengkap"}>
        {bySource(held.first).map((g) => part(SOURCES[g.source], g.items, keys.first, g.source))}
        {held.later.length > 0 && part("Muncul sesudah isian tadi", held.later, keys.later, "later")}
      </Section>
    </div>
  );
}

/** How many fixes there are for what is on screen, and the first of them; the rest are beside. */
function Fixes({ list }: { list: Suggestion[] }) {
  if (!list.length) return null;
  return (
    <p className="kj-worst"><TriangleAlert size={14} aria-hidden="true" /><span><b>{list.length} saran perbaikan.</b> {list[0].problem}: {list[0].fix}.</span>
      <button type="button" className="s2-link" onClick={() => document.getElementById("kj-fixes")?.scrollIntoView({ block: "start" })}>Lihat semua</button></p>
  );
}

/** The numbers and the formula behind one element of the diagram. */
function Picked({ study, id, flow, current, fault, go }: { study: Study; id: string; flow: Flow | null; current?: CaseResult; fault: boolean; go: (m: ModuleId) => void }) {
  const [kind, nodeId] = [id.slice(0, 1), id.slice(2)];
  const n = study.net.nodes.find((x) => x.id === nodeId);
  if (!n) return null;
  const f = n.feed, b = flow?.buses.get(n.id), sc = study.sc?.get(n.id), seen = current?.range?.get(n.id), { basis } = study;
  const range = seen ?? (b ? { vMin: b.vPct, vMax: b.vPct, loadingPct: b.loadingPct, busbarPct: b.busbarPct } : undefined);
  const title = kind === "e" && f ? f.name : n.label;
  return (
    <Section title={title} end={<button type="button" className="s2-link" onClick={() => go(f?.kind === "cable" ? "cable" : "sld")}>{f?.kind === "cable" ? "Buka kabel" : "Buka SLD"}</button>}>
      {kind === "e" && f ? <>
        {f.detail && <Row label="Data" value={f.detail} />}
        <Row label="R dan X" value={`${num(f.r * 1000, 2)} mΩ dan ${num(f.x * 1000, 2)} mΩ`} />
        {b && <><Row label="Arus" value={`${num(b.amps, 1)} A`} /><Row label="Daya" value={`P ${num(b.p, 1)} kW, Q ${num(b.q, 1)} kvar`} /><Row label="Rugi" value={`${num(b.lossKw, 2)} kW`} /></>}
        {b && b.loadingPct !== null && <Row label={f.amp ? `Beban, dari kemampuan ${num(f.amp, 0)} A` : `Beban, dari ${num(f.kva ?? 0, 0)} kVA`} value={`${beside(b.loadingPct, 1, 100)} %`} tone={tone(atMost(range!.loadingPct, 100, basis.flow))} />}
        {f.ampNote && <p className="s2-note">{f.ampNote}</p>}
        <p className="s2-note">Aliran daya: V ujung = V pangkal − √3 · I · (R cos φ + X sin φ), diulang sampai tetap. I = S / (√3 · V).</p>
      </> : <>
        {b && !fault && <><Row label="Tegangan" value={`${beside(b.vPct, 2, V_MIN_PCT, V_MAX_PCT)} % dari ${num(n.kind === "mv" ? MV_VOLTS : study.net.volts, 0)} V`} tone={tone(voltVerdict(range, basis.flow))} />
          {range && range.vMax - range.vMin > 0.05 && <Row label="Di semua tegangan sumber" value={`${beside(range.vMin, 1, V_MIN_PCT, V_MAX_PCT)} sampai ${beside(range.vMax, 1, V_MIN_PCT, V_MAX_PCT)} %`} />}
          {b.busbarPct !== null && <Row label={`Busbar, dari ${num(n.busbarA!, 0)} A`} value={`${beside(b.busbarPct, 1, 100)} %`} tone={tone(atMost(range!.busbarPct, 100, basis.flow))} />}</>}
        {sc?.ik3 ? <><Row label="Hubung singkat tiga fase" value={`${study.scComplete ? "" : "≥ "}${beside(sc.ik3, 2, n.icuKa, n.icwKa)} kA`} />
          <Row label="Dari jaringan dan inverter" value={`${num(sc.grid ?? 0, 2)} kA + ${num(sc.inverters, 2)} kA`} />
          {sc.ik1 ? <Row label="Satu fase minimum" value={`${num(sc.ik1, 2)} kA`} /> : null}
          <Row label="Impedansi sampai titik ini" value={`${num(Math.hypot(sc.z.r, sc.z.x) * 1000, 2)} mΩ`} />
          {sc.ip !== null && <Row label="Arus puncak" value={`${beside(sc.ip, 1, n.ipkKa)} kA`} />}
          {n.icuKa && <Row label={`Icu pemutus ${num(n.icuKa, 1)} kA`} value={VERDICT[atMost(sc.ik3, n.icuKa, basis.fault)]} tone={tone(atMost(sc.ik3, n.icuKa, basis.fault))} />}
          {n.icwKa && <Row label={`Icw busbar ${num(n.icwKa, 1)} kA`} value={VERDICT[atMost(sc.ik3, n.icwKa, basis.fault)]} tone={tone(atMost(sc.ik3, n.icwKa, basis.fault))} />}
          {n.ipkKa && <Row label={`Ipk busbar ${num(n.ipkKa, 1)} kA`} value={VERDICT[atMost(sc.ip, n.ipkKa, basis.fault)]} tone={tone(atMost(sc.ip, n.ipkKa, basis.fault))} />}
          <p className="s2-note">IEC 60909: I&quot;k3 = c · Un / (√3 · |Zk|), c = 1,05. Inverter menambah arus gangguan datasheetnya.{study.nets.length > 1 && study.from.has(n.id) ? ` Yang menentukan di sini: ${study.from.get(n.id)}.` : ""}</p></>
          : <p className="s2-note">{VERDICT.belum} di titik ini.</p>}
      </>}
    </Section>
  );
}

function Results({ study, flow, fault }: { study: Study; flow: Flow | null; fault: boolean }) {
  if (fault) {
    const rows = study.net.nodes.filter((n) => study.sc?.get(n.id)?.ik3);
    return (
      <Fold title="Tabel hubung singkat" state={`${rows.length} titik`}>
        <Table label="Arus hubung singkat per titik" empty={VERDICT.belum} rows={rows} rowKey={(n) => n.id} cols={[
          { head: "Titik", cell: (n) => n.label },
          { head: "Tiga fase (kA)", right: true, cell: (n) => `${study.scComplete ? "" : "≥ "}${beside(study.sc!.get(n.id)!.ik3!, 2, n.icuKa, n.icwKa)}` },
          { head: "Satu fase min (kA)", right: true, cell: (n) => (study.sc!.get(n.id)!.ik1 ? num(study.sc!.get(n.id)!.ik1!, 2) : "-") },
          { head: "Icu (kA)", right: true, cell: (n) => (n.icuKa ? num(n.icuKa, 1) : "-") },
          { head: "Icw (kA)", right: true, cell: (n) => (n.icwKa ? num(n.icwKa, 1) : "-") },
          { head: "Puncak (kA)", right: true, cell: (n) => { const v = study.sc!.get(n.id)!.ip; return v === null ? "-" : beside(v, 1, n.ipkKa); } },
          { head: "Ipk (kA)", right: true, cell: (n) => (n.ipkKa ? num(n.ipkKa, 1) : "-") },
          { head: "Hasil", cell: (n) => (n.kind === "main" || n.kind === "acdb" ? VERDICT[faultVerdict(n, study.sc!.get(n.id), study.basis.fault)] : "-") },
        ]} />
      </Fold>
    );
  }
  return (
    <Fold title="Tabel aliran daya" state={flow ? `${study.net.nodes.length} titik` : VERDICT.belum}>
      <Table label="Tegangan dan beban per titik" empty={VERDICT.belum} rows={flow ? study.net.nodes : []} rowKey={(n) => n.id} cols={[
        { head: "Titik", cell: (n) => n.label },
        { head: "Tegangan (%)", right: true, cell: (n) => beside(flow!.buses.get(n.id)!.vPct, 1, V_MIN_PCT, V_MAX_PCT) },
        { head: "Arus (A)", right: true, cell: (n) => (n.feed ? num(flow!.buses.get(n.id)!.amps, 0) : "-") },
        { head: "P (kW)", right: true, cell: (n) => num(flow!.buses.get(n.id)!.p, 1) },
        { head: "Q (kvar)", right: true, cell: (n) => num(flow!.buses.get(n.id)!.q, 1) },
        { head: "Beban (%)", right: true, cell: (n) => { const v = flow!.buses.get(n.id)!.loadingPct; return v === null ? "-" : beside(v, 0, 100); } },
      ]} />
    </Fold>
  );
}

/** Current per order against its limit. */
function Harm({ study, toMissing }: { study: Study; toMissing: () => void }) {
  const h = study.harm, orders = h?.orders ?? [], total = totalVerdicts(study), { tdd } = study, gaps = study.basis.harm.gaps;
  const pct = (v: number | null, limit: number) => (v === null ? (h?.resonant ? "Resonansi" : VERDICT.belum) : `${beside(v, 2, limit)} %`);
  return (
    <div id="kj-harm"><Section title="Harmonisa di titik sambung">
      {gaps.length > 0 && <p className="s2-note is-warn">{orders.length ? `${VERDICT.belum} lolos` : VERDICT.belum}: <button type="button" className="s2-link" onClick={toMissing}>{count(gaps.length)}</button>.</p>}
      {study.thdOnly && <p className="s2-note">Hanya THDi {num(study.thdOnly.thdPct, 2)} % yang diketahui. TDD, batas tiap orde, distorsi tegangan dan resonansi belum bisa dihitung tanpa spektrum.</p>}
      {orders.length > 0 && <>
        <HarmonicsChart orders={orders} ilA={study.ilA} />
        <Row label={`TDD terburuk (batas ${TDD_MAX_PCT} %)`} value={`${pct(tdd.worstPct, TDD_MAX_PCT)}, ${VERDICT[total.tdd]}`} tone={tone(total.tdd)} />
        {tdd.rows.map((r) => <Row key={r.label} label={r.label} value={pct(r.pct, TDD_MAX_PCT)} />)}
        <p className="s2-note">Yang terburuk: {tdd.by}. Aturan tidak menetapkan arus mana yang dipakai untuk TDD.</p>
        <Row label={`Distorsi tegangan total (batas ${THDV_MAX_PCT} %)`} value={`${pct(h!.thdvPct, THDV_MAX_PCT)}, ${VERDICT[total.thdv]}`} tone={tone(total.thdv)} />
        {study.warnings.map((w) => <p key={w} className="s2-note is-warn">{w}</p>)}
        {h!.resonances.map((r) => <Row key={r.kvar} label={`Resonansi, kapasitor ${num(r.kvar, 0)} kvar`} value={`sekitar orde ${num(r.order, 1)}`} tone="warn" />)}
      </>}
    </Section></div>
  );
}

/** The engineer's signature. It names what was looked at, and lapses when that changes. */
function SignOff({ study, save }: { study: Study; save: (p: Partial<SiteData>) => Promise<string | null> }) {
  const [name, setName] = useState(""), [no, setNo] = useState(""), [error, setError] = useState<string | null>(null);
  const gap = study.open[0];
  if (study.signed) return (
    <Section title="Pemeriksaan ahli">
      <Row label="Diperiksa" value={study.signed.name} tone="ok" /><Row label="Sertifikat" value={study.signed.no} /><Row label="Tanggal" value={study.signed.at} />
      <p className="s2-note">Berlaku selama hasil hitungan tidak berubah.</p>
      {study.findings.length > 0 && <p className="s2-note is-warn">Ada {study.findings.length} hasil yang melewati batas.</p>}
      <button type="button" className="s2-link" onClick={() => void save({ engSign: undefined })}>Cabut tanda tangan</button>
    </Section>
  );
  return (
    <Section title="Pemeriksaan ahli">
      {study.lapsed && <p className="s2-note is-warn">Data berubah sejak diperiksa. Tanda tangan lama tidak berlaku lagi.</p>}
      <p className="s2-note">Lembar tertulis &quot;belum diperiksa ahli&quot; sampai ahli teknik tenaga listrik menandatangani hasil ini.</p>
      {gap ? <p className="s2-note">Bisa ditandatangani setelah hitungan lengkap. {gap.key || gap.to ? "Yang kurang ada di daftar isian halaman ini." : `${gap.text}.`}</p> : <>
        <label className="s2-field"><span>Nama ahli pemeriksa</span><input className="s2-input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="s2-field"><span>Nomor sertifikat kompetensi</span><input className="s2-input" value={no} onChange={(e) => setNo(e.target.value)} /></label>
        <button type="button" className="s2-btn is-wide" disabled={!name.trim() || !no.trim()} onClick={async () => setError(await save({ engSign: { name: name.trim(), no: no.trim(), at: new Date().toISOString().slice(0, 10), key: study.key } }))}>Saya sudah memeriksa hasil ini</button>
      </>}
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </Section>
  );
}
