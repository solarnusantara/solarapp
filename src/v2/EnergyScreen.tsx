import { useState } from "react";
import { MONTHS, isNum, num, signedPct } from "./format";
import type { ModuleId } from "./steps";
import { NumberField } from "./LayoutFrame";
import { LOSS_FIELDS, type Losses } from "./losses";
import { Bars, Empty, Metric, Row, Screen, Section, Title, WarningList } from "./ui";
import type { StudioData } from "./useStudioData";

export default function EnergyScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const [showZero, setShowZero] = useState(false);
  const [editing, setEditing] = useState(false);
  const { energy: e, energyStatus, warnings, design } = data;
  const side = (
    <>
      <Section title="Nilai P">
        {e?.pValues.map((p) => <Row key={p.p} label={`P${p.p}`} value={isNum(p.kwh) ? `${num(p.kwh / 1000, 1)} MWh` : "Perlu data"} tone={isNum(p.kwh) ? undefined : "warn"} />) ?? <p className="s2-note">Muncul setelah energi dihitung.</p>}
        {e && isNum(e.sigmaPct) && <p className="s2-note">Ketidakpastian {num(e.sigmaPct, 1)} %. {e.sigmaSource}.</p>}
      </Section>
      <WarningList items={warnings} go={(m) => (m === "energy" ? setEditing(true) : go(m))} />
      <Section title="Ekonomi">
        <p className="s2-note">Hemat tagihan, payback dan LCOE dihitung dari energi P50 ini.</p>
        <button type="button" className="s2-btn is-wide" onClick={() => go("economics")}>Buka Ekonomi</button>
      </Section>
    </>
  );
  if (!e) return (
    <Screen label="Energi" side={side}>
      <Title>Energi</Title>
      {energyStatus === "loading" ? <Empty title="Menghitung energi" body="Simulasi per jam selama satu tahun sedang berjalan." />
        : energyStatus === "error" ? <Empty title="Simulasi tidak selesai" body="Server simulasi atau data cuaca tidak menjawab. Desain Anda tetap tersimpan." action={<button type="button" className="s2-btn" onClick={data.retry}>Coba lagi</button>} />
        : <Empty title="Energi belum bisa dihitung" body={!design.modules ? "Gambar modul di layout lebih dulu." : "Isi lokasi proyek lebih dulu."} action={<button type="button" className="s2-btn is-primary" onClick={() => go(design.modules ? "location" : "layout")}>{design.modules ? "Isi lokasi" : "Buka Layout"}</button>} />}
    </Screen>
  );
  const isZero = (x: number) => Math.abs(x) < 0.05;
  const zeros = e.losses.filter((l) => isZero(l.deltaPct)).length;
  const rows = showZero ? e.losses : e.losses.filter((l) => !isZero(l.deltaPct));
  return (
    <Screen label="Energi" side={side}>
      <div className="s2-cols">
        <div>
          <Title sub={`${e.engineLabel}, cuaca ${e.weather}.`}>Energi</Title>
          <div className="s2-big"><b>{num(e.p50Kwh / 1000, 1)}</b><span>MWh per tahun, P50</span></div>
          <div className="s2-metrics">
            <Metric label="Yield" value={num(e.specificYield, e.source === "engine" ? 1 : 0)} unit="kWh/kWp" />
            <Metric label="PR" value={num(e.prPct, 1)} unit="%" />
            <Metric label="POA" value={num(e.poa, 0)} unit="kWh/m²" />
          </div>
          <Section title="Energi per bulan" end={<span className="s2-unit">MWh</span>}>
            <Bars label="Energi per bulan dalam MWh" labels={MONTHS} values={e.monthlyKwh.map((v) => (v === null ? null : v / 1000))} format={(v) => num(v, 1)} />
          </Section>
        </div>
        <Section title="Rugi-rugi" end={e.source === "hourly" ? <button type="button" className="s2-link" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Selesai" : "Ubah asumsi"}</button> : <span className="s2-unit">% dari tahap sebelumnya</span>}>
          {editing && e.source === "hourly" && <LossForm data={data} />}
          <div className="s2-losses" role="table" aria-label="Rugi-rugi energi">
            {rows.map((l) => (
              <div role="row" key={l.key}><span role="cell">{l.label}</span><b role="cell">{signedPct(l.deltaPct)}</b><small role="cell" className={l.assumed ? "is-warn" : undefined}>{l.source}</small></div>
            ))}
            <div role="row" className="is-total"><span role="cell">Total terhadap POA</span><b role="cell">{isNum(e.totalLossPct) ? signedPct(-e.totalLossPct) : "-"}</b><small role="cell">100 % dikurangi PR</small></div>
          </div>
          {zeros > 0 && <button type="button" className="s2-link" onClick={() => setShowZero((v) => !v)}>{showZero ? "Sembunyikan" : "Tampilkan"} {zeros} tahap bernilai 0 %</button>}
        </Section>
      </div>
    </Screen>
  );
}

/** Saved in the project, so everybody works with the same energy. */
function LossForm({ data }: { data: StudioData }) {
  const { losses, session } = data;
  const [note, setNote] = useState<string | null>(null);
  const store = async (p: Losses) => {
    const now: Losses = Object.fromEntries([...losses.own].map((k) => [k, (losses.condition as any)[k]]));
    const ok = session?.doc ? await session.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, losses: { ...(doc.settings?.losses ?? now), ...p } } })) : false;
    setNote(ok ? "Tersimpan di proyek. Energi dihitung ulang." : session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  const all = Object.fromEntries(LOSS_FIELDS.map(({ key }) => [key, (losses.condition as any)[key]])) as Losses;
  return (
    <div className="s2-loss-form">
      <div className="s2-form-3">{LOSS_FIELDS.map((f) => <NumberField key={f.key} label={f.label} unit="%" digits={2} min={0} max={f.max} value={(losses.condition as any)[f.key] ?? NaN} onCommit={(v) => void store({ [f.key]: v })} />)}</div>
      {losses.own.size < LOSS_FIELDS.length || losses.onlyHere ? <button type="button" className="s2-btn" onClick={() => void store(all)}>{losses.onlyHere ? "Simpan nilai ini ke proyek" : "Pakai semua nilai ini untuk proyek"}</button> : null}
      <p className="s2-note" role="status">{note ?? "Satu nilai untuk setahun penuh. Tersimpan di proyek dan dipakai semua orang."}</p>
    </div>
  );
}
