// A draft (photo, scan, screenshot or PDF page) made ready to draw on.
import { dwgToDxf } from "./dwg";
import { parseDxf } from "./dxf";

const LONG_SIDE_PX = 3200, MAX_BYTES = 3.8 * 1024 * 1024;

export interface DraftPicture {
  blob: Blob; w: number; h: number; pages: number; page: number;
  /** True width and height in millimetres, when the file states its units. */
  mm?: { w: number; h: number };
  /** What the user should know about the file. */
  note?: string;
}

/** Longer than an A0 sheet. A drawing below it is the sheet itself, and its own size says nothing about the roof. */
const PAPER_MM = 1500;
export const trueSize = (w: number, h: number, mmPerUnit: number | null): { mm?: { w: number; h: number }; paper: boolean } => {
  if (!mmPerUnit) return { paper: false };
  const mm = { w: w * mmPerUnit, h: h * mmPerUnit }, paper = Math.max(mm.w, mm.h) < PAPER_MM;
  return paper ? { paper } : { mm, paper };
};

/** DXF line work as black lines on white paper, with a small margin so no line falls on the edge. */
function paintDxf(text: string): { c: HTMLCanvasElement; pages: number; mm?: { w: number; h: number }; note?: string } {
  const d = parseDxf(text), c = document.createElement("canvas"), g = c.getContext("2d")!;
  const pad = Math.max(d.box.w, d.box.h) * 0.01, w = d.box.w + 2 * pad, h = d.box.h + 2 * pad, k = LONG_SIDE_PX / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#000"; g.lineWidth = 2; g.lineJoin = "round";
  g.beginPath();
  // y points up in CAD and down on the canvas.
  for (const p of d.paths) p.pts.forEach(([x, y], i) => { const px = (x - d.box.x + pad) * k, py = (d.box.y + d.box.h + pad - y) * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); });
  g.stroke();
  const size = trueSize(w, h, d.mmPerUnit), left = Object.entries(d.skipped).map(([t, n]) => `${n} ${t}`).join(", ");
  return {
    c, pages: 1, mm: size.mm,
    note: [size.paper && "Gambar ini seukuran kertas, jadi skalanya belum diketahui. Klik dua titik yang jaraknya diketahui.", left && `Sebagian objek DXF tidak ditampilkan: ${left}.`].filter(Boolean).join(" ") || undefined,
  };
}

async function paint(file: File, page: number): Promise<{ c: HTMLCanvasElement; pages: number }> {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  const size = (w: number, h: number) => { c.width = Math.round(w); c.height = Math.round(h); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); };
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    // Loaded only when somebody opens a PDF.
    const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdf.getDocument({ data: await file.arrayBuffer() }), doc = await task.promise;
    try {
      const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages)), base = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({ scale: LONG_SIDE_PX / Math.max(base.width, base.height) });
      size(viewport.width, viewport.height);
      await p.render({ canvasContext: g, viewport }).promise;
      return { c, pages: doc.numPages };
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

export async function readDraft(file: File, page = 1): Promise<DraftPicture> {
  const text = /\.dwg$/i.test(file.name) ? await dwgToDxf(file) : /\.dxf$/i.test(file.name) ? await file.text() : null;
  let r: Awaited<ReturnType<typeof paint>>;
  const dxf = text === null ? null : paintDxf(text);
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
    if (blob && blob.size <= MAX_BYTES) return { blob, w: c.width, h: c.height, pages, page: Math.min(Math.max(1, page), pages), mm: dxf?.mm, note: dxf?.note };
  }
  throw new Error("Gambarnya terlalu besar. Perkecil atau potong dulu.");
}
