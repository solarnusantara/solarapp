// On the protection screen: record the building's lightning protection and see at once what follows from it.
import { useState } from "react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { LPS_GROUP, LPS_HAS, LPS_SOURCE, lightning } from "./lightning";
import type { SiteKey } from "./siteData";
import { Row, Section } from "./ui";
import type { StudioData } from "./useStudioData";

const WORD = { unknown: "Belum dicatat", none: "Tidak ada penangkal petir", apart: "Jarak pisah cukup", close: "Terlalu dekat", unproven: "Jarak pisah belum terbukti" } as const;

export default function LightningPanel({ data }: { data: StudioData }) {
  const site = data.design.site, a = lightning(site), [error, setError] = useState<string | null>(null);
  const save = async (key: SiteKey, value: unknown) => {
    if (!data.session?.doc) return setError("Proyek belum terbaca dari server. Coba lagi sebentar.");
    const ok = await data.session.patch((doc) => {
      const { [key]: _old, ...others } = doc.settings?.siteData ?? {};
      return { ...doc, settings: { ...doc.settings, siteData: value === undefined || value === "" ? others : { ...others, [key]: value } } };
    });
    setError(ok ? null : data.session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Dikirim lagi otomatis.");
  };
  const fields = site.lpsExists === LPS_HAS ? LPS_GROUP.fields : LPS_GROUP.fields.slice(0, 1);
  return (
    <Section title="Penangkal petir" end={<span className="s2-unit">{WORD[a.state]}</span>}>
      <div className="s2-form-3">
        {fields.map((f) => f.kind === "choice" ? <label key={f.key} className="s2-field"><span>{f.label}</span><select className="s2-select" value={(site[f.key] as string) ?? ""} onChange={(e) => void save(f.key, e.target.value)}><option value="">Belum diisi</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select></label>
          : f.kind === "number" ? <NumberField key={f.key} label={f.label} unit={f.unit ?? ""} digits={f.digits ?? 0} min={f.min!} max={f.max!} value={(site[f.key] as number) ?? NaN} onCommit={(v) => void save(f.key, v)} onClear={() => void save(f.key, undefined)} />
            : <label key={f.key} className="s2-field"><span>{f.label}</span><input key={String(site[f.key] ?? "")} className="s2-input" defaultValue={(site[f.key] as string) ?? ""} onBlur={(e) => { if (e.target.value !== (site[f.key] ?? "")) void save(f.key, e.target.value.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>)}
      </div>
      {site.lpsExists === LPS_HAS && <><Row label="Jarak pisah minimal (sementara)" value={a.needM === null ? "Perlu data" : `${num(a.needM, 2)} m`} tone={a.state === "close" ? "error" : undefined} /><Row label="SPD yang dipakai" value={`Tipe ${a.spd}`} /></>}
      {a.notes.slice(site.lpsExists === LPS_HAS ? 1 : 0).map((n) => <p key={n} className={`s2-note ${a.state === "close" ? "is-warn" : ""}`}>{n}</p>)}
      {a.state === "unknown" && <p className="s2-note">Catat dari survey. Jawabannya tercetak di lembar pembumian EL-003; tandai juga terminal udaranya di Gambar.</p>}
      {site.lpsExists === LPS_HAS && <p className="s2-note">{LPS_SOURCE}</p>}
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </Section>
  );
}
