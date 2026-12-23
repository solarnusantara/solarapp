import { useMemo, useRef, useState, type ReactNode } from "react";
import { CircleCheck, Download, Printer, TriangleAlert } from "lucide-react";
import { download } from "./download";
import { PAPER, fitScale, planDxf, planOf, type Plan, type SheetId } from "./drawings";
import { groundParts, sectionDxf, sectionOf } from "./ground";
import { mountingInputs } from "./mounting";
import SectionDrawing, { sectionSize } from "./SectionDrawing";
import { inverterRows, protection } from "./electrical";
import { num } from "./format";
import { printDocument } from "./print";
import { NumberField } from "./LayoutFrame";
import { TABLE_ROW, TABLE_W, cableTable, groundingInputs, groundingTable, loadTable, tableHeight, tableTable, type GroundingInputs, type SheetTable } from "./sheets";
import SldDiagram from "./SldDiagram";
import type { ModuleId } from "./steps";
import { Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** On paper everything is black on white, on screen and in print alike. */
export const PAPER_CSS = `
.dw text{fill:#111;font-family:"DM Sans",Arial,sans-serif;font-size:3.2px}
.dw .m{fill:#fff;stroke:#222;stroke-width:.12}.dw .k{fill:none;stroke:#b42318;stroke-width:.25;stroke-dasharray:1.2 .8}.dw .r{stroke:#1d4ed8;stroke-width:.3}
.dw .a{fill:none;stroke:#b45309;stroke-width:.6;stroke-linejoin:round}.dw .g{fill:#15803d}
.dw .f{fill:none;stroke:#111;stroke-width:.35}.dw .t{fill:none;stroke:#111;stroke-width:.18}.dw .p{fill:#fff;stroke:#111;stroke-width:.4}
.dw .c{text-anchor:middle}.dw .b{paint-order:stroke;stroke:#fff;stroke-width:.8}.dw .s{font-size:2.4px;fill:#555}.dw .h{font-size:4.6px;font-weight:700}.dw .b{font-weight:700}
.dw .s2-sld text{fill:#111;font-size:12px}.dw .s2-sld .c{text-anchor:middle}.dw .s2-sld .e{text-anchor:end}.dw .s2-sld .d{fill:#444}.dw .s2-sld .s{font-size:10px}
.dw .s2-sld path,.dw .s2-sld rect,.dw .s2-sld circle{fill:none;stroke:#111;stroke-width:1.2}.dw .s2-sld .sld-bus{stroke-width:4}.dw .s2-sld .sld-need *{stroke:#666;stroke-dasharray:5 4}`;
const TINTS = ["#dbeafe", "#dcfce7", "#fef3c7", "#fce7f3", "#ede9fe", "#cffafe", "#ffedd5", "#e2e8f0"];

const withUnits = (id: SheetId | "sld") => id === "string" || id === "cable";

interface Sheet { id: SheetId | "sld"; no: string; title: string; gap: string | null; why: string | null; table?: SheetTable }

export default function DrawingsScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, project, session } = data;
  const plan = useMemo(() => planOf(d, layout), [d, layout]);
  const rows = useMemo(() => inverterRows(d), [d]);
  const prot = useMemo(() => protection(d, rows, 0), [d, rows]);
  const [pick, setPick] = useState<Sheet["id"]>("layout");
  const stage = useRef<HTMLDivElement>(null);
  if (!plan) return (
    <Screen label="Gambar"><Title>Gambar</Title><Empty title="Belum ada yang bisa digambar" body="Lembar gambar dibuat dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} /></Screen>
  );
  const parts = d.ground ? groundParts(layout, d) : [], first = parts.reduce<(typeof parts)[number] | null>((a, p) => (!a || p.slopeM > a.slopeM ? p : a), null);
  const section = first && sectionOf(first, mountingInputs(layout));
  const sheets: Sheet[] = [
    { id: "layout", no: "PV-001", title: "Layout modul", gap: null, why: null },
    { id: "string", no: "PV-002", title: "Pembagian inverter", gap: plan.inverters.length ? null : "Posisi inverter belum diletakkan di Layout", why: d.solution ? null : "Inverter belum ada" },
    { id: "mounting", no: "PV-003", title: d.ground ? "Rencana gording dan tiang" : "Rencana rel", gap: d.ground ? (plan.posts.length ? "Profil rangka dari ahli struktur" : "Jarak dan jumlah tiang dari ahli struktur") : "Jarak dudukan atap dari ahli struktur", why: null },
    ...(d.ground ? [{ id: "section", no: "PV-004", title: "Potongan meja", gap: "Ukuran fondasi dan profil rangka", why: section ? null : "Isi jarak bebas ke tanah di Struktur dan mounting", table: tableTable(d, layout) } as Sheet] : []),
    { id: "sld", no: "EL-001", title: "Diagram satu garis", gap: "Data trafo dan arus hubung singkat PLN", why: prot && d.solution ? null : "Inverter belum ada" },
    { id: "cable", no: "EL-002", title: "Jalur kabel AC", gap: "Jalur turun dan ukuran tray", why: !d.solution ? "Inverter belum ada" : plan.cables.length ? null : "Letakkan inverter dan panel AC di Layout", table: plan.cables.length ? cableTable(d, rows, layout) : undefined },
    { id: "earth", no: "EL-003", title: "Grounding", gap: `Letak elektroda dan jalur PE dari ${d.ground ? "gording" : "rel"}`, why: null, table: groundingTable(d, layout, rows) },
    { id: "load", no: "ST-001", title: "Beban struktur", gap: "Persetujuan ahli struktur", why: null, table: loadTable(d, layout) },
  ];
  const ready = sheets.filter((s) => !s.why);
  const sheet = ready.find((s) => s.id === pick) ?? ready[0];
  const name = project?.name ?? "Proyek";
  const areaOf = (s: Sheet) => ({ ...PAPER.area, h: PAPER.area.h - (s.table ? tableHeight(s.table) + 14 : 0) });
  const scaleOf = (s: Sheet) => fitScale(s.id === "section" && section ? sectionSize(section) : withUnits(s.id) ? plan.view : plan.box, areaOf(s));
  const scale = scaleOf(sheet);
  const earth = groundingInputs(layout);
  const setEarth = (p: Partial<GroundingInputs>) => void session?.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, grounding: { ...doc.settings?.grounding, ...p } } }));
  const draw = (s: Sheet) => (
    <SheetSvg key={s.id} sheet={s} project={name} client={project?.client_name ?? ""} kwp={d.dcKwp} modules={d.modules} scale={s.id === "sld" ? null : scaleOf(s)} north={s.id !== "section"} rotation={layout?.site?.rotationDeg ?? 0}>
      {s.id === "sld" ? <svg x={PAPER.area.x} y={PAPER.area.y} width={PAPER.area.w} height={PAPER.area.h} viewBox="0 0 870 730"><SldDiagram name={name} rows={rows} solution={d.solution!} protection={prot!} /></svg>
        : <>{s.id === "section" && section ? <SectionDrawing section={section} scale={scaleOf(s)} area={areaOf(s)} /> : <PlanDrawing plan={plan} sheet={s.id} scale={scaleOf(s)} area={areaOf(s)} />}{s.table && <TableDrawing table={s.table} y={PAPER.area.y + PAPER.area.h - tableHeight(s.table)} />}</>}
    </SheetSvg>
  );
  const print = (all: boolean) => {
    const svgs = [...(stage.current?.querySelectorAll<HTMLElement>(all ? "[data-sheet]" : `[data-sheet="${sheet.id}"]`) ?? [])];
    printDocument(all ? `Gambar ${name}` : `${sheet.no} ${name}`, `@page{size:A3 landscape;margin:0}body{margin:0}section{width:420mm;height:296.5mm;overflow:hidden;break-after:page}section:last-child{break-after:auto}svg.dw{display:block;width:420mm;height:297mm}${PAPER_CSS}`, svgs.map((s) => `<section>${s.innerHTML}</section>`).join(""));
  };
  const side = (
    <>
      <Section title="Unduh">
        <button type="button" className="s2-btn is-wide is-primary" onClick={() => print(true)}><Printer size={14} aria-hidden="true" />Semua lembar, PDF A3</button>
        <button type="button" className="s2-btn is-wide" onClick={() => print(false)}><Printer size={14} aria-hidden="true" />Lembar ini, PDF A3</button>
        {sheet.id !== "sld" && <button type="button" className="s2-btn is-wide" onClick={() => download(`${sheet.no} ${name}.dxf`, sheet.id === "section" && section ? sectionDxf(section) : planDxf(plan, sheet.id as SheetId), "application/dxf")}><Download size={14} aria-hidden="true" />Lembar ini, DXF</button>}
        <p className="s2-note">Untuk PDF, pilih "Simpan sebagai PDF" di jendela cetak. DXF berskala 1:1 dalam milimeter.</p>
      </Section>
      <Section title="Isi lembar">
        <Row label="Modul" value={num(d.modules)} />
        <Row label="Ukuran array" value={`${num(plan.box.w / 1000, 2)} × ${num(plan.box.h / 1000, 2)} m`} />
        <Row label="Skala di A3" value={sheet.id === "sld" ? "Tanpa skala" : `1:${num(scale)}`} />
      </Section>
      {sheet.id === "earth" && <Section title="Elektroda bumi">
        <NumberField label="Resistivitas tanah, hasil ukur" unit="Ω·m" digits={0} min={1} max={10000} value={earth.soilOhmM ?? NaN} onCommit={(v) => setEarth({ soilOhmM: v })} onClear={() => setEarth({ soilOhmM: null })} />
        <NumberField label="Panjang batang" unit="m" digits={1} min={0.5} max={60} value={earth.rodM ?? NaN} onCommit={(v) => setEarth({ rodM: v })} onClear={() => setEarth({ rodM: null })} />
        <NumberField label="Diameter batang" unit="mm" digits={1} min={5} max={100} value={earth.rodMm ?? NaN} onCommit={(v) => setEarth({ rodMm: v })} onClear={() => setEarth({ rodMm: null })} />
      </Section>}
      {sheet.gap && <Section title="Belum ada di lembar ini"><p className="s2-note">{sheet.gap}.</p></Section>}
    </>
  );
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Lembar">
        <h2>Lembar</h2>
        <div className="s2-list">
          {sheets.map((s) => (
            <button type="button" key={s.id} disabled={!!s.why} className={s === sheet ? "is-on" : undefined} aria-current={s === sheet || undefined} onClick={() => setPick(s.id)}>
              <span><b>{s.no}</b>{s.why ? null : s.gap ? <TriangleAlert size={14} className="is-warn" aria-label="Ada data kosong" /> : <CircleCheck size={14} className="is-ok" aria-label="Siap" />}</span>
              <small>{s.title}{s.why ? `. ${s.why}` : ""}</small>
            </button>
          ))}
        </div>
      </aside>
      <Screen label="Gambar" side={side}>
        <Title sub="Digambar dari desain. Ubah layout, semua lembar ikut berubah.">{sheet.no}, {sheet.title}</Title>
        <style>{PAPER_CSS}</style>
        <div ref={stage}>{ready.map((s) => <div key={s.id} data-sheet={s.id} className="s2-paper" hidden={s !== sheet}>{draw(s)}</div>)}</div>
      </Screen>
    </div>
  );
}

