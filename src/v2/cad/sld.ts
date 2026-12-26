// Single line diagram. Solid lines come from the design; dashed ones need survey, utility or datasheet values.
import { cablePath } from "../../pv/cableRoute";
import type { ElectricalSolution } from "../../electricalEngine";
import { dcPeakV, peSizeMm2, serviceText, type BatteryFeeder, type InverterRow, type Protection, type ServiceCable } from "../electrical";
import type { Battery } from "../battery";
import { num } from "../format";
import { BUILT_IN, type SiteData } from "../siteData";
import { wrapCell, type Pen } from "./pen";
import { lightning } from "../lightning";
import type { Join } from "../joins";
import { stringsText, type StringPlan } from "./strings";

export const PER_SHEET = 5;
export interface SldInput { joins?: Join[]; rows: InverterRow[]; prot: Protection[]; solution: ElectricalSolution; strings: StringPlan; page: number; site: SiteData; /** The breaking capacity to buy for this panel. */ icu: string; /** AC panel to the main panel, once its length is known. */ service: ServiceCable | null; /** The battery and, when it sits on the AC side, its feeder. */ battery?: Battery | null; feeder?: BatteryFeeder | null; /** Which AC panel, when there is more than one; its own transformer follows. */ of?: { no: number; count: number; kva: number | null } }
const mm2 = (v: number) => num(v, v % 1 ? 1 : 0);
export const tag = (r: InverterRow) => r.label.replace("INV-", "");

type Dir = "x" | "y";
/** Symbols are drawn on a line running down (`y`) or to the right (`x`), centred on the point. */
const turn = (x: number, y: number, dir: Dir) => (u: number, v: number): [number, number] => (dir === "y" ? [x + u, y + v] : [x + v, y - u]);
export const SYMBOL = {
  breaker(p: Pen, x: number, y: number, dir: Dir = "y", l: "SIMBOL" | "BELUM_ADA" = "SIMBOL") {
    const a = turn(x, y, dir);
    p.line(l, a(0, -5), a(0, -3)); p.line(l, a(0, 5), a(0, 3)); p.line(l, a(0, 3), a(-2.6, -2.6));
    p.line("SIMBOL", a(-1, -4), a(1, -2)); p.line("SIMBOL", a(1, -4), a(-1, -2));
  },
  isolator(p: Pen, x: number, y: number, l: "SIMBOL" | "BELUM_ADA" = "SIMBOL") {
    p.line(l, [x, y - 5], [x, y - 3]); p.line(l, [x, y + 5], [x, y + 3], [x - 2.6, y - 2.6]); p.line("SIMBOL", [x - 1.2, y - 3], [x + 1.2, y - 3]);
  },
  fuse(p: Pen, x: number, y: number, dir: Dir = "y") { const a = turn(x, y, dir); p.line("SIMBOL", a(0, -4), a(0, 4)); p.line("SIMBOL", a(-1.2, -2.5), a(1.2, -2.5), a(1.2, 2.5), a(-1.2, 2.5), a(-1.2, -2.5)); },
  spd(p: Pen, x: number, y: number, l: "SIMBOL" | "BELUM_ADA" = "SIMBOL") { p.box(l, x - 1.6, y - 3, 3.2, 6); p.line("SIMBOL", [x, y - 3], [x, y + 0.6]); p.line("SIMBOL", [x - 0.8, y - 0.8], [x, y + 0.8], [x + 0.8, y - 0.8]); p.line("SIMBOL", [x - 0.9, y + 1.4], [x + 0.9, y + 1.4]); },
  earth(p: Pen, x: number, y: number) { p.line("SIMBOL", [x, y - 3], [x, y]); [2.6, 1.7, 0.8].forEach((w, i) => p.line("SIMBOL", [x - w, y + i * 0.9], [x + w, y + i * 0.9])); },
  /** DC to DC: one box with a stroke, "=" on both sides. */
  optimiser(p: Pen, x: number, y: number) { p.box("SIMBOL", x - 4, y - 3, 8, 6, "#fff"); p.line("SIMBOL", [x - 4, y + 3], [x + 4, y - 3]); p.text(x - 2, y - 0.6, "=", { h: 2, a: "m" }); p.text(x + 2, y + 2.4, "=", { h: 2, a: "m" }); },
  array(p: Pen, x: number, y: number) { p.box("SIMBOL", x - 6, y - 4, 12, 8); p.line("SIMBOL", [x - 6, y - 4], [x, y], [x + 6, y - 4]); },
  inverter(p: Pen, x: number, y: number, three: boolean) { p.box("SIMBOL", x - 7, y - 7, 14, 14); p.line("SIMBOL", [x - 7, y + 7], [x + 7, y - 7]); p.text(x - 4, y - 2.4, "=", { h: 3, a: "m" }); p.text(x + 3.4, y + 5, three ? "3~" : "1~", { h: 2.5, a: "m" }); },
  meter(p: Pen, x: number, y: number, l: "SIMBOL" | "BELUM_ADA") { p.box(l, x - 5, y - 5, 10, 10); p.line("SIMBOL", [x - 5, y - 1.8], [x + 5, y - 1.8]); p.text(x, y + 2.2, "kWh", { h: 2, a: "m" }); },
  transformer(p: Pen, x: number, y: number, l: "SIMBOL" | "BELUM_ADA") { p.circle(l, x - 2.3, y, 4); p.circle(l, x + 2.3, y, 4); },
  /** Long and short plates of two cells in an enclosure. */
  battery(p: Pen, x: number, y: number) { p.box("SIMBOL", x - 6, y - 5, 12, 10); [-2.7, -0.9, 0.9, 2.7].forEach((v, i) => p.line("SIMBOL", [x - (i % 2 ? 2 : 4), y + v], [x + (i % 2 ? 2 : 4), y + v])); },
};
/** Strokes through a line: how many conductors it stands for. */
const cores = (p: Pen, x: number, y: number, n: string) => { p.line("SIMBOL", [x - 1.4, y + 1.4], [x + 1.4, y - 1.4]); p.text(x + 2, y - 0.2, n, { h: 1.8 }); };

