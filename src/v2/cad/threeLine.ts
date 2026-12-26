// Three line diagram: every conductor of the AC side by itself, from the terminals of the inverter to the service panel.
// Solid lines come from the design; dashed ones need survey, utility or datasheet values.
import { peSizeMm2, type InverterRow, type Protection } from "../electrical";
import type { ElectricalSolution } from "../../electricalEngine";
import { num } from "../format";
import type { SiteData } from "../siteData";
import type { Layer, Pen } from "./pen";
import { lightning } from "../lightning";
import { SYMBOL, tag } from "./sld";

/** Branches drawn on the sheet of one panel. The others are wired the same way and are listed in EL-001. */
export const PER_THREE_LINE = 3;
export const conductors = (threePhase: boolean): string[] => (threePhase ? ["L1", "L2", "L3", "N"] : ["L", "N"]);

const X0 = 24, X1 = 296, BUS = 128, GAP = 6, PITCH = 7;
export const pole = (p: Pen, x: number, y: number, l: Layer) => { p.line(l, [x, y - 5], [x, y - 3]); p.line(l, [x, y + 5], [x, y + 3], [x - 2.2, y - 2.6]); p.line("SIMBOL", [x - 0.9, y - 3.9], [x + 0.9, y - 2.1]); p.line("SIMBOL", [x + 0.9, y - 3.9], [x - 0.9, y - 2.1]); };
/** The poles of one breaker move together: two thin lines, as in IEC 60617. */
const link = (p: Pen, a: number, b: number, y: number) => { for (const d of [-0.4, 0.4]) p.line("SIMBOL", [a - 1.1, y + d], [b - 1.1, y + d]); };
export const joint = (p: Pen, x: number, y: number) => p.circle("SIMBOL", x, y, 0.7, "solid");

