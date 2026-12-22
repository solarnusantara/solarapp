import { EDITORIAL_COLORS, EditorialPageShell, EditorialSectionTitle } from "./EditorialReportPages";
import type { HourlySimResponse } from "./api";

function fmtIdNum(n: number, dec = 1) {
  return n.toLocaleString("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

/* ============================================================================
   L01: SAMPUL PROPOSAL INDIKATIF (A4)
   ============================================================================ */
export function EditorialCoverPage(props: {
  projectName: string;
  clientName: string;
  locationName: string;
  systemLabel: string;
  capacityKwp: number;
  acPowerKw: number;
  totalModules: number;
  moduleLabel: string;
  inverterSummary: string;
  annualMwhP50: number;
  /** null leaves the PR out. */
  prPct: number | null;
  specificYield: number;
  docNo: string;
  revNo: string;
  docDate: string;
  totalPages: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        minHeight: "297mm",
        width: "100%",
        boxSizing: "border-box",
        background: "#0f1712",
        color: "#f1f5f2",
        padding: "16mm 14mm 12mm 14mm",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Decorative subtle PV grid motif */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(12, 1fr)",
          gap: 3,
          opacity: 0.22,
          marginBottom: "10mm",
        }}
      >
        {Array.from({ length: 24 }).map((_, i) => (
          <div
            key={i}
            style={{
              height: 18,
              borderRadius: 2,
              background: i % 5 === 0 ? "#b8f36b" : "#3a5a3f",
            }}
          />
        ))}
      </div>

      {/* Header Logo */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            width="32"
            height="32"
            fill="none"
            aria-label="Sonus Studio"
            style={{ display: "block", flexShrink: 0 }}
          >
            <rect width="64" height="64" rx="14" fill="#b8f36b" />
            <path fill="#0c100f" d="M29.5 13H49.8C49.4 18.9 45.2 22.8 39.2 22.8H33.5V29.2H42.2C45.3 29.2 47.4 31.2 47.4 34.1C47.4 37.1 44.8 39.2 40.6 39.2H27.8C19.6 39.2 14.2 33.8 14.2 26.1C14.2 18.5 20.2 13 29.5 13Z" />
            <circle cx="29.2" cy="26.1" r="4.3" fill="#b8f36b" />
            <path fill="#0c100f" d="M26.5 42.2H47.4C47.4 47.6 42.5 51.6 35.4 51.6H14.4C14.4 46.2 19.3 42.2 26.5 42.2Z" />
          </svg>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: 1.2, color: "#f1f5f2" }}>
              SONUS STUDIO
            </div>
            <div style={{ fontSize: 8.5, letterSpacing: 1.6, color: "#97a69c" }}>
              PROPOSAL INDIKATIF PLTS
            </div>
          </div>
        </div>
        <div style={{ fontSize: 9, color: "#97a69c", textAlign: "right", fontFamily: "monospace" }}>
          <div>{props.docNo}</div>
          <div>{props.revNo} · {props.docDate}</div>
        </div>
      </div>

      {/* Main Title Block */}
      <div style={{ margin: "auto 0", padding: "14mm 0" }}>
        <div
          style={{
            display: "inline-block",
            padding: "4px 10px",
            borderRadius: 999,
            border: "1px solid #3c5d37",
            background: "#18281c",
            color: "#b8f36b",
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: 1.4,
            marginBottom: 14,
          }}
        >
          {props.systemLabel.toUpperCase()} · {fmtIdNum(props.capacityKwp, 2)} kWp
        </div>

        <h1
          style={{
            margin: "0 0 12px",
            fontSize: 30,
            lineHeight: 1.15,
            fontWeight: 800,
            letterSpacing: -0.7,
            color: "#ffffff",
            maxWidth: "95%",
          }}
        >
          {props.projectName}
        </h1>
        <p style={{ margin: 0, fontSize: 12, color: "#b6c2b9", lineHeight: 1.55, maxWidth: "85%" }}>
          {props.clientName} · {props.locationName}
        </p>

        {/* Key Hero Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${props.prPct === null ? 3 : 4}, 1fr)`,
            gap: 12,
            marginTop: "14mm",
            paddingTop: "7mm",
            borderTop: "1px solid #2b3f30",
          }}
        >
          {[
            { label: "Kapasitas DC", val: `${fmtIdNum(props.capacityKwp, 2)}`, unit: "kWp" },
            { label: "Energi Thn 1 (P50)", val: `${fmtIdNum(props.annualMwhP50, 1)}`, unit: "MWh" },
            { label: "Specific Yield", val: `${fmtIdNum(props.specificYield, 0)}`, unit: "kWh/kWp" },
            ...(props.prPct === null ? [] : [{ label: "Performance Ratio", val: `${fmtIdNum(props.prPct, 1)}`, unit: "%" }]),
          ].map((k) => (
            <div key={k.label}>
              <div style={{ fontSize: 8.5, color: "#97a69c", marginBottom: 4 }}>{k.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                <strong style={{ fontSize: 22, fontWeight: 800, color: "#b8f36b", fontVariantNumeric: "tabular-nums" }}>
                  {k.val}
                </strong>
                <span style={{ fontSize: 9.5, color: "#b6c2b9" }}>{k.unit}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer Specs */}
      <div
        style={{
          borderTop: "1px solid #2b3f30",
          paddingTop: 12,
          display: "grid",
          gridTemplateColumns: "1.4fr 1.4fr 0.6fr",
          gap: 12,
          fontSize: 9,
          color: "#b6c2b9",
        }}
      >
        <div>
          <div style={{ fontSize: 7.8, color: "#7f9286", marginBottom: 2 }}>MODUL PV</div>
          <div style={{ color: "#f1f5f2", fontWeight: 600 }}>
            {props.totalModules} × {props.moduleLabel}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 7.8, color: "#7f9286", marginBottom: 2 }}>INVERTER ({fmtIdNum(props.acPowerKw, 1)} kWac)</div>
          <div style={{ color: "#f1f5f2", fontWeight: 600 }}>{props.inverterSummary}</div>
        </div>
        <div style={{ textAlign: "right", alignSelf: "end" }}>
          <span style={{ color: "#97a69c" }}>Halaman 1 / {props.totalPages}</span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   L12/L13: PROYEKSI DEGRADASI 25 TAHUN, SUMBER DATA & DISCLAIMER
   ============================================================================ */
