import { useMemo, useState } from "react";
import { FolderPlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { Project } from "../api";
import { PROJECT_TYPE, localDate, num } from "./format";
import QuickForm from "./QuickForm";
import { Card, Status, Table, Title, type Tone } from "./ui";

const STATUS: Record<Project["status"], { label: string; tone: Tone }> = {
  Planning: { label: "Perencanaan", tone: "muted" }, "In Progress": { label: "Berjalan", tone: "muted" }, Completed: { label: "Selesai", tone: "muted" },
};

export default function Home({ projects, loading, open, start, create, edit, remove }: {
  projects: Project[]; loading: boolean; open: (p: Project) => void; /** A project that was just made from the quick form. */ start: (p: Project) => void; create: () => void; edit: (p: Project) => void; remove: (p: Project) => void;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | Project["status"]>("all");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return projects.filter((p) => (status === "all" || p.status === status) && (!s || [p.name, p.client_name, p.city, p.address].some((v) => v?.toLowerCase().includes(s))));
  }, [projects, q, status]);
  const by = (s: Project["status"]) => projects.filter((p) => p.status === s).length;
  const filtered = q.trim() !== "" || status !== "all";

  return (
    <div className="s2-screen"><section className="s2-main is-home" aria-label="Proyek">
      <Title sub="Pilih proyek untuk melanjutkan desain, atau mulai dari lokasi baru.">Proyek</Title>
      <div className="s2-cards">
        <Card label="Proyek" value={loading ? "-" : num(projects.length)} note={`${by("In Progress")} berjalan, ${by("Completed")} selesai`} />
        <Card label="Kapasitas" value={loading ? "-" : num(projects.reduce((a, p) => a + p.capacity, 0), 1)} unit="kWp" note="Jumlah kapasitas di info proyek" />
        <Card label="Perencanaan" value={loading ? "-" : num(by("Planning"))} note="Belum mulai dikerjakan" />
      </div>
      <QuickForm done={start} />
      <div className="s2-panel">
        <div className="s2-toolbar">
          <label className="s2-search"><Search size={14} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari proyek, klien, kota" aria-label="Cari proyek" /></label>
          <select className="s2-select" aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">Semua status</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <span>{num(rows.length)} proyek</span>
        </div>
        <Table label="Daftar proyek" rows={rows} rowKey={(p) => p.id}
          empty={loading ? "Memuat proyek" : filtered ? "Tidak ada proyek yang cocok. Ubah kata cari atau status." : "Belum ada proyek."}
          cols={[
            { head: "Proyek", cell: (p) => <button type="button" className="s2-project" onClick={() => open(p)}><b>{p.name}</b><small>{[p.client_name, p.city, `${PROJECT_TYPE[p.type]}, ${(p.connection_type ?? "On-Grid").toLowerCase()}`].filter(Boolean).join(" · ")}</small></button> },
            { head: "Status", width: "140px", cell: (p) => <Status tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Status> },
            { head: "Kapasitas", right: true, width: "130px", cell: (p) => `${num(p.capacity, 1)} kWp` },
            { head: "Diperbarui", width: "140px", cell: (p) => localDate(p.updated) },
            { head: "Aksi", right: true, width: "96px", cell: (p) => <span className="s2-actions">
              <button type="button" className="s2-icon" aria-label={`Ubah ${p.name}`} onClick={() => edit(p)}><Pencil size={14} /></button>
              <button type="button" className="s2-icon" aria-label={`Hapus ${p.name}`} onClick={() => remove(p)}><Trash2 size={14} /></button>
            </span> },
          ]} />
      </div>
      <div className="s2-next"><FolderPlus size={16} aria-hidden="true" /><span>Proyek berikutnya mulai dari lokasi di peta. Kapasitas dihitung setelah layout digambar.</span>
        <button type="button" className="s2-btn" onClick={create}><Plus size={14} aria-hidden="true" />Proyek baru</button></div>
    </section></div>
  );
}
