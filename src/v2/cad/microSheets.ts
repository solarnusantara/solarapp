// The two drawings of a microinverter plant: the single line diagram of its AC branches, and where each branch lies.
import { around } from "../../pv/turned";
import { acFactors } from "../../electricalEngine";
import { cablePath } from "../../pv/cableRoute";
import type { Gap } from "../siteData";
import type { StudioDesign } from "../design";
import type { Micro } from "../mlpe";
import type { SheetTable } from "../sheets";
import { SYSTEM_TESTS } from "./documents";
import { joint, pole } from "./threeLine";
import { num } from "../format";
import { lightning } from "../lightning";
import { sheet, strip, type Draft } from "./details";
import { FRAME, STRIP_X, TITLE, table } from "./frame";
import { fitScale, type Plan } from "../drawings";
import { Pen } from "./pen";
import { SYMBOL } from "./sld";

const PER_SHEET = 7, mm2 = (v: number) => num(v, v % 1 ? 1 : 0);

export function microSheets(d: StudioDesign, plan: Plan): Draft[] {
  const m = d.micro!, out: Draft[] = [], v = (x: number | null, k: number, u: string) => (x === null ? "belum ada" : `${num(x, k)} ${u}`);
  const notes = [`${num(m.units.length)} mikroinverter${m.model ? ` ${m.model}` : ""} dalam ${num(m.branches.length)} cabang AC. Tidak ada string DC.`,
    "Tiap modul disambung ke input mikroinverter dengan kabel bawaan modul.", ...(m.threePhase ? ["Cabang dibagi bergiliran ke L1, L2 dan L3."] : []),
    ...m.checks.filter((c) => c.status !== "pass").map((c) => `${c.label}: ${c.detail}`)];
  const pages = Math.max(1, Math.ceil(m.branches.length / PER_SHEET));
  for (let page = 0; page < pages; page++) {
    // Symbols are 14 wide: the words of a branch start clear of them and end before the next one.
    const p = new Pen(), shown = m.branches.slice(page * PER_SHEET, (page + 1) * PER_SHEET), step = (STRIP_X - 40) / PER_SHEET, bus = 150;
    shown.forEach((b, i) => {
      const x = 30 + step * i, say = (y: number, ...t: string[]) => t.forEach((q, k) => p.text(x + 9, y + k * 3, q, { h: 1.8, w: step - 18, b: !k }));
      SYMBOL.array(p, x, 30); say(27, `PV cabang ${b.no}`, `${num(b.units.reduce((a, u) => a + u.modules.length, 0))} modul`);
      p.line("KABEL_DC", [x, 34], [x, 48]);
      SYMBOL.inverter(p, x, 55, false); say(52, `MI${b.units[0].no}${b.units.length > 1 ? ` - MI${b.units.at(-1)!.no}` : ""}`, `${num(b.units.length)} unit`, v(b.currentA, 1, "A"));
      p.line("KABEL_AC", [x, 62], [x, 108]);
      say(78, `WT${b.no} trunk`, d.site.microTrunkMm2 ? `${mm2(d.site.microTrunkMm2)} mm²` : "penampang belum ada", `${num(b.trunkM, 1)} m`);
      say(94, `WA${b.no}`, b.cable ? `${mm2(b.cable.sizeMm2)} mm² ${b.cable.material}` : "belum ada", `L ${v(b.runM, 0, "m")}`, `ΔV ${v(b.dropPct, 2, "%")}`);
      SYMBOL.breaker(p, x, 113); say(112, `QB${b.no}`, v(b.breakerA, 0, "A"));
      p.line("KABEL_AC", [x, 118], [x, bus]);
    });
    p.box("BATAS_PANEL", 22, 106, STRIP_X - 34, 72); p.line("BUSBAR", [24, bus], [STRIP_X - 16, bus]);
    p.text(STRIP_X - 18, bus - 2, `ACDB, ${m.threePhase === null ? "jumlah fasa belum dipilih" : m.threePhase ? "3 fasa + N" : "1 fasa + N"}, ${v(m.vac, 0, "V")} per cabang`, { h: 1.8, a: "e" });
    if (!page) {
      p.line("KABEL_AC", [40, bus], [40, 158]); SYMBOL.breaker(p, 40, 163); p.text(46, 164, `QA0 incomer ${v(m.incomerA, 0, "A")}`, { b: true });
      p.line("KABEL_AC", [40, 168], [40, 196]); p.text(46, 182, `WA0 ${mainText(m)}`, { h: 1.8 }); p.box("BELUM_ADA", 27, 196, 26, 14); p.text(40, 204, "LVMDP", { a: "m", b: true });
      p.line("KABEL_AC", [110, bus], [110, 160]); SYMBOL.spd(p, 110, 165); p.line("PE", [110, 168], [110, 172]); SYMBOL.earth(p, 110, 174); p.text(115, 165, `FA1 SPD AC tipe ${lightning(d.site).spd}`, { b: true });
    }
    table(p, FRAME.x0 + 4, TITLE.y + 2, 202, { title: "Cabang AC", widths: [0.12, 0.2, 0.14, 0.14, 0.22, 0.18], head: ["Cabang", "Unit", "Arus", "Panjang", "Kabel", "Drop"], rows: shown.map((b) => [`${b.no}`, `MI${b.units[0].no}-MI${b.units.at(-1)!.no}`, v(b.currentA, 1, "A"), v(b.runM, 0, "m"), b.cable?.label ?? "belum ada", v(b.dropPct, 2, "%")]) });
    strip(p, notes, m.missing);
    out.push(sheet(page ? `sld-micro-${page + 1}` : "sld", page ? `EL-001-${page + 1}` : "EL-001", "Diagram satu garis mikroinverter", p, page ? [] : m.missing, "Diagram rangkaian"));
  }

  // Where each branch lies on the roof.
  const view = around(plan.modules), area = { x: FRAME.x0 + 8, y: FRAME.y0 + 8, w: STRIP_X - FRAME.x0 - 24, h: TITLE.y - FRAME.y0 - 16 };
  const scale = fitScale(view, area), p = new Pen({ scale, px: area.x, py: area.y, mx: view.x, my: view.y });
  for (const q of plan.modules) p.mBox("PV_MODUL", q);
  for (const b of m.branches) {
    p.mLine("STRING", b.units.map((u) => u.at));
    for (const u of b.units) { const a = p.at(u.at); p.circle("STRING", a.x, a.y, 0.7, "#fff"); p.text(a.x, a.y + 2.4, `MI${u.no}`, { h: 1.3, a: "m", clear: true }); }
    const first = p.at(b.units[0].at);
    p.text(first.x, first.y - 1.4, `QB${b.no}`, { h: 1.8, a: "m", b: true, clear: true });
  }
  if (m.panel) { const a = p.at(m.panel); p.box("SIMBOL", a.x - 2, a.y - 2, 4, 4, "#fff"); p.text(a.x, a.y + 5, "ACDB", { h: 2, a: "m", b: true }); }
  strip(p, ["Garis menghubungkan unit dalam satu cabang AC, lingkaran adalah satu mikroinverter.", ...notes], m.missing);
  out.push({ ...sheet("string", "PV-002", "Rencana cabang mikroinverter", p, [], "Gambar tata letak"), scale: scale as never });
  out.push(acRoute(d, plan));
  out.push(...threeLines(d), written("calc", "EL-004", "Hitungan listrik", "Hitungan", microCalc(d), "Satu modul satu input, jadi tegangan DC adalah tegangan satu modul. ρ pada 70 °C: tembaga 0,0217, aluminium 0,0355 Ω·mm²/m."));
  const tests = microTests(m);
  for (let i = 0, page = 1; i < tests.rows.length; i += 34, page++) out.push(written(`test-${page}`, `TS-001${page > 1 ? `-${page}` : ""}`, "Formulir uji cabang AC", "Formulir uji", { ...tests, rows: tests.rows.slice(i, i + 34) }));
  out.push(written("system-test", "TS-002", "Formulir uji sistem", "Formulir uji", SYSTEM_TESTS, "Nilai batas, tegangan uji dan urutan uji menurut IEC 62446-1. Hasil tiap cabang AC ada di TS-001."));
  return out;
}

