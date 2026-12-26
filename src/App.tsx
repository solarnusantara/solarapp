import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { layoutScale } from "./v2/cad/planFit";
import * as api from "./api";
import type { Project, SonusUser } from "./api";
import PVLayout from "./PVLayout";
import PVLayout3D from "./PVLayout3D";
import { siteCoords } from "./v2/design";
import StringCalculator from "./StringCalculator";
import InverterConfiguration from "./InverterConfiguration";
import CableSizing from "./CableSizing";
import ProtectionGrounding from "./ProtectionGrounding";
import StructuralDesign from "./StructuralDesign";
import CADDrawings from "./CADDrawings";
import TraySizing from "./TraySizing";
import BreakerSizing from "./BreakerSizing";
import MountingDesign from "./MountingDesign";
import SurveyReport from "./SurveyReport";
import EngineeringReport from "./EngineeringReport";
import ComponentLibrary from "./ComponentLibrary";
import AdminStudio from "./AdminStudio";
import ErrorBoundary from "./ErrorBoundary";
import { EngineBadge, EngineSwitch, StringingPanel, WireSchedulePanel, ProtectionPanel, DrawingsPanel } from "./engine/EngineElectrical";
import BOQ from "./BOQ";
import EconomicsDesign from "./EconomicsDesign";
import PowerCalculator from "./PowerCalculator";
import ProjectLocationPicker from "./ProjectLocationPicker";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Box, Cable,
  Calculator, Check, ChevronDown, CircleHelp, ClipboardList, CloudSun,
  Command, Database, FileText, FolderOpen, Gauge, Globe,
  Grid2X2, Layers3, LayoutDashboard, Menu, Plus, Search,
  Settings2, ShieldCheck, Sun, TrendingUp, X, Zap, Trash2, Maximize2, Minimize2,
  ExternalLink, LogOut, Pencil, MapPin, AlertTriangle, PanelLeftClose, PanelLeftOpen
} from "lucide-react";

import { readUi } from "./v2/flag";
import { moduleFor, stepOf, type ModuleId } from "./v2/steps";
import { Empty } from "./v2/ui";
import { ClashBanner } from "./collab/Peers";
import { Footer as V2Footer, Header as V2Header, Tabs as V2Tabs } from "./v2/Shell";
import { Dual } from "./v2/Dual";
import { useStudioData } from "./v2/useStudioData";
import { loadAccount, useAccount } from "./v2/account";
import { v2Screen } from "./v2/screens";
import { withTransition } from "./v2/transition";
import "./v2/v2.css";
import "./v2/motion.css";

type Lang = "id" | "en";
const UI = readUi();

const copy = {
  id: {
    workspace: "RUANG KERJA", tools: "ALAT ENGINEERING", dashboard: "Dasbor", projects: "Proyek",
    layout: "Layout PV 2D", electrical: "Desain Elektrikal", structure: "Desain Struktur", cad: "CAD & Gambar",
    boq: "Bill of Quantities", settings: "Pengaturan", search: "Cari proyek, modul...", welcome: "Studio Engineering PLTS SonusID",
    subtitle: "Desain 2D/3D, sizing kabel, string, kalkulasi struktur & BoQ siap eksekusi.", newProject: "Proyek Baru", overview: "Ringkasan Desain",
    allProjects: "Semua Proyek", capacity: "Total Kapasitas", active: "Proyek Aktif", modules: "Modul Tersedia",
    completion: "Penyelesaian Proyek", recent: "Proyek EPC Terbaru", project: "Proyek", type: "Jenis Sistem", status: "Status",
    power: "Kapasitas", updated: "Diperbarui", action: "Aksi", open: "Buka Studio", viewAll: "Lihat semua",
    quick: "Akses Cepat", quickDesc: "Lanjutkan alur kerja engineering", rooftop: "PLTS Atap (Rooftop)", ground: "Ground-mounted",
    strings: "Konfigurasi String", materials: "Material Takeoff", createTitle: "Buat Proyek Desain Baru",
    projectName: "Nama proyek", projectType: "Jenis sistem", capacityKwp: "Kapasitas (kWp)", cancel: "Batal", create: "Simpan & Buka",
    namePlaceholder: "mis. PLTS Rooftop Pabrik Cikarang 500 kWp", empty: "Belum ada proyek desain.", language: "Bahasa",
    planning: "Perencanaan", progress: "Sedang Berjalan", completed: "Selesai", notifications: "Notifikasi",
    ready: "Ruang Kerja SonusID", readyDesc: "Terintegrasi langsung dengan database ERP Sonus", newProjectDesc: "Mulai kalkulasi desain PLTS baru",
    back: "Kembali ke Dasbor", placeholder: "Modul ini masih dalam tahap finalisasi integrasi.",
    roadmap: "Integrasi ERP Sonus", roadmapDesc: "Data BoQ dapat langsung dikonversi menjadi draft Purchase Request SCM.",
  },
  en: {
    workspace: "WORKSPACE", tools: "ENGINEERING TOOLS", dashboard: "Dashboard", projects: "Projects",
    layout: "PV Layout 2D", electrical: "Electrical Design", structure: "Structural Design", cad: "CAD & Drawings",
    boq: "Bill of Quantities", settings: "Settings", search: "Search projects, tools...", welcome: "SonusID Solar Engineering Studio",
    subtitle: "2D/3D layout, string sizing, cable schedules, structural load & actionable BoQ.", newProject: "New Project", overview: "Design Overview",
    allProjects: "All Projects", capacity: "Total Capacity", active: "Active Projects", modules: "Engineering Modules",
    completion: "Project Completion", recent: "Recent EPC Projects", project: "Project", type: "System Type", status: "Status",
    power: "Capacity", updated: "Last Updated", action: "Action", open: "Open Studio", viewAll: "View all projects",
    quick: "Quick Access", quickDesc: "Continue your engineering workflow", rooftop: "Rooftop PV", ground: "Ground-mounted PV",
    strings: "String Configuration", materials: "Material Takeoff", createTitle: "Create a new project design",
    projectName: "Project name", projectType: "System type", capacityKwp: "Capacity (kWp)", cancel: "Cancel", create: "Create Project",
    namePlaceholder: "e.g. 500 kWp Rooftop Solar Factory", empty: "No projects found.", language: "Language",
    planning: "Planning", progress: "In Progress", completed: "Completed", notifications: "Notifications",
    ready: "SonusID Workspace", readyDesc: "Directly integrated with Sonus ERP database", newProjectDesc: "Start a new solar PV engineering design",
    back: "Back to Dashboard", placeholder: "This module is in final integration phase.",
    roadmap: "Sonus ERP Integration", roadmapDesc: "BoQ items can be exported directly into SCM Purchase Requests.",
  }
};

