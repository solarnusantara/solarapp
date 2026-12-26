import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Project } from "../api";
import { evaluate, unfair, type Evaluation } from "./evaluate";
import { num, rupiah } from "./format";
import { Table } from "./ui";

interface Metric { label: string; value: (e: Evaluation) => number | null | undefined; show: (v: number) => string; /** false: only a fact, a difference in percent says nothing. */ diff?: boolean }
const METRICS: Metric[] = [
  { label: "Kapasitas DC", value: (e) => e.design.dcKwp, show: (v) => `${num(v, 1)} kWp`, diff: true },
  { label: "Modul", value: (e) => e.design.modules, show: (v) => num(v), diff: true },
  { label: "Rasio DC/AC", value: (e) => (e.design.solution && e.design.dcKwp ? e.design.dcKwp / e.design.solution.acNameplateKw : null), show: (v) => num(v, 2) },
  { label: "Energi P50 per tahun", value: (e) => e.energy?.p50Kwh, show: (v) => `${num(v / 1000, 1)} MWh`, diff: true },
  { label: "Hasil spesifik", value: (e) => e.energy?.specificYield, show: (v) => `${num(v)} kWh/kWp`, diff: true },
  { label: "PR", value: (e) => e.energy?.prPct, show: (v) => `${num(v, 1)} %` },
  { label: "Terpakai sendiri", value: (e) => e.selfUse && e.selfUse.share * 100, show: (v) => `${num(v, 1)} %` },
  { label: "Capex", value: (e) => e.assumptions?.capexIdr || null, show: rupiah, diff: true },
  { label: "Hemat tahun pertama", value: (e) => e.money?.years[0].savings, show: rupiah, diff: true },
  { label: "Payback", value: (e) => e.money?.paybackYears, show: (v) => `${num(v, 1)} tahun` },
  { label: "NPV", value: (e) => e.money?.npv, show: rupiah },
  { label: "IRR", value: (e) => e.money?.irrPct, show: (v) => `${num(v, 1)} %` },
  { label: "LCOE", value: (e) => e.money?.lcoe, show: (v) => `Rp ${num(v)}/kWh`, diff: true },
];
const WORDS: Array<{ label: string; text: (e: Evaluation) => string }> = [
  { label: "Tipe modul", text: (e) => (e.design.module ? `${e.design.module.manufacturer} ${e.design.module.model}` : "-") },
  { label: "Inverter", text: (e) => e.design.solution?.inverterSummaryLabel ?? "-" },
  { label: "Kemiringan dan arah", text: (e) => (e.design.modules ? `${num(e.design.tilt)}°, azimut ${num(e.design.azimuth)}°` : "-") },
  { label: "Dasar hemat", text: (e) => e.basis ?? "-" },
  { label: "Energi dari", text: (e) => (e.energy ? `${e.energy.engineLabel}, ${e.energy.weather}` : "-") },
];

/** Two to four projects next to each other; the first one picked is the reference. */
export default function Compare({ projects, close, open }: { projects: Project[]; close: () => void; open: (p: Project) => void }) {
  const [all, setAll] = useState<Record<string, Evaluation | string>>({}), ids = projects.map((p) => p.id).join();
  useEffect(() => {
    let live = true;
    setAll({});
    void (async () => { for (const p of projects) { const r = await evaluate(p).catch((e: Error) => e.message); if (!live) return; setAll((s) => ({ ...s, [p.id]: r })); } })();
    return () => { live = false; };
  }, [ids]);
  const of = (p: Project) => { const r = all[p.id]; return typeof r === "object" ? r : null; }, first = of(projects[0]), read = projects.map(of).filter((e): e is Evaluation => !!e);
  const cell = (m: Metric, p: Project) => {
    const e = of(p), v = e && m.value(e), base = first && m.value(first);
    if (v === null || v === undefined || !Number.isFinite(v)) return e || typeof all[p.id] === "string" ? "-" : "...";
    const d = m.diff && e !== first && base ? (v / base - 1) * 100 : null;
    return <>{m.show(v)}{d !== null && <><br /><small className="s2-dim">{d > 0 ? "+" : ""}{num(d, 1)} %</small></>}</>;
  };
  const rows = [...METRICS.map((m) => ({ label: m.label, cell: (p: Project) => cell(m, p) })), ...WORDS.map((w) => ({ label: w.label, cell: (p: Project) => { const e = of(p); return e ? w.text(e) : ""; } }))];
  const notes = [...(read.length === projects.length ? unfair(read) : []), ...projects.flatMap((p) => { const r = all[p.id]; return typeof r === "string" ? [r] : (r?.notes ?? []).map((n) => `${p.name}: ${n}`); })];
  return (
    <section className="s2-panel" aria-label="Perbandingan proyek">
      <div className="s2-toolbar"><b>Perbandingan</b><span role="status">{read.length < projects.length && Object.keys(all).length < projects.length ? `Menghitung ${Object.keys(all).length + 1} dari ${projects.length}` : `Selisih terhadap ${projects[0].name}`}</span>
        <button type="button" className="s2-icon" aria-label="Tutup perbandingan" onClick={close}><X size={14} /></button></div>
      <Table label="Perbandingan proyek" rows={rows} rowKey={(r) => r.label} empty=""
        cols={[{ head: "Hasil", width: "190px", cell: (r) => r.label }, ...projects.map((p) => ({ head: p.name, right: true, cell: (r: (typeof rows)[number]) => r.cell(p) }))]}
        foot={["", ...projects.map((p) => <button key={p.id} type="button" className="s2-link" onClick={() => open(p)}>Buka</button>)]} />
      {notes.length > 0 && <ul className="s2-checks s2-compare-notes">{notes.map((n) => <li key={n}><small>{n}</small></li>)}</ul>}
    </section>
  );
}
