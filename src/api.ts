import { upsertHelioCatalog } from "./pvDatabase";
import {
  saveHelioDatasheet, uploadHelioCharacterization,
  type DatasheetPayload, type HelioSaveResult,
} from "./helioCatalog";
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
  visibility?: "internal_org" | "private" | "company";
  org_id?: string | null;
  owner_name?: string;
  /** Delete it, hand it over, or decide who sees it. */
  can_manage?: boolean;
  owner_user_id?: string | null;
  layout_data?: any;
  boq_data?: any;
};

function getLocalProjectsKey(): string {
  const u = getCurrentUser();
  return `sonus_solar_studio_projects_v3_${u.id}`;
}

export function getCurrentUser(): SonusUser {
  const win = typeof window === "undefined" ? null : (window as any);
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
    org_id: p.org_id ?? null,
    owner_name: p.owner_name ?? "",
    can_manage: p.can_manage,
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

  return [];
}

export async function saveLocalProjects(projects: Project[]) {
  try {
    localStorage.setItem(getLocalProjectsKey(), JSON.stringify(projects));
  } catch {}
}

/** Why a project request was not stored, or null when it was. An expired sign-in answers with the login page, a 200. */
async function projectError(send: () => Promise<Response>, use: (r: Response) => Promise<boolean>): Promise<string | null> {
  const r = await send().catch(() => null);
  if (!r) return "Tidak ada koneksi. Belum tersimpan, coba lagi.";
  if (r.redirected || r.status === 401) return "Sesi masuk sudah habis. Muat ulang halaman untuk masuk lagi.";
  if (r.status === 403) return "Akun ini tidak boleh mengubah proyek.";
  if (await use(r).catch(() => false)) return null;
  return "Server menolak permintaan ini. Belum tersimpan, coba lagi.";
}

/** Resolves only with a project the server has stored; otherwise throws with the reason. */
export async function createProject(newProject: Omit<Project, "id" | "updated">): Promise<Project> {
  let made: Project | null = null;
  const error = await projectError(
    () => fetch("/api/design/projects", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(newProject) }),
    async (r) => { const saved = r.ok ? await r.json() : null; made = saved?.id ? mapRemoteProject(saved) : null; return !!made; },
  );
  if (error || !made) throw new Error(error ?? "");
  const mapped: Project = made;
  const existing = await fetchProjects();
  await saveLocalProjects([mapped, ...existing.filter((p) => p.id !== mapped.id)]);
  return mapped;
}

/** Throws with the reason when the change was not stored. */
export async function updateProject(id: string, patch: Partial<Project>): Promise<Project> {
  let made: Project | null = null;
  const error = await projectError(
    () => fetch(`/api/design/projects/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(patch) }),
    async (r) => { const saved = r.ok ? await r.json() : null; made = saved?.id ? mapRemoteProject(saved) : null; return !!made; },
  );
  if (error || !made) throw new Error(error ?? "");
  const mapped: Project = made;
  const existing = await fetchProjects();
  await saveLocalProjects(existing.map((p) => (p.id === id ? mapped : p)));
  return mapped;
}

/** Moves it to the trash. Throws with the reason when the project is still there; one that is already gone counts as deleted.
 *  `undo`: a project made a moment ago that could not be filled is removed for good. */
export async function deleteProject(id: string, undo = false): Promise<void> {
  const error = await projectError(() => fetch(`/api/design/projects/${id}${undo ? "?undo=true" : ""}`, { method: "DELETE", credentials: "same-origin" }), async (r) => r.ok || r.status === 404);
  if (error) throw new Error(error);
  await saveLocalProjects((await fetchProjects()).filter((p) => p.id !== id));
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

/** Fired with { projectId, layout } when the layout changes here or on another computer. */
export const LAYOUT_SAVED_EVENT = "sonus-layout-saved";

/** Replaces the whole stored layout. Only for servers without shared editing; see src/collab/session.ts. */
export async function postWholeLayout(projectId: string, layoutData: any): Promise<boolean> {
  try {
    const res = await fetch(`/api/design/projects/${projectId}/layout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(layoutData),
    });
    return res.ok && !res.redirected;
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
    return res.ok && !res.redirected;
  } catch (err) {
    console.warn("Failed to save remote boq:", err);
    return false;
  }
}

