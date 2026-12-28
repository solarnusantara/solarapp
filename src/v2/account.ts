// Who is signed in, their company and what they may do there. One copy for the whole app, refreshed after every change.
import { useSyncExternalStore } from "react";
import { getCurrentUser } from "../api";
import type { Aisles } from "../pv/aisles";

export type Role = "owner" | "admin" | "member" | "viewer";
export interface Company { id: string; name: string; phone: string; email: string; website: string; address: string; about: string; logo: string | null }
export interface Account {
  user: { id: string; name: string; email: string; phone: string; jobTitle: string; company: string | null; external: boolean; emailVerified: boolean; avatar: string | null };
  org: Company | null; role: Role | null; canWrite: boolean; canManage: boolean;
  /** The company's own strips between blocks of modules, and whether this person may set them. Missing on older servers. */
  aisles?: Aisles | null; canSetStandard?: boolean;
  /** The server keeps this company's runs apart from everybody else's, so the full calculation is open. */
  fullEngine?: boolean;
}
export const ROLES: Record<Role, { label: string; can: string }> = {
  owner: { label: "Pemilik", can: "Semua hal, termasuk mengangkat admin dan menyerahkan kepemilikan" },
  admin: { label: "Admin", can: "Mengurus anggota, data perusahaan, dan semua proyek" },
  member: { label: "Anggota", can: "Membuat dan mengubah proyek tim, dan mengurus proyeknya sendiri" },
  viewer: { label: "Penampil", can: "Melihat proyek tim, tidak bisa mengubah" },
};

let current: Account | null = null;
const listeners = new Set<() => void>();
export const getAccount = () => current;
export const useAccount = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getAccount, getAccount);
export async function loadAccount(): Promise<void> {
  const next = await call("GET", "account").catch(() => null);
  if (next?.user) { current = next; listeners.forEach((f) => f()); }
}

/** Throws with a sentence for the person when the server did not do it. */
export async function call(method: string, path: string, body?: unknown): Promise<any> {
  const raw = body instanceof Blob;
  const r = await fetch(`/api/design/${path}`, { method, credentials: "same-origin", ...(body !== undefined && { headers: { "Content-Type": raw ? body.type : "application/json" }, body: raw ? body : JSON.stringify(body) }) }).catch(() => null);
  if (!r) throw new Error("Tidak ada koneksi. Belum tersimpan, coba lagi.");
  if (r.redirected || r.status === 401) throw new Error("Sesi masuk sudah habis. Muat ulang halaman untuk masuk lagi.");
  if (r.status === 204) return {};
  const v = await r.json().catch(() => null);
  if (!r.ok || v === null) throw new Error(v?.message ?? (r.status === 403 ? "Akun Anda tidak boleh melakukan ini." : r.status === 404 ? "Data itu sudah tidak ada. Muat ulang halaman." : "Server menolak permintaan ini. Coba lagi."));
  return v;
}

/** Staff always; an account from outside only when the server says so. */
export const runsFullEngine = (a: Account | null, external: boolean) => !(a?.user.external ?? external) || !!a?.fullEngine;
export const useFullEngine = () => runsFullEngine(useAccount(), getCurrentUser().accountType === "external");

/** The role that counts for closing comments and issuing drawings. The page only knows the staff role, which makes everybody from outside a
 *  viewer; they get the role they have in their own company, and somebody without a company owns what they make. Nothing may be done while the account loads. */
export function projectRole(a: Account | null, staff: string, external: boolean): string {
  if (!(a?.user.external ?? external)) return staff;
  if (!a?.canWrite) return "viewer";
  return a.role ?? "owner";
}
export const useProjectRole = () => projectRole(useAccount(), getCurrentUser().role, getCurrentUser().accountType === "external");

/** What a client document carries as the sender. */
export interface Brand { name: string; phone: string; email: string; website: string; address: string; about: string; logo: string | null }
/** `null` for Solar Nusantara staff, whose documents keep the house style. An outside user never gets that style, also not while the account is still loading. */
export function brandOf(a: Account | null, external: boolean): Brand | null {
  if (!(a?.user.external ?? external)) return null;
  const o = a?.org;
  return o ? { name: o.name, phone: o.phone, email: o.email, website: o.website, address: o.address, about: o.about, logo: o.logo }
    : { name: a?.user.company || a?.user.name || "", phone: a?.user.phone ?? "", email: a?.user.email ?? "", website: "", address: "", about: "", logo: null };
}
export const useBrand = () => brandOf(useAccount(), getCurrentUser().accountType === "external");

/** Phone photos are several MB; the server takes 1 MB. A picture that is small enough goes as it is, so a logo stays sharp. */
export async function shrinkImage(file: File, side: number): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new Error("Gambar itu tidak terbaca. Pakai PNG atau JPG."); });
  const k = Math.min(1, side / Math.max(img.width, img.height)), ok = file.type === "image/png" || file.type === "image/jpeg";
  if (k === 1 && ok && file.size <= 1_000_000) return file;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const as = (type: string) => new Promise<Blob | null>((done) => c.toBlob(done, type, 0.88));
  const png = file.type === "image/jpeg" ? null : await as("image/png"), out = png && png.size <= 1_000_000 ? png : await as("image/jpeg");
  if (!out || out.size > 1_000_000) throw new Error("Gambar terlalu besar. Pakai yang di bawah 1 MB.");
  return out;
}
