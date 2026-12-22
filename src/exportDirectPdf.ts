/**
 * Exports every .a4-page-sheet inside the report preview into a TRUE vector A4 PDF
 * rendered by server-side headless Chromium (POST /api/design/report/pdf).
 *
 * Why this guarantees Preview === Download:
 * - Same Chromium layout engine, same fonts, same CSS rules inside .solar-studio-app.
 * - Live <canvas> elements (satellite map / charts) are serialized to lossless PNG data URLs.
 * - Output is a sharp, selectable, searchable vector PDF with zero html2canvas bugs.
 */

function collectStylesheetLinks(): string {
  const hrefs = new Set<string>();
  document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach((link) => {
    if (link.href) hrefs.add(link.href);
  });
  // Ensure Inter is always available in Chromium PDF so Windows preview & Linux PDF match 1:1
  hrefs.add("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap");
  return Array.from(hrefs)
    .map((href) => `  <link rel="stylesheet" href="${href.replace(/"/g, "&quot;")}" />`)
    .join("\n");
}

function collectInlineStyles(): string {
  const parts: string[] = [];
  document.querySelectorAll("style").forEach((styleEl) => {
    if (styleEl.textContent) parts.push(styleEl.textContent);
  });
  return parts.join("\n");
}

function serializeSheetHtml(sheetEl: HTMLElement): string {
  const clone = sheetEl.cloneNode(true) as HTMLElement;

  // Convert live <canvas> elements (e.g. GeoMapCanvasImage, 3D snapshots) into crisp PNG <img>
  const srcCanvases = Array.from(sheetEl.querySelectorAll("canvas"));
  const dstCanvases = Array.from(clone.querySelectorAll("canvas"));
  srcCanvases.forEach((srcCanvas, idx) => {
    const dstCanvas = dstCanvases[idx];
    if (!dstCanvas) return;
    try {
      const dataUrl = srcCanvas.toDataURL("image/png");
      const img = document.createElement("img");
      img.src = dataUrl;
      img.alt = srcCanvas.getAttribute("aria-label") || "Rendered visual";
      img.style.cssText = dstCanvas.style.cssText;
      if (!img.style.width && srcCanvas.clientWidth) {
        img.style.width = `${srcCanvas.clientWidth}px`;
      }
      if (!img.style.height && srcCanvas.clientHeight) {
        img.style.height = `${srcCanvas.clientHeight}px`;
      }
      img.style.display = img.style.display || "block";
      img.className = dstCanvas.className;
      dstCanvas.replaceWith(img);
    } catch {
      // Ignore tainted canvas; leave original element in place
    }
  });

  // Ensure relative <img> src values resolve cleanly against origin
  clone.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    const raw = img.getAttribute("src") || "";
    if (raw && !raw.startsWith("data:") && !raw.startsWith("http://") && !raw.startsWith("https://")) {
      try {
        img.setAttribute("src", new URL(raw, window.location.origin).href);
      } catch {
        // leave as-is
      }
    }
  });

  // Strip any preview-only inline transforms/margins on the root sheet
  clone.style.margin = "0";
  clone.style.boxShadow = "none";
  clone.style.borderRadius = "0";
  clone.style.transform = "none";

  return clone.outerHTML;
}

function buildPrintableHtml(sheetNodes: HTMLElement[], title: string): string {
  const stylesheetLinks = collectStylesheetLinks();
  const inlineStyles = collectInlineStyles();
  const sheetsHtml = sheetNodes.map(serializeSheetHtml).join("\n");
  const origin = window.location.origin;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <base href="${origin}/" />
  <title>${title.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</title>
${stylesheetLinks}
  <style>
${inlineStyles}

/* Exact A4 sheet isolation matching the 820px preview geometry */
@page {
  size: A4 portrait;
  margin: 0;
}

html, body {
  margin: 0 !important;
  padding: 0 !important;
  width: 820px !important;
  background: #ffffff !important;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.solar-studio-app.pdf-export-root {
  margin: 0 !important;
  padding: 0 !important;
  width: 820px !important;
  background: #ffffff !important;
  display: block !important;
  height: auto !important;
  overflow: visible !important;
}

.solar-studio-app.pdf-export-root .a4-page-sheet {
  width: 820px !important;
  max-width: 820px !important;
  min-width: 820px !important;
  min-height: 1159px !important;
  margin: 0 !important;
  box-shadow: none !important;
  border-radius: 0 !important;
  box-sizing: border-box !important;
  page-break-after: always !important;
  break-after: page !important;
  overflow: hidden !important;
  position: relative !important;
}

.solar-studio-app.pdf-export-root .a4-page-sheet:last-child {
  page-break-after: auto !important;
  break-after: auto !important;
}

.solar-studio-app.pdf-export-root .a4-page-sheet.a4-cover-sheet {
  height: 1159px !important;
  max-height: 1159px !important;
  padding: 0 !important;
  background: #0f1712 !important;
}
  </style>
</head>
<body class="${document.body.className}">
  <div class="solar-studio-app pdf-export-root">
${sheetsHtml}
  </div>
</body>
</html>`;
}

export async function exportReportSheetsToPdf(
  sheetSelector: string,
  filename: string,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(sheetSelector));
  if (nodes.length === 0) {
    throw new Error("Tidak ada halaman laporan A4 yang ditemukan untuk diekspor.");
  }

  const safeName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  onProgress?.(1, nodes.length);

  const html = buildPrintableHtml(nodes, safeName.replace(/\.pdf$/i, ""));

  const res = await fetch("/api/design/report/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ html, filename: safeName }),
  });

  if (!res.ok) {
    let msg = `Server PDF mengembalikan status ${res.status}.`;
    try {
      const err = await res.json();
      if (err?.error) msg = String(err.error);
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  onProgress?.(nodes.length, nodes.length);
}
