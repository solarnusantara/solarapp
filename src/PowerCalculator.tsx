import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Calculator, CheckCircle2, ClipboardPaste, Download, RotateCcw } from "lucide-react";
import * as api from "./api";
import type { PowerCalculatorData, PowerCalculatorMonth, Project } from "./api";

type Props = {
  lang: "en" | "id";
  project: Project | null;
  onProjectUpdated?: (proj: Project) => void;
  onNavigateToLayout?: () => void;
};

const MONTH_META = [
  { month: 1, label: "Jan", days: 31 },
  { month: 2, label: "Feb", days: 28 },
  { month: 3, label: "Mar", days: 31 },
  { month: 4, label: "Apr", days: 30 },
  { month: 5, label: "Mei", days: 31 },
  { month: 6, label: "Jun", days: 30 },
  { month: 7, label: "Jul", days: 31 },
  { month: 8, label: "Agu", days: 31 },
  { month: 9, label: "Sep", days: 30 },
  { month: 10, label: "Okt", days: 31 },
  { month: 11, label: "Nov", days: 30 },
  { month: 12, label: "Des", days: 31 },
];

function defaultMonths(): PowerCalculatorMonth[] {
  return MONTH_META.map((m) => ({
    month: m.month,
    label: m.label,
    kwhTotal: 0,
    kwhLwbp: 0,
    opHoursPerDay: 12,
    workDays: m.days,
    lwbpHoursPerDay: 19,
  }));
}

const cardStyle: React.CSSProperties = {
  background: "var(--panel, #131916)",
  border: "1px solid var(--border, #27312b)",
  borderRadius: 10,
  padding: 16,
};

const fieldStyle: React.CSSProperties = {
  display: "grid",
  gap: 5,
  color: "var(--muted, #97a69c)",
  fontSize: 12,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  borderRadius: 7,
  border: "1px solid var(--border, #35463f)",
  background: "#0c100f",
  color: "var(--text, #e8eee9)",
  fontSize: 12.5,
  fontFamily: "inherit",
};

const cellInputStyle: React.CSSProperties = {
  width: "100%",
  minWidth: 74,
  boxSizing: "border-box",
  padding: "5px 6px",
  borderRadius: 5,
  border: "1px solid #26332b",
  background: "#0c100f",
  color: "var(--text, #e8eee9)",
  fontSize: 12,
  textAlign: "right",
  fontVariantNumeric: "tabular-nums",
};

function fmtNum(n: number, dec = 1) {
  return (Number.isFinite(n) ? n : 0).toLocaleString("id-ID", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function parseExcelNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return 0;
  // Support both 1,234,567.89 and 1.234.567,89
  if (cleaned.includes(",") && cleaned.includes(".")) {
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    if (lastComma > lastDot) {
      return Number(cleaned.replace(/\./g, "").replace(",", ".")) || 0;
    }
    return Number(cleaned.replace(/,/g, "")) || 0;
  }
  if (cleaned.includes(",") && !cleaned.includes(".")) {
    const parts = cleaned.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      return Number(cleaned.replace(",", ".")) || 0;
    }
    return Number(cleaned.replace(/,/g, "")) || 0;
  }
  return Number(cleaned) || 0;
}

