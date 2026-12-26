// What the roof screen draws over the modules: the switched-off ones hatched, and whatever a check points at.
import { memo } from "react";
import { outline, type TurnedBox } from "../../pv/turned";

interface Props {
  off: TurnedBox[];
  /** Modules over the shade limit, and things that break a rule. */
  shaded?: TurnedBox[]; flagged?: TurnedBox[];
  scale: number; originX: number; originY: number;
}
export default memo(function RoofMarks({ off, shaded = [], flagged = [], scale, originX, originY }: Props) {
  if (!off.length && !shaded.length && !flagged.length) return null;
  // Millimetres of roof inside; strokes keep their width on screen.
  return (
    <g pointerEvents="none" transform={`translate(${originX} ${originY}) scale(${scale})`}>
      <defs><pattern id="rv-hatch" width={260} height={260} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1={0} y1={0} x2={0} y2={260} stroke="#c9d4cd" strokeWidth={60} /></pattern></defs>
      {off.length > 0 && <path d={off.map(outline).join("")} fill="url(#rv-hatch)" stroke="#c9d4cd" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke"><title>Modul dimatikan</title></path>}
      {shaded.length > 0 && <path d={shaded.map(outline).join("")} fill="#f5a52455" stroke="#f5a524" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}
      {flagged.length > 0 && <path d={flagged.map(outline).join("")} fill="#ef444433" stroke="#ff6b6b" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
    </g>
  );
});
