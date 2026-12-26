import { useMemo } from "react";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { takeoffOf } from "./ground";
import { mountingInputs, velocityPressure, type MountingInputs } from "./mounting";
import { moduleKg } from "./sheets";
import { DEFAULT_MEMBER, roofLoads, type MemberInputs } from "./structure";
import { surveyOf } from "./survey";
import RoofZones from "./RoofZones";
import type { ModuleId } from "./steps";
import { Card, Empty, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

interface Line { item: string; value: string | null; unit: string; from: string }
interface Check { item: string; value: string | null; limit: string | null; /** Part of the limit the added load takes, in percent. */ share: number | null; need: string }
const shareOf = (v: number | null, limit: number | null | undefined) => (v !== null && limit ? (v / limit) * 100 : null);

export default function LoadScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, session } = data;
  const mounting = mountingInputs(layout);
  const member: MemberInputs = { ...DEFAULT_MEMBER, ...((layout?.settings as any)?.member ?? {}) };
  const t = useMemo(() => takeoffOf(d.ground, d.roofPanels, mounting), [d.ground, d.roofPanels, JSON.stringify(mounting)]);
  if (!d.modules) return (
    <Screen label="Beban struktur"><Title>Beban struktur</Title>
      <Empty title="Belum ada modul" body="Beban dihitung dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />
    </Screen>
  );
  const areaM2 = d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / 1e6;
  const { kg, oneType } = moduleKg(layout, d), wind = velocityPressure(mounting), capacity = surveyOf(layout).capacityKnM2;
  const r = roofLoads({ modules: d.modules, moduleKg: kg, areaM2, takeoff: t, mounting, q: wind?.q ?? null, member });
  const save = (key: "mounting" | "member") => (p: object) => void session?.patch((doc) => ({ ...doc, settings: { ...doc.settings, [key]: { ...doc.settings?.[key], ...p } } }));
  const setMount = save("mounting") as (p: Partial<MountingInputs>) => void, setMember = save("member") as (p: Partial<MemberInputs>) => void;
  const optional = <T extends object>(set: (p: T) => void, key: keyof T, label: string, unit: string, digits: number, min: number, max: number, value: unknown) =>
    <NumberField label={label} unit={unit} digits={digits} min={min} max={max} value={(value as number | null) ?? NaN} onCommit={(v) => set({ [key]: v } as T)} onClear={() => set({ [key]: null } as T)} />;
  const on = d.ground ? "tiang" : "dudukan", rail = d.ground ? "gording" : "rel", unknown = d.ground ? "Isi data tiang di Struktur dan mounting" : "Isi jarak dudukan";
  const v = (x: number | null, digits: number) => (x === null ? null : num(x, digits));

  const loads: Line[] = [
    { item: "Luas modul", value: num(areaM2, 1), unit: "m²", from: `${num(d.modules)} modul di layout` },
    { item: "Berat modul", value: v(r.moduleDead, 3), unit: "kN/m²", from: kg === null ? (oneType ? "Berat modul tidak ada di katalog" : "Lebih dari satu tipe modul") : `${num(kg, 1)} kg per modul${d.moduleChosen ? ", katalog" : ", tipe modul belum dipilih"}` },
    { item: `Berat ${rail}`, value: v(r.railDead, 3), unit: "kN/m²", from: r.railDead === null ? `Isi berat ${rail}` : `${num(t.railM)} m × ${num(mounting.railKgPerM, 2)} kg/m, tanpa clamp` },
    { item: "Tambahan beban mati", value: v(r.dead, 3), unit: "kN/m²", from: `Modul ditambah ${rail}` },
    { item: `Beban mati per ${on}`, value: v(r.perSupportKn, 3), unit: "kN", from: t.supports === null ? unknown : `Rata-rata ${num(t.supports)} ${on}` },
    { item: "Tekanan kecepatan angin", value: v(wind?.q ?? null, 3), unit: "kN/m²", from: wind ? "SNI 1727:2020" : "Isi data angin di Struktur dan mounting" },
    { item: `Tarikan angin per ${on}`, value: v(r.upliftKn === null ? null : Math.max(0, r.upliftKn), 3), unit: "kN", from: r.upliftKn === null ? `Perlu data angin, koefisien angin, berat ${rail} dan jumlah ${on}` : `0,9 D + 1,0 W, rata-rata semua ${on}` },
  ];
  const checks: Check[] = [
    ...(d.ground ? [] : [{ item: "Beban mati terhadap kapasitas atap", value: v(r.dead, 3), limit: capacity ? `${num(capacity, 2)} kN/m²` : null, share: shareOf(r.dead, capacity), need: capacity ? "Isi berat rel" : "Isi kapasitas atap di Survey" }]),
    { item: "Tegangan lentur gording", value: r.stressMpa === null ? null : `${num(r.stressMpa, 1)} MPa`, limit: member.limitMpa ? `${num(member.limitMpa)} MPa` : null, share: shareOf(r.stressMpa, member.limitMpa), need: "Isi data gording" },
    { item: "Lendutan gording", value: r.deflectionMm === null ? null : `${num(r.deflectionMm, 1)} mm`, limit: r.deflectionLimitMm === null ? null : `${num(r.deflectionLimitMm, 1)} mm`, share: shareOf(r.deflectionMm, r.deflectionLimitMm), need: "Isi data gording" },
  ];
  const side = (
    <>
      <Section title={d.ground ? "Gording dan angin" : "Rel dan dudukan"}>
        {optional(setMount, "railKgPerM", d.ground ? "Berat gording" : "Berat rel", "kg/m", 2, 0.1, 20, mounting.railKgPerM)}
        {!d.ground && optional(setMount, "supportSpacingM", "Jarak dudukan", "m", 2, 0.2, 5, mounting.supportSpacingM)}
        {optional(setMember, "upliftCoef", d.ground ? "Koefisien angkat angin" : "Koefisien hisap atap", "", 2, 0, 5, member.upliftCoef)}
        <p className="s2-note">Koefisien dari ahli struktur, SNI 1727:2020. Data angin ada di <button type="button" className="s2-link" onClick={() => go("mounting")}>Struktur dan mounting</button>.</p>
      </Section>
      {!d.ground && <Section title="Gording di bawah rel">
        {optional(setMember, "purlinSpacingM", "Jarak antar gording", "m", 2, 0.2, 6, member.purlinSpacingM)}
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
  return (
    <Screen label="Beban struktur" side={side}>
      <Title sub={`Dihitung dari ${num(d.modules)} modul di layout`}>Beban struktur</Title>
      <div className="s2-cards">
        <Card label="Tambahan beban mati" value={v(r.dead ?? r.moduleDead, 3) ?? "-"} unit="kN/m²" note={r.dead !== null ? `Modul dan ${rail}` : r.moduleDead !== null ? `Baru modul, berat ${rail} belum diisi` : "Berat modul belum diketahui"} />
        <Card label="Berat total" value={v(r.totalKn === null ? null : (r.totalKn * 1000) / 9.80665, 0) ?? "-"} unit="kg" note={r.totalKn === null ? `Isi berat ${rail}` : `Modul dan ${rail}`} />
        <Card label={`Per ${on}`} value={v(r.perSupportKn, 3) ?? "-"} unit="kN" note={r.perSupportKn === null ? `Perlu jumlah ${on} dan berat ${rail}` : "Rata-rata, arah bawah"} />
      </div>
      <Section title="Beban"><Table label="Beban" rows={loads} rowKey={(x) => x.item} empty="" cols={[
        { head: "Beban", cell: (x) => x.item, width: "30%" }, { head: "Nilai", right: true, width: "22%", cell: (x) => <><b>{x.value ?? "-"}</b> <i className="s2-unit">{x.unit}</i></> }, { head: "Sumber", cell: (x) => x.from },
      ]} /></Section>
      {d.ground ? <p className="s2-note">Rangka, tiang dan fondasi belum diperiksa kekuatannya. Itu butuh profil baja, uji tanah dan koefisien angin dari ahli struktur.</p> : <Section title="Pemeriksaan awal"><Table label="Pemeriksaan awal" rows={checks} rowKey={(x) => x.item} empty="" cols={[
        { head: "Yang diperiksa", cell: (x) => x.item, width: "38%" }, { head: "Hasil", right: true, cell: (x) => x.value ?? "-" }, { head: "Batas", right: true, cell: (x) => x.limit ?? "-" },
        { head: "Bagian dari batas", width: "28%", cell: (x) => (x.share === null ? <span className="s2-dim">{x.need}</span> : x.share > 100 ? <CheckMark v="error" /> : `${num(x.share, 0)} % terpakai oleh PLTS`) },
      ]} />
        <p className="s2-note">Gording dianggap tertumpu sederhana dan hanya memikul tambahan dari PLTS. Beban atap yang sudah ada, beban hidup, angin dan gempa belum masuk. Kekuatan atap tetap harus dibuktikan ahli struktur.</p>
      </Section>}
      {!d.ground && <RoofZones data={data} go={go} />}
    </Screen>
  );
}
