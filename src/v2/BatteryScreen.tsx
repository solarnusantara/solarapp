import { sourceText } from "../source";
import { useEffect, useMemo, useState } from "react";
import { getHourly, getSku, searchComponents } from "../engine/client";
import { BILL_LEAVES_OUT, DEFAULTS, DEFAULT_SOURCE, GOALS, UPGRADE_MARGIN_PCT, fullYear, lifeText, paybackText, periodText, warningTexts, capexOf, dateOfDay, dayOf, dayOfYear, toLocalClock, dcRefused, designedBattery, hasWbp, npvText, onK, misfits, moneyOf, newBattery, upgradeText, FEES, pickDays, savingOf, siteAc, verdict, yearPeak, type BatteryDesign, type BatteryResult, type BatteryUnit, type Study, type StudyRow } from "./battery";
import { DayChart, FlowPicture, INK, Legend, MonthPeaks, monthName } from "./BatteryCharts";
import { useBattery } from "./batteryStore";
import { reveal } from "./reveal";
import type { Assumptions } from "./economics";
import { unitAt } from "./electrical";
import { num, rupiah } from "./format";
import { NumberField } from "./LayoutFrame";
import LoadUpload from "./LoadUpload";
import type { ModuleId } from "./steps";
import { Bars, Empty, Fold, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** The label of the field that answers what is missing first. */
const FIELD: Array<[string, string]> = [["kapasitas", "Kapasitas"], ["daya isi", "Daya isi"], ["daya lepas", "Daya lepas"], ["sumber angka", "Sumber angka"], ["cadangan", "Ditahan untuk cadangan"], ["target puncak", "Turun sebesar"], ["batas isi", "Isi terendah"]];

/** Why there is no number yet, and the one thing that would give it. Never a list: one next step. */
export function State({ result: r, go, retry }: { result: BatteryResult; go: (m: ModuleId) => void; retry?: () => void }) {
  if (r.state === "none" || r.state === "ready") return null;
  if (r.state === "pending") return <p className="s2-note" role="status">Menghitung baterai: {r.step}. Hasil muncul sendiri.</p>;
  if (r.state === "failed") return <div className="s2-next"><span role="alert">Belum bisa dihitung: {r.message}</span>{retry && <button type="button" className="s2-btn" onClick={retry}>Coba lagi</button>}</div>;
  if (r.state === "incomplete") {
    const first = r.why[0], side = first.startsWith("Inverter"), field = side ? "Sisi AC (PCS sendiri)" : FIELD.find(([k]) => first.startsWith(`Isi ${k}`) || first.startsWith(`Isi batas isi`) && k === "batas isi")?.[1];
    return <div className="s2-next"><span>Langkah berikutnya: {(first.charAt(0).toLowerCase() + first.slice(1)).replace(/\.$/, "")}.</span><button type="button" className="s2-btn" onClick={() => { go("battery"); if (field) void reveal({ at: field }); }}>{side ? "Buka Sambungan" : field ? `Isi ${field.toLowerCase()}` : "Buka Baterai"}</button></div>;
  }
  const to: Partial<Record<typeof r.on, [ModuleId, string]>> = { calc: ["calc", "Buka Perhitungan"], load: ["battery", "Unggah data beban"], pr: ["report", "Buka PR laporan"] };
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

/** What cutting the peak is worth on this customer's bill: one line, the reasons behind it on request. */
export function TariffPlain({ golongan, demand }: { golongan: string | null; demand: number | null }) {
  const g = golongan ?? "golongan yang belum dipilih";
  return (
    <details className="s2-batt-why">
      <summary>{demand ? "Puncak dihargai dengan biaya beban yang Anda isi." : `Menurunkan puncak saja tidak mengurangi tagihan ${g}.`} <u>Kenapa</u></summary>
      <p className="s2-note">{demand ? `Anda mengisi biaya beban ${rupiah(demand)} per kVA per bulan. Ini bukan tarif reguler PLN; pastikan ada di kontrak.`
        : "Tarif reguler PLN untuk rumah, bisnis, industri dan pemerintah tidak menagih puncak kW terukur. Rekening minimum dihitung dari daya tersambung, bukan puncak."}</p>
      <p className="s2-note">{hasWbp(golongan) ? `${g} punya tarif WBP yang lebih mahal dari LWBP, jadi hemat bisa datang dari memindahkan kWh keluar jam WBP. Mesin hitung memakai jam 17.00 sampai 22.00; cocokkan dengan tagihan, karena jam itu belum kami temukan di peraturan.`
        : golongan ? `${g} tidak punya selisih harga WBP dan LWBP, jadi memindahkan kWh antar jam tidak mengurangi tagihan.` : ""}</p>
      <p className="s2-note">Sumber: <Source of="tariff" />. Kalau puncak yang turun membuat tidak perlu tambah daya, isi rencananya di Tambah daya.</p>
    </details>
  );
}

const Text = ({ label, value, hint, onCommit }: { label: string; value: string; hint?: string; onCommit: (v: string) => void }) => (
  <label className="s2-field is-full"><span>{label}</span><input key={value} defaultValue={value} placeholder={hint} onBlur={(e) => e.target.value !== value && onCommit(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /></label>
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
  const d = designedBattery(layout), battery = design.battery;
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
  const golongan = result.state === "ready" ? result.bill.tariff : (data.engineResult?.input?.pln_tariff_code as string | undefined) ?? null;
  const present = result.state === "ready" ? result.bill.kva || null : data.engineResult?.input?.contracted_power_kva || null;
  const site = siteAc(design.solution ? unitAt(design.solution, 0) : null), noDc = dcRefused(site), wrong = misfits(d, site);
  const study = result.state === "ready" ? result.study : null;

  const u = d.unit, filled = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(", ") || "kosong";
  const limits = filled(`${num(u.socMin ?? DEFAULTS.socMin)} sampai ${num(u.socMax ?? DEFAULTS.socMax)} %`, `efisiensi ${num(u.rtePct ?? DEFAULTS.rtePct)} %`, u.chemistry.toUpperCase(), d.reservePct ? `cadangan ${num(d.reservePct)} %` : null);
  const link = d.coupling === "dc" ? (battery?.bus === null || noDc ? "DC, belum tersambung" : "DC") : filled("AC", u.acVoltage ? `${num(u.acVoltage)} V` : "tegangan kosong");
  const costs = filled(u.priceIdr ? `${rupiah(u.priceIdr)} per unit` : "harga kosong", d.demandIdrPerKva ? "biaya beban diisi" : null, d.replaceYear ? `ganti tahun ${d.replaceYear}` : null);
  const place = filled(u.widthMm && u.depthMm ? `${num(u.widthMm)} × ${num(u.depthMm)} mm` : "ukuran kosong", u.clearFrontMm || u.clearSideMm || u.clearBackMm ? "jarak bebas diisi" : null);

  const inputs = (
    <>
      <Section title="Tujuan" end={<button type="button" className="s2-link" onClick={() => void save(null)}>Hapus baterai</button>}>
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Tujuan baterai">{GOALS.map((g) => <button key={g.id} type="button" aria-pressed={d.goal === g.id} title={g.hint} onClick={() => set({ goal: g.id })}>{g.label}</button>)}</div>
        {d.goal === "peak" && <div className="s2-form-2">
          <label className="s2-field is-full"><span>Target puncak</span><select value={d.target.mode} onChange={(e) => set({ target: { mode: e.target.value as BatteryDesign["target"]["mode"], value: null } })}><option value="pct">Turunkan puncak bulanan</option><option value="kw">Batas kW tetap</option><option value="auto">Otomatis dari 24 jam terakhir</option></select></label>
          {d.target.mode !== "auto" && <NumberField label={d.target.mode === "pct" ? "Turun sebesar" : "Batas"} unit={d.target.mode === "pct" ? "%" : "kW"} digits={1} min={0.1} max={d.target.mode === "pct" ? 99 : 1e7} value={d.target.value ?? NaN} onCommit={(v) => set({ target: { ...d.target, value: v } })} />}
        </div>}
        {d.goal === "self" && hasWbp(golongan) && <label className="s2-field is-check"><input type="checkbox" checked={!!d.wbpOnly} onChange={(e) => set({ wbpOnly: e.target.checked })} /><span>Lepas hanya di jam WBP</span></label>}
        {d.goal === "backup" && <>
          <NumberField label="Ditahan untuk cadangan" unit="% kapasitas" digits={0} min={0} max={100} value={d.reservePct ?? NaN} onCommit={(v) => set({ reservePct: v })} onClear={() => set({ reservePct: null })} />
          <div className="s2-form-2">
            <Text label="Coba padam (tanggal-bulan)" value={d.outage ? d.outage.date.split("-").reverse().join("-") : ""} hint="17-08" onCommit={(v) => { const m = /^(\d{1,2})-(\d{1,2})$/.exec(v.trim()); set({ outage: m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? { date: `${m[2]}-${m[1]}`, hour: d.outage?.hour ?? 18, hours: d.outage?.hours ?? 4 } : null }); }} />
            {d.outage && <NumberField label="Mulai jam" digits={0} min={0} max={23} value={d.outage.hour} onCommit={(v) => set({ outage: { ...d.outage!, hour: Math.round(v) } })} />}
            {d.outage && <NumberField label="Lama padam" unit="jam" digits={0} min={1} max={168} value={d.outage.hours} onCommit={(v) => set({ outage: { ...d.outage!, hours: Math.round(v) } })} />}
          </div>
          <p className="s2-note">Selama padam mesin hitung melayani seluruh beban terukur, bukan hanya beban penting, dan menganggap baterai dan inverter bisa membentuk jaringan sendiri. Pastikan itu di datasheet.</p>
        </>}
      </Section>
      <Section title="Baterai per unit">
        <Text label="Nama atau tipe" value={u.name} onCommit={(v) => unit({ name: v })} />
        <div className="s2-form-2">
          {n("Kapasitas", "kwh", "kWh")}
          <NumberField label="Jumlah unit" digits={0} min={1} max={200} value={d.count} onCommit={(v) => set({ count: Math.round(v) })} />
          {n("Daya isi", "chargeKw", "kW")}
          {n("Daya lepas", "dischargeKw", "kW")}
        </div>
        <Text label="Sumber angka" value={u.source} hint="judul datasheet atau tautan" onCommit={(v) => unit({ source: v })} />
      </Section>
      <Fold title="Cari di katalog">
        <Catalogue pick={unit} refused={(x) => misfits({ coupling: d.coupling, unit: { ...d.unit, ...x } }, site)} />
      </Fold>
      <Fold title="Batas dan efisiensi" state={limits}>
        {d.goal !== "backup" && <NumberField label="Ditahan untuk cadangan" unit="% kapasitas" digits={0} min={0} max={100} value={d.reservePct ?? NaN} onCommit={(v) => set({ reservePct: v })} onClear={() => set({ reservePct: null })} />}
        <div className="s2-form-2">
          {n("Isi terendah", "socMin", "%", { max: 100, shown: DEFAULTS.socMin })}
          {n("Isi tertinggi", "socMax", "%", { max: 100, shown: DEFAULTS.socMax })}
          {n("Efisiensi bolak-balik", "rtePct", "%", { max: 100, shown: DEFAULTS.rtePct })}
          <label className="s2-field"><span>Kimia</span><select value={u.chemistry} onChange={(e) => unit({ chemistry: e.target.value as "lfp" | "nmc" })}><option value="lfp">LFP</option><option value="nmc">NMC</option></select></label>
        </div>
        {(u.socMin === null || u.socMax === null || u.rtePct === null) && <p className="s2-note">Yang belum Anda ubah: {DEFAULT_SOURCE}.</p>}
      </Fold>
      <Fold title="Sambungan" state={link} alert={wrong.length > 0}>
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Sisi sambungan">{([["ac", "Sisi AC (PCS sendiri)"], ["dc", "Sisi DC (inverter hybrid)"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={d.coupling === id} disabled={id === "dc" && !!noDc && d.coupling !== "dc"} onClick={() => set({ coupling: id })}>{l}</button>)}</div>
        {noDc && d.coupling !== "dc" && <p className="s2-note">{noDc}</p>}
        {wrong.map((w) => <p key={w} className="s2-note is-error">{w}</p>)}
        {d.coupling === "dc" ? (noDc ? <button type="button" className="s2-btn" onClick={() => set({ coupling: "ac" })}>Pindah ke sisi AC</button> : <p className="s2-note">Mesin hitung memodelkan jalur DC hanya bila inverter hybrid ada di sirkuit perhitungan. Studio belum menyusunnya, jadi energi dihitung seperti sambungan AC. Gambar tetap digambar di sisi DC.</p>)
          : <div className="s2-form-2">{n("Tegangan AC", "acVoltage", "V", { digits: 0 })}{n("Arus AC maksimum", "acCurrentA", "A")}
            <label className="s2-field"><span>Fasa</span><select value={u.phases} onChange={(e) => unit({ phases: Number(e.target.value) as 1 | 3 })}><option value={3}>3 fasa</option><option value={1}>1 fasa</option></select></label></div>}
      </Fold>
      <Fold title="Biaya" state={costs}>
        {n("Harga per unit", "priceIdr", "Rp", { digits: 0, max: 1e13 })}
        <div className="s2-form-2">
          <NumberField label="Pemasangan dan lainnya" unit="Rp" digits={0} min={0} max={1e13} value={d.installIdr ?? NaN} onCommit={(v) => set({ installIdr: v })} onClear={() => set({ installIdr: null })} />
          <NumberField label="Ganti baterai di tahun" digits={0} min={2} max={35} value={d.replaceYear ?? NaN} onCommit={(v) => set({ replaceYear: Math.round(v) })} onClear={() => set({ replaceYear: null })} />
          <NumberField label="Biaya ganti" unit="Rp" digits={0} min={0} max={1e13} value={d.replaceIdr ?? NaN} onCommit={(v) => set({ replaceIdr: v })} onClear={() => set({ replaceIdr: null })} />
          <Text label="Sumber biaya ganti" value={d.replaceSource ?? ""} hint="penawaran, tanggal" onCommit={(v) => set({ replaceSource: v })} />
          <NumberField label="O&M baterai" unit="Rp/tahun" digits={0} min={0} max={1e12} value={d.omIdr ?? NaN} onCommit={(v) => set({ omIdr: v })} onClear={() => set({ omIdr: null })} />
          <NumberField label="Biaya beban kontrak" unit="Rp/kVA/bln" digits={0} min={0} max={1e8} value={d.demandIdrPerKva ?? NaN} onCommit={(v) => set({ demandIdrPerKva: v })} onClear={() => set({ demandIdrPerKva: null })} />
          <Text label="Sumber biaya beban" value={d.demandSource} hint="kontrak, tanggal" onCommit={(v) => set({ demandSource: v })} />
          {(d.kFactor != null || (golongan && onK({ tariff: golongan, kva: present ?? 0 }))) && <>
            <NumberField label="Faktor K tarif WBP" digits={2} min={1.4} max={2} value={d.kFactor ?? NaN} hint="Kosong: dianggap 1,5." onCommit={(v) => set({ kFactor: v })} onClear={() => set({ kFactor: null })} />
            <Text label="Sumber faktor K" value={d.kSource ?? ""} hint="tagihan atau surat PLN, tanggal" onCommit={(v) => set({ kSource: v })} />
          </>}
        </div>
      </Fold>
      {d.goal === "peak" && <Fold title="Tambah daya" state={d.upgradeKva ? `rencana ${num(d.upgradeKva)} kVA` : "tidak diisi"}>
        <Row label="Daya tersambung sekarang" value={present ? `${num(present)} kVA` : "belum ada, isi di Kalkulator daya lalu Hitung"} />
        <div className="s2-form-2">
          <NumberField label="Rencana tanpa baterai" unit="kVA" digits={1} min={1} max={1e6} value={d.upgradeKva ?? NaN} onCommit={(v) => set({ upgradeKva: v })} onClear={() => set({ upgradeKva: null })} />
          <NumberField label="Faktor daya pelanggan" digits={2} min={0.1} max={1} value={d.powerFactor ?? NaN} onCommit={(v) => set({ powerFactor: v })} onClear={() => set({ powerFactor: null })} />
          <NumberField label="Cadangan aman" unit="%" digits={0} min={0} max={100} value={d.marginPct ?? UPGRADE_MARGIN_PCT} hint="Angka kami, bukan aturan." onCommit={(v) => set({ marginPct: v })} onClear={() => set({ marginPct: null })} />
        </div>
        <label className="s2-field"><span>Biaya penyambungan</span><select value={d.feeBand ?? ""} onChange={(e) => set({ feeBand: (e.target.value || null) as BatteryDesign["feeBand"] })}>
          <option value="">Pilih tarif</option>{FEES.map((f) => <option key={f.id} value={f.id}>{f.label}: Rp {num(f.idr)}/VA</option>)}<option value="own">Isi sendiri</option></select></label>
        {d.feeBand === "own" && <div className="s2-form-2">
          <NumberField label="Tarif sendiri" unit="Rp/VA" digits={0} min={1} max={1e6} value={d.feeIdrPerVa ?? NaN} onCommit={(v) => set({ feeIdrPerVa: v })} onClear={() => set({ feeIdrPerVa: null })} />
          <Text label="Sumber tarif" value={d.feeSource} hint="surat PLN, tanggal" onCommit={(v) => set({ feeSource: v })} />
        </div>}
        <p className="s2-note">Angka per VA dari <Source of="fees" />, tahun 2017; cek ke PLN apakah masih berlaku. Direksi PLN boleh mengalikan faktor sampai 1,5 menurut daerah dan menetapkan tata cara hitungnya; di sini tarif dikalikan selisih daya, paling banyak sampai puncak terukur. Butuh data 15 menit setahun penuh. Hasilnya potensi bersyarat, tidak masuk hemat atau balik modal. Selisih rekening minimum tidak ikut dihitung.</p>
      </Fold>}
      <Fold title="Lokasi dan kebakaran" state={place}>
        <p className="s2-note">Jarak bebas di denah hanya yang Anda ambil dari datasheet.</p>
        <div className="s2-form-2">{n("Lebar", "widthMm", "mm", { digits: 0 })}{n("Dalam", "depthMm", "mm", { digits: 0 })}{n("Tinggi", "heightMm", "mm", { digits: 0 })}{n("Berat", "weightKg", "kg", { digits: 0 })}{n("Bebas depan", "clearFrontMm", "mm", { digits: 0 })}{n("Bebas samping", "clearSideMm", "mm", { digits: 0 })}{n("Bebas belakang", "clearBackMm", "mm", { digits: 0 })}</div>
        <p className="s2-note">Kami belum membaca persyaratan Indonesia untuk kebakaran dan ventilasi ruang baterai. Sebagai pembanding, bukan syarat di sini: NFPA 855 berlaku mulai 20 kWh lithium-ion, kelompok paling besar 50 kWh berjarak 0,9 m dari kelompok lain dan dinding, kecuali ada uji api skala besar. Minta persyaratan lokasi ke pemasok, asuransi dan ahli proteksi kebakaran.</p>
        <p className="s2-note"><Source of="fire" /></p>
      </Fold>
    </>
  );

  return (
    <Screen label="Baterai" side={<>
      {inputs}
      {battery && <Section title="Yang dipasang">
        <Row label="Unit" value={`${num(battery.count)} × ${battery.name}`} />
        <Row label="Daya lepas" value={`${num(battery.powerKw, 1)} kW`} />
        <Row label="Bisa dipakai" value={`${num(battery.usableKwh, 1)} dari ${num(battery.capacityKwh, 1)} kWh`} />
        {battery.bus === "panel-ac" && <Row label="Arus AC" value={battery.acCurrentA ? `${num(battery.acCurrentA)} A${battery.currentFromDatasheet ? "" : " (dihitung, pf 0,98)"}` : "isi tegangan"} tone={battery.acCurrentA ? undefined : "warn"} />}
        <div className="s2-actions"><button type="button" className="s2-link" onClick={() => go("sld")}>Lihat di SLD</button><button type="button" className="s2-link" onClick={() => { go("layout"); void reveal({ press: ["Kabel"] }); }}>Tandai di denah</button><button type="button" className="s2-link" onClick={() => go("boq")}>BoQ</button></div>
      </Section>}
    </>}>
      <Title sub={GOALS.find((g) => g.id === d.goal)!.hint}>Baterai</Title>
      {note && <p className="s2-note is-error" role="status">{note}</p>}
      {!load ? <><div className="s2-next"><span><b>Langkah berikutnya: unggah data beban pelanggan.</b></span></div><LoadUpload data={data} go={go} /></>
        : result.state === "ready" ? <p className="s2-batt-verdict" role="status">{verdict(result)}</p>
          : <State result={result} go={go} retry={retry} />}
      <div>
      {result.state === "ready" && result.upgrade.state !== "off" && <Row label="Tambah daya (di luar hemat dan balik modal)" value={upgradeText(result.upgrade)} tone="warn" />}
      {result.state === "ready" && <>
        <Row label="Umur baterai" value={lifeText(result.row)} />
        <Row label="Balik modal baterai" value={paybackText(result, result.row, !!d.replaceYear)} tone={result.money?.paybackYears != null ? undefined : "warn"} />
        <Row label="NPV baterai" value={npvText(result)} tone={result.money ? undefined : "warn"} />
        {!fullYear(result.measured) && <p className="s2-note is-warn">Angka rupiah di sini perkiraan: {periodText(result.measured)}.</p>}
        {warningTexts(result.study.warnings, result.study.base.warnings).map((w) => <p key={w} className="s2-note is-warn">{w}</p>)}
        <p className="s2-note">{BILL_LEAVES_OUT}</p>
      </>}
      </div>
      {load && !load.calendarYear && <NumberField label="Tahun data beban" digits={0} min={2000} max={2100} value={d.loadYear ?? NaN} hint={load.twoYears ? "Berkas memuat dua tahun kalender." : "Berkas diunggah sebelum tahun dicatat."} onCommit={(v) => set({ loadYear: Math.round(v) })} onClear={() => set({ loadYear: null })} />}
      {d.goal === "peak" && <TariffPlain golongan={golongan} demand={sourceText(d.demandSource) ? d.demandIdrPerKva : null} />}
      {study && <Days d={d} study={study} />}
      {study && <div className="s2-cols"><Results d={d} study={study} assume={assume} choose={(count) => set({ count })} sweep={sweep} measured={load?.measured ?? 0} /></div>}
    </Screen>
  );
}

type Metric = "cut" | "self" | "saving" | "payback";
function Results({ d, study, assume, choose, sweep, measured }: { measured: number; d: BatteryDesign; study: Study; assume: Assumptions | null; choose: (n: number) => void; sweep: () => void }) {
  const peak = d.goal === "peak";
  const [metric, setMetric] = useState<Metric>(peak ? "cut" : "self");
  const rows = study.rows.map((r) => {
    const s = savingOf(r, study.base, d.demandIdrPerKva, d.demandSource), capex = capexOf(d, r.count);
    const m = moneyOf(d, r, s.total, capex, assume, measured);
    return { r, s, capex, m, p: yearPeak(r), failed: r.failed.length };
  });
  const picked = rows.find((x) => x.r.count === d.count);
  // Without a fixed target the engine has nothing a day could fail against.
  const fixed = d.target.mode !== "auto";
  const values = rows.map((x) => metric === "cut" ? x.p?.cut ?? null : metric === "self" ? (x.r.selfKwh - study.base.selfKwh) / 1000 : metric === "saving" ? x.s.energy / 1e6 : x.m.money?.paybackYears ?? null);
  const names: Array<[Metric, string]> = [...(peak ? [["cut", "Puncak turun, kW"] as [Metric, string]] : []), ["self", "Dipasok baterai, MWh"], ["saving", fullYear(measured) ? "Selisih tagihan per tahun, juta Rp" : "Selisih tagihan 12 bulan (perkiraan), juta Rp"], ["payback", "Balik modal, tahun"]];
  return (
    <>
      <div>
      {peak && picked?.p && (
        <Section title="Seberapa pasti puncaknya turun">
          <p className="s2-note">{!fixed ? "Mode otomatis menghitung target baru tiap hari dari 24 jam sebelumnya, jadi tidak ada hari gagal yang bisa dihitung dan baterai lebih besar belum tentu lebih rendah puncaknya. Untuk tahu hari yang gagal, pilih target bulanan atau batas kW." : picked.failed ? `Dengan ${picked.r.count} unit, pada data beban itu target gagal dijaga di ${num(picked.failed)} hari, di ${picked.r.months.filter((m) => m.failed).map((m) => monthName(m.month)).join(", ")}. Puncak bulan dihitung dari hari terburuknya, jadi satu hari gagal bisa menghapus hemat puncak bulan itu.` : `Dengan ${picked.r.count} unit, target terjaga di semua hari pada data beban itu. Waktu lain bisa berbeda.`}</p>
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
      </div>
      <div>
      <Section title="Bandingkan ukuran" end={<button type="button" className="s2-btn" onClick={sweep} title="Menghitung 1, 2, 3, 4 dan 6 unit. Sekitar satu menit.">Cari ukuran</button>}>
        <div className="s2-toggle s2-batt-toggle" role="group" aria-label="Ukuran yang digambar">{names.map(([id, l]) => <button key={id} type="button" aria-pressed={metric === id} onClick={() => setMetric(id)}>{l}</button>)}</div>
        {metric === "payback" && values.every((v) => v === null) ? <p className="s2-note">{rows[0]?.m.gap ? `Belum bisa dihitung: ${rows[0].m.gap}.` : "Tidak ada ukuran yang balik modal sebelum umur baterai atau sistem habis."}</p>
          : values.some((v) => v !== null && v < 0) ? <p className="s2-note">Sebagian ukuran bernilai minus; lihat tabel. Minus berarti tagihan malah naik karena rugi isi dan lepas.</p>
          : <Bars label={names.find(([id]) => id === metric)![1]} height={170} labels={rows.map((x) => `${x.r.count} unit`)} values={values} format={(v) => num(v, v < 10 ? 1 : 0)} />}
        <Table label="Hasil per jumlah unit" empty="Belum ada hasil." rows={rows} rowKey={(x) => String(x.r.count)} cols={[
          { head: "Unit", cell: (x) => <><button type="button" className="s2-link" aria-pressed={d.count === x.r.count} onClick={() => choose(x.r.count)}>{num(x.r.count)} unit{d.count === x.r.count ? " (dipilih)" : ""}</button><small className="s2-batt-kwh">{num(x.r.usableKwh)} kWh</small></> },
          ...(peak ? [{ head: "Puncak tertinggi", right: true, cell: (x: (typeof rows)[number]) => (x.p ? `${num(x.p.before)} ke ${num(x.p.after)} kW` : "-") }, { head: "Hari gagal", right: true, cell: (x: (typeof rows)[number]) => (fixed ? num(x.failed) : "-") }] : []),
          { head: fullYear(measured) ? "Selisih tagihan per tahun" : "Selisih tagihan (perkiraan)", right: true, cell: (x: (typeof rows)[number]) => rupiah(x.s.energy) },
          ...(rows.some((x) => x.s.demand !== null) ? [{ head: "Biaya beban Anda", right: true, cell: (x: (typeof rows)[number]) => (x.s.demand === null ? "-" : rupiah(x.s.demand)) }] : []),
          { head: "Balik modal", right: true, cell: (x) => (x.capex === null ? "isi harga" : x.m.money === null ? "belum bisa" : x.m.money.paybackYears != null ? `${num(x.m.money.paybackYears, 1)} th` : "tidak") },
        ]} />
        <p className="s2-note">Selisih tagihan = tagihan mesin hitung tanpa baterai dikurangi dengan baterai, {fullYear(measured) ? "tahun pertama" : "12 bulan (perkiraan)"}{rows.some((x) => x.s.demand !== null) ? `. Biaya beban Anda = selisih puncak bulanan × biaya beban (kW dibaca sebagai kVA), sumber: ${d.demandSource.trim()}; balik modal memakai jumlah keduanya` : ""}. Balik modal memakai kenaikan tarif dan diskonto dari Ekonomi serta penurunan kapasitas dan akhir umur dari mesin hitung; sesudah akhir umur hemat tidak dihitung. Ini perkiraan.{d.replaceYear ? "" : " Ganti baterai tidak dimasukkan."}{d.omIdr === null ? " O&M baterai tidak dimasukkan." : ""}{d.installIdr === null ? " Biaya pemasangan tidak dimasukkan." : ""}{peak && !rows.some((x) => x.s.demand !== null) ? " Tanpa biaya beban yang bersumber, puncak yang turun tidak bernilai rupiah." : ""} Tidak ada ukuran yang kami sebut terbaik.</p>
      </Section>
      </div>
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
  const at = day ?? days.worst, date = dateOfDay(at), hours = dayOf(h, at), month = row.months.find((m) => m.month === date.month);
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
          {hours[hour].netted && <p className="s2-note">Dalam jam ini baterai mengisi dan melepas bergantian; yang digambar selisihnya.</p>}
        </div>
      </div>
      <p className="s2-note">Grafik memakai rata-rata per jam{d.goal === "peak" ? `; puncak bulanan diperiksa per ${num(study.minutes ?? 60)} menit, jadi bisa lebih tinggi dari batang di sini` : ""}. Jam setempat.</p>
    </Section>
  );
}
