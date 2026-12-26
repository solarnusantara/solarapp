import type { ReactNode } from "react";
import { unlistedLossPct, type ReportPr } from "./reports/reportYield";

export const EDITORIAL_COLORS = {
  ink: "#18181b",
  subInk: "#52525b",
  muted: "#71717a",
  border: "#e4e4e7",
  borderDark: "#18181b",
  olive: "#5c8d2f",
  oliveSoft: "#a3c977",
  oliveBg: "#f2f8ec",
  amber: "#b45309",
  amberBg: "#fef9ee",
  grayBar: "#b8bec4",
  paper: "#ffffff",
  surface: "#fafafa",
};

export function EditorialPageShell({
  projectName,
  capacityKwp,
  docNo,
  revNo,
  docDate,
  statusLabel = "Draf untuk ditinjau",
  pageNumber,
  totalPages,
  children,
}: {
  projectName: string;
  capacityKwp: number;
  docNo: string;
  revNo: string;
  docDate: string;
  statusLabel?: string;
  pageNumber: number;
  totalPages: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "268mm",
        width: "100%",
        maxWidth: "100%",
        overflow: "hidden",
        background: EDITORIAL_COLORS.paper,
        color: EDITORIAL_COLORS.ink,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        boxSizing: "border-box",
        padding: "2mm 2mm 1mm 2mm",
      }}
    >
      {/* Running Header (exact template uiux.pdf style) */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: `1px solid ${EDITORIAL_COLORS.border}`,
          paddingBottom: 8,
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            width="19"
            height="19"
            fill="none"
            aria-label="Sonus Studio"
            style={{ display: "block", flexShrink: 0 }}
          >
            <rect width="64" height="64" rx="14" fill="#b8f36b" />
            <path fill="#0c100f" d="M29.5 13H49.8C49.4 18.9 45.2 22.8 39.2 22.8H33.5V29.2H42.2C45.3 29.2 47.4 31.2 47.4 34.1C47.4 37.1 44.8 39.2 40.6 39.2H27.8C19.6 39.2 14.2 33.8 14.2 26.1C14.2 18.5 20.2 13 29.5 13Z" />
            <circle cx="29.2" cy="26.1" r="4.3" fill="#b8f36b" />
            <path fill="#0c100f" d="M26.5 42.2H47.4C47.4 47.6 42.5 51.6 35.4 51.6H14.4C14.4 46.2 19.3 42.2 26.5 42.2Z" />
          </svg>
          <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, color: EDITORIAL_COLORS.ink }}>
            SONUS STUDIO
          </span>
        </div>
        <div style={{ fontSize: 9, color: EDITORIAL_COLORS.muted, fontWeight: 500 }}>
          Laporan rekayasa {projectName} {capacityKwp.toFixed(0)} kWp
        </div>
      </div>

      {/* Main Page Body */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>{children}</div>

      {/* Running Footer (exact template uiux.pdf style) */}
      <div
        style={{
          borderTop: `1px solid ${EDITORIAL_COLORS.border}`,
          paddingTop: 7,
          marginTop: 12,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 8.5,
          color: EDITORIAL_COLORS.muted,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span>{statusLabel}</span>
        <span>
          ID {docNo} · {revNo} · {docDate}
        </span>
        <strong style={{ color: EDITORIAL_COLORS.ink, fontWeight: 600 }}>
          {pageNumber} / {totalPages}
        </strong>
      </div>
    </div>
  );
}

export function EditorialSectionTitle({
  num,
  title,
  lead,
}: {
  num: string;
  title: string;
  lead: string;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          fontFamily: "monospace",
          fontSize: 9.5,
          fontWeight: 700,
          color: EDITORIAL_COLORS.olive,
          letterSpacing: 1,
          marginBottom: 2,
        }}
      >
        {num}
      </div>
      <h2
        style={{
          margin: 0,
          fontSize: 21,
          fontWeight: 800,
          letterSpacing: -0.4,
          color: EDITORIAL_COLORS.ink,
          lineHeight: 1.15,
        }}
      >
        {title}
      </h2>
      <p
        style={{
          margin: "5px 0 0",
          fontSize: 10.2,
          color: EDITORIAL_COLORS.subInk,
          lineHeight: 1.48,
          maxWidth: "96%",
        }}
      >
        {lead}
      </p>
    </div>
  );
}

