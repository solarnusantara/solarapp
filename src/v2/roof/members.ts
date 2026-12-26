// Frame members and footing as the structural engineer gave them.
import { sourceText } from "../../source";
import type { SavedLayout } from "../../engine/layoutStore";
import { zoneInputs } from "../roofZones.data";

export const MEMBERS = { column: "Tiang atau kaki", beam: "Balok miring", purlin: "Purlin atau rel", brace: "Pengaku", footing: "Fondasi", anchor: "Angkur dan baut", joint: "Sambungan las atau baut" } as const;
export const FOOTING = { footingL: "Panjang fondasi", footingW: "Lebar fondasi", footingD: "Dalam fondasi" } as const;
export type Members = Partial<Record<keyof typeof MEMBERS, string>> & Partial<Record<keyof typeof FOOTING, number>> & { source?: string };
export function membersOf(l: SavedLayout | null | undefined): Members | null {
  const v = (l?.settings as any)?.members ?? {}, out: Members = {};
  for (const k of [...Object.keys(MEMBERS), "source"] as Array<keyof typeof MEMBERS>) if (typeof v[k] === "string" && v[k].trim()) out[k] = v[k].trim();
  for (const k of Object.keys(FOOTING) as Array<keyof typeof FOOTING>) if (typeof v[k] === "number" && v[k] > 0) out[k] = v[k];
  if (out.source && !sourceText(out.source)) delete out.source;
  return Object.keys(out).length ? out : null;
}
export const engineerOf = (l: SavedLayout | null) => { const z = zoneInputs(l); return { name: z.engineer.trim(), no: z.engineerNo.trim() }; };
