// Reading what a project has stored. A failed read must never look like "nothing stored yet",
// because the next save would then write over prices and assumptions that are still on the server.
import type { EconomicsData, PowerCalculatorData } from "../api";
import type { BoqItem } from "./boq";

export async function read(url: string): Promise<any> {
  const r = await fetch(url, { credentials: "same-origin" });
  // An expired session answers with the login page.
  if (!r.ok || r.redirected) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
export async function readBoq(id: string): Promise<BoqItem[]> {
  const d = await read(`/api/design/projects/${encodeURIComponent(id)}/boq`);
  if (d === null || (typeof d === "object" && !Array.isArray(d) && !Object.keys(d).length)) return [];
  if (!Array.isArray(d)) throw new Error("unknown BoQ format");
  return d;
}
export async function readEconomics(id: string): Promise<EconomicsData | null> {
  const d = await read(`/api/design/economics/${encodeURIComponent(id)}`);
  if (d?.ok !== true) throw new Error("economics not readable");
  return d.economics ?? null;
}
/** The Kalkulator daya as stored; null when the project has none. A failed read throws, like the others. */
export async function readCalculator(id: string): Promise<PowerCalculatorData | null> {
  const d = await read(`/api/design/calculator/${encodeURIComponent(id)}`);
  if (d?.ok !== true) throw new Error("calculator not readable");
  return d.calculator ?? null;
}
