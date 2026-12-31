import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { clampCapacity } from "../materials";
import { useMaterials } from "../useMaterials";
import { CheckMark } from "./ElectricalScreens";
import { download } from "./download";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { askZones, FORCES, ZONES, zoneInputs, zonesRequest, type ZoneInputs } from "./roofZones.data";
import type { ModuleId } from "./steps";
import { Cell, Fold, Row, Section, Table } from "./ui";
import { roofBlocks } from "./roof/blocks";
import { deadLoad } from "./roof/deadLoad";
import { roofSlope } from "../pv/roofPlanes";
import { ZONE_NAME, strength, type CheckKind, type Item } from "./roof/strength";
import { roofWind } from "./roof/wind";
import { openMap } from "./roof/mapState";
import { signKey, signOff } from "./roof/zoneCheck";
import type { StudioData } from "./useStudioData";

const MARK = { pass: "ok", fail: "error", not_computed: "need" } as const;
const val = (v: number | null | undefined, unit: string, digits = 0) => (typeof v === "number" ? `${num(v, digits)} ${unit}` : "-");

/** Fills the clamp's capacity, its kind and its source from the company's own datasheet; the fields stay editable. */
function OwnClamp({ set }: { set: (p: Partial<ZoneInputs>) => void }) {
  const list = useMaterials("clamp").flatMap((m) => { const c = clampCapacity(m); return c ? [{ m, ...c }] : []; });
  const [warning, setWarning] = useState("");
  if (!list.length) return null;
  return <><label className="s2-field">Isi dari data material Anda<select className="s2-select" value="" onChange={(e) => { const c = list.find((x) => x.m.id === e.target.value); if (c) { set(c.values); setWarning(c.warning); } }}><option value="">Pilih klem</option>{list.map(({ m }) => <option key={m.id} value={m.id}>{m.manufacturer} {m.model}</option>)}</select></label>{warning && <p className="s2-note is-warn" role="status">{warning}</p>}</>;
}

