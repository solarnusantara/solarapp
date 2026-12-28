import { conversionOf } from "./mlpe";
import { useEffect, useState } from "react";
import { MONTHS, isNum, num, signedPct } from "./format";
import type { ModuleId } from "./steps";
import { NumberField } from "./LayoutFrame";
import { LOSS_FIELDS, type Losses } from "./losses";
import OverrideForm from "./OverrideForm";
import { sharedOverrides, withConditions } from "../reports/shared";
import { mountingTypeOf, type ConditionSetSettings } from "../gisSolarService";
import { Bars, Empty, Metric, Row, Screen, Section, Title, WarningList } from "./ui";
import type { StudioData } from "./useStudioData";
import ActualProduction from "./ActualProduction";
import WeatherEffect from "./WeatherEffect";
import { BatteryEnergy } from "./BatterySections";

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
      {data.selfUse && data.load && <Section title="Terhadap beban">
        <Row label="Terpakai sendiri" value={`${num(data.selfUse.usedKwh / 1000, 1)} MWh, ${num(data.selfUse.share * 100, 1)} %`} />
        <Row label="Diekspor" value={`${num(data.selfUse.exportKwh / 1000, 1)} MWh`} />
        <Row label="Beban yang ditutup surya" value={`${num(data.selfUse.covered * 100, 1)} %`} />
        <p className="s2-note">Per jam, dari {data.load.name}, {num(data.load.kwh / 1000, 0)} MWh setahun. Dasarnya energi P50{data.forReport !== e ? " dengan PR laporan" : ""}.</p>
      </Section>}
      <WarningList items={warnings} go={(m) => (m === "energy" ? setEditing(true) : go(m))} />
      <Section title="Ekonomi">
        <p className="s2-note">Hemat tagihan, payback dan LCOE dihitung dari energi P50 ini.</p>
        <button type="button" className="s2-btn is-wide" onClick={() => go("economics")}>Buka Ekonomi</button>
      </Section>
    </>
  );
  const conv = conversionOf(design);
  if (!e) return (
    <Screen label="Energi" side={side}>
      <Title>Energi</Title>
      {energyStatus === "loading" ? <Empty title="Menghitung energi" body="Simulasi per jam selama satu tahun sedang berjalan." />
        : energyStatus === "error" ? <Empty title="Simulasi tidak selesai" body="Server simulasi atau data cuaca tidak menjawab. Desain Anda tetap tersimpan." action={<button type="button" className="s2-btn" onClick={data.retry}>Coba lagi</button>} />
        : conv.kind === "unknown" && design.modules ? <Empty title="Energi belum bisa dihitung" body={`Lengkapi datasheet: ${conv.missing.map((m) => m.text).join(", ")}.`} action={<button type="button" className="s2-btn is-primary" onClick={() => go("string")}>Isi datasheet</button>} />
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
          {data.forReport && data.forReport !== e && <p className="s2-note">Layar ini hasil simulasi. Laporan dan Ekonomi memakai PR manual {num(data.forReport.prPct, 1)} %, yaitu {num(data.forReport.p50Kwh / 1000, 1)} MWh per tahun.</p>}
          <Section title="Energi per bulan" end={<span className="s2-unit">MWh</span>}>
            <Bars label="Energi per bulan dalam MWh" labels={MONTHS} values={e.monthlyKwh.map((v) => (v === null ? null : v / 1000))} format={(v) => num(v, 1)} />
          </Section>
          <BatteryEnergy data={data} go={go} />
          <ActualProduction key={data.project?.id} data={data} energy={e} />
          <WeatherEffect data={data} />
        </div>
        <Section title="Rugi-rugi" end={<button type="button" className="s2-link" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>{editing ? "Selesai" : "Ubah asumsi"}</button>}>
          {editing && <LossForm data={data} engine={e.source === "engine"} />}
          <div className="s2-losses" role="table" aria-label="Rugi-rugi energi">
            {rows.map((l) => (
              <div role="row" key={l.key}><span role="cell">{l.label}</span><b role="cell">{signedPct(l.deltaPct)}</b><small role="cell" className={l.assumed ? "is-warn" : undefined}>{l.source}</small></div>
            ))}
            <div role="row" className="is-total"><span role="cell">Total terhadap POA</span><b role="cell">{isNum(e.totalLossPct) ? signedPct(-e.totalLossPct) : "-"}</b><small role="cell">100 % dikurangi PR</small></div>
          </div>
          {e.notes?.map((t) => <p key={t} className="s2-note">{t}</p>)}
          {zeros > 0 && <button type="button" className="s2-link" onClick={() => setShowZero((v) => !v)}>{showZero ? "Sembunyikan" : "Tampilkan"} {zeros} tahap bernilai 0 %</button>}
        </Section>
      </div>
    </Screen>
  );
}

