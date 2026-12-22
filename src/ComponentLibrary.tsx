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
  Trash2,
  X
} from "lucide-react";
import * as api from "./api";
import {
  AUTHENTIC_PV_MODULES,
  AUTHENTIC_INVERTERS,
  AUTHENTIC_BATTERIES,
  HELIO_UNMODELED,
  inverterDesignGaps,
  upsertHelioCatalog,
  useCatalogVersion
} from "./pvDatabase";
import type {
  PVModuleSpec,
  InverterSpec,
  BatterySpec
} from "./pvDatabase";
import { fetchHelioPage, isHelioId, mapHelioItems, type DatasheetPayload, type HelioKind } from "./helioCatalog";
import { engineErrorMessage } from "./engine/client";

// Manual datasheet forms. Only what helio's datasheet route accepts; nothing is pre-filled.
interface ModuleFormState {
  manufacturer: string;
  model: string;
  powerWp: string;
  technology: string;
  widthMm: string;
  heightMm: string;
  depthMm: string;
  weightKg: string;
  maxSystemVoltage: string;
  datasheetUrl: string;
}

interface InverterFormState {
  manufacturer: string;
  model: string;
  ratedPowerKw: string;
  maxPowerKw: string;
  vOutV: string;
  maxDcVoltageV: string;
  mpptMinV: string;
  mpptMaxV: string;
  mpptCount: string;
  inputsPerMppt: string;
  iMaxPerMpptA: string;
  iscMaxPerMpptA: string;
  nominalDcVoltageV: string;
  maxEfficiencyPct: string;
  euroEfficiencyPct: string;
  weightKg: string;
  datasheetUrl: string;
}

type EditorState =
  | { kind: "module"; form: ModuleFormState }
  | { kind: "inverter"; form: InverterFormState };

function emptyModuleForm(): ModuleFormState {
  return {
    manufacturer: "", model: "", powerWp: "", technology: "", widthMm: "", heightMm: "", depthMm: "",
    weightKg: "", maxSystemVoltage: "", datasheetUrl: "",
  };
}

function emptyInverterForm(): InverterFormState {
  return {
    manufacturer: "", model: "", ratedPowerKw: "", maxPowerKw: "", vOutV: "", maxDcVoltageV: "",
    mpptMinV: "", mpptMaxV: "", mpptCount: "", inputsPerMppt: "", iMaxPerMpptA: "", iscMaxPerMpptA: "",
    nominalDcVoltageV: "", maxEfficiencyPct: "", euroEfficiencyPct: "", weightKg: "", datasheetUrl: "",
  };
}

