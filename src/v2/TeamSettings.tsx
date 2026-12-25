// The company of an outside user: what clients see of it, who is in it, and what they did.
import { useEffect, useState } from "react";
import { call, ROLES, type Account, type Role } from "./account";
import { dateTime, num } from "./format";
import { Field, Form, PickImage, useSave } from "./SettingsScreen";
import { Avatar, Row, Section, Status, Table } from "./ui";

export function CompanyTab({ a, refresh }: { a: Account; refresh: () => void }) {
  const save = useSave(), logo = useSave(), o = a.org, edit = !o || a.canManage;
  if (o && !edit) return <div className="s2-narrow"><Section title={o.name}><div>{([["Telepon", o.phone], ["Email", o.email], ["Situs web", o.website], ["Alamat", o.address]] as const).map(([k, v]) => <Row key={k} label={k} value={v || "-"} />)}</div><p className="s2-note">Hanya pemilik dan admin yang bisa mengubahnya.</p></Section></div>;
  return (
    <div className="s2-narrow">
      {o && <Section title="Logo"><div className="s2-pic"><span className="s2-pic-logo">{o.logo ? <img src={o.logo} alt="Logo perusahaan" /> : "Belum ada"}</span><div><PickImage label={o.logo ? "Ganti logo" : "Unggah logo"} side={1200} path="org/logo" save={logo} /></div></div>{logo.line}</Section>}
      <Section title={o ? "Data perusahaan" : "Buat perusahaan"}>
        <p className="s2-note">{o ? "Dipakai sebagai pengirim di proposal dan pemilik dokumen di gambar kerja." : "Dengan perusahaan, Anda bisa mengundang tim, berbagi proyek, dan memakai nama serta logo sendiri di proposal. Anda menjadi pemiliknya."}</p>
        <Form button={o ? "Simpan" : "Buat perusahaan"} busy={save.busy} line={save.line} onSend={(v) => void save.run(async () => { await call("PUT", "org", v); if (!o) refresh(); })}>
          <Field name="name" label="Nama perusahaan" value={o?.name ?? a.user.company ?? ""} hint="PT Contoh Energi" auto="organization" min={2} required />
          <div className="s2-form-2"><Field name="phone" label="Telepon" value={o?.phone} max={80} /><Field name="email" label="Email" type="email" value={o?.email} /></div>
          <Field name="website" label="Situs web" value={o?.website} hint="contoh.co.id" />
          <label className="s2-field"><span>Alamat</span><textarea name="address" rows={3} maxLength={300} defaultValue={o?.address} style={{ minHeight: 72 }} /></label>
          <label className="s2-field"><span>Profil untuk proposal. Kosongkan kalau tidak mau halaman profil.</span><textarea name="about" rows={6} maxLength={1500} defaultValue={o?.about} /></label>
        </Form>
      </Section>
    </div>
  );
}

interface Member { id: string; name: string; email: string; role: Role; jobTitle: string; phone: string; lastLoginAt: string | null; avatar: string | null; projects: number }
interface Invite { id: string; email: string; role: Role; expiresAt: string; expired: boolean }