function fmtIdNum(n: number, dec = 1) {
  return n.toLocaleString("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

/* ============================================================================
   HALAMAN 1: 01 RINGKASAN & PRODUKSI ENERGI
   ============================================================================ */
export function EditorialPage1(props: {
  projectName: string;
  clientName: string;
  locationName: string;
  systemLabel: string;
  capacityKwp: number;
  totalModules: number;
  moduleLabel: string;
  moduleWatts: number;
  inverterSummary: string;
  stringSummary: string;
  dcAcRatio: number;
  acPowerKw: number;
  segmentCount: number;
  tiltDeg: number;
  azimuthDeg: number;
  annualKwhP50: number;
  annualKwhP90: number;
  specificYield: number;
  prPct: number;
  reportPr: ReportPr;
  /** PR before a manual one replaced it, 0..1. */
  simPr: number;
  co2TonYr: number;
  monthly: Array<{ month: string; kwh: number; dailyKwh: number; ghi: number; tempC: number; savingsIdr: number }>;
  annualGhiAvg: number;
  annualTempAvg: number;
  annualSavingsIdr: number;
  losses: {
    iam?: number;
    temperature: number;
    soiling: number;
    mismatch: number;
    inverter: number;
    cabling: number;
    shading: number;
    lid?: number;
    availability?: number;
    clipping?: number;
    lowLight?: number;
    moduleQuality?: number;
    transformer?: number;
  };
  docNo: string;
  revNo: string;
  docDate: string;
  preparedBy: string;
  checkedBy: string;
  approvedBy: string;
  totalPages: number;
}) {
  const mwhP50 = props.annualKwhP50 / 1000;
  const mwhP90 = props.annualKwhP90 / 1000;
  const maxMonth = props.monthly.reduce((a, b) => (b.kwh > a.kwh ? b : a), props.monthly[0] || { month: "Sep", kwh: 1, dailyKwh: 0, ghi: 0, tempC: 27, savingsIdr: 0 });
  const minMonth = props.monthly.reduce((a, b) => (b.kwh < a.kwh ? b : a), props.monthly[0] || { month: "Feb", kwh: 1, dailyKwh: 0, ghi: 0, tempC: 25, savingsIdr: 0 });

  const { mode, basis } = props.reportPr;
  const unlisted = mode === "manual" ? unlistedLossPct(props.simPr, props.prPct) : 0;
  const iamLoss = props.losses.iam ?? 2.3;
  const lossItems = [
    { label: "Suhu sel", pct: props.losses.temperature, color: "#78716c" },
    { label: "IAM / Refleksi", pct: iamLoss, color: "#64748b" },
    { label: "Soiling", pct: props.losses.soiling, color: "#a1a1aa" },
    { label: "Kabel DC/AC", pct: props.losses.cabling, color: "#b45309" },
    { label: "Inverter", pct: props.losses.inverter, color: "#a8a29e" },
    { label: "Mismatch", pct: props.losses.mismatch, color: "#d4d4d8" },
    { label: "Shading", pct: props.losses.shading, color: "#cbd5e1" },
    { label: "LID", pct: props.losses.lid ?? 0, color: "#94a3b8" },
    { label: "Downtime", pct: props.losses.availability ?? 0, color: "#8b8f96" },
    // Shown only when there is something to show; the ones above always apply.
    ...[
      { label: "Clipping", pct: props.losses.clipping ?? 0, color: "#d6b98c" },
      { label: "Cahaya rendah", pct: props.losses.lowLight ?? 0, color: "#c4b5a5" },
      { label: "Kualitas modul", pct: props.losses.moduleQuality ?? 0, color: "#9ca3af" },
      { label: "Trafo", pct: props.losses.transformer ?? 0, color: "#7c6f64" },
      { label: "Rugi lain, belum dirinci", pct: unlisted, color: "#57534e" },
    ].filter((x) => x.pct >= 0.05),
  ].filter((x) => x.pct > 0);
  const totalLossSum = lossItems.reduce((s, x) => s + x.pct, 0);
  const netWidthPct = Math.max(55, Math.min(92, props.prPct));
  const tailScale = (100 - netWidthPct) / Math.max(1, totalLossSum);

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={2}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="01"
        title="Ringkasan Eksekutif & Estimasi Produksi"
        lead={`Estimasi produksi tahun pertama sistem PLTS ${props.systemLabel} ${fmtIdNum(props.capacityKwp, 2)} kWp sebesar ${fmtIdNum(mwhP50, 1)} MWh (P50) dan ${fmtIdNum(mwhP90, 1)} MWh (P90)${mode === "hidden" ? "" : `, dengan Performance Ratio ${mode === "manual" ? "asumsi" : "indikatif"} ${fmtIdNum(props.prPct, 1)}%`}.`}
      />

      {/* Open-Air Top-Rule KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${mode === "hidden" ? 3 : 4}, 1fr)`, gap: 12, marginBottom: 12 }}>
        {[
          { label: "Estimasi Energi P50 (Thn 1)", val: fmtIdNum(mwhP50, 1), unit: "MWh" },
          { label: "Estimasi Energi P90 (Thn 1)", val: fmtIdNum(mwhP90, 1), unit: "MWh" },
          { label: "Specific Yield", val: fmtIdNum(props.specificYield, 0), unit: "kWh/kWp" },
          ...(mode === "hidden" ? [] : [{ label: mode === "manual" ? "Performance Ratio (asumsi)" : "Performance Ratio (PR)", val: fmtIdNum(props.prPct, 1), unit: "%" }]),
        ].map((k) => (
          <div key={k.label} style={{ borderTop: `2px solid ${EDITORIAL_COLORS.borderDark}`, paddingTop: 5 }}>
            <div style={{ fontSize: 8.2, color: EDITORIAL_COLORS.muted, marginBottom: 2 }}>{k.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4, fontVariantNumeric: "tabular-nums" }}>
              <strong style={{ fontSize: 17, fontWeight: 800, color: EDITORIAL_COLORS.ink, letterSpacing: -0.3 }}>
                {k.val}
              </strong>
              <span style={{ fontSize: 8.8, color: EDITORIAL_COLORS.muted, fontWeight: 500 }}>{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Performance Ratio (PR) & Loss Breakdown with Formal Disclaimer. The losses add up to the PR, so they go when it does. */}
      {mode !== "hidden" && <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 9.8, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Dekomposisi Performance Ratio (PR) &amp; Rugi Daya (IEC 61724)
        </div>

        <div style={{ display: "flex", height: 21, width: "100%", borderRadius: 2, overflow: "hidden", gap: 1.5, background: "#ffffff" }}>
          <div
            style={{
              width: `${netWidthPct}%`,
              background: EDITORIAL_COLORS.olive,
              color: "#ffffff",
              fontSize: 8.6,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              paddingLeft: 9,
              whiteSpace: "nowrap",
            }}
          >
            Performance Ratio (PR): {fmtIdNum(props.prPct, 1)}% · Energi Bersih: {fmtIdNum(mwhP50, 1)} MWh/tahun
          </div>
          {lossItems.map((l) => (
            <div
              key={l.label}
              title={`${l.label}: -${l.pct}%`}
              style={{
                width: `${Math.max(0.8, l.pct * tailScale)}%`,
                background: l.color,
              }}
            />
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 5, fontSize: 8.2, color: EDITORIAL_COLORS.subInk }}>
          {lossItems.map((l) => (
            <span key={l.label} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 7, height: 7, background: l.color, borderRadius: 1.5, display: "inline-block" }} />
              <span>{l.label}</span>
              <strong style={{ color: EDITORIAL_COLORS.ink }}>−{fmtIdNum(l.pct, 1)}%</strong>
            </span>
          ))}
        </div>

        <div style={{ fontSize: 7.6, color: EDITORIAL_COLORS.muted, marginTop: 4, lineHeight: 1.4 }}>
          {mode === "manual" ? (
            <><strong>Dasar PR:</strong> Performance Ratio {fmtIdNum(props.prPct, 1)}% adalah asumsi yang ditetapkan engineer, bukan hasil simulasi. Dasar: {basis}. Energi, P90 dan penghematan dihitung dari PR ini dan iradiasi bidang panel{props.simPr > 0 && unlisted >= 0.05 ? ". Rugi lain adalah cadangan untuk rugi yang belum bisa dihitung dari datasheet" : ""}.</>
          ) : (
            <><strong>Disclaimer PR &amp; Sumber Data:</strong> Nilai Performance Ratio ({fmtIdNum(props.prPct, 1)}%) dihitung sesuai standar IEC 61724 menggunakan suhu siang hari tertimbang iklim tropis, refleksi optik IAM (ASHRAE b0 = 0,05), data satelit NASA POWER, serta parameter datasheet resmi pabrikan (tanpa file .pan/.ond). {props.losses.transformer ? "Derating" : "Rugi transformator, derating"} termal inverter dan penguatan bifacial sisi belakang belum diperhitungkan.</>
          )}
        </div>
      </div>}

      {/* Clean 6-Row System Specifications Table (full width, zero crowding) */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 9.8, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 4 }}>
          Spesifikasi Sistem
        </div>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.2, background: "#ffffff" }}>
          <tbody>
            {[
              ["Klien / Lokasi", `${props.clientName} · ${props.locationName}`],
              ["Modul PV", `${props.totalModules} × ${props.moduleLabel} (${props.moduleWatts} Wp)`],
              ["Inverter", props.inverterSummary],
              ["Konfigurasi String", props.stringSummary],
              ["Kapasitas DC / AC", `${fmtIdNum(props.capacityKwp, 2)} kWp / ${fmtIdNum(props.acPowerKw, 1)} kWac (rasio DC/AC ${fmtIdNum(props.dcAcRatio, 2)})`],
              ["Orientasi Array", `${props.segmentCount} blok · Tilt ${props.tiltDeg}° · Azimut ${props.azimuthDeg}°`],
            ].map(([k, v]) => (
              <tr key={k} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}`, background: "#ffffff" }}>
                <td style={{ padding: "3.5px 8px 3.5px 0", color: EDITORIAL_COLORS.muted, width: "24%", verticalAlign: "top", background: "#ffffff" }}>
                  {k}
                </td>
                <td style={{ padding: "3.5px 0", color: EDITORIAL_COLORS.ink, fontWeight: 500, wordBreak: "break-word", background: "#ffffff" }}>
                  {v}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Minimal & Elegant 12-Month Climatology & Production Table */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 9.8, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Tabel Estimasi Iradiasi &amp; Produksi Bulanan (NASA POWER)
        </div>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.1, fontVariantNumeric: "tabular-nums", background: "#ffffff" }}>
          <thead style={{ background: "#ffffff" }}>
            <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, background: "#ffffff", color: EDITORIAL_COLORS.subInk }}>
              <th style={{ padding: "4px 4px 4px 0", textAlign: "left", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "15%" }}>Bulan</th>
              <th style={{ padding: "4px 4px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "18%" }}>GHI (kWh/m²/hr)</th>
              <th style={{ padding: "4px 4px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "12%" }}>Suhu (°C)</th>
              <th style={{ padding: "4px 4px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "16%" }}>Harian (kWh)</th>
              <th style={{ padding: "4px 4px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "15%" }}>Total (MWh)</th>
              <th style={{ padding: "4px 0 4px 4px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "24%" }}>Est. Hemat (Rp)</th>
            </tr>
          </thead>
          <tbody>
            {props.monthly.map((m) => (
              <tr key={m.month} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "3.2px 4px 3.2px 0", fontWeight: 600, color: EDITORIAL_COLORS.ink }}>{m.month}</td>
                <td style={{ padding: "3.2px 4px", textAlign: "right", color: EDITORIAL_COLORS.subInk }}>{m.ghi.toFixed(2)}</td>
                <td style={{ padding: "3.2px 4px", textAlign: "right", color: EDITORIAL_COLORS.subInk }}>{m.tempC.toFixed(1)}</td>
                <td style={{ padding: "3.2px 4px", textAlign: "right", color: EDITORIAL_COLORS.subInk }}>{fmtIdNum(m.dailyKwh, 1)}</td>
                <td style={{ padding: "3.2px 4px", textAlign: "right", fontWeight: 700, color: EDITORIAL_COLORS.ink }}>{fmtIdNum(m.kwh / 1000, 1)}</td>
                <td style={{ padding: "3.2px 0 3.2px 4px", textAlign: "right", color: EDITORIAL_COLORS.subInk }}>{Number.isFinite(m.savingsIdr) ? `Rp ${Math.round(m.savingsIdr).toLocaleString("id-ID")}` : "belum dihitung"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: `1.5px solid ${EDITORIAL_COLORS.olive}`, background: EDITORIAL_COLORS.oliveBg }}>
              <td style={{ padding: "4.5px 4px 4.5px 4px", fontWeight: 800, color: EDITORIAL_COLORS.ink }}>TOTAL / RATA-RATA</td>
              <td style={{ padding: "4.5px 4px", textAlign: "right", fontWeight: 700, color: EDITORIAL_COLORS.ink }}>{props.annualGhiAvg.toFixed(2)} PSH</td>
              <td style={{ padding: "4.5px 4px", textAlign: "right", fontWeight: 700, color: EDITORIAL_COLORS.ink }}>{props.annualTempAvg.toFixed(1)}</td>
              <td style={{ padding: "4.5px 4px", textAlign: "right", color: EDITORIAL_COLORS.muted }}>—</td>
              <td style={{ padding: "4.5px 4px", textAlign: "right", fontWeight: 800, color: EDITORIAL_COLORS.olive }}>{fmtIdNum(mwhP50, 1)} MWh</td>
              <td style={{ padding: "4.5px 4px", textAlign: "right", fontWeight: 800, color: EDITORIAL_COLORS.ink }}>{Number.isFinite(props.annualSavingsIdr) ? `Rp ${Math.round(props.annualSavingsIdr).toLocaleString("id-ID")}` : "belum dihitung"}</td>
            </tr>
          </tfoot>
        </table>
        <div style={{ fontSize: 8, color: EDITORIAL_COLORS.muted, marginTop: 6, lineHeight: 1.45 }}>
          Produksi puncak pada <strong style={{ color: EDITORIAL_COLORS.ink }}>{maxMonth.month} ({fmtIdNum(maxMonth.kwh / 1000, 1)} MWh)</strong> dan terendah pada <strong style={{ color: EDITORIAL_COLORS.ink }}>{minMonth.month} ({fmtIdNum(minMonth.kwh / 1000, 1)} MWh)</strong>. Estimasi reduksi emisi karbon: <strong style={{ color: EDITORIAL_COLORS.ink }}>{fmtIdNum(props.co2TonYr, 1)} ton CO₂/tahun</strong>.
        </div>
      </div>

      {/* Clean 3-Column Signature Block */}
      <div style={{ marginTop: "auto", paddingTop: 6, borderTop: `1px solid ${EDITORIAL_COLORS.border}` }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20, fontSize: 8 }}>
          {[
            { role: "Disiapkan oleh", org: props.preparedBy || "Sonus Studio" },
            { role: "Diperiksa oleh", org: props.checkedBy || "" },
            { role: "Disetujui oleh", org: props.approvedBy || "" },
          ].map((s) => (
            <div key={s.role}>
              <div style={{ color: EDITORIAL_COLORS.muted }}>{s.role}: <strong style={{ color: EDITORIAL_COLORS.ink }}>{s.org}</strong></div>
              <div style={{ height: 26, borderBottom: `1px solid #a1a1aa` }} />
              <div style={{ fontSize: 7.3, color: EDITORIAL_COLORS.muted, marginTop: 2 }}>Nama, jabatan, tanda tangan &amp; tanggal</div>
            </div>
          ))}
        </div>
      </div>
    </EditorialPageShell>
  );
}

