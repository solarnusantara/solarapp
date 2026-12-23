// PreliminarySLD.tsx — Interactive IEC Preliminary Single Line Diagram (SVG)
// and AutoCAD-compatible .DXF Exporter for Sonus Studio.

import React from "react";
import { Download } from "lucide-react";
import type { ElectricalSolution } from "./electricalEngine";

interface PreliminarySLDProps {
  solution: ElectricalSolution;
  projectName: string;
}

// ============================================================================
// AUTOCAD R12 .DXF GENERATOR FOR PRELIMINARY SLD
// ============================================================================
export function buildPreliminarySldDxf(solution: ElectricalSolution, projectName: string): string {
  const lines: string[] = [];
  const push = (...items: (string | number)[]) => {
    for (const it of items) lines.push(String(it));
  };

  // Minimal valid R12 DXF header + layer table
  push(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 0, "ENDSEC");
  push(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, 7);
  const layers: Array<[string, number]> = [
    ["SLD_STRINGS", 5],  // Blue
    ["SLD_DC_PROT", 1],  // Red
    ["SLD_INVERTER", 3], // Green
    ["SLD_AC_DIST", 6],  // Magenta
    ["SLD_GRID", 4],     // Cyan
    ["SLD_WIRING", 7],   // White/Black
    ["SLD_TEXT", 7],     // White/Black
  ];
  for (const [name, color] of layers) {
    push(0, "LAYER", 2, name, 70, 0, 62, color, 6, "CONTINUOUS");
  }
  push(0, "ENDTAB", 0, "ENDSEC");
  push(0, "SECTION", 2, "ENTITIES");

  // Helper drawing primitives (DXF Y-axis points UP; we invert SVG Y -> 600 - y)
  const fy = (y: number) => Number((620 - y).toFixed(2));
  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(0, "LINE", 8, layer, 10, x1.toFixed(2), 20, fy(y1), 11, x2.toFixed(2), 21, fy(y2));
  };
  const addRect = (layer: string, x: number, y: number, w: number, h: number) => {
    addLine(layer, x, y, x + w, y);
    addLine(layer, x + w, y, x + w, y + h);
    addLine(layer, x + w, y + h, x, y + h);
    addLine(layer, x, y + h, x, y);
  };
  const addCircle = (layer: string, cx: number, cy: number, r: number) => {
    push(0, "CIRCLE", 8, layer, 10, cx.toFixed(2), 20, fy(cy), 40, r.toFixed(2));
  };
  const addText = (layer: string, x: number, y: number, text: string, height = 8) => {
    const clean = text.replace(/[^\x20-\x7E]/g, " ");
    push(0, "TEXT", 8, layer, 10, x.toFixed(2), 20, fy(y), 40, height.toFixed(1), 1, clean);
  };

  // Title & Preliminary Notice
  addText("SLD_TEXT", 30, 32, `PRELIMINARY SINGLE LINE DIAGRAM (SLD) - ${projectName.toUpperCase()}`, 14);
  addText(
    "SLD_TEXT",
    30,
    50,
    `DC: ${solution.dcNameplateKwp} kWp (${solution.totalModules}x ${solution.moduleSpec.powerWp}Wp) | AC: ${solution.acNameplateKw} kW (${solution.inverterSummaryLabel.replace(/×/g, "x")}) | MPPT: ${solution.totalMpptCount} / Inputs: ${solution.totalDcInputsCount} | DC/AC: ${solution.dcAcRatio}`,
    8.5
  );

  // Up to 4 grouped rows for clarity in DXF
  const groups = solution.stringGroups.slice(0, 4);
  const extraCount = Math.max(0, solution.stringGroups.length - 4);
  const startY = 110;
  const rowGap = 95;
  const busYTop = startY + 25;
  const busYBot = startY + (Math.max(1, groups.length) - 1) * rowGap + 25;
  const busMidY = (busYTop + busYBot) / 2;

  groups.forEach((g, idx) => {
    const y = startY + idx * rowGap;
    // PV Array Box
    addRect("SLD_STRINGS", 40, y, 165, 58);
    addText("SLD_TEXT", 48, y + 18, `PV ARRAY ${g.inverterLabel}`, 8);
    addText("SLD_TEXT", 48, y + 34, `${g.stringCount} Str x ${g.modulesPerString} Mod (${g.totalModules} pcs)`, 7.5);
    addText("SLD_TEXT", 48, y + 49, `${g.dcKwp} kWp | ${solution.stringCable.label}`, 7);

    // Wire -> DC Protection
    addLine("SLD_WIRING", 205, y + 29, 255, y + 29);

    // DC Protection (Fuse + SPD + Disconnect)
    addRect("SLD_DC_PROT", 255, y + 5, 95, 48);
    addText("SLD_TEXT", 262, y + 22, "DCDB / MPPT", 7.5);
    addText("SLD_TEXT", 262, y + 36, "Fuse + SPD DC", 7);
    addText("SLD_TEXT", 262, y + 48, `Voc: ${solution.stringVocColdV}V`, 6.5);

    // Wire -> Inverter
    addLine("SLD_WIRING", 350, y + 29, 405, y + 29);

    // Inverter Box
    addRect("SLD_INVERTER", 405, y, 130, 58);
    addLine("SLD_INVERTER", 405, y + 58, 535, y); // Classic DC/AC diagonal
    addText("SLD_TEXT", 412, y + 18, `${g.inverterLabel}: ${solution.inverter.ratedPowerKw} kW`, 7.5);
    addText("SLD_TEXT", 412, y + 34, solution.inverter.model.slice(0, 20), 6.5);
    addText("SLD_TEXT", 412, y + 49, solution.inverter.acVoltage, 6.5);

    // Wire -> AC Busbar
    addLine("SLD_WIRING", 535, y + 29, 600, y + 29);
  });

  if (extraCount > 0) {
    addText("SLD_TEXT", 40, busYBot + 48, `+ ${extraCount} additional inverter branches (typical configuration)`, 8);
  }

  // AC Busbar Vertical Line
  addLine("SLD_AC_DIST", 600, busYTop, 600, busYBot);
  addLine("SLD_WIRING", 600, busMidY, 640, busMidY);

  // ACDB / Interconnect
  addRect("SLD_AC_DIST", 640, busMidY - 30, 105, 60);
  addText("SLD_TEXT", 647, busMidY - 10, "ACDB / PANEL AC", 7.5);
  addText("SLD_TEXT", 647, busMidY + 6, `${solution.inverterCount + solution.secondaryInverterCount}-Circuit MCCB`, 7);
  addText("SLD_TEXT", 647, busMidY + 20, "SPD AC + Grounding", 6.5);

  // Wire -> MDP
  addLine("SLD_WIRING", 745, busMidY, 795, busMidY);

  // MDP / LVMDP
  addRect("SLD_AC_DIST", 795, busMidY - 28, 95, 56);
  addText("SLD_TEXT", 803, busMidY - 8, "MDP / LVMDP", 7.5);
  addText("SLD_TEXT", 803, busMidY + 8, "Existing Panel", 7);
  addText("SLD_TEXT", 803, busMidY + 20, solution.acCable.label.slice(0, 16), 6.5);

  // Wire -> kWh Meter -> Grid
  addLine("SLD_WIRING", 890, busMidY, 935, busMidY);
  addCircle("SLD_GRID", 955, busMidY, 20);
  addText("SLD_TEXT", 943, busMidY + 3, "kWh", 7.5);
  addText("SLD_TEXT", 932, busMidY + 34, "PLN Meter", 7);

  addLine("SLD_WIRING", 975, busMidY, 1015, busMidY);
  addRect("SLD_GRID", 1015, busMidY - 22, 65, 44);
  addText("SLD_TEXT", 1026, busMidY + 3, "GRID PLN", 7.5);

  // Bottom Summary Tables
  const tblY = 515;
  addRect("SLD_TEXT", 40, tblY, 310, 82);
  addText("SLD_TEXT", 48, tblY + 16, "MODULE SPECIFICATIONS", 8);
  addText("SLD_TEXT", 48, tblY + 32, `${solution.totalModules}x ${solution.moduleSpec.manufacturer} ${solution.moduleSpec.model}`, 7);
  addText("SLD_TEXT", 48, tblY + 48, `STC: ${solution.moduleSpec.powerWp}Wp | Vmp: ${solution.moduleSpec.vmp}V | Voc: ${solution.moduleSpec.voc}V`, 7);
  addText("SLD_TEXT", 48, tblY + 64, `Imp: ${solution.moduleSpec.imp}A | Isc: ${solution.moduleSpec.isc}A | Eff: ${solution.moduleSpec.efficiencyPct !== undefined ? `${solution.moduleSpec.efficiencyPct}%` : "—"}`, 7);

  addRect("SLD_TEXT", 365, tblY, 320, 82);
  addText("SLD_TEXT", 373, tblY + 16, "INVERTER SPECIFICATIONS", 8);
  addText("SLD_TEXT", 373, tblY + 32, solution.inverterSummaryLabel.replace(/×/g, "x"), 7);
  addText("SLD_TEXT", 373, tblY + 48, `Total AC: ${solution.acNameplateKw} kW | Grid: ${solution.inverter.acVoltage}`, 7);
  addText("SLD_TEXT", 373, tblY + 64, `Max DC: ${Math.min(solution.inverter.maxDcVoltageV, solution.secondaryInverter?.maxDcVoltageV ?? solution.inverter.maxDcVoltageV)}V | MPPT: ${solution.totalMpptCount} / Inputs: ${solution.totalDcInputsCount}`, 7);

  addRect("SLD_TEXT", 700, tblY, 380, 82);
  addText("SLD_TEXT", 708, tblY + 16, "WIRE SCHEDULE (PRELIMINARY IEC)", 8);
  solution.wireSchedule.forEach((w, i) => {
    addText(
      "SLD_TEXT",
      708,
      tblY + 34 + i * 18,
      `${w.tier}: ${w.runs}x ${w.wireLabel} | ${w.voltageDropPct === null ? "-" : `${w.totalLengthM}m`} | Vd ${w.voltageDropPct ?? "-"}%`,
      7
    );
  });

  addText(
    "SLD_TEXT",
    40,
    612,
    "NOTE: PRELIMINARY SLD GENERATED BY SONUS STUDIO. COMPLETE PROTECTION RATINGS, GROUNDING & IUJPTL SIGN-OFF IN AUTOCAD FOR DED/PLN/SLO.",
    6.5
  );

  push(0, "ENDSEC", 0, "EOF");
  return lines.join("\r\n");
}

