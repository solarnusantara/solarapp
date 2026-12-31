import { openMap } from "./roof/mapState";
import { useMemo, useState } from "react";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { PAPER_CSS } from "./DrawingsScreen";
import { fitScale } from "./drawings";
import { FOUNDATIONS, groundParts, groundTables, groundTakeoff, noShadeGapM, postPoints, runsOf, sectionOf, takeoffOf } from "./ground";
import StructureExtras from "./roof/StructureExtras";
import { tableWarnings } from "./roof/tables";
import { heightConflict, setHeight } from "./roof/building";
import MountingRulesPanel from "./roof/MountingRulesPanel";
import { longestSpan, mountingInputs, pointOn, railLayout, toPlan, type Box, type MountingInputs } from "./mounting";
import { GENERIC } from "./basis";
import { dropStale } from "./mountingCatalog";
import { mountingRows, partsTables, type MountingLine } from "./mountingRows";
import { loadVerdict } from "./loadVerdict";
import SectionDrawing, { sectionSize } from "./SectionDrawing";
import type { ModuleId } from "./steps";
import { around, outline } from "../pv/turned";
import { onRoof } from "../pv/slope";
import { Card, Empty, Screen, Section, Status, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const NO_POSTS: Array<{ x: number; y: number }> = [];

/** Plan of one segment, from the same rails as the quantities. A single path per kind keeps a large segment cheap to draw. */
function Plan({ panels, real, inputs, ground, name, posts, rail }: { panels: Box[]; real: Box[]; inputs: MountingInputs; ground: boolean; name: string; posts: Array<{ x: number; y: number }>; rail: string }) {
  const { modules, rails, clamps, supports, box, unit } = useMemo(() => {
    let modules = "", rails = "", clamps = "", supports = "";
    const b = around(panels), x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
    for (const p of panels) modules += outline(p);
    for (const r of railLayout(runsOf(ground, real), inputs).rails) {
      const at = (v: number) => { const q = toPlan(r.roof, pointOn(r, v), r.rot ?? 0); return `${q.x} ${q.y}`; };
      rails += `M${at(r.s0)}L${at(r.s1)}`;
      for (const v of r.mids) clamps += `M${at(v - 80)}L${at(v + 80)}`;
      for (const v of r.ends) clamps += `M${at(v)}h0`;
      if (!ground) for (const v of r.supports ?? []) supports += `M${at(v)}h0`;
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.03;
    return { modules, rails, clamps, supports, box: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], unit: Math.max(x1 - x0, y1 - y0) / 400 };
  }, [panels, real, inputs, ground]);
  return (
    <figure className="s2-mount-plan">
      <svg viewBox={box.join(" ")} role="img" aria-label={`${name}, tampak atas dengan ${rail.toLowerCase()}, clamp dan dudukan`}>
        <path d={modules} fill="#1f3a6b" stroke="#6f9be8" strokeWidth={unit * 0.6} />
        <path d={rails} stroke="var(--bar)" strokeWidth={unit * 1.3} />
        <path d={clamps} stroke="#fff" strokeWidth={unit * 3} strokeLinecap="round" />
        <path d={supports + posts.map((p) => `M${p.x} ${p.y}h0`).join("")} stroke="var(--warn)" strokeWidth={unit * (posts.length ? 6 : 3.5)} strokeLinecap="round" />
      </svg>
      <figcaption><span><i style={{ background: "var(--bar)" }} />{rail}, 2 per baris</span><span><i style={{ background: "#fff" }} />Clamp</span>{(posts.length > 0 || supports !== "") && <span><i style={{ background: "var(--warn)" }} />{posts.length ? "Tiang" : "Dudukan"}</span>}</figcaption>
    </figure>
  );
}

const cols = (head: string) => [
  { head: "Item", cell: (r: MountingLine) => r.item, width: "27%" },
  { head: "Jumlah", cell: (r: MountingLine) => <><b>{r.value ?? "-"}</b> <i className="s2-unit">{r.unit}</i></>, right: true, width: "20%" },
  { head, cell: (r: MountingLine) => <>{r.from}{r.basis && <small className="s2-origin">{r.basis.formula}.</small>}</> },
  { head: "Status", cell: (r: MountingLine) => <>{(r.value === null ? <CheckMark v="need" /> : !r.basis || r.basis.source ? <Status tone="muted">Terhitung</Status> : null)}{r.basis && (r.basis.source ? <small className="s2-origin">Data: {r.basis.source}</small> : <small className="s2-origin is-generic">{GENERIC}{r.basis.note ? `. ${r.basis.note}` : ""}</small>)}</>, width: "24%" },
];

export default function MountingScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design, layout, session } = data, ground = design.ground;
  const inputs = useMemo(() => mountingInputs(layout), [layout]);
  const parts = useMemo(() => (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length)
    .map((s) => { const panels = s.panels.map((p) => ({ ...p, seg: s.id })) as Box[]; return { id: s.id, name: s.name, panels, real: onRoof(panels, s), runs: runsOf(ground, panels) }; }), [layout?.segments, ground]);
  const whole = useMemo(() => runsOf(ground, design.panels), [ground, design.panels]);
  const [pick, setPick] = useState<string | null>(null);
  if (!design.modules) return (
    <Screen label="Struktur dan mounting"><Title>Struktur dan mounting</Title>
      <Empty title="Belum ada modul" body="Rel dan clamp dihitung dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />
    </Screen>
  );
  const shown = parts.find((p) => p.id === pick) ?? parts[0] ?? { id: "all", name: "Semua modul", panels: design.panels as Box[], real: design.roofPanels as Box[], runs: whole };
  const t = takeoffOf(ground, design.roofPanels, inputs), { quantities } = mountingRows(design, layout), verdict = loadVerdict(design, layout);
  const part = ground ? groundParts(layout, design).find((p) => p.id === shown.id) ?? null : null;
  const g = ground ? groundTakeoff(partsTables(layout, design), inputs) : null, section = part && sectionOf(part, inputs);
  const sun = part && design.coords ? noShadeGapM(design.coords.lat, part.azimuth, part.riseM) : null;
  const set = (p: Partial<MountingInputs>) => void session?.patch((doc) => ({ ...doc, settings: dropStale({ ...doc.settings, mounting: { ...doc.settings?.mounting, ...p } }) as any }));

  const side = (
    <>
      {ground && <Section title="Tiang dan fondasi">
        <NumberField label="Jarak antar tiang" unit="m" digits={2} min={0.5} max={12} value={inputs.postSpanM ?? NaN} onCommit={(v) => set({ postSpanM: v })} onClear={() => set({ postSpanM: null })} />
        <div className="s2-field">Tiang per rangka
          <div className="s2-toggle" role="group" aria-label="Tiang per rangka">{([1, 2] as const).map((n) => <button type="button" key={n} aria-pressed={inputs.legs === n} onClick={() => set({ legs: n })}>{n === 1 ? "1 tiang" : "2 tiang"}</button>)}</div>
        </div>
        <NumberField label="Jarak bebas tepi bawah ke tanah" unit="m" digits={2} min={0.1} max={6} value={inputs.clearanceM ?? NaN} onCommit={(v) => set({ clearanceM: v })} onClear={() => set({ clearanceM: null })} />
        <label className="s2-field">Fondasi
          <select className="s2-select" value={inputs.foundation ?? ""} onChange={(e) => set({ foundation: (e.target.value || null) as MountingInputs["foundation"] })}>
            <option value="">Belum dipilih</option>{Object.entries(FOUNDATIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <p className="s2-note">Isi dari ahli struktur dan uji tanah.</p>
      </Section>}
      <Section title={ground ? "Gording" : "Rel dan dudukan"}>
        <NumberField label={ground ? "Panjang batang gording" : "Panjang batang rel"} unit="m" digits={2} min={1} max={12} value={inputs.railStockM} onCommit={(v) => set({ railStockM: v })} />
        <NumberField label="Cadangan potongan" unit="%" digits={1} min={0} max={50} value={inputs.wastePct} onCommit={(v) => set({ wastePct: v })} />
        {!ground && <NumberField label="Jarak dudukan" unit="m" digits={2} min={0.2} max={5} value={inputs.supportSpacingM ?? NaN} onCommit={(v) => set({ supportSpacingM: v })} onClear={() => set({ supportSpacingM: null })} />}
        <NumberField label="Jarak rel dari ujung modul" unit="mm" min={1} max={2000} value={inputs.railOffsetMm ?? NaN} onCommit={(v) => set({ railOffsetMm: v })} onClear={() => set({ railOffsetMm: null })} />
        <p className="s2-note">Kosong: seperempat sisi modul.</p>
        {!ground && <label className="s2-check"><input type="checkbox" className="s2-check" checked={!!inputs.stagger} onChange={(e) => set({ stagger: e.target.checked })} />Dudukan dua rel dibuat selang-seling</label>}
        <NumberField label={ground ? "Berat gording" : "Berat rel"} unit="kg/m" digits={2} min={0.1} max={20} value={inputs.railKgPerM ?? NaN} onCommit={(v) => set({ railKgPerM: v })} onClear={() => set({ railKgPerM: null })} />
      </Section>
      <MountingRulesPanel data={data} />
      <Section title="Angin" end={!ground && <button type="button" className="s2-link" onClick={() => { openMap("strength"); go("layout"); }}>Lihat di peta</button>}>
        <NumberField label="Kecepatan angin dasar" unit="m/s" digits={1} min={10} max={100} value={inputs.windMs ?? NaN} onCommit={(v) => set({ windMs: v })} onClear={() => set({ windMs: null })} />
        <p className="s2-note">Dari peta angin SNI 1727:2020.</p>
        <NumberField label={ground ? "Tinggi tepi atas meja" : "Tinggi atap"} unit="m" digits={1} min={1} max={150} value={inputs.heightM ?? NaN} onCommit={(v) => (ground ? set({ heightM: v }) : void session?.patch((doc) => setHeight(doc, v)))} onClear={() => (ground ? set({ heightM: null }) : void session?.patch((doc) => setHeight(doc, undefined)))} />
        {heightConflict(layout) && <p className="s2-note is-warn" role="alert">{heightConflict(layout)}</p>}
        <label className="s2-field">Kategori eksposur
          <select className="s2-select" value={inputs.exposure ?? ""} onChange={(e) => set({ exposure: (e.target.value || null) as MountingInputs["exposure"] })}>
            <option value="">Belum dipilih</option><option value="B">B, perkotaan atau hutan</option><option value="C">C, terbuka</option><option value="D">D, tepi air</option>
          </select>
        </label>
      </Section>
      <StructureExtras data={data} />
      <p className="s2-note">{ground ? "Letak tiang sepanjang kemiringan hanya skema. Profil rangka dan ukuran fondasi belum dihitung." : "Hisap angin belum dikurangi beban mati. Balok dan lendutan butuh data rangka atap dari survey."}</p>
    </>
  );
  return (
    <Screen label="Struktur dan mounting" side={side}>
      <Title sub={`Dihitung dari ${num(design.modules)} modul di ${num(parts.length || 1)} segmen`}>Struktur dan mounting</Title>
      <div className="s2-cards">
        <Card label={ground ? "Gording" : "Rel"} value={num(t.railM)} unit="m" note={`${num(t.bars)} batang ${num(inputs.railStockM, 2)} m`} />
        <Card label="Clamp" value={num(t.midClamps + t.endClamps)} unit="pcs" note={`${num(t.midClamps)} mid, ${num(t.endClamps)} end`} />
{g ? <><Card label="Meja" value={num(g.tables)} unit="meja" note={`Paling banyak ${num(g.mostRows)} baris modul`} /><Card label="Tiang" value={g.posts === null ? "-" : num(g.posts)} unit="pcs" note={g.posts === null ? "Isi jarak dan jumlah tiang" : `${num(g.frames)} rangka`} /></>
          : <Card label="Dudukan atap" value={t.supports === null ? "-" : num(t.supports)} unit="pcs" note={t.supports === null ? "Isi jarak dudukan" : `Terpanjang tergambar ${num(longestSpan(t) / 1000, 2)} m${t.issues.some((x) => x.code === "spacing") ? ", melebihi yang diminta" : ""}`} />}
      </div>
      {tableWarnings(layout, design).map((w) => <p key={w} className="s2-note is-warn">{w} <button type="button" className="s2-link" onClick={() => go("layout")}>Buka Layout</button></p>)}
      <Section title="Tampak atas" end={parts.length > 1 && <select className="s2-select" aria-label="Segmen" value={shown.id} onChange={(e) => setPick(e.target.value)}>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}>
        <Plan panels={shown.panels} real={shown.real} inputs={inputs} ground={ground} name={shown.name} rail={ground ? "Gording" : "Rel"} posts={ground ? postPoints(groundTables(shown.runs), inputs) : NO_POSTS} />
        {g && g.mostRows > 4 && <p className="s2-note is-warn">Ada meja dengan {num(g.mostRows)} baris modul. Atur baris per meja dan jarak antar meja di Layout. <button type="button" className="s2-link" onClick={() => go("layout")}>Buka Layout</button></p>}
      </Section>
      {(t.issues.length > 0 || !!inputs.reachMm) && <Section title="Perlu dicek">
        {t.issues.map((x) => <p key={x.code} className={`s2-note ${x.level === "fail" ? "is-error" : "is-warn"}`}>{x.text}
          {x.fix && <> <button type="button" className="s2-link" title="Dudukan lalu jatuh tepat di ujung rel: cocokkan dengan jarak ujung di manual rel. Bisa diurungkan dengan mengosongkan isian ini." onClick={() => set({ reachMm: x.fix!.reachMm })}>Panjangkan {num(x.fix.rails)} ujung rel paling banyak {num(x.fix.reachMm)} mm sampai ke gording</button></>}</p>)}
        {!!inputs.reachMm && <p className="s2-note">Ujung rel boleh dipanjangkan sampai {num(inputs.reachMm)} mm untuk mencapai gording. <button type="button" className="s2-link" onClick={() => set({ reachMm: null })}>Batalkan</button></p>}
      </Section>}
      {part && <Section title="Tampak samping">
        {section ? <div className="s2-paper"><style>{PAPER_CSS}</style><svg className="dw" viewBox="0 0 250 100" role="img" aria-label={`Potongan meja ${shown.name}`}><rect width={250} height={100} style={{ fill: "#fff" }} /><SectionDrawing section={section} scale={fitScale(sectionSize(section), { w: 240, h: 92 })} area={{ x: 5, y: 4, w: 240, h: 92 }} /></svg></div>
          : <p className="s2-note">Isi jarak bebas ke tanah untuk melihat potongan meja.</p>}
        {sun !== null && <p className={`s2-note ${part.gapM !== null && part.gapM < sun - 0.005 ? "is-warn" : ""}`}>Supaya baris belakang tidak teduh pukul 09.00 sampai 15.00 pada 21 Juni dan 21 Desember, jarak bebas antar meja minimal {num(sun, 2)} m. {part.gapM === null ? "Baru ada satu baris meja." : `Di gambar sekarang ${num(part.gapM, 2)} m.`}</p>}
      </Section>}
      <Section title="Kuantitas mounting"><Table label="Kuantitas mounting" cols={cols("Dihitung dari")} rows={quantities} rowKey={(r) => r.item} empty="" /></Section>
      <Section title="Beban"><p className={`ld-line is-${verdict.tone}`}>{verdict.text} <button type="button" className="s2-link" onClick={() => go("structure")}>Lihat angka beban di Beban struktur</button></p></Section>
    </Screen>
  );
}