/** Saved in the project, so everybody works with the same energy. */
function LossForm({ data, engine }: { data: StudioData; engine: boolean }) {
  const { losses, session, design, project } = data;
  const [note, setNote] = useState<string | null>(null);
  const [soilingRec, setSoilingRec] = useState<{
    recommendedSoilingPct: number;
    pm25AvgUgM3: number;
    pm10AvgUgM3: number;
    rainDays5mmPerYear: number;
    hsuRawPct: number;
  } | null>(null);

  useEffect(() => {
    const lat = Number(project?.lat);
    const lng = Number(project?.lng);
    const tilt = Number.isFinite(design.tilt) ? design.tilt : 10;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    let cancelled = false;
    fetch(`/api/design/sim/soiling?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&tilt_deg=${tilt.toFixed(1)}`, {
      credentials: "same-origin",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.ok && Number.isFinite(d.recommendedSoilingPct)) setSoilingRec(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [project?.lat, project?.lng, design.tilt]);
  const patch = async (f: (doc: any) => any) => {
    const ok = session?.doc ? await session.patch(f) : false;
    setNote(ok ? "Tersimpan di proyek. Energi dihitung ulang." : session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  const store = (p: Losses) => {
    const now: Losses = Object.fromEntries([...losses.own].map((k) => [k, (losses.condition as any)[k]]));
    return patch((doc) => ({ ...doc, settings: { ...doc.settings, losses: { ...(doc.settings?.losses ?? now), ...p } } }));
  };
  const mounting = mountingTypeOf(losses.condition, design.ground, design.tilt);
  const mount = (rackingType: ConditionSetSettings["rackingType"]) => patch((doc) => {
    const next = withConditions(doc, { ...losses.condition, rackingType }, {});
    return { ...doc, settings: { ...doc.settings, conditions: next.settings.conditions } };
  });
  const all = Object.fromEntries(LOSS_FIELDS.map(({ key }) => [key, (losses.condition as any)[key]])) as Losses;
  return (
    <div className="s2-loss-form">
      {soilingRec && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "8px 10px",
            marginBottom: 8,
            borderRadius: 6,
            background: "#0d1b12",
            border: "1px solid #22402c",
            fontSize: 11.5,
          }}
        >
          <span style={{ color: "#9fb3a6" }}>
            Saran debu dari <strong style={{ color: "#b8f36b" }}>Open-Meteo + HSU</strong>:{" "}
            <strong style={{ color: "#edf5ef" }}>{num(soilingRec.recommendedSoilingPct, 2)}%</strong>{" "}
            (PM2.5 {num(soilingRec.pm25AvgUgM3, 1)} · PM10 {num(soilingRec.pm10AvgUgM3, 1)} µg/m³ · {soilingRec.rainDays5mmPerYear} hr hujan ≥5 mm · HSU {num(soilingRec.hsuRawPct, 2)}%)
          </span>
          <button
            type="button"
            className="s2-btn"
            style={{ padding: "4px 9px", fontSize: 11, borderColor: "rgba(184, 243, 107, 0.45)", color: "#b8f36b" }}
            onClick={() => void store({ soilingFlatPct: Number(soilingRec.recommendedSoilingPct.toFixed(2)) })}
          >
            Pakai {num(soilingRec.recommendedSoilingPct, 2)}%
          </button>
        </div>
      )}
      <div className="s2-form-3">{LOSS_FIELDS.map((f) => <NumberField key={f.key} label={f.label} unit="%" digits={2} min={0} max={f.max} value={(losses.condition as any)[f.key] ?? NaN} onCommit={(v) => void store({ [f.key]: v })} />)}</div>
      {losses.own.size < LOSS_FIELDS.length || losses.onlyHere ? <button type="button" className="s2-btn" onClick={() => void store(all)}>{losses.onlyHere ? "Simpan nilai ini ke proyek" : "Pakai semua nilai ini untuk proyek"}</button> : null}
      <label className="s2-field"><span>Pemasangan, untuk suhu modul</span>
        <select className="s2-select" value={mounting} disabled={design.ground} onChange={(x) => void mount(x.target.value as ConditionSetSettings["rackingType"])}>
          <option value="flush">Rapat dengan atap</option><option value="tilted">Rangka miring di atap</option>{design.ground && <option value="ground">Di atas tanah</option>}
        </select></label>
      {engine ? <p className="s2-note">Hasil Hitung memakai angka saat dijalankan. Setelah angka di sini diubah, energi memakai simulasi per jam sampai dihitung ulang.</p> : <>
      <p className="s2-note">Isi yang di bawah hanya kalau ada hasil uji, kontrak, atau datasheet. Kosong berarti ikut simulasi.</p>
      <OverrideForm value={sharedOverrides(session?.doc) ?? {}} onSave={(o) => void patch((doc) => ({ ...doc, settings: { ...doc.settings, lossOverrides: o } }))} />
      </>}
      <p className="s2-note" role="status">{note ?? "Satu nilai untuk setahun penuh. Tersimpan di proyek dan dipakai semua orang."}</p>
    </div>
  );
}