const X0 = 24, X1 = 296, BUS = 150, PE_BAR = 179;
export function drawSld(p: Pen, { rows, prot, solution: s, strings, page, of, site, icu, service, joins = [], battery, feeder }: SldInput) {
  const tray = site.trayWmm && site.trayHmm ? `tray ${num(site.trayWmm)}×${num(site.trayHmm)}` : "tray belum diukur", out = site.outsideTray ? `${site.outsideTray.toLowerCase().replace("pvc", "PVC").replace("dalam ", "")}${site.conduit ? ` ${site.conduit}` : ""}` : "sisanya belum dipilih";
  // What each cable is and what it lies in.
  const laid = (type: string, inTray: boolean | undefined) => `${type}, ${inTray ? tray : out}`;
  const acTray = (r: InverterRow) => { const a = s.inverterPins[r.index], b = s.acPanels[r.panel]; return a && b ? cablePath(a, b, s.trays).tray : false; };
  const shown = rows.slice(page * PER_SHEET, (page + 1) * PER_SHEET), pages = Math.ceil(rows.length / PER_SHEET), step = (X1 - X0) / Math.max(3, shown.length), three = shown[0].threePhase, m = s.moduleSpec;
  const inc = prot[rows[0].index], opt = s.optimiser, dcPeak = `${num(dcPeakV(s), 0)} V`, known = (v: unknown) => (v ? "SIMBOL" as const : "BELUM_ADA" as const), where = (v?: string) => (!v ? "" : v.startsWith(BUILT_IN) ? ", di inverter" : ", terpisah");
  shown.forEach((r, i) => {
    const from = p.ents.length;
    const x = X0 + step * (i + 0.5) - 14, tx = x + 9, w = step - 24, pr = prot[r.index], mine = strings.strings.filter((q) => q.inverter === r.index), n = tag(r), fused = pr.dc[0].picked?.startsWith("gPV") ? pr.dc[0].picked : null;
    // A line longer than the column takes a second one.
    const say = (y: number, ...t: string[]) => t.flatMap((q, k) => wrapCell(q, w, 1.8, !k).map((l) => [l, !k] as const)).forEach(([q, b], k) => p.text(tx, y + k * 3, q, { h: 1.8, b }));
    SYMBOL.array(p, x, 24);
    if (opt) { SYMBOL.optimiser(p, x, 39); p.text(x - 5, 40, `OP${opt.per ? ` 1:${opt.per}` : ""}`, { h: 1.8, a: "e" }); }
    say(20.5, `PV${n}`, `${stringsText(mine)} modul`, `${num((mine.reduce((a, q) => a + q.at.length, 0) * m.powerWp) / 1000, 2)} kWp${r.unassigned ? `, ${r.unassigned} modul sisa` : ""}`, ...(opt ? [opt.per ? `${num(mine.reduce((a, q) => a + Math.ceil(q.at.length / opt.per!), 0))} optimiser 1:${opt.per}` : "optimiser, jumlah belum ada"] : []));
    p.line("KABEL_DC", [x, 28], [x, 49]);
    cores(p, x, 33, `2 × ${r.strings}`);
    say(38, `WD${n}`, `${mm2(s.stringCable.sizeMm2)} mm² Cu, ±${num(r.dcLengthM, 0)} m`, opt ? `maks ${dcPeak}, I ${opt.iOut === null ? "belum ada" : `${num(opt.iOut, 1)} A`}` : `${shown.length > 4 ? "" : "Voc "}${dcPeak}, Isc ${num(m.isc, 1)} A`, laid(s.stringCable.label.split(" ")[0], r.dcTray));
    if (fused) { SYMBOL.fuse(p, x, 45); p.text(x - 2.4, 45.5, fused, { a: "e", h: 1.6 }); }
    const here = joins.filter((j) => j.inverter === r.index);
    if (here.length) { p.box("SIMBOL", x - 2, 46.6, 4, 3, "#fff"); p.text(x - 2.6, 49, here.length > 1 ? `${here[0].tag} dst` : here[0].tag, { a: "e", h: 1.6, b: true }); }
    SYMBOL.isolator(p, x, 54, known(site.dcIsolator));
    say(53, `QD${n} isolator DC${where(site.dcIsolator)}`, `Ue ≥ ${dcPeak}`);
    p.line("KABEL_DC", [x, 59], [x, 79]);
    p.line("KABEL_DC", [x, 63], [x - 7, 63], [x - 7, 65]); SYMBOL.spd(p, x - 7, 68, known(site.dcSpd)); p.line("PE", [x - 7, 71], [x - 7, 74]); SYMBOL.earth(p, x - 7, 76);
    say(66, `FD${n} SPD DC ${site.dcSpd?.split(", ")[1] ?? `tipe ${lightning(site).spd}`}${where(site.dcSpd)}`, `Ucpv ≥ ${dcPeak}`);
    SYMBOL.inverter(p, x, 86, r.threePhase);
    say(82, r.label, r.inverter.model, `${num(r.inverter.ratedPowerKw, r.inverter.ratedPowerKw % 1 ? 1 : 0)} kW, ${r.mppt.length} dari ${r.inverter.mpptCount} MPPT`, `Iac ${num(r.ibA, 1)} A`);
    p.line("KABEL_AC", [x, 93], [x, 131]);
    // The frame of the inverter goes to the PE bar with its feeder.
    p.line("PE", [x - 7, 90], [x - 10, 90], [x - 10, PE_BAR]);
    cores(p, x, 99, r.threePhase ? "3 + N" : "1 + N");
    say(106, `WA${n}`, `${mm2(s.acCable.sizeMm2)} mm² ${s.acCable.material} + PE ${mm2(peSizeMm2(s.acCable.sizeMm2))}`, `L ${r.acLengthM === null ? "belum ada" : `${num(r.acLengthM, 0)} m`}, ΔV ${r.acDropPct === null ? "belum ada" : `${num(r.acDropPct, 2)}%`}`, laid(s.acCable.material === "Cu" ? "NYY" : "NA2XY", acTray(r)));
    SYMBOL.breaker(p, x, 136);
    say(134.5, `QA${n} MCCB ${num(pr.mccbA)} A`, icu);
    p.line("KABEL_AC", [x, 141], [x, BUS]);
    p.mark(from, `inv:${r.index}`);
  });
  // The panel: everything inside the chain line is one enclosure.
  p.box("BATAS_PANEL", X0, 125, X1 - X0, 58);
  p.text(X1 - 2, 129, of ? `ACDB-${of.no}, panel AC surya` : "ACDB, panel AC surya", { h: 2.2, a: "e", b: true });
  p.line("BUSBAR", [X0 + 4, BUS], [X1 - 4, BUS]);
  p.text(X1 - 5, BUS - 1.8, `${num(shown[0].vac)} V, ${three ? "3 fase + N" : "1 fase + N"}, 50 Hz`, { h: 1.8, a: "e" });
  p.line("PE", [X0 + 4, PE_BAR], [X1 - 4, PE_BAR]);
  p.text(X1 - 5, PE_BAR - 1.4, "Rel PE", { h: 1.8, a: "e", b: true });
  if (page) { p.text((X0 + X1) / 2, 170, of ? `Busbar sama dengan lembar EL-001-P${of.no}` : "Busbar sama dengan lembar EL-001", { h: 2.5, a: "m" }); return; }

  // Beside the first and the last branch, so nothing crosses a PE conductor.
  const c = X0 + step / 2 - 6, y = 206, cw = shown.length > 1 ? step - 24 : 60;
  // Surge protection hangs between the busbar and earth, never the electrode on a phase.
  const sx = Math.max(X0 + step * (shown.length - 0.5) - 6, c + 70), sw = Math.min(40, X1 - sx - 5);
  p.line("KABEL_AC", [sx, BUS], [sx, 155]); SYMBOL.fuse(p, sx, 159); p.line("SIMBOL", [sx, 163], [sx, 167]); SYMBOL.spd(p, sx, 170); p.line("PE", [sx, 173], [sx, PE_BAR]);
  wrapCell("Fuse menurut datasheet SPD", sw, 1.8).forEach((l, i, all) => p.text(sx + 3.5, 159.5 - (all.length - 1 - i) * 2.6, l));
  p.text(sx + 3.5, 169.5, `FA1 SPD AC tipe ${lightning(site).spd}`, { b: true, w: sw }); p.text(sx + 3.5, 172.5, `Uc ${num(inc.spdUc)} V`, { w: sw });
  p.line("KABEL_AC", [c, BUS], [c, 161]); SYMBOL.breaker(p, c, 166); p.line("KABEL_AC", [c, 171], [c, y], [c + 14, y]);
  p.text(c + 5, 165, `QA0 incomer ${num(inc.incomerA)} A`, { b: true, w: cw }); p.text(c + 5, 168, `ΣIb ${num(rows.reduce((a, r) => a + r.ibA, 0), 1)} A`, { w: cw }); p.text(c + 5, 171, icu, { w: cw });
  p.line("PE", [X0 + 9, PE_BAR], [X0 + 9, 222]); SYMBOL.earth(p, X0 + 9, 225);
  p.text(X0 + 14, 226, `Elektroda bumi${site.electrode ? `, ${site.electrode}` : ""}, tahanan diukur saat commissioning`);
  // The battery, once, with the first panel. AC side: its own breaker on the busbar. DC side: the port of the hybrid inverter.
  if (battery && (!of || of.no === 1)) {
    const bx = sx > 200 ? sx - 30 : 232, lines = [`BT1 ${battery.count} × ${battery.name}`, `${num(battery.capacityKwh, 1)} kWh, ${num(battery.powerKw, 1)} kW`];
    if (battery.bus === "panel-ac" && feeder) {
      p.line("KABEL_AC", [bx, BUS], [bx, 161]); SYMBOL.breaker(p, bx, 166); p.line("KABEL_AC", [bx, 171], [bx, 209]); cores(p, bx, 188, feeder.threePhase ? "3 + N" : "1 + N");
      p.text(bx - 3, 165, `QB1 ${num(feeder.mccbA)} A`, { a: "e", b: true });
      p.text(bx + 4, 192, "WB1", { b: true }); p.text(bx + 4, 195, feeder.cable ? `${mm2(feeder.cable.sizeMm2)} mm² ${feeder.cable.material}, ${feeder.lengthM === null ? "panjang belum ada" : `${num(feeder.lengthM, 0)} m`}` : "penampang belum ada");
      p.text(bx + 4, 198, `I ${num(feeder.currentA, 1)} A`);
    } else if (battery.bus === "inverter-dc") {
      p.line("BELUM_ADA", [bx, 190], [bx, 209]); p.text(bx, 188, "WB1 ke port baterai INV-1 (hybrid)", { a: "m", b: true });
    } else p.text(bx, 206, "Belum tersambung: inverter bukan hybrid", { a: "m", b: true });
    SYMBOL.battery(p, bx, 214); lines.forEach((t, i) => p.text(bx, 224 + i * 3, t, { a: "m", b: !i }));
  }
  if (pages > 1) p.text(X1 - 2, 132, `Lanjut ke ${pages - 1} lembar berikutnya`, { a: "e" });
  if (of) {
    p.text(c + 3, 192, `WA0 ke trafo TR${of.no}`, { b: true }); p.text(c + 3, 195, "kabel paralel atau busduct, menunggu jarak");
    SYMBOL.transformer(p, c + 20.3, y, "BELUM_ADA"); p.text(c + 20.3, y + 8, `TR${of.no}, ${of.kva ? `usulan ${num(of.kva)} kVA` : "ukuran belum ada"}`, { a: "m" });
    p.line("BELUM_ADA", [c + 26.6, y], [c + 50, y]); p.text(c + 52, y + 0.8, "Busbar 20 kV, lihat EL-001", { b: true });
    return;
  }
  p.text(c + 3, 192, "WA0 ke LVMDP", { b: true }); p.text(c + 3, 195, service ? `${serviceText(service)}, ${num(service.lengthM, 0)} m, ΔV ${num(service.dropPct, 2)}%` : "penampang menunggu panjang dan rute");
  // The way to the grid.
  const main = known(site.lvmdpMainA && site.lvmdpBusA), trafo = known(site.trafoKva), dash = (a: number, b: number) => p.line(trafo === "SIMBOL" ? "KABEL_AC" : "BELUM_ADA", [a, y], [b, y]);
  p.box(main, c + 14, y - 8, 26, 16); p.text(c + 27, y - 0.6, "LVMDP", { h: 2.2, a: "m", b: true }); p.text(c + 27, y + 3, site.lvmdpMainA ? `utama ${num(site.lvmdpMainA)} A` : "eksisting", { a: "m" }); if (site.lvmdpBusA) p.text(c + 27, y + 6, `busbar ${num(site.lvmdpBusA)} A`, { a: "m" });
  p.line(main, [c + 27, y + 8], [c + 27, y + 12]); p.line(main, [c + 26, y + 10.4], [c + 27, y + 12], [c + 28, y + 10.4]); p.text(c + 29.5, y + 12, "Beban eksisting");
  dash(c + 40, c + 55); SYMBOL.meter(p, c + 60, y, known(site.meter)); p.text(c + 60, y - 7, "Advanced meter PLN", { a: "m" }); if (site.meter) p.text(c + 60, y + 8, site.meter, { a: "m", w: 30 });
  if (site.exportKw !== undefined) p.text(c + 60, y + 11, site.exportKw ? `Ekspor maks ${num(site.exportKw, site.exportKw % 1 ? 1 : 0)} kW` : "Tanpa ekspor", { a: "m", b: true, w: 30 });
  dash(c + 65, c + 84.7); SYMBOL.transformer(p, c + 91, y, trafo); p.text(c + 91, y + 8, site.trafoKva ? `Trafo ${num(site.trafoKva)} kVA${site.trafoUkPct ? `, uk ${num(site.trafoUkPct, 2)}%` : ""}` : "Trafo, kVA belum ada", { a: "m" });
  dash(c + 97.3, c + 112); p.line("SIMBOL", [c + 112, y - 6], [c + 112, y + 6]); p.text(c + 113, y - 7, "Jaringan PLN", { a: "m", b: true });
}

