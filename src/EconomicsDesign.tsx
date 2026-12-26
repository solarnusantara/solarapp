import { applyReportPr, parseReportPr } from "./reports/reportYield";
import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, TrendingUp } from "lucide-react";
import * as api from "./api";
import { OLD_DEFAULT_TARIFF, TARIFF_SOURCE, typedTariff } from "./tariff";
import { tariffOf, useCalculator, useHasBattery } from "./v2/useTariff";
import { fetchSolarClimatology } from "./gisSolarService";
import { siteCoords } from "./v2/design";

type Props = {
  lang: "en" | "id";
  projectId?: string | null;
  projectName?: string | null;
  projectCapacityKwp?: number;
  /** Where the project is, for a layout that has no point of its own. */
  place?: { lat: number; lng: number } | null;
};

const cardStyle: React.CSSProperties = {
  background: "var(--panel, #111a17)",
  border: "1px solid var(--border, #293a33)",
  borderRadius: 12,
  padding: 16,
};

const fieldStyle: React.CSSProperties = {
  display: "grid",
  gap: 5,
  color: "var(--muted, #9eb2a8)",
  fontSize: 12,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#0c1210",
  color: "#e8eef9",
  fontSize: 13,
  fontFamily: "inherit",
};

const btnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 12px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#18231e",
  color: "#e8eef9",
  cursor: "pointer",
  fontSize: 12.5,
  fontWeight: 600,
};

function fmtRp(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);
}

