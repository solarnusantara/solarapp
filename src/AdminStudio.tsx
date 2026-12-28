import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, ShieldCheck, Users, FolderOpen, Database, ArrowRight, Globe, Server } from "lucide-react";
import * as api from "./api";
import type { AdminOverview, AdminStudioUser } from "./api";

interface Props {
  currentUserId: string;
  onOpenCatalog?: () => void;
}

const panelStyle: React.CSSProperties = {
  background: "#0b120e",
  border: "1px solid #1d2e23",
  borderRadius: 10,
};

const ROLE_OPTIONS = ["admin", "engineer", "user"];

interface ApiRegistryItem {
  name: string;
  endpoint: string;
  method: string;
  auth: string;
  location: string;
  purpose: string;
  status: "Aktif" | "Opsional" | "Siap Pakai";
}

const EXTERNAL_APIS: ApiRegistryItem[] = [
  {
    name: "NASA POWER Hourly API",
    endpoint: "https://power.larc.nasa.gov/api/temporal/hourly/point",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "backend/src/sim.rs",
    purpose: "Data cuaca & radiasi per jam (GHI, DNI, DIFF, T2M, WS2M) untuk simulasi 8.784 jam & perhitungan PR.",
    status: "Aktif",
  },
  {
    name: "NASA POWER Climatology API",
    endpoint: "https://power.larc.nasa.gov/api/temporal/climatology/point",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "src/gisSolarService.ts",
    purpose: "Data klimatologi bulanan jangka panjang untuk estimasi awal lokasi & fallback.",
    status: "Aktif",
  },
  {
    name: "PVGIS v5.3 TMY (EU JRC)",
    endpoint: "https://re.jrc.ec.europa.eu/api/v5_3/tmy",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "backend/src/sim.rs",
    purpose: "Data Typical Meteorological Year (TMY) sebagai pembanding / sumber cuaca alternatif.",
    status: "Siap Pakai",
  },
  {
    name: "Google Maps JS & Static Maps API",
    endpoint: "https://maps.googleapis.com/maps/api/{js,staticmap}",
    method: "GET",
    auth: "API Key (VITE_GOOGLE_MAPS_API_KEY)",
    location: "src/GoogleMapsModal.tsx, src/ProjectLocationPicker.tsx",
    purpose: "Peta satelit interaktif, pemilihan koordinat tapak, dan tangkapan peta 2D/PDF.",
    status: "Aktif",
  },
  {
    name: "Google Solar API",
    endpoint: "https://solar.googleapis.com/v1/buildingInsights:findClosest",
    method: "GET",
    auth: "API Key (Google Cloud)",
    location: "src/gisSolarService.ts",
    purpose: "Insight bentuk atap & potensi surya otomatis pada area yang didukung Google Solar.",
    status: "Opsional",
  },
  {
    name: "Open-Meteo Elevation API",
    endpoint: "https://api.open-meteo.com/v1/elevation",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "src/PVLayout3D.tsx",
    purpose: "Data ketinggian permukaan (DEM) untuk visualisasi kontur tapak 3D.",
    status: "Aktif",
  },
  {
    name: "Open-Meteo Air Quality & Rain Archive",
    endpoint: "https://air-quality-api.open-meteo.com/v1/air-quality + archive-api.open-meteo.com",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "backend/src/soiling.rs",
    purpose: "Data PM2.5, PM10, dan curah hujan 365 hari untuk estimasi soiling dinamis (model HSU).",
    status: "Aktif",
  },
  {
    name: "OpenStreetMap Nominatim",
    endpoint: "https://nominatim.openstreetmap.org/{search,reverse}",
    method: "GET",
    auth: "Tanpa API key (Publik)",
    location: "src/ProjectLocationPicker.tsx",
    purpose: "Pencarian alamat ke koordinat (geocoding) dan koordinat ke alamat (reverse geocoding).",
    status: "Aktif",
  },
  {
    name: "OpenStreetMap Overpass API",
    endpoint: "https://overpass-api.de/api/interpreter",
    method: "POST",
    auth: "Tanpa API key (Publik)",
    location: "src/gisSolarService.ts",
    purpose: "Pencarian gardu induk / infrastruktur jaringan listrik terdekat untuk interkoneksi PLN.",
    status: "Aktif",
  },
];

