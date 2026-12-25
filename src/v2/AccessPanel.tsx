import { useEffect, useState } from "react";
import type { Project } from "../api";
import { call, type Role } from "./account";
import { Section } from "./ui";

/** Who in the company sees a project, and whose it is. */
export default function AccessPanel({ project: p, close, done }: { project: Project; close: () => void; done: () => void }) {
  const [people, setPeople] = useState<Array<{ id: string; name: string; role: Role }>>([]);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { call("GET", "org/members").then((v) => setPeople(v.members), (e) => setNote({ text: e.message, bad: true })); }, []);
  const save = async (body: { visibility?: string; owner_user_id?: string }) => {
    const to = people.find((x) => x.id === body.owner_user_id);
    if (to && !window.confirm(`Serahkan "${p.name}" ke ${to.name}? Setelah itu ${to.name} dan admin yang mengurusnya.`)) return;
    setBusy(true);
    try { const r = await call("PUT", `projects/${encodeURIComponent(p.id)}/access`, body); setNote({ text: "Tersimpan" }); done(); if (!r.still_open) close(); }
    catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  return (
    <Section title={`Akses ${p.name}`} end={<button type="button" className="s2-link" onClick={close}>Tutup</button>}>
      <div className="s2-form-2">
        <label className="s2-field"><span>Yang bisa membuka</span><select className="s2-select" disabled={busy} value={p.visibility === "company" ? "company" : "private"} onChange={(e) => void save({ visibility: e.target.value })}><option value="company">Seluruh tim</option><option value="private">Pemilik proyek dan admin</option></select></label>
        <label className="s2-field"><span>Pemilik proyek</span><select className="s2-select" disabled={busy || !people.length} value={p.owner_user_id ?? ""} onChange={(e) => void save({ owner_user_id: e.target.value })}>
          {people.filter((x) => x.role !== "viewer" || x.id === p.owner_user_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </div>
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
    </Section>
  );
}
