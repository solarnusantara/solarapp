// The strength and fire maps as drawn over the plan.
import { memo, useMemo } from "react";
import { outline, type TurnedBox } from "../../pv/turned";
import type { FireFinding } from "./fire";
import { STRENGTH_CLASSES, strengthClass } from "./mapClass";
import type { Clear } from "./rules";
import { percent, type Strength } from "./strength";

interface View { /** Drawing units in one pixel of the screen. */ px: number; scale: number; originX: number; originY: number }
type Panel = TurnedBox & { id: number };

const Hatches = ({ step }: { step: number }) => (
  <defs>
    <pattern id="s2-cross" patternUnits="userSpaceOnUse" width={step} height={step} patternTransform="rotate(45)"><path d={`M0 0V${step}M0 0H${step}`} stroke="#0c100f" strokeWidth={step / 5} fill="none" style={{ vectorEffect: "none" }} /></pattern>
    <pattern id="s2-dot" patternUnits="userSpaceOnUse" width={step} height={step}><circle cx={step / 2} cy={step / 2} r={step / 6} fill="#0c100f" /></pattern>
    <pattern id="s2-slant" patternUnits="userSpaceOnUse" width={step} height={step} patternTransform="rotate(-45)"><path d={`M0 0V${step}`} stroke="#d9363e" strokeWidth={step / 3} style={{ vectorEffect: "none" }} /></pattern>
  </defs>
);

export const StrengthLayer = memo(function StrengthLayer({ data, panels, px, scale, originX, originY }: { data: Strength; panels: Panel[] } & View) {
  const at = useMemo(() => new Map(panels.map((p) => [p.id, p])), [panels]);
  const paths = useMemo(() => {
    const d = STRENGTH_CLASSES.map(() => "");
    for (const m of data.modules) { const p = at.get(m.id); if (p) d[strengthClass(m)] += outline(p); }
    return d;
  }, [data, at]);
  const small = panels[0] ? (Math.min(panels[0].w, panels[0].h) * scale) / px : 0;
  return (
    <g pointerEvents="none" transform={`translate(${originX} ${originY}) scale(${scale})`}>
      <Hatches step={(7 * px) / scale} />
      {paths.map((d, i) => d && <g key={i}>
        <path d={d} fill={STRENGTH_CLASSES[i].color} fillOpacity={0.88} stroke="#0c100f" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {STRENGTH_CLASSES[i].hatch && <path d={d} fill={`url(#s2-${STRENGTH_CLASSES[i].hatch})`} opacity={0.45} />}
      </g>)}
      {small >= 26 && data.modules.map((m) => { const p = at.get(m.id); return p && <text key={m.id} x={p.x + p.w / 2} y={p.y + p.h / 2} fontSize={(12 * px) / scale} textAnchor="middle" dominantBaseline="central" fill="#0c100f" stroke="#fff" strokeWidth={(3 * px) / scale} paintOrder="stroke" fontWeight={700}>{m.state === "missing" || m.ratio === null ? "?" : percent(m.ratio)}</text>; })}
    </g>
  );
});

/** Keep-out strips, then every finding on the plan with its number in the list. */
export const FireLayer = memo(function FireLayer({ findings, clear, px, scale, originX, originY }: { findings: FireFinding[]; clear: Clear[] } & View) {
  return (
    <g pointerEvents="none" transform={`translate(${originX} ${originY}) scale(${scale})`}>
      <Hatches step={(9 * px) / scale} />
      {clear.map((c, i) => c.mm > 0 && <polyline key={i} points={[...c.line, ...(c.closed ? [c.line[0]] : [])].map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#f08c2e" strokeOpacity={0.22} strokeWidth={c.mm * 2} style={{ vectorEffect: "none" }} strokeLinecap="round" strokeLinejoin="round" />)}
      {findings.map((f, n) => {
        if (!f.boxes.length) return null;
        const d = f.boxes.map(outline).join(""), p = f.boxes[0], r = (9 * px) / scale;
        return <g key={f.id}>
          {f.level === "fail" && <><path d={d} fill="#d9363e" fillOpacity={0.35} stroke="#d9363e" strokeWidth={1.5} vectorEffect="non-scaling-stroke" /><path d={d} fill="url(#s2-slant)" opacity={0.7} /></>}
          <circle cx={p.x + p.w / 2} cy={p.y + p.h / 2} r={r} fill={f.level === "fail" ? "#d9363e" : "#2b6cb0"} stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          <text x={p.x + p.w / 2} y={p.y + p.h / 2} fontSize={(11 * px) / scale} textAnchor="middle" dominantBaseline="central" fill="#fff" fontWeight={700}>{n + 1}</text>
        </g>;
      })}
    </g>
  );
});