const moduleIcons: Record<ModuleId, any> = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  layout: Grid2X2,
  layout3d: Box,
  electrical: Cable,
  cable: Cable,
  protection: ShieldCheck,
  structure: Layers3,
  cad: FileText,
  boq: ClipboardList,
  economics: TrendingUp,
  calculator: Calculator,
  survey: ClipboardList,
  tray: Cable,
  breaker: Zap,
  mounting: Layers3,
  report: FileText,
  components: Database,
  settings: Settings2,
  admin: ShieldCheck,
  location: MapPin,
  string: Cable,
  sld: FileText,
  kajian: Zap,
  energy: Sun,
  calc: Sun,
  proposal: FileText,
  stringtest: FileText,
  asbuilt: FileText,
  drone: FileText,
  site: ClipboardList,
  tools: Calculator,
};


const VALID_MODULES = [
  "dashboard", "projects", "calculator", "layout", "layout3d", "electrical", "cable",
  "protection", "structure", "cad", "boq", "economics", "survey", "tray", "breaker",
  "mounting", "report", "components", "settings", "admin",
  "location", "string", "sld", "energy", "tools", "calc", "proposal", "stringtest", "asbuilt", "drone", "site", "kajian"
] as const satisfies readonly ModuleId[];
const isModule = (id: string): id is ModuleId => (VALID_MODULES as readonly string[]).includes(id);
// Fails to compile when a screen is added and its address would open another one.
const EVERY: Exclude<ModuleId, (typeof VALID_MODULES)[number]> extends never ? true : never = true; void EVERY;

interface Route { module: ModuleId; project: Project | null; openNewModal: boolean; /** The address names a project that is not in the list. */ missing?: string }

function parseUrlRoute(projs: Project[]): Route {
  const route = readRoute(projs), module = moduleFor(UI, route.module);
  // A project screen without a project shows nothing, and picking one for the person opens the wrong drawing.
  return !route.project && !route.missing && stepOf(module) ? { ...route, module: "dashboard" } : { ...route, module };
}

function readRoute(projs: Project[]): Route {
  const path = window.location.pathname.replace(/\/+$/, "");
  if (!path.startsWith("/design")) {
    return { module: "dashboard", project: null, openNewModal: false };
  }

  const remainder = path.slice("/design".length).replace(/^\/+/, "");
  if (!remainder) {
    return { module: "dashboard", project: null, openNewModal: false };
  }

  const parts = remainder.split("/").filter(Boolean);
  if (parts.length === 1) {
    const single = parts[0];
    if (single === "projects") return { module: "projects", project: null, openNewModal: false };
    if (single === "new") return { module: "projects", project: null, openNewModal: true };
    if (single === "settings") return { module: "settings", project: null, openNewModal: false };
    if (single === "dashboard") return { module: "dashboard", project: null, openNewModal: false };
    if (single === "electrical") return { module: "electrical", project: null, openNewModal: false };

    const foundProj = projs.find(p => p.id === single);
    if (foundProj) {
      return { module: "layout", project: foundProj, openNewModal: false };
    }

    if (isModule(single)) {
      return { module: single as ModuleId, project: null, openNewModal: false };
    }
    return { module: "dashboard", project: null, openNewModal: false, missing: single };
  }

  if (parts.length >= 2) {
    const [projId, modId] = parts;
    const foundProj = projs.find(p => p.id === projId) ?? null;
    const validMod = isModule(modId) ? modId : "layout";
    return foundProj ? { module: validMod, project: foundProj, openNewModal: false } : { module: "dashboard", project: null, openNewModal: false, missing: projId };
  }

  return { module: "dashboard", project: null, openNewModal: false };
}

function buildUrlPath(module: ModuleId, project: Project | null, isNew: boolean = false): string {
  if (isNew) return "/design/new";
  if (module === "dashboard") return "/design";
  if (module === "projects") return "/design/projects";
  if (module === "settings") return "/design/settings";
  if (project) {
    return `/design/${project.id}/${module}`;
  }
  return `/design/${module}`;
}

