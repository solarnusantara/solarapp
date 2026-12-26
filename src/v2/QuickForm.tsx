import { useState, type FormEvent } from "react";
import { ChevronDown, Zap } from "lucide-react";
import * as api from "../api";
import type { Project } from "../api";
import { AUTHENTIC_PV_MODULES } from "../pvDatabase";
import { num } from "./format";
import { parseNumber } from "./calculator";
import { PREFILL, billsFrom, findPoint, kwpFromBills, starterLayout } from "./quickStart";

const MODULES = AUTHENTIC_PV_MODULES.filter((m) => m.powerWp >= 500), FIRST = MODULES.find((m) => m.id === "longi-lr8-66hgd-620") ?? MODULES[0];

/** Client, location and size in; a project with energy and a draft proposal out. */
export default function QuickForm({ done, open = false }: { done: (p: Project) => void; /** Shown unfolded: nothing to continue yet, or a link filled it in. */ open?: boolean }) {
  const [f, setF] = useState({ client: PREFILL.client, maps: PREFILL.maps, city: PREFILL.place, type: "Rooftop" as Project["type"], connection: "On-Grid", from: "kwp" as "kwp" | "bills", kwp: "", kwh: "", kva: "", tariff: "", plnId: "", module: FIRST.id });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (x: { target: { value: string } }) => { setError(null); setF({ ...f, [k]: x.target.value }); };
  const bills = billsFrom({ kwh: f.kwh, kva: parseNumber(f.kva) || 0, tariff: f.tariff.trim(), plnId: f.plnId.trim(), client: f.client.trim(), address: f.city.trim() });
  const kwp = f.from === "kwp" ? parseNumber(f.kwp) || null : kwpFromBills(bills, f.connection), missing = [!f.client.trim() && "klien", !f.maps.trim() && "lokasi", f.from === "kwp" && !(kwp && kwp > 0) && "target kWp", f.from === "bills" && !kwp && "kWh per bulan"].filter(Boolean);
  const refused = missing.length ? `Isi dulu: ${missing.join(", ")}.` : kwp! > 20000 ? "Kapasitas paling besar 20.000 kWp." : null;

  const start = async (x: FormEvent) => {
    x.preventDefault();
    if (busy) return;
    if (refused) { setError(refused); return; }
    setBusy(true); setError(null);
    try {
      const at = await findPoint(f.maps);
      if (!at) throw new Error("Koordinat tidak ditemukan dari link itu. Buka link-nya, klik kanan titiknya di Maps, lalu tempel angka koordinatnya di sini.");
      const client = f.client.trim(), ground = f.type === "Ground-mounted", address = f.city.trim();
      const p = await api.createProject({ name: `PLTS ${ground ? "Ground Mount" : f.type} ${client} ${num(kwp, 0)} kWp`, client_name: client, type: f.type, connection_type: f.connection as Project["connection_type"], capacity: Math.round(kwp! * 10) / 10, status: "Planning", address, city: address, lat: at.lat, lng: at.lng });
      const stored = await api.postWholeLayout(p.id, { ...starterLayout({ at, address, kwp: kwp!, ground, module: MODULES.find((m) => m.id === f.module) ?? FIRST }), projectId: p.id });
      if (!stored) {
        // Otherwise every new attempt leaves another empty project behind.
        const gone = await api.deleteProject(p.id, true).then(() => true, () => false);
        throw new Error(gone ? "Server tidak menyimpan layout, jadi proyeknya dibatalkan. Coba lagi." : `Proyek "${p.name}" dibuat, tapi layout awalnya belum tersimpan. Buka dari daftar proyek, jangan buat lagi.`);
      }
      if (f.from === "bills" && !(await api.saveProjectCalculator(p.id, bills))) throw new Error("Proyek dan layout tersimpan, tapi tagihan belum. Isi lagi di Kalkulator daya.");
      done(p);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const field = (k: "client" | "maps" | "city" | "kwp" | "kwh" | "kva" | "tariff" | "plnId", label: string, hint: string) => <label className="s2-field"><span>{label}</span><input className="s2-input" value={f[k]} placeholder={hint} onChange={set(k)} /></label>;
  const pick = (k: "type" | "connection" | "from" | "module", label: string, all: Array<[string, string]>) => <label className="s2-field"><span>{label}</span><select className="s2-select" value={f[k]} onChange={set(k)}>{all.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  return (
    <details className="s2-panel s2-quick" open={open || !!(PREFILL.client || PREFILL.maps || PREFILL.place)}>
    <summary><Zap size={15} aria-hidden="true" />Proposal cepat<span>Dari lokasi dan kapasitas, langsung jadi draf proposal</span><ChevronDown size={16} aria-hidden="true" /></summary>
    <form onSubmit={(x) => void start(x)} aria-label="Proposal cepat">
      <div>
        {field("client", "Klien", "PT Contoh")}{field("maps", "Link Maps atau koordinat", "https://maps.app.goo.gl/...")}{field("city", "Kota", "Indramayu, Jawa Barat")}
        {pick("type", "Jenis", [["Rooftop", "Atap"], ["Ground-mounted", "Tanah"], ["Carport", "Kanopi parkir (carport)"]])}{pick("connection", "Sambungan", [["On-Grid", "On-grid"], ["Hybrid", "Hybrid"], ["Off-Grid", "Off-grid"]])}
        {pick("module", "Modul", MODULES.map((m) => [m.id, `${m.manufacturer} ${m.powerWp} Wp`]))}{pick("from", "Kapasitas dari", [["kwp", "Target kWp"], ["bills", "Tagihan PLN"]])}
        {f.from === "kwp" ? field("kwp", "Target kWp", "200") : <>{field("kwh", "kWh per bulan, tempel 1 sampai 12 angka", "12.500 13.100 12.900")}{field("kva", "Daya sambung, kVA", "197")}{field("tariff", "Golongan tarif", "I-2/TR")}{field("plnId", "ID pelanggan PLN", "")}</>}
      </div>
      <footer><span className={error ? "is-error" : ""} role="status">{error ?? (f.from === "bills" && kwp ? `Dari tagihan: ${num(kwp, 1)} kWp. ` : "") + (error ? "" : "Layout awal berupa kotak seukuran kapasitas. Sesuaikan dengan atap sebelum dikirim ke klien.")}</span>
        <button type="submit" className="s2-btn is-primary" disabled={busy}>{busy ? "Menyiapkan" : "Buat proposal"}</button></footer>
    </form>
    </details>
  );
}