const INTERNAL_APIS: ApiRegistryItem[] = [
  {
    name: "Health Check",
    endpoint: "/health",
    method: "GET",
    auth: "Publik",
    location: "backend/src/main.rs",
    purpose: "Status kesehatan microservice sonus-studio-api (Rust Axum, port 4100).",
    status: "Aktif",
  },
  {
    name: "Admin Overview & Users",
    endpoint: "/api/design/studio-me, /admin/overview, /admin/users/{id}",
    method: "GET, PATCH",
    auth: "Cookie Session (Admin)",
    location: "backend/src/admin.rs",
    purpose: "Sesi pengguna Studio, ringkasan metrik, kelola role & status aktif akun.",
    status: "Aktif",
  },
  {
    name: "Katalog Komponen",
    endpoint: "/api/design/catalog (+ /pv, /inverter)",
    method: "GET, POST, DELETE",
    auth: "Cookie Session",
    location: "backend/src/catalog.rs",
    purpose: "CRUD database modul PV & inverter di PostgreSQL (studio_pv_modules, studio_inverters).",
    status: "Aktif",
  },
  {
    name: "Simulasi Energi 8.784 Jam & Soiling",
    endpoint: "/api/design/sim/hourly, /sim/pvgis, /sim/soiling",
    method: "POST, GET",
    auth: "Cookie Session / Internal",
    location: "backend/src/sim.rs, backend/src/soiling.rs",
    purpose: "Perhitungan POA, suhu sel (Ross), IAM (ASHRAE), PR IEC 61724, dan rekomendasi soiling HSU.",
    status: "Aktif",
  },
  {
    name: "Ekonomi Proyek (ROI)",
    endpoint: "/api/design/economics/{project_id}",
    method: "GET, POST",
    auth: "Cookie Session",
    location: "backend/src/economics.rs",
    purpose: "Simpan & baca asumsi finansial, CAPEX, tarif PLN, dan proyeksi ROI per proyek.",
    status: "Aktif",
  },
  {
    name: "Kalkulator Daya PLN",
    endpoint: "/api/design/calculator/{project_id}",
    method: "GET, POST",
    auth: "Cookie Session",
    location: "backend/src/calculator.rs",
    purpose: "Simpan & baca profil tagihan 12 bulan, daya kontrak kVA, dan rekomendasi kapasitas kWp.",
    status: "Aktif",
  },
  {
    name: "Condition Set (Rugi Sistem)",
    endpoint: "/api/design/conditions/{project_id}",
    method: "GET, POST",
    auth: "Cookie Session",
    location: "backend/src/conditions.rs",
    purpose: "Simpan & baca asumsi soiling, racking, suhu sel, dan efisiensi inverter di PostgreSQL.",
    status: "Siap Pakai",
  },
];

