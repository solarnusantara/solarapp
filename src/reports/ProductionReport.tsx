// Production report: the annual production, every number from the engine
// result, the hourly table, the layout geometry or report-meta. A missing value prints "belum dihitung".
import type { ReactNode } from "react";
import { BarChart, Donut } from "./charts";
import { DASH, MONTHS_LONG, MONTHS_SHORT, commaDecimals, dateTime, dec, filled, firstOf, isNum, n, pct, text, withUnit } from "./format";
import { producingMean, monthlyEnergy } from "./aggregate";
import { conditionSet, donutSlices, engineering, isTotalRow, lossGroups, out, prod, sourceLabel, wireSummary } from "./model";
import { modelLabel, paramLabel, rackingLabel as rackingWords, stageLabel } from "./labels";
import { exportModeLabel } from "../engine/exportMode";
import { renderModel } from "./layoutGeometry";
import { Sheet, SourceNotice, useMaker, type ReportProps } from "./parts";

const Band = ({ footer, children }: { footer?: boolean; children?: ReactNode }) => (
  <div className={`prd-band${footer ? " is-footer" : ""}`}>{children}</div>
);
const Header = ({ by }: { by: string }) => <Band>Laporan Produksi Tahunan {by && <small>dibuat oleh {by}</small>}</Band>;

function Card({ title, icon = "▤", children, style }: { title: string; icon?: string; children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="prd-card" style={style}>
      <div className="prd-card-head"><span>{icon}</span>{title}</div>
      {children}
    </div>
  );
}
const KV = ({ k, v }: { k: string; v: ReactNode }) => (<tr><th className="k">{k}</th><td>{v}</td></tr>);

