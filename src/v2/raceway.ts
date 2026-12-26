// Sizes for tray and conduit, from how full they may be. The limit is somebody's figure with a source; no
// limit or size is assumed here.
import { cableList, trayLegs, type Cable, type CableList } from "./cad/cables";
import type { StudioDesign } from "./design";
import type { SavedLayout } from "../engine/layoutStore";
import { num } from "./format";
import type { SiteData } from "./siteData";

/** "100, 200 300" as widths or inner diameters a supplier sells, smallest first. */
export const sizeList = (text: string | undefined): number[] => [...new Set((text ?? "").replace(/(\d),(\d)(?!\d)/g, "$1.$2").split(/[\s;,]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
const pick = (need: number | null, sizes: number[]) => (need === null ? null : sizes.find((x) => x >= need) ?? null);

export interface TrayProposal { /** Narrowest that keeps every stretch within the limit. */ needMm: number; pickMm: number | null }
export function trayProposal(d: StudioDesign, layout: SavedLayout | null, list: CableList): TrayProposal | null {
  const needs = trayLegs(d, layout, list).flatMap((t) => (t.needWidthMm === null || !(t.dc + t.ac + t.pe) ? [] : [t.needWidthMm]));
  if (!needs.length) return null;
  const needMm = Math.max(...needs);
  return { needMm, pickMm: pick(needMm, sizeList(d.site.traySizes)) };
}

export interface Conduit { side: "DC" | "AC"; /** Metres of conduit outside the tray, one circuit each. */ lengthM: number; /** Smallest inner diameter for the fullest circuit. */ needMm: number | null; pickMm: number | null; /** Of the typed inner diameter. */ fillPct: number | null }
const outside = (c: Cable) => (c.route ? Math.max(0, c.route.mm - (c.route.use ? c.route.use.to - c.route.use.from : 0)) / 1000 : 0);
/** One conduit holds one circuit: the two poles of a string, or an AC cable with its PE. */
export function conduits(site: SiteData, list: CableList): Conduit[] {
  return (["DC", "AC"] as const).flatMap((side) => {
    const circuits = new Map<string, Cable[]>();
    for (const c of list.cables) {
      if (c.kind === "earth" || (c.kind === "dc") !== (side === "DC") || outside(c) <= 0) continue;
      const key = side === "DC" ? c.tag.replace(/[+-]$/, "") : c.tag.replace(/^(WA|PE)/, "");
      circuits.set(key, [...(circuits.get(key) ?? []), c]);
    }
    if (!circuits.size) return [];
    const all = [...circuits.values()], known = all.every((l) => l.every((c) => c.odMm !== null));
    const squares = known ? Math.max(...all.map((l) => l.reduce((a, c) => a + c.odMm! ** 2, 0))) : null;
    const needMm = squares !== null && site.conduitFillPct ? Math.ceil(Math.sqrt(squares / (site.conduitFillPct / 100))) : null;
    return [{ side, lengthM: all.reduce((a, l) => a + Math.max(...l.map(outside)), 0), needMm, pickMm: pick(needMm, sizeList(site.conduitSizes)),
      fillPct: squares !== null && site.conduitIdMm ? (squares / site.conduitIdMm ** 2) * 100 : null }];
  });
}

export const sourceText = (s: string | undefined) => (s ? `sumber: ${s}` : "sumber belum diisi");
export function conduitText(c: Conduit, site: SiteData): string {
  const size = c.pickMm !== null ? `diameter dalam ${num(c.pickMm)} mm` : c.needMm !== null ? `diameter dalam paling sedikit ${num(c.needMm)} mm` : site.conduitFillPct ? "diameter kabel belum ada" : "batas isi konduit belum diisi";
  return `Konduit ${c.side} ${num(c.lengthM, 1)} m, ${size}${c.fillPct === null ? "" : `, isi ${num(c.fillPct)} % pada ${num(site.conduitIdMm!)} mm`}`;
}

type Line = { id: string; category: string; description: string; specification: string; unit: string; quantity: number | null; from: string };
/** The bill of materials with the sizes worked out. Unchanged until somebody gives a limit or a size list. */
export function racewayLines(lines: Line[], d: StudioDesign, layout: SavedLayout | null): Line[] {
  if (!d.site.traySizes && !d.site.conduitFillPct) return lines;
  const list = cableList(d), tray = d.site.traySizes ? trayProposal(d, layout, list) : null, pipes = d.site.conduitFillPct ? conduits(d.site, list) : [];
  const piped = pipes.map((c): Line => ({ id: `sync-conduit-${c.side.toLowerCase()}`, category: "Cable Tray", description: `Konduit kabel ${c.side}`, unit: "m", quantity: Math.ceil(c.lengthM),
    specification: c.pickMm !== null ? `Diameter dalam ${num(c.pickMm)} mm` : c.needMm !== null ? `Diameter dalam paling sedikit ${num(c.needMm)} mm` : "Diameter kabel belum ada",
    from: `Kabel ${c.side} di luar tray, satu rangkaian satu konduit, isi paling banyak ${num(d.site.conduitFillPct!)} %` }));
  return [...lines.filter((l) => !(piped.length && l.id === "sync-conduit")).map((l) => (tray && l.id === "tray" ? { ...l, specification: `${l.specification}. Menurut batas isi: ${tray.pickMm !== null ? `lebar ${num(tray.pickMm)} mm` : `paling sedikit ${num(tray.needMm)} mm, tidak ada di daftar lebar`}` } : l)), ...piped];
}
