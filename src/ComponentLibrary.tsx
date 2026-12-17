import React, { useEffect, useState, useMemo, useRef } from "react";
import {
  Sun,
  Zap,
  Battery,
  Search,
  Check,
  ShieldCheck,
  Upload,
  FileText,
  CheckCircle2,
  Maximize2,
  Sliders,
  Layers,
  ArrowRight,
  Info,
  ChevronRight,
  AlertCircle,
  Plus,
  Pencil,
  Trash2,
  X
} from "lucide-react";
import * as api from "./api";
import {
  AUTHENTIC_PV_MODULES,
  AUTHENTIC_INVERTERS,
  AUTHENTIC_BATTERIES,
  parsePanFile,
  parseOndFile,
  useCatalogVersion
} from "./pvDatabase";
import type {
  PVModuleSpec,
  InverterSpec,
  BatterySpec
} from "./pvDatabase";

interface ModuleFormState {
  manufacturer: string;
  model: string;
  series: string;
  powerWp: string;
  cellType: PVModuleSpec["cellType"];
  widthMm: string;
  heightMm: string;
  weightKg: string;
  vmp: string;
  imp: string;
  voc: string;
  isc: string;
  efficiencyPct: string;
  tempCoeffPmax: string;
  tempCoeffVoc: string;
  maxSystemVoltage: string;
  sourceRef: string;
}

interface InverterFormState {
  manufacturer: string;
  model: string;
  type: InverterSpec["type"];
  ratedPowerKw: string;
  acVoltage: string;
  maxDcVoltageV: string;
  mpptMinV: string;
  mpptMaxV: string;
  mpptCount: string;
  inputsPerMppt: string;
  maxDcCurrentA: string;
  maxEfficiencyPct: string;
  weightKg: string;
  ipRating: string;
  sourceRef: string;
}

type EditorState =
  | { kind: "module"; mode: "add" | "edit"; original?: PVModuleSpec; form: ModuleFormState }
  | { kind: "inverter"; mode: "add" | "edit"; original?: InverterSpec; form: InverterFormState };

function emptyModuleForm(): ModuleFormState {
  return {
    manufacturer: "",
    model: "",
    series: "",
    powerWp: "",
    cellType: "N-Type TOPCon",
    widthMm: "",
    heightMm: "",
    weightKg: "",
    vmp: "",
    imp: "",
    voc: "",
    isc: "",
    efficiencyPct: "",
    tempCoeffPmax: "-0.29",
    tempCoeffVoc: "-0.25",
    maxSystemVoltage: "1500",
    sourceRef: "",
  };
}

function moduleToForm(m: PVModuleSpec): ModuleFormState {
  return {
    manufacturer: m.manufacturer,
    model: m.model,
    series: m.series,
    powerWp: String(m.powerWp),
    cellType: m.cellType,
    widthMm: String(m.widthMm),
    heightMm: String(m.heightMm),
    weightKg: String(m.weightKg),
    vmp: String(m.vmp),
    imp: String(m.imp),
    voc: String(m.voc),
    isc: String(m.isc),
    efficiencyPct: String(m.efficiencyPct),
    tempCoeffPmax: String(m.tempCoeffPmax),
    tempCoeffVoc: String(m.tempCoeffVoc),
    maxSystemVoltage: String(m.maxSystemVoltage),
    sourceRef: m.sourceRef,
  };
}

function emptyInverterForm(): InverterFormState {
  return {
    manufacturer: "",
    model: "",
    type: "String Inverter",
    ratedPowerKw: "",
    acVoltage: "400 Vac 3-Ph",
    maxDcVoltageV: "1100",
    mpptMinV: "200",
    mpptMaxV: "1000",
    mpptCount: "2",
    inputsPerMppt: "2",
    maxDcCurrentA: "",
    maxEfficiencyPct: "98.6",
    weightKg: "",
    ipRating: "IP66",
    sourceRef: "",
  };
}

function inverterToForm(inv: InverterSpec): InverterFormState {
  return {
    manufacturer: inv.manufacturer,
    model: inv.model,
    type: inv.type,
    ratedPowerKw: String(inv.ratedPowerKw),
    acVoltage: inv.acVoltage,
    maxDcVoltageV: String(inv.maxDcVoltageV),
    mpptMinV: String(inv.mpptVoltageRangeV[0]),
    mpptMaxV: String(inv.mpptVoltageRangeV[1]),
    mpptCount: String(inv.mpptCount),
    inputsPerMppt: String(inv.inputsPerMppt),
    maxDcCurrentA: String(inv.maxDcCurrentA),
    maxEfficiencyPct: String(inv.maxEfficiencyPct),
    weightKg: String(inv.weightKg),
    ipRating: inv.ipRating,
    sourceRef: inv.sourceRef,
  };
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

const modalInputStyle: React.CSSProperties = {
  width: "100%",
  background: "#080d09",
  border: "1px solid #223628",
  borderRadius: 6,
  padding: "7px 9px",
  color: "#edf5ef",
  fontSize: 12,
  boxSizing: "border-box",
};

const modalLabelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 10,
  color: "#8aa092",
  marginBottom: 4,
  fontWeight: 600,
};

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={modalLabelStyle}>{label}</label>
      {children}
    </div>
  );
}

interface Props {
  lang?: "id" | "en";
  activeProject?: any;
  onApplyModuleToLayout?: (module: PVModuleSpec) => void;
  onNavigateToLayout?: () => void;
  canEditCatalog?: boolean;
}