export type EconomicsData = {
  capacityKwp: number;
  annualKwh: number;
  capexIdr: number;
  tariffIdr: number;
  escalationPct: number;
  omPct: number;
  degradationPct: number;
  discountRatePct: number;
  lifetimeYears: number;
  updatedBy?: string;
  updatedAt?: string;
};

export async function fetchProjectEconomics(projectId: string): Promise<EconomicsData | null> {
  try {
    const res = await fetch(`/api/design/economics/${encodeURIComponent(projectId)}`, {
      credentials: "same-origin",
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok && data?.economics) return data.economics as EconomicsData;
    }
  } catch (err) {
    console.warn("Failed to fetch economics:", err);
  }
  return null;
}

export async function saveProjectEconomics(
  projectId: string,
  payload: EconomicsData
): Promise<EconomicsData | null> {
  try {
    const res = await fetch(`/api/design/economics/${encodeURIComponent(projectId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok && data?.economics) return data.economics as EconomicsData;
    }
  } catch (err) {
    console.warn("Failed to save economics:", err);
  }
  return null;
}

export type PowerCalculatorMonth = {
  month: number;
  label: string;
  kwhTotal: number;
  kwhLwbp: number;
  opHoursPerDay: number;
  workDays: number;
  lwbpHoursPerDay: number;
};

export type PowerCalculatorData = {
  customerName: string;
  address: string;
  plnId: string;
  installedKva: number;
  tariffGroup: string;
  dataYear: number;
  months: PowerCalculatorMonth[];
  updatedBy?: string;
  updatedAt?: string;
};

export async function fetchProjectCalculator(projectId: string): Promise<PowerCalculatorData | null> {
  try {
    const res = await fetch(`/api/design/calculator/${encodeURIComponent(projectId)}`, {
      credentials: "same-origin",
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok && data?.calculator) return data.calculator as PowerCalculatorData;
    }
  } catch (err) {
    console.warn("Failed to fetch power calculator:", err);
  }
  return null;
}

export async function saveProjectCalculator(
  projectId: string,
  payload: PowerCalculatorData
): Promise<PowerCalculatorData | null> {
  try {
    const res = await fetch(`/api/design/calculator/${encodeURIComponent(projectId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok && data?.calculator) return data.calculator as PowerCalculatorData;
    }
  } catch (err) {
    console.warn("Failed to save power calculator:", err);
  }
  return null;
}

export type HourlySimRequest = {
  lat: number;
  lng: number;
  capacityKwp: number;
  inverterAcKw?: number;
  tiltDeg?: number;
  azimuthDeg?: number;
  tempCoeffPmaxPctPerC?: number;
  inverterEffPct?: number;
  mountingType?: "ground" | "tilted" | "flush";
  albedo?: number;
  soilingPct?: number;
  shadingPct?: number;
  mismatchPct?: number;
  lidPct?: number;
  dcLossPct?: number;
  acLossPct?: number;
  availabilityPct?: number;
  weatherYear?: number;
  /** Roof directions, simulated one by one. Shade is the part without sun, by month and hour of solar time. */
  planes?: Array<{ tiltDeg: number; azimuthDeg: number; kwp: number; beamShade?: number[][]; diffuseShade?: number; /** Microinverters on this direction, kW. Not sent: each direction is then asked for on its own. */ acKw?: number }>;
  /** Module electronics behind the figures above, to name the losses. Not sent. */
  mlpe?: SimMlpe;
  /** One year of hourly weather; the server uses NASA POWER for `weatherYear` without it. */
  weather?: { name: string; utcOffsetH: number; instantH: number; ghi: number[]; dni: number[]; dhi: number[]; temp: number[]; wind: number[] };
  /** Ask for the energy of every hour as well. */
  includeHourly?: boolean;
};

export type SimMlpe = { kind: "micro" | "optimiser"; effPct: number; /** The string inverter's own efficiency, with optimisers. */ stringEffPct: number | null };
export type HourlySimResponse = {
  mlpe?: SimMlpe;
  ok: boolean;
  source: string;
  weatherYear: number;
  /** Missing on servers that only know NASA POWER. */
  weatherName?: string;
  hoursSimulated: number;
  /** How many roof directions were simulated; missing on servers that take one for all. */
  planes?: number;
  capacityKwp: number;
  inverterAcKw: number;
  ghiKwhM2: number;
  poaKwhM2: number;
  energyAcKwh: number;
  energyAcMwh: number;
  specificYield: number;
  pr: number;
  avgDaytimeTempC: number;
  avgWeightedCellTempC: number;
  losses: {
    iamPct: number;
    soilingPct: number;
    shadingPct: number;
    temperaturePct: number;
    mismatchPct: number;
    lidPct: number;
    dcWiringPct: number;
    inverterEffPct: number;
    clippingPct: number;
    acWiringPct: number;
    availabilityPct: number;
    totalLossPct: number;
  };
  monthly: Array<{
    month: string;
    monthIndex: number;
    ghiKwhM2: number;
    poaKwhM2: number;
    energyAcKwh: number;
    pr: number;
    avgDaytimeTempC: number;
    avgWeightedCellTempC: number;
    clippingKwh: number;
  }>;
  heatmap12x24: number[][];
  /** AC energy of 8,760 hours, kWh, when asked for; missing on servers that cannot. */
  hourlyAcKwh?: number[];
  /** Clock of those hours. Filled in by the browser. */
  utcOffsetH?: number;
  assumptions: {
    thermalModel: string;
    iamModel: string;
    transpositionModel: string;
    azimuthConvention: string;
    datasheetOnly: boolean;
  };
};

export async function runHourlySimulation(req: HourlySimRequest): Promise<HourlySimResponse | null> {
  try {
    const res = await fetch("/api/design/sim/hourly", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(req),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok) return data as HourlySimResponse;
    }
  } catch (err) {
    console.warn("Hourly 8760 simulation failed:", err);
  }
  return null;
}

