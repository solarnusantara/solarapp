// Everything a person may look for by name, and where it lives. One line per capability a user decides on.
import type { MapKind } from "./roof/mapState";
import { STEPS, TOP_NAV, stepOf, type ModuleId } from "./steps";

export interface Place {
  label: string; to: ModuleId;
  /** Other words people use, CAD and English names included. */ words?: string;
  /** Buttons that open the panel, by the text on them. */ press?: string[];
  /** Text of the heading, button or field to show. */ at?: string;
  /** A map of the roof to open. */ map?: MapKind;
}
const kit = ["Perlengkapan"], draw = ["Gambar"], under = ["Gambar acuan"];
const PLACES: Place[] = [
  { label: "Gambar garis, teks dan ukuran", to: "layout", press: draw, at: "Gambar", words: "cad draw line dimension leader hatch arsir penunjuk" },
  { label: "Tabel di gambar", to: "layout", press: draw, at: "Lainnya: tabel", words: "table daftar simbol" },
  { label: "Lapisan gambar", to: "layout", press: draw, at: "Lapisan", words: "layer warna jenis garis linetype lineweight" },
  { label: "Gaya teks dan ukuran", to: "layout", press: draw, at: "Gaya teks dan ukuran", words: "text style dimension dimstyle" },
  { label: "Menempel ke titik dan kisi", to: "layout", press: draw, at: "Menempel ke titik", words: "snap osnap grid ortho tracking" },
  { label: "Simbol dan blok", to: "layout", press: draw, at: "Simbol untuk disisipkan", words: "block library blok simbol refedit" },
  { label: "Pilih banyak objek", to: "layout", press: draw, at: "Pilih banyak", words: "laso lasso fence filter select similar" },
  { label: "Gambar acuan DXF, DWG atau PDF", to: "layout", press: under, at: "Gambar acuan", words: "xref underlay denah arsitek impor" },
  { label: "Masukkan DXF yang sudah diedit", to: "layout", press: under, at: "Ubahan dari CAD", words: "autocad kembali beda diff" },
  { label: "Citra peta", to: "layout", press: under, at: "Citra peta", words: "google maps satelit" },
  { label: "Varian layout", to: "layout", at: "Varian", words: "alternatif opsi variant bandingkan" },
  { label: "Jalur antar blok modul", to: "layout", at: "Jalur antar blok", words: "aisle walkway celah lorong perawatan jarak blok" },
  { label: "Jarak tepi per sisi", to: "layout", at: "Jarak tepi per sisi", words: "setback" },
  { label: "Tinggi bangunan dan parapet", to: "layout", at: "Tinggi bangunan dan parapet", words: "eave ridge gutter talang nok" },
  { label: "Peta kekuatan atap", to: "layout", map: "strength", words: "heatmap angin klem pemberat beban mati kapasitas uplift strength wind" },
  { label: "Peta risiko kebakaran", to: "layout", map: "fire", words: "heatmap api fire jalur pemadam damkar asuransi" },
  { label: "Peta bayangan", to: "layout", map: "sun", words: "heatmap warna merah kuning hijau solar access shading irradiance matahari" },
  { label: "Bayangan per modul", to: "layout", at: "Bayangan per modul", words: "shading teduh matikan modul" },
  { label: "Periksa jalur dan jarak tepi", to: "layout", press: kit, at: "Periksa jalur dan tepi", words: "pemadam kebakaran k3 fire access walkway" },
  { label: "Pemberat atap datar", to: "layout", press: kit, at: "Pemberat (atap datar)", words: "ballast blok beton membran" },
  { label: "Tangga akses", to: "layout", press: kit, at: "Tangga akses", words: "ladder" },
  { label: "Tali pengaman", to: "layout", press: kit, at: "Tali pengaman", words: "lifeline angkur anchor k3" },
  { label: "Pipa air dan keran", to: "layout", press: kit, at: "Pipa air", words: "cuci modul washing tangki pompa" },
  { label: "Tray kabel", to: "layout", press: kit, at: "Tray kabel", words: "cable ladder" },
  { label: "Pagar atau kanopi peralatan", to: "layout", press: kit, at: "Pagar atau kanopi", words: "fence shelter" },
  { label: "Skylight", to: "layout", press: kit, at: "Skylight", words: "atap transparan jaring" },
  { label: "Tabel bentang vendor", to: "mounting", at: "Tabel bentang vendor", words: "span table rel" },
  { label: "BOM vendor rel", to: "mounting", at: "Vendor rel", words: "k2 unirac racking geometri" },
  { label: "Profil dan fondasi", to: "mounting", at: "Profil dan fondasi", words: "footing baja member pondasi" },
  { label: "Data angin", to: "mounting", at: "Angin", words: "wind sni 1727 kecepatan" },
  { label: "Pilih inverter", to: "string", at: "Pilihan inverter", words: "tipe merek jumlah" },
  { label: "Jalur dalam string", to: "string", at: "Jalur dalam string", words: "leapfrog lompat berkelok snake stringing" },
  { label: "Nomor string", to: "string", at: "Nomor string", words: "label penomoran format" },
  { label: "Gabung string, combiner", to: "string", at: "Gabung string", words: "kombiner y connector" },
  { label: "Optimiser atau mikroinverter", to: "string", at: "Optimiser atau mikroinverter", words: "optimizer mlpe microinverter" },
  { label: "Ruang bebas inverter", to: "string", at: "Ruang bebas inverter", words: "clearance jarak" },
  { label: "Penangkal petir", to: "protection", at: "Penangkal petir", words: "lightning lps spd 62305" },
  { label: "Aliran daya dan hubung singkat", to: "kajian", words: "kajian pln load flow short circuit kA daya balik ekspor" },
  { label: "Harmonisa dan TDD", to: "kajian", words: "harmonic thdi resonansi kapasitor" },
  { label: "Label dan penanda kabel", to: "sld", at: "Label dan penanda kabel", words: "tag marker cetak stiker" },
  { label: "Baterai dan pangkas beban puncak", to: "battery", words: "bess battery storage peak shaving simpan energi cadangan padam ups hybrid wbp" },
  { label: "Taruh kabinet baterai di denah", to: "layout", press: ["Kabel"], words: "bess lokasi posisi jarak bebas" },
  { label: "Penampang kabel string", to: "cable", at: "Penampang kabel string", words: "drop tegangan voltage kha" },
  { label: "Kop gambar, logo dan pemeriksa", to: "cad", at: "Kop gambar", words: "title block etiket perusahaan" },
  { label: "Ukuran kertas dan warna cetak", to: "cad", at: "Pilihan cetak", words: "a1 a2 a3 a4 pdf plot print" },
  { label: "Paket gambar PDF, DWG, DXF", to: "cad", at: "Paket lengkap", words: "unduh transmittal zip export" },
  { label: "Tulis di lembar", to: "cad", at: "Tulis di lembar", words: "anotasi stempel panah catatan markup" },
  { label: "Lembar sendiri", to: "cad", at: "Lembar sendiri", words: "viewport layout paper space detail" },
  { label: "Skala lembar", to: "cad", at: "Isi lembar", words: "scale 1:100 1:200" },
  { label: "Revisi gambar", to: "cad", press: ["Revisi"], words: "revision terbitkan ifc ifa" },
  { label: "Komentar pada gambar", to: "cad", at: "Komentar pada gambar", words: "redline awan cloud markup" },
  { label: "Pertanyaan ke tim (RFI)", to: "cad", press: ["Pertanyaan"], words: "rfi" },
  { label: "Bandingkan gambar dengan PDF", to: "cad", at: "Bandingkan", words: "compare beda overlay" },
];
const GO: Place[] = [...STEPS.flatMap((s) => s.tabs), ...TOP_NAV.filter((t) => t.id !== "admin")].map((t) => ({ label: t.label, to: t.id }));

