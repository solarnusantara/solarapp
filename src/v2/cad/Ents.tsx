import { Fragment, memo } from "react";
import { LAYERS, inkOf, paintOf, textW, type Ent } from "./pen";

const n = (v: number) => Math.round(v * 1000) / 1000;
const INK = inkOf("TEKS");

/** The shapes as SVG, inside an svg whose user unit is one millimetre of paper. Black, so it survives a photocopy, unless colour is asked for. */
export default memo(function Ents({ ents, colour }: { ents: Ent[]; colour?: boolean }) {
  // Neighbours with the same look become one path: a big roof has thousands of modules.
  const groups: Array<{ key: string; list: Ent[] }> = [];
  for (const e of ents) {
    const key = e.k === "text" ? "text" : e.k === "image" ? "image" : `${e.l}|${e.fill ?? ""}|${e.w ?? ""}|${e.aci ?? e.as?.aci ?? ""}`, last = groups.at(-1);
    if (last?.key === key) last.list.push(e); else groups.push({ key, list: [e] });
  }
  return <>{groups.map(({ key, list }, i) => {
    if (key === "text") return <Fragment key={i}>{list.map((e, j) => {
      if (e.k !== "text") return null;
      const w = textW(e.t, e.h) * 0.92, turn = e.rot ? `rotate(${e.rot} ${n(e.x)} ${n(e.y)})` : undefined;
      return <Fragment key={j}>
        {e.clear && <rect x={n(e.x - (e.a === "m" ? w / 2 : e.a === "e" ? w : 0) - 0.4)} y={n(e.y - e.h - 0.5)} width={n(w + 0.8)} height={n(e.h + 1)} transform={turn} fill="#fff" />}
        {/* Letter height is that of a capital, about 0,7 of the font size. */}
        <text x={n(e.x)} y={n(e.y)} transform={turn} style={{ fontSize: `${n(e.h / 0.7)}px`, fontWeight: e.b ? 700 : 400, fill: paintOf(e.l, colour, e.aci ?? e.as?.aci), textAnchor: e.a === "m" ? "middle" : e.a === "e" ? "end" : "start" }}>{e.t}</text>
      </Fragment>;
    })}</Fragment>;
    if (key === "image") return <Fragment key={i}>{list.map((e, j) => e.k === "image" && <image key={j} href={e.data} x={n(e.x)} y={n(e.y)} width={n(e.w)} height={n(e.h)} preserveAspectRatio="xMidYMid meet" />)}</Fragment>;
    const first = list[0];
    if (first.k === "area") return <Fragment key={i}>{list.map((e, j) => e.k === "area" && <path key={j} d={e.rings.map((r) => `M${r.map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}z`).join("")} fill={e.fill} fillRule="evenodd" />)}</Fragment>;
    const l = LAYERS[first.l], fill = first.k !== "text" && first.k !== "image" ? first.fill : undefined;
    const d = list.map((e) => (e.k === "circle" ? `M${n(e.x - e.r)} ${n(e.y)}a${n(e.r)} ${n(e.r)} 0 1 0 ${n(2 * e.r)} 0a${n(e.r)} ${n(e.r)} 0 1 0 ${n(-2 * e.r)} 0z` : e.k === "line" ? `M${e.pts.map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}${e.close ? "z" : ""}` : "")).join("");
    return <path key={i} d={d} style={{ fill: fill === "solid" ? INK : fill ?? "none", stroke: first.l === "PV_MODUL" && !colour ? "#555" : paintOf(first.l, colour, first.aci ?? first.as?.aci), strokeWidth: (first.k !== "image" && first.w) || l.pen, strokeDasharray: "dash" in l ? l.dash.join(" ") : undefined, strokeLinejoin: "round" }} />;
  })}</>;
});
