import { whileSaving } from "../collab/busy";

// Survey photos and weather files, stored on the server per project. An id never changes content, so a file
// is sent first and only then mentioned in the shared layout document.
const url = (project: string, id: string) => `/api/design/projects/${encodeURIComponent(project)}/files/${encodeURIComponent(id)}`;
export const fileUrl = url;

const WHY: Record<string, string> = {
  forbidden: "Tidak punya izin menyimpan berkas di proyek ini.", too_many_files: "Proyek ini sudah menyimpan jumlah berkas maksimum. Hapus foto yang tidak dipakai.",
  invalid_size: "Berkas terlalu besar.", invalid_content: "Isi berkas tidak dikenali.",
};
async function send(method: "PUT" | "DELETE", project: string, id: string, body?: Blob): Promise<void> {
  const r = await fetch(url(project, id), { method, credentials: "same-origin", body }).catch(() => null);
  const b = await r?.json().catch(() => null);
  // An expired sign-in answers with the login page and a 200, so only the server's own "ok" counts.
  if (b?.ok !== true) throw new Error(WHY[b?.code] ?? (r?.redirected ? "Sesi berakhir. Masuk lagi, lalu coba lagi." : "Server tidak menjawab. Coba lagi beberapa saat."));
}
export const putFile = (project: string, id: string, body: Blob) => whileSaving(() => send("PUT", project, id, body));
export const deleteFile = (project: string, id: string) => send("DELETE", project, id);
