import { useState, type FormEvent, type ReactNode } from "react";
import type { SonusUser } from "../api";
import { call, loadAccount, shrinkImage, useAccount, type Account } from "./account";
import { download } from "./download";
import { ActivityTab, CompanyTab, TeamTab } from "./TeamSettings";
import TrashTab from "./TrashTab";
import WebhookTab from "./WebhookTab";
import { Avatar, Row, Screen, Section, Title } from "./ui";

export type Note = { text: string; bad?: boolean } | null;
/** Runs one change, says how it went, and reads the account again. */
export function useSave() {
  const [note, setNote] = useState<Note>(null), [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<unknown>, ok = "Tersimpan") => {
    if (busy) return false;
    setBusy(true); setNote(null);
    try { await job(); await loadAccount(); setNote({ text: ok }); return true; }
    catch (e) { setNote({ text: (e as Error).message, bad: true }); return false; }
    finally { setBusy(false); }
  };
  return { note, busy, run, line: note?.text && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role={note.bad ? "alert" : "status"}>{note.text}</p> };
}
/** A form with its own values, so leaving a field does not save half a change. */
export function Form({ button, busy, line, onSend, children }: { button: string; busy: boolean; line: ReactNode; onSend: (v: Record<string, string>, form: HTMLFormElement) => void; children: ReactNode }) {
  const send = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; onSend(Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v)])), f); };
  return <form className="s2-form" onSubmit={send}>{children}<div className="s2-actions"><button type="submit" className="s2-btn is-primary" disabled={busy}>{busy ? "Menyimpan" : button}</button>{line}</div></form>;
}
export const Field = ({ name, label, value = "", max = 120, type = "text", hint, auto, required, min }: { name: string; label: string; value?: string; max?: number; type?: string; hint?: string; auto?: string; required?: boolean; min?: number }) => (
  <label className="s2-field"><span>{label}</span><input className="s2-input" name={name} type={type} defaultValue={value} maxLength={max} minLength={min} placeholder={hint} autoComplete={auto} required={required} /></label>
);
export function PickImage({ label, side, path, save }: { label: string; side: number; path: string; save: ReturnType<typeof useSave> }) {
  return <label className={`s2-btn ${save.busy ? "is-busy" : ""}`}>{label}<input type="file" accept="image/png,image/jpeg,image/webp" className="s2-sr" disabled={save.busy}
    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void save.run(async () => call("PUT", path, await shrinkImage(f, side)), "Gambar tersimpan"); }} /></label>;
}

function Profile({ a }: { a: Account }) {
  const pic = useSave(), me = useSave(), mail = useSave(), pass = useSave(), u = a.user;
  return (
    <div className="s2-narrow">
      <Section title="Foto profil">
        <div className="s2-pic"><Avatar name={u.name} src={u.avatar} /><div><PickImage label={u.avatar ? "Ganti foto" : "Unggah foto"} side={512} path="account/avatar" save={pic} />
          {u.avatar && <button type="button" className="s2-btn" disabled={pic.busy} onClick={() => void pic.run(() => call("DELETE", "account/avatar"), "Foto dihapus")}>Hapus foto</button>}</div></div>{pic.line}
      </Section>
      {!u.external ? <Section title="Akun"><div><Row label="Nama" value={u.name} /><Row label="Email" value={u.email} /></div><p className="s2-note">Nama, email dan sandi karyawan diatur di app.sonus.id.</p></Section> : <>
        <Section title="Profil">
          <Form button="Simpan profil" busy={me.busy} line={me.line} onSend={(v) => void me.run(() => call("PUT", "account", v))}>
            <Field name="name" label="Nama lengkap" value={u.name} max={80} min={2} auto="name" required /><Field name="jobTitle" label="Jabatan" value={u.jobTitle} max={80} hint="Direktur, engineer, sales" auto="organization-title" /><Field name="phone" label="Telepon" value={u.phone} max={40} type="tel" auto="tel" />
          </Form>
        </Section>
        <Section title="Email">
          <Row label="Dipakai sekarang" value={u.email} tone={u.emailVerified ? undefined : "warn"} />
          {!u.emailVerified && <><p className="s2-note is-warn">Belum dikonfirmasi. Anda baru bisa mengundang orang setelah link di email itu dibuka.</p><button type="button" className="s2-btn" disabled={mail.busy} onClick={() => void mail.run(() => call("POST", "account/email", {}), `Link dikirim ke ${u.email}`)}>Kirim link konfirmasi</button></>}
          <Form button="Ganti email" busy={mail.busy} line={mail.line} onSend={(v, f) => void mail.run(() => call("POST", "account/email", v), `Link dikirim ke ${v.email}. Email lama tetap dipakai sampai link itu dibuka.`).then((ok) => ok && f.reset())}>
            <div className="s2-form-2"><Field name="email" label="Email baru" type="email" max={254} auto="email" required /><Field name="password" label="Sandi sekarang" type="password" max={200} auto="current-password" required /></div>
          </Form>
        </Section>
        <Section title="Sandi">
          <Form button="Ganti sandi" busy={pass.busy} line={pass.line} onSend={(v, f) => void pass.run(async () => { if (v.new !== v.again) throw new Error("Kedua sandi baru tidak sama."); await call("POST", "account/password", { current: v.current, new: v.new }); }, "Sandi diganti. Perangkat lain sudah dikeluarkan.").then((ok) => ok && f.reset())}>
            <Field name="current" label="Sandi sekarang" type="password" max={200} auto="current-password" required /><div className="s2-form-2"><Field name="new" label="Sandi baru, minimal 10 karakter" type="password" min={10} max={200} auto="new-password" required /><Field name="again" label="Ulangi sandi baru" type="password" min={10} max={200} auto="new-password" required /></div>
          </Form>
        </Section></>}
    </div>
  );
}

