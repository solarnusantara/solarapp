// Every key and every typed command in one list, for the "?" window. shortcuts.test.ts fails when a command is added and not listed.
export interface Keys { keys: string; what: string }
export interface KeyGroup { title: string; rows: Keys[] }
const g = (title: string, ...rows: Array<[string, string]>): KeyGroup => ({ title, rows: rows.map(([keys, what]) => ({ keys, what })) });

export const SHORTCUTS: KeyGroup[] = [
  g("Di semua layar", ["?", "Daftar shortcut ini"], ["Ctrl K", "Cari fitur atau layar (di Layout: ketik perintah)"], ["Ctrl \\", "Dua panel: nyala atau mati"], ["Alt 1 … Alt 5", "Isi panel kedua: Denah, SLD, String, BoQ, Lembar"], ["Esc", "Batal atau tutup"]),
  g("Layout: alat", ["V", "Pilih"], ["H", "Geser kanvas"], ["Spasi + seret", "Geser kanvas sebentar"], ["P", "Area"], ["R", "Kotak"], ["K", "Penghalang"], ["W", "Jalur jalan"], ["M", "Ukur jarak"], ["F", "Pas ke layar"], ["Enter", "Ulangi alat terakhir"]),
  g("Layout: ubah", ["Ctrl Z", "Urungkan"], ["Ctrl Y, Ctrl Shift Z", "Ulangi"], ["Ctrl C, Ctrl V", "Salin, lalu tempel"], ["Ctrl D", "Gandakan"], ["Ctrl A", "Pilih semua modul"], ["Del", "Hapus yang dipilih"], ["Shift klik", "Pilih beberapa"], ["Panah", "Geser modul 5 cm"], ["Shift panah", "Geser modul 50 cm"], ["Shift Spasi", "Tampilkan atau sembunyikan modul"], ["Ctrl S", "Simpan sekarang (sudah otomatis)"]),
  g("Saat menggambar", ["Enter, Spasi, klik kanan", "Selesai atau terima angka"], ["Spasi", "Ulangi perintah terakhir"], ["12,5<30", "Panjang dan sudut"], ["C", "Tutup area"], ["Backspace", "Mundur satu titik"], ["Tahan Shift", "Garis lurus datar atau tegak"], ["Tahan Ctrl", "Jangan menempel ke titik"], ["F3", "Menempel ke titik"], ["F7", "Tampilkan kisi"], ["F8", "Ortho"], ["F9", "Menempel ke kisi"]),
  g("Perintah: gambar", ["L", "Garis"], ["PL", "Polyline"], ["REC", "Persegi"], ["C", "Lingkaran"], ["A", "Busur"], ["T", "Teks"], ["LE", "Penunjuk"], ["ARSIR", "Arsir"], ["TB", "Tabel"], ["EATTEXT", "Tabel dari data simbol"], ["B", "Buat blok"], ["I", "Sisipkan simbol"], ["REFEDIT", "Ubah isi simbol sendiri"], ["REFCLOSE", "Simpan isi simbol"], ["WIPEOUT", "Penutup"]),
  g("Perintah: ukuran", ["DIM", "Ukuran sejajar"], ["DLI", "Ukuran datar atau tegak"], ["DRA", "Jari-jari"], ["DAN", "Sudut"], ["DI", "Ukur jarak"], ["AA", "Luas"]),
  g("Perintah: ubah", ["M", "Geser, misalnya M 2,5 0"], ["CO", "Salin"], ["RO", "Putar"], ["SC", "Skala"], ["MI", "Cermin"], ["AR", "Deret"], ["O", "Offset"], ["TR", "Potong"], ["EX", "Panjangkan sampai garis"], ["LEN", "Ubah panjang"], ["F", "Fillet"], ["CHA", "Chamfer"], ["BR", "Putus"], ["J", "Gabung"], ["X", "Pecah"], ["S", "Tarik"], ["AL", "Luruskan 2 titik atau sejajarkan modul"], ["MA", "Samakan sifat"], ["E", "Hapus"], ["U", "Urungkan"], ["REDO", "Ulangi"]),
  g("Perintah: atap dan modul", ["AREA", "Area modul"], ["KOTAK", "Area kotak"], ["H", "Isi dengan modul, atau arsir bentuk terpilih"], ["OBS", "Penghalang"], ["JALAN", "Jalur jalan"], ["TILT", "Kemiringan segmen, misalnya TILT 10"], ["AZ", "Azimut segmen, misalnya AZ 180"], ["SAFETY", "Tali pengaman"], ["PIPE", "Pipa air"], ["TRAY", "Tray kabel"], ["OMIT", "Matikan modul terpilih"], ["RESTORE", "Nyalakan semua modul"], ["VARIAN", "Varian layout baru"], ["ATURAN", "Periksa jalur, pemberat, tangga"]),
  g("Perintah: tampilan dan berkas", ["Z", "Pas ke layar"], ["ZW", "Perbesar kotak"], ["ALL", "Pilih semua modul"], ["LASSO", "Pilih dengan laso"], ["FENCE", "Pilih dengan garis"], ["LA", "Tampilkan atau sembunyikan lapisan"], ["XR", "Gambar acuan"], ["RELOAD", "Muat ulang gambar acuan"], ["DETACH", "Lepas gambar acuan"], ["AMBIL", "Ambil garis dari gambar acuan"], ["ALIGNREF", "Luruskan gambar acuan"], ["PINDAHACUAN", "Pindahkan gambar acuan"], ["DXF", "Unduh DXF"], ["DXFIN", "Masukkan DXF yang sudah diedit"], ["SAVE", "Simpan"]),
  g("Gambar, proposal dan foto", ["Ctrl Z", "Urungkan"], ["Panah", "Geser yang dipilih"], ["Shift panah", "Geser lebih jauh"], ["Del", "Hapus yang dipilih"], ["Enter", "Ubah teks (proposal)"], ["Esc", "Lepas pilihan"]),
];
export function findKeys(text: string): KeyGroup[] {
  const t = text.trim().toLowerCase();
  if (!t) return SHORTCUTS;
  return SHORTCUTS.map((s) => (s.title.toLowerCase().includes(t) ? s : { ...s, rows: s.rows.filter((r) => r.keys.toLowerCase().split(/[ ,]+/).includes(t) || r.what.toLowerCase().includes(t)) })).filter((s) => s.rows.length);
}
