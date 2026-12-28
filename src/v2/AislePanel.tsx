// Free strips between blocks of modules: which size, why that size, and what another arrangement would hold.
import { useEffect, useState } from "react";
import { AISLE_PRESETS, NO_AISLES, aislesOf, hasAisles, sameAisles, type Aisles } from "../pv/aisles";
import type { Arrangement } from "./arrangements";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { Fold } from "./ui";

const m = (mm: number) => (mm / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 });
export const aisleText = (a: Aisles | null) => (!a ? "belum dibagi" : !hasAisles(a) ? "tanpa jalur"
  : `${a.blockXMm ? m(a.blockXMm) : "bebas"} × ${a.blockYMm ? m(a.blockYMm) : "bebas"} m, jalur ${a.aisleXMm === a.aisleYMm ? m(a.aisleXMm) : `${m(a.aisleXMm)} dan ${m(a.aisleYMm)}`} m`);

export default function AislePanel({ seg, filled, standard, onPatch, onStandard, compare }: {
  seg: Partial<Aisles>; filled: boolean; /** What a new roof in this project gets. */ standard: Aisles;
  onPatch: (p: Partial<Aisles> & { orientation?: "portrait" | "landscape" }) => void; onStandard: (a: Aisles) => void; compare: () => Arrangement[];
}) {
  const own = aislesOf(seg), a = own ?? (filled ? NO_AISLES : standard), preset = AISLE_PRESETS.find((p) => sameAisles(p, a)), on = hasAisles(a);
  const [list, setList] = useState<Arrangement[] | null>(null);
  // Another setting makes the comparison old.
  useEffect(() => setList(null), [seg]);
  const set = (p: Aisles) => onPatch({ blockXMm: p.blockXMm, blockYMm: p.blockYMm, aisleXMm: p.aisleXMm, aisleYMm: p.aisleYMm });
  const field = (key: keyof Aisles, label: string, min: number, max: number) =>
    <NumberField label={label} unit="m" digits={2} min={min} max={max} value={a[key] / 1000} onCommit={(v) => set({ ...a, [key]: Math.round(v * 1000) })} />;
  return (
    <Fold keep="lf-aisles" title="Jalur antar blok" state={aisleText(own ?? (filled ? null : standard))}>
      <label className="s2-field">Ukuran blok
        <select className="s2-select" value={preset?.id ?? (on ? "own" : "none")} onChange={(e) => { const p = AISLE_PRESETS.find((x) => x.id === e.target.value); if (p) set(p); else if (e.target.value === "none") set(NO_AISLES); }}>
          {AISLE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}, {aisleText(p)}</option>)}
          {on && !preset && <option value="own">Isi sendiri</option>}
          <option value="none">Tanpa jalur</option>
        </select>
      </label>
      {on && <div className="s2-form-2">
        {field("blockXMm", "Blok sepanjang baris", 1, 200)}{field("blockYMm", "Blok melintang baris", 1, 200)}
        {field("aisleXMm", "Jalur antar kolom", 0, 10)}{field("aisleYMm", "Jalur antar baris", 0, 10)}
      </div>}
      {on && <p className="s2-note">Jalur digeser ke skylight, talang, penghalang dan gording yang sudah diisi, selama modulnya tidak berkurang.</p>}
      {!sameAisles(a, standard) && <button type="button" className="s2-link" onClick={() => onStandard(a)}>Jadikan standar proyek ini</button>}
      <button type="button" className="s2-btn is-wide" onClick={() => setList(compare())}>Bandingkan susunan</button>
      {list && <div className="lf-links" role="group" aria-label="Susunan yang mungkin">
        {list.map((x) => <button type="button" key={x.key} className="s2-link" disabled={x.now} onClick={() => onPatch(x.patch)}>{x.label}: {num(x.modules)} modul, {num(x.kwp, 1)} kWp{x.now ? " (sekarang)" : ""}</button>)}
      </div>}
      {preset && <details className="s2-note"><summary>Dasar angka ini</summary><p>{preset.note}</p><ul>{preset.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><br />{s.by}: {s.says}.</li>)}</ul></details>}
    </Fold>
  );
}
