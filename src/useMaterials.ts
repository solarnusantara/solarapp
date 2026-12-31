import { useEffect, useState } from "react";
import { fetchMaterials, type Material } from "./materials";

/** The organisation's materials of one kind. Empty while loading, and where the server has none to give. */
export function useMaterials(kind: string): Material[] {
  const [list, setList] = useState<Material[]>([]);
  useEffect(() => {
    let live = true;
    fetchMaterials(kind).then((x) => { if (live) setList(x); }, () => { /* the design's own fields still work */ });
    return () => { live = false; };
  }, [kind]);
  return list;
}