/** Where it is, in the words of the menu. */
export const pathOf = (p: Place): string => { const s = stepOf(p.to), t = s?.tabs.find((x) => x.id === p.to); return [s?.label, t?.label !== p.label && t?.label, p.press?.[0]].filter(Boolean).join(" › "); };

const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Every word typed must be found; a match at the start of a word of the name comes first. */
export function findPlaces(text: string, inProject: boolean): Place[] {
  const all = [...GO, ...PLACES].filter((p) => inProject || !stepOf(p.to)), words = flat(text).split(/\s+/).filter(Boolean);
  if (!words.length) return all.slice(0, inProject ? STEPS.reduce((n, s) => n + s.tabs.length, 0) : undefined);
  const score = (p: Place) => {
    const name = flat(p.label), rest = flat(`${p.words ?? ""} ${pathOf(p)}`); let sum = 0;
    for (const w of words) {
      const s = name.startsWith(w) ? 0 : ` ${name}`.includes(` ${w}`) ? 1 : ` ${rest}`.includes(` ${w}`) ? 2 : name.includes(w) ? 3 : w.length > 2 && rest.includes(w) ? 4 : -1;
      if (s < 0) return -1;
      sum += s;
    }
    return sum;
  };
  return all.map((p) => ({ p, s: score(p) })).filter((x) => x.s >= 0).sort((a, b) => a.s - b.s).map((x) => x.p).slice(0, 12);
}
export const everyPlace = PLACES;
