// The key of the strength and fire maps: same place and look as the sun map's.
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { Project } from "../../api";
import type { LayoutSession } from "../../collab/session";
import type { SavedLayout } from "../../engine/layoutStore";
import type { TurnedBox } from "../../pv/turned";
import type { StudioDesign } from "../design";
import { num } from "../format";
import type { ModuleId } from "../steps";
import { NOT_APPROVAL, type FireFinding } from "./fire";
import { searchFixes, type Fix, type FixSearch } from "./fixes";
import { STRENGTH_CLASSES, strengthClass } from "./mapClass";
import RulesPreset from "./RulesPreset";
import { CHECK_LABEL, percent, type CheckKind, type Gap, type Strength } from "./strength";
import { signOff } from "./zoneCheck";

export interface Jump { to: ModuleId; at?: string; press?: string[] }

/** Folds to its title, so the roof under it can be seen on a narrow canvas. */
function Frame({ title, note, onClose, children }: { title: string; note?: ReactNode; onClose: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="s2-sun s2-map" role="region" aria-label={title}>
      <header><b>{title}</b>{note && <span>{note}</span>}
        <button type="button" className="s2-icon" aria-expanded={open} aria-label={open ? "Ciutkan" : "Buka rincian"} title={open ? "Ciutkan" : "Buka rincian"} onClick={() => setOpen((v) => !v)}>{open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
        <button type="button" className="s2-icon" aria-label={`Tutup ${title.toLowerCase()}`} onClick={onClose}><X size={14} /></button></header>
      {/* Hidden, not removed: a search already made stays. */}
      <div hidden={!open}>{children}</div>
    </div>
  );
}
const Link = ({ go, to, children }: { go: (j: Jump) => void; to: Jump; children: ReactNode }) => <button type="button" className="s2-link" onClick={() => go(to)}>{children}</button>;

const fixLine = (w: Fix["worst"]) => (Object.keys(w) as CheckKind[]).map((k) => `${CHECK_LABEL[k].toLowerCase()} ${percent(w[k]!.ratio)}`).join(", ");

interface StrengthProps {
  data: Strength; design: StudioDesign; layout: SavedLayout; project: Project | null; picked: number | null;
  speed: number | null; onSpeed: (v: number | null) => void; onApply: (fix: Fix) => void; onGo: (j: Jump) => void; onClose: () => void;
}
export function StrengthPanel({ data, design, layout, project, picked, speed, onSpeed, onApply, onGo, onClose }: StrengthProps) {
  const counts = useMemo(() => { const c = STRENGTH_CLASSES.map(() => 0); for (const m of data.modules) c[strengthClass(m)]++; return c; }, [data]);
  // A search belongs to the design it looked at; any change takes it off the screen.
  const [found, setFound] = useState<{ for: SavedLayout; search: FixSearch } | null>(null), search = found?.for === layout ? found.search : null;
  const [busy, setBusy] = useState(false);
  const look = () => { setBusy(true); setTimeout(() => { setFound({ for: layout, search: searchFixes(layout, project) }); setBusy(false); }, 20); };
  const module = picked === null ? null : data.modules.find((m) => m.id === picked), signed = signOff(design, layout);
  const at = data.critical, ground = design.ground;
  return (
    <Frame title="Kekuatan atap" onClose={onClose} note={data.modules.length ? `${data.over ? `${num(data.over)} modul lewat` : data.missing ? "" : "semua di bawah kapasitas"}${data.over && data.missing ? ", " : ""}${data.missing ? `${num(data.missing)} data kurang` : ""}${speed !== null ? ` pada ${num(speed, 1)} m/s (coba)` : ""}` : null}>
      {ground ? <p>Peta ini untuk modul di atap. Untuk tiang tanah, lihat Struktur dan mounting.</p> : !data.modules.length ? <p>Taruh modul dulu.</p> : <>
        <ul className="s2-map-key">{STRENGTH_CLASSES.map((c, i) => <li key={c.label}><i className={c.hatch ? `is-${c.hatch}` : ""} style={{ backgroundColor: c.color }} /><span>{c.label}<small>{num(counts[i])} modul</small></span></li>)}</ul>
        {data.gaps.length > 0 && <p className="s2-map-gaps">Belum diisi: {data.gaps.map((g: Gap, i) => <span key={g.key}>{i > 0 && "; "}<Link go={onGo} to={g}>{g.text}</Link></span>)}</p>}
        {module ? <div className="s2-map-one" aria-live="polite">
          <b>Modul terpilih: {module.state === "over" ? "lewat kapasitas" : module.state === "missing" ? "data kurang" : `${percent(module.ratio)} terpakai`}</b>
          <ol>{module.items.map((x, i) => <li key={x.check}><span>{CHECK_LABEL[x.check]} <b>{percent(x.ratio)}</b>{i === 0 && " (menentukan)"}</span><small>{x.formula}; {num(x.demand, x.unit === "kN/m²" ? 3 : 1)} / {num(x.limit, x.unit === "kN/m²" ? 3 : 1)} {x.unit}</small></li>)}</ol>
        </div> : <p>Klik satu modul untuk melihat cek yang menentukan.</p>}
        {data.design !== null && <div className="s2-map-wind">
          <label>Coba kecepatan angin <b>{num(speed ?? data.design, 1)} m/s</b>
            <input type="range" min={10} max={Math.max(80, Math.ceil(data.design * 1.5))} step={0.5} value={speed ?? data.design} list="s2-wind-design" onChange={(e) => onSpeed(Number(e.target.value))} /></label>
          <datalist id="s2-wind-design"><option value={data.design} label="rancangan" /></datalist>
          <p>Rancangan proyek {num(data.design, 1)} m/s. {at.length ? `Klem pertama lewat di atas ${num(at[0], 1)} m/s${at.length > 9 ? `, klem kesepuluh di atas ${num(at[9], 1)} m/s` : ""}.` : "Batas klem belum bisa dihitung."} Hanya coba-coba, desain tidak berubah.{speed !== null && <> <button type="button" className="s2-link" onClick={() => onSpeed(null)}>Kembali ke rancangan</button></>}</p>
        </div>}
        {data.over > 0 && <button type="button" className="s2-btn" disabled={busy || speed !== null} onClick={look}>{busy ? "Mencari" : "Cari perbaikan"}</button>}
        {search && <div className="s2-map-fixes">
          {search.why && <p role="status">{search.why}</p>}
          {search.options.map((o) => <div key={o.id}><span><b>{o.label}</b><small>{num(o.modules)} modul, {num(o.kwp, 1)} kWp{o.removed ? ` (${num(o.removed)} dimatikan)` : ""}. {o.over ? `Masih ${num(o.over)} modul lewat` : o.missing ? "Tidak ada yang lewat, masih ada data kurang" : "Semua lolos"}: {fixLine(o.worst)}</small></span><button type="button" className="s2-btn" onClick={() => onApply(o)}>Terapkan</button></div>)}
        </div>}
        <p>{signed?.valid ? `Disetujui ${signed.signed.name} pada ${signed.signed.date}.` : "Harus disetujui ahli struktur sebelum dipasang."} <Link go={onGo} to={{ to: "structure", at: "Angin per zona" }}>Beban struktur</Link> · <Link go={onGo} to={{ to: "mounting", at: "Angin" }}>Struktur dan mounting</Link> · <Link go={onGo} to={{ to: "cad" }}>Gambar</Link></p>
      </>}
    </Frame>
  );
}

const LEVEL = { fail: "Langgar", missing: "Belum ada data", info: "Catatan" } as const;
export function FirePanel({ findings, layout, session, onShow, onGo, onClose }: { findings: FireFinding[]; layout: SavedLayout; session: LayoutSession | null | undefined; onShow: (boxes: TurnedBox[]) => void; onGo: (j: Jump) => void; onClose: () => void }) {
  const n = (level: FireFinding["level"]) => findings.filter((f) => f.level === level).length;
  return (
    <Frame title="Risiko kebakaran" onClose={onClose} note={`${num(n("fail"))} dilanggar, ${num(n("missing"))} belum ada data`}>
      <div className="s2-map-rules"><RulesPreset session={session} layout={layout} /></div>
      <ol className="s2-map-list">{findings.map((f, i) => <li key={f.id} className={`is-${f.level}`}>
        <i>{i + 1}</i>
        <span><b>{LEVEL[f.level]}: {f.what}</b><small>{f.rule}. {f.fix}</small></span>
        {f.boxes.length > 0 ? <button type="button" className="s2-link" onClick={() => onShow(f.boxes)}>Lihat</button> : f.go ? <button type="button" className="s2-link" onClick={() => onGo(f.go!)}>Isi</button> : null}
      </li>)}</ol>
      <p>{NOT_APPROVAL} <Link go={onGo} to={{ to: "cad" }}>Gambar</Link></p>
    </Frame>
  );
}