export function EditorialDegradationAndSourcesPage(props: {
  projectName: string;
  capacityKwp: number;
  annualMwhYear1: number;
  degradationPctPerYear: number;
  moduleLabel: string;
  inverterSummary: string;
  simSource: string;
  showPr: boolean;
  /** A transformer loss was entered for this project. */
  transformerLoss: boolean;
  thermalModelNote?: string;
  docNo: string;
  revNo: string;
  docDate: string;
  pageNumber: number;
  totalPages: number;
}) {
  const deg = Math.max(0.2, Math.min(1.5, props.degradationPctPerYear || 0.45));
  const years = Array.from({ length: 25 }, (_, i) => {
    const y = i + 1;
    const mwh = props.annualMwhYear1 * Math.pow(1 - deg / 100, y - 1);
    return { year: y, mwh, pct: Math.pow(1 - deg / 100, y - 1) * 100 };
  });
  const total25Mwh = years.reduce((s, r) => s + r.mwh, 0);
  const keyYears = years.filter((r) => [1, 5, 10, 15, 20, 25].includes(r.year));

  const w = 680;
  const h = 155;
  const padL = 44;
  const padR = 22;
  const padB = 22;
  const padT = 14;
  const maxVal = Math.max(1, props.annualMwhYear1 * 1.08);
  const slotW = (w - padL - padR) / 25;
  const barW = Math.max(4, slotW - 3);

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      pageNumber={props.pageNumber}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="06"
        title="Proyeksi Produksi 25 Tahun & Sumber Data"
        lead={`Proyeksi energi selama masa operasi 25 tahun dengan asumsi degradasi linear modul ${fmtIdNum(deg, 2)}%/tahun (total kumulatif ${fmtIdNum(total25Mwh, 0)} MWh).`}
      />

      {/* 25-year Bar Chart */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 9.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 6 }}>
          Estimasi Energi Tahunan (MWh/tahun)
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: "auto", display: "block", border: `1px solid ${EDITORIAL_COLORS.border}`, borderRadius: 4, background: "#fafafa" }}>
          {[0, 0.5, 1].map((frac) => {
            const y = padT + (1 - frac) * (h - padT - padB);
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e4e4e7" strokeWidth="1" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="8" fill="#71717a">
                  {fmtIdNum(maxVal * frac, 0)}
                </text>
              </g>
            );
          })}
          {years.map((r, i) => {
            const bh = (r.mwh / maxVal) * (h - padT - padB);
            const x = padL + i * slotW + 1.5;
            const y = h - padB - bh;
            return (
              <g key={r.year}>
                <rect x={x} y={y} width={Math.max(4, barW)} height={bh} rx="1.5" fill={r.year === 1 || r.year === 25 ? EDITORIAL_COLORS.olive : EDITORIAL_COLORS.oliveSoft} />
                {(r.year === 1 || r.year % 5 === 0) && (
                  <text x={x + barW / 2} y={h - 7} textAnchor="middle" fontSize="7.5" fill="#52525b">
                    {r.year}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Milestone Table */}
      <div style={{ marginBottom: 16 }}>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.5, fontVariantNumeric: "tabular-nums", background: "#ffffff" }}>
          <thead style={{ background: "#ffffff" }}>
            <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, color: EDITORIAL_COLORS.subInk, background: "#ffffff" }}>
              <th style={{ padding: "5px 4px", textAlign: "left" }}>Tahun Operasi</th>
              <th style={{ padding: "5px 4px", textAlign: "right" }}>Faktor Performa</th>
              <th style={{ padding: "5px 4px", textAlign: "right" }}>Estimasi Energi (MWh)</th>
              <th style={{ padding: "5px 4px", textAlign: "right" }}>Kumulatif (MWh)</th>
            </tr>
          </thead>
          <tbody>
            {keyYears.map((r) => {
              const cum = years.slice(0, r.year).reduce((s, x) => s + x.mwh, 0);
              return (
                <tr key={r.year} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                  <td style={{ padding: "4px", fontWeight: 600 }}>Tahun {r.year}</td>
                  <td style={{ padding: "4px", textAlign: "right" }}>{fmtIdNum(r.pct, 1)}%</td>
                  <td style={{ padding: "4px", textAlign: "right", fontWeight: 600 }}>{fmtIdNum(r.mwh, 1)}</td>
                  <td style={{ padding: "4px", textAlign: "right", color: EDITORIAL_COLORS.subInk }}>{fmtIdNum(cum, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Sources & Methodology Table */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 9.8, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Asumsi, Standar &amp; Sumber Data
        </div>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.3, background: "#ffffff" }}>
          <tbody>
            {[
              ["Data Iklim & Simulasi", props.simSource || "NASA POWER Hourly API + Model Fisika Terbuka IEC 61724"],
              ["Modul PV", `${props.moduleLabel} (angka dari katalog)`],
              ["Inverter", `${props.inverterSummary} (angka dari katalog)`],
              ...(props.showPr ? [["Standar Performance Ratio", "IEC 61724: PR = E_AC / (P_DC × POA)"]] : []),
              ["Model Termal & IAM", props.thermalModelNote || "Model Ross (koreksi angin) + refleksi optik ASHRAE (b0 = 0,05)"],
            ].map(([k, v]) => (
              <tr key={k} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "4.5px 8px 4.5px 0", color: EDITORIAL_COLORS.muted, width: "28%", verticalAlign: "top", whiteSpace: "normal", wordBreak: "break-word" }}>{k}</td>
                <td style={{ padding: "4.5px 0", color: EDITORIAL_COLORS.ink, whiteSpace: "normal", wordBreak: "break-word" }}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Formal Disclaimer */}
      <div
        style={{
          marginTop: "auto",
          padding: "9px 12px",
          borderLeft: `3px solid ${EDITORIAL_COLORS.amber}`,
          background: EDITORIAL_COLORS.amberBg,
          fontSize: 8.1,
          color: EDITORIAL_COLORS.subInk,
          lineHeight: 1.5,
        }}
      >
        <strong style={{ color: EDITORIAL_COLORS.amber }}>Disclaimer Proposal Indikatif:</strong>{" "}
        Dokumen ini merupakan studi pra-desain indikatif dan belum menggantikan Detail Engineering Design (DED). {props.transformerLoss ? "Derating" : "Rugi transformator tegangan menengah, derating"} termal internal inverter serta penguatan sisi belakang modul bifacial belum diperhitungkan. Verifikasi lapangan dan persetujuan engineer bersertifikat tetap diperlukan sebelum konstruksi.
      </div>
    </EditorialPageShell>
  );
}

/* ============================================================================
   LAMPIRAN OPSIONAL L08 + L10: LOSS WATERFALL 11 TAHAP & HEATMAP 12x24 JAM
   ============================================================================ */
export function EditorialLossWaterfallPage(props: {
  projectName: string;
  capacityKwp: number;
  sim: HourlySimResponse;
  docNo: string;
  revNo: string;
  docDate: string;
  pageNumber: number;
  totalPages: number;
}) {
  const L = props.sim.losses;
  const rows = [
    { label: "IAM / Refleksi Kaca (ASHRAE b0 = 0,05)", pct: L.iamPct },
    { label: "Soiling (Debu / Pengotoran)", pct: L.soilingPct },
    { label: "Shading (Bayangan)", pct: L.shadingPct },
    { label: "Suhu Sel (Ross + Koreksi Angin)", pct: L.temperaturePct },
    { label: "Mismatch Antar Modul", pct: L.mismatchPct },
    { label: "LID (Light Induced Degradation)", pct: L.lidPct },
    { label: "Kabel DC (Ohmic)", pct: L.dcWiringPct },
    { label: "Efisiensi Inverter (Datasheet)", pct: L.inverterEffPct },
    { label: "Clipping Inverter", pct: L.clippingPct },
    { label: "Kabel AC (Ohmic)", pct: L.acWiringPct },
    { label: "Availability (Grid / Pemeliharaan)", pct: L.availabilityPct },
  ];

  let cur = props.sim.capacityKwp * props.sim.poaKwhM2;
  const nominal = cur;

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      statusLabel="Lampiran Teknis · 8.760 Jam"
      pageNumber={props.pageNumber}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="L08"
        title="Rincian Rugi Daya (Loss Waterfall)"
        lead={`Rantai rugi daya dari simulasi ${props.sim.hoursSimulated.toLocaleString("id-ID")} jam (${props.sim.weatherYear}) mulai energi nominal ${fmtIdNum(nominal / 1000, 1)} MWh hingga output AC bersih ${fmtIdNum(props.sim.energyAcMwh, 1)} MWh (PR ${fmtIdNum(props.sim.pr * 100, 1)}%).`}
      />

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.6, fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, color: EDITORIAL_COLORS.subInk }}>
            <th style={{ padding: "5px 4px", textAlign: "left" }}>Tahap Rugi Daya</th>
            <th style={{ padding: "5px 4px", textAlign: "right", width: "12%" }}>Rugi (%)</th>
            <th style={{ padding: "5px 4px", textAlign: "right", width: "16%" }}>Energi (MWh)</th>
            <th style={{ padding: "5px 4px", textAlign: "left", width: "26%" }}>Sisa Proporsi</th>
          </tr>
        </thead>
        <tbody>
          <tr style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}`, background: "#fafafa" }}>
            <td style={{ padding: "5px 4px", fontWeight: 700 }}>Energi Nominal (DC × POA)</td>
            <td style={{ padding: "5px 4px", textAlign: "right" }}>—</td>
            <td style={{ padding: "5px 4px", textAlign: "right", fontWeight: 700 }}>{fmtIdNum(nominal / 1000, 1)}</td>
            <td style={{ padding: "5px 4px" }}>
              <div style={{ height: 9, width: "100%", background: EDITORIAL_COLORS.olive, borderRadius: 2 }} />
            </td>
          </tr>
          {rows.map((r) => {
            cur = cur * (1 - r.pct / 100);
            const pctRemain = nominal > 0 ? (cur / nominal) * 100 : 0;
            return (
              <tr key={r.label} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "5px 4px" }}>{r.label}</td>
                <td style={{ padding: "5px 4px", textAlign: "right", color: r.pct > 0 ? "#b45309" : EDITORIAL_COLORS.muted, fontWeight: 600 }}>
                  −{fmtIdNum(r.pct, 1)}%
                </td>
                <td style={{ padding: "5px 4px", textAlign: "right" }}>{fmtIdNum(cur / 1000, 1)}</td>
                <td style={{ padding: "5px 4px" }}>
                  <div style={{ height: 8, width: "100%", background: "#f4f4f5", borderRadius: 2, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${Math.max(0, Math.min(100, pctRemain))}%`, background: EDITORIAL_COLORS.oliveSoft }} />
                  </div>
                </td>
              </tr>
            );
          })}
          <tr style={{ borderTop: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, background: EDITORIAL_COLORS.oliveBg }}>
            <td style={{ padding: "6px 4px", fontWeight: 800 }}>Output AC Bersih (PR IEC 61724)</td>
            <td style={{ padding: "6px 4px", textAlign: "right", fontWeight: 800, color: EDITORIAL_COLORS.olive }}>{fmtIdNum(props.sim.pr * 100, 1)}%</td>
            <td style={{ padding: "6px 4px", textAlign: "right", fontWeight: 800 }}>{fmtIdNum(props.sim.energyAcMwh, 1)}</td>
            <td style={{ padding: "6px 4px", fontSize: 7.8, color: EDITORIAL_COLORS.subInk }}>Total rugi: −{fmtIdNum(L.totalLossPct, 1)}%</td>
          </tr>
        </tbody>
      </table>
    </EditorialPageShell>
  );
}

