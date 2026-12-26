import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Download } from "lucide-react";
import { whileSaving } from "../collab/busy";
import * as api from "../api";
import { OLD_DEFAULT_TARIFF, TARIFF_SOURCE } from "../tariff";
import { BatteryMoney } from "./BatterySections";
import { pvSaving, usedOf } from "./pvSaving";
import { noteAssumptions, useBattery } from "./batteryStore";
import { boqTotals, designLines, mergeBoq } from "./boq";
import { assumptionsFrom, economics, economicsCsv, type Assumptions } from "./economics";
import { useTariff } from "./useTariff";
import { parseNumber } from "./calculator";
import { download } from "./download";
import { num, rupiah } from "./format";
import { NumberField } from "./LayoutFrame";
import { reportMeta } from "./report";
import { readBoq, readEconomics } from "./stored";
import type { ModuleId } from "./steps";
import { Bars, Card, Empty, Row, Screen, Section, Title, WarningList } from "./ui";
import type { StudioData } from "./useStudioData";
import type { Warning } from "./warnings";

const FIELDS: Array<{ key: Exclude<keyof Assumptions, "replaced">; label: string; unit: string; digits: number; min: number; max: number }> = [
  { key: "tariffIdr", label: "Tarif listrik", unit: "Rp/kWh", digits: 2, min: 1, max: 100000 },
  { key: "escalationPct", label: "Kenaikan tarif", unit: "%/thn", digits: 2, min: 0, max: 50 },
  { key: "discountRatePct", label: "Tingkat diskonto", unit: "%", digits: 2, min: 0, max: 100 },
  { key: "omPct", label: "O&M", unit: "% capex", digits: 2, min: 0, max: 50 },
  { key: "degradationPct", label: "Degradasi modul", unit: "%/thn", digits: 2, min: 0, max: 20 },
  { key: "lifetimeYears", label: "Umur sistem", unit: "tahun", digits: 0, min: 5, max: 35 },
];

/** Asked here, stored where Kalkulator daya keeps it. */
function TariffAsk({ missing, save }: { missing: "golongan" | "daya"; save: (p: { tariffGroup?: string; installedKva?: number }) => Promise<boolean> }) {
  const [bad, setBad] = useState(false);
  const commit = async (text: string) => {
    const v = text.trim(), kva = parseNumber(v);
    if (!v || (missing === "daya" && !(kva > 0))) return;
    setBad(!(await save(missing === "daya" ? { installedKva: kva } : { tariffGroup: v })));
  };
  return (
    <label className="s2-field">{missing === "daya" ? "Daya sambung PLN, kVA" : "Golongan tarif PLN, misalnya I-3 atau B-2"}
      <input className="s2-input" onBlur={(x) => void commit(x.target.value)} onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()} />
      {bad && <span className="s2-note is-error" role="alert">Belum tersimpan. Coba lagi.</span>}
    </label>
  );
}

/** Below this no plant can be built; it is a price in millions, or a slip. */
const MIN_CAPEX_KWP = 1_000_000;

