// A PDF somebody sent, laid over our own sheet (or over a second PDF), with the differences coloured.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Download, X } from "lucide-react";
import { download } from "./download";
import { openPdf } from "./draftImage";
import { diffInk } from "./pdfDiff";

export interface Side { name: string; data: () => Promise<Blob> }
const WIDTH = 2200;

async function pdfPage(blob: Blob, page: number): Promise<{ c: HTMLCanvasElement; pages: number }> {
  const { task, doc } = await openPdf(blob);
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages)), base = p.getViewport({ scale: 1 });
    const viewport = p.getViewport({ scale: WIDTH / base.width }), c = document.createElement("canvas");
    c.width = WIDTH; c.height = Math.round(viewport.height);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await p.render({ canvasContext: g, viewport }).promise;
    return { c, pages: doc.numPages };
  } finally { void task.destroy(); }
}

export default function ComparePdf({ a, b, onClose }: { a: Side; b: Side; onClose: () => void }) {
  const [pageA, setPageA] = useState(1), [pageB, setPageB] = useState(1);
  const [pages, setPages] = useState<[number, number]>([1, 1]);
  const [drawn, setDrawn] = useState<[HTMLCanvasElement, HTMLCanvasElement] | null>(null);
  const [shift, setShift] = useState({ x: 0, y: 0, k: 100 });
  const [found, setFound] = useState<boolean | null>(null), [wrong, setWrong] = useState(""), [big, setBig] = useState(false);
  const out = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    let off = false;
    setDrawn(null); setWrong("");
    void (async () => {
      try {
        const [x, y] = await Promise.all([a.data().then((d) => pdfPage(d, pageA)), b.data().then((d) => pdfPage(d, pageB))]);
        if (!off) { setPages([x.pages, y.pages]); setDrawn([x.c, y.c]); }
      } catch (e) {
        if (!off) setWrong((e as Error)?.name === "PasswordException" ? "PDF itu memakai kata sandi. Simpan ulang tanpa kata sandi." : "PDF tidak bisa dibuka. Pilih berkas PDF lain.");
      }
    })();
    return () => { off = true; };
  }, [a, b, pageA, pageB]);
  useEffect(() => {
    const c = out.current;
    if (!drawn || !c) return;
    const [x, y] = drawn, w = x.width, h = x.height, moved = document.createElement("canvas"), g = moved.getContext("2d")!;
    moved.width = w; moved.height = h; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
    g.drawImage(y, shift.x, shift.y, (y.width * shift.k) / 100, (y.height * shift.k) / 100);
    const d = diffInk(x.getContext("2d")!.getImageData(0, 0, w, h).data, g.getImageData(0, 0, w, h).data, w, h);
    c.width = w; c.height = h;
    c.getContext("2d")!.putImageData(new ImageData(d.out, w, h), 0, 0);
    setFound(d.onlyA + d.onlyB > 0);
  }, [drawn, shift]);
  const nudge = (x: number, y: number) => setShift((s) => ({ ...s, x: s.x + x, y: s.y + y }));
  const page = (label: string, of: number, value: number, set: (v: number) => void) => of > 1 && (
    <label className="s2-field">{label}, halaman<select className="s2-select" value={value} onChange={(e) => set(Number(e.target.value))}>{Array.from({ length: of }, (_, i) => <option key={i} value={i + 1}>{i + 1} dari {of}</option>)}</select></label>
  );
  // Above the app header, and still inside the element that carries the theme.
  return createPortal(
    <div ref={box} className="s2-compare" role="dialog" aria-modal="true" aria-label="Perbandingan PDF" tabIndex={-1} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="s2-compare-bar">
        <span className="s2-compare-key"><i style={{ background: "#d62828" }} />Hanya di {a.name}</span>
        <span className="s2-compare-key"><i style={{ background: "#175cd3" }} />Hanya di {b.name}</span>
        <span className="s2-compare-key"><i style={{ background: "#969696" }} />Sama</span>
        {page(a.name, pages[0], pageA, setPageA)}{page(b.name, pages[1], pageB, setPageB)}
        <div className="s2-compare-fit" role="group" aria-label={`Paskan ${b.name}`}>
          <span>Paskan</span>
          {([["Kiri", ArrowLeft, -4, 0], ["Kanan", ArrowRight, 4, 0], ["Atas", ArrowUp, 0, -4], ["Bawah", ArrowDown, 0, 4]] as const).map(([name, Icon, x, y]) => <button type="button" key={name} className="s2-btn" aria-label={`Geser ${name.toLowerCase()}`} title={`Geser ${name.toLowerCase()}`} onClick={() => nudge(x, y)}><Icon size={14} aria-hidden="true" /></button>)}
          <label>Ukuran <input className="s2-input" type="number" min={50} max={200} step={0.5} value={shift.k} onChange={(e) => { const k = Number(e.target.value); if (k >= 50 && k <= 200) setShift((s) => ({ ...s, k })); }} />%</label>
        </div>
        <button type="button" className="s2-btn" aria-pressed={big} onClick={() => setBig(!big)}>{big ? "Pas layar" : "Perbesar"}</button>
        <button type="button" className="s2-btn" disabled={!drawn} onClick={() => out.current?.toBlob((blob) => blob && download(`Perbandingan ${b.name.replace(/\.pdf$/i, "")}.png`, blob, "image/png"))}><Download size={14} aria-hidden="true" />Unduh PNG</button>
        <button type="button" className="s2-btn" onClick={onClose}><X size={14} aria-hidden="true" />Tutup</button>
      </div>
      {wrong ? <p className="s2-note is-error" role="alert">{wrong}</p> : !drawn ? <div className="s2-under-busy" role="status">Membandingkan<progress /></div> : found === false && <p className="s2-note" role="status">Tidak ada perbedaan di halaman ini.</p>}
      <div className="s2-compare-page"><canvas ref={out} className={big ? "is-big" : undefined} aria-label="Hasil perbandingan" /></div>
    </div>, document.querySelector(".sv2") ?? document.body);
}
