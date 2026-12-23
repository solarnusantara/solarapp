// ElectricalWiringPanel.tsx — HelioScope-inspired Electrical Wiring & Auto-Stringing Sidebar
import React from "react";
import { AlertTriangle, CheckCircle2, Cpu, RotateCcw, Share2, XCircle, Zap } from "lucide-react";
import { AUTHENTIC_INVERTERS, inverterDesignGaps, isDesignableInverter, useCatalogVersion } from "../pvDatabase";
import {
  IEC_AC_CABLES,
  IEC_DC_CABLES,
  type ElectricalDesignConfig,
  type ElectricalSolution,
} from "../electricalEngine";

interface ElectricalWiringPanelProps {
  config: ElectricalDesignConfig;
  solution: ElectricalSolution;
  onChange: (patch: Partial<ElectricalDesignConfig>) => void;
  onAutoRecommend: () => void;
  onResetPins: () => void;
}

export const ElectricalWiringPanel: React.FC<ElectricalWiringPanelProps> = ({
  config,
  solution,
  onChange,
  onAutoRecommend,
  onResetPins,
}) => {
  useCatalogVersion();
  // Only inverters whose datasheet has every value the auto design needs; the rest are listed in a note.
  const usable = AUTHENTIC_INVERTERS.filter(isDesignableInverter);
  const excluded = AUTHENTIC_INVERTERS.filter((i) => !isDesignableInverter(i));
  const onePhInverters = usable.filter((i) => i.acVoltage.includes("1-Ph"));
  const small3PhInverters = usable.filter((i) => !i.acVoltage.includes("1-Ph") && i.ratedPowerKw < 100);
  const large3PhInverters = usable.filter((i) => !i.acVoltage.includes("1-Ph") && i.ratedPowerKw >= 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 11, fontSize: 11.5 }}>
      {/* DC / AC Nameplate Summary */}
      <div style={{ background: "#0c150f", border: "1px solid #1f3325", borderRadius: 8, padding: "9px 10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#b8f36b", letterSpacing: 0.4, display: "flex", alignItems: "center", gap: 5 }}>
            <Zap size={12} /> WIRING ZONE
          </span>
          <button
            type="button"
            onClick={onAutoRecommend}
            style={{
              background: "#16301f",
              border: "1px solid #2c5c3b",
              color: "#b8f36b",
              borderRadius: 5,
              padding: "3px 7px",
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Pilih inverter & jumlah unit otomatis berdasarkan DC/AC Ratio ~1.15"
          >
            Auto-Sizing
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 10.5 }}>
          <div>
            <div style={{ color: "#8aa092", fontSize: 9.5 }}>DC Nameplate</div>
            <strong style={{ color: "#edf5ef", fontSize: 12.5 }}>{solution.dcNameplateKwp} kWp</strong>
          </div>
          <div>
            <div style={{ color: "#8aa092", fontSize: 9.5 }}>AC Nameplate</div>
            <strong style={{ color: "#edf5ef", fontSize: 12.5 }}>{solution.acNameplateKw} kW</strong>
          </div>
        </div>
        <div style={{ marginTop: 6, paddingTop: 5, borderTop: "1px solid #1a2c20", display: "flex", justifyContent: "space-between", fontSize: 10.5 }}>
          <span style={{ color: "#8aa092" }}>Rasio DC/AC</span>
          <strong
            style={{
              color:
                solution.dcAcRatio >= 0.95 && solution.dcAcRatio <= 1.35
                  ? "#b8f36b"
                  : "#fbbf24",
            }}
          >
            {solution.dcAcRatio.toFixed(2)}
          </strong>
        </div>
      </div>

      {/* Inverter Selection + Count */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <label style={{ fontSize: 10, fontWeight: 700, color: "#9eb3a5", display: "flex", alignItems: "center", gap: 4 }}>
          <Cpu size={11} /> Inverter &amp; Jumlah Unit
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 56px", gap: 6 }}>
          <select
            value={solution.inverter.id}
            onChange={(e) => onChange({ inverterId: e.target.value, inverterPins: [] })}
            style={{
              width: "100%",
              background: "#080d09",
              border: "1px solid #1f3325",
              borderRadius: 6,
              padding: "6px 7px",
              color: "#edf5ef",
              fontSize: 10.5,
            }}
          >
            <optgroup label="1-Fasa Residensial / Kecil (3–8 kW)">
              {onePhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW{inv.type?.includes("Hybrid") ? " Hybrid" : ""})
                </option>
              ))}
            </optgroup>
            <optgroup label="3-Fasa Komersial (10–80 kW)">
              {small3PhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW{inv.type?.includes("Hybrid") ? " Hybrid" : ""})
                </option>
              ))}
            </optgroup>
            <optgroup label="3-Fasa C&I Besar (100–150 kW)">
              {large3PhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW)
                </option>
              ))}
            </optgroup>
          </select>
          <input
            type="number"
            min={1}
            max={24}
            value={config.inverterCount}
            onChange={(e) =>
              onChange({
                inverterCount: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                inverterPins: [],
              })
            }
            title="Jumlah unit inverter"
            style={{
              width: "100%",
              background: "#080d09",
              border: "1px solid #1f3325",
              borderRadius: 6,
              padding: "6px 6px",
              color: "#edf5ef",
              fontSize: 11,
              textAlign: "center",
              fontWeight: 700,
            }}
          />
        </div>
        {excluded.length > 0 && (
          <div style={{ fontSize: 9.5, color: "#f59e0b" }}>
            {excluded.length} inverter helio tidak ditawarkan (data datasheet tidak lengkap untuk desain otomatis):{" "}
            {excluded.slice(0, 3).map((i) => `${i.model} — ${inverterDesignGaps(i).join(", ")} tidak ada`).join("; ")}
            {excluded.length > 3 ? "; …" : ""}. Cek manual.
          </div>
        )}
        <div style={{ fontSize: 9.5, color: "#7f9687" }}>
          {solution.inverter.acVoltage} · Max DC {solution.inverter.maxDcVoltageV}V · MPPT {solution.inverter.mpptVoltageRangeV[0]}–{solution.inverter.mpptVoltageRangeV[1]}V ({solution.inverter.mpptCount} MPPT)
        </div>
      </div>

      {/* Optional Secondary Inverter (Combination) */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <label style={{ fontSize: 10, fontWeight: 700, color: "#9eb3a5", display: "flex", alignItems: "center", gap: 4 }}>
          <Cpu size={11} /> Inverter Tambahan (Opsional / Kombinasi)
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 56px", gap: 6 }}>
          <select
            value={config.secondaryInverterId ?? ""}
            onChange={(e) => {
              const id = e.target.value;
              onChange({
                secondaryInverterId: id || null,
                secondaryInverterCount: id ? Math.max(1, config.secondaryInverterCount || 1) : 0,
                inverterPins: [],
              });
            }}
            style={{
              width: "100%",
              background: "#080d09",
              border: "1px solid #1f3325",
              borderRadius: 6,
              padding: "6px 7px",
              color: "#edf5ef",
              fontSize: 10.5,
            }}
          >
            <option value="">— Tidak ada (1 tipe inverter) —</option>
            <optgroup label="1-Fasa Residensial / Kecil (3–8 kW)">
              {onePhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW{inv.type?.includes("Hybrid") ? " Hybrid" : ""})
                </option>
              ))}
            </optgroup>
            <optgroup label="3-Fasa Komersial (10–80 kW)">
              {small3PhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW{inv.type?.includes("Hybrid") ? " Hybrid" : ""})
                </option>
              ))}
            </optgroup>
            <optgroup label="3-Fasa C&I Besar (100–150 kW)">
              {large3PhInverters.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.manufacturer.split(" ")[0]} {inv.model} ({inv.ratedPowerKw} kW)
                </option>
              ))}
            </optgroup>
          </select>
          <input
            type="number"
            min={1}
            max={20}
            disabled={!config.secondaryInverterId}
            value={config.secondaryInverterId ? config.secondaryInverterCount ?? 1 : 1}
            onChange={(e) =>
              onChange({
                secondaryInverterCount: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                inverterPins: [],
              })
            }
            title="Jumlah unit inverter tambahan"
            style={{
              width: "100%",
              background: "#080d09",
              border: "1px solid #1f3325",
              borderRadius: 6,
              padding: "6px 6px",
              color: "#edf5ef",
              fontSize: 11,
              textAlign: "center",
              fontWeight: 700,
              opacity: config.secondaryInverterId ? 1 : 0.45,
            }}
          />
        </div>
        {config.secondaryInverterId && solution.secondaryInverter ? (
          <div style={{ fontSize: 9.5, color: "#7f9687", lineHeight: 1.35 }}>
            Kombinasi: <strong style={{ color: "#d4e6da" }}>{solution.secondaryInverter.manufacturer} {solution.secondaryInverter.model}</strong>
            {" · "}Total AC <strong style={{ color: "#b8f36b" }}>{solution.acNameplateKw} kW</strong>
            {" · "}<strong style={{ color: "#d4e6da" }}>{solution.totalMpptCount} MPPT</strong> / {solution.totalDcInputsCount} Input
          </div>
        ) : (
          <div style={{ fontSize: 9.5, color: "#7f9687" }}>
            Total AC <strong style={{ color: "#b8f36b" }}>{solution.acNameplateKw} kW</strong> · {solution.totalMpptCount} MPPT / {solution.totalDcInputsCount} Input
          </div>
        )}
      </div>

      {/* Stringing & Temperature Range */}
      <div style={{ background: "#0c150f", border: "1px solid #1f3325", borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: "#d4e6da", display: "flex", alignItems: "center", gap: 4 }}>
            <Share2 size={11} /> Stringing Otomatis
          </span>
          <span style={{ fontSize: 10, fontWeight: 800, color: "#b8f36b" }}>
            Range: {solution.minModulesPerString}–{solution.maxModulesPerString} mod/str
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
          <div>
            <label style={{ fontSize: 9, color: "#8aa092", display: "block" }}>T_min (°C)</label>
            <input
              type="number"
              value={config.tMinC}
              onChange={(e) => onChange({ tMinC: Number(e.target.value) || 15 })}
              style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 5, padding: "4px 6px", color: "#edf5ef", fontSize: 10.5 }}
            />
          </div>
          <div>
            <label style={{ fontSize: 9, color: "#8aa092", display: "block" }}>T_sel (°C)</label>
            <input
              type="number"
              value={config.tMaxCellC}
              onChange={(e) => onChange({ tMaxCellC: Number(e.target.value) || 65 })}
              style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 5, padding: "4px 6px", color: "#edf5ef", fontSize: 10.5 }}
            />
          </div>
          <div>
            <label style={{ fontSize: 9, color: "#8aa092", display: "block" }}>Mod/Str</label>
            <input
              type="number"
              min={1}
              max={40}
              placeholder="Auto"
              value={config.manualModulesPerString ?? ""}
              onChange={(e) => {
                const v = e.target.value.trim();
                onChange({ manualModulesPerString: v === "" ? null : Math.max(1, Number(v)) });
              }}
              style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 5, padding: "4px 6px", color: "#b8f36b", fontSize: 10.5, fontWeight: 700 }}
            />
          </div>
        </div>

        <div style={{ fontSize: 9.5, color: "#9cb0a3", display: "flex", justifyContent: "space-between" }}>
          <span>Aktif: <strong style={{ color: "#edf5ef" }}>{solution.totalStrings} str × {solution.chosenModulesPerString} mod</strong></span>
          <span>Voc: <strong style={{ color: "#edf5ef" }}>{solution.stringVocColdV}V</strong></span>
        </div>
      </div>

      {/* IEC Conductor Sizing */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <label style={{ fontSize: 10, fontWeight: 700, color: "#9eb3a5" }}>Kabel DC String (IEC)</label>
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: solution.dcVoltageDropPct <= 1.5 ? "#b8f36b" : "#fbbf24",
            }}
          >
            Vd {solution.dcVoltageDropPct}%
          </span>
        </div>
        <select
          value={solution.stringCable.id}
          onChange={(e) => onChange({ stringCableId: e.target.value })}
          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 7px", color: "#edf5ef", fontSize: 10.5 }}
        >
          {IEC_DC_CABLES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} (max {c.ampacityA}A)
            </option>
          ))}
        </select>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2 }}>
          <label style={{ fontSize: 10, fontWeight: 700, color: "#9eb3a5" }}>Kabel AC Feeder (IEC)</label>
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: (solution.acVoltageDropPct ?? 99) <= 2.0 ? "#b8f36b" : "#fbbf24",
            }}
          >
            {solution.acVoltageDropPct === null ? "posisi MDP belum diatur" : `Vd ${solution.acVoltageDropPct}%`}
          </span>
        </div>
        <select
          value={solution.acCable.id}
          onChange={(e) => onChange({ acCableId: e.target.value })}
          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 7px", color: "#edf5ef", fontSize: 10.5 }}
        >
          {IEC_AC_CABLES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} (max {c.ampacityA}A)
            </option>
          ))}
        </select>
      </div>

      {/* Validation Gate Checklist */}
      <div style={{ background: "#0c150f", border: "1px solid #1f3325", borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 5 }}>
        <div style={{ fontSize: 10, fontWeight: 800, color: "#d4e6da" }}>Validasi Elektrikal</div>
        {solution.validations.map((v) => (
          <div key={v.id} style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 9.8, lineHeight: 1.3 }}>
            {v.status === "pass" && <CheckCircle2 size={12} style={{ color: "#4ade80", flexShrink: 0, marginTop: 1 }} />}
            {v.status === "warn" && <AlertTriangle size={12} style={{ color: "#fbbf24", flexShrink: 0, marginTop: 1 }} />}
            {v.status === "fail" && <XCircle size={12} style={{ color: "#f87171", flexShrink: 0, marginTop: 1 }} />}
            <div>
              <div style={{ fontWeight: 700, color: v.status === "fail" ? "#fca5a5" : v.status === "warn" ? "#fde68a" : "#e2f0e6" }}>
                {v.label}
              </div>
              <div style={{ color: "#8aa092", fontSize: 9 }}>{v.detail}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Pin Reset (Map/SLD & Export DXF are centralized in top canvas toolbar) */}
      <button
        type="button"
        onClick={onResetPins}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          width: "100%",
          background: "#111c15",
          border: "1px solid #24382b",
          color: "#b8cdc0",
          borderRadius: 6,
          padding: "6px 8px",
          fontSize: 10.5,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <RotateCcw size={12} /> Reset Posisi Pin (Auto K-Means)
      </button>
    </div>
  );
};
