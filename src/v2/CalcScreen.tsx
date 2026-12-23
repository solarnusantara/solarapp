import { useEffect, useMemo, useRef, useState } from "react";
import { Printer } from "lucide-react";
import EngineRunPanel from "../engine/EngineRunPanel";
import { engineNote } from "../engine/designKey";
import { moduleCountMismatch } from "../engine/moduleCount";
import { EMPTY_ENGINE_INPUTS, type EngineInputs } from "../engine/types/local";
import EngineeringCalc from "../reports/EngineeringCalc";
import ProductionReport from "../reports/ProductionReport";
import { useReportData } from "../reports/useReportData";
import "../reports/reports.css";
import { Empty, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

type View = "production" | "calc" | "run";
const VIEWS: Array<[View, string]> = [["production", "Laporan produksi"], ["calc", "Perhitungan teknik"], ["run", "Hitung"]];

/** Production report and engineering calculation. They print results of the full engine only; without a run there is nothing to print. */
export default function CalcScreen({ data: d }: { data: StudioData }) {
  const { project, layout, session, design } = d, id = project?.id ?? null;
  const [view, setView] = useState<View>("production");
  const calc = view === "calc", acKw = design.solution?.acNameplateKw;
  const data = useReportData(id, { hourly: view !== "run", sun: calc, shade: calc, iso: calc });
  const busy = [data.engine, data.layout, data.hourly, data.sun, data.shade, data.iso].some((s) => s.status === "loading");
  // Typing must not wait for the shared document, so the form keeps its own copy and saves behind it.
  const [draft, setDraft] = useState<EngineInputs | null>(null);
  const inputs = useMemo<EngineInputs>(() => {
    const saved = { ...EMPTY_ENGINE_INPUTS, ...layout?.engine_inputs };
    return draft ?? { ...saved, inverter_ac_kw: saved.inverter_ac_kw === "" && acKw ? acKw : saved.inverter_ac_kw };
  }, [draft, layout, acKw]);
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
    document.title = `Sonus Studio - ${project?.name ?? "Proyek"} - ${calc ? "Perhitungan teknik" : "Laporan produksi"}`;
    window.print();
    document.title = before;
  };
  return (
    <Screen label="Perhitungan">
      <div className="s2-calc-bar no-print">
        <Title sub="Dari simulasi 8.760 jam dengan modul, inverter, dan string proyek ini.">Perhitungan</Title>
        <div className="s2-toggle" role="group" aria-label="Tampilan">{VIEWS.map(([k, label]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => open(k)}>{label}</button>)}</div>
        {view !== "run" && data.result && <button type="button" className="s2-btn is-primary" disabled={busy} onClick={print}><Printer size={15} aria-hidden="true" />{busy ? "Memuat data" : "Simpan PDF"}</button>}
      </div>
      {view === "run" ? (
        !layout || !project ? <Empty title="Layout belum ada" body="Gambar modul di layout lebih dulu." />
          : <Section title="Jalankan perhitungan"><EngineRunPanel projectId={project.id} projectName={project.name} layout={layout} inputs={inputs} onInputs={setDraft} section="all" /></Section>
      ) : data.engine.status === "loading" ? <Empty title="Memuat hasil" body="Mengambil hasil perhitungan terakhir." />
        : !data.result ? (data.engine.status === "empty"
          ? <Empty title="Belum dihitung" body="Laporan ini hanya memuat hasil perhitungan proyek ini. Pilih modul dan inverter, lalu jalankan." action={<button type="button" className="s2-btn is-primary" onClick={() => setView("run")}>Hitung</button>} />
          : <Empty title="Hasil tidak bisa dimuat" body={data.engine.message ?? "Server perhitungan tidak menjawab."} action={<button type="button" className="s2-btn" onClick={data.reload}>Coba lagi</button>} />)
        : <div className="rpt-root" data-report-ready={busy ? "false" : "true"}>
            {stale && <p className="rpt-notice is-warn no-print" role="alert">{stale.message}</p>}
            {calc ? <EngineeringCalc data={data} projectId={id} project={project} /> : <ProductionReport data={data} projectId={id} project={project} />}
          </div>}
    </Screen>
  );
}
