import { useEffect, useMemo, useRef, useState } from "react";
import { Printer } from "lucide-react";
import EngineRunPanel from "../engine/EngineRunPanel";
import { engineNote } from "../engine/designKey";
import { moduleCountMismatch } from "../engine/moduleCount";
import { autoInputs, ownInputs, sameModel, withAuto, type FoundParts } from "../engine/autoInputs";
import { searchComponents } from "../engine/client";
import { EMPTY_ENGINE_INPUTS, type EngineInputs } from "../engine/types/local";
import * as api from "../api";
import { useFullEngine } from "./account";
import type { ModuleId } from "./steps";
import { readEconomics } from "./stored";
import EngineeringCalc from "../reports/EngineeringCalc";
import ProductionReport from "../reports/ProductionReport";
import { useReportData } from "../reports/useReportData";
import "../reports/reports.css";
import { Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import { num } from "./format";
import { useBrand } from "./account";

type View = "production" | "calc" | "run";
const VIEWS: Array<[View, string]> = [["production", "Laporan produksi"], ["calc", "Perhitungan teknik"], ["run", "Hitung"]];

/** Production report and engineering calculation. They print results of the full engine only; without a run there is nothing to print. */
/** The project's module and inverter in the library of the calculation. */
function useParts(module: [string, number] | null, inverter: [string, number] | null, on: boolean): FoundParts {
  const [found, setFound] = useState<FoundParts>({ module: null, inverter: null, done: false }), key = JSON.stringify([module, inverter]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setFound({ module: null, inverter: null, done: false });
    // The search looks for the text as it is written, so the first part of a model name finds more than all of it.
    const find = async (kind: "module" | "inverter", p: [string, number] | null) => (p ? sameModel(await searchComponents({ q: p[0].split(/[\s-]+/).slice(0, 2).join("-"), kind, limit: 50 }).catch(() => []), kind, p[0], p[1]) : null);
    void Promise.all([find("module", module), find("inverter", inverter)]).then(([m, i]) => { if (live) setFound({ module: m, inverter: i, done: true }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  return found;
}

type Props = { data: StudioData; go: (m: ModuleId) => void };

/** Without a place of its own in the engine, an account from outside would share the runs of every client. */
export default function CalcScreen(p: Props) {
  const full = useFullEngine();
  // The calculation knows only string inverters: for microinverters it would draw one nobody has.
  if (p.data.design.micro) return (
    <Screen label="Perhitungan"><Title>Perhitungan</Title>
      <Empty title="Tidak bisa dihitung untuk mikroinverter" body="Perhitungan penuh hanya mengenal inverter string. Hitungan listrik mikroinverter ada di lembar EL-004 dan di Laporan."
        action={<button type="button" className="s2-btn is-primary" onClick={() => p.go("report")}>Buka Laporan</button>} />
    </Screen>
  );
  if (full) return <Full {...p} />;
  return (
    <Screen label="Perhitungan"><Title>Perhitungan</Title>
      <Empty title="Belum dibuka untuk akun perusahaan luar" body="Laporan produksi dan perhitungan teknik lengkap baru tersedia untuk tim Sonus. Energi per jam, rugi-rugi, nilai P dan pemeriksaan string proyek ini sudah ada di Energi, Listrik dan Laporan."
        action={<button type="button" className="s2-btn is-primary" onClick={() => p.go("energy")}>Buka Energi</button>} />
    </Screen>
  );
}

function Full({ data: d, go }: Props) {
  const { project, layout, session, design } = d, id = project?.id ?? null;
  const [view, setView] = useState<View>("production");
  const calc = view === "calc";
  const brand = useBrand();
  const data = useReportData(id, { hourly: view !== "run", sun: calc, shade: calc, iso: calc });
  const busy = [data.engine, data.layout, data.hourly, data.sun, data.shade, data.iso].some((s) => s.status === "loading");
  // Typing must not wait for the shared document, so the form keeps its own copy and saves behind it.
  const [draft, setDraft] = useState<EngineInputs | null>(null);
  const [customer, setCustomer] = useState<{ bills: api.PowerCalculatorData | null; economics: api.EconomicsData | null }>({ bills: null, economics: null });
  useEffect(() => {
    let live = true;
    if (id && view === "run") void Promise.all([api.fetchProjectCalculator(id), readEconomics(id).catch(() => null)]).then(([bills, economics]) => { if (live) setCustomer({ bills, economics }); });
    return () => { live = false; };
  }, [id, view]);
  const inv = design.solution?.inverter, parts = useParts(design.module ? [design.module.model, design.module.powerWp] : null, inv ? [inv.model, inv.ratedPowerKw * 1000] : null, view === "run");
  const saved = useMemo<EngineInputs>(() => draft ?? { ...EMPTY_ENGINE_INPUTS, ...layout?.engine_inputs }, [draft, layout]);
  const auto = useMemo(() => autoInputs({ design, ...customer, parts, saved }), [design, customer, parts, saved]);
  const inputs = useMemo(() => withAuto(saved, auto.values), [saved, auto]);
  const pending = useRef<EngineInputs | null>(null), sess = useRef(session);
  sess.current = session;
  const flush = useRef(() => {
    const next = pending.current;
    pending.current = null;
    if (next) void sess.current?.patch((doc: any) => ({ ...doc, engine_inputs: next }));
  }).current;
  useEffect(() => {
    if (!draft) return;
    pending.current = draft;
    const t = setTimeout(flush, 600);
    return () => clearTimeout(t);
  }, [draft, flush]);
  useEffect(() => flush, [flush]);

  const open = (v: View) => { if (view === "run" && v !== "run") data.reload(); setView(v); };
  const note = engineNote(data.result, layout), stale = note ? { message: `${note.title}. ${note.body}` } : moduleCountMismatch(design.modules, data.result);
  const print = () => {
    const before = document.title;
    // the title becomes the PDF file name: an outside company never gets ours on it
    document.title = [brand ? brand.name : "Sonus Studio", project?.name ?? "Proyek", calc ? "Perhitungan teknik" : "Laporan produksi"].filter(Boolean).join(" - ");
    window.print();
    document.title = before;
  };
  return (
    <Screen label="Perhitungan">
      <div className="s2-calc-bar no-print">
        <Title sub="Dari simulasi per jam setahun penuh dengan modul, inverter, dan string proyek ini.">Perhitungan</Title>
        <div className="s2-toggle" role="group" aria-label="Tampilan">{VIEWS.map(([k, label]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => open(k)}>{label}</button>)}</div>
        {view !== "run" && data.result && !note && <button type="button" className="s2-btn is-primary" disabled={busy} onClick={print}><Printer size={15} aria-hidden="true" />{busy ? "Memuat data" : "Simpan PDF"}</button>}
      </div>
      {view === "run" ? (
        !layout || !project ? <Empty title="Layout belum ada" body="Gambar modul di layout lebih dulu." />
          : <Section title="Jalankan perhitungan">
              {auto.missing.length > 0 && <div className="s2-next" role="status"><span>Masih perlu: {auto.missing.map((m) => m.text).join(". ")}.</span>
                {[...new Set(auto.missing.map((m) => m.to))].map((to) => to && <button key={to} type="button" className="s2-btn" onClick={() => go(to)}>{{ calculator: "Isi data pelanggan", economics: "Isi capex", string: "Ganti inverter", layout: "Ganti modul" }[to]}</button>)}</div>}
              {auto.fields.length > 0 && <details className="s2-auto"><summary>{num(auto.fields.length)} input terisi otomatis dari proyek</summary>{auto.fields.map((f) => <Row key={f.label} label={`${f.label} · ${f.from}`} value={f.value} />)}</details>}
              <EngineRunPanel onDone={d.retry} tucked={parts.done && !auto.missing.length} projectId={project.id} projectName={project.name} layout={layout} inputs={inputs} onInputs={(n) => setDraft(ownInputs(n, auto.values))} section="all" /></Section>
      ) : data.engine.status === "loading" ? <Empty title="Memuat hasil" body="Mengambil hasil perhitungan terakhir." />
        : !data.result ? (data.engine.status === "empty"
          ? <Empty title="Belum dihitung" body="Laporan ini hanya memuat hasil perhitungan proyek ini. Pilih modul dan inverter, lalu jalankan." action={<button type="button" className="s2-btn is-primary" onClick={() => setView("run")}>Hitung</button>} />
          : <Empty title="Hasil tidak bisa dimuat" body={data.engine.message ?? "Server perhitungan tidak menjawab."} action={<button type="button" className="s2-btn" onClick={data.reload}>Coba lagi</button>} />)
        : note ? <Empty title={note.title} body={note.body} action={<button type="button" className="s2-btn is-primary" onClick={() => setView("run")}>Hitung ulang</button>} />
        : <div className="rpt-root" data-report-ready={busy ? "false" : "true"}>
            {stale && <p className="rpt-notice is-warn no-print" role="alert">{stale.message}</p>}
            {calc ? <EngineeringCalc data={data} projectId={id} project={project} /> : <ProductionReport data={data} projectId={id} project={project} />}
          </div>}
    </Screen>
  );
}