/**
 * Loads the first page of each kind from helio and merges it into the stores (built-ins stay).
 * This is a full refresh: `helio:` items loaded earlier that are no longer returned are dropped.
 */
export async function fetchCatalog(): Promise<{
  modules: PVModuleSpec[];
  inverters: InverterSpec[];
} | null> {
  // Single Source of Truth: PostgreSQL Studio Catalog (/api/design/catalog)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("/api/design/catalog", { credentials: "include" });
      if (res.ok) {
        const pg = await res.json();
        const modules: PVModuleSpec[] = Array.isArray(pg?.modules) ? pg.modules : [];
        const inverters: InverterSpec[] = Array.isArray(pg?.inverters) ? pg.inverters : [];
        if (modules.length > 0 || inverters.length > 0) {
          upsertHelioCatalog({ modules, inverters }, false);
          return { modules, inverters };
        }
      }
      if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      console.warn("Could not fetch PostgreSQL studio catalog, keeping built-in fallback:", err);
    }
  }
  return null;
}

/** Manual datasheet form -> helio. Refetches the catalog afterwards. */
export async function saveCatalogDatasheet(body: DatasheetPayload): Promise<HelioSaveResult> {
  const r = await saveHelioDatasheet(body);
  await fetchCatalog();
  return r;
}

/** PAN (module) / OND (inverter) upload -> helio characterization. Refetches afterwards. */
export async function uploadCatalogFile(file: File, format: "pan" | "ond"): Promise<HelioSaveResult> {
  const r = await uploadHelioCharacterization(file, format);
  await fetchCatalog();
  return r;
}
