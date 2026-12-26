import { useMemo, useState } from "react";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { takeoffOf } from "./ground";
import { mountingInputs, velocityPressure, type MountingInputs } from "./mounting";
import { moduleKg } from "./sheets";
import { DEFAULT_MEMBER, roofLoads, type MemberInputs } from "./structure";
import { surveyOf } from "./survey";
import { purlinPitch, setPitch } from "./roof/facts";
import RoofZones from "./RoofZones";
import { zoneInputs } from "./roofZones.data";
import { strength } from "./roof/strength";
import { roofUplift } from "./roofUplift";
import { deadLoad, loadWarnings, worstPart } from "./roof/deadLoad";
import { signOff } from "./roof/zoneCheck";
import { mountingRows } from "./mountingRows";
import { loadVerdict } from "./loadVerdict";
import LoadGaps from "./LoadGaps";
import type { ModuleId } from "./steps";
import { Card, Empty, Fold, NotSigned, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

interface Line { item: string; value: string | null; unit: string; from: string }
interface Check { item: string; value: string | null; limit: string | null; /** Part of the limit the added load takes, in percent. */ share: number | null; need: string }
const shareOf = (v: number | null, limit: number | null | undefined) => (v !== null && limit ? (v / limit) * 100 : null);

export default function LoadScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, session } = data;
  const mounting = mountingInputs(layout);
  const member: MemberInputs = { ...DEFAULT_MEMBER, ...((layout?.settings as any)?.member ?? {}) };
  const t = useMemo(() => takeoffOf(d.ground, d.roofPanels, mounting), [d.ground, d.roofPanels, JSON.stringify(mounting)]);
  // Purlins of a roof are worked by the one strength check, so this screen, the map and the sheets agree.
  const found = useMemo(() => strength(d, layout), [d, layout]), purlin = found.purlin;
  const [open, setOpen] = useState(false);
  if (!d.modules) return (
    <Screen label="Beban struktur"><Title>Beban struktur</Title>
      <Empty title="Belum ada modul" body="Beban dihitung dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />
    </Screen>
  );
  const areaM2 = d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / 1e6;
  const { kg, oneType } = moduleKg(layout, d), zi = zoneInputs(layout), flat = velocityPressure(mounting), capacity = surveyOf(layout).capacityKnM2;
  // The pressure the zone checks use: with the topographic factor once it is confirmed.
  const wind = flat && { ...flat, q: flat.q * (d.ground ? 1 : zi.kzt ?? 1) };
  const uplift = roofUplift(layout, d.ground);
  const load = deadLoad(d, layout), warnings = d.ground ? [] : loadWarnings(load), worst = worstPart(load);
  // Weights of every part, and the heaviest roof: the same numbers the zone table and ST-001 print.
  const complete = load.parts.every((p) => p.totalKg !== null), known = load.parts.reduce((n, p) => n + p.knownKg, 0), heaviest = complete ? worst?.knM2 ?? null : null;
  const ballastKg = load.parts.some((p) => p.ballast?.kg === null) ? null : load.parts.reduce((n, p) => n + (p.ballast?.kg ?? 0), 0);
  const hardwareKg = load.parts.reduce((n, p) => n + p.clampKg + p.supportKg, 0);
  const pitch = purlinPitch(layout), putPitch = (mm: number | undefined) => void session?.patch((doc: any) => setPitch(doc, mm));
  const r = roofLoads({ modules: d.modules, moduleKg: kg, areaM2, takeoff: t, mounting, q: wind?.q ?? null, member: d.ground ? { ...member, upliftCoef: uplift.from === "none" ? null : uplift.high } : { ...member, upliftCoef: uplift.from === "none" ? null : uplift.high, purlinSpacingM: pitch.mm === null ? null : pitch.mm / 1000 }, purlinDead: heaviest });
  const save = (key: "mounting" | "member") => (p: object) => void session?.patch((doc) => ({ ...doc, settings: { ...doc.settings, [key]: { ...doc.settings?.[key], ...p } } }));
  const setMount = save("mounting") as (p: Partial<MountingInputs>) => void, setMember = save("member") as (p: Partial<MemberInputs>) => void;
  const optional = <T extends object>(set: (p: T) => void, key: keyof T, label: string, unit: string, digits: number, min: number, max: number, value: unknown) =>
    <NumberField label={label} unit={unit} digits={digits} min={min} max={max} value={(value as number | null) ?? NaN} onCommit={(v) => set({ [key]: v } as T)} onClear={() => set({ [key]: null } as T)} />;
  const on = d.ground ? "tiang" : "dudukan", rail = d.ground ? "gording" : "rel", unknown = d.ground ? "Isi data tiang di Struktur dan mounting" : "Isi jarak dudukan";
  const v = (x: number | null, digits: number) => (x === null ? null : num(x, digits));

  const listed = mountingRows(d, layout).loads;
  // Said on this very screen, so it does not send the reader to itself.
  const also = (item: string, as = item): Line[] => listed.filter((x) => x.item === item).map((x) => ({ ...x, item: as, from: x.from.replace(/, di Beban struktur$/, "") }));
  const pressure = listed.find((x) => x.item === "Tekanan kecepatan angin");
  const loads: Line[] = [
    { item: "Luas modul", value: num(areaM2, 1), unit: "m²", from: `${num(d.modules)} modul di layout` },
    ...also("Berat modul", "Berat modul total"),
    { item: "Berat modul", value: v(r.moduleDead, 3), unit: "kN/m²", from: kg === null ? (oneType ? "Berat modul tidak ada di katalog" : "Lebih dari satu tipe modul") : `${num(kg, 1)} kg per modul${d.moduleChosen ? ", katalog" : ", tipe modul belum dipilih"}` },
    { item: `Berat ${rail}`, value: v(r.railDead, 3), unit: "kN/m²", from: r.railDead === null ? `Isi berat ${rail}` : `${num(t.railM)} m × ${num(mounting.railKgPerM, 2)} kg/m, tanpa clamp` },
    ...(hardwareKg ? [{ item: "Berat clamp dan dudukan", value: num(hardwareKg), unit: "kg", from: "Berat per buah dari Data lapangan × jumlah" }] : []),
    ...(load.ballasted ? [{ item: "Berat pemberat", value: ballastKg === null ? null : num(ballastKg), unit: "kg", from: ballastKg === null ? "Belum lengkap: jumlah blok atau berat per blok" : "Jumlah blok × berat per blok" }] : []),
    { item: "Tambahan beban mati, atap terberat", value: v(heaviest, 3), unit: "kN/m²", from: heaviest === null ? `Belum lengkap${worst && worst.knownKg ? `, sekurangnya ${num(worst.knownKnM2, 3)} kN/m²` : ""}` : load.parts.length > 1 ? `Blok ${worst!.label}, semua berat di atas` : "Semua berat di atas" },
    { item: `Beban mati per ${on}`, value: v(r.perSupportKn, 3), unit: "kN", from: t.supports === null ? unknown : `Rata-rata ${num(t.supports)} ${on}` },
    ...also("Beban mati per tiang"),
    { item: "Tekanan kecepatan angin", value: v(wind?.q ?? null, 3), unit: "kN/m²", from: !wind ? "Isi data angin di Struktur dan mounting" : !d.ground && zi.kzt !== null && zi.kzt !== 1 ? `${pressure!.from}, ${pressure!.value} kN/m² sebelum Kzt ${num(zi.kzt, 2)}` : pressure!.from },
    { item: `Tarikan angin per ${on}`, value: v(r.upliftKn === null ? null : Math.max(0, r.upliftKn), 3), unit: "kN", from: r.upliftKn === null ? (uplift.from === "none" ? uplift.need : `Perlu data angin, berat ${rail} dan jumlah ${on}`) : `0,9 D + 1,0 W, rata-rata semua ${on}${uplift.from === "zones" ? `, koefisien zona terbesar ${num(uplift.high, 2)} di seluruh atap` : ""}` },
    ...["Hisap angin di atap", "Kapasitas atap", "Gaya angin di meja", "Daya dukung tanah"].flatMap((item) => also(item)),
  ];
  // The same line for the pull of the wind also names Beban struktur when coefficients are missing.
  for (const x of loads) x.from = x.from.replace(/, di Beban struktur$/, "");
  const stress = d.ground ? r.stressMpa : purlin?.stress ?? null, sag = d.ground ? r.deflectionMm : purlin?.sag ?? null, sagLimit = d.ground ? r.deflectionLimitMm : purlin?.sagLimit ?? null;
  const checks: Check[] = [
    ...(d.ground ? [] : [{ item: "Beban mati terhadap kapasitas atap", value: heaviest !== null ? v(heaviest, 3) : worst?.over ? `sekurangnya ${num(worst.knownKnM2, 3)}` : null, limit: capacity && zi.capacitySource.trim() ? `${num(capacity, 2)} kN/m²` : null, share: shareOf(heaviest ?? (worst?.over ? worst.knownKnM2 : null), capacity), need: !capacity ? "Isi kapasitas atap di Survey" : !zi.capacitySource.trim() ? "Isi sumber kapasitas atap" : "Beban belum lengkap" }]),
    { item: "Tegangan lentur gording", value: stress === null ? null : `${num(stress, 1)} MPa`, limit: member.limitMpa ? `${num(member.limitMpa)} MPa` : null, share: shareOf(stress, member.limitMpa), need: "Isi data gording dan data angin" },
    { item: "Lendutan gording", value: sag === null ? null : `${num(sag, 1)} mm`, limit: sagLimit === null ? null : `${num(sagLimit, 1)} mm`, share: shareOf(sag, sagLimit), need: "Isi data gording dan data angin" },
  ];
  const side = (
    <>
      <Section title={d.ground ? "Gording dan angin" : "Rel dan dudukan"}>
        {optional(setMount, "railKgPerM", d.ground ? "Berat gording" : "Berat rel", "kg/m", 2, 0.1, 20, mounting.railKgPerM)}
        {!d.ground && optional(setMount, "supportSpacingM", "Jarak dudukan", "m", 2, 0.2, 5, mounting.supportSpacingM)}
        {uplift.from !== "zones" && optional(setMember, "upliftCoef", d.ground ? "Koefisien angkat angin" : "Koefisien hisap atap", "", 2, 0, 5, member.upliftCoef)}
        <p className="s2-note">{uplift.from === "zones" ? "Koefisien hisap diambil dari tabel zona di bawah." : "Koefisien dari ahli struktur, SNI 1727:2020."} Data angin ada di <button type="button" className="s2-link" onClick={() => go("mounting")}>Struktur dan mounting</button>.</p>
      </Section>
      {!d.ground && <Section title="Gording di bawah rel">
        {d.ground ? optional(setMember, "purlinSpacingM", "Jarak antar gording", "m", 2, 0.2, 6, member.purlinSpacingM)
          : <NumberField label="Jarak antar gording" unit="m" digits={3} min={0.2} max={12} value={pitch.mm === null ? NaN : pitch.mm / 1000} onCommit={(v) => putPitch(Math.round(v * 1000))} onClear={() => putPitch(undefined)} />}
        {!d.ground && pitch.conflict && <p className="s2-note is-warn">Tersimpan dua kali dan berbeda. {pitch.conflict.map((mm, i) => <button key={mm} type="button" className="s2-link" onClick={() => putPitch(mm)}>Pakai {num(mm / 1000, 2)} m ({i ? "isian lama" : "Data lapangan"}) </button>)}</p>}
        {optional(setMember, "purlinSpanM", "Bentang gording", "m", 2, 0.5, 20, member.purlinSpanM)}
        <div className="s2-form-2">
          {optional(setMember, "wCm3", "Modulus W", "cm³", 1, 0.1, 5000, member.wCm3)}
          {optional(setMember, "iCm4", "Inersia I", "cm⁴", 1, 0.1, 100000, member.iCm4)}
          <NumberField label="Modulus E" unit="MPa" min={1000} max={400000} value={member.eMpa} onCommit={(eMpa) => setMember({ eMpa })} />
          {optional(setMember, "limitMpa", "Batas lentur", "MPa", 0, 1, 1000, member.limitMpa)}
        </div>
        <NumberField label="Batas lendutan, bentang dibagi" min={60} max={1000} value={member.deflection} onCommit={(deflection) => setMember({ deflection })} />
      </Section>}
    </>
  );
  const verdict = loadVerdict(d, layout), signed = !!signOff(d, layout)?.valid;
  const beyond = checks.some((x) => x.share !== null && x.share > 100);
  const filled = loads.filter((x) => x.value !== null).length;
  const numbers = (
    <>
      <div className="s2-cards">
        <Card label="Tambahan beban mati" value={v(heaviest ?? (worst && worst.knownKg ? worst.knownKnM2 : null), 3) ?? "-"} unit="kN/m²" note={heaviest !== null ? (load.parts.length > 1 ? `Atap terberat, blok ${worst!.label}` : `Modul, ${rail}${load.ballasted ? " dan pemberat" : ""}`) : "Belum lengkap, baru yang diketahui"} />
        <Card label="Berat total" value={v(complete ? known : null, 0) ?? "-"} unit="kg" note={complete ? `Modul, ${rail}${hardwareKg ? ", clamp, dudukan" : ""}${load.ballasted ? ", pemberat" : ""}` : "Ada berat yang belum diisi"} />
        <Card label={`Per ${on}`} value={v(r.perSupportKn, 3) ?? "-"} unit="kN" note={r.perSupportKn === null ? `Perlu jumlah ${on} dan berat ${rail}` : "Rata-rata, arah bawah"} />
      </div>
      <Table label="Beban" rows={loads} rowKey={(x) => x.item} empty="" cols={[
        { head: "Beban", cell: (x) => x.item, width: "30%" }, { head: "Nilai", right: true, width: "22%", cell: (x) => <><b>{x.value ?? "-"}</b> <i className="s2-unit">{x.unit}</i></> }, { head: "Sumber", cell: (x) => x.from },
      ]} />
    </>
  );
  return (
    <Screen label="Beban struktur" side={side}>
      <Title sub={`Dihitung dari ${num(d.modules)} modul di layout`} end={signed ? undefined : <NotSigned>Belum disetujui ahli struktur</NotSigned>}>Beban struktur</Title>
      {warnings.map((w) => <p key={w} className="s2-note is-error" role="alert">{w}</p>)}
      <p className={`ld-verdict is-${verdict.tone}`} role="status">{verdict.text}</p>
      <LoadGaps gaps={verdict.gaps} data={data} go={go} openForm={() => setOpen(true)} pitch={pitch} />
      {d.ground ? <>
        <p className="s2-note">Rangka, tiang dan fondasi belum diperiksa kekuatannya. Itu butuh profil baja, uji tanah dan koefisien angin dari ahli struktur.</p>
        <Section title="Beban">{numbers}</Section>
      </> : <RoofZones data={data} go={go} open={open} setOpen={setOpen} />}
      {(d.ground || !d.coords) && <p className="s2-note">Belum disetujui ahli struktur.</p>}
      {!d.ground && <>
        <p className="s2-note">Gording dianggap tertumpu sederhana dan hanya memikul beban dari PLTS: berat array, angin tekan dan hisap angin. Beban atap yang sudah ada, beban hidup dan gempa belum masuk. Kekuatan atap tetap harus dibuktikan ahli struktur.</p>
        <Fold title="Angka beban dan pemeriksaan gording" state={`${beyond ? "Ada yang melewati batas; " : ""}${num(filled)} dari ${num(loads.length)} angka terisi`} alert={beyond}>
          {numbers}
          <Table label="Pemeriksaan awal" rows={checks} rowKey={(x) => x.item} empty="" cols={[
            { head: "Yang diperiksa", cell: (x) => x.item, width: "38%" }, { head: "Hasil", right: true, cell: (x) => x.value ?? "-" }, { head: "Batas", right: true, cell: (x) => x.limit ?? "-" },
            { head: "Bagian dari batas", width: "28%", cell: (x) => (x.share === null ? <span className="s2-dim">{x.need}</span> : x.share > 100 ? <CheckMark v="error" /> : `${num(x.share, 0)} % terpakai oleh PLTS`) },
          ]} />
        </Fold>
      </>}
    </Screen>
  );
}
