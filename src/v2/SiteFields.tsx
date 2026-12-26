// Fields of Data lapangan, filled in on the screen where their result shows.
import { useState } from "react";
import { NumberField } from "./LayoutFrame";
import { setPitch } from "./roof/facts";
import { lapse, type Field, type SiteKey } from "./siteData";
import type { StudioData } from "./useStudioData";

export default function SiteFields({ data, fields }: { data: StudioData; fields: Field[] }) {
  const site = data.design.site, [error, setError] = useState<string | null>(null);
  const save = async (key: SiteKey, value: unknown) => {
    if (!data.session?.doc) return setError("Proyek belum terbaca dari server. Coba lagi sebentar.");
    const ok = await data.session.patch((doc) => {
      const { [key]: _old, ...others } = doc.settings?.siteData ?? {};
      if (key === "purlinPitchMm" && doc.settings?.system !== "Ground-mounted") return setPitch(doc, value);
      return { ...doc, settings: { ...doc.settings, siteData: lapse(doc.settings?.siteData, value === undefined || value === "" ? others : { ...others, [key]: value }) } };
    });
    setError(ok ? null : data.session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Dikirim lagi otomatis.");
  };
  return (
    <>
      <div className="s2-form-3">
        {fields.map((f) => f.kind === "choice" ? <label key={f.key} className="s2-field"><span>{f.label}</span><select className="s2-select" value={(site[f.key] as string) ?? ""} onChange={(e) => void save(f.key, e.target.value)}><option value="">Belum diisi</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select></label>
          : f.kind === "number" ? <NumberField key={f.key} label={f.label} unit={f.unit ?? ""} digits={f.digits ?? 0} min={f.min!} max={f.max!} value={(site[f.key] as number) ?? NaN} onCommit={(v) => void save(f.key, v)} onClear={() => void save(f.key, undefined)} />
            : <label key={f.key} className="s2-field"><span>{f.label}</span><input key={String(site[f.key] ?? "")} className="s2-input" defaultValue={(site[f.key] as string) ?? ""} onBlur={(e) => { if (e.target.value !== (site[f.key] ?? "")) void save(f.key, e.target.value.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>)}
      </div>
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </>
  );
}
