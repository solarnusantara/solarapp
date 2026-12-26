// The two drawings of a microinverter plant: the single line diagram of its AC branches, and where each branch lies.
import { around } from "../../pv/turned";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { lightning } from "../lightning";
import { sheet, strip, type Draft } from "./details";
import { FRAME, STRIP_X, TITLE, table } from "./frame";
import { fitScale, type Plan } from "../drawings";
import { Pen } from "./pen";
import { SYMBOL } from "./sld";

const PER_SHEET = 8, mm2 = (v: number) => num(v, v % 1 ? 1 : 0);

export function microSheets(d: StudioDesign, plan: Plan): Draft[] {
  const m = d.micro!, out: Draft[] = [], v = (x: number | null, k: number, u: string) => (x === null ? "belum ada" : `${num(x, k)} ${u}`);
  const notes = [`${num(m.units.length)} mikroinverter${m.model ? ` ${m.model}` : ""} dalam ${num(m.branches.length)} cabang AC. Tidak ada string DC.`,
    "Tiap modul disambung ke input mikroinverter dengan kabel bawaan modul.", ...(m.threePhase ? ["Cabang dibagi bergiliran ke L1, L2 dan L3."] : []),
    ...m.checks.filter((c) => c.status !== "pass").map((c) => `${c.label}: ${c.detail}`)];
  const pages = Math.max(1, Math.ceil(m.branches.length / PER_SHEET));
  for (let page = 0; page < pages; page++) {
    const p = new Pen(), shown = m.branches.slice(page * PER_SHEET, (page + 1) * PER_SHEET), step = 33, bus = 150;
    shown.forEach((b, i) => {
      const x = 30 + step * i, say = (y: number, ...t: string[]) => t.forEach((q, k) => p.text(x + 6, y + k * 3, q, { h: 1.8, w: step - 8, b: !k }));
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
      p.line("KABEL_AC", [40, 168], [40, 196]); p.box("BELUM_ADA", 27, 196, 26, 14); p.text(40, 204, "LVMDP", { a: "m", b: true });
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
    for (const u of b.units) { const a = p.at(u.at); p.circle("STRING", a.x, a.y, 0.7, "#fff"); }
    const first = p.at(b.units[0].at);
    p.text(first.x, first.y - 1.4, `QB${b.no}`, { h: 1.8, a: "m", b: true, clear: true });
  }
  if (m.panel) { const a = p.at(m.panel); p.box("SIMBOL", a.x - 2, a.y - 2, 4, 4, "#fff"); p.text(a.x, a.y + 5, "ACDB", { h: 2, a: "m", b: true }); }
  strip(p, ["Garis menghubungkan unit dalam satu cabang AC, lingkaran adalah satu mikroinverter.", ...notes], m.missing);
  out.push({ ...sheet("string", "PV-002", "Rencana cabang mikroinverter", p, [], "Gambar tata letak"), scale: scale as never });
  return out;
}
