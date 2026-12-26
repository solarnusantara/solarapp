// The drawing commands as the small pictures drafters know from CAD. Solid is what is made, dashed what was there.
import type { Cmd } from "./tools";

const PATHS: Record<Cmd, [solid: string, dashed?: string]> = {
  line: ["M3 13 13 3"], pline: ["M2 13 6 5l4 5 4-7"], rect: ["M2.5 4h11v8h-11z"], circle: ["M13.5 8a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z"],
  arc: ["M2.5 12.5a9 9 0 0 1 11-9"], text: ["M3 4V3h10v1M8 3v10M6 13h4"], leader: ["M3 13 8 5h6M3 13l.6-3.2M3 13l2.8-1.8"],
  dim: ["M2 8h12M2 4v8M14 4v8M4.5 6 2 8l2.5 2M11.5 6 14 8l-2.5 2"], hatch: ["M2.5 2.5h11v11h-11zM2.5 7l4.5-4.5M2.5 12 12 2.5M5.5 13.5l8-8M10 13.5l3.5-3.5"],
  insert: ["M9 9h4.5v4.5H9zM2.5 2.5 8 8M8 4.5V8H4.5"], move: ["M8 2v12M2 8h12M6.5 3.5 8 2l1.5 1.5M6.5 12.5 8 14l1.5-1.5M3.5 6.5 2 8l1.5 1.5M12.5 6.5 14 8l-1.5 1.5"],
  copy: ["M6 6h7.5v7.5H6z", "M10 6V2.5H2.5V10H6"], rotate: ["M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3"], mirror: ["M6 4v8L2 12zM10 4v8l4 0z", "M8 2v12"],
  array: ["M2.5 2.5h3v3h-3zM10.5 2.5h3v3h-3zM2.5 10.5h3v3h-3zM10.5 10.5h3v3h-3z"], offset: ["M6 13.5V6h7.5", "M2.5 13.5v-11h11"],
  trim: ["M2 8h5M10 2v12", "M10 8h4"], extend: ["M2 8h6M13 2v12", "M8 8h5"], fillet: ["M3 13.5V8a5 5 0 0 1 5-5h5.5"], join: ["M2 8h12M8 6v4"],
  stretch: ["M9 4h5v8H9M7 8h5M10.5 6.5 12 8l-1.5 1.5", "M9 4H2.5v8H9"], match: ["M9 3h4v3H9zM11 6v2H7v5M6 13h2"], explode: ["M6 6 2.5 2.5M10 6l3.5-3.5M6 10l-3.5 3.5M10 10l3.5 3.5M7 7h2v2H7z"],
  block: ["M8 2l5.5 3v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6"], area: ["M2.5 12.5 5 3.5l8 2-1.5 7z"], erase: ["M6 13h8M3 9.5l6-6 4 4L7.5 13H5.5z"], zoom: ["M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM10.3 10.3l3.7 3.7"],
  scale: ["M2.5 8.5h5v5h-5zM8 8l5.5-5.5M9.5 2.5h4v4", "M2.5 2.5h11v11"], align: ["M3 13h4M9 3h4M4 11l7-6M11 5H8.5M11 5v2.5"], break: ["M2 8h4M10 8h4M6 5.5v5M10 5.5v5"],
  chamfer: ["M3 13.5V7l4-4h6.5"], lengthen: ["M2 8h7M2 5v6M10.5 5.5 13 8l-2.5 2.5", "M9 8h4"], wipeout: ["M3 3.5h10l-2 9H5z", "M2 8h12"],
  table: ["M2.5 3h11v10h-11zM2.5 6.5h11M2.5 10h11M6.5 3v10"], schedule: ["M2.5 3h11v10h-11zM2.5 6.5h11M7 9.5h4M4.5 9.5h.5"],
  lasso: ["M8 3c3.3 0 5.5 1.6 5.5 3.8S11.3 11 8 11 2.500 9 2.5 6.8 4.7 3 8 3zM5 10.500c-1 1.5 1 2 0 3"], fence: ["M2 12 6 5l4 5 4-7", "M2 8h12"],
};
export const CadIcon = ({ cmd }: { cmd: Cmd }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[cmd][0]} />{PATHS[cmd][1] && <path d={PATHS[cmd][1]} strokeDasharray="1.6 1.8" opacity=".6" />}
  </svg>
);
