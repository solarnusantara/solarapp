// From one Maps link and a size to a project that already has a layout, so energy, BoQ and proposal can follow at once.
// The layout is a plain rectangle of the asked size, not the client's roof; `isStarter` keeps saying so until somebody edits it.
import type { PowerCalculatorData } from "../api";
import type { PVModuleSpec } from "../pvDatabase";
import type { SavedLayout } from "../engine/layoutStore";
import { satelliteUrl } from "../GoogleMapsModal";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { emptyMonths, pastedValues } from "./calculator";
import { planScale } from "../pv/slope";
import { standardOf } from "../pv/aisles";
import { SIZING_DEFAULTS, sizeSystems, topologyOf } from "./sizing";

export interface Point { lat: number; lng: number }
/** A pasted "lat, lng" or a full Google Maps address. A short link has no position in it; the server has to follow that one. */
export function parsePoint(text: string): Point | null {
  // Written the Indonesian way, as this app shows it: -6,32750, 107,15030.
  const s = text.trim().replace(/^\(?\s*(-?\d{1,3}),(\d{3,})\s*[,;\s]\s*(-?\d{1,3}),(\d{3,})\s*\)?$/, "$1.$2, $3.$4"), n = "(-?\\d{1,3}\\.\\d+)";
  // !3d!4d is the marked place; @ is only the middle of the window, so it comes last.
  for (const re of [`^\\(?\\s*${n}\\s*[,;\\s]\\s*${n}\\s*\\)?$`, `!3d${n}!4d${n}`, `[?&](?:q|query|ll|destination)=${n}(?:,|%2C)\\+?${n}`, `/search/${n},\\+?${n}`, `@${n},${n}`]) {
    const m = new RegExp(re, "i").exec(s);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) return { lat, lng }; }
  }
  return null;
}
export async function findPoint(text: string): Promise<Point | null> {
  const at = parsePoint(text);
  if (at || !/^https?:\/\//i.test(text.trim())) return at;
  const r = await fetch("/api/project-maps/resolve-gmaps", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: text.trim() }) }).then((x) => x.json()).catch(() => null);
  return r?.ok === true && Number.isFinite(r.lat) && Number.isFinite(r.lng) ? { lat: r.lat, lng: r.lng } : null;
}

const GAP = 20, SETBACK = 500, MARGIN = 5000, STARTER = "seg-awal";
/** Columns and rows that hold at least `count` modules with the fewest to spare, about twice as wide as deep. */
export function gridFor(count: number, w: number, h: number): { cols: number; rows: number } {
  let best = { cols: count, rows: 1 }, score = Infinity;
  for (let rows = 1; rows <= Math.max(1, Math.ceil(Math.sqrt(count) * 1.5)); rows++) {
    const cols = Math.ceil(count / rows), s = (cols * rows - count) / count + 0.05 * Math.abs(Math.log((cols * w) / (rows * h) / 2));
    if (s < score) { score = s; best = { cols, rows }; }
  }
  return best;
}

