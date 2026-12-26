// What the roof screen draws over the modules: the switched-off ones hatched, and whatever a check points at.
import { memo } from "react";
import { outline, type TurnedBox } from "../../pv/turned";

interface Props {
  off: TurnedBox[];
  /** Modules over the shade limit, and things that break a rule. */
  shaded?: TurnedBox[]; flagged?: TurnedBox[];
  /** Ballast bases with their block count, and ladders. */
  bases?: Array<{ x: number; y: number; blocks: number | null }>; ladders?: Array<{ x: number; y: number; tag: string }>;
  scale: number; originX: number; originY: number;
}
export default memo(function RoofMarks({ off, shaded = [], flagged = [], bases = [], ladders = [], scale, originX, originY }: Props) {
  if (!off.length && !shaded.length && !flagged.length && !bases.length && !ladders.length) return null;
  // Block counts only once zoomed in far enough to read them.
  const readable = scale * 600 >= 14;
  // Millimetres of roof inside; strokes keep their width on screen.
  return (
    <g pointerEvents="none" transform={`translate(${originX} ${originY}) scale(${scale})`}>
      <defs><pattern id="rv-hatch" width={260} height={260} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1={0} y1={0} x2={0} y2={260} stroke="#c9d4cd" strokeWidth={60} /></pattern></defs>
      {off.length > 0 && <path d={off.map(outline).join("")} fill="url(#rv-hatch)" stroke="#c9d4cd" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke"><title>Modul dimatikan</title></path>}
      {shaded.length > 0 && <path d={shaded.map(outline).join("")} fill="#f5a52455" stroke="#f5a524" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}
      {flagged.length > 0 && <path d={flagged.map(outline).join("")} fill="#ef444433" stroke="#ff6b6b" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      {bases.map((b, i) => <g key={i}><rect x={b.x - 90} y={b.y - 90} width={180} height={180} fill="#c9d4cd" />{readable && <text x={b.x + 130} y={b.y + 110} fontSize={11 / scale} fill="#f2f5f3">{b.blocks ?? "?"}</text>}</g>)}
      {ladders.map((l) => <g key={l.tag} transform={`translate(${l.x} ${l.y}) scale(${1 / scale})`}><rect x={-9} y={-9} width={18} height={18} rx={3} fill="#f2b544" /><text y={3.5} fontSize={10} textAnchor="middle" fill="#0c100f">{l.tag}</text></g>)}
    </g>
  );
});