export default function ComponentLibrary({
  lang = "id",
  activeProject,
  onApplyModuleToLayout,
  onNavigateToLayout,
  canEditCatalog = true
}: Props) {
  const isId = lang === "id";
  const catalogVersion = useCatalogVersion();
  const [activeTab, setActiveTab] = useState<"modules" | "inverters" | "batteries">("modules");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("all");
  const [selectedModule, setSelectedModule] = useState<PVModuleSpec | null>(AUTHENTIC_PV_MODULES[0] ?? null);
  const [selectedInverter, setSelectedInverter] = useState<InverterSpec | null>(AUTHENTIC_INVERTERS[0] ?? null);
  const [selectedBattery, setSelectedBattery] = useState<BatterySpec | null>(AUTHENTIC_BATTERIES[0] ?? null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.fetchCatalog().catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedModule((prev) => {
      const next = prev ? AUTHENTIC_PV_MODULES.find((m) => m.id === prev.id) : undefined;
      return next ?? AUTHENTIC_PV_MODULES[0] ?? null;
    });
    setSelectedInverter((prev) => {
      const next = prev ? AUTHENTIC_INVERTERS.find((i) => i.id === prev.id) : undefined;
      return next ?? AUTHENTIC_INVERTERS[0] ?? null;
    });
  }, [catalogVersion]);

  // Live catalog stores hydrated from PostgreSQL
  const allModules = useMemo(() => [...AUTHENTIC_PV_MODULES], [catalogVersion]);
  const allInverters = useMemo(() => [...AUTHENTIC_INVERTERS], [catalogVersion]);
  const allBatteries = AUTHENTIC_BATTERIES;

  // Filter lists
  const filteredModules = useMemo(() => {
    return allModules.filter(m => {
      const matchSearch =
        m.manufacturer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.model.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.series.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.powerWp.toString().includes(searchQuery);
      const matchBrand = selectedBrand === "all" || m.manufacturer === selectedBrand;
      return matchSearch && matchBrand;
    });
  }, [allModules, searchQuery, selectedBrand]);

  const filteredInverters = useMemo(() => {
    return allInverters.filter(inv => {
      const matchSearch =
        inv.manufacturer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inv.model.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inv.ratedPowerKw.toString().includes(searchQuery);
      const matchBrand = selectedBrand === "all" || inv.manufacturer === selectedBrand;
      return matchSearch && matchBrand;
    });
  }, [allInverters, searchQuery, selectedBrand]);

  const filteredBatteries = useMemo(() => {
    return allBatteries.filter(bat => {
      return (
        bat.manufacturer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        bat.model.toLowerCase().includes(searchQuery.toLowerCase()) ||
        bat.ratedCapacityKwh.toString().includes(searchQuery)
      );
    });
  }, [allBatteries, searchQuery]);

  // Unique brands
  const moduleBrands = useMemo(() => Array.from(new Set(allModules.map(m => m.manufacturer))), [allModules]);
  const inverterBrands = useMemo(() => Array.from(new Set(allInverters.map(i => i.manufacturer))), [allInverters]);

  // Handle PAN/OND File Upload -> persist directly to PostgreSQL
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditCatalog) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      if (file.name.toLowerCase().endsWith(".pan")) {
        const parsed = parsePanFile(text);
        if (parsed && parsed.model) {
          const newMod = { ...parsed, sourceRef: `File Unggahan: ${file.name}` } as PVModuleSpec;
          try {
            const saved = await api.saveCatalogPvModule(newMod);
            setSelectedModule(saved);
            setActiveTab("modules");
            setAppliedNotice(
              isId
                ? `✅ Tersimpan ke PostgreSQL — "${saved.model}" langsung aktif di 2D, Electrical & PDF tanpa rebuild!`
                : `✅ Saved to PostgreSQL — "${saved.model}" is live in 2D, Electrical & PDF with no rebuild!`
            );
          } catch (err) {
            setAppliedNotice(
              isId
                ? `❌ Gagal menyimpan modul "${newMod.model}" ke PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
                : `❌ Failed to save module "${newMod.model}" to PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
          setTimeout(() => setAppliedNotice(null), 6000);
        }
      } else if (file.name.toLowerCase().endsWith(".ond")) {
        const parsed = parseOndFile(text);
        if (parsed && parsed.model) {
          const newInv = { ...parsed, sourceRef: `File Unggahan: ${file.name}` } as InverterSpec;
          try {
            const saved = await api.saveCatalogInverter(newInv);
            setSelectedInverter(saved);
            setActiveTab("inverters");
            setAppliedNotice(
              isId
                ? `✅ Tersimpan ke PostgreSQL — "${saved.model}" langsung aktif di 2D, Electrical & PDF tanpa rebuild!`
                : `✅ Saved to PostgreSQL — "${saved.model}" is live in 2D, Electrical & PDF with no rebuild!`
            );
          } catch (err) {
            setAppliedNotice(
              isId
                ? `❌ Gagal menyimpan inverter "${newInv.model}" ke PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
                : `❌ Failed to save inverter "${newInv.model}" to PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
          setTimeout(() => setAppliedNotice(null), 6000);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const openAddModule = () => {
    setFormError(null);
    setEditor({ kind: "module", mode: "add", form: emptyModuleForm() });
  };

  const openEditModule = (mod: PVModuleSpec) => {
    setFormError(null);
    setEditor({ kind: "module", mode: "edit", original: mod, form: moduleToForm(mod) });
  };

  const openAddInverter = () => {
    setFormError(null);
    setEditor({ kind: "inverter", mode: "add", form: emptyInverterForm() });
  };

  const openEditInverter = (inv: InverterSpec) => {
    setFormError(null);
    setEditor({ kind: "inverter", mode: "edit", original: inv, form: inverterToForm(inv) });
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || saving) return;

    if (!editor.form.manufacturer.trim() || !editor.form.model.trim()) {
      setFormError(isId ? "Pabrikan dan Model wajib diisi." : "Manufacturer and Model are required.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editor.kind === "module") {
        const f = editor.form;
        const original = editor.original;
        const mod: PVModuleSpec = {
          ...(original ?? {}),
          id: original?.id ?? `custom-pv-${Date.now()}-${slugify(f.model)}`,
          manufacturer: f.manufacturer.trim(),
          model: f.model.trim(),
          series: f.series.trim() || "Custom PV Module",
          powerWp: Number(f.powerWp) || 0,
          cellType: f.cellType,
          bifacial: original?.bifacial ?? false,
          bifacialityFactor: original?.bifacialityFactor ?? 0,
          widthMm: Number(f.widthMm) || 0,
          heightMm: Number(f.heightMm) || 0,
          depthMm: original?.depthMm ?? 30,
          weightKg: Number(f.weightKg) || 0,
          vmp: Number(f.vmp) || 0,
          imp: Number(f.imp) || 0,
          voc: Number(f.voc) || 0,
          isc: Number(f.isc) || 0,
          efficiencyPct: Number(f.efficiencyPct) || 0,
          tempCoeffPmax: Number(f.tempCoeffPmax) || 0,
          tempCoeffVoc: Number(f.tempCoeffVoc) || 0,
          tempCoeffIsc: original?.tempCoeffIsc ?? 0.045,
          maxSystemVoltage: Number(f.maxSystemVoltage) || 1500,
          maxSeriesFuse: original?.maxSeriesFuse ?? 25,
          sourceRef: f.sourceRef.trim() || "Input Manual (Katalog Komponen)",
        };
        const saved = await api.saveCatalogPvModule(mod);
        setSelectedModule(saved);
        setActiveTab("modules");
      } else {
        const f = editor.form;
        const original = editor.original;
        const rated = Number(f.ratedPowerKw) || 0;
        const mpptCount = Math.max(1, Math.round(Number(f.mpptCount) || 1));
        const inputsPerMppt = Math.max(1, Math.round(Number(f.inputsPerMppt) || 1));
        const maxEff = Number(f.maxEfficiencyPct) || 0;
        const acCurrent =
          original?.maxAcCurrentA ??
          (f.acVoltage.includes("1-Ph") ? (rated * 1000) / 230 : (rated * 1000) / (Math.sqrt(3) * 400));
        const inv: InverterSpec = {
          ...(original ?? {}),
          id: original?.id ?? `custom-inverter-${Date.now()}-${slugify(f.model)}`,
          manufacturer: f.manufacturer.trim(),
          model: f.model.trim(),
          type: f.type,
          ratedPowerKw: rated,
          maxPowerKw: original?.maxPowerKw ?? Number((rated * 1.1).toFixed(1)),
          acVoltage: f.acVoltage,
          maxAcCurrentA: Number(acCurrent.toFixed(1)),
          maxDcVoltageV: Number(f.maxDcVoltageV) || 0,
          mpptVoltageRangeV: [Number(f.mpptMinV) || 0, Number(f.mpptMaxV) || 0],
          nominalDcVoltageV: original?.nominalDcVoltageV ?? 600,
          mpptCount,
          inputsPerMppt,
          totalDcInputs: mpptCount * inputsPerMppt,
          maxDcCurrentA: Number(f.maxDcCurrentA) || 0,
          maxEfficiencyPct: maxEff,
          euroEfficiencyPct: original?.euroEfficiencyPct ?? Number(Math.max(0, maxEff - 0.4).toFixed(1)),
          dimensionsMm: original?.dimensionsMm ?? [500, 500, 200],
          weightKg: Number(f.weightKg) || 0,
          ipRating: f.ipRating.trim() || "IP65",
          sourceRef: f.sourceRef.trim() || "Input Manual (Katalog Komponen)",
        };
        const saved = await api.saveCatalogInverter(inv);
        setSelectedInverter(saved);
        setActiveTab("inverters");
      }
      setEditor(null);
      setAppliedNotice(
        isId
          ? "✅ Tersimpan ke PostgreSQL — langsung aktif di 2D, Electrical & PDF tanpa rebuild!"
          : "✅ Saved to PostgreSQL — live in 2D, Electrical & PDF with no rebuild!"
      );
      setTimeout(() => setAppliedNotice(null), 5000);
    } catch (err) {
      setFormError(
        isId
          ? `Gagal menyimpan ke PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
          : `Failed to save to PostgreSQL: ${err instanceof Error ? err.message : "unknown error"}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModule = async (mod: PVModuleSpec) => {
    if (!window.confirm(isId ? `Hapus modul "${mod.manufacturer} ${mod.model}" dari PostgreSQL?` : `Delete module "${mod.model}" from PostgreSQL?`)) return;
    try {
      await api.deleteCatalogPvModule(mod.id);
      setAppliedNotice(isId ? `🗑️ Modul "${mod.model}" dihapus dari PostgreSQL.` : `🗑️ Module "${mod.model}" deleted from PostgreSQL.`);
    } catch (err) {
      setAppliedNotice(
        isId
          ? `❌ Gagal menghapus modul: ${err instanceof Error ? err.message : "unknown error"}`
          : `❌ Failed to delete module: ${err instanceof Error ? err.message : "unknown error"}`
      );
    }
    setTimeout(() => setAppliedNotice(null), 5000);
  };

  const handleDeleteInverter = async (inv: InverterSpec) => {
    if (!window.confirm(isId ? `Hapus inverter "${inv.manufacturer} ${inv.model}" dari PostgreSQL?` : `Delete inverter "${inv.model}" from PostgreSQL?`)) return;
    try {
      await api.deleteCatalogInverter(inv.id);
      setAppliedNotice(isId ? `🗑️ Inverter "${inv.model}" dihapus dari PostgreSQL.` : `🗑️ Inverter "${inv.model}" deleted from PostgreSQL.`);
    } catch (err) {
      setAppliedNotice(
        isId
          ? `❌ Gagal menghapus inverter: ${err instanceof Error ? err.message : "unknown error"}`
          : `❌ Failed to delete inverter: ${err instanceof Error ? err.message : "unknown error"}`
      );
    }
    setTimeout(() => setAppliedNotice(null), 5000);
  };

  const updateModuleForm = (patch: Partial<ModuleFormState>) => {
    setEditor((prev) =>
      prev && prev.kind === "module" ? { ...prev, form: { ...prev.form, ...patch } } : prev
    );
  };

  const updateInverterForm = (patch: Partial<InverterFormState>) => {
    setEditor((prev) =>
      prev && prev.kind === "inverter" ? { ...prev, form: { ...prev.form, ...patch } } : prev
    );
  };

  const handleApplyModule = (mod: PVModuleSpec) => {
    if (onApplyModuleToLayout) {
      onApplyModuleToLayout(mod);
    }
    // Also save as preferred module for active project
    if (activeProject?.id) {
      try {
        localStorage.setItem(`solar-apps-preferred-module:${activeProject.id}`, JSON.stringify(mod));
      } catch {}
    }
    setAppliedNotice(isId ? `Modul "${mod.manufacturer} ${mod.model} (${mod.powerWp} Wp)" berhasil dipilih untuk proyek ini!` : `Module "${mod.model}" selected for this project!`);
    setTimeout(() => setAppliedNotice(null), 4000);
  };

  return (
    <div className="component-library-page" style={{ padding: "20px 24px", color: "#edf5ef", maxWidth: 1400, margin: "0 auto" }}>
      {/* Hidden File Input for .PAN and .OND */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pan,.ond,.txt"
        style={{ display: "none" }}
        onChange={handleFileUpload}
      />

      {/* Header Banner */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 14 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span className="pv-badge" style={{ background: "#163820", color: "#b8f36b", borderColor: "#285836", display: "flex", alignItems: "center", gap: 4 }}>
              <ShieldCheck size={12} /> Referensi Resmi Terverifikasi
            </span>
            <span className="pv-badge" style={{ background: "#122538", color: "#38bdf8", borderColor: "#1e3c5a" }}>
              IEC 61724 / Standar Industri (.PAN / .OND) Compliant
            </span>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0", letterSpacing: "-0.5px" }}>
            {isId ? "Katalog Spesifikasi Komponen PLTS" : "PV System Component Specifications"}
          </h1>
          <p style={{ margin: 0, color: "#8aa092", fontSize: 13 }}>
            {isId
              ? "Database parameter teknis resmi untuk Modul Surya (PV), Inverter String/Sentral, dan BESS dari file manufaktur terakreditasi (.PAN / .OND) dan sertifikasi TÜV SÜD."
              : "Official technical parameters for PV modules, inverters, and BESS sourced from authentic manufacturer files (.PAN/.OND)."}
          </p>
        </div>

        {/* Action Button: Upload .PAN/.OND */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {!canEditCatalog && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11,
                fontWeight: 600,
                color: "#8aa092",
                background: "#101a13",
                border: "1px solid #1d2e23",
                borderRadius: 6,
                padding: "7px 10px",
              }}
            >
              {isId ? "Mode Baca (Hubungi Admin untuk tambah katalog)" : "Read-only (Contact Admin to add catalog items)"}
            </span>
          )}
          {canEditCatalog && activeTab === "modules" && (
            <button
              type="button"
              className="primary-button"
              style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, padding: "8px 14px" }}
              onClick={openAddModule}
            >
              <Plus size={14} />
              {isId ? "Tambah Modul PV" : "Add PV Module"}
            </button>
          )}
          {canEditCatalog && activeTab === "inverters" && (
            <button
              type="button"
              className="primary-button"
              style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, padding: "8px 14px" }}
              onClick={openAddInverter}
            >
              <Plus size={14} />
              {isId ? "Tambah Inverter" : "Add Inverter"}
            </button>
          )}
          {canEditCatalog && (
            <button
              type="button"
              className="secondary-button"
              style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, padding: "8px 14px", background: "#111c14", border: "1px solid #233b2a", color: "#b8f36b" }}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              {isId ? "Unggah File .PAN / .OND" : "Upload .PAN / .OND File"}
            </button>
          )}
          {activeProject && onNavigateToLayout && (
            <button
              type="button"
              className="primary-button"
              style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, padding: "8px 14px" }}
              onClick={onNavigateToLayout}
            >
              {isId ? "Buka Kanvas Layout" : "Go to Layout"}
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Notice Toast */}
      {appliedNotice && (
        <div style={{ background: "#12301c", border: "1px solid #22c55e", borderRadius: 8, padding: "10px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 10, color: "#b8f36b", fontSize: 13, fontWeight: 600 }}>
          <CheckCircle2 size={16} />
          <span>{appliedNotice}</span>
        </div>
      )}

      {/* Tabs Bar: PV Modules, Inverters, BESS */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #1a2c20", paddingBottom: 12, marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 8, background: "#0b130e", padding: 3, borderRadius: 8, border: "1px solid #1a2a1f" }}>
          <button
            type="button"
            onClick={() => { setActiveTab("modules"); setSelectedBrand("all"); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              background: activeTab === "modules" ? "var(--green, #b8f36b)" : "transparent",
              color: activeTab === "modules" ? "#0a130c" : "#8aa092",
              fontWeight: activeTab === "modules" ? 800 : 600,
              border: "none",
              borderRadius: 6,
              padding: "7px 14px",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <Sun size={15} />
            {isId ? "Modul Surya (PV)" : "PV Modules"} ({allModules.length})
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab("inverters"); setSelectedBrand("all"); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              background: activeTab === "inverters" ? "var(--green, #b8f36b)" : "transparent",
              color: activeTab === "inverters" ? "#0a130c" : "#8aa092",
              fontWeight: activeTab === "inverters" ? 800 : 600,
              border: "none",
              borderRadius: 6,
              padding: "7px 14px",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <Zap size={15} />
            {isId ? "Inverter String" : "Inverters"} ({allInverters.length})
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab("batteries"); setSelectedBrand("all"); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              background: activeTab === "batteries" ? "var(--green, #b8f36b)" : "transparent",
              color: activeTab === "batteries" ? "#0a130c" : "#8aa092",
              fontWeight: activeTab === "batteries" ? 800 : 600,
              border: "none",
              borderRadius: 6,
              padding: "7px 14px",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <Battery size={15} />
            {isId ? "Baterai (BESS)" : "Batteries"} ({allBatteries.length})
          </button>
        </div>

        {/* Search & Brand Filter */}
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "#6e8275" }} />
            <input
              type="text"
              placeholder={isId ? "Cari merk, model, daya Wp/kW..." : "Search brand, model, power..."}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                background: "#080d09",
                border: "1px solid #1f3325",
                borderRadius: 6,
                padding: "6px 12px 6px 30px",
                color: "#edf5ef",
                fontSize: 12,
                width: 240,
              }}
            />
          </div>

          {activeTab !== "batteries" && (
            <select
              value={selectedBrand}
              onChange={e => setSelectedBrand(e.target.value)}
              style={{
                background: "#080d09",
                border: "1px solid #1f3325",
                borderRadius: 6,
                padding: "6px 10px",
                color: "#edf5ef",
                fontSize: 12,
              }}
            >
              <option value="all">{isId ? "Semua Pabrikan" : "All Manufacturers"}</option>
              {(activeTab === "modules" ? moduleBrands : inverterBrands).map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Grid: Component List (Left) + Detailed Technical Inspector (Right) */}
      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1.4fr", gap: 20, alignItems: "start" }}>
        
        {/* =====================================================================
            LEFT COLUMN: COMPONENT CARDS LIST
            ===================================================================== */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {activeTab === "modules" && (
            <>
              {filteredModules.map(mod => {
                const isSelected = selectedModule?.id === mod.id;
                const isMasSiluetaStandard = mod.id === "longi-lr8-66hgd-620";
                return (
                  <div
                    key={mod.id}
                    onClick={() => setSelectedModule(mod)}
                    style={{
                      background: isSelected ? "#122417" : "#0d1510",
                      border: isSelected ? "1.5px solid var(--green, #b8f36b)" : "1px solid #1b2d21",
                      borderRadius: 8,
                      padding: "12px 14px",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      position: "relative",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                          {mod.manufacturer}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: "#edf5ef" }}>
                          {mod.model}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: "var(--green, #b8f36b)" }}>
                          {mod.powerWp} <small style={{ fontSize: 11 }}>Wp</small>
                        </div>
                        <span style={{ fontSize: 10, color: "#8aa092" }}>{mod.cellType}</span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 12, fontSize: 11, color: "#8aa092", marginTop: 6, flexWrap: "wrap" }}>
                      <span>📐 {mod.heightMm} × {mod.widthMm} mm</span>
                      <span>⚡ Vmp {mod.vmp}V · Imp {mod.imp}A</span>
                      <span>🛡️ {mod.bifacial ? `Bifacial (${Math.round((mod.bifacialityFactor || 0.8) * 100)}%)` : "Monofacial"}</span>
                      <span>⚖️ {mod.weightKg} kg</span>
                    </div>

                    {isMasSiluetaStandard && (
                      <div style={{ marginTop: 8, display: "inline-flex", alignItems: "center", gap: 4, background: "#1c3321", border: "1px solid #2e5938", borderRadius: 4, padding: "2px 6px", fontSize: 10, color: "#b8f36b", fontWeight: 700 }}>
                        ⭐ Standar Proyek PT Mas Silueta 744 kWp (Spesifikasi .PAN Resmi)
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {activeTab === "inverters" && (
            <>
              {filteredInverters.map(inv => {
                const isSelected = selectedInverter?.id === inv.id;
                const isMasSiluetaStandard = inv.id === "huawei-sun2000-150k-mg0";
                return (
                  <div
                    key={inv.id}
                    onClick={() => setSelectedInverter(inv)}
                    style={{
                      background: isSelected ? "#122417" : "#0d1510",
                      border: isSelected ? "1.5px solid var(--green, #b8f36b)" : "1px solid #1b2d21",
                      borderRadius: 8,
                      padding: "12px 14px",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", textTransform: "uppercase" }}>
                          {inv.manufacturer}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: "#edf5ef" }}>
                          {inv.model}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: "#38bdf8" }}>
                          {inv.ratedPowerKw} <small style={{ fontSize: 11 }}>kWac</small>
                        </div>
                        <span style={{ fontSize: 10, color: "#8aa092" }}>{inv.acVoltage}</span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 12, fontSize: 11, color: "#8aa092", marginTop: 6, flexWrap: "wrap" }}>
                      <span>🎛️ {inv.mpptCount} MPPT ({inv.totalDcInputs} Inputs)</span>
                      <span>⚡ MPPT: {inv.mpptVoltageRangeV[0]}–{inv.mpptVoltageRangeV[1]} V</span>
                      <span>✨ Efisiensi: {inv.maxEfficiencyPct}%</span>
                      <span>⚖️ {inv.weightKg} kg</span>
                    </div>

                    {isMasSiluetaStandard && (
                      <div style={{ marginTop: 8, display: "inline-flex", alignItems: "center", gap: 4, background: "#152a38", border: "1px solid #284c66", borderRadius: 4, padding: "2px 6px", fontSize: 10, color: "#38bdf8", fontWeight: 700 }}>
                        ⭐ Inverter Utama Proyek Mas Silueta (4x 150 kW = 600 kWac)
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {activeTab === "batteries" && (
            <>
              {filteredBatteries.map(bat => {
                const isSelected = selectedBattery?.id === bat.id;
                return (
                  <div
                    key={bat.id}
                    onClick={() => setSelectedBattery(bat)}
                    style={{
                      background: isSelected ? "#122417" : "#0d1510",
                      border: isSelected ? "1.5px solid var(--green, #b8f36b)" : "1px solid #1b2d21",
                      borderRadius: 8,
                      padding: "12px 14px",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#f59e0b", textTransform: "uppercase" }}>
                          {bat.manufacturer}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: "#edf5ef" }}>
                          {bat.model}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 900, color: "#f59e0b" }}>
                          {bat.ratedCapacityKwh} <small style={{ fontSize: 11 }}>kWh</small>
                        </div>
                        <span style={{ fontSize: 10, color: "#8aa092" }}>{bat.chemistry}</span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 12, fontSize: 11, color: "#8aa092", marginTop: 6, flexWrap: "wrap" }}>
                      <span>🔋 Daya: {bat.continuousPowerKw} kW</span>
                      <span>🔄 {bat.cycleLife.toLocaleString()} Siklus (@{bat.dodPct}% DoD)</span>
                      <span>❄️ {bat.coolingType}</span>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* =====================================================================
            RIGHT COLUMN: AUTHENTIC DATASHEET SPECIFICATION VIEWER
            ===================================================================== */}
        <div style={{ background: "#0c140f", border: "1px solid #1c2e22", borderRadius: 10, padding: 20, position: "sticky", top: 20 }}>
          {activeTab === "modules" && selectedModule && (
            <div>
              {/* Header Info */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #1b2f22", paddingBottom: 14, marginBottom: 16 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", textTransform: "uppercase" }}>
                    {selectedModule.manufacturer} · {selectedModule.series}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: "#edf5ef", margin: "4px 0" }}>
                    {selectedModule.model}
                  </h2>
                  <div style={{ fontSize: 11, color: "#8aa092" }}>
                    Sertifikasi: TüV SüD / IEC 61215 / IEC 61730 · Garansi 12 Thn Material, 30 Thn Daya
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "var(--green, #b8f36b)" }}>
                    {selectedModule.powerWp} <small style={{ fontSize: 14 }}>Wp</small>
                  </div>
                  <div style={{ fontSize: 11, color: "#38bdf8", fontWeight: 700 }}>
                    Efisiensi: {selectedModule.efficiencyPct}%
                  </div>
                </div>
              </div>

              {/* Action: Apply to Active Layout + Edit/Delete */}
              <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="primary-button"
                  style={{ flex: 1, minWidth: 200, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13 }}
                  onClick={() => handleApplyModule(selectedModule)}
                >
                  <Check size={16} />
                  {isId ? "Terapkan Modul Ini ke Layout Proyek Aktif" : "Apply to Active Project Layout"}
                </button>
                {canEditCatalog && (
                  <>
                    <button
                      type="button"
                      className="secondary-button"
                      style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#111c14", border: "1px solid #2a4a33", color: "#b8f36b" }}
                      onClick={() => openEditModule(selectedModule)}
                    >
                      <Pencil size={14} />
                      {isId ? "Edit" : "Edit"}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#1c1111", border: "1px solid #4a2222", color: "#f87171" }}
                      onClick={() => handleDeleteModule(selectedModule)}
                    >
                      <Trash2 size={14} />
                      {isId ? "Hapus" : "Delete"}
                    </button>
                  </>
                )}
              </div>

              {/* Technical Parameter Tables */}
              <div style={{ display: "grid", gap: 14 }}>
                {/* 1. Karakteristik Elektrikal STC */}
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#b8f36b", marginBottom: 8, textTransform: "uppercase" }}>
                    ⚡ Karakteristik Elektrikal (STC: 1000 W/m², 25°C, AM 1.5)
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan Daya (Vmp)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedModule.vmp} V</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Daya (Imp)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedModule.imp} A</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Teg. Rangkaian Terbuka (Voc)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedModule.voc} V</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Hubung Singkat (Isc)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedModule.isc} A</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan Sistem Maksimum</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedModule.maxSystemVoltage} V DC</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Bifaciality Factor</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>
                        {selectedModule.bifacial ? `${Math.round((selectedModule.bifacialityFactor || 0.8) * 100)}%` : "N/A"}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 2. Koefisien Suhu (Temperature Coefficients) */}
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#f59e0b", marginBottom: 8, textTransform: "uppercase" }}>
                    🌡️ Koefisien Suhu (Penting untuk Iklim Tropis Indonesia)
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Koef. Daya (γ Pmax)</span>
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>{selectedModule.tempCoeffPmax}% / °C</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Koef. Tegangan (β Voc)</span>
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>{selectedModule.tempCoeffVoc}% / °C</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Koef. Arus (α Isc)</span>
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>+{selectedModule.tempCoeffIsc}% / °C</strong>
                    </div>
                  </div>
                </div>

                {/* 3. Dimensi Mekanikal & Struktur */}
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", marginBottom: 8, textTransform: "uppercase" }}>
                    📐 Dimensi Mekanikal & Berat Fisik
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Panjang</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedModule.heightMm} mm</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Lebar</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedModule.widthMm} mm</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Ketebalan</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedModule.depthMm} mm</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Berat Fisik</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedModule.weightKg} kg</strong>
                    </div>
                  </div>
                </div>

                {/* Source Verification Badge */}
                <div style={{ padding: "8px 12px", background: "#0b1510", borderRadius: 6, border: "1px solid #192d1f", fontSize: 11, color: "#8aa092", display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldCheck size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                  <span><strong>Sumber Validasi:</strong> {selectedModule.sourceRef}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === "inverters" && selectedInverter && (
            <div>
              {/* Header Info */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #1b2f22", paddingBottom: 14, marginBottom: 16 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", textTransform: "uppercase" }}>
                    {selectedInverter.manufacturer} · {selectedInverter.type}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: "#edf5ef", margin: "4px 0" }}>
                    {selectedInverter.model}
                  </h2>
                  <div style={{ fontSize: 11, color: "#8aa092" }}>
                    Sertifikasi: VDE-AR-N 4105, EN 50549-1, IEC 62109 · Proteksi IP66 Outdoor
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "#38bdf8" }}>
                    {selectedInverter.ratedPowerKw} <small style={{ fontSize: 14 }}>kWac</small>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--green, #b8f36b)", fontWeight: 700 }}>
                    Maks: {selectedInverter.maxPowerKw} kWac
                  </div>
                </div>
              </div>

              {/* Action: Edit/Delete Inverter */}
              {canEditCatalog && (
                <div style={{ display: "flex", gap: 8, marginBottom: 18, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="secondary-button"
                    style={{ padding: "9px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#111c14", border: "1px solid #2a4a33", color: "#b8f36b" }}
                    onClick={() => openEditInverter(selectedInverter)}
                  >
                    <Pencil size={14} />
                    {isId ? "Edit" : "Edit"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    style={{ padding: "9px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#1c1111", border: "1px solid #4a2222", color: "#f87171" }}
                    onClick={() => handleDeleteInverter(selectedInverter)}
                  >
                    <Trash2 size={14} />
                    {isId ? "Hapus" : "Delete"}
                  </button>
                </div>
              )}

              {/* Technical Parameter Tables */}
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", marginBottom: 8, textTransform: "uppercase" }}>
                    ⚡ Spesifikasi Input DC & MPPT
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan DC Maks (Voc)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.maxDcVoltageV} V</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Rentang Tegangan MPPT</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.mpptVoltageRangeV[0]}–{selectedInverter.mpptVoltageRangeV[1]} V</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Jumlah MPPT</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.mpptCount} MPPT</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Input DC Total</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.totalDcInputs} Konektor ({selectedInverter.inputsPerMppt}/MPPT)</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Masuk DC Maks</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.maxDcCurrentA} A</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Efisiensi Maksimum</span>
                      <strong style={{ fontSize: 14, color: "var(--green, #b8f36b)" }}>{selectedInverter.maxEfficiencyPct}% (Euro: {selectedInverter.euroEfficiencyPct}%)</strong>
                    </div>
                  </div>
                </div>

                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#f59e0b", marginBottom: 8, textTransform: "uppercase" }}>
                    🔌 Output Grid AC & Dimensi Fisik
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan Nominal AC</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedInverter.acVoltage}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Output AC Maks</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedInverter.maxAcCurrentA} A</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Dimensi & Berat</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedInverter.dimensionsMm.join("×")} mm · {selectedInverter.weightKg} kg</strong>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "8px 12px", background: "#0b1510", borderRadius: 6, border: "1px solid #192d1f", fontSize: 11, color: "#8aa092", display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldCheck size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                  <span><strong>Sumber Validasi:</strong> {selectedInverter.sourceRef}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === "batteries" && selectedBattery && (
            <div>
              {/* Header Info */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #1b2f22", paddingBottom: 14, marginBottom: 16 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#f59e0b", textTransform: "uppercase" }}>
                    {selectedBattery.manufacturer} · {selectedBattery.category}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: "#edf5ef", margin: "4px 0" }}>
                    {selectedBattery.model}
                  </h2>
                  <div style={{ fontSize: 11, color: "#8aa092" }}>
                    Kimia Sel: {selectedBattery.chemistry} · {selectedBattery.coolingType} · Proteksi {selectedBattery.ipRating}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "#f59e0b" }}>
                    {selectedBattery.ratedCapacityKwh} <small style={{ fontSize: 14 }}>kWh</small>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--green, #b8f36b)", fontWeight: 700 }}>
                    Daya: {selectedBattery.continuousPowerKw} kW
                  </div>
                </div>
              </div>

              {/* Technical Parameter Tables */}
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#f59e0b", marginBottom: 8, textTransform: "uppercase" }}>
                    🔋 Spesifikasi Kapasitas & Performa BESS
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Kapasitas Terpakai</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedBattery.usableCapacityKwh} kWh</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Siklus Hidup (@{selectedBattery.dodPct}% DoD)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedBattery.cycleLife.toLocaleString()} Siklus</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Efisiensi Bolak-Balik (RTE)</span>
                      <strong style={{ fontSize: 14, color: "var(--green, #b8f36b)" }}>{selectedBattery.roundTripEfficiencyPct}%</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan Nominal</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedBattery.nominalVoltageV} V DC</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>C-Rate Pengisian</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedBattery.cRate}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Sistem Pendingin</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedBattery.coolingType}</strong>
                    </div>
                  </div>
                </div>

                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", marginBottom: 8, textTransform: "uppercase" }}>
                    🛡️ Sistem Proteksi & Dimensi Fisik Kontainer
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Dimensi & Berat Kabinet</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedBattery.dimensionsMm.join("×")} mm · {selectedBattery.weightKg.toLocaleString()} kg</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Sistem Pemadam Kebakaran</span>
                      <strong style={{ fontSize: 12, color: "#edf5ef" }}>{selectedBattery.fireSuppression}</strong>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "8px 12px", background: "#0b1510", borderRadius: 6, border: "1px solid #192d1f", fontSize: 11, color: "#8aa092", display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldCheck size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                  <span><strong>Sumber Validasi:</strong> {selectedBattery.sourceRef}</span>
                </div>
              </div>
            </div>
          )}
        </div>

      </div>

      {editor && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }}
          onClick={() => { if (!saving) setEditor(null); }}
        >
          <form
            onSubmit={handleSaveEditor}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 780, maxHeight: "90vh", overflowY: "auto", background: "#0d1410", border: "1px solid #223628", borderRadius: 12, padding: 22, color: "#edf5ef", boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #1b2f22", paddingBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "#edf5ef" }}>
                {editor.kind === "module"
                  ? editor.mode === "add"
                    ? isId ? "Tambah Modul PV" : "Add PV Module"
                    : isId ? "Edit Modul PV" : "Edit PV Module"
                  : editor.mode === "add"
                    ? isId ? "Tambah Inverter" : "Add Inverter"
                    : isId ? "Edit Inverter" : "Edit Inverter"}
              </h3>
              <button
                type="button"
                onClick={() => { if (!saving) setEditor(null); }}
                style={{ background: "transparent", border: "none", color: "#8aa092", cursor: "pointer", padding: 4 }}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div style={{ background: "#2a1313", border: "1px solid #7f1d1d", borderRadius: 6, padding: "8px 12px", marginBottom: 14, color: "#fca5a5", fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertCircle size={14} />
                {formError}
              </div>
            )}

            {editor.kind === "module" ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <FormField label={isId ? "Pabrikan" : "Manufacturer"}>
                  <input style={modalInputStyle} value={editor.form.manufacturer} onChange={(e) => updateModuleForm({ manufacturer: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Model" : "Model"}>
                  <input style={modalInputStyle} value={editor.form.model} onChange={(e) => updateModuleForm({ model: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Seri" : "Series"}>
                  <input style={modalInputStyle} value={editor.form.series} onChange={(e) => updateModuleForm({ series: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Daya (Wp)" : "Power (Wp)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.powerWp} onChange={(e) => updateModuleForm({ powerWp: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Tipe Sel" : "Cell Type"}>
                  <select style={modalInputStyle} value={editor.form.cellType} onChange={(e) => updateModuleForm({ cellType: e.target.value as PVModuleSpec["cellType"] })}>
                    <option value="N-Type TOPCon">N-Type TOPCon</option>
                    <option value="P-Type PERC">P-Type PERC</option>
                    <option value="HJT">HJT</option>
                    <option value="HPBC / BC">HPBC / BC</option>
                  </select>
                </FormField>
                <FormField label={isId ? "Lebar (mm)" : "Width (mm)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.widthMm} onChange={(e) => updateModuleForm({ widthMm: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Panjang (mm)" : "Height (mm)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.heightMm} onChange={(e) => updateModuleForm({ heightMm: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Berat (kg)" : "Weight (kg)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.weightKg} onChange={(e) => updateModuleForm({ weightKg: e.target.value })} />
                </FormField>
                <FormField label="Vmp (V)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.vmp} onChange={(e) => updateModuleForm({ vmp: e.target.value })} />
                </FormField>
                <FormField label="Imp (A)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.imp} onChange={(e) => updateModuleForm({ imp: e.target.value })} />
                </FormField>
                <FormField label="Voc (V)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.voc} onChange={(e) => updateModuleForm({ voc: e.target.value })} />
                </FormField>
                <FormField label="Isc (A)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.isc} onChange={(e) => updateModuleForm({ isc: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Efisiensi (%)" : "Efficiency (%)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.efficiencyPct} onChange={(e) => updateModuleForm({ efficiencyPct: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Koef. Suhu Pmax (%/°C)" : "Temp Coeff Pmax (%/°C)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.tempCoeffPmax} onChange={(e) => updateModuleForm({ tempCoeffPmax: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Koef. Suhu Voc (%/°C)" : "Temp Coeff Voc (%/°C)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.tempCoeffVoc} onChange={(e) => updateModuleForm({ tempCoeffVoc: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Tegangan Sistem Maks (V)" : "Max System Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxSystemVoltage} onChange={(e) => updateModuleForm({ maxSystemVoltage: e.target.value })} />
                </FormField>
                <div style={{ gridColumn: "1 / -1" }}>
                  <FormField label={isId ? "Sumber / Referensi Datasheet" : "Source / Datasheet Ref"}>
                    <input style={modalInputStyle} value={editor.form.sourceRef} onChange={(e) => updateModuleForm({ sourceRef: e.target.value })} />
                  </FormField>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <FormField label={isId ? "Pabrikan" : "Manufacturer"}>
                  <input style={modalInputStyle} value={editor.form.manufacturer} onChange={(e) => updateInverterForm({ manufacturer: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Model" : "Model"}>
                  <input style={modalInputStyle} value={editor.form.model} onChange={(e) => updateInverterForm({ model: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Tipe" : "Type"}>
                  <select style={modalInputStyle} value={editor.form.type} onChange={(e) => updateInverterForm({ type: e.target.value as InverterSpec["type"] })}>
                    <option value="String Inverter">String Inverter</option>
                    <option value="Hybrid / Storage Inverter">Hybrid / Storage Inverter</option>
                    <option value="Central Inverter">Central Inverter</option>
                  </select>
                </FormField>
                <FormField label={isId ? "Daya Nominal (kWac)" : "Rated Power (kWac)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.ratedPowerKw} onChange={(e) => updateInverterForm({ ratedPowerKw: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Tegangan AC" : "AC Voltage"}>
                  <select style={modalInputStyle} value={editor.form.acVoltage} onChange={(e) => updateInverterForm({ acVoltage: e.target.value })}>
                    <option value="400 Vac 3-Ph">400 Vac 3-Ph</option>
                    <option value="230 Vac 1-Ph">230 Vac 1-Ph</option>
                  </select>
                </FormField>
                <FormField label={isId ? "Tegangan DC Maks (V)" : "Max DC Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxDcVoltageV} onChange={(e) => updateInverterForm({ maxDcVoltageV: e.target.value })} />
                </FormField>
                <FormField label="MPPT Min (V)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.mpptMinV} onChange={(e) => updateInverterForm({ mpptMinV: e.target.value })} />
                </FormField>
                <FormField label="MPPT Max (V)">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.mpptMaxV} onChange={(e) => updateInverterForm({ mpptMaxV: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Jumlah MPPT" : "MPPT Count"}>
                  <input type="number" step="1" style={modalInputStyle} value={editor.form.mpptCount} onChange={(e) => updateInverterForm({ mpptCount: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Input per MPPT" : "Inputs/MPPT"}>
                  <input type="number" step="1" style={modalInputStyle} value={editor.form.inputsPerMppt} onChange={(e) => updateInverterForm({ inputsPerMppt: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Arus DC Maks (A)" : "Max DC Current (A)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxDcCurrentA} onChange={(e) => updateInverterForm({ maxDcCurrentA: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Efisiensi Maks (%)" : "Max Efficiency (%)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxEfficiencyPct} onChange={(e) => updateInverterForm({ maxEfficiencyPct: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Berat (kg)" : "Weight (kg)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.weightKg} onChange={(e) => updateInverterForm({ weightKg: e.target.value })} />
                </FormField>
                <FormField label="IP Rating">
                  <input style={modalInputStyle} value={editor.form.ipRating} onChange={(e) => updateInverterForm({ ipRating: e.target.value })} />
                </FormField>
                <div style={{ gridColumn: "1 / -1" }}>
                  <FormField label={isId ? "Sumber / Referensi Datasheet" : "Source / Datasheet Ref"}>
                    <input style={modalInputStyle} value={editor.form.sourceRef} onChange={(e) => updateInverterForm({ sourceRef: e.target.value })} />
                  </FormField>
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20, borderTop: "1px solid #1b2f22", paddingTop: 14 }}>
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() => setEditor(null)}
                style={{ padding: "8px 16px", fontSize: 12, background: "#111c14", border: "1px solid #223628", color: "#8aa092", borderRadius: 6, cursor: saving ? "not-allowed" : "pointer" }}
              >
                {isId ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={saving}
                style={{ padding: "8px 16px", fontSize: 12, borderRadius: 6, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}
              >
                {saving ? (isId ? "Menyimpan..." : "Saving...") : (isId ? "Simpan ke PostgreSQL" : "Save to PostgreSQL")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