function TableDrawing({ table: t, y }: { table: SheetTable; y: number }) {
  const x0 = PAPER.area.x, cols = t.widths.map((_, i) => x0 + t.widths.slice(0, i).reduce((a, w) => a + w, 0) * TABLE_W), top = y + 4, end = top + (t.rows.length + 1) * TABLE_ROW;
  return (
    <g>
      <text className="b" x={x0} y={y}>{t.title}</text>
      <path className="t" d={[0, 1, t.rows.length + 1].map((i) => `M${x0} ${top + i * TABLE_ROW}H${x0 + TABLE_W}`).join("")} />
      {[t.head, ...t.rows].map((r, i) => r.map((c, j) => <text key={`${i}-${j}`} className={i ? undefined : "b"} x={cols[j] + 1} y={top + i * TABLE_ROW + 3.3}>{c}</text>))}
      {t.notes.map((n, i) => <text key={i} x={x0} y={end + 5 + i * 3.8} style={{ fontSize: "2.8px" }}>{n}</text>)}
    </g>
  );
}

export function PlanDrawing({ plan, sheet, scale, area }: { plan: Plan; sheet: SheetId; scale: number; area: { x: number; y: number; w: number; h: number } }) {
  const rails = sheet === "mounting" || sheet === "earth", units = withUnits(sheet), v = units ? plan.view : plan.box;
  const b = plan.box, k = 1 / scale;
  const x0 = area.x + (area.w - v.w * k) / 2, y0 = area.y + (area.h - v.h * k) / 2;
  const X = (x: number) => Number((x0 + (x - v.x) * k).toFixed(3)), Y = (y: number) => Number((y0 + (y - v.y) * k).toFixed(3)), L = (n: number) => Number((n * k).toFixed(3));
  // The dimensions are those of the array; they stand outside everything that is drawn.
  const left = X(b.x), top = Y(b.y), right = X(b.x + b.w), bottom = Y(b.y + b.h), under = Y(v.y + v.h) + (units ? 3 : 0), beside = X(v.x + v.w) + (units ? 9 : 0);
  return (
    <g>
      {plan.modules.map((m, i) => <rect key={i} className="m" x={X(m.x)} y={Y(m.y)} width={L(m.w)} height={L(m.h)} transform={m.rot ? `rotate(${m.rot} ${X(m.x + m.w / 2)} ${Y(m.y + m.h / 2)})` : undefined} style={sheet === "string" ? { fill: TINTS[m.inverter % TINTS.length] } : undefined} />)}
      {rails && plan.rails.map((l, i) => <line key={i} className="r" x1={X(l.x1)} y1={Y(l.y1)} x2={X(l.x2)} y2={Y(l.y2)} />)}
      {sheet === "mounting" && plan.posts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={0.6} style={{ fill: "#b45309" }} />)}
      {sheet === "earth" && plan.bonds.map((p, i) => <circle key={i} className="g" cx={X(p.x)} cy={Y(p.y)} r={0.7} />)}
      {sheet === "cable" && plan.cables.map((c) => <polyline key={c.label} className="a" points={c.points.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} />)}
      {plan.keepouts.map((o, i) => <g key={i}><rect className="k" x={X(o.x)} y={Y(o.y)} width={L(o.w)} height={L(o.h)} /><text className="s" x={X(o.x)} y={Y(o.y) - 0.8}>{o.label}</text></g>)}
      {sheet !== "string" && plan.blocks.map((o) => <text key={o.name} className="b" x={X(o.x)} y={Y(o.y) - 1.2}>{o.name}</text>)}
      {units && plan.inverters.map((i) => <g key={i.label}><rect className="p" x={X(i.x) - 9} y={Y(i.y) - 3} width={18} height={6} /><text className="c b" x={X(i.x)} y={Y(i.y) + 1.1}>{i.label}</text></g>)}
      {units && plan.panel && <g><rect className="p" x={X(plan.panel.x) - 9} y={Y(plan.panel.y) - 3} width={18} height={6} /><text className="c b" x={X(plan.panel.x)} y={Y(plan.panel.y) + 1.1}>Panel AC</text></g>}
      <path className="t" d={`M${left} ${under + 2}V${under + 8}M${right} ${under + 2}V${under + 8}M${left} ${under + 6}H${right}M${beside + 2} ${top}H${beside + 8}M${beside + 2} ${bottom}H${beside + 8}M${beside + 6} ${top}V${bottom}`} />
      <text className="c" x={(left + right) / 2} y={under + 10}>{num(b.w / 1000, 2)} m</text>
      <text className="c" transform={`translate(${beside + 10} ${(top + bottom) / 2}) rotate(90)`}>{num(b.h / 1000, 2)} m</text>
    </g>
  );
}