export function drawThreeLine(p: Pen, { rows, prot, solution: s, panel, trafo, site }: { rows: InverterRow[]; prot: Protection[]; solution: ElectricalSolution; /** Name of the AC panel. */ panel: string; site: SiteData; /** The panel feeds a transformer of its own instead of the service panel. */ trafo: string | null }) {
  const three = rows[0].threePhase, names = conductors(three), phases = names.length - 1, shown = rows.slice(0, PER_THREE_LINE), step = (X1 - X0) / PER_THREE_LINE, inc = prot[rows[0].index];
  const busY = (k: number) => BUS + k * GAP, peY = BUS + names.length * GAP + 4;
  shown.forEach((r, i) => {
    const x = X0 + step * i + 14, at = (k: number) => x + k * PITCH, peX = at(names.length), pr = prot[r.index], tx = peX + 6, w = X0 + step * (i + 1) - tx - 2;
    const say = (y: number, ...t: string[]) => t.forEach((q, k) => p.text(tx, y + k * 3.2, q, { h: 1.8, w, b: !k }));
    // Two poles in, every phase out: the terminals of this inverter type.
    p.line("KABEL_DC", [x + 4, 20], [x + 4, 34]); p.line("KABEL_DC", [x + 14, 20], [x + 14, 34]); p.text(x + 4, 18, "DC+", { h: 1.8, a: "m" }); p.text(x + 14, 18, "DC-", { h: 1.8, a: "m" });
    say(22, `${num(r.strings)} string`, s.optimiser ? `maks ${num(s.inverter.maxDcVoltageV, 0)} V` : `Voc ${num(s.stringVocColdV, 0)} V`);
    p.box("SIMBOL", x - 5, 34, peX - x + 10, 20); p.line("SIMBOL", [x - 5, 54], [peX + 5, 34]); p.text(x, 40, "=", { h: 3, a: "m" }); p.text(peX, 51, three ? "3~" : "1~", { h: 2.5, a: "m" });
    say(39, r.label, r.inverter.model, `${num(r.inverter.ratedPowerKw, r.inverter.ratedPowerKw % 1 ? 1 : 0)} kW, Iac ${num(r.ibA, 1)} A`);
    names.forEach((n, k) => {
      const breaks = k < phases;
      p.text(at(k) + 0.8, 57.5, n, { h: 1.6 });
      p.line("KABEL_AC", [at(k), 54], [at(k), 95]);
      if (breaks) pole(p, at(k), 100, "SIMBOL"); else p.line("KABEL_AC", [at(k), 95], [at(k), 105]);
      p.line("KABEL_AC", [at(k), 105], [at(k), busY(k)]); joint(p, at(k), busY(k));
    });
    link(p, at(0), at(phases - 1), 100);
    p.text(peX + 0.8, 57.5, "PE", { h: 1.6 }); p.line("PE", [peX, 54], [peX, peY]); joint(p, peX, peY);
    say(74, `WA${tag(r)}`, `Fase ${num(s.acCable.sizeMm2)} mm² ${s.acCable.material}`, `PE ${num(peSizeMm2(s.acCable.sizeMm2))} mm² Cu`, `L ${r.acLengthM === null ? "belum ada" : `${num(r.acLengthM, 0)} m`}`);
    say(98, `QA${tag(r)}, ${num(pr.mccbA)} A`, `${phases} kutub, N tidak diputus`);
  });
  p.box("BATAS_PANEL", X0, 90, X1 - X0, peY + 42 - 90); p.text(X1 - 2, 94, `${panel}, panel AC surya`, { h: 2.2, a: "e", b: true });
  names.forEach((n, k) => { p.line("BUSBAR", [X0 + 6, busY(k)], [X1 - 4, busY(k)]); p.text(X0 + 5, busY(k) + 0.8, n, { h: 2, a: "e", b: true }); });
  p.line("PE", [X0 + 6, peY], [X1 - 4, peY]); p.text(X0 + 5, peY + 0.8, "PE", { h: 2, a: "e", b: true });
  p.text(X1 - 5, BUS - 1.8, `${num(rows[0].vac)} V, 50 Hz`, { h: 1.8, a: "e" });

  // Incomer: from the busbars down and out to the service panel.
  const x = X0 + 14, at = (k: number) => x + k * PITCH, q0 = peY + 16, out = peY + 52, peX = at(names.length);
  names.forEach((_, k) => {
    joint(p, at(k), busY(k)); p.line("KABEL_AC", [at(k), busY(k)], [at(k), q0 - 5]);
    if (k < phases) pole(p, at(k), q0, "SIMBOL"); else p.line("KABEL_AC", [at(k), q0 - 5], [at(k), q0 + 5]);
    p.line("KABEL_AC", [at(k), q0 + 5], [at(k), peY + 38]); p.line("BELUM_ADA", [at(k), peY + 38], [at(k), out]);
  });
  link(p, at(0), at(phases - 1), q0);
  joint(p, peX, peY); p.line("PE", [peX, peY], [peX, out]);
  p.text(peX + 6, q0 - 1, `QA0 incomer ${num(inc.incomerA)} A, ${phases} kutub`, { b: true }); p.text(peX + 6, q0 + 2.4, `ΣIb ${num(rows.reduce((a, r) => a + r.ibA, 0), 1)} A, N tidak diputus`);
  p.box(!trafo && site.lvmdpMainA ? "SIMBOL" : "BELUM_ADA", x - 5, out, peX - x + 10, 12); p.text((x + peX) / 2, out + 5.4, trafo ?? "LVMDP eksisting", { h: 2.2, a: "m", b: true }); p.text((x + peX) / 2, out + 9, trafo ? "ukuran usulan" : site.lvmdpMainA ? `utama ${num(site.lvmdpMainA)} A` : "data dari survey", { a: "m" });
  p.text(peX + 8, out + 5, trafo ? "Titik netral trafo dan pembumiannya menunggu desain trafo" : site.meter ? `Meter: ${site.meter}` : "Meter, trafo arus dan trafo PLN menunggu data survey"); if (site.earthing) p.text(peX + 8, out + 8.4, `Sistem pembumian ${site.earthing}`);

  // One surge protector per live conductor, all to PE.
  const sx = X0 + step + 60;
  names.forEach((n, k) => {
    const u = sx + k * 12, y = peY + 14;
    joint(p, u, busY(k)); p.line("KABEL_AC", [u, busY(k)], [u, y - 6]); if (k < phases) SYMBOL.fuse(p, u, y - 2); else p.line("KABEL_AC", [u, y - 6], [u, y + 2]); p.line("SIMBOL", [u, y + 2], [u, y + 5]); SYMBOL.spd(p, u, y + 8); p.line("PE", [u, y + 11], [u, y + 16]); p.text(u + 2.4, y + 9, n, { h: 1.6 });
  });
  const end = sx + (names.length - 1) * 12 + 10; p.line("PE", [sx, peY + 30], [end, peY + 30], [end, peY]); joint(p, end, peY);
  p.text(end + 3, peY + 13, `FA1 SPD AC tipe ${lightning(site).spd}`, { b: true }); p.text(end + 3, peY + 16.4, `Uc ${num(inc.spdUc)} V`); p.text(end + 3, peY + 19.8, "Fuse fase menurut datasheet SPD");
}
