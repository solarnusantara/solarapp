import EdgeSetbacks from "./EdgeSetbacks";
import { DwgVersion } from "./DwgVersion";
import { RowPitch } from "./LayoutHelp";
import { planScale } from "../pv/slope";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Cable, Copy, Eye, EyeOff, FileImage, Footprints, Hand, Layers, MapPin, Minus, MousePointer2, Pentagon, Plus, Redo2, Ruler, ShieldCheck, Square, Terminal, Trash2, Undo2, Grid3x3, PencilRuler, Map as MapIcon } from "lucide-react";
import { Rail, type RailGroup } from "./Rail";
import { peerColor } from "../collab/Peers";
import { usePeers, type LayoutSession } from "../collab/session";
import { AUTHENTIC_PV_MODULES } from "../pvDatabase";
import CatalogPicker from "./CatalogPicker";
import { guessModule } from "./design";
import { compass, localName, num, shortName } from "./format";
import { noShadeGapM } from "./ground";
import { apart, asLine, faces } from "../pv/turned";
import type { Service } from "../pv/service";
import { LINE_KINDS, serviceDir, type LineKind } from "./roofKit";
import { Fold, Menu, Row, Section } from "./ui";
import { MAPS, type MapKind } from "./roof/mapState";

export interface SegmentLike {
  id: string; name: string; visible: boolean; panels: unknown[]; orientation: "landscape" | "portrait";
  tilt: number; azimuth: number; gap: number; setback: number; edgeSetbacks?: Array<number | null>; polygon?: Array<{ x: number; y: number }>; moduleId?: string; moduleWatts: number; moduleWidth: number; moduleHeight: number;
  tableRows?: number; rowSpacing?: number; groupCols?: number; colSpacing?: number; service?: Service; rotation?: number; maxKwp?: number; slopeNorth?: number;
}
export interface KeepoutLike { kind: "walkway" | "obstacle"; id: string | number; label?: string; visible: boolean; x: number; y: number; w: number; h: number; heightM?: number; type?: "skylight"; shape?: "circle" | "polygon"; pts?: Array<{ u: number; v: number }>; clearMm?: number }
export type Tool = "select" | "pan" | "polygon" | "rectangle" | "keepout" | "walkway" | "autoarray" | "measure" | "scale" | "place" | "skylight" | LineKind;
/** Which panel is open on the right. */
export type Pane = "segment" | "keepout" | "image" | "wiring" | "kit" | "draw";

/** Commits on Enter or when leaving the field, so half-typed numbers are never saved or sent to others. */
/** A typed number the Indonesian way: "9.500.000", "9,5", and for money also "9,5 jt". NaN when it is not a number. */
export function readNumber(text: string, digits = 0, money = false, max = Infinity): number {
  let s = text.trim().toLowerCase().replace(/^rp\.?\s*/, ""), k = 1;
  if (money) { const m = /\s*(ribu|rb|juta|jt|miliar|milyar|m)$/.exec(s); if (m) { s = s.slice(0, m.index); k = /^r/.test(m[1]) ? 1e3 : /^j/.test(m[1]) ? 1e6 : 1e9; } }
  s = s.replace(/\s/g, "");
  if (!s) return NaN;
  // "1.100" is a thousand one hundred. It is a decimal only where three decimals are asked for, or where the thousand is more than the field takes.
  if (/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(s) || /^-?\d{1,3}(\.\d{3})+,\d+$/.test(s) || (digits < 3 && k === 1 && /^-?[1-9]\d{0,2}\.\d{3}$/.test(s) && (digits === 0 || Math.abs(Number(s.replace(".", ""))) <= max))) s = s.replace(/\./g, "");
  return Number(s.replace(",", ".")) * k;
}

/** A path wide enough to walk sideways between modules, about what the drone pictures of built roofs show. */
const PATH_MM = 500;
const NO_PATH = { groupCols: undefined, colSpacing: undefined };

