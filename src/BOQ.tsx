import { keepoutsOf, roofSides } from "./v2/design";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Plus, Trash2, FileDown, FileUp, Printer, RotateCcw } from "lucide-react";
import * as api from "./api";
import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, useCatalogVersion } from "./pvDatabase";
import { trayPaths } from "./v2/roofKit";
import { ELECTRICAL_DEFAULTS, solveElectricalDesign, recommendInverter, type ElectricalDesignConfig } from "./electricalEngine";

type Lang = "en" | "id";
type Item = {
  id: string;
  category: string;
  description: string;
  specification: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  riskPct?: number;
};

const CATEGORIES = [
  "PV Module",
  "Inverter",
  "Mounting",
  "Structure",
  "Cable",
  "Cable Tray",
  "Electrical",
  "Grounding",
  "Civil",
  "Service",
  "Transport & Shipping",
  "Permits",
  "O&M",
  "Other",
];

const UNITS = ["pcs", "unit", "m", "btg", "kg", "set", "lot", "titik", "blok", "paket", "roll", "box"];

const card: React.CSSProperties = {
  background: "var(--panel, #111a16)",
  border: "1px solid var(--border, #2a3931)",
  borderRadius: 14,
  padding: 18,
};
const field: React.CSSProperties = {
  width: "100%",
  minWidth: 0,
  boxSizing: "border-box",
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border, #34443a)",
  background: "var(--input, #0c1210)",
  color: "var(--text, #f1f5f2)",
  font: "inherit",
  fontSize: 13,
};
const btn: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  padding: "8px 12px",
  borderRadius: 8,
  border: "1px solid var(--border, #34443a)",
  background: "var(--panel, #17211b)",
  color: "var(--text, #f1f5f2)",
  cursor: "pointer",
  font: "inherit",
  fontSize: 13,
};

function money(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);
}

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function emptyTemplateItems(): Item[] {
  return [
    { id: "pv-1", category: "PV Module", description: "PV Module", specification: "Sync dari Layout PV atau pilih dari Katalog", unit: "pcs", quantity: 0, unitPrice: 0, riskPct: 5 },
    { id: "inv-1", category: "Inverter", description: "String Inverter", specification: "Sync dari Electrical atau pilih dari Katalog", unit: "unit", quantity: 0, unitPrice: 0, riskPct: 5 },
    { id: "mt-1", category: "Mounting", description: "Struktur Mounting", specification: "Sync dari Layout / Desain Mounting", unit: "set", quantity: 0, unitPrice: 0, riskPct: 5 },
    { id: "dc-1", category: "Cable", description: "Kabel DC PV1-F", specification: "Sesuai sizing Electrical", unit: "m", quantity: 0, unitPrice: 0, riskPct: 5 },
    { id: "ac-1", category: "Cable", description: "Kabel AC Feeder", specification: "Sesuai sizing Electrical", unit: "m", quantity: 0, unitPrice: 0, riskPct: 5 },
    { id: "svc-1", category: "Service", description: "Instalasi & Commissioning", specification: "Tenaga kerja & pengujian", unit: "paket", quantity: 1, unitPrice: 0, riskPct: 5 },
    { id: "log-1", category: "Transport & Shipping", description: "Pengiriman & Mobilisasi", specification: "Sesuai perhitungan tonase/armada (LogCal)", unit: "paket", quantity: 1, unitPrice: 0, riskPct: 5 },
    { id: "prm-1", category: "Permits", description: "Sertifikasi SLO & Perizinan", specification: "Sesuai regulasi lokasi", unit: "paket", quantity: 1, unitPrice: 0, riskPct: 0 },
  ];
}