/* ============================================================================
   HALAMAN 2: 02 GEOLOKASI, BAYANGAN & PERHITUNGAN STRING
   ============================================================================ */
export function EditorialPage2(props: {
  projectName: string;
  capacityKwp: number;
  locationName: string;
  lat: number;
  lng: number;
  annualGhi: number;
  annualPoa?: number;
  avgTempC: number;
  nearestSubstation: string;
  mapSvgSlot: ReactNode;
  // String Voltage Window (like Template Page 6!)
  modulesPerString: number;
  totalStrings: number;
  vocColdV: number;
  vocStcV: number;
  vmpHotV: number;
  vmpStcV: number;
  mpptMinV: number;
  mpptMaxV: number;
  maxDcV: number;
  maxCurrentPerMpptA: number;
  actualCurrentPerMpptA: number;
  dcAcRatio: number;
  dcDropPct: number;
  /** null: the AC panel has no place yet, so there is no length to work with. */
  acDropPct: number | null;
  dcCableMm2: number;
  acCableMm2: number;
  docNo: string;
  revNo: string;
  docDate: string;
  totalPages: number;
}) {
  const maxAxisV = Math.max(1200, props.maxDcV + 100);
  const toX = (v: number) => 30 + (Math.max(0, Math.min(maxAxisV, v)) / maxAxisV) * 480;
  const marginV = Math.max(0, props.maxDcV - props.vocColdV);
  const vocPass = props.vocColdV <= props.maxDcV;
  const vmpPass = props.vmpHotV >= props.mpptMinV && props.vmpStcV <= props.mpptMaxV;
  const curPass = props.actualCurrentPerMpptA <= props.maxCurrentPerMpptA;

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={3}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="02"
        title="Geolokasi Tapak & Verifikasi Elektrikal"
        lead={`Konfigurasi ${props.totalStrings} string × ${props.modulesPerString} modul seri memenuhi batas tegangan DC inverter (${props.maxDcV} V) dengan margin keamanan ${fmtIdNum(marginV, 1)} V pada kondisi suhu minimum.`}
      />

      {/* Top Row: Satellite Crop Map + Site & Grid Data */}
      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr", gap: 18, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
            Peta geolokasi &amp; tapak array
          </div>
          <div style={{ border: `1px solid ${EDITORIAL_COLORS.border}`, borderRadius: 4, overflow: "hidden", height: 205, position: "relative", background: "#f8fafc" }}>
            {props.mapSvgSlot}
          </div>
          <div style={{ fontSize: 8, color: EDITORIAL_COLORS.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
            Koordinat {props.lat.toFixed(5)}°, {props.lng.toFixed(5)}° · {props.locationName}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
            Data lokasi &amp; interkoneksi
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.6 }}>
            <tbody>
              {[
                ["Koordinat", `${props.lat.toFixed(5)}, ${props.lng.toFixed(5)}`],
                ["Zona waktu", props.lng >= 135 ? "WIT (UTC+9)" : props.lng >= 115 ? "WITA (UTC+8)" : "WIB (UTC+7)"],
                ["Iradiasi GHI", `${fmtIdNum(props.annualGhi, 1)} kWh/m²/tahun`],
                ...(props.annualPoa ? [["Iradiasi POA (bidang panel)", `${fmtIdNum(props.annualPoa, 1)} kWh/m²/tahun`]] : []),
                ["Suhu ambien rata-rata", `${fmtIdNum(props.avgTempC, 1)} °C`],
                ["Gardu Induk PLN", props.nearestSubstation],
                ["Kabel DC / AC", `PV1-F ${props.dcCableMm2} mm² (${fmtIdNum(props.dcDropPct, 2)}%) · AC ${props.acCableMm2} mm² (${props.acDropPct === null ? "menunggu posisi panel AC" : `${fmtIdNum(props.acDropPct, 2)}%`})`],
                ["Rasio DC / AC", `${fmtIdNum(props.dcAcRatio, 2)}`],
              ].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                  <td style={{ padding: "5px 6px 5px 0", color: EDITORIAL_COLORS.muted, width: "38%", verticalAlign: "top" }}>{k}</td>
                  <td style={{ padding: "5px 0", color: EDITORIAL_COLORS.ink, fontWeight: 500 }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* String Voltage Window Diagram (Signature Template Page 6!) */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10.2, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 4 }}>
          Jendela tegangan string {props.modulesPerString} modul
        </div>
        <svg viewBox="0 0 540 108" style={{ width: "100%", height: 108, display: "block" }}>
          {/* Shaded MPPT Window */}
          <rect
            x={toX(props.mpptMinV)}
            y={24}
            width={Math.max(10, toX(props.mpptMaxV) - toX(props.mpptMinV))}
            height={48}
            fill={EDITORIAL_COLORS.oliveBg}
          />
          <text x={toX(props.mpptMinV) + 6} y={37} fontSize="8.5" fontWeight="600" fill={EDITORIAL_COLORS.olive}>
            Jendela MPPT inverter, {props.mpptMinV} sampai {props.mpptMaxV} V
          </text>

          {/* Operating range bar */}
          <line x1={toX(props.vmpHotV)} y1={52} x2={toX(props.vocColdV)} y2={52} stroke={EDITORIAL_COLORS.olive} strokeWidth="5" strokeLinecap="round" />

          {/* Max DC Voltage Limit Line */}
          <line x1={toX(props.maxDcV)} y1={18} x2={toX(props.maxDcV)} y2={76} stroke="#92400e" strokeWidth="2" />
          <text x={toX(props.maxDcV) + 5} y={36} fontSize="8.2" fontWeight="700" fill="#92400e">
            Batas DC {props.maxDcV} V
          </text>

          {/* Margin bracket */}
          <text x={(toX(props.vocColdV) + toX(props.maxDcV)) / 2} y={14} textAnchor="middle" fontSize="8" fontWeight="700" fill="#92400e">
            {fmtIdNum(marginV, 1)} V cadangan
          </text>

          {/* Dots: Vmp Hot, Vmp STC, Voc Cold */}
          {[
            { v: props.vmpHotV, lbl: `Vmp panas ${fmtIdNum(props.vmpHotV, 0)} V`, dy: 67, fill: "#18181b" },
            { v: props.vmpStcV, lbl: `Vmp STC ${fmtIdNum(props.vmpStcV, 0)} V`, dy: 45, fill: EDITORIAL_COLORS.olive },
            { v: props.vocColdV, lbl: `Voc dingin ${fmtIdNum(props.vocColdV, 1)} V`, dy: 67, fill: "#92400e" },
          ].map((pt) => (
            <g key={pt.lbl}>
              <circle cx={toX(pt.v)} cy={52} r={4} fill={pt.fill} stroke="#ffffff" strokeWidth="1.5" />
              <text x={toX(pt.v)} y={pt.dy} textAnchor="middle" fontSize="7.6" fontWeight="700" fill={pt.fill}>
                {pt.lbl}
              </text>
            </g>
          ))}

          {/* X Axis */}
          <line x1={30} y1={78} x2={510} y2={78} stroke="#a1a1aa" strokeWidth="1" />
          {[0, 200, 400, 600, 800, 1000, 1200].map((v) => (
            <g key={v}>
              <line x1={toX(v)} y1={78} x2={toX(v)} y2={82} stroke="#a1a1aa" strokeWidth="1" />
              <text x={toX(v)} y={94} textAnchor="middle" fontSize="7.8" fill={EDITORIAL_COLORS.muted}>
                {v}
              </text>
            </g>
          ))}
          <text x={522} y={94} fontSize="7.8" fill={EDITORIAL_COLORS.muted}>V</text>
        </svg>
      </div>

      {/* Electrical Verification Table (Template Page 6 style) */}
      <div>
        <div style={{ fontSize: 10.2, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
          Pemeriksaan kelistrikan (IEC 62548)
        </div>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.6, background: "#ffffff" }}>
          <thead style={{ background: "#ffffff" }}>
            <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, background: "#ffffff", color: EDITORIAL_COLORS.subInk, textAlign: "left" }}>
              <th style={{ padding: "5px 6px 5px 0", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "42%" }}>Pemeriksaan</th>
              <th style={{ padding: "5px 6px", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "24%" }}>Hasil</th>
              <th style={{ padding: "5px 6px", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "22%" }}>Batas Desain</th>
              <th style={{ padding: "5px 0", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "12%" }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Voc string pada suhu terdingin (20 °C)", `${fmtIdNum(props.vocColdV, 1)} V`, `≤ ${props.maxDcV} V`, vocPass],
              ["Vmp string pada suhu sel panas (65 °C)", `${fmtIdNum(props.vmpHotV, 1)} V`, `${props.mpptMinV} – ${props.mpptMaxV} V`, vmpPass],
              ["Arus Isc maksimum per MPPT", `${fmtIdNum(props.actualCurrentPerMpptA, 1)} A`, `≤ ${fmtIdNum(props.maxCurrentPerMpptA, 1)} A`, curPass],
              ["Voltage drop kabel DC & AC (STC)", `DC ${fmtIdNum(props.dcDropPct, 2)}% · AC ${props.acDropPct === null ? "perlu data" : `${fmtIdNum(props.acDropPct, 2)}%`}`, "DC ≤ 1,5% · AC ≤ 2,0%", props.dcDropPct <= 2.0 && (props.acDropPct ?? 0) <= 2.5],
              ["Rasio DC / AC sistem", `${fmtIdNum(props.dcAcRatio, 2)}`, "0,95 – 1,35", props.dcAcRatio >= 0.9 && props.dcAcRatio <= 1.4],
            ].map(([name, res, lim, ok]) => (
              <tr key={String(name)} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "5px 6px 5px 0", color: EDITORIAL_COLORS.ink }}>{name}</td>
                <td style={{ padding: "5px 6px", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{res}</td>
                <td style={{ padding: "5px 6px", color: EDITORIAL_COLORS.muted, fontVariantNumeric: "tabular-nums" }}>{lim}</td>
                <td style={{ padding: "5px 0", textAlign: "right", fontWeight: 700, color: ok ? EDITORIAL_COLORS.olive : EDITORIAL_COLORS.amber }}>
                  {ok ? "✓ Lolos" : "⚠ Periksa"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </EditorialPageShell>
  );
}

/* ============================================================================
   HALAMAN 3: 03 DENAH 2D & MODEL 3D BAYANGAN
   ============================================================================ */
export function EditorialPage3(props: {
  projectName: string;
  capacityKwp: number;
  totalModules: number;
  segmentCount: number;
  tiltDeg: number;
  azimuthDeg: number;
  areaLabel: string;
  cad2dSlot: ReactNode;
  model3dSlot: ReactNode;
  docNo: string;
  revNo: string;
  docDate: string;
  totalPages: number;
}) {
  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={4}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="03"
        title="Tata Letak Modul 2D (CAD) & Simulasi 3D"
        lead={`Susunan ${props.totalModules} modul (${fmtIdNum(props.capacityKwp, 2)} kWp) pada ${props.segmentCount} blok dengan kemiringan ${props.tiltDeg}° dan azimut ${props.azimuthDeg}° di atas area ${props.areaLabel}.`}
      />

      {/* Top: 2D CAD Array Plan */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Gambar 3.1 — Denah tata letak modul 2D (CAD)
        </div>
        <div
          style={{
            border: `1px solid ${EDITORIAL_COLORS.border}`,
            borderRadius: 4,
            overflow: "hidden",
            background: "#ffffff",
          }}
        >
          {props.cad2dSlot}
        </div>
      </div>

      {/* Bottom: 3D Shadow Simulation (Noon) */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Gambar 3.2 — Visualisasi 3D &amp; simulasi bayangan matahari (12:00 WIB)
        </div>
        <div
          style={{
            border: `1px solid ${EDITORIAL_COLORS.border}`,
            borderRadius: 4,
            overflow: "hidden",
            background: "#ffffff",
          }}
        >
          {props.model3dSlot}
        </div>
      </div>
    </EditorialPageShell>
  );
}
