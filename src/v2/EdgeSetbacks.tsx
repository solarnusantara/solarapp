// A setback of its own for every edge of a roof: eave, ridge, gable and parapet rarely ask for the same.
import { staleEdges } from "../pv/shape";
import { NumberField } from "./LayoutFrame";

type Seg = { polygon?: Array<{ x: number; y: number }>; setback: number; edgeSetbacks?: Array<number | null> };
/** Where edge i lies, in words somebody can point at on the screen (up is up on the canvas). */
export function edgeName(p: Array<{ x: number; y: number }>, i: number): string {
  const a = p[i], b = p[(i + 1) % p.length], cx = p.reduce((s, q) => s + q.x, 0) / p.length, cy = p.reduce((s, q) => s + q.y, 0) / p.length;
  const dx = (a.x + b.x) / 2 - cx, dy = (a.y + b.y) / 2 - cy;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "kanan" : "kiri") : dy > 0 ? "bawah" : "atas";
}

export default function EdgeSetbacks({ seg, onChange }: { seg: Seg; onChange: (list: Array<number | null> | undefined) => void }) {
  const p = seg.polygon ?? [];
  if (p.length < 3 || p.length > 24) return null;
  const list = p.map((_, i) => (seg.edgeSetbacks?.length === p.length ? seg.edgeSetbacks[i] ?? null : null)), own = list.filter((v) => v !== null).length;
  const set = (i: number, v: number | null) => { const next = list.map((x, k) => (k === i ? v : x)); onChange(next.some((x) => x !== null) ? next : undefined); };
  return (
    <details className="s2-group" open={own > 0 || staleEdges(seg)}>
      <summary>Jarak tepi per sisi<i>{own ? `${own} sisi` : "sama semua"}</i></summary>
      {staleEdges(seg) && <p className="s2-note is-warn" role="alert">Sudut atap berubah, jadi isian per sisi tidak cocok lagi. Semua sisi memakai yang paling lebar. <button type="button" className="s2-link" onClick={() => onChange(undefined)}>Hapus isian lama</button></p>}
      <div className="s2-form-2">
        {p.map((q, i) => {
          const r = p[(i + 1) % p.length];
          return <NumberField key={i} label={`Sisi ${i + 1}, ${edgeName(p, i)}, ${(Math.hypot(r.x - q.x, r.y - q.y) / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} m`} unit="mm" min={0} max={100000}
            value={list[i] ?? NaN} onCommit={(v) => set(i, Math.round(v))} onClear={() => set(i, null)} />;
        })}
      </div>
      <p className="s2-note">Sisi yang kosong memakai jarak tepi di atas. Modul diisi ulang otomatis kalau belum diedit satu per satu.</p>
    </details>
  );
}
