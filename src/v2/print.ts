export const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Clean filesystem-safe PDF filename for Laporan, Proposal, As-built, etc. */
export function safePdfName(title: string): string {
  const clean = String(title || "Dokumen_Sonus_Studio")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/[()]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  const base = clean || "Dokumen_Sonus_Studio";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

/** Inline same-origin images as data URIs so headless Chromium renders auth-protected project photos cleanly. */
async function inlineImages(html: string): Promise<string> {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const imgs = [...tpl.content.querySelectorAll("img")];
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute("src") || "";
      if (!src || src.startsWith("data:") || src.startsWith("blob:")) return;
      try {
        const url = new URL(src, location.origin).href;
        const isSameOrigin = new URL(url).origin === location.origin;
        const res = await fetch(url, { credentials: isSameOrigin ? "include" : "omit" });
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((ok, fail) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result || ""));
          r.onerror = fail;
          r.readAsDataURL(blob);
        });
        if (dataUrl) img.setAttribute("src", dataUrl);
      } catch {
        // Leave original src if inlining fails
      }
    }),
  );
  return tpl.innerHTML;
}

/** Fallback to browser print dialog if server-side PDF download is unavailable. */
function browserPrint(title: string, css: string, body: string) {
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const w = f.contentWindow!, before = document.title;
  w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}</body></html>`);
  w.document.close();
  // The suggested file name comes from the page title, not from the frame's.
  document.title = title;
  const done = () => { document.title = before; f.remove(); };
  w.addEventListener("afterprint", done, { once: true });
  const pictures = [...w.document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })));
  void Promise.race([Promise.all([...pictures, w.document.fonts.ready]), new Promise((ok) => setTimeout(ok, 15000))]).then(() => setTimeout(() => { w.focus(); w.print(); }, 150));
}

/**
 * Generates and downloads a named vector PDF directly via /api/design/report/pdf
 * (works consistently in Firefox, Chrome, Edge, and Safari without empty print dialogs).
 * Falls back cleanly to the browser print dialog if the PDF service is unreachable.
 */
export function printDocument(title: string, css: string, body: string) {
  const filename = safePdfName(title);
  void (async () => {
    try {
      const inlinedBody = await inlineImages(body);
      const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><base href="${esc(location.origin)}/"><title>${esc(filename)}</title><style>${css}</style></head><body>${inlinedBody}</body></html>`;
      const res = await fetch("/api/design/report/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, filename }),
      });
      if (!res.ok) throw new Error(`PDF service HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      browserPrint(filename.replace(/\.pdf$/i, ""), css, body);
    }
  })();
}