function fmtShortRp(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}Rp ${(abs / 1e9).toFixed(2)} M`;
  if (abs >= 1e6) return `${sign}Rp ${(abs / 1e6).toFixed(1)} jt`;
  return fmtRp(n);
}

export default function EconomicsDesign({
  lang,
  projectId = null,
  projectName = null,
  projectCapacityKwp = 0,
  place = null,
}: Props) {
  const isId = lang === "id";
  const storageKey = `solar-apps-economics-v1:${projectId ?? "unassigned"}`;

  const [capacityKwp, setCapacityKwp] = useState<number>(projectCapacityKwp || 0);
  const [annualKwh, setAnnualKwh] = useState<number>(0);
  const [capexIdr, setCapexIdr] = useState<number>(0);
  // null = the price follows the customer's class.
  const [typed, setTariffIdr] = useState<number | null>(null);
  const calc = useCalculator(projectId);
  const pln = calc === undefined || calc === "failed" ? null : tariffOf(null, calc, null).pln;
  const battery = useHasBattery(projectId);
  const tariffIdr = battery ? NaN : typed ?? pln?.rate ?? NaN, noPrice = !Number.isFinite(tariffIdr);
  const [escalationPct, setEscalationPct] = useState<number>(3.0);
  const [omPct, setOmPct] = useState<number>(1.0);
  const [degradationPct, setDegradationPct] = useState<number>(0.45);
  const [discountRatePct, setDiscountRatePct] = useState<number>(8.0);
  const [lifetimeYears, setLifetimeYears] = useState<number>(25);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncNote, setSyncNote] = useState<string>("");
  const [dbLoaded, setDbLoaded] = useState<boolean>(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "local">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Load saved assumptions per project (PostgreSQL first, localStorage fallback)
  useEffect(() => {
    let cancelled = false;
    setDbLoaded(false);
    setSaveState("idle");

    async function loadAssumptions() {
      let applied = false;
      if (projectId) {
        const remote = await api.fetchProjectEconomics(projectId);
        if (remote && !cancelled) {
          setCapacityKwp(Number(remote.capacityKwp) || 0);
          setAnnualKwh(Number(remote.annualKwh) || 0);
          setCapexIdr(Number(remote.capexIdr) || 0);
          setTariffIdr(typedTariff(remote.tariffIdr));
          setEscalationPct(Number(remote.escalationPct) || 0);
          setOmPct(Number(remote.omPct) || 0);
          setDegradationPct(Number(remote.degradationPct) || 0);
          setDiscountRatePct(Number(remote.discountRatePct) || 0);
          setLifetimeYears(Math.max(5, Math.min(35, Number(remote.lifetimeYears) || 25)));
          setLastSavedAt(remote.updatedAt || null);
          setSaveState("saved");
          applied = true;
        }
      }
      if (!applied && !cancelled) {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const d = JSON.parse(raw);
            if (Number.isFinite(d.capacityKwp)) setCapacityKwp(d.capacityKwp);
            if (Number.isFinite(d.annualKwh)) setAnnualKwh(d.annualKwh);
            if (Number.isFinite(d.capexIdr)) setCapexIdr(d.capexIdr);
            setTariffIdr(typedTariff(d.tariffIdr));
            if (Number.isFinite(d.escalationPct)) setEscalationPct(d.escalationPct);
            if (Number.isFinite(d.omPct)) setOmPct(d.omPct);
            if (Number.isFinite(d.degradationPct)) setDegradationPct(d.degradationPct);
            if (Number.isFinite(d.discountRatePct)) setDiscountRatePct(d.discountRatePct);
            if (Number.isFinite(d.lifetimeYears)) setLifetimeYears(d.lifetimeYears);
          }
        } catch {}
      }
      if (!cancelled) setDbLoaded(true);
    }

    loadAssumptions();
    return () => {
      cancelled = true;
    };
  }, [projectId, storageKey]);

  // Persist assumptions on change (localStorage immediately, PostgreSQL debounced)
  useEffect(() => {
    const payload: api.EconomicsData = {
      capacityKwp,
      annualKwh,
      capexIdr,
      tariffIdr: typed ?? 0,
      escalationPct,
      omPct,
      degradationPct,
      discountRatePct,
      lifetimeYears,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {}

    if (!projectId || !dbLoaded) return;
    setSaveState("saving");
    const timer = window.setTimeout(async () => {
      const saved = await api.saveProjectEconomics(projectId, payload);
      if (saved) {
        setSaveState("saved");
        setLastSavedAt(saved.updatedAt || null);
      } else {
        setSaveState("local");
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [
    projectId,
    dbLoaded,
    storageKey,
    capacityKwp,
    annualKwh,
    capexIdr,
    typed,
    escalationPct,
    omPct,
    degradationPct,
    discountRatePct,
    lifetimeYears,
  ]);

  async function syncFromProject() {
    if (!projectId) return;
    setSyncing(true);
    setSyncNote("");
    try {
      const [ld, boq] = await Promise.all([
        api.fetchProjectLayout(projectId).catch(() => null),
        api.fetchProjectBoq(projectId).catch(() => null),
      ]);

      let kwp = projectCapacityKwp || capacityKwp;
      const at = siteCoords(ld, place as any);

      if (ld) {
        const segs: any[] = Array.isArray(ld.segments) ? ld.segments : [];
        const panels: any[] =
          segs.length > 0
            ? segs.filter((s) => s.visible !== false).flatMap((s) => s.panels || [])
            : Array.isArray(ld.panels)
            ? ld.panels
            : [];
        const watts = Number(segs[0]?.moduleWatts || ld.settings?.watts || ld.settings?.panelWatts || 0);
        if (panels.length > 0 && watts > 0) {
          kwp = Number(((panels.length * watts) / 1000).toFixed(2));
          setCapacityKwp(kwp);
        }
      }

      if (kwp > 0 && at) {
        const sim = await fetchSolarClimatology(at.lat, at.lng, kwp);
        const clim = sim && applyReportPr(sim, parseReportPr(ld?.settings?.report?.pr));
        if (clim?.annualEnergyMwh) {
          setAnnualKwh(Math.round(clim.annualEnergyMwh * 1000));
        }
      }

      let boqCapex = 0;
      if (Array.isArray(boq) && boq.length > 0) {
        boqCapex = boq.reduce((s: number, it: any) => {
          const qty = Number(it.quantity) || 0;
          const price = Number(it.unitPrice) || 0;
          const risk = Number(it.riskPct) || 0;
          return s + qty * price * (1 + risk / 100);
        }, 0);
        if (boqCapex > 0) setCapexIdr(Math.round(boqCapex));
      }

      setSyncNote(
        !at ? "Lokasi proyek belum diisi, jadi energi tahunan belum dihitung. Isi lokasi dulu, lalu sinkronkan lagi." :
        boqCapex > 0
          ? `Tersinkronisasi: ${kwp.toFixed(2)} kWp, energi dari NASA POWER, CAPEX dari BOQ (${fmtShortRp(boqCapex)}).`
          : `Tersinkronisasi: ${kwp.toFixed(2)} kWp & energi tahunan dari NASA POWER. Harga BOQ masih 0 — isi CAPEX manual.`
      );
    } catch {
      setSyncNote(isId ? "Gagal menyinkronkan data proyek." : "Failed to sync project data.");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (projectId && dbLoaded && annualKwh === 0) {
      syncFromProject();
    }
  }, [projectId, dbLoaded]);

  const cashflow = useMemo(() => {
    const years = Math.max(1, Math.min(35, Math.round(lifetimeYears)));
    const rows: Array<{
      year: number;
      energyKwh: number;
      tariff: number;
      savingsIdr: number;
      omIdr: number;
      netCashIdr: number;
      cumulativeIdr: number;
      discountedIdr: number;
    }> = [];

    let cum = -capexIdr;
    let npv = -capexIdr;
    let totalEnergy = 0;
    let totalOm = 0;
    let paybackYear: number | null = null;

    for (let y = 1; y <= years; y++) {
      const deg = Math.pow(1 - degradationPct / 100, y - 1);
      const esc = Math.pow(1 + escalationPct / 100, y - 1);
      const energyKwh = annualKwh * deg;
      const tariff = tariffIdr * esc;
      const savingsIdr = energyKwh * tariff;
      const omIdr = capexIdr * (omPct / 100) * esc;
      const netCashIdr = savingsIdr - omIdr;
      const prevCum = cum;
      cum += netCashIdr;
      const discountedIdr = netCashIdr / Math.pow(1 + discountRatePct / 100, y);
      npv += discountedIdr;
      totalEnergy += energyKwh;
      totalOm += omIdr;

      if (paybackYear === null && prevCum < 0 && cum >= 0 && netCashIdr > 0) {
        paybackYear = (y - 1) + Math.abs(prevCum) / netCashIdr;
      }

      rows.push({
        year: y,
        energyKwh,
        tariff,
        savingsIdr,
        omIdr,
        netCashIdr,
        cumulativeIdr: cum,
        discountedIdr,
      });
    }

    const year1Net = rows[0]?.netCashIdr ?? 0;
    const totalProfit = cum;
    const roiPct = capexIdr > 0 ? (totalProfit / capexIdr) * 100 : 0;
    const lcoe = totalEnergy > 0 ? (capexIdr + totalOm) / totalEnergy : 0;
    const capexPerWp = capacityKwp > 0 ? capexIdr / (capacityKwp * 1000) : 0;

    return { rows, npv, paybackYear, year1Net, totalProfit, roiPct, lcoe, capexPerWp, totalEnergy };
  }, [capacityKwp, annualKwh, capexIdr, tariffIdr, escalationPct, omPct, degradationPct, discountRatePct, lifetimeYears]);

  function exportCsv() {
    const header = ["Tahun", "Produksi (kWh)", "Tarif (Rp/kWh)", "Penghematan (Rp)", "O&M (Rp)", "Net Cashflow (Rp)", "Kumulatif (Rp)"];
    const lines = [
      header.join(","),
      ...cashflow.rows.map((r) =>
        [
          r.year,
          Math.round(r.energyKwh),
          r.tariff.toFixed(1),
          Math.round(r.savingsIdr),
          Math.round(r.omIdr),
          Math.round(r.netCashIdr),
          Math.round(r.cumulativeIdr),
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `SonusStudio_Ekonomi_${Math.round(capacityKwp)}kWp.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // SVG Cumulative Cashflow Chart
  const chartW = 760;
  const chartH = 220;
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const allVals = [-capexIdr, ...cashflow.rows.map((r) => r.cumulativeIdr)];
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(1, ...allVals);
  const range = Math.max(1, maxVal - minVal);
  const toX = (year: number) => padL + (year / Math.max(1, lifetimeYears)) * (chartW - padL - padR);
  const toY = (val: number) => padT + ((maxVal - val) / range) * (chartH - padT - padB);
  const zeroY = toY(0);
  const pts = [
    `${toX(0)},${toY(-capexIdr)}`,
    ...cashflow.rows.map((r) => `${toX(r.year)},${toY(r.cumulativeIdr)}`),
  ].join(" ");

  return (
    <div style={{ color: "var(--text, #e8eef9)", display: "grid", gap: 16, paddingBottom: 24 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#b8f36b", fontSize: 11, fontWeight: 700, letterSpacing: 1.5 }}>
            04e HASIL · ANALISIS EKONOMI
          </div>
          <h1 style={{ fontSize: 24, margin: "6px 0 4px" }}>
            {isId ? "Analisis Ekonomi & Kelayakan PLTS" : "PV Financial & Feasibility Analysis"}
          </h1>
          <p style={{ margin: 0, color: "var(--muted, #9eb2a8)", fontSize: 13 }}>
            {projectName ? `${projectName} · ` : ""}Proyeksi arus kas {lifetimeYears} tahun, payback period, NPV, ROI, dan LCOE.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {projectId && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 999,
                border: "1px solid var(--border, #293a33)",
                background: saveState === "saved" ? "#122319" : "#161d19",
                color: saveState === "saved" ? "#b8f36b" : saveState === "saving" ? "#fbbf24" : "#9eb2a8",
              }}
              title={lastSavedAt ? `Terakhir disimpan: ${lastSavedAt}` : undefined}
            >
              {saveState === "saving"
                ? isId ? "Menyimpan ke DB..." : "Saving to DB..."
                : saveState === "saved"
                ? isId ? "Tersimpan" : "Saved"
                : saveState === "local"
                ? isId ? "Mode lokal" : "Local mode"
                : isId ? "Siap sinkron" : "Ready"}
            </span>
          )}
          {projectId && (
            <button style={btnStyle} onClick={syncFromProject} disabled={syncing}>
              <RefreshCw size={14} /> {syncing ? "Menyinkronkan..." : "Sync Proyek & BOQ"}
            </button>
          )}
          <button style={{ ...btnStyle, background: "#b8f36b", color: "#0c140d", borderColor: "#b8f36b" }} onClick={exportCsv} disabled={noPrice}>
            <Download size={14} /> Export CSV
          </button>
        </div>
      </header>

      {syncNote && (
        <div style={{ ...cardStyle, padding: "10px 14px", borderColor: "#335443", background: "#112219", fontSize: 12.5, color: "#b8f36b" }}>
          {syncNote}
        </div>
      )}

      <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted, #9eb2a8)" }}>
        {battery ? "Proyek ini ber-baterai, jadi hemat dihitung dari tagihan mesin hitung. Lihat Ekonomi di tampilan baru." : noPrice ? `Hemat belum bisa dihitung: ${pln && pln.rate === null ? pln.why : "golongan tarif belum terbaca"}. Isi golongan tarif di Kalkulator daya, atau isi Tarif PLN di bawah.`
          : typed !== null ? "Tarif diisi sendiri." : `Tarif Rp ${tariffIdr.toLocaleString("id-ID")}/kWh mengikuti ${pln?.rate != null ? pln.basis : ""}. Sumber: ${TARIFF_SOURCE}.`}
      </p>

      {/* Top KPI Strip */}
      {!noPrice && (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#9eb2a8" }}>Hemat Tahun 1 (Net)</div>
          <strong style={{ display: "block", fontSize: 20, marginTop: 6, color: "#b8f36b" }}>
            {fmtShortRp(cashflow.year1Net)}
          </strong>
          <small style={{ color: "#9eb2a8" }}>{(annualKwh / 1000).toFixed(1)} MWh/tahun</small>
        </div>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#9eb2a8" }}>Simple Payback Period</div>
          <strong style={{ display: "block", fontSize: 20, marginTop: 6 }}>
            {cashflow.paybackYear !== null ? `${cashflow.paybackYear.toFixed(1)} tahun` : "Isi CAPEX"}
          </strong>
          <small style={{ color: "#9eb2a8" }}>CAPEX {cashflow.capexPerWp > 0 ? `${fmtRp(cashflow.capexPerWp)}/Wp` : "—"}</small>
        </div>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#9eb2a8" }}>NPV ({discountRatePct}% WACC)</div>
          <strong style={{ display: "block", fontSize: 20, marginTop: 6, color: cashflow.npv >= 0 ? "#b8f36b" : "#f87171" }}>
            {capexIdr > 0 ? fmtShortRp(cashflow.npv) : "—"}
          </strong>
          <small style={{ color: "#9eb2a8" }}>ROI {lifetimeYears} thn: {capexIdr > 0 ? `${cashflow.roiPct.toFixed(0)}%` : "—"}</small>
        </div>
        <div style={cardStyle}>
          <div style={{ fontSize: 11, color: "#9eb2a8" }}>LCOE Indikatif</div>
          <strong style={{ display: "block", fontSize: 20, marginTop: 6 }}>
            {capexIdr > 0 && cashflow.lcoe > 0 ? `${fmtRp(cashflow.lcoe)}/kWh` : "—"}
          </strong>
          <small style={{ color: "#9eb2a8" }}>vs Tarif PLN {fmtRp(tariffIdr)}/kWh</small>
        </div>
      </div>

      )}

      {/* Input Parameters */}
      <section style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <TrendingUp size={16} color="#b8f36b" />
          <strong style={{ fontSize: 14 }}>Asumsi Investasi &amp; Tarif</strong>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12 }}>
          <label style={fieldStyle}>
            Kapasitas DC (kWp)
            <input style={inputStyle} type="number" step="0.1" value={capacityKwp} onChange={(e) => setCapacityKwp(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            Produksi Tahun 1 (kWh)
            <input style={inputStyle} type="number" step="100" value={annualKwh} onChange={(e) => setAnnualKwh(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            CAPEX Total (Rp)
            <input style={inputStyle} type="number" step="1000000" value={capexIdr} onChange={(e) => setCapexIdr(Math.max(0, Number(e.target.value) || 0))} placeholder="Isi nilai investasi" />
          </label>
          <label style={fieldStyle}>
            Tarif PLN (Rp/kWh)
            <input style={inputStyle} type="number" step="10" value={noPrice ? "" : tariffIdr} placeholder="Ikut golongan tarif" onChange={(e) => setTariffIdr(typedTariff(e.target.value))} />
          </label>
          <label style={fieldStyle}>
            Kenaikan Tarif (%/thn)
            <input style={inputStyle} type="number" step="0.5" value={escalationPct} onChange={(e) => setEscalationPct(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            Biaya O&amp;M (% CAPEX/thn)
            <input style={inputStyle} type="number" step="0.1" value={omPct} onChange={(e) => setOmPct(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            Degradasi Modul (%/thn)
            <input style={inputStyle} type="number" step="0.05" value={degradationPct} onChange={(e) => setDegradationPct(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            Discount Rate / WACC (%)
            <input style={inputStyle} type="number" step="0.5" value={discountRatePct} onChange={(e) => setDiscountRatePct(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={fieldStyle}>
            Umur Proyek (tahun)
            <input style={inputStyle} type="number" min="5" max="35" value={lifetimeYears} onChange={(e) => setLifetimeYears(Math.max(5, Math.min(35, Number(e.target.value) || 25)))} />
          </label>
        </div>
      </section>

      {/* Cumulative Cashflow SVG Chart */}
      {!noPrice && <>
      <section style={cardStyle}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
          Arus Kas Kumulatif ({lifetimeYears} Tahun)
        </div>
        <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: "100%", height: 220, display: "block" }}>
          <line x1={padL} y1={zeroY} x2={chartW - padR} y2={zeroY} stroke="#475569" strokeWidth="1" strokeDasharray="4,3" />
          <text x={padL - 8} y={zeroY + 4} textAnchor="end" fontSize="10" fill="#94a3b8">Rp 0</text>
          <text x={padL - 8} y={padT + 8} textAnchor="end" fontSize="10" fill="#94a3b8">{fmtShortRp(maxVal)}</text>
          <text x={padL - 8} y={chartH - padB} textAnchor="end" fontSize="10" fill="#94a3b8">{fmtShortRp(minVal)}</text>

          <polyline fill="none" stroke="#b8f36b" strokeWidth="2.5" points={pts} />

          {cashflow.paybackYear !== null && (
            <g>
              <circle cx={toX(cashflow.paybackYear)} cy={zeroY} r="5" fill="#b8f36b" stroke="#0c1210" strokeWidth="2" />
              <text x={toX(cashflow.paybackYear)} y={zeroY - 10} textAnchor="middle" fontSize="10" fontWeight="700" fill="#b8f36b">
                BEP {cashflow.paybackYear.toFixed(1)} thn
              </text>
            </g>
          )}

          {[0, 5, 10, 15, 20, 25].filter((y) => y <= lifetimeYears).map((y) => (
            <text key={y} x={toX(y)} y={chartH - 8} textAnchor="middle" fontSize="10" fill="#94a3b8">
              Thn {y}
            </text>
          ))}
        </svg>
      </section>

      {/* Cashflow Table */}
      <section style={{ ...cardStyle, overflowX: "auto" }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Ringkasan Arus Kas Tahunan</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid #293a33", color: "#9eb2a8", textAlign: "right" }}>
              <th style={{ padding: "8px", textAlign: "left" }}>Tahun</th>
              <th style={{ padding: "8px" }}>Produksi (MWh)</th>
              <th style={{ padding: "8px" }}>Tarif (Rp/kWh)</th>
              <th style={{ padding: "8px" }}>Hemat (Rp)</th>
              <th style={{ padding: "8px" }}>O&amp;M (Rp)</th>
              <th style={{ padding: "8px" }}>Net Cashflow</th>
              <th style={{ padding: "8px" }}>Kumulatif</th>
            </tr>
          </thead>
          <tbody>
            {cashflow.rows.filter((r) => r.year === 1 || r.year % 5 === 0 || r.year === lifetimeYears).map((r) => (
              <tr key={r.year} style={{ borderBottom: "1px solid #1d2b25", textAlign: "right" }}>
                <td style={{ padding: "8px", textAlign: "left", fontWeight: 700 }}>Tahun {r.year}</td>
                <td style={{ padding: "8px" }}>{(r.energyKwh / 1000).toFixed(1)}</td>
                <td style={{ padding: "8px" }}>{r.tariff.toFixed(0)}</td>
                <td style={{ padding: "8px" }}>{fmtShortRp(r.savingsIdr)}</td>
                <td style={{ padding: "8px", color: "#9eb2a8" }}>{fmtShortRp(r.omIdr)}</td>
                <td style={{ padding: "8px", fontWeight: 600 }}>{fmtShortRp(r.netCashIdr)}</td>
                <td style={{ padding: "8px", fontWeight: 700, color: r.cumulativeIdr >= 0 ? "#b8f36b" : "#f87171" }}>
                  {fmtShortRp(r.cumulativeIdr)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      </>}
    </div>
  );
}
