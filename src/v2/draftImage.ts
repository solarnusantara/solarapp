// A draft (photo, scan, screenshot or PDF page) made ready to draw on.
import { dwgToDxf } from "./dwg";
import { parseDxf, stemOf } from "./dxf";
import { dxfFrom } from "./dxfText";
import { fromDxf, fromPdf, originMm, type Geom } from "./underlay/geom";

const LONG_SIDE_PX = 3200, MAX_BYTES = 3.8 * 1024 * 1024;

export interface DraftPicture {
  blob: Blob; w: number; h: number; pages: number; page: number;
  /** True width and height in millimetres, when the file states its units. */
  mm?: { w: number; h: number };
  /** Corners of its lines, as a share of width and height, to draw onto exactly. */
  corners?: Array<[number, number]>;
  /** What the user should know about the file. */
  note?: string;
  /** Its lines and texts, when the file has them as lines and not as a picture. */
  geom?: Geom;
  org?: [number, number, number];
  /** Files it refers to that are still to be given. */
  absent?: string[];
}

/** Longer than an A0 sheet. A drawing below it is the sheet itself, and its own size says nothing about the roof. */
const PAPER_MM = 1500;
export const trueSize = (w: number, h: number, mmPerUnit: number | null): { mm?: { w: number; h: number }; paper: boolean } => {
  if (!mmPerUnit) return { paper: false };
  const mm = { w: w * mmPerUnit, h: h * mmPerUnit }, paper = Math.max(mm.w, mm.h) < PAPER_MM;
  return paper ? { paper } : { mm, paper };
};

const MAX_CORNERS = 1500;
/** Ends and corners of the lines, longest lines first; points along a curve are not corners. */
export function lineCorners(paths: Array<{ pts: Array<[number, number]> }>, at: (x: number, y: number) => [number, number]): Array<[number, number]> {
  const found: Array<{ p: [number, number]; long: number }> = [];
  for (const { pts } of paths) pts.forEach((p, i) => {
    const a = pts[i - 1], b = pts[i + 1], u = a && [p[0] - a[0], p[1] - a[1]], v = b && [b[0] - p[0], b[1] - p[1]], lu = u ? Math.hypot(u[0], u[1]) : 0, lv = v ? Math.hypot(v[0], v[1]) : 0;
    if (u && v && lu && lv && (u[0] * v[0] + u[1] * v[1]) / (lu * lv) > 0.94) return; // turns less than 20 degrees
    found.push({ p, long: Math.max(lu, lv) });
  });
  const seen = new Set<string>(), out: Array<[number, number]> = [];
  for (const { p } of found.sort((a, b) => b.long - a.long)) {
    const [x, y] = at(p[0], p[1]).map((n) => Number(n.toFixed(6))), key = `${x},${y}`;
    if (!seen.has(key)) { seen.add(key); out.push([x, y]); }
    if (out.length === MAX_CORNERS) break;
  }
  return out;
}

/** DXF line work as black lines on white paper, with a small margin so no line falls on the edge. */
/** CAD object names the drafter knows by another word. */
const KIND: Record<string, string> = { WIPEOUT: "penutup (wipeout)", POINT: "titik", ATTDEF: "isian simbol (ATTDEF)" };
function paintDxf(text: string, refs?: Map<string, string>): { absent?: string[]; geom: Geom; org?: [number, number, number]; c: HTMLCanvasElement; pages: number; mm?: { w: number; h: number }; corners: Array<[number, number]>; note?: string } {
  const d = parseDxf(text, refs), c = document.createElement("canvas"), g = c.getContext("2d")!;
  const pad = Math.max(d.box.w, d.box.h) * 0.01, w = d.box.w + 2 * pad, h = d.box.h + 2 * pad, k = LONG_SIDE_PX / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#000"; g.lineWidth = 2; g.lineJoin = "round";
  g.beginPath();
  // y points up in CAD and down on the canvas.
  for (const p of d.paths) p.pts.forEach(([x, y], i) => { const px = (x - d.box.x + pad) * k, py = (d.box.y + d.box.h + pad - y) * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); });
  g.stroke();
  g.fillStyle = "#000";
  for (const t of d.texts) {
    // Below three pixels it is only a smudge.
    const px = (t.h * k) / 0.7;
    if (px < 3) continue;
    g.save(); g.translate((t.x - d.box.x + pad) * k, (d.box.y + d.box.h + pad - t.y) * k); g.rotate(-t.rot * Math.PI / 180);
    g.font = `${px}px "DM Sans",Arial,sans-serif`; g.textAlign = t.ax === 0.5 ? "center" : t.ax ? "right" : "left"; g.fillText(t.t, 0, t.ay * t.h * k); g.restore();
  }
  const size = trueSize(w, h, d.mmPerUnit), left = Object.entries(d.skipped).map(([t, n]) => `${n} ${KIND[t] ?? t}`).join(", ");
  return {
    c, pages: 1, absent: d.absent.length ? d.absent : undefined, geom: fromDxf(d), org: size.mm ? originMm(d) : undefined, mm: size.mm, corners: lineCorners(d.paths, (x, y) => [(x - d.box.x + pad) / w, (d.box.y + d.box.h + pad - y) / h]),
    note: [size.paper && "Gambar ini seukuran kertas, jadi skalanya belum diketahui. Klik dua titik yang jaraknya diketahui.", left && `Sebagian objek tidak ditampilkan: ${left}.`, d.absent.length && `Merujuk berkas lain yang belum ikut: ${d.absent.slice(0, 5).join(", ")}${d.absent.length > 5 ? ` dan ${d.absent.length - 5} lagi` : ""}. Tekan "Pilih berkasnya" di daftar gambar acuan.`].filter(Boolean).join(" ") || undefined,
  };
}

