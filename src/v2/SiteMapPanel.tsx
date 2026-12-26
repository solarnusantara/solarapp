import { useState } from "react";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";
import { MAX_OSM, OSM_RADIUS_M, OSM_URL, SITE_LAYERS, mapFrame, osmObjects, osmQuery, withSite } from "./siteMap";

/** Streets, neighbouring buildings and the way in for the site sheet: fetched when asked, or drawn by hand. */
export function SiteMapPanel({ data, draw }: { data: StudioData; draw: () => void }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const coords = data.design.coords, fetched = Object.values((data.layout as any)?.drawObjects ?? {}).filter((o: any) => o?.src === "osm").length;
  const save = async (fn: (doc: any) => any) => !!(await data.session?.patch(fn));
  const fail = (text: string) => setNote({ text, bad: true });
  const get = async () => {
    if (!coords) return;
    setBusy(true); setNote(null);
    try {
      const frame = mapFrame(data.layout, coords);
      const r = await fetch(OSM_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(osmQuery(frame.at))}`, referrerPolicy: "no-referrer", signal: AbortSignal.timeout(30000) });
      if (!r.ok) return fail(r.status === 429 || r.status === 504 ? "Server OpenStreetMap sedang sibuk. Coba lagi sebentar lagi." : "OpenStreetMap menolak permintaan. Gambar sendiri di Layout.");
      const made = osmObjects(await r.json(), frame);
      if (!made.length) return fail(`OpenStreetMap belum punya jalan atau gedung dalam ${OSM_RADIUS_M} m. Gambar sendiri di Layout.`);
      if (!(await save((doc) => withSite(doc, made)))) return fail("Belum tersimpan. Coba lagi.");
      setNote({ text: `${made.length} objek masuk ke GN-003.${made.length === MAX_OSM ? " Sisanya tidak diambil." : ""}${frame.sure ? "" : " Atap tidak digambar di atas peta, jadi letaknya perkiraan. Geser di Layout."}` });
    } catch { fail("OpenStreetMap tidak bisa dihubungi. Periksa internet, atau gambar sendiri di Layout."); } finally { setBusy(false); }
  };
  if (!data.session) return null;
  return (
    <Section title="Jalan, gedung, akses">
      <button type="button" className="s2-btn is-wide is-primary" disabled={busy || !coords} onClick={() => void get()}>{busy ? "Mengambil..." : fetched ? "Ambil ulang dari OpenStreetMap" : "Ambil dari OpenStreetMap"}</button>
      <p className="s2-note">{coords ? `Yang dikirim hanya koordinat lokasi, radius ${OSM_RADIUS_M} m.` : "Isi lokasi proyek dulu."}</p>
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role={note.bad ? "alert" : "status"}>{note.text}</p>}
      <button type="button" className="s2-btn is-wide" onClick={() => void save((doc) => withSite(doc)).then((ok) => (ok ? draw() : fail("Belum tersimpan. Coba lagi.")))}>Gambar sendiri di Layout</button>
      <p className="s2-note">Pakai lapis {Object.values(SITE_LAYERS).map((l) => l.name).join(", ")}. Garis dari underlay di lapis bernama itu juga ikut.</p>
      {fetched > 0 && <button type="button" className="s2-link" onClick={() => void save((doc) => withSite(doc, [])).then((ok) => setNote(ok ? null : { text: "Belum tersimpan. Coba lagi.", bad: true }))}>Hapus {fetched} objek OpenStreetMap</button>}
    </Section>
  );
}
