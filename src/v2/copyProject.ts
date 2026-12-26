// A second version of a project to try another module, tilt or inverter on, without touching the first.
import * as api from "../api";
import type { Project } from "../api";
import { fetchStoredConditions } from "../reports/shared";
import { fileUrl, putFile } from "./files";
import { localLosses } from "./losses";
import { read, readBoq, readEconomics } from "./stored";

const FILE = /\b(?:photo|weather|load)-[a-z0-9-]{8,64}/g;
/** Files the layout mentions, wherever it mentions them. */
export const filesIn = (layout: unknown): string[] => [...new Set(JSON.stringify(layout ?? {}).match(FILE) ?? [])].filter((id) => !id.startsWith("load-rev-"));

/** The layout for the copy: pictures point at the copy's own files, and nobody has approved it yet. */
export function layoutFor(layout: any, from: string, to: string): any {
  const base = (id: string) => `/api/design/projects/${encodeURIComponent(id)}/files/`;
  const doc = JSON.parse(JSON.stringify(layout).split(base(from)).join(base(to)));
  if (doc.settings) delete doc.settings.approvals;
  // Issued drawings, their registers and the as-built record belong to the original.
  for (const k of ["asBuilt", "asBuiltReasons", "asBuiltPhotos", "issues", "revClouds", "transmittals", "rfis", "redlines"]) delete doc[k];
  return { ...doc, projectId: to };
}
/** "Gudang A, salinan", then "salinan 2" and so on; a copy of a copy does not pile the word up. */
export function copyName(name: string, taken: string[]): string {
  const base = name.replace(/, salinan( \d+)?$/, "");
  for (let n = 1; ; n++) { const s = `${base}, salinan${n > 1 ? ` ${n}` : ""}`; if (!taken.includes(s)) return s; }
}

/** Everything is read before anything is made, so a server that does not answer leaves no half copy behind. */
export async function copyProject(p: Project, taken: string[]): Promise<Project> {
  const url = `/api/design/projects/${encodeURIComponent(p.id)}/layout`;
  const [layout, boq, economics, bills, stored] = await Promise.all([read(url), readBoq(p.id), readEconomics(p.id), api.fetchProjectCalculator(p.id), fetchStoredConditions(p.id)])
    .catch(() => { throw new Error("Isi proyek tidak terbaca dari server. Belum ada yang disalin, coba lagi."); });
  const files = await Promise.all(filesIn(layout).map(async (id) => {
    const r = await fetch(fileUrl(p.id, id), { credentials: "same-origin" }).catch(() => null);
    if (r?.status === 404) return null;
    if (!r?.ok || r.redirected) throw new Error("Foto atau berkas proyek tidak terbaca. Belum ada yang disalin, coba lagi.");
    return { id, body: await r.blob() };
  }));
  const { name, type, connection_type, capacity, client_name, address, city, lat, lng } = p, losses = localLosses(p.id) ?? stored;
  const made = await api.createProject({ name: copyName(name, taken), type, connection_type, capacity, client_name, address, city, lat, lng, status: "Planning" });
  try {
    for (const f of files) if (f) await putFile(made.id, f.id, f.body);
    const jobs: Array<Promise<unknown>> = [];
    if (layout && Object.keys(layout).length) jobs.push(api.postWholeLayout(made.id, layoutFor(layout, p.id, made.id)));
    if (boq.length) jobs.push(api.saveProjectBoq(made.id, boq));
    if (economics) jobs.push(api.saveProjectEconomics(made.id, economics));
    if (bills) jobs.push(api.saveProjectCalculator(made.id, bills));
    if (losses) jobs.push(fetch(`/api/design/conditions/${encodeURIComponent(made.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(losses) }).then((r) => r.ok && !r.redirected));
    if (!(await Promise.all(jobs)).every(Boolean)) throw new Error("Sebagian isi proyek tidak tersimpan.");
  } catch (e) {
    // Only the copy made just now; the original is never written to.
    const gone = await api.deleteProject(made.id, true).then(() => true, () => false);
    throw new Error(`${(e as Error).message} ${gone ? "Salinannya dibatalkan, coba lagi." : `Salinan "${made.name}" belum lengkap. Hapus, lalu coba lagi.`}`);
  }
  return made;
}