/** Wind on the middle, edges and corners of each roof, and whether clamps, ballast and roof take it. */
export default function RoofZones({ data, go, open, setOpen }: { data: StudioData; go: (m: ModuleId) => void; /** Held by the screen, so the list of missing inputs can open the form. */ open: boolean; setOpen: (open: boolean) => void }) {
  const { layout, design, session } = data, z = zoneInputs(layout);
  const request = useMemo(() => zonesRequest(layout, design), [layout, design]);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // Everything on screen is worked out from the design; only the load case file is the engine's.
  const found = useMemo(() => strength(design, layout), [design, layout]), air = useMemo(() => roofWind(layout, design), [layout, design]);
  const csv = () => {
    setBusy(true); setError(null);
    askZones(request!)
      .then((a) => {
        download(`Kasus beban atap ${data.project?.name ?? ""}${a.average ? " (beban klem rata-rata)" : ""}.csv`, a.load_cases_csv);
        if (a.average) setError("Server ini belum mengenal klem yang paling berat: berkasnya memuat beban klem rata-rata. Pakai angka terberat di tabel di atas.");
      }, (e: any) => setError(e?.detail?.message ?? "Berkas belum dibuat, server tidak menjawab."))
      .finally(() => setBusy(false));
  };
  const ballast = useMemo(() => roofBlocks(layout, design), [layout, design]);
  if (!request) return null;
  const load = deadLoad(design, layout), KG = 1000 / 9.80665;
  // The capacity verdict is the load summary's own, so this table, the summary and ST-001 cannot disagree.
  const roof = (id: string) => {
    const p = load.parts.find((x) => x.id === id), limit = load.capacityKnM2;
    const local = worst(id, "dead")?.ratio ?? 0;
    const status = !p || limit === null ? "not_computed" as const : p.over || local > 1 ? "fail" as const : p.knM2 === null || !z.capacitySource.trim() ? "not_computed" as const : "pass" as const;
    return { id, item: "Kapasitas atap", note: "", status, got: !p ? "-" : p.knM2 !== null ? val(p.knM2 * KG, "kg/m²", 1) : `sekurangnya ${val(p.knownKnM2 * KG, "kg/m²", 1)}`, limit: val(limit === null ? null : limit * KG, "kg/m²", 1) };
  };
  const set = (p: Partial<ZoneInputs>) => void session?.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, roofZones: { ...doc.settings?.roofZones, ...p } } }));
  const n = (key: "edgeM" | "edgeSpacingM" | "cornerSpacingM" | "clampUpliftN" | "clampShearN" | "ballastKg" | "friction" | "safety" | "sds" | "rp" | "ip", label: string, unit: string, digits: number, min: number, max: number) =>
    <NumberField label={label} unit={unit} digits={digits} min={min} max={max} value={z[key] ?? NaN} onCommit={(v) => set({ [key]: v })} onClear={() => set({ [key]: null })} />;
  const t = (key: "spacingSource" | "coefSource" | "windSource" | "capacitySource" | "clampSource" | "ballastSource" | "seismicSource" | "engineer" | "engineerNo", label: string) => <label className="s2-field">{label}<Cell value={z[key]} label={label} onCommit={(v) => set({ [key]: v.slice(0, 200) })} /></label>;
  const pick = (key: "clampBasis" | "capacityScope", label: string, options: Array<[string, string]>) => <label className="s2-field">{label}<select className="s2-select" aria-label={label} value={z[key]} onChange={(e) => set({ [key]: e.target.value })}><option value="">Belum dinyatakan</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const names = new Map((layout?.segments ?? []).map((s) => [s.id, s.name])), signed = signOff(design, layout);
  const roofs = request.scene.field_segments.map((f) => f.id);
  const wind = air.zones ? roofs.flatMap((id) => ZONES.map(([zone]) => ({ id, zone, ...air.zones![zone], count: found.rows.find((x) => x.seg === id && x.zone === zone)?.modules ?? 0 }))) : [];
  // The same support-by-support numbers as the strength map and the sheets; the worst of each roof is listed.
  const worst = (id: string, check: CheckKind) => found.rows.filter((x) => x.seg === id).reduce<Item | undefined>((a, x) => (x.worst[check] && (!a || x.worst[check]!.ratio > a.ratio) ? x.worst[check] : a), undefined);
  const row = (id: string, check: CheckKind, label: string, unit: string, digits: number) => {
    const x = worst(id, check);
    // Unknown somewhere on this roof never reads as a pass.
    const missing = found.modules.some((m) => m.seg === id && m.checks[check] !== "na" && (m.checks[check] as { need: string[] }).need.length > 0), u = unit || x?.unit || "";
    // A check no module of this roof is subject to (purlins of a concrete slab) is not an unknown.
    const mine = found.modules.filter((m) => m.seg === id), na = mine.length > 0 && mine.every((m) => m.checks[check] === "na");
    return { id, item: label, note: x?.zone ? `zona ${ZONE_NAME[x.zone]}` : "", status: na ? "na" as const : x && x.ratio > 1 ? "fail" as const : !x || missing ? "not_computed" as const : "pass" as const, got: val(x?.demand, u, digits), limit: val(x?.limit, u, digits) };
  };
  const noted = <T extends { note: string }>(x: T, more: string): T => ({ ...x, note: x.note ? `${x.note}, ${more}` : more });
  const checks = roofs.flatMap((id) => [
    roof(id),
    row(id, "down", "Beban mati dan angin tekan", "kN/m²", 3),
    row(id, "purlin", "Gording", "", 1),
    noted(row(id, "uplift", "Hisap per klem terberat", "N", 0), `${num(found.feet.filter((f) => f.seg === id).length)} titik`),
    row(id, "shear", "Geser per klem terberat", "N", 0),
    ...(load.ballasted ? [noted(row(id, "ballast", "Ballast perlu", "kg", 1), ballast?.perSeg[id] == null ? "jumlah blok belum ada" : `${num(ballast.perSeg[id]!)} blok`)] : []),
  ]);
  // Every roof has the same checks in the same order: one row per check, one column per roof.
  const byRoof = roofs.map((id) => checks.filter((x) => x.id === id)), kinds = byRoof[0] ?? [];
  const suction = wind.length ? Math.max(...wind.map((x) => x.uplift)) : 0;
  return (
    <Section title="Angin per zona, klem dan ballast" end={<span className="rz-links"><button type="button" className="s2-link" onClick={() => { openMap("strength"); go("layout"); }}>Lihat di peta</button> <button type="button" className="s2-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Tutup data" : "Isi data"}</button></span>}>
      {open && <div className="rz-form">
        <div><h3>Koefisien angin</h3>
          <table className="rz-coef"><thead><tr><th scope="col">Zona</th>{FORCES.map(([f, l]) => <th key={f} scope="col">{l}</th>)}</tr></thead><tbody>
            {ZONES.map(([k, l]) => <tr key={k}><th scope="row">{l}</th>{FORCES.map(([f, fl]) => <td key={f}><Cell label={`${l}, ${fl}`} value={z.coef[k]?.[f] == null ? "" : num(z.coef[k]![f]!, 2)} onCommit={(v) => { const x = v.trim() === "" ? null : Number(v.replace(",", ".")); if (x === null || (Number.isFinite(x) && x >= 0 && x <= 20)) set({ coef: { ...z.coef, [k]: { ...z.coef[k], [f]: x } } }); }} /></td>)}</tr>)}
          </tbody></table>
          {n("edgeM", "Lebar zona tepi", "m", 2, 0.1, 50)}
          <div className="s2-form-2">{n("edgeSpacingM", "Jarak dudukan di tepi", "m", 2, 0.2, 5)}{n("cornerSpacingM", "Jarak dudukan di sudut", "m", 2, 0.2, 5)}</div>{t("spacingSource", "Sumber jarak dudukan per zona")}{t("coefSource", "Sumber koefisien")}{t("windSource", "Sumber kecepatan angin")}
          <NumberField label="Faktor topografi Kzt" digits={2} min={1} max={3} value={z.kzt ?? NaN} onCommit={(v) => set({ kzt: v })} onClear={() => set({ kzt: null })} />
          {z.kzt === null && <button type="button" className="s2-link" onClick={() => set({ kzt: 1 })}>Tanah di sekitar datar, pakai Kzt 1,0</button>}
          <p className="s2-note">Koefisien tekanan bersih, positif, dari ahli struktur menurut SNI 1727:2020. Kecepatan angin, tinggi dan eksposur ada di <button type="button" className="s2-link" onClick={() => go("mounting")}>Struktur dan mounting</button>.</p></div>
        <div><h3>Klem dan atap</h3>{(layout?.segments ?? []).filter((s) => roofs.includes(s.id)).map((s) => { const got = roofSlope(layout, s), put = (v: number | null) => set({ slopeDeg: { ...z.slopeDeg, [s.id]: v } }); return <NumberField key={s.id} label={`Kemiringan atap, ${s.name}`} unit="°" digits={1} min={0} max={80} value={got ?? NaN} onCommit={(v) => { if (v !== got) put(v); }} onClear={() => put(null)} />; })}<OwnClamp set={set} />{n("clampUpliftN", "Kapasitas hisap klem", "N", 0, 1, 1e6)}{n("clampShearN", "Kapasitas geser klem", "N", 0, 1, 1e6)}{pick("clampBasis", "Jenis kapasitas klem", [["izin", "Kapasitas izin, dicek 0,6D + 0,6W"], ["reduksi", "Kekuatan tereduksi, dicek 0,9D + 1,0W"]])}{t("clampSource", "Sumber kapasitas klem")}{pick("capacityScope", "Isi kapasitas atap", [["mati", "Sisa kapasitas untuk beban mati saja"], ["angin", "Sisa kapasitas termasuk angin tekan"]])}{t("capacitySource", "Sumber kapasitas atap")}
          <p className="s2-note">Satu klem per dudukan. Jumlahnya dari jarak dudukan. Kapasitas atap diisi di <button type="button" className="s2-link" onClick={() => go("survey")}>Survey</button>.</p>{t("engineer", "Ahli struktur")}{t("engineerNo", "Nomor registrasi")}</div>
        <div><h3>Ballast, kalau dipakai</h3>{ballast?.fromPlan ? <>{request.scene.field_segments.map((f) => <Row key={f.id} label={`Jumlah blok, ${names.get(f.id) ?? f.id}`} value={ballast.perSeg[f.id] == null ? "belum lengkap" : num(ballast.perSeg[f.id]!)} />)}<p className="s2-note">Dari blok per alas di Layout, Perlengkapan atap. Sama dengan BoQ.</p></> : request.scene.field_segments.map((f) => <NumberField key={f.id} label={`Jumlah blok, ${names.get(f.id) ?? f.id}`} min={0} max={100000} value={z.blocks[f.id] ?? NaN} onCommit={(v) => set({ blocks: { ...z.blocks, [f.id]: v } })} onClear={() => set({ blocks: { ...z.blocks, [f.id]: null } })} />)}
          {n("ballastKg", "Berat per blok", "kg", 1, 0.1, 5000)}<div className="s2-form-2">{n("friction", "Koefisien gesek", "", 2, 0.01, 1.5)}{n("safety", "Faktor aman", "", 2, 1, 5)}</div>{t("ballastSource", "Sumber data ballast")}
          <div className="rz-three">{n("sds", "SDS", "g", 3, 0.001, 3)}{n("rp", "Rp", "", 2, 0.5, 12)}{n("ip", "Ip", "", 2, 1, 1.5)}</div>{t("seismicSource", "Sumber data gempa")}</div>
      </div>}
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
      <>
        {kinds.length > 0 && <div className="s2-table-wrap"><table className="s2-table ld-results" aria-label="Pemeriksaan per atap">
          <thead><tr><th scope="col">Yang diperiksa</th>{roofs.map((id) => <th key={id} scope="col">{names.get(id) ?? id}</th>)}</tr></thead>
          <tbody>{kinds.map((kind, k) => <tr key={kind.item}><th scope="row">{kind.item}</th>{byRoof.map((mine) => { const x = mine[k]; return <td key={x.id}>
            {x.status === "na" ? <span className="s2-dim">Tidak berlaku</span> : <CheckMark v={MARK[x.status]} />}
            {(x.got !== "-" || x.limit !== "-") && <span><b>{x.got}</b> / batas {x.limit}</span>}
            {x.note && <small>{x.note}</small>}
          </td>; })}</tr>)}</tbody>
        </table></div>}
        {found.rail.map((x) => <p key={x} className="s2-note is-warn">Susunan rel gagal. {x}</p>)}
        {found.notes.map((x) => <p key={x} className="s2-note">{x}</p>)}
        <p className="s2-note" role="status">{signed?.valid ? `Disetujui ahli struktur ${signed.signed.name} (${signed.signed.reg}) pada ${signed.signed.date}. Gugur sendiri kalau datanya berubah.` : `${signed ? `Persetujuan ${signed.signed.date} gugur karena data berubah. ` : ""}Belum disetujui ahli struktur.`}{" "}
          {!signed?.valid && z.engineer.trim() && z.engineerNo.trim() && !found.missing && !found.over && !found.rail.length && <button type="button" className="s2-link" onClick={() => set({ signed: { key: signKey(design, layout), name: z.engineer.trim(), reg: z.engineerNo.trim(), date: new Date().toLocaleDateString("id-ID") } } as Partial<ZoneInputs>)}>Catat persetujuan ahli struktur</button>}</p>
        <p className="s2-note">Berkas kasus beban memuat beban angin penuh (1,0W) pada klem dan blok yang paling berat, tanpa dikurangi beban mati. Itu beban, bukan penilaian: lolos atau tidaknya ada di tabel di atas.</p>
        <button type="button" className="s2-btn" disabled={busy} onClick={csv}><Download size={14} aria-hidden="true" />Kasus beban untuk SAP2000 atau ETABS, CSV</button>
        {wind.length > 0 && <Fold title="Tekanan angin per zona" state={`${num(ZONES.length)} zona, ${num(roofs.length)} atap, hisap terbesar ${val(suction, "Pa")}`}>
          <Table label="Tekanan angin per zona" rows={wind} rowKey={(x) => `${x.id}${x.zone}`} empty="" cols={[
          { head: "Atap", cell: (x) => names.get(x.id) ?? x.id }, { head: "Zona", cell: (x) => ZONES.find(([k]) => k === x.zone)?.[1] }, { head: "Modul", right: true, cell: (x) => num(x.count) },
          { head: "Hisap", right: true, cell: (x) => val(x.uplift, "Pa") }, { head: "Tekan", right: true, cell: (x) => val(x.down, "Pa") }, { head: "Geser", right: true, cell: (x) => val(x.shear, "Pa") }]} />
        </Fold>}
      </>
    </Section>
  );
}
