// What a mounting job needs beside rails and clamps. Counts that follow from the geometry are counted;
// parts per clamp or per support come from the maker's packing list and are asked once.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { num } from "./format";
import { takeoffOf } from "./ground";
import { mountingInputs, type Takeoff } from "./mounting";
import { roofKitOf, roofLinesOf, lengthM, pointsAlong } from "./roofKit";
import { zoneInputs } from "./roofZones.data";
import { deadLoad } from "./roof/deadLoad";

export interface PartLine { id: string; category: string; description: string; specification: string; unit: string; quantity: number | null; from: string }

/** `supports` is the count the BoQ uses, which may rest on an assumed spacing. */
export function mountingParts(d: StudioDesign, layout: SavedLayout | null, t: Takeoff, supports: number | null): PartLine[] {
  const s = d.site, out: PartLine[] = [], rail = d.ground ? "gording" : "rel";
  const add = (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) => out.push({ id: `sync-mp-${id}`, category, description, specification, unit, quantity, from });
  const source = s.smallSource ?? "";
  add("endcap", "Mounting", `Tutup ujung ${rail}`, "", "pcs", 2 * (t.rails + t.breaks), `2 tiap potong ${rail} menerus`);
  add("jumper", "Grounding", `Jumper bonding sambungan ${rail}`, "Tembaga 6 mm²", "pcs", t.splices + t.breaks, `Satu tiap sambungan batang${t.breaks ? " dan sambungan muai" : ""}`);
  const clamps = t.midClamps + t.endClamps, ratios: Array<[string, string, string, number | undefined, number | null, string]> = [
    ["bolt-clamp", "Mounting", "Baut dan mur rel untuk clamp", s.boltPerClamp, clamps, "clamp"],
    ["bolt-support", "Mounting", "Baut rel ke dudukan", s.boltPerSupport, supports, "dudukan"],
    ...(d.ground ? [] : [["screw", "Mounting", "Sekrup atau angkur dudukan", s.screwPerSupport, supports, "dudukan"], ["seal", "Mounting", "Ring atau lembar kedap air", s.sealPerSupport, supports, "dudukan"], ["pad", "Mounting", "Alas pelindung membran", s.padPerSupport, supports, "dudukan"]] as Array<[string, string, string, number | undefined, number | null, string]>),
    ["clip", "Mounting", "Klip kabel", s.clipPerModule, d.modules, "modul"],
    ["lug", "Grounding", `Lug pembumian ${rail}`, s.lugPerRail, t.rails + t.breaks, `potong ${rail}`],
  ];
  for (const [id, category, description, per, n, of] of ratios) if (per) add(id, category, description, id === "screw" ? s.screwSpec ?? "" : "", "pcs", n === null ? null : per * n, n === null ? "Isi jarak dudukan" : `${num(per, per % 1 ? 1 : 0)} tiap ${of}${source ? `, ${source}` : ""}`);
  if (ratios.every((r) => !r[3])) add("small", "Mounting", "Baut, sekrup, klip dan lug", "", "set", null, "Isi jumlah per titik di Data lapangan");

  const lines = roofLinesOf(layout), tray = lines.filter((l) => l.kind === "tray");
  if (tray.length) {
    const kit = roofKitOf(layout), drop = kit.trayDropM ?? 0, run = tray.reduce((n, l) => n + lengthM(l), 0);
    const joints = s.trayLenM ? tray.reduce((n, l) => n + Math.max(0, Math.ceil(lengthM(l) / s.trayLenM! - 1e-9) - 1), 0) : 0, extra = joints * (s.traySpliceExtra ?? 0);
    add("tray-support", "Cable Tray", "Penyangga tray", s.traySource ?? "", "pcs", s.traySpanM ? tray.reduce((n, l) => n + pointsAlong(l, s.traySpanM!), 0) + Math.ceil(drop / s.traySpanM) + extra : null, s.traySpanM ? `Tiap paling jauh ${num(s.traySpanM, 2)} m, di ujung dan belokan${extra ? `, ditambah ${num(extra)} di sambungan` : ""}` : "Isi jarak penyangga di Data lapangan");
    add("tray-splice", "Cable Tray", "Pelat sambung tray, pasang", "", "set", s.trayLenM ? tray.reduce((n, l) => n + Math.max(0, Math.ceil(lengthM(l) / s.trayLenM! - 1e-9) - 1), 0) : null, s.trayLenM ? `Batang ${num(s.trayLenM, 2)} m, ${num(run, 1)} m jalur` : "Isi panjang batang tray di Data lapangan");
    add("tray-expand", "Cable Tray", "Sambungan muai tray", "", "set", s.trayRunM ? tray.reduce((n, l) => n + Math.max(0, Math.ceil(lengthM(l) / s.trayRunM! - 1e-9) - 1), 0) : null, s.trayRunM ? `Tiap paling jauh ${num(s.trayRunM, 1)} m` : "Isi batas tray menerus di Data lapangan");
  }
  const walks = ((layout?.walkways ?? []) as Array<{ w: number; h: number; visible?: boolean }>).filter((w) => w.visible !== false && w.w > 0 && w.h > 0);
  if (walks.length) {
    const m = walks.reduce((n, w) => n + Math.max(w.w, w.h) / 1000, 0), wide = [...new Set(walks.map((w) => Math.round(Math.min(w.w, w.h))))].join(" dan ");
    add("walk", "Structure", s.walkMaterial || "Jalur jalan, bahan belum dipilih", `Lebar ${wide} mm${s.walkThkMm ? `, tebal ${num(s.walkThkMm)} mm` : ""}`, "m", m, `${num(walks.length)} jalur di denah`);
    if (s.walkSupportMm) add("walk-support", "Structure", "Tumpuan jalur jalan", "", "pcs", walks.reduce((n, w) => n + Math.ceil(Math.max(w.w, w.h) / s.walkSupportMm! - 1e-9) + 1, 0), `Tiap paling jauh ${num(s.walkSupportMm)} mm`);
  }
  if (s.padLmm && s.padWmm && s.padHmm) add("concrete-pad", "Civil", `Dudukan beton ${num(s.padLmm)} × ${num(s.padWmm)} × ${num(s.padHmm)} mm`, `${num((s.padLmm * s.padWmm * s.padHmm) / 1e9, 2)} m³ beton`, "unit", 1, s.padSource || "Ukuran dari Data lapangan");
  return out;
}