export default function EconomicsScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const id = data.project?.id ?? null, kwp = data.design.dcKwp, energy = data.forReport, pr = reportMeta(data.layout).pr;
  const [a, setA] = useState<Assumptions | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const latest = useRef<Assumptions | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let live = true;
    latest.current = null; setA(null); setFailed(false); setNote(null);
    if (id) readEconomics(id).then((d) => { if (live) setA(latest.current = assumptionsFrom(d)); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [id, tick]);
  // Money is always computed from the energy on screen; the stored energy is only a copy for the old page and the report.
  const save = (p: Partial<Assumptions>) => {
    if (!id || !latest.current) return;
    const next = latest.current = { ...latest.current, ...p };
    // The kVArh price typed as an energy price reads as the old automatic one.
    if (next.tariffIdr === OLD_DEFAULT_TARIFF) next.tariffIdr = null;
    setA(next);
    noteAssumptions(id, next);
    queue.current = queue.current.then(async () => {
      let ok = false;
      for (const wait of [0, 2, 5, 15]) {
        if (wait) { setNote({ text: "Belum tersimpan. Mencoba lagi otomatis.", bad: true }); await new Promise((done) => setTimeout(done, wait * 1000)); }
        if (latest.current !== next) return; // A newer value is waiting behind this one.
        ok = await whileSaving(async () => !!(await api.saveProjectEconomics(id, { ...next, tariffIdr: next.tariffIdr ?? 0, capacityKwp: kwp ?? 0, annualKwh: Math.round(energy?.p50Kwh ?? 0) })));
        if (ok) break;
      }
      if (latest.current === next) setNote(ok ? { text: "Tersimpan" } : { text: "Belum tersimpan. Periksa koneksi atau izin, lalu ubah lagi.", bad: true });
    });
  };
  const fromBoq = async () => {
    if (!id) return;
    const stored = await readBoq(id).catch(() => null);
    if (!stored) return setNote({ text: "BoQ belum bisa dibuka. Coba lagi.", bad: true });
    // The battery is its own money line, so it stays out of the PV capex.
    const t = boqTotals(mergeBoq(designLines(data.design, data.layout), stored).filter((r) => !r.id.startsWith("sync-batt-")));
    if (t.beforeTax > 0) save({ capexIdr: Math.round(t.beforeTax) });
    else setNote({ text: "Belum ada harga di BoQ.", bad: true });
  };
  const use = data.selfUse, battery = useBattery(data);
  const tariff = useTariff(data.project, data.layout, data.engineResult), pln = tariff.pln;
  const saving = energy && a ? pvSaving({ annualKwh: energy.p50Kwh, ...usedOf(use, energy, data.load), typed: a.tariffIdr, pln, battery: battery.result }) : null;
  const ok = saving?.state === "ok" ? saving : null, engine = !!ok?.engine, withBattery = battery.result.state !== "none";
  const price = a && ok ? { ...a, tariffIdr: ok.rate } : null;
  const e = useMemo(() => (energy && price ? economics(energy.p50Kwh, price, ok?.share) : null), [energy, a, ok?.share, ok?.rate]);
  // LCOE is what a kWh costs to make, so it needs no selling price.
  const lcoe = e?.lcoe ?? (energy && a ? economics(energy.p50Kwh, { ...a, tariffIdr: 0 }, use?.share).lcoe : null);
  if (!energy || !a) return (
    <Screen label="Ekonomi"><Title>Ekonomi</Title>
      {failed ? <Empty title="Asumsi belum bisa dibuka" body="Server tidak menjawab atau sesi berakhir. Tidak ada yang diubah." action={<button type="button" className="s2-btn" onClick={() => setTick((n) => n + 1)}>Coba lagi</button>} />
        : data.energyStatus === "loading" || (energy && !a) ? <Empty title="Menyiapkan hitungan" body="Menunggu energi tahunan dari simulasi." />
        : <Empty title="Ekonomi butuh energi tahunan" body="Hemat tagihan dihitung dari energi P50 dan tarif listrik." action={<button type="button" className="s2-btn is-primary" onClick={() => go("energy")}>Buka Energi</button>} />}
    </Screen>
  );
  const capex = a.capexIdr > 0, last = e?.years[e.years.length - 1];
  const missing = saving && saving.state !== "ok" ? saving.why : null;
  const need: Warning[] = [
    ...(capex ? [] : [{ id: "capex", level: "missing" as const, title: "Capex belum diisi", body: "NPV, IRR, payback dan LCOE menunggu angka ini." }]),
    ...(capex && kwp && a.capexIdr / kwp < MIN_CAPEX_KWP ? [{ id: "capex-low", level: "note" as const, title: `Capex hanya ${rupiah(a.capexIdr / kwp)} per kWp`, body: "Terlalu kecil untuk sebuah PLTS, jadi payback dan IRR di sini tidak bisa dipakai. Periksa angkanya." }] : []),
    ...(pr.mode === "manual" ? [{ id: "pr", level: "note" as const, title: `Energi memakai PR manual ${num(pr.pct, 1)} %`, body: `Dasar: ${pr.basis}. Diatur di Laporan.`, action: { label: "Buka Laporan", to: "report" as ModuleId } }] : []),
    // With zero export the engine has already taken off what the load could not use.
    ...(use || (energy.exportCutKwh && !data.load) ? [] : [data.load ? { id: "load", level: "note" as const, title: "Beban belum dicocokkan dengan energi", body: energy.source === "engine" ? "Hasil Hitung dijalankan sebelum data beban ini. Hitung ulang supaya hemat memakai porsi yang benar-benar terpakai." : "Hemat belum ditampilkan sampai data beban dicocokkan dengan energi." }
      : { id: "load", level: "missing" as const, title: "Profil beban belum ada", body: "Hemat dihitung seolah semua energi terpakai sendiri. Kalau ada yang diekspor, hemat sebenarnya lebih kecil.", action: { label: "Unggah data beban", to: "calculator" as ModuleId } }]),
    ...(data.conditionSaved || energy.source === "engine" ? [] : [{ id: "loss", level: "note" as const, title: "Energi memakai rugi bawaan", body: "Angka hemat ikut berubah setelah kondisi rugi diisi.", action: { label: "Lihat rugi-rugi", to: "energy" as ModuleId } }]),
  ];
  const side = (
    <>
      <WarningList items={need} go={go} />
      <Section title="Cara menghitung">
        <p className="s2-note">{engine || withBattery ? "Hemat tahun pertama = tagihan mesin hitung tanpa PLTS dikurangi dengan PLTS. Tahun berikutnya mengikuti kenaikan tarif dan degradasi modul." : use ? `Hemat = energi P50 × ${num(use.share * 100, 1)} % yang terpakai sendiri × tarif tahun itu. Energi yang diekspor dinilai Rp 0.` : "Hemat = energi P50 × tarif tahun itu."} O&M adalah persen capex dan naik bersama tarif. Pajak, pinjaman dan penggantian inverter belum dihitung. LCOE tidak didiskonto.</p>
      </Section>
      <button type="button" className="s2-btn is-wide" onClick={() => download(`Ekonomi ${data.project?.name ?? ""}.csv`, `${economicsCsv(e!)}
"Dasar hemat: ${ok!.basis.replace(/"/g, "'")}"`)} disabled={!e}><Download size={14} aria-hidden="true" />Unduh arus kas CSV</button>
    </>
  );
  return (
    <Screen label="Ekonomi" side={side}>
      <div className="s2-cols">
        <div>
          <Title sub={`Dari energi P50 ${num(energy.p50Kwh / 1000, 1)} MWh${use ? `, ${num(use.usedKwh / 1000, 1)} MWh terpakai sendiri${ok ? "," : ""}` : ""}${ok ? " " : ""}${ok ? (engine ? "hemat dari tagihan mesin hitung; tarif rata di Asumsi tidak dipakai" : `dan tarif Rp ${num(ok.rate, 2)}/kWh`) : ", dasar hemat belum ada"}.`}>Ekonomi</Title>
          {a.replaced && price && !engine && a.tariffIdr === null && <p className="s2-note is-warn" role="status">Hemat dihitung ulang dengan {ok!.basis}. Angka lama Rp 1.114,74 adalah tarif kVArh, bukan tarif energi.</p>}
          {!e ? <>
            <div className="s2-big"><b>-</b><span>{saving?.state === "pending" ? "hemat tagihan sedang dihitung" : "hemat tagihan belum bisa dihitung"}: {missing}</span></div>
            {!withBattery && pln && pln.rate === null && pln.missing !== "tabel" && <TariffAsk key={pln.missing} missing={pln.missing} save={tariff.save} />}
            {withBattery && <p className="s2-note"><button type="button" className="s2-link" onClick={() => go("battery")}>Buka Baterai</button></p>}
            {!withBattery && pln?.rate === null && pln.missing === "tabel" && <p className="s2-note"><button type="button" className="s2-link" onClick={() => setEditing(true)}>Isi tarif listrik</button></p>}
          </> : <>
          <div className="s2-big"><b key={Math.round(e.years[0].savings / 1e6)} className="s2-tick">{rupiah(e.years[0].savings)}</b><span>hemat tagihan PLTS, tahun pertama</span></div>
          <p className="s2-note">Dasar hemat: {ok!.basis}.</p>
          <Section title="Hemat kumulatif" end={<span className="s2-unit">Rp miliar</span>}>
            <Bars label="Hemat kumulatif per tahun dalam miliar rupiah" tickEvery={5} labels={e.years.map((y) => String(y.year))} values={e.years.map((y) => y.cumulativeSavings / 1e9)} format={(v) => num(v, v < 10 ? 2 : 1)} />
          </Section>
          <p className="s2-note">{capex ? e.paybackYears !== null ? `Capex ${rupiah(a.capexIdr)} kembali di tahun ke-${num(Math.ceil(e.paybackYears))}. Arus kas bersih ${num(last!.year)} tahun ${rupiah(last!.cumulativeNet)}.` : `Capex ${rupiah(a.capexIdr)} belum kembali dalam ${num(last!.year)} tahun.` : "Titik kembali modal muncul setelah capex diisi."}</p>
          </>}
        </div>
        <div className="s2-stack">
          <Section title="Kelayakan investasi">
            <div className="s2-cards is-4">
              <Card label="NPV" value={e ? rupiah(e.npv) : "-"} />
              <Card label="IRR" value={e ? num(e.irrPct, 1) : "-"} unit="%" />
              <Card label="Payback" value={e ? num(e.paybackYears, 1) : "-"} unit="tahun" />
              <Card label="LCOE" value={num(lcoe)} unit="Rp/kWh" />
            </div>
          </Section>
          <BatteryMoney data={data} go={go} pvCapex={a.capexIdr} />
          <div className={`s2-capex ${capex ? "is-set" : ""}`}>
            <b>{capex ? `Capex ${rupiah(a.capexIdr)}` : "Isi capex untuk menghitung kelayakan"}</b>
            <p>Isi biaya per kWp, dikalikan {num(kwp, 1)} kWp, atau ambil jumlah dari BoQ sebelum PPN.</p>
            <div>
              <NumberField label="Capex per kWp" unit="Rp/kWp" min={MIN_CAPEX_KWP} max={1e9} hint="Tulis rupiah penuh, misalnya 9.500.000 atau 9,5 jt." value={capex && kwp ? a.capexIdr / kwp : NaN} onCommit={(v) => kwp && save({ capexIdr: Math.round(v * kwp) })} onClear={() => save({ capexIdr: 0 })} />
              <button type="button" className="s2-btn" onClick={() => void fromBoq()}><ArrowRight size={14} aria-hidden="true" />Ambil dari BoQ</button>
            </div>
          </div>
          <Section title="Asumsi" end={<button type="button" className="s2-link" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Selesai" : "Ubah"}</button>}>
            {editing ? <div className="s2-form-2 s2-swap-in">{FIELDS.map((f) => <NumberField key={f.key} label={f.label} unit={f.unit} digits={f.digits} min={f.min} max={f.max} value={a[f.key] ?? NaN} onCommit={(v) => save({ [f.key]: v })} {...(f.key === "tariffIdr" && { hint: "Kosongkan untuk mengikuti tarif golongan.", onClear: () => save({ tariffIdr: null }) })} />)}</div>
              : <div>{FIELDS.map((f) => <Row key={f.key} label={f.label} value={(f.key === "tariffIdr" ? a.tariffIdr ?? pln?.rate : a[f.key]) == null ? "belum diketahui" : `${num((a[f.key] ?? pln!.rate)!, (a[f.key] ?? pln!.rate)! % 1 ? 2 : 0)} ${f.unit}`} />)}</div>}
          </Section>
          <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? (withBattery ? "Tarif listrik di atas tidak dipakai selama hemat dihitung dari tagihan mesin hitung." : a.tariffIdr !== null ? "Tarif diisi sendiri." : `Tarif mengikuti golongan. Sumber: ${TARIFF_SOURCE}. Belum termasuk PBJT dan PPN.`)}</p>
        </div>
      </div>
    </Screen>
  );
}
