// Pictures of the 3D model kept for the report. The files are on the server; the shared document only lists them.
import type { SavedLayout } from "../engine/layoutStore";
import type { LayoutSession } from "../collab/session";
import { deleteFile, putFile } from "./files";

/** `view` is the picture somebody framed; `shade` are the four sun positions. `modules` tells when the drawing has moved on. */
export interface Picture { id: string; kind: "view" | "shade"; caption: string; modules: number }
export const SHADE_TIMES = [["06-21", 9], ["06-21", 15], ["12-21", 9], ["12-21", 15]] as const;

export const picturesOf = (layout: SavedLayout | null): Picture[] => {
  const p = (layout?.settings as any)?.report?.pictures;
  return Array.isArray(p) ? p.filter((x) => typeof x?.id === "string") : [];
};

const WIDTH_PX = 1600;
/** A canvas as a JPEG no wider than the report prints it. Must run in the same tick as the render. */
export async function jpegOf(source: HTMLCanvasElement): Promise<Blob> {
  const k = Math.min(1, WIDTH_PX / source.width), c = document.createElement("canvas");
  c.width = Math.round(source.width * k); c.height = Math.round(source.height * k);
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
  if (!b) throw new Error("Gambar tidak bisa dibuat di browser ini.");
  return b;
}

/** Replaces the pictures of one kind. The old files go only after the document points at the new ones. */
export async function storePictures(project: string, session: LayoutSession, kind: Picture["kind"], shots: Array<{ blob: Blob; caption: string }>, modules: number): Promise<void> {
  const made: Picture[] = [];
  for (const s of shots) { const id = `photo-${crypto.randomUUID()}`; await putFile(project, id, s.blob); made.push({ id, kind, caption: s.caption, modules }); }
  let old: Picture[] = [];
  const ok = await session.patch((doc: any) => {
    const all = picturesOf(doc);
    old = all.filter((p) => p.kind === kind);
    return { ...doc, settings: { ...doc.settings, report: { ...doc.settings?.report, pictures: [...all.filter((p) => p.kind !== kind), ...made] } } };
  });
  if (!ok) throw new Error("Gambar sudah terkirim, tapi belum tercatat di proyek. Coba lagi.");
  for (const p of old) await deleteFile(project, p.id).catch(() => undefined);
}
