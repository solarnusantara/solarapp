import { useMemo, useState } from "react";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { mountingInputs, railRuns, takeoff, velocityPressure, type MountingInputs, type Run } from "./mounting";
import { surveyOf } from "./survey";
import type { ModuleId } from "./steps";
import { Card, Empty, Screen, Section, Status, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const G = 9.80665;

/** Plan of one segment. A single path per kind keeps a large segment cheap to draw. */
function Plan({ runs, name }: { runs: Run[]; name: string }) {
  const { modules, rails, clamps, box, unit } = useMemo(() => {
    let modules = "", rails = "", clamps = "", x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of runs) {
      for (const p of r.panels) {
        modules += `M${p.x} ${p.y}h${p.w}v${p.h}h${-p.w}z`;
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.w); y1 = Math.max(y1, p.y + p.h);
      }
      for (const f of [0.25, 0.75]) {
        const c = r.at + r.depth * f, over = 150;
        rails += r.along === "x" ? `M${r.from - over} ${c}H${r.to + over}` : `M${c} ${r.from - over}V${r.to + over}`;
        for (const p of r.panels.slice(1)) clamps += r.along === "x" ? `M${p.x - 90} ${c}h160` : `M${c} ${p.y - 90}v160`;
      }
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.03;
    return { modules, rails, clamps, box: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], unit: Math.max(x1 - x0, y1 - y0) / 400 };
  }, [runs]);
  return (
    <figure className="s2-mount-plan">
      <svg viewBox={box.join(" ")} role="img" aria-label={`${name}, tampak atas dengan rel dan mid clamp`}>
        <path d={modules} fill="#1f3a6b" stroke="#6f9be8" strokeWidth={unit * 0.6} />
        <path d={rails} stroke="var(--green)" strokeWidth={unit * 1.3} />
        <path d={clamps} stroke="#fff" strokeWidth={unit * 3} />
      </svg>
      <figcaption><span><i style={{ background: "var(--green)" }} />Rel, 2 per baris</span><span><i style={{ background: "#fff" }} />Mid clamp</span></figcaption>
    </figure>
  );
}

interface Line { item: string; value: string | null; unit: string; from: string }
const cols = (head: string) => [
  { head: "Item", cell: (r: Line) => r.item, width: "27%" },
  { head: "Jumlah", cell: (r: Line) => <><b>{r.value ?? "-"}</b> <i className="s2-unit">{r.unit}</i></>, right: true, width: "20%" },
  { head, cell: (r: Line) => r.from },
  { head: "Status", cell: (r: Line) => (r.value === null ? <CheckMark v="need" /> : <Status tone="muted">Terhitung</Status>), width: "17%" },
];

