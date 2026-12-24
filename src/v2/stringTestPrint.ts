// The paper side of the string test: labels for both ends of every string, and the reports that go to the ERP.
import type { Project } from "../api";
import { num } from "./format";
import { esc } from "./print";
import { qrSvg } from "./qr";
import { DEFAULT_TOL, MAX_EARTH_OHM, MIN_INSULATION_MOHM, countStates, type Earth, type Result, type TestInfo } from "./stringTest";

const WORD: Record<Result["state"], string> = { todo: "Belum diukur", ok: "Lolos", check: "Periksa", fail: "Tidak lolos" };
export const stateWord = (s: Result["state"]) => WORD[s];

/** 24 labels of 70 × 37 mm on A4, a size sold as sticker sheets. */
export const LABEL_CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#000}.p{width:210mm;height:296mm;display:grid;grid-template-columns:repeat(3,70mm);grid-auto-rows:37mm;break-after:page}.p:last-child{break-after:auto}
.l{padding:3mm 4mm 3mm 5mm;display:grid;grid-template-columns:1fr auto 24mm;column-gap:2mm;align-content:center;align-items:center;overflow:hidden}.l svg{grid-column:3;grid-row:1/4;width:24mm;height:24mm}.l b{font-size:19pt;line-height:1}.l i{font:700 20pt/1 Arial;width:9mm;height:9mm;display:grid;place-items:center;border:.6mm solid #000;border-radius:50%}.l i.plus{background:#000;color:#fff}.l span{grid-column:1/3;font-size:8pt;line-height:1.2;margin-top:1.2mm}.l small{grid-column:1/3;font-size:6.5pt;margin-top:.8mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
/** `link`: the address that opens one string, for the QR code. */
export function labelsHtml(rows: Result[], project: string, link: (name: string) => string): string {
  const all = rows.flatMap((r) => { const qr = qrSvg(link(r.name)); return (["+", "−"] as const).map((s) => `<div class="l"><b>${esc(r.name)}</b><i class="${s === "+" ? "plus" : ""}">${s}</i><span>INV-${r.inverter + 1} ${esc(r.site)}, ${r.modules} modul${r.vocStc ? `, Voc ${num(r.vocStc, 0)} V` : ""}</span><small>${esc(project)}</small>${qr}</div>`); });
  const pages: string[] = [];
  for (let i = 0; i < all.length; i += 24) pages.push(`<div class="p">${all.slice(i, i + 24).join("")}</div>`);
  return pages.join("");
}

export const REPORT_CSS = `@page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;font:9pt/1.4 Arial,sans-serif;color:#111}h1{font-size:17pt;margin:0 0 1mm}h2{font-size:11pt;margin:6mm 0 2mm}table{width:100%;border-collapse:collapse}th,td{padding:1.2mm 1.2mm;border-bottom:.2mm solid #ccc;text-align:left;vertical-align:top}thead{display:table-header-group}tr{break-inside:avoid}.r{text-align:right}.r,.n{white-space:nowrap}.k th{width:32%;font-weight:400;color:#555}.bad{font-weight:700;color:#a11212}.warn{font-weight:700;color:#8a5a00}.s{font-size:7.5pt;color:#555}.noted td{border-bottom:0;break-after:avoid}.noted{break-after:avoid}.note td{padding-top:0;font-size:8pt;color:#444}.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8mm;margin-top:12mm;break-inside:avoid}.sign div{border-top:.2mm solid #111;padding-top:1.5mm;margin-top:16mm}`;
const day = (d?: string) => (d ? new Date(`${d}T00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "-");
const kv = (rows: Array<[string, unknown]>) => `<table class="k">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || "-")}</td></tr>`).join("")}</table>`;
const sign = `<div class="sign"><div>Diuji oleh</div><div>Diperiksa oleh</div><div>Disetujui oleh</div></div>`;
const mark = (s: Result["state"]) => `<span class="${s === "fail" ? "bad" : s === "check" ? "warn" : ""}">${WORD[s]}</span>`;

export function stringReportHtml(rows: Result[], info: TestInfo, project: Project | null, module: string | null): string {
  const n = countStates(rows), v = (x: number | null | undefined, k: number) => (typeof x === "number" ? num(x, k) : "-"), pct = (x: number | null) => (x === null ? "-" : `${x > 0 ? "+" : ""}${num(x, 1)}`);
  const tol = { ...DEFAULT_TOL, ...info }, people = [...new Set(rows.map((r) => r.r.by).filter(Boolean))].join(", ");
  return `<h1>Hasil uji string DC</h1><div>${esc(project?.name)}</div>
  ${kv([["Klien", project?.client_name], ["Tanggal uji", day(info.date)], ["Alat ukur", info.instrument], ["Diisi oleh", people], ["Modul", module ?? "Tipe belum dipilih"], ["Hasil", `${n.ok} lolos, ${n.check} perlu diperiksa, ${n.fail} tidak lolos, ${n.todo} belum diukur, dari ${rows.length} string`]])}
  <h2>Per string</h2><table><thead><tr><th>String</th><th>Letak</th><th class="r">Modul</th><th class="r">Sinar<br>W/m²</th><th class="r">Suhu<br>°C</th><th class="r">Voc<br>V</th><th class="r">Harapan<br>V</th><th class="r">Beda<br>%</th><th class="r">Isc<br>A</th><th class="r">Harapan<br>A</th><th class="r">Beda<br>%</th><th class="r">Isolasi<br>MΩ</th><th>Hasil</th></tr></thead><tbody>
  ${rows.map((x) => `<tr${x.notes.length ? ' class="noted"' : ""}><td><b>${esc(x.name)}</b></td><td class="n">INV-${x.inverter + 1} ${esc(x.site)}</td><td class="r">${x.modules}</td><td class="r">${v(x.r.g, 0)}</td><td class="r">${v(x.r.t, 0)}</td><td class="r">${v(x.r.voc, 1)}</td><td class="r">${v(x.vocExp, 1)}${x.vocBy === "peers" ? "*" : ""}</td><td class="r">${pct(x.vocDev)}</td><td class="r">${v(x.r.isc, 2)}</td><td class="r">${v(x.iscExp, 2)}${x.iscBy === "peers" ? "*" : ""}</td><td class="r">${pct(x.iscDev)}</td><td class="r">${x.r.ins === "OL" ? "OL" : v(x.r.ins as number, 1)}</td><td class="n">${mark(x.state)}</td></tr>${x.notes.length ? `<tr class="note"><td colspan="13">${esc(x.notes.join(" "))}</td></tr>` : ""}`).join("")}</tbody></table>
  <p class="s">Batas proyek ini: Voc ±${num(tol.vocTol, 1)}%, Isc ±${num(tol.iscTol, 1)}%, tahanan isolasi paling sedikit ${MIN_INSULATION_MOHM} MΩ. Harapan dihitung dari datasheet pada sinar dan suhu yang diukur. Tanda * berarti dibandingkan dengan nilai tengah string yang sama panjang. OL: melebihi batas baca alat.</p>${sign}`;
}

export function earthReportHtml(rows: Earth[], info: TestInfo, project: Project | null): string {
  return `<h1>Hasil uji pembumian</h1><div>${esc(project?.name)}</div>${kv([["Klien", project?.client_name], ["Tanggal uji", day(info.date)], ["Alat ukur", info.instrument]])}
  <h2>Per titik</h2><table><thead><tr><th>Titik</th><th class="r">Tahanan (Ω)</th><th class="r">Batas (Ω)</th><th>Hasil</th></tr></thead><tbody>${rows.map((e) => `<tr><td>${esc(e.name || "-")}</td><td class="r">${e.ohm === null ? "-" : num(e.ohm, 2)}</td><td class="r">&lt; ${MAX_EARTH_OHM}</td><td>${mark(e.ohm === null ? "todo" : e.ohm < MAX_EARTH_OHM ? "ok" : "fail")}</td></tr>`).join("")}</tbody></table>
  <p class="s">Batas ${MAX_EARTH_OHM} Ω mengikuti PUIL.</p>${sign}`;
}

export const documentHtml = (title: string, css: string, body: string) => `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}</body></html>`;
