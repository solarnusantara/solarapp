export const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Prints a document of its own, so the app's screen and print styles cannot leak into it. `body` must already be escaped. */
export function printDocument(title: string, css: string, body: string) {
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
  // Pictures come from the server; printing before they arrive leaves empty boxes. A missing one must not block the rest.
  const pictures = [...w.document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })));
  void Promise.race([Promise.all([...pictures, w.document.fonts.ready]), new Promise((ok) => setTimeout(ok, 15000))]).then(() => setTimeout(() => { w.focus(); w.print(); }, 150));
}
