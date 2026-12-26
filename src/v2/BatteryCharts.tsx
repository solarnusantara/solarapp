import { num } from "./format";
import type { DayHour, MonthPeak } from "./battery";

// Validated against the dark surface (all pairs): grid blue, sun amber, battery green.
export const INK = { grid: "#3987e5", sun: "#c98500", battery: "#199e70" } as const;
const W = 720, L = 40, R = 8, COL = (W - L - R) / 24;
const x = (h: number) => L + h * COL;
/** A step line: every value holds for its hour. */
const steps = (v: number[], y: (n: number) => number) => v.map((n, i) => `${i ? "L" : "M"}${x(i)},${y(n)}H${x(i + 1)}`).join("");
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= v)!; };
const z = (h: number) => `${String(h).padStart(2, "0")}.00`;

export const Legend = ({ items }: { items: Array<[string, string, ("line" | "dash" | "fill")?]> }) => (
  <p className="s2-batt-legend">{items.map(([label, color, kind = "fill"]) => <span key={label}><i className={`is-${kind}`} style={{ color }} />{label}</span>)}</p>
);

/** One day: the grid draw before and after the battery, the sun, what the battery moves, and how full it is. */
export function DayChart({ hours, at, pick, peak }: { hours: DayHour[]; at: number; pick: (h: number) => void; /** The month's peak with the battery, kW. */ peak: number | null }) {
  const top = nice(Math.max(1, ...hours.map((h) => Math.max(h.before, h.after, h.sun, h.discharge)), peak ?? 0));
  const low = Math.max(0, ...hours.map((h) => h.charge)), bottom = low > 0 ? nice(Math.max(low, top / 4)) : 0;
  const H = 230, y = (v: number) => 12 + ((top - v) / (top + bottom)) * (H - 24), y2 = (v: number) => H + 16 + (1 - v / 100) * 56;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), h = Math.floor((((e.clientX - box.left) / box.width) * W - L) / COL);
    if (h >= 0 && h < 24) pick(h);
  };
  return (
    <svg className="s2-batt-day" viewBox={`0 0 ${W} ${H + 92}`} onPointerMove={move} onPointerDown={move} role="img"
      aria-label={`Daya per jam. Jam ${z(at)}: tarikan PLN ${num(hours[at].after, 1)} kW, tanpa baterai ${num(hours[at].before, 1)} kW.`}>
      <rect x={x(at)} y={8} width={COL} height={H + 68} className="s2-batt-at" />
      {[top, top / 2, 0, ...(bottom ? [-bottom] : [])].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v ? "s2-batt-grid" : "s2-batt-base"} /><text x={L - 5} y={y(v) + 3} textAnchor="end">{num(Math.abs(v))}</text></g>)}
      <path d={`${steps(hours.map((h) => h.sun), y)}V${y(0)}H${x(0)}Z`} fill={INK.sun} opacity=".18" />
      <path d={steps(hours.map((h) => h.sun), y)} fill="none" stroke={INK.sun} strokeWidth="1.5" />
      {hours.map((h) => <g key={h.hour} fill={INK.battery}>
        {h.discharge > 0.05 && <rect x={x(h.hour) + 5} width={COL - 10} y={y(h.discharge)} height={y(0) - y(h.discharge)} rx="2" />}
        {h.charge > 0.05 && <rect x={x(h.hour) + 5} width={COL - 10} y={y(0) + 1} height={Math.max(0, y(-h.charge) - y(0) - 1)} rx="2" opacity=".55" />}
      </g>)}
      <path d={steps(hours.map((h) => h.before), y)} fill="none" className="s2-batt-before" />
      <path d={steps(hours.map((h) => h.after), y)} fill="none" stroke={INK.grid} strokeWidth="2.5" />
      {peak !== null && <><line x1={L} x2={W - R} y1={y(peak)} y2={y(peak)} className="s2-batt-peak" /><text x={W - R} y={y(peak) - 4} textAnchor="end" className="is-peak">puncak bulan ini {num(peak, 1)} kW</text></>}
      <text x={L} y={H + 10}>Isi baterai %</text>
      {[100, 0].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y2(v)} y2={y2(v)} className="s2-batt-grid" /><text x={L - 5} y={y2(v) + 3} textAnchor="end">{v}</text></g>)}
      <path d={steps(hours.map((h) => h.soc), y2)} fill="none" stroke={INK.battery} strokeWidth="2" />
      {[0, 6, 12, 18, 24].map((h) => <text key={h} x={x(h)} y={H + 88} textAnchor={h === 24 ? "end" : h ? "middle" : "start"}>{z(h)}</text>)}
    </svg>
  );
}

