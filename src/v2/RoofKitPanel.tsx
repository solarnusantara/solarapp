// The right-hand panel for safety line, washing pipe, cable tray, skylights and inverter frame.
import { Grid2x2, Plus, Sparkles, Trash2 } from "lucide-react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { ASSUMED, LINE_KINDS, aisleTaps, lengthM, pointsAlong, roofKitOf, roofLinesOf, skylightsOf, supportFor, tapsOf, type LineKind, type RoofKit } from "./roofKit";
import { Row, Section } from "./ui";

export default function RoofKitPanel({ layout, ground, canPropose, onDraw, onSkylight, onPropose, onAccept, onRemove, onKit }: {
  layout: any; ground: boolean; canPropose: boolean;
  onDraw: (kind: LineKind) => void; onSkylight: () => void; onPropose: () => void; onAccept: () => void; onRemove: (id: string) => void; onKit: (p: Partial<RoofKit>) => void;
}) {
  const lines = roofLinesOf(layout), k = roofKitOf(layout), sky = skylightsOf(layout), proposed = lines.some((l) => l.proposed);
  const field = (key: "anchorM" | "tapM" | "trayMm" | "trayDropM" | "fenceM" | "tanks" | "pumps", label: string, unit: string, min: number, max: number, digits = 2) =>
    <NumberField label={label} unit={unit} digits={digits} min={min} max={max} value={k[key] ?? NaN} onCommit={(v) => onKit({ [key]: v })} onClear={() => onKit({ [key]: null })} />;
  const group = (kind: LineKind, fields: React.ReactNode, count?: React.ReactNode) => {
    const own = lines.filter((l) => l.kind === kind), { label, color } = LINE_KINDS[kind];
    return (
      <Section title={label} end={<button type="button" className="s2-btn" onClick={() => onDraw(kind)}><Plus size={14} aria-hidden="true" />Gambar</button>}>
        {!own.length && <p className="s2-note">Belum digambar.</p>}
        {own.map((l, i) => (
          <div className="s2-kit-line" key={l.id}><i style={{ background: color }} aria-hidden="true" /><span>{label} {i + 1}{l.proposed && <small>usulan</small>}</span><b>{num(lengthM(l), 1)} m</b>
            <button type="button" className="s2-icon" aria-label={`Hapus ${label.toLowerCase()} ${i + 1}`} onClick={() => onRemove(l.id)}><Trash2 size={14} /></button></div>
        ))}
        {own.length > 0 && <>{fields}{count}</>}
      </Section>
    );
  };
  const sum = (kind: LineKind, f: (l: (typeof lines)[number]) => number) => lines.filter((l) => l.kind === kind).reduce((n, l) => n + f(l), 0);
  const assumed = (text: string) => <p className="s2-note is-warn">Asumsi: {text}. Isi angka dari ahli atau pemasok kalau sudah ada.</p>;
  const aisles = sum("pipe", (l) => aisleTaps(l, layout) ?? 0);
  return (
    <>
      <Section title={ground ? "Perlengkapan lapangan" : "Perlengkapan atap"}>
        <button type="button" className="s2-btn is-wide" disabled={!canPropose} onClick={onPropose}><Sparkles size={14} aria-hidden="true" />Usulkan jalur otomatis</button>
        {proposed ? <><p className="s2-note is-warn">Garis putus-putus adalah usulan. Cocokkan dengan atap sebelum dipakai.</p><button type="button" className="s2-link" onClick={onAccept}>Usulan sudah dicek</button></>
          : <p className="s2-note">Tray kabel, pipa air dan tali pengaman diletakkan di sisi atas tiap bidang modul. Kalau tempatnya kurang dari 1 m, modul di sana dikurangi.</p>}
      </Section>
      {!ground && <Section title="Skylight" end={<button type="button" className="s2-btn" onClick={onSkylight}><Grid2x2 size={14} aria-hidden="true" />Gambar</button>}>
        {sky.length ? <><Row label="Skylight" value={num(sky.length)} /><Row label="Jaring baja pengaman" value={`${num(sky.reduce((n, o) => n + (o.w * o.h) / 1e6, 0), 1)} m²`} /></>
          : <p className="s2-note">Modul menghindari skylight, dan jaring bajanya masuk BoQ.</p>}
      </Section>}
      {group("safety", field("anchorM", "Jarak antar angkur", "m", 0.5, 30), <><Row label="Angkur" value={`${num(sum("safety", (l) => pointsAlong(l, k.anchorM ?? ASSUMED.anchorM)))} pcs`} />{!k.anchorM && assumed(`satu angkur tiap ${ASSUMED.anchorM} m`)}</>)}
      {group("pipe", <>{field("tapM", "Jarak antar keran", "m", 1, 100)}<div className="s2-form-2">{field("tanks", "Tangki air", "unit", 0, 50, 0)}{field("pumps", "Pompa", "unit", 0, 50, 0)}</div></>,
        <><Row label="Keran" value={`${num(tapsOf(lines.filter((l) => l.kind === "pipe"), layout))} pcs`} />{!k.tapM && (aisles > 0 ? <p className="s2-note">Satu keran per lorong antar modul. Isi jarak kalau aturannya lain.</p> : assumed(`satu keran tiap ${ASSUMED.tapM} m`))}</>)}
      {group("tray", <div className="s2-form-2">{field("trayMm", "Lebar tray", "mm", 50, 1000, 0)}{field("trayDropM", "Turun di dinding", "m", 0, 200, 1)}</div>, <Row label="Panjang" value={`${num(sum("tray", lengthM) + (k.trayDropM ?? 0), 1)} m`} />)}
      {group("fence", null, <><Row label="Panjang" value={`${num(sum("fence", lengthM), 1)} m`} /><p className="s2-note">Gambar mengelilingi inverter atau panel. Panjangnya dari gambar.</p></>)}
      {!ground && group("gutter", <p className="s2-note">Modul tidak dipasang di atasnya, dan jalur antar blok digeser ke sini kalau muat.</p>)}
      <Section title="Inverter">
        <div className="s2-field">Dudukan inverter
          <div className="s2-toggle" role="group" aria-label="Dudukan inverter">{([["frame", "Rangka baja"], ["wall", "Dinding"]] as const).map(([v, l]) => <button type="button" key={v} aria-pressed={k.inverterMount === v} onClick={() => onKit({ inverterMount: k.inverterMount === v ? null : v })}>{l}</button>)}</div>
        </div>
        {!lines.some((l) => l.kind === "fence") && field("fenceM", "Panjang pagar", "m", 0, 500, 1)}
      </Section>
      {!ground && <Section title="Dudukan rel"><Row label="Jenis" value={supportFor(layout).name} /><p className="s2-note">{supportFor(layout).spec}. Jaraknya diisi di Struktur dan mounting.</p></Section>}
    </>
  );
}
