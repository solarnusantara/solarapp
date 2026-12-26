// The line work of the underlays, kept in project files beside their pictures.
import { useEffect, useMemo, useReducer, useRef } from "react";
import type { Overlay } from "../../pv/overlayModel";
import { fileUrl, putFile } from "../files";
import { decodeGeom, encodeGeom, type Geom } from "./geom";

const cache = new Map<string, Geom | Promise<void> | "gagal">();
const keyOf = (project: string | undefined, vec: string[]) => `${project ?? ""}:${vec.join()}`;

/** Stores the lines and returns their file ids. Without a project they live only as long as the tab. */
export async function saveGeom(project: string | undefined, g: Geom): Promise<string[]> {
  const parts = project ? await encodeGeom(g) : [""], base = crypto.randomUUID();
  // "weather-" is the file kind the server takes JSON under.
  const ids = parts.map((_, i) => `weather-u-${base}-${i}`);
  if (project) await Promise.all(parts.map((p, i) => putFile(project, ids[i], new Blob([p], { type: "application/json" }))));
  cache.set(keyOf(project, ids), g);
  return ids;
}

async function load(project: string, vec: string[]): Promise<Geom> {
  return decodeGeom(await Promise.all(vec.map(async (id) => {
    const r = await fetch(fileUrl(project, id), { credentials: "same-origin" });
    if (!r.ok || r.redirected) throw new Error("underlay file missing");
    return r.text();
  })));
}

export function useGeoms(project: string | undefined, overlays: Overlay[]) {
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    for (const o of overlays) {
      if (!o.vec || !project) continue;
      const key = keyOf(project, o.vec), have = cache.get(key);
      if (have === undefined) cache.set(key, load(project, o.vec).then((g) => void cache.set(key, g), () => void cache.set(key, "gagal")));
      const now = cache.get(key);
      if (now instanceof Promise) void now.then(() => { if (alive.current) bump(); });
    }
  }, [project, overlays]);
  return useMemo(() => {
    const geoms = new Map<string, Geom>(), loading = new Set<string>(), failed = new Set<string>();
    for (const o of overlays) {
      if (!o.vec) continue;
      const have = cache.get(keyOf(project, o.vec));
      if (have === "gagal") failed.add(o.id); else if (have && !(have instanceof Promise)) geoms.set(o.id, have); else if (project) loading.add(o.id);
    }
    return { geoms, loading, failed };
  }, [project, overlays, version]);
}