function SheetSvg({ sheet, project, client, kwp, modules, scale, rotation, north, children }: {
  sheet: Sheet; project: string; client: string; kwp: number | null; modules: number; scale: number | null; rotation: number; north: boolean; children: ReactNode;
}) {
  const x = 336, w = 74;
  const lines: Array<[string, string]> = [
    ["Proyek", project], ["Klien", client || "-"], ["Judul", sheet.title], ["Kapasitas", `${num(kwp, 1)} kWp, ${num(modules)} modul`],
    ["Skala, ukuran", `${scale ? `1:${num(scale)}` : "Tanpa skala"}, A3`], ["Tanggal cetak", new Date().toLocaleDateString("id-ID")], ["Status", "Draf, belum disetujui"], ["Dibuat / diperiksa / disetujui", "- / - / -"],
  ];
  return (
    <svg className="dw" xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${PAPER.w} ${PAPER.h}`} role="img" aria-label={`${sheet.no}, ${sheet.title}`}>
      <rect width={PAPER.w} height={PAPER.h} style={{ fill: "#fff" }} />
      <rect className="f" x={10} y={10} width={400} height={277} /><path className="f" d={`M${x - 4} 10V287`} />
      {children}
      {scale && north && <g transform={`translate(${x + w / 2} 36) rotate(${rotation})`}><path className="f" d="M0 12V-12M-4 -5L0 -12L4 -5" /><text className="c b" y={-14}>U</text></g>}
      <text className="h" x={x} y={72}>SONUS STUDIO</text>
      {lines.map(([k, v], i) => <g key={k} transform={`translate(${x} ${84 + i * 17})`}><path className="t" d={`M-4 -5H${w}`} /><text className="s">{k}</text>{wrap(v, 38).map((t, j) => <text key={j} y={4.6 + j * 4}>{t}</text>)}</g>)}
      <path className="t" d={`M${x - 4} 258H410`} /><text className="s" x={x} y={264}>Nomor gambar</text><text x={x} y={276} style={{ fontSize: "10px", fontWeight: 700 }}>{sheet.no}</text>
    </svg>
  );
}

function wrap(t: string, n: number): string[] {
  const out = [""];
  for (const word of t.split(" ")) { const last = out[out.length - 1]; if (last && last.length + word.length + 1 > n) out.push(word); else out[out.length - 1] = last ? `${last} ${word}` : word; }
  return out.length > 2 ? [out[0], `${out[1].slice(0, n - 3)}...`] : out;
}