const mainText = (m: Micro) => (m.service ? `${m.service.runs > 1 ? `${m.service.runs} × ` : ""}${m.service.cable.label}, ${num(m.service.lengthM, 1)} m` : "penampang dan panjang belum ada");

/** Where the AC cables of the branches and the one to the main panel run. */
function acRoute(d: StudioDesign, plan: Plan): Draft {
  const m = d.micro!, lvmdp = plan.pins.find((q) => q.kind === "lvmdp");
  const view = around([...plan.modules, ...(lvmdp ? [{ x: lvmdp.x, y: lvmdp.y, w: 0, h: 0 }] : []), ...(m.panel ? [{ ...m.panel, w: 0, h: 0 }] : [])]), area = { x: FRAME.x0 + 8, y: FRAME.y0 + 8, w: STRIP_X - FRAME.x0 - 24, h: TITLE.y - FRAME.y0 - 16 };
  const scale = fitScale(view, area), p = new Pen({ scale, px: area.x, py: area.y, mx: view.x, my: view.y });
  for (const q of plan.modules) p.mBox("PV_MODUL", q);
  for (const b of m.branches) {
    if (b.route) p.mLine("KABEL_AC", b.route.pts);
    const a = p.at(b.units[0].at);
    p.text(a.x, a.y - 1.4, `WA${b.no}`, { h: 1.8, a: "m", b: true, clear: true });
  }
  if (m.panel) { const a = p.at(m.panel); p.box("INVERTER", a.x - 2, a.y - 2, 4, 4, "#fff"); p.text(a.x, a.y + 5, "ACDB", { h: 2, a: "m", b: true }); }
  if (lvmdp) { const a = p.at(lvmdp); p.box("SIMBOL", a.x - 2, a.y - 2, 4, 4, "#fff"); p.text(a.x, a.y + 5, "LVMDP", { h: 2, a: "m", b: true }); }
  if (m.panel && lvmdp) p.mLine("KABEL_AC", cablePath(m.panel, lvmdp, []).pts);
  const missing: Gap[] = [...(m.panel ? [] : [{ text: "Letak panel AC (LVMDP), tandai di Gambar", to: "cad" as const }]), ...(m.service ? [] : [{ text: "Panjang ACDB ke LVMDP", key: "lvmdpM" as const }])];
  strip(p, ["Garis merah: kabel AC tiap cabang (WA) dari unit pertama ke ACDB.", `WA0, ACDB ke LVMDP: ${mainText(m)}.`], missing);
  return { ...sheet("cable", "EL-002", "Jalur kabel AC", p, missing, "Gambar tata letak"), scale: scale as never };
}

