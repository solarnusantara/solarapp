import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { deriveDesign } from "./design";
import { requirements } from "./grid/require";
import { studyOf } from "./grid/study";
import KajianScreen from "./KajianScreen";
import { bySource, fieldKeys, grow, hold, missingOf } from "./kajianMissing";
import StringTestScreen from "./StringTestScreen";

const layout = (siteData: object = {}) => ({ settings: { areaWidth: 120000, areaHeight: 90000, siteData }, segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, visible: true, panels: Array.from({ length: 360 }, (_, i) => ({ id: i + 1, x: (i % 40) * 1154, y: Math.floor(i / 40) * 2300, w: 1134, h: 2278 })) }] }) as any;
const of = (siteData: object = {}) => {
  const l = layout(siteData), design = deriveDesign(l, null), study = studyOf(design, l);
  const reqs = requirements(study, design.site, design.dcKwp ?? 0, false).filter((r) => r.asked);
  return { layout: l, design, study, reqs, missing: missingOf(reqs, study, design.site, false) };
};
const full = { iscOne: "Ya, dipakai sebagai maksimum dan minimum", capKvar: 0, sourcePct: 101, sourceMinPct: 98, gridXr: 7, trafoTapPct: 0, invPf: 1, acdbIcwKa: 36, lvmdpIcwKa: 36, acdbIpkKa: 75, lvmdpIpkKa: 75, trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", trafoCableRuns: 4, trafoKva: 630, trafoUkPct: 4, trafoPkKw: 6.5, skMaxMva: 250, skOne: "Ya, dipakai sebagai maksimum dan minimum", lvmdpM: 40, lvmdpBusA: 1250, acdbBusA: 630, lvmdpIcuKa: 36, acdbIcuKa: 36, loadPeakKw: 300, loadNormalKw: 180, loadDayMinKw: 30, loadPf: 0.85, earthing: "TN-C-S", invFaultA: 180, harmSpectrum: "3=0,4;5=1,5;7=1,1;11=0,8;13=0,6;2-50=0", invThdPct: 2.2, harmSource: "Laporan uji", exportKw: 0 };
const screen = (C: any, o: ReturnType<typeof of>) => renderToStaticMarkup(<C data={{ design: o.design, layout: o.layout, project: { id: "p", name: "Uji" }, load: null, forReport: null, session: null }} go={() => {}} person="A" />);

describe("what the grid study still lacks", () => {
  it("counts in each row every input that calculation lacks, not only the first", () => {
    const { reqs, study } = of(), row = (id: string) => reqs.find((r) => r.id === id)!;
    expect(row("flow").gaps).toEqual(study!.basis.flow.gaps);
    expect(row("harm").gaps).toEqual(study!.basis.harm.gaps);
    expect(row("short").gaps.length).toBe(study!.basis.fault.gaps.length + study!.open.filter((g) => /I(cu|cw|pk)Ka$/.test(g.key ?? "")).length);
    expect(row("freq").gaps.map((g) => g.key)).toEqual(["ufHz", "ofHz"]);
    for (const r of reqs) expect(r.gap).toBe(r.gaps[0]);
    expect(row("flow").gaps.length).toBeGreaterThan(5);
  });
  it("lists each missing input once, and holds every gap of every row", () => {
    const { reqs, missing } = of(), ids = missing.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of reqs.flatMap((r) => r.gaps)) expect(ids).toContain(g.key ?? g.text);
    expect(bySource(missing).flatMap((g) => g.items)).toHaveLength(missing.length);
  });
  it("never takes out or reorders what was shown while the page is open", () => {
    const before = of(), held = hold(before.missing, before.design.site);
    // A capacitor bank brings a question that was not there; the answered one stays where it was.
    const after = of({ capKvar: 100 }), next = grow(held, after.missing);
    expect(next.first).toBe(held.first);
    expect(next.later.map((m) => m.id)).toContain("capSteps");
    expect([...fieldKeys(next).first]).toEqual([...fieldKeys(held).first]);
    expect(fieldKeys(next).first.has("capKvar")).toBe(true);
    expect(fieldKeys(next).later.has("capSteps")).toBe(true);
    expect(grow(next, after.missing)).toBe(next);
  });
  it("says the same numbers on the screen, with the notice, the folded diagram and every field", () => {
    const o = of(), html = screen(KajianScreen, o);
    expect(html).toContain("Belum diperiksa ahli");
    expect(html).toContain(`Yang masih kurang (${o.missing.length})`);
    for (const r of o.reqs) if (r.gaps.length > 1) expect(html).toContain(`${r.gaps.length} isian kurang`);
    expect(html).toContain("Belum bisa dihitung, menunggu isian");
    expect(html).toMatch(/Semua isian \(\d+\)/);
    // No field is drawn twice.
    const labels = [...html.matchAll(/class="s2-field">(?:<span>)?([^<]+)</g)].map((m) => m[1]);
    expect(labels).toContain("Rasio X/R jaringan");
    expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
  });
});

describe("a study with a result", () => {
  it("shows the diagram open and above what is left, with the notice still in the title", () => {
    const o = of({ ...full, acdbIpkKa: undefined }), html = screen(KajianScreen, o);
    expect(o.missing.map((m) => m.gap.key)).toContain("acdbIpkKa");
    expect(html).toMatch(/<div id="kj-net"><details[^>]* open=""/);
    expect(html.indexOf('id="kj-net"')).toBeLessThan(html.indexOf('id="kj-missing"'));
    expect(html).toContain("Belum diperiksa ahli");
  });
  it("keeps the inputs first and the diagram folded while nothing can be computed yet", () => {
    const html = screen(KajianScreen, of());
    expect(html).not.toMatch(/<div id="kj-net"><details[^>]* open=""/);
    expect(html.indexOf('id="kj-missing"')).toBeLessThan(html.indexOf('id="kj-net"'));
  });
});

describe("string test list", () => {
  it("has one list with filters, and marks the string in the form", () => {
    vi.stubGlobal("location", new URL("https://x.test/design/p/stringtest"));
    const html = screen(StringTestScreen, of()), rows = html.match(/aria-current="true"/g);
    expect(rows).toHaveLength(1);
    expect(html).not.toContain("Daftar string");
    for (const word of ["Semua", "Belum diukur", "Periksa", "Tidak lolos", "Lolos"]) expect(html).toMatch(new RegExp(`aria-pressed="(true|false)">${word} <b>`));
  });
});
