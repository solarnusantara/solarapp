// The CAD files an underlay with external references was drawn from, kept as project files so that the
// missing ones can be added, or the drawing reloaded, after the page was closed.
import { fileUrl, putFile } from "../files";
import { pack, unpack } from "./geom";

export interface Source { name: string; ids: string[] }
/** The project holds a limited number of files, so one drawing takes at most this many of them. */
export const MAX_PARTS = 3;
const stored = new WeakMap<File, Source>();

/** null: the file is too large to keep. */
export async function saveSource(project: string, file: File): Promise<Source | null> {
  const known = stored.get(file);
  if (known) return known;
  const parts = await pack(new Uint8Array(await file.arrayBuffer()));
  if (parts.length > MAX_PARTS) return null;
  const base = crypto.randomUUID(), s = { name: file.name, ids: parts.map((_, i) => `weather-s-${base}-${i}`) };
  // "weather-" is the file kind the server takes JSON under.
  await Promise.all(parts.map((z, i) => putFile(project, s.ids[i], new Blob([JSON.stringify({ source: 1, i, z })], { type: "application/json" }))));
  stored.set(file, s);
  return s;
}

export async function loadSource(project: string, s: Source): Promise<File> {
  const parts = await Promise.all(s.ids.map(async (id) => {
    const r = await fetch(fileUrl(project, id), { credentials: "same-origin" });
    if (!r.ok || r.redirected) throw new Error("source file missing");
    return String((await r.json()).z);
  }));
  const file = new File([(await unpack(parts)) as BlobPart], s.name);
  stored.set(file, s);
  return file;
}