type T = Pick<SheetTable, "title" | "head" | "widths" | "rows">;
function written(id: string, no: string, title: string, type: string, t: T, note?: string): Draft {
  const p = new Pen(), end = table(p, 24, 14, 382, t, 6);
  if (note) p.lines(24, end + 5, 200, note);
  return sheet(id, no, title, p, [], type);
}

const PER_THREE = 6, PITCH = 6, GAP = 6, BUS = 130;
const phaseName = (threePhase: boolean, no: number) => (threePhase ? `L${((no - 1) % 3) + 1}` : "L");
/** Every conductor of the branches: the live one of each on its own phase, neutral and PE, down to the busbars of the AC panel. */
function threeLines(d: StudioDesign): Draft[] {
  const m = d.micro!, out: Draft[] = [], three = m.threePhase;
  if (three === null || !m.branches.length) return out;
  const bars = three ? ["L1", "L2", "L3", "N"] : ["L", "N"], busY = (k: number) => BUS + k * GAP, peY = BUS + bars.length * GAP + 4, pages = Math.ceil(m.branches.length / PER_THREE);
  for (let page = 0; page < pages; page++) {
    const p = new Pen(), shown = m.branches.slice(page * PER_THREE, (page + 1) * PER_THREE), step = 46;
    shown.forEach((b, i) => {
      const x = 30 + step * i, ph = phaseName(three, b.no), say = (y: number, ...t: string[]) => t.forEach((q, k) => p.text(x + PITCH * 2 + 3, y + k * 3, q, { h: 1.8, w: step - PITCH * 2 - 5, b: !k }));
      p.box("SIMBOL", x - 4, 30, PITCH * 2 + 4, 16); p.text(x + PITCH, 39.5, "=/~", { h: 3, a: "m" });
      say(32, `Cabang ${b.no}`, `MI${b.units[0].no} - MI${b.units.at(-1)!.no}`, b.currentA === null ? "arus belum ada" : `${num(b.currentA, 1)} A`);
      [ph, "N", "PE"].forEach((n, k) => p.text(x + k * PITCH + 0.8, 50, n, { h: 1.6 }));
      p.line("KABEL_AC", [x, 46], [x, 85]); pole(p, x, 90, "SIMBOL"); p.line("KABEL_AC", [x, 95], [x, busY(bars.indexOf(ph))]); joint(p, x, busY(bars.indexOf(ph)));
      p.line("KABEL_AC", [x + PITCH, 46], [x + PITCH, busY(bars.length - 1)]); joint(p, x + PITCH, busY(bars.length - 1));
      p.line("PE", [x + PITCH * 2, 46], [x + PITCH * 2, peY]); joint(p, x + PITCH * 2, peY);
      say(64, `WA${b.no}`, b.cable ? `${mm2(b.cable.sizeMm2)} mm² ${b.cable.material}` : "kabel belum ada", b.runM === null ? "panjang belum ada" : `L ${num(b.runM, 0)} m`);
      say(88, `QB${b.no}, ${b.breakerA === null ? "belum ada" : `${num(b.breakerA)} A`}`, "1 kutub");
    });
    p.box("BATAS_PANEL", 22, 80, 280, peY + 48 - 80); p.text(300, peY + 45, "ACDB, panel AC surya", { h: 2.2, a: "e", b: true });
    bars.forEach((n, k) => { p.line("BUSBAR", [28, busY(k)], [296, busY(k)]); p.text(27, busY(k) + 0.8, n, { h: 2, a: "e", b: true }); });
    p.line("PE", [28, peY], [296, peY]); p.text(27, peY + 0.8, "PE", { h: 2, a: "e", b: true });
    if (!page) {
      const at = (k: number) => 36 + k * PITCH, q0 = peY + 14, end = peY + 56, phases = bars.length - 1, peX = at(bars.length);
      bars.forEach((_, k) => { joint(p, at(k), busY(k)); p.line("KABEL_AC", [at(k), busY(k)], [at(k), q0 - 5]); if (k < phases) pole(p, at(k), q0, "SIMBOL"); else p.line("KABEL_AC", [at(k), q0 - 5], [at(k), q0 + 5]); p.line("KABEL_AC", [at(k), q0 + 5], [at(k), end - 12]); p.line("BELUM_ADA", [at(k), end - 12], [at(k), end]); });
      joint(p, peX, peY); p.line("PE", [peX, peY], [peX, end]);
      p.text(peX + 5, q0, `QA0 incomer ${m.incomerA === null ? "belum ada" : `${num(m.incomerA)} A`}, ${phases} kutub`, { b: true }); p.text(36, end + 4, "LVMDP eksisting", { h: 2.2, b: true });
      bars.forEach((n, k) => { const u = 170 + k * 12, y = peY + 14; joint(p, u, busY(k)); p.line("KABEL_AC", [u, busY(k)], [u, y]); SYMBOL.spd(p, u, y + 3); p.line("PE", [u, y + 6], [u, y + 12]); p.text(u + 2.4, y + 4, n, { h: 1.6 }); });
      const last = 170 + (bars.length - 1) * 12; p.line("PE", [170, peY + 26], [last + 8, peY + 26], [last + 8, peY]); joint(p, last + 8, peY);
      p.text(last + 12, peY + 16, `FA1 SPD AC tipe ${lightning(d.site).spd}`, { b: true });
    }
    strip(p, ["Titik hitam adalah sambungan. Garis yang bersilang tanpa titik tidak tersambung.", "Netral tidak diputus di pemutus cabang.", ...(three ? ["Cabang dibagi bergiliran ke L1, L2 dan L3."] : [])], page ? [] : m.missing);
    out.push(sheet(page ? `three-${page + 1}` : "three", page ? `EL-005-${page + 1}` : "EL-005", three ? "Diagram tiga garis mikroinverter" : "Diagram pengawatan AC mikroinverter", p, [], "Diagram rangkaian"));
  }
  return out;
}