export function NumberField({ label, value, unit, digits = 0, min, max, hint, onCommit, onClear }: {
  label: string; value: number; unit?: string; digits?: number; min?: number; max?: number; onCommit: (v: number) => void;
  /** Said when the number is refused, instead of the limits. */
  hint?: string;
  /** Given for optional values: emptying the field clears it. */
  onClear?: () => void;
}) {
  const rupiah = !!unit?.startsWith("Rp");
  const write = (x: number) => (rupiah && !digits ? Math.round(x).toLocaleString("id-ID") : String(Number(x.toFixed(digits))).replace(".", ","));
  const shown = Number.isFinite(value) ? write(value) : "";
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  /** Left with a number that cannot be used: it stays in view with the reason, instead of jumping back without a word. */
  const [refused, setRefused] = useState(false);
  useEffect(() => { if (!editing && !refused) setText(shown); }, [shown, editing, refused]);
  // Lengths on a roof are written to the millimetre, never in the thousands.
  const v = readNumber(text, digits, rupiah, unit === "m" ? 999 : max);
  const empty = text.trim() === "";
  const bad = (empty && !onClear) || (!empty && !Number.isFinite(v)) || (!empty && ((min !== undefined && v < min) || (max !== undefined && v > max)));
  const commit = () => { setEditing(false); setRefused(bad && !empty); if (bad) { if (empty) setText(shown); } else if (text !== shown) { if (empty) onClear!(); else { setText(write(v)); onCommit(v); } } };
  return (
    <label className="s2-field">{label}
      <span className="s2-unit-input">
        <input className="s2-input" inputMode="decimal" value={text} aria-invalid={(editing || refused) && bad}
          onFocus={(e) => { setEditing(true); e.target.select(); }} onChange={(e) => { setEditing(true); setText(e.target.value); }} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setText(shown); setEditing(false); setRefused(false); } }} />
        {unit && <i>{unit}</i>}
      </span>
      {(editing || refused) && bad && !empty && <small className="is-error">{refused && "Belum disimpan. "}{!Number.isFinite(v) ? "Bukan angka." : hint ? hint : min !== undefined && max !== undefined ? `Isi ${min} sampai ${max}` : min !== undefined ? `Minimal ${min}` : `Maksimal ${max}`}</small>}
    </label>
  );
}

export function KeepoutInspector({ item, onChange, onRemove }: { item: KeepoutLike | null; onChange: (patch: Partial<Pick<KeepoutLike, "label" | "x" | "y" | "w" | "h" | "heightM" | "visible" | "type">>) => void; onRemove: () => void }) {
  if (!item) return <Section title="Penghalang dan jalur jalan"><p className="s2-note">Modul tidak dipasang di dalamnya.</p></Section>;
  const mm = (key: "x" | "y" | "w" | "h") => (v: number) => onChange({ [key]: Math.round(v * 1000) });
  const name = localName(item.label ?? "");
  return (
    <>
      <div className="s2-obj-title">
        <input key={item.id + name} defaultValue={name} aria-label="Nama objek" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== name) onChange({ label: v }); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        <button type="button" className="s2-icon" onClick={() => onChange({ visible: !item.visible })} aria-label={item.visible ? "Sembunyikan objek" : "Tampilkan objek"}>{item.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
        <button type="button" className="s2-icon" onClick={onRemove} aria-label="Hapus objek"><Trash2 size={16} /></button>
      </div>
      {item.kind === "obstacle" && (
        <label className="s2-field">Jenis
          <select className="s2-select" value={item.type ?? ""} onChange={(e) => onChange(e.target.value ? { type: "skylight", heightM: item.heightM ?? 0 } : { type: undefined })}><option value="">Penghalang</option><option value="skylight">Skylight, ditutup jaring baja</option></select>
        </label>
      )}
      {item.kind === "obstacle" && item.type !== "skylight" && (
        <Section title="Bayangan">
          <NumberField label="Tinggi dari permukaan atap" unit="m" digits={2} min={0} max={200} value={item.heightM ?? NaN} onCommit={(v) => onChange({ heightM: v })} onClear={() => onChange({ heightM: undefined })} />
          <p className="s2-note">{item.heightM === undefined ? "Belum diisi, jadi bayangan proyek ini masih memakai asumsi." : "Dipakai untuk menghitung bayangan pada modul."} Untuk pohon, isi tinggi dari tanah.</p>
        </Section>
      )}
      <Section title="Ukuran dan posisi">
        <div className="s2-form-2">
          {item.shape !== "circle" && <><NumberField label="Panjang" unit="m" digits={2} min={0.01} value={item.w / 1000} onCommit={mm("w")} />
          <NumberField label="Lebar" unit="m" digits={2} min={0.01} value={item.h / 1000} onCommit={mm("h")} /></>}
          <NumberField label="Posisi X" unit="m" digits={2} value={item.x / 1000} onCommit={mm("x")} />
          <NumberField label="Posisi Y" unit="m" digits={2} value={item.y / 1000} onCommit={mm("y")} />
        </div>
        <p className="s2-note">Objek yang disembunyikan tetap dihitung sebagai area tanpa modul.</p>
      </Section>
    </>
  );
}

/** A module that is not in the catalogue: only its power and size are known. */
export const MANUAL_MODULE = "manual";

