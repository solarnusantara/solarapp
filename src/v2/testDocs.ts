// Test reports to the project's document register (MDL) in the ERP.
export interface MdlProject { key: string; name: string; code: string }
export interface TestDoc { id: string; title: string; number: string; status: string; rev: number; feedback: string | null }
const WHY: Record<string, string> = {
  forbidden: "Akun ini tidak punya izin mengirim dokumen ke ERP.", approved: "Dokumen ini sudah disetujui di ERP, jadi tidak diganti.", not_applicable: "Dokumen ini ditandai tidak dipakai di ERP.",
  rev_limit: "Dokumen ini sudah 5 revisi, batas di ERP.", not_found: "Dokumen tidak ditemukan di ERP.", invalid_size: "PDF terlalu besar.",
};
const OFF = "ERP tidak menjawab. Coba lagi beberapa saat.";
async function answer(r: Response | null): Promise<any> {
  const b = await r?.json().catch(() => null);
  if (b?.ok !== true) throw new Error(WHY[b?.code] ?? (r?.redirected ? "Sesi berakhir. Masuk lagi, lalu coba lagi." : OFF));
  return b;
}
const base = (project: string) => `/api/design/projects/${encodeURIComponent(project)}/test-docs`;
export const fetchTestDocs = async (project: string, key: string): Promise<{ projects: MdlProject[]; docs: TestDoc[] }> => answer(await fetch(`${base(project)}?key=${encodeURIComponent(key)}`, { credentials: "same-origin" }).catch(() => null));

/** Makes the PDF on the server and stores it as the next revision. Returns that revision. */
export async function sendTestDoc(project: string, doc: string, html: string, name: string): Promise<number> {
  const r = await fetch("/api/design/report/pdf", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ html, filename: `${name}.pdf` }) }).catch(() => null);
  const pdf = r?.ok ? await r.blob().catch(() => null) : null;
  // The ERP passes the file on without its type, so the file itself has to say that it is a PDF.
  if (!pdf || (await pdf.slice(0, 5).text()) !== "%PDF-") throw new Error("PDF tidak berhasil dibuat. Belum ada yang dikirim.");
  const sent = await fetch(`${base(project)}/${encodeURIComponent(doc)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/pdf" }, body: pdf }).catch(() => null);
  return (await answer(sent)).rev;
}
export const DOC_STATUS: Record<string, string> = { PENDING: "belum ada", SUBMITTED: "menunggu review", A: "disetujui", B: "disetujui dengan catatan", C: "perlu revisi", D: "ditolak", NA: "tidak dipakai" };