const G = 9.80665;
/** What the dead load table leaves out, once the weights are known, and who is to check the structure. */
export function loadNotes(d: StudioDesign, layout: SavedLayout | null, moduleKg: number | null): string[] {
  const i = mountingInputs(layout), t = takeoffOf(d.ground, d.roofPanels, i), s = d.site, z = zoneInputs(layout), out: string[] = [];
  const clamps = s.clampKg ? s.clampKg * (t.midClamps + t.endClamps) : null, supports = s.supportKg && t.supports ? s.supportKg * t.supports : null;
  const ballast = deadLoad(d, layout).parts.reduce((n, p) => n + (p.ballast?.kg ?? 0), 0);
  const extra = (clamps ?? 0) + (supports ?? 0) + ballast;
  if (extra) {
    const parts = [clamps === null ? null : `clamp ${num(clamps)} kg`, supports === null ? null : `dudukan ${num(supports)} kg`, ballast ? `pemberat ${num(ballast)} kg` : null].filter(Boolean).join(", ");
    out.push(`Tambahan, sudah masuk beban mati di tabel: ${parts}, jumlah ${num((extra * G) / 1000, 2)} kN.`);
    if (moduleKg !== null && i.railKgPerM && clamps !== null && supports !== null) {
      const total = ((moduleKg * d.modules + i.railKgPerM * t.railM + extra) * G) / 1000, area = d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / 1e6;
      out.push(`Total modul, ${d.ground ? "gording" : "rel"} dan tambahan: ${num(total, 2)} kN, ${num(total / area, 3)} kN/m²${t.supports ? `, rata-rata ${num(total / t.supports, 3)} kN per titik` : ""}.`);
    }
  }
  const name = z.engineer.trim() || s.approvedBy, no = z.engineerNo.trim() || s.approvedNo;
  out.push(`Ahli struktur pemeriksa: ${name || "belum diisi"}, nomor registrasi ${no || "belum diisi"}. Tanda tangan: ______________`);
  return out;
}
