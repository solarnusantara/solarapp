// The sheets as a vector PDF at true scale, without a print window in between.
import type { jsPDF } from "jspdf";
import { PAPERS, type PaperName } from "./paper";
import { LAYERS, paintOf, textW, type Ent, type Pt } from "./pen";

const FONT = "SonusGambar", INK = "#111111", PT = 72 / 25.4;

export interface Fonts { regular: string; bold: string }
/** Files as base64, which is how the PDF library takes a font. */
export const base64 = (data: ArrayBuffer): string => { const b = new Uint8Array(data); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
let fonts: Promise<Fonts> | null = null;
const loadFonts = () => (fonts ??= Promise.all([import("./font/gambar-regular.ttf?url"), import("./font/gambar-bold.ttf?url")].map(async (m) => { const r = await fetch((await m).default); if (!r.ok) throw new Error("Huruf untuk PDF tidak bisa diambil. Coba lagi."); return base64(await r.arrayBuffer()); }))
  .then(([regular, bold]) => ({ regular, bold }), (e) => { fonts = null; throw e; }));

/** One sheet on the current page. The same marks as `Ents` puts on screen. */
export function drawEnts(d: jsPDF, ents: Ent[], colour = false) {
  let now = "";
  const pen = (w: number, dash: readonly number[] | undefined, fill: string | null) => {
    const key = `${w}|${dash}|${fill}`;
    if (key === now) return;
    now = key; d.setLineWidth(w); d.setLineDashPattern(dash ? [...dash] : [], 0);
    if (fill) d.setFillColor(fill);
  };
  const trace = (pts: Pt[], close: boolean) => { pts.forEach((p, i) => (i ? d.lineTo(p.x, p.y) : d.moveTo(p.x, p.y))); if (close) d.close(); };
  d.setLineJoin("round");
  for (const e of ents) {
    if (e.k === "text") {
      const size = e.h / 0.7;
      d.setFont(FONT, e.b ? "bold" : "normal"); d.setFontSize(size * PT); d.setTextColor(paintOf(e.l, colour, e.aci ?? e.as?.aci));
      const w = d.getTextWidth(e.t), back = e.a === "m" ? w / 2 : e.a === "e" ? w : 0, a = ((e.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): Pt => ({ x: e.x + u * c - v * s, y: e.y + u * s + v * c });
      if (e.clear) { const wide = Math.max(w, textW(e.t, e.h) * 0.92), left = (e.a === "m" ? -wide / 2 : e.a === "e" ? -wide : 0) - 0.4; pen(0, undefined, "#ffffff"); trace([at(left, -e.h - 0.5), at(left + wide + 0.8, -e.h - 0.5), at(left + wide + 0.8, 0.5), at(left, 0.5)], true); d.fill(); }
      const p = at(-back, 0);
      d.text(e.t, p.x, p.y, e.rot ? { angle: -e.rot } : undefined);
      now = "";
    } else if (e.k === "image") {
      // The name lets a logo on every sheet be stored in the file once.
      d.addImage(e.data, e.data.startsWith("data:image/jpeg") ? "JPEG" : "PNG", e.x, e.y, e.w, e.h, `${e.data.length}-${e.data.slice(-24)}`, "FAST");
      now = "";
    } else if (e.k === "area") { pen(0, undefined, e.fill); for (const ring of e.rings) trace(ring, true); d.fillEvenOdd(); }
    else {
      const l = LAYERS[e.l], fill = e.fill === "solid" ? INK : e.fill ?? null;
      pen(e.w ?? l.pen, "dash" in l ? l.dash : undefined, fill);
      d.setDrawColor(e.l === "PV_MODUL" && !colour ? "#555555" : paintOf(e.l, colour, e.aci ?? e.as?.aci));
      if (e.k === "circle") d.circle(e.x, e.y, e.r, fill ? "FD" : "S");
      else if (e.pts.length > 1) { trace(e.pts, !!e.close); if (fill) d.fillStroke(); else d.stroke(); }
    }
  }
}

const pause = () => new Promise<void>((ok) => setTimeout(ok));
export async function sheetsPdf(sheets: Array<{ no: string; title: string; ents: Ent[]; paper?: PaperName }>, title: string, o: { step?: (done: number) => void; fonts?: Fonts; colour?: boolean } = {}): Promise<Blob> {
  const [{ jsPDF: Pdf }, f] = await Promise.all([import("jspdf"), o.fonts ?? loadFonts()]);
  const size = (s?: { paper?: PaperName }): [number, number] => { const q = PAPERS[s?.paper ?? "A3"]; return [q.w, q.h]; };
  const d = new Pdf({ orientation: "landscape", unit: "mm", format: size(sheets[0]), compress: true, putOnlyUsedFonts: true });
  for (const [style, data] of [["normal", f.regular], ["bold", f.bold]] as const) { d.addFileToVFS(`${FONT}-${style}.ttf`, data); d.addFont(`${FONT}-${style}.ttf`, FONT, style); }
  d.setDocumentProperties({ title });
  for (const [i, s] of sheets.entries()) {
    if (i) d.addPage(size(s), "landscape");
    drawEnts(d, s.ents, o.colour);
    d.outline.add(null, `${s.no} ${s.title}`, { pageNumber: i + 1 });
    // A set of a hundred sheets must not freeze the page.
    if (i % 4 === 3) { o.step?.(i + 1); await pause(); }
  }
  return d.output("blob");
}