export default function PowerCalculator({
  lang,
  project,
  onProjectUpdated,
  onNavigateToLayout,
}: Props) {
  const isId = lang === "id";
  const projectId = project?.id ?? null;
  const storageKey = `sonus-power-calc-v1:${projectId ?? "unassigned"}`;

  const [customerName, setCustomerName] = useState(project?.client_name || project?.name || "");
  const [address, setAddress] = useState(project?.address || "");
  const [plnId, setPlnId] = useState("");
  const [installedKva, setInstalledKva] = useState<number>(0);
  const [tariffGroup, setTariffGroup] = useState("");
  const [dataYear, setDataYear] = useState<number>(2026);
  const [months, setMonths] = useState<PowerCalculatorMonth[]>(defaultMonths);

  const [dbLoaded, setDbLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "local">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [pasteMode, setPasteMode] = useState<"none" | "total" | "lwbp">("none");
  const [pasteText, setPasteText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  // Load saved calculator data (PostgreSQL first, localStorage fallback)
  useEffect(() => {
    let cancelled = false;
    setDbLoaded(false);
    setSaveState("idle");

    async function load() {
      let applied = false;
      if (projectId) {
        const remote = await api.fetchProjectCalculator(projectId);
        if (remote && !cancelled) {
          setCustomerName(remote.customerName || project?.client_name || project?.name || "");
          setAddress(remote.address || project?.address || "");
          setPlnId(remote.plnId || "");
          setInstalledKva(Number(remote.installedKva) || 0);
          setTariffGroup(remote.tariffGroup || "");
          setDataYear(Number(remote.dataYear) || 2026);
          if (Array.isArray(remote.months) && remote.months.length === 12) {
            setMonths(
              remote.months.map((m, i) => ({
                month: MONTH_META[i].month,
                label: MONTH_META[i].label,
                kwhTotal: Number(m.kwhTotal) || 0,
                kwhLwbp: Number(m.kwhLwbp) || 0,
                opHoursPerDay: Number(m.opHoursPerDay) || 12,
                workDays: Number(m.workDays) || MONTH_META[i].days,
                lwbpHoursPerDay: Number(m.lwbpHoursPerDay) || 19,
              }))
            );
          }
          setLastSavedAt(remote.updatedAt || null);
          setSaveState("saved");
          applied = true;
        }
      }
      if (!applied && !cancelled) {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const d = JSON.parse(raw) as PowerCalculatorData;
            if (d.customerName) setCustomerName(d.customerName);
            if (d.address) setAddress(d.address);
            if (d.plnId) setPlnId(d.plnId);
            if (Number.isFinite(d.installedKva)) setInstalledKva(d.installedKva);
            if (d.tariffGroup) setTariffGroup(d.tariffGroup);
            if (Number.isFinite(d.dataYear)) setDataYear(d.dataYear);
            if (Array.isArray(d.months) && d.months.length === 12) setMonths(d.months);
          } else if (project) {
            setCustomerName(project.client_name || project.name || "");
            setAddress(project.address || "");
          }
        } catch {}
      }
      if (!cancelled) setDbLoaded(true);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [projectId, storageKey]);

  // Persist changes (localStorage immediately, PostgreSQL debounced)
  useEffect(() => {
    const payload: PowerCalculatorData = {
      customerName,
      address,
      plnId,
      installedKva,
      tariffGroup,
      dataYear,
      months,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {}

    if (!projectId || !dbLoaded) return;
    setSaveState("saving");
    const timer = window.setTimeout(async () => {
      const saved = await api.saveProjectCalculator(projectId, payload);
      if (saved) {
        setSaveState("saved");
        setLastSavedAt(saved.updatedAt || null);
      } else {
        setSaveState("local");
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [projectId, dbLoaded, storageKey, customerName, address, plnId, installedKva, tariffGroup, dataYear, months]);

  const computed = useMemo(() => {
    const rows = months.map((m) => {
      const opHoursMonth = Math.max(0, m.opHoursPerDay * m.workDays);
      const lwbpHoursMonth = Math.max(0, m.lwbpHoursPerDay * m.workDays);
      const kwpNoLwbp = opHoursMonth > 0 && m.kwhTotal > 0 ? m.kwhTotal / opHoursMonth : 0;
      const kwpWithLwbp = lwbpHoursMonth > 0 && m.kwhLwbp > 0 ? m.kwhLwbp / lwbpHoursMonth : 0;
      return {
        ...m,
        opHoursMonth,
        lwbpHoursMonth,
        kwpNoLwbp,
        kwpWithLwbp,
      };
    });

    const validNoLwbp = rows.filter((r) => r.kwpNoLwbp > 0);
    const validWithLwbp = rows.filter((r) => r.kwpWithLwbp > 0);

    const avgNoLwbp =
      validNoLwbp.length > 0
        ? validNoLwbp.reduce((s, r) => s + r.kwpNoLwbp, 0) / validNoLwbp.length
        : 0;
    const avgWithLwbp =
      validWithLwbp.length > 0
        ? validWithLwbp.reduce((s, r) => s + r.kwpWithLwbp, 0) / validWithLwbp.length
        : 0;

    const totalKwhYear = rows.reduce((s, r) => s + r.kwhTotal, 0);
    const totalLwbpYear = rows.reduce((s, r) => s + r.kwhLwbp, 0);
    const recommendedKwp = avgWithLwbp > 0 ? avgWithLwbp : avgNoLwbp;
    const exceedsInstalled = installedKva > 0 && recommendedKwp > installedKva;

    return {
      rows,
      avgNoLwbp,
      avgWithLwbp,
      totalKwhYear,
      totalLwbpYear,
      recommendedKwp,
      exceedsInstalled,
    };
  }, [months, installedKva]);

  function updateMonth(idx: number, patch: Partial<PowerCalculatorMonth>) {
    setMonths((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  }

  function applyGlobalHours(field: "opHoursPerDay" | "lwbpHoursPerDay", value: number) {
    const v = Math.max(0, Math.min(24, value));
    setMonths((prev) => prev.map((m) => ({ ...m, [field]: v })));
  }

  function handleApplyPaste() {
    const tokens = pasteText
      .split(/[\t\n;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    setMonths((prev) =>
      prev.map((m, i) => {
        if (i >= tokens.length) return m;
        const val = parseExcelNumber(tokens[i]);
        return pasteMode === "total" ? { ...m, kwhTotal: Math.max(0, val) } : { ...m, kwhLwbp: Math.max(0, val) };
      })
    );
    setNotice(
      isId
        ? `${Math.min(12, tokens.length)} nilai bulan berhasil ditempel ke kolom ${pasteMode === "total" ? "kWh Total" : "LWBP"}.`
        : `Imported ${Math.min(12, tokens.length)} monthly values.`
    );
    setPasteMode("none");
    setPasteText("");
    window.setTimeout(() => setNotice(null), 5000);
  }

  async function applyCapacityToProject(kwpValue: number) {
    if (!project || kwpValue <= 0) return;
    setApplying(true);
    const rounded = Number(kwpValue.toFixed(1));
    try {
      const updated = await api.updateProject(project.id, { capacity: rounded });
      if (updated && onProjectUpdated) {
        onProjectUpdated(updated);
      }
      setNotice(
        isId
          ? `Kapasitas proyek diperbarui ke ${fmtNum(rounded, 1)} kWp.`
          : `Project capacity updated to ${fmtNum(rounded, 1)} kWp.`
      );
    } finally {
      setApplying(false);
      window.setTimeout(() => setNotice(null), 5000);
    }
  }

  function exportCsv() {
    const header = [
      "Bulan",
      "kWh Total",
      "LWBP (kWh)",
      "Jam Op/Hari",
      "Hari Kerja",
      "Jam LWBP/Hari",
      "Jam Op/Bln",
      "PLTS Tanpa LWBP (kWp)",
      "Jam LWBP/Bln",
      "PLTS Dengan LWBP (kWp)",
    ];
    const lines = [
      header.join(","),
      ...computed.rows.map((r) =>
        [
          r.label,
          Math.round(r.kwhTotal),
          Math.round(r.kwhLwbp),
          r.opHoursPerDay,
          r.workDays,
          r.lwbpHoursPerDay,
          r.opHoursMonth,
          r.kwpNoLwbp.toFixed(2),
          r.lwbpHoursMonth,
          r.kwpWithLwbp.toFixed(2),
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `SonusStudio_KalkulatorDaya_${(customerName || "Proyek").replace(/[^a-zA-Z0-9_-]+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div style={{ color: "var(--text, #e8eee9)", display: "grid", gap: 16, paddingBottom: 24 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "var(--green, #b8f36b)", fontSize: 11, fontWeight: 700, letterSpacing: 1.4 }}>
            {isId ? "01 LOKASI · KALKULATOR DAYA PLN" : "01 LOCATION · POWER CALCULATOR"}
          </div>
          <h1 style={{ fontSize: 24, margin: "6px 0 4px" }}>
            {isId ? "Kalkulator Kebutuhan Daya PLTS" : "PV Capacity Sizing Calculator"}
          </h1>
          <p style={{ margin: 0, color: "var(--muted, #97a69c)", fontSize: 12.5 }}>
            {isId
              ? "Hitung kebutuhan indikatif kWp dari riwayat kWh Total atau LWBP 12 bulan (format Kalkulator Daya)."
              : "Estimate indicative kWp sizing from 12-month total kWh or off-peak LWBP billing data."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {projectId && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 999,
                border: "1px solid var(--border)",
                background: saveState === "saved" ? "#122319" : "#161d19",
                color: saveState === "saved" ? "var(--green)" : saveState === "saving" ? "#fbbf24" : "var(--muted)",
              }}
              title={lastSavedAt ? `Terakhir disimpan: ${lastSavedAt}` : undefined}
            >
              {saveState === "saving"
                ? (isId ? "Menyimpan..." : "Saving...")
                : saveState === "saved"
                ? (isId ? "Tersimpan di PostgreSQL" : "Saved in PostgreSQL")
                : saveState === "local"
                ? (isId ? "Mode lokal" : "Local mode")
                : (isId ? "Siap" : "Ready")}
            </span>
          )}
          <button type="button" className="secondary-button" onClick={exportCsv}>
            <Download size={14} aria-hidden="true" /> Export CSV
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setMonths(defaultMonths())}
            title={isId ? "Reset angka 12 bulan" : "Reset 12-month table"}
          >
            <RotateCcw size={14} aria-hidden="true" /> Reset
          </button>
        </div>
      </header>

      {notice && (
        <div
          role="status"
          style={{
            ...cardStyle,
            padding: "10px 14px",
            borderColor: "#335443",
            background: "#112219",
            color: "var(--green)",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          {notice}
        </div>
      )}

      {/* KPI Output Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        <div style={cardStyle}>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
            {isId ? "Rata-rata Tanpa LWBP (kWh Total)" : "Average Without LWBP"}
          </div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {fmtNum(computed.avgNoLwbp, 2)} <small style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>kWp</small>
          </strong>
          <small style={{ color: "var(--muted)" }}>
            {isId ? `Total: ${fmtNum(computed.totalKwhYear, 0)} kWh/thn` : `Total: ${fmtNum(computed.totalKwhYear, 0)} kWh/yr`}
          </small>
        </div>

        <div style={{ ...cardStyle, borderColor: computed.avgWithLwbp > 0 ? "#3c5f32" : "var(--border)" }}>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
            {isId ? "Rata-rata Dengan LWBP (Direkomendasikan)" : "Average With LWBP (Recommended)"}
          </div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 6, color: "var(--green)", fontVariantNumeric: "tabular-nums" }}>
            {fmtNum(computed.avgWithLwbp, 2)} <small style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>kWp</small>
          </strong>
          <small style={{ color: "var(--muted)" }}>
            {isId ? `Total LWBP: ${fmtNum(computed.totalLwbpYear, 0)} kWh/thn` : `Total LWBP: ${fmtNum(computed.totalLwbpYear, 0)} kWh/yr`}
          </small>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
            {isId ? "Daya Terpasang PLN" : "Installed PLN Power"}
          </div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {installedKva > 0 ? fmtNum(installedKva, 0) : "—"} <small style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>kVA</small>
          </strong>
          <small style={{ color: computed.exceedsInstalled ? "#fbbf24" : "var(--muted)" }}>
            {computed.exceedsInstalled
              ? (isId ? "Melebihi daya terpasang" : "Exceeds installed kVA")
              : (tariffGroup || (isId ? "Isi golongan tarif bila ada" : "Optional tariff group"))}
          </small>
        </div>

        <div style={{ ...cardStyle, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
            {isId ? "Lanjut ke Desain Layout" : "Continue to Layout"}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {project && computed.recommendedKwp > 0 && (
              <button
                type="button"
                className="primary-button"
                disabled={applying}
                onClick={() => applyCapacityToProject(computed.recommendedKwp)}
                style={{ padding: "7px 11px", fontSize: 11.5 }}
              >
                {applying
                  ? "..."
                  : isId
                  ? `Pakai ${fmtNum(computed.recommendedKwp, 0)} kWp`
                  : `Apply ${fmtNum(computed.recommendedKwp, 0)} kWp`}
              </button>
            )}
            {onNavigateToLayout && (
              <button
                type="button"
                className="secondary-button"
                onClick={onNavigateToLayout}
                style={{ padding: "7px 11px", fontSize: 11.5 }}
              >
                Layout 2D <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {computed.exceedsInstalled && (
        <div
          role="alert"
          style={{
            ...cardStyle,
            borderColor: "#664d19",
            background: "#1f190c",
            color: "#fcd34d",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
          }}
        >
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {isId
              ? `Estimasi kapasitas (${fmtNum(computed.recommendedKwp, 1)} kWp) melebihi daya terpasang PLN (${fmtNum(installedKva, 0)} kVA). Pertimbangkan penyesuaian kapasitas saat desain.`
              : `Estimated sizing (${fmtNum(computed.recommendedKwp, 1)} kWp) exceeds installed PLN power (${fmtNum(installedKva, 0)} kVA).`}
          </span>
        </div>
      )}

      {/* Customer & PLN Info */}
      <section style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Calculator size={16} color="#b8f36b" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: 14 }}>{isId ? "Data Pelanggan PLN" : "PLN Customer Information"}</h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
          <label style={fieldStyle}>
            {isId ? "Nama Pelanggan" : "Customer Name"}
            <input style={inputStyle} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </label>
          <label style={fieldStyle}>
            {isId ? "ID Pelanggan PLN" : "PLN Customer ID"}
            <input style={inputStyle} value={plnId} onChange={(e) => setPlnId(e.target.value)} placeholder="5210xxxxxxxx" />
          </label>
          <label style={fieldStyle}>
            {isId ? "Daya Terpasang (kVA)" : "Installed Power (kVA)"}
            <input
              style={inputStyle}
              type="number"
              min="0"
              step="any"
              value={installedKva}
              onChange={(e) => setInstalledKva(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label style={fieldStyle}>
            {isId ? "Golongan Tarif" : "Tariff Group"}
            <input style={inputStyle} value={tariffGroup} onChange={(e) => setTariffGroup(e.target.value)} placeholder="B3 / I3 / P2" />
          </label>
          <label style={fieldStyle}>
            {isId ? "Tahun Data" : "Billing Year"}
            <input
              style={inputStyle}
              type="number"
              min="2000"
              max="2100"
              value={dataYear}
              onChange={(e) => setDataYear(Math.max(2000, Math.min(2100, Number(e.target.value) || 2026)))}
            />
          </label>
          <label style={{ ...fieldStyle, gridColumn: "span 2" }}>
            {isId ? "Alamat" : "Address"}
            <input style={inputStyle} value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
        </div>
      </section>

      {/* Paste Helper */}
      <section style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 14 }}>{isId ? "Data 12 Bulan & Hasil Perhitungan" : "12-Month Data & Sizing Table"}</h2>
            <p style={{ margin: "3px 0 0", fontSize: 11.5, color: "var(--muted)" }}>
              {isId
                ? "Tanpa LWBP: kWh Total ÷ (Jam Op × Hari Kerja) · Dengan LWBP: kWh LWBP ÷ (Jam LWBP × Hari Kerja)"
                : "Without LWBP: Total kWh ÷ (Op Hrs × Days) · With LWBP: LWBP kWh ÷ (LWBP Hrs × Days)"}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="secondary-button"
              style={{ padding: "6px 10px", fontSize: 11.5 }}
              onClick={() => setPasteMode(pasteMode === "total" ? "none" : "total")}
            >
              <ClipboardPaste size={13} aria-hidden="true" /> {isId ? "Paste kWh Total" : "Paste Total kWh"}
            </button>
            <button
              type="button"
              className="secondary-button"
              style={{ padding: "6px 10px", fontSize: 11.5 }}
              onClick={() => setPasteMode(pasteMode === "lwbp" ? "none" : "lwbp")}
            >
              <ClipboardPaste size={13} aria-hidden="true" /> {isId ? "Paste LWBP" : "Paste LWBP"}
            </button>
            <button
              type="button"
              className="secondary-button"
              style={{ padding: "6px 10px", fontSize: 11.5 }}
              onClick={() => applyGlobalHours("opHoursPerDay", months[0]?.opHoursPerDay ?? 12)}
              title={isId ? "Samakan Jam Op/Hari semua bulan dengan Januari" : "Copy Jan Op Hrs to all months"}
            >
              {isId ? "Samakan Jam Op" : "Fill Op Hrs"}
            </button>
            <button
              type="button"
              className="secondary-button"
              style={{ padding: "6px 10px", fontSize: 11.5 }}
              onClick={() => applyGlobalHours("lwbpHoursPerDay", months[0]?.lwbpHoursPerDay ?? 19)}
              title={isId ? "Samakan Jam LWBP/Hari semua bulan dengan Januari" : "Copy Jan LWBP Hrs to all months"}
            >
              {isId ? "Samakan Jam LWBP" : "Fill LWBP Hrs"}
            </button>
          </div>
        </div>

        {pasteMode !== "none" && (
          <div style={{ marginBottom: 14, padding: 12, borderRadius: 8, background: "#0e1511", border: "1px solid #2b4232", display: "grid", gap: 8 }}>
            <div style={{ fontSize: 12, color: "var(--text)" }}>
              {isId
                ? `Tempel 12 angka ${pasteMode === "total" ? "kWh Total" : "LWBP (kWh)"} dari Excel (dipisahkan tab atau baris baru, Jan–Des):`
                : `Paste 12 ${pasteMode === "total" ? "Total kWh" : "LWBP kWh"} values from Excel (tab or newline separated):`}
            </div>
            <textarea
              style={{ ...inputStyle, minHeight: 68, fontFamily: "monospace", fontSize: 12 }}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="237264	189375	295897 ..."
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="primary-button" style={{ padding: "6px 12px" }} onClick={handleApplyPaste}>
                {isId ? "Terapkan ke Tabel" : "Apply to Table"}
              </button>
              <button type="button" className="secondary-button" style={{ padding: "6px 12px" }} onClick={() => { setPasteMode("none"); setPasteText(""); }}>
                {isId ? "Batal" : "Cancel"}
              </button>
            </div>
          </div>
        )}

        <div className="table-wrap">
          <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr>
                <th>{isId ? "Bulan" : "Month"}</th>
                <th style={{ textAlign: "right" }}>kWh Total</th>
                <th style={{ textAlign: "right" }}>LWBP (kWh)</th>
                <th style={{ textAlign: "right" }}>{isId ? "Jam Op/Hr" : "Op Hr/Day"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Hari Kerja" : "Days"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Jam LWBP" : "LWBP Hr"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Jam Op/Bln" : "Op Hr/Mo"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Tanpa LWBP (kWp)" : "No LWBP (kWp)"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Jam LWBP/Bln" : "LWBP Hr/Mo"}</th>
                <th style={{ textAlign: "right" }}>{isId ? "Dengan LWBP (kWp)" : "With LWBP (kWp)"}</th>
              </tr>
            </thead>
            <tbody>
              {computed.rows.map((r, idx) => (
                <tr key={r.month}>
                  <td style={{ fontWeight: 700 }}>{r.label}</td>
                  <td>
                    <input
                      aria-label={`kWh Total ${r.label}`}
                      style={cellInputStyle}
                      type="number"
                      min="0"
                      value={r.kwhTotal || ""}
                      placeholder="0"
                      onChange={(e) => updateMonth(idx, { kwhTotal: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`LWBP ${r.label}`}
                      style={cellInputStyle}
                      type="number"
                      min="0"
                      value={r.kwhLwbp || ""}
                      placeholder="0"
                      onChange={(e) => updateMonth(idx, { kwhLwbp: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Jam operasional per hari ${r.label}`}
                      style={{ ...cellInputStyle, minWidth: 56 }}
                      type="number"
                      min="0"
                      max="24"
                      step="0.5"
                      value={r.opHoursPerDay}
                      onChange={(e) => updateMonth(idx, { opHoursPerDay: Math.max(0, Math.min(24, Number(e.target.value) || 0)) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Hari kerja ${r.label}`}
                      style={{ ...cellInputStyle, minWidth: 56 }}
                      type="number"
                      min="1"
                      max="31"
                      value={r.workDays}
                      onChange={(e) => updateMonth(idx, { workDays: Math.max(1, Math.min(31, Number(e.target.value) || 30)) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Jam LWBP per hari ${r.label}`}
                      style={{ ...cellInputStyle, minWidth: 56 }}
                      type="number"
                      min="0"
                      max="24"
                      step="0.5"
                      value={r.lwbpHoursPerDay}
                      onChange={(e) => updateMonth(idx, { lwbpHoursPerDay: Math.max(0, Math.min(24, Number(e.target.value) || 0)) })}
                    />
                  </td>
                  <td style={{ textAlign: "right", color: "var(--muted)" }}>{fmtNum(r.opHoursMonth, 0)}</td>
                  <td style={{ textAlign: "right", fontWeight: 600 }}>{r.kwpNoLwbp > 0 ? fmtNum(r.kwpNoLwbp, 2) : "—"}</td>
                  <td style={{ textAlign: "right", color: "var(--muted)" }}>{fmtNum(r.lwbpHoursMonth, 0)}</td>
                  <td style={{ textAlign: "right", fontWeight: 700, color: r.kwpWithLwbp > 0 ? "var(--green)" : "var(--muted)" }}>
                    {r.kwpWithLwbp > 0 ? fmtNum(r.kwpWithLwbp, 2) : "—"}
                  </td>
                </tr>
              ))}
              <tr style={{ background: "#141f18", fontWeight: 700 }}>
                <td>{isId ? "Rata-rata / Total" : "Avg / Total"}</td>
                <td style={{ textAlign: "right" }}>{fmtNum(computed.totalKwhYear, 0)}</td>
                <td style={{ textAlign: "right" }}>{fmtNum(computed.totalLwbpYear, 0)}</td>
                <td colSpan={4} />
                <td style={{ textAlign: "right" }}>{fmtNum(computed.avgNoLwbp, 2)} kWp</td>
                <td />
                <td style={{ textAlign: "right", color: "var(--green)" }}>{fmtNum(computed.avgWithLwbp, 2)} kWp</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
