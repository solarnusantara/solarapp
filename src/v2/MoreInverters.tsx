// A second, third or further type of inverter in the same plant. The modules are shared out over all of them,
// and strings can be moved between any two in "Ubah string".
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { AUTHENTIC_INVERTERS } from "../pvDatabase";
import CatalogPicker from "./CatalogPicker";
import { num } from "./format";
import type { StudioData } from "./useStudioData";

const MOST = 6;

export default function MoreInverters({ data }: { data: StudioData }) {
  const d = data.design, s = d.solution!, [adding, setAdding] = useState(false), [error, setError] = useState<string | null>(null);
  const others = d.config?.otherInverters ?? [];
  // Another set of units takes another set of places, and hand strings keep their inverter numbers.
  const save = (p: Parameters<StudioData["saveElectrical"]>[0]) => void data.saveElectrical({ inverterId: s.inverter.id, inverterCount: s.inverterCount, ...p }).then(setError);
  const add = (id: string) => { setAdding(false); if (!s.secondaryInverter) save({ secondaryInverterId: id, secondaryInverterCount: 1 }); else save({ otherInverters: [...others, { id, count: 1 }] }); };
  return (
    <>
      {others.map((o, k) => {
        const inv = AUTHENTIC_INVERTERS.find((x) => x.id === o.id), used = s.others?.some((x) => x.inverter.id === o.id);
        return <div className="s2-note" key={`${o.id}-${k}`}>
          <label className="s2-inline">Ditambah <input className="s2-input" inputMode="numeric" aria-label={`Jumlah unit ${inv?.model ?? o.id}`} defaultValue={o.count} key={o.count} style={{ width: 56 }}
            onBlur={(e) => { const count = Number(e.target.value); if (Number.isInteger(count) && count >= 1 && count <= 500 && count !== o.count) save({ otherInverters: others.map((x, i) => (i === k ? { ...x, count } : x)) }); else e.target.value = String(o.count); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /> unit {inv ? `${inv.manufacturer} ${inv.model}, ${num(inv.ratedPowerKw)} kW` : o.id}</label>
          <button type="button" className="s2-icon" aria-label={`Lepas ${inv?.model ?? o.id}`} onClick={() => save({ otherInverters: others.filter((_, i) => i !== k) })}><Trash2 size={14} /></button>
          {!used && <p className="s2-note is-warn">Datasheet tipe ini tidak lengkap, jadi tidak dipakai dalam hitungan.</p>}
        </div>;
      })}
      {others.length + (s.secondaryInverter ? 1 : 0) + 1 < MOST && (adding
        ? <div className="s2-field"><span>Tipe tambahan</span><CatalogPicker kind="inverter" label="Tipe inverter tambahan" value="" onPick={add} /></div>
        : <button type="button" className="s2-link" onClick={() => setAdding(true)}>Tambah tipe inverter lain</button>)}
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </>
  );
}
