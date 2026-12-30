// The sun map of the roof: every module in the colour of the direct sun it loses in a year.
import { memo, useMemo } from "react";
import { X } from "lucide-react";
import { outline, type TurnedBox } from "../../pv/turned";
import { num } from "../format";
import { SHADE_CLASSES, shadeClass, shadeSummary } from "./shadeClass";

export interface Sunlit { panels: TurnedBox[]; lost: ArrayLike<number>; /** Things without a height; the map cannot be right without it. */ missing: string[]; /** Still being worked out; `lost` is empty until then. */ pending?: boolean }

export const ShadeMapLayer = memo(function ShadeMapLayer({ data, px, scale, originX, originY }: { data: Sunlit; /** Drawing units in one pixel of the screen. */ px: number; scale: number; originX: number; originY: number }) {
  const paths = useMemo(() => {
    const d = SHADE_CLASSES.map(() => "");
    data.panels.forEach((p, i) => { d[shadeClass(data.lost[i] ?? 0)] += outline(p); });
    return d;
  }, [data]);
  // The number helps whoever cannot tell the colours apart, once a module is wide enough on screen to hold it.
  const small = data.panels[0] ? Math.min(data.panels[0].w, data.panels[0].h) * scale / px : 0;
  return (
    <g pointerEvents="none" transform={`translate(${originX} ${originY}) scale(${scale})`}>
      {paths.map((d, i) => d && <path key={i} d={d} fill={SHADE_CLASSES[i].color} fillOpacity={0.88} stroke="#0c100f" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
      {small >= 22 && data.panels.map((p, i) => <text key={i} x={p.x + p.w / 2} y={p.y + p.h / 2} fontSize={(12 * px) / scale} textAnchor="middle" dominantBaseline="central" fill="#0c100f" fontWeight={600}>{num(data.lost[i] * 100, 1)}</text>)}
    </g>
  );
});

export function ShadeLegend({ data, onHeights, onClose }: { data: Sunlit | null; onHeights: () => void; onClose: () => void }) {
  const s = data && !data.missing.length && !data.pending ? shadeSummary(data.lost) : null;
  return (
    <div className="s2-sun" role="region" aria-label="Peta bayangan">
      <header><b>Peta bayangan</b>{s && <span>rata-rata {num(s.mean * 100, 1)} %, terburuk {num(s.worst * 100, 1)} %</span>}<button type="button" className="s2-icon" aria-label="Tutup peta bayangan" onClick={onClose}><X size={14} /></button></header>
      {data?.missing.length ? <><p>Tinggi belum diisi: {data.missing.slice(0, 4).join(", ")}{data.missing.length > 4 ? ` dan ${data.missing.length - 4} lagi` : ""}.</p><button type="button" className="s2-btn" onClick={onHeights}>Isi tinggi</button></>
        : data?.pending ? <p role="status">Menghitung bayangan.</p> : !s ? <p>Taruh modul dan isi lokasi dulu.</p> : <>
          <ul>{SHADE_CLASSES.map((c, i) => <li key={c.label}><i style={{ background: c.color }} /><span>{c.label}<small>{num(s.counts[i])} modul</small></span></li>)}</ul>
          <p>Sinar langsung yang hilang setahun karena penghalang, parapet dan baris di depannya. Langit cerah.</p>
        </>}
    </div>
  );
}
