// The grid study on paper: the same study, diagram and verdicts as the screen. A sheet cannot word an unknown as a
// pass, and says on every page whether an engineer has signed what it shows.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { beside, num } from "../format";
import { diagram, twoLines, type Diagram, type Show } from "../grid/diagram";
import { GRID_CODE, MV_CAP_MVA, TDD_MAX_PCT, THDV_MAX_PCT, V_MAX_PCT, V_MIN_PCT, VH_MAX_PCT } from "../grid/limits";
import { requirements, type ReqState } from "../grid/require";
import { caseVerdict, faultVerdict, orderVerdict, studyOf, totalVerdicts, type Study } from "../grid/study";
import { VERDICT, atMost } from "../grid/verdict";
import { loadOf } from "../load";
import { GROUPS, STUDY_GROUPS, filled, type Gap, type SiteKey } from "../siteData";
import { capacityClass } from "./classes";
import { FRAME, FULL_W, STRIP_X, TITLE, notes, table } from "./frame";
import type { MoreSheet } from "./more";
import { Pen } from "./pen";

export const UNCHECKED = "Hasil hitung sonus.studio, belum diperiksa ahli";

/** Where the program's own studies stand, for the list of documents the utility asks for. */
export function gridStates(d: StudioDesign, layout: SavedLayout | null): Partial<Record<"short" | "flow" | "harm", ReqState>> {
  const all = requirements(studyOf(d, layout), d.site, d.dcKwp ?? 0, !!loadOf(layout));
  return Object.fromEntries(all.filter((r) => r.id === "short" || r.id === "flow" || r.id === "harm").map((r) => [r.id, r.state]));
}

interface Head { id: string; no: string; title: string; type: string; missing?: Gap[] }
type T = { title: string; head: string[]; widths: number[]; rows: string[][] };
export type Paged = (o: Head, t: T, after?: (p: Pen, y: number) => void, afterRows?: number) => MoreSheet[];


const AREA = { x: FRAME.x0 + 6, y: 20, w: STRIP_X - FRAME.x0 - 14, h: 212 };

/** Leaves of the network on one sheet; a larger plant continues on the next. */
const LEAVES = 8;
/** Top down, as a single line is read on paper: a bus is a horizontal bar, a feeder a vertical line. */
function drawNet(p: Pen, view: Diagram, from: number) {
  const to = from + LEAVES - 0.25, shown = Math.min(LEAVES, view.rows - from), sp = Math.min(75, AREA.w / Math.max(1, shown));
  const levels = Math.max(1, view.cols - 1), pitch = Math.min(44, (AREA.h - 22) / levels);
  const x = (r: number) => AREA.x + (AREA.w - sp * shown) / 2 + 16 + (r - from) * sp, y = (c: number) => AREA.y + c * pitch;
  const at = new Map(view.nodes.map((n) => [n.id, n]));
  for (const e of view.edges) {
    if (e.row < from || e.row > to) continue;
    const ex = x(e.row), y0 = y(at.get(e.from)?.col ?? e.col - 1), y1 = y(e.col), mid = y0 + pitch * 0.5, [name, rest] = twoLines(e.name), w = sp - 6;
    p.line("KABEL_AC", [ex, y0], [ex, y1]);
    if (e.dir) { const a = e.dir * 1.8, ay = y1 - 4; p.line("KABEL_AC", [ex - 1.3, ay - a], [ex, ay + a]); p.line("KABEL_AC", [ex, ay + a], [ex + 1.3, ay - a]); }
    p.text(ex + 3, mid + 5.5, name, { h: 2.1, w });
    p.text(ex + 3, mid + 9.2, e.value, { h: 2.4, b: true, w });
    if (rest) p.text(ex + 3, mid + 12.7, rest, { h: 2.1, w });
  }
  for (const n of view.nodes) {
    if (n.to < from || n.row > to) continue;
    const first = x(Math.max(n.row, from)), last = x(Math.min(n.to, to)), ny = y(n.col), fail = n.verdict === "gagal" ? VERDICT.gagal.toUpperCase() : "";
    if (n.kind === "inverter") {
      const half = Math.min(15, sp / 2 - 1);
      p.box("INVERTER", first - half, ny, half * 2, 13, "#fff");
      p.text(first, ny + 5, n.ids.length > 1 ? `${n.ids.length} inverter` : n.label, { h: 2.6, a: "m", b: true, w: half * 2 - 2 });
      p.text(first, ny + 10, n.value, { h: 2.3, a: "m", w: half * 2 - 2 });
      if (fail) p.text(first, ny + 17, fail, { h: 2.1, a: "m", b: true });
      continue;
    }
    if (n.kind === "source") p.circle("SIMBOL", first, ny, 3, "#fff");
    else p.box("BUSBAR", first - 7, ny - 0.6, last - first + 14, 1.2, "solid");
    const w = last - first + sp - 6;
    p.text(first + 4, ny + 5, n.label, { h: 2.8, b: true, w });
    p.text(first + 4, ny + 9, n.value, { h: 2.4, w });
    let line = ny + 12.8;
    if (n.busbar) { p.text(first + 4, line, n.busbar.text, { h: 2.2, w }); line += 3.6; }
    if (fail) p.text(first + 4, line, fail, { h: 2.1, b: true, w });
  }
}

