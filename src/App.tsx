import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { layoutScale } from "./v2/cad/planFit";
import * as api from "./api";
import type { Project, SonusUser } from "./api";
import { siteCoords } from "./v2/design";
import ProjectLocationPicker from "./ProjectLocationPicker";
import { Check, Plus, Sun, X } from "lucide-react";

import { moduleFor, stepOf, type ModuleId } from "./v2/steps";
import { Empty } from "./v2/ui";
import { ClashBanner } from "./collab/Peers";
import { Footer as V2Footer, Header as V2Header, Tabs as V2Tabs } from "./v2/Shell";
import { Dual } from "./v2/Dual";
import { useStudioData } from "./v2/useStudioData";
import { loadAccount, useAccount } from "./v2/account";
import { screenFor } from "./v2/screens";
import { withTransition } from "./v2/transition";
import "./v2/v2.css";
import "./v2/motion.css";

type Lang = "id" | "en";

const copy = {
  id: {
    createTitle: "Buat Proyek Desain Baru", newProjectDesc: "Mulai kalkulasi desain PLTS baru",
    projectName: "Nama proyek", projectType: "Jenis sistem", capacityKwp: "Kapasitas (kWp)", status: "Status", cancel: "Batal", create: "Simpan & Buka",
    namePlaceholder: "mis. PLTS Rooftop Pabrik Cikarang 500 kWp",
    planning: "Perencanaan", progress: "Sedang Berjalan", completed: "Selesai",
  },
  en: {
    createTitle: "Create a new project design", newProjectDesc: "Start a new solar PV engineering design",
    projectName: "Project name", projectType: "System type", capacityKwp: "Capacity (kWp)", status: "Status", cancel: "Cancel", create: "Create Project",
    namePlaceholder: "e.g. 500 kWp Rooftop Solar Factory",
    planning: "Planning", progress: "In Progress", completed: "Completed",
  }
};

const VALID_MODULES = [
  "dashboard", "projects", "calculator", "layout", "layout3d", "electrical", "cable",
  "protection", "structure", "cad", "boq", "economics", "survey", "tray", "breaker",
  "mounting", "report", "components", "settings", "admin",
  "location", "string", "battery", "sld", "energy", "tools", "calc", "proposal", "stringtest", "asbuilt", "drone", "site", "kajian"
] as const satisfies readonly ModuleId[];
const isModule = (id: string): id is ModuleId => (VALID_MODULES as readonly string[]).includes(id);
// Fails to compile when a screen is added and its address would open another one.
const EVERY: Exclude<ModuleId, (typeof VALID_MODULES)[number]> extends never ? true : never = true; void EVERY;

interface Route { module: ModuleId; project: Project | null; openNewModal: boolean; /** The address names a project that is not in the list. */ missing?: string }

function parseUrlRoute(projs: Project[]): Route {
  const route = readRoute(projs), module = moduleFor(route.module);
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
  const lang = "id" as Lang;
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
  function navigateTo(module: ModuleId, project?: Project | null, isNew: boolean = false, replace: boolean = false) {
    withTransition(() => applyNavigation(module, project, isNew, replace));
  }

  function applyNavigation(module: ModuleId, project: Project | null | undefined, isNew: boolean, replace: boolean) {
    const targetProject = project !== undefined ? project : activeProject;
    setActive(module);
    if (project !== undefined) {
      setActiveProject(project);
    }
    setMissing(null);
    setModal(isNew);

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

      const [, projs] = await Promise.all([
        api.fetchCatalog().catch(() => null),
        api.fetchProjects(),
      ]);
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
      withTransition(() => {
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


  const t = copy[lang];
  const isAdmin = Boolean(user.isAdmin || user.role === "admin" || user.role === "owner");
  const canEditCatalog = Boolean(user.canEditCatalog || isAdmin || user.role === "engineer");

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
    withTransition(() => setModal(true));
  }

  function closeModal() {
    withTransition(() => {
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

  const studio = useStudioData(activeProject, active);
  const planScale = useCallback(() => layoutScale(studio.design, studio.layout), [studio.design, studio.layout]);
  const screen = screenFor({
    active, lang, data: studio, user, isAdmin, place, planScale, refreshProjects: () => void api.fetchProjects().then(setProjects), canEditCatalog, projects, loading, go: openModule,
    openProject: (p) => openProject(p), startProject: (p) => { setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]); openProject(p, "proposal"); }, addProject: (p) => setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]), newProject: openNewProjectModal, editProject: openEditProjectModal, removeProject: handleDeleteProject,
    onProject: (u) => { setActiveProject((now) => (now?.id === u.id ? u : now)); setProjects((prev) => prev.map((p) => (p.id === u.id ? u : p))); },
  });

  return (
    <div className="solar-studio-app app-shell sv2">
      <main className="main-area">
        <V2Header active={active} project={activeProject} projects={projects} user={user} isAdmin={isAdmin} data={studio} go={openModule}
          openProject={(p) => openProject(p, stepOf(active) ? active : "layout")} newProject={openNewProjectModal} editProject={openEditProjectModal} />
        <ClashBanner session={studio.session} />
        {activeProject && <V2Tabs active={active} go={openModule} data={studio} user={user} isAdmin={isAdmin} />}

        <Dual active={active} data={studio} project={activeProject?.id ?? null}><div className={`page-content ${active === "admin" ? "is-legacy" : ""}`}>
          {missing ? (
            <Empty title="Proyek tidak ditemukan" body="Proyek di alamat ini sudah dihapus, alamatnya salah, atau akun Anda tidak punya akses."
              action={<button type="button" className="s2-btn is-primary" onClick={() => openModule("dashboard")}>Lihat semua proyek</button>} />
          ) : screen}
        </div></Dual>

        {activeProject && stepOf(active) && <V2Footer data={studio} go={openModule} />}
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
                  <option value="Carport">Kanopi parkir (carport)</option>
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