/** The DXF text of a drawing file; DWG is translated by the server first. */
export const drawingText = async (file: File): Promise<string> => (/\.dwg$/i.test(file.name) ? dwgToDxf(file) : dxfFrom(await file.arrayBuffer()));

/** pdf.js with one document open. It is loaded only when somebody opens a PDF. */
export async function openPdf(file: Blob) {
  const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  return { pdf, task, doc: await task.promise };
}

async function paint(file: File, page: number): Promise<{ c: HTMLCanvasElement; pages: number; geom?: Geom }> {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  const size = (w: number, h: number) => { c.width = Math.round(w); c.height = Math.round(h); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); };
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const { pdf, task, doc } = await openPdf(file);
    try {
      const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages)), base = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({ scale: LONG_SIDE_PX / Math.max(base.width, base.height) });
      size(viewport.width, viewport.height);
      await p.render({ canvasContext: g, viewport }).promise;
      // A scanned page has neither; then there is nothing to snap to and nothing to say.
      const geom = await Promise.all([p.getOperatorList(), p.getTextContent()]).then(([list, words]) => fromPdf({
        ops: pdf.OPS, fnArray: list.fnArray, argsArray: list.argsArray, view: base, text: words.items.flatMap((i) => ("str" in i ? [i] : [])),
      })).catch(() => undefined);
      return { c, pages: doc.numPages, geom: geom && (geom.paths.length || geom.texts.length) ? geom : undefined };
    } finally { void task.destroy(); }
  }
  const img = await createImageBitmap(file), k = Math.min(1, LONG_SIDE_PX / Math.max(img.width, img.height));
  size(img.width * k, img.height * k);
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return { c, pages: 1 };
}

/** Whether a picture is a line drawing on white paper. `rgba` is a small copy of it. */
export function isLineDrawing(rgba: Uint8ClampedArray): boolean {
  let paper = 0;
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] > 225 && rgba[i + 1] > 225 && rgba[i + 2] > 225) paper++;
  return n > 0 && paper / n > 0.6;
}

/** Lets the screen show what comes next before a long stretch of work holds it. */
const breathe = () => new Promise<void>((ok) => setTimeout(ok, 30));

/** `refs` are the files a drawing refers to, matched to its references by name. */
export async function readDraft(file: File, page = 1, stage: (text: string) => void = () => undefined, refs: File[] = []): Promise<DraftPicture> {
  if (/\.dwg$/i.test(file.name)) stage("Mengubah DWG di server");
  const text = /\.(dwg|dxf)$/i.test(file.name) ? await drawingText(file) : null;
  stage(text === null ? "Membaca berkas" : "Membaca garis");
  await breathe();
  let r: Awaited<ReturnType<typeof paint>>;
  const given = new Map<string, string>();
  for (const f of refs) given.set(stemOf(f.name), await drawingText(f));
  const dxf = text === null ? null : paintDxf(text, given);
  try { r = dxf ?? await paint(file, page); } catch (e) {
    throw new Error((e as Error)?.name === "PasswordException" ? "PDF ini memakai kata sandi. Simpan ulang tanpa kata sandi." : `${file.name} tidak bisa dibuka. Pakai PDF, JPG, atau PNG.`);
  }
  const { c, pages } = r, g = c.getContext("2d")!, s = document.createElement("canvas");
  s.width = s.height = 128;
  const sg = s.getContext("2d")!;
  sg.drawImage(c, 0, 0, 128, 128);
  if (isLineDrawing(sg.getImageData(0, 0, 128, 128).data)) {
    // White paper glares on the dark canvas and hides the light outlines: turn it into light lines on black, as in CAD.
    g.globalCompositeOperation = "difference"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    // The same black as the canvas, so the sheet has no visible edge.
    g.globalCompositeOperation = "lighten"; g.fillStyle = "#101713"; g.fillRect(0, 0, c.width, c.height);
  }
  for (const q of [0.9, 0.75, 0.55]) {
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
    if (blob && blob.size <= MAX_BYTES) return { blob, w: c.width, h: c.height, pages, page: Math.min(Math.max(1, page), pages), mm: dxf?.mm, corners: dxf?.corners, note: dxf?.note, geom: r.geom, org: dxf?.org, absent: dxf?.absent };
  }
  throw new Error("Gambarnya terlalu besar. Perkecil atau potong dulu.");
}
