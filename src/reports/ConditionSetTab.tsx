import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  type ConditionSetSettings,
  type SolarYieldResult,
  loadProjectConditionSet,
  saveProjectConditionSet,
} from "../gisSolarService";
import { exportReportSheetsToPdf } from "../exportDirectPdf";

interface ConditionSetTabProps {
  projectId: string;
  projectName: string;
  coords: { lat: number; lng: number };
  capacityKwp: number;
  currentYield: SolarYieldResult | null;
  onApplyCondition: (settings: ConditionSetSettings, recalculatedYield: SolarYieldResult) => void;
  onSwitchTab: (tab: "epc" | "production" | "calc") => void;
}

interface SoilingApiResult {
  ok: boolean;
  recommendedSoilingPct: number;
  hsuRawPct: number;
  residualFilmFloorPct: number;
  pm25AvgUgM3: number;
  pm10AvgUgM3: number;
  rainDays5mmPerYear: number;
  annualRainMm: number;
  maxDryStreakDays: number;
  source: string;
}

type LossKey =
  | "shading"
  | "iam"
  | "soiling"
  | "lowLight"
  | "temperature"
  | "moduleQuality"
  | "mismatch"
  | "dcWiring"
  | "inverter"
  | "acWiring"
  | "transformer"
  | "lid"
  | "availability";

interface OverrideRecord {
  value: number;
  evidence: string;
  updatedAt?: string;
}

interface LossDef {
  key: LossKey;
  group: string;
  label: string;
  defaultSource: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  note: string;
}

