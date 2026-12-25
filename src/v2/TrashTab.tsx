import { useEffect, useState } from "react";
import { call } from "./account";
import { dateTime } from "./format";
import { useSave } from "./SettingsScreen";
import { Section, Table } from "./ui";

interface Thrown { id: string; name: string; deletedAt: string; deletedBy: string | null }

export default function TrashTab({ refresh }: { refresh: () => void }) {
  const [rows, setRows] = useState<Thrown[] | null>(null), save = useSave();
  const read = () => call("GET", "trash").then(setRows);
  useEffect(() => { void save.run(read, ""); }, []);
  const act = (p: Thrown, method: "POST" | "DELETE", done: string) => save.run(async () => { await call(method, `trash/${encodeURIComponent(p.id)}`); await read(); refresh(); }, done);
  return (
    <div className="s2-wide"><Section title="Proyek yang dibuang">
      <p className="s2-note">Proyek tetap di sini sampai dikembalikan atau dihapus selamanya.</p>
      {save.line}
      <Table label="Proyek yang dibuang" rows={rows ?? []} rowKey={(p) => p.id} empty={rows ? "Sampah kosong." : "Memuat"} cols={[
        { head: "Proyek", cell: (p) => p.name },
        { head: "Dibuang", width: "240px", cell: (p) => <span className="s2-owner">{dateTime(p.deletedAt)}<small>{p.deletedBy ?? ""}</small></span> },
        { head: "Aksi", right: true, width: "230px", cell: (p) => <span className="s2-actions">
          <button type="button" className="s2-btn" disabled={save.busy} onClick={() => void act(p, "POST", `${p.name} dikembalikan`)}>Kembalikan</button>
          <button type="button" className="s2-btn" disabled={save.busy} onClick={() => { if (window.confirm(`Hapus "${p.name}" selamanya? Desain, foto dan hitungannya hilang dan tidak bisa dikembalikan.`)) void act(p, "DELETE", `${p.name} dihapus selamanya`); }}>Hapus</button></span> },
      ]} />
    </Section></div>
  );
}
