// In the roof equipment pane: the walkway and edge checks, ballast, and the access ladder.
import type { LayoutSession } from "../../collab/session";
import { NumberField } from "../LayoutFrame";
import { TextField } from "../SurveyScreen";
import { Fold, Row } from "../ui";
import { num } from "../format";
import { ZONE_LABEL, ballastPlan, type Zone } from "./ballast";
import { LADDER_TYPES, climbM, ladderNear, ladderOf, ladderSpots, laddersOf, putLadder } from "./ladder";
import { useState } from "react";
import RulesPreset from "./RulesPreset";
import { findings, ruleGaps, rulesOf, type RuleNumber } from "./rules";
import { zoneInputs } from "../roofZones.data";

interface Props { session: LayoutSession | null; layout: any; ground: boolean; supports: Array<{ x: number; y: number }> }
export default function RoofExtras({ session, layout, ground, supports }: Props) {
  const put = (key: string, patch: object) => void session?.patch((d) => ({ ...d, settings: { ...d.settings, [key]: { ...d.settings?.[key], ...patch } } }));
  const r = rulesOf(layout), found = findings(layout, supports), gaps = ruleGaps(layout), waived = Object.keys(r.waived ?? {}).length, z = zoneInputs(layout), b = layout?.settings?.ballast, plan = ground ? null : ballastPlan(layout, supports), l = ladderOf(layout), ladders = laddersOf(layout);
  const rule = (key: RuleNumber, label: string, unit: string, max: number) =>
    <NumberField label={label} unit={unit} digits={2} min={0.01} max={max} value={r[key] ?? NaN} onCommit={(v) => put("rules", { [key]: v })} onClear={() => put("rules", { [key]: undefined })} />;
  const climb = climbM(layout), spots = ladderSpots(layout);
  const [spot, setSpot] = useState(0), here = spots[spot] ?? spots[0];
  return (
    <>
      <Fold title="Periksa jalur dan tepi" alert={found.length > 0} state={found.length ? `${found.length} dilanggar` : !Object.keys(r).some((k) => k !== "source") ? "Belum diisi" : gaps.length ? "Belum lengkap" : waived ? `${num(waived)} atap dikecualikan` : "Sesuai"}>
        <RulesPreset session={session} layout={layout} />
        <div className="s2-form-2">
          {rule("edgeM", "Modul dari tepi atap", "m", 20)}
          {rule("pathM", "Lebar jalur", "m", 10)}
          {rule("maxArrayM", "Panjang blok modul", "m", 200)}
          {rule("maxWidthM", "Lebar blok modul", "m", 200)}
          {rule("reachM", "Paling jauh dari jalur", "m", 100)}
          {rule("skylightM", "Bebas skylight", "m", 20)}
          {rule("hatchM", "Bebas akses naik", "m", 20)}
          {rule("wallM", "Bebas dinding api", "m", 20)}
          {rule("fallM", "Jalan orang dari tepi", "m", 20)}
          {rule("parapetSafeMm", "Parapet dianggap aman", "mm", 3000)}
          {!ground && rule("padEdgeM", "Alas dari tepi", "m", 10)}
        </div>
        <TextField label="Sumber aturan" value={r.source ?? ""} onCommit={(v) => put("rules", { source: v })} />
        <label className="s2-field">Penutup dan insulasi atap<select className="s2-input" value={r.combust ?? ""} onChange={(e) => put("rules", { combust: e.target.value || undefined })}><option value="">Belum diketahui</option><option value="tidak">Tidak bisa terbakar</option><option value="ya">Bisa terbakar</option></select></label>
        {r.combust && <TextField label="Sumber data bahan atap" value={r.combustSource ?? ""} onCommit={(v) => put("rules", { combustSource: v })} />}
        <p className="s2-note">Isi dari konsultan K3 atau asuransi. Belum ditemukan aturan Indonesia untuk jalur di atap, jadi tidak ada angka bawaan.</p>
        {found.map((f) => <p key={f.code} className="s2-note is-warn" role="status">{f.text}</p>)}
        {(layout?.segments ?? []).filter((s: any) => s.visible !== false && (found.length > 0 || r.waived?.[s.id])).map((s: any) => <TextField key={s.id} label={`Alasan bila ${s.name.split(" (")[0]} sengaja dikecualikan`} value={r.waived?.[s.id] ?? ""} onCommit={(v) => put("rules", { waived: { ...r.waived, [s.id]: v.trim().slice(0, 200) } })} />)}
        {Object.keys(r).some((k) => k !== "source") && gaps.map((g) => <p key={g} className="s2-note is-warn">{g}</p>)}
        {!found.length && !gaps.length && <p className="s2-note">Tidak ada yang melanggar angka di atas.</p>}
      </Fold>
      {!ground && <Fold title="Pemberat (atap datar)" state={plan ? (plan.blocks === null ? "Belum lengkap" : `${num(plan.blocks)} blok`) : "Belum diisi"}>
        <div className="s2-form-2">
          {(Object.keys(ZONE_LABEL) as Zone[]).filter((k) => z.edgeM || k === "interior").map((k) => (
            <NumberField key={k} label={z.edgeM ? `Blok per alas, ${ZONE_LABEL[k].toLowerCase()}` : "Blok per alas"} unit="blok" min={0} max={40} value={b?.per?.[k] ?? NaN}
              onCommit={(v) => put("ballast", { per: { ...b?.per, [k]: Math.round(v) } })} onClear={() => put("ballast", { per: { ...b?.per, [k]: undefined } })} />
          ))}
          <NumberField label="Berat per blok" unit="kg" digits={1} min={1} max={200} value={z.ballastKg ?? NaN} onCommit={(v) => put("roofZones", { ballastKg: v })} onClear={() => put("roofZones", { ballastKg: null })} />
        </div>
        <TextField label="Alas pelindung membran" value={b?.pad ?? ""} onCommit={(v) => put("ballast", { pad: v })} />
        {plan ? <><Row label="Alas" value={num(plan.bases.length)} /><Row label="Blok" value={plan.blocks === null ? "belum lengkap" : num(plan.blocks)} />{plan.missing.map((m) => <p key={m} className="s2-note is-warn">{m}.</p>)}<p className="s2-note">Jumlah ini dipakai di BoQ, cek angin dan beban. Denahnya di Gambar, lembar PV-008.</p></>
          : <p className="s2-note">Isi jumlah blok dari ahli struktur. Posisi alas mengikuti dudukan di Struktur dan mounting.</p>}
      </Fold>}
      <Fold title="Tangga akses" state={ladders.length ? `${ladders.length} di denah` : "Belum ada"}>
        <label className="s2-field">Jenis<select className="s2-input" value={l.type ?? ""} onChange={(e) => put("ladder", { type: e.target.value || undefined })}><option value="">Belum dipilih</option>{Object.entries(LADDER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <div className="s2-form-2">
          <NumberField label="Tinggi naik" unit="m" digits={2} min={0.5} max={100} value={l.heightM ?? climb ?? NaN} onCommit={(v) => put("ladder", { heightM: v })} onClear={() => put("ladder", { heightM: undefined })} />
          <NumberField label="Lebar" unit="mm" min={200} max={1500} value={l.widthMm ?? NaN} onCommit={(v) => put("ladder", { widthMm: v })} onClear={() => put("ladder", { widthMm: undefined })} />
          <NumberField label="Jarak anak tangga" unit="mm" min={100} max={500} value={l.rungMm ?? NaN} onCommit={(v) => put("ladder", { rungMm: v })} onClear={() => put("ladder", { rungMm: undefined })} />
          <NumberField label="Di atas atap" unit="mm" min={100} max={2000} value={l.topMm ?? NaN} onCommit={(v) => put("ladder", { topMm: v })} onClear={() => put("ladder", { topMm: undefined })} />
        </div>
        {here && <>
          <label className="s2-field">Tempat tangga<select className="s2-input" value={spot} onChange={(e) => setSpot(Number(e.target.value))}>{spots.map((s, i) => <option key={i} value={i}>{s.label}</option>)}</select></label>
          <button type="button" className="s2-btn is-wide" disabled={ladderNear(layout, here)} onClick={() => void session?.patch((d) => putLadder(d, here, `ladder-${Date.now()}`))}>{ladderNear(layout, here) ? "Sudah ada tangga di situ" : "Taruh tangga di tengah sisi ini"}</button>
        </>}
        <Row label="Tangga di denah" value={num(ladders.length)} />
        <p className="s2-note">Bisa juga klik kanan di dekat tepi atap, lalu Taruh tangga di sini. Geser atau hapus di Gambar, bagian titik di denah.</p>
        {ladders.length > 0 && <button type="button" className="s2-link" onClick={() => void session?.patch((d) => { const sitePins = { ...d.sitePins }; delete sitePins[ladders[ladders.length - 1].id]; return { ...d, sitePins }; })}>Hapus tangga terakhir</button>}
      </Fold>
    </>
  );
}
