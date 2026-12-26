// What the roof extras add to the bill of quantities.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { planOf } from "../drawings";
import { num } from "../format";
import { ballastOf, ballastPlan } from "./ballast";
import { roofBlocks } from "./blocks";
import { zoneInputs } from "../roofZones.data";
import { LADDER_TYPES, climbM, ladderOf, laddersOf } from "./ladder";
import { vendorBomOf, vendorGeometry } from "./vendor";

export function extraLines(d: StudioDesign, layout: SavedLayout | null) {
  const out: Array<{ id: string; category: string; description: string; specification: string; unit: string; quantity: number | null; from: string }> = [];
  const add = (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) => out.push({ id, category, description, specification, unit, quantity, from });
  const ballast = !d.ground && ballastOf(layout) ? ballastPlan(layout, planOf(d, layout)?.supports ?? []) : null;
  const blocks = roofBlocks(layout, d), kg = blocks ? zoneInputs(layout).ballastKg : null;
  if (blocks) add("sync-ballast", "Structure", "Blok pemberat", kg ? `${num(kg, 1)} kg per blok` : "Berat per blok belum diisi", "blok", blocks.total,
    !blocks.fromPlan ? "Angin per zona, jumlah blok per segmen" : blocks.total === null ? ballast!.missing.join("; ") : `Denah pemberat PV-008, ${num(ballast!.bases.length)} alas`);
  if (ballast) {
    const bases = ballast.bases.length;
    if (ballast.pad) add("sync-pad", "Structure", "Alas pelindung membran", ballast.pad, "pcs", bases || null, "Satu per alas, denah PV-008");
  }
  const ladders = laddersOf(layout).length, l = ladderOf(layout), high = climbM(layout);
  if (ladders) add("sync-ladder", "Structure", "Tangga akses atap", [l.type ? LADDER_TYPES[l.type] : "Jenis belum dipilih", high ? `tinggi ${num(high, 2)} m` : "tinggi belum diisi"].join(", "), "set", ladders, "Titik tangga di denah, PV-009");
  const bom = vendorBomOf(layout);
  if (bom) {
    const fresh = vendorGeometry(d, layout).geometryId === bom.geometryId;
    bom.rows.forEach((r, i) => add(`sync-vendor-${i}`, "Mounting", r.description, r.code, r.unit, r.quantity, fresh ? `BOM ${bom.vendor}` : `BOM ${bom.vendor}, layout sudah berubah sesudahnya: minta BOM baru`));
  }
  return out;
}