export function EditorialHeatmapPage(props: {
  projectName: string;
  capacityKwp: number;
  sim: HourlySimResponse;
  docNo: string;
  revNo: string;
  docDate: string;
  pageNumber: number;
  totalPages: number;
}) {
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const matrix = props.sim.heatmap12x24 || [];
  const maxKw = Math.max(1, ...matrix.flat());

  return (
    <EditorialPageShell
      projectName={props.projectName}
      capacityKwp={props.capacityKwp}
      docNo={props.docNo}
      revNo={props.revNo}
      docDate={props.docDate}
      statusLabel="Lampiran Teknis · 8.760 Jam"
      pageNumber={props.pageNumber}
      totalPages={props.totalPages}
    >
      <EditorialSectionTitle
        num="L10"
        title="Profil & Heatmap Produksi 12×24 Jam"
        lead={`Rata-rata daya output AC (kW) per jam untuk setiap bulan dari simulasi ${props.sim.hoursSimulated.toLocaleString("id-ID")} jam (puncak rata-rata ${fmtIdNum(maxKw, 1)} kW).`}
      />

      <div style={{ display: "grid", gridTemplateColumns: "34px repeat(24, 1fr)", gap: 1.5, fontSize: 6.5, fontVariantNumeric: "tabular-nums" }}>
        <div />
        {Array.from({ length: 24 }).map((_, h) => (
          <div key={h} style={{ textAlign: "center", color: EDITORIAL_COLORS.muted, fontWeight: 600 }}>
            {h}
          </div>
        ))}
        {months.map((m, mi) => {
          const row = matrix[mi] || [];
          return (
            <div key={m} style={{ display: "contents" }}>
              <div style={{ fontWeight: 700, color: EDITORIAL_COLORS.ink, display: "flex", alignItems: "center", fontSize: 7.5 }}>
                {m}
              </div>
              {Array.from({ length: 24 }).map((_, h) => {
                const v = row[h] ?? 0;
                const ratio = Math.max(0, Math.min(1, v / maxKw));
                const bg =
                  ratio === 0
                    ? "#f4f4f5"
                    : ratio < 0.25
                    ? "#dcebc9"
                    : ratio < 0.55
                    ? "#a3c977"
                    : ratio < 0.8
                    ? "#6ea13a"
                    : "#3f6a1c";
                return (
                  <div
                    key={h}
                    title={`${m} jam ${h}:00 — ${v.toFixed(1)} kW`}
                    style={{
                      height: 22,
                      background: bg,
                      borderRadius: 1.5,
                    }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 8, color: EDITORIAL_COLORS.subInk }}>
        <span>0 kW</span>
        {["#f4f4f5", "#dcebc9", "#a3c977", "#6ea13a", "#3f6a1c"].map((c) => (
          <span key={c} style={{ width: 18, height: 10, background: c, borderRadius: 2, border: "1px solid #e4e4e7", display: "inline-block" }} />
        ))}
        <span>{fmtIdNum(maxKw, 1)} kW (rata-rata puncak)</span>
      </div>
    </EditorialPageShell>
  );
}