export default function App() {
  const [lang, setLang] = useState<Lang>("id");
  const [active, setActive] = useState<ModuleId>("dashboard");
  const [session, setUser] = useState<SonusUser>(() => api.getCurrentUser());
  const account = useAccount();
  const user = useMemo<SonusUser>(() => (account ? { ...session, name: account.user.name, email: account.user.email } : session), [session, account]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** State is a render behind a fast second click; this is not. */
  const sending = useRef(false);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectClient, setProjectClient] = useState("");
  const [projectType, setProjectType] = useState<Project["type"]>("Rooftop");
  const [projectConnection, setProjectConnection] = useState<NonNullable<Project["connection_type"]>>("On-Grid");
  const [projectPlnId, setProjectPlnId] = useState("");
  const [projectPlnTariff, setProjectPlnTariff] = useState("");
  const [plnLookupStatus, setPlnLookupStatus] = useState("");
  const [plnLookingUp, setPlnLookingUp] = useState(false);
  const [projectStatus, setProjectStatus] = useState<Project["status"]>("Planning");
  const [projectCapacity, setProjectCapacity] = useState("100");
  const [projectLocation, setProjectLocation] = useState<{ address: string; city: string; lat: number | null; lng: number | null }>({
    address: "",
    city: "",
    lat: null,
    lng: null,
  });
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem("sonus_sidebar_collapsed") === "1"; } catch { return false; }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem("sonus_sidebar_collapsed", next ? "1" : "0"); } catch {}
      return next;
    });
  };
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState([
    { id: 1, title: "Studio Desain PLTS Siap Digunakan", message: "15 Modul engineering terintegrasi langsung dengan SonusID.", time: "Baru saja", read: false },
    { id: 2, title: "Integrasi BoQ & SCM", message: "Hasil kalkulasi BoQ dapat langsung dikonversi menjadi draft Purchase Request SCM.", time: "Hari ini", read: false },
    { id: 3, title: "Verifikasi Struktur", message: "Validasi beban angin dan sudut tilt sebelum finalisasi konstruksi.", time: "Kemarin", read: true },
  ]);

  /** The old interface keeps changing screens at once. */
  const animate = UI === "v2" ? withTransition : (update: () => void) => update();

  function navigateTo(module: ModuleId, project?: Project | null, isNew: boolean = false, replace: boolean = false) {
    animate(() => applyNavigation(module, project, isNew, replace));
  }

  function applyNavigation(module: ModuleId, project: Project | null | undefined, isNew: boolean, replace: boolean) {
    const targetProject = project !== undefined ? project : activeProject;
    setActive(module);
    if (project !== undefined) {
      setActiveProject(project);
    }
    setMissing(null);
    setModal(isNew);
    setMobileNav(false);

    const targetUrl = buildUrlPath(module, targetProject, isNew);
    if (window.location.pathname !== targetUrl) {
      if (replace) {
        window.history.replaceState({ module, projectId: targetProject?.id, isNew }, "", targetUrl);
      } else {
        window.history.pushState({ module, projectId: targetProject?.id, isNew }, "", targetUrl);
      }
    }
  }

  useEffect(() => {
    async function init() {
      const baseUser = api.getCurrentUser();
      void loadAccount();
      let resolvedUser: SonusUser = baseUser;
      try {
        const studio = await api.fetchStudioMe();
        if (studio) {
          resolvedUser = {
            ...baseUser,
            ...studio,
            name: studio.name || baseUser.name,
            email: studio.email || baseUser.email,
          };
        }
      } catch {}
      setUser(resolvedUser);

      api.fetchCatalog().catch(() => {});

      const projs = await api.fetchProjects();
      setProjects(projs);

      const parsed = parseUrlRoute(projs);
      const initialId = api.getInitialProjectId();

      if (initialId && !parsed.project) {
        const found = projs.find(p => p.id === initialId);
        if (found) {
          setActiveProject(found);
          setActive("layout");
          window.history.replaceState(null, "", `/design/${found.id}/layout`);
        }
      } else {
        setActive(parsed.module);
        setActiveProject(parsed.project);
        setModal(parsed.openNewModal);
        setMissing(parsed.missing ?? null);
        const correctUrl = buildUrlPath(parsed.module, parsed.project, parsed.openNewModal);
        if (!parsed.missing && window.location.pathname !== correctUrl && window.location.pathname.startsWith("/design")) {
          window.history.replaceState(null, "", correctUrl);
        }
      }
      setLoading(false);
    }
    init();
  }, []);

  useEffect(() => {
    function handlePopState() {
      const parsed = parseUrlRoute(projects);
      animate(() => {
        setActive(parsed.module);
        setActiveProject(parsed.project);
        setMissing(parsed.missing ?? null);
        setModal(parsed.openNewModal);
      });
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [projects]);

  // Synchronize document.title with active project for browser tab and print-to-PDF suggested filename
  useEffect(() => {
    const projTitle = activeProject?.name ? `Sonus Studio - ${activeProject.name}` : "Sonus Studio — Studio Desain PLTS";
    document.title = projTitle;
    try {
      if (window.top && window.top !== window) {
        window.top.document.title = projTitle;
      }
    } catch {
      // ignore cross-origin restriction
    }
  }, [activeProject?.name]);


  // Escape closes mobile nav or exits fullscreen
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (mobileNav) setMobileNav(false);
        if (isFullscreen) {
          setIsFullscreen(false);
          document.body.classList.remove("ts-studio-fullscreen");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNav, isFullscreen]);

  const unreadNotifications = notifications.filter(n => !n.read).length;
  const t = copy[lang];
  const isAdmin = Boolean(user.isAdmin || user.role === "admin" || user.role === "owner");
  const canEditCatalog = Boolean(user.canEditCatalog || isAdmin || user.role === "engineer");

  function toggleFullscreen() {
    setIsFullscreen(prev => !prev);
    const body = document.body;
    if (!isFullscreen) {
      body.classList.add("ts-studio-fullscreen");
    } else {
      body.classList.remove("ts-studio-fullscreen");
    }
  }

  const [projectStatusFilter, setProjectStatusFilter] = useState<"all" | Project["status"]>("all");
  const navGroups = [
    {
      label: lang === "id" ? "RUANG KERJA" : "WORKSPACE",
      items: [
        { id: "dashboard" as const, label: lang === "id" ? "Beranda & Proyek" : "Home & Projects" },
        { id: "components" as const, label: lang === "id" ? "Katalog Komponen" : "Component Catalog" },
      ],
    },
    {
      label: lang === "id" ? "01 LOKASI" : "01 LOCATION",
      items: [
        { id: "calculator" as const, label: lang === "id" ? "Kalkulator Daya" : "Power Calculator" },
        { id: "survey" as const, label: lang === "id" ? "Survey & PLN" : "Survey & PLN" },
      ],
    },
    {
      label: lang === "id" ? "02 LAYOUT" : "02 LAYOUT",
      items: [
        { id: "layout" as const, label: lang === "id" ? "Atap & Modul (2D)" : "Roof & Modules (2D)" },
        { id: "layout3d" as const, label: lang === "id" ? "3D & Bayangan" : "3D & Shadows" },
        { id: "mounting" as const, label: lang === "id" ? "Struktur & Mounting" : "Structure & Mounting" },
        { id: "structure" as const, label: lang === "id" ? "Beban Struktur" : "Structural Load" },
      ],
    },
    {
      label: lang === "id" ? "03 LISTRIK" : "03 ELECTRICAL",
      items: [
        { id: "cable" as const, label: lang === "id" ? "Kabel & Voltage Drop" : "Cable Sizing" },
        { id: "tray" as const, label: lang === "id" ? "Cable Tray" : "Tray Sizing" },
        { id: "breaker" as const, label: lang === "id" ? "Breaker (MCB/MCCB)" : "Breaker Sizing" },
        { id: "protection" as const, label: lang === "id" ? "Proteksi & Grounding" : "Protection & Grounding" },
      ],
    },
    {
      label: lang === "id" ? "04 HASIL" : "04 RESULTS",
      items: [
        { id: "report" as const, label: lang === "id" ? "Laporan (PDF)" : "Report (PDF)" },
        { id: "boq" as const, label: lang === "id" ? "BoQ & Costing" : "BoQ & Costing" },
        { id: "economics" as const, label: lang === "id" ? "Ekonomi (ROI)" : "Economics (ROI)" },
        { id: "cad" as const, label: lang === "id" ? "CAD & Gambar" : "CAD & Drawings" },
      ],
    },
  ];

  const filteredProjects = useMemo(() => {
    const q = search.toLowerCase().trim();
    return projects.filter(p => {
      const matchSearch = [p.name, p.type, p.status, p.client_name || "", p.city || ""].some(v => v.toLowerCase().includes(q));
      const matchStatus = projectStatusFilter === "all" || p.status === projectStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [projects, search, projectStatusFilter]);

  const activeCapacity = projects.filter(p => p.status !== "Completed").reduce((sum, p) => sum + p.capacity, 0);
  const completedCount = projects.filter(p => p.status === "Completed").length;
  const pageNames: Record<ModuleId, string> = {
    dashboard: t.dashboard, projects: t.projects, layout: t.layout, layout3d: "PV Layout 3D", electrical: t.electrical, cable: "Cable Sizing", protection: lang === "id" ? "Proteksi & Grounding" : "Protection & Grounding",
    structure: t.structure, cad: t.cad, boq: t.boq,
    calculator: lang === "id" ? "Kalkulator Daya" : "Power Calculator",
    economics: lang === "id" ? "Ekonomi (ROI)" : "Economics (ROI)",
    survey: "Survey Report", tray: "Tray Sizing", breaker: "Breaker Sizing",
    mounting: lang === "id" ? "Desain Mounting" : "Mounting Design",
    report: lang === "id" ? "Laporan Engineering" : "Engineering Report",
    components: lang === "id" ? "Katalog Komponen" : "Component Library",
    settings: t.settings,
    admin: "Admin Studio",
    location: "Lokasi", string: "String", sld: "SLD", energy: "Energi", calc: "Perhitungan", tools: "Alat cepat", proposal: "Proposal", stringtest: "Uji string", asbuilt: "As-built", drone: "Drone", site: "Data lapangan", kajian: "Kajian PLN",
  };

    function openModule(id: ModuleId) {
    if (id === "dashboard") {
      navigateTo("dashboard", null);
    } else if (id === "projects") {
      navigateTo("projects", null);
    } else if (id === "settings") {
      navigateTo("settings", activeProject);
    } else if (id === "admin" || id === "tools") {
      navigateTo(id, null);
    } else {
      navigateTo(!activeProject && stepOf(id) ? "dashboard" : id, activeProject);
    }
  }

  function openProject(project: Project, module: ModuleId = "layout") {
    navigateTo(module, project);
  }

  function openNewProjectModal() {
    setSaveError(null);
    setEditingProject(null);
    setProjectName("");
    setProjectClient("");
    setProjectType("Rooftop");
    setProjectConnection("On-Grid");
    setProjectStatus("Planning");
    setProjectCapacity("100");
    setProjectPlnId("");
    setProjectPlnTariff("");
    setPlnLookupStatus("");
    setProjectLocation({ address: "", city: "", lat: null, lng: null });
    navigateTo(active, activeProject, true);
  }

  function openEditProjectModal(project: Project) {
    setSaveError(null);
    setEditingProject(project);
    setProjectName(project.name);
    setProjectClient(project.client_name || "");
    setProjectType(project.type);
    setProjectConnection(project.connection_type || "On-Grid");
    setProjectStatus(project.status);
    setProjectCapacity(String(project.capacity || 100));
    try {
      const savedPln = localStorage.getItem(`solar-apps-pln-meta:${project.id}`);
      const p = savedPln ? JSON.parse(savedPln) : null;
      setProjectPlnId(p?.plnId || "");
      setProjectPlnTariff(p?.tariffPower || "");
    } catch {
      setProjectPlnId("");
      setProjectPlnTariff("");
    }
    setPlnLookupStatus("");
    setProjectLocation({
      address: project.address || "",
      city: project.city || "",
      lat: project.lat ?? null,
      lng: project.lng ?? null,
    });
    animate(() => setModal(true));
  }

  function closeModal() {
    animate(() => {
      setEditingProject(null);
      applyNavigation(active, activeProject, false, true);
    });
  }

  async function handleDeleteProject(project: Project) {
    const message = lang === "id"
      ? `Buang proyek "${project.name}" ke sampah? Bisa dikembalikan dari Pengaturan, Sampah.`
      : `Move project "${project.name}" to the trash? You can restore it from Settings.`;

    if (!window.confirm(message)) return;
    try { await api.deleteProject(project.id); } catch (e) { window.alert(`Proyek "${project.name}" belum terhapus. ${(e as Error).message}`); return; }
    setProjects(prev => prev.filter(p => p.id !== project.id));
    if (activeProject?.id === project.id) setActiveProject(null);
  }

  const place = useMemo(() => siteCoords(null, activeProject), [activeProject?.lat, activeProject?.lng]);
  async function handleSaveProject() {
    if (sending.current) return;
    sending.current = true;
    setSaving(true); setSaveError(null);
    try { await storeProject(); } catch (e) { setSaveError((e as Error).message); }
    sending.current = false;
    setSaving(false);
  }

  async function storeProject() {
    const name = projectName.trim();
    const capacity = Number(projectCapacity) || 100;
    if (!name) throw new Error("Nama proyek masih kosong.");
    if (capacity <= 0) throw new Error("Kapasitas harus lebih dari 0 kWp.");

    if (editingProject) {
      const updated = await api.updateProject(editingProject.id, {
        name,
        client_name: projectClient.trim(),
        type: projectType,
        connection_type: projectConnection,
        status: projectStatus,
        capacity,
        address: projectLocation.address.trim(),
        city: projectLocation.city.trim(),
        lat: projectLocation.lat,
        lng: projectLocation.lng,
      });
      if (updated) {
        if (projectPlnId.trim() || projectPlnTariff.trim()) {
          try {
            localStorage.setItem(
              `solar-apps-pln-meta:${updated.id}`,
              JSON.stringify({ plnId: projectPlnId.trim(), tariffPower: projectPlnTariff.trim() })
            );
          } catch {}
        }
        setProjects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        if (activeProject?.id === updated.id) setActiveProject(updated);
      }
      setEditingProject(null);
      setModal(false);
      return;
    }

    const created = await api.createProject({
      name,
      client_name: projectClient.trim(),
      type: projectType,
      connection_type: projectConnection,
      capacity,
      status: "Planning",
      address: projectLocation.address.trim(),
      city: projectLocation.city.trim(),
      lat: projectLocation.lat,
      lng: projectLocation.lng,
    });

    if (projectPlnId.trim() || projectPlnTariff.trim()) {
      try {
        localStorage.setItem(
          `solar-apps-pln-meta:${created.id}`,
          JSON.stringify({ plnId: projectPlnId.trim(), tariffPower: projectPlnTariff.trim() })
        );
      } catch {}
    }
    setProjects(prev => [created, ...prev]);
    setProjectName("");
    setProjectClient("");
    setProjectCapacity("100");
    setProjectPlnId("");
    setProjectPlnTariff("");
    setPlnLookupStatus("");
    setProjectLocation({ address: "", city: "", lat: null, lng: null });
    setModal(false);
    navigateTo("layout", created);
  }

  const statusLabel = (status: Project["status"]) =>
    status === "Planning" ? t.planning : status === "In Progress" ? t.progress : t.completed;

  const v2 = UI === "v2";
  const studio = useStudioData(v2 ? activeProject : null, active);
  const planScale = useCallback(() => layoutScale(studio.design, studio.layout), [studio.design, studio.layout]);
  const v2Body = v2 ? v2Screen({
    active, lang, data: studio, user, refreshProjects: () => void api.fetchProjects().then(setProjects), canEditCatalog, projects, loading, go: openModule,
    openProject: (p) => openProject(p), startProject: (p) => { setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]); openProject(p, "proposal"); }, addProject: (p) => setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]), newProject: openNewProjectModal, editProject: openEditProjectModal, removeProject: handleDeleteProject,
    onProject: (u) => { setActiveProject((now) => (now?.id === u.id ? u : now)); setProjects((prev) => prev.map((p) => (p.id === u.id ? u : p))); },
  }) : null;

  return (
    <div className={`solar-studio-app app-shell ${v2 ? "sv2" : ""} ${isFullscreen ? "is-fullscreen" : ""}`}>
      {mobileNav && <button className="mobile-overlay" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      
      {!v2 && <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <div className="brand">
          <img
            src="/static/apps/solar-studio/brand/sonus-studio-logo.svg"
            alt="Sonus Studio"
            style={{ width: 34, height: 34, borderRadius: 9, flexShrink: 0, display: "block" }}
          />
          {!sidebarCollapsed && (
            <div>
              <div className="brand-name">SONUS <span>STUDIO</span></div>
              <div className="brand-sub">SOLAR PV DESIGN APP</div>
            </div>
          )}
          <button
            type="button"
            className="icon-button sidebar-collapse-btn"
            onClick={toggleSidebarCollapsed}
            title={sidebarCollapsed ? (lang === "id" ? "Perluas Sidebar" : "Expand Sidebar") : (lang === "id" ? "Ciutkan Sidebar" : "Collapse Sidebar")}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            style={{ marginLeft: "auto", padding: "5px 6px" }}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
          <button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="workspace-switch-wrap">
          <div className="workspace-switch" style={{ cursor: "default", justifyContent: sidebarCollapsed ? "center" : undefined }} title={`${user.name} · ${user.role}`}>
            <div className="workspace-avatar" style={{ background: "#20321f", color: "#b8f36b", flexShrink: 0 }}>
              {user.name.substring(0, 2).toUpperCase()}
            </div>
            {!sidebarCollapsed && (
              <div className="workspace-text">
                <strong>{user.name}</strong>
                <span>SonusID · {user.role}</span>
              </div>
            )}
          </div>
        </div>

        <nav className="sidebar-nav">
          {navGroups.map(group => (
            <div className="nav-group" key={group.label}>
              {!sidebarCollapsed && <div className="nav-heading">{group.label}</div>}
              {group.items.map(item => {
                const Icon = moduleIcons[item.id];
                const isActive = active === item.id || (item.id === "dashboard" && active === "projects");
                return (
                  <button
                    key={item.id}
                    className={`nav-item ${isActive ? "active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => openModule(item.id)}
                    title={item.label}
                  >
                    <Icon size={16} />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {isAdmin && (
            <div className="nav-group">
              {!sidebarCollapsed && <div className="nav-heading">ADMIN</div>}
              <button
                className={`nav-item ${active === "admin" ? "active" : ""}`}
                aria-current={active === "admin" ? "page" : undefined}
                onClick={() => openModule("admin")}
                title="Admin Studio"
              >
                <ShieldCheck size={16} />
                {!sidebarCollapsed && <span>Admin Studio</span>}
              </button>
            </div>
          )}
        </nav>

        {!sidebarCollapsed && (
          <div className="sidebar-bottom">
            <div className="system-card">
              <Sun className="system-icon" size={17} />
              <div>
                <strong>{activeProject ? activeProject.name : "Proyek Aktif: Belum Dipilih"}</strong>
                <span>{activeProject ? `${activeProject.capacity} kWp · ${activeProject.type}` : "Pilih proyek di daftar proyek atau mulai desain baru."}</span>
              </div>
            </div>
          </div>
        )}
      </aside>}

      <main className="main-area">
        {v2 && <>
          <V2Header active={active} project={activeProject} projects={projects} user={user} isAdmin={isAdmin} data={studio} go={openModule}
            openProject={(p) => openProject(p, stepOf(active) ? active : "layout")} newProject={openNewProjectModal} editProject={openEditProjectModal} />
          <ClashBanner session={studio.session} />
          {activeProject && <V2Tabs active={active} go={openModule} data={studio} user={user} />}
        </>}
        {!v2 && <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={18} /></button>
            <div className="breadcrumb">
              <button
                type="button"
                className="text-button"
                style={{ cursor: "pointer", color: "inherit", padding: 0 }}
                onClick={() => navigateTo("dashboard", null)}
              >
                Sonus Studio
              </button>
              <span className="crumb-sep">/</span>
              {activeProject && (
                <>
                  <button
                    type="button"
                    className="text-button"
                    style={{ cursor: "pointer", color: "var(--green)", padding: 0, fontWeight: 600 }}
                    onClick={() => navigateTo("layout", activeProject)}
                  >
                    {activeProject.name}
                  </button>
                  <span className="crumb-sep">/</span>
                </>
              )}
              <strong>{pageNames[active]}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <form method="post" action="/logout" style={{ display: "inline-flex" }}>
              <button
                type="submit"
                className="icon-button"
                aria-label={lang === "id" ? "Keluar dari Sonus Studio" : "Sign out of Sonus Studio"}
                title={lang === "id" ? "Keluar dari Sonus Studio" : "Sign out of Sonus Studio"}
                style={{ color: "#f87171", borderColor: "rgba(248, 113, 113, 0.28)" }}
              >
                <LogOut size={15} />
                <span style={{ fontSize: 11.5, marginLeft: 4 }}>{lang === "id" ? "Keluar" : "Logout"}</span>
              </button>
            </form>
          </div>
        </header>}

        <Dual active={active} data={studio} project={v2 ? activeProject?.id ?? null : null}><div className={`page-content ${v2 && !v2Body && active !== "layout" && active !== "layout3d" ? "is-legacy" : ""}`}>
          {missing ? (
            <Empty title="Proyek tidak ditemukan" body="Proyek di alamat ini sudah dihapus, alamatnya salah, atau akun Anda tidak punya akses."
              action={<button type="button" className="s2-btn is-primary" onClick={() => openModule("dashboard")}>Lihat semua proyek</button>} />
          ) : v2Body ?? (active === "dashboard" || active === "projects" ? (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="live-dot" /> {lang === "id" ? "RUANG KERJA SONUS STUDIO" : "SONUS STUDIO WORKSPACE"}</div>
                  <h1>{lang === "id" ? "Beranda & Daftar Proyek" : "Home & Projects"}</h1>
                  <p>{t.subtitle}</p>
                </div>
                <button type="button" className="primary-button" onClick={openNewProjectModal}>
                  <Plus size={16} aria-hidden="true" /> {t.newProject}
                </button>
              </div>

              <div className="metric-grid" role="region" aria-label={lang === "id" ? "Ringkasan Portofolio" : "Portfolio Summary"}>
                <MetricCard label={t.capacity} value={`${activeCapacity.toLocaleString()} kWp`} note={lang === "id" ? "Kapasitas portofolio aktif" : "Active portfolio capacity"} icon={<Sun size={17} aria-hidden="true" />} trend={lang === "id" ? "Aktif" : "Active"} />
                <MetricCard label={t.active} value={projects.filter(p => p.status !== "Completed").length.toString()} note={lang === "id" ? "Proyek dalam pengerjaan" : "Projects in progress"} icon={<Activity size={17} aria-hidden="true" />} trend={lang === "id" ? "Berjalan" : "Ongoing"} />
                <MetricCard label={t.completion} value={`${completedCount} ${lang === "id" ? "Proyek" : "Projects"}`} note={lang === "id" ? "Selesai & terverifikasi" : "Completed & verified"} icon={<Check size={17} aria-hidden="true" />} trend={lang === "id" ? "Selesai" : "Done"} />
                <MetricCard label={t.modules} value={`${navGroups.reduce((sum, g) => sum + g.items.length, 0)} Tool`} note={lang === "id" ? "Lokasi, Layout, Listrik, Hasil & ROI" : "Location, Layout, Electrical, Results & ROI"} icon={<Gauge size={17} aria-hidden="true" />} trend={lang === "id" ? "Siap" : "Ready"} />
              </div>

              <section className="panel" aria-label={t.allProjects}>
                <div className="panel-header" style={{ flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <h2>{t.allProjects} ({filteredProjects.length})</h2>
                    <p>{lang === "id" ? "Kelola, cari, dan buka proyek desain PLTS yang tersimpan di database." : "Manage, search, and open solar PV projects stored in the database."}</p>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <div role="group" aria-label={lang === "id" ? "Filter status proyek" : "Filter project status"} style={{ display: "inline-flex", gap: 4, background: "#0c120f", padding: 3, borderRadius: 8, border: "1px solid var(--border)" }}>
                      {([
                        { id: "all", label: lang === "id" ? "Semua" : "All" },
                        { id: "In Progress", label: t.progress },
                        { id: "Planning", label: t.planning },
                        { id: "Completed", label: t.completed },
                      ] as const).map(tab => (
                        <button
                          key={tab.id}
                          type="button"
                          aria-pressed={projectStatusFilter === tab.id}
                          onClick={() => setProjectStatusFilter(tab.id)}
                          style={{
                            border: "none",
                            borderRadius: 5,
                            padding: "5px 10px",
                            fontSize: 11.5,
                            fontWeight: projectStatusFilter === tab.id ? 700 : 500,
                            background: projectStatusFilter === tab.id ? "#20321f" : "transparent",
                            color: projectStatusFilter === tab.id ? "var(--green)" : "var(--muted)",
                            cursor: "pointer",
                          }}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <div className="search-box" style={{ width: 220 }}>
                      <Search size={14} aria-hidden="true" />
                      <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder={t.search}
                        aria-label={t.search}
                      />
                    </div>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>{t.project}</th>
                        <th>{t.type}</th>
                        <th>{t.status}</th>
                        <th>{t.power}</th>
                        <th>{t.updated}</th>
                        <th>{lang === "id" ? "Aksi" : "Actions"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProjects.map(p => (
                        <tr key={p.id}>
                          <td>
                            <button type="button" className="text-button project-open-link" onClick={() => openProject(p, "layout")}>
                              <strong>{p.name}</strong>
                            </button>
                            {(p.client_name || p.city || p.address) && (
                              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                {p.client_name && <span>{p.client_name}</span>}
                                {(p.city || p.address) && (
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                    <MapPin size={11} color="#b8f36b" aria-hidden="true" />
                                    {p.city || p.address}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            {p.type === "Rooftop" ? t.rooftop : p.type === "Carport" ? "Carport" : t.ground}
                            {p.connection_type && <span style={{ display: "block", fontSize: 10.5, color: "var(--muted)" }}>{p.connection_type}</span>}
                          </td>
                          <td>
                            <span className={`status status-${p.status.toLowerCase().replace(" ", "-")}`}>
                              <i aria-hidden="true" /> {statusLabel(p.status)}
                            </span>
                          </td>
                          <td style={{ fontVariantNumeric: "tabular-nums" }}>{p.capacity.toLocaleString()} kWp</td>
                          <td style={{ fontVariantNumeric: "tabular-nums" }}>{p.updated}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button type="button" className="open-button" onClick={() => openProject(p, "layout")}>
                              {t.open}
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              style={{ marginLeft: 6, color: "#b8f36b" }}
                              aria-label={lang === "id" ? `Edit proyek ${p.name}` : `Edit project ${p.name}`}
                              title={lang === "id" ? "Edit info & lokasi proyek" : "Edit project info & location"}
                              onClick={() => openEditProjectModal(p)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              style={{ marginLeft: 6, color: "#f87171" }}
                              aria-label={lang === "id" ? `Hapus proyek ${p.name}` : `Delete project ${p.name}`}
                              title={lang === "id" ? "Hapus proyek" : "Delete project"}
                              onClick={() => handleDeleteProject(p)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!filteredProjects.length && (
                        <tr>
                          <td colSpan={6} className="empty-state" style={{ padding: "36px 16px" }}>
                            <div style={{ display: "grid", gap: 10, justifyItems: "center" }}>
                              <span style={{ color: "var(--muted)" }}>
                                {loading
                                  ? (lang === "id" ? "Memuat daftar proyek..." : "Loading projects...")
                                  : search.trim() || projectStatusFilter !== "all"
                                  ? (lang === "id" ? "Tidak ada proyek yang sesuai dengan filter." : "No projects match the current filter.")
                                  : t.empty}
                              </span>
                              {!loading && (search.trim() || projectStatusFilter !== "all" ? (
                                <button type="button" className="secondary-button" onClick={() => { setSearch(""); setProjectStatusFilter("all"); }}>
                                  {lang === "id" ? "Reset Filter" : "Reset Filter"}
                                </button>
                              ) : (
                                <button type="button" className="primary-button" onClick={openNewProjectModal}>
                                  <Plus size={14} aria-hidden="true" /> {t.newProject}
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel" style={{ marginTop: 16 }} aria-label={t.quick}>
                <div className="panel-header" style={{ paddingBottom: 12 }}>
                  <div>
                    <h2>{t.quick}</h2>
                    <p>{t.quickDesc}</p>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 10, padding: "0 16px 16px" }}>
                  {[
                    { id: "survey" as const, icon: <ClipboardList size={16} aria-hidden="true" />, title: lang === "id" ? "01 · Survey & PLN" : "01 · Survey & Grid", desc: lang === "id" ? "Kondisi tapak & foto" : "Site notes & photos" },
                    { id: "layout" as const, icon: <Grid2X2 size={16} aria-hidden="true" />, title: lang === "id" ? "02 · Layout 2D" : "02 · 2D Layout", desc: lang === "id" ? "Atap, lahan & modul" : "Roof, ground & modules" },
                    { id: "layout3d" as const, icon: <Box size={16} aria-hidden="true" />, title: lang === "id" ? "02 · 3D & Bayangan" : "02 · 3D & Shadows", desc: lang === "id" ? "Model 3D interaktif" : "Interactive 3D viewer" },
                    { id: "cable" as const, icon: <Cable size={16} aria-hidden="true" />, title: lang === "id" ? "03 · Kabel & VD" : "03 · Cable Sizing", desc: lang === "id" ? "Jatuh tegangan & MCB" : "Voltage drop & breaker" },
                    { id: "report" as const, icon: <FileText size={16} aria-hidden="true" />, title: lang === "id" ? "04 · Laporan PDF" : "04 · PDF Report", desc: lang === "id" ? "Proposal indikatif A4" : "A4 indicative proposal" },
                    { id: "economics" as const, icon: <TrendingUp size={16} aria-hidden="true" />, title: lang === "id" ? "04 · Ekonomi (ROI)" : "04 · Economics", desc: lang === "id" ? "Payback, NPV & LCOE" : "Payback, NPV & LCOE" },
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="module-card"
                      onClick={() => openModule(item.id)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: "11px 12px" }}
                    >
                      <span className="module-icon">{item.icon}</span>
                      <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                        <strong style={{ fontSize: 11.5 }}>{item.title}</strong>
                        <span style={{ fontSize: 10.5, color: "var(--muted)" }}>{item.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          ) : active === "layout" ? (
            <PVLayout
              key={activeProject?.id ?? "unassigned"}
              lang={lang}
              userId={user.id}
              projectId={activeProject?.id ?? null}
              projectName={activeProject?.name ?? null}
              projectType={activeProject ? (activeProject.type === "Ground-mounted" ? "Ground-mounted" : "Rooftop") : null}
              place={place}
              onNavigateToReport={() => navigateTo("report", activeProject)}
              go={openModule}
              planScale={planScale}
            />
          ) : active === "layout3d" ? (
            <PVLayout3D
              key={activeProject?.id ?? "unassigned"}
              lang={lang}
              userId={user.id}
              projectId={activeProject?.id ?? null}
              projectName={activeProject?.name ?? null}
              place={place}
              go={openModule}
            />
          ) : active === "electrical" ? (
            <>
              <div style={{
                marginBottom: 16,
                padding: "12px 16px",
                borderRadius: 10,
                background: "rgba(251, 191, 36, 0.10)",
                border: "1px solid rgba(251, 191, 36, 0.35)",
                color: "#fef3c7",
                fontSize: 12.5,
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                lineHeight: 1.5,
              }}>
                <AlertTriangle size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong style={{ color: "#fbbf24" }}>
                    {lang === "id" ? "Mode Input Manual (Dalam Pengembangan):" : "Manual Input Mode (Under Development):"}
                  </strong>{" "}
                  {lang === "id"
                    ? "Kalkulasi konfigurasi string otomatis & database inverter/PV sedang dalam tahap pengembangan. Pemilihan dan spesifikasi inverter saat ini dilakukan secara manual sesuai datasheet."
                    : "Automated stringing calculation and the PV/inverter database are currently under development. Please enter inverter specifications manually based on the datasheet."}
                </div>
              </div>
              <EngineSwitch
                projectId={activeProject?.id ?? null}
                quick={<>
                  <StringCalculator lang={lang} />
                  <div style={{ marginTop: 32, borderTop: "1px solid var(--border, #374151)", paddingTop: 24 }}>
                    <InverterConfiguration lang={lang} />
                  </div>
                </>}
                engine={(designId) => <StringingPanel designId={designId} />}
              />
            </>
          ) : active === "cable" ? (
            <EngineSwitch projectId={activeProject?.id ?? null} quick={<CableSizing lang={lang} />} engine={(d) => <WireSchedulePanel designId={d} />} />
          ) : active === "protection" ? (
            <EngineSwitch projectId={activeProject?.id ?? null} quick={<ProtectionGrounding lang={lang} />} engine={(d) => <ProtectionPanel designId={d} />} />
          ) : active === "structure" ? (
            <><EngineBadge /><StructuralDesign lang={lang} /></>
          ) : active === "cad" ? (
            <EngineSwitch projectId={activeProject?.id ?? null} quick={<CADDrawings lang={lang} />} engine={(d) => <DrawingsPanel designId={d} />} />
          ) : active === "boq" ? (
            <BOQ lang={lang} userId={user.id} projectId={activeProject?.id ?? null} projectName={activeProject?.name ?? null} />
          ) : active === "economics" ? (
            <EconomicsDesign lang={lang} projectId={activeProject?.id ?? null} projectName={activeProject?.name ?? null} projectCapacityKwp={activeProject?.capacity ?? 0} place={place} />
          ) : active === "tray" ? (
            <><EngineBadge /><TraySizing lang={lang} /></>
          ) : active === "breaker" ? (
            <><EngineBadge /><BreakerSizing lang={lang} /></>
          ) : active === "mounting" ? (
            <><EngineBadge /><MountingDesign lang={lang} projectId={activeProject?.id ?? null} projectName={activeProject?.name ?? null} /></>
          ) : active === "calculator" ? (
            <PowerCalculator
              lang={lang}
              project={activeProject}
              onProjectUpdated={(updated) => {
                setActiveProject(updated);
                setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              }}
              onNavigateToLayout={() => openModule("layout")}
            />
          ) : active === "survey" ? (
            <SurveyReport lang={lang} />
          ) : active === "report" ? (
            <ErrorBoundary fallbackTitle="Kendala Memuat Laporan Engineering">
              <EngineeringReport lang={lang} projectId={activeProject?.id} project={activeProject} />
            </ErrorBoundary>
          ) : active === "components" ? (
            <ComponentLibrary
              lang={lang}
              activeProject={activeProject}
              canEditCatalog={canEditCatalog}
              onNavigateToLayout={() => openModule("layout")}
              onApplyModuleToLayout={(mod) => {
                if (activeProject?.id) {
                  localStorage.setItem(`solar-apps-preferred-module:${activeProject.id}`, JSON.stringify(mod));
                }
                openModule("layout");
              }}
            />
          ) : active === "admin" && isAdmin ? (
            <AdminStudio
              currentUserId={user.id}
              onOpenCatalog={() => openModule("components")}
            />
          ) : active === "settings" ? (
            <section className="panel module-page">
              <h2>{t.settings}</h2>
              <p>{t.language}</p>
              <button
                className="secondary-button"
                onClick={() => setLang(lang === "en" ? "id" : "en")}
              >
                <Globe size={16} />
                {lang === "en" ? "English" : "Bahasa Indonesia"}
              </button>
              <p className="muted-value" style={{ marginTop: 20 }}>
                {lang === "id" ? "Masuk sebagai" : "Signed in as"} {user.name} ({user.email})
              </p>
            </section>
          ) : (
            <ModulePlaceholder
              id={active}
              title={pageNames[active]}
              lang={lang}
              onBack={() => openModule("dashboard")}
            />
          ))}
        </div></Dual>

        {v2 && activeProject && stepOf(active) && <V2Footer data={studio} go={openModule} />}
        {!v2 && <footer className="app-footer">
          <span>© 2026 PT Solar Nusantara Indonesia (SonusID) · Studio Desain PLTS EPC</span>
          <span>
            <span className="footer-dot" /> Sonus Studio
          </span>
        </footer>}
      </main>

      {modal && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) closeModal(); }}>
          <form
            className="modal-card"
            style={{ maxWidth: 640, maxHeight: "92vh", overflowY: "auto" }}
            onSubmit={e => { e.preventDefault(); handleSaveProject(); }}
          >
            <div className="modal-heading">
              <div>
                <div className="modal-icon"><Sun size={21} /></div>
                <h2>{editingProject ? (lang === "id" ? "Edit Informasi & Lokasi Proyek" : "Edit Project Info & Location") : t.createTitle}</h2>
                <p>{editingProject ? (lang === "id" ? "Perbarui detail proyek atau geser pin lokasi atap." : "Update project details or adjust the rooftop pin.") : t.newProjectDesc}</p>
              </div>
              <button type="button" className="icon-button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="form-label">
                {t.projectName}
                <input autoFocus required value={projectName} onChange={e => setProjectName(e.target.value)} placeholder={t.namePlaceholder} />
              </label>
              <label className="form-label">
                {lang === "id" ? "Nama Klien / Perusahaan (opsional)" : "Client / Company (optional)"}
                <input value={projectClient} onChange={e => setProjectClient(e.target.value)} placeholder={lang === "id" ? "mis. PT Contoh Industri" : "e.g. Acme Corp"} />
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: editingProject ? "1fr 1fr 1fr 1fr" : "1fr 1fr 1fr", gap: 12 }}>
              <label className="form-label">
                {t.projectType}
                <select value={projectType} onChange={e => setProjectType(e.target.value as Project["type"])}>
                  <option value="Rooftop">Rooftop / Atap</option>
                  <option value="Ground-mounted">Ground-mounted / Lahan</option>
                  <option value="Carport">Carport</option>
                </select>
              </label>
              <label className="form-label">
                {lang === "id" ? "Tipe Koneksi" : "Connection"}
                <select value={projectConnection} onChange={e => setProjectConnection(e.target.value as NonNullable<Project["connection_type"]>)}>
                  <option value="On-Grid">On-Grid</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Off-Grid">Off-Grid</option>
                </select>
              </label>
              <label className="form-label">
                {t.capacityKwp}
                <input type="number" required min="0.001" step="0.001" value={projectCapacity} onChange={e => setProjectCapacity(e.target.value)} placeholder="mis. 500" />
              </label>
              {editingProject && (
                <label className="form-label">
                  {t.status}
                  <select value={projectStatus} onChange={e => setProjectStatus(e.target.value as Project["status"])}>
                    <option value="Planning">{t.planning}</option>
                    <option value="In Progress">{t.progress}</option>
                    <option value="Completed">{t.completed}</option>
                  </select>
                </label>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.35fr auto 1fr", gap: 10, alignItems: "end" }}>
              <label className="form-label">
                {lang === "id" ? "ID Pelanggan PLN (opsional)" : "PLN Customer ID (optional)"}
                <input
                  value={projectPlnId}
                  onChange={e => setProjectPlnId(e.target.value.replace(/\D/g, "").slice(0, 12))}
                  placeholder={lang === "id" ? "mis. 531234567890" : "e.g. 531234567890"}
                  inputMode="numeric"
                />
              </label>
              <button
                type="button"
                className="secondary-button"
                style={{ height: 38, whiteSpace: "nowrap" }}
                disabled={!projectPlnId.trim() || plnLookingUp}
                onClick={async () => {
                  setPlnLookingUp(true);
                  setPlnLookupStatus("");
                  try {
                    const res = await fetch(`/api/design/pln-inquiry?idpel=${encodeURIComponent(projectPlnId.trim())}`, { credentials: "include" });
                    if (res.ok) {
                      const d = await res.json();
                      const label = [d?.tariff || d?.segment, d?.power_va ? `${d.power_va} VA` : ""].filter(Boolean).join(" / ");
                      if (label) {
                        setProjectPlnTariff(label);
                        setPlnLookupStatus(lang === "id" ? `Terdeteksi: ${label}` : `Detected: ${label}`);
                      } else {
                        setPlnLookupStatus(lang === "id" ? "Data daya tidak ditemukan." : "Power capacity not found.");
                      }
                    } else {
                      setPlnLookupStatus(
                        lang === "id"
                          ? "API PPOB belum diaktifkan di server. Isi Golongan/Daya manual atau upload tagihan di Survey Report."
                          : "PPOB API not enabled on server yet. Enter tariff/power manually."
                      );
                    }
                  } catch {
                    setPlnLookupStatus(
                      lang === "id"
                        ? "API PPOB belum terhubung. Isi Golongan/Daya manual."
                        : "PPOB API unreachable. Enter tariff/power manually."
                    );
                  } finally {
                    setPlnLookingUp(false);
                  }
                }}
              >
                {plnLookingUp ? "..." : (lang === "id" ? "Cek PLN" : "Check PLN")}
              </button>
              <label className="form-label">
                {lang === "id" ? "Golongan / Daya PLN (opsional)" : "PLN Tariff / Power (optional)"}
                <input
                  value={projectPlnTariff}
                  onChange={e => setProjectPlnTariff(e.target.value)}
                  placeholder={lang === "id" ? "mis. I2 / 197 kVA" : "e.g. I2 / 197 kVA"}
                />
              </label>
            </div>
            {plnLookupStatus && (
              <div style={{ fontSize: 11.5, color: "#9eb2a8", marginTop: -4 }}>{plnLookupStatus}</div>
            )}

            <ProjectLocationPicker
              value={projectLocation}
              onChange={setProjectLocation}
              lang={lang}
            />

            {saveError && <p role="alert" style={{ color: "#ff8f8f", fontSize: 13, margin: "10px 0 0" }}>{saveError}</p>}
            <div className="modal-actions">
              <button type="button" className="secondary-button" onClick={closeModal}>{t.cancel}</button>
              <button className="primary-button" type="submit" disabled={saving}>
                {editingProject ? <Check size={16} /> : <Plus size={16} />}
                {saving ? "Menyimpan" : editingProject ? (lang === "id" ? "Simpan Perubahan" : "Save Changes") : t.create}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, note, icon, trend }: { label: string; value: string; note: string; icon: React.ReactNode; trend: string }) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <div className="metric-icon">{icon}</div>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-bottom">
        <span>{note}</span>
        <span className="trend-neutral">{trend}</span>
      </div>
    </div>
  );
}

function QuickAction({ icon, title, subtitle, onClick }: { icon: React.ReactNode; title: string; subtitle: string; onClick: () => void }) {
  return (
    <button className="quick-action" onClick={onClick}>
      <div className="quick-icon">{icon}</div>
      <div className="quick-copy">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      <ArrowUpRight className="quick-arrow" size={16} />
    </button>
  );
}

function ModulePlaceholder({ id, title, lang, onBack }: { id: ModuleId; title: string; lang: Lang; onBack: () => void }) {
  return (
    <section className="module-workspace">
      <div className="module-page-heading">
        <div>
          <span className="eyebrow">MODUL ENGINEERING</span>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="canvas-panel">
        <div className="canvas-toolbar">
          <span><Command size={15} />{title}</span>
          <div><span>Metric (mm)</span></div>
        </div>
        <div className="canvas-empty">
          <h2>{title}</h2>
          <p>{lang === "id" ? "Modul sedang dipersiapkan." : "Module is being finalized."}</p>
          <button className="secondary-button" onClick={onBack}>
            <LayoutDashboard size={16} />{copy[lang].back}
          </button>
        </div>
      </div>
    </section>
  );
}
