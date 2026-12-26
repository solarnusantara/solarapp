// The building seen from two sides of the plan: walls, roof edge, parapet, ridge and gutter from the heights entered.
import type { SavedLayout } from "../../engine/layoutStore";
import { sheet, source, strip, type Draft } from "../cad/details";
import { Detail, mmText } from "../cad/detailKit";
import { Pen } from "../cad/pen";
import type { StudioDesign } from "../design";
import { num } from "../format";
import type { Gap } from "../siteData";
import { surveyOf } from "../survey";
import { buildingOf, parapetMm } from "./building";
import { laddersOf } from "./ladder";

/** null while the eave height is unknown: a wall of a made-up height would be read as measured. */
export function elevationSheet(d: StudioDesign, layout: SavedLayout | null): Draft | null {
  const h = buildingOf(layout), eave = h.eaveM ?? surveyOf(layout).heightM;
  const segs = ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length > 2);
  if (d.ground || !eave || !segs.length) return null;
  const H = eave * 1000, ridge = h.ridgeM ? h.ridgeM * 1000 : null, p = new Pen();
  const parapets = segs.map((s) => Math.max(0, ...s.polygon.map((_: unknown, i: number) => parapetMm(s, i))));
  const top = Math.max(H + Math.max(0, ...parapets), ridge ?? 0);
  const ladders = laddersOf(layout);
  (["x", "y"] as const).forEach((axis, view) => {
    const spans = segs.map((s) => { const v = s.polygon.map((q: any) => q[axis] as number); return [Math.min(...v), Math.max(...v)] as const; });
    const lo = Math.min(...spans.map((s) => s[0])), W = Math.max(...spans.map((s) => s[1])) - lo;
    const det = new Detail(p, { x: 21, y: 11 + view * 115, w: 279, h: 113 }, axis === "x" ? "Tampak depan, dari sisi bawah denah" : "Tampak samping, dari sisi kanan denah",
      { x: -W * 0.08, y: -600, w: W * 1.16, h: top + 1200 }, ["Dinding bangunan", "Tepi atap", ...(parapets.some(Boolean) ? ["Parapet"] : []), ...(ladders.length ? ["Tangga akses"] : [])], { dimsBelow: 2 });
    det.line("TANAH", [-W * 0.08, 0], [W * 1.08, 0]);
    spans.forEach(([a, b], i) => {
      const x = a - lo, w = b - a;
      det.rect("RANGKA", x, 0, w, H, "#fff"); det.line("SEGMEN", [x, H], [x + w, H]);
      if (parapets[i]) det.rect("RANGKA", x, H, w, parapets[i], "#fff");
    });
    if (ridge) { det.line("SEGMEN", [0, ridge], [W, ridge]); det.note(W / 2, ridge + 100, `Nok ${mmText(Math.round(ridge))}`, "m"); }
    if (h.gutterM) { det.line("RANGKA", [0, h.gutterM * 1000], [W, h.gutterM * 1000]); det.note(W * 0.02, h.gutterM * 1000 - 400, `Talang ${mmText(Math.round(h.gutterM * 1000))}`); }
    for (const q of ladders) { const x = q[axis] - lo; for (const dx of [-200, 200]) det.line("RANGKA", [x + dx, 0], [x + dx, H + 1000]); for (let y = 300; y < H; y += 300) det.line("RANGKA", [x - 200, y], [x + 200, y]); }
    det.item(W * 0.5, H * 0.4); det.item(W * 0.75, H); if (parapets.some(Boolean)) det.item(spans[parapets.findIndex(Boolean)][0] - lo + 200, H + Math.max(...parapets) / 2); if (ladders.length) det.item(ladders[0][axis] - lo, H * 0.7);
    det.dimX(0, W, 0, num(Math.round(W)));
    det.dimY(0, H, 0, `tinggi lisplang ${mmText(Math.round(H))}`);
    if (ridge) det.dimY(0, ridge, 0, `nok ${mmText(Math.round(ridge))}`, 1);
    det.end();
  });
  // A flat roof has no ridge, so its height is not asked for.
  const missing: Gap[] = [];
  strip(p, ["Panjang dinding diambil dari garis atap di layout, bukan dari ukuran dinding. Jendela, pintu dan atap miring tidak digambar.", source("Sumber data", d.site.frameSource)], missing);
  return sheet("elevations", "PV-011", "Tampak bangunan", p, missing);
}