export function TeamTab({ a, refresh }: { a: Account; refresh: () => void }) {
  const [team, setTeam] = useState<{ members: Member[]; invites: Invite[] } | null>(null);
  const [sent, setSent] = useState<{ email: string; link: string; emailed: boolean } | null>(null), [copied, setCopied] = useState(false);
  const list = useSave(), add = useSave(), owner = a.role === "owner";
  const read = () => call("GET", "org/members").then(setTeam);
  useEffect(() => { void list.run(read, ""); }, []);
  /** The same rule as the server: an admin looks after members and viewers, only the owner after admins. */
  const may = (m: Member) => m.id !== a.user.id && m.role !== "owner" && (owner || (a.canManage && m.role !== "admin"));
  const role = (m: Member, r: Role) => {
    if (r === "owner" && !window.confirm(`Serahkan kepemilikan perusahaan ke ${m.name}? Anda menjadi admin.`)) return;
    void list.run(async () => { await call("PATCH", `org/members/${m.id}`, { role: r }); await read(); }, r === "owner" ? `${m.name} sekarang pemilik` : `${m.name} sekarang ${ROLES[r].label.toLowerCase()}`);
  };
  const out = (m: Member) => {
    const me = m.id === a.user.id;
    if (!window.confirm(me ? `Keluar dari ${a.org!.name}? Proyek Anda di perusahaan ini pindah ke pemilik perusahaan.` : `Keluarkan ${m.name}? Aksesnya langsung hilang, dan ${num(m.projects)} proyeknya pindah ke Anda.`)) return;
    void list.run(async () => { await call("DELETE", `org/members/${m.id}`); if (!me) await read(); refresh(); }, me ? "Anda sudah keluar" : `${m.name} dikeluarkan`);
  };
  const roles = (m?: Member): Role[] => [...(owner && m ? ["owner" as const] : []), ...(owner ? ["admin" as const] : []), "member", "viewer"];
  return (
    <div className="s2-wide">
      {a.canManage && <Section title="Undang orang">
        {!a.user.emailVerified && <p className="s2-note is-warn">Konfirmasi email Anda dulu di Profil.</p>}
        <form className="s2-invite" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, v = Object.fromEntries(new FormData(f)) as { email: string; role: Role };
          setSent(null); setCopied(false); void add.run(async () => { setSent({ ...(await call("POST", "org/invites", v)), email: v.email }); await read(); }, "").then((ok) => ok && f.reset()); }}>
          <Field name="email" label="Email" type="email" max={254} hint="nama@perusahaan.id" required />
          <label className="s2-field"><span>Peran</span><select className="s2-select" name="role" defaultValue="member">{roles().map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}</select></label>
          <button type="submit" className="s2-btn is-primary" disabled={add.busy || !a.user.emailVerified}>{add.busy ? "Mengirim" : "Undang"}</button>
        </form>{add.line}
        {sent && <div role="status"><p className="s2-note">{sent.emailed ? `Undangan dikirim ke ${sent.email}.` : `Email ke ${sent.email} gagal terkirim.`} Link ini juga bisa dikirim lewat WhatsApp, berlaku 7 hari dan sekali pakai.</p>
          <div className="s2-invite-link"><input className="s2-input" readOnly value={sent.link} aria-label="Link undangan" onFocus={(e) => e.target.select()} /><button type="button" className="s2-btn" onClick={() => void navigator.clipboard.writeText(sent.link).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Tersalin" : "Salin link"}</button></div></div>}
      </Section>}
      <Section title={`Anggota ${a.org?.name ?? ""}`}>
        {list.line}
        <Table label="Anggota" rows={team?.members ?? []} rowKey={(m) => m.id} empty="Memuat" cols={[
          { head: "Orang", cell: (m) => <span className="s2-person"><Avatar name={m.name} src={m.avatar} /><span>{m.name}{m.id === a.user.id && " (Anda)"}<small>{[m.email, m.jobTitle].filter(Boolean).join(" · ")}</small></span></span> },
          { head: "Peran", width: "150px", cell: (m) => (may(m) ? <select className="s2-select" aria-label={`Peran ${m.name}`} disabled={list.busy} value={m.role} onChange={(e) => role(m, e.target.value as Role)}>{roles(m).map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}</select> : ROLES[m.role].label) },
          { head: "Proyek", right: true, width: "80px", cell: (m) => num(m.projects) },
          { head: "Terakhir masuk", width: "170px", cell: (m) => (m.lastLoginAt ? dateTime(m.lastLoginAt) : "-") },
          { head: "Aksi", right: true, width: "120px", cell: (m) => (may(m) || (m.id === a.user.id && m.role !== "owner") ? <button type="button" className="s2-btn" disabled={list.busy} onClick={() => out(m)}>{m.id === a.user.id ? "Keluar" : "Keluarkan"}</button> : null) },
        ]} />
        <div>{(Object.keys(ROLES) as Role[]).map((r) => <p key={r} className="s2-note"><b>{ROLES[r].label}.</b> {ROLES[r].can}.</p>)}</div>
      </Section>
      {!!team?.invites.length && <Section title="Undangan yang belum diterima">
        <Table label="Undangan" rows={team.invites} rowKey={(i) => i.id} empty="" cols={[
          { head: "Email", cell: (i) => i.email }, { head: "Peran", width: "120px", cell: (i) => ROLES[i.role].label },
          { head: "Berlaku sampai", width: "190px", cell: (i) => (i.expired ? <Status tone="warn">Kedaluwarsa</Status> : dateTime(i.expiresAt)) },
          { head: "Aksi", right: true, width: "120px", cell: (i) => (owner || i.role !== "admin" ? <button type="button" className="s2-btn" disabled={list.busy} onClick={() => void list.run(async () => { await call("DELETE", `org/invites/${i.id}`); await read(); }, "Undangan dibatalkan")}>Batalkan</button> : null) },
        ]} />
      </Section>}
    </div>
  );
}

interface Did { id: number; at: string; who: string; action: string; target: string; detail: string }
export function ActivityTab() {
  const [rows, setRows] = useState<Did[] | null>(null), [more, setMore] = useState(false), load = useSave();
  const read = (before?: number) => load.run(async () => { const v = await call("GET", `org/audit${before ? `?before=${before}` : ""}`); setRows((r) => [...(before && r ? r : []), ...v.rows]); setMore(v.more); }, "");
  useEffect(() => { void read(); }, []);
  return (
    <div className="s2-wide"><Section title="Aktivitas" end={<a className="s2-link" href="/api/design/org/audit.csv" download>Unduh CSV</a>}>
      {load.line}
      <Table label="Aktivitas perusahaan" rows={rows ?? []} rowKey={(r) => String(r.id)} empty={rows ? "Belum ada aktivitas." : "Memuat"} cols={[
        { head: "Waktu", width: "170px", cell: (r) => dateTime(r.at) }, { head: "Orang", width: "180px", cell: (r) => r.who },
        { head: "Tindakan", cell: (r) => <span className="s2-owner">{r.action}{r.target && ` ${r.target}`}<small>{r.detail}</small></span> },
      ]} />
      {more && rows && <div><button type="button" className="s2-btn" disabled={load.busy} onClick={() => void read(rows[rows.length - 1].id)}>Tampilkan yang lebih lama</button></div>}
    </Section></div>
  );
}
