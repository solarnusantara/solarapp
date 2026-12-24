import qrcode from "qrcode-generator";

/** A QR code as SVG, with the white edge scanners need. */
export function qrSvg(text: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), edge = 3, size = n + 2 * edge;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) { let w = 1; while (c + w < n && q.isDark(r, c + w)) w++; d += `M${c + edge} ${r + edge}h${w}v1h-${w}z`; c += w; }
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${d}"/></svg>`;
}
