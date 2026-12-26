// The electrical pages of a microinverter plant, and the report of one that has no energy yet: without the datasheet
// efficiency there is no energy, so nothing about energy or money is printed.
import { useRef, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { fitScale, type Plan } from "./drawings";
import { PlanDrawing } from "./DrawingsScreen";
import { num } from "./format";
import { printDocument } from "./print";
import { reportMeta } from "./report";
import { CSS } from "./ReportScreen";
import { Screen, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const NO_ENERGY = "Energi tahunan, ekonomi dan P90 belum dihitung. Lihat daftar belum final.";
const Grid = ({ head, rows }: { head: string[]; rows: string[][] }) => <table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table>;

/** The electrical side of a microinverter plant: the system and its checks, then the AC branches. */
export function microElectrical(d: StudioData["design"], meta: ReturnType<typeof reportMeta>): Array<{ title: string; body: ReactNode }> {
  const m = d.micro!;
  const v = (x: number | null, k: number, u: string) => (x === null ? "belum ada" : `${num(x, k)} ${u}`);
  const parts: typeof m.branches[] = [];
  for (let i = 0; i < m.branches.length; i += 30) parts.push(m.branches.slice(i, i + 30));
  return [
    { title: "Listrik", body: <>
      <h1>Listrik</h1><p className="sub">Mikroinverter{m.model ? ` ${m.model}` : ""}</p>
      <h2>Sistem</h2><Grid head={["Hal", "Nilai"]} rows={[["Kapasitas DC", `${num(d.dcKwp, 1)} kWp`], ["Kapasitas AC", v(m.acKw, 1, "kW")], ["Modul", num(d.modules)], ["Mikroinverter", `${num(m.units.length)} unit${m.model ? `, ${m.model}` : ""}`], ["Cabang AC", `${num(m.branches.length)}, paling banyak ${num(m.size)} unit`], ["Kabel ACDB ke LVMDP", m.service ? `${m.service.runs > 1 ? `${m.service.runs} × ` : ""}${m.service.cable.label}, ${num(m.service.lengthM, 1)} m` : "perlu data"], ["Panel AC", m.threePhase === null ? "jumlah fasa belum dipilih" : m.threePhase ? "3 fasa" : "1 fasa"], ["Status", `${meta.status}${meta.rev ? `, revisi ${meta.rev}` : ""}`]]} />
      <h2>Pemeriksaan</h2><Grid head={["Hal", "Hasil", "Keterangan"]} rows={m.checks.map((c) => [c.label, c.status === "pass" ? "Lolos" : c.status === "fail" ? "Tidak lolos" : "Perlu dicek", c.detail])} />
    </> },
    ...parts.map((list, i) => ({ title: "Cabang AC", body: <>
      <h1>Cabang AC{parts.length > 1 ? `, bagian ${i + 1}` : ""}</h1><div style={{ height: "5mm" }} />
      <Grid head={["Cabang", "Unit", "Arus", "MCB", "Panjang", "Kabel", "Drop"]} rows={list.map((b) => [`QB${b.no}`, num(b.units.length), v(b.currentA, 1, "A"), v(b.breakerA, 0, "A"), v(b.runM, 0, "m"), b.cable?.label ?? "belum ada", v(b.dropPct, 2, "%")])} />
    </> })),
  ];
}

export default function MicroReport({ data, plan }: { data: StudioData; plan: Plan }) {
  const d = data.design, m = d.micro!, project = data.project!, meta = reportMeta(data.layout), sheets = useRef<HTMLDivElement>(null);
  const area = { x: 4, y: 6, w: 158, h: 150 }, scale = fitScale(plan.view, area);
  const electrical = microElectrical(d, meta);
  const pages = [
    <>
      <h1>{project.name}</h1><p className="sub">Laporan desain PLTS {d.ground ? "di atas tanah" : "atap"} dengan mikroinverter</p>
      <p className="open">{NO_ENERGY}</p>
      {data.warnings.length > 0 && <><h2>Belum final</h2><ul>{data.warnings.map((w) => <li key={w.id}><b>{w.title}</b> {w.body}</li>)}</ul></>}
    </>,
    ...electrical.map((p) => p.body),
    <>
      <h1>Tata letak</h1><p className="sub">{num(d.modules)} modul, skala 1:{num(scale)} di A4</p>
      <svg className="dw" viewBox="0 0 178 172" style={{ marginTop: "6mm", height: "172mm" }} role="img" aria-label="Tata letak modul"><PlanDrawing plan={plan} scale={scale} area={area} north={data.layout?.site?.rotationDeg ?? 0} /></svg>
      <p className="note">Jalur tiap cabang ada di lembar PV-002.</p>
    </>,
  ];
  const print = () => printDocument(["Laporan", project.name, meta.rev].filter(Boolean).join(" "), `@page{size:A4;margin:0}body{margin:0}.rp{break-after:page}.rp:last-child{break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${CSS}`, sheets.current?.innerHTML ?? "");
  return (
    <Screen label="Laporan" side={<><button type="button" className="s2-btn is-primary is-wide" onClick={print}><Printer size={14} aria-hidden="true" />Simpan PDF, {pages.length} halaman</button><p className="s2-note">{NO_ENERGY}</p></>}>
      <Title sub="Tanpa angka energi.">Laporan</Title>
      <style>{CSS}</style>
      <div className="s2-report"><div ref={sheets} style={{ display: "grid", gap: 16 }}>
        {pages.map((body, i) => <section className="rp" key={i} aria-label={`Halaman ${i + 1}`}><div className="top"><b>{project.name}</b><span>{meta.no || "Laporan desain PLTS"}</span></div>{body}<div className="foot"><span>Sonus Studio</span><span>{i + 1} dari {pages.length}</span></div></section>)}
      </div></div>
    </Screen>
  );
}
