// Things that have a place on the plan but are not modules: panels, meter, transformer, earth electrode,
// lightning items, access. One entry per thing in the shared document, so two people never overwrite each other's.
import type { SavedLayout } from "../engine/layoutStore";

export const PIN_KINDS = {
  lvmdp: { label: "LVMDP", code: "LVMDP" }, meter: { label: "Meter PLN", code: "kWh" }, trafo: { label: "Trafo", code: "TR" },
  isolator: { label: "Isolator / pemutus di atap", code: "QS" }, electrode: { label: "Elektroda bumi", code: "E" },
  airTerminal: { label: "Penangkal petir (terminal udara)", code: "AT" }, downLead: { label: "Penghantar turun petir", code: "DL" },
  access: { label: "Akses naik ke atap", code: "A" }, ladder: { label: "Tangga atap", code: "TG" }, road: { label: "Jalan", code: "J" },
  battery: { label: "Baterai", code: "BT" },
} as const;
export type PinKind = keyof typeof PIN_KINDS;
export interface Pin { kind: PinKind; x: number; y: number; /** Name of a road, or what is special about this one. */ note?: string }
export type NamedPin = Pin & { id: string; /** E1, E2 … */ tag: string };

export function pinsOf(layout: SavedLayout | null | undefined): NamedPin[] {
  const all = (layout as any)?.sitePins;
  if (!all || typeof all !== "object") return [];
  const good = Object.entries(all as Record<string, Pin>).filter(([, p]) => p && Object.prototype.hasOwnProperty.call(PIN_KINDS, p.kind) && Number.isFinite(p.x) && Number.isFinite(p.y)).sort(([a], [b]) => a.localeCompare(b));
  const count = new Map<PinKind, number>(), of = (k: PinKind) => good.filter(([, p]) => p.kind === k).length;
  return good.map(([id, p]) => {
    const n = (count.get(p.kind) ?? 0) + 1, code = PIN_KINDS[p.kind].code;
    count.set(p.kind, n);
    return { id, kind: p.kind, x: p.x, y: p.y, note: typeof p.note === "string" ? p.note : undefined, tag: of(p.kind) > 1 || ["E", "AT", "DL", "A", "J", "QS", "TR", "TG", "BT"].includes(code) ? `${code}${n}` : code };
  });
}
export const firstPin = (pins: NamedPin[], kind: PinKind): NamedPin | undefined => pins.find((p) => p.kind === kind);
