import { putFile } from "./files";

export const PHOTO_SLOTS = [["roof", "Atap keseluruhan"], ["frame", "Rangka atap"], ["lvmdp", "LVMDP"], ["route", "Jalur kabel"], ["access", "Akses naik"], ["around", "Penghalang sekitar"]] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number][0];
/** The picture itself is a file on the server under `id`; this is what the shared document keeps about it. */
export interface Photo { id: string; slot: PhotoSlot; name: string; lat?: number; lng?: number }
export const slotLabel = (s: PhotoSlot) => PHOTO_SLOTS.find(([id]) => id === s)?.[1] ?? s;

/** Where a JPEG says it was taken, or null. Some drone pictures carry it only in the maker's own notes. */
export const gpsOf = (buf: ArrayBuffer): { lat: number; lng: number } | null => exifGps(buf) ?? droneGps(buf);

const usable = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)
  ? { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) } : null;

/** DJI writes the position as text in the XMP block; older models spell it "GpsLongtitude". */
function droneGps(buf: ArrayBuffer) {
  const text = new TextDecoder("latin1").decode(buf), read = (tag: string) => Number(new RegExp(`drone-dji:${tag}(?:="|>)\\s*([+-]?\\d+(?:\\.\\d+)?)`).exec(text)?.[1] ?? NaN);
  return usable(read("GpsLatitude"), read("GpsLongt?itude"));
}

function exifGps(buf: ArrayBuffer): { lat: number; lng: number } | null {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (v.getUint16(at) !== 0xffe1 || v.getUint32(at + 4) !== 0x45786966) {
      if (v.getUint8(at) !== 0xff || v.getUint16(at) === 0xffda) return null;
      at += 2 + v.getUint16(at + 2);
    }
    const base = at + 10, le = v.getUint16(base) === 0x4949;
    const u16 = (o: number) => v.getUint16(base + o, le), u32 = (o: number) => v.getUint32(base + o, le);
    /** Offset of a tag's value field inside a directory. */
    const find = (dir: number, tag: number) => { for (let i = 0; i < u16(dir); i++) if (u16(dir + 2 + i * 12) === tag) return dir + 2 + i * 12 + 8; return null; };
    const link = find(u32(4), 0x8825);
    if (link === null) return null;
    const gps = u32(link);
    const read = (refTag: number, tag: number, negative: string) => {
      const r = find(gps, refTag), p = find(gps, tag);
      if (r === null || p === null) return NaN;
      const o = u32(p), part = (i: number) => u32(o + i * 8) / u32(o + i * 8 + 4);
      return (part(0) + part(1) / 60 + part(2) / 3600) * (String.fromCharCode(v.getUint8(base + r)) === negative ? -1 : 1);
    };
    const lat = read(1, 2, "S"), lng = read(3, 4, "W");
    // Phones without a fix write zeros.
    return usable(lat, lng);
  } catch { return null; }
}

const LONG_SIDE_PX = 1920;
/** Reads the position, shrinks the picture (which also drops its other metadata) and stores it on the server. */
export async function storePhoto(project: string, slot: PhotoSlot, file: File): Promise<Photo> {
  const at = gpsOf(await file.slice(0, 256 * 1024).arrayBuffer());
  return { id: await storePicture(project, file), slot, name: file.name.slice(0, 120), ...at };
}
/** Returns the id of the stored file. */
export async function storePicture(project: string, file: File): Promise<string> {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error(`${file.name} tidak bisa dibaca. Pakai JPG atau PNG.`);
  const k = Math.min(1, LONG_SIDE_PX / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext("2d")!;
  // JPEG has no transparency; without this a logo with a clear background turns black.
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const small = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
  if (!small) throw new Error(`${file.name} tidak bisa dibaca.`);
  const id = `photo-${crypto.randomUUID()}`;
  await putFile(project, id, small);
  return id;
}