type Spot = readonly [number, number];
const AT: Record<"sun" | "grid" | "house" | "battery", Spot> = { sun: [150, 34], grid: [44, 112], house: [256, 112], battery: [150, 190] };
/** The same hour as arrows between sun, grid, battery and building. */
export function FlowPicture({ hour }: { hour: DayHour }) {
  const flows: Array<{ from: keyof typeof AT; to: keyof typeof AT; kw: number; ink: string }> = [
    { from: "sun", to: "house", kw: hour.sunToLoad, ink: INK.sun }, { from: "sun", to: "battery", kw: hour.sunToBattery, ink: INK.sun }, { from: "sun", to: "grid", kw: hour.export, ink: INK.sun },
    { from: "grid", to: "house", kw: hour.gridToLoad, ink: INK.grid }, { from: "grid", to: "battery", kw: hour.gridToBattery, ink: INK.grid },
    { from: "battery", to: "house", kw: hour.batteryToLoad, ink: INK.battery },
  ];
  const on = flows.filter((f) => f.kw > 0.05);
  const node = (id: keyof typeof AT, label: string, value: string) => (
    <g transform={`translate(${AT[id][0]},${AT[id][1]})`}><rect x="-38" y="-20" width="76" height="40" rx="8" /><text y="-4">{label}</text><text y="12" className="is-value">{value}</text></g>
  );
  return (
    <svg className="s2-batt-flow" viewBox="0 0 300 216" role="img" aria-label={`Aliran energi jam ${z(hour.hour)}: ${on.map((f) => `${NAME[f.from]} ke ${NAME[f.to]} ${num(f.kw, 1)} kW`).join(", ") || "tidak ada aliran"}.`}>
      {on.map((f) => {
        const [a, b] = AT[f.from], [c, d] = AT[f.to], mx = (a + c) / 2, my = (b + d) / 2;
        return <g key={f.from + f.to}><line x1={a} y1={b} x2={c} y2={d} stroke={f.ink} className="s2-batt-wire" /><line x1={a} y1={b} x2={c} y2={d} stroke={f.ink} className="s2-batt-move" /><text x={mx} y={my - 3} className="is-kw">{num(f.kw, f.kw < 10 ? 1 : 0)}</text></g>;
      })}
      {node("sun", "Surya", `${num(hour.sun)} kW`)}
      {node("grid", "PLN", `${num(hour.after)} kW`)}
      {node("house", "Gedung", `${num(hour.load)} kW`)}
      {node("battery", "Baterai", `${num(hour.soc)} %`)}
    </svg>
  );
}
const NAME = { sun: "surya", grid: "PLN", house: "gedung", battery: "baterai" } as const;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const monthName = (m: number) => MONTHS[m - 1] ?? String(m);
/** Peak of each month without and with the battery. */
export function MonthPeaks({ months, pick }: { months: MonthPeak[]; pick?: (month: number) => void }) {
  const top = nice(Math.max(1, ...months.map((m) => m.before))), H = 150, col = (W - L) / 12, y = (v: number) => 14 + (1 - v / top) * (H - 14);
  return (
    <svg className="s2-batt-day" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Puncak bulanan sebelum dan sesudah baterai, kW">
      {[top, top / 2, 0].map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className={v ? "s2-batt-grid" : "s2-batt-base"} /><text x={L - 5} y={y(v) + 3} textAnchor="end">{num(v)}</text></g>)}
      {months.map((m, i) => <g key={m.month} transform={`translate(${L + i * col},0)`} onClick={() => pick?.(m.month)}>
        <title>{`${monthName(m.month)}: ${num(m.before, 1)} kW menjadi ${num(m.after, 1)} kW${m.failed ? `, ${m.failed} hari gagal` : ""}`}</title>
        <rect width={col} height={H + 18} fill="transparent" />
        <rect x={col / 2 - 17} width="16" y={y(m.before)} height={H - y(m.before)} rx="3" className="s2-batt-was" />
        <rect x={col / 2 + 1} width="16" y={y(m.after)} height={H - y(m.after)} rx="3" fill={INK.grid} />
        <text x={col / 2} y={H + 13} textAnchor="middle" className={m.failed ? "is-peak" : undefined}>{monthName(m.month)}{m.failed ? " !" : ""}</text>
      </g>)}
    </svg>
  );
}
