// Tells the client's own system when a full calculation is done. The engine sends, signs and repeats; this only sets the address.
import { useEffect, useState } from "react";
import { call } from "./account";
import { dateTime, num } from "./format";
import { Field, Form, useSave } from "./SettingsScreen";
import { Section, Status, Table, type Tone } from "./ui";

export interface Hook { id: string; url: string; failures: number; paused_at: string | null; last_delivered_at: string | null; last_error: string | null }
export const hookState = (h: Hook): { tone: Tone; text: string } =>
  h.paused_at ? { tone: "error", text: "Dijeda, tekan Uji untuk melanjutkan" }
    : h.failures ? { tone: "warn", text: `Gagal ${num(h.failures)} kali, dicoba lagi` }
    : { tone: "ok", text: h.last_delivered_at ? `Terkirim ${dateTime(h.last_delivered_at)}` : "Menunggu kejadian" };

export default function WebhookTab() {
  const [hooks, setHooks] = useState<Hook[] | null>(null), [secret, setSecret] = useState(""), [copied, setCopied] = useState(false), list = useSave(), add = useSave();
  const read = () => call("GET", "engine/webhooks").then((v) => setHooks(v.webhooks));
  useEffect(() => { void list.run(read, ""); }, []);
  const test = (h: Hook) => void list.run(async () => {
    const r = await call("POST", `engine/webhooks/${h.id}/test`);
    await read();
    if (!r.ok) throw new Error(`Uji gagal: ${r.error ?? "alamat itu tidak menjawab"}`);
  }, "Alamat itu menjawab dengan baik");
  const drop = (h: Hook) => window.confirm(`Hapus webhook ke ${h.url}?`) && void list.run(async () => { await call("DELETE", `engine/webhooks/${h.id}`); await read(); }, "Webhook dihapus");
  return (
    <div className="s2-wide">
      <Section title="Tambah webhook">
        <p className="s2-note">Setiap Hitung selesai, Sonus Studio mengirim POST berisi JSON (nama proyek, kapasitas, energi P50 sampai P99) ke alamat ini.</p>
        <Form button="Tambah" busy={add.busy} line={add.line} onSend={(v, f) => { setSecret(""); setCopied(false);
          void add.run(async () => { setSecret((await call("POST", "engine/webhooks", { url: v.url, events: ["SIMULATION_RUN"] })).secret); await read(); }, "Webhook ditambahkan").then((ok) => ok && f.reset()); }}>
          <Field name="url" label="Alamat https" type="url" max={2000} hint="https://sistem-anda.co.id/webhook" required />
        </Form>
        {secret && <div role="status"><p className="s2-note is-warn">Simpan rahasia ini sekarang. Setelah halaman ditutup, tidak bisa dilihat lagi.</p>
          <div className="s2-invite-link"><input className="s2-input" readOnly value={secret} aria-label="Rahasia webhook" onFocus={(e) => e.target.select()} /><button type="button" className="s2-btn" onClick={() => void navigator.clipboard.writeText(secret).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Tersalin" : "Salin"}</button></div></div>}
      </Section>
      <Section title="Webhook">
        {list.line}
        <Table label="Webhook" rows={hooks ?? []} rowKey={(h) => h.id} empty={hooks ? "Belum ada webhook" : "Memuat"} cols={[
          { head: "Alamat", cell: (h) => h.url },
          { head: "Status", width: "260px", cell: (h) => { const s = hookState(h); return <><Status tone={s.tone}>{s.text}</Status>{h.last_error && <small className="s2-note">{h.last_error}</small>}</>; } },
          { head: "Aksi", right: true, width: "170px", cell: (h) => <><button type="button" className="s2-btn" disabled={list.busy} onClick={() => test(h)}>Uji</button> <button type="button" className="s2-btn" disabled={list.busy} onClick={() => drop(h)}>Hapus</button></> },
        ]} />
      </Section>
      <Section title="Memeriksa pengirim">
        <p className="s2-note">Cocokkan header X-Helio-Signature dengan "sha256=" diikuti HMAC-SHA256 (hex) dari X-Helio-Timestamp, titik, lalu isi kiriman apa adanya, memakai rahasia webhook. Jawab 2xx dalam 10 detik. Kiriman yang sama bisa datang dua kali, jadi abaikan id yang sudah pernah diproses.</p>
      </Section>
    </div>
  );
}
