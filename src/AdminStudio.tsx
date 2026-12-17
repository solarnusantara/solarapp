import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, ShieldCheck, Users, FolderOpen, Database, ArrowRight } from "lucide-react";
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
  const [tab, setTab] = useState<"users" | "projects">("users");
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
  ];

  return (
    <div style={{ padding: "20px 24px", color: "#edf5ef", maxWidth: 1400, margin: "0 auto" }}>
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
        ) : (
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
        )}
      </div>
    </div>
  );
}
