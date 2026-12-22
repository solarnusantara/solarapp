import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { whenRead } from "./whenRead";
import { PAPER_CSS, PlanDrawing } from "./DrawingsScreen";
import { fitScale, planOf } from "./drawings";
import { assumptionsFrom, economics, type Assumptions } from "./economics";
import { inverterRows, type InverterRow } from "./electrical";
import { MONTHS, dateTime, isNum, num, rupiah, shortName, signedPct } from "./format";
import { printDocument } from "./print";
import { REPORT_STATUS, pagesOf, reportMeta, type ReportMeta } from "./report";
import type { ModuleId } from "./steps";
import { readEconomics } from "./stored";
import { Empty, Screen, Section, Title, WarningList } from "./ui";
import type { StudioData } from "./useStudioData";

/** One A4 sheet, the same on screen and in print. */
const CSS = `
.rp{box-sizing:border-box;position:relative;width:210mm;height:296.5mm;padding:16mm 16mm 20mm;overflow:hidden;background:#fff;color:#17201b;font:9.5pt/1.45 Arial,Helvetica,sans-serif;font-variant-numeric:tabular-nums}
.rp *{box-sizing:border-box}.rp h1,.rp h2,.rp p,.rp dl,.rp dd,.rp ul{margin:0;padding:0;font-family:inherit;letter-spacing:0;color:inherit}
.rp h1{font-size:22pt;line-height:1.15;font-weight:700}.rp h2{margin:7mm 0 2mm;font-size:11pt;line-height:1.3;font-weight:700}
.rp .top{display:flex;justify-content:space-between;padding-bottom:2.5mm;margin-bottom:7mm;border-bottom:.3mm solid #17201b;font-size:8.5pt}
.rp .sub{margin-top:1.5mm;font-size:11pt;color:#4a574f}.rp .note{margin-top:2mm;font-size:8.5pt;color:#4a574f}
.rp .foot{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;padding-top:2mm;border-top:.2mm solid #b9c2bc;font-size:8pt;color:#4a574f}
.rp .key{margin:8mm 0 5mm}.rp .key b{font-size:34pt;line-height:1;font-weight:700}.rp .key span{margin-left:2mm;font-size:11pt;color:#4a574f}
.rp .nums{display:grid;grid-template-columns:repeat(4,1fr);border-top:.2mm solid #b9c2bc}.rp .nums div{padding:2.5mm 2mm 2.5mm 0;border-bottom:.2mm solid #b9c2bc}
.rp .nums dt{font-size:8.5pt;color:#4a574f}.rp .nums dd{font-size:12.5pt;font-weight:700}
.rp table{width:100%;border-collapse:collapse;font-size:9pt}.rp th,.rp td{padding:1.35mm 1.5mm 1.35mm 0;border-bottom:.2mm solid #d5dbd7;text-align:left;vertical-align:top;font-weight:400;color:inherit;background:none}
.rp thead th{font-size:8.5pt;color:#4a574f;border-bottom-color:#17201b}.rp .r{text-align:right}.rp .r:not(:last-child){padding-right:4mm}.rp tfoot td,.rp .total td{font-weight:700;border-bottom-color:#17201b}
.rp .two{display:grid;grid-template-columns:1fr 1fr;gap:0 9mm}.rp svg{display:block;width:100%}.rp .bars text{font:3px Arial,sans-serif;fill:#17201b;text-anchor:middle}
.rp .bad{font-weight:700;color:#a3261a}.rp li{margin:0 0 2.2mm;list-style:none}.rp li b{display:block}.rp .open{margin-top:5mm;padding:2.5mm 3mm;border:.3mm solid #17201b}
${PAPER_CSS}`;

type Cell = ReactNode;
const T = ({ head, rows, right = [], total }: { head: string[]; rows: Cell[][]; right?: number[]; total?: Cell[] }) => (
  <table><thead><tr>{head.map((h, i) => <th key={h} className={right.includes(i) ? "r" : undefined}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={right.includes(i) ? "r" : undefined}>{c}</td>)}</tr>)}{total && <tr className="total">{total.map((c, i) => <td key={i} className={right.includes(i) ? "r" : undefined}>{c}</td>)}</tr>}</tbody></table>
);
const Pairs = ({ rows }: { rows: Array<[string, Cell]> }) => <table><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="r">{v}</td></tr>)}</tbody></table>;

