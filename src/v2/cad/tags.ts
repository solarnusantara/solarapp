// Every code the single line diagram and the cable schedule print, as labels to stick on the thing itself.
import type { StudioDesign } from "../design";
import { protection, type InverterRow } from "../electrical";
import { num } from "../format";
import { esc } from "../print";
import { toCsv, type CableList } from "./cables";
import { tag } from "./sld";
import { joinList, joinText } from "../joins";

export interface Tag { tag: string; /** What it is, or which way the cable goes. */ text: string; kind: "device" | "cable"; /** A cable is marked at both ends. */ copies: number }

export function tagList(d: StudioDesign, rows: InverterRow[], list: CableList): Tag[] {
  const s = d.solution;
  const m = d.micro;
  if (!m && (!s || !rows.length)) return [];
  const out: Tag[] = [], device = (t: string, text: string) => out.push({ tag: t, text, kind: "device", copies: 1 }), many = (s?.acPanels.length ?? 1) > 1;
  if (m) {
    for (const u of m.units) device(`MI${u.no}`, `Mikroinverter, ${num(u.modules.length)} modul`);
    for (const b of m.branches) device(`QB${b.no}`, `MCB cabang ${b.breakerA ? `${num(b.breakerA)} A` : ""}`.trim());
    if (m.units.length) { device("ACDB", "Panel AC surya"); device("QA0", "Incomer ACDB"); device("FA1", "SPD AC, ACDB"); }
  }
  // One sticker per optimiser, numbered along its string from the plus end.
  const per = s?.optimiser?.per;
  if (per) for (const x of list.strings) for (let k = 0; k * per < x.at.length; k++) device(`OP${x.name}.${k + 1}`, `Optimiser string ${x.name}`);
  for (const r of s ? rows : []) {
    const n = tag(r), p = protection(d, rows, r.index)!;
    device(`PV${n}`, `Array ke ${r.label}, ${num(r.strings)} string`);
    device(r.label, `Inverter ${r.inverter.model}`);
    if (p.dc[0].picked?.startsWith("gPV")) device(`FC${n}`, `Fuse string ${p.dc[0].picked}, ${r.label}`);
    device(`QD${n}`, `Isolator DC ${r.label}`);
    device(`FD${n}`, `SPD DC ${r.label}`);
    device(`QA${n}`, `MCCB ${num(p.mccbA)} A, ${r.label}`);
  }
  for (const j of joinList(d, rows)) device(j.tag, joinText(j).slice(j.tag.length + 1));
  s?.acPanels.forEach((_, k) => {
    const first = rows.find((r) => r.panel === k);
    if (!first) return;
    const at = many ? `ACDB-${k + 1}` : "ACDB", q = protection(d, rows, first.index)!;
    device(at, "Panel AC surya");
    device(many ? `QA0-${k + 1}` : "QA0", `Incomer ${num(q.incomerA)} A, ${at}`);
    device(many ? `FA1-${k + 1}` : "FA1", `SPD AC, ${at}`);
    if (many) device(`TR${k + 1}`, `Trafo ${at}`);
  });
  for (const e of d.pins?.filter((q) => q.kind === "electrode") ?? []) device(e.tag, "Elektroda bumi");
  for (const c of list.cables) out.push({ tag: c.tag, text: `${c.from} ke ${c.to}`, kind: "cable", copies: 2 });
  return out;
}

/** The same 70 × 37 mm stickers as the string labels. */
export const TAG_CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#000}.p{width:210mm;height:296mm;display:grid;grid-template-columns:repeat(3,70mm);grid-auto-rows:37mm;break-after:page}.p:last-child{break-after:auto}
.l{padding:3mm 5mm;display:flex;flex-direction:column;justify-content:center;overflow:hidden}.l b{font-size:20pt;line-height:1;white-space:nowrap}.l span{font-size:9pt;line-height:1.25;margin-top:2mm}.l small{font-size:6.5pt;margin-top:1mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
export function tagLabelsHtml(tags: Tag[], project: string): string {
  const all = tags.flatMap((t) => Array.from({ length: t.copies }, () => `<div class="l"><b>${esc(t.tag)}</b><span>${esc(t.text)}</span><small>${esc(project)}</small></div>`));
  const pages: string[] = [];
  for (let i = 0; i < all.length; i += 24) pages.push(`<div class="p">${all.slice(i, i + 24).join("")}</div>`);
  return pages.join("");
}
export const tagsCsv = (tags: Tag[]): string => toCsv([["Kode", "Keterangan", "Jenis", "Jumlah label"], ...tags.map((t) => [t.tag, t.text, t.kind === "cable" ? "Penanda kabel" : "Label alat", String(t.copies)])]);
