// Drawings for the client report. Everything is plain SVG or HTML, so screen and print are the same.
import { outline } from "../pv/turned";
import { MONTHS, num } from "./format";
import type { Year } from "./economics";
import { stringChecks } from "./report";
import type { SavedLayout } from "../engine/layoutStore";

/** The satellite picture north up and whole, with the roof and modules drawn where they were traced. */
export function SiteMap({ layout }: { layout: SavedLayout }) {
  const site = layout.site as any, set = (layout.settings ?? {}) as any, span = Number(site?.imageSpanM) * 1000;
  const c = site?.imageCenterMm ?? { x: (Number(set.areaWidth) || 0) / 2, y: (Number(set.areaHeight) || 0) / 2 };
  const segs = (layout.segments ?? []).filter((s) => s.visible !== false);
  return (
    <svg viewBox={`${-span / 2} ${-span / 2} ${span} ${span}`} style={{ marginTop: "5mm", height: "178mm" }} role="img" aria-label="Citra satelit lokasi dengan atap dan modul">
      <image href={layout.backgroundImage ?? ""} x={-span / 2} y={-span / 2} width={span} height={span} />
      <g transform={`rotate(${-(Number(site?.rotationDeg) || 0)}) translate(${-c.x} ${-c.y})`}>
        <path d={segs.flatMap((s) => (s.panels ?? []) as any[]).map(outline).join("")} fill="#1f4f9c" fillOpacity={0.75} stroke="#fff" strokeWidth={span / 6000} />
        {segs.filter((s) => s.polygon?.length > 2).map((s) => <path key={s.id} d={`M${s.polygon.map((p: any) => `${p.x} ${p.y}`).join("L")}z`} fill="none" stroke="#ffd34d" strokeWidth={span / 500} />)}
      </g>
      <g transform={`translate(${span * 0.455} ${-span * 0.43}) scale(${span / 178})`}><circle r={6} fill="#fff" fillOpacity={0.9} /><path d="M0 4V-4M-1.6 -2L0 -4L1.6 -2" fill="none" stroke="#111" strokeWidth={0.5} /></g>
    </svg>
  );
}
export const hasSiteMap = (l: SavedLayout | null): l is SavedLayout => !!l?.backgroundImage && Number((l.site as any)?.imageSpanM) > 0;

/** Light to dark in one hue: more power is darker. */
const shade = (k: number) => `hsl(212 ${Math.round(45 + 20 * k)}% ${Math.round(97 - 62 * k)}%)`;
export function HeatMap({ rows }: { rows: number[][] }) {
  const max = Math.max(...rows.flat(), 1), lit = Array.from({ length: 24 }, (_, h) => h).filter((h) => rows.some((r) => r[h] > 0.05));
  const from = lit[0] ?? 6, to = lit[lit.length - 1] ?? 18, hours = Array.from({ length: to - from + 1 }, (_, i) => from + i), w = 13.6, h = 9;
  return (
    <svg className="cells" viewBox={`0 0 178 ${hours.length * h + 22}`} role="img" aria-label="Daya AC rata-rata per bulan dan jam, dalam kW">
      {MONTHS.map((m, i) => <text key={m} x={14 + i * w + w / 2} y={4}>{m}</text>)}
      {hours.map((hour, k) => <g key={hour}><text x={6} y={6 + k * h + 5.6}>{String(hour).padStart(2, "0")}.00</text>
        {rows.map((r, i) => { const v = r[hour], q = v / max; return <g key={i}><rect x={14 + i * w} y={6 + k * h} width={w - 0.4} height={h - 0.4} fill={shade(q)} /><text x={14 + i * w + w / 2} y={6 + k * h + 5.6} style={{ fill: q > 0.6 ? "#fff" : "#17201b" }}>{v > 0.05 ? num(v, max < 20 ? 1 : 0) : ""}</text></g>; })}</g>)}
      {Array.from({ length: 5 }, (_, i) => <g key={i}><rect x={14 + i * 14} y={hours.length * h + 11} width={14} height={3} fill={shade(i / 4)} /><text x={21 + i * 14} y={hours.length * h + 18}>{num((max * i) / 4, max < 20 ? 1 : 0)}</text></g>)}
      <text x={92} y={hours.length * h + 14} style={{ textAnchor: "start" }}>kW</text>
    </svg>
  );
}

export function YearBars({ years }: { years: Year[] }) {
  const max = years[0]?.kwh || 1, w = 178 / years.length;
  return (
    <svg className="cells" viewBox="0 0 178 58" role="img" aria-label="Perkiraan energi tiap tahun dalam MWh">
      {years.map((y, i) => { const h = (y.kwh / max) * 44; return <g key={y.year}><rect x={i * w + 0.6} y={50 - h} width={w - 1.2} height={h} fill="#2f6fae" />{(i === 0 || i === years.length - 1) && <text x={i * w + w / 2 + (i ? -3 : 3)} y={48.5 - h}>{num(y.kwh / 1000, 0)}</text>}<text x={i * w + w / 2} y={54.5}>{y.year === 1 || y.year % 5 === 0 ? y.year : ""}</text></g>; })}
      <path d="M0 50H178" stroke="#17201b" strokeWidth=".2" />
    </svg>
  );
}

type Limits = Parameters<typeof stringChecks>[0];
/** Where the string voltage lies between the coldest morning and the hottest afternoon, against the inverter. */
export function VoltageWindow(s: Limits & { vmpNomV: number }) {
  const top = Math.max(s.maxDcV, s.vocColdV) * 1.08, X = (v: number) => 4 + (v / top) * 170;
  const mark = (v: number, y: number, label: string) => <g><path d={`M${X(v)} 22V${y}`} stroke="#17201b" strokeWidth=".3" /><circle cx={X(v)} cy={22} r={1.2} fill="#17201b" /><text x={X(v)} y={y + 4}>{label}</text><text x={X(v)} y={y + 8} style={{ fontWeight: 700 }}>{num(v, 0)} V</text></g>;
  return (
    <svg className="cells" viewBox="0 0 178 58" role="img" aria-label={`Tegangan string ${num(s.vmpHotV)} sampai ${num(s.vocColdV)} V, batas inverter ${num(s.maxDcV)} V`}>
      <rect x={X(0)} y={16} width={X(top) - X(0)} height={12} fill="#eef1ef" />
      <rect x={X(s.mpptMinV)} y={16} width={X(s.mpptMaxV) - X(s.mpptMinV)} height={12} fill="#cfe3f7" />
      <rect x={X(s.maxDcV)} y={16} width={X(top) - X(s.maxDcV)} height={12} fill="#f4cdc8" />
      <text x={(X(s.mpptMinV) + X(s.mpptMaxV)) / 2} y={6}>Rentang MPPT {num(s.mpptMinV)} sampai {num(s.mpptMaxV)} V</text>
      <path d={`M${X(s.mpptMinV)} 8V16M${X(s.mpptMaxV)} 8V16M${X(s.mpptMinV)} 8H${X(s.mpptMaxV)}`} fill="none" stroke="#2f6fae" strokeWidth=".3" />
      <path d={`M${X(s.maxDcV)} 13V31`} stroke="#a3261a" strokeWidth=".6" /><text x={X(s.maxDcV)} y={11.5} style={{ fill: "#a3261a" }}>Maks {num(s.maxDcV)} V</text>
      {mark(s.vmpHotV, 32, "Kerja, paling panas")}{mark(s.vmpNomV, 43, "Kerja, 25 °C")}{mark(s.vocColdV, 32, "Tanpa beban, paling dingin")}
    </svg>
  );
}
