import { useMemo, useState } from "react";
import { useAccount } from "./account";
import AccessPanel from "./AccessPanel";
import { Copy, Factory, FolderPlus, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import type { Project } from "../api";
import Compare from "./Compare";
import { copyProject } from "./copyProject";
import { createSample } from "./sample";
import { PROJECT_TYPE, localDate, num } from "./format";
import QuickForm from "./QuickForm";
import { Card, Status, Table, Title, type Tone } from "./ui";

const STATUS: Record<Project["status"], { label: string; tone: Tone }> = {
  Planning: { label: "Perencanaan", tone: "muted" }, "In Progress": { label: "Berjalan", tone: "muted" }, Completed: { label: "Selesai", tone: "muted" },
};

const MAX = 4;

export default function Home({ projects, loading, open, start, added, create, edit, remove, refresh, me }: {
  projects: Project[]; loading: boolean; refresh: () => void; me: string; open: (p: Project) => void; /** A project that was just made from the quick form. */ start: (p: Project) => void; /** A project that was made here but is not opened. */ added: (p: Project) => void; create: () => void; edit: (p: Project) => void; remove: (p: Project) => void;
}) {
  const account = useAccount(), team = !!account?.org, canWrite = account?.canWrite ?? true;
  const [sharing, setSharing] = useState<string | null>(null), shared = projects.find((p) => p.id === sharing);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | Project["status"]>("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const chosen = picked.map((id) => projects.find((p) => p.id === id)).filter((p): p is Project => !!p);
  const names = projects.map((p) => p.name);
  const pick = (id: string) => { setComparing(false); setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); };
  const make = async (key: string, job: () => Promise<Project>, done: (p: Project) => void) => {
    if (busy) return;
    setBusy(key); setNote(null);
    try { done(await job()); } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(null);
  };
  const copy = (p: Project) => make(p.id, () => copyProject(p, names), (made) => { added(made); setPicked([p.id, made.id]); setNote({ text: `${made.name} dibuat. Ubah desainnya, lalu bandingkan dengan yang asli.` }); });
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return projects.filter((p) => (status === "all" || p.status === status) && (!s || [p.name, p.client_name, p.city, p.address, p.owner_name].some((v) => v?.toLowerCase().includes(s))));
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
      {canWrite && !loading && <QuickForm done={start} open={!projects.length} />}
      <div className="s2-panel">
        <div className="s2-toolbar">
          <label className="s2-search"><Search size={14} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari proyek, klien, kota" aria-label="Cari proyek" /></label>
          <select className="s2-select" aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">Semua status</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <span>{num(rows.length)} proyek</span>
          <button type="button" className="s2-btn" disabled={chosen.length < 2 || chosen.length > MAX || comparing} onClick={() => setComparing(true)}>{chosen.length > MAX ? `Paling banyak ${MAX}` : chosen.length ? `Bandingkan ${num(chosen.length)}` : "Centang untuk membandingkan"}</button>
        </div>
        {(note || busy) && <p className={`s2-note s2-panel-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? (busy === "sample" ? "Membuat proyek contoh." : "Menyalin proyek.")}</p>}
        <Table label="Daftar proyek" rows={rows} rowKey={(p) => p.id}
          empty={loading ? "Memuat proyek" : filtered ? "Tidak ada proyek yang cocok. Ubah kata cari atau status." : "Belum ada proyek."}
          cols={[
            { head: "Pilih", width: "56px", cell: (p) => <input type="checkbox" className="s2-check" aria-label={`Pilih ${p.name} untuk dibandingkan`} checked={picked.includes(p.id)} onChange={() => pick(p.id)} /> },
            { head: "Proyek", cell: (p) => <button type="button" className="s2-project" onClick={() => open(p)}><b>{p.name}</b><small>{[p.client_name, p.city, `${PROJECT_TYPE[p.type]}, ${(p.connection_type ?? "On-Grid").toLowerCase()}`].filter(Boolean).join(" · ")}</small></button> },
            { head: "Status", width: "140px", cell: (p) => <Status tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Status> },
            { head: "Kapasitas", right: true, width: "130px", cell: (p) => `${num(p.capacity, 1)} kWp` },
            ...(team ? [{ head: "Akses", width: "150px", cell: (p: Project) => <span className="s2-owner">{p.visibility === "company" ? "Seluruh tim" : "Pribadi"}<small>{p.owner_user_id === me ? "Milik Anda" : p.owner_name}</small></span> }] : []),
            { head: "Diperbarui", width: "140px", cell: (p) => localDate(p.updated) },
            { head: "Aksi", right: true, width: team ? "168px" : "132px", cell: (p) => <span className="s2-actions">
              {team && p.can_manage && <button type="button" className="s2-icon" aria-label={`Atur akses ${p.name}`} aria-expanded={sharing === p.id} onClick={() => setSharing(sharing === p.id ? null : p.id)}><Users size={14} /></button>}
              {canWrite && <button type="button" className="s2-icon" aria-label={`Salin ${p.name}`} disabled={!!busy} onClick={() => void copy(p)}><Copy size={14} /></button>}
              {canWrite && <button type="button" className="s2-icon" aria-label={`Ubah ${p.name}`} onClick={() => edit(p)}><Pencil size={14} /></button>}
              {p.can_manage !== false && <button type="button" className="s2-icon" aria-label={`Hapus ${p.name}`} onClick={() => remove(p)}><Trash2 size={14} /></button>}
            </span> },
          ]} />
      </div>
      {shared && <AccessPanel key={shared.id} project={shared} close={() => setSharing(null)} done={refresh} />}
      {comparing && chosen.length > 1 && <Compare projects={chosen} close={() => setComparing(false)} open={open} />}
      {canWrite && <><div className="s2-next"><Factory size={16} aria-hidden="true" /><span>Baru mencoba? Proyek contoh berisi atap pabrik, bayangan tangki, data beban dan harga. Semua angkanya buatan.</span>
        <button type="button" className="s2-btn" disabled={!!busy} onClick={() => void make("sample", () => createSample(names), start)}>{busy === "sample" ? "Membuat" : "Buat proyek contoh"}</button></div>
      <div className="s2-next"><FolderPlus size={16} aria-hidden="true" /><span>Proyek berikutnya mulai dari lokasi di peta. Kapasitas dihitung setelah layout digambar.</span>
        <button type="button" className="s2-btn" onClick={create}><Plus size={14} aria-hidden="true" />Proyek baru</button></div></>}
    </section></div>
  );
}