/** The checks of a microinverter plant with the figures that went in. */
export function microCalc(d: StudioDesign): T {
  const m = d.micro!, s = d.site, c = m.module, v = (x: number | null | undefined, k: number, u: string) => (x === null || x === undefined ? "belum ada" : `${num(x, k)} ${u}`);
  const ok = (x: number | null | undefined, limit: number | null | undefined) => (x === null || x === undefined || limit === null || limit === undefined ? "Data kurang" : x <= limit + 1e-9 ? "Lolos" : "Tidak lolos");
  const row = (hal: string, rule: string, input: string, x: number | null | undefined, k: number, unit: string, limit: number | null | undefined) => [hal, rule, input, v(x, k, unit), limit === null || limit === undefined ? "belum ada" : `≤ ${num(limit, k)} ${unit}`, ok(x, limit)];
  const most = m.branches.reduce<(typeof m.branches)[number] | null>((a, b) => (!a || (b.currentA ?? 0) > (a.currentA ?? 0) ? b : a), null);
  const far = m.branches.reduce<(typeof m.branches)[number] | null>((a, b) => (!a || (b.dropPct ?? -1) > (a.dropPct ?? -1) ? b : a), null);
  const iz = most?.cable && d.config ? most.cable.ampacityA * acFactors(most.cable, d.config, 1).total : null, i = most?.currentA ?? null;
  return { title: "Hitungan listrik mikroinverter, keadaan terberat", widths: [0.17, 0.23, 0.29, 0.1, 0.13, 0.08], head: ["Hal", "Rumus", "Angka masuk", "Hasil", "Batas", "Hasil cek"], rows: [
    row("Voc per input, dingin", "Voc modul pada suhu terendah", "satu modul", c.vocColdV, 1, "V", s.microInVmax),
    row("Arus per input", "Isc modul", "STC", c.isc, 2, "A", s.microInImax),
    row("Daya modul per input", "Pmax modul", "STC", c.wp, 0, "W", s.microInPmax),
    row(`Arus cabang ${most?.no ?? "-"}`, "unit × arus AC per unit", `${v(most?.units.length, 0, "unit")} × ${v(s.microA, 2, "A")}`, i, 1, "A", most?.breakerA),
    ["MCB cabang", "In ≥ 1,25 × arus cabang", i === null ? "arus belum ada" : `1,25 × ${num(i, 1)} A = ${num(1.25 * i, 1)} A`, v(most?.breakerA, 0, "A"), "deret IEC 60947", most?.breakerA ? "Lolos" : "Data kurang"],
    ["KHA kabel cabang", "KHA × faktor koreksi ≥ In", most?.cable ? `${most.cable.label}, KHA ${num(most.cable.ampacityA)} A` : "kabel belum ada", v(iz, 0, "A"), most?.breakerA ? `≥ ${num(most.breakerA)} A` : "belum ada", iz === null || !most?.breakerA ? "Data kurang" : iz >= most.breakerA ? "Lolos" : "Tidak lolos"],
    row(`Drop tegangan AC, cabang ${far?.no ?? "-"}`, "trunk (arus rata-rata) + 2 × L × I × ρ / S / V", `trunk ${v(far?.trunkM, 1, "m")}, L ${v(far?.runM, 1, "m")}, V ${v(m.vac, 0, "V")}`, far?.dropPct, 2, "%", 2),
    ["Incomer ACDB", "In ≥ 1,25 × arus fasa terberat", m.busyA ? `1,25 × ${num(m.busyA, 1)} A` : "arus belum ada", v(m.incomerA, 0, "A"), "deret IEC 60947", m.incomerA ? "Lolos" : "Data kurang"],
    ["Kabel ACDB ke LVMDP", "KHA ≥ In incomer; drop ≤ 2 %", m.service ? `L ${num(m.service.lengthM, 1)} m, ${mainText(m).split(",")[0]}` : "panjang atau data panel belum ada", v(m.service?.izA, 0, "A"), m.incomerA ? `≥ ${num(m.incomerA)} A` : "belum ada", m.service ? "Lolos" : "Data kurang"]] };
}

/** One line per branch, with room to write what was measured. */
export function microTests(m: Micro): T {
  return { title: "Uji cabang AC mikroinverter", widths: [0.07, 0.12, 0.05, 0.05, 0.06, 0.11, 0.1, 0.1, 0.1, 0.09, 0.15], head: ["Cabang", "Unit", "Jumlah", "Fasa", "MCB (A)", "Tegangan L-N ukur (V)", "Arus ukur (A)", "Isolasi (MΩ)", "Kontinuitas PE", "Polaritas", "Semua unit melapor"],
    rows: m.branches.map((b) => [`QB${b.no}`, `MI${b.units[0].no}-MI${b.units.at(-1)!.no}`, num(b.units.length), m.threePhase === null ? "-" : phaseName(m.threePhase, b.no), b.breakerA === null ? "-" : num(b.breakerA), "", "", "", "", "", ""]) };
}