export function SegmentInspector({ seg, starter, boxy, onMove, bounds, others, lat, ground, north, shade, onShadeTrim, omitted, onRestore, extra, aisles, limit, onLimit, onPatch, onFillAll, onCopy, onFitMap, onChange, onModule, onSize, onFill, onClear, onRemove, onToggle }: {
  seg: SegmentLike;
  /** Nothing is drawn yet: these are the settings the first segment gets. */
  starter: boolean;
  /** An upright rectangle, so it has one length and one width. */
  boxy: boolean; onMove: (xM: number, yM: number) => void;
  bounds: { x: number; y: number; w: number; h: number };
  onChange: (key: any, value: unknown) => void; onModule: (id: string) => void; onSize: (x: number, y: number, w: number, h: number) => void;
  /** Number of other segments in the project. */
  others: number; lat: number | null; ground: boolean;
  onPatch: (patch: { moduleId?: string; moduleWatts?: number; moduleWidth?: number; moduleHeight?: number; tableRows?: number; rowSpacing?: number; groupCols?: number; colSpacing?: number; rotation?: number; maxKwp?: number; service?: Service; edgeSetbacks?: Array<number | null> }) => void;
  /** How far the canvas is turned from north up. */
  north: number;
  /** Shade on this segment: undefined when nothing casts any. */
  shade?: { missing: string[]; lost: ArrayLike<number>; pending?: boolean }; onShadeTrim: (limit: number) => void;
  /** Modules of this segment that are switched off. */
  omitted: number; onRestore: () => void; extra?: ReactNode; /** The strips between blocks. */ aisles?: ReactNode;
  /** Share of the direct sun a module may lose in a year, %. */
  limit: number; onLimit: (v: number) => void;
  onFillAll: () => void; onCopy: (what: "module" | "rows") => void; onFitMap?: () => void;
  onFill: () => void; onClear: () => void; onRemove: () => void; onToggle: () => void;
}) {
  const over = shade ? Array.from(shade.lost).filter((v) => v * 100 > limit).length : 0;
  const picked = AUTHENTIC_PV_MODULES.find((x) => x.id === seg.moduleId && x.widthMm !== undefined && x.heightMm !== undefined);
  const n = seg.panels.length;
  const chosen = !!picked;
  const manual = seg.moduleId === MANUAL_MODULE;
  const first = seg.panels[0] as { w: number; h: number } | undefined;
  const long = Math.max(seg.moduleWidth, seg.moduleHeight), short = Math.min(seg.moduleWidth, seg.moduleHeight), seen = planScale(seg), flat = seg.orientation === "landscape";
  // On a slope a drawn module is shorter than its datasheet says.
  const off = (w: number, h: number) => (first ? Math.abs(first.w - w * seen.x) + Math.abs(first.h - h * seen.y) : 0), oldSize = !!first && Math.min(off(long, short), off(short, long)) > 2;
  const slope = planScale({ ...seg, slopeNorth: north }), tooWide = !ground && !!first && seg.slopeNorth === undefined && Math.min(slope.x, slope.y) < 0.98;
  const rows = Math.max(1, seg.tableRows ?? 1), slopeM = (rows * (seg.orientation === "landscape" ? Math.min(seg.moduleWidth, seg.moduleHeight) : Math.max(seg.moduleWidth, seg.moduleHeight)) + (rows - 1) * seg.gap) / 1000;
  const sunGap = lat === null || !seg.tilt ? null : noShadeGapM(lat, seg.azimuth, slopeM * Math.sin((seg.tilt * Math.PI) / 180)) - slopeM * (1 - Math.cos((seg.tilt * Math.PI) / 180));
  const guess = chosen || manual ? null : guessModule(seg.moduleWatts, seg.moduleWidth, seg.moduleHeight);
  const m = { x: bounds.x / 1000, y: bounds.y / 1000, w: bounds.w / 1000, h: bounds.h / 1000 };
  const rowsAway = !starter && seg.tilt > 0 && Math.min(...faces(seg.rotation ?? 0, north).map((f) => apart(f, seg.azimuth))) > 1;
  const shortfall = seg.maxKwp !== undefined && n > 0 && n < Math.floor((seg.maxKwp * 1000) / seg.moduleWatts + 1e-9);
  const eaten = !starter && !n && seg.setback * 2 >= Math.min(bounds.w, bounds.h);
  const hidden = !starter && n > 0 ? shade?.missing ?? [] : [], shaded = !starter && n > 0 && !!shade && !shade.missing.length && over > 0;
  const rowState = [
    !ground && seg.service && `jalur servis ${num(seg.service.mm / 1000, 2)} m`,
    !!seg.rotation && `putar ${num(seg.rotation, 2)}°`,
    seg.maxKwp !== undefined && `batas ${num(seg.maxKwp, 1)} kWp`,
    seg.colSpacing !== undefined && `celah ${num(seg.colSpacing / 1000, 2)} m tiap ${num(seg.groupCols ?? 2)} modul`,
    seg.tableRows !== undefined && `${num(seg.tableRows)} baris per meja`,
    seg.rowSpacing !== undefined && `jarak meja ${num(seg.rowSpacing / 1000, 2)} m`,
  ].filter(Boolean).join(", ") || "rapat, tanpa batas daya";
  const worst = `${num(Math.max(0, ...Array.from(shade?.lost ?? [])) * 100, 1)} %`;
  const shadeState = !n ? "belum ada modul" : lat === null ? "lokasi belum diisi" : !shade ? "tidak ada yang membayangi" : shade.pending ? "menghitung" : shade.missing.length ? `${num(shade.missing.length)} tinggi belum diisi`
    : `batas ${num(limit, 1)} %, paling teduh ${worst}, ${num(over)} di atas batas`;
  return (
    <div className="lf-seg">
      {starter ? <h2 className="s2-obj-new">Segmen baru</h2> : <div className="s2-obj-title">
        <input key={seg.id + seg.name} defaultValue={shortName(seg.name)} aria-label="Nama segmen" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== shortName(seg.name)) onChange("name", v); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        <button type="button" className="s2-icon" onClick={onToggle} aria-label={seg.visible ? "Sembunyikan segmen" : "Tampilkan segmen"}>{seg.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
        <button type="button" className="s2-icon" onClick={onRemove} aria-label="Hapus segmen"><Trash2 size={16} /></button>
      </div>}
      {(hidden.length > 0 || shaded || rowsAway || shortfall || eaten) && <div className="lf-warn">
        {hidden.length > 0 && <p className="s2-note is-warn">Bayangan belum bisa dihitung. Isi dulu tinggi: {hidden.slice(0, 3).join(", ")}{hidden.length > 3 && ` dan ${hidden.length - 3} lainnya`}.</p>}
        {shaded && <><p className="s2-note is-warn">{num(over)} modul teduh di atas batas {num(limit, 1)} %. <button type="button" className="s2-link" onClick={() => onShadeTrim(limit)}>Matikan {num(over)} modul</button></p></>}
        {rowsAway && <p className="s2-note is-warn">Baris digambar menghadap {faces(seg.rotation ?? 0, north).map((f) => `${num(f)}°`).join(" atau ")}, bukan azimut {num(seg.azimuth)}°. <button type="button" className="s2-link" onClick={() => onPatch({ rotation: asLine(seg.azimuth + north) || undefined })}>Putar baris mengikuti azimut</button></p>}
        {shortfall && <p className="s2-note is-warn">Terpasang {num((n * seg.moduleWatts) / 1000, 1)} kWp dari batas {num(seg.maxKwp!, 1)} kWp.</p>}
        {eaten && <p className="s2-note is-warn">Jarak tepi {num(seg.setback)} mm menghabiskan seluruh segmen, jadi tidak ada tempat untuk modul.</p>}
      </div>}
      <Section title="Modul">
        <CatalogPicker kind="module" label="Tipe modul" value={picked ? `${picked.manufacturer} ${picked.model}` : manual ? "Daya dan ukuran diisi sendiri" : ""} onPick={onModule}>
          <button type="button" className="s2-link" onClick={() => onPatch({ moduleId: MANUAL_MODULE })}>Isi daya dan ukuran sendiri</button>
        </CatalogPicker>
        {manual && <>
          <NumberField label="Daya modul" unit="W" digits={1} min={50} max={1000} value={seg.moduleWatts} onCommit={(v) => onPatch({ moduleWatts: v })} />
          <div className="s2-form-2">
            <NumberField label="Sisi panjang" unit="mm" min={300} max={3000} value={Math.max(seg.moduleWidth, seg.moduleHeight)} onCommit={(v) => onPatch({ moduleWidth: Math.max(v, Math.min(seg.moduleWidth, seg.moduleHeight)), moduleHeight: Math.min(v, Math.min(seg.moduleWidth, seg.moduleHeight)) })} />
            <NumberField label="Sisi pendek" unit="mm" min={300} max={3000} value={Math.min(seg.moduleWidth, seg.moduleHeight)} onCommit={(v) => onPatch({ moduleWidth: Math.max(v, Math.max(seg.moduleWidth, seg.moduleHeight)), moduleHeight: Math.min(v, Math.max(seg.moduleWidth, seg.moduleHeight)) })} />
          </div>
          <p className="s2-note is-warn">Tegangan, arus dan suhu modul ini tidak diketahui, jadi hitungan listrik memakai perkiraan. Tambahkan datasheetnya di Katalog.</p>
        </>}
        {!chosen && !manual && <p className="s2-note is-warn">Tipe belum dipilih.{guess && <> Hitungan sementara memakai {guess.manufacturer} {guess.model}, karena daya dan ukurannya sama. <button type="button" className="s2-link" onClick={() => onModule(guess.id)}>Pakai tipe ini</button></>}</p>}
        {!manual && <p className="s2-note">{num(seg.moduleWatts)} W, {num(seg.moduleWidth)} × {num(seg.moduleHeight)} mm</p>}
        {oldSize && <p className="s2-note is-warn">Modul di gambar masih ukuran lama. Tekan Isi ulang modul.</p>}
        {!oldSize && tooWide && <p className="s2-note is-warn">Modul digambar seolah atapnya datar. Dilihat dari atas, atap {num(seg.tilt)}° memuat lebih banyak baris. Tekan Isi ulang modul.</p>}
        {others > 0 && <button type="button" className="s2-link" onClick={() => onCopy("module")}>Pakai modul ini di semua segmen</button>}
      </Section>
      <Section title="Susunan">
        <div className="s2-toggle" role="group" aria-label="Orientasi modul">
          {(["portrait", "landscape"] as const).map((o) => <button type="button" key={o} aria-pressed={seg.orientation === o} onClick={() => onChange("orientation", o)}>{o === "portrait" ? "Tegak" : "Mendatar"}</button>)}
        </div>
        <div className="s2-form-2">
          <NumberField label="Kemiringan" unit="°" digits={1} min={0} max={90} value={seg.tilt} onCommit={(v) => onChange("tilt", v)} />
          <NumberField label="Azimut (0° utara)" unit="°" digits={1} min={0} max={360} value={seg.azimuth} onCommit={(v) => onChange("azimuth", v)} />
          <NumberField label="Celah modul" unit="mm" min={0} max={5000} value={seg.gap} onCommit={(v) => onChange("gap", v)} />
          <NumberField label="Jarak tepi" unit="mm" min={0} value={seg.setback} onCommit={(v) => onChange("setback", v)} />
        </div>
        <button type="button" className="s2-btn is-wide" onClick={onFill}><Grid3x3 size={14} aria-hidden="true" />{n ? "Isi ulang modul" : starter ? "Isi seluruh kanvas" : "Isi dengan modul"}</button>
        {(others > 0 || n > 0) && <div className="lf-links">
          {others > 0 && <button type="button" className="s2-link" onClick={onFillAll}>Isi semua segmen</button>}
          {others > 0 && <button type="button" className="s2-link" onClick={() => onCopy("rows")}>Pakai susunan ini di semua segmen</button>}
          {n > 0 && <button type="button" className="s2-link" onClick={onClear}>Kosongkan modul</button>}
        </div>}
      </Section>
      {!starter && <div className="lf-sum" role="group" aria-label="Segmen ini">
        <p><span>Segmen ini</span><b>{num(n)} modul · {num((n * seg.moduleWatts) / 1000, 1)} kWp · {num((n * seg.moduleWidth * seg.moduleHeight) / 1e6, 1)} m²</b></p>
        {omitted > 0 && <><Row label="Dimatikan, tidak dihitung" value={num(omitted)} /><button type="button" className="s2-link" onClick={onRestore}>Nyalakan lagi</button></>}
      </div>}
      {!starter && <EdgeSetbacks seg={seg} onChange={(edgeSetbacks) => onPatch({ edgeSetbacks })} />}
      {aisles}
      {extra}
      <Fold keep="lf-rows" title="Baris dan meja" warn={rowsAway || shortfall} state={rowState}>
        <div className="s2-form-2">
          {!ground && <NumberField label="Jalur servis" unit="m" digits={2} min={0.1} max={10} value={seg.service ? seg.service.mm / 1000 : NaN} onCommit={(v) => onPatch({ service: { mm: Math.round(v * 1000), dir: serviceDir(seg as any, north) } })} onClear={() => onPatch({ service: undefined })} />}
          <NumberField label="Putar baris" unit="°" digits={2} min={-90} max={90} value={seg.rotation ?? 0} onCommit={(v) => onPatch({ rotation: asLine(v) || undefined })} />
          <NumberField label="Batas daya" unit="kWp" digits={1} min={0.1} value={seg.maxKwp ?? NaN} onCommit={(v) => onPatch({ maxKwp: v })} onClear={() => onPatch({ maxKwp: undefined })} />
        </div>
        <p className="s2-note">Azimut 0° utara, 90° timur, 180° selatan.</p>
        {!ground && <p className="s2-note">Jalur servis: sisi atas atap yang dibiarkan tanpa modul.</p>}
        {!starter && <p className="s2-note">Untuk menyejajarkan dengan atap, klik kanan tepi segmen.</p>}
        <div className="s2-form-2">
          <NumberField label="Celah tiap" unit="modul" min={1} max={50} value={seg.groupCols ?? NaN} onCommit={(v) => onPatch({ groupCols: Math.round(v), colSpacing: seg.colSpacing ?? PATH_MM })} onClear={() => onPatch(NO_PATH)} />
          <NumberField label="Lebar celah" unit="m" digits={2} min={0.05} max={30} value={seg.colSpacing === undefined ? NaN : seg.colSpacing / 1000} onCommit={(v) => onPatch({ colSpacing: Math.round(v * 1000), groupCols: seg.groupCols ?? 2 })} onClear={() => onPatch(NO_PATH)} />
        </div>
        {seg.colSpacing === undefined ? <button type="button" className="s2-link" onClick={() => onPatch({ groupCols: 2, colSpacing: PATH_MM })}>Beri celah jalan tiap 2 modul</button>
          : <button type="button" className="s2-link" onClick={() => onPatch(NO_PATH)}>Rapatkan lagi, tanpa celah jalan</button>}
        <div className="s2-form-2">
          <NumberField label="Baris per meja" min={1} max={20} value={seg.tableRows ?? NaN} onCommit={(v) => onPatch({ tableRows: Math.round(v) })} onClear={() => onPatch({ tableRows: undefined })} />
          <NumberField label="Jarak antar meja" unit="m" digits={2} min={0} max={30} value={seg.rowSpacing === undefined ? NaN : seg.rowSpacing / 1000} onCommit={(v) => onPatch({ rowSpacing: Math.round(v * 1000) })} onClear={() => onPatch({ rowSpacing: undefined })} />
        </div>
        {!starter && <RowPitch seg={seg as any} lat={lat} onApply={(mm) => onPatch({ rowSpacing: mm })} />}
        <p className="s2-note">Kosongkan keduanya kalau modul rapat mengikuti atap.{(ground || seg.rowSpacing !== undefined) && sunGap !== null && ` Untuk ${num(rows)} baris per meja, jarak minimal ${num(Math.max(0, sunGap), 2)} m supaya tidak saling membayangi pukul 09.00 sampai 15.00.`}</p>
      </Fold>
      {!starter && <Fold keep="lf-shade" title="Bayangan per modul" warn={hidden.length > 0 || shaded} state={shadeState}>
        {!n ? <p className="s2-note">Isi modul dulu.</p> : !shade ? <p className="s2-note">{lat === null ? "Isi lokasi proyek dulu." : "Belum ada benda yang membayangi segmen ini."}</p> : shade.pending ? <p className="s2-note" role="status">Menghitung bayangan.</p> : shade.missing.length ? <p className="s2-note">Belum bisa dihitung. Tinggi yang kurang disebut di atas.</p> : <>
          <NumberField label="Batas sinar langsung yang hilang setahun" unit="%" digits={1} min={0} max={100} value={limit} onCommit={onLimit} />
          <Row label="Paling teduh" value={worst} />
          <Row label="Modul di atas batas" value={num(over)} />
          {!over && <button type="button" className="s2-btn is-wide" disabled>Matikan 0 modul</button>}
          <p className="s2-note">Modul di atas batas diwarnai jingga di denah. Dihitung untuk langit cerah, dari penghalang, parapet dan baris di depannya. Simulasi energi per jam memakai bayangan yang sama, kecuali rugi bayangan diisi sendiri di kondisi rugi.</p></>}
      </Fold>}
      {!starter && <Fold keep="lf-area" title="Area segmen" state={boxy ? `${num(m.w, 1)} × ${num(m.h, 1)} m` : `posisi ${num(m.x, 1)}; ${num(m.y, 1)} m`}>
        <div className="s2-form-2">
          {boxy && <>
          <NumberField label="Panjang" unit="m" digits={2} min={0} value={m.w} onCommit={(v) => onSize(m.x, m.y, v, m.h)} />
          <NumberField label="Lebar" unit="m" digits={2} min={0} value={m.h} onCommit={(v) => onSize(m.x, m.y, m.w, v)} /></>}
          <NumberField label="Posisi X" unit="m" digits={2} value={m.x} onCommit={(v) => onMove(v, m.y)} />
          <NumberField label="Posisi Y" unit="m" digits={2} value={m.y} onCommit={(v) => onMove(m.x, v)} />
        </div>
        {onFitMap && <button type="button" className="s2-link" onClick={onFitMap}>Samakan dengan area peta</button>}
      </Fold>}
    </div>
  );
}

