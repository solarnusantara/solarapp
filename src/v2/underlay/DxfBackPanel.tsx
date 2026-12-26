// What an edited DXF changes, as a list to choose from; the same changes are marked on the plan.
import { FileInput } from "lucide-react";
import { num } from "../format";
import { canApply, say, type Change, type Found } from "./dxfBack";

export interface Review extends Found { file: string; off: ReadonlySet<string> }

export function DxfBackPanel({ review, onPick, onChange, onApply }: {
  review: Review | null;
  onPick: () => void; onChange: (next: Review | null) => void; onApply: (chosen: Change[]) => void;
}) {
  if (!review) return <>
    <button type="button" className="s2-btn is-wide" onClick={onPick}><FileInput size={14} aria-hidden="true" />Masukkan DXF yang sudah diedit</button>
    <p className="s2-note">Ekspor DXF dari sini, edit di CAD, lalu masukkan lagi untuk melihat apa yang berubah.</p>
  </>;
  const chosen = review.changes.filter((c) => canApply(c) && !review.off.has(c.key));
  const flip = (key: string) => { const off = new Set(review.off); if (!off.delete(key)) off.add(key); onChange({ ...review, off }); };
  return (
    <div className="s2-back">
      <p className="s2-note"><b>{review.file}</b><br />{review.changes.length ? `${num(review.changes.length)} perbedaan, ${num(review.same)} sama.` : `Tidak ada perbedaan pada area, penghalang, dan jalur (${num(review.same)} sama).`}</p>
      {review.changes.length > 0 && <ul>
        {review.changes.map((c) => (
          <li key={c.key}><label className="s2-check">
            <input type="checkbox" disabled={!canApply(c)} checked={canApply(c) && !review.off.has(c.key)} onChange={() => flip(c.key)} />
            <span><b>{c.name}</b><small>{say(c)}</small></span>
          </label></li>
        ))}
      </ul>}
      {review.notes.map((n) => <p key={n} className="s2-note">{n}</p>)}
      {review.changes.length > 0 && <p className="s2-note">Di denah: garis merah putus-putus posisi sekarang, garis hijau posisi di DXF.</p>}
      {chosen.length > 0 && <button type="button" className="s2-btn is-wide is-primary" onClick={() => onApply(chosen)}>Terapkan {num(chosen.length)} perubahan</button>}
      <button type="button" className="s2-btn is-wide" onClick={() => onChange(null)}>Tutup</button>
    </div>
  );
}

export function DxfBackMarks({ review, X, Y, px }: { review: Review; X: (mm: number) => number; Y: (mm: number) => number; px: number }) {
  const pts = (p: Array<{ x: number; y: number }>) => p.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ");
  return (
    <g pointerEvents="none" fill="none">
      {review.changes.filter((c) => !review.off.has(c.key)).map((c) => (
        <g key={c.key}>
          {c.was && <polygon points={pts(c.was)} stroke="#ff7a6b" strokeWidth={2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />}
          {c.now && <polygon points={pts(c.now)} stroke="var(--green)" strokeWidth={2 * px} />}
        </g>
      ))}
    </g>
  );
}
