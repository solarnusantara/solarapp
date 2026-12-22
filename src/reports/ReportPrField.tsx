// "Data Dokumen": how the performance ratio appears in the PDF report.
import type { CSSProperties } from "react";
import { reportPrError, unlistedLossPct, type ReportPr, type ReportPrMode } from "./reportYield";

const MODES: Array<[ReportPrMode, string]> = [["auto", "Hasil simulasi"], ["manual", "Isi manual"], ["hidden", "Jangan tampilkan"]];
const id = (v: number) => v.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const input: CSSProperties = { background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12, width: "100%", boxSizing: "border-box" };
const caption: CSSProperties = { fontSize: 11, fontWeight: 700, color: "#8da294" };

export default function ReportPrField({ value, simPr, onChange }: { value: ReportPr; simPr: number | null; onChange: (v: ReportPr) => void }) {
  const error = reportPrError(value);
  const sim = simPr !== null && simPr > 0 ? simPr : null;
  const gap = value.mode === "manual" && value.pct !== null && sim !== null && !error ? unlistedLossPct(sim, value.pct) : null;
  return (
    <fieldset style={{ border: "1px solid #233c2a", borderRadius: 6, padding: "8px 12px 12px", margin: 0, display: "grid", gap: 8 }}>
      <legend style={{ ...caption, padding: "0 4px" }}>Performance Ratio di laporan</legend>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {MODES.map(([mode, label]) => (
          <label key={mode} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="radio" name="report-pr" checked={value.mode === mode} onChange={() => onChange({ ...value, mode })} />
            {label}{mode === "auto" && sim !== null ? ` (${id(sim * 100)}%)` : ""}
          </label>
        ))}
      </div>
      {value.mode === "manual" && (
        <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 12 }}>
          <label style={{ display: "grid", gap: 4 }}>
            <span style={caption}>PR (%)</span>
            <input type="number" min={50} max={95} step={0.1} value={value.pct ?? ""} style={input}
              onChange={(e) => onChange({ ...value, pct: e.target.value === "" ? null : Number(e.target.value) })} />
          </label>
          <label style={{ display: "grid", gap: 4 }}>
            <span style={caption}>Dasar penetapan, tercetak di laporan</span>
            <input type="text" maxLength={160} value={value.basis} style={input} placeholder="Nama engineer dan alasannya"
              onChange={(e) => onChange({ ...value, basis: e.target.value })} />
          </label>
        </div>
      )}
      <p role={error ? "alert" : undefined} style={{ margin: 0, fontSize: 11, lineHeight: 1.5, color: error ? "#f5c451" : "#8da294" }}>
        {error
          ?? (value.mode === "manual"
            ? `Energi, P90, penghematan, CO₂ dan proyeksi 25 tahun ikut dihitung ulang dari PR ini.${gap === null ? "" : ` Selisih dari simulasi ${gap >= 0 ? "turun" : "naik"} ${id(Math.abs(gap))}%.`}`
            : value.mode === "hidden"
              ? "Energi tidak berubah. PR masih bisa dihitung pembaca dari specific yield dibagi iradiasi POA."
              : "PR dan energi dari simulasi per jam.")}
      </p>
    </fieldset>
  );
}
