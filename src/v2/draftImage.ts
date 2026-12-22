// A draft (photo, scan, screenshot or PDF page) made ready to draw on.
const LONG_SIDE_PX = 3200, MAX_BYTES = 3.8 * 1024 * 1024;

export interface DraftPicture { blob: Blob; w: number; h: number; pages: number; page: number }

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
  if (/\.(dwg|dxf)$/i.test(file.name)) throw new Error("DWG dan DXF belum bisa dibuka di sini. Simpan dulu sebagai PDF dari AutoCAD.");
  let r: Awaited<ReturnType<typeof paint>>;
  try { r = await paint(file, page); } catch (e) {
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
    if (blob && blob.size <= MAX_BYTES) return { blob, w: c.width, h: c.height, pages, page: Math.min(Math.max(1, page), pages) };
  }
  throw new Error("Gambarnya terlalu besar. Perkecil atau potong dulu.");
}