export function downloadPreliminarySldDxf(solution: ElectricalSolution, projectName: string) {
  const content = buildPreliminarySldDxf(solution, projectName);
  const blob = new Blob([content], { type: "application/dxf" });
  const url = URL.createObjectURL(blob);
  const safeName = (projectName || "Proyek-PLTS").replace(/[\\/:*?"<>|\s]+/g, "-");
  const a = document.createElement("a");
  a.href = url;
  a.download = `SonusStudio_Preliminary-SLD_${safeName}_${solution.dcNameplateKwp}kWp.dxf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// INTERACTIVE SVG PRELIMINARY SLD VIEWER
// ============================================================================
export const PreliminarySLD: React.FC<PreliminarySLDProps> = ({ solution, projectName }) => {
  const visibleGroups = solution.stringGroups.slice(0, 4);
  const extraCount = Math.max(0, solution.stringGroups.length - 4);
  const rowCount = Math.max(1, visibleGroups.length);
  const rowH = 112;
  const topPad = 48;
  const svgH = Math.max(360, topPad + rowCount * rowH + (extraCount > 0 ? 34 : 18));
  const busTopY = topPad + 42;
  const busBotY = topPad + (rowCount - 1) * rowH + 42;
  const busMidY = (busTopY + busBotY) / 2;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        minHeight: 480,
        background: "#f8fafc",
        color: "#0f172a",
        display: "flex",
        flexDirection: "column",
        overflow: "auto",
        padding: "14px 18px",
        boxSizing: "border-box",
      }}
    >
      {/* Top SLD Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "2px solid #0f172a",
          paddingBottom: 8,
          marginBottom: 10,
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: 0.4, color: "#0f172a" }}>
            PRELIMINARY SINGLE LINE DIAGRAM (SLD) — {projectName || "Proyek PLTS"}
          </div>
          <div style={{ fontSize: 10.5, color: "#475569", fontWeight: 600 }}>
            DC {solution.dcNameplateKwp} kWp ({solution.totalModules} modul) · AC {solution.acNameplateKw} kW ({solution.inverterSummaryLabel}) · {solution.totalMpptCount} MPPT / {solution.totalDcInputsCount} Input · Rasio DC/AC {solution.dcAcRatio}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              padding: "3px 8px",
              borderRadius: 4,
              background: "#fef3c7",
              border: "1px solid #d97706",
              color: "#78350f",
            }}
          >
            PRELIMINARY · FINISH DED IN AUTOCAD
          </span>
          <button
            type="button"
            onClick={() => downloadPreliminarySldDxf(solution, projectName)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#14532d",
              color: "#ffffff",
              border: "none",
              borderRadius: 5,
              padding: "6px 11px",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Download size={13} />
            Export SLD (.DXF)
          </button>
        </div>
      </div>

      {/* Main Schematic SVG */}
      <div
        style={{
          position: "relative",
          background: "#ffffff",
          border: "1.5px solid #cbd5e1",
          borderRadius: 6,
          padding: 8,
          marginBottom: 12,
        }}
      >
        <svg
          viewBox={`0 0 1120 ${svgH}`}
          style={{ width: "100%", height: "auto", display: "block" }}
          role="img"
          aria-label={`Preliminary Single Line Diagram untuk ${projectName}`}
        >
          {/* Subtle Watermark */}
          <text
            x="930"
            y="42"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="30"
            fontWeight="900"
            letterSpacing="4"
          >
            PRELIMINARY
          </text>

          {/* Inverter Branches */}
          {visibleGroups.map((g, idx) => {
            const y = topPad + idx * rowH;
            const cy = y + 42;
            const branchInv =
              solution.secondaryInverter && idx >= solution.inverterCount
                ? solution.secondaryInverter
                : solution.inverter;
            return (
              <g key={g.inverterIndex}>
                {/* PV String Array Dashed Box */}
                <rect
                  x="22"
                  y={y}
                  width="210"
                  height="84"
                  rx="4"
                  fill="#f8fafc"
                  stroke="#334155"
                  strokeWidth="1.5"
                  strokeDasharray="5 3"
                />
                {/* Mini Module Symbols */}
                <rect x="34" y={y + 12} width="26" height="16" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.2" />
                <text x="47" y={y + 23} textAnchor="middle" fontSize="8" fontWeight="700" fill="#1e3a8a">1</text>
                <line x1="60" y1={y + 20} x2="72" y2={y + 20} stroke="#334155" strokeWidth="1.2" />
                <rect x="72" y={y + 12} width="26" height="16" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.2" />
                <text x="85" y={y + 23} textAnchor="middle" fontSize="8" fontWeight="700" fill="#1e3a8a">2</text>
                <text x="111" y={y + 23} textAnchor="middle" fontSize="9" fontWeight="700" fill="#475569">…</text>
                <rect x="124" y={y + 12} width="30" height="16" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="1.2" />
                <text x="139" y={y + 23} textAnchor="middle" fontSize="8" fontWeight="700" fill="#1e3a8a">
                  {g.modulesPerString}
                </text>

                <text x="34" y={y + 45} fontSize="10" fontWeight="800" fill="#0f172a">
                  {g.stringCount} String × {g.modulesPerString} Modul ({g.totalModules} pcs)
                </text>
                <text x="34" y={y + 59} fontSize="9" fontWeight="600" fill="#065f46">
                  {g.dcKwp} kWp · {solution.moduleSpec.manufacturer} {solution.moduleSpec.powerWp}Wp
                </text>
                <text x="34" y={y + 73} fontSize="8.5" fill="#475569">
                  {solution.stringCable.label} (Vd {solution.dcVoltageDropPct}%)
                </text>

                {/* DC Wire -> DC Protection */}
                <line x1="232" y1={cy} x2="278" y2={cy} stroke="#0f172a" strokeWidth="1.8" />
                <text x="255" y={cy - 6} textAnchor="middle" fontSize="8" fontWeight="700" fill="#b91c1c">DC</text>

                {/* DCDB / Fuse + SPD + Disconnect */}
                <rect x="278" y={y + 12} width="108" height="60" rx="3" fill="#fffbeb" stroke="#b45309" strokeWidth="1.5" />
                <text x="332" y={y + 29} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#78350f">
                  {g.useCombiner ? "DC COMBINER" : "DCDB / MPPT"}
                </text>
                <text x="332" y={y + 44} textAnchor="middle" fontSize="8.5" fill="#78350f">
                  DC Fuse + SPD DC
                </text>
                <text x="332" y={y + 58} textAnchor="middle" fontSize="8" fontWeight="700" fill="#92400e">
                  Voc {solution.stringVocColdV}V · {solution.totalMpptCount} MPPT
                </text>

                {/* Wire -> Inverter */}
                <line x1="386" y1={cy} x2="436" y2={cy} stroke="#0f172a" strokeWidth="1.8" />

                {/* Inverter Symbol Box */}
                <rect x="436" y={y + 8} width="144" height="68" rx="4" fill="#f0fdf4" stroke="#15803d" strokeWidth="1.8" />
                <line x1="436" y1={y + 76} x2="580" y2={y + 8} stroke="#bbf7d0" strokeWidth="1.5" />
                <text x="446" y={y + 22} fontSize="9" fontWeight="800" fill="#15803d">DC=</text>
                <text x="556" y={y + 70} fontSize="9" fontWeight="800" fill="#15803d">AC~</text>
                <text x="508" y={y + 36} textAnchor="middle" fontSize="10" fontWeight="900" fill="#052e16">
                  {g.inverterLabel} ({branchInv.ratedPowerKw} kW)
                </text>
                <text x="508" y={y + 50} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#166534">
                  {branchInv.model.slice(0, 22)}
                </text>
                <text x="508" y={y + 63} textAnchor="middle" fontSize="7.8" fill="#475569">
                  Anti-Islanding · {branchInv.acVoltage}
                </text>

                {/* AC Feeder Line to AC Busbar */}
                <line x1="580" y1={cy} x2="646" y2={cy} stroke="#0f172a" strokeWidth="2" />
              </g>
            );
          })}

          {extraCount > 0 && (
            <text x="24" y={busBotY + 56} fontSize="10" fontWeight="700" fill="#475569">
              + {extraCount} unit inverter lainnya dengan konfigurasi tipikal identik (total {solution.inverterCount} unit).
            </text>
          )}

          {/* AC Busbar Collector */}
          <line x1="646" y1={busTopY} x2="646" y2={busBotY} stroke="#0f172a" strokeWidth="3.2" />
          <line x1="646" y1={busMidY} x2="684" y2={busMidY} stroke="#0f172a" strokeWidth="2.2" />

          {/* ACDB / Interconnect Panel */}
          <rect x="684" y={busMidY - 38} width="114" height="76" rx="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.8" />
          <text x="741" y={busMidY - 16} textAnchor="middle" fontSize="10" fontWeight="900" fill="#0f172a">
            ACDB / PANEL AC
          </text>
          <text x="741" y={busMidY - 1} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#334155">
            {solution.inverterCount + solution.secondaryInverterCount}-Circuit MCCB
          </text>
          <text x="741" y={busMidY + 13} textAnchor="middle" fontSize="8" fill="#475569">
            SPD AC + RCD
          </text>
          <text x="741" y={busMidY + 27} textAnchor="middle" fontSize="7.8" fontWeight="700" fill="#065f46">
            PE / Grounding &lt;5Ω
          </text>

          {/* AC Disconnect Symbol */}
          <line x1="798" y1={busMidY} x2="826" y2={busMidY} stroke="#0f172a" strokeWidth="2" />
          <circle cx="826" cy={busMidY} r="3" fill="#0f172a" />
          <line x1="826" y1={busMidY} x2="854" y2={busMidY - 14} stroke="#0f172a" strokeWidth="2" />
          <circle cx="856" cy={busMidY} r="3" fill="#0f172a" />
          <text x="841" y={busMidY + 18} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">
            AC Disc
          </text>
          <line x1="856" y1={busMidY} x2="884" y2={busMidY} stroke="#0f172a" strokeWidth="2" />

          {/* MDP / Service Panel */}
          <rect x="884" y={busMidY - 32} width="84" height="64" rx="4" fill="#f1f5f9" stroke="#0f172a" strokeWidth="1.8" />
          <text x="926" y={busMidY - 8} textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#0f172a">
            MDP / PHBU
          </text>
          <text x="926" y={busMidY + 8} textAnchor="middle" fontSize="8" fill="#334155">
            Existing Load
          </text>
          <text x="926" y={busMidY + 21} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#0369a1">
            {solution.acCable.sizeMm2}mm² ({solution.acVoltageDropPct ?? "-"}%)
          </text>

          {/* kWh Meter PLN */}
          <line x1="968" y1={busMidY} x2="998" y2={busMidY} stroke="#0f172a" strokeWidth="2" />
          <circle cx="1018" cy={busMidY} r="20" fill="#ffffff" stroke="#0f172a" strokeWidth="1.8" />
          <text x="1018" y={busMidY + 3} textAnchor="middle" fontSize="9" fontWeight="900" fill="#0f172a">
            kWh
          </text>
          <text x="1018" y={busMidY + 32} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">
            Meter PLN
          </text>

          {/* Grid PLN */}
          <line x1="1038" y1={busMidY} x2="1062" y2={busMidY} stroke="#0f172a" strokeWidth="2" />
          <rect x="1062" y={busMidY - 24} width="46" height="48" rx="4" fill="#0f172a" />
          <text x="1085" y={busMidY - 2} textAnchor="middle" fontSize="9" fontWeight="900" fill="#b8f36b">
            GRID
          </text>
          <text x="1085" y={busMidY + 11} textAnchor="middle" fontSize="8" fontWeight="700" fill="#ffffff">
            PLN
          </text>
        </svg>
      </div>

      {/* 3 Bottom Specification Tables (IEC units) */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.35fr", gap: 10, fontSize: 10 }}>
        {/* Module Specs */}
        <table style={{ width: "100%", borderCollapse: "collapse", background: "#ffffff", border: "1px solid #94a3b8" }}>
          <thead>
            <tr style={{ background: "#e2e8f0" }}>
              <th colSpan={2} style={{ padding: "5px 8px", textAlign: "left", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>
                Module Specifications
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={2} style={{ padding: "4px 8px", fontWeight: 700, borderBottom: "1px solid #e2e8f0", color: "#065f46" }}>
                {solution.totalModules}× {solution.moduleSpec.manufacturer} {solution.moduleSpec.model}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px", borderBottom: "1px solid #e2e8f0" }}>STC Rating</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700, borderBottom: "1px solid #e2e8f0" }}>{solution.moduleSpec.powerWp} Wp</td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px", borderBottom: "1px solid #e2e8f0" }}>Vmp / Imp</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700, borderBottom: "1px solid #e2e8f0" }}>{solution.moduleSpec.vmp} V / {solution.moduleSpec.imp} A</td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px" }}>Voc / Isc</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700 }}>{solution.moduleSpec.voc} V / {solution.moduleSpec.isc} A</td>
            </tr>
          </tbody>
        </table>

        {/* Inverter Specs */}
        <table style={{ width: "100%", borderCollapse: "collapse", background: "#ffffff", border: "1px solid #94a3b8" }}>
          <thead>
            <tr style={{ background: "#e2e8f0" }}>
              <th colSpan={2} style={{ padding: "5px 8px", textAlign: "left", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>
                Inverter Specifications
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={2} style={{ padding: "4px 8px", fontWeight: 700, borderBottom: "1px solid #e2e8f0", color: "#065f46" }}>
                {solution.inverterSummaryLabel}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px", borderBottom: "1px solid #e2e8f0" }}>Total AC / Grid</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700, borderBottom: "1px solid #e2e8f0" }}>{solution.acNameplateKw} kW · {solution.inverter.acVoltage}</td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px", borderBottom: "1px solid #e2e8f0" }}>Max DC / MPPT</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700, borderBottom: "1px solid #e2e8f0" }}>{Math.min(solution.inverter.maxDcVoltageV, solution.secondaryInverter?.maxDcVoltageV ?? solution.inverter.maxDcVoltageV)} V ({solution.inverter.mpptVoltageRangeV[0]}–{solution.inverter.mpptVoltageRangeV[1]} V)</td>
            </tr>
            <tr>
              <td style={{ padding: "3px 8px" }}>MPPT / DC Inputs</td>
              <td style={{ padding: "3px 8px", textAlign: "right", fontWeight: 700 }}>{solution.totalMpptCount} MPPT / {solution.totalDcInputsCount} Input</td>
            </tr>
          </tbody>
        </table>

        {/* Wire Schedule */}
        <table style={{ width: "100%", borderCollapse: "collapse", background: "#ffffff", border: "1px solid #94a3b8", fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr style={{ background: "#e2e8f0" }}>
              <th style={{ padding: "5px 6px", textAlign: "left", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>Tier</th>
              <th style={{ padding: "5px 6px", textAlign: "left", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>Conductor (IEC)</th>
              <th style={{ padding: "5px 6px", textAlign: "right", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>Length</th>
              <th style={{ padding: "5px 6px", textAlign: "right", fontWeight: 800, borderBottom: "1px solid #94a3b8" }}>Vd %</th>
            </tr>
          </thead>
          <tbody>
            {solution.wireSchedule.map((row) => (
              <tr key={row.tier} style={{ borderBottom: "1px solid #e2e8f0" }}>
                <td style={{ padding: "4px 6px", fontWeight: 700 }}>{row.tier}</td>
                <td style={{ padding: "4px 6px" }}>{row.runs}× {row.wireLabel}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 700 }}>{row.voltageDropPct === null ? "-" : `${row.totalLengthM} m`}</td>
                <td
                  style={{
                    padding: "4px 6px",
                    textAlign: "right",
                    fontWeight: 800,
                    color: row.status === "pass" ? "#065f46" : row.status === "warn" ? "#b45309" : "#b91c1c",
                  }}
                >
                  {row.voltageDropPct === null ? "-" : `${row.voltageDropPct}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
