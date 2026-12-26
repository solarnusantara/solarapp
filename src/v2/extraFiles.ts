// What goes into the hand-over package besides the drawings: the lists as CSV and the attached files.
import { strToU8 } from "fflate";
import type { SavedLayout } from "../engine/layoutStore";
import { boqCsv, designLines, mergeBoq } from "./boq";
import { cableList, scheduleCsv, toCsv, trayLegs } from "./cad/cables";
import { equipmentCsv, equipmentList, handover } from "./cad/more";
import { signCsv, signList, type Sign } from "./cad/signs";
import type { StudioDesign } from "./design";
import { ATTACH_KINDS, attachmentsOf, type Attachment } from "./docsData";
import { drawingSet } from "./cad/set";
import { planOf } from "./drawings";
import { inverterRows } from "./electrical";
import { fileUrl } from "./files";

/** A file name that every computer accepts, and that cannot leave its folder. */
export const safeName = (s: string): string => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^\.+/, "").trim().slice(0, 100) || "berkas";

/** Attached files travel as JSON when they are not pictures, because the server only takes pictures and JSON. */
export const wrapFile = async (file: File): Promise<Blob> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return new Blob([JSON.stringify({ name: file.name, type: file.type, base64: btoa(text) })], { type: "application/json" });
};
export function unwrapFile(json: string): Uint8Array {
  const data = atob(String(JSON.parse(json).base64));
  return Uint8Array.from(data, (c) => c.charCodeAt(0));
}

/** The stored bytes of an attachment; null when the server does not give it. */
export async function fetchAttachment(project: string, f: Attachment): Promise<Uint8Array | null> {
  try {
    const r = await fetch(fileUrl(project, f.id), { credentials: "same-origin" });
    if (!r.ok || r.redirected) return null;
    return f.id.startsWith("weather-") ? unwrapFile(await r.text()) : new Uint8Array(await r.arrayBuffer());
  } catch {
    return null;
  }
}

export function signsFor(design: StudioDesign, layout: SavedLayout | null): Sign[] {
  const plan = planOf(design, layout), rows = inverterRows(design), list = cableList(design, rows);
  return plan ? signList({ design, layout, plan, rows, list, legs: trayLegs(design, layout, list) }) : [];
}

/**
 * Path in the package to bytes. `load` fetches one attached file; the document list says which ones could not
 * be fetched, so a package never silently lacks one.
 */
export async function extraFiles(design: StudioDesign, layout: SavedLayout | null, load: (f: Attachment) => Promise<Uint8Array | null>): Promise<Record<string, Uint8Array>> {
  const rows = inverterRows(design), files = attachmentsOf(layout), got = await Promise.all(files.map(load));
  const out: Record<string, Uint8Array> = {
    "daftar/jadwal-kabel.csv": strToU8(scheduleCsv(cableList(design, rows))),
    "daftar/material.csv": strToU8(boqCsv(mergeBoq(designLines(design, layout), []))),
    "daftar/label-rambu.csv": strToU8(signCsv(signsFor(design, layout))),
    "daftar/peralatan.csv": strToU8(equipmentCsv(equipmentList({ design, layout }))),
    "daftar/kelengkapan-dokumen.csv": strToU8(toCsv([["Bagian", "Keadaan", "Letak, atau yang dibutuhkan"], ...handover({ design, layout, rows, drawn: drawingSet({ design, layout, project: null })?.index.filter((q) => !q.off).map((q) => q.def.no) }).map((r) => [r.part, r.state, r.where])])),
    "daftar/lampiran.csv": strToU8(toCsv([["No", "Jenis", "Nama", "Di paket"], ...files.map((f, i) => [`L${i + 1}`, ATTACH_KINDS[f.kind], f.name, got[i] ? "Ada" : "Tidak terambil"])])),
  };
  files.forEach((f, i) => { const bytes = got[i]; if (bytes) out[`lampiran/L${i + 1} ${safeName(f.name)}`] = bytes; });
  return out;
}