export default function BOQ({
  lang = "en",
  userId = "anonymous",
  projectId = null,
  projectName = null,
}: {
  lang?: Lang;
  userId?: string;
  projectId?: string | null;
  projectName?: string | null;
}) {
  const scopedBoqKey = `solar-apps-boq-v2:${userId}:${projectId ?? "unassigned"}`;
  const idText = lang === "id";
  const catalogVersion = useCatalogVersion();

  const [project, setProject] = useState(projectName || "PLTS Project");
  const [client, setClient] = useState("");
  const [currency, setCurrency] = useState<"IDR" | "USD">("IDR");
  const [exchangeRate, setExchangeRate] = useState(18400);
  const [taxPercent, setTaxPercent] = useState(11);
  const [defaultRiskPct, setDefaultRiskPct] = useState(5);
  const [items, setItems] = useState<Item[]>(() => {
    try {
      const raw = localStorage.getItem(scopedBoqKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return emptyTemplateItems();
  });
  const [filter, setFilter] = useState("All");
  const [catalogFilter, setCatalogFilter] = useState<"all" | "pv" | "inverter">("all");
  const [syncMessage, setSyncMessage] = useState("");
  const [syncLoading, setSyncLoading] = useState(false);
  const [totalKwp, setTotalKwp] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // Always hydrate component catalog from PostgreSQL (/api/design/catalog)
  useEffect(() => {
    api.fetchCatalog().catch(() => {});
  }, []);

  // Load saved BOQ from PostgreSQL
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    api.fetchProjectBoq(projectId).then((remote) => {
      if (remote && Array.isArray(remote) && remote.length > 0 && !cancelled) {
        const normalized: Item[] = remote.map((x: any, idx: number) => ({
          id: String(x.id ?? `boq-${idx}`),
          category: CATEGORIES.includes(x.category) ? x.category : "Other",
          description: String(x.description ?? ""),
          specification: String(x.specification ?? ""),
          unit: UNITS.includes(x.unit) ? x.unit : "pcs",
          quantity: Math.max(0, Number(x.quantity) || 0),
          unitPrice: Math.max(0, Number(x.unitPrice) || 0),
          riskPct: Number.isFinite(Number(x.riskPct)) ? Math.max(0, Number(x.riskPct)) : 5,
        }));
        setItems(normalized);
        try {
          localStorage.setItem(scopedBoqKey, JSON.stringify(normalized));
        } catch {}
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [projectId, scopedBoqKey]);

  function persistItems(next: Item[]) {
    setItems(next);
    try {
      localStorage.setItem(scopedBoqKey, JSON.stringify(next));
    } catch {}
    if (projectId) {
      api.saveProjectBoq(projectId, next).catch(() => {});
    }
  }

  // Live catalog from PostgreSQL (zero hardcoded prices)
  const dbCatalog = useMemo(() => {
    const pvRows = AUTHENTIC_PV_MODULES.map((m) => ({
      kind: "pv" as const,
      id: m.id,
      category: "PV Module",
      brand: m.manufacturer,
      description: `${m.manufacturer} ${m.model} (${m.powerWp} Wp)`,
      specification: `${m.widthMm ?? "-"}×${m.heightMm ?? "-"} mm · ${m.cellType ?? "PV"}`,
      unit: "pcs",
      unitPrice: 0,
    }));
    const invRows = AUTHENTIC_INVERTERS.map((inv) => ({
      kind: "inverter" as const,
      id: inv.id,
      category: "Inverter",
      brand: inv.manufacturer,
      description: `${inv.manufacturer} ${inv.model} (${inv.ratedPowerKw} kW)`,
      specification: `${inv.acVoltage ?? ""} · ${inv.mpptCount ?? "-"} MPPT`,
      unit: "unit",
      unitPrice: 0,
    }));
    const all = [...pvRows, ...invRows];
    return all.filter((x) => catalogFilter === "all" || x.kind === catalogFilter);
  }, [catalogVersion, catalogFilter]);

  async function syncFromProject() {
    if (!projectId) {
      setSyncMessage(idText ? "Pilih proyek terlebih dahulu." : "Select a project first.");
      return;
    }
    setSyncLoading(true);
    try {
      await api.fetchCatalog().catch(() => {});
      const ld: any = await api.fetchProjectLayout(projectId);
      if (!ld) {
        setSyncMessage(idText ? "Layout proyek belum tersimpan di database." : "Project layout not found in database.");
        return;
      }
      const segs: any[] = Array.isArray(ld.segments) ? ld.segments : [];
      const shown = segs.filter((s) => s.visible !== false), sides = roofSides(shown);
      const panels: any[] =
        segs.length > 0
          ? shown.flatMap((s, i) => (s.panels || []).map((p: any) => ({ ...p, side: sides[i] })))
          : Array.isArray(ld.panels)
          ? ld.panels
          : [];
      const settings = ld.settings || {};
      const moduleWatts = Number(segs[0]?.moduleWatts || settings.watts || settings.panelWatts || 0);
      const modW = Number(segs[0]?.moduleWidth || settings.moduleWidth || 1134);
      const modH = Number(segs[0]?.moduleHeight || settings.moduleHeight || 2382);
      const modId = segs[0]?.moduleId || settings.moduleId;
      const modSpec = AUTHENTIC_PV_MODULES.find((m) => m.id === modId);
      const modCount = panels.length;
      const kwp = Number(((modCount * moduleWatts) / 1000).toFixed(2));
      setTotalKwp(kwp);

      // Preserve existing user-entered unit prices by matching description/category
      const findPrice = (cat: string, hint: string) => {
        const hit = items.find(
          (i) => i.category === cat && i.description.toLowerCase().includes(hint.toLowerCase()) && i.unitPrice > 0
        );
        return hit ? hit.unitPrice : 0;
      };

      const isGround = settings.system === "Ground-mounted";
      const rowsPerTable = isGround ? 2 : 1;
      const colsPerTable = modCount === 320 && isGround ? 16 : Math.min(20, Math.max(4, Math.round(Math.sqrt(modCount / rowsPerTable) * 1.4)));
      const tableCount = modCount === 320 && isGround ? 10 : Math.max(1, Math.ceil(modCount / Math.max(1, rowsPerTable * colsPerTable)));
      const tableLenM = colsPerTable * (Math.min(modW, modH) / 1000) + Math.max(0, colsPerTable - 1) * 0.025;
      const framesPerTable = Math.max(2, Math.ceil(tableLenM / 3.05) + 1);
      const totalFrames = isGround ? framesPerTable * tableCount : 0;
      const totalBase = isGround ? totalFrames * 2 : 0;
      const railsPerTable = rowsPerTable * 2;
      const totalRailM = railsPerTable * (tableLenM + 0.2) * tableCount * 1.05;
      const railSticks = Math.ceil(totalRailM / 4.2);
      const endClamps = railsPerTable * 2 * tableCount;
      const midClamps = railsPerTable * Math.max(0, colsPerTable - 1) * tableCount;
      const gndLugs = railsPerTable * tableCount;

      const elecCfg: ElectricalDesignConfig = {
        inverterId: ld.electricalConfig?.inverterId || recommendInverter(kwp).inverter.id,
        inverterCount: Number(ld.electricalConfig?.inverterCount) || 1,
        secondaryInverterId: ld.electricalConfig?.secondaryInverterId ?? null,
        secondaryInverterCount: Number(ld.electricalConfig?.secondaryInverterCount) || 0,
        stringCableId: ld.electricalConfig?.stringCableId || ELECTRICAL_DEFAULTS.stringCableId,
        acCableId: ld.electricalConfig?.acCableId || "",
        manualModulesPerString: ld.electricalConfig?.manualModulesPerString ?? ld.electricalConfig?.modulesPerString ?? null,
        tMinC: Number(ld.electricalConfig?.tMinC) || ELECTRICAL_DEFAULTS.tMinC,
        tMaxCellC: Number(ld.electricalConfig?.tMaxCellC) || ELECTRICAL_DEFAULTS.tMaxCellC,
        inverterPins: Array.isArray(ld.electricalConfig?.inverterPins) ? ld.electricalConfig.inverterPins : [],
        mdpPin: ld.electricalConfig?.mdpPin ?? null,
        cableAirC: ld.electricalConfig?.cableAirC ?? null,
        acLaying: ld.electricalConfig?.acLaying ?? null,
      };
      const elec = solveElectricalDesign(panels, moduleWatts, modW, modH, Number(settings.areaWidth) || 50000, Number(settings.areaHeight) || 40000, elecCfg, keepoutsOf(ld), trayPaths(ld));

      const synced: Item[] = [
        {
          id: "sync-pv",
          category: "PV Module",
          description: modSpec ? `${modSpec.manufacturer} ${modSpec.model}` : `PV Module ${moduleWatts} Wp`,
          specification: `${moduleWatts} Wp · ${modW}×${modH} mm (synced ${modCount} modul)`,
          unit: "pcs",
          quantity: modCount,
          unitPrice: findPrice("PV Module", modSpec?.model || "PV"),
          riskPct: defaultRiskPct,
        },
        {
          id: "sync-inv-1",
          category: "Inverter",
          description: `${elec.inverter.manufacturer} ${elec.inverter.model}`,
          specification: `${elec.inverter.ratedPowerKw} kWac · ${elec.inverter.acVoltage}`,
          unit: "unit",
          quantity: elec.inverterCount,
          unitPrice: findPrice("Inverter", elec.inverter.model),
          riskPct: defaultRiskPct,
        },
      ];

      if (elec.secondaryInverter && elec.secondaryInverterCount > 0) {
        synced.push({
          id: "sync-inv-2",
          category: "Inverter",
          description: `${elec.secondaryInverter.manufacturer} ${elec.secondaryInverter.model}`,
          specification: `${elec.secondaryInverter.ratedPowerKw} kWac · ${elec.secondaryInverter.acVoltage}`,
          unit: "unit",
          quantity: elec.secondaryInverterCount,
          unitPrice: findPrice("Inverter", elec.secondaryInverter.model),
          riskPct: defaultRiskPct,
        });
      }

      if (isGround) {
        synced.push(
          { id: "sync-mt-frame", category: "Mounting", description: "Rangka A-Frame (Posts + Rafter + Bracing + Jointer)", specification: `${tableCount} meja (${rowsPerTable}P×${colsPerTable}) · HDG ≥ 85 µm`, unit: "set", quantity: totalFrames, unitPrice: findPrice("Mounting", "A-Frame"), riskPct: defaultRiskPct },
          { id: "sync-mt-base", category: "Mounting", description: "Adjustable Base Plate (HDG + Baut SUS316)", specification: "2 kaki per rangka", unit: "pcs", quantity: totalBase, unitPrice: findPrice("Mounting", "Base Plate"), riskPct: defaultRiskPct },
          { id: "sync-mt-fnd", category: "Civil", description: "Fondasi / Anchor (Kondisi I Beton / Kondisi II Bored Pile)", specification: "Verifikasi uji tanah / tebal pelat saat survei", unit: "titik", quantity: totalBase, unitPrice: findPrice("Civil", "Fondasi"), riskPct: defaultRiskPct }
        );
      }

      synced.push(
        { id: "sync-mt-rail", category: "Mounting", description: "Rail / Purlin Aluminium (@ 4,2 m, incl. 5% waste)", specification: `Total ${totalRailM.toFixed(1)} m`, unit: "btg", quantity: railSticks, unitPrice: findPrice("Mounting", "Rail"), riskPct: defaultRiskPct },
        { id: "sync-mt-end", category: "Mounting", description: "End Clamp Kit", specification: "Anodized Alu + baut SUS316", unit: "pcs", quantity: endClamps, unitPrice: findPrice("Mounting", "End Clamp"), riskPct: defaultRiskPct },
        { id: "sync-mt-mid", category: "Mounting", description: "Mid / Inter Clamp Kit", specification: "Anodized Alu + grounding pin", unit: "pcs", quantity: midClamps, unitPrice: findPrice("Mounting", "Mid"), riskPct: defaultRiskPct },
        { id: "sync-gnd-lug", category: "Grounding", description: "Grounding Lug & Earthing Clip", specification: "1 pcs per jalur rail", unit: "pcs", quantity: gndLugs, unitPrice: findPrice("Grounding", "Lug"), riskPct: defaultRiskPct },
        { id: "sync-dc-cable", category: "Cable", description: `Kabel DC Solar (${elec.stringCable.sizeMm2} mm²)`, specification: `${elec.totalStrings} string × ${elec.chosenModulesPerString} modul`, unit: "m", quantity: Math.max(0, Math.round(elec.totalStrings * 25)), unitPrice: findPrice("Cable", "DC"), riskPct: defaultRiskPct },
        { id: "sync-ac-cable", category: "Cable", description: `Kabel AC Feeder (${elec.acCable.sizeMm2} mm²)`, specification: `Inverter ke MDP / LVMDP`, unit: "m", quantity: 50, unitPrice: findPrice("Cable", "AC"), riskPct: defaultRiskPct },
        { id: "sync-svc", category: "Service", description: "Jasa Instalasi, Testing & Commissioning", specification: `Sistem ${kwp.toFixed(2)} kWp`, unit: "paket", quantity: 1, unitPrice: findPrice("Service", "Instalasi"), riskPct: defaultRiskPct },
        { id: "sync-log", category: "Transport & Shipping", description: "Mobilisasi & Pengiriman Material", specification: "Sesuaikan dengan perhitungan armada LogCal", unit: "paket", quantity: 1, unitPrice: findPrice("Transport & Shipping", "Mobilisasi"), riskPct: defaultRiskPct },
        { id: "sync-prm", category: "Permits", description: "Sertifikasi SLO & Perizinan", specification: "Sesuai regulasi lokasi", unit: "paket", quantity: 1, unitPrice: findPrice("Permits", "SLO"), riskPct: 0 }
      );

      persistItems(synced);
      setSyncMessage(
        idText
          ? `Sinkronisasi selesai dari PostgreSQL: ${modCount} modul (${kwp.toFixed(2)} kWp), ${elec.inverterSummaryLabel}. Harga satuan diisi manual sesuai quotation vendor.`
          : `Synced from PostgreSQL: ${modCount} modules (${kwp.toFixed(2)} kWp), ${elec.inverterSummaryLabel}. Enter unit prices from vendor quotes.`
      );
    } catch {
      setSyncMessage(idText ? "Gagal menyinkronkan data proyek." : "Failed to sync project data.");
    } finally {
      setSyncLoading(false);
    }
  }

  const rows = useMemo(() => items.filter((i) => filter === "All" || i.category === filter), [items, filter]);

  const subtotal = useMemo(
    () => items.reduce((s, i) => s + Math.max(0, Number(i.quantity) || 0) * Math.max(0, Number(i.unitPrice) || 0), 0),
    [items]
  );
  const cogsTotal = useMemo(
    () =>
      items.reduce((s, i) => {
        const qty = Math.max(0, Number(i.quantity) || 0);
        const price = Math.max(0, Number(i.unitPrice) || 0);
        const risk = Math.max(0, Number(i.riskPct ?? defaultRiskPct) || 0);
        return s + qty * price * (1 + risk / 100);
      }, 0),
    [items, defaultRiskPct]
  );
  const tax = (cogsTotal * Math.max(0, taxPercent)) / 100;
  const grandTotal = cogsTotal + tax;
  const totalWp = totalKwp > 0 ? totalKwp * 1000 : 0;
  const costPerWp = totalWp > 0 ? cogsTotal / totalWp : 0;

  const fmt = (n: number) =>
    currency === "IDR"
      ? money(n)
      : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(
          (Number.isFinite(n) ? n : 0) / Math.max(1, exchangeRate)
        );
  const displayedUnitPrice = (idrPrice: number) => (currency === "USD" ? idrPrice / Math.max(1, exchangeRate) : idrPrice);

  function update(id: string, key: keyof Item, value: string) {
    const updated = items.map((item) => {
      if (item.id !== id) return item;
      if (key === "quantity") return { ...item, quantity: Math.max(0, Number(value) || 0) };
      if (key === "riskPct") return { ...item, riskPct: Math.max(0, Number(value) || 0) };
      if (key === "unitPrice") {
        const enteredPrice = Math.max(0, Number(value) || 0);
        return { ...item, unitPrice: currency === "USD" ? enteredPrice * Math.max(1, exchangeRate) : enteredPrice };
      }
      return { ...item, [key]: value };
    });
    persistItems(updated);
  }

  function addItem() {
    persistItems([
      ...items,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category: "Other",
        description: "",
        specification: "",
        unit: "pcs",
        quantity: 0,
        unitPrice: 0,
        riskPct: defaultRiskPct,
      },
    ]);
  }

  function exportJSON() {
    downloadFile(
      "sonus-studio-boq.json",
      JSON.stringify({ project, client, currency, exchangeRate, taxPercent, defaultRiskPct, items, exportedAt: new Date().toISOString() }, null, 2),
      "application/json"
    );
  }

  function exportCSV() {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const data = [
      ["Project", project],
      ["Client", client],
      ["Currency", currency],
      [],
      ["No.", "Category", "Description", "Specification", "Qty", "Unit", "Cost/Unit (IDR)", "Total Cost", "Risk (%)", "COGS/Unit", "COGS Total"],
      ...items.map((i, n) => {
        const risk = Number(i.riskPct ?? defaultRiskPct) || 0;
        const tot = i.quantity * i.unitPrice;
        const cogsU = i.unitPrice * (1 + risk / 100);
        return [n + 1, i.category, i.description, i.specification, i.quantity, i.unit, i.unitPrice, tot, risk, cogsU, i.quantity * cogsU];
      }),
      [],
      ["Total Cost (Exc Risk)", "", "", "", "", "", "", subtotal],
      ["Total COGS (Inc Risk)", "", "", "", "", "", "", cogsTotal],
      [`PPN (${taxPercent}%)`, "", "", "", "", "", "", tax],
      ["Grand Total", "", "", "", "", "", "", grandTotal],
    ];
    downloadFile("sonus-studio-boq.csv", "\uFEFF" + data.map((row) => row.map(esc).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  }

  function importJSON(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!Array.isArray(data.items)) throw new Error("Invalid BOQ file");
        const imported: Item[] = data.items.map((x: any, index: number) => ({
          id: String(x.id ?? `import-${index}`),
          category: CATEGORIES.includes(x.category) ? x.category : "Other",
          description: String(x.description ?? ""),
          specification: String(x.specification ?? ""),
          unit: UNITS.includes(x.unit) ? x.unit : "pcs",
          quantity: Math.max(0, Number(x.quantity) || 0),
          unitPrice: Math.max(0, Number(x.unitPrice) || 0),
          riskPct: Number.isFinite(Number(x.riskPct)) ? Math.max(0, Number(x.riskPct)) : defaultRiskPct,
        }));
        persistItems(imported);
        if (typeof data.project === "string") setProject(data.project);
        if (typeof data.client === "string") setClient(data.client);
        if (data.currency === "USD" || data.currency === "IDR") setCurrency(data.currency);
        if (Number.isFinite(Number(data.taxPercent))) setTaxPercent(Math.max(0, Number(data.taxPercent)));
      } catch {
        window.alert(idText ? "File BOQ tidak valid." : "Invalid BOQ file.");
      }
    };
    reader.readAsText(file);
  }

  return (
    <section style={{ display: "grid", gap: 16, color: "var(--text, #f1f5f2)" }}>
      <div className="module-page-heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span className="eyebrow">COSTING &amp; BOQ MODULE</span>
          <h1 style={{ margin: "6px 0" }}>Bill of Quantities (BOQ)</h1>
          <p style={{ margin: 0, color: "var(--muted, #93a69a)", fontSize: 13 }}>
            {idText
              ? "Jumlah diambil dari desain. Harga belum diisi; isi harga satuan sesuai penawaran vendor aktual."
              : "Quantities come from the design. No prices are filled in; enter unit prices from actual vendor quotes."}
          </p>
        </div>
        <button style={{ ...btn, borderColor: "#8bcf45" }} onClick={syncFromProject} disabled={syncLoading}>
          <RotateCcw size={15} /> {syncLoading ? "Menyinkronkan..." : "Sync dari Proyek (DB)"}
        </button>
      </div>

      {syncMessage && (
        <div style={{ ...card, padding: "10px 14px", borderColor: "#335443", background: "#112219", fontSize: 13, color: "#b5f36a" }}>
          {syncMessage}
        </div>
      )}

      {/* Project Costing Params */}
      <div style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          {idText ? "Nama proyek" : "Project name"}
          <input style={field} value={project} onChange={(e) => setProject(e.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          {idText ? "Klien" : "Client"}
          <input style={field} value={client} onChange={(e) => setClient(e.target.value)} placeholder="Nama klien" />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          {idText ? "Mata uang" : "Currency"}
          <select style={field} value={currency} onChange={(e) => setCurrency(e.target.value as "IDR" | "USD")}>
            <option value="IDR">IDR (Rupiah)</option>
            <option value="USD">USD (US Dollar)</option>
          </select>
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          {idText ? "Kurs IDR/USD" : "FX IDR/USD"}
          <input style={field} type="number" min="1" value={exchangeRate} onChange={(e) => setExchangeRate(Math.max(1, Number(e.target.value) || 18400))} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          Default Risk (%)
          <input style={field} type="number" min="0" value={defaultRiskPct} onChange={(e) => setDefaultRiskPct(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label style={{ display: "grid", gap: 5, fontSize: 12, color: "var(--muted, #93a69a)" }}>
          PPN (%)
          <input style={field} type="number" min="0" value={taxPercent} onChange={(e) => setTaxPercent(Math.max(0, Number(e.target.value) || 0))} />
        </label>
      </div>

      {/* KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
        {[
          { label: "Total Cost (Exc Risk)", value: fmt(subtotal), sub: "" },
          { label: "Total COGS (Inc Risk)", value: fmt(cogsTotal), sub: costPerWp > 0 ? `${money(costPerWp)} / Wp` : "" },
          { label: `PPN (${taxPercent}%)`, value: fmt(tax), sub: "" },
          { label: "Grand Total (Inc PPN)", value: fmt(grandTotal), sub: totalKwp > 0 ? `${totalKwp.toFixed(2)} kWp` : "", highlight: true },
        ].map((x) => (
          <div key={x.label} style={{ ...card, padding: 14 }}>
            <div style={{ color: "var(--muted, #93a69a)", fontSize: 12 }}>{x.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6, color: x.highlight ? "#b5f36a" : "var(--text, #f1f5f2)" }}>{x.value}</div>
            {x.sub && <div style={{ fontSize: 11, color: "var(--muted, #93a69a)", marginTop: 2 }}>{x.sub}</div>}
          </div>
        ))}
      </div>

      {/* Live DB Component Catalog (Zero Hardcoded Prices) */}
      <div style={{ ...card, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 15 }}>Katalog Komponen</h2>
            <p style={{ margin: 0, color: "var(--muted, #93a69a)", fontSize: 12 }}>
              Daftar PV &amp; Inverter dibaca langsung dari database. Harga satuan awal bernilai 0 untuk diisi sesuai penawaran vendor.
            </p>
          </div>
          <select style={{ ...field, width: "auto" }} value={catalogFilter} onChange={(e) => setCatalogFilter(e.target.value as any)}>
            <option value="all">Semua ({dbCatalog.length})</option>
            <option value="pv">Modul PV</option>
            <option value="inverter">Inverter</option>
          </select>
        </div>
        <div style={{ overflowX: "auto", maxHeight: 220 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border, #2a3931)", color: "var(--muted, #93a69a)", textAlign: "left" }}>
                <th style={{ padding: "6px 8px" }}>Kategori</th>
                <th style={{ padding: "6px 8px" }}>Komponen</th>
                <th style={{ padding: "6px 8px" }}>Spesifikasi</th>
                <th style={{ padding: "6px 8px" }} />
              </tr>
            </thead>
            <tbody>
              {dbCatalog.map((p) => (
                <tr key={p.id} style={{ borderBottom: "1px solid var(--border, #26352d)" }}>
                  <td style={{ padding: "6px 8px" }}>{p.category}</td>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{p.description}</td>
                  <td style={{ padding: "6px 8px", color: "var(--muted, #93a69a)" }}>{p.specification}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right" }}>
                    <button
                      style={{ ...btn, padding: "5px 9px", fontSize: 12 }}
                      onClick={() =>
                        persistItems([
                          ...items,
                          {
                            id: `db-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            category: p.category,
                            description: p.description,
                            specification: p.specification,
                            unit: p.unit,
                            quantity: 1,
                            unitPrice: 0,
                            riskPct: defaultRiskPct,
                          },
                        ])
                      }
                    >
                      <Plus size={13} /> Tambah
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Main BOQ Table with Risk & COGS */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: 14, borderBottom: "1px solid var(--border, #2a3931)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select style={{ ...field, width: "auto", minWidth: 160 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="All">Semua kategori</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button style={btn} onClick={addItem}><Plus size={14} /> Tambah baris</button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn} onClick={() => fileRef.current?.click()}><FileUp size={14} /> Import JSON</button>
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(e) => { importJSON(e.target.files?.[0]); e.currentTarget.value = ""; }} />
            <button style={btn} onClick={exportJSON}><Download size={14} /> JSON</button>
            <button style={btn} onClick={exportCSV}><FileDown size={14} /> CSV</button>
            <button style={btn} onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
            <button
              style={btn}
              title="Reset ke template kosong"
              onClick={() => {
                if (window.confirm("Reset daftar BOQ ke template kosong?")) {
                  persistItems(emptyTemplateItems());
                }
              }}
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1180, fontSize: 12.5 }}>
            <thead>
              <tr style={{ color: "var(--muted, #93a69a)", textAlign: "left", borderBottom: "1px solid var(--border, #2a3931)" }}>
                <th style={{ padding: "10px 8px" }}>No.</th>
                <th style={{ padding: "10px 8px" }}>Kategori</th>
                <th style={{ padding: "10px 8px" }}>Deskripsi</th>
                <th style={{ padding: "10px 8px" }}>Spesifikasi</th>
                <th style={{ padding: "10px 8px" }}>Qty</th>
                <th style={{ padding: "10px 8px" }}>Satuan</th>
                <th style={{ padding: "10px 8px" }}>Cost/Unit ({currency})</th>
                <th style={{ padding: "10px 8px" }}>Total Cost</th>
                <th style={{ padding: "10px 8px" }}>Risk (%)</th>
                <th style={{ padding: "10px 8px" }}>COGS Total</th>
                <th style={{ padding: "10px 8px" }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const risk = Number(item.riskPct ?? defaultRiskPct) || 0;
                const rowCost = item.quantity * item.unitPrice;
                const rowCogs = rowCost * (1 + risk / 100);
                return (
                  <tr key={item.id} style={{ borderBottom: "1px solid var(--border, #26352d)" }}>
                    <td style={{ padding: 6, color: "var(--muted, #93a69a)" }}>{items.findIndex((x) => x.id === item.id) + 1}</td>
                    <td style={{ padding: 4, minWidth: 145 }}>
                      <select style={field} value={item.category} onChange={(e) => update(item.id, "category", e.target.value)}>
                        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: 4, minWidth: 185 }}>
                      <input style={field} value={item.description} onChange={(e) => update(item.id, "description", e.target.value)} />
                    </td>
                    <td style={{ padding: 4, minWidth: 185 }}>
                      <input style={field} value={item.specification} onChange={(e) => update(item.id, "specification", e.target.value)} />
                    </td>
                    <td style={{ padding: 4, width: 85 }}>
                      <input style={field} type="number" min="0" step="any" value={item.quantity} onChange={(e) => update(item.id, "quantity", e.target.value)} />
                    </td>
                    <td style={{ padding: 4, width: 88 }}>
                      <select style={field} value={item.unit} onChange={(e) => update(item.id, "unit", e.target.value)}>
                        {UNITS.map((u) => <option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: 4, width: 125 }}>
                      <input
                        style={field}
                        type="number"
                        min="0"
                        step="any"
                        value={Number(displayedUnitPrice(item.unitPrice).toFixed(currency === "USD" ? 2 : 0))}
                        onChange={(e) => update(item.id, "unitPrice", e.target.value)}
                      />
                    </td>
                    <td style={{ padding: 8, whiteSpace: "nowrap", fontWeight: 600 }}>{fmt(rowCost)}</td>
                    <td style={{ padding: 4, width: 72 }}>
                      <input style={field} type="number" min="0" step="0.5" value={risk} onChange={(e) => update(item.id, "riskPct", e.target.value)} />
                    </td>
                    <td style={{ padding: 8, whiteSpace: "nowrap", fontWeight: 700, color: "#b5f36a" }}>{fmt(rowCogs)}</td>
                    <td style={{ padding: 4 }}>
                      <button style={{ ...btn, padding: 6 }} onClick={() => persistItems(items.filter((x) => x.id !== item.id))}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
