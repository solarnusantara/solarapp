import { REAL_PROJECTS } from "./defaultProjectsData";
import { hydrateCatalogFromRemote } from "./pvDatabase";
import type { InverterSpec, PVModuleSpec } from "./pvDatabase";

export type SonusUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "engineer" | "viewer" | "user";
  accountType?: "internal" | "external";
  isAdmin?: boolean;
  canEditCatalog?: boolean;
};

export type AdminStudioUser = {
  id: string;
  email: string;
  name: string;
  company: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  projectCount: number;
};

export type AdminStudioProject = {
  id: string;
  name: string;
  clientName: string;
  projectType: string;
  capacityKwp: number;
  status: string;
  visibility: string;
  ownerUserId: string | null;
  updatedAt: string | null;
};

export type AdminOverview = {
  ok: boolean;
  users: AdminStudioUser[];
  projects: AdminStudioProject[];
  catalogCounts: {
    modules: number;
    inverters: number;
  };
};

export type Project = {
  id: string;
  name: string;
  type: "Ground-mounted" | "Rooftop" | "Carport";
  capacity: number;
  status: "In Progress" | "Planning" | "Completed";
  updated: string;
  client_name?: string;
  connection_type?: "On-Grid" | "Hybrid" | "Off-Grid";
  address?: string;
  city?: string;
  lat?: number | null;
  lng?: number | null;
  visibility?: "internal_org" | "private" | "shared";
  owner_user_id?: string | null;
  layout_data?: any;
  boq_data?: any;
};

function getLocalProjectsKey(): string {
  const u = getCurrentUser();
  return `sonus_solar_studio_projects_v3_${u.id}`;
}

export function getCurrentUser(): SonusUser {
  const win = window as any;
  if (win?.SONUS_USER && typeof win.SONUS_USER === "object") {
    return {
      id: win.SONUS_USER.id || "guest",
      name: win.SONUS_USER.name || "Engineer",
      email: win.SONUS_USER.email || "engineer@sonus.id",
      role: (win.SONUS_USER.role as any) || "engineer",
      accountType: win.SONUS_USER.accountType === "external" ? "external" : "internal",
    };
  }
  return {
    id: "guest",
    name: "Sonus Engineer",
    email: "engineer@sonus.id",
    role: "engineer",
    accountType: "internal",
  };
}

export function getInitialProjectId(): string | null {
  const win = window as any;
  if (win?.SONUS_ACTIVE_PROJECT_ID && typeof win.SONUS_ACTIVE_PROJECT_ID === "string" && win.SONUS_ACTIVE_PROJECT_ID.trim() !== "") {
    return win.SONUS_ACTIVE_PROJECT_ID.trim();
  }
  const params = new URLSearchParams(window.location.search);
  return params.get("project_id") || params.get("id") || null;
}