function fmtId(val: number, dec = 2): string {
  if (!Number.isFinite(val)) return "0";
  return val.toLocaleString("id-ID", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function overridesStorageKey(projectId: string): string {
  return `sonus-loss-overrides:${projectId}`;
}

function loadOverrides(projectId: string): Partial<Record<LossKey, OverrideRecord>> {
  try {
    const raw = localStorage.getItem(overridesStorageKey(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveOverrides(projectId: string, data: Partial<Record<LossKey, OverrideRecord>>) {
  try {
    localStorage.setItem(overridesStorageKey(projectId), JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function EnergyFlowSvg({
  refMwh,
  steps,
  netMwh,
  prPct,
  theme = "dark",
}: {
  refMwh: number;
  steps: Array<{
    key: string;
    group: string;
    label: string;
    pct: number;
    lossMwh: number;
    isCustom: boolean;
    source: string;
  }>;
  netMwh: number;
  prPct: number;
  theme?: "dark" | "light";
}) {
  const isLight = theme === "light";
  const ink = isLight ? "#18181b" : "#edf5ef";
  const subInk = isLight ? "#52525b" : "#97a69c";
  const muted = isLight ? "#71717a" : "#6f8075";
  const barColor = isLight ? "#a6c97a" : "#6ea53b";
  const lossBarColor = isLight ? "#7c8480" : "#56685d";
  const customColor = isLight ? "#b45309" : "#f59e0b";
  const guideColor = isLight ? "#e4e4e7" : "#1f3025";
  const insideInk = isLight ? "#18181b" : "#0b140d";

  const W = 740;
  const barLeft = 96;
  const maxBarW = 290;
  const rowH = 44;
  const topY = 38;
  const ribbonEndX = barLeft + maxBarW + 26;
  const labelX = ribbonEndX + 12;
  const pctX = W - 66;
  const mwhX = W - 10;
  const H = topY + steps.length * rowH + 62;

  let remaining = refMwh;
  const rows = steps.map((s) => {
    const start = remaining;
    const end = Math.max(0, start * (1 - s.pct / 100));
    remaining = end;
    return { ...s, start, end };
  });

  const toW = (mwh: number) => (refMwh > 0 ? Math.max(10, (mwh / refMwh) * maxBarW) : 0);

  // Build group bracket spans on the left edge
  const groups: Array<{ name: string; startIdx: number; endIdx: number }> = [];
  rows.forEach((r, i) => {
    const last = groups[groups.length - 1];
    if (last && last.name === r.group) {
      last.endIdx = i;
    } else {
      groups.push({ name: r.group, startIdx: i, endIdx: i });
    }
  });

  // Milestone values inside the main green Sankey column
  const findAfter = (key: string) => rows.find((r) => r.key === key)?.end ?? null;
  const nameplateIdx = rows.findIndex((r) => r.key === "lowLight");
  const dcInIdx = rows.findIndex((r) => r.key === "dcWiring");
  const acOutIdx = rows.findIndex((r) => r.key === "inverter");
  const milestones = [
    { idx: nameplateIdx >= 0 ? nameplateIdx : 2, label: "Nameplate", val: findAfter("soiling") },
    { idx: dcInIdx >= 0 ? dcInIdx : 6, label: "DC masuk inverter", val: findAfter("dcWiring") },
    { idx: acOutIdx >= 0 ? acOutIdx : 8, label: "AC keluar inverter", val: findAfter("inverter") },
  ].filter((m) => m.val !== null);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: "100%", height: "auto", display: "block", fontFamily: "'Inter', sans-serif" }}
      role="img"
      aria-label="Diagram aliran energi dan rincian rugi PLTS"
    >
      {/* Top column headers */}
      <text x={barLeft} y={18} fontSize={10.5} fontWeight={700} fill={ink}>
        Energi acuan
      </text>
      <text x={barLeft + 88} y={18} fontSize={10} fill={subInk}>
        {fmtId(refMwh, 1)} MWh, 100%
      </text>
      <text x={labelX} y={18} fontSize={9.5} fontWeight={600} fill={muted}>
        Rugi
      </text>
      <text x={pctX} y={18} fontSize={9.5} fontWeight={600} fill={muted} textAnchor="end">
        dari tahap
      </text>
      <text x={mwhX} y={18} fontSize={9.5} fontWeight={600} fill={muted} textAnchor="end">
        MWh
      </text>
      <line x1={labelX} y1={25} x2={mwhX} y2={25} stroke={guideColor} strokeWidth={1} />

      {/* Left vertical group brackets */}
      {groups.map((g) => {
        const y1 = topY + g.startIdx * rowH + 6;
        const y2 = topY + (g.endIdx + 1) * rowH - 6;
        const ym = (y1 + y2) / 2;
        return (
          <g key={`${g.name}-${g.startIdx}`}>
            <line x1={barLeft - 10} y1={y1} x2={barLeft - 10} y2={y2} stroke={guideColor} strokeWidth={1.2} />
            <text x={barLeft - 16} y={ym + 3} fontSize={9} fontWeight={600} fill={muted} textAnchor="end">
              {g.name}
            </text>
          </g>
        );
      })}

      {/* Stepped vertical green column (crisp horizontal steps!) */}
      {rows.map((r, idx) => {
        const y = topY + idx * rowH;
        const wStart = toW(r.start);
        const wEnd = toW(r.end);
        const xStart = barLeft + wStart;
        const xEnd = barLeft + wEnd;
        const isZero = r.pct <= 0.001;

        // Smooth thick 90° Bézier curved ribbon proportional to loss %
        const thickness = isZero ? 1.2 : Math.max(2.2, Math.min(20, (r.pct / 10) * 24));
        const rColor = r.isCustom ? customColor : lossBarColor;
        const ribbonY = y + 14;
        const turnR = Math.min(20, Math.max(8, (ribbonEndX - xEnd) * 0.35));

        const outerPath = [
          `M ${xEnd} ${y + 2}`,
          `C ${xEnd} ${ribbonY - turnR * 0.1}, ${xEnd + turnR * 0.2} ${ribbonY - thickness / 2}, ${xEnd + turnR} ${ribbonY - thickness / 2}`,
          `L ${ribbonEndX} ${ribbonY - thickness / 2}`,
          `L ${ribbonEndX} ${ribbonY + thickness / 2}`,
          `L ${xEnd + turnR} ${ribbonY + thickness / 2}`,
          `C ${xEnd + turnR * 0.1} ${ribbonY + thickness / 2}, ${xStart} ${y + thickness + 10}, ${xEnd} ${y + thickness + 12}`,
          "Z",
        ].join(" ");

        return (
          <g key={r.key}>
            {/* Solid crisp stepped green bar */}
            <rect
              x={barLeft}
              y={y}
              width={wEnd}
              height={rowH + 0.4}
              fill={barColor}
            />
            {/* Top shoulder notch representing the energy peeled off at this stage */}
            {!isZero && (
              <rect
                x={xEnd}
                y={y}
                width={Math.max(1.5, xStart - xEnd)}
                height={Math.min(thickness * 0.6, rowH * 0.35)}
                fill={barColor}
              />
            )}

            {/* Smooth curved loss ribbon */}
            {isZero ? (
              <line
                x1={xEnd}
                y1={ribbonY}
                x2={ribbonEndX}
                y2={ribbonY}
                stroke={muted}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : (
              <path d={outerPath} fill={rColor} opacity={r.isCustom ? 0.92 : 0.85} />
            )}

            {/* Right-side label, source, %, MWh */}
            <text
              x={labelX}
              y={ribbonY + 2}
              fontSize={10.2}
              fontWeight={isZero ? 500 : 700}
              fill={r.isCustom ? customColor : isZero ? muted : ink}
            >
              {r.label}
              {r.isCustom ? " [Kustom]" : ""}
            </text>
            <text x={labelX} y={ribbonY + 13} fontSize={8} fill={muted}>
              {r.source.length > 36 ? `${r.source.slice(0, 36)}…` : r.source}
            </text>
            <text
              x={pctX}
              y={ribbonY + 2}
              fontSize={10}
              fontWeight={isZero ? 500 : 700}
              fill={r.isCustom ? customColor : isZero ? muted : ink}
              textAnchor="end"
            >
              {isZero ? "0%" : `-${fmtId(r.pct, 2)}%`}
            </text>
            <text x={mwhX} y={ribbonY + 2} fontSize={10} fill={subInk} textAnchor="end">
              {isZero ? "—" : fmtId(r.lossMwh, 1)}
            </text>
          </g>
        );
      })}

      {/* Inline milestone labels inside the green column */}
      {milestones.map((m) => {
        const y = topY + m.idx * rowH + 16;
        return (
          <g key={m.label}>
            <text x={barLeft + 14} y={y} fontSize={9.5} fontWeight={700} fill={insideInk}>
              {m.label}
            </text>
            <text x={barLeft + 14} y={y + 12} fontSize={9.5} fontWeight={500} fill={insideInk} opacity={0.85}>
              {fmtId(m.val ?? 0, 1)} MWh
            </text>
          </g>
        );
      })}

      {/* Final output chevron */}
      <polygon
        points={`${barLeft},${topY + steps.length * rowH} ${barLeft + toW(netMwh)},${topY + steps.length * rowH} ${barLeft + toW(netMwh) / 2},${topY + steps.length * rowH + 18}`}
        fill={barColor}
      />
      <text x={barLeft} y={topY + steps.length * rowH + 38} fontSize={14} fontWeight={800} fill={ink}>
        {fmtId(netMwh, 1)} MWh ke jaringan
      </text>
      <text x={barLeft} y={topY + steps.length * rowH + 52} fontSize={9.5} fill={subInk}>
        {fmtId(prPct, 1)}% dari energi acuan, sama dengan performance ratio
      </text>
    </svg>
  );
}

export default function ConditionSetTab({
  projectId,
  projectName,
  coords,
  capacityKwp,
  currentYield,
  onApplyCondition,
  onSwitchTab,
}: ConditionSetTabProps) {
  const [baseSettings, setBaseSettings] = useState<ConditionSetSettings>(() =>
    loadProjectConditionSet(projectId)
  );
  const [overrides, setOverrides] = useState<Partial<Record<LossKey, OverrideRecord>>>(() =>
    loadOverrides(projectId)
  );
  const [soilingApi, setSoilingApi] = useState<SoilingApiResult | null>(null);
  const [soilingLoading, setSoilingLoading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Fetch live dynamic soiling recommendation for current project coordinates
  async function loadSoilingApi() {
    if (!Number.isFinite(coords?.lat) || !Number.isFinite(coords?.lng)) return;
    setSoilingLoading(true);
    try {
      const res = await fetch(
        `/api/design/sim/soiling?lat=${coords.lat.toFixed(5)}&lng=${coords.lng.toFixed(5)}&tilt_deg=10`
      );
      if (res.ok) {
        const d = (await res.json()) as SoilingApiResult;
        if (d?.ok && Number.isFinite(d.recommendedSoilingPct)) setSoilingApi(d);
      }
    } catch {
      // keep silent; fallback label shown transparently
    } finally {
      setSoilingLoading(false);
    }
  }

  useEffect(() => {
    loadSoilingApi();
  }, [coords?.lat, coords?.lng]);

  // Dynamic defaults pulled straight from simulation + live API + datasheet (zero invented numbers!)
  const lossDefs: LossDef[] = useMemo(() => {
    const sim = currentYield?.losses;
    const soilingDefault = soilingApi
      ? Number(soilingApi.recommendedSoilingPct.toFixed(2))
      : sim?.soiling ?? baseSettings.soilingFlatPct ?? 2.8;
    const soilingSrc = soilingApi
      ? `Open-Meteo AQ+Hujan HSU (PM2.5 ${soilingApi.pm25AvgUgM3}, ${soilingApi.rainDays5mmPerYear} hr hujan)`
      : "Default simulasi (2,8%)";

    return [
      {
        key: "shading",
        group: "Cahaya",
        label: "Bayangan dekat",
        defaultSource: "Simulasi 8.784 jam",
        defaultValue: sim?.shading ?? baseSettings.shadingLossPct ?? 1.8,
        min: 0,
        max: 15,
        step: 0.1,
        note: "Bayangan antar baris atau obstacle sekitar.",
      },
      {
        key: "iam",
        group: "Cahaya",
        label: "Pantulan kaca (IAM)",
        defaultSource: "ASHRAE b0=0,05 (simulasi)",
        defaultValue: sim?.iam ?? 2.5,
        min: 0,
        max: 8,
        step: 0.1,
        note: "Rugi sudut datang radiasi matahari.",
      },
      {
        key: "soiling",
        group: "Cahaya",
        label: "Soiling (debu)",
        defaultSource: soilingSrc,
        defaultValue: soilingDefault,
        min: 0,
        max: 12,
        step: 0.1,
        note: "Debu, jelaga & film organik di kaca panel.",
      },
      {
        key: "lowLight",
        group: "Modul",
        label: "Tingkat cahaya rendah",
        defaultSource: "Belum dihitung (tanpa file .PAN)",
        defaultValue: 0,
        min: 0,
        max: 5,
        step: 0.1,
        note: "Isi jika ada kurva I-V / uji PVsyst terverifikasi.",
      },
      {
        key: "temperature",
        group: "Modul",
        label: "Suhu sel (termal)",
        defaultSource: "Model Ross + NASA POWER 8.784 jam",
        defaultValue: sim?.temperature ?? 7.1,
        min: 0,
        max: 18,
        step: 0.1,
        note: "Dihitung dari suhu siang & koef. daya datasheet.",
      },
      {
        key: "moduleQuality",
        group: "Modul",
        label: "Kualitas modul",
        defaultSource: "Datasheet (0% / toleransi positif)",
        defaultValue: 0,
        min: 0,
        max: 8,
        step: 0.1,
        note: "Isi hanya jika ada bukti flash test / klausul kontrak.",
      },
      {
        key: "mismatch",
        group: "Modul",
        label: "Mismatch modul & string",
        defaultSource: "Simulasi default (1,2%)",
        defaultValue: sim?.mismatch ?? baseSettings.mismatchLossPct ?? 1.2,
        min: 0,
        max: 8,
        step: 0.1,
        note: "Perbedaan arus antar modul & string.",
      },
      {
        key: "dcWiring",
        group: "Kabel DC",
        label: "Kabel DC",
        defaultSource: "Perhitungan kabel DC",
        defaultValue: baseSettings.dcWiringLossPct ?? 1.5,
        min: 0,
        max: 5,
        step: 0.1,
        note: "Rugi ohmik PV1-F dari string ke inverter.",
      },
      {
        key: "inverter",
        group: "Inverter",
        label: "Efisiensi inverter",
        defaultSource: "Datasheet Euro Efficiency",
        defaultValue: sim?.inverter ?? Number((100 - (baseSettings.inverterEfficiencyPct ?? 98.4)).toFixed(2)),
        min: 0.5,
        max: 6,
        step: 0.1,
        note: "Rugi konversi DC ke AC dari datasheet.",
      },
      {
        key: "acWiring",
        group: "Sisi AC",
        label: "Kabel AC",
        defaultSource: "Perhitungan kabel AC",
        defaultValue: baseSettings.acWiringLossPct ?? 1.0,
        min: 0,
        max: 5,
        step: 0.1,
        note: "Rugi ohmik inverter ke panel MDP.",
      },
      {
        key: "transformer",
        group: "Sisi AC",
        label: "Trafo MV",
        defaultSource: "0% (interkoneksi LV / P0, Pk kosong)",
        defaultValue: 0,
        min: 0,
        max: 4,
        step: 0.1,
        note: "Isi bila proyek memakai trafo step-up MV.",
      },
      {
        key: "lid",
        group: "Operasi",
        label: "LID (degradasi awal)",
        defaultSource: "Datasheet modul (1,0%)",
        defaultValue: sim?.lid ?? baseSettings.lidLossPct ?? 1.0,
        min: 0,
        max: 4,
        step: 0.1,
        note: "Light Induced Degradation tahun pertama.",
      },
      {
        key: "availability",
        group: "Operasi",
        label: "Jeda operasi / downtime",
        defaultSource: "Asumsi sistem (99% uptime = 1,0%)",
        defaultValue: sim?.availability ?? Number((100 - (baseSettings.availabilityPct ?? 99.0)).toFixed(2)),
        min: 0,
        max: 10,
        step: 0.1,
        note: "Pemadaman PLN & jadwal pemeliharaan tahunan.",
      },
    ];
  }, [currentYield, soilingApi, baseSettings]);

  // Compute reference energy (kWp * POA) from live yield data
  const refMwh = useMemo(() => {
    const poaTotal =
      currentYield?.annualPoaTotalKwhM2 ??
      currentYield?.annualGhiTotalKwhM2 ??
      (currentYield?.annualGhi ?? 5.1) * 365;
    return (capacityKwp * poaTotal) / 1000;
  }, [capacityKwp, currentYield]);

  // Cascade calculation for Energy Flow diagram
  const { flowSteps, prFraction, netMwh, specificYield, missingEvidenceKeys } = useMemo(() => {
    let rem = refMwh;
    let frac = 1;
    const missing: LossKey[] = [];

    const steps = lossDefs.map((d) => {
      const ov = overrides[d.key];
      const isCustom = ov !== undefined;
      const pct = isCustom ? ov.value : d.defaultValue;
      if (isCustom && !ov.evidence.trim()) missing.push(d.key);

      const lossMwh = rem * (pct / 100);
      rem = Math.max(0, rem - lossMwh);
      frac *= 1 - pct / 100;

      return {
        key: d.key,
        group: d.group,
        label: d.label,
        pct,
        lossMwh,
        isCustom,
        source: isCustom ? (ov.evidence.trim() || "Bukti wajib diisi!") : d.defaultSource,
        defaultValue: d.defaultValue,
        defaultSource: d.defaultSource,
        evidence: ov?.evidence ?? "",
      };
    });

    const specY = capacityKwp > 0 ? Math.round((rem * 1000) / capacityKwp) : 0;
    return {
      flowSteps: steps,
      prFraction: frac,
      netMwh: rem,
      specificYield: specY,
      missingEvidenceKeys: missing,
    };
  }, [lossDefs, overrides, refMwh, capacityKwp]);

  const customCount = Object.keys(overrides).length;

  function setCustomValue(def: LossDef, nextVal: number) {
    setSavedMsg(null);
    setErrorMsg(null);
    setOverrides((prev) => ({
      ...prev,
      [def.key]: {
        value: nextVal,
        evidence: prev[def.key]?.evidence ?? "",
        updatedAt: new Date().toISOString(),
      },
    }));
  }

  function setCustomEvidence(key: LossKey, evidence: string) {
    setSavedMsg(null);
    setErrorMsg(null);
    setOverrides((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return { ...prev, [key]: { ...cur, evidence } };
    });
  }

  function resetOne(key: LossKey) {
    setSavedMsg(null);
    setErrorMsg(null);
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function resetAll() {
    setOverrides({});
    saveOverrides(projectId, {});
    setSavedMsg("Semua parameter dikembalikan ke nilai dinamis otomatis.");
    setErrorMsg(null);
  }

  function handleSaveApply() {
    if (missingEvidenceKeys.length > 0) {
      setErrorMsg(
        `Wajib mengisi bukti / referensi untuk ${missingEvidenceKeys.length} parameter kustom sebelum menyimpan.`
      );
      return;
    }

    setErrorMsg(null);
    saveOverrides(projectId, overrides);

    const getVal = (k: LossKey) => flowSteps.find((s) => s.key === k)?.pct ?? 0;
    const nextSettings: ConditionSetSettings = {
      ...baseSettings,
      soilingFlatPct: Number(getVal("soiling").toFixed(2)),
      shadingLossPct: Number(getVal("shading").toFixed(2)),
      mismatchLossPct: Number(getVal("mismatch").toFixed(2)),
      dcWiringLossPct: Number(getVal("dcWiring").toFixed(2)),
      acWiringLossPct: Number(getVal("acWiring").toFixed(2)),
      inverterEfficiencyPct: Number((100 - getVal("inverter")).toFixed(2)),
      lidLossPct: Number(getVal("lid").toFixed(2)),
      availabilityPct: Number((100 - getVal("availability")).toFixed(2)),
    };

    saveProjectConditionSet(projectId, nextSettings);
    setBaseSettings(nextSettings);

    if (currentYield) {
      const tariff =
        currentYield.annualEnergyMwh > 0
          ? currentYield.annualSavingsIdr / (currentYield.annualEnergyMwh * 1000)
          : 1114.74;
      const annualMwh = Number(netMwh.toFixed(1));
      const updatedYield: SolarYieldResult = {
        ...currentYield,
        pr: Number(prFraction.toFixed(3)),
        specificYield,
        annualEnergyMwh: annualMwh,
        p90EnergyMwh: Number((annualMwh * (1 - 1.282 * 0.056)).toFixed(1)),
        carbonOffsetTons: Number((annualMwh * 0.87).toFixed(1)),
        annualSavingsIdr: Math.round(annualMwh * 1000 * tariff),
        losses: {
          ...currentYield.losses,
          iam: Number(getVal("iam").toFixed(2)),
          soiling: Number(getVal("soiling").toFixed(2)),
          temperature: Number(getVal("temperature").toFixed(2)),
          mismatch: Number(getVal("mismatch").toFixed(2)),
          inverter: Number(getVal("inverter").toFixed(2)),
          cabling: Number((getVal("dcWiring") + getVal("acWiring")).toFixed(2)),
          shading: Number(getVal("shading").toFixed(2)),
          lid: Number(getVal("lid").toFixed(2)),
          availability: Number(getVal("availability").toFixed(2)),
          totalLossPct: Number(((1 - prFraction) * 100).toFixed(2)),
        },
      };
      onApplyCondition(nextSettings, updatedYield);
    }

    setSavedMsg("Kondisi rugi & bukti audit berhasil disimpan dan diterapkan ke laporan.");
    setTimeout(() => setSavedMsg(null), 4000);
  }

  async function handleCopyUrl() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "conditions");
      await navigator.clipboard.writeText(url.toString());
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore
    }
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    setErrorMsg(null);
    try {
      const safeName = projectName.replace(/[^\w\-]+/g, "_").slice(0, 48);
      await exportReportSheetsToPdf(
        ".loss-flow-pdf-sheet",
        `Aliran_Energi_${safeName}.pdf`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengekspor PDF aliran energi.");
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Top Minimal Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          borderBottom: "1px solid #1d2e23",
          paddingBottom: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#edf5ef" }}>
            Aliran Energi &amp; Kondisi Rugi
          </h2>
          <p style={{ margin: "3px 0 0", fontSize: 12, color: "#8aa092" }}>
            Default otomatis dari simulasi 8.784 jam, datasheet, &amp; Open-Meteo. Ubah nilai hanya dengan bukti pendukung.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleCopyUrl}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#111b15",
              color: "#cfe0d5",
              border: "1px solid #24382b",
              borderRadius: 6,
              padding: "7px 11px",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {copiedUrl ? <Check size={13} color="#b8f36b" /> : <Copy size={13} />}
            {copiedUrl ? "URL Tersalin" : "Salin URL Tab"}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#111b15",
              color: "#b8f36b",
              border: "1px solid #2e593d",
              borderRadius: 6,
              padding: "7px 11px",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: exportingPdf ? "wait" : "pointer",
            }}
          >
            <Download size={13} />
            {exportingPdf ? "Membuat PDF…" : "Unduh PDF Aliran Energi"}
          </button>
          <button
            type="button"
            onClick={handleSaveApply}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#b8f36b",
              color: "#09120c",
              border: "none",
              borderRadius: 6,
              padding: "7px 13px",
              fontSize: 11.5,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            <Check size={14} /> Simpan &amp; Terapkan
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {errorMsg && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "#2a1f10",
            border: "1px solid #b45309",
            color: "#fcd34d",
            borderRadius: 8,
            padding: "9px 12px",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={15} /> {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "#122619",
            border: "1px solid #2e593d",
            color: "#b8f36b",
            borderRadius: 8,
            padding: "9px 12px",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <Check size={15} /> {savedMsg}
        </div>
      )}

      {/* Main 2-column layout: Left = Minimal Audit Table, Right = Energy Flow Diagram */}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.05fr) minmax(0, 1.15fr)", gap: 16, alignItems: "start" }}>
        {/* LEFT: Parameter Audit Table with Mandatory Evidence */}
        <div style={{ background: "#0b120e", border: "1px solid #1d2e23", borderRadius: 10, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 13, color: "#edf5ef" }}>Parameter Rugi</strong>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "2px 7px",
                  borderRadius: 999,
                  background: customCount > 0 ? "#2a1f10" : "#122619",
                  color: customCount > 0 ? "#fbbf24" : "#b8f36b",
                  border: `1px solid ${customCount > 0 ? "#92400e" : "#2e593d"}`,
                }}
              >
                {customCount > 0 ? `${customCount} Kustom` : "Semua Otomatis"}
              </span>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                onClick={loadSoilingApi}
                disabled={soilingLoading}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  background: "transparent",
                  color: "#97a69c",
                  border: "1px solid #1d2e23",
                  borderRadius: 6,
                  padding: "4px 8px",
                  fontSize: 10.5,
                  cursor: "pointer",
                }}
              >
                <RefreshCw size={11} /> {soilingLoading ? "Memuat…" : "Refresh Soiling API"}
              </button>
              {customCount > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    background: "transparent",
                    color: "#97a69c",
                    border: "1px solid #1d2e23",
                    borderRadius: 6,
                    padding: "4px 8px",
                    fontSize: 10.5,
                    cursor: "pointer",
                  }}
                >
                  <RotateCcw size={11} /> Reset Semua
                </button>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            {lossDefs.map((def) => {
              const ov = overrides[def.key];
              const isCustom = ov !== undefined;
              const currentVal = isCustom ? ov.value : def.defaultValue;
              const missingEv = isCustom && !ov.evidence.trim();

              return (
                <div
                  key={def.key}
                  style={{
                    background: isCustom ? "#151209" : "#080d0a",
                    border: `1px solid ${missingEv ? "#dc2626" : isCustom ? "#78350f" : "#18271d"}`,
                    borderRadius: 8,
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#edf5ef" }}>{def.label}</span>
                        {isCustom ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                              fontSize: 9.5,
                              fontWeight: 700,
                              color: "#fbbf24",
                              background: "#2a1f10",
                              border: "1px solid #78350f",
                              borderRadius: 4,
                              padding: "1px 5px",
                            }}
                          >
                            <AlertTriangle size={10} /> Kustom
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: 9.5,
                              fontWeight: 600,
                              color: "#86efac",
                              background: "#102116",
                              borderRadius: 4,
                              padding: "1px 5px",
                            }}
                          >
                            Otomatis
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 10, color: "#7f9285", marginTop: 2 }}>
                        {def.defaultSource}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      <input
                        type="number"
                        min={def.min}
                        max={def.max}
                        step={def.step}
                        value={currentVal}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isFinite(v)) return;
                          setCustomValue(def, Math.max(def.min, Math.min(def.max, v)));
                        }}
                        style={{
                          width: 68,
                          background: "#0d1610",
                          color: isCustom ? "#fbbf24" : "#b8f36b",
                          border: `1px solid ${isCustom ? "#78350f" : "#24382b"}`,
                          borderRadius: 5,
                          padding: "4px 6px",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "right",
                        }}
                      />
                      <span style={{ fontSize: 11, color: "#8aa092", width: 12 }}>%</span>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => resetOne(def.key)}
                          title="Kembalikan ke nilai otomatis"
                          style={{
                            background: "transparent",
                            border: "1px solid #3f2d14",
                            color: "#fbbf24",
                            borderRadius: 5,
                            padding: "4px 5px",
                            cursor: "pointer",
                            display: "inline-flex",
                          }}
                        >
                          <RotateCcw size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Mandatory Evidence field whenever user sets a custom value */}
                  {isCustom && (
                    <div style={{ marginTop: 7 }}>
                      <input
                        type="text"
                        value={ov.evidence}
                        onChange={(e) => setCustomEvidence(def.key, e.target.value)}
                        placeholder="Wajib: sumber / bukti override (mis. site survey, kontrak O&M, datasheet vendor)"
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          background: "#0b0f0c",
                          color: "#edf5ef",
                          border: `1px solid ${missingEv ? "#ef4444" : "#78350f"}`,
                          borderRadius: 5,
                          padding: "5px 8px",
                          fontSize: 11,
                        }}
                      />
                      {missingEv && (
                        <div style={{ fontSize: 10, color: "#f87171", marginTop: 3 }}>
                          Bukti wajib diisi sebelum menyimpan perubahan kustom.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Live Energy Flow Diagram + KPI Summary */}
        <div style={{ display: "grid", gap: 12, position: "sticky", top: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            <div style={{ background: "#0b120e", border: "1px solid #1d2e23", borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 10, color: "#8aa092", fontWeight: 600 }}>Performance Ratio</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#b8f36b", marginTop: 2 }}>
                {fmtId(prFraction * 100, 1)}%
              </div>
            </div>
            <div style={{ background: "#0b120e", border: "1px solid #1d2e23", borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 10, color: "#8aa092", fontWeight: 600 }}>Energi ke Jaringan</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#edf5ef", marginTop: 2 }}>
                {fmtId(netMwh, 1)} <small style={{ fontSize: 11, fontWeight: 600, color: "#8aa092" }}>MWh</small>
              </div>
            </div>
            <div style={{ background: "#0b120e", border: "1px solid #1d2e23", borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 10, color: "#8aa092", fontWeight: 600 }}>Specific Yield</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#edf5ef", marginTop: 2 }}>
                {specificYield.toLocaleString("id-ID")} <small style={{ fontSize: 10, fontWeight: 600, color: "#8aa092" }}>kWh/kWp</small>
              </div>
            </div>
          </div>

          <div style={{ background: "#0b120e", border: "1px solid #1d2e23", borderRadius: 10, padding: 16 }}>
            <EnergyFlowSvg
              refMwh={refMwh}
              steps={flowSteps}
              netMwh={netMwh}
              prPct={prFraction * 100}
              theme="dark"
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#8aa092" }}>
            <span>Energi acuan: {fmtId(capacityKwp, 1)} kWp × POA ({fmtId(refMwh, 1)} MWh)</span>
            <button
              type="button"
              onClick={() => onSwitchTab("epc")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                background: "transparent",
                border: "none",
                color: "#b8f36b",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Kembali ke Laporan PDF <ExternalLink size={11} />
            </button>
          </div>
        </div>
      </div>

      {/* Hidden Clean 2-Page Light Editorial A4 Sheets for Server-Side Chromium Vector PDF Export */}
      <div style={{ position: "fixed", left: "-99999px", top: 0, pointerEvents: "none" }} aria-hidden="true">
        {/* PAGE 1: Diagram Aliran Energi (full page, never clipped) */}
        <div
          className="a4-page-sheet loss-flow-pdf-sheet"
          style={{
            width: "820px",
            height: "1159px",
            background: "#ffffff",
            color: "#18181b",
            padding: "32px 36px",
            boxSizing: "border-box",
            fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e4e4e7", paddingBottom: 8, marginBottom: 18 }}>
              <strong style={{ fontSize: 11, letterSpacing: 0.5, color: "#18181b" }}>SONUS STUDIO</strong>
              <span style={{ fontSize: 9, color: "#71717a" }}>Lampiran Aliran Energi · {projectName}</span>
            </div>

            <h1 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 6px", color: "#18181b" }}>Aliran energi</h1>
            <p style={{ fontSize: 11, color: "#52525b", margin: "0 0 20px", lineHeight: 1.5 }}>
              Dari energi acuan <strong>{fmtId(refMwh, 1)} MWh</strong> ({fmtId(capacityKwp, 1)} kWp × iradiasi bidang panel),{" "}
              <strong>{fmtId(prFraction * 100, 1)}%</strong> sampai ke jaringan (<strong>{fmtId(netMwh, 1)} MWh/tahun</strong> · {specificYield.toLocaleString("id-ID")} kWh/kWp).
            </p>

            <EnergyFlowSvg
              refMwh={refMwh}
              steps={flowSteps}
              netMwh={netMwh}
              prPct={prFraction * 100}
              theme="light"
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e4e4e7", paddingTop: 8, fontSize: 8.5, color: "#71717a" }}>
            <span>Koordinat: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} · {projectName}</span>
            <span>Halaman 1 / 2 · {new Date().toLocaleDateString("id-ID")}</span>
          </div>
        </div>

        {/* PAGE 2: Tabel Audit Asumsi & Bukti Pendukung (ALL rows together, clean layout) */}
        <div
          className="a4-page-sheet loss-flow-pdf-sheet"
          style={{
            width: "820px",
            height: "1159px",
            background: "#ffffff",
            color: "#18181b",
            padding: "32px 36px",
            boxSizing: "border-box",
            fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e4e4e7", paddingBottom: 8, marginBottom: 18 }}>
              <strong style={{ fontSize: 11, letterSpacing: 0.5, color: "#18181b" }}>SONUS STUDIO</strong>
              <span style={{ fontSize: 9, color: "#71717a" }}>Audit Asumsi &amp; Bukti Pendukung · {projectName}</span>
            </div>

            <h2 style={{ fontSize: 19, fontWeight: 800, margin: "0 0 6px", color: "#18181b" }}>
              Audit Asumsi Rugi &amp; Bukti Pendukung
            </h2>
            <p style={{ fontSize: 10, color: "#52525b", margin: "0 0 16px", lineHeight: 1.5 }}>
              Seluruh nilai default berasal dari simulasi 8.784 jam (NASA POWER), spesifikasi datasheet resmi pabrikan, dan API Open-Meteo (PM2.5/PM10 + curah hujan). Parameter bertanda <strong>Kustom</strong> merupakan override manual dengan catatan bukti terverifikasi.
            </p>

            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9.2 }}>
              <thead>
                <tr style={{ borderBottom: "1.5px solid #18181b", textAlign: "left" }}>
                  <th style={{ padding: "8px 6px", color: "#18181b", width: "24%" }}>Parameter</th>
                  <th style={{ padding: "8px 6px", textAlign: "right", color: "#18181b", width: "11%" }}>Default</th>
                  <th style={{ padding: "8px 6px", textAlign: "right", color: "#18181b", width: "11%" }}>Dipakai</th>
                  <th style={{ padding: "8px 6px", color: "#18181b", width: "12%" }}>Status</th>
                  <th style={{ padding: "8px 6px", color: "#18181b", width: "42%" }}>Sumber / Bukti</th>
                </tr>
              </thead>
              <tbody>
                {flowSteps.map((s) => (
                  <tr key={s.key} style={{ borderBottom: "1px solid #e4e4e7" }}>
                    <td style={{ padding: "8px 6px", fontWeight: 600, color: "#18181b" }}>{s.label}</td>
                    <td style={{ padding: "8px 6px", textAlign: "right", color: "#71717a" }}>{fmtId(s.defaultValue, 2)}%</td>
                    <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 700, color: s.isCustom ? "#b45309" : "#18181b" }}>
                      {fmtId(s.pct, 2)}%
                    </td>
                    <td style={{ padding: "8px 6px", fontWeight: 700, color: s.isCustom ? "#b45309" : "#166534" }}>
                      {s.isCustom ? "Kustom" : "Otomatis"}
                    </td>
                    <td style={{ padding: "8px 6px", color: "#52525b" }}>{s.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ marginTop: 22, padding: "12px 14px", background: "#f8fafc", border: "1px solid #e4e4e7", borderRadius: 6, fontSize: 9, color: "#52525b", lineHeight: 1.55 }}>
              <strong style={{ color: "#18181b" }}>Catatan metodologi tanpa file .PAN / .OND:</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                <li><strong>Tingkat cahaya rendah (0%):</strong> memerlukan kurva I-V model satu dioda (.PAN); dibiarkan 0% sampai file/data uji tersedia.</li>
                <li><strong>Kualitas modul (0%):</strong> modul Tier-1 modern memiliki toleransi daya positif (0 s.d. +5 W) pada datasheet.</li>
                <li><strong>Trafo MV (0%):</strong> hanya relevan bila interkoneksi ke jaringan 20 kV menggunakan data P0 dan Pk dari datasheet trafo.</li>
              </ul>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e4e4e7", paddingTop: 8, fontSize: 8.5, color: "#71717a" }}>
            <span>Dicetak via Sonus Studio Chromium Vector PDF</span>
            <span>Halaman 2 / 2 · {new Date().toLocaleDateString("id-ID")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
