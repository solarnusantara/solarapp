import { useMemo, useRef, useState, type ReactNode } from "react";
import { CircleCheck, Download, Printer, TriangleAlert } from "lucide-react";
import { download } from "./download";
import { PAPER, fitScale, planDxf, planOf, type Plan, type SheetId } from "./drawings";
import { inverterRows, protection } from "./electrical";
import { num } from "./format";
import { printDocument } from "./print";
import SldDiagram from "./SldDiagram";
import type { ModuleId } from "./steps";
import { Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** On paper everything is black on white, on screen and in print alike. */
const PAPER_CSS = `
.dw text{fill:#111;font-family:"DM Sans",Arial,sans-serif;font-size:3.2px}
.dw .m{fill:#fff;stroke:#222;stroke-width:.12}.dw .k{fill:none;stroke:#b42318;stroke-width:.25;stroke-dasharray:1.2 .8}.dw .r{stroke:#1d4ed8;stroke-width:.3}
.dw .f{fill:none;stroke:#111;stroke-width:.35}.dw .t{fill:none;stroke:#111;stroke-width:.18}.dw .p{fill:#fff;stroke:#111;stroke-width:.4}
.dw .c{text-anchor:middle}.dw .s{font-size:2.4px;fill:#555}.dw .h{font-size:4.6px;font-weight:700}.dw .b{font-weight:700}
.dw .s2-sld text{fill:#111;font-size:12px}.dw .s2-sld .c{text-anchor:middle}.dw .s2-sld .e{text-anchor:end}.dw .s2-sld .d{fill:#444}.dw .s2-sld .s{font-size:10px}
.dw .s2-sld path,.dw .s2-sld rect,.dw .s2-sld circle{fill:none;stroke:#111;stroke-width:1.2}.dw .s2-sld .sld-bus{stroke-width:4}.dw .s2-sld .sld-need *{stroke:#666;stroke-dasharray:5 4}`;
const TINTS = ["#dbeafe", "#dcfce7", "#fef3c7", "#fce7f3", "#ede9fe", "#cffafe", "#ffedd5", "#e2e8f0"];

interface Sheet { id: SheetId | "sld"; no: string; title: string; gap: string | null; why: string | null }

export default function DrawingsScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, project } = data;
  const plan = useMemo(() => planOf(d, layout), [d, layout]);
  const rows = useMemo(() => inverterRows(d), [d]);
  const prot = useMemo(() => protection(d, rows, 0), [d, rows]);
  const [pick, setPick] = useState<Sheet["id"]>("layout");
  const stage = useRef<HTMLDivElement>(null);
  if (!plan) return (
    <Screen label="Gambar"><Title>Gambar</Title><Empty title="Belum ada yang bisa digambar" body="Lembar gambar dibuat dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} /></Screen>
  );
  const sheets: Sheet[] = [
    { id: "layout", no: "PV-001", title: "Layout modul", gap: null, why: null },
    { id: "string", no: "PV-002", title: "Pembagian inverter", gap: plan.inverters.length ? null : "Posisi inverter belum diletakkan di Layout", why: d.solution ? null : "Inverter belum ada" },
    { id: "mounting", no: "PV-003", title: "Rencana rel", gap: "Jarak dudukan atap dari ahli struktur", why: d.ground ? "Struktur tanah belum digambar otomatis" : null },
    { id: "sld", no: "EL-001", title: "Diagram satu garis", gap: "Data trafo dan arus hubung singkat PLN", why: prot && d.solution ? null : "Inverter belum ada" },
  ];
  const ready = sheets.filter((s) => !s.why);
  const sheet = ready.find((s) => s.id === pick) ?? ready[0];
  const name = project?.name ?? "Proyek";
  const scale = fitScale(plan.box);
  const draw = (s: Sheet) => (
    <SheetSvg key={s.id} sheet={s} project={name} client={project?.client_name ?? ""} kwp={d.dcKwp} modules={d.modules} scale={s.id === "sld" ? null : scale} rotation={layout?.site?.rotationDeg ?? 0}>
      {s.id === "sld" ? <svg x={PAPER.area.x} y={PAPER.area.y} width={PAPER.area.w} height={PAPER.area.h} viewBox="0 0 870 730"><SldDiagram name={name} rows={rows} solution={d.solution!} protection={prot!} /></svg>
        : <PlanDrawing plan={plan} sheet={s.id} scale={scale} />}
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
        {sheet.id !== "sld" && <button type="button" className="s2-btn is-wide" onClick={() => download(`${sheet.no} ${name}.dxf`, planDxf(plan, sheet.id as SheetId), "application/dxf")}><Download size={14} aria-hidden="true" />Lembar ini, DXF</button>}
        <p className="s2-note">Untuk PDF, pilih "Simpan sebagai PDF" di jendela cetak. DXF berskala 1:1 dalam milimeter.</p>
      </Section>
      <Section title="Isi lembar">
        <Row label="Modul" value={num(d.modules)} />
        <Row label="Ukuran" value={`${num(plan.box.w / 1000, 2)} × ${num(plan.box.h / 1000, 2)} m`} />
        <Row label="Skala di A3" value={sheet.id === "sld" ? "Tanpa skala" : `1:${num(scale)}`} />
      </Section>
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

function PlanDrawing({ plan, sheet, scale }: { plan: Plan; sheet: SheetId; scale: number }) {
  const { area } = PAPER, b = plan.box, k = 1 / scale;
  const x0 = area.x + (area.w - b.w * k) / 2, y0 = area.y + (area.h - b.h * k) / 2;
  const X = (v: number) => Number((x0 + (v - b.x) * k).toFixed(3)), Y = (v: number) => Number((y0 + (v - b.y) * k).toFixed(3)), L = (v: number) => Number((v * k).toFixed(3));
  const right = X(b.x + b.w), bottom = Y(b.y + b.h);
  return (
    <g>
      {plan.modules.map((m, i) => <rect key={i} className="m" x={X(m.x)} y={Y(m.y)} width={L(m.w)} height={L(m.h)} style={sheet === "string" ? { fill: TINTS[m.inverter % TINTS.length] } : undefined} />)}
      {sheet === "mounting" && plan.rails.map((l, i) => <line key={i} className="r" x1={X(l.x1)} y1={Y(l.y1)} x2={X(l.x2)} y2={Y(l.y2)} />)}
      {plan.keepouts.map((o, i) => <g key={i}><rect className="k" x={X(o.x)} y={Y(o.y)} width={L(o.w)} height={L(o.h)} /><text className="s" x={X(o.x)} y={Y(o.y) - 0.8}>{o.label}</text></g>)}
      {sheet !== "string" && plan.blocks.map((o) => <text key={o.name} className="b" x={X(o.x)} y={Y(o.y) - 1.2}>{o.name}</text>)}
      {sheet === "string" && plan.inverters.map((i) => <g key={i.label}><rect className="p" x={X(i.x) - 9} y={Y(i.y) - 3} width={18} height={6} /><text className="c b" x={X(i.x)} y={Y(i.y) + 1.1}>{i.label}</text></g>)}
      {sheet === "string" && plan.panel && <g><rect className="p" x={X(plan.panel.x) - 9} y={Y(plan.panel.y) - 3} width={18} height={6} /><text className="c b" x={X(plan.panel.x)} y={Y(plan.panel.y) + 1.1}>Panel AC</text></g>}
      <path className="t" d={`M${x0} ${bottom + 2}V${bottom + 8}M${right} ${bottom + 2}V${bottom + 8}M${x0} ${bottom + 6}H${right}M${right + 2} ${y0}H${right + 8}M${right + 2} ${bottom}H${right + 8}M${right + 6} ${y0}V${bottom}`} />
      <text className="c" x={(x0 + right) / 2} y={bottom + 10}>{num(b.w / 1000, 2)} m</text>
      <text className="c" transform={`translate(${right + 10} ${(y0 + bottom) / 2}) rotate(90)`}>{num(b.h / 1000, 2)} m</text>
    </g>
  );
}

function SheetSvg({ sheet, project, client, kwp, modules, scale, rotation, children }: {
  sheet: Sheet; project: string; client: string; kwp: number | null; modules: number; scale: number | null; rotation: number; children: ReactNode;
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
      {scale && <g transform={`translate(${x + w / 2} 36) rotate(${rotation})`}><path className="f" d="M0 12V-12M-4 -5L0 -12L4 -5" /><text className="c b" y={-14}>U</text></g>}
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
