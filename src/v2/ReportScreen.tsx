import { useBatteryPrint } from "./BatterySections";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { whenRead } from "./whenRead";
import { PAPER_CSS, PlanDrawing } from "./DrawingsScreen";
import { fitScale, planOf } from "./drawings";
import { BILL_LEAVES_OUT } from "./battery";
import { useBattery } from "./batteryStore";
import { pvSaving, usedOf } from "./pvSaving";
import { DEFAULT_ASSUMPTIONS, assumptionsFrom, economics, type Assumptions } from "./economics";
import { useTariff } from "./useTariff";
import { inverterRows, type InverterRow } from "./electrical";
import MicroReport, { microElectrical } from "./MicroReport";
import { MONTHS, dateTime, isNum, num, rupiah, shortName, signedPct } from "./format";
import { printDocument } from "./print";
import { fileUrl } from "./files";
import { groundParts, sectionOf } from "./ground";
import { mountingInputs } from "./mounting";
import { mountingRows, type MountingLine } from "./mountingRows";
import { picturesOf } from "./pictures";
import { HeatMap, SiteMap, VoltageWindow, YearBars, hasSiteMap } from "./reportPages";
import SectionDrawing, { sectionSize } from "./SectionDrawing";
import { surveyOf } from "./survey";
import { NumberField } from "./LayoutFrame";
import { isOpen, redlinesOf } from "./redline";
import { REPORT_STATUS, pagesOf, stringChecks, reportMeta, type ReportMeta } from "./report";
import { reportPrError, type ReportPr, type ReportPrMode } from "../reports/reportYield";
import type { ModuleId } from "./steps";
import { readEconomics } from "./stored";
import { Empty, Screen, Section, Title, WarningList } from "./ui";
import type { StudioData } from "./useStudioData";

/** One A4 sheet, the same on screen and in print. */
export const CSS = `
.rp{box-sizing:border-box;position:relative;width:210mm;height:296.5mm;padding:16mm 16mm 20mm;overflow:hidden;background:#fff;color:#17201b;font:9.5pt/1.45 Arial,Helvetica,sans-serif;font-variant-numeric:tabular-nums}
.rp *{box-sizing:border-box}.rp h1,.rp h2,.rp p,.rp dl,.rp dd,.rp ul{margin:0;padding:0;font-family:inherit;letter-spacing:0;color:inherit}
.rp h1{font-size:22pt;line-height:1.15;font-weight:700}.rp h2{margin:5mm 0 1.8mm;font-size:11pt;line-height:1.3;font-weight:700}
.rp .top{display:flex;justify-content:space-between;padding-bottom:2.5mm;margin-bottom:7mm;border-bottom:.3mm solid #17201b;font-size:8.5pt}
.rp .sub{margin-top:1.5mm;font-size:11pt;color:#4a574f}.rp .note{margin-top:2mm;font-size:8.5pt;color:#4a574f}
.rp .foot{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;padding-top:2mm;border-top:.2mm solid #b9c2bc;font-size:8pt;color:#4a574f}
.rp .key{margin:8mm 0 5mm}.rp .key b{font-size:34pt;line-height:1;font-weight:700}.rp .key span{margin-left:2mm;font-size:11pt;color:#4a574f}
.rp .nums{display:grid;grid-template-columns:repeat(4,1fr);border-top:.2mm solid #b9c2bc}.rp .nums div{padding:2.5mm 2mm 2.5mm 0;border-bottom:.2mm solid #b9c2bc}
.rp .nums dt{font-size:8.5pt;color:#4a574f}.rp .nums dd{font-size:12.5pt;font-weight:700}
.rp table{width:100%;border-collapse:collapse;font-size:9pt}.rp th,.rp td{padding:0.95mm 1.5mm 0.95mm 0;border-bottom:.2mm solid #d5dbd7;text-align:left;vertical-align:top;font-weight:400;color:inherit;background:none}
.rp thead{background:none!important}.rp thead th{font-size:8.5pt;color:#4a574f!important;font-weight:600;border-bottom-color:#17201b;background:none!important}.rp .r{text-align:right}.rp .r:not(:last-child){padding-right:4mm}.rp tfoot td,.rp .total td{font-weight:700;border-bottom-color:#17201b}
.rp .two{display:grid;grid-template-columns:1fr 1fr;gap:0 9mm}.rp svg{display:block;width:100%}.rp .bars text{font:3px Arial,sans-serif;fill:#17201b;text-anchor:middle}
.rp .bad{font-weight:700;color:#a3261a}.rp li{margin:0 0 2.2mm;list-style:none}.rp li b{display:block}.rp .open{margin-top:5mm;padding:2.5mm 3mm;border:.3mm solid #17201b}
.rp .cells text{font:2.9px Arial,sans-serif;fill:#17201b;text-anchor:middle}
.rp img{display:block;width:100%;object-fit:cover;background:#fff}.rp .shades{display:grid;grid-template-columns:1fr 1fr;gap:6mm 5mm;margin-top:6mm}.rp figure{margin:0}.rp figcaption{margin-top:1.5mm;font-size:8.5pt;color:#4a574f}
.rp .cover img{height:128mm;margin:0 0 12mm}.rp .cover h1{font-size:30pt}.rp .cover .sub{font-size:14pt}.rp .cover .nums{margin-top:12mm}.rp .cover .nums dd{font-size:14pt}
${PAPER_CSS}`;
/** Pages a person can leave out. The summary and the basis of the numbers always stay. */
const OPTIONAL: Array<[string, string]> = [["cover", "Sampul"], ["map", "Lokasi"], ["view", "Gambar 3D"], ["shade", "Bayangan"], ["energy", "Energi"], ["heat", "Produksi per jam"], ["plan", "Tata letak"], ["segments", "Segmen"], ["electrical", "Listrik"], ["voltage", "Tegangan string"], ["mounting", "Struktur"], ["money", "Ekonomi"], ["battery", "Baterai"], ["years", "Proyeksi tahunan"]];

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