export default function MountingScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design, layout, session } = data;
  const inputs = useMemo(() => mountingInputs(layout), [layout]);
  const parts = useMemo(() => (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length)
    .map((s) => ({ id: s.id, name: s.name, runs: railRuns(s.panels as any) })), [layout?.segments]);
  const runs = useMemo(() => (parts.length ? parts.flatMap((p) => p.runs) : railRuns(design.panels)), [parts, design.panels]);
  const [pick, setPick] = useState<string | null>(null);
  if (!design.modules) return (
    <Screen label="Struktur dan mounting"><Title>Struktur dan mounting</Title>
      <Empty title="Belum ada modul" body="Rel dan clamp dihitung dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />
    </Screen>
  );
  const shown = parts.find((p) => p.id === pick) ?? parts[0] ?? { id: "all", name: "Semua modul", runs };
  const t = takeoff(runs, inputs), wind = velocityPressure(inputs);
  const area = (design.panels.reduce((n, p) => n + p.w * p.h, 0)) / 1e6;
  // One weight is only true when every module drawn is the same type.
  const sameType = (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length)
    .every((s: any) => s.moduleWatts === design.moduleWatts && s.moduleWidth === design.moduleWidthMm && s.moduleHeight === design.moduleHeightMm);
  const kg = sameType ? design.module?.weightKg ?? null : null;
  const set = (p: Partial<MountingInputs>) => void session?.patch((doc) => ({ ...doc, settings: { ...doc.settings, mounting: { ...doc.settings?.mounting, ...p } } }));

  const quantities: Line[] = [
    { item: "Jalur rel", value: num(t.rails), unit: "jalur", from: `${num(t.runs)} baris modul × 2` },
    { item: "Panjang rel", value: num(t.railM), unit: "m", from: "Panjang tiap baris × 2" },
    { item: `Batang rel ${num(inputs.railStockM, 2)} m`, value: num(t.bars), unit: "batang", from: `Ditambah ${num(inputs.wastePct, 1)}% potongan` },
    { item: "Sambungan rel", value: num(t.splices), unit: "pcs", from: "Batang per jalur dikurangi 1" },
    { item: "Mid clamp", value: num(t.midClamps), unit: "pcs", from: "Celah antar modul × 2 rel" },
    { item: "End clamp", value: num(t.endClamps), unit: "pcs", from: "2 ujung tiap jalur rel" },
    { item: "Dudukan atap", value: t.supports === null ? null : num(t.supports), unit: "pcs", from: t.supports === null ? "Isi jarak dudukan" : `Tiap ${num(inputs.supportSpacingM, 2)} m dan di kedua ujung` },
  ];
  const capacity = surveyOf(data.layout).capacityKnM2;
  const loads: Line[] = [
    { item: "Berat modul", value: kg === null ? null : num(kg * design.modules), unit: "kg", from: kg === null ? (sameType ? "Berat tidak ada di datasheet" : "Lebih dari satu tipe modul") : `${num(design.modules)} × ${num(kg, 1)} kg, datasheet` },
    { item: "Beban mati modul", value: kg === null ? null : num((kg * design.modules * G) / 1000 / area, 3), unit: "kN/m²", from: "Berat dibagi luas modul" },
    { item: "Beban mati rel", value: inputs.railKgPerM ? num((inputs.railKgPerM * t.railM * G) / 1000 / area, 3) : null, unit: "kN/m²", from: inputs.railKgPerM ? `${num(inputs.railKgPerM, 2)} kg/m, tanpa clamp` : "Isi berat rel" },
    { item: "Tekanan kecepatan angin", value: wind ? num(wind.q, 3) : null, unit: "kN/m²", from: wind ? `SNI 1727:2020, Kz ${num(wind.kz, 2)}, Kd 0,85` : "Isi angin, tinggi, dan eksposur" },
    { item: "Hisap angin di atap", value: null, unit: "kN/m²", from: "Butuh koefisien zona atap dari ahli struktur" },
    { item: "Kapasitas atap", value: capacity ? num(capacity, 2) : null, unit: "kN/m²", from: capacity ? "Survey" : "Isi di Survey, dari ahli struktur" },
  ];
  const side = (
    <>
      <Section title="Rel dan dudukan">
        <NumberField label="Panjang batang rel" unit="m" digits={2} min={1} max={12} value={inputs.railStockM} onCommit={(v) => set({ railStockM: v })} />
        <NumberField label="Cadangan potongan" unit="%" digits={1} min={0} max={50} value={inputs.wastePct} onCommit={(v) => set({ wastePct: v })} />
        <NumberField label="Jarak dudukan" unit="m" digits={2} min={0.2} max={5} value={inputs.supportSpacingM ?? NaN} onCommit={(v) => set({ supportSpacingM: v })} onClear={() => set({ supportSpacingM: null })} />
        <NumberField label="Berat rel" unit="kg/m" digits={2} min={0.1} max={20} value={inputs.railKgPerM ?? NaN} onCommit={(v) => set({ railKgPerM: v })} onClear={() => set({ railKgPerM: null })} />
      </Section>
      <Section title="Angin">
        <NumberField label="Kecepatan angin dasar" unit="m/s" digits={1} min={10} max={100} value={inputs.windMs ?? NaN} onCommit={(v) => set({ windMs: v })} onClear={() => set({ windMs: null })} />
        <p className="s2-note">Dari peta angin SNI 1727:2020.</p>
        <NumberField label="Tinggi atap" unit="m" digits={1} min={1} max={150} value={inputs.heightM ?? NaN} onCommit={(v) => set({ heightM: v })} onClear={() => set({ heightM: null })} />
        <label className="s2-field">Kategori eksposur
          <select className="s2-select" value={inputs.exposure ?? ""} onChange={(e) => set({ exposure: (e.target.value || null) as MountingInputs["exposure"] })}>
            <option value="">Belum dipilih</option><option value="B">B, perkotaan atau hutan</option><option value="C">C, terbuka</option><option value="D">D, tepi air</option>
          </select>
        </label>
      </Section>
      <p className="s2-note">Hisap angin belum dikurangi beban mati. Balok dan lendutan butuh data rangka atap dari survey.</p>
    </>
  );
  return (
    <Screen label="Struktur dan mounting" side={side}>
      <Title sub={`Dihitung dari ${num(design.modules)} modul di ${num(parts.length || 1)} segmen`}>Struktur dan mounting</Title>
      <div className="s2-cards">
        <Card label="Rel" value={num(t.railM)} unit="m" note={`${num(t.bars)} batang ${num(inputs.railStockM, 2)} m`} />
        <Card label="Clamp" value={num(t.midClamps + t.endClamps)} unit="pcs" note={`${num(t.midClamps)} mid, ${num(t.endClamps)} end`} />
        <Card label="Dudukan atap" value={t.supports === null ? "-" : num(t.supports)} unit="pcs" note={t.supports === null ? "Isi jarak dudukan" : `Tiap ${num(inputs.supportSpacingM, 2)} m`} />
      </div>
      <Section title="Tampak atas" end={parts.length > 1 && <select className="s2-select" aria-label="Segmen" value={shown.id} onChange={(e) => setPick(e.target.value)}>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}>
        <Plan runs={shown.runs} name={shown.name} />
      </Section>
      <Section title="Kuantitas mounting"><Table label="Kuantitas mounting" cols={cols("Dihitung dari")} rows={quantities} rowKey={(r) => r.item} empty="" /></Section>
      <Section title="Beban"><Table label="Beban" cols={cols("Sumber")} rows={loads} rowKey={(r) => r.item} empty="" /></Section>
    </Screen>
  );
}
