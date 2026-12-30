// Which map the 3D modules show, and its key.
import { spotKey } from "./model3d";
import { useEffect, useMemo, useState } from "react";
import type { Project } from "../../api";
import type { SavedLayout } from "../../engine/layoutStore";
import { deriveDesign } from "../design";
import { num } from "../format";
import type { Input } from "../calcJobs";
import { shadeSources } from "../shading";
import { Section } from "../ui";
import { NOT_APPROVAL, fireReport } from "./fire";
import type { Paint } from "./model3d";
import { STRENGTH_CLASSES, strengthClass } from "./mapClass";
import { MAPS, openMap, takeMap, type MapKind } from "./mapState";
import { useCalc } from "../calc";
import { SHADE_CLASSES, shadeClass } from "./shadeClass";
import { CHECK_LABEL, checksOf, onlyCheck, strength, type CheckKind } from "./strength";
import { roofWind } from "./wind";

interface Item { color: string; label: string; count: number; hatch?: string }

export function useMap3D(doc: any, project: Project | null, go?: (m: "layout") => void): { paint: Paint | null; section: React.ReactNode; on: boolean } {
  const [kind, setKind] = useState<MapKind | null>(takeMap);
  useEffect(() => { const on = (e: Event) => setKind((e as CustomEvent<MapKind>).detail); window.addEventListener("s2-map", on); return () => window.removeEventListener("s2-map", on); }, []);
  const [check, setCheck] = useState<CheckKind | null>(null);
  const sun = useMemo(() => {
    if (kind !== "sun" || !doc?.segments) return null;
    const ground = doc.settings?.system === "Ground-mounted", here = { segments: doc.segments, obstacles: doc.obstacles ?? [], settings: doc.settings, site: doc.site } as any, { missing, obstacles } = shadeSources(here, ground);
    const panels = doc.segments.filter((s: any) => s.visible !== false).flatMap((s: any) => s.panels ?? []);
    return { missing, input: missing.length || !doc.site?.coordinates ? null : { args: [here, ground, panels, obstacles, doc.site.coordinates.lat, Number(doc.site.rotationDeg) || 0] as Input<"loss">["args"] } };
  }, [kind, doc]);
  const loss = useCalc("map", "loss", sun?.input ?? null);
  const made = useMemo(() => {
    if (!kind || !doc?.segments) return null;
    const layout = doc as SavedLayout, segments = doc.segments.filter((s: any) => s.visible !== false), panels = segments.flatMap((s: any) => s.panels ?? []);
    if (kind === "sun") {
      const missing = sun?.missing ?? [];
      if (!sun?.input) return { paint: null, items: [] as Item[], note: missing.length ? `Tinggi belum diisi: ${missing.slice(0, 4).join(", ")}.` : "Isi lokasi dulu." };
      if (!loss.fresh) return { paint: null, items: [] as Item[], note: "Menghitung bayangan." };
      const lost = loss.value!, count = SHADE_CLASSES.map(() => 0);
      const colors = new Map<string, string>(panels.map((p: any, i: number) => { const c = shadeClass(lost[i]); count[c]++; return [spotKey(p), SHADE_CLASSES[c].color]; }));
      return { paint: { colors, arrows: null }, items: SHADE_CLASSES.map((c, i) => ({ ...c, count: count[i] })), note: "Sinar langsung yang hilang setahun." };
    }
    const design = deriveDesign(layout, project);
    if (kind === "strength") {
      const all = strength(design, layout), s = onlyCheck(all, check), count = STRENGTH_CLASSES.map(() => 0), air = roofWind(layout, design).zones, arrows = new Map<string, number>();
      const colors = new Map<string, string>(s.modules.map((m) => {
        const c = strengthClass(m); count[c]++;
        if (air && m.zone !== "interior") arrows.set(spotKey(m.box), air[m.zone].uplift / Math.max(air.edge.uplift, air.corner.uplift));
        return [spotKey(m.box), STRENGTH_CLASSES[c].color];
      }));
      return { paint: { colors, arrows }, checks: checksOf(all), items: STRENGTH_CLASSES.map((c, i) => ({ ...c, count: count[i] })), note: all.rail.length ? `Susunan rel gagal, lihat rincian di Layout. ${all.rail[0]}` : air ? "Panah: arah hisap angin di modul tepi dan sudut; panjangnya sebanding tekanan zona." : "Panah muncul setelah data angin lengkap." };
    }
    const findings = fireReport(layout, design).filter((f) => f.level === "fail");
    const hit = new Set(findings.flatMap((f) => f.boxes.map(spotKey)));
    const colors = new Map<string, string>(panels.map((p: any) => [spotKey(p), hit.has(spotKey(p)) ? "#d9363e" : "#94a3b8"]));
    return { paint: { colors, arrows: null }, items: [{ color: "#d9363e", label: "ada temuan", count: panels.filter((p: any) => hit.has(spotKey(p))).length }, { color: "#94a3b8", label: "tanpa temuan dari data yang ada", count: panels.filter((p: any) => !hit.has(spotKey(p))).length }], note: NOT_APPROVAL };
  }, [kind, doc, project?.id, check, sun, loss.fresh, loss.value]);
  const section = (
    <Section title="Peta di modul">
      <select className="s2-select" aria-label="Peta di modul" value={kind ?? ""} onChange={(e) => setKind((e.target.value || null) as MapKind | null)}>
        <option value="">Tanpa peta</option>{MAPS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
      {made?.checks && <label className="s2-map-check">Cek yang ditampilkan<select className="s2-select" value={check ?? ""} onChange={(e) => setCheck((e.target.value || null) as CheckKind | null)}><option value="">Yang menentukan (terberat)</option>{made.checks.map((k) => <option key={k} value={k}>{CHECK_LABEL[k]}</option>)}</select></label>}
      {made && <>
        <ul className="s2-map3d">{made.items.map((c) => <li key={c.label}><i style={{ background: c.color }} />{c.label}<b>{num(c.count)}</b></li>)}</ul>
        <p className="s2-note">{made.note}</p>
        <button type="button" className="s2-link" onClick={() => { openMap(kind!); go?.("layout"); }}>Rincian di Layout</button>
      </>}
    </Section>
  );
  return { paint: made?.paint ?? null, section, on: !!kind };
}