export function starterLayout(i: { at: Point; address: string; kwp: number; ground: boolean; module: Pick<PVModuleSpec, "id" | "powerWp" | "widthMm" | "heightMm"> }): SavedLayout {
  const sides = [i.module.widthMm ?? 1134, i.module.heightMm ?? 2382], w = Math.min(...sides), h = Math.max(...sides);
  const { cols, rows: want } = gridFor(Math.ceil((i.kwp * 1000) / i.module.powerWp - 1e-9), w, h);
  // On the ground two rows share a table and the tables stand apart, so an odd row count would waste a table.
  const rows = i.ground && want > 1 && want % 2 ? want + 1 : want, columns = rows === want ? cols : Math.ceil((i.kwp * 1000) / i.module.powerWp / rows - 1e-9);
  const spacing = i.ground ? 2000 : 0, breaks = i.ground ? Math.ceil(rows / 2) - 1 : 0;
  // On a roof the rows look shorter from above, so the rectangle is that much smaller too.
  const lies = { tilt: 10, azimuth: 0, slopeNorth: i.ground ? undefined : 0 }, seen = planScale(lies);
  const aisles = standardOf({ system: i.ground ? "Ground-mounted" : "Rooftop" });
  /** Room for the strips between the blocks. */
  const strips = (n: number, size: number, block: number, aisle: number) => (block && aisle > GAP ? (Math.ceil(n / Math.max(1, Math.floor((block - size) / (size + GAP)) + 1)) - 1) * (aisle - GAP) : 0);
  const width = Math.ceil((columns * w + (columns - 1) * GAP + strips(columns, w, aisles.blockXMm, aisles.aisleXMm)) * seen.x) + 2 * SETBACK, height = Math.ceil((rows * h + (rows - 1) * GAP + strips(rows, h, aisles.blockYMm, aisles.aisleYMm)) * seen.y) + breaks * (spacing - GAP) + 2 * SETBACK;
  const polygon = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => ({ x: x + MARGIN, y: y + MARGIN }));
  const segment: FieldSegment = { id: STARTER, name: "Perkiraan awal", color: "#38bdf8", polygon, orientation: "portrait", ...lies, ...(!i.ground && aisles), gap: GAP, setback: SETBACK,
    moduleWatts: i.module.powerWp, moduleWidth: w, moduleHeight: h, moduleId: i.module.id, ...(i.ground && { tableRows: 2, rowSpacing: spacing }), panels: [], visible: true };
  segment.panels = generatePanelsForSegment(segment);
  const areaWidth = width + 2 * MARGIN, areaHeight = height + 2 * MARGIN, picture = satelliteUrl(i.at, areaWidth / 1000, areaHeight / 1000);
  return {
    settings: { system: i.ground ? "Ground-mounted" : "Rooftop", areaWidth, areaHeight, moduleId: i.module.id, panelWatts: i.module.powerWp, watts: i.module.powerWp, moduleWidth: w, moduleHeight: h, orientation: "portrait", tilt: 10, azimuth: 0, gap: GAP, setback: SETBACK, starter: JSON.stringify(polygon) },
    segments: [segment], panels: segment.panels, obstacles: [], walkways: [], overlays: [],
    site: { coordinates: i.at, address: i.address, rotationDeg: 0, imageSpanM: picture.spanM, imageCenterMm: { x: areaWidth / 2, y: areaHeight / 2 } } as SavedLayout["site"],
    backgroundImage: picture.url, backgroundOpacity: 0.8,
  };
}
/** True while the layout is still the untouched rectangle. */
export const isStarter = (l: SavedLayout | null): boolean => { const s = l?.settings?.starter, a = l?.segments; return typeof s === "string" && a?.length === 1 && a[0].id === STARTER && JSON.stringify(a[0].polygon) === s; };

/** One to twelve monthly kWh values, newest layout of the calculator. Months nobody gave stay empty. */
export function billsFrom(i: { kwh: string; kva: number; tariff: string; plnId: string; client: string; address: string }): PowerCalculatorData {
  const values = pastedValues(i.kwh.trim().replace(/[\s;]+/g, "\n")).filter((v) => v > 0).slice(0, 12), months = emptyMonths();
  values.forEach((v, n) => { months[n].kwhTotal = v; });
  return { customerName: i.client, address: i.address, plnId: i.plnId, installedKva: i.kva, tariffGroup: i.tariff, dataYear: new Date().getFullYear(), months };
}
export const kwpFromBills = (b: PowerCalculatorData, connection: string): number | null => sizeSystems(b, SIZING_DEFAULTS).systems?.[topologyOf(connection)].kwp ?? null;

/** `/design?client=..&maps=..&place=..`, the link on an ERP lead. Read once at start, before the app tidies the address. */
const asked = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
export const PREFILL = { client: asked?.get("client")?.slice(0, 120) ?? "", maps: asked?.get("maps")?.slice(0, 600) ?? "", place: asked?.get("place")?.slice(0, 200) ?? "" };