/** Every value the study used that a person typed, with where it comes from. */
function inputs(d: StudioDesign, many: boolean): string[][] {
  // Only what this arrangement of transformers reads.
  const ctx = { ground: false, many, cls: 3 as const };
  const site = d.site, keys: SiteKey[] = ["trafoKva", "trafoUkPct", "iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "lvmdpM", "lvmdpBusA", "earthing", "exportKw", "meter"];
  return [...GROUPS, ...STUDY_GROUPS].flatMap((g) => g.fields.filter((f) => (STUDY_GROUPS.includes(g) || keys.includes(f.key)) && (!f.when || f.when(ctx)) && filled(site, f.key))
    .map((f) => [f.label, `${f.kind === "number" ? num(site[f.key] as number, f.digits ?? 0) : String(site[f.key])}${f.unit ? ` ${f.unit}` : ""}`, f.key === "harmSpectrum" ? site.harmSource ?? "Sumber belum diisi" : g.from]))
    .filter((r, i, all) => all.findIndex((x) => x[0] === r[0]) === i);
}

/** The signature of a qualified electrical engineer, filled from the sign-off or left to be signed. */
function signature(p: Pen, y: number, s: Study, doc: unknown): number {
  const sign = s.signed;
  y = table(p, STRIP_X, y, 102, { title: "Diperiksa ahli teknik tenaga listrik", widths: [0.36, 0.64], head: ["Isian", ""], rows: [["Nama", sign?.name ?? ""], ["No. sertifikat", sign?.no ?? ""], ["Tanggal", sign?.at ?? ""], ["Paraf", ""]] }, 5) + 3;
  return notes(p, y, "Status", [sign ? `Diperiksa ${sign.name}. Berlaku untuk hasil di lembar ini.` : `${UNCHECKED}.`, ...(s.findings.length ? [`Ada ${s.findings.length} hasil yang melewati batas.`] : []), ...(s.lapsed ? ["Tanda tangan sebelumnya gugur karena hasil berubah."] : []), ...(doc ? [`Kajian terlampir yang dipakai: ${String(doc)}.`] : [])]);
}

export function gridSheets(d: StudioDesign, layout: SavedLayout | null, paged: Paged): MoreSheet[] {
  const cls = capacityClass(d.dcKwp ?? 0);
  if (d.ground || cls < 2) return [];
  const s = studyOf(d, layout);
  if (!s) return [];
  const site = d.site, out: MoreSheet[] = [], input = inputs(d, s.net.many);
  const page = (o: Head, pen: Pen): MoreSheet => ({ ...o, scale: null, missing: o.missing ?? [], pen });
  // An attached study is quoted only while it is for this design.
  const attached = (k: "docShort" | "docFlow" | "docHarmonics" | "docStability") => (site.docFor?.[k] === s.key ? site[k] : undefined);
  const drawing = (o: Head, show: Show, doc: unknown, side: (p: Pen, y: number) => void) => {
    const view = diagram(s, show, LEAVES);
    for (let from = 0, k = 0; from < view.rows; from += LEAVES, k++) {
      const p = new Pen();
      drawNet(p, view, from);
      side(p, signature(p, 16, s, doc));
      out.push(page(k ? { ...o, id: `${o.id}-${k + 1}`, no: `${o.no}-${k + 1}`, title: `${o.title}, lanjutan`, missing: [] } : o, p));
    }
  };
  const gaps = (kind: "fault" | "flow" | "harm") => [...s.basis[kind].gaps];
  const open = (list: Gap[]) => (list.length ? [`${VERDICT.belum} lolos. Yang kurang atau masih dianggap: ${list.map((g) => g.text).join("; ")}.`] : []);

  // Short circuit ----------------------------------------------------------------------------------
  const scGaps = [...gaps("fault"), ...s.open.filter((x) => /I(cu|cw|pk)Ka$/.test(x.key ?? ""))], scHead = { id: "grid-short", no: "EL-008", title: "Analisis hubung singkat", type: "Perhitungan", missing: scGaps };
  drawing(scHead, { fault: true }, attached("docShort"), (p, y) => notes(p, y, "Cara hitung", [
    "IEC 60909: I\"k3 = c·Un / (√3·|Zk|), c = 1,05 (sumber 20 kV 1,10); satu fase minimum dengan c = 0,95 dan penghantar pada suhu akhir gangguan.",
    "Inverter sebagai sumber arus sebesar arus gangguan datasheetnya, ditambahkan di tiap titik tegangan rendah.",
    "Trafo: uk dari data isian, dengan koreksi K_T atas reaktansi per unit. Puncak: ip = κ·√2·I\"k.", ...open(scGaps), ...s.assumed.filter((a) => a.startsWith("PLN hanya memberi")), ...(s.scComplete ? [] : ["Tanda ≥: belum termasuk kontribusi inverter."]), ...s.notCovered.filter((x) => !/spektrum|Beban trafo/.test(x))]));
  const ka = (v: number | null | undefined, d = 2, ...limits: Array<number | undefined>) => (v == null ? "-" : beside(v, d, ...limits));
  out.push(...paged({ ...scHead, id: "grid-short-t", no: "EL-008-T", title: "Hubung singkat per titik", missing: [] }, {
    title: "Arus hubung singkat per titik (kA)", widths: [0.19, 0.08, 0.09, 0.08, 0.08, 0.08, 0.07, 0.07, 0.07, 0.19], head: ["Titik", "|Zk| (mΩ)", "I\"k3", "Inverter", "I\"k1 min", "Puncak ip", "Icu", "Icw", "Ipk", "Hasil"],
    rows: s.net.nodes.filter((n) => n.kind !== "source").map((n) => {
      const b = s.sc?.get(n.id), ik = b?.ik3 ?? null, panel = n.kind === "main" || n.kind === "acdb", low = n.kind !== "mv" && ik !== null;
      return [n.label, low ? num(Math.hypot(b!.z.r, b!.z.x) * 1000, 2) : "-", ik === null ? (n.kind === "mv" ? "-" : VERDICT.belum) : `${s.scComplete || n.kind === "mv" ? "" : "≥ "}${beside(ik, 2, n.icuKa, n.icwKa)}`, low ? ka(b!.inverters) : "-", ka(b?.ik1), ka(b?.ip, 2, n.ipkKa), ka(n.icuKa, 1), ka(n.icwKa, 1), ka(n.ipkKa, 1),
        panel ? VERDICT[faultVerdict(n, b, s.basis.fault)] : n.kind === "mv" && s.mvMva !== null ? `${VERDICT[atMost(s.mvMva, MV_CAP_MVA, s.basis.fault)]} (${beside(s.mvMva, 0, MV_CAP_MVA)} dari ${MV_CAP_MVA} MVA)` : "-"];
    }),
  }, (p, y) => table(p, FRAME.x0 + 4, y, 250, { title: "Data masukan", widths: [0.36, 0.3, 0.34], head: ["Data", "Nilai", "Sumber"], rows: input }), input.length + 3));

  // Load flow --------------------------------------------------------------------------------------
  const noon = s.cases.find((c) => c.id === "siang")!, flowGaps = gaps("flow");
  const flowHead = { id: "grid-flow", no: "EL-009", title: "Kajian aliran daya", type: "Perhitungan", missing: flowGaps };
  drawing(flowHead, { flow: noon.flow, range: noon.range }, attached("docFlow"), (p, y) => {
    y = notes(p, y, "Gambar", [`${noon.label}. Panah searah daya aktif.`, ...open(flowGaps)]);
    notes(p, y, "Cara dan batas", ["Jaringan radial, backward/forward sweep, tiga fase seimbang. Tiap kasus dinilai pada tegangan sumber tertinggi dan terendah.", `Tegangan ${V_MIN_PCT} sampai ${V_MAX_PCT} % (${GRID_CODE.title}, ${GRID_CODE.clause}).`, "Kabel, trafo dan busbar paling besar 100 % dari kemampuannya.", ...s.notCovered.filter((x) => !/spektrum|gangguan|500 MVA/.test(x))]);
  });
  const cell = (c: Study["cases"][number], id: string) => {
    const r = c.range?.get(id);
    if (!r) return ["belum", "belum"];
    const v = (x: number) => beside(x, 1, V_MIN_PCT, V_MAX_PCT);
    return [r.vMax - r.vMin > 0.05 ? `${v(r.vMin)}-${v(r.vMax)}` : v(r.vMax), r.loadingPct === null ? "-" : beside(r.loadingPct, 0, 100)];
  };
  const w = 0.8 / (s.cases.length * 2);
  const summary = s.cases.map((c) => {
    const f = c.flow, verdict = VERDICT[caseVerdict(c, s.basis.flow)];
    if (!f) return [c.label, "-", "-", "-", "-", verdict];
    return [c.label, num(f.loadKw, 0), num(f.invKw, 0), f.exchangeKw < 0 ? `ekspor ${num(-f.exchangeKw, 0)}` : `impor ${num(f.exchangeKw, 0)}`, num(f.lossKw, 1), c.converged ? verdict : `${verdict}: tidak konvergen`];
  });
  out.push(...paged({ ...flowHead, id: "grid-flow-t", no: "EL-009-T", title: "Aliran daya per kasus", missing: [] }, {
    title: "Tegangan (% nominal, terendah-tertinggi) dan beban (% kemampuan) per titik", widths: [0.2, ...s.cases.flatMap(() => [w, w])], head: ["Titik", ...s.cases.flatMap((c) => [`V ${c.short}`, "Beban"])],
    rows: s.net.nodes.map((n) => [n.label, ...s.cases.flatMap((c) => cell(c, n.id))]),
  }, (p, y) => {
    y = table(p, FRAME.x0 + 4, y, 250, { title: "Ringkasan kasus", widths: [0.34, 0.11, 0.11, 0.15, 0.09, 0.2], head: ["Kasus", "Beban (kW)", "PLTS (kW)", "PLN (kW)", "Rugi (kW)", "Hasil"], rows: summary }) + 4;
    table(p, FRAME.x0 + 4, y, FULL_W, { title: "Anggapan", widths: [0.04, 0.96], head: ["No", "Anggapan"], rows: s.assumed.map((a, i) => [String(i + 1), a]) });
  }, summary.length + s.assumed.length + 6));

  // Harmonics --------------------------------------------------------------------------------------
  {
    const p = new Pen(), h = s.harm, orders = h?.orders ?? [], wide = AREA.w, total = totalVerdicts(s), harmGaps = gaps("harm");
    let y = table(p, FRAME.x0 + 6, 14, wide, { title: "Arus harmonisa di titik sambung", widths: [0.08, 0.14, 0.13, 0.13, 0.16, 0.14, 0.22], head: ["Orde", "Arus (A)", "% IL", "Batas (% IL)", "Tegangan (%)", "Batas (%)", "Hasil"],
      rows: orders.length ? orders.map((o) => [String(o.h), num(o.amps, 2), o.resonant ? "resonansi" : o.pct === null ? "-" : beside(o.pct, 2, o.limitPct), num(o.limitPct, 2), o.vPct === null ? "-" : beside(o.vPct, 3, VH_MAX_PCT), num(VH_MAX_PCT, 0), VERDICT[orderVerdict(o, s.basis.harm)]]) : [["-", "-", "-", "-", "-", "-", VERDICT.belum]] }, 5) + 4;
    y = table(p, FRAME.x0 + 6, y, wide, { title: "Total", widths: [0.46, 0.18, 0.18, 0.18], head: ["Besaran", "Nilai (%)", "Batas (%)", "Hasil"], rows: [
      [`TDD arus, yang terburuk${s.tdd.by ? `: ${s.tdd.by}` : ""}`, s.tdd.worstPct !== null ? beside(s.tdd.worstPct, 2, TDD_MAX_PCT) : h?.resonant ? "resonansi" : "-", num(TDD_MAX_PCT, 1), VERDICT[total.tdd]],
      ...s.tdd.rows.map((r) => [`  ${r.label.replace("Terhadap", "terhadap")}`, r.pct === null ? "-" : beside(r.pct, 2, TDD_MAX_PCT), "", ""]),
      ["Distorsi tegangan total", h?.thdvPct != null ? beside(h.thdvPct, 2, THDV_MAX_PCT) : "-", num(THDV_MAX_PCT, 1), VERDICT[total.thdv]]] }, 5) + 8;
    // The chart takes what the tables leave: current per order as a hollow bar, its limit as a stroke.
    const base = TITLE.y - 22, top = y + 8, x0 = FRAME.x0 + 18, step = Math.min(24, (wide - 20) / Math.max(1, orders.length));
    const most = Math.max(1, ...orders.map((o) => Math.max(o.pct ?? 0, o.limitPct))), unit = [0.5, 1, 2, 5, 10, 20, 50].find((v) => most / v <= 5) ?? 100, max = Math.ceil((most * 1.05) / unit) * unit;
    if (orders.length && base - top > 30) {
      const yy = (v: number) => base - (v / max) * (base - top);
      p.text(FRAME.x0 + 6, top - 3, "% IL", { h: 2.2, b: true });
      for (let v = 0; v <= max + 1e-9; v += unit) { p.line("KOP_TIPIS", [x0, yy(v)], [x0 + step * orders.length, yy(v)]); p.text(x0 - 2, yy(v) + 0.8, num(v, unit < 1 ? 1 : 0), { h: 2.2, a: "e" }); }
      orders.forEach((o, i) => {
        const x = x0 + i * step;
        if (o.pct !== null) p.box("BUSBAR", x + step * 0.25, yy(o.pct), step * 0.5, base - yy(o.pct));
        p.line("SIMBOL", [x + step * 0.1, yy(o.limitPct)], [x + step * 0.9, yy(o.limitPct)]);
        p.text(x + step / 2, Math.min(yy(o.pct ?? 0), yy(o.limitPct)) - 1.5, o.resonant ? "res." : o.pct === null ? "?" : beside(o.pct, 1, o.limitPct), { h: 2.2, a: "m", b: o.over });
        p.text(x + step / 2, base + 4, String(o.h), { h: 2.4, a: "m" });
      });
      p.text(x0, base + 9, "Kotak: arus inverter. Garis pendek: batas orde itu. Sumbu datar: orde harmonisa.", { h: 2.2 });
    }
    const side = signature(p, 16, s, attached("docHarmonics"));
    notes(p, side, "Dasar", [`Batas: ${GRID_CODE.title}, ${GRID_CODE.clause}.`, `IL yang dinilai = ${num(s.ilA, 0)} A. Aturan tidak menetapkan arus beban atau arus PLTS. Spektrum: ${site.harmSource ?? "belum diisi"}.`,
      ...(h?.resonances.length ? [`Resonansi kapasitor: ${h.resonances.map((r) => `${num(r.kvar, 0)} kvar di orde ${num(r.order, 1)}`).join("; ")}.`] : []), ...s.warnings, ...open(harmGaps), ...s.assumed.filter((a) => /harmonisa|Titik sambung|Kapasitor|Orde yang/.test(a)), ...s.notCovered.slice(0, 2)]);
    out.push(page({ id: "grid-harm", no: "EL-010", title: "Dampak harmonisa", type: "Perhitungan", missing: harmGaps }, p));
  }

  // Data for the stability study, which is not computed here ----------------------------------------
  if (cls >= 3) {
    const p = new Pen(), acKw = s.net.rows.reduce((a, r) => a + r.inverter.ratedPowerKw, 0);
    const ssc = s.pccKva;
    const v = (x: unknown, unit = "") => (x === undefined || x === null || x === "" ? "Belum diisi" : `${String(x)}${unit}`);
    let y = table(p, FRAME.x0 + 4, 14, 250, { title: "Titik sambung dan inverter", widths: [0.45, 0.55], head: ["Data", "Nilai"], rows: [
      ["Daya AC inverter", `${num(acKw, 0)} kW, ${s.net.rows.length} unit`], ["Daya hubung singkat di titik sambung", ssc ? `${num(ssc / 1000, 1)} MVA` : VERDICT.belum], ["Short circuit ratio (SCR)", ssc ? num(ssc / acKw, 1) : VERDICT.belum],
      ["Ride-through", v(site.rideThrough)], ["Putus tegangan kurang / lebih", `${v(site.uvV, " V")} / ${v(site.ovV, " V")}`], ["Putus frekuensi kurang / lebih", `${v(site.ufHz, " Hz")} / ${v(site.ofHz, " Hz")}`], ["Faktor daya inverter", v(site.invPf)]] }) + 4;
    table(p, FRAME.x0 + 4, y, 250, { title: "Data jaringan", widths: [0.36, 0.3, 0.34], head: ["Data", "Nilai", "Sumber"], rows: input.slice(0, 40) });
    const side = signature(p, 16, s, attached("docStability"));
    notes(p, side, "Catatan", ["Stabilitas tidak dihitung di lembar ini. Paket data untuk ahli yang mengerjakan kajiannya.", "Impedansi tiap ruas ada di EL-008 dan EL-009."]);
    out.push(page({ id: "grid-stab", no: "EL-011", title: "Paket data kajian stabilitas", type: "Data", missing: [] }, p));
  }

  if (!s.signed) for (const q of out) q.pen.text(FRAME.x0 + 4, TITLE.y + 42, UNCHECKED.toUpperCase(), { h: 3.2, b: true });
  return out;
}

