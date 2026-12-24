// Prices from vendor quotes in the ERP, for the lines the design counts. A quote is proposed with its vendor and date; people decide.
import type { StudioDesign } from "./design";
import type { BoqRow } from "./boq";
import { peSizeMm2 } from "./electrical";
import { num } from "./format";

export interface Quote { id: string; product: string; vendor: string | null; price: number; date: string | null }
export interface Wanted { id: string; kind: string; size?: number; model?: string }
export interface Suggestion { price: number; from: string; quotes: Quote[] }

const MONTHS = 18, MAX_MCCB = 1600;
/** Outside this a module price is for a pallet or a typing error, Rp per Wp. */
const PER_WP: [number, number] = [1000, 10000];

/** What to look for, per line. A line without a clear product, such as a frame, asks nothing. */
export function wantedPrices(d: StudioDesign, rows: Array<Pick<BoqRow, "id" | "auto" | "description">>): Wanted[] {
  const s = d.solution, ask = (id: string, description: string): Omit<Wanted, "id"> | null => {
    if (/^sync-(mccb|incomer)/.test(id)) { const amps = Number(/([\d.]+) A$/.exec(description)?.[1].replace(/\./g, "")); return amps ? breaker(amps) : null; }
    switch (id) {
      case "sync-pv": return d.moduleChosen && d.module ? { kind: "model", model: d.module.model } : null;
      case "sync-inv-1": return s ? { kind: "model", model: s.inverter.model } : null;
      case "sync-inv-2": return s?.secondaryInverter ? { kind: "model", model: s.secondaryInverter.model } : null;
      case "sync-dc-cable": return s ? { kind: "pv", size: s.stringCable.sizeMm2 } : null;
      case "sync-ac-cable": return s && s.acCable.material === "Cu" && !s.inverter.acVoltage.includes("1-Ph") ? { kind: "nyy4", size: s.acCable.sizeMm2 } : null;
      case "sync-pe": return s ? { kind: "nya", size: peSizeMm2(s.acCable.sizeMm2) } : null;
      case "sync-spd-ac": return { kind: "spd" };
      case "sync-mt-mid": return { kind: "midclamp" };
      case "sync-mt-end": return { kind: "endclamp" };
      case "sync-mt-splice": return d.ground ? null : { kind: "splice" };
      case "sync-mt-rail": return d.ground ? null : { kind: "rail" };
      // An L-foot is screwed down; a seam clamp or a tile hook is another product.
      case "sync-mt-support": return /^Dudukan atap/.test(description) ? { kind: "lfeet" } : null;
      default: return null;
    }
  };
  return rows.flatMap((r) => { const w = r.auto ? ask(r.id, r.description) : null; return w ? [{ id: r.id, ...w }] : []; });
}
export const breaker = (amps: number): Omit<Wanted, "id"> => ({ kind: amps > MAX_MCCB ? "acb" : "mccb", size: amps });

const when = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { month: "short", year: "numeric" });
export const quoteText = (q: Quote): string => `${q.vendor ?? "Vendor tidak tercatat"}, ${q.date ? when(q.date) : "tanpa tanggal"}`;

/** Recent quotes go before undated ones; of those that are left the middle one, so one odd price does not decide. */
export function suggest(quotes: Quote[], o: { watts?: number; stockM?: number; now?: Date } = {}): Suggestion | null {
  let list = quotes.filter((q) => q.price > 0);
  if (o.watts) list = list.filter((q) => q.price / o.watts! >= PER_WP[0] && q.price / o.watts! <= PER_WP[1]);
  // Rails are sold in several lengths; the price is taken over per metre.
  if (o.stockM) list = list.flatMap((q) => { const mm = Number(/L ?(\d{4})/i.exec(q.product)?.[1]); return mm ? [{ ...q, price: Math.round((q.price / mm) * o.stockM! * 1000) }] : []; });
  if (!list.length) return null;
  const since = new Date(o.now ?? Date.now()); since.setMonth(since.getMonth() - MONTHS);
  const recent = list.filter((q) => q.date && new Date(q.date) >= since), use = [...(recent.length ? recent : list)].sort((a, b) => a.price - b.price), mid = use[Math.floor((use.length - 1) / 2)];
  const many = use.length > 1 ? `, tengah dari ${num(use.length)} harga` : "";
  return { price: mid.price, from: `${quoteText(mid)}${many}`, quotes: [...list].sort((a, b) => a.price - b.price) };
}

export function suggestions(d: StudioDesign, quotes: Quote[], railStockM: number): Map<string, Suggestion> {
  const by = new Map<string, Quote[]>(), out = new Map<string, Suggestion>();
  for (const q of quotes) by.set(q.id, [...(by.get(q.id) ?? []), q]);
  for (const [id, l] of by) { const s = suggest(l, id === "sync-pv" ? { watts: d.moduleWatts } : id === "sync-mt-rail" ? { stockM: railStockM } : {}); if (s) out.set(id, s); }
  return out;
}

/** null: this person may not see vendor prices. */
export async function fetchQuotes(wanted: Wanted[]): Promise<Quote[] | null> {
  if (!wanted.length) return [];
  const r = await fetch("/api/design/prices", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(wanted) });
  if (r.status === 403) return null;
  if (!r.ok || r.redirected) throw new Error(`prices: ${r.status}`);
  return r.json();
}