function MonthBars({ kwh }: { kwh: Array<number | null> }) {
  const max = Math.max(...kwh.map((v) => v ?? 0), 1);
  return (
    <svg className="bars" viewBox="0 0 178 46" role="img" aria-label="Energi per bulan dalam MWh">
      {kwh.map((v, i) => { const h = ((v ?? 0) / max) * 34, x = i * 15 + 1; return <g key={i}><rect x={x} y={40 - h} width={11} height={h} fill="#2f6fae" /><text x={x + 5.5} y={38.8 - h}>{v === null ? "-" : num(v / 1000, 1)}</text><text x={x + 5.5} y={44.5}>{MONTHS[i]}</text></g>; })}
      <path d="M0 40H178" stroke="#17201b" strokeWidth=".2" />
    </svg>
  );
}

const inverterCells = (r: InverterRow): Cell[] => [r.label, num(r.modules), num(r.strings), num(r.dcKwp, 1), num(r.dcAc, 2), num(r.dcDropPct, 2), r.mppt.some((m) => m.check === "error") ? <span className="bad">String melebihi input</span> : r.unassigned ? `${num(r.unassigned)} modul belum masuk string` : "Lolos"];

export default function ReportScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { project, design: d, energy: e, layout, session, warnings } = data, id = project?.id ?? null;
  const [money, setMoney] = useState<{ id: string; a: Assumptions } | "failed" | null>(null);
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!id) return;
    setMoney(null);
    return whenRead(readEconomics(id), (x) => setMoney({ id, a: assumptionsFrom(x) }), () => setMoney("failed"));
  }, [id, tick]);
  const plan = useMemo(() => planOf(d, layout), [d, layout]);
  const rows = useMemo(() => inverterRows(d), [d]);
  const m = reportMeta(layout), s = d.solution;
  const shown = !!(e && s && plan && project);
  useEffect(() => {
    const el = sheets.current?.parentElement;
    if (!el) return;
    const o = new ResizeObserver(() => { const c = getComputedStyle(el); setZoom(Math.min(1, (el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / 796)); });
    o.observe(el);
    return () => o.disconnect();
  }, [shown]);

  if (!e || !s || !plan || !project) return (
    <Screen label="Laporan"><Title>Laporan</Title>
      {data.energyStatus === "loading" ? <Empty title="Menyiapkan laporan" body="Menunggu energi dari simulasi." />
        : data.energyStatus === "error" ? <Empty title="Energi belum ada" body="Simulasi tidak selesai. Laporan tidak dibuat dengan angka kosong." action={<button type="button" className="s2-btn" onClick={data.retry}>Coba lagi</button>} />
        : <Empty title="Laporan belum bisa dibuat" body="Laporan butuh lokasi dan modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go(d.modules ? "location" : "layout")}>{d.modules ? "Isi lokasi" : "Buka Layout"}</button>} />}
    </Screen>
  );

  const a = money && money !== "failed" && money.id === id ? money.a : null, eco = a && a.capexIdr > 0 ? economics(e.p50Kwh, a) : null;
  const p90 = e.pValues.find((p) => p.p === 90)?.kwh;
  const mwh = (v: number | null | undefined) => (isNum(v) ? `${num(v / 1000, 1)} MWh` : "-");
  const day = (m.date ? new Date(`${m.date}T00:00`) : new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const inv = pagesOf(rows, 12, 34);
  const area = { x: 4, y: 6, w: 158, h: 150 }, scale = fitScale(plan.box, area);
  const segs = pagesOf(d.segments.filter((x) => x.modules), 0, 40).slice(1);
  const planes = d.planes.map((p) => `${num(p.tilt, 1)}° ke ${num(p.azimuth, 0)}°, ${num(p.modules)} modul`);

  const pages: Array<{ title: string; body: ReactNode }> = [];
  pages.push({ title: "Ringkasan", body: <>
    <h1>{project.name}</h1><p className="sub">Laporan desain PLTS {d.ground ? "di atas tanah" : "atap"}</p>
    <p className="note">{[project.client_name, d.address, d.coords && `${num(d.coords.lat, 5)}; ${num(d.coords.lng, 5)}`].filter(Boolean).join(". ")}</p>
    <p className="key"><b>{num(e.p50Kwh / 1000, 1)}</b><span>MWh per tahun, P50</span></p>
    <dl className="nums">{([["Kapasitas DC", `${num(d.dcKwp, 1)} kWp`], ["Kapasitas AC", `${num(s.acNameplateKw, 1)} kW`], ["Hasil spesifik", `${num(e.specificYield, 0)} kWh/kWp`], ["Performance ratio", `${num(e.prPct, 1)} %`], ["Modul", num(d.modules)], ["Inverter", `${num(rows.length)} unit`], ["Energi P90", mwh(p90)], ["Payback", eco && isNum(eco.paybackYears) ? `${num(eco.paybackYears, 1)} tahun` : "-"]] as Array<[string, string]>).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>Energi per bulan, MWh</h2><MonthBars kwh={e.monthlyKwh} />
    <h2>Dokumen</h2>
    <T head={["Nomor", "Revisi", "Status", "Tanggal", "Disiapkan", "Diperiksa", "Disetujui"]} rows={[[m.no || "-", m.rev || "-", m.status, day, m.prepared || "-", m.checked || "-", m.approved || "-"]]} />
    {warnings.length > 0 && <p className="open">{num(warnings.length)} hal belum final dan bisa mengubah angka di laporan ini. Daftarnya di halaman terakhir.</p>}
  </> });
  pages.push({ title: "Energi", body: <>
    <h1>Energi</h1><p className="sub">{e.engineLabel}, cuaca {e.weather}</p>
    <div className="two"><div><h2>Per bulan</h2><T head={["Bulan", "Energi, MWh", "Bagian"]} right={[1, 2]} rows={e.monthlyKwh.map((v, i) => [MONTHS[i], v === null ? "-" : num(v / 1000, 1), v === null ? "-" : `${num((v / e.p50Kwh) * 100, 1)} %`])} total={["Setahun", num(e.p50Kwh / 1000, 1), "100 %"]} /></div>
      <div><h2>Peluang tercapai</h2><T head={["Nilai", "Energi per tahun"]} right={[1]} rows={e.pValues.map((p) => [`P${p.p}`, mwh(p.kwh)])} />
        <p className="note">P90 berarti 9 dari 10 tahun menghasilkan paling sedikit angka ini.{isNum(e.sigmaPct) ? ` Ketidakpastian ${num(e.sigmaPct, 1)} %.` : ""}</p>
        <h2>Radiasi</h2><Pairs rows={[["Bidang datar (GHI)", `${num(e.ghi, 0)} kWh/m²`], ["Bidang modul (POA)", `${num(e.poa, 0)} kWh/m²`]]} /></div></div>
    <h2>Rugi-rugi, dari tahap sebelumnya</h2>
    <T head={["Tahap", "Perubahan", "Asal angka"]} right={[1]} rows={e.losses.map((l) => [l.label, signedPct(l.deltaPct), l.source])} total={["Total terhadap POA", isNum(e.totalLossPct) ? signedPct(-e.totalLossPct) : "-", "100 % dikurangi performance ratio"]} />
  </> });
  pages.push({ title: "Tata letak", body: <>
    <h1>Tata letak</h1><p className="sub">{num(d.modules)} modul, {num(plan.box.w / 1000, 1)} × {num(plan.box.h / 1000, 1)} m, skala 1:{num(scale)} di A4</p>
    <svg className="dw" viewBox="0 0 178 172" style={{ marginTop: "6mm", height: "172mm" }} role="img" aria-label="Tata letak modul"><PlanDrawing plan={plan} sheet="layout" scale={scale} area={area} />
      <g transform={`translate(172 12) rotate(${layout?.site?.rotationDeg ?? 0})`}><path className="f" d="M0 7V-7M-2.5 -3L0 -7L2.5 -3" /><text className="c b" y={-8.5}>U</text></g></svg>
    <h2>Arah modul</h2><Pairs rows={planes.map((p, i) => [`Arah ${i + 1}, kemiringan dan azimut`, p])} />
  </> });
  segs.forEach((g, i) => pages.push({ title: "Segmen", body: <>
    <h1>Segmen{segs.length > 1 ? `, bagian ${i + 1}` : ""}</h1><div style={{ height: "5mm" }} />
    <T head={["Blok", "Nama di desain", "Modul", "Kapasitas, kWp", "Kemiringan", "Azimut"]} right={[2, 3, 4, 5]} rows={g.map((x) => [plan.blocks[d.segments.filter((y) => y.modules).indexOf(x)]?.name ?? "-", shortName(x.name), num(x.modules), num(x.dcKwp, 1), `${num(x.tilt, 1)}°`, `${num(x.azimuth, 1)}°`])} />
  </> }));
  const inverterTable = (list: InverterRow[]) => <T head={["Unit", "Modul", "String", "kWp", "DC/AC", "Drop DC, %", "Pemeriksaan"]} right={[1, 2, 3, 4, 5]} rows={list.map(inverterCells)} />;
  pages.push({ title: "Listrik", body: <>
    <h1>Listrik</h1><p className="sub">{s.inverterSummaryLabel}{d.inverterChosen ? "" : ", saran otomatis yang belum disetujui"}</p>
    <div className="two"><div><h2>Modul</h2><Pairs rows={[["Tipe", d.module ? `${d.module.manufacturer} ${d.module.model}${d.moduleChosen ? "" : ", tebakan yang belum dipilih"}` : "Belum dipilih dari katalog"], ["Daya", `${num(d.moduleWatts)} Wp`], ["Ukuran", `${num(d.moduleWidthMm)} × ${num(d.moduleHeightMm)} mm`], ["Modul per string", num(s.chosenModulesPerString)], ["Voc string, paling dingin", `${num(s.stringVocColdV, 1)} V`], ["Vmp string, paling panas", `${num(s.stringVmpHotV, 1)} V`]]} /></div>
      <div><h2>Inverter</h2><Pairs rows={[["Tipe", s.inverter.model], ["Daya AC", `${num(s.inverter.ratedPowerKw)} kW`], ["Batas tegangan DC", `${num(s.inverter.maxDcVoltageV)} V`], ["Rentang MPPT", `${num(s.inverter.mpptVoltageRangeV[0])} sampai ${num(s.inverter.mpptVoltageRangeV[1])} V`], ["MPPT, input DC", `${num(s.inverter.mpptCount)}, ${num(s.inverter.totalDcInputs)}`], ["Kabel DC, kabel AC", `${num(s.stringCable.sizeMm2)} mm², ${num(s.acCable.sizeMm2)} mm² ${s.acCable.material}`]]} /></div></div>
    <h2>Pemeriksaan</h2><T head={["Hal", "Hasil", "Keterangan"]} rows={s.validations.map((v) => [v.label, v.status === "pass" ? "Lolos" : v.status === "fail" ? <span className="bad">Tidak lolos</span> : "Perlu dicek", v.detail])} />
    <h2>Per inverter</h2>{inverterTable(inv[0])}
  </> });
  inv.slice(1).forEach((l, i) => pages.push({ title: "Listrik", body: <><h1>Per inverter, lanjutan {i + 1}</h1><div style={{ height: "5mm" }} />{inverterTable(l)}</> }));
  if (a && eco) pages.push({ title: "Ekonomi", body: <>
    <h1>Ekonomi</h1><p className="sub">Capex {rupiah(a.capexIdr)}, umur {num(a.lifetimeYears)} tahun</p>
    <dl className="nums" style={{ marginTop: "7mm" }}>{([["NPV", rupiah(eco.npv)], ["IRR", isNum(eco.irrPct) ? `${num(eco.irrPct, 1)} %` : "-"], ["Payback", isNum(eco.paybackYears) ? `${num(eco.paybackYears, 1)} tahun` : "Tidak kembali"], ["LCOE", isNum(eco.lcoe) ? `Rp ${num(eco.lcoe)}/kWh` : "-"]] as Array<[string, string]>).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>Asumsi</h2><Pairs rows={[["Tarif listrik", `Rp ${num(a.tariffIdr, 2)}/kWh`], ["Kenaikan tarif", `${num(a.escalationPct, 2)} % per tahun`], ["Tingkat diskonto", `${num(a.discountRatePct, 2)} %`], ["Operasi dan pemeliharaan", `${num(a.omPct, 2)} % capex per tahun`], ["Degradasi modul", `${num(a.degradationPct, 2)} % per tahun`]]} />
    <h2>Arus kas</h2><T head={["Tahun", "Energi, MWh", "Hemat", "O&M", "Kumulatif setelah capex"]} right={[1, 2, 3, 4]} rows={eco.years.filter((y) => y.year <= 5 || y.year % 5 === 0 || y.year === a.lifetimeYears).map((y) => [y.year, num(y.kwh / 1000, 1), rupiah(y.savings), rupiah(y.om), rupiah(y.cumulativeNet)])} />
    <p className="note">Hemat dihitung seolah semua energi dipakai sendiri. Pajak, pinjaman dan penggantian inverter belum termasuk.</p>
  </> });
  pages.push({ title: "Dasar hitungan", body: <>
    <h1>Dasar hitungan</h1>
    <h2>Sumber</h2><Pairs rows={[["Mesin hitung", e.engineLabel], ["Data cuaca", e.weather], ...(e.ranAt ? [["Dihitung pada", dateTime(e.ranAt)] as [string, string]] : []), ["Suhu untuk pemeriksaan string", `${num(d.config?.tMinC)} °C dan sel ${num(d.config?.tMaxCellC)} °C`]]} />
    <h2>Belum final</h2>{warnings.length ? <ul>{warnings.map((w) => <li key={w.id}><b>{w.title}</b>{w.body}</li>)}</ul> : <p>Tidak ada data kosong yang diketahui.</p>}
    <h2>Batas laporan ini</h2><p>{e.source === "engine" ? "" : data.shading.state === "ok" ? "Bayangan dihitung per jam dari penghalang yang digambar di layout. Atap dianggap datar, rugi dianggap sebanding dengan luas yang teduh, dan bayangan antar baris modul belum termasuk. " : "Bayangan memakai satu persentase untuk setahun, karena belum ada penghalang yang bisa dihitung. "} Kekuatan atap, arus hubung singkat dan tahanan bumi harus dibuktikan ahli struktur dan pengukuran di lapangan.</p>
  </> });

  const save = async (p: Partial<ReportMeta>) => {
    const ok = session?.doc ? await session.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, report: { ...doc.settings?.report, ...p } } })) : false;
    setNote(ok ? "Tersimpan" : session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  const field = (key: "no" | "rev" | "prepared" | "checked" | "approved" | "date", label: string) => (
    <label className="s2-field"><span>{label}</span><input key={m[key]} className="s2-input" type={key === "date" ? "date" : "text"} maxLength={60} defaultValue={m[key]} onBlur={(x) => { const v = x.target.value.trim(); if (v !== m[key]) void save({ [key]: v }); }} onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()} /></label>
  );
  const busy = data.energyStatus === "loading" || money === null;
  const print = () => printDocument(["Laporan", project.name, m.rev].filter(Boolean).join(" "), `@page{size:A4;margin:0}body{margin:0}.rp{break-after:page}.rp:last-child{break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${CSS}`, sheets.current?.innerHTML ?? "");
  const side = (
    <>
      <button type="button" className="s2-btn is-primary is-wide" disabled={busy || money === "failed"} onClick={print}><Printer size={14} aria-hidden="true" />{busy ? "Menyiapkan" : `Simpan PDF, ${pages.length} halaman`}</button>
      {money === "failed" && <p className="s2-note is-error">Data ekonomi belum terbaca. <button type="button" className="s2-link" onClick={() => setTick((n) => n + 1)}>Coba lagi</button></p>}
      <Section title="Data dokumen">
        {field("no", "Nomor dokumen")}{field("rev", "Revisi")}
        <label className="s2-field"><span>Status</span><select className="s2-select" value={m.status} onChange={(x) => void save({ status: x.target.value as ReportMeta["status"] })}>{REPORT_STATUS.map((x) => <option key={x}>{x}</option>)}</select></label>
        {field("date", "Tanggal, kosong berarti hari ini")}{field("prepared", "Disiapkan oleh")}{field("checked", "Diperiksa oleh")}{field("approved", "Disetujui oleh")}
        <p className="s2-note" role="status">{note ?? "Pilih \"Simpan sebagai PDF\" di jendela cetak."}</p>
      </Section>
      <WarningList items={warnings} go={go} title="Belum final" />
    </>
  );
  return (
    <Screen label="Laporan" side={side}>
      <Title sub="Angkanya sama dengan layar Energi, Listrik dan Ekonomi.">Laporan</Title>
      <style>{CSS}</style>
      <div className="s2-report"><div ref={sheets} style={{ zoom, display: "grid", gap: 16 }}>
        {pages.map((p, i) => (
          <section className="rp" key={i} aria-label={`Halaman ${i + 1}, ${p.title}`}>
            <div className="top"><b>{project.name}</b><span>{m.no || "Laporan desain PLTS"}</span></div>{p.body}
            <div className="foot"><span>Sonus Studio. {m.status}{m.rev ? `, revisi ${m.rev}` : ""}. {day}</span><span>{i + 1} dari {pages.length}</span></div>
          </section>
        ))}
      </div></div>
    </Screen>
  );
}
