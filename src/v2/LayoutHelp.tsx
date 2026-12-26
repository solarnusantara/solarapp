import { useState } from "react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { bigFields, rowGapM, walkwaysFor } from "./fieldHelp";
import { planScale } from "../pv/slope";
import type { FieldSegment, Walkway } from "../PVLayout";
import { Row, Fold, Section } from "./ui";

export function WalkwayHelp({ segments, walkways, onAdd }: { segments: FieldSegment[]; walkways: Walkway[]; onAdd: (w: Walkway[]) => void }) {
  const [width, setWidth] = useState(NaN), [every, setEvery] = useState(NaN), { open, turned } = bigFields(segments, walkways);
  if (!open.length && !turned) return null;
  return (
    <Fold title="Jalur jalan" warn state={`${open.length + turned} bidang belum punya`}>
      <p className="s2-note">{open.length + turned} bidang modul panjangnya lebih dari 20 m tanpa jalur jalan.</p>
      {turned > 0 && <p className="s2-note">Di bidang yang barisnya diputar, pakai "Celah tiap" di Susunan.</p>}
      {open.length > 0 && <>
        <div className="s2-form-2">
          <NumberField label="Lebar jalur" unit="m" digits={2} min={0.2} max={5} value={width} onCommit={setWidth} onClear={() => setWidth(NaN)} />
          <NumberField label="Blok modul paling panjang" unit="m" digits={1} min={1} max={200} value={every} onCommit={setEvery} onClear={() => setEvery(NaN)} />
        </div>
        <button type="button" className="s2-btn is-wide" disabled={!(width > 0 && every > 0)} onClick={() => onAdd(walkwaysFor(open, Math.round(width * 1000), Math.round(every * 1000), walkways.length + 1))}>Pasang jalur jalan</button>
        <p className="s2-note">Keduanya pilihan Anda. Sesuaikan dengan syarat K3, pemadam atau pemilik gedung.</p>
      </>}
    </Fold>
  );
}

/** Free distance between tables for a sun window the person chooses. */
export function RowPitch({ seg, lat, onApply }: { seg: Pick<FieldSegment, "tilt" | "azimuth" | "gap" | "orientation" | "moduleWidth" | "moduleHeight" | "tableRows" | "slopeNorth" | "rowSpacing">; lat: number | null; onApply: (mm: number) => void }) {
  const [from, setFrom] = useState(9), [to, setTo] = useState(15);
  if (!seg.tilt) return null;
  const short = Math.min(seg.moduleWidth, seg.moduleHeight), long = Math.max(seg.moduleWidth, seg.moduleHeight), rows = Math.max(1, seg.tableRows ?? 1);
  const slope = (rows * (seg.orientation === "landscape" ? short : long) + (rows - 1) * seg.gap) / 1000, rad = (seg.tilt * Math.PI) / 180;
  if (lat === null) return <p className="s2-note">Isi lokasi proyek untuk menghitung jarak baris dari sudut matahari.</p>;
  const gap = rowGapM(lat, seg.azimuth, slope * Math.sin(rad), from, to);
  // Rows drawn at full length already take more room than they do seen from above.
  const free = Math.max(0, gap + slope * Math.cos(rad) - slope * planScale(seg as any).y);
  return (
    <details className="s2-group">
      <summary>Jarak baris tanpa bayangan<i>{num(gap, 2)} m</i></summary>
      <div className="s2-form-2">
        <NumberField label="Bebas bayangan dari" unit="jam" digits={1} min={6} max={12} value={from} onCommit={setFrom} />
        <NumberField label="Sampai" unit="jam" digits={1} min={12} max={18} value={to} onCommit={setTo} />
      </div>
      <Row label="Jarak antar kaki baris" value={`${num(slope * Math.cos(rad) + gap, 2)} m`} />
      <button type="button" className="s2-btn is-wide" onClick={() => onApply(Math.round(free * 1000))}>Pakai untuk segmen ini</button>
      <p className="s2-note">Jam matahari, 21 Juni dan 21 Desember, permukaan datar. Untuk meja di atap datar atau tanah. Di atap miring yang modulnya menempel tidak perlu.</p>
    </details>
  );
}