export default function ProductionReport({ data, projectId, project }: ReportProps) {
  const { result, layout, meta, hourly } = data;
  const maker = useMaker();
  const o = out(result), p = prod(result);
  const cs = conditionSet(result);
  const lay = layout.data;
  const m = meta.data;
  const design = p?.design;
  const summary = p?.summary;
  // Engine echo of the input first, else the choice stored with the layout (engine_inputs.racking).
  const rackingKey: string | null = design?.racking || lay?.engine_inputs?.racking || null;
  const rackingLabel = rackingWords(rackingKey) ?? "belum diisi";

  const name = text(design?.project_name ?? project?.name);
  const client = m?.client || m?.owner_name || "";
  const address = lay?.site?.address || m?.project_address || "";
  const lat = o?.weather?.latitude ?? lay?.site?.coordinates?.lat;
  const lon = o?.weather?.longitude ?? lay?.site?.coordinates?.lng;
  const utc = o?.weather?.utc_offset_h;

  const dc = summary?.nameplate_dc_kwp ?? o?.dc_capacity_kwp;
  const ac = summary?.nameplate_ac_kw ?? o?.ac_capacity_kw;
  const annual = summary?.energy_to_grid_kwh ?? o?.annual_p50_kwh;

  const monthlyKwh: Array<number | null> | null = Array.isArray(p?.monthly) && p.monthly.length === 12
    ? p.monthly.map((r: any) => (isNum(r.energy_to_grid_kwh) ? r.energy_to_grid_kwh : null))
    : monthlyEnergy(hourly.data?.hourly, hourly.data?.columns, "grid_power");

  const groups = lossGroups(result);
  const rm = renderModel(lay);
  const hr = hourly.data?.hourly;
  const ambient = producingMean(hr, "temp_air", "ac_power");
  const cell = producingMean(hr, "avg_cell_temp", "ac_power");

  const inverters: Record<string, { n: number; kw: number }> = {};
  for (const iv of Array.isArray(o?.inverters_summary) ? o.inverters_summary : []) {
    const k = text(iv.model_name);
    inverters[k] ??= { n: 0, kw: 0 };
    inverters[k].n += 1;
    inverters[k].kw += isNum(iv.nominal_ac_kw) ? iv.nominal_ac_kw : 0;
  }
  const mod = result?.components?.module, inv = result?.components?.inverter;
  const wires = wireSummary(result);
  const stringReports: any[] = (result?.circuit_auto?.stringing as any[]) ?? o?.stringing ?? [];
  const sizes = stringReports.flatMap((r) => (r.strings ?? []).map((s: any) => s.module_count)).filter(isNum);

  const poles = firstOf(result?.circuit_auto?.circuit, "wiring_zones.0.combiner_poles");
  const strategy = firstOf(result?.circuit_auto?.circuit, "wiring_zones.0.stringing_strategy", "wiring_zones.0.strategy");
  const segs = (lay?.segments ?? []).filter((s) => s.visible !== false);
  const segRows = segs.map((s) => ({
    key: s.id,
    racking: rackingLabel,
    orientation: s.orientation === "portrait" ? "Potret (tegak)" : s.orientation === "landscape" ? "Lanskap (mendatar)" : "belum diisi",
    // only segments that stand on tables have a distance between them
    tableGap: (s.tableRows ?? 0) > 0 && isNum(s.rowSpacing) ? `${n(s.rowSpacing / 1000, 2)} m` : null,
    tilt: isNum(s.tilt) ? `${n(s.tilt, 0, { group: false })}°` : "belum diisi",
    az: isNum(s.azimuth) ? `${n(s.azimuth, 3, { group: false })}°` : "belum diisi",
    modules: s.panels?.length ?? null,
    kw: s.panels?.length && isNum(s.moduleWatts) ? (s.panels.length * s.moduleWatts) / 1000 : null,
  }));
  const FIRST = 11, REST = 36;
  const segChunks: typeof segRows[] = [segRows.slice(0, FIRST)];
  for (let i = FIRST; i < segRows.length; i += REST) segChunks.push(segRows.slice(i, i + REST));

  // One module-count source: the footer total is the sum of the rows above; a run on another count is flagged, never hidden.
  const segTotalModules = segRows.reduce((a, r) => a + (r.modules ?? 0), 0);
  const segTotalKw = segRows.reduce((a, r) => a + (isNum(r.kw) ? r.kw : 0), 0);
  const runModules = isNum(design?.module_count) ? design.module_count : null;
  const gaps = segRows.some((r) => r.tableGap);
  const segHead = ["Segmen", "Pemasangan", "Orientasi", "Kemiringan", "Azimut", ...(gaps ? ["Jarak antar meja"] : []), "Modul", "Daya"];
  const SegTable = ({ rows, last }: { rows: typeof segRows; last?: boolean }) => (
    <Card title="Segmen modul" style={{ marginTop: "4mm" }}>
      <table className="prd-table">
        <thead><tr>{segHead.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={segHead.length} style={{ textAlign: "center" }}>Layout belum dimuat</td></tr>}
          {rows.map((r) => (
            <tr key={r.key}><td>Segmen modul</td><td>{r.racking}</td><td>{r.orientation}</td><td>{r.tilt}</td><td>{r.az}</td>{gaps && <td>{r.tableGap ?? "-"}</td>}<td>{n(r.modules)}</td><td>{withUnit(r.kw, "kW", 2)}</td></tr>
          ))}
          {last && rows.length > 0 && (
            <tr className="is-total"><td colSpan={segHead.length - 2}><b>Total</b>{isNum(runModules) && runModules !== segTotalModules ? <span style={{ color: "#b45309" }}> - perhitungan memakai {n(runModules)} modul</span> : null}</td><td><b>{n(segTotalModules)}</b></td><td><b>{n(segTotalKw, 2)} kW</b></td></tr>
          )}
        </tbody>
      </table>
    </Card>
  );

  return (
    <div className="rpt-pages">
      <div className="no-print" style={{ width: "100%" }}><SourceNotice data={data} /></div>

      {/* ---------------- page 1 ---------------- */}
      <Sheet>
        <Header by={maker.name} />
        <div className="rpt-sheet-body">
          <h1 className="prd-title">{name}{client && <small>{client}</small>}</h1>
          <div className="prd-sub">{address || "Alamat belum diisi"}</div>
          <div className="prd-grid" style={{ gridTemplateColumns: "1fr 1.15fr 0.9fr" }}>
            <Card title="Data proyek">
              <table className="prd-table"><tbody>
                <KV k="Alamat" v={filled(address)} />
                <KV k="Pemilik" v={filled(m?.owner_name || m?.client)} />
                <KV k="Dihitung pada" v={dateTime(result?.ran_at)} />
                <KV k="Koordinat" v={isNum(lat) && isNum(lon) ? `${n(lat, 5, { group: false })}; ${n(lon, 5, { group: false })}${isNum(utc) ? ` (GMT ${utc > 0 ? "+" : ""}${dec(utc)})` : ""}` : "belum diisi"} />
                <KV k="Pemasangan" v={rackingLabel} />
              </tbody></table>
            </Card>
            <Card title="Ringkasan sistem">
              <table className="prd-table"><tbody>
                <KV k="Desain" v={name} />
                <KV k="Kapasitas DC modul" v={withUnit(dc, "kWp", 2)} />
                <KV k="Kapasitas AC inverter" v={isNum(ac) ? <>{n(ac, 2)} kW<br />Rasio DC/AC: {isNum(dc) && ac > 0 ? n(dc / ac, 2) : DASH}</> : DASH} />
                <KV k="Produksi tahunan" v={isNum(annual) ? `${n(annual / 1e6, 2)} GWh` : DASH} />
                <KV k="Performance ratio (PR)" v={pct(summary?.performance_ratio_pct ?? o?.performance_ratio_pct, 1)} />
                <KV k="kWh/kWp" v={n(summary?.specific_yield_kwh_kwp ?? o?.specific_yield_kwh_kwp, 1)} />
                <KV k="Mode ekspor" v={result ? exportModeLabel((result.input as any)?.export_limitation_mode) : DASH} />
                <KV k="Data cuaca" v={sourceLabel(result)} />
                <KV k="Versi mesin hitung" v={result?.engine_version ? `${maker.engine} v${result.engine_version}` : DASH} />
              </tbody></table>
            </Card>
            <Card title="Lokasi proyek" icon="⌖">
              <div className="prd-map">
                {lay?.backgroundImage ? <><img src={lay.backgroundImage} alt="lokasi proyek" /><span className="prd-pin" /></> : (
                  <div style={{ padding: 14, fontSize: 10, color: "#64748b" }}>Citra satelit belum diambil</div>
                )}
              </div>
            </Card>
          </div>
          <div className="prd-grid" style={{ gridTemplateColumns: "1.35fr 1fr", marginTop: "9mm" }}>
            <Card title="Produksi bulanan" icon="▥">
              <div style={{ padding: 6 }}>
                <BarChart values={monthlyKwh} labels={MONTHS_SHORT} yLabel="kWh" color="#ff9d0a" legend="Produksi" />
              </div>
            </Card>
            <Card title="Rugi-rugi sistem" icon="◔">
              <div style={{ padding: 6 }}><Donut slices={donutSlices(result)} /></div>
            </Card>
          </div>
        </div>
        <Band footer />
      </Sheet>

      {/* ---------------- page 2 ---------------- */}
      <Sheet>
        <Header by={maker.name} />
        <div className="rpt-sheet-body">
          <div className="prd-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <Card title="Produksi tahunan">
              <table className="prd-table prd-annual">
                <thead><tr><th className="sec-h" /><th>Tahap</th><th className="r out">Hasil</th><th className="r dlt">Selisih</th></tr></thead>
                <tbody>
                  {groups.length === 0 && <tr><td colSpan={4} style={{ textAlign: "center" }}>Belum dihitung</td></tr>}
                  {groups.map((g) => g.rows.map((row, i) => (
                    <tr key={`${g.section}-${row.key}`} className={isTotalRow(g, i) ? "is-total" : ""}>
                      {i === 0 && <td className="sec" rowSpan={g.rows.length}>{g.section === "irradiance" ? <>Iradiasi<br />(kWh/m²)</> : <>Energi<br />(kWh)</>}</td>}
                      <td className="r" style={isTotalRow(g, i) ? undefined : { textAlign: "right" }}>{stageLabel(row)}</td>
                      <td className="r num">{row.status === "not_modeled" && !isNum(row.annual) ? "tidak dimodelkan" : n(row.annual, 1)}</td>
                      <td className="r num delta">{isNum(row.delta_pct) ? pct(row.delta_pct, 1) : "-"}</td>
                    </tr>
                  )))}
                  <tr className="prd-sec-head"><td colSpan={4}>Suhu</td></tr>
                  <tr><td colSpan={3} className="r">Rata-rata suhu udara (jam produksi)</td><td className="r num">{isNum(ambient) ? `${n(ambient, 1)} °C` : DASH}</td></tr>
                  <tr><td colSpan={3} className="r">Rata-rata suhu sel (jam produksi)</td><td className="r">{isNum(cell) ? `${n(cell, 1)} °C` : DASH}</td></tr>
                  <tr className="prd-sec-head"><td colSpan={4}>Simulasi</td></tr>
                  <tr><td colSpan={3} className="r">Jam operasi</td><td className="r">{n(o?.operating_hours, 0)}</td></tr>
                </tbody>
              </table>
            </Card>
            <Card title="Asumsi perhitungan">
              <table className="prd-table"><tbody>
                <KV k="Data cuaca" v={sourceLabel(result)} />
                <KV k="Lokasi sudut matahari" v={cs ? (cs.solar_angle_location === "weather" ? "Koordinat data cuaca" : "Koordinat proyek") : DASH} />
                <KV k="Model transposisi" v={cs ? modelLabel(cs.transposition) : DASH} />
                <KV k="Model suhu" v={cs ? modelLabel(cs.temperature_model.model) : DASH} />
                <tr><th className="k">Parameter model suhu</th><td>
                  {cs ? Object.entries(cs.temperature_model).filter(([k]) => k !== "model").map(([k, v]) => <div key={k}>{paramLabel(k)}: {isNum(v) ? dec(v, 4) : text(v)}</div>) : DASH}
                </td></tr>
                <tr><th className="k">Soiling per bulan (%)</th><td>{cs ? <MonthGrid values={cs.soiling_pct} /> : DASH}</td></tr>
                <tr><th className="k">Albedo</th><td>{cs ? <MonthGrid values={cs.albedo} /> : DASH}</td></tr>
                {/* the rear-side rows only apply to bifacial modules */}
                {cs?.bifacial.enabled && <KV k="Mismatch sisi belakang" v={<>{pct(cs.bifacial.rear_mismatch_pct, 0)} &nbsp; Faktor bayangan belakang: {pct(cs.bifacial.rear_shading_factor_pct, 0)}</>} />}
                {cs?.bifacial.enabled && <KV k="Transparansi modul" v={pct(cs.bifacial.module_transparency_pct, 0)} />}
                <KV k="Rugi mismatch" v={cs ? pct(cs.mismatch.pct, 2) : DASH} />
                {isNum(cs?.mismatch.sigma_irradiance_pct) && <KV k="Sebaran iradiasi" v={pct(cs.mismatch.sigma_irradiance_pct, 1)} />}
                {isNum(cs?.mismatch.temp_spread_c) && <KV k="Sebaran suhu sel" v={`${n(cs.mismatch.temp_spread_c, 1)} °C`} />}
                {isNum(cs?.mismatch.module_tolerance_min_pct) && isNum(cs?.mismatch.module_tolerance_max_pct) && <KV k="Toleransi daya modul" v={`${n(cs.mismatch.module_tolerance_min_pct, 1)}% s.d. ${n(cs.mismatch.module_tolerance_max_pct, 1)}%`} />}
                <KV k="Rugi sistem AC" v={cs ? (cs.ac_loss.mode === "pct" ? pct(cs.ac_loss.pct, 2) : "Tidak diterapkan") : DASH} />
                <tr><th className="k">Karakteristik komponen</th><td>
                  <div>Modul: {mod ? `${mod.model} (${mod.manufacturer})` : DASH}{sourceOf(mod)}{cs ? ` · bifacial: ${cs.bifacial.enabled ? "ya" : "tidak"}` : ""}</div>
                  <div>Inverter: {inv ? `${inv.model} (${inv.manufacturer})` : DASH}{sourceOf(inv)}</div>
                </td></tr>
              </tbody></table>
            </Card>
          </div>
        </div>
        <Band footer />
      </Sheet>

      {/* ---------------- page 3 ---------------- */}
      <Sheet>
        <Header by={maker.name} />
        <div className="rpt-sheet-body">
          <div className="prd-grid" style={{ gridTemplateColumns: "1fr 1.7fr" }}>
            <div>
              <Card title="Daftar komponen">
                <table className="prd-table">
                  <thead><tr><th>Komponen</th><th>Jenis</th><th>Jumlah</th></tr></thead>
                  <tbody>
                    {Object.entries(inverters).map(([k, v]) => <tr key={k}><td>{k}</td><td>Inverter</td><td>{k.includes("Lump Sum") ? `Digabung jadi satu di perhitungan, ${n(v.kw, 2)} kW` : `${n(v.n)} (${n(v.kw, 2)} kW)`}</td></tr>)}
                    {Object.keys(inverters).length === 0 && <tr><td>{inv ? `${inv.model} (${inv.manufacturer})` : DASH}</td><td>Inverter</td><td>{DASH}</td></tr>}
                    <tr><td>{mod ? `${mod.manufacturer}, ${mod.model} (${n(mod.nameplate_w, 0)}W)` : DASH}</td><td>Modul</td><td>{isNum(design?.module_count) ? `${n(design.module_count)} (${withUnit(design.dc_kwp, "kWp", 2)})` : DASH}</td></tr>
                    <tr><td>{wires?.label ?? DASH}</td><td>Kabel string</td><td>{wires ? `${n(wires.count)} (${n(wires.lengthM, 1)} m)` : DASH}</td></tr>
                  </tbody>
                </table>
              </Card>
            </div>
            <div>
              <Card title="Iradiasi dan energi bulanan">
                <table className="prd-table prd-monthly">
                  <thead><tr><th>Bulan</th><th>GHI (kWh/m²)</th><th>POA (kWh/m²)</th><th>Setelah bayangan (kWh/m²)</th><th>Nameplate (kWh)</th><th>Ke jaringan (kWh)</th></tr></thead>
                  <tbody>
                    {MONTHS_LONG.map((mn, i) => {
                      const r = Array.isArray(p?.monthly) ? p.monthly[i] : null;
                      return <tr key={mn}><td>{mn}</td><td>{n(r?.ghi_kwh_m2, 1)}</td><td>{n(r?.poa_kwh_m2, 1)}</td><td>{n(r?.shaded_kwh_m2, 1)}</td><td>{n(r?.nameplate_kwh, 1)}</td><td>{n(r?.energy_to_grid_kwh, 1)}</td></tr>;
                    })}
                  </tbody>
                </table>
              </Card>
              <Card title="Rangkaian string" style={{ marginTop: "5mm" }}>
                <table className="prd-table">
                  {/* combiner and strategy are only listed when the circuit names them */}
                  <thead><tr><th>Modul per string</th>{poles != null && <th>Kutub combiner</th>}{strategy != null && <th>Pola rangkaian</th>}</tr></thead>
                  <tbody><tr>
                    <td>{sizes.length ? (Math.min(...sizes) === Math.max(...sizes) ? n(sizes[0]) : `${n(Math.min(...sizes))} - ${n(Math.max(...sizes))}`) : DASH}</td>
                    {poles != null && <td>{text(poles)}</td>}
                    {strategy != null && <td>{text(strategy)}</td>}
                  </tr></tbody>
                </table>
              </Card>
            </div>
          </div>
        </div>
        <Band footer />
      </Sheet>

      {/* ---------------- page 4 (+ continuation) ---------------- */}
      {segChunks.map((rows, ci) => (
        <Sheet key={ci}>
          <Header by={maker.name} />
          <div className="rpt-sheet-body">
            {ci === 0 && (
              <Card title="Gambar desain" icon="◈">
                <div className="prd-render">
                  {rm ? (
                    <svg viewBox={`0 0 ${rm.w} ${rm.h}`} style={{ background: "#0b120e" }}>
                      <defs>
                        <clipPath id="rpt-site-clip"><rect x="0" y="0" width={rm.w} height={rm.h} rx={Math.max(8, rm.w / 500)} /></clipPath>
                      </defs>
                      {rm.bg && (
                        <g clipPath="url(#rpt-site-clip)">
                          <g transform={`rotate(${rm.bg.rotate}, ${rm.bg.cx}, ${rm.bg.cy})`}>
                            <image href={rm.bg.href} x={rm.bg.cx - rm.bg.size / 2} y={rm.bg.cy - rm.bg.size / 2} width={rm.bg.size} height={rm.bg.size} preserveAspectRatio="xMidYMid meet" opacity="0.92" />
                          </g>
                        </g>
                      )}
                      {!rm.bg && (
                        <g stroke="#1a2e22" strokeWidth={rm.w / 400}>
                          {Array.from({ length: 20 }, (_, i) => <line key={i} x1={(rm.w / 20) * i} x2={(rm.w / 20) * i} y1="0" y2={rm.h} />)}
                        </g>
                      )}

                      {/* 1. Site Boundary Polygon (Dashed Green) */}
                      {rm.siteBoundary && (
                        <rect
                          x={rm.w * 0.015}
                          y={rm.h * 0.015}
                          width={rm.w * 0.97}
                          height={rm.h * 0.97}
                          fill={rm.bg ? "none" : "#0d1a12"}
                          stroke="#22c55e"
                          strokeWidth={Math.max(12, rm.w / 400)}
                          strokeDasharray={`${Math.max(24, rm.w / 200)} ${Math.max(16, rm.w / 350)}`}
                          rx={Math.max(10, rm.w / 600)}
                        />
                      )}

                      {/* 2. Walkways (Orange Corridors) */}
                      {rm.walkways.map((w, i) => (
                        <g key={`w${i}`}>
                          <rect
                            x={w.x}
                            y={w.y}
                            width={w.w}
                            height={w.h}
                            fill="#ea580c"
                            fillOpacity="0.55"
                            stroke="#f97316"
                            strokeWidth={Math.max(8, rm.w / 700)}
                            strokeDasharray={`${Math.max(16, rm.w / 300)} ${Math.max(12, rm.w / 500)}`}
                          />
                          <text
                            x={w.x + w.w / 2}
                            y={w.y + w.h / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#fed7aa"
                            fontSize={Math.max(16, rm.w / 65)}
                            fontWeight="800"
                            letterSpacing="1"
                          >
                            {w.label || "Jalur jalan"}
                          </text>
                        </g>
                      ))}

                      {/* 3. Obstacles (Red Keepouts) */}
                      {rm.obstacles.map((o, i) => (
                        <g key={`o${i}`}>
                          <rect
                            x={o.x}
                            y={o.y}
                            width={o.w}
                            height={o.h}
                            fill="#ef4444"
                            fillOpacity="0.5"
                            stroke="#f87171"
                            strokeWidth={Math.max(8, rm.w / 700)}
                            strokeDasharray={`${Math.max(16, rm.w / 300)} ${Math.max(12, rm.w / 500)}`}
                          />
                          {o.label && (
                            <text
                              x={o.x + o.w / 2}
                              y={o.y + o.h / 2}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#fecaca"
                              fontSize={Math.max(12, rm.w / 80)}
                              fontWeight="700"
                            >
                              {o.label}
                            </text>
                          )}
                        </g>
                      ))}

                      {/* 4. Field Segment Outlines */}
                      {rm.segments.map((seg) => {
                        if (!seg.polygon || seg.polygon.length < 3) return null;
                        const ptsStr = seg.polygon.map((p) => `${p.x},${p.y}`).join(" ");
                        return (
                          <polygon
                            key={seg.id}
                            points={ptsStr}
                            fill={seg.color}
                            fillOpacity="0.14"
                            stroke={seg.color}
                            strokeWidth={Math.max(8, rm.w / 1000)}
                            strokeDasharray={`${Math.max(20, rm.w / 250)} ${Math.max(14, rm.w / 400)}`}
                          />
                        );
                      })}

                      {/* 5. Authentic PV Modules (Aluminum Frame + Silicon Cell + Silver Busbars) */}
                      {rm.rects.map((r, i) => {
                        const framePad = Math.max(60, r.w * 0.04);
                        return (
                          <g key={i} transform={r.rot ? `rotate(${r.rot} ${r.x + r.w / 2} ${r.y + r.h / 2})` : undefined}>
                            {/* Outer Aluminum Frame with Segment Color Accent */}
                            <rect
                              x={r.x}
                              y={r.y}
                              width={r.w}
                              height={r.h}
                              rx={Math.max(2, r.w * 0.02)}
                              fill="#0f172a"
                              stroke={r.color}
                              strokeWidth={Math.max(6, rm.w / 2200)}
                            />
                            {/* Photovoltaic Deep Blue Silicon Cell */}
                            <rect
                              x={r.x + framePad}
                              y={r.y + framePad}
                              width={Math.max(1, r.w - framePad * 2)}
                              height={Math.max(1, r.h - framePad * 2)}
                              fill="#1e3a8a"
                              opacity="0.94"
                            />
                            {/* Silver Central Busbars */}
                            <line
                              x1={r.x + r.w / 2}
                              y1={r.y + framePad}
                              x2={r.x + r.w / 2}
                              y2={r.y + r.h - framePad}
                              stroke="#93c5fd"
                              strokeWidth={Math.max(2, rm.w / 7000)}
                              strokeOpacity="0.75"
                            />
                            <line
                              x1={r.x + framePad}
                              y1={r.y + r.h / 2}
                              x2={r.x + r.w - framePad}
                              y2={r.y + r.h / 2}
                              stroke="#93c5fd"
                              strokeWidth={Math.max(2, rm.w / 7000)}
                              strokeOpacity="0.6"
                            />
                          </g>
                        );
                      })}



                      {!rm.bg && <text x={rm.w / 2} y={rm.h - rm.h * 0.03} textAnchor="middle" fontSize={rm.w / 40} fill="#64748b">Citra satelit belum diambil</text>}
                      
                      {/* North Arrow and Scale */}
                      <g transform={`translate(${rm.w * 0.94} ${rm.h * 0.92})`} fill="none" stroke="#22c55e" strokeWidth={Math.max(8, rm.w / 400)}>
                        <path d={`M0 ${rm.w / 30} L0 ${-rm.w / 30} M${-rm.w / 70} ${-rm.w / 60} L0 ${-rm.w / 30} L${rm.w / 70} ${-rm.w / 60}`} />
                        <text x={rm.w / 60} y={-rm.w / 36} fontSize={Math.max(16, rm.w / 50)} fill="#22c55e" stroke="none" fontWeight="800">U</text>
                      </g>
                    </svg>
                  ) : <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>Layout belum dimuat</div>}
                  {maker.stamp && <img className="logo" src={maker.stamp} alt={maker.name} />}
                </div>
              </Card>
            )}
            <SegTable rows={rows} last={ci === segChunks.length - 1} />
          </div>
          <Band footer />
        </Sheet>
      ))}
    </div>
  );
}

/** Where a component's figures come from, when the catalogue says. */
const sourceOf = (c: { characterizations?: Array<{ is_default?: boolean; source?: string }> } | null | undefined) => {
  const source = c?.characterizations?.find((x) => x.is_default)?.source;
  return source ? ` · data ${source.toUpperCase()}` : "";
};

function MonthGrid({ values }: { values: number[] }) {
  if (values.every((v) => v === values[0])) return <>{dec(values[0])} setiap bulan</>;
  // two rows of six: twelve columns are too narrow for "0,25"
  return (
    <table className="prd-mini"><tbody>
      {[0, 6].flatMap((from) => [
        <tr key={`h${from}`}>{MONTHS_SHORT.slice(from, from + 6).map((m) => <th key={m}>{m}</th>)}</tr>,
        <tr key={from}>{values.slice(from, from + 6).map((v, i) => <td key={i}>{dec(v)}</td>)}</tr>,
      ])}
    </tbody></table>
  );
}
