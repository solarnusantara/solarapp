import { useEffect, useMemo, useState } from "react";
import { getHourly, getSku, searchComponents } from "../engine/client";
import { DEFAULTS, DEFAULT_SOURCE, GOALS, batteryOf, capexOf, dateOfDay, dayOf, dayOfYear, toLocalClock, dcRefused, designedBattery, hasWbp, misfits, money, newBattery, pickDays, savingOf, siteAc, yearPeak, type BatteryDesign, type BatteryResult, type BatteryUnit, type Study, type StudyRow } from "./battery";
import { DayChart, FlowPicture, INK, Legend, MonthPeaks, monthName } from "./BatteryCharts";
import { useBattery } from "./batteryStore";
import { reveal } from "./reveal";
import type { Assumptions } from "./economics";
import { unitAt } from "./electrical";
import { num, rupiah } from "./format";
import { NumberField } from "./LayoutFrame";
import LoadUpload from "./LoadUpload";
import type { ModuleId } from "./steps";
import { Bars, Empty, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** Why there is no number yet, and the one thing that would give it. */
export function State({ result: r, go, retry }: { result: BatteryResult; go: (m: ModuleId) => void; retry?: () => void }) {
  if (r.state === "none" || r.state === "ready") return null;
  if (r.state === "pending") return <p className="s2-note" role="status">Menghitung baterai: {r.step}. Hasil muncul sendiri.</p>;
  if (r.state === "incomplete") return <p className="s2-note">Belum bisa dihitung. {r.why.join(". ")}.</p>;
  if (r.state === "failed") return <div className="s2-next"><span role="alert">Belum bisa dihitung: {r.message}</span>{retry && <button type="button" className="s2-btn" onClick={retry}>Coba lagi</button>}</div>;
  const to: Partial<Record<typeof r.on, [ModuleId, string]>> = { calc: ["calc", "Buka Perhitungan"], load: ["battery", "Unggah data beban"] };
  const link = to[r.on];
  return <div className="s2-next"><span>Belum bisa dihitung: {r.title}.</span>{link && <button type="button" className="s2-btn" onClick={() => go(link[0])}>{link[1]}</button>}</div>;
}

/** Places a person can read the rules themselves. Only what was read is quoted. */
export const SOURCES = {
  tariff: { title: "Permen ESDM 7/2024, tarif tenaga listrik PLN (6 Juni 2024)", url: "https://jdih.esdm.go.id/common/dokumen-external/Permen%20ESDM%20No%207%20Tahun%202024.pdf" },
  fees: { title: "Permen ESDM 27/2017, mutu pelayanan dan biaya (Lampiran I)", url: "https://jdih.esdm.go.id/dokumen/download?id=Permen+ESDM+No.+27+Thn+2017+ttg+Standar+Mutu.pdf" },
  fire: { title: "Paparan NFPA tentang NFPA 855 (11 Agustus 2021, edisi lama)", url: "https://ul.org/wp-content/uploads/2024/11/Session20IV_O27Connor.pdf" },
} as const;
const Source = ({ of }: { of: keyof typeof SOURCES }) => <a className="s2-link" href={SOURCES[of].url} target="_blank" rel="noreferrer">{SOURCES[of].title}</a>;

/** What cutting the peak is worth on this customer's bill, in plain words. */
export function TariffPlain({ golongan, demand }: { golongan: string | null; demand: number | null }) {
  const g = golongan ?? "golongan yang belum dipilih";
  return (
    <>
      <p className="s2-note">{demand ? `Anda mengisi biaya beban ${rupiah(demand)} per kVA per bulan, jadi puncak yang turun dihitung sebagai hemat. Ini bukan tarif reguler PLN; pastikan ada di kontrak.`
        : `Tarif reguler PLN untuk rumah, bisnis, industri dan pemerintah tidak menagih puncak kW terukur, jadi menurunkan puncak saja tidak mengurangi tagihan ${g}. Rekening minimum dihitung dari daya tersambung, bukan puncak.`}</p>
      <p className="s2-note">{hasWbp(golongan) ? `${g} punya tarif WBP yang lebih mahal dari LWBP, jadi hemat bisa datang dari memindahkan kWh keluar jam WBP. Mesin hitung memakai jam 17.00 sampai 22.00; cocokkan dengan tagihan, karena jam itu belum kami temukan di peraturan.`
        : golongan ? `${g} tidak punya selisih harga WBP dan LWBP, jadi memindahkan kWh antar jam tidak mengurangi tagihan.` : ""}</p>
      <p className="s2-note">Sumber: <Source of="tariff" />. Kalau puncak yang turun membuat tidak perlu tambah daya, yang dihemat adalah biaya penyambungan sekali bayar (<Source of="fees" />).</p>
    </>
  );
}

const Text = ({ label, value, hint, onCommit }: { label: string; value: string; hint?: string; onCommit: (v: string) => void }) => (
  <label className="s2-field"><span>{label}</span><input key={value} defaultValue={value} placeholder={hint} onBlur={(e) => e.target.value !== value && onCommit(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /></label>
);

const fromSku = (s: any): Partial<BatteryUnit> => ({
  skuId: s.id, name: `${s.manufacturer ?? ""} ${s.model ?? ""}`.trim(), source: s.datasheet_url || s.spec_source || "", chemistry: s.bess_chemistry === "nmc" ? "nmc" : "lfp",
  kwh: s.bess_capacity_kwh ?? null, chargeKw: s.bess_charge_power_kw ?? null, dischargeKw: s.bess_discharge_power_kw ?? null, socMin: s.bess_soc_min_pct ?? null, socMax: s.bess_soc_max_pct ?? null,
  widthMm: s.width_m ? s.width_m * 1000 : null, depthMm: s.depth_m ? s.depth_m * 1000 : null, heightMm: s.height_m ? s.height_m * 1000 : null, weightKg: s.weight_kg ?? null,
});

function Catalogue({ pick, refused }: { pick: (u: Partial<BatteryUnit>) => void; /** Why it cannot be connected here. */ refused: (u: Partial<BatteryUnit>) => string[] }) {
  const [q, setQ] = useState(""), [found, setFound] = useState<any[] | null>(null), [note, setNote] = useState("");
  const search = () => { setNote("Mencari"); searchComponents({ q, kind: "bess", limit: 8 }).then((r) => { setFound(r); setNote(""); }, () => setNote("Katalog tidak menjawab.")); };
  return (
    <div className="s2-stack">
      <div className="s2-test-ins"><label className="s2-field"><span>Cari di katalog</span><input value={q} placeholder="merek atau tipe" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} /></label><button type="button" className="s2-btn" onClick={search}>Cari</button></div>
      {note && <p className="s2-note" role="status">{note}</p>}
      {found && !found.length && <p className="s2-note">Tidak ada di katalog. Isi angka dari datasheet di bawah.</p>}
      {found?.map((s) => <button key={s.id} type="button" className="s2-link" onClick={() => void getSku(s.id).then((full) => { const u = fromSku(full), why = refused(u); if (why.length) setNote(why.join(" ")); else { pick(u); setFound(null); } }, () => setNote("Data tipe itu tidak terbaca."))}>{s.manufacturer} {s.model}</button>)}
    </div>
  );
}

export default function BatteryScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { project, session, layout, load, design } = data;
  const d = designedBattery(layout), battery = batteryOf(layout);
  const [note, setNote] = useState("");
  const { result, assume, sweep, retry } = useBattery(data);

  if (!project || !session?.doc) return <Screen label="Baterai"><Title>Baterai</Title><Empty title="Membuka proyek" body="Menunggu data proyek dari server." /></Screen>;
  const save = async (next: BatteryDesign | null) => {
    const ok = await session.patch((doc: any) => { const { battery: _old, ...settings } = doc.settings ?? {}; return { ...doc, settings: next ? { ...settings, battery: next } : settings }; });
    setNote(ok ? "" : session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  if (!d) return (
    <Screen label="Baterai">
      <Title sub="Pilihan. Proyek tanpa baterai tidak berubah sedikit pun.">Baterai</Title>
      <p>Untuk apa baterainya?</p>
      <div className="s2-batt-goals">{GOALS.map((g) => <button key={g.id} type="button" onClick={() => void save(newBattery(g.id))}><b>{g.label}</b><span>{g.hint}</span></button>)}</div>
      {note && <p className="s2-note is-error" role="status">{note}</p>}
    </Screen>
  );

  const set = (p: Partial<BatteryDesign>) => void save({ ...d, ...p }), unit = (p: Partial<BatteryUnit>) => set({ unit: { ...d.unit, ...p } });
  const n = (label: string, key: keyof BatteryUnit, u: string, o: { digits?: number; max?: number; shown?: number } = {}) => (
    <NumberField label={label} unit={u} digits={o.digits ?? 1} min={0} max={o.max ?? 1e9} value={(d.unit[key] as number | null) ?? o.shown ?? NaN} onCommit={(v) => unit({ [key]: v })} onClear={() => unit({ [key]: null })} />
  );
  const golongan = (data.engineResult?.input?.pln_tariff_code as string | undefined) ?? null;
  const site = siteAc(design.solution ? unitAt(design.solution, 0) : null), noDc = dcRefused(site), wrong = misfits(d, site);
  const study = result.state === "ready" ? result.study : null;

  const form = (
    <>
      <Section title="Tujuan" end={<button type="button" className="s2-link" onClick={() => void save(null)}>Hapus baterai</button>}>
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Tujuan baterai">{GOALS.map((g) => <button key={g.id} type="button" aria-pressed={d.goal === g.id} onClick={() => set({ goal: g.id })}>{g.label}</button>)}</div>
        <p className="s2-note">{GOALS.find((g) => g.id === d.goal)!.hint}</p>
        {d.goal === "peak" && <div className="s2-form-2">
          <label className="s2-field"><span>Target puncak</span><select value={d.target.mode} onChange={(e) => set({ target: { mode: e.target.value as BatteryDesign["target"]["mode"], value: null } })}><option value="pct">Turunkan puncak bulanan</option><option value="kw">Batas kW tetap</option><option value="auto">Otomatis dari 24 jam terakhir</option></select></label>
          {d.target.mode !== "auto" && <NumberField label={d.target.mode === "pct" ? "Turun sebesar" : "Batas"} unit={d.target.mode === "pct" ? "%" : "kW"} digits={1} min={0.1} max={d.target.mode === "pct" ? 99 : 1e7} value={d.target.value ?? NaN} onCommit={(v) => set({ target: { ...d.target, value: v } })} />}
        </div>}
        {d.goal === "self" && hasWbp(golongan) && <label className="s2-field is-check"><input type="checkbox" checked={!!d.wbpOnly} onChange={(e) => set({ wbpOnly: e.target.checked })} /><span>Lepas hanya di jam WBP</span></label>}
      </Section>
      <Section title="Baterai per unit">
        <Catalogue pick={unit} refused={(u) => misfits({ coupling: d.coupling, unit: { ...d.unit, ...u } }, siteAc(design.solution ? unitAt(design.solution, 0) : null))} />
        <Text label="Nama atau tipe" value={d.unit.name} onCommit={(v) => unit({ name: v })} />
        <Text label="Sumber angka" value={d.unit.source} hint="judul datasheet atau tautan" onCommit={(v) => unit({ source: v })} />
        <div className="s2-form-2">
          {n("Kapasitas", "kwh", "kWh")}
          <NumberField label="Jumlah unit" digits={0} min={1} max={200} value={d.count} onCommit={(v) => set({ count: Math.round(v) })} />
          {n("Daya isi", "chargeKw", "kW")}
          {n("Daya lepas", "dischargeKw", "kW")}
          {n("Isi terendah", "socMin", "%", { max: 100, shown: DEFAULTS.socMin })}
          {n("Isi tertinggi", "socMax", "%", { max: 100, shown: DEFAULTS.socMax })}
          {n("Efisiensi bolak-balik", "rtePct", "%", { max: 100, shown: DEFAULTS.rtePct })}
          <label className="s2-field"><span>Kimia</span><select value={d.unit.chemistry} onChange={(e) => unit({ chemistry: e.target.value as "lfp" | "nmc" })}><option value="lfp">LFP</option><option value="nmc">NMC</option></select></label>
        </div>
        {(d.unit.socMin === null || d.unit.socMax === null || d.unit.rtePct === null) && <p className="s2-note">Isi terendah, tertinggi dan efisiensi yang belum Anda ubah: {DEFAULT_SOURCE}.</p>}
      </Section>
      <Section title="Sambungan">
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Sisi sambungan">{([["ac", "Sisi AC (PCS sendiri)"], ["dc", "Sisi DC (inverter hybrid)"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={d.coupling === id} disabled={id === "dc" && !!noDc && d.coupling !== "dc"} onClick={() => set({ coupling: id })}>{l}</button>)}</div>
        {noDc && d.coupling !== "dc" && <p className="s2-note">{noDc}</p>}
        {wrong.map((w) => <p key={w} className="s2-note is-error">{w}</p>)}
        {d.coupling === "dc" ? <p className="s2-note">Mesin hitung memodelkan jalur DC hanya bila inverter hybrid ada di sirkuit perhitungan. Studio belum menyusunnya, jadi energi dihitung seperti sambungan AC. Gambar tetap digambar di sisi DC.</p>
          : <div className="s2-form-2">{n("Tegangan AC", "acVoltage", "V", { digits: 0 })}{n("Arus AC maksimum", "acCurrentA", "A")}
            <label className="s2-field"><span>Fasa</span><select value={d.unit.phases} onChange={(e) => unit({ phases: Number(e.target.value) as 1 | 3 })}><option value={3}>3 fasa</option><option value={1}>1 fasa</option></select></label></div>}
        <NumberField label="Ditahan untuk cadangan" unit="% kapasitas" digits={0} min={0} max={100} value={d.reservePct ?? NaN} onCommit={(v) => set({ reservePct: v })} onClear={() => set({ reservePct: null })} />
        {d.goal === "backup" && <>
          <div className="s2-form-2">
            <Text label="Coba padam pada (tanggal-bulan)" value={d.outage ? d.outage.date.split("-").reverse().join("-") : ""} hint="17-08" onCommit={(v) => { const m = /^(\d{1,2})-(\d{1,2})$/.exec(v.trim()); set({ outage: m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? { date: `${m[2]}-${m[1]}`, hour: d.outage?.hour ?? 18, hours: d.outage?.hours ?? 4 } : null }); }} />
            {d.outage && <NumberField label="Mulai jam" digits={0} min={0} max={23} value={d.outage.hour} onCommit={(v) => set({ outage: { ...d.outage!, hour: Math.round(v) } })} />}
            {d.outage && <NumberField label="Lama padam" unit="jam" digits={0} min={1} max={168} value={d.outage.hours} onCommit={(v) => set({ outage: { ...d.outage!, hours: Math.round(v) } })} />}
          </div>
          <p className="s2-note">Selama padam mesin hitung melayani seluruh beban terukur, bukan hanya beban penting, dan menganggap baterai dan inverter bisa membentuk jaringan sendiri. Pastikan itu di datasheet.</p>
        </>}
      </Section>
      <Section title="Biaya">
        <div className="s2-form-2">
          {n("Harga per unit", "priceIdr", "Rp", { digits: 0, max: 1e13 })}
          <NumberField label="Pemasangan dan lainnya" unit="Rp" digits={0} min={0} max={1e13} value={d.installIdr ?? NaN} onCommit={(v) => set({ installIdr: v })} onClear={() => set({ installIdr: null })} />
          <NumberField label="Ganti baterai di tahun" digits={0} min={2} max={35} value={d.replaceYear ?? NaN} onCommit={(v) => set({ replaceYear: Math.round(v) })} onClear={() => set({ replaceYear: null })} />
          <NumberField label="Biaya ganti" unit="Rp" digits={0} min={0} max={1e13} value={d.replaceIdr ?? NaN} onCommit={(v) => set({ replaceIdr: v })} onClear={() => set({ replaceIdr: null })} />
          <NumberField label="Biaya beban, bila ada di kontrak" unit="Rp/kVA/bln" digits={0} min={0} max={1e8} value={d.demandIdrPerKva ?? NaN} onCommit={(v) => set({ demandIdrPerKva: v })} onClear={() => set({ demandIdrPerKva: null })} />
          <Text label="Sumber biaya beban" value={d.demandSource} hint="kontrak, tanggal" onCommit={(v) => set({ demandSource: v })} />
        </div>
        <TariffPlain golongan={golongan} demand={d.demandIdrPerKva} />
      </Section>
    </>
  );

  return (
    <Screen label="Baterai" side={<>
      <Section title="Yang dipasang">
        {battery ? <>
          <Row label="Unit" value={`${num(battery.count)} × ${battery.name}`} />
          <Row label="Daya lepas" value={`${num(battery.powerKw, 1)} kW`} />
          <Row label="Kapasitas" value={`${num(battery.capacityKwh, 1)} kWh`} />
          <Row label="Bisa dipakai" value={`${num(battery.usableKwh, 1)} kWh`} />
          {battery.coupling === "ac" && <Row label="Arus AC" value={battery.acCurrentA ? `${num(battery.acCurrentA)} A${battery.currentFromDatasheet ? "" : " (dihitung, pf 0,98)"}` : "isi tegangan"} tone={battery.acCurrentA ? undefined : "warn"} />}
          <p className="s2-note">Angka yang sama dipakai di SLD, denah, kabel, BoQ, energi, ekonomi, laporan dan proposal.</p>
          <div className="s2-actions"><button type="button" className="s2-link" onClick={() => go("sld")}>Lihat di SLD</button><button type="button" className="s2-link" onClick={() => { go("layout"); void reveal({ press: ["Kabel"] }); }}>Tandai di denah</button><button type="button" className="s2-link" onClick={() => go("boq")}>BoQ</button></div>
        </> : <p className="s2-note">Isi kapasitas dan daya lepas supaya baterai muncul di gambar dan BoQ.</p>}
      </Section>
      <Section title="Kebakaran dan lokasi">
        <p className="s2-note">Jarak bebas di denah hanya yang Anda ambil dari datasheet.</p>
        <div className="s2-form-2">{n("Lebar", "widthMm", "mm", { digits: 0 })}{n("Dalam", "depthMm", "mm", { digits: 0 })}{n("Tinggi", "heightMm", "mm", { digits: 0 })}{n("Berat", "weightKg", "kg", { digits: 0 })}{n("Bebas depan", "clearFrontMm", "mm", { digits: 0 })}{n("Bebas samping", "clearSideMm", "mm", { digits: 0 })}{n("Bebas belakang", "clearBackMm", "mm", { digits: 0 })}</div>
        <p className="s2-note">Kami belum membaca persyaratan Indonesia untuk kebakaran dan ventilasi ruang baterai. Sebagai pembanding, bukan syarat di sini: NFPA 855 berlaku mulai 20 kWh lithium-ion, kelompok paling besar 50 kWh berjarak 0,9 m dari kelompok lain dan dinding, kecuali ada uji api skala besar. Minta persyaratan lokasi ke pemasok, asuransi dan ahli proteksi kebakaran.</p>
        <p className="s2-note"><Source of="fire" /></p>
      </Section>
    </>}>
      <Title sub="Hasil datang dari mesin hitung yang sama dengan menu Perhitungan, dengan data beban pelanggan.">Baterai</Title>
      {note && <p className="s2-note is-error" role="status">{note}</p>}
      {!load && <><div className="s2-next"><span><b>Langkah pertama: unggah data beban pelanggan.</b> Tanpa itu ukuran baterai belum bisa dihitung.</span></div><LoadUpload data={data} go={go} /></>}
      <div className="s2-cols">
        <div>{form}</div>
        <div>
          <Section title="Hasil">
            <State result={result} go={go} retry={retry} />
            {result.state === "ready" && <div className="s2-actions"><button type="button" className="s2-btn" onClick={sweep}>Cari ukuran</button><span className="s2-note">Membandingkan beberapa jumlah unit. Sekitar satu menit.</span></div>}
          </Section>
          {study && <Results d={d} study={study} assume={assume} choose={(count) => set({ count })} />}
        </div>
      </div>
      {study && <Days d={d} study={study} />}
    </Screen>
  );
}

type Metric = "cut" | "self" | "saving" | "payback";
function Results({ d, study, assume, choose }: { d: BatteryDesign; study: Study; assume: Assumptions | null; choose: (n: number) => void }) {
  const peak = d.goal === "peak";
  const [metric, setMetric] = useState<Metric>(peak ? "cut" : "self");
  const rows = study.rows.map((r) => {
    const s = savingOf(r, study.base, d.demandIdrPerKva), capex = capexOf(d, r.count);
    const m = capex !== null && assume ? money(s.total, capex, assume, r.capacityPct, { year: d.replaceYear, idr: d.replaceIdr }) : null;
    return { r, s, capex, m, p: yearPeak(r), failed: r.failed.length };
  });
  const picked = rows.find((x) => x.r.count === d.count);
  // Without a fixed target the engine has nothing a day could fail against.
  const fixed = d.target.mode !== "auto";
  const values = rows.map((x) => metric === "cut" ? x.p?.cut ?? null : metric === "self" ? (x.r.selfKwh - study.base.selfKwh) / 1000 : metric === "saving" ? x.s.total / 1e6 : x.m?.paybackYears ?? null);
  const names: Array<[Metric, string]> = [...(peak ? [["cut", "Puncak turun, kW"] as [Metric, string]] : []), ["self", "Dipasok baterai, MWh"], ["saving", "Hemat per tahun, juta Rp"], ["payback", "Balik modal, tahun"]];
  return (
    <>
      <Section title="Hasil per ukuran">
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Ukuran yang digambar">{names.map(([id, l]) => <button key={id} type="button" aria-pressed={metric === id} onClick={() => setMetric(id)}>{l}</button>)}</div>
        {metric === "payback" && values.every((v) => v === null) ? <p className="s2-note">{d.unit.priceIdr ? "Belum balik modal dalam umur sistem untuk ukuran mana pun." : "Belum bisa dihitung: isi harga per unit."}</p>
          : values.some((v) => v !== null && v < 0) ? <p className="s2-note">Sebagian ukuran bernilai minus; lihat tabel. Minus berarti tagihan malah naik karena rugi isi dan lepas.</p>
          : <Bars label={names.find(([id]) => id === metric)![1]} height={170} labels={rows.map((x) => `${x.r.count} unit`)} values={values} format={(v) => num(v, v < 10 ? 1 : 0)} />}
        <Table label="Hasil per jumlah unit" empty="Belum ada hasil." rows={rows} rowKey={(x) => String(x.r.count)} cols={[
          { head: "Unit", cell: (x) => <><button type="button" className="s2-link" aria-pressed={d.count === x.r.count} onClick={() => choose(x.r.count)}>{num(x.r.count)} unit{d.count === x.r.count ? " (dipilih)" : ""}</button><small className="s2-batt-kwh">{num(x.r.usableKwh)} kWh</small></> },
          ...(peak ? [{ head: "Puncak setahun", right: true, cell: (x: (typeof rows)[number]) => (x.p ? `${num(x.p.before)} ke ${num(x.p.after)} kW` : "-") }, { head: "Hari gagal", right: true, cell: (x: (typeof rows)[number]) => (fixed ? num(x.failed) : "-") }] : []),
          { head: "Hemat per tahun", right: true, cell: (x) => rupiah(x.s.total) },
          { head: "Balik modal", right: true, cell: (x) => (x.capex === null ? "isi harga" : x.m?.paybackYears != null ? `${num(x.m.paybackYears, 1)} th` : "tidak") },
        ]} />
        <p className="s2-note">Hemat = tagihan tanpa baterai dikurangi tagihan dengan baterai, tahun pertama{d.demandIdrPerKva ? ", ditambah selisih puncak bulanan × biaya beban (kW dibaca sebagai kVA)" : ""}. Balik modal memakai kenaikan tarif dan diskonto dari Ekonomi dan penurunan kapasitas dari mesin hitung; ini perkiraan.{d.replaceYear ? "" : " Biaya ganti baterai belum dimasukkan."}{peak && !d.demandIdrPerKva ? " Tanpa biaya beban, puncak yang turun tidak bernilai rupiah." : ""} Tidak ada ukuran yang kami sebut terbaik.</p>
      </Section>
      {peak && picked?.p && (
        <Section title="Seberapa pasti puncaknya turun">
          <p className="s2-note">{!fixed ? "Mode otomatis menghitung target baru tiap hari dari 24 jam sebelumnya, jadi tidak ada hari gagal yang bisa dihitung dan baterai lebih besar belum tentu lebih rendah puncaknya. Untuk tahu hari yang gagal, pilih target bulanan atau batas kW." : picked.failed ? `Dengan ${picked.r.count} unit, pada tahun data terukur target gagal dijaga di ${num(picked.failed)} hari, di ${picked.r.months.filter((m) => m.failed).map((m) => monthName(m.month)).join(", ")}. Puncak bulan dihitung dari hari terburuknya, jadi satu hari gagal bisa menghapus hemat puncak bulan itu.` : `Dengan ${picked.r.count} unit, target terjaga di semua hari pada tahun data terukur. Tahun depan bisa berbeda.`}</p>
          <Legend items={[["Tanpa baterai", "var(--border-strong)"], ["Dengan baterai", INK.grid]]} />
          <MonthPeaks months={picked.r.months} />
          {picked.failed > 0 && <Table label="Hari gagal" empty="" rows={[...picked.r.failed].sort((a, b) => b.peak_after_kw - a.peak_after_kw).slice(0, 6)} rowKey={(f) => String(f.day_of_year)} cols={[
            { head: "Tanggal", cell: (f) => `${f.day} ${monthName(f.month)}` }, { head: "Puncak jadi", right: true, cell: (f) => `${num(f.peak_after_kw, 1)} kW` },
            { head: "Kurang energi", right: true, cell: (f) => `${num(f.energy_shortfall_kwh, 1)} kWh` }, { head: "Kurang daya", right: true, cell: (f) => `${num(f.power_shortfall_kw, 1)} kW` },
          ]} />}
          <p className="s2-note">Puncak diperiksa per {num(study.minutes ?? 60)} menit.{(study.minutes ?? 60) >= 60 ? " Data beban hanya per jam, atau diunggah sebelum data 15 menit disimpan; unggah ulang berkas 15 menit supaya lonjakan pendek ikut terlihat." : ""}</p>
        </Section>
      )}
      {d.goal === "backup" && picked && <Section title="Saat padam yang dicoba"><Row label="Beban yang dilayani baterai" value={`${num(picked.r.backedKwh, 1)} kWh`} /><Row label="Beban yang tidak terlayani" value={`${num(picked.r.unservedKwh, 1)} kWh`} tone={picked.r.unservedKwh > 0.05 ? "warn" : undefined} />{!d.outage && <p className="s2-note">Isi tanggal padam untuk mencobanya.</p>}</Section>}
    </>
  );
}

/** The chosen size, hour by hour, from the engine's own series. */
function Days({ d, study }: { d: BatteryDesign; study: Study }) {
  const row: StudyRow | undefined = study.rows.find((r) => r.count === d.count);
  const [series, setSeries] = useState<{ id: string; h: Record<string, number[]> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [hour, setHour] = useState(18);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!row) return;
    let live = true;
    setFailed(false);
    getHourly(row.simId).then((r) => live && setSeries({ id: row.simId, h: toLocalClock(r.hourly as unknown as Record<string, number[]>) }), () => live && setFailed(true));
    return () => { live = false; };
  }, [row?.simId, tick]);
  const h = series && series.id === row?.simId ? series.h : null;
  const days = useMemo(() => (h ? pickDays(h) : null), [h]);
  if (!row) return <Section title="Satu hari"><p className="s2-note">{d.count} unit belum dihitung. Tekan Hitung ulang ukuran.</p></Section>;
  if (!h || !days) return <Section title="Satu hari">{failed ? <div className="s2-next"><span>Data per jam tidak terbaca. Kalau mesin hitung sudah diperbarui, hitung ulang ukurannya.</span><button type="button" className="s2-btn" onClick={() => setTick((t) => t + 1)}>Coba lagi</button></div> : <p className="s2-note" role="status">Mengambil data per jam</p>}</Section>;
  const at = day ?? days.worst, date = dateOfDay(at), hours = dayOf(h, at, { kwh: (d.unit.kwh ?? 0) * row.count, rtePct: d.unit.rtePct ?? DEFAULTS.rtePct }), month = row.months.find((m) => m.month === date.month);
  const iso = `2025-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  return (
    <Section title={`Satu hari: ${date.day} ${monthName(date.month)}, ${d.count} unit`} end={<span className="s2-actions">
      <button type="button" className="s2-link" aria-pressed={at === days.worst} onClick={() => setDay(days.worst)}>Hari terberat</button>
      <button type="button" className="s2-link" aria-pressed={at === days.average} onClick={() => setDay(days.average)}>Hari rata-rata</button>
      <label className="s2-field"><span className="s2-batt-sr">Tanggal</span><input type="date" min="2025-01-01" max="2025-12-31" value={iso} onChange={(e) => { const [, m, dd] = e.target.value.split("-").map(Number); if (m && dd) setDay(dayOfYear(m, Math.min(dd, m === 2 ? 28 : dd))); }} /></label>
    </span>}>
      <Legend items={[["Tarikan PLN dengan baterai", INK.grid, "line"], ["Tanpa baterai", "var(--muted)", "dash"], ["Surya", INK.sun], ["Baterai: lepas ke atas, isi ke bawah", INK.battery]]} />
      <div className="s2-batt-pair">
        <div>
          <DayChart hours={hours} at={hour} pick={setHour} peak={d.goal === "peak" && month ? month.after : null} />
          <input className="s2-batt-scrub" type="range" min={0} max={23} value={hour} aria-label="Jam yang dilihat" aria-valuetext={`Jam ${hour}`} onChange={(e) => setHour(Number(e.target.value))} />
        </div>
        <div>
          <p className="s2-note">Jam {String(hour).padStart(2, "0")}.00 sampai {String(hour + 1).padStart(2, "0")}.00, rata-rata kW</p>
          <FlowPicture hour={hours[hour]} />
        </div>
      </div>
      <p className="s2-note">Grafik memakai rata-rata per jam; puncak bulanan diperiksa per {num(study.minutes ?? 60)} menit, jadi bisa lebih tinggi dari batang di sini. Jam setempat.</p>
    </Section>
  );
}