/** A sample of every symbol used, so nobody has to guess. */
export function symbols(p: Pen, x: number, y: number, optimisers = false, battery = false): number {
  const list: Array<[(cx: number, cy: number) => void, string]> = [
    [(a, b) => SYMBOL.array(p, a, b), "Array modul surya"], [(a, b) => SYMBOL.inverter(p, a, b, true), "Inverter DC ke AC"],
    [(a, b) => SYMBOL.isolator(p, a, b), "Isolator, pemisah"], [(a, b) => SYMBOL.breaker(p, a, b), "Pemutus daya (MCCB)"],
    [(a, b) => SYMBOL.spd(p, a, b), "SPD, pengaman surja"], [(a, b) => SYMBOL.fuse(p, a, b), "Fuse"],
    [(a, b) => SYMBOL.earth(p, a, b), "Pembumian"], [(a, b) => SYMBOL.transformer(p, a, b, "SIMBOL"), "Transformator"],
  ];
  if (optimisers) list.push([(a, b) => SYMBOL.optimiser(p, a, b), "Optimiser"]);
  if (battery) list.push([(a, b) => SYMBOL.battery(p, a, b), "Baterai"]);
  list.forEach(([f, t], i) => { const cx = x + 8 + (i % 2) * 50, cy = y + 6 + Math.floor(i / 2) * 15; f(cx, cy); p.text(cx + 9, cy + 0.8, t, { w: 32 }); });
  y += 15 * Math.ceil(list.length / 2) + 1;
  for (const [l, t] of [["BELUM_ADA", "Butuh data survey, PLN atau datasheet"], ["BATAS_PANEL", "Batas satu panel"], ["PE", "Konduktor pelindung (PE)"]] as const) { p.line(l, [x, y], [x + 14, y]); p.text(x + 17, y + 0.8, t); y += 4; }
  return y + 2;
}