function mapRemoteProject(p: any): Project {
  const rawType = String(p.type || p.project_type || "Rooftop");
  const type: Project["type"] = rawType.toLowerCase().includes("ground")
    ? "Ground-mounted"
    : rawType.toLowerCase().includes("carport")
      ? "Carport"
      : "Rooftop";
  return {
    id: String(p.id),
    name: p.name || p.project_code || "Untitled Project",
    type,
    capacity: Number(p.capacity || p.capacity_kwp || 0),
    status: p.status === "Completed" ? "Completed" : p.status === "In Progress" ? "In Progress" : "Planning",
    updated: p.updated || (p.updated_at ? new Date(p.updated_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "Aktif"),
    client_name: p.client_name || "",
    connection_type: p.connection_type === "Hybrid" ? "Hybrid" : p.connection_type === "Off-Grid" ? "Off-Grid" : "On-Grid",
    address: p.address || "",
    city: p.city || "",
    lat: typeof p.lat === "number" ? p.lat : null,
    lng: typeof p.lng === "number" ? p.lng : null,
    visibility: p.visibility,
    owner_user_id: p.owner_user_id ?? null,
    layout_data: p.layout_data,
    boq_data: p.boq_data,
  };
}

export async function fetchStudioMe(): Promise<SonusUser | null> {
  try {
    const res = await fetch("/api/design/studio-me", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data = await res.json();
    const u = data?.user;
    if (!u || !u.id) return null;
    return {
      id: String(u.id),
      name: u.name || "Engineer",
      email: u.email || "",
      role: (u.role as SonusUser["role"]) || "user",
      accountType: u.accountType === "external" ? "external" : "internal",
      isAdmin: Boolean(u.isAdmin),
      canEditCatalog: Boolean(u.canEditCatalog),
    };
  } catch (err) {
    console.warn("Could not fetch studio identity:", err);
    return null;
  }
}

export async function fetchAdminOverview(): Promise<AdminOverview | null> {
  try {
    const res = await fetch("/api/design/admin/overview", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.ok) return null;
    return {
      ok: true,
      users: Array.isArray(data.users) ? data.users : [],
      projects: Array.isArray(data.projects) ? data.projects : [],
      catalogCounts: {
        modules: Number(data.catalogCounts?.modules || 0),
        inverters: Number(data.catalogCounts?.inverters || 0),
      },
    };
  } catch (err) {
    console.warn("Could not fetch admin overview:", err);
    return null;
  }
}

export async function updateStudioUser(
  id: string,
  patch: { role?: string; isActive?: boolean }
): Promise<void> {
  const res = await fetch(`/api/design/admin/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error(`Failed to update user (${res.status})`);
  }
}

export async function fetchProjects(): Promise<Project[]> {
  try {
    const res = await fetch("/api/design/projects", { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        const mapped = data.map(mapRemoteProject);
        await saveLocalProjects(mapped);
        return mapped;
      }
    }
  } catch (err) {
    console.warn("Could not fetch remote projects, falling back to local storage:", err);
  }

  // Fallback to user-scoped localStorage (only when offline/standalone dev)
  try {
    const raw = localStorage.getItem(getLocalProjectsKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  if (getCurrentUser().accountType === "external") {
    return [];
  }
  return REAL_PROJECTS;
}

export async function saveLocalProjects(projects: Project[]) {
  try {
    localStorage.setItem(getLocalProjectsKey(), JSON.stringify(projects));
  } catch {}
}

export async function createProject(newProject: Omit<Project, "id" | "updated">): Promise<Project> {
  const project: Project = {
    ...newProject,
    id: "proj-" + Date.now(),
    updated: new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }),
  };

  try {
    const res = await fetch("/api/design/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(project),
    });
    if (res.ok) {
      const saved = await res.json();
      if (saved && saved.id) {
        const mapped = mapRemoteProject(saved);
        const existing = await fetchProjects();
        await saveLocalProjects([mapped, ...existing.filter((p) => p.id !== mapped.id)]);
        return mapped;
      }
    }
  } catch (err) {
    console.warn("Failed to persist project remotely:", err);
  }

  const existing = await fetchProjects();
  const updated = [project, ...existing];
  await saveLocalProjects(updated);
  return project;
}

export async function updateProject(id: string, patch: Partial<Project>): Promise<Project | null> {
  try {
    const res = await fetch(`/api/design/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const saved = await res.json();
      if (saved && saved.id) {
        const mapped = mapRemoteProject(saved);
        const existing = await fetchProjects();
        await saveLocalProjects(existing.map((p) => (p.id === id ? mapped : p)));
        return mapped;
      }
    }
  } catch (err) {
    console.warn("Failed to update project remotely:", err);
  }
  return null;
}

export async function deleteProject(id: string): Promise<boolean> {
  try {
    await fetch(`/api/design/projects/${id}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
  } catch (err) {
    console.warn("Failed to delete project remotely:", err);
  }

  const existing = await fetchProjects();
  const updated = existing.filter((p) => p.id !== id);
  await saveLocalProjects(updated);
  return true;
}

export async function fetchProjectLayout(projectId: string): Promise<any | null> {
  try {
    const res = await fetch(`/api/design/projects/${projectId}/layout`, { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      if (data && Object.keys(data).length > 0) return data;
    }
  } catch (err) {
    console.warn("Failed to fetch remote layout:", err);
  }
  return null;
}

export async function saveProjectLayout(projectId: string, layoutData: any): Promise<boolean> {
  try {
    const res = await fetch(`/api/design/projects/${projectId}/layout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(layoutData),
    });
    return res.ok;
  } catch (err) {
    console.warn("Failed to save remote layout:", err);
    return false;
  }
}

export async function fetchProjectBoq(projectId: string): Promise<any | null> {
  try {
    const res = await fetch(`/api/design/projects/${projectId}/boq`, { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      if (data && Object.keys(data).length > 0) return data;
    }
  } catch (err) {
    console.warn("Failed to fetch remote boq:", err);
  }
  return null;
}

export async function saveProjectBoq(projectId: string, boqData: any): Promise<boolean> {
  try {
    const res = await fetch(`/api/design/projects/${projectId}/boq`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(boqData),
    });
    return res.ok;
  } catch (err) {
    console.warn("Failed to save remote boq:", err);
    return false;
  }
}

export async function fetchCatalog(): Promise<{
  modules: PVModuleSpec[];
  inverters: InverterSpec[];
} | null> {
  try {
    const res = await fetch("/api/design/catalog", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data = await res.json();
    const modules = Array.isArray(data?.modules) ? (data.modules as PVModuleSpec[]) : [];
    const inverters = Array.isArray(data?.inverters) ? (data.inverters as InverterSpec[]) : [];
    hydrateCatalogFromRemote(modules, inverters);
    return { modules, inverters };
  } catch (err) {
    console.warn("Could not fetch remote catalog, keeping built-in fallback:", err);
    return null;
  }
}

export async function saveCatalogPvModule(mod: PVModuleSpec): Promise<PVModuleSpec> {
  const res = await fetch("/api/design/catalog/pv", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(mod),
  });
  if (!res.ok) {
    throw new Error(`Failed to save PV module (${res.status})`);
  }
  const data = await res.json().catch(() => null);
  await fetchCatalog();
  return (data?.module as PVModuleSpec | undefined) ?? mod;
}

export async function deleteCatalogPvModule(id: string): Promise<void> {
  const res = await fetch(`/api/design/catalog/pv/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete PV module (${res.status})`);
  }
  await fetchCatalog();
}

export async function saveCatalogInverter(inv: InverterSpec): Promise<InverterSpec> {
  const res = await fetch("/api/design/catalog/inverter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(inv),
  });
  if (!res.ok) {
    throw new Error(`Failed to save inverter (${res.status})`);
  }
  const data = await res.json().catch(() => null);
  await fetchCatalog();
  return (data?.inverter as InverterSpec | undefined) ?? inv;
}

export async function deleteCatalogInverter(id: string): Promise<void> {
  const res = await fetch(`/api/design/catalog/inverter/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw new Error(`Failed to delete inverter (${res.status})`);
  }
  await fetchCatalog();
}
