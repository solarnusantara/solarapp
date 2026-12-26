import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { expertNotice, waitingSheets } from "./DrawingsScreen";
import { SegmentInspector, type SegmentLike } from "./LayoutFrame";

const none = () => undefined;
const seg: SegmentLike = { id: "a", name: "Segmen A", visible: true, panels: [{ w: 2278, h: 1134 }], orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 541, moduleWidth: 2278, moduleHeight: 1134, maxKwp: 100,
  polygon: [{ x: 0, y: 0 }, { x: 60000, y: 0 }, { x: 60000, y: 15000 }, { x: 0, y: 15000 }] };
const panel = (shade: { missing: string[]; lost: number[] }) => renderToStaticMarkup(<SegmentInspector seg={seg} starter={false} boxy bounds={{ x: 0, y: 0, w: 60000, h: 15000 }} others={1} lat={-6} ground={false} north={0} shade={shade}
  omitted={0} limit={5} onLimit={none} onShadeTrim={none} onRestore={none} onPatch={none} onFillAll={none} onCopy={none} onChange={none} onModule={none} onSize={none} onMove={none} onFill={none} onClear={none} onRemove={none} onToggle={none} />);
/** What can be read without opening anything. */
const open = (html: string) => html.replace(/<details[\s\S]*?<\/details>/g, "");

describe("Atap dan modul, right panel", () => {
  it("says shade above the limit and missing heights outside every fold", () => {
    expect(open(panel({ missing: [], lost: [0.2] }))).toContain("1 modul teduh di atas batas 5,0 %");
    expect(open(panel({ missing: [], lost: [0.2] }))).toContain("Matikan 1 modul");
    expect(open(panel({ missing: ["Tangki"], lost: [] }))).toContain("Isi dulu tinggi: Tangki");
  });
  it("keeps the main fields out and says what each fold holds", () => {
    const html = panel({ missing: [], lost: [0] }), out = open(html);
    for (const label of ["Tipe modul", "Kemiringan", "Azimut", "Celah modul", "Jarak tepi", "Isi ulang modul", "Isi semua segmen", "Kosongkan modul", "Segmen ini"]) expect(out).toContain(label);
    expect(out).not.toContain("Batas daya");
    expect(html).toContain("batas 100,0 kWp");
    expect(html).toContain("60,0 × 15,0 m");
    expect(html).toContain("batas 5,0 %, paling teduh 0,0 %, 0 di atas batas");
  });
});

describe("Gambar, right panel", () => {
  const text = (t: string) => ({ k: "text", l: "TEKS", x: 0, y: 0, h: 2, t }) as any;
  it("shows the expert notice only on sheets that carry it, also when the line is wrapped", () => {
    expect(expertNotice({ ents: [text("Hasil hitung sonus.studio, belum"), text("diperiksa ahli.")] })).toBe("Belum diperiksa ahli");
    expect(expertNotice({ ents: [text("Belum disetujui ahli struktur.")] })).toBe("Belum disetujui ahli struktur");
    expect(expertNotice({ ents: [text("Disetujui ahli struktur Ani")] })).toBeNull();
  });
  it("counts the sheets that wait for data", () => {
    expect(waitingSheets({ sheets: [{ missing: [{ text: "a" }] }, { missing: [] }] as any })).toBe(1);
  });
});