function formatDate(value: string | null): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AdminStudio({ currentUserId, onOpenCatalog }: Props) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"users" | "projects" | "apis">("users");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const data = await api.fetchAdminOverview();
    if (!data) {
      setError("Gagal memuat data Admin Studio atau akses ditolak.");
      setOverview(null);
    } else {
      setOverview(data);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const users = overview?.users ?? [];
  const projects = overview?.projects ?? [];

  const adminCount = useMemo(
    () => users.filter((u) => (u.role || "").toLowerCase() === "admin").length,
    [users]
  );

  const filteredProjects = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return projects;
    return projects.filter((p) =>
      [p.name, p.clientName, p.projectType, p.status, p.visibility]
        .some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [projects, search]);

  async function handleUpdateUser(u: AdminStudioUser, patch: { role?: string; isActive?: boolean }) {
    setBusyId(u.id);
    setError(null);
    try {
      await api.updateStudioUser(u.id, patch);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((x) =>
                x.id === u.id ? { ...x, ...patch } : x
              ),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui pengguna.");
    } finally {
      setBusyId(null);
    }
  }

  const kpiCards = [
    { label: "Total Pengguna", value: users.length, icon: <Users size={16} /> },
    { label: "Admin", value: adminCount, icon: <ShieldCheck size={16} /> },
    { label: "Total Proyek", value: projects.length, icon: <FolderOpen size={16} /> },
    {
      label: "Katalog (PV + Inverter)",
      value: `${overview?.catalogCounts.modules ?? 0} + ${overview?.catalogCounts.inverters ?? 0}`,
      icon: <Database size={16} />,
    },
    {
      label: "API Terdaftar",
      value: `${EXTERNAL_APIS.length} + ${INTERNAL_APIS.length}`,
      icon: <Globe size={16} />,
    },
  ];

  return (
    <div style={{ padding: "24px 32px", color: "#edf5ef", width: "100%", maxWidth: "none", boxSizing: "border-box" }}>
      <style>{`
        .admin-api-table {
          width: 100%;
          table-layout: fixed;
          border-collapse: collapse;
        }
        .admin-api-table th,
        .admin-api-table td {
          white-space: normal !important;
          word-break: break-word;
          overflow-wrap: anywhere;
          vertical-align: top;
          padding: 10px 12px;
        }
        .admin-api-table td:last-child,
        .admin-api-table th:last-child {
          text-align: right;
        }
      `}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#b8f36b", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            <ShieldCheck size={14} /> Admin Studio
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>Konsol Administrasi Sonus Studio</h1>
          <p style={{ margin: 0, fontSize: 13, color: "#8aa092" }}>
            Kelola pengguna, peran, dan proyek dari dalam aplikasi.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="secondary-button"
            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "8px 12px" }}
          >
            <RefreshCw size={14} /> Muat Ulang
          </button>
          {onOpenCatalog && (
            <button
              type="button"
              onClick={onOpenCatalog}
              className="primary-button"
              style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "8px 12px" }}
            >
              Kelola Katalog Komponen <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div style={{ background: "#2a1313", border: "1px solid #7f1d1d", borderRadius: 8, padding: "10px 14px", marginBottom: 16, color: "#fca5a5", fontSize: 12 }}>
          {error}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 18 }}>
        {kpiCards.map((card) => (
          <div key={card.label} style={{ ...panelStyle, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#8aa092", fontSize: 11, fontWeight: 600 }}>
              <span>{card.label}</span>
              <span style={{ color: "#b8f36b" }}>{card.icon}</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{card.value}</div>
          </div>
        ))}
      </div>

      <div style={{ ...panelStyle, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #1d2e23", paddingBottom: 12, marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 6, background: "#080d0a", padding: 3, borderRadius: 8, border: "1px solid #1d2e23" }}>
            <button
              type="button"
              onClick={() => setTab("users")}
              style={{
                border: "none",
                borderRadius: 6,
                padding: "7px 14px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                background: tab === "users" ? "#b8f36b" : "transparent",
                color: tab === "users" ? "#0a130c" : "#8aa092",
              }}
            >
              Pengguna Studio ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("projects")}
              style={{
                border: "none",
                borderRadius: 6,
                padding: "7px 14px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                background: tab === "projects" ? "#b8f36b" : "transparent",
                color: tab === "projects" ? "#0a130c" : "#8aa092",
              }}
            >
              Semua Proyek ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("apis")}
              style={{
                border: "none",
                borderRadius: 6,
                padding: "7px 14px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                background: tab === "apis" ? "#b8f36b" : "transparent",
                color: tab === "apis" ? "#0a130c" : "#8aa092",
              }}
            >
              Inventaris API ({EXTERNAL_APIS.length + INTERNAL_APIS.length})
            </button>
          </div>

          {tab === "projects" && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#080d0a", border: "1px solid #1d2e23", borderRadius: 6, padding: "6px 10px" }}>
              <Search size={14} color="#8aa092" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari proyek, klien..."
                style={{ background: "transparent", border: "none", outline: "none", color: "#edf5ef", fontSize: 12, width: 200 }}
              />
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ padding: 24, textAlign: "center", color: "#8aa092", fontSize: 13 }}>Memuat data...</div>
        ) : tab === "users" ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Perusahaan</th>
                  <th>Jumlah Proyek</th>
                  <th>Role</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const roleValue = ROLE_OPTIONS.includes((u.role || "").toLowerCase())
                    ? u.role.toLowerCase()
                    : "user";
                  return (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.name || "-"}</strong>
                        {isSelf && (
                          <span style={{ marginLeft: 6, fontSize: 10, color: "#b8f36b", border: "1px solid #2a4a33", borderRadius: 4, padding: "1px 5px" }}>
                            (Anda)
                          </span>
                        )}
                      </td>
                      <td>{u.email}</td>
                      <td>{u.company || "-"}</td>
                      <td>{u.projectCount}</td>
                      <td>
                        <select
                          value={roleValue}
                          disabled={isSelf || busyId === u.id}
                          onChange={(e) => handleUpdateUser(u, { role: e.target.value })}
                          style={{
                            background: "#080d0a",
                            color: "#edf5ef",
                            border: "1px solid #1d2e23",
                            borderRadius: 6,
                            padding: "5px 8px",
                            fontSize: 12,
                            opacity: isSelf ? 0.5 : 1,
                          }}
                        >
                          <option value="admin">admin</option>
                          <option value="engineer">engineer</option>
                          <option value="user">user</option>
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          disabled={isSelf || busyId === u.id}
                          onClick={() => handleUpdateUser(u, { isActive: !u.isActive })}
                          style={{
                            background: u.isActive ? "#12291a" : "#2a1717",
                            color: u.isActive ? "#b8f36b" : "#f87171",
                            border: `1px solid ${u.isActive ? "#2a4a33" : "#4a2222"}`,
                            borderRadius: 6,
                            padding: "5px 10px",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: isSelf ? "not-allowed" : "pointer",
                            opacity: isSelf ? 0.5 : 1,
                          }}
                        >
                          {u.isActive ? "Aktif" : "Nonaktif"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!users.length && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#8aa092" }}>
                      Belum ada pengguna.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === "projects" ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama Proyek</th>
                  <th>Klien</th>
                  <th>Kapasitas (kWp)</th>
                  <th>Tipe</th>
                  <th>Status</th>
                  <th>Visibilitas</th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name || "-"}</strong>
                      <div style={{ fontSize: 10, color: "#8aa092" }}>Diperbarui {formatDate(p.updatedAt)}</div>
                    </td>
                    <td>{p.clientName || "-"}</td>
                    <td>{Number(p.capacityKwp || 0).toLocaleString()} kWp</td>
                    <td>{p.projectType}</td>
                    <td>{p.status}</td>
                    <td>{p.visibility}</td>
                  </tr>
                ))}
                {!filteredProjects.length && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#8aa092" }}>
                      Tidak ada proyek ditemukan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, fontSize: 13, fontWeight: 700, color: "#edf5ef" }}>
                <Globe size={15} color="#b8f36b" /> API Eksternal (Pihak Ketiga) — {EXTERNAL_APIS.length} endpoint
              </div>
              <div style={{ width: "100%", overflowX: "hidden" }}>
                <table className="admin-api-table">
                  <colgroup>
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "27%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "10%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Nama API</th>
                      <th>Endpoint</th>
                      <th>Method &amp; Auth</th>
                      <th>Fungsi</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EXTERNAL_APIS.map((item) => (
                      <tr key={item.name}>
                        <td>
                          <strong>{item.name}</strong>
                          <div style={{ fontSize: 10, color: "#8aa092", fontFamily: "monospace", marginTop: 2 }}>{item.location}</div>
                        </td>
                        <td style={{ fontSize: 11, fontFamily: "monospace", color: "#cfe0d5" }}>{item.endpoint}</td>
                        <td style={{ fontSize: 11 }}>
                          <div style={{ fontWeight: 700, color: "#b8f36b" }}>{item.method}</div>
                          <div style={{ color: "#8aa092", marginTop: 2 }}>{item.auth}</div>
                        </td>
                        <td style={{ fontSize: 12, color: "#cfe0d5", lineHeight: 1.45 }}>{item.purpose}</td>
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "3px 8px",
                              borderRadius: 999,
                              background: item.status === "Aktif" ? "#12291a" : "#1a221d",
                              color: item.status === "Aktif" ? "#b8f36b" : "#9fb3a6",
                              border: `1px solid ${item.status === "Aktif" ? "#2a4a33" : "#2e3d33"}`,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, fontSize: 13, fontWeight: 700, color: "#edf5ef" }}>
                <Server size={15} color="#b8f36b" /> API Internal (`sonus-studio-api` / PostgreSQL) — {INTERNAL_APIS.length} grup route
              </div>
              <div style={{ width: "100%", overflowX: "hidden" }}>
                <table className="admin-api-table">
                  <colgroup>
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "27%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "10%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Modul</th>
                      <th>Endpoint</th>
                      <th>Method &amp; Auth</th>
                      <th>Fungsi</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {INTERNAL_APIS.map((item) => (
                      <tr key={item.name}>
                        <td>
                          <strong>{item.name}</strong>
                          <div style={{ fontSize: 10, color: "#8aa092", fontFamily: "monospace" }}>{item.location}</div>
                        </td>
                        <td style={{ fontSize: 11, fontFamily: "monospace", color: "#cfe0d5", wordBreak: "break-all" }}>{item.endpoint}</td>
                        <td style={{ fontSize: 11 }}>
                          <div style={{ fontWeight: 700, color: "#b8f36b" }}>{item.method}</div>
                          <div style={{ color: "#8aa092" }}>{item.auth}</div>
                        </td>
                        <td style={{ fontSize: 12, color: "#cfe0d5", maxWidth: 320 }}>{item.purpose}</td>
                        <td>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "3px 8px",
                              borderRadius: 999,
                              background: item.status === "Aktif" ? "#12291a" : "#1a221d",
                              color: item.status === "Aktif" ? "#b8f36b" : "#9fb3a6",
                              border: `1px solid ${item.status === "Aktif" ? "#2a4a33" : "#2e3d33"}`,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ background: "#0e1712", border: "1px solid #24382b", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#9fb3a6", lineHeight: 1.5 }}>
              <strong style={{ color: "#edf5ef" }}>Catatan model soiling:</strong> Endpoint <code style={{ color: "#b8f36b" }}>/api/design/sim/soiling</code> aktif memakai <strong style={{ color: "#b8f36b" }}>Open-Meteo Air Quality (PM2.5/PM10)</strong> + curah hujan 365 hari dengan model HSU dan baseline film tropis 1,5%, dan sudah terhubung di panel <strong>Rugi-rugi → Ubah asumsi</strong> pada layar <strong>Energi</strong>.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