function Group({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
  return <details className="s2-group" open><summary>{title}<i>{note}</i></summary>{children}</details>;
}

export interface LayoutFrameProps {
  session: LayoutSession | null;
  segments: SegmentLike[]; keepouts: KeepoutLike[];
  activeSegment: string | null; activeKeepout: { kind: string; id: string | number } | null;
  areaM2: number; coords: string | null;
  tool: Tool; pane: Pane;
  layers: Record<string, boolean>;
  zoom: number; canUndo: boolean; canRedo: boolean; hasImage: boolean; notice: string;
  canvas: ReactNode; side: ReactNode;
  /** Modules picked on the canvas. */
  picked: number; onDeletePicked: () => void; onUnpick: () => void; onOmitPicked: () => void;
  onTool: (t: Tool) => void; onPane: (p: Pane) => void;
  /** Segments picked together; a change in the inspector goes to all of them. */
  group: ReadonlySet<string>; onUngroup: () => void; onRemoveGroup: () => void; onCommand: () => void;
  onSegment: (id: string, add: boolean) => void; onKeepout: (k: KeepoutLike) => void; onAdd: () => void;
  onZoom: (next: number) => void; onFit: () => void; onUndo: () => void; onRedo: () => void;
  /** Nothing is drawn yet. */
  starter: boolean; onDraft: (file: File) => void; onCopy: () => void; canCopy: boolean;
  /** Menu on the canvas. */
  overlay: ReactNode;
  /** The open roof map: its details for the inspector and one line for the canvas. */ mapPanel: ReactNode; mapLine: ReactNode; showFields: boolean; onShowFields: (v: boolean) => void; map: MapKind | null; onPickMap: (kind: MapKind | null) => void; onLayer: (key: string) => void; onMap: () => void; onDxf: () => void; onDwg: () => void; onDxfBack: () => void; onCsv: () => void;
}

export const LAYERS: Array<[string, string]> = [["satellite", "Citra latar"], ["siteBoundary", "Batas area"], ["fieldSegments", "Segmen"], ["pvModules", "Modul"], ["walkway", "Jalur jalan"], ["keepouts", "Penghalang"], ["roofBuilding", "Bangunan"], ["equipment", "Inverter, kabel dan perlengkapan"]];

/** Tool rail, object list, canvas and inspector. The canvas and its editing rules belong to PVLayout. */
export function LayoutFrame(p: LayoutFrameProps) {
  const peers = usePeers(p.session);
  const by = (tag: string) => peers.filter((x) => x.sel === tag && x.at === "layout").map((x) => (
    <span key={x.cid} className="s2-by" style={{ background: peerColor(x) }} title={`${x.name} sedang di sini`}>{x.name.slice(0, 1).toUpperCase()}</span>
  ));
  const [over, setOver] = useState(false);
  const drawing = p.pane === "segment" || p.pane === "keepout";
  const pane = (label: string, icon: ReactNode, to: Pane, on = p.pane === to) => ({ label, icon, on, go: () => { p.onTool("select"); p.onPane(to); } });
  const tool = (label: string, key: string, icon: ReactNode, t: Tool) => ({ label, key, icon, on: p.tool === t, go: () => p.onTool(t) });
  const rail: RailGroup[] = [
    { name: "Pilih", tools: [{ label: "Pilih", key: "V", icon: <MousePointer2 size={18} />, on: p.tool === "select" && drawing, go: () => { if (!drawing) p.onPane("segment"); p.onTool("select"); } }, tool("Geser", "H", <Hand size={18} />, "pan")] },
    { name: "Area", tools: [tool("Area", "P", <Pentagon size={18} />, "polygon"), tool("Kotak", "R", <Square size={18} />, "rectangle")] },
    { name: "Penghalang", tools: [tool("Penghalang", "K", <Ban size={18} />, "keepout"), tool("Jalur jalan", "W", <Footprints size={18} />, "walkway")] },
    { name: "Gambar", tools: [pane("Gambar", <PencilRuler size={18} />, "draw")] },
    { name: "Ukur", tools: [tool("Ukur", "M", <Ruler size={18} />, "measure")] },
    { name: "Perlengkapan", tools: [pane("Perlengkapan", <ShieldCheck size={18} />, "kit"), pane("Kabel", <Cable size={18} />, "wiring")] },
    { name: "Latar", tools: [pane("Gambar acuan", <FileImage size={18} />, "image", p.pane === "image" || p.tool === "scale"), { label: "Peta", icon: <MapPin size={18} />, on: false, go: p.onMap }] },
  ];
  const walkways = p.keepouts.filter((k) => k.kind === "walkway"), obstacles = p.keepouts.filter((k) => k.kind === "obstacle");
  const keepoutRow = (k: KeepoutLike) => (
    <button type="button" key={`${k.kind}${k.id}`} className={`${p.activeKeepout?.kind === k.kind && p.activeKeepout.id === k.id ? "is-on" : ""} ${k.visible ? "" : "is-off"}`} onClick={() => p.onKeepout(k)}>
      <span>{localName(k.label || (k.kind === "walkway" ? "Jalur jalan" : "Penghalang"))}</span>{by(`${k.kind === "walkway" ? "walkways" : "obstacles"}/${k.id}`)}<i>{num(k.w / 1000, 1)} × {num(k.h / 1000, 1)} m</i>
    </button>
  );
  const toast = p.notice.replace(/^[^\p{L}\d]+/u, "");
  return (
    <section className="s2-cad" aria-label="Atap dan modul">
      <Rail groups={rail} />
      <aside className="s2-objects" aria-label="Objek">
        <header><h2>Objek</h2><button type="button" className="s2-icon" onClick={p.onAdd} aria-label="Gambar segmen"><Plus size={16} /></button></header>
        <Group title="Segmen" note={`${num(p.segments.reduce((n, s) => n + (s.visible ? s.panels.length : 0), 0))} modul`}>
          {p.segments.map((s) => (
            <button type="button" key={s.id} className={`${!p.activeKeepout && (p.activeSegment === s.id || p.group.has(s.id)) ? "is-on" : ""} ${s.visible ? "" : "is-off"}`} title={`${s.name}. Shift+klik untuk memilih beberapa.`} onClick={(e) => p.onSegment(s.id, e.shiftKey || e.ctrlKey || e.metaKey)}>
              <Grid3x3 size={14} aria-hidden="true" /><span>{shortName(s.name)}</span>{by(`segments/${s.id}`)}<i>{compass(s.azimuth)} {num(s.azimuth)}°</i><i className="is-count">{num(s.panels.length)}</i>
            </button>
          ))}
        </Group>
        <Group title="Jalur jalan" note={walkways.length ? String(walkways.length) : "belum ada"}>{walkways.map(keepoutRow)}</Group>
        <Group title="Penghalang" note={obstacles.length ? String(obstacles.length) : "belum ada"}>{obstacles.map(keepoutRow)}</Group>
        <Group title="Lokasi" note={p.coords ? "" : "koordinat belum diisi"}>
          <button type="button" onClick={p.onMap}><span>Luas kanvas</span><i>{num(p.areaM2)} m²</i></button>
          {p.coords && <button type="button" onClick={p.onMap}><span>Koordinat</span><i>{p.coords}</i></button>}
        </Group>
      </aside>
      <div className={`s2-canvas ${over ? "is-over" : ""}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) p.onDraft(f); }}>
        {p.canvas}
        {p.overlay}
        {toast && <p className="s2-toast" role="status" key={toast}>{toast}</p>}
        {p.picked > 0 && (
          <div className="s2-picked" role="status">
            <b>{num(p.picked)} modul dipilih</b>
            <button type="button" className="s2-btn" onClick={p.onOmitPicked} title="Tetap tergambar, tidak dihitung">Matikan</button>
            <button type="button" className="s2-btn" onClick={p.onDeletePicked}><Trash2 size={14} aria-hidden="true" />Hapus</button>
            <button type="button" className="s2-btn" onClick={p.onUnpick}>Batal</button>
          </div>
        )}
        {p.picked === 0 && p.group.size > 1 && (
          <div className="s2-picked" role="status">
            <b>{num(p.group.size)} segmen dipilih, perubahan di kanan berlaku untuk semuanya</b>
            <button type="button" className="s2-btn" onClick={p.onRemoveGroup}><Trash2 size={14} aria-hidden="true" />Hapus</button>
            <button type="button" className="s2-btn" onClick={p.onUngroup}>Batal</button>
          </div>
        )}
        <div className="s2-float">
          {p.mapLine}
          <div><button type="button" className="s2-menu-btn" onClick={p.onCommand} title="Ketik perintah seperti di CAD (Ctrl+K)"><Terminal size={14} aria-hidden="true" />Perintah</button></div>
          <div><button type="button" onClick={() => p.onZoom(p.zoom / 1.2)} aria-label="Perkecil"><Minus size={14} /></button><button type="button" onClick={p.onFit} title="Pas ke layar (F)">{Math.round(p.zoom * 100)}%</button><button type="button" onClick={() => p.onZoom(p.zoom * 1.2)} aria-label="Perbesar"><Plus size={14} /></button></div>
          <div><button type="button" onClick={p.onUndo} disabled={!p.canUndo} aria-label="Urungkan (Ctrl+Z)"><Undo2 size={14} /></button><button type="button" onClick={p.onRedo} disabled={!p.canRedo} aria-label="Ulangi (Ctrl+Y)"><Redo2 size={14} /></button></div>
          <div className={p.map ? "s2-map-pick is-on" : "s2-map-pick"}><Menu label="Peta atap" align="right" button={<><MapIcon size={14} aria-hidden="true" />{MAPS.find(([k]) => k === p.map)?.[1] ?? "Peta"}</>}>{MAPS.map(([k, label]) => <button key={k} type="button" aria-pressed={p.map === k} onClick={() => p.onPickMap(p.map === k ? null : k)}>{label}</button>)}</Menu></div>
          <div><Menu label="Tampilan" button={<><Layers size={14} aria-hidden="true" />Tampilan</>}>{LAYERS.map(([k, label]) => <label key={k}><input type="checkbox" checked={!!p.layers[k]} onChange={() => p.onLayer(k)} />{label}</label>)}</Menu></div>
          <div><Menu label="Ekspor" button={<><Copy size={14} aria-hidden="true" />Ekspor</>}><button type="button" onClick={p.onDxf}>Gambar CAD (DXF)</button><button type="button" onClick={p.onDwg}>Gambar CAD (DWG)</button><DwgVersion /><button type="button" onClick={p.onDxfBack}>Masukkan DXF yang sudah diedit</button><button type="button" onClick={p.onCsv}>Daftar modul (CSV)</button></Menu></div>
        </div>
      </div>
      <aside className="s2-side" aria-label="Pengaturan objek">
        {p.mapPanel && <>
          <div className="s2-toggle" role="group" aria-label="Isi panel kanan"><button type="button" aria-pressed={!p.showFields} onClick={() => p.onShowFields(false)}>Peta</button><button type="button" aria-pressed={p.showFields} onClick={() => p.onShowFields(true)}>Isian objek</button></div>
          {/* Hidden, not removed: a search already made stays. */}
          <div hidden={p.showFields}>{p.mapPanel}</div>
        </>}
        <div className="s2-swap" key={p.pane} hidden={!!p.mapPanel && !p.showFields}>{p.side}</div>
      </aside>
    </section>
  );
}
