// What an edited DXF changes, as a list to choose from; the same changes are marked on the plan.
import { FileInput } from "lucide-react";
import { num } from "../format";
import { canApply, say, type Change, type Found } from "./dxfBack";

export interface Review extends Found { file: string; off: ReadonlySet<string> }
/** A file redrawn from scratch can differ in thousands of places; the list shows this many. */
const SHOWN = 200;

export function DxfBackPanel({ review, onPick, onChange, onApply }: {
  review: Review | null;
  onPick: () => void; onChange: (next: Review | null) => void; onApply: (chosen: Change[]) => void;
}) {
  if (!review) return <>
    <button type="button" className="s2-btn is-wide" onClick={onPick}><FileInput size={14} aria-hidden="true" />Masukkan DXF yang sudah diedit</button>
    <p className="s2-note">Ekspor DXF dari sini, edit di CAD, lalu masukkan lagi untuk melihat apa yang berubah.</p>
  </>;
  const can = review.changes.filter(canApply), chosen = can.filter((c) => !review.off.has(c.key));
  const flip = (key: string) => { const off = new Set(review.off); if (!off.delete(key)) off.add(key); onChange({ ...review, off }); };
  return (
    <div className="s2-back">
      <p className="s2-note"><b>{review.file}</b><br />{review.changes.length ? `${num(review.changes.length)} perbedaan.` : "Tidak ada perbedaan."}</p>
      {can.length > 1 && <button type="button" className="s2-link" onClick={() => onChange({ ...review, off: new Set(chosen.length ? can.map((c) => c.key) : []) })}>{chosen.length ? "Kosongkan semua" : "Centang semua"}</button>}
      {review.changes.length > 0 && <ul>
        {review.changes.slice(0, SHOWN).map((c) => (
          <li key={c.key}><label className="s2-check">
            <input type="checkbox" disabled={!canApply(c)} checked={canApply(c) && !review.off.has(c.key)} onChange={() => flip(c.key)} />
            <span><b>{c.name}</b><small>{say(c)}</small></span>
          </label></li>
        ))}
      </ul>}
      {review.changes.length > SHOWN && <p className="s2-note">{num(review.changes.length - SHOWN)} perbedaan lagi tidak ditampilkan di daftar, tetapi ikut diterapkan bila semua dicentang.</p>}
      {review.notes.map((n) => <p key={n} className="s2-note">{n}</p>)}
      {review.changes.length > 0 && <p className="s2-note">Di denah: garis merah putus-putus keadaan sekarang, garis hijau keadaan di DXF.</p>}
      {chosen.length > 0 && <button type="button" className="s2-btn is-wide is-primary" onClick={() => onApply(chosen)}>Terapkan {num(chosen.length)} perubahan</button>}
      <button type="button" className="s2-btn is-wide" onClick={() => onChange(null)}>Tutup</button>
    </div>
  );
}

export function DxfBackMarks({ review, X, Y, px }: { review: Review; X: (mm: number) => number; Y: (mm: number) => number; px: number }) {
  const path = (rings: Array<Array<{ x: number; y: number }>>, closed: boolean) => rings.map((p) => (p.length > 1 ? `M${p.map((q) => `${X(q.x)} ${Y(q.y)}`).join("L")}${closed ? "Z" : ""}` : `M${X(p[0].x) - 4 * px} ${Y(p[0].y)}h${8 * px}`)).join("");
  const shown = review.changes.slice(0, SHOWN).filter((c) => !review.off.has(c.key));
  return (
    <g pointerEvents="none" fill="none">
      {shown.map((c) => {
        const roof = c.kind !== "draw" && c.kind !== "module";
        const was = roof ? (c.was ? [c.was] : []) : c.wasAll ?? [], now = roof ? (c.now ? [c.now] : []) : c.nowAll ?? [];
        return <g key={c.key}>
          {was.length > 0 && <path d={path(was, c.kind !== "draw")} stroke="var(--error)" strokeWidth={2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />}
          {now.length > 0 && <path d={path(now, c.kind !== "draw")} stroke="var(--green)" strokeWidth={2 * px} />}
        </g>;
      })}
    </g>
  );
}
