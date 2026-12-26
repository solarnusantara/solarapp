// Eave, ridge and gutter of the building, and the parapet on each edge of this roof. Used by 3D, shade and the roof section.
import type { LayoutSession } from "../../collab/session";
import { edgeName } from "../EdgeSetbacks";
import { NumberField } from "../LayoutFrame";
import { surveyOf } from "../survey";
import { parapetMm, staleParapets, type Building } from "./building";

interface Props {
  seg: { polygon: Array<{ x: number; y: number }>; parapets?: Array<number | null> };
  session: LayoutSession | null; doc: Record<string, any> | null;
  onParapets: (list: Array<number | null> | undefined) => void;
}
export default function Heights({ seg, session, doc, onParapets }: Props) {
  const p = seg.polygon, b: Building = doc?.settings?.building ?? {}, survey = surveyOf((doc ?? null) as any).heightM;
  const set = (key: keyof Building, v: number | undefined) => void session?.patch((d) => ({ ...d, settings: { ...d.settings, building: { ...d.settings?.building, [key]: v } } }));
  const list = p.map((_, i) => parapetMm(seg, i) || null), own = list.filter((v) => v !== null).length;
  const edge = (i: number, v: number | null) => { const next = list.map((x, k) => (k === i ? v : x)); onParapets(next.some((x) => x) ? next : undefined); };
  const field = (key: keyof Building, label: string, placeholder?: number) => (
    <NumberField label={label} unit="m" digits={2} min={0.1} max={100} value={b[key] ?? placeholder ?? NaN} onCommit={(v) => set(key, v)} onClear={() => set(key, undefined)} />
  );
  return (
    <details className="s2-group">
      <summary>Tinggi bangunan dan parapet<i>{own ? `${own} sisi berparapet` : b.eaveM ? "diisi" : ""}</i></summary>
      <div className="s2-form-2">
        {field("eaveM", "Tinggi lisplang", survey)}
        {field("ridgeM", "Tinggi nok")}
        {field("gutterM", "Tinggi talang")}
      </div>
      <p className="s2-note">Diukur dari tanah, dari survey atau gambar bangunan. Lisplang adalah tepi bawah atap.</p>
      {staleParapets(seg) && <p className="s2-note is-warn" role="alert">Sudut atap berubah. Parapet tertinggi dipakai di semua sisi sampai diisi ulang.</p>}
      <div className="s2-form-2">
        {p.map((q, i) => {
          const r = p[(i + 1) % p.length];
          return p.length <= 24 && <NumberField key={i} label={`Parapet sisi ${i + 1}, ${edgeName(p, i)}, ${(Math.hypot(r.x - q.x, r.y - q.y) / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} m`} unit="mm" min={1} max={5000}
            value={list[i] ?? NaN} onCommit={(v) => edge(i, Math.round(v))} onClear={() => edge(i, null)} />;
        })}
      </div>
      <p className="s2-note">Kosong berarti tidak ada parapet di sisi itu.</p>
    </details>
  );
}
