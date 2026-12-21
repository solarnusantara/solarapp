import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Directly exports every .a4-page-sheet inside the given container into a
 * multi-page A4 PDF (210 x 297 mm) with zero print dialog and zero white border
 * on full-bleed cover pages.
 */
export async function exportReportSheetsToPdf(
  sheetSelector: string,
  filename: string,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(sheetSelector));
  if (nodes.length === 0) {
    throw new Error("Tidak ada halaman laporan A4 yang ditemukan untuk diekspor.");
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;

  for (let i = 0; i < nodes.length; i++) {
    onProgress?.(i + 1, nodes.length);
    const el = nodes[i];
    const isCover = el.classList.contains("a4-cover-sheet");

    const rect = el.getBoundingClientRect();
    const captureW = Math.ceil(Math.max(el.offsetWidth, rect.width, 820));
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: isCover ? "#0f1712" : "#ffffff",
      logging: false,
      width: captureW,
      windowWidth: Math.max(captureW, document.documentElement.clientWidth || 1280),
      scrollX: 0,
      scrollY: 0,
    });

    const imgData = canvas.toDataURL("image/jpeg", 0.92);
    if (i > 0) pdf.addPage("a4", "portrait");

    if (isCover) {
      // Full-bleed edge-to-edge cover (fill dark background first, then fit)
      pdf.setFillColor(15, 23, 18);
      pdf.rect(0, 0, pageW, pageH, "F");
      const ratio = canvas.height / canvas.width;
      const drawW = pageW;
      const drawH = Math.min(pageH, drawW * ratio);
      pdf.addImage(imgData, "JPEG", 0, 0, drawW, drawH, undefined, "FAST");
    } else {
      const marginX = 6;
      const marginY = 6;
      const availW = pageW - marginX * 2;
      const availH = pageH - marginY * 2;
      const imgRatio = canvas.height / canvas.width;
      let drawW = availW;
      let drawH = drawW * imgRatio;
      if (drawH > availH) {
        drawH = availH;
        drawW = drawH / imgRatio;
      }
      const x = (pageW - drawW) / 2;
      pdf.addImage(imgData, "JPEG", x, marginY, drawW, drawH, undefined, "FAST");
    }
  }

  pdf.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