function DataTab({ a }: { a: Account }) {
  const copy = useSave(), gone = useSave(), stuck = a.role === "owner";
  return (
    <div className="s2-narrow">
      <Section title="Unduh data">
        <p className="s2-note">Satu berkas JSON berisi profil dan proyek Anda{stuck ? ", beserta anggota dan semua proyek perusahaan" : ""}.</p>
        <div><button type="button" className="s2-btn" disabled={copy.busy} onClick={() => void copy.run(async () => download("sonus-studio-data.json", JSON.stringify(await call("GET", "account/export"), null, 1), "application/json"), "Berkas diunduh")}>Unduh data saya</button></div>{copy.line}
      </Section>
      <Section title="Hapus akun">
        <p className="s2-note">{a.org ? stuck ? "Kalau masih ada anggota lain, serahkan kepemilikan dulu di Tim. Kalau Anda sendirian, perusahaan dan semua proyeknya ikut terhapus." : "Proyek perusahaan tetap ada dan pindah ke pemilik perusahaan." : "Semua proyek Anda ikut terhapus."} Ini tidak bisa dibatalkan.</p>
        <Form button="Hapus akun saya" busy={gone.busy} line={gone.line} onSend={(v) => { if (window.confirm(`Hapus akun ${a.user.email} untuk selamanya?`)) void gone.run(async () => { await call("DELETE", "account", v); window.location.href = "/login"; }, "Akun dihapus"); }}>
          <Field name="password" label="Sandi sekarang" type="password" max={200} auto="current-password" required />
        </Form>
      </Section>
    </div>
  );
}

type Tab = "profile" | "company" | "team" | "activity" | "trash" | "webhook" | "data";
export default function SettingsScreen({ user, refresh }: { user: SonusUser; refresh: () => void }) {
  const a = useAccount(), [tab, setTab] = useState<Tab>("profile");
  if (!a) return (
    <Screen label="Pengaturan"><Title>Pengaturan</Title><div className="s2-narrow"><Section title="Akun"><div><Row label="Nama" value={user.name} /><Row label="Email" value={user.email || "-"} /></div>
      <p className="s2-note">Data akun belum terbaca. <button type="button" className="s2-link" onClick={() => void loadAccount()}>Coba lagi</button></p></Section></div></Screen>
  );
  const ext = a.user.external;
  const tabs = ([["profile", "Profil", true], ["company", "Perusahaan", ext], ["team", "Tim", ext && !!a.org], ["activity", "Aktivitas", a.canManage], ["trash", "Sampah", a.canWrite], ["webhook", "Webhook", ext && !!a.fullEngine && (a.canManage || !a.org)], ["data", "Data dan akun", ext]] as Array<[Tab, string, boolean]>).filter((t) => t[2]);
  const now = tabs.some((t) => t[0] === tab) ? tab : "profile";
  return (
    <Screen label="Pengaturan">
      <Title>Pengaturan</Title>
      <nav className="s2-set-nav" aria-label="Bagian pengaturan">{tabs.map(([id, label]) => <button type="button" key={id} className={now === id ? "is-on" : undefined} aria-current={now === id ? "page" : undefined} onClick={() => setTab(id)}>{label}</button>)}</nav>
      {now === "profile" ? <Profile key={a.user.email} a={a} /> : now === "company" ? <CompanyTab key={a.org?.id} a={a} refresh={refresh} /> : now === "team" ? <TeamTab a={a} refresh={refresh} />
        : now === "activity" ? <ActivityTab /> : now === "trash" ? <TrashTab refresh={refresh} /> : now === "webhook" ? <WebhookTab /> : <DataTab a={a} />}
    </Screen>
  );
}
