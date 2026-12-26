import { useState } from "react";
import { DWG_VERSIONS, dwgVersion, setDwgVersion } from "./dwg";

export function DwgVersion() {
  const [v, setV] = useState(dwgVersion);
  return <label className="s2-field">Versi DWG<select className="s2-select" value={v} onFocus={() => setV(dwgVersion())} onChange={(e) => { setDwgVersion(e.target.value); setV(e.target.value); }}>{DWG_VERSIONS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>;
}