/** Panels on one overview sheet. */
export const PER_OVERVIEW = 6;
/** A plant with several AC panels: one column each, up to the medium voltage busbar and the grid. */
export function drawOverview(p: Pen, { rows, prot, panels, page }: { rows: InverterRow[]; prot: Protection[]; panels: Array<{ units: number[]; amps: number; kva: number | null }>; page: number }) {
  const from = page * PER_OVERVIEW, shown = panels.slice(from, from + PER_OVERVIEW), step = (X1 - X0) / PER_OVERVIEW, bus = 170;
  shown.forEach((q, i) => {
    const n = from + i + 1, x = X0 + step * i + 9, tx = x + 9, w = step - 19, mine = rows.filter((r) => q.units.includes(r.index)), say = (y: number, ...t: string[]) => t.forEach((v, k) => p.text(tx, y + k * 3, v, { h: 1.8, w, b: !k }));
    SYMBOL.array(p, x, 30); say(27, `${num(mine.reduce((a, r) => a + r.dcKwp, 0), 0)} kWp`, `${num(mine.reduce((a, r) => a + r.strings, 0))} string`);
    p.line("KABEL_DC", [x, 34], [x, 48]);
    SYMBOL.inverter(p, x, 55, mine[0].threePhase); say(52, `${mine.length} inverter`, `${num(mine.reduce((a, r) => a + r.inverter.ratedPowerKw, 0), 0)} kW`, `rincian P${n}`);
    p.line("KABEL_AC", [x, 62], [x, 78]); cores(p, x, 69, `${mine.length} × WA`);
    p.box("BATAS_PANEL", x - 7, 74, step - 4, 36); say(77.5, `ACDB-${n}`, `ΣIb ${num(q.amps, 0)} A`);
    p.line("BUSBAR", [x - 5, 84], [x + step - 14, 84]); p.line("KABEL_AC", [x, 78], [x, 92]); SYMBOL.breaker(p, x, 97); say(96, "Incomer", prot[mine[0].index].incomerA ? `${num(prot[mine[0].index].incomerA)} A` : "di luar deret");
    p.line("KABEL_AC", [x, 102], [x, 122]);
    // The transformer hangs between two verticals here, so its circles stand one over the other.
    p.line("BELUM_ADA", [x, 122], [x, 126]); p.circle("BELUM_ADA", x, 129.7, 4); p.circle("BELUM_ADA", x, 134.3, 4); p.line("BELUM_ADA", [x, 138.3], [x, 146]);
    say(129, `TR${n}`, q.kva ? `usulan ${num(q.kva)} kVA` : "ukuran belum ada", `20 kV / ${num(mine[0].vac)} V`);
    SYMBOL.breaker(p, x, 151, "y", "BELUM_ADA"); say(150, `QM${n}`, "20 kV"); p.line("BELUM_ADA", [x, 156], [x, bus]);
  });
  p.line("BUSBAR", [X0 + 2, bus], [X1 - 2, bus]); p.text(X1 - 4, bus - 1.8, "Busbar 20 kV, usulan", { h: 1.8, a: "e", b: true });
  const last = (page + 1) * PER_OVERVIEW >= panels.length;
  if (page || !last) p.text(X1 - 4, bus + 4, last ? "Lanjutan busbar dari lembar EL-001" : "Busbar berlanjut ke lembar berikutnya", { a: "e" });
  if (page) return;
  const x = X0 + 9;
  p.line("BELUM_ADA", [x, bus], [x, 180]); SYMBOL.breaker(p, x, 185, "y", "BELUM_ADA"); p.text(x + 9, 184, "QM0, pemutus utama 20 kV", { b: true }); p.text(x + 9, 187, "Proteksi dan setelan menurut syarat sambung PLN");
  p.line("BELUM_ADA", [x, 190], [x, 206], [x + 20, 206]); SYMBOL.meter(p, x + 25, 206, "BELUM_ADA"); p.text(x + 25, 215, "Meter transaksi", { a: "m" });
  p.line("BELUM_ADA", [x + 30, 206], [x + 60, 206]); p.line("SIMBOL", [x + 60, 199], [x + 60, 213]); p.text(x + 62, 206.8, "Jaringan PLN", { b: true });
}