/** What the report does with the performance ratio. A manual one counts only once it has a value and a reason. */
function PrSection({ saved, simPct, onSave }: { saved: Partial<ReportPr> | undefined; simPct: number | null; onSave: (p: ReportPr) => void }) {
  const p: ReportPr = { mode: saved?.mode ?? "auto", pct: saved?.pct ?? null, basis: saved?.basis ?? "" }, error = reportPrError(p);
  return (
    <Section title="Performance ratio">
      <label className="s2-field"><span>Yang ditulis di laporan</span>
        <select className="s2-select" value={p.mode} onChange={(x) => onSave({ ...p, mode: x.target.value as ReportPrMode })}>
          <option value="auto">Hasil simulasi{simPct === null ? "" : `, ${num(simPct, 1)} %`}</option><option value="manual">Diisi manual</option><option value="hidden">Tidak ditulis</option>
        </select></label>
      {p.mode === "manual" && <>
        <NumberField label="PR" unit="%" digits={1} min={50} max={95} value={p.pct ?? NaN} onCommit={(v) => onSave({ ...p, pct: v })} onClear={() => onSave({ ...p, pct: null })} />
        <label className="s2-field"><span>Dasar penetapan</span><input key={p.basis} className="s2-input" maxLength={200} defaultValue={p.basis} onBlur={(x) => { const v = x.target.value.trim(); if (v !== p.basis) onSave({ ...p, basis: v }); }} /></label>
        <p className={`s2-note ${error ? "is-error" : ""}`}>{error ? `${error} Sampai itu lengkap, laporan memakai hasil simulasi.` : "Energi, P90 dan ekonomi di laporan ikut angka ini."}</p>
      </>}
    </Section>
  );
}