/** Blank or non-numeric -> undefined (the field is simply not sent). Never a default. */
function numOrUndef(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
const mmToM = (v: string): number | undefined => { const n = numOrUndef(v); return n === undefined ? undefined : n / 1000; };

function moduleFormToPayload(f: ModuleFormState): DatasheetPayload | string {
  const p = numOrUndef(f.powerWp);
  if (p === undefined || p <= 0) return "Daya (Wp) wajib diisi dengan angka positif.";
  return {
    kind: "module", manufacturer: f.manufacturer.trim(), model: f.model.trim(), nameplate_w: p,
    technology: f.technology.trim() || undefined,
    v_dc_max_v: numOrUndef(f.maxSystemVoltage),
    datasheet_url: f.datasheetUrl.trim() || undefined,
    width_m: mmToM(f.widthMm), height_m: mmToM(f.heightMm), depth_m: mmToM(f.depthMm),
    weight_kg: numOrUndef(f.weightKg),
  };
}

function inverterFormToPayload(f: InverterFormState): DatasheetPayload | string {
  const kw = numOrUndef(f.ratedPowerKw);
  const vMin = numOrUndef(f.mpptMinV), vMax = numOrUndef(f.mpptMaxV), iMax = numOrUndef(f.iMaxPerMpptA);
  if (kw === undefined || kw <= 0) return "Daya nominal (kWac) wajib diisi dengan angka positif.";
  if (vMin === undefined || vMax === undefined) return "MPPT Min dan MPPT Max (V) wajib diisi.";
  if (iMax === undefined) return "Arus DC maks per MPPT (A) wajib diisi.";
  const pMaxKw = numOrUndef(f.maxPowerKw);
  return {
    kind: "inverter", manufacturer: f.manufacturer.trim(), model: f.model.trim(), nameplate_w: kw * 1000,
    p_max_ac_w: pMaxKw === undefined ? undefined : pMaxKw * 1000,
    v_out_v: numOrUndef(f.vOutV), v_dc_max_v: numOrUndef(f.maxDcVoltageV),
    mppt_v_min_v: vMin, mppt_v_max_v: vMax, nb_mppt: numOrUndef(f.mpptCount),
    strings_per_mppt: numOrUndef(f.inputsPerMppt),
    i_max_per_mppt_a: iMax, isc_max_per_mppt_a: numOrUndef(f.iscMaxPerMpptA),
    v_dc_nom_v: numOrUndef(f.nominalDcVoltageV),
    efficiency_max_pct: numOrUndef(f.maxEfficiencyPct), efficiency_euro_pct: numOrUndef(f.euroEfficiencyPct),
    weight_kg: numOrUndef(f.weightKg),
    datasheet_url: f.datasheetUrl.trim() || undefined,
  };
}

/** "—" for a value the datasheet does not carry. */
const fmt = (v: number | string | undefined | null, unit = ""): string =>
  v === undefined || v === null || v === "" ? "—" : `${v}${unit}`;

function MissingNote({ items }: { items: Array<[string, unknown]> }) {
  const missing = items.filter(([, v]) => v === undefined).map(([k]) => k);
  if (missing.length === 0) return null;
  return (
    <div style={{ padding: "8px 12px", background: "#1f1a0c", borderRadius: 6, border: "1px solid #5a4a14", fontSize: 11, color: "#f5c451" }}>
      <strong>Tidak ada di datasheet:</strong> {missing.join(", ")} — cek manual.
    </div>
  );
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

const DATASHEET_PDF_BASE = "/static/apps/solar-studio/datasheets";
function getDatasheetPdfUrl(idOrModel: string): string | null {
  const s = (idOrModel || "").toLowerCase();
  if (s.includes("lr8-66hgd") && s.includes("625")) return `${DATASHEET_PDF_BASE}/longi-lr8-66hgd-625m.pdf`;
  if (s.includes("jkm650") || (s.includes("jinko") && s.includes("650"))) return `${DATASHEET_PDF_BASE}/jinko-jkm650n-66ql6-bdv.pdf`;
  if (s.includes("hsnv125") || s.includes("hsnv150")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-125-150-g01.pdf`;
  if (s.includes("hsnv60") || s.includes("hsnv75")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-60-75.pdf`;
  if (s.includes("hsnv25") || s.includes("hsnv30") || s.includes("hsnv36") || s.includes("hsnv40") || s.includes("hsnv50")) return `${DATASHEET_PDF_BASE}/hopewind-hsnv-25-50k-g01.pdf`;
  if (s.includes("hopesun")) return `${DATASHEET_PDF_BASE}/hopewind-hopesun-8-33ktl.pdf`;
  if (s.includes("sg50cx")) return `${DATASHEET_PDF_BASE}/sungrow-sg50cx.pdf`;
  if (s.includes("sg20cx")) return `${DATASHEET_PDF_BASE}/sungrow-sg20cx.pdf`;
  return null;
}

const DATASHEET_THUMB_BASE = "/static/apps/solar-studio/datasheets/thumbs";
function getDatasheetThumbUrl(idOrModel: string): string | null {
  const s = (idOrModel || "").toLowerCase();
  if (s.includes("lr8-66hgd") && s.includes("625")) return `${DATASHEET_THUMB_BASE}/longi-lr8-66hgd-625m.jpg`;
  if (s.includes("jkm650") || (s.includes("jinko") && s.includes("650"))) return `${DATASHEET_THUMB_BASE}/jinko-jkm650n-66ql6-bdv.jpg`;
  if (s.includes("hsnv125") || s.includes("hsnv150")) return `${DATASHEET_THUMB_BASE}/hopewind-hsnv-125-150-g01.jpg`;
  if (s.includes("hsnv60") || s.includes("hsnv75")) return `${DATASHEET_THUMB_BASE}/hopewind-hsnv-60-75.jpg`;
  if (s.includes("hsnv25") || s.includes("hsnv30") || s.includes("hsnv36") || s.includes("hsnv40") || s.includes("hsnv50")) return `${DATASHEET_THUMB_BASE}/hopewind-hsnv-25-50k-g01.jpg`;
  if (s.includes("hopesun")) return `${DATASHEET_THUMB_BASE}/hopewind-hopesun-8-33ktl.jpg`;
  if (s.includes("sg50cx")) return `${DATASHEET_THUMB_BASE}/sungrow-sg50cx.jpg`;
  if (s.includes("sg20cx") || s.includes("sg20rt")) return `${DATASHEET_THUMB_BASE}/sungrow-sg20cx.jpg`;
  return null;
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
  const [projectLayout, setProjectLayout] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const pid = activeProject?.id;
    if (!pid) {
      setProjectLayout(null);
      return;
    }
    let cancelled = false;
    api.fetchProjectLayout(pid)
      .then((ld) => { if (!cancelled) setProjectLayout(ld); })
      .catch(() => { if (!cancelled) setProjectLayout(null); });
    return () => { cancelled = true; };
  }, [activeProject?.id]);

  // Server-side search against helio (debounced). Results are merged into the store so other
  // screens can resolve the picked id; `helioHits` remembers which ids the server returned for
  // the current query, because helio's matching can be wider than the client-side filter.
  const helioKind: HelioKind | null = activeTab === "modules" ? "module" : activeTab === "inverters" ? "inverter" : null;
  const [helioHits, setHelioHits] = useState<Set<string>>(new Set());
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadHelioPage = async (kind: HelioKind, q: string, offset: number, signal?: AbortSignal) => {
    const page = await fetchHelioPage(kind, { q, offset }, signal);
    const m = mapHelioItems(kind, page.items);
    upsertHelioCatalog({ modules: m.modules, inverters: m.inverters, unmodeled: m.unmodeled });
    setHelioHits((prev) => {
      const next = offset === 0 ? new Set<string>() : new Set(prev);
      for (const x of [...m.modules, ...m.inverters, ...m.unmodeled]) next.add(x.id);
      return next;
    });
    setNextOffset(page.next_offset);
  };

  useEffect(() => {
    if (!helioKind) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        await loadHelioPage(helioKind, searchQuery, 0, ctrl.signal);
      } catch (err) {
        if (!ctrl.signal.aborted) setSearchError(engineErrorMessage(err));
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, searchQuery.trim() === "" ? 0 : 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, helioKind]);

  const handleLoadMore = async () => {
    if (!helioKind || nextOffset === null || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      await loadHelioPage(helioKind, searchQuery, nextOffset);
    } catch (err) {
      setSearchError(engineErrorMessage(err));
    } finally {
      setSearching(false);
    }
  };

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

  // Live catalog stores hydrated from helio
  const allModules = useMemo(() => [...AUTHENTIC_PV_MODULES], [catalogVersion]);
  const allInverters = useMemo(() => [...AUTHENTIC_INVERTERS], [catalogVersion]);
  const allBatteries = AUTHENTIC_BATTERIES;
  const unmodeled = useMemo(
    () => HELIO_UNMODELED.filter((u) => u.kind === helioKind && (searchQuery.trim() === "" || helioHits.has(u.id))),
    [catalogVersion, helioKind, searchQuery, helioHits]
  );

  // helio items: with a query, the server decides (helioHits); built-ins: client-side as before.
  const helioVisible = (id: string, clientMatch: boolean) =>
    isHelioId(id) ? searchQuery.trim() === "" || helioHits.has(id) : clientMatch;

  const [onlyWithPdf, setOnlyWithPdf] = useState(false);

  // Active project component usage
  const projectUsage = useMemo(() => {
    const segs: any[] = Array.isArray(projectLayout?.segments) ? projectLayout.segments : [];
    const visSegs = segs.filter((s) => s.visible !== false);
    const totalPanels = visSegs.reduce((sum, s) => sum + (Array.isArray(s.panels) ? s.panels.length : 0), 0);
    const modId: string = segs[0]?.moduleId || projectLayout?.settings?.moduleId || projectLayout?.electricalConfig?.moduleId || "";
    const inv1Id: string = projectLayout?.electricalConfig?.inverterId || "";
    const inv1Cnt = Number(projectLayout?.electricalConfig?.inverterCount) || 0;
    const inv2Id: string = projectLayout?.electricalConfig?.secondaryInverterId || "";
    const inv2Cnt = Number(projectLayout?.electricalConfig?.secondaryInverterCount) || 0;

    const module = modId ? allModules.find((m) => m.id === modId) ?? null : null;
    const inverter1 = inv1Id ? allInverters.find((i) => i.id === inv1Id) ?? null : null;
    const inverter2 = inv2Id ? allInverters.find((i) => i.id === inv2Id) ?? null : null;
    const usedIds = new Set<string>([modId, inv1Id, inv2Id].filter(Boolean));
    return { module, totalPanels, inverter1, inv1Cnt, inverter2, inv2Cnt, usedIds };
  }, [projectLayout, allModules, allInverters]);

  // Datasheet PDF counts
  const modulesWithPdfCount = useMemo(
    () => allModules.filter((m) => Boolean(getDatasheetPdfUrl(`${m.id} ${m.model}`))).length,
    [allModules]
  );
  const invertersWithPdfCount = useMemo(
    () => allInverters.filter((i) => Boolean(getDatasheetPdfUrl(`${i.id} ${i.model}`))).length,
    [allInverters]
  );
  const totalWithPdfCount = modulesWithPdfCount + invertersWithPdfCount;
  const totalCatalogCount = allModules.length + allInverters.length;

  // Filter lists (sorted: items with datasheet PDF always first)
  const filteredModules = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return allModules
      .filter(m => {
        const hasPdf = Boolean(getDatasheetPdfUrl(`${m.id} ${m.model}`));
        if (onlyWithPdf && !hasPdf) return false;
        const matchSearch =
          m.manufacturer.toLowerCase().includes(q) ||
          m.model.toLowerCase().includes(q) ||
          (m.series ?? "").toLowerCase().includes(q) ||
          m.powerWp.toString().includes(searchQuery);
        const matchBrand = selectedBrand === "all" || m.manufacturer === selectedBrand;
        return helioVisible(m.id, matchSearch) && matchBrand;
      })
      .sort((a, b) => {
        const aPdf = getDatasheetPdfUrl(`${a.id} ${a.model}`) ? 1 : 0;
        const bPdf = getDatasheetPdfUrl(`${b.id} ${b.model}`) ? 1 : 0;
        return bPdf - aPdf;
      });
  }, [allModules, searchQuery, selectedBrand, helioHits, onlyWithPdf]);

  const filteredInverters = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return allInverters
      .filter(inv => {
        const hasPdf = Boolean(getDatasheetPdfUrl(`${inv.id} ${inv.model}`));
        if (onlyWithPdf && !hasPdf) return false;
        const matchSearch =
          inv.manufacturer.toLowerCase().includes(q) ||
          inv.model.toLowerCase().includes(q) ||
          inv.ratedPowerKw.toString().includes(searchQuery);
        const matchBrand = selectedBrand === "all" || inv.manufacturer === selectedBrand;
        return helioVisible(inv.id, matchSearch) && matchBrand;
      })
      .sort((a, b) => {
        const aPdf = getDatasheetPdfUrl(`${a.id} ${a.model}`) ? 1 : 0;
        const bPdf = getDatasheetPdfUrl(`${b.id} ${b.model}`) ? 1 : 0;
        return bPdf - aPdf;
      });
  }, [allInverters, searchQuery, selectedBrand, helioHits, onlyWithPdf]);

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

  const flashNotice = (text: string, ms = 7000) => {
    setAppliedNotice(text);
    setTimeout(() => setAppliedNotice(null), ms);
  };

  const warningsText = (warnings: string[]) =>
    warnings.length ? ` Catatan katalog: ${warnings.join(" · ")}` : "";

  /** After a save the catalog was refetched; select the new item if it is in the first page. */
  const selectSaved = (kind: HelioKind, skuId: string): boolean => {
    const id = `helio:${skuId}`;
    if (kind === "module") {
      const m = AUTHENTIC_PV_MODULES.find((x) => x.id === id);
      if (m) { setSelectedModule(m); setActiveTab("modules"); return true; }
    } else {
      const i = AUTHENTIC_INVERTERS.find((x) => x.id === id);
      if (i) { setSelectedInverter(i); setActiveTab("inverters"); return true; }
    }
    return false;
  };

  // PAN (module) / OND (inverter) upload -> helio characterization
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditCatalog) return;
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const name = file.name.toLowerCase();
    const format = name.endsWith(".pan") ? "pan" : name.endsWith(".ond") ? "ond" : null;
    if (!format) {
      flashNotice(isId ? "❌ Hanya file .PAN (modul) atau .OND (inverter) yang didukung." : "❌ Only .PAN (module) or .OND (inverter) files are supported.");
      return;
    }
    const kind: HelioKind = format === "pan" ? "module" : "inverter";
    try {
      const r = await api.uploadCatalogFile(file, format);
      const found = selectSaved(kind, r.skuId);
      flashNotice(
        (isId ? `"${file.name}" tersimpan di katalog Sonus Studio.` : `"${file.name}" saved to Sonus Studio catalog.`) +
          (found ? "" : isId ? " Cari dengan nama modelnya untuk melihatnya di daftar." : " Search by model name to see it in the list.") +
          warningsText(r.warnings),
        10000
      );
    } catch (err) {
      flashNotice(`❌ ${isId ? "Gagal menyimpan" : "Failed to save"} "${file.name}": ${engineErrorMessage(err)}`, 10000);
    }
  };

  const openAddModule = () => {
    setFormError(null);
    setEditor({ kind: "module", form: emptyModuleForm() });
  };

  const openAddInverter = () => {
    setFormError(null);
    setEditor({ kind: "inverter", form: emptyInverterForm() });
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || saving) return;

    if (!editor.form.manufacturer.trim() || !editor.form.model.trim()) {
      setFormError(isId ? "Pabrikan dan Model wajib diisi." : "Manufacturer and Model are required.");
      return;
    }
    const payload = editor.kind === "module" ? moduleFormToPayload(editor.form) : inverterFormToPayload(editor.form);
    if (typeof payload === "string") {
      setFormError(payload);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const r = await api.saveCatalogDatasheet(payload);
      selectSaved(payload.kind, r.skuId);
      setEditor(null);
      flashNotice(
        (payload.kind === "module"
          ? isId
            ? "Tersimpan di katalog Sonus Studio. Modul dari form manual tersimpan dan siap digunakan di layout."
            : "Saved to Sonus Studio catalog. Module saved from manual form is ready for layout."
          : isId ? "Tersimpan di katalog Sonus Studio." : "Saved to Sonus Studio catalog.") + warningsText(r.warnings),
        10000
      );
    } catch (err) {
      setFormError(
        (isId ? "Gagal menyimpan ke katalog: " : "Failed to save to catalog: ") + engineErrorMessage(err)
      );
    } finally {
      setSaving(false);
    }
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
        accept=".pan,.ond"
        style={{ display: "none" }}
        onChange={handleFileUpload}
      />

      {/* Minimalist Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 4px", letterSpacing: "-0.4px" }}>
            {isId ? "Katalog Komponen" : "Component Catalog"}
          </h1>
          <p style={{ margin: 0, color: "#97a69c", fontSize: 12.5 }}>
            {isId
              ? "Diurutkan dari komponen yang sudah memiliki datasheet PDF resmi pabrikan."
              : "Sorted with components that have official manufacturer datasheet PDFs first."}
          </p>
        </div>

        {/* Datasheet PDF Counter Strip */}
        <div
          aria-label={isId ? "Jumlah komponen dengan datasheet PDF" : "Components with PDF datasheet"}
          style={{
            display: "flex",
            gap: 10,
            alignItems: "center",
            flexWrap: "wrap",
            background: "#0f1712",
            border: "1px solid #223528",
            borderRadius: 10,
            padding: "8px 14px",
            fontSize: 12,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#b8f36b", fontWeight: 700 }}>
            <FileText size={14} aria-hidden="true" />
            {totalWithPdfCount} / {totalCatalogCount} {isId ? "ada PDF" : "with PDF"}
          </span>
          <span style={{ color: "#334839" }}>|</span>
          <span style={{ color: "#c9d3cb" }}>PV: <strong style={{ color: "#edf5ef" }}>{modulesWithPdfCount}</strong>/{allModules.length}</span>
          <span style={{ color: "#c9d3cb" }}>Inverter: <strong style={{ color: "#edf5ef" }}>{invertersWithPdfCount}</strong>/{allInverters.length}</span>
        </div>

        {/* Action Buttons */}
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

      {/* Highlighted: Components Used in Active Project */}
      {activeProject && (projectUsage.module || projectUsage.inverter1 || projectUsage.inverter2) && (
        <section
          aria-label={isId ? "Komponen yang digunakan di proyek ini" : "Components used in this project"}
          style={{
            marginBottom: 18,
            padding: "14px 16px",
            borderRadius: 12,
            border: "1px solid #35542c",
            background: "linear-gradient(135deg, #122115 0%, #0e1611 100%)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#b8f36b", display: "inline-block" }} />
              <strong style={{ fontSize: 12.5, color: "#edf5ef" }}>
                {isId ? "Digunakan di Proyek Ini" : "Used in Active Project"}
              </strong>
              <span style={{ fontSize: 11.5, color: "#97a69c" }}>· {activeProject.name}</span>
            </div>
            <span style={{ fontSize: 11, color: "#b8f36b", fontWeight: 600 }}>
              {isId ? "Klik kartu untuk detail & datasheet" : "Click card for specs & datasheet"}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {projectUsage.module && (() => {
              const mod = projectUsage.module;
              const thumb = getDatasheetThumbUrl(`${mod.id} ${mod.model}`);
              const pdf = getDatasheetPdfUrl(`${mod.id} ${mod.model}`);
              return (
                <button
                  type="button"
                  onClick={() => { setActiveTab("modules"); setSelectedModule(mod); }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 9,
                    border: "1px solid #3a5a32",
                    background: "#0d1610",
                    cursor: "pointer",
                  }}
                >
                  {thumb ? (
                    <img src={thumb} alt={mod.model} style={{ width: 58, height: 58, objectFit: "cover", borderRadius: 7, border: "1px solid #243828", flexShrink: 0, background: "#0c120e" }} />
                  ) : (
                    <div style={{ width: 58, height: 58, borderRadius: 7, background: "#18281c", display: "grid", placeItems: "center", flexShrink: 0 }}>
                      <Sun size={22} color="#b8f36b" />
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#b8f36b", letterSpacing: 0.4 }}>MODUL PV · {projectUsage.totalPanels} pcs</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#edf5ef", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {mod.manufacturer} {mod.model}
                    </div>
                    <div style={{ fontSize: 11, color: "#97a69c", marginTop: 2 }}>
                      {mod.powerWp} Wp · {pdf ? "Datasheet PDF tersedia" : "Belum ada PDF"}
                    </div>
                  </div>
                </button>
              );
            })()}

            {[
              projectUsage.inverter1 ? { inv: projectUsage.inverter1, qty: Math.max(1, projectUsage.inv1Cnt), role: "INVERTER 1" } : null,
              projectUsage.inverter2 ? { inv: projectUsage.inverter2, qty: Math.max(1, projectUsage.inv2Cnt), role: "INVERTER 2" } : null,
            ]
              .filter((x): x is { inv: InverterSpec; qty: number; role: string } => x !== null)
              .map(({ inv, qty, role }) => {
                const thumb = getDatasheetThumbUrl(`${inv.id} ${inv.model}`);
                const pdf = getDatasheetPdfUrl(`${inv.id} ${inv.model}`);
                return (
                  <button
                    key={role + inv.id}
                    type="button"
                    onClick={() => { setActiveTab("inverters"); setSelectedInverter(inv); }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: 9,
                      border: "1px solid #2b4a5e",
                      background: "#0d1418",
                      cursor: "pointer",
                    }}
                  >
                    {thumb ? (
                      <img src={thumb} alt={inv.model} style={{ width: 58, height: 58, objectFit: "contain", borderRadius: 7, border: "1px solid #223846", flexShrink: 0, background: "#0b1114", padding: 3 }} />
                    ) : (
                      <div style={{ width: 58, height: 58, borderRadius: 7, background: "#142633", display: "grid", placeItems: "center", flexShrink: 0 }}>
                        <Zap size={22} color="#38bdf8" />
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#38bdf8", letterSpacing: 0.4 }}>{role} · {qty}× unit</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#edf5ef", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {inv.manufacturer} {inv.model}
                      </div>
                      <div style={{ fontSize: 11, color: "#97a69c", marginTop: 2 }}>
                        {inv.ratedPowerKw} kWac · {pdf ? "Datasheet PDF tersedia" : "Belum ada PDF"}
                      </div>
                    </div>
                  </button>
                );
              })}
          </div>
        </section>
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

        {/* Search, PDF filter & Brand Filter */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {activeTab !== "batteries" && (
            <button
              type="button"
              aria-pressed={onlyWithPdf}
              onClick={() => setOnlyWithPdf((v) => !v)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 11px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
                border: onlyWithPdf ? "1px solid #3c5f32" : "1px solid #223528",
                background: onlyWithPdf ? "#1b2e1d" : "#0b130e",
                color: onlyWithPdf ? "#b8f36b" : "#97a69c",
              }}
            >
              <FileText size={13} aria-hidden="true" />
              {isId ? "Hanya PDF" : "PDF Only"}
            </button>
          )}
          <div style={{ position: "relative" }}>
            <Search size={14} aria-hidden="true" style={{ position: "absolute", left: 10, top: 9, color: "#87948b" }} />
            <input
              type="text"
              aria-label={isId ? "Cari komponen" : "Search components"}
              placeholder={isId ? "Cari merk, model, daya..." : "Search brand, model, power..."}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                background: "#080d09",
                border: "1px solid #1f3325",
                borderRadius: 6,
                padding: "6px 12px 6px 30px",
                color: "#edf5ef",
                fontSize: 12,
                width: 210,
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
                const hasPdf = Boolean(getDatasheetPdfUrl(`${mod.id} ${mod.model}`));
                return (
                  <button
                    type="button"
                    key={mod.id}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedModule(mod)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      background: isSelected ? "#142419" : "#0e1511",
                      border: isSelected ? "1px solid var(--green, #b8f36b)" : "1px solid #1d2c22",
                      borderRadius: 8,
                      padding: "11px 14px",
                      cursor: "pointer",
                      transition: "border-color 0.12s ease, background 0.12s ease",
                      display: "grid",
                      gap: 5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: "#97a69c", textTransform: "uppercase", letterSpacing: "0.4px", marginRight: 6 }}>
                          {mod.manufacturer}
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: "#edf5ef" }}>
                          {mod.model}
                        </span>
                        {projectUsage.usedIds.has(mod.id) && (
                          <span style={{ marginLeft: 7, fontSize: 9.5, padding: "1px 6px", borderRadius: 4, background: "#1d351b", border: "1px solid #48743b", color: "#b8f36b", fontWeight: 700, verticalAlign: "middle" }}>
                            {isId ? "Dipakai" : "Active"}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 15, fontWeight: 800, color: "var(--green, #b8f36b)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                        {mod.powerWp} <small style={{ fontSize: 10.5, fontWeight: 600 }}>Wp</small>
                      </span>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 11, color: "#97a69c", flexWrap: "wrap" }}>
                      <span>
                        {fmt(mod.cellType)} · Vmp {mod.vmp}V · {mod.heightMm !== undefined && mod.widthMm !== undefined ? `${mod.heightMm}×${mod.widthMm} mm` : "—"}
                      </span>
                      {hasPdf ? (
                        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "#142619", border: "1px solid #2c5234", color: "#b8f36b", fontWeight: 700 }}>
                          PDF
                        </span>
                      ) : (
                        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "#231c0e", border: "1px solid #59441e", color: "#fbbf24", fontWeight: 600 }}>
                          {isId ? "Belum ada PDF" : "No PDF"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </>
          )}

          {activeTab === "inverters" && (
            <>
              {filteredInverters.map(inv => {
                const isSelected = selectedInverter?.id === inv.id;
                const hasPdf = Boolean(getDatasheetPdfUrl(`${inv.id} ${inv.model}`));
                return (
                  <button
                    type="button"
                    key={inv.id}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedInverter(inv)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      background: isSelected ? "#142419" : "#0e1511",
                      border: isSelected ? "1px solid var(--green, #b8f36b)" : "1px solid #1d2c22",
                      borderRadius: 8,
                      padding: "11px 14px",
                      cursor: "pointer",
                      transition: "border-color 0.12s ease, background 0.12s ease",
                      display: "grid",
                      gap: 5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: "#97a69c", textTransform: "uppercase", letterSpacing: "0.4px", marginRight: 6 }}>
                          {inv.manufacturer}
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: "#edf5ef" }}>
                          {inv.model}
                        </span>
                        {projectUsage.usedIds.has(inv.id) && (
                          <span style={{ marginLeft: 7, fontSize: 9.5, padding: "1px 6px", borderRadius: 4, background: "#132c3d", border: "1px solid #2f6485", color: "#38bdf8", fontWeight: 700, verticalAlign: "middle" }}>
                            {isId ? "Dipakai" : "Active"}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 15, fontWeight: 800, color: "#38bdf8", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                        {inv.ratedPowerKw} <small style={{ fontSize: 10.5, fontWeight: 600 }}>kWac</small>
                      </span>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 11, color: "#97a69c", flexWrap: "wrap" }}>
                      <span>
                        {fmt(inv.mpptCount)} MPPT · {inv.mpptVoltageRangeV ? `${inv.mpptVoltageRangeV[0]}–${inv.mpptVoltageRangeV[1]} V` : "—"} · Eff {fmt(inv.maxEfficiencyPct, "%")}
                      </span>
                      {hasPdf ? (
                        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "#142619", border: "1px solid #2c5234", color: "#b8f36b", fontWeight: 700 }}>
                          PDF
                        </span>
                      ) : (
                        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "#231c0e", border: "1px solid #59441e", color: "#fbbf24", fontWeight: 600 }}>
                          {isId ? "Belum ada PDF" : "No PDF"}
                        </span>
                      )}
                    </div>
                  </button>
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

          {helioKind && (
            <>
              {unmodeled.map(u => (
                <div
                  key={u.id}
                  style={{ background: "#0d1510", border: "1px dashed #5a4a14", borderRadius: 8, padding: "12px 14px", opacity: 0.9 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", textTransform: "uppercase" }}>{u.manufacturer}</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "#edf5ef" }}>{u.model}</div>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#8aa092" }}>
                      {u.nameplateW !== null ? `${u.nameplateW} ${u.kind === "module" ? "Wp" : "W"}` : "—"}
                    </div>
                  </div>
                  <span className="pv-badge" style={{ background: "#1f1a0c", color: "#f5c451", borderColor: "#5a4a14", fontSize: 10 }}>
                    {isId ? "Belum dapat dimodelkan" : "Not modeled yet"}
                  </span>
                  <div style={{ fontSize: 11, color: "#f5c451", marginTop: 6 }}>{u.reason}</div>
                  <div style={{ fontSize: 10, color: "#8aa092", marginTop: 4 }}>
                    {isId ? "Tidak dipakai untuk perhitungan elektrikal." : "Not used for electrical calculations."}
                  </div>
                </div>
              ))}
              {searchError && (
                <div style={{ fontSize: 11, color: "#fca5a5" }}>
                  {isId ? "Pencarian katalog gagal: " : "Catalog search failed: "}{searchError}
                </div>
              )}
              {searching && <div style={{ fontSize: 11, color: "#8aa092" }}>{isId ? "Memuat katalog…" : "Loading catalog…"}</div>}
              {nextOffset !== null && !searching && (
                <button
                  type="button"
                  className="secondary-button"
                  style={{ padding: "8px 14px", fontSize: 12, background: "#111c14", border: "1px solid #233b2a", color: "#b8f36b" }}
                  onClick={handleLoadMore}
                >
                  {isId ? "Muat lagi" : "Load more"}
                </button>
              )}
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
                    {selectedModule.manufacturer}{selectedModule.series ? ` · ${selectedModule.series}` : ""}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: "#edf5ef", margin: "4px 0" }}>
                    {selectedModule.model}
                  </h2>
                  {!isHelioId(selectedModule.id) && (
                    <div style={{ fontSize: 11, color: "#8aa092" }}>
                      {selectedModule.sourceRef || "Datasheet resmi pabrikan (IEC 61215 / IEC 61730)"}
                    </div>
                  )}
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "var(--green, #b8f36b)" }}>
                    {selectedModule.powerWp} <small style={{ fontSize: 14 }}>Wp</small>
                  </div>
                  <div style={{ fontSize: 11, color: "#38bdf8", fontWeight: 700 }}>
                    Efisiensi: {selectedModule.efficiencyPct !== undefined ? `${selectedModule.efficiencyPct.toFixed(2)}%` : "—"}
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
                  disabled={selectedModule.widthMm === undefined || selectedModule.heightMm === undefined}
                  title={selectedModule.widthMm === undefined || selectedModule.heightMm === undefined ? (isId ? "Dimensi modul tidak ada di datasheet — tidak bisa dipasang di layout" : "Module dimensions missing from the datasheet — cannot be placed in the layout") : undefined}
                >
                  <Check size={16} />
                  {isId ? "Terapkan Modul Ini ke Layout Proyek Aktif" : "Apply to Active Project Layout"}
                </button>
                {canEditCatalog && isHelioId(selectedModule.id) && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled
                    title={isId ? "Penghapusan dilakukan oleh admin Sonus Studio" : "Deletion is done by a Sonus Studio admin"}
                    style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#1c1111", border: "1px solid #4a2222", color: "#f87171", opacity: 0.45, cursor: "not-allowed" }}
                  >
                    <Trash2 size={14} />
                    {isId ? "Hapus" : "Delete"}
                  </button>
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
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{fmt(selectedModule.maxSystemVoltage, " V DC")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Bifaciality Factor</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>
                        {selectedModule.bifacial === undefined ? "—" : selectedModule.bifacial ? (selectedModule.bifacialityFactor !== undefined ? `${Math.round(selectedModule.bifacialityFactor * 100)}%` : "—") : "N/A"}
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
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>{fmt(selectedModule.tempCoeffPmax, "% / °C")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Koef. Tegangan (β Voc)</span>
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>{fmt(selectedModule.tempCoeffVoc, "% / °C")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Koef. Arus (α Isc)</span>
                      <strong style={{ fontSize: 13, color: "#f59e0b" }}>{selectedModule.tempCoeffIsc === undefined ? "—" : `${selectedModule.tempCoeffIsc > 0 ? "+" : ""}${selectedModule.tempCoeffIsc}% / °C`}</strong>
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
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedModule.heightMm, " mm")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Lebar</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedModule.widthMm, " mm")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Ketebalan</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedModule.depthMm, " mm")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Berat Fisik</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedModule.weightKg, " kg")}</strong>
                    </div>
                  </div>
                </div>

                {isHelioId(selectedModule.id) && (
                  <MissingNote items={[
                    ["rating fuse seri", selectedModule.maxSeriesFuse],
                    ["tegangan sistem maks", selectedModule.maxSystemVoltage],
                    ["koefisien suhu Pmax", selectedModule.tempCoeffPmax],
                    ["koefisien suhu Voc", selectedModule.tempCoeffVoc],
                    ["koefisien suhu Isc", selectedModule.tempCoeffIsc],
                    ["dimensi", selectedModule.widthMm === undefined || selectedModule.heightMm === undefined ? undefined : 1],
                    ["bifaciality", selectedModule.bifacialityFactor],
                  ]} />
                )}

                {/* Source Verification Badge */}
                <div style={{ padding: "8px 12px", background: "#0b1510", borderRadius: 6, border: "1px solid #192d1f", fontSize: 11, color: "#8aa092", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <ShieldCheck size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                    <span><strong>Sumber Validasi:</strong> {selectedModule.sourceRef}</span>
                  </div>
                  {(() => {
                    const pdfUrl = getDatasheetPdfUrl(`${selectedModule.id} ${selectedModule.model}`);
                    return pdfUrl ? (
                      <a
                        href={pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 5, border: "1px solid #344b2b", background: "#1b2e1d", color: "#b8f36b", fontSize: 11, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}
                      >
                        <FileText size={13} />
                        {isId ? "Lihat Datasheet PDF" : "Open Datasheet PDF"}
                      </a>
                    ) : (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 5, border: "1px solid #59441e", background: "#231c0e", color: "#fbbf24", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>
                        <AlertCircle size={13} />
                        {isId ? "Belum ada datasheet PDF" : "No datasheet PDF yet"}
                      </span>
                    );
                  })()}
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
                    {selectedInverter.manufacturer}{selectedInverter.type ? ` · ${selectedInverter.type}` : ""}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 900, color: "#edf5ef", margin: "4px 0" }}>
                    {selectedInverter.model}
                  </h2>
                  {!isHelioId(selectedInverter.id) && (
                    <div style={{ fontSize: 11, color: "#8aa092" }}>
                      Sertifikasi: VDE-AR-N 4105, EN 50549-1, IEC 62109 · Proteksi IP66 Outdoor
                    </div>
                  )}
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "#38bdf8" }}>
                    {selectedInverter.ratedPowerKw} <small style={{ fontSize: 14 }}>kWac</small>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--green, #b8f36b)", fontWeight: 700 }}>
                    Maks: {fmt(selectedInverter.maxPowerKw, " kWac")}
                  </div>
                </div>
              </div>

              {/* Action: Edit/Delete Inverter */}
              <div style={{ display: "flex", gap: 8, marginBottom: 18, justifyContent: "flex-end" }}>
                {canEditCatalog && isHelioId(selectedInverter.id) && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled
                    title={isId ? "Penghapusan dilakukan oleh admin Sonus Studio" : "Deletion is done by a Sonus Studio admin"}
                    style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, background: "#1c1111", border: "1px solid #4a2222", color: "#f87171", opacity: 0.45, cursor: "not-allowed" }}
                  >
                    <Trash2 size={14} />
                    {isId ? "Hapus" : "Delete"}
                  </button>
                )}
              </div>

              {/* Technical Parameter Tables */}
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ background: "#080e0a", borderRadius: 6, border: "1px solid #17271c", padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#38bdf8", marginBottom: 8, textTransform: "uppercase" }}>
                    ⚡ Spesifikasi Input DC & MPPT
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 11 }}>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Tegangan DC Maks (Voc)</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{fmt(selectedInverter.maxDcVoltageV, " V")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Rentang Tegangan MPPT</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.mpptVoltageRangeV ? `${selectedInverter.mpptVoltageRangeV[0]}–${selectedInverter.mpptVoltageRangeV[1]} V` : "—"}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Jumlah MPPT</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{fmt(selectedInverter.mpptCount, " MPPT")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Input DC Total</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{selectedInverter.totalDcInputs !== undefined ? `${selectedInverter.totalDcInputs} Konektor (${fmt(selectedInverter.inputsPerMppt)}/MPPT)` : "—"}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Masuk DC Maks</span>
                      <strong style={{ fontSize: 14, color: "#edf5ef" }}>{fmt(selectedInverter.maxDcCurrentA, " A")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Efisiensi Maksimum</span>
                      <strong style={{ fontSize: 14, color: "var(--green, #b8f36b)" }}>{fmt(selectedInverter.maxEfficiencyPct, "%")} (Euro: {fmt(selectedInverter.euroEfficiencyPct, "%")})</strong>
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
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedInverter.acVoltage)}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Arus Output AC Maks</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{fmt(selectedInverter.maxAcCurrentA, " A")}</strong>
                    </div>
                    <div style={{ background: "#0e1811", padding: 8, borderRadius: 4, border: "1px solid #192a1e" }}>
                      <span style={{ color: "#8aa092", display: "block" }}>Dimensi & Berat</span>
                      <strong style={{ fontSize: 13, color: "#edf5ef" }}>{selectedInverter.dimensionsMm ? `${selectedInverter.dimensionsMm.join("×")} mm` : "—"} · {fmt(selectedInverter.weightKg, " kg")}</strong>
                    </div>
                  </div>
                </div>

                {isHelioId(selectedInverter.id) && inverterDesignGaps(selectedInverter).length > 0 && (
                  <div style={{ padding: "8px 12px", background: "#1f1a0c", borderRadius: 6, border: "1px solid #5a4a14", fontSize: 11, color: "#f5c451" }}>
                    <strong>Tidak dipakai untuk desain elektrikal otomatis:</strong> {inverterDesignGaps(selectedInverter).join(", ")} tidak ada di datasheet — cek manual.
                  </div>
                )}

                <div style={{ padding: "8px 12px", background: "#0b1510", borderRadius: 6, border: "1px solid #192d1f", fontSize: 11, color: "#8aa092", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <ShieldCheck size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                    <span><strong>Sumber Validasi:</strong> {selectedInverter.sourceRef}</span>
                  </div>
                  {(() => {
                    const pdfUrl = getDatasheetPdfUrl(`${selectedInverter.id} ${selectedInverter.model}`);
                    return pdfUrl ? (
                      <a
                        href={pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 5, border: "1px solid #344b2b", background: "#1b2e1d", color: "#b8f36b", fontSize: 11, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}
                      >
                        <FileText size={13} />
                        {isId ? "Lihat Datasheet PDF" : "Open Datasheet PDF"}
                      </a>
                    ) : (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 5, border: "1px solid #59441e", background: "#231c0e", color: "#fbbf24", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>
                        <AlertCircle size={13} />
                        {isId ? "Belum ada datasheet PDF" : "No datasheet PDF yet"}
                      </span>
                    );
                  })()}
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
                  ? isId ? "Tambah Modul PV (datasheet manual)" : "Add PV Module (manual datasheet)"
                  : isId ? "Tambah Inverter (datasheet manual)" : "Add Inverter (manual datasheet)"}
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
              <>
              <div style={{ background: "#1f1a0c", border: "1px solid #5a4a14", borderRadius: 6, padding: "8px 12px", marginBottom: 12, fontSize: 11, color: "#f5c451" }}>
                {isId
                  ? "Modul yang disimpan dari form manual akan masuk ke katalog Sonus Studio. Kosongkan kolom yang tidak ada di datasheet."
                  : "A module saved from the manual form is stored in Sonus Studio catalog. Leave blank any field not present in the datasheet."}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <FormField label={isId ? "Pabrikan" : "Manufacturer"}>
                  <input style={modalInputStyle} value={editor.form.manufacturer} onChange={(e) => updateModuleForm({ manufacturer: e.target.value })} required />
                </FormField>
                <FormField label="Model">
                  <input style={modalInputStyle} value={editor.form.model} onChange={(e) => updateModuleForm({ model: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Daya (Wp)" : "Power (Wp)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.powerWp} onChange={(e) => updateModuleForm({ powerWp: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Teknologi Sel (opsional)" : "Cell Technology (optional)"}>
                  <input style={modalInputStyle} value={editor.form.technology} onChange={(e) => updateModuleForm({ technology: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Lebar (mm)" : "Width (mm)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.widthMm} onChange={(e) => updateModuleForm({ widthMm: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Panjang (mm)" : "Height (mm)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.heightMm} onChange={(e) => updateModuleForm({ heightMm: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Ketebalan (mm)" : "Depth (mm)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.depthMm} onChange={(e) => updateModuleForm({ depthMm: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Berat (kg)" : "Weight (kg)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.weightKg} onChange={(e) => updateModuleForm({ weightKg: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Tegangan Sistem Maks (V)" : "Max System Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxSystemVoltage} onChange={(e) => updateModuleForm({ maxSystemVoltage: e.target.value })} />
                </FormField>
                <div style={{ gridColumn: "1 / -1" }}>
                  <FormField label={isId ? "URL Datasheet (http/https)" : "Datasheet URL (http/https)"}>
                    <input style={modalInputStyle} value={editor.form.datasheetUrl} onChange={(e) => updateModuleForm({ datasheetUrl: e.target.value })} />
                  </FormField>
                </div>
              </div>
              </>
            ) : (
              <>
              <div style={{ background: "#1f1a0c", border: "1px solid #5a4a14", borderRadius: 6, padding: "8px 12px", marginBottom: 12, fontSize: 11, color: "#f5c451" }}>
                {isId
                  ? "Kolom bertanda * wajib. Kosongkan kolom yang tidak ada di datasheet; tidak ada nilai bawaan."
                  : "Fields marked * are required. Leave blank any field the datasheet does not give; there are no defaults."}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <FormField label={isId ? "Pabrikan" : "Manufacturer"}>
                  <input style={modalInputStyle} value={editor.form.manufacturer} onChange={(e) => updateInverterForm({ manufacturer: e.target.value })} required />
                </FormField>
                <FormField label="Model">
                  <input style={modalInputStyle} value={editor.form.model} onChange={(e) => updateInverterForm({ model: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Daya Nominal (kWac) *" : "Rated Power (kWac) *"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.ratedPowerKw} onChange={(e) => updateInverterForm({ ratedPowerKw: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Daya AC Maks (kWac)" : "Max AC Power (kWac)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxPowerKw} onChange={(e) => updateInverterForm({ maxPowerKw: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Tegangan AC Output (V)" : "AC Output Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.vOutV} onChange={(e) => updateInverterForm({ vOutV: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Tegangan DC Maks (V)" : "Max DC Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxDcVoltageV} onChange={(e) => updateInverterForm({ maxDcVoltageV: e.target.value })} />
                </FormField>
                <FormField label="MPPT Min (V) *">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.mpptMinV} onChange={(e) => updateInverterForm({ mpptMinV: e.target.value })} required />
                </FormField>
                <FormField label="MPPT Max (V) *">
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.mpptMaxV} onChange={(e) => updateInverterForm({ mpptMaxV: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Jumlah MPPT" : "MPPT Count"}>
                  <input type="number" step="1" style={modalInputStyle} value={editor.form.mpptCount} onChange={(e) => updateInverterForm({ mpptCount: e.target.value })} />
                </FormField>
                <FormField label={isId ? "String per MPPT" : "Strings/MPPT"}>
                  <input type="number" step="1" style={modalInputStyle} value={editor.form.inputsPerMppt} onChange={(e) => updateInverterForm({ inputsPerMppt: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Arus DC Maks per MPPT (A) *" : "Max DC Current per MPPT (A) *"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.iMaxPerMpptA} onChange={(e) => updateInverterForm({ iMaxPerMpptA: e.target.value })} required />
                </FormField>
                <FormField label={isId ? "Isc Maks per MPPT (A)" : "Max Isc per MPPT (A)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.iscMaxPerMpptA} onChange={(e) => updateInverterForm({ iscMaxPerMpptA: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Tegangan DC Nominal (V)" : "Nominal DC Voltage (V)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.nominalDcVoltageV} onChange={(e) => updateInverterForm({ nominalDcVoltageV: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Efisiensi Maks (%)" : "Max Efficiency (%)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.maxEfficiencyPct} onChange={(e) => updateInverterForm({ maxEfficiencyPct: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Efisiensi Euro (%)" : "Euro Efficiency (%)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.euroEfficiencyPct} onChange={(e) => updateInverterForm({ euroEfficiencyPct: e.target.value })} />
                </FormField>
                <FormField label={isId ? "Berat (kg)" : "Weight (kg)"}>
                  <input type="number" step="any" style={modalInputStyle} value={editor.form.weightKg} onChange={(e) => updateInverterForm({ weightKg: e.target.value })} />
                </FormField>
                <div style={{ gridColumn: "1 / -1" }}>
                  <FormField label={isId ? "URL Datasheet (http/https)" : "Datasheet URL (http/https)"}>
                    <input style={modalInputStyle} value={editor.form.datasheetUrl} onChange={(e) => updateInverterForm({ datasheetUrl: e.target.value })} />
                  </FormField>
                </div>
              </div>
              </>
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
                {saving ? (isId ? "Menyimpan..." : "Saving...") : (isId ? "Simpan ke Katalog" : "Save to Catalog")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
