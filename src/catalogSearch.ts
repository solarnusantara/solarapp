// One search over everything we have: the studio's own list plus the .PAN, .OND and public files in the component service.
import { engineJson } from "./engine/client";
import { HELIO_ID_PREFIX, fetchHelioPage, isHelioId, mapHelioItems, type HelioKind } from "./helioCatalog";
import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, inverterDesignGaps, upsertHelioCatalog, type InverterSpec, type PVModuleSpec } from "./pvDatabase";

export type Component = PVModuleSpec | InverterSpec;
const storeOf = (kind: HelioKind): Component[] => (kind === "module" ? AUTHENTIC_PV_MODULES : AUTHENTIC_INVERTERS);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const powerText = (c: Component) => ("powerWp" in c ? `${c.powerWp} W` : `${c.ratedPowerKw} kW`);

/** Every word typed must appear somewhere, so "longi 620" and "lr866hgd" both work. */
export function matchesQuery(c: Component, q: string): boolean {
  const hay = norm(`${c.manufacturer}${c.model}${powerText(c)}`);
  return q.split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((w) => hay.includes(norm(w)));
}

/** Where the numbers come from. Manufacturer files rank first because they hold the full electrical model. */
export function fileKind(c: Component): "PAN" | "OND" | "CEC" | "Datasheet" {
  const s = c.sourceRef;
  if (/karakterisasi pan\b/.test(s)) return "PAN";
  if (/karakterisasi ond\b/.test(s)) return "OND";
  return /karakterisasi cec/.test(s) ? "CEC" : "Datasheet";
}
const RANK = { PAN: 0, OND: 0, Datasheet: 1, CEC: 2 } as const;

/** Why a component cannot be picked; null when it can. */
export function missing(kind: HelioKind, c: Component): string | null {
  if (kind === "inverter") { const g = inverterDesignGaps(c as InverterSpec); return g.length ? `Belum ada ${g.join(", ")}` : null; }
  const m = c as PVModuleSpec;
  return m.widthMm === undefined || m.heightMm === undefined ? "Ukuran modul belum ada" : null;
}

/** Matches among what the browser already knows; `hits` are the ids the service returned for this query. */
export const findComponent = (kind: HelioKind, id: string): Component | undefined => storeOf(kind).find((c) => c.id === id);
export function rank(kind: HelioKind, q: string, hits: ReadonlySet<string>): Component[] {
  const words = q.trim();
  return storeOf(kind)
    .filter((c) => (words ? hits.has(c.id) || matchesQuery(c, words) : !isHelioId(c.id) || fileKind(c) !== "CEC"))
    .sort((a, b) => Number(!!missing(kind, a)) - Number(!!missing(kind, b)) || RANK[fileKind(a)] - RANK[fileKind(b)] || a.manufacturer.localeCompare(b.manufacturer) || a.model.localeCompare(b.model, undefined, { numeric: true }));
}

/** An .OND file leaves out some datasheet values, such as the number of DC inputs. They come from our datasheet entry of the same model, and the source says so. */
export function completeInverter(inv: InverterSpec): InverterSpec {
  const twin = inverterDesignGaps(inv).length ? AUTHENTIC_INVERTERS.find((x) => !isHelioId(x.id) && norm(x.model) === norm(inv.model)) : undefined;
  if (!twin) return inv;
  const added = (Object.keys(twin) as Array<keyof InverterSpec>).filter((k) => inv[k] === undefined && twin[k] !== undefined);
  return added.length ? { ...twin, ...Object.fromEntries(Object.entries(inv).filter(([, v]) => v !== undefined)), sourceRef: `${inv.sourceRef}, dilengkapi dari ${twin.sourceRef}` } as InverterSpec : inv;
}

const mapPage = (kind: HelioKind, items: Parameters<typeof mapHelioItems>[1]) => {
  const m = mapHelioItems(kind, items);
  return { ...m, inverters: m.inverters.map(completeInverter) };
};

export async function searchComponents(kind: HelioKind, q: string, signal?: AbortSignal): Promise<{ hits: Set<string>; more: boolean }> {
  const page = await fetchHelioPage(kind, { q, limit: 40 }, signal), m = mapPage(kind, page.items);
  upsertHelioCatalog(m);
  return { hits: new Set([...m.modules, ...m.inverters].map((x) => x.id)), more: page.next_offset !== null };
}

const loading = new Map<string, Promise<void>>();


/** A project can use a component this browser has never searched for. Without it the design would silently use a lookalike. */
export function loadUsedComponents(doc: any): Promise<unknown> {
  const ids = (list: unknown[]) => [...new Set(list.filter((x): x is string => typeof x === "string" && isHelioId(x)))];
  const want: Array<[HelioKind, string[]]> = [
    ["module", ids([doc?.settings?.moduleId, ...(doc?.segments ?? []).map((s: any) => s?.moduleId)])],
    ["inverter", ids([doc?.electricalConfig?.inverterId, doc?.electricalConfig?.secondaryInverterId])],
  ];
  const waits: Array<Promise<void>> = [];
  for (const [kind, list] of want) for (const id of list) {
    if (loading.has(id)) { waits.push(loading.get(id)!); continue; }
    if (storeOf(kind).some((c) => c.id === id)) continue;
    loading.set(id, engineJson<{ manufacturer: string; model: string }>(`components/skus/${encodeURIComponent(id.slice(HELIO_ID_PREFIX.length))}`)
      .then((sku) => fetchHelioPage(kind, { q: `${sku.manufacturer} ${sku.model}`, limit: 100 }))
      .then((page) => upsertHelioCatalog(mapPage(kind, page.items.filter((i) => HELIO_ID_PREFIX + i.sku.id === id))))
      .catch(() => { loading.delete(id); }));
    waits.push(loading.get(id)!);
  }
  return Promise.all(waits);
}