export default function ReportScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { project, design: d, forReport: e, layout, session, warnings } = data, id = project?.id ?? null;
  const [money, setMoney] = useState<{ id: string; a: Assumptions } | "failed" | null>(null);
  const tariff = useTariff(data.project, data.layout, data.engineResult), study = useBattery(data).result;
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
  const battery = useBatteryPrint(data);
  const rows = useMemo(() => inverterRows(d), [d]);
  const openComments = Object.values(redlinesOf((layout as any)?.redlines)).filter(isOpen).length;
  const m = reportMeta(layout), s = d.solution, showPr = m.pr.mode !== "hidden";
  const shown = !!(e && (s || d.micro) && plan && project);
  useEffect(() => {
    const el = sheets.current?.parentElement;
    if (!el) return;
    const o = new ResizeObserver(() => { const c = getComputedStyle(el); setZoom(Math.min(1, (el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / 796)); });
    o.observe(el);
    return () => o.disconnect();
  }, [shown]);

  if (d.micro && !e && plan && project && data.energyStatus !== "loading") return <MicroReport data={data} plan={plan} />;
  if (!e || !(s || d.micro) || !plan || !project) return (
    <Screen label="Laporan"><Title>Laporan</Title>
      {data.energyStatus === "loading" ? <Empty title="Menyiapkan laporan" body="Menunggu energi dari simulasi." />
        : data.energyStatus === "error" ? <Empty title="Energi belum ada" body="Simulasi tidak selesai. Laporan tidak dibuat dengan angka kosong." action={<button type="button" className="s2-btn" onClick={data.retry}>Coba lagi</button>} />
        : <Empty title="Laporan belum bisa dibuat" body="Laporan butuh lokasi dan modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go(d.modules ? "location" : "layout")}>{d.modules ? "Isi lokasi" : "Buka Layout"}</button>} />}
    </Screen>
  );

  const typed = money && money !== "failed" && money.id === id ? money.a : null, use = data.selfUse, saving = typed && pvSaving({ annualKwh: e.p50Kwh, ...usedOf(use, e, data.load), typed: typed.tariffIdr, pln: tariff.pln, battery: study }), a = typed && saving?.state === "ok" ? { ...typed, tariffIdr: saving.rate } : null, eco = a && a.capexIdr > 0 ? economics(e.p50Kwh, a, saving?.state === "ok" ? saving.share : undefined) : null;
  const p90 = e.pValues.find((p) => p.p === 90)?.kwh;
  const mwh = (v: number | null | undefined) => (isNum(v) ? `${num(v / 1000, 1)} MWh` : "-");
  const day = (m.date ? new Date(`${m.date}T00:00`) : new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const dayShort = (m.date ? new Date(`${m.date}T00:00`) : new Date()).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const inv = pagesOf(rows, 12, 34), acKw = s ? s.acNameplateKw : d.micro!.acKw, units: [string, string] = s ? ["Inverter", `${num(rows.length)} unit`] : ["Mikroinverter", `${num(d.micro!.units)} unit`];
  const area = { x: 4, y: 6, w: 158, h: 150 }, scale = fitScale(plan.view, area);
  const segs = pagesOf(d.segments.filter((x) => x.modules), 0, 40).slice(1);
  const planes = d.planes.map((p) => `${num(p.tilt, 1)}° ke ${num(p.azimuth, 0)}°, ${num(p.modules)} modul`);

  const pictures = picturesOf(layout), fresh = pictures.filter((p) => p.modules === d.modules), view = fresh.find((p) => p.kind === "view"), shades = fresh.filter((p) => p.kind === "shade");
  const roofPhoto = surveyOf(layout).photos?.find((p) => p.slot === "roof");
  const covers = [...(view ? [{ id: "view", label: "Gambar 3D", src: fileUrl(project.id, view.id) }] : []), ...(roofPhoto ? [{ id: "photo", label: "Foto atap dari survey", src: fileUrl(project.id, roofPhoto.id) }] : []), ...(hasSiteMap(layout) ? [{ id: "map", label: "Citra satelit", src: layout.backgroundImage! }] : [])];
  const cover = covers.find((c) => c.id === m.cover) ?? covers[0];
  // The projection below uses energy only, so it needs no price.
  const assumed = a ?? { ...(typed ?? DEFAULT_ASSUMPTIONS), tariffIdr: 0 }, future = economics(e.p50Kwh, assumed).years, tons = (kwh: number) => (m.co2 === null ? null : (kwh / 1000) * m.co2);
  const sun = future.reduce((n, y) => n + y.kwh, 0), half = Math.ceil(future.length / 2);

  const all: Array<{ key?: string; title: string; body: ReactNode }> = [];
  const pages = { push: (p: (typeof all)[number]) => all.push(p) };
  pages.push({ key: "cover", title: "Sampul", body: <div className="cover">
    {cover ? <img src={cover.src} alt={cover.label} /> : <div style={{ height: "60mm" }} />}
    <h1>{project.name}</h1><p className="sub">Desain PLTS {d.ground ? "di atas tanah" : "atap"} {num(d.dcKwp, 1)} kWp</p>
    <p className="note">{[project.client_name && `Untuk ${project.client_name}`, d.address].filter(Boolean).join(". ")}</p>
    <dl className="nums">{([["Energi per tahun", `${num(e.p50Kwh / 1000, 0)} MWh`], ["Modul", num(d.modules)], ["Kapasitas AC", `${num(acKw, 0)} kW`], ["Tanggal", dayShort]] as Array<[string, string]>).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </div> });
  pages.push({ title: "Ringkasan", body: <>
    <h1>{project.name}</h1><p className="sub">Laporan desain PLTS {d.ground ? "di atas tanah" : "atap"}</p>
    <p className="note">{[project.client_name, d.address, d.coords && `${num(d.coords.lat, 5)}; ${num(d.coords.lng, 5)}`].filter(Boolean).join(". ")}</p>
    <p className="key"><b>{num(e.p50Kwh / 1000, 1)}</b><span>MWh per tahun, P50</span></p>
    <dl className="nums">{([["Kapasitas DC", `${num(d.dcKwp, 1)} kWp`], ["Kapasitas AC", `${num(acKw, 1)} kW`], ["Hasil spesifik", `${num(e.specificYield, 0)} kWh/kWp`], ...(showPr ? [["Performance ratio", `${num(e.prPct, 1)} %`]] : []), ["Modul", num(d.modules)], units, ["Energi P90", mwh(p90)], ["Payback", eco && isNum(eco.paybackYears) ? `${num(eco.paybackYears, 1)} tahun` : "-"], ...(m.co2 !== null ? [["CO₂ yang dihindari", `${num(tons(e.p50Kwh), 0)} ton per tahun`]] : [])] as Array<[string, string]>).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>Energi per bulan, MWh</h2><MonthBars kwh={e.monthlyKwh} />
    <h2>Dokumen</h2>
    <T head={["Nomor", "Revisi", "Status", "Tanggal", "Disiapkan", "Diperiksa", "Disetujui"]} rows={[[m.no || "-", m.rev || "-", m.status, day, m.prepared || "-", m.checked || "-", m.approved || "-"]]} />
    {warnings.length > 0 && <p className="open">{num(warnings.length)} parameter masih memerlukan verifikasi dan dapat memengaruhi hasil perhitungan pada laporan ini. Rincian tersedia pada halaman terakhir.</p>}
  </> });
  if (hasSiteMap(layout)) pages.push({ key: "map", title: "Lokasi", body: <>
    <h1>Lokasi</h1><p className="sub">{[d.address, d.coords && `${num(d.coords.lat, 5)}; ${num(d.coords.lng, 5)}`].filter(Boolean).join(". ") || "-"}</p>
    <SiteMap layout={layout} /><p className="note">Garis kuning batas segmen, biru modul. Utara di atas. Lebar citra {num((layout.site as any).imageSpanM)} m. Citra: Google Maps.</p>
  </> });
  if (view) pages.push({ key: "view", title: "Gambar 3D", body: <>
    <h1>Gambar 3D</h1><p className="sub">{num(d.modules)} modul. {view.caption}</p>
    <img src={fileUrl(project.id, view.id)} alt="Model 3D" style={{ marginTop: "6mm", maxHeight: "190mm", objectFit: "contain" }} />
    <p className="note">Geometri bangunan merupakan pemodelan awal berdasarkan data survei dan bukan hasil pengukuran struktural rinci.</p>
  </> });
  if (shades.length) pages.push({ key: "shade", title: "Bayangan", body: <>
    <h1>Bayangan</h1><p className="sub">Matahari paling utara (21 Juni) dan paling selatan (21 Desember)</p>
    <div className="shades">{shades.map((p) => <figure key={p.id}><img src={fileUrl(project.id, p.id)} alt={p.caption} style={{ height: "78mm" }} /><figcaption>{p.caption}</figcaption></figure>)}</div>
    <p className="note">Simulasi bayangan memperhitungkan bangunan dan penghalang yang telah dimodelkan. Vegetasi atau bangunan sekitar yang belum dimodelkan tidak termasuk dalam analisis ini.</p>
  </> });
  pages.push({ key: "energy", title: "Energi", body: <>
    <h1>Energi</h1><p className="sub">{e.engineLabel}, cuaca {e.weather}</p>
    <div className="two"><div><h2>Per bulan</h2><T head={["Bulan", "Energi, MWh", "Bagian"]} right={[1, 2]} rows={e.monthlyKwh.map((v, i) => [MONTHS[i], v === null ? "-" : num(v / 1000, 1), v === null ? "-" : `${num((v / e.p50Kwh) * 100, 1)} %`])} total={["Setahun", num(e.p50Kwh / 1000, 1), "100 %"]} /></div>
      <div><h2>Peluang tercapai</h2><T head={["Nilai", "Energi per tahun"]} right={[1]} rows={e.pValues.map((p) => [`P${p.p}`, mwh(p.kwh)])} />
        <p className="note">Nilai P90 menunjukkan tingkat keyakinan 90% bahwa produksi tahunan akan melampaui angka tersebut.{isNum(e.sigmaPct) ? ` Ketidakpastian ${num(e.sigmaPct, 1)} %.` : ""}</p>
        <h2>Radiasi</h2><Pairs rows={[["Bidang datar (GHI)", `${num(e.ghi, 0)} kWh/m²`], ["Bidang modul (POA)", `${num(e.poa, 0)} kWh/m²`]]} /></div></div>
    <h2>Rugi-rugi, dari tahap sebelumnya</h2>
    <T head={["Tahap", "Perubahan", "Asal angka"]} right={[1]} rows={e.losses.map((l) => [l.label, signedPct(l.deltaPct), l.source])} total={showPr ? ["Total terhadap POA", isNum(e.totalLossPct) ? signedPct(-e.totalLossPct) : "-", "100 % dikurangi performance ratio"] : undefined} />
    {e.notes?.map((t) => <p key={t} className="note">{t}</p>)}
  </> });
  if (e.heatmap) pages.push({ key: "heat", title: "Produksi per jam", body: <>
    <h1>Produksi per jam</h1><p className="sub">Daya AC rata-rata tiap jam, dalam kW</p><div style={{ height: "6mm" }} /><HeatMap rows={e.heatmap} />
    <p className="note">Rata-rata semua hari di bulan itu, menurut jam pada data cuaca. Hari cerah lebih tinggi dan hari mendung lebih rendah.</p>
  </> });
  pages.push({ key: "plan", title: "Tata letak", body: <>
    <h1>Tata letak</h1><p className="sub">{num(d.modules)} modul, {num(plan.box.w / 1000, 1)} × {num(plan.box.h / 1000, 1)} m, skala 1:{num(scale)} di A4</p>
    <svg className="dw" viewBox="0 0 178 172" style={{ marginTop: "6mm", height: "172mm" }} role="img" aria-label="Tata letak modul"><PlanDrawing plan={plan} scale={scale} area={area} north={layout?.site?.rotationDeg ?? 0} />
      <g transform={`translate(172 12) rotate(${layout?.site?.rotationDeg ?? 0})`}><path className="f" d="M0 7V-7M-2.5 -3L0 -7L2.5 -3" /><text className="c b" y={-8.5}>U</text></g></svg>
    <h2>Arah modul</h2><Pairs rows={planes.map((p, i) => [`Arah ${i + 1}, kemiringan dan azimut`, p])} />
  </> });
  segs.forEach((g, i) => pages.push({ key: "segments", title: "Segmen", body: <>
    <h1>Segmen{segs.length > 1 ? `, bagian ${i + 1}` : ""}</h1><div style={{ height: "5mm" }} />
    <T head={["Blok", "Nama di desain", "Modul", "Kapasitas, kWp", "Kemiringan", "Azimut"]} right={[2, 3, 4, 5]} rows={g.map((x) => [plan.blocks[d.segments.filter((y) => y.modules).indexOf(x)]?.name ?? "-", shortName(x.name), num(x.modules), num(x.dcKwp, 1), `${num(x.tilt, 1)}°`, `${num(x.azimuth, 1)}°`])} />
  </> }));
  const inverterTable = (list: InverterRow[]) => <T head={["Unit", "Modul", "String", "kWp", "DC/AC", "Drop DC, %", "Pemeriksaan"]} right={[1, 2, 3, 4, 5]} rows={list.map(inverterCells)} />;
  if (!s) for (const p of microElectrical(d, m)) pages.push({ key: "electrical", ...p });
  else pages.push({ key: "electrical", title: "Listrik", body: <>
    <h1>Listrik</h1><p className="sub">{s.inverterSummaryLabel}{d.inverterChosen ? "" : ", saran otomatis yang belum disetujui"}</p>
    <div className="two"><div><h2>Modul</h2><Pairs rows={[["Tipe", d.module ? `${d.module.manufacturer} ${d.module.model}${d.moduleChosen ? "" : ", referensi awal (belum ditetapkan pada desain)"}` : "Belum dipilih dari katalog"], ["Daya", `${num(d.moduleWatts)} Wp`], ["Ukuran", `${num(d.moduleWidthMm)} × ${num(d.moduleHeightMm)} mm`], ["Modul per string", num(s.chosenModulesPerString)], ...((s.optimiser ? [["Tegangan string", "Diatur optimiser, cek di alat pembuatnya"]] : [["Voc string, paling dingin", `${num(s.stringVocColdV, 1)} V`], ["Vmp string, paling panas", `${num(s.stringVmpHotV, 1)} V`]]) as Array<[string, string]>)]} /></div>
      <div><h2>Inverter</h2><Pairs rows={[["Tipe", s.inverter.model], ["Daya AC", `${num(s.inverter.ratedPowerKw)} kW`], ["Batas tegangan DC", `${num(s.inverter.maxDcVoltageV)} V`], ["Rentang MPPT", `${num(s.inverter.mpptVoltageRangeV[0])} sampai ${num(s.inverter.mpptVoltageRangeV[1])} V`], ["MPPT, input DC", `${num(s.inverter.mpptCount)}, ${num(s.inverter.totalDcInputs)}`], ["Kabel DC, kabel AC", `${num(s.stringCable.sizeMm2)} mm², ${num(s.acCable.sizeMm2)} mm² ${s.acCable.material}`]]} /></div></div>
    <h2>Pemeriksaan</h2><T head={["Hal", "Hasil", "Keterangan"]} rows={s.validations.map((v) => [v.label, v.status === "pass" ? "Lolos" : v.status === "fail" ? <span className="bad">Tidak lolos</span> : "Perlu dicek", v.detail])} />
    <h2>Per inverter</h2>{inverterTable(inv[0])}
  </> });
  if (s) inv.slice(1).forEach((l, i) => pages.push({ key: "electrical", title: "Listrik", body: <><h1>Per inverter, lanjutan {i + 1}</h1><div style={{ height: "5mm" }} />{inverterTable(l)}</> }));
  const limits = s && { modules: s.chosenModulesPerString, vocColdV: s.stringVocColdV, vmpHotV: s.stringVmpHotV, maxDcV: s.inverter.maxDcVoltageV, mpptMinV: s.inverter.mpptVoltageRangeV[0], mpptMaxV: s.inverter.mpptVoltageRangeV[1] };
  // Module sums say nothing behind optimisers.
  if (s && limits && !s.optimiser && limits.modules > 0 && limits.vocColdV > 0) { const w = stringChecks(limits); pages.push({ key: "voltage", title: "Tegangan string", body: <>
    <h1>Tegangan string</h1><p className="sub">{num(limits.modules)} modul per string pada {s.inverter.model}</p><div style={{ height: "8mm" }} />
    <VoltageWindow {...limits} vmpNomV={s.stringVmpNomV} />
    <h2>Panjang string lain</h2>
    <T head={["Modul per string", "Voc, paling dingin", "Vmp, paling panas", "Hasil"]} right={[1, 2]} rows={w.rows.map((r) => [r.n === limits.modules ? <b>{num(r.n)}, dipakai</b> : num(r.n), `${num(r.voc, 1)} V`, `${num(r.vmp, 1)} V`, r.ok ? "Lolos" : <span className="bad">{r.n > w.longest ? "Melebihi batas inverter" : "Di bawah rentang MPPT"}</span>])} />
    <p className="note">Suhu udara paling dingin {num(d.config?.tMinC)} °C dan suhu sel paling panas {num(d.config?.tMaxCellC)} °C.{d.moduleChosen ? "" : " Tipe modul belum dipilih, jadi tegangan ini masih perkiraan."}</p>
  </> }); }
  const lines = (r: MountingLine[]) => r.map((x) => [x.item, x.value === null ? "-" : `${x.value} ${x.unit}`, x.from]);
  const mount = mountingRows(d, layout), part = d.ground ? groundParts(layout, d).reduce((p, q) => (q.slopeM > p.slopeM ? q : p)) : null, section = part && sectionOf(part, mountingInputs(layout));
  const named = [...new Set(mount.quantities.flatMap((x) => x.basis?.source ?? []))], origins = [...new Set(mount.quantities.flatMap((x) => (x.basis ? [`${x.item}: ${x.basis.formula.replace("Asal rumus: ", "")}`] : [])))].filter((t, k, all) => all.findIndex((u) => u.slice(u.indexOf(": ")) === t.slice(t.indexOf(": "))) === k);
  const loads = <><T head={["Item", "Nilai", "Sumber"]} right={[1]} rows={lines(mount.loads)} />
    <p className="note">Tanda - berarti datanya belum tersedia. Lihat Disclaimer &amp; Batas Laporan di halaman terakhir.</p></>;
  pages.push({ key: "mounting", title: "Struktur", body: <>
    <h1>Struktur dan mounting</h1><p className="sub">{d.ground ? "Meja di atas tanah" : "Rel di atas atap"}, {num(d.modules)} modul</p>
    {section && <svg className="dw" viewBox="0 0 178 48" style={{ marginTop: "3mm" }} role="img" aria-label="Potongan meja"><SectionDrawing section={section} scale={fitScale(sectionSize(section), { w: 178, h: 46 })} area={{ x: 0, y: 1, w: 178, h: 46 }} /></svg>}
    <h2>Kuantitas</h2><T head={["Item", "Jumlah", "Dihitung dari", "Data"]} right={[1]} rows={mount.quantities.map((x) => [...lines([x])[0], x.basis?.source ? "Bersumber" : "Generik"])} />
    <p className="note">Generik berarti masih generik, belum divalidasi: datasheet produknya belum ada.{named.length ? ` Bersumber: ${named.join("; ")}.` : ""} {origins.join(". ")}.</p>
    {!d.ground && <><h2>Beban</h2>{loads}</>}
  </> });
  // With its side view and the origins of the counts, a ground page has no room left for the loads.
  if (d.ground) pages.push({ key: "mounting", title: "Struktur", body: <><h1>Beban struktur</h1><div style={{ height: "5mm" }} />{loads}</> });
  if (a && eco) pages.push({ key: "money", title: "Ekonomi", body: <>
    <h1>Ekonomi</h1><p className="sub">Capex {rupiah(a.capexIdr)}, umur {num(a.lifetimeYears)} tahun. Dasar hemat: {saving?.state === "ok" ? saving.basis : ""}.</p>
    <dl className="nums" style={{ marginTop: "7mm" }}>{([["NPV", rupiah(eco.npv)], ["IRR", isNum(eco.irrPct) ? `${num(eco.irrPct, 1)} %` : "-"], ["Payback", isNum(eco.paybackYears) ? `${num(eco.paybackYears, 1)} tahun` : "Tidak kembali"], ["LCOE", isNum(eco.lcoe) ? `Rp ${num(eco.lcoe)}/kWh` : "-"]] as Array<[string, string]>).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>Asumsi</h2><Pairs rows={[[saving?.state === "ok" && saving.engine ? "Setara tarif, dari tagihan mesin hitung" : "Tarif listrik", `Rp ${num(a.tariffIdr, 2)}/kWh`], ["Kenaikan tarif", `${num(a.escalationPct, 2)} % per tahun`], ["Tingkat diskonto", `${num(a.discountRatePct, 2)} %`], ["Operasi dan pemeliharaan", `${num(a.omPct, 2)} % capex per tahun`], ["Degradasi modul", `${num(a.degradationPct, 2)} % per tahun`]]} />
    <h2>Arus kas</h2><T head={["Tahun", "Energi, MWh", "Hemat", "O&M", "Kumulatif setelah capex"]} right={[1, 2, 3, 4]} rows={eco.years.filter((y) => y.year <= 5 || y.year % 5 === 0 || y.year === a.lifetimeYears).map((y) => [y.year, num(y.kwh / 1000, 1), rupiah(y.savings), rupiah(y.om), rupiah(y.cumulativeNet)])} />
    <p className="note">{use ? `Estimasi penghematan menggunakan ${num(use.share * 100, 1)} % energi yang terserap langsung, ${use.atLeast ? "batas bawah hasil simulasi terhadap" : "dicocokkan per jam dengan"} data beban ${data.load!.name}. Energi yang diekspor dinilai Rp 0.` : saving?.state === "ok" && saving.share < 1 ? `Estimasi penghematan menggunakan ${num(saving.share * 100, 1)} % energi sebagai batas bawah karena PR laporan ditetapkan lebih tinggi.` : "Estimasi penghematan diasumsikan seluruh produksi energi terserap secara langsung (self-consumption 100%)."} Pajak, pinjaman, dan penggantian inverter belum termasuk.{saving?.state === "ok" && saving.engine ? ` ${BILL_LEAVES_OUT}` : ""}</p>
  </> });
  if (battery) pages.push({ key: "battery", title: "Baterai", body: <>
    <h1>Baterai</h1><p className="sub">Tambahan di atas PLTS; halaman lain di laporan ini untuk PLTS saja</p><div style={{ height: "5mm" }} />
    {/* Whole sentences: these cells wrap, unlike the number tables elsewhere. */}
    <table><tbody>{battery.rows.filter(([k]) => k && k !== "Catatan mesin hitung").map(([k, v]) => <tr key={k}><td style={{ width: "34%" }}>{k}</td><td style={{ whiteSpace: "normal" }}>{v}</td></tr>)}</tbody></table>
    {battery.rows.filter(([k]) => !k || k === "Catatan mesin hitung").map(([, w]) => <p key={w} className="note">{w}</p>)}
    <p className="note">{battery.ready ? "Dihitung jam demi jam dengan data beban terukur oleh mesin hitung. Hemat adalah selisih tagihan dengan dan tanpa baterai; balik modal adalah perkiraan dari tahun pertama. Puncak dan hari gagal berlaku untuk data beban itu, bukan jaminan." : "Hasil baterai untuk desain ini belum dihitung, jadi belum ada angka energi atau rupiah."}</p>
    <p className="note">Persyaratan kebakaran dan ventilasi ruang baterai ditetapkan dari datasheet dan ahli proteksi kebakaran sebelum pemasangan.</p>
  </> });
  const yearTable = (list: typeof future) => <T head={["Tahun", "Energi, MWh", "Dari tahun 1", ...(m.co2 !== null ? ["CO₂, ton"] : [])]} right={[1, 2, 3]} rows={list.map((y) => [y.year, num(y.kwh / 1000, 1), `${num((y.kwh / e.p50Kwh) * 100, 1)} %`, ...(m.co2 !== null ? [num(tons(y.kwh), 0)] : [])])} />;
  pages.push({ key: "years", title: "Proyeksi tahunan", body: <>
    <h1>Proyeksi {num(future.length)} tahun</h1><p className="sub">{num(sun / 1000, 0)} MWh seluruhnya{m.co2 !== null ? `, ${num(tons(sun), 0)} ton CO₂ yang dihindari` : ""}</p>
    <div style={{ height: "5mm" }} /><YearBars years={future} />
    <div className="two" style={{ marginTop: "4mm" }}><div>{yearTable(future.slice(0, half))}</div><div>{yearTable(future.slice(half))}</div></div>
    <p className="note">Modul dianggap turun {num(assumed.degradationPct, 2)} % per tahun, dari asumsi di Ekonomi. Cuaca dianggap sama tiap tahun.{m.co2 !== null ? ` Faktor emisi listrik ${num(m.co2, 3)} ton CO₂/MWh${m.co2Source ? `, ${m.co2Source}` : ", sumbernya belum diisi"}, dianggap tetap.` : ""}</p>
  </> });
  pages.push({ title: "Dasar hitungan", body: <>
    <h1>Dasar hitungan</h1>
    <h2>Sumber</h2><Pairs rows={[
      ["Mesin hitung", e.engineLabel],
      ["Data cuaca", e.weather],
      ["Data debu (soiling)", data.losses.own.has("soilingFlatPct") ? "Open-Meteo Air Quality (PM2.5/PM10) & Curah Hujan (atau input proyek)" : "Asumsi bawaan"],
      ["Datasheet modul & inverter", `${d.module ? `${d.module.manufacturer ? `${d.module.manufacturer} ` : ""}${d.module.model}` : "Belum dipilih"}${s?.inverterSummaryLabel ? ` · ${s.inverterSummaryLabel}` : ""}`],
      ["Peta & konteks lokasi", "Google Maps Static API (citra satelit georeferensi)"],
      ["Data lapangan", "Survey lapangan & dokumen proyek"],
      ...(e.ranAt ? [["Dihitung pada", dateTime(e.ranAt)] as [string, string]] : []),
      ["Suhu untuk pemeriksaan string", `${num(d.config?.tMinC)} °C dan sel ${num(d.config?.tMaxCellC)} °C`],
    ]} />
    {m.pr.mode === "manual" && <><h2>Performance ratio</h2><p>Ditetapkan sebesar {num(m.pr.pct, 1)} % oleh tim teknik (bukan hasil simulasi). Dasar penetapan: {m.pr.basis}. Hasil simulasi adalah {num(data.energy?.prPct, 1)} %; estimasi energi dan P90 {study.state === "none" ? "serta proyeksi ekonomi mengikuti nilai yang ditetapkan." : "mengikuti nilai yang ditetapkan. Proyeksi finansial sistem baterai tidak ditampilkan karena mesin hitung belum mendukung penyesuaian PR manual."}</p></>}
    <h2>Tahap berikutnya (DED &amp; Perizinan PLN)</h2>{warnings.length ? <>
      <p className="note" style={{ marginBottom: "2.5mm" }}>Laporan ini bersifat indikatif. Daftar berikut lazim dilengkapi setelah kesepakatan awal pada tahap Detailed Engineering Design (DED), asesmen struktur, dan pengajuan izin PLN:</p>
      <ul>{warnings.map((w) => {
        const extra = w.id === "need-mount"
          ? " (kecepatan angin desain, eksposur, koefisien hisap atap, berat rel/klem spesifik, dan kapasitas sisa beban atap dari ahli struktur)."
          : w.id === "need-grid"
            ? " (wajib untuk PLTS ≥ 100 kWp menurut Permen ESDM 2/2024: daya hubung singkat 20 kV, data trafo/LVMDP/ACDB, profil beban, serta harmonisa inverter)."
            : w.id === "conditions"
              ? " (variasi cuaca antar tahun dan ketidakpastian sistem untuk rentang P75/P90/P99; tidak memengaruhi estimasi P50)."
              : "";
        return <li key={w.id}><b>{w.title}</b>{w.body}{extra}</li>;
      })}</ul>
    </> : <p>Tidak ada data kosong yang diketahui.</p>}
    <div style={{ marginTop: "6mm", padding: "3.5mm 4mm", border: "1px solid #d97706", borderLeft: "3px solid #d97706", borderRadius: "2px", background: "#fffbeb", breakInside: "avoid" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "2mm", fontWeight: 700, fontSize: "9.5pt", color: "#92400e", marginBottom: "1.5mm" }}>
        <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "4.2mm", height: "4.2mm", borderRadius: "50%", background: "#d97706", color: "#fff", fontSize: "7.5pt", fontWeight: 800, lineHeight: 1 }}>!</span>
        <span>Disclaimer &amp; Batas Laporan</span>
      </div>
      <p style={{ margin: 0, fontSize: "8.5pt", lineHeight: 1.45, color: "#78350f" }}>
        {e.source === "engine" ? "" : data.shading.state === "ok" ? "Bayangan dihitung per jam dari penghalang yang digambar di layout. Tinggi atap mengikuti kemiringan tiap segmen dengan lisplang dianggap sama tinggi, rugi dianggap sebanding dengan luas yang teduh, dan bayangan antar baris modul belum termasuk. " : "Bayangan memakai satu persentase untuk setahun, karena belum ada penghalang yang bisa dihitung. "}
        Asumsi rugi proyek (mismatch, LID, kabel DC/AC, dan ketersediaan sistem) ditetapkan secara konservatif sebagai margin keamanan EPC untuk menampung rugi trafo MV, efek low-irradiance (bila simulasi berjalan tanpa file .pan/.ond pabrikan), dan operasional pabrik.{" "}
        {named.length > 0
          ? "Pada bagian Struktur dan mounting, item bertanda Bersumber mengacu pada datasheet yang dicantumkan, sedangkan item bertanda Generik masih menggunakan rumus serta standar publik dan belum mengacu pada datasheet material spesifik vendor. "
          : "Pada bagian Struktur dan mounting, kuantitas bertanda Generik masih menggunakan rumus serta standar publik dan belum mengacu pada datasheet material mounting atau klem spesifik vendor. "}
        Perhitungan listrik, kabel, proteksi, uji, dan tekanan angin dasar mengacu pada standar publik (IEC 62548-1:2023, IEC 60364, IEC 60947-2, IEC 60909, IEC 62446-1, SNI 0225:2020/PUIL, SNI 1727:2020, ISO 5457/7200/128). Lembar detail dan struktur skematik (PV-005, PV-006*, CV-001*, CV-002*, CV-003, ST-001) disembunyikan secara bawaan dari paket gambar terbit hingga datasheet material resmi dan verifikasi ahli struktur tersedia. {d.ground ? "Rangka, tiang, dan fondasi" : "Kekuatan struktur atap"}, jarak dudukan/klem, torsi, waterproofing, kapasitas beban angin, arus hubung singkat, koordinasi proteksi, serta tahanan pembumian wajib diverifikasi dengan datasheet resmi pabrikan dan ahli struktur/elektrik sebelum konstruksi.
      </p>
    </div>
  </> });

  const has = new Set(all.map((p) => p.key)), shownPages = all.filter((p) => !p.key || !m.hidden.includes(p.key));

  const save = async (p: Partial<ReportMeta>) => {
    const ok = session?.doc ? await session.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, report: { ...doc.settings?.report, ...p } } })) : false;
    setNote(ok ? "Tersimpan" : session?.state === "denied" ? "Anda tidak memiliki akses untuk menyimpan perubahan." : "Perubahan belum tersimpan. Sistem akan mencoba kembali secara otomatis.");
  };
  const field = (key: "no" | "rev" | "prepared" | "checked" | "approved" | "date" | "co2Source", label: string) => (
    <label className="s2-field"><span>{label}</span><input key={m[key]} className="s2-input" type={key === "date" ? "date" : "text"} maxLength={60} defaultValue={m[key]} onBlur={(x) => { const v = x.target.value.trim(); if (v !== m[key]) void save({ [key]: v }); }} onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()} /></label>
  );
  const busy = data.energyStatus === "loading" || money === null;
  const print = () => printDocument(["Laporan", project.name, m.rev].filter(Boolean).join(" "), `@page{size:A4;margin:0}body{margin:0}.rp{break-after:page}.rp:last-child{break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${CSS}`, sheets.current?.innerHTML ?? "");
  const side = (
    <>
      <button type="button" className="s2-btn is-primary is-wide" disabled={busy || money === "failed"} onClick={print}><Printer size={14} aria-hidden="true" />{busy ? "Menyiapkan" : `Simpan PDF, ${shownPages.length} halaman`}</button>
      {saving && saving.state !== "ok" && typed!.capexIdr > 0 && <p className="s2-note is-warn">Halaman Ekonomi tidak dibuat: {saving.why}. <button type="button" className="s2-link" onClick={() => go("economics")}>Buka Ekonomi</button></p>}
      {money === "failed" && <p className="s2-note is-error">Data ekonomi belum terbaca. <button type="button" className="s2-link" onClick={() => setTick((n) => n + 1)}>Coba lagi</button></p>}
      <Section title="Halaman">
        <div className="s2-checks">{OPTIONAL.filter(([k]) => has.has(k)).map(([k, label]) => <label key={k}><input type="checkbox" checked={!m.hidden.includes(k)} onChange={(x) => void save({ hidden: x.target.checked ? m.hidden.filter((h) => h !== k) : [...m.hidden, k] })} />{label}</label>)}</div>
        {covers.length > 1 && <label className="s2-field"><span>Gambar sampul</span><select className="s2-select" value={cover?.id} onChange={(x) => void save({ cover: x.target.value })}>{covers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>}
        {(!view || !shades.length) && <p className="s2-note">{pictures.length > fresh.length ? "Gambar 3D dibuat sebelum layout berubah, jadi tidak ikut dicetak." : !view && !shades.length ? "Belum ada gambar 3D dan bayangan." : !view ? "Belum ada gambar 3D." : "Belum ada gambar bayangan."} <button type="button" className="s2-link" onClick={() => go("layout3d")}>Ambil di 3D dan bayangan</button></p>}
        {!hasSiteMap(layout) && <p className="s2-note">Halaman lokasi butuh citra satelit di Layout.</p>}
      </Section>
      <PrSection key={id} saved={(layout?.settings as any)?.report?.pr} simPct={data.energy?.prPct ?? null} onSave={(pr) => void save({ pr })} />
      <Section title="Emisi">
        <NumberField label="Faktor emisi listrik" unit="ton/MWh" digits={3} min={0.01} max={2} value={m.co2 ?? NaN} onCommit={(v) => void save({ co2: v })} onClear={() => void save({ co2: null })} />
        {field("co2Source", "Sumber faktor emisi")}
        <p className="s2-note">Kosong berarti CO₂ tidak ditulis di laporan. Angka resminya diterbitkan Ditjen Ketenagalistrikan ESDM per sistem jaringan.</p>
      </Section>
      <Section title="Data dokumen">
        {field("no", "Nomor dokumen")}{field("rev", "Revisi")}
        <label className="s2-field"><span>Status</span><select className="s2-select" value={m.status} onChange={(x) => void save({ status: x.target.value as ReportMeta["status"] })}>{REPORT_STATUS.map((x) => <option key={x} disabled={x === "Untuk konstruksi" && openComments > 0}>{x}</option>)}</select></label>
        {openComments > 0 && <p className="s2-note">{openComments} komentar gambar masih terbuka, jadi belum bisa "Untuk konstruksi".</p>}
        {field("date", "Tanggal, kosong berarti hari ini")}{field("prepared", "Disiapkan oleh")}{field("checked", "Diperiksa oleh")}{field("approved", "Disetujui oleh")}
        <p className="s2-note" role="status">{note ?? "Pilih \"Simpan sebagai PDF\" di jendela cetak."}</p>
      </Section>
      <WarningList items={warnings} go={go} title="Belum final" />
    </>
  );
  return (
    <Screen label="Laporan" side={side}>
      <Title sub={m.pr.mode === "manual" ? `PR ditetapkan ${num(m.pr.pct, 1)} %. Energi di sini dan di Ekonomi mengikutinya, layar Energi tetap hasil simulasi.` : "Angkanya sama dengan layar Energi, Listrik dan Ekonomi."}>Laporan</Title>
      <style>{CSS}</style>
      <div className="s2-report"><div ref={sheets} style={{ zoom, display: "grid", gap: 16 }}>
        {shownPages.map((p, i) => (
          <section className="rp" key={i} aria-label={`Halaman ${i + 1}, ${p.title}`}>
            <div className="top"><b>{project.name}</b><span>{m.no || "Laporan desain PLTS"}</span></div>{p.body}
            <div className="foot"><span>Sonus Studio. {m.status}{m.rev ? `, revisi ${m.rev}` : ""}. {day}</span><span>{i + 1} dari {shownPages.length}</span></div>
          </section>
        ))}
      </div></div>
    </Screen>
  );
}
