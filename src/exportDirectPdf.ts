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

    const captureW = 820;
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: isCover ? "#0f1712" : "#ffffff",
      logging: false,
      width: captureW,
      windowWidth: captureW,
      scrollX: 0,
      scrollY: 0,
      x: 0,
      y: 0,
      onclone: (clonedDoc, clonedEl) => {
        // Isolate the cloned A4 sheet directly on clonedDoc.body so no modal
        // flex centering, scroll offset, or dark backdrop can ever crop or shift it.
        const html = clonedDoc.documentElement;
        html.style.margin = "0";
        html.style.padding = "0";
        html.style.width = `${captureW}px`;
        html.style.overflow = "visible";

        const body = clonedDoc.body;
        body.className = "";
        body.style.margin = "0";
        body.style.padding = "0";
        body.style.width = `${captureW}px`;
        body.style.height = "auto";
        body.style.overflow = "visible";
        body.style.background = isCover ? "#0f1712" : "#ffffff";

        clonedEl.style.position = "static";
        clonedEl.style.left = "0";
        clonedEl.style.top = "0";
        clonedEl.style.margin = "0";
        clonedEl.style.width = `${captureW}px`;
        clonedEl.style.maxWidth = `${captureW}px`;
        clonedEl.style.minWidth = `${captureW}px`;
        clonedEl.style.boxSizing = "border-box";
        clonedEl.style.boxShadow = "none";
        clonedEl.style.borderRadius = "0";
        clonedEl.style.transform = "none";
        clonedEl.style.overflow = "hidden";

        clonedEl.querySelectorAll<HTMLElement>("div").forEach((d) => {
          if (d.style.display === "grid") {
            d.style.minWidth = "0";
            Array.from(d.children).forEach((ch) => {
              if (ch instanceof HTMLElement) ch.style.minWidth = "0";
            });
          }
        });

        body.replaceChildren(clonedEl);
      },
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
